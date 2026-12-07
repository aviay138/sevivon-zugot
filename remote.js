/* Remote play for the dreidel game. Off unless the page was opened with ?g=<room> or the
   "remote play" button was pressed; the single-device game never touches the network here.
   Names and nothing else go to the server; the server rolls the dreidel, picks the pair and draws the cards.
   The room has one language (chosen by whoever opens it); every screen in it switches to that language. */
(() => {
  const $ = id => document.getElementById(id);
  const t = (k, v) => I18N.t(k, v);
  const ID_RE = /^[A-Za-z0-9_-]{24}$/;
  const SITE = location.origin + location.pathname;
  const CREDS = 'sevivon-room', NAME = 'sevivon-name', AUTO = 'sevivon-autojoin';
  const qs = new URLSearchParams(location.search);
  const startId = qs.get('g');

  let R = null;           // the current room session
  let sev = null;         // hooks into the game (toast, spin animation…), ready after the 3D scene loads

  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
  const btn = (text, cls, onclick, extra = {}) => el('button', { type: 'button', className: 'btn ' + cls, textContent: text, onclick, ...extra });
  const getJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
  const setJSON = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const say = msg => (sev ? sev.toast('', msg) : null);
  const linkOf = id => SITE + '?g=' + id;
  const minutesLeft = ju => Math.max(0, Math.ceil((ju - Date.now()) / 60000));

  /* ---------------- the sheet ---------------- */
  const sheet = $('rsheet'), body = $('rbody'), head = $('rh');
  function show(title, ...nodes) {
    const old = body.querySelector('.rlist'), keep = head.textContent === title && old ? old.scrollTop : 0;
    head.textContent = title; body.replaceChildren(...nodes); sheet.hidden = false;
    const nl = body.querySelector('.rlist'); if (nl && keep) nl.scrollTop = keep;
  }
  function hideSheet() { sheet.hidden = true; if (R) R.view = null; }
  const p = (text, cls = '') => el('p', { textContent: text, className: cls });

  function toSingle() {
    if (sev) { sev.setLit(0, true); }
    // back to the ordinary single-device game: no room, no link in the address bar
    stop();
    window.__remote = null;
    document.body.classList.remove('remote');
    history.replaceState(null, '', SITE);
    sheet.hidden = true; $('card').hidden = true; $('rskip').hidden = true; $('cwait').hidden = true;
    document.querySelector('#card .acts').hidden = false;
    $('spin').disabled = false;
    $('shint1').hidden = false; $('shint2').hidden = true;
    $('setup').hidden = false;
    $('players').textContent = '';
    if (sev) sev.setTitle('title');
  }

  function nameForm(title, text, submitText, onName) {
    const input = el('input', { id: 'rname', maxLength: 18, placeholder: t('rYourName'), autocomplete: 'off', value: localStorage.getItem(NAME) || '' });
    input.setAttribute('aria-label', t('rYourName'));
    const err = p('', 'rerr');
    const form = el('form', { className: 'row' }, input, el('button', { type: 'submit', className: 'btn add', textContent: submitText }));
    form.onsubmit = e => {
      e.preventDefault();
      const n = input.value.replace(/\s+/g, ' ').trim();
      if (!n) { err.textContent = t('rNeedName'); input.focus(); return; }
      try { localStorage.setItem(NAME, n); } catch {}
      err.textContent = '';
      onName(n, err);
    };
    show(title, p(text), form, err, el('div', { className: 'rbtns' }, btn(t('rSingle'), 'soft', toSingle)));
    setTimeout(() => input.focus(), 50);
  }

  function expiredView(text = t('rExpired')) {
    setJSON(CREDS, null);
    if (R) R.view = 'msg';
    show(t('rExpiredTitle'), p(text),
      el('div', { className: 'rbtns' }, btn(t('rNewRemote'), 'gold', newRoomFlow), btn(t('rSingle'), 'soft', toSingle)));
  }

  function messageView(title, text) {
    if (R) R.view = 'msg';
    show(title, p(text), el('div', { className: 'rbtns' }, btn(t('rNewRemote'), 'gold', newRoomFlow), btn(t('rSingle'), 'soft', toSingle)));
  }

  /* ---------------- entry points ---------------- */
  function newRoomFlow() {
    stop();
    $('setup').hidden = true;
    nameForm(t('rTitle'), t('rIntro') + ' ' + t('rLangNote') + '.', t('rOpen'), async (name, err) => {
      const id = await createRoom(err);
      if (!id) return;
      history.replaceState(null, '', linkOf(id));
      connect(id, { name });
    });
  }

  async function createRoom(err) {
    try {
      await window.loadRemote();
      const r = await fetch('/room/new', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: I18N.lang }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.id) return j.id;
      if (err) err.textContent = r.status === 429 ? t('rRate') : t('rFail');
    } catch { if (err) err.textContent = t('rOffline'); }
    return null;
  }

  async function openLink(id) {
    $('setup').hidden = true;
    const saved = getJSON(CREDS);
    if (saved && saved.id === id && saved.pid) return connect(id, saved);         // my seat: rejoin, even after the hour
    const auto = (() => { try { return JSON.parse(sessionStorage.getItem(AUTO) || 'null'); } catch { return null; } })();
    try { sessionStorage.removeItem(AUTO); } catch {}
    show(t('rJoinTitle'), p(t('rChecking'), 'rnote'));
    let st;
    try {
      await window.loadRemote();
      const r = await fetch('/room/' + id);
      st = await r.json().catch(() => ({}));
      if (r.status === 404 || !st.exists) return expiredView();
    } catch { return messageView(t('rNoNet'), t('rNoNetText')); }
        if (!st.open) return expiredView();
    if (auto && auto.id === id && auto.name) {
      // came here from "new game with a new link": the host joins at once, everybody else a moment later
      show(t('rMoving'), p(t('rJoining'), 'rnote'));
      return setTimeout(() => connect(id, { name: auto.name }), auto.host ? 0 : 2500);
    }
    nameForm(t('rJoinTitle'), t('rJoinIntro'), t('rJoin'), name => connect(id, { name }));
  }

  /* ---------------- connection ---------------- */
  function stop() {
    if (!R) return;
    R.closing = true;
    clearInterval(R.ping); clearTimeout(R.retryT);
    try { R.ws && R.ws.close(1000); } catch {}
    R = null;
  }

  function connect(id, creds) {
    stop();
    R = { id, creds: { ...creds }, me: null, roster: [], st: null, lastSpin: null, anim: null, view: null, closing: false, tries: 0, lostAt: 0 };
    window.__remote = api;
    document.body.classList.add('remote');
    $('setup').hidden = true;
    open();
  }

  function open() {
    const r = R;
    const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/room/' + r.id + '/ws');
    r.ws = ws;
    ws.onopen = () => {
      if (R !== r) return;
      r.tries = 0;
      ws.send(JSON.stringify({ t: 'join', name: r.creds.name, pid: r.creds.pid, token: r.creds.token }));
      clearInterval(r.ping);
      r.ping = setInterval(() => { try { ws.send('ping'); } catch {} }, 25000); // answered by the edge, does not wake the room
    };
    ws.onmessage = e => { if (R === r && e.data !== 'pong') { try { onMsg(JSON.parse(e.data)); } catch {} } };
    ws.onclose = e => {
      if (R !== r || r.closing) return;
      clearInterval(r.ping);
      if (e.code === 4001) { r.closing = true; return messageView(t('rElsewhereT'), t('rElsewhere')); }
      if (e.code === 4003) { setJSON(CREDS, null); r.closing = true; return messageView(t('rLostT'), t('rLost')); }
      if (e.code === 4000 || e.code === 4002) return; // handled by the "closed" / "kicked" / "moved" message
      if (!r.me) { r.closing = true; return expiredView(t('rCantJoin')); }
      // dropped: try again for up to a minute, the seat waits for us that long
      if (!r.lostAt) r.lostAt = Date.now();
      if (Date.now() - r.lostAt > 58000) { r.closing = true; return messageView(t('rLostT'), t('rLostRetry')); }
      say(t('rReconnect'));
      r.retryT = setTimeout(() => { if (R === r) open(); }, Math.min(1000 * 2 ** r.tries++, 8000));
    };
  }

  function send(t, extra = {}) { try { R && R.ws && R.ws.readyState === 1 && R.ws.send(JSON.stringify({ t, ...extra })); } catch {} }

  const ERR = { name: 'eName', few: 'eFew', host: 'eHost', turn: 'eTurn', perm: 'ePerm', rate: 'eRate' };

  function onMsg(m) {
    const r = R;
    switch (m.t) {
      case 'hello':
        r.me = m.pid; r.lostAt = 0;
        r.creds = { name: m.name, pid: m.pid, token: m.token };
        setJSON(CREDS, { id: r.id, ...r.creds });
        if (m.rejoin) say(t('rWelcomeBack'));
        return;
      case 'roster': r.roster = m.r; return render();
      case 'st': {
        const first = r.st === null;
        if (m.lg && m.lg !== I18N.lang) I18N.set(m.lg, false);  // every screen in the room uses the room's language
        if (!first && m.rd > r.st.rd && m.ph !== 'lobby') r.newRound = m.rd;
        r.st = m;
        if (first || r.lastSpin === null) r.lastSpin = m.spin ? m.spin.n : 0;   // do not replay an old spin on arrival
        else if (m.spin && m.spin.n > r.lastSpin) { r.lastSpin = m.spin.n; animate(m.spin); }
        return render();
      }
      case 'err':
        if (!r.me && (m.code === 'expired' || m.code === 'gone')) { r.closing = true; try { r.ws.close(); } catch {} return expiredView(); }
        if (!r.me && m.code === 'name') { setJSON(CREDS, null); return nameForm(t('rJoinTitle'), t('rJoinIntro'), t('rJoin'), name => connect(r.id, { name })); }
        if (ERR[m.code]) say(t(ERR[m.code]));
        return render();
      case 'kicked':
        setJSON(CREDS, null); r.closing = true;
        return messageView(t('rKickedT'), t('rKicked'));
      case 'moved': {
        const host = r.st && r.st.host === r.me;
        try { sessionStorage.setItem(AUTO, JSON.stringify({ id: m.id, name: r.creds.name, host })); } catch {}
        setJSON(CREDS, null); r.closing = true;
        location.replace(linkOf(m.id));
        return;
      }
      case 'closed':
        setJSON(CREDS, null); r.closing = true;
        return messageView(t('rClosedT'), t('rClosed'));
    }
  }

  /* ---------------- the dreidel: every screen lands on the server's letter ---------------- */
  function animate(sp) {
    const r = R;
    if (r.anim) r.anim.finish();                 // a newer spin replaces one still turning
    let doneFlag = false;
    const finish = () => {
      if (doneFlag) return; doneFlag = true;
      if (R !== r) return;
      r.anim = null;
      const card = r.st && r.st.ph === 'card' && r.st.card && r.st.card.g[0] === sp.pid;
      if (sev) sev.sfx(card);
      if (card && sev) sev.burst();
      else if (sev && r.st && r.st.ph !== 'lobby') {
        const tail = t('noPair');
        sev.toast(sev.glyph(sp.k), t('letterOf', { name: nameOf(sp.pid) }) + ' · ' + tail);
      }
      r.spunAt = Date.now();
      render();
    };
    r.anim = { finish, k: sp.k };
    if (!sev || document.hidden) return finish();  // a hidden tab does not animate; show the result straight away
    sev.ac();
    sev.spinTo(sp.k, finish);
    setTimeout(finish, 9000);                    // never wait forever on a stalled animation
    render();
  }

  /* ---------------- drawing the game from the server state ---------------- */
  const nameOf = pid => (R.roster.find(x => x[0] === pid) || [, '?'])[1];
  const isHost = () => R.st && R.st.host === R.me;
  const letterOf = i => { const c = R.st && R.st.L[i]; return c && c !== '.' ? sev.glyph(+c) : ''; };

  function render() {
    const r = R;
    if (!r || !r.st || !sev) return;
    const st = r.st, me = r.me, animating = !!r.anim;

    // header: whose turn, and the players as pills (scrolls when there are many)
    const tk = st.ph === 'lobby' ? ['rTitle'] : animating ? ['rSpinning'] : st.ph === 'card' ? ['rMatch'] : st.ph === 'between' ? ['betweenT'] : st.ph === 'ended' ? ['endT']
      : st.cur === me ? ['rYourTurn'] : ['turnOf', nameOf(st.cur)];
    const title = I18N.lang + tk.join('|');
    if (r.title !== title) { r.title = title; sev.setTitle(tk[0], tk[1]); }
    const box = $('players');
    box.textContent = '';
    r.roster.forEach(([pid, name, on], i) => {
      const c = st.L && st.L[i], has = c && c !== '.';
      box.append(sev.pill({ name, letter: has ? +c : null, ci: i, now: pid === st.cur && st.ph === 'playing', off: !on, me: pid === me }));
    });
    sev.hud(st.ph === 'lobby' ? null : st.rd, st.sg);
    sev.setLit(Math.min(8, st.ph === 'card' ? Math.max(0, st.pc - 1) : st.pc), r.first !== false); r.first = false;
    // a new round (and stage) started: say so, after the result of the last spin
    if (r.newRound && !animating && st.ph === 'playing') {
      const n = r.newRound; r.newRound = 0;
      const sname = (I18N.C[I18N.lang].stages[st.sg] || {}).name || '';
      setTimeout(() => { if (R === r) say(t('newRound', { n, s: st.sg + 1, stage: sname })); }, Date.now() - (r.spunAt || 0) < 3000 ? 2900 : 400);
    }

    // buttons
    const myTurn = st.ph === 'playing' && st.cur === me && !animating;
    $('spin').disabled = !myTurn;
    $('shint1').hidden = !myTurn; $('shint2').hidden = myTurn;   // the hint above the buttons: press Spin now, or when your turn comes
    const cur = r.roster.find(x => x[0] === st.cur);
    $('rskip').hidden = !(isHost() && st.ph === 'playing' && cur && !cur[2] && !animating);
    $('turn').title = st.ph === 'playing' && cur && !cur[2] && !animating ? t('rOffTitle', { name: cur[1] }) : '';

    // card: shown to everybody once the dreidel has landed
    if (st.ph === 'card' && !animating) {
      const c = st.card, inGroup = c.g.includes(me);
      const a = nameOf(c.g[0]), b = c.g[1] ? nameOf(c.g[1]) : '';
      sev.showCard({ k: c.k, st: c.st, q: c.q, a, b, ca: r.roster.findIndex(x => x[0] === c.g[0]), cb: c.g[1] ? r.roster.findIndex(x => x[0] === c.g[1]) : 0, canAct: inGroup || isHost(), wait: t('waiting', { names: sev.joinNames([a, b].filter(Boolean)) }) });
    } else {
      $('card').hidden = true;
    }

    // between rounds: the host picks the next stage or another round
    if (st.ph === 'ended' && !animating) sev.showBetween({ st: st.sg, rd: 5, end: true });
    else if (st.ph === 'between' && !animating) sev.showBetween({ st: st.sg, rd: st.rd - 1, canAct: isHost(), wait: t('betweenWait', { name: nameOf(st.host) }) });
    else sev.hideBetween();

    // the room sheet: lobby, or the players list when opened. No stop between rounds: the next round just goes on.
    if (st.ph === 'lobby') lobbyView();
    else if (r.view === 'players') playersView();
    else if (r.view !== 'msg') sheet.hidden = true;
  }

  function playerList(withKick) {
    const st = R.st, ul = el('ul', { className: 'rlist' });
    R.roster.forEach(([pid, name, on]) => {
      const li = el('li', { className: on ? '' : 'off' }, el('span', { className: 'nm', textContent: name }));
      if (pid === st.host) li.append(el('span', { className: 'tag', textContent: t('rHostTag') }));
      if (pid === R.me) li.append(el('span', { className: 'tag me', textContent: t('rMe') }));
      if (!on) li.append(el('span', { className: 'tag', textContent: t('rConnecting') }));
      if (withKick && isHost() && pid !== R.me) {
        const b = btn(t('rKick'), '', async () => { if (await sevConfirm(t('rKickQ', { name }), t('rKick'))) send('kick', { pid }); });
        b.className = ''; b.setAttribute('aria-label', t('rKickLabel', { name }));
        li.append(b);
      }
      ul.append(li);
    });
    return ul;
  }

  function linkBlock() {
    const st = R.st, url = linkOf(R.id);
    if (!st.jo) return [p(t('rClosedJoin'), 'rnote')];
    const text = t('rInvite');
    const share = async () => {
      if (navigator.share) { try { await navigator.share({ title: t('shareTitle'), text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      copy();
    };
    const copy = async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(url); ok = true; } catch {}
      say(ok ? t('rCopied') : t('rCopyManual'));
    };
    const wa = el('a', { className: 'btn wa', href: 'https://wa.me/?text=' + encodeURIComponent(text + '\n' + url), target: '_blank', rel: 'noopener', textContent: t('wa') });
    return [
      p(t('rSendLink', { m: minutesLeft(st.ju) }), 'rnote'),
      el('p', { className: 'rlink' }, el('bdi', { textContent: url })),
      el('div', { className: 'rbtns' }, wa, btn(t('rShareLink'), 'add', share)),
    ];
  }

  function lobbyView() {
    const n = R.roster.length;
    const parts = [...linkBlock(), el('p', { className: 'rcount', textContent: n === 1 ? t('rOne') : t('rMany', { n }) }), playerList(true)];
    const acts = el('div', { className: 'rbtns' });
    if (isHost()) acts.append(btn(n < 2 ? t('rWaitMore') : t('go'), 'gold', () => send('start'), { disabled: n < 2 }));
    else acts.append(p(t('rWaitHost', { name: nameOf(R.st.host) }), 'rnote'));
    acts.append(btn(t('rLeave'), 'soft', leave));
    show(t('rTitle'), ...parts, acts);
  }

  function playersView() {
    const n = R.roster.length;
    const acts = el('div', { className: 'rbtns' }, btn(t('rBack'), 'gold', hideSheet));
    // host: start over in a new room with a new link (everybody here follows), e.g. after the hour to let more people join
    if (isHost()) acts.append(btn(t('rNewLink'), 'add', async () => {
      if (!(await sevConfirm(t('rNewLinkQ'), t('rNewLink')))) return;
      const id = await createRoom(null);
      if (id) send('move', { id }); else say(t('rNewLinkFail'));
    }));
    acts.append(btn(t('rLeave'), 'soft', leave));
    show(t('rPlayers'), ...(R.st.jo ? linkBlock() : []), el('p', { className: 'rcount', textContent: t('rCount', { n }) }), playerList(true), acts);
  }

  async function leave() {
    if (!(await sevConfirm(t('rLeaveQ'), t('rLeave')))) return;
    send('leave');
    setJSON(CREDS, null);
    sheet.hidden = true;
    setTimeout(toSingle, 200);   // let the leave message go out before the connection closes
  }

  const api = {
    send: (t, extra) => send(t, extra),
    spinClick: () => { if (R && R.st && R.st.ph === 'playing' && R.st.cur === R.me && !R.anim) { $('spin').disabled = true; send('spin'); } },
    newGame: () => { send('leave'); setJSON(CREDS, null); toSingle(); },
    openPlayers: () => { if (!R || !R.st) return; R.view = 'players'; render(); },
  };

  $('remote').addEventListener('click', () => { window.__remote = api; newRoomFlow(); });
  $('rskip').addEventListener('click', () => send('skip'));
  sheet.addEventListener('click', e => { if (e.target === sheet && R && R.view === 'players') hideSheet(); });

  // the game scene may take a moment; remote drawing waits for it, the link check does not
  const ready = () => { sev = window.__sev; render(); };
  I18N.on(() => { if (R) { R.title = null; render(); } });
  if (window.__sev && window.__sev.spinTo) ready(); else addEventListener('sev-ready', ready, { once: true });

  try { if (localStorage.getItem('sevzug-host')) window.loadRemote(); } catch {}   // a room this browser opened before a reload comes back
  if (startId !== null) {
    window.__remote = api;
    document.body.classList.add('remote');
    $('setup').hidden = true;
    if (ID_RE.test(startId)) openLink(startId); else expiredView();
  }
})();
