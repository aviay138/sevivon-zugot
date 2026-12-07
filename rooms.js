/* Serverless remote play. The game server that used to run rooms is replaced by the browser of whoever opens the room:
   it runs the same room rules (logic.js), and the other players connect to it directly (WebRTC, through PeerJS).
   This file gives remote.js the same "fetch /room/..." and "WebSocket" surface it expects. */
(() => {
  const L = window.SEVLOGIC;
  const PREFIX = 'sevzug-', HOST_KEY = 'sevzug-host';
  const hosted = {};                 // room id -> HostRoom, for rooms this browser opens
  let guestPeer = null, guestReady = null;
  const jres = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

  class HostRoom {
    constructor(id, s, peer) { this.id = id; this.s = s; this.peer = peer; this.socks = new Set(); this.timer = null;
      peer.on('connection', c => this.accept(c));
      peer.on('disconnected', () => { try { peer.reconnect(); } catch {} });
    }
    accept(conn) {
      const sock = { pid: null, conn, send: str => { try { conn.send(str); } catch {} }, close: () => { try { conn.close(); } catch {} }, rate: { t: 0, n: 0 } };
      this.socks.add(sock);
      conn.on('data', d => this.onData(sock, d));
      conn.on('close', () => this.gone(sock));
      conn.on('error', () => this.gone(sock));
    }
    attach(sock) { this.socks.add(sock); return sock; }
    save() { try { localStorage.setItem(HOST_KEY, JSON.stringify({ id: this.id, s: this.s })); } catch {} }
    live() { return [...this.socks].filter(w => w.pid); }
    send(w, o) { w.send(JSON.stringify(o)); }
    broadcast(o) { const m = JSON.stringify(o); for (const w of this.live()) w.send(m); }
    commit(roster) {
      if (this.s.deleted) return this.destroy();
      this.save();
      if (roster) this.broadcast({ t: 'roster', r: L.roster(this.s) });
      this.broadcast(L.publicState(this.s, Date.now()));
      this.arm();
    }
    arm() { clearTimeout(this.timer); this.timer = setTimeout(() => this.alarm(), Math.max(50, Math.min(L.nextAlarm(this.s, Date.now()) - Date.now(), 2 ** 30))); }
    destroy() {
      const s = this.s, msg = s.movedTo ? { t: 'moved', id: s.movedTo } : { t: 'closed' };
      for (const w of this.socks) { this.send(w, msg); setTimeout(() => w.close(4000), 100); }
      clearTimeout(this.timer); delete hosted[this.id];
      try { const sv = JSON.parse(localStorage.getItem(HOST_KEY) || 'null'); if (sv && sv.id === this.id) localStorage.removeItem(HOST_KEY); } catch {}
      setTimeout(() => { try { this.peer.destroy(); } catch {} }, 600);
    }
    allow(w) { const now = Date.now(), b = w.rate; if (now - b.t > 10000) { b.t = now; b.n = 0; } return ++b.n <= 40; }
    onData(w, raw) {
      if (typeof raw !== 'string' || raw.length > 2000) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m.t === 'status') { const s = this.s; return w.send(JSON.stringify({ t: 'status', exists: !s.deleted, open: L.joinOpen(s, Date.now()), phase: s.phase, lang: s.lang || 'he' })); }
      if (!this.allow(w)) return this.send(w, { t: 'err', code: 'rate' });
      const s = this.s, now = Date.now();
      if (s.deleted) { this.send(w, { t: 'closed' }); return; }
      if (m.t === 'join') {
        const r = L.join(s, { name: m.name, pid: m.pid, token: m.token }, now);
        if (!r.ok) return this.send(w, { t: 'err', code: r.err });
        for (const o of this.socks) if (o !== w && o.pid === r.player.pid) { o.pid = null; o.close(4001); this.socks.delete(o); }
        w.pid = r.player.pid;
        this.send(w, { t: 'hello', pid: r.player.pid, token: r.player.token, name: r.player.name, rejoin: r.rejoin });
        return this.commit(true);
      }
      const pid = w.pid;
      if (!pid || !L.find(s, pid)) return this.send(w, { t: 'err', code: 'nojoin' });
      let r, roster = false;
      switch (m.t) {
        case 'start': r = L.start(s, pid, now); roster = true; break;
        case 'spin': r = L.spin(s, pid, now); break;
        case 'done': r = L.done(s, pid, now); break;
        case 'swap': r = L.swap(s, pid, now); break;
        case 'skip': r = L.skip(s, pid, now); break;
        case 'choose': r = L.choose(s, pid, m.v); break;
        case 'move': r = L.moveTo(s, pid, m.id); break;
        case 'kick': {
          r = L.kick(s, pid, m.pid, now); roster = true;
          if (r.ok) for (const o of this.socks) if (o.pid === m.pid) { this.send(o, { t: 'kicked' }); o.pid = null; setTimeout(() => o.close(4002), 100); }
          break;
        }
        case 'leave': r = L.leave(s, pid, now); roster = true; w.pid = null; setTimeout(() => w.close(1000), 100); break;
        default: return;
      }
      if (!r.ok) return this.send(w, { t: 'err', code: r.err });
      this.commit(roster);
    }
    gone(w) {
      this.socks.delete(w);
      const pid = w.pid; if (!pid) return;
      if ([...this.socks].some(o => o.pid === pid)) return;
      const s = this.s; if (s.deleted) return;
      if (L.disconnect(s, pid, Date.now())) this.commit(true);
    }
    alarm() {
      const s = this.s, now = Date.now(), before = s.players.length;
      const { removed } = L.tick(s, now);
      if (s.deleted) return this.destroy();
      for (const w of this.socks) if (removed.includes(w.pid)) { w.pid = null; w.close(4003); }
      this.commit(removed.length > 0 || before !== s.players.length);
    }
  }

  const openPeer = id => new Promise((res, rej) => {
    const p = id ? new Peer(id) : new Peer();
    const t = setTimeout(() => { try { p.destroy(); } catch {} rej(new Error('timeout')); }, 12000);
    p.on('open', () => { clearTimeout(t); res(p); });
    p.on('error', e => { clearTimeout(t); try { p.destroy(); } catch {} rej(e); });
  });

  // restore a room this browser opened before a reload (players get 60 seconds to come back)
  let restoring = null;
  try {
    const saved = JSON.parse(localStorage.getItem(HOST_KEY) || 'null');
    if (saved && saved.s && !saved.s.deleted && Date.now() < saved.s.hardUntil) {
      restoring = openPeer(PREFIX + saved.id).then(peer => {
        const h = new HostRoom(saved.id, saved.s, peer); hosted[saved.id] = h;
        for (const p of h.s.players) L.disconnect(h.s, p.pid, Date.now());
        h.save(); h.arm();
      }).catch(() => { try { localStorage.removeItem(HOST_KEY); } catch {} });
    } else localStorage.removeItem(HOST_KEY);
  } catch {}

  const getGuest = () => (guestReady ||= openPeer().then(p => (guestPeer = p)).catch(e => { guestReady = null; throw e; }));
  const dial = async id => {
    const p = await getGuest();
    return new Promise((res, rej) => {
      const c = p.connect(PREFIX + id, { reliable: true });
      const t = setTimeout(() => { try { c.close(); } catch {} rej(new Error('timeout')); }, 9000);
      c.on('open', () => { clearTimeout(t); res(c); });
      c.on('error', e => { clearTimeout(t); rej(e); });
    });
  };

  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (!u.startsWith('/room/')) return realFetch(url, opts);
    await restoring;
    if (u === '/room/new') {
      let lang = 'he'; try { lang = JSON.parse(opts.body || '{}').lang || 'he'; } catch {}
      for (let i = 0; i < 3; i++) {
        const id = L.randomId(24);
        try {
          const peer = await openPeer(PREFIX + id);
          const s = L.newRoom(id, Date.now(), L.JOIN_TTL, lang);
          const h = new HostRoom(id, s, peer); hosted[id] = h; h.save(); h.arm();
          return jres({ ok: true, id, joinUntil: s.joinUntil, lang: s.lang });
        } catch (e) { if (!e || e.type !== 'unavailable-id') break; }
      }
      return jres({ err: 'fail' }, 503);
    }
    const id = u.slice(6);
    const h = hosted[id];
    if (h) { const s = h.s; return s.deleted ? jres({ exists: false }, 404) : jres({ exists: true, open: L.joinOpen(s, Date.now()), phase: s.phase, lang: s.lang || 'he' }); }
    try {
      const c = await dial(id);
      const st = await new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('timeout')), 6000);
        c.on('data', d => { try { const m = JSON.parse(d); if (m.t === 'status') { clearTimeout(t); res(m); } } catch {} });
        c.send(JSON.stringify({ t: 'status' }));
      });
      try { c.close(); } catch {}
      return st.exists ? jres(st) : jres({ exists: false }, 404);
    } catch (e) {
      if (e && e.type === 'peer-unavailable') return jres({ exists: false }, 404);
      throw new TypeError('offline');
    }
  };

  // WebSocket look-alike for the room paths: readyState, send, close, onopen/onmessage/onclose
  const RealWS = window.WebSocket;
  window.WebSocket = function (url) {
    const m = /\/room\/([A-Za-z0-9_-]{24})\/ws$/.exec(String(url));
    if (!m) return new RealWS(...arguments);
    const id = m[1], ws = { readyState: 0, onopen: null, onmessage: null, onclose: null, conn: null, sock: null };
    const fireClose = code => { if (ws.readyState === 3) return; ws.readyState = 3; ws.onclose && ws.onclose({ code }); };
    ws.close = code => { if (ws.readyState === 3) return; if (ws.sock) { ws.sock.host.gone(ws.sock); } if (ws.conn) try { ws.conn.close(); } catch {} fireClose(code || 1000); };
    (async () => {
      await restoring;
      const h = hosted[id];
      if (h) {
        // I am the host: talk to the room directly
        const sock = { host: h, pid: null, rate: { t: 0, n: 0 }, send: str => { if (ws.readyState === 1) setTimeout(() => ws.onmessage && ws.onmessage({ data: str }), 0); }, close: code => { setTimeout(() => fireClose(code), 0); } };
        ws.sock = sock; ws.send = str => { if (str !== 'ping') setTimeout(() => h.onData(sock, str), 0); };
        h.attach(sock); ws.readyState = 1; ws.onopen && ws.onopen({});
        return;
      }
      try {
        const c = await dial(id);
        ws.conn = c;
        c.on('data', d => { if (ws.onmessage) ws.onmessage({ data: d }); });
        c.on('close', () => fireClose(1006));
        c.on('error', () => fireClose(1006));
        ws.send = str => { if (str !== 'ping' && c.open) c.send(str); };
        ws.readyState = 1; ws.onopen && ws.onopen({});
      } catch { fireClose(1006); }
    })();
    ws.send = () => {};
    return ws;
  };
})();
