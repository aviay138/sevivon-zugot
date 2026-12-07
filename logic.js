// Room rules for the remote dreidel game. Pure functions over a plain state object:
// no Cloudflare APIs, the clock (`now`) and the dice (`rnd`) are passed in, so tests can drive them.
const CONTENT = window.SEV_CONTENT, LANGS = ['he', 'en'], STAGES = 4;

const JOIN_TTL = 60 * 60 * 1000;      // a link accepts new players for one hour
const AWAY_GRACE = 60 * 1000;         // a dropped player keeps their seat for 60 seconds
const HARD_EXTRA = 3 * 60 * 60 * 1000; // safety net: nothing lives longer than the hour + 3 hours
const NAME_MAX = 18;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function randomId(len, bytes = n => crypto.getRandomValues(new Uint8Array(n))) {
  const b = bytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += B64[b[i] & 63];
  return s;
}
const cryptoRnd = n => {
  // unbiased integer in [0, n)
  const lim = Math.floor(0x100000000 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
};

const cleanLang = l => (LANGS.includes(l) ? l : 'he');

function newRoom(id, now, ttl = JOIN_TTL, lang = 'he') {
  return {
    v: 2, id, lang: cleanLang(lang), createdAt: now, joinUntil: now + ttl, hardUntil: now + ttl + HARD_EXTRA,
    phase: 'lobby', hostPid: null, players: [], turn: 0, round: 0, stage: 0,
    card: null, spin: null, seq: 0, decks: [[], [], [], []], pairs: [],
    deleted: false, movedTo: null,
  };
}

/** one stage per round: 1 about yourself, 2 what connects you, 3 Israel, 4 the world (and it stays on 4) */
const stageOf = s => 0;   // every question is about the partner
const CANDLES = 8;   // the game ends when all eight candles are lit
const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);

const joinOpen = (s, now) => now < s.joinUntil;
const find = (s, pid) => s.players.find(p => p.pid === pid);

function cleanName(raw) {
  // no control or bidi-override characters, single spaces, at most NAME_MAX characters
  const t = String(raw ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  return [...t].slice(0, NAME_MAX).join('');
}

function uniqueName(s, name) {
  const taken = new Set(s.players.map(p => p.name));
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) { const n = name.slice(0, NAME_MAX - 3) + ' ' + i; if (!taken.has(n)) return n; }
}

/** a question of this stage, in the room's language; each stage has its own shuffled deck */
function draw(s, stage, rnd) {
  const Q = CONTENT[s.lang].stages[stage].q;
  if (!s.decks[stage].length) {
    const a = Q.map((_, i) => i);
    for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    s.decks[stage] = a;
  }
  return Q[s.decks[stage].pop()];
}

const fail = code => ({ ok: false, err: code });

/** join or rejoin. Rejoin (same pid + token) works even after the hour; a new seat needs an open link. */
function join(s, { name, pid, token } = {}, now, ids = randomId) {
  if (s.deleted) return fail('gone');
  if (pid && token) {
    const p = find(s, pid);
    if (p && p.token === token) {
      p.connected = true; p.awayUntil = null;
      return { ok: true, player: p, rejoin: true };
    }
  }
  if (!joinOpen(s, now)) return fail('expired');
  const n = cleanName(name);
  if (!n) return fail('name');
  const p = { pid: ids(10), token: ids(24), name: uniqueName(s, n), letter: null, connected: true, awayUntil: null };
  s.players.push(p);
  if (!s.hostPid) s.hostPid = p.pid;
  return { ok: true, player: p, rejoin: false };
}

function disconnect(s, pid, now) {
  const p = find(s, pid);
  if (!p) return false;
  p.connected = false; p.awayUntil = now + AWAY_GRACE;
  return true;
}

// after the last player the next round starts right away: no stop, the first player just spins again.
// letters are kept (each player's letter stays until they spin again), so they still match in the new round.
const ROUNDS = 5, LAPS = 1;   // a round is one spin for every player
function afterTurn(s) { if (s.turn >= s.players.length) s.turn = 0; if (!s.card && s.pairs.length >= CANDLES) { s.phase = 'ended'; s.between = false; } }
function nextRound(s) { s.turn = 0; s.round++; s.phase = s.round > ROUNDS ? 'ended' : 'between'; s.between = s.phase === 'between'; }

/** take a player out: turn order, the open card and the host role all follow */
function removePlayer(s, pid, now) {
  const i = s.players.findIndex(p => p.pid === pid);
  if (i < 0) return false;
  s.players.splice(i, 1);
  if (i < s.turn) s.turn--;
  if (s.card) s.card.g = s.card.g.filter(x => x !== pid);
  if (s.card && !s.card.g.length) { s.card = null; if (s.phase === 'card') s.phase = 'playing'; }   // both of the pair left: no card to close
  if (s.hostPid === pid) s.hostPid = s.players.length ? s.players[i % s.players.length].pid : null;
  if (!s.players.length) { s.deleted = true; return true; }
  if (s.phase === 'playing') afterTurn(s);
  return true;
}

const leave = (s, pid, now) => removePlayer(s, pid, now) ? { ok: true } : fail('nobody');

function kick(s, by, pid, now) {
  if (by !== s.hostPid) return fail('host');
  if (pid === by) return fail('self');
  return removePlayer(s, pid, now) ? { ok: true, kicked: pid } : fail('nobody');
}

function start(s, by, now) {
  if (by !== s.hostPid) return fail('host');
  if (s.phase !== 'lobby') return fail('phase');
  if (s.players.length < 2) return fail('few');
  s.phase = 'playing'; s.turn = 0; s.round = 1; s.lap = 0; s.rc = 0; s.stage = 0; s.card = null; s.spin = null;
  return { ok: true };
}

