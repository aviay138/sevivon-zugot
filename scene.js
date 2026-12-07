/* The 3D stage: a bevelled lapis dreidel with gold-leaf letters, a nine-branch hanukkiah that lights up as pairs are made,
   an engraved platter, sparks and rings. Everything is built here from primitives, no external models.
   SCENE.create(canvas, hooks) -> api, or null when WebGL is not available.
   hooks: busy(), remote(), onResult(k), tick(speed), land(k), glyph(k), header, footer */
(() => {
  const TAU = Math.PI * 2, QT = Math.PI / 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;
  const col = h => new THREE.Color(h).convertSRGBToLinear();
  const ease = t => 1 - Math.pow(1 - t, 3);

  function create(cv, hooks) {
    let R;
    try {
      R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (_) { return null; }
    if (!R.getContext()) return null;
    const DPR = Math.min(window.devicePixelRatio || 1, 2);
    R.setPixelRatio(DPR);
    R.setClearColor(0x000000, 0);
    R.outputEncoding = THREE.sRGBEncoding;
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = 1.12;
    R.shadowMap.enabled = true;
    R.shadowMap.type = THREE.PCFSoftShadowMap;
    const maxAniso = R.capabilities.getMaxAnisotropy();

    const S = new THREE.Scene();
    S.fog = new THREE.Fog(col('#0a1030'), 26, 56);
    const cam = new THREE.PerspectiveCamera(40, 1, .1, 200);

    /* ---------- image-based light: a tiny night sky with a few warm lamps, baked once ---------- */
    (() => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#223178'); g.addColorStop(.46, '#0d1538'); g.addColorStop(1, '#3a230c');
      x.fillStyle = g; x.fillRect(0, 0, 512, 256);
      [[128, 116, 80, '#ffb347'], [256, 104, 110, '#ffe3a8'], [392, 118, 70, '#ff8a3a'], [30, 150, 50, '#ffcf6e'], [482, 96, 46, '#a9bbff'], [330, 40, 60, '#6f86ff']]
        .forEach(([px, py, r, cc]) => { const rg = x.createRadialGradient(px, py, 0, px, py, r); rg.addColorStop(0, cc); rg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = rg; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill(); });
      const tx = new THREE.CanvasTexture(c); tx.mapping = THREE.EquirectangularReflectionMapping; tx.encoding = THREE.sRGBEncoding;
      const pm = new THREE.PMREMGenerator(R); S.environment = pm.fromEquirectangular(tx).texture; tx.dispose(); pm.dispose();
    })();

    /* ---------- lights ---------- */
    S.add(new THREE.HemisphereLight(col('#9db0ff'), col('#1a1030'), .5));
    const key = new THREE.SpotLight(col('#fff0d0'), 1.5, 40, .62, .85, 1);
    key.position.set(5.5, 11, 8); key.target.position.set(0, 1.6, 0); S.add(key, key.target);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0006; key.shadow.radius = 5;
    const rim = new THREE.DirectionalLight(col('#7f95ff'), .7); rim.position.set(-7, 5, -6); S.add(rim);
    const warm = new THREE.PointLight(col('#ffb347'), 1.5, 22, 1.2); warm.position.set(0, 3.6, -4); S.add(warm);
    const under = new THREE.PointLight(col('#ffc46b'), 1, 8, 1.5); under.position.set(0, .5, 1.7); S.add(under);

    /* ---------- materials ---------- */
    const goldMat = new THREE.MeshStandardMaterial({ color: col('#f3bb4a'), metalness: 1, roughness: .26, envMapIntensity: 1.25 });
    const goldDeep = new THREE.MeshStandardMaterial({ color: col('#c98a21'), metalness: 1, roughness: .4, envMapIntensity: 1 });
    const stageSide = new THREE.MeshStandardMaterial({ color: col('#0c1233'), metalness: .8, roughness: .35, envMapIntensity: .8 });

    /* ---------- the platter: an engraved night mat, the winning letter lights up ---------- */
    const matCv = document.createElement('canvas'); matCv.width = matCv.height = 1024;
    const matTex = new THREE.CanvasTexture(matCv); matTex.encoding = THREE.sRGBEncoding; matTex.anisotropy = maxAniso;
    let matHi = -1, matHiT = 0;
    const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];   // the way face k points when the dreidel rests at rotation 0: front, right, back, left
    function paintMat() {
      const x = matCv.getContext('2d'), N = 1024, C = N / 2;
      x.clearRect(0, 0, N, N);
      const bg = x.createRadialGradient(C, C, 20, C, C, C);
      bg.addColorStop(0, '#1a2766'); bg.addColorStop(.55, '#101a4d'); bg.addColorStop(1, '#090e2b');
      x.fillStyle = bg; x.beginPath(); x.arc(C, C, C, 0, TAU); x.fill();
      x.strokeStyle = 'rgba(244,190,79,.5)'; x.lineCap = 'round';
      [[.985, 4], [.94, 1.5], [.64, 1.5], [.6, 3]].forEach(([r, w]) => { x.lineWidth = w; x.beginPath(); x.arc(C, C, C * r, 0, TAU); x.stroke(); });
      x.lineWidth = 2; x.strokeStyle = 'rgba(244,190,79,.34)';
      for (let q = 0; q < 2; q++) { x.save(); x.translate(C, C); x.rotate(q * Math.PI / 4); const h = C * .56; x.strokeRect(-h, -h, h * 2, h * 2); x.restore(); }
      x.lineWidth = 1; x.strokeStyle = 'rgba(244,190,79,.16)';
      for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; x.beginPath(); x.moveTo(C + Math.cos(a) * C * .64, C + Math.sin(a) * C * .64); x.lineTo(C + Math.cos(a) * C * .94, C + Math.sin(a) * C * .94); x.stroke(); }
      x.fillStyle = 'rgba(244,190,79,.55)';
      for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, rr = C * .965; x.save(); x.translate(C + Math.cos(a) * rr, C + Math.sin(a) * rr); x.rotate(a + Math.PI / 4); x.fillRect(-6, -6, 12, 12); x.restore(); }
      // the four letters on the band, upright for the player (their tops point to the middle). The cap maps world (x,z) to canvas (C+z, C-x).
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 120px "Frank Ruhl Libre", serif'; x.fillStyle = 'rgba(244,190,79,.5)';
      for (let k = 0; k < 4; k++) {
        const [dx, dz] = DIRS[k];
        x.save(); x.translate(C + dz * C * .79, C - dx * C * .79); x.rotate(Math.atan2(-dz, -dx)); x.fillText(hooks.glyph(k), 0, 6); x.restore();
      }
      matTex.needsUpdate = true;
    }
    const glowMeshes = [0, 1, 2, 3].map(k => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const [dx, dz] = DIRS[k]; m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, Math.atan2(dx, dz), 0); m.position.set(dx * 5.92, .03, dz * 5.92); S.add(m); return m;
    });
    function paintGlows() {
      glowMeshes.forEach((m, k) => {
        const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
        const g = x.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,200,90,.85)'); g.addColorStop(.5, 'rgba(255,170,60,.28)'); g.addColorStop(1, 'rgba(255,150,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256);
        x.font = '900 130px "Frank Ruhl Libre", serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff1c4'; x.shadowColor = '#ffb040'; x.shadowBlur = 18; x.fillText(hooks.glyph(k), 128, 134);
        if (m.material.map) m.material.map.dispose(); m.material.map = new THREE.CanvasTexture(c); m.material.needsUpdate = true;
      });
    }
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.7, .34, 96), [stageSide, new THREE.MeshStandardMaterial({ map: matTex, metalness: .35, roughness: .5, envMapIntensity: .7, emissive: col('#1a2766'), emissiveIntensity: .35 }), stageSide]);
    stage.position.y = -.17; stage.receiveShadow = true; S.add(stage);
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(7.55, .06, 12, 160), goldMat); rimRing.rotation.x = Math.PI / 2; S.add(rimRing);

    /* ---------- the dreidel ---------- */
    function bevelBox(size, r, seg) {
      const g = new THREE.BoxGeometry(size, size, size, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal, h = size / 2 - r;
      const v = new THREE.Vector3(), q = new THREE.Vector3(), d = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); q.set(clamp(v.x, -h, h), clamp(v.y, -h, h), clamp(v.z, -h, h)); d.subVectors(v, q);
        if (d.lengthSq() > 1e-9) { d.normalize(); v.copy(q).addScaledVector(d, r); n.setXYZ(i, d.x, d.y, d.z); }
        p.setXYZ(i, v.x, v.y, v.z);
      }
      return g;
    }
    function plateArt(ch) {
      const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 512; return [c, c.getContext('2d')]; };
      const [cc, c] = mk(), [ce, e] = mk(), [co, o] = mk();
      // colour: lapis plate with a quiet star lattice, double gold frame, corner jewels
      const gr = c.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#2f52c8'); gr.addColorStop(1, '#14286f');
      c.fillStyle = gr; c.fillRect(0, 0, 512, 512);
      const vg = c.createRadialGradient(256, 256, 40, 256, 256, 380); vg.addColorStop(0, 'rgba(120,160,255,.28)'); vg.addColorStop(1, 'rgba(0,0,30,.35)'); c.fillStyle = vg; c.fillRect(0, 0, 512, 512);
      c.strokeStyle = 'rgba(190,210,255,.17)'; c.lineWidth = 2;
      for (let q = 0; q < 2; q++) { c.save(); c.translate(256, 256); c.rotate(q * Math.PI / 4); c.strokeRect(-170, -170, 340, 340); c.restore(); }
      c.beginPath(); c.arc(256, 256, 214, 0, TAU); c.stroke();
      o.fillStyle = 'rgb(0,150,0)'; o.fillRect(0, 0, 512, 512);
      e.fillStyle = '#000'; e.fillRect(0, 0, 512, 512);
      const frame = (ctx, a) => { ctx.strokeStyle = a; ctx.lineWidth = 9; ctx.strokeRect(24, 24, 464, 464); ctx.lineWidth = 3; ctx.strokeRect(46, 46, 420, 420); };
      frame(c, '#f6c65a'); frame(o, 'rgb(0,70,255)');
      [[24, 24], [488, 24], [24, 488], [488, 488]].forEach(([px, py]) => { [[c, '#ffe6a8'], [o, 'rgb(0,70,255)']].forEach(([ctx, f]) => { ctx.save(); ctx.translate(px, py); ctx.rotate(Math.PI / 4); ctx.fillStyle = f; ctx.fillRect(-13, -13, 26, 26); ctx.restore(); }); });
      const font = '900 330px "Frank Ruhl Libre", "Suez One", serif';
      [c, e, o].forEach(ctx => { ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; });
      c.fillStyle = 'rgba(0,10,50,.55)'; c.fillText(ch, 262, 286);                 // engraved shadow
      const lg = c.createLinearGradient(0, 110, 0, 410); lg.addColorStop(0, '#fff3cf'); lg.addColorStop(.5, '#ffd278'); lg.addColorStop(1, '#e6962e');
      c.fillStyle = lg; c.fillText(ch, 256, 278);
      e.fillStyle = '#ffa63a'; e.fillText(ch, 256, 278);
      o.fillStyle = 'rgb(0,70,255)'; o.fillText(ch, 256, 278);
      const T = (cv2, srgb) => { const t = new THREE.CanvasTexture(cv2); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = maxAniso; return t; };
      return { map: T(cc, true), emissiveMap: T(ce, true), orm: T(co, false) };
    }
    const faceMats = [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissive: 0xffffff, emissiveIntensity: .5, envMapIntensity: 1.1 }));
    let faceArt = [];
    function paintFaces(glyphs) {
      faceArt.forEach(a => { a.map.dispose(); a.emissiveMap.dispose(); a.orm.dispose(); });
      faceArt = glyphs.map(plateArt);
      faceMats.forEach((m, i) => { const a = faceArt[i]; m.map = a.map; m.emissiveMap = a.emissiveMap; m.roughnessMap = a.orm; m.metalnessMap = a.orm; m.needsUpdate = true; });
    }
    const wob = new THREE.Group(); S.add(wob);
    const spinG = new THREE.Group(); wob.add(spinG);
    const body = new THREE.Group(); body.position.y = 2.42; spinG.add(body);
    const cube = new THREE.Mesh(bevelBox(2, .15, 24), [faceMats[1], faceMats[3], goldMat, goldMat, faceMats[0], faceMats[2]]);
    cube.castShadow = true; body.add(cube);
    const tipGeo = new THREE.CylinderGeometry(1.33, .05, 1.55, 4, 1); tipGeo.rotateY(Math.PI / 4);
    const tip = new THREE.Mesh(tipGeo, goldMat); tip.position.y = -1.74; tip.castShadow = true; body.add(tip);
    const pt = new THREE.Mesh(new THREE.SphereGeometry(.085, 16, 12), goldMat); pt.position.y = -2.5; body.add(pt);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(.5, .56, .1, 32), goldDeep); collar.position.y = 1.03; body.add(collar);
    const stemPts = [[0, 0], [.34, 0], [.34, .06], [.22, .11], [.15, .2], [.14, .7], [.2, .78], [.2, .86], [.15, .94], [.15, 1.1], [.24, 1.2], [.31, 1.36], [.28, 1.52], [.16, 1.64], [0, 1.68]].map(([r, y]) => new THREE.Vector2(r, y));
    const stem = new THREE.Mesh(new THREE.LatheGeometry(stemPts, 28), goldMat); stem.position.y = 1.07; stem.castShadow = true; body.add(stem);
    // soft halo that appears when it spins fast: the "blur" of the faces
    const blurMat = new THREE.MeshBasicMaterial({ color: col('#ffd890'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const blur = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 1.7, 48, 1, true), blurMat); body.add(blur);
    // contact shadow under the point
    const shCv = document.createElement('canvas'); shCv.width = shCv.height = 128; { const x = shCv.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCv), transparent: true, depthWrite: false, fog: false }));
    contact.rotation.x = -Math.PI / 2; contact.position.y = .012; S.add(contact);

    /* ---------- the hanukkiah ---------- */
    const hk = new THREE.Group(); hk.position.set(0, 2.7, -6.4); S.add(hk);
    const brass = new THREE.MeshStandardMaterial({ color: col('#e0aa46'), metalness: 1, roughness: .32, envMapIntensity: 1.2 });
    const lathe = (pts, mat, seg = 40) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat);
    const foot = lathe([[0, 0], [1.5, 0], [1.55, .06], [1.4, .16], [1.0, .3], [.62, .5], [.4, .8], [.3, 1.1], [.22, 1.4]], brass); foot.castShadow = true; hk.add(foot);
    const shaft = lathe([[.2, 1.3], [.3, 1.45], [.3, 1.55], [.2, 1.65], [.17, 2.1], [.26, 2.2], [.26, 2.3], [.17, 2.4], [.15, 3.2], [.22, 3.3]], brass); hk.add(shaft);
    const CUP_Y = 2.85, X = [.95, 1.9, 2.85, 3.8];
    const tubeMat = brass;
    X.forEach((x, i) => [-1, 1].forEach(sd => {
      const path = new THREE.CubicBezierCurve3(new THREE.Vector3(0, 1.5 + i * .02, 0), new THREE.Vector3(sd * x * .55, .95 + i * .08, 0), new THREE.Vector3(sd * x, 1.2 + i * .1, 0), new THREE.Vector3(sd * x, CUP_Y - .08, 0));
      const m = new THREE.Mesh(new THREE.TubeGeometry(path, 40, .07 + (3 - i) * .004, 10, false), tubeMat); hk.add(m);
    }));
    const cream = () => new THREE.MeshStandardMaterial({ color: col('#f7efdc'), roughness: .55, emissive: col('#ff9a3a'), emissiveIntensity: 0 });
    // flame and halo textures
    const flameTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
      const g = x.createRadialGradient(32, 84, 2, 32, 84, 40); g.addColorStop(0, 'rgba(255,255,235,1)'); g.addColorStop(.3, 'rgba(255,214,110,.95)'); g.addColorStop(.7, 'rgba(255,128,30,.45)'); g.addColorStop(1, 'rgba(255,90,0,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(32, 4); x.bezierCurveTo(52, 44, 62, 70, 32, 118); x.bezierCurveTo(2, 70, 12, 44, 32, 4); x.fill(); return new THREE.CanvasTexture(c); })();
    const haloTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,200,110,.9)'); g.addColorStop(.35, 'rgba(255,150,50,.3)'); g.addColorStop(1, 'rgba(255,120,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    const candles = [];      // index 0 = the shamash, then 1..8 from the right-hand side of the screen
    function addCandle(x, y, isShamash) {
      const cup = lathe([[0, 0], [.2, .04], [.24, .14], [.16, .16]], brass, 20); cup.position.set(x, y - .12, 0); hk.add(cup);
      const mat = cream(), h = isShamash ? .8 : .7;
      const wax = new THREE.Mesh(new THREE.CylinderGeometry(.1, .105, h, 18), mat); wax.position.set(x, y + h / 2 + .02, 0); wax.castShadow = true; hk.add(wax);
      const wick = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .1, 6), new THREE.MeshBasicMaterial({ color: 0x15100a })); wick.position.set(x, y + h + .06, 0); hk.add(wick);
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }));
      fl.position.set(x, y + h + .38, 0); fl.scale.set(0, 0, 1); hk.add(fl);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 }));
      halo.position.copy(fl.position); halo.scale.set(0, 0, 1); hk.add(halo);
      const c = { x, top: y + h + .3, mat, fl, halo, lit: 0, want: 0, seed: rnd(0, 100), h };
      candles.push(c); return c;
    }
    addCandle(0, 3.0 + .15, true);
    [3.8, 2.85, 1.9, .95].forEach(x => addCandle(x, CUP_Y, false));    // right side, outermost first
    [-.95, -1.9, -2.85, -3.8].forEach(x => addCandle(x, CUP_Y, false)); // left side, inner to outer
    candles[0].want = 1;
    let litTarget = 0;
    function setLit(n, quiet) {
      n = clamp(n | 0, 0, 8);
      for (let i = 1; i <= 8; i++) {
        const c = candles[i], want = i <= n ? 1 : 0;
        if (want && !c.want) { c.want = 1; if (quiet) c.lit = 1; else { c.ignite = performance.now() + (i - litTarget - 1) * 220; c.pending = true; } }
        if (!want) { c.want = 0; c.pending = false; if (quiet) c.lit = 0; }
      }
      litTarget = n;
    }
    function flamePos(c) { return hk.localToWorld(new THREE.Vector3(c.x, c.top + .2, 0)); }

    /* ---------- sparks (one pool, additive) ---------- */
    const MP = 520, pPos = new Float32Array(MP * 3), pCol = new Float32Array(MP * 3), pSize = new Float32Array(MP), pAlpha = new Float32Array(MP);
    const pv = new Float32Array(MP * 3), pLife = new Float32Array(MP), pMax = new Float32Array(MP), pS0 = new Float32Array(MP), pG = new Float32Array(MP);
    let pHead = 0;
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
    pg.setAttribute('size', new THREE.BufferAttribute(pSize, 1)); pg.setAttribute('alpha', new THREE.BufferAttribute(pAlpha, 1));
    const pMat = new THREE.ShaderMaterial({
      uniforms: { pr: { value: DPR } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute float size;attribute float alpha;attribute vec3 color;varying float vA;varying vec3 vC;uniform float pr;void main(){vA=alpha;vC=color;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*pr*(700./-mv.z);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying float vA;varying vec3 vC;void main(){float d=length(gl_PointCoord-.5)*2.;float a=1.-smoothstep(0.,1.,d);a*=a;gl_FragColor=vec4(vC,a*vA);}',
    });
    const points = new THREE.Points(pg, pMat); points.frustumCulled = false; S.add(points);
    const SPARK = [[1, .86, .45], [1, .62, .22], [1, .95, .8], [1, .45, .15]];
    function emit(n, o, sp, life, size, grav, spread = 1, palette = SPARK) {
      for (let k = 0; k < n; k++) {
        const i = pHead; pHead = (pHead + 1) % MP;
        const a = rnd(0, TAU), up = rnd(-.15, 1) * spread, s = rnd(sp[0], sp[1]);
        pPos[i * 3] = o.x + rnd(-.05, .05); pPos[i * 3 + 1] = o.y; pPos[i * 3 + 2] = o.z + rnd(-.05, .05);
        pv[i * 3] = Math.cos(a) * s * (1 - Math.abs(up) * .4); pv[i * 3 + 1] = up * s + sp[0] * .3; pv[i * 3 + 2] = Math.sin(a) * s * (1 - Math.abs(up) * .4);
        const c = palette[(Math.random() * palette.length) | 0]; pCol[i * 3] = c[0]; pCol[i * 3 + 1] = c[1]; pCol[i * 3 + 2] = c[2];
        pLife[i] = pMax[i] = rnd(life * .6, life); pS0[i] = rnd(size * .6, size); pG[i] = grav;
      }
    }
    function stepParticles(dt) {
      for (let i = 0; i < MP; i++) {
        if (pLife[i] <= 0) { pAlpha[i] = 0; pSize[i] = 0; continue; }
        pLife[i] -= dt; const t = pLife[i] / pMax[i];
        pv[i * 3 + 1] -= pG[i] * dt; pv[i * 3] *= 1 - dt * .8; pv[i * 3 + 2] *= 1 - dt * .8;
        pPos[i * 3] += pv[i * 3] * dt; pPos[i * 3 + 1] += pv[i * 3 + 1] * dt; pPos[i * 3 + 2] += pv[i * 3 + 2] * dt;
        pAlpha[i] = Math.min(1, t * 2.2); pSize[i] = pS0[i] * (.4 + t * .8);
      }
      pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = pg.attributes.size.needsUpdate = pg.attributes.alpha.needsUpdate = true;
    }
    /* shock rings on the platter */
    const rings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 96), new THREE.MeshBasicMaterial({ color: col('#ffd37a'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.rotation.x = -Math.PI / 2; m.position.y = .03; S.add(m); return { m, t: 1 }; });
    let ringI = 0;
    function ring(big) { const r = rings[ringI++ % 2]; r.t = 0; r.big = big; }

    /* backdrop stars */
    const NS = 300, sp = new Float32Array(NS * 3); for (let i = 0; i < NS; i++) { sp[i * 3] = rnd(-18, 18); sp[i * 3 + 1] = rnd(0, 15); sp[i * 3 + 2] = rnd(-20, 4); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: col('#ffe2a8'), size: .075, transparent: true, opacity: .8, fog: false })); S.add(stars);

    /* ---------- spin controls ---------- */
    const DIST0 = 16.5; let th = rnd(0, TAU), w = 0, pitch = .3, dist = DIST0, drag = false, spun = false, lastT = 0, lx = 0, ly = 0;
    let amp = 0, ph = 0, settled = true, forcedK = null, onLand = null, boost = null, punch = 0, flash = 0, lastQ = Math.floor(th / QT);
    const pts = new Map(); let pinch0 = 0, dist0 = 0;
    let paused = false, idleT = 0;
    const pd = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    function kick(v) { if (hooks.busy() || boost || (!settled && Math.abs(w) > .02)) return false; hooks.moving && hooks.moving(true); boost = { v, t: .42 }; spun = true; settled = false; return true; }
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      w = 0; boost = null; drag = true; settled = false; lx = e.clientX; ly = e.clientY; lastT = performance.now(); if (pts.size === 2) { pinch0 = pd(); dist0 = dist; }
      hooks.touch && hooks.touch();
    });
    cv.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2) { dist = clamp(dist0 * pinch0 / Math.max(pd(), 1), 10, 26); return; }
      const k = 6 / Math.max(cv.clientWidth, 320), dx = (e.clientX - lx) * k, dy = (e.clientY - ly) * k;
      th += dx; w = w * .4 + dx * .6; pitch = clamp(pitch + dy * .6, .04, 1.05); if (Math.abs(w) > .12) spun = true;
      lx = e.clientX; ly = e.clientY; lastT = performance.now();
    });
    const up = e => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size === 1) { const p = [...pts.values()][0]; lx = p.x; ly = p.y; w = 0; return; }
      if (pts.size === 0) { drag = false; if (performance.now() - lastT > 90) w = 0; w = clamp(w, -.9, .9); }
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); dist = clamp(dist * (1 + e.deltaY * .001), 10, 26); }, { passive: false });
    const landAt = k => { const b = -k * QT; return b + TAU * Math.round((th - b) / TAU); };
    function spinTo(k, cb) { hooks.moving && hooks.moving(true); forcedK = k; onLand = cb; boost = { v: (Math.random() < .5 ? -1 : 1) * rnd(.45, .7), t: .42 }; spun = true; settled = false; }

    /* ---------- framing: keep the whole scene between the header and the footer, on any screen ---------- */
    const TOPW = new THREE.Vector3(), BOTW = new THREE.Vector3(0, -.05, 0), pvv = new THREE.Vector3();
    const scrY = (v, H) => (1 - pvv.copy(v).project(cam).y) / 2 * H;
    function layout() {
      const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
      R.setSize(W, H, false); cam.aspect = W / H;
      cam.position.set(0, 2.2 + Math.sin(.3) * DIST0, Math.cos(.3) * DIST0); cam.lookAt(0, 2.2, 0); cam.updateMatrixWorld(true);
      const hb = hooks.header.getBoundingClientRect().bottom + 10, ft = hooks.footer.getBoundingClientRect().top - 8;
      const portrait = W < H;
      let fov = portrait ? 42 : 32;
      // the menorah has to fit the width
      cam.fov = fov; cam.updateProjectionMatrix();
      let ms = 1;
      for (let i = 0; i < 8; i++) {
        hk.scale.setScalar(ms); hk.updateMatrixWorld(true);
        const a = new THREE.Vector3(-4.2 * ms, 3 * ms + 2.7, -6.4).project(cam), b = new THREE.Vector3(4.2 * ms, 3 * ms + 2.7, -6.4).project(cam);
        const span = (b.x - a.x) / 2;                       // share of the screen width the menorah uses
        if (span <= .93) break; ms *= .93 / span;
      }
      ms = clamp(ms, .35, 1); hk.scale.setScalar(ms); hk.updateMatrixWorld(true);
      TOPW.set(0, 2.7 + 5.1 * ms, -6.4);
      let dy = 0;
      for (let i = 0; i < 16; i++) {
        cam.fov = fov; cam.clearViewOffset(); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
        const t = scrY(TOPW, H), b = scrY(BOTW, H);
        if (b - t <= ft - hb || i === 15) { dy = ((hb + ft) / 2) - ((t + b) / 2); break; }
        fov += 2;
      }
      cam.clearViewOffset(); if (Math.abs(dy) > .5) cam.setViewOffset(W, H, 0, -dy, W, H);
      cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    }
    const ro = new ResizeObserver(layout); ro.observe(cv); ro.observe(hooks.header); ro.observe(hooks.footer);

    /* ---------- the loop ---------- */
    const clock = new THREE.Clock(); let tt = 0;
    const tmp = new THREE.Vector3();
    function settleNow() {
      th = forcedK === null ? Math.round(th / QT) * QT : landAt(forcedK); settled = true;
      const k = Math.round((((-th) % TAU + TAU) % TAU) / QT) % 4;
      punch = 1; flash = 1; ring(false); matHi = k; matHiT = 1;
      hooks.moving && hooks.moving(false); hooks.land && hooks.land(k);
      emit(26, tmp.set(0, .1, 0), [1.2, 3.2], 1.1, .22, 1.2, .35);
      if (spun) {
        spun = false;
        if (forcedK !== null) { const cb = onLand; forcedK = null; onLand = null; cb && cb(k); }
        else if (!hooks.remote()) hooks.onResult(k);
      }
    }
    function frame() {
      requestAnimationFrame(frame);
      const dt = Math.min(clock.getDelta(), .25); if (paused) return;
      tt += dt; const fr = dt * 60;
      if (boost) { w += (boost.v - w) * (1 - Math.pow(.78, fr)); boost.t -= dt; if (boost.t <= 0) boost = null; }
      if (!drag) {
        th += w * fr; if (!boost) w *= Math.pow(Math.abs(w) > .08 ? .992 : .975, fr);
        if (!boost && Math.abs(w) < .012 && !settled) {
          w = 0; const target = forcedK === null ? Math.round(th / QT) * QT : landAt(forcedK);
          th += (target - th) * (1 - Math.pow(.85, fr));
          if (Math.abs(target - th) < .002) settleNow();
        }
      }
      // a click on every quarter turn, as a wooden top would give
      const q = Math.floor(th / QT); if (q !== lastQ) { lastQ = q; hooks.tick && hooks.tick(Math.abs(w)); }
      const s = Math.abs(w), want = s > .012 ? .13 * (1 - clamp(s / .3, 0, 1)) + .015 : 0;
      amp += (want - amp) * .08; ph += dt * (4 + s * 20);
      punch = Math.max(0, punch - dt * 2.2); flash = Math.max(0, flash - dt * .7); matHiT = Math.max(0, matHiT - dt * .3);
      wob.rotation.x = amp * Math.sin(ph); wob.rotation.z = amp * Math.cos(ph); spinG.rotation.y = th;
      const sc = 1 + Math.sin(punch * Math.PI) * .055; body.scale.setScalar(sc);
      body.position.y = 2.42 + (s < .01 && !drag ? Math.sin(tt * 1.4) * .035 : 0) - Math.sin(Math.min(1, punch) * Math.PI) * .05;
      blurMat.opacity = clamp((s - .16) * .75, 0, .3);
      faceMats.forEach(m => { m.emissiveIntensity = .5; });
      const lk = Math.round((((-th) % TAU + TAU) % TAU) / QT) % 4; if (settled) faceMats[lk].emissiveIntensity = .5 + flash * 1.4;
      // idle camera drift
      idleT = drag || s > .02 ? 0 : idleT + dt;
      const sway = Math.sin(tt * .22) * .35 * clamp(idleT, 0, 1);
      cam.position.set(sway, 2.2 + Math.sin(pitch) * dist, Math.cos(pitch) * dist); cam.lookAt(0, 2.2, 0);
      // candles: ignite in order, flicker
      const nowMs = performance.now();
      for (let i = 0; i < candles.length; i++) {
        const c = candles[i];
        if (c.pending && nowMs >= c.ignite) { c.pending = false; c.lit = .001; c.pop = 1; hooks.ignite && hooks.ignite(i); emit(34, flamePos(c), [1.2, 3.4], 1.3, .2, .6, 1); }
        if (c.want && !c.pending) c.lit = Math.min(1, c.lit + dt * 1.6);
        else if (!c.want) c.lit = Math.max(0, c.lit - dt * 3);
        const L = ease(c.lit), fk = 1 + Math.sin(tt * 12 + c.seed) * .09 + Math.sin(tt * 23 + c.seed * 2) * .05;
        c.pop = Math.max(0, (c.pop || 0) - dt * 2.4);
        const over = 1 + Math.sin(Math.min(1, c.pop) * Math.PI) * .5;
        c.fl.material.opacity = L; c.fl.scale.set(.5 * L * over * (2 - fk), .88 * L * over * fk, 1);
        c.fl.position.y = c.top + .12 + .44 * L * fk * .5; c.fl.position.x = c.x + Math.sin(tt * 3 + c.seed) * .012;
        c.halo.material.opacity = .55 * L * (.85 + (fk - 1) * 1.5); c.halo.scale.setScalar(2.1 * L * over);
        c.halo.position.copy(c.fl.position);
        c.mat.emissiveIntensity = .55 * L;
        if (L > .6 && Math.random() < dt * 1.4) emit(1, flamePos(c), [.15, .35], 2.2, .1, -.25, .3);   // embers drift up
      }
      const litN = candles.reduce((a, c) => a + c.lit, 0);
      warm.intensity = 1.0 + litN * .14 + Math.sin(tt * 9) * .06; under.intensity = 1 + Math.min(s * 4, 1.2) + flash * 1.2;
      stars.rotation.y = tt * .006;
      rings.forEach(r => { if (r.t >= 1) { r.m.material.opacity = 0; return; } r.t = Math.min(1, r.t + dt * (r.big ? .55 : .9)); const e = ease(r.t); r.m.scale.setScalar((r.big ? 7.4 : 3.8) * e + .2); r.m.material.opacity = (1 - r.t) * (r.big ? .8 : .55); });
      glowMeshes.forEach((m, k) => { m.material.opacity = k === matHi ? matHiT * (.85 + Math.sin(tt * 6) * .15) : 0; });
      stepParticles(dt);
      R.render(S, cam);
    }
    requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => { paused = document.hidden; clock.getDelta(); });

    paintFaces([0, 1, 2, 3].map(hooks.glyph)); paintMat(); paintGlows(); setLit(0, true); layout();
    return {
      kick, spinTo, layout, setLit,
      glyphs() { paintFaces([0, 1, 2, 3].map(hooks.glyph)); paintMat(); paintGlows(); },
      burst() { ring(true); emit(90, tmp.set(0, 3.4, 0), [2.5, 6.5], 1.8, .3, 2.2, 1); emit(40, tmp.set(0, 5.2, 0), [1, 3], 2.2, .25, 1.2, 1); flash = 1.6; },
      ready: true,
    };
  }
  window.SCENE = { create };
})();
