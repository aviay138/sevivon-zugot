/* The single-device game, and the pieces remote play reuses (card, between-rounds sheet, player pills, toast).
   Players take turns spinning; two players on the same letter share a question; each pair meets once per game. */
(async () => {
  const { t, C } = I18N, $ = id => document.getElementById(id), store = SEV_STORE;
  const L = () => C[I18N.lang];
  const glyph = k => L().letters[k];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };
  const joinNames = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + t('and') + a[a.length - 1];
  const fill = (s, a, b) => s.split('{a}').join(a).split('{b}').join(b);
  const PC = 8, pcol = i => 'var(--pc' + ((i % PC + PC) % PC) + ')';
  const initial = n => [...String(n).trim()][0] || '?';
  const remote = () => !!window.__remote;
  const sheetOpen = () => !!document.querySelector('.sheet:not([hidden])');

  /* ---------- light burst when a pair is made ---------- */
  let burstT, scene = null;
  function burst() { document.body.classList.add('burst'); clearTimeout(burstT); burstT = setTimeout(() => document.body.classList.remove('burst'), 1600); scene && scene.burst(); }
  const sfx = match => { if (!SND.ac()) return; match ? SND.SFX.match() : SND.SFX.letter(); if (match) SND.buzz([30, 40, 60]); };

  /* ---------- a player pill: avatar, name, the letter they hold ---------- */
  function pill({ name, letter, ci, now, off, me, pop }) {
    const d = document.createElement('div'); d.className = 'pl' + (now ? ' now' : '') + (off ? ' off' : '');
    const av = document.createElement('i'); av.className = 'av'; av.style.setProperty('--c', pcol(ci)); av.textContent = initial(name);
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = name + (me ? ' · ' + t('rMe') : '');
    const lt = document.createElement('b'); const has = letter !== null && letter !== undefined && letter !== '';
    lt.className = 'lt' + (has ? '' : ' none') + (pop ? ' pop' : ''); lt.textContent = has ? glyph(letter) : '·';
    d.append(av, nm, lt); return d;
  }
  let colorByName = () => 0;

  /* ---------- the card (single-device game and remote play) ---------- */
  function showCard(c) { // {k, st, q, a, b, ca, cb, canAct, wait}
    const s = L().stages[c.st], was = !$('card').hidden;
    $('cl').textContent = glyph(c.k);
    $('cc').textContent = s.name;
    document.querySelectorAll('#steps i').forEach((e, i) => { e.className = i < c.st ? 'on' : i === c.st ? 'cur' : ''; });
    const who = $('who'); who.textContent = '';
    [[c.a, c.ca], [c.b, c.cb]].filter(x => x[0]).forEach(([n, ci], i) => {
      if (i) { const amp = document.createElement('span'); amp.className = 'amp'; amp.textContent = '✦'; who.append(amp); }
      const w = document.createElement('span'); w.className = 'w';
      const av = document.createElement('i'); av.className = 'av'; av.style.setProperty('--c', pcol(ci ?? colorByName(n))); av.textContent = initial(n);
      const nm = document.createElement('span'); nm.textContent = n; w.append(av, nm); who.append(w);
    });
    $('lead').textContent = fill(s.lead, c.a, c.b);
    $('q').textContent = fill(c.q, c.a, c.b);
    document.querySelector('#card .acts').hidden = c.canAct === false;
    $('cwait').hidden = c.canAct !== false; $('cwait').textContent = c.wait || '';
    $('card').hidden = false;
    if (!was) { FX.confetti(innerWidth / 2, innerHeight * .26, 80); const q = $('q'); q.style.animation = 'none'; void q.offsetWidth; q.style.animation = ''; }
  }

  /* ---------- between rounds: next stage or repeat ---------- */
  let partyT = [];
  function celebrate() {   // the end of the game: fireworks of confetti from all sides, a fanfare and a buzz
    partyT.forEach(clearTimeout); partyT = [];
    const W = innerWidth, H = innerHeight;
    [[.5, .3], [.2, .45], [.8, .45], [.35, .2], [.65, .2], [.5, .5], [.15, .25], [.85, .25], [.5, .15], [.3, .5], [.7, .5]].forEach(([x, y], i) => {
      partyT.push(setTimeout(() => { if ($('between').hidden) return; FX.confetti(W * x, H * y, 80); if (i % 3 === 0) { SND.ac() && SND.SFX.match(); } }, i * 420));
    });
    SND.buzz && SND.buzz([40, 50, 40, 50, 120]);
  }
  function showBetween(c) { // {st, canAct, wait}
    const S = L().stages, last = c.st >= S.length - 1, brep = $('brep');
    $('bt').textContent = t(c.end ? 'endT' : 'betweenT');
    const tr = $('track'); tr.textContent = '';
    S.forEach((_, i) => { if (i) { const l = document.createElement('span'); l.className = 'ln'; tr.append(l); } const n = document.createElement('span'); n.className = 'nd' + (i < c.st ? ' done' : i === c.st ? ' cur' : ''); n.textContent = i + 1; tr.append(n); });
    $('bc').textContent = c.end ? t('hudLine', { r: 8 }) : t('roundOf', { n: Math.min(c.rd || 1, 5) }) + ' · ' + S[c.st].name; tr.hidden = !!c.end; $('bc').hidden = !!c.end;
    if (c.end) {
      $('bp').textContent = t('endText'); $('bp').hidden = false; $('bnext').hidden = true; brep.textContent = t('newGame'); brep.dataset.end = '1';
      $('bacts').hidden = false; $('bwait').hidden = true;
      const was = !$('between').hidden; $('between').hidden = false; if (!was) celebrate(); return;
    }
    delete brep.dataset.end;
    $('bp').textContent = last ? t('betweenLast') : ''; $('bp').hidden = !last;
    $('bnext').hidden = last; if (!last) $('bnext').textContent = t('betweenNext', { name: S[c.st + 1].name });
    $('brep').textContent = t('betweenRepeat');
    $('bacts').hidden = c.canAct === false; $('bwait').hidden = c.canAct !== false; $('bwait').textContent = c.wait || '';
    const was = !$('between').hidden; $('between').hidden = false;
    if (!was) FX.confetti(innerWidth / 2, innerHeight * .3, 40);
  }
  function hideBetween() { $('between').hidden = true; }
  function resetGame() {
    clearTimeout(cardTimer); clearTimeout(betweenTimer); card = null; lock = false;
    started = false; rc = 0; round = 1; lap = 0; stg = 0; turn = 0; cardsN = 0; players.forEach(p => { p.letter = null; });
    $('card').hidden = true; hideBetween(); scene && scene.setLit(0); renderList(); renderBar();
  }
  function pick(v) {
    if ($('brep').dataset.end) { hideBetween(); if (remote()) return window.__remote.newGame(); resetGame(); $('setup').hidden = false; return; }
    if (remote()) return window.__remote.send('choose', { v });
    if (v === 'next' && stg < 3) stg++;
    hideBetween(); lock = false; renderBar();
    toast('', t('newRound', { n: round, s: stg + 1, stage: L().stages[stg].name }));
  }
  $('bnext').addEventListener('click', () => pick('next'));
  $('brep').addEventListener('click', () => pick('repeat'));

  /* ---------- toasts, the title and the stage line ---------- */
  let toastT;
  function toast(letter, msg) {
    const el = $('toast'); el.textContent = '';
    if (letter) { const b = document.createElement('b'); b.textContent = letter; el.append(b); }
    const s = document.createElement('span'); s.textContent = msg; el.append(s);
    el.classList.remove('off'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.add("off"), 2200);
  }
  function setTitle(key, name) {
    const el = $('turn'); el.textContent = '';
    if (name === undefined) { el.textContent = t(key); return; }
    const [a, b] = t(key, {}).split('{name}'); const em = document.createElement('em'); em.textContent = name; el.append(a, em, b || '');
  }
  function hud(r) { // lit candles; null hides it
    const h = $('hud'); if (r == null) { h.hidden = true; return; }
    h.hidden = false; $('hudt').textContent = t('hudLine', { r: Math.min(r, 8) }); $('hudd').hidden = true;
  }

  /* ---------- the game state (single device) ---------- */
  const LAPS = window.SEVLOGIC.LAPS || 1;
  let players = [], turn = 0, started = false, round = 1, lap = 0, stg = 0, cardsN = 0, rc = 0, card = null, seq = 0, lock = false, moving = false, cardTimer = 0, betweenTimer = 0;
  const decks = {};
  function drawIdx(st) { const k = I18N.lang + st; if (!decks[k] || !decks[k].length) decks[k] = shuffle(L().stages[st].q.map((_, i) => i)); return decks[k].pop(); }
  const pairKey = (x, y) => x.id < y.id ? x.id + '|' + y.id : y.id + '|' + x.id;
  const freeColor = () => { const used = new Set(players.map(p => p.ci)); for (let i = 0; i < PC; i++) if (!used.has(i)) return i; return seq % PC; };
  const uniqueName = n => { const taken = new Set(players.map(p => p.name)); if (!taken.has(n)) return n; for (let i = 2; ; i++) { const c = n.slice(0, 15) + ' ' + i; if (!taken.has(c)) return c; } };
  const addPlayer = n => { const name = uniqueName(n); players.push({ id: ++seq, name, letter: null, ci: freeColor() }); return name; };
  try { JSON.parse(store.get('dreidel-players', '[]')).slice(0, 12).forEach(n => addPlayer(String(n))); } catch (_) { players = []; }
  let known = []; try { known = JSON.parse(store.get('sevivon-known', '[]')).filter(x => typeof x === 'string').slice(0, 30); } catch (_) {}
  colorByName = n => (players.find(p => p.name === n) || { ci: 0 }).ci;
  const rememberName = n => { known = [n, ...known.filter(x => x !== n)].slice(0, 30); store.set('sevivon-known', JSON.stringify(known)); };
  const save = () => store.set('dreidel-players', JSON.stringify(players.map(p => p.name)));

  function renderKnown() {
    const box = $('known'), left = known.filter(n => !players.some(p => p.name === n)); box.textContent = '';
    $('knownBox').hidden = !left.length;
    left.forEach(n => { const b = document.createElement('button'); b.type = 'button'; b.className = 'kn'; b.textContent = '+ ' + n; b.onclick = () => { addPlayer(n); rememberName(n); save(); renderList(); }; box.append(b); });
  }
  function renderList() {
    const ul = $('plist'); ul.textContent = '';
    if (!players.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = t('needTwo'); ul.append(li); }
    players.forEach((p, i) => {
      const li = document.createElement('li'), av = document.createElement('i'), s = document.createElement('span'), b = document.createElement('button');
      av.className = 'av'; av.style.setProperty('--c', pcol(p.ci)); av.textContent = initial(p.name); s.textContent = p.name;
      b.type = 'button'; b.textContent = '×'; b.setAttribute('aria-label', t('remove', { name: p.name }));
      b.onclick = () => { players.splice(i, 1); if (i < turn) turn--; if (turn >= players.length) turn = 0; save(); renderList(); renderBar(); };
      li.append(av, s, b); ul.append(li);
    });
    $('go').disabled = players.length < 2; $('go').textContent = started ? t('resume') : t('go'); $('newg').hidden = !started;
    renderKnown();
  }
  function renderBar() {
    if (remote()) return;
    const box = $('players'); box.textContent = '';
    players.forEach((p, i) => { box.append(pill({ name: p.name, letter: p.letter, ci: p.ci, now: i === turn && started, pop: p.pop })); p.pop = false; });
    if (started && players[turn]) setTitle('turnOf', players[turn].name); else setTitle('title');
    started ? hud(cardsN) : hud(null);
    if (!started && $('turn').textContent === '') setTitle('title');
    syncSpin();
  }
  function syncSpin() { if (!remote()) $('spin').disabled = moving || lock || (started && players.length < 2); }
  $('addf').addEventListener('submit', e => {
    e.preventDefault(); const v = $('name').value.replace(/\s+/g, ' ').trim(); if (!v) return;
    if (players.length >= 12) { $('name').value = ''; return; }
    const had = players.some(p => p.name === v), name = addPlayer(v); rememberName(v); $('name').value = ''; save(); renderList(); $('name').focus();
    if (had) toast('', t('dupName'));
  });
  $('go').addEventListener('click', () => {
    if (!started) { rc = 0; round = 1; lap = 0; stg = 0; cardsN = 0; turn = 0; started = true; lock = false; players.forEach(p => { p.letter = null; }); scene && scene.setLit(0); }   // a new game; reopening "Players" mid-game continues it
    if (turn >= players.length) turn = 0;
    $('setup').hidden = true; renderBar(); SND.ac();
  });
  $('newg').addEventListener('click', async () => {
    if (!(await sevConfirm(t('newGameQ'), t('newGame')))) return;
    resetGame();
  });
  $('edit').addEventListener('click', () => { if (remote()) return window.__remote.openPlayers(); $('setup').hidden = false; renderList(); });

  function onResult(k) {
    SND.SFX.letter();
    if (!started || !players.length) { toast(glyph(k), L().letterNames[k]); return; }
    const me = players[turn]; me.letter = k; me.pop = true;   // replaces this player's previous letter, whatever round it came from
    // a pair: the spinner and ONE other player holding the same letter; the same pair can meet again, with a new question
    const same = players.filter(p => p !== me && p.letter === k), fresh = same;
    lock = true; renderBar();
    if (fresh.length) {
      const partner = fresh[Math.random() * fresh.length | 0]; cardsN++; rc++;
      sfx(true); burst();
      const st = stg; card = { k, st, qi: drawIdx(st), a: me.name, b: partner.name, ca: me.ci, cb: partner.ci, pr: [me, partner] };
      cardTimer = setTimeout(() => { if (card) showCard({ ...card, q: L().stages[card.st].q[card.qi] }); }, 350);
    } else {
      toast(glyph(k), t('letterOf', { name: me.name }) + ' · ' + t('noPair'));
      next();
    }
  }
  function next() {
    turn = (turn + 1) % players.length; lock = false;
    renderBar();
  }
  $('done').addEventListener('click', () => {
    if (remote()) return window.__remote.send('done');
    // the pair has used its letter: both start fresh, so the next spins bring other letters
    if (card && card.pr) card.pr.forEach(p => { p.letter = null; });
    $('card').hidden = true; card = null; scene && scene.setLit(cardsN); renderBar();
    if (cardsN >= 8) { lock = true; clearTimeout(betweenTimer); betweenTimer = setTimeout(() => showBetween({ st: 0, rd: 5, end: true, canAct: true }), 700); renderBar(); } else next();
  });
  $('swap').addEventListener('click', () => {
    if (remote()) return window.__remote.send('swap');
    if (card) { const before = card.qi; for (let i = 0; i < 4 && card.qi === before; i++) card.qi = drawIdx(card.st); showCard({ ...card, q: L().stages[card.st].q[card.qi] }); }
  });
  I18N.on(() => { renderList(); renderBar(); scene && scene.glyphs(); $('fbl').textContent = ''; if (card && !$('card').hidden && !remote()) showCard({ ...card, q: L().stages[card.st].q[card.qi % L().stages[card.st].q.length] }); });

  /* keyboard: Space spins when nothing else has the focus */
  addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat || sheetOpen()) return;
    if (/^(INPUT|BUTTON|SUMMARY|A|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName)) return;
    e.preventDefault(); $('spin').click();
  });

  /* ---------- the stage ---------- */
  try { await Promise.all([document.fonts.load('900 120px "Frank Ruhl Libre"', 'נגהפש'), document.fonts.load('900 120px "Frank Ruhl Libre"', 'ABC'), document.fonts.load('400 16px Rubik', 'אבג')]); } catch (_) {}
  const cv = $('c');
  const hooks = {
    busy: () => sheetOpen(), remote, glyph, onResult,
    header: document.querySelector('header'), footer: document.querySelector('footer'),
    touch: () => SND.ac(),
    tick: s => SND.SFX.tick(s),
    land: () => { SND.SFX.land(); SND.buzz(18); },
    ignite: () => SND.SFX.ignite(),
    moving: m => { moving = m; syncSpin(); },
  };
  try { scene = window.THREE ? SCENE.create(cv, hooks) : null; } catch (e) { console.error(e); scene = null; }

  /* no WebGL: a flat letter tile that flips through the letters instead */
  let fbBusy = null;
  function flat(k, cb) {
    const fb = $('fb'); fb.hidden = false; fb.classList.add('spin'); let n = 0; moving = true; syncSpin();
    clearInterval(fbBusy);
    fbBusy = setInterval(() => {
      n++; $('fbl').textContent = glyph(Math.random() * 4 | 0); SND.SFX.tick(.1);
      if (n > 9) { clearInterval(fbBusy); fb.classList.remove('spin'); $('fbl').textContent = glyph(k); moving = false; syncSpin(); SND.SFX.land(); cb(k); }
    }, 90);
  }
  if (!scene) { cv.hidden = true; $('fb').hidden = false; $('fbl').textContent = glyph(0); toast('', t('noGl')); }

  $('spin').addEventListener('click', () => {
    SND.ac(); if (remote()) return window.__remote.spinClick();
    if (moving || lock || sheetOpen()) return;
    SND.SFX.spin();
    // always land on a letter another player holds, so the spin always finds a partner (only the very first spin has none)
    const held = players.filter((p, i) => i !== turn && p.letter != null).map(p => p.letter);
    const free = [0, 1, 2, 3].filter(x => !held.includes(x));
    // most spins find a partner (70%), but a spin can also bring a letter nobody holds, so it is not always the same letter
    const pool = held.length && (Math.random() < .7 || !free.length) ? held : (free.length ? free : [0, 1, 2, 3]);
    const k = pool[Math.random() * pool.length | 0];
    if (scene) scene.spinTo(k, onResult); else flat(k, onResult);
  });

  /* remote play: the room picks the letter, every screen spins the dreidel to land on it */
  const spinTo = (k, cb) => { SND.SFX.spin(); if (scene) scene.spinTo(k, cb); else flat(k, cb); };
  const setLit = (n, quiet) => scene && scene.setLit(n, quiet);
  const refresh = () => { renderBar(); };

  window.__sev = {
    showBetween, hideBetween, toast, t, ac: SND.ac, sfx, joinNames, glyph, showCard, setTitle, burst, fill, hud, pill, pcol, setLit, spinTo, refresh,
    get lang() { return I18N.lang; }, setLang: I18N.set,
  };
  renderList(); renderBar();
  window.__ready = true; dispatchEvent(new Event('sev-ready'));
})();
