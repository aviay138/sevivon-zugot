/* Hanukkah background music: an original music-box tune in a Jewish (freygish) mode, synthesised with Web Audio. */
(function () {
  const store = { get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const A = [[69,2],[70,1],[69,1],[67,1],[66,1],[67,2],[69,2],[66,1],[63,1],[62,2],[63,1],[66,1],[69,2],[67,1],[66,1],[63,1],[66,1],[62,2]];
  const B = [[74,2],[72,1],[70,1],[69,2],[70,2],[69,1],[67,1],[66,2],[67,1],[69,1],[70,1],[69,1],[67,1],[66,1],[63,1],[66,1],[67,1],[66,1],[62,2]];
  const BASS = [38,38,45,38,43,45,43,38];
  const EIGHTH = 60 / 104 / 2 * 1.0;
  let on = store.get('sevivon-music') === '1', timer = null, gain = null, t = 0, idx = 0, step = 0;
  const btn = () => document.getElementById('music');
  function sync() {
    const b = btn(); if (b) { b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); const l = (window.I18N && I18N.t) ? I18N.t(on ? 'musicOn' : 'musicOff') : ''; b.setAttribute('aria-label', l); b.title = l; }
  }
  function note(ac, m, when, len, vol, type) {
    const o = ac.createOscillator(), g = ac.createGain(), o2 = ac.createOscillator(), g2 = ac.createGain();
    o.type = type || 'triangle'; o.frequency.value = hz(m); o2.type = 'sine'; o2.frequency.value = hz(m + 12); g2.gain.value = .25;
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol, when + .008); g.gain.exponentialRampToValueAtTime(.0008, when + len);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(gain); o.start(when); o2.start(when); o.stop(when + len + .05); o2.stop(when + len + .05);
  }
  function schedule() {
    const ac = window.SND && SND.ac && SND.ac(); if (!ac || !gain) return;
    if (!window.SND.on || ac.state !== 'running') { t = 0; return; }
    if (!t || t < ac.currentTime) t = ac.currentTime + .05;
    while (t < ac.currentTime + .5) {
      const seq = idx % 2 ? B : A, n = seq[step], bars = seq === A ? 4 : 4;
      note(ac, n[0], t, n[1] * EIGHTH * 1.6, .07);
      let acc = 0; for (let i = 0; i < step; i++) acc += seq[i][1];
      if (acc % 6 === 0) note(ac, BASS[(idx % 2) * 4 + (acc / 6 | 0)] , t, EIGHTH * 5, .05, 'sine');
      t += n[1] * EIGHTH; step++;
      if (step >= seq.length) { step = 0; idx++; }
    }
  }
  function start() {
    const ac = window.SND && SND.ac && SND.ac(); if (!ac) return;
    if (!gain) { gain = ac.createGain(); gain.gain.value = 0; gain.connect(ac.destination); }
    ac.resume && ac.resume(); gain.gain.setTargetAtTime(.8, ac.currentTime, .3);
    if (!timer) timer = setInterval(schedule, 120);
  }
  function stop() { const ac = window.SND && SND.ac && SND.ac(); if (gain && ac) gain.gain.setTargetAtTime(0, ac.currentTime, .15); clearInterval(timer); timer = null; t = 0; }
  function set(v) { on = v; store.set('sevivon-music', v ? '1' : '0'); sync(); v ? start() : stop(); }
  document.addEventListener('DOMContentLoaded', () => {
    const b = btn(); if (b) b.addEventListener('click', () => set(!on));
    sync(); if (window.I18N && I18N.on) I18N.on(sync);
    if (on) { const go = () => { removeEventListener('pointerdown', go, true); if (on) start(); }; addEventListener('pointerdown', go, true); }
  });
  window.addEventListener('pagehide', () => stop());
})();
