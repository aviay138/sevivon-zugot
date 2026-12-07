/* Shared interface plumbing: language, sound, confetti, share sheet, confirm dialog, focus handling.
   Everything visible comes from content.js; the game itself is in game.js, the 3D stage in scene.js. */
(() => {
  const C = window.SEV_CONTENT, $ = id => document.getElementById(id);
  const URL_ = 'https://aviay138.github.io/sevivon-zugot/';
  const store = {
    get(k, d = null) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };
  window.SEV_STORE = store;

  /* ---------- language: Israeli (Hebrew) or International (English) ---------- */
  let lang = store.get('sevivon-lang', 'he');
  const qlang = new URLSearchParams(location.search).get('lang');
  if (qlang === 'en' || qlang === 'he') lang = qlang;
  if (!C[lang]) lang = 'he';
  const subs = [];
  const t = (k, v) => {
    let s = (C[lang].ui[k] ?? C.he.ui[k] ?? k);
    if (v) for (const n in v) s = s.split('{' + n + '}').join(v[n]);
    return s;
  };
  function apply() {
    const c = C[lang], root = document.documentElement;
    root.lang = lang; root.dir = c.dir; document.title = c.ui.docTitle;
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll('[data-tp]').forEach(e => { e.placeholder = t(e.dataset.tp); });
    document.querySelectorAll('[data-ta]').forEach(e => { e.setAttribute('aria-label', t(e.dataset.ta)); });
    document.querySelectorAll('[data-tt]').forEach(e => { e.title = t(e.dataset.tt); });
    document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    document.querySelectorAll('#plates i').forEach((e, i) => { e.textContent = c.letters[i]; });
    [['shint1', 'hintPress'], ['shint2', 'hintWait']].forEach(([id, k]) => {
      const [a, b] = t(k).split('{btn}'), e = $(id); e.textContent = '';
      const g = document.createElement('b'); g.textContent = t('spin'); e.append(a, g, b || '');
    });
    const rl = $('rules'); rl.textContent = ''; (c.ui.rules || []).forEach(x => { const li = document.createElement('li'); li.textContent = x; rl.append(li); });
    const st = $('stages'); st.textContent = '';
    c.stages.forEach(s => { const li = document.createElement('li'), b = document.createElement('b'), sp = document.createElement('span'); b.textContent = s.name; sp.textContent = s.blurb; li.append(b, sp); st.append(li); });
    const m = $('mute'); m.setAttribute('aria-label', t(SND.on ? 'soundOn' : 'soundOff')); m.title = t(SND.on ? 'mute' : 'unmute');
    subs.forEach(f => { try { f(lang); } catch (e) { console.error(e); } });
  }
  function setLang(l, keep) {
    if (!C[l] || l === lang) return;
    lang = l; if (keep !== false) store.set('sevivon-lang', l);
    apply();
  }
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));

  /* ---------- sound: short Web Audio effects, nothing is downloaded ---------- */
  const SND = { on: store.get('sevivon-mute') !== '1' };
  let AC = null, master = null, noise = null, lastTick = 0;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function ac() {
    if (!AC) {
      try {
        AC = new (window.AudioContext || window.webkitAudioContext)();
        master = AC.createGain(); master.gain.value = SND.on ? 1 : 0; master.connect(AC.destination);
        noise = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      } catch (_) { AC = null; }
    }
    if (AC && AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(m, tt, d, type, vol, slideTo) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(hz(m), tt); if (slideTo) o.frequency.exponentialRampToValueAtTime(hz(slideTo), tt + d);
    g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(vol, tt + .012); g.gain.exponentialRampToValueAtTime(.001, tt + d);
    o.connect(g); g.connect(master); o.start(tt); o.stop(tt + d + .05);
  }
  function hiss(tt, d, f0, f1, vol, q = 1.2) {
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = noise; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, tt); f.frequency.exponentialRampToValueAtTime(f1, tt + d);
    g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(vol, tt + d * .25); g.gain.exponentialRampToValueAtTime(.001, tt + d);
    s.connect(f); f.connect(g); g.connect(master); s.start(tt); s.stop(tt + d + .05);
  }
  const bell = (m, tt, v) => { tone(m, tt, 1.2, 'sine', v); tone(m + 12, tt, .55, 'sine', v * .4); tone(m + 19, tt, .28, 'sine', v * .15); };
  const SFX = {
    spin() { if (!ac()) return; const tt = AC.currentTime; hiss(tt, 1.1, 500, 2600, .06, .8); tone(52, tt, .5, 'sine', .05, 70); },
    tick(speed) { if (!AC) return; const now = performance.now(); if (now - lastTick < 60) return; lastTick = now; const tt = AC.currentTime, slow = 1 - Math.min(1, speed / .25); hiss(tt, .03, 3200, 2400, .05 + slow * .05, 3); tone(94 + (Math.random() * 3 | 0) * 2, tt, .05, 'triangle', .02 + slow * .03); },
    land() { if (!AC) return; const tt = AC.currentTime; tone(40, tt, .32, 'sine', .22, 30); hiss(tt, .12, 1800, 400, .1, 1); },
    ignite() { if (!AC) return; const tt = AC.currentTime; hiss(tt, .45, 700, 3400, .07, .9); bell(86 + (Math.random() * 3 | 0) * 2, tt + .08, .035); },
    letter() { if (!AC) return; bell(79, AC.currentTime, .07); },
    match() { if (!AC) return; const tt = AC.currentTime; [72, 76, 79, 84, 88].forEach((m, i) => bell(m, tt + .15 + i * .09, .08)); },
  };
  SND.set = on => { SND.on = on; store.set('sevivon-mute', on ? '0' : '1'); if (master) master.gain.setTargetAtTime(on ? 1 : 0, AC.currentTime, .02); apply(); };
  window.SND = Object.assign(SND, { ac, SFX });
  const buzz = ms => { try { if (SND.on && navigator.vibrate) navigator.vibrate(ms); } catch (_) {} };
  window.SND.buzz = buzz;
  $('mute').addEventListener('click', () => { ac(); SND.set(!SND.on); if (SND.on) SFX.letter(); });
  const syncMute = () => { $('snd-off').hidden = SND.on; $('snd-on').style.display = SND.on ? '' : 'none'; $('mute').setAttribute('aria-pressed', String(!SND.on)); };
  subs.push(syncMute);

  /* ---------- confetti: gold, flame and turquoise shards over the card ---------- */
  const fx = $('fx'), fctx = fx.getContext('2d'); let bits = [], fxOn = false;
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  function fxSize() { const d = Math.min(devicePixelRatio || 1, 2); fx.width = innerWidth * d; fx.height = innerHeight * d; fctx.setTransform(d, 0, 0, d, 0, 0); }
  addEventListener('resize', fxSize); fxSize();
  function confetti(x = innerWidth / 2, y = innerHeight * .3, n = 70) {
    if (calm.matches) return;
    const cols = ['#ffd278', '#f4be4f', '#ff7b2e', '#3fd0c9', '#fff1c4', '#ff6f91', '#9db0ff'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 9;
      bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 5, r: Math.random() * 6, vr: (Math.random() - .5) * .4, w: 5 + Math.random() * 7, h: 3 + Math.random() * 5, c: cols[i % cols.length], life: 1, star: Math.random() < .25 });
    }
    if (!fxOn) { fxOn = true; requestAnimationFrame(fxLoop); }
  }
  function fxLoop() {
    fctx.clearRect(0, 0, innerWidth, innerHeight);
    bits = bits.filter(b => b.life > 0 && b.y < innerHeight + 30);
    for (const b of bits) {
      b.vy += .32; b.vx *= .985; b.x += b.vx; b.y += b.vy; b.r += b.vr; b.life -= .008;
      fctx.save(); fctx.globalAlpha = Math.min(1, b.life * 2.5); fctx.translate(b.x, b.y); fctx.rotate(b.r); fctx.fillStyle = b.c;
      if (b.star) { fctx.beginPath(); for (let i = 0; i < 8; i++) { const rr = i % 2 ? b.w * .3 : b.w * .8, a = i / 8 * Math.PI * 2; fctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } fctx.fill(); }
      else fctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      fctx.restore();
    }
    if (bits.length) requestAnimationFrame(fxLoop); else { fxOn = false; fctx.clearRect(0, 0, innerWidth, innerHeight); }
  }

  /* ---------- sheets: focus goes in when one opens and back when it closes; the page behind is inert ---------- */
  const sheets = [...document.querySelectorAll('.sheet')];
  const topSheet = () => sheets.filter(s => !s.hidden).pop() || null;
  let returnTo = [];
  function sheetChanged(el) {
    const open = !el.hidden;
    if (open) {
      returnTo.push(document.activeElement);
      requestAnimationFrame(() => { const first = el.querySelector('input:not([type=hidden]),.gold:not(:disabled),.btn:not(:disabled)'); if (first && !el.hidden) { try { first.focus({ preventScroll: true }); } catch (_) {} } });
    } else if (returnTo.length) {
      const r = returnTo.pop(); if (r && document.contains(r) && !r.disabled && !r.hidden) { try { r.focus({ preventScroll: true }); } catch (_) {} }
    }
    const any = !!topSheet();
    document.querySelectorAll('header,footer,#c').forEach(e => { e.inert = any; });
    document.body.classList.toggle('modal', any);
  }
  const mo = new MutationObserver(ms => ms.forEach(m => sheetChanged(m.target)));
  sheets.forEach(s => mo.observe(s, { attributes: true, attributeFilter: ['hidden'] }));
  sheetChanged($('setup'));
  addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const s = topSheet(); if (!s) return;
    const f = [...s.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),summary,[tabindex="0"]')].filter(x => x.offsetParent !== null);
    if (!f.length) return;
    const a = document.activeElement, i = f.indexOf(a);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
  });

  /* ---------- confirm dialog (replaces the browser's) ---------- */
  window.sevConfirm = (msg, ok = t('ok'), no = t('cancel')) => new Promise(res => {
    const s = $('cfm'); $('cfmt').textContent = msg; $('cfmok').textContent = ok; $('cfmno').textContent = no;
    const end = v => { s.hidden = true; $('cfmok').onclick = $('cfmno').onclick = null; s.onclick = null; removeEventListener('keydown', esc); res(v); };
    const esc = e => { if (e.key === 'Escape') end(false); };
    $('cfmok').onclick = () => end(true); $('cfmno').onclick = () => end(false);
    s.onclick = e => { if (e.target === s) end(false); };
    addEventListener('keydown', esc); s.hidden = false;
  });

  /* ---------- footer height: keep the status line just above the buttons however they wrap ---------- */
  (() => { const f = document.querySelector('footer'), set = () => document.documentElement.style.setProperty('--fh', (f.offsetHeight + 12) + 'px'); new ResizeObserver(set).observe(f); set(); })();

  /* ---------- share ---------- */
  (() => {
    const sh = $('shsheet');
    const say = m => { const el = $('toast'); el.textContent = m; el.classList.remove('off'); clearTimeout(say.t); say.t = setTimeout(() => el.classList.add('off'), 2600); };
    const wa = () => { $('shwa').href = 'https://wa.me/?text=' + encodeURIComponent(t('shareText') + '\n' + URL_); }; wa(); subs.push(wa);
    async function share() {
      if (navigator.share) { try { await navigator.share({ title: t('shareTitle'), text: t('shareText'), url: URL_ }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
      sh.hidden = false;
    }
    async function copy() {
      const s = t('shareText') + '\n' + URL_; let ok = false;
      try { await navigator.clipboard.writeText(s); ok = true; } catch (_) {
        const ta = document.createElement('textarea'); ta.value = s; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0';
        document.body.append(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (_) {} ta.remove();
      }
      sh.hidden = true; say(ok ? t('copied') : t('copyFail'));
    }
    $('share').addEventListener('click', share); $('share2').addEventListener('click', share);
    $('shcopy').addEventListener('click', copy); $('shclose').addEventListener('click', () => { sh.hidden = true; });
    $('shwa').addEventListener('click', () => { sh.hidden = true; });
    sh.addEventListener('click', e => { if (e.target === sh) sh.hidden = true; });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !sh.hidden) sh.hidden = true; });
  })();

  window.I18N = { t, get lang() { return lang; }, set: setLang, on: f => subs.push(f), apply, C };
  window.FX = { confetti };
  apply();
})();