/** the current player spins; the server picks the letter and, on a match, the partner and the card */
function spin(s, by, now, rnd = cryptoRnd) {
  if (s.phase !== 'playing') return fail('phase');
  const me = s.players[s.turn];
  if (!me || me.pid !== by) return fail('turn');
  // most spins (70%) land on a letter another player holds; otherwise on a letter nobody holds, so letters vary
  const others = s.players.filter(p => p !== me && p.letter != null && p.letter >= 0);
  const heldL = [...new Set(others.map(p => p.letter))], freeL = [0, 1, 2, 3].filter(x => !heldL.includes(x));
  const pool = heldL.length && (rnd(10) < 7 || !freeL.length) ? heldL : (freeL.length ? freeL : [0, 1, 2, 3]);
  const k = pool[pool.length > 1 ? rnd(pool.length) : 0];
  me.letter = k;   // replaces this player's previous letter (from this round or an earlier one)
  s.seq++;
  s.turn++;
  // a match is against every player's current letter, i.e. from their own last spin, whatever round it was in.
  // The card goes to a pair: the spinner and ONE of them. The same pair may meet again, with a new question.
  const same = s.players.filter(p => p !== me && p.letter === k);
  const fresh = same;
  s.spin = { pid: me.pid, k, n: s.seq };
  if (fresh.length) {
    const partner = fresh[fresh.length > 1 ? rnd(fresh.length) : 0];
    s.pairs.push(pairKey(me.pid, partner.pid)); s.rc = (s.rc || 0) + 1;
    const st = stageOf(s);
    s.card = { k, st, q: draw(s, st, rnd), g: [me.pid, partner.pid] };
    s.phase = 'card';
    return { ok: true, k, match: true, partner: partner.pid };
  }
  afterTurn(s);
  return { ok: true, k, match: false, repeat: false };
}

const mayCloseCard = (s, by) => s.card && (s.card.g.includes(by) || by === s.hostPid);

function done(s, by, now) {
  if (s.phase !== 'card') return fail('phase');
  if (!mayCloseCard(s, by)) return fail('perm');
  (s.card && s.card.g || []).forEach(pid => { const p = s.players.find(x => x.pid === pid); if (p) p.letter = null; });   // the pair has used its letter
  s.card = null; s.phase = 'playing';
  afterTurn(s);
  return { ok: true };
}

function swap(s, by, now, rnd = cryptoRnd) {
  if (s.phase !== 'card') return fail('phase');
  if (!mayCloseCard(s, by)) return fail('perm');
  const before = s.card.q;
  for (let i = 0; i < 4 && s.card.q === before; i++) s.card.q = draw(s, s.card.st, rnd);
  return { ok: true };
}

/** host skips a current player who dropped out, instead of waiting the 60 seconds */
function skip(s, by, now) {
  if (by !== s.hostPid) return fail('host');
  if (s.phase !== 'playing') return fail('phase');
  const cur = s.players[s.turn];
  if (!cur || cur.connected) return fail('connected');
  s.turn++;
  afterTurn(s);
  return { ok: true };
}

/** host opened a new room with a new link (at any time): everybody here is told where to go, this room closes */
function moveTo(s, by, id) {
  if (by !== s.hostPid) return fail('host');
  if (!/^[A-Za-z0-9_-]{24}$/.test(String(id))) return fail('id');
  s.movedTo = id; s.deleted = true;
  return { ok: true };
}

/** timers: drop players gone longer than 60 s, close rooms that are empty or too old */
function tick(s, now) {
  const removed = [];
  for (const p of [...s.players]) if (!p.connected && p.awayUntil !== null && p.awayUntil <= now) { removePlayer(s, p.pid, now); removed.push(p.pid); }
  if (now >= s.hardUntil) s.deleted = true;
  if (!s.players.length) s.deleted = true;
  return { removed };
}

function nextAlarm(s, now) {
  const t = [s.hardUntil];
  if (now < s.joinUntil) t.push(s.joinUntil);
  for (const p of s.players) if (p.awayUntil !== null) t.push(p.awayUntil);
  return Math.max(now + 1, Math.min(...t));
}

/** what everybody sees. Roster and game state go separately so a spin does not resend every name. */
const roster = s => s.players.map(p => [p.pid, p.name, p.connected ? 1 : 0]);
function publicState(s, now) {
  const cur = s.phase === 'playing' ? s.players[s.turn]?.pid ?? null : null;
  return {
    t: 'st', ph: s.phase, cur, host: s.hostPid, rd: s.round, sg: stageOf(s), lg: s.lang,
    L: s.players.map(p => (p.letter === null ? '.' : String(p.letter))).join(''),
    pc: s.pairs.length, card: s.card, spin: s.spin, jo: joinOpen(s, now), ju: s.joinUntil,
  };
}

/** after a round: the host picks the next stage or repeats this one */
function choose(s, by, v) {
  if (s.phase !== 'between') return fail('phase');
  if (by !== s.hostPid) return fail('host');
  if (v === 'next' && s.stage < STAGES - 1) s.stage++;
  else if (v !== 'repeat' && v !== 'next') return fail('arg');
  s.phase = 'playing'; s.between = false; s.turn = 0;
  return { ok: true };
}
window.SEVLOGIC = { LAPS, newRoom, join, disconnect, removePlayer, leave, kick, start, spin, done, swap, skip, moveTo, tick, nextAlarm, roster, publicState, choose, joinOpen, cleanName, JOIN_TTL, randomId, find, stageOf };
