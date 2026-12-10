/* LeonCity – 3D-Figuren (three.js r128): Leon und die Sandmonster.
 * Nur Fabrikfunktionen, kein eigenes Rendern. Jede Figur ist eine THREE.Group mit
 *   .update(dt)            – Animation weiterlaufen lassen (Blinzeln, Glitzer, aktuelle Bewegung)
 *   .spiele(name, opts)    – Bewegung wählen (Zeit startet bei 0), .anim = { name, t }
 *   .dispose()             – Geometrien, Materialien und Texturen freigeben und aus der Szene nehmen
 * Leon:    LC_MODELLE.leon({ helm, tablet, srgb })
 *          Bewegungen: stehen, laufen, rennen, winken, jubeln, zaubern, springen, ducken, abklatschen
 *          (auch direkt aufrufbar als Pose-Funktion: leon.laufen(t) usw.), .gesicht("froh"|"lachen"|"staunen"|"konzentriert"|"ups"), .blick(x)
 *          .handR / .handL (Object3D, z. B. für getWorldPosition), .helm(bool), .tablet(bool)
 * Monster: LC_MODELLE.monster({ verzaubert, acc, huegel, srgb })
 *          Bewegungen: sitzen, auftauchen, abtauchen, wackeln, huepfen, kichern, getroffen, werfen, entzaubern, jubeln
 *          .verzaubert(bool), .zauber(0..1) (Stärke der Verzauberung), .gesicht("frech"|"kichern"|"oh"|"froh"), .zubehoer(acc), .handR
 * Partikel: LC_MODELLE.partikel({ max, additiv }) -> THREE.Points mit .emit({...}), .update(dt), .dispose()
 * Farben werden als sRGB angegeben und für einen Renderer mit outputEncoding = sRGBEncoding umgerechnet
 * (opts.srgb = false, falls der Renderer linear ausgibt). Leon schaut in +z-Richtung, Füße bei y = 0.
 */
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  const glatt = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, k) => a + (b - a) * k;

  // Sammelt alles, was später dispose() braucht
  function werkzeug(THREE, srgb) {
    const weg = [];
    const merk = x => { weg.push(x); return x; };
    const farbe = hex => { const c = new THREE.Color(hex); return srgb ? c.convertSRGBToLinear() : c; };
    const std = (hex, o) => merk(new THREE.MeshStandardMaterial(Object.assign({ color: farbe(hex), roughness: 0.7, metalness: 0 }, o || {})));
    const tex = (cv) => { const t = merk(new THREE.CanvasTexture(cv)); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 2; return t; };
    const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); return m; };
    const kugel = (r, ws, hs) => merk(new THREE.SphereGeometry(r, ws || 18, hs || 12));
    const zyl = (r1, r2, h, s) => merk(new THREE.CylinderGeometry(r1, r2, h, s || 14));
    function entsorgen(gruppe) {
      if (gruppe.parent) gruppe.parent.remove(gruppe);
      weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) {} });
      weg.length = 0;
    }
    return { merk, farbe, std, tex, mesh, kugel, zyl, entsorgen };
  }
  function leinwand(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

  // ======================================================================
  // Partikel (Glitzer, Sand, Herzchen) – ein Punkte-System mit eigenem Shader
  // typ 0 = weicher Punkt (Sand, Staub), 1 = Glitzerstern, 2 = Herz
  // ======================================================================
  function partikel(o) {
    const THREE = window.THREE; o = o || {};
    const MAX = o.max || 400;
    const pos = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3);
    const alp = new Float32Array(MAX), gr = new Float32Array(MAX), typ = new Float32Array(MAX), rot = new Float32Array(MAX);
    const leben = new Float32Array(MAX), leben0 = new Float32Array(MAX), schwer = new Float32Array(MAX), bremse = new Float32Array(MAX), gr0 = new Float32Array(MAX), wachs = new Float32Array(MAX);
    let frei = 0, aktiv = 0;
    const geo = new THREE.BufferGeometry();
    const A = {
      position: new THREE.BufferAttribute(pos, 3), aColor: new THREE.BufferAttribute(col, 3), aAlpha: new THREE.BufferAttribute(alp, 1),
      aSize: new THREE.BufferAttribute(gr, 1), aTyp: new THREE.BufferAttribute(typ, 1), aRot: new THREE.BufferAttribute(rot, 1)
    };
    Object.keys(A).forEach(k => { A[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, A[k]); });
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      blending: o.additiv ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 400 } },
      vertexShader: "uniform float uScale; attribute vec3 aColor; attribute float aAlpha; attribute float aSize; attribute float aTyp; attribute float aRot;" +
        "varying vec3 vC; varying float vA; varying float vT; varying float vR;" +
        "void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;" +
        " gl_PointSize = clamp(aSize*uScale/max(0.05,-mv.z), 1.0, 220.0); vC = aColor; vA = aAlpha; vT = aTyp; vR = aRot; }",
      fragmentShader: "varying vec3 vC; varying float vA; varying float vT; varying float vR;" +
        "void main(){ if (vA <= 0.0) discard; vec2 p = gl_PointCoord*2.0-1.0; p.y = -p.y;" +
        " float c = cos(vR), s = sin(vR); p = vec2(c*p.x - s*p.y, s*p.x + c*p.y); float a; vec3 f = vC;" +
        " if (vT < 0.5) { float d = length(p); a = 1.0 - smoothstep(0.55, 1.0, d); f = mix(vC, vC*1.15, 1.0 - d); }" +
        " else if (vT < 1.5) { float d = length(p); float kern = exp(-d*d*7.0); float kreuz = max(0.0, 1.0-abs(p.x)*9.0)*max(0.0,1.0-abs(p.y)) + max(0.0, 1.0-abs(p.y)*9.0)*max(0.0,1.0-abs(p.x));" +
        "   a = clamp(kern + kreuz*0.9, 0.0, 1.0); f = mix(vC, vec3(1.0), kern*0.6); }" +
        " else { vec2 q = p*1.25; q.y += 0.25; float x2 = q.x*q.x; float h = q.y; float v = x2 + h*h - 1.0; float k = v*v*v - x2*h*h*h;" +
        "   a = 1.0 - smoothstep(-0.02, 0.02, k); f = mix(vC, vec3(1.0), smoothstep(0.35, 0.0, length(q - vec2(-0.35, 0.35)))*0.6); }" +
        " if (a < 0.02) discard; gl_FragColor = vec4(f, a*vA); }"
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.renderOrder = o.additiv ? 6 : 5;
    const v2 = new THREE.Vector2();
    pts.onBeforeRender = function (renderer, scene, camera) {
      renderer.getDrawingBufferSize(v2);
      mat.uniforms.uScale.value = v2.y / (2 * Math.tan((camera.fov || 50) * Math.PI / 360)) / (camera.zoom ? 1 / camera.zoom : 1);
    };
    const c3 = new THREE.Color();
    pts.emit = function (e) {
      const i = frei; frei = (frei + 1) % MAX;
      pos[i * 3] = e.x || 0; pos[i * 3 + 1] = e.y || 0; pos[i * 3 + 2] = e.z || 0;
      vel[i * 3] = e.vx || 0; vel[i * 3 + 1] = e.vy || 0; vel[i * 3 + 2] = e.vz || 0;
      if (Array.isArray(e.farbe)) { col[i * 3] = e.farbe[0]; col[i * 3 + 1] = e.farbe[1]; col[i * 3 + 2] = e.farbe[2]; }
      else { c3.set(e.farbe || "#ffffff"); col[i * 3] = c3.r; col[i * 3 + 1] = c3.g; col[i * 3 + 2] = c3.b; }
      leben[i] = leben0[i] = e.leben || 1; gr[i] = gr0[i] = e.groesse || 0.1; typ[i] = e.typ || 0; rot[i] = e.dreh || 0;
      schwer[i] = e.schwerkraft || 0; bremse[i] = e.bremse == null ? 1 : e.bremse; wachs[i] = e.wachsen || 0; alp[i] = 1;
      aktiv = MAX;
      return i;
    };
    pts.update = function (dt) {
      if (!aktiv) return;
      let lebt = 0;
      for (let i = 0; i < MAX; i++) {
        if (alp[i] <= 0) continue;
        leben[i] -= dt;
        if (leben[i] <= 0) { alp[i] = 0; continue; }
        lebt++;
        const j = i * 3, b = Math.pow(bremse[i], dt);
        vel[j] *= b; vel[j + 1] = vel[j + 1] * b - schwer[i] * dt; vel[j + 2] *= b;
        pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
        const rest = leben[i] / leben0[i];
        alp[i] = Math.min(1, rest * 2.2) * (typ[i] === 1 ? 0.75 + 0.25 * Math.sin(i * 1.7 + leben[i] * 25) : 1);
        gr[i] = gr0[i] * (1 + wachs[i] * (1 - rest));
        if (typ[i] === 2) rot[i] = Math.sin(leben[i] * 4 + i) * 0.3;
      }
      aktiv = lebt ? MAX : 0;
      A.position.needsUpdate = A.aColor.needsUpdate = A.aAlpha.needsUpdate = A.aSize.needsUpdate = A.aTyp.needsUpdate = A.aRot.needsUpdate = true;
    };
    pts.dispose = function () { if (pts.parent) pts.parent.remove(pts); geo.dispose(); mat.dispose(); };
    return pts;
  }

  // ======================================================================
  // Leon
  // ======================================================================
  const HAUT = "#c98a62", HAUT_SCH = "#b0704c", HAAR = "#1a1726", HAAR_SEITE = "#3a3242";
  const HOODIE = "#151d40", HOODIE_HELL = "#1f2a58", HOODIE_DUNKEL = "#10173a", JEANS = "#2f5596", JEANS_HELL = "#4d74b8", JEANS_NAHT = "#e9b24a";

  function gesichtLeon(g, w, h, o) {
    // Leinwand deckt die Vorderseite des Kopfes ab: x = Seite (links = von vorn gesehen links), y = von der Stirn bis zum Kinn
    g.clearRect(0, 0, w, h);
    const cx = w / 2, ey = 200, ex = 108, aus = o.ausdruck, zu = o.zu, blick = o.blick || 0;
    // Bäckchen
    [-1, 1].forEach(s => {
      const r = g.createRadialGradient(cx + s * 150, 300, 4, cx + s * 150, 300, 52);
      r.addColorStop(0, "rgba(255,110,110,.55)"); r.addColorStop(1, "rgba(255,120,110,0)");
      g.fillStyle = r; g.fillRect(cx + s * 150 - 60, 240, 120, 120);
    });
    // Augenbrauen
    g.strokeStyle = HAAR; g.lineCap = "round"; g.lineWidth = 19;
    [-1, 1].forEach(s => {
      const hoch = aus === "staunen" ? -26 : aus === "konzentriert" ? 8 : aus === "ups" ? -12 : 0;
      const schraeg = aus === "konzentriert" ? 14 : aus === "ups" ? -10 : 0;
      g.beginPath();
      g.moveTo(cx + s * (ex - 40), ey - 66 + hoch + schraeg);
      g.quadraticCurveTo(cx + s * ex, ey - 84 + hoch, cx + s * (ex + 44), ey - 66 + hoch - schraeg * 0.3);
      g.stroke();
    });
    // Augen
    [-1, 1].forEach(s => {
      const x = cx + s * ex;
      if (aus === "ups") { // fest zugekniffen: > <
        g.strokeStyle = "#2a2030"; g.lineWidth = 11; g.beginPath();
        g.moveTo(x - s * 30, ey - 22); g.lineTo(x + s * 18, ey); g.lineTo(x - s * 30, ey + 22); g.stroke(); return;
      }
      if (zu > 0.6) { // Blinzeln: geschlossener Bogen mit Wimpern
        g.strokeStyle = "#2a2030"; g.lineWidth = 10; g.beginPath(); g.moveTo(x - 40, ey + 4); g.quadraticCurveTo(x, ey + 26, x + 40, ey + 4); g.stroke(); return;
      }
      const ry = (aus === "lachen" ? 44 : 58) * (1 - zu * 0.8), rx = 48;
      g.save();
      g.beginPath(); g.ellipse(x, ey, rx, ry, 0, 0, TAU); g.fillStyle = "#ffffff"; g.fill();
      g.clip();
      const ix = x + blick * 14 + s * 2, iy = ey + 6;
      g.fillStyle = "#4a3128"; g.beginPath(); g.arc(ix, iy, 36, 0, TAU); g.fill();
      g.fillStyle = "#16111d"; g.beginPath(); g.arc(ix, iy, 22, 0, TAU); g.fill();
      g.fillStyle = "#ffffff"; g.beginPath(); g.arc(ix - 13, iy - 15, 14, 0, TAU); g.fill();
      g.beginPath(); g.arc(ix + 15, iy + 13, 6.5, 0, TAU); g.fill();
      g.fillStyle = "rgba(255,200,120,.45)"; g.beginPath(); g.arc(ix, iy, 33, 0.2, 1.4); g.lineTo(ix, iy); g.fill();
      // Oberlid (Schatten) für weichen Blick
      g.fillStyle = "rgba(176,112,76,.5)"; g.fillRect(x - rx, ey - ry - 2, rx * 2, 12);
      if (aus === "lachen") { g.fillStyle = HAUT; g.beginPath(); g.ellipse(x, ey + ry + 18, rx + 6, 30, 0, 0, TAU); g.fill(); }
      g.restore();
      g.strokeStyle = "#2a2030"; g.lineWidth = 7; g.beginPath(); g.ellipse(x, ey, rx, ry, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    });
    // Mund
    const my = 330;
    g.lineCap = "round"; g.lineJoin = "round";
    if (aus === "lachen" || aus === "jubel") {
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.moveTo(cx - 70, my - 14); g.quadraticCurveTo(cx, my - 4, cx + 70, my - 14); g.quadraticCurveTo(cx + 50, my + 62, cx, my + 64); g.quadraticCurveTo(cx - 50, my + 62, cx - 70, my - 14); g.fill();
      g.save(); g.clip();
      g.fillStyle = "#ffffff"; g.fillRect(cx - 70, my - 20, 140, 26);
      g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 58, 38, 22, 0, 0, TAU); g.fill();
      g.restore();
    } else if (aus === "staunen") {
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.ellipse(cx, my + 8, 24, 30, 0, 0, TAU); g.fill();
      g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 24, 14, 9, 0, 0, TAU); g.fill();
    } else if (aus === "ups") {
      g.strokeStyle = "#7a2b3a"; g.lineWidth = 11; g.beginPath(); g.moveTo(cx - 48, my + 10);
      for (let k = 1; k <= 4; k++) g.lineTo(cx - 48 + k * 24, my + 10 + (k % 2 ? -12 : 0)); g.stroke();
    } else if (aus === "konzentriert") {
      g.strokeStyle = "#7a2b3a"; g.lineWidth = 12; g.beginPath(); g.moveTo(cx - 44, my + 6); g.quadraticCurveTo(cx + 6, my + 24, cx + 52, my - 6); g.stroke();
    } else { // froh: breites, freundliches Lächeln mit Zähnchen
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.moveTo(cx - 78, my - 10); g.quadraticCurveTo(cx, my + 8, cx + 78, my - 10); g.quadraticCurveTo(cx + 48, my + 50, cx, my + 52); g.quadraticCurveTo(cx - 48, my + 50, cx - 78, my - 10); g.fill();
      g.save(); g.clip(); g.fillStyle = "#ffffff"; g.fillRect(cx - 78, my - 22, 156, 27); g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 50, 34, 18, 0, 0, TAU); g.fill(); g.restore();
      g.strokeStyle = "rgba(160,80,70,.55)"; g.lineWidth = 5;
      g.beginPath(); g.arc(cx - 88, my - 14, 11, -0.4, 1.2); g.stroke();
      g.beginPath(); g.arc(cx + 88, my - 14, 11, Math.PI - 1.2, Math.PI + 0.4); g.stroke();
    }
  }

  // Kurze Haare: Kugel, die nur oberhalb des Haaransatzes bleibt (vorn Stirn frei, seitlich bis übers Ohr, hinten bis zum Nacken).
  // Oben etwas mehr Volumen, an den Seiten heller ausrasiert (Fade).
  function haarGeo(THREE, KR, W) {
    const geo = W.merk(new THREE.SphereGeometry(KR, 72, 48));
    const p = geo.attributes.position, n = p.count, drin = new Uint8Array(n), col = new Float32Array(n * 3);
    const dunkel = W.farbe(HAAR), seite = W.farbe(HAAR_SEITE), tmp = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = p.getX(i) / KR, y = p.getY(i) / KR, z = p.getZ(i) / KR;
      const phi = Math.abs(Math.atan2(x, z)); // 0 = vorn, PI = hinten
      // Haaransatz: vorn hoch (Stirn), an den Schläfen tiefer, über den Ohren, hinten im Nacken
      const grenze = phi < 0.55 ? 0.5 - phi * 0.12 : phi < 1.35 ? mix(0.43, 0.16, glatt((phi - 0.55) / 0.8)) : mix(0.16, -0.42, glatt((phi - 1.35) / 1.3));
      const ueber = y - grenze;
      const dicke = 1.028 + 0.07 * glatt((y - 0.35) / 0.6) + 0.02 * glatt(ueber / 0.3);
      drin[i] = ueber > -0.12 ? 1 : 0;
      if (ueber < 0) { // auf den Haaransatz hochschieben: glatte Kante statt Treppenstufen
        const hr = Math.sqrt(Math.max(0, 1 - grenze * grenze)), w = Math.atan2(x, z);
        p.setXYZ(i, Math.sin(w) * hr * KR * dicke, grenze * KR * dicke, Math.cos(w) * hr * KR * dicke);
      } else p.setXYZ(i, p.getX(i) * dicke, p.getY(i) * dicke, p.getZ(i) * dicke);
      tmp.copy(seite).lerp(dunkel, glatt(ueber / 0.28) * (phi > 0.6 ? 1 : 0) + (phi <= 0.6 ? 1 : 0));
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    const idx = geo.index.array, neu = [];
    for (let k = 0; k < idx.length; k += 3) if (drin[idx[k]] && drin[idx[k + 1]] && drin[idx[k + 2]]) neu.push(idx[k], idx[k + 1], idx[k + 2]);
    geo.setIndex(neu); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    return geo;
  }

  function kroneForm(THREE) {
    // wie auf dem Hoodie: drei Zacken, Kugeln auf den Spitzen
    const s = new THREE.Shape(), b = 0.075, h = 0.06;
    s.moveTo(-b, 0); s.lineTo(-b - 0.008, h); s.lineTo(-b * 0.45, h * 0.52); s.lineTo(0, h * 1.18); s.lineTo(b * 0.45, h * 0.52); s.lineTo(b + 0.008, h); s.lineTo(b, 0); s.lineTo(-b, 0);
    return s;
  }

  function leon(opts) {
    const THREE = window.THREE; opts = opts || {};
    const W = werkzeug(THREE, opts.srgb !== false);
    const { std, mesh, kugel, zyl, merk } = W;
    const root = new THREE.Group(); root.name = "Leon";

    const mHaut = std(HAUT, { roughness: 0.55 }), mHoodie = std(HOODIE, { roughness: 0.85 }), mHoodieH = std(HOODIE_HELL, { roughness: 0.85 }), mHoodieD = std(HOODIE_DUNKEL, { roughness: 0.9 });
    const mJeans = std(JEANS, { roughness: 0.8 }), mJeansH = std(JEANS_HELL, { roughness: 0.85 }), mWeiss = std("#ffffff", { roughness: 0.45 }), mSohle = std("#e6e4ef", { roughness: 0.6 });
    const mHaar = std(HAAR, { roughness: 0.6 }), mHaarS = std(HAAR_SEITE, { roughness: 0.8 });
    const mGold = std("#ffc531", { metalness: 0.85, roughness: 0.28, emissive: W.farbe("#ff9d00"), emissiveIntensity: 0.18 });
    const mNaht = std(JEANS_NAHT, { roughness: 0.6 });

    const koerper = new THREE.Group(); root.add(koerper);
    const huefte = new THREE.Group(); huefte.position.y = 0.6; koerper.add(huefte);

    // Becken (Jeans)
    const becken = mesh(zyl(0.17, 0.155, 0.13, 18), mJeans, 0, 0.0, 0); becken.scale.z = 0.7; huefte.add(becken);
    const guertel = mesh(zyl(0.172, 0.172, 0.025, 18), mJeansH, 0, 0.055, 0); guertel.scale.z = 0.7; huefte.add(guertel);

    // Beine
    function bein(seite) {
      const b = new THREE.Group(); b.position.set(seite * 0.085, -0.02, 0); huefte.add(b);
      const ob = mesh(zyl(0.082, 0.07, 0.27, 14), mJeans, 0, -0.125, 0); b.add(ob);
      const naht = mesh(zyl(0.004, 0.004, 0.25, 4), mNaht, seite * 0.074, -0.125, 0); naht.rotation.z = seite * 0.04; b.add(naht);
      const knie = new THREE.Group(); knie.position.y = -0.25; b.add(knie);
      knie.add(mesh(kugel(0.07, 14, 10), mJeans));
      const ub = mesh(zyl(0.068, 0.066, 0.2, 14), mJeans, 0, -0.1, 0); knie.add(ub);
      const umschlag = mesh(zyl(0.074, 0.074, 0.045, 14), mJeansH, 0, -0.205, 0); knie.add(umschlag);
      const fuss = new THREE.Group(); fuss.position.y = -0.25; knie.add(fuss);
      // Sneaker: weiß, rundlich, helle Sohle
      const schuh = mesh(kugel(1, 18, 12), mWeiss, 0, 0.0, 0.04); schuh.scale.set(0.074, 0.06, 0.135); fuss.add(schuh);
      const kappe = mesh(kugel(1, 14, 10), mWeiss, 0, -0.012, 0.11); kappe.scale.set(0.07, 0.05, 0.07); fuss.add(kappe);
      const sohle = mesh(kugel(1, 18, 8), mSohle, 0, -0.04, 0.04); sohle.scale.set(0.08, 0.022, 0.15); fuss.add(sohle);
      const zunge = mesh(kugel(1, 10, 8), mSohle, 0, 0.045, 0.045); zunge.scale.set(0.04, 0.025, 0.06); fuss.add(zunge);
      const streifen = mesh(kugel(1, 10, 6), mSohle, seite * 0.066, 0.0, 0.03); streifen.scale.set(0.012, 0.028, 0.07); fuss.add(streifen);
      return { b, knie, fuss };
    }
    const BL = bein(1), BR = bein(-1);

    // Rumpf: Hoodie
    const rumpf = new THREE.Group(); rumpf.position.y = 0.04; huefte.add(rumpf);
    const profil = [[0.0, 0.0], [0.185, 0.0], [0.2, 0.03], [0.212, 0.1], [0.212, 0.22], [0.206, 0.32], [0.19, 0.38], [0.15, 0.425], [0.08, 0.45], [0.0, 0.455]].map(p => new THREE.Vector2(p[0], p[1]));
    const torso = mesh(merk(new THREE.LatheGeometry(profil, 22)), mHoodie); torso.scale.z = 0.72; rumpf.add(torso);
    const bund = mesh(zyl(0.198, 0.192, 0.05, 22), mHoodieD, 0, 0.02, 0); bund.scale.z = 0.74; rumpf.add(bund);
    // Bauchtasche
    const taschenForm = new THREE.Shape();
    taschenForm.moveTo(-0.12, 0); taschenForm.lineTo(0.12, 0); taschenForm.lineTo(0.09, 0.11); taschenForm.lineTo(-0.09, 0.11); taschenForm.lineTo(-0.12, 0);
    const tasche = mesh(merk(new THREE.ExtrudeGeometry(taschenForm, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.01, bevelSegments: 2 })), mHoodieH, 0, 0.06, 0.137);
    tasche.rotation.x = -0.12; rumpf.add(tasche);
    // goldene Krone auf der Brust
    const krone = mesh(merk(new THREE.ExtrudeGeometry(kroneForm(THREE), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2 })), mGold, 0, 0.245, 0.145);
    krone.rotation.x = -0.18; rumpf.add(krone);
    [-0.082, 0, 0.082].forEach((x, i) => { const p = mesh(kugel(0.011, 8, 6), mGold, x, 0.245 + (i === 1 ? 0.074 : 0.064), 0.152 - (i === 1 ? 0.014 : 0.012)); rumpf.add(p); });
    // Kragen, Kapuze, Kordeln
    const kragen = mesh(merk(new THREE.TorusGeometry(0.085, 0.032, 8, 18)), mHoodieH, 0, 0.43, 0.005); kragen.rotation.x = Math.PI / 2 - 0.15; kragen.scale.set(1, 1.1, 1); rumpf.add(kragen);
    const kapuze = mesh(kugel(1, 16, 10), mHoodieH, 0, 0.42, -0.1); kapuze.scale.set(0.17, 0.11, 0.1); rumpf.add(kapuze);
    [-1, 1].forEach(s => {
      const k = mesh(zyl(0.007, 0.007, 0.15, 5), mWeiss, s * 0.04, 0.34, 0.135); k.rotation.z = s * 0.06; k.rotation.x = -0.25; rumpf.add(k);
      rumpf.add(mesh(kugel(0.013, 8, 6), mGold, s * 0.045, 0.265, 0.152));
    });

    // Arme
    function arm(seite) {
      const sch = new THREE.Group(); sch.position.set(seite * 0.205, 0.36, 0); rumpf.add(sch);
      sch.add(mesh(kugel(0.064, 14, 10), mHoodie));
      const oa = mesh(zyl(0.064, 0.057, 0.22, 12), mHoodie, 0, -0.11, 0); sch.add(oa);
      const ell = new THREE.Group(); ell.position.y = -0.22; sch.add(ell);
      ell.add(mesh(kugel(0.058, 12, 8), mHoodie));
      const ua = mesh(zyl(0.057, 0.052, 0.18, 12), mHoodie, 0, -0.09, 0); ell.add(ua);
      const buendchen = mesh(zyl(0.05, 0.048, 0.035, 12), mHoodieD, 0, -0.19, 0); ell.add(buendchen);
      const hand = new THREE.Group(); hand.position.y = -0.235; ell.add(hand);
      const h = mesh(kugel(0.052, 14, 10), mHaut, 0, -0.008, 0); h.scale.set(0.95, 1.1, 0.8); hand.add(h);
      const daumen = mesh(kugel(0.022, 8, 6), mHaut, -seite * 0.012, 0.0, 0.04); daumen.scale.set(1, 1.3, 1); hand.add(daumen);
      return { sch, ell, hand };
    }
    const AL = arm(1), AR = arm(-1);

    // Hals und Kopf
    const hals = mesh(zyl(0.06, 0.068, 0.09, 12), mHaut, 0, 0.47, 0.0); rumpf.add(hals);
    const kopf = new THREE.Group(); kopf.position.set(0, 0.5, 0.01); rumpf.add(kopf);
    const KR = 0.27;
    const schaedel = new THREE.Group(); schaedel.position.y = 0.25; schaedel.scale.set(1, 1.04, 0.97); kopf.add(schaedel);
    schaedel.add(mesh(kugel(KR, 32, 24), mHaut));
    [-1, 1].forEach(s => { const o = mesh(kugel(0.06, 12, 10), mHaut, s * 0.262, -0.01, -0.01); o.scale.set(0.45, 1, 0.75); schaedel.add(o);
      const oi = mesh(kugel(0.03, 8, 6), std(HAUT_SCH, { roughness: 0.6 }), s * 0.272, -0.01, 0.0); oi.scale.set(0.4, 1, 0.6); schaedel.add(oi); });
    const nase = mesh(kugel(0.033, 12, 10), mHaut, 0, -0.05, 0.264); nase.scale.set(1.05, 0.85, 0.85); schaedel.add(nase);
    // Gesicht als Leinwand-Textur auf einer Kugelkappe vor dem Kopf
    const GW = 512, GH = 428, gcv = leinwand(GW, GH), gctx = gcv.getContext("2d");
    const gTex = W.tex(gcv);
    const gMat = std("#ffffff", { map: gTex, transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
    const PHI = 1.5, TH0 = 0.95, TH = 1.25;
    const maske = mesh(merk(new THREE.SphereGeometry(KR * 1.004, 28, 20, Math.PI / 2 - PHI / 2, PHI, TH0, TH)), gMat);
    maske.renderOrder = 2; schaedel.add(maske);
    // Haare: kurz, oben etwas länger, Seiten kurz (Fade)
    const kappe = mesh(haarGeo(THREE, KR, W), std("#ffffff", { vertexColors: true, roughness: 0.75 })); schaedel.add(kappe);
    const tolle = mesh(kugel(1, 18, 12), mHaar, 0, 0.215, 0.145); tolle.scale.set(0.19, 0.06, 0.1); tolle.rotation.x = 0.75; schaedel.add(tolle);
    // optionaler Bauhelm
    const helmG = new THREE.Group(); helmG.position.set(0, 0.06, -0.01); helmG.rotation.x = -0.12; schaedel.add(helmG);
    const mHelm = std("#ffc531", { roughness: 0.32, metalness: 0.1 });
    helmG.add(mesh(merk(new THREE.SphereGeometry(KR * 1.12, 26, 12, 0, TAU, 0, Math.PI / 2)), mHelm));
    const krempe = mesh(zyl(KR * 1.2, KR * 1.22, 0.022, 28), mHelm, 0, 0.0, 0.035); krempe.scale.z = 1.08; helmG.add(krempe);
    const schild = mesh(kugel(1, 16, 8), mHelm, 0, 0.0, 0.22); schild.scale.set(0.2, 0.02, 0.12); helmG.add(schild);
    const grat = mesh(merk(new THREE.TorusGeometry(KR * 1.12, 0.025, 6, 20, Math.PI)), std("#ffb000", { roughness: 0.4 })); grat.rotation.y = Math.PI / 2; helmG.add(grat);
    // optionales Zauber-Tablet (leuchtet türkis)
    const tablet = new THREE.Group(); tablet.position.set(0, -0.04, 0.05); tablet.rotation.set(-1.2, 0, 0); AL.hand.add(tablet);
    tablet.add(mesh(merk(new THREE.BoxGeometry(0.2, 0.014, 0.15)), std("#2a3150", { roughness: 0.35, metalness: 0.4 })));
    const bildschirm = mesh(merk(new THREE.PlaneGeometry(0.18, 0.13)), merk(new THREE.MeshBasicMaterial({ color: W.farbe("#5ff0ff") })), 0, 0.0085, 0); bildschirm.rotation.x = -Math.PI / 2; tablet.add(bildschirm);

    // ---------- Zustand ----------
    const G = { koerper, huefte, rumpf, kopf, schaedel, beinL: BL.b, knieL: BL.knie, fussL: BL.fuss, beinR: BR.b, knieR: BR.knie, fussR: BR.fuss, schulterL: AL.sch, ellbogenL: AL.ell, handL: AL.hand, schulterR: AR.sch, ellbogenR: AR.ell, handR: AR.hand };
    const basis = new Map();
    Object.values(G).forEach(o => basis.set(o, { p: o.position.clone(), s: o.scale.clone() }));
    function ruhe() {
      Object.values(G).forEach(o => { const b = basis.get(o); o.position.copy(b.p); o.rotation.set(0, 0, 0); o.scale.copy(b.s); });
      G.schulterL.rotation.z = 0.12; G.schulterR.rotation.z = -0.12; G.ellbogenL.rotation.x = -0.18; G.ellbogenR.rotation.x = -0.18;
    }
    let ausdruck = "froh", blick = 0, blinzT = 1.5, zuK = 0, gesichtsSchluessel = "";
    function maleGesicht() {
      const zu = zuK > 0 ? 1 : 0;
      const k = ausdruck + "|" + zu + "|" + Math.round(blick * 4);
      if (k === gesichtsSchluessel) return;
      gesichtsSchluessel = k;
      gesichtLeon(gctx, GW, GH, { ausdruck, zu, blick });
      gTex.needsUpdate = true;
    }

    // ---------- Posen (t in Sekunden) ----------
    const P = {
      stehen(t) {
        ruhe();
        const a = Math.sin(t * 1.8), w = Math.sin(t * 0.6);
        G.huefte.rotation.z = 0.05 + w * 0.025; G.huefte.position.x = 0.015 + w * 0.01; G.rumpf.rotation.z = -0.07 - w * 0.03;
        G.beinL.rotation.z = -0.05; G.beinR.rotation.z = -0.02; G.knieR.rotation.x = 0.12; G.beinR.rotation.x = -0.06; G.fussR.rotation.y = -0.2;
        G.rumpf.scale.y = 1 + a * 0.012; G.rumpf.rotation.x = -0.03;
        G.kopf.rotation.z = 0.06 + Math.sin(t * 0.7) * 0.05; G.kopf.rotation.y = Math.sin(t * 0.45) * 0.14; G.kopf.rotation.x = -0.05;
        G.schulterL.rotation.z = 0.16 + a * 0.02; G.schulterR.rotation.z = -0.18 - a * 0.02; G.schulterL.rotation.x = 0.08; G.schulterR.rotation.x = -0.1;
        G.ellbogenL.rotation.x = -0.35; G.ellbogenR.rotation.x = -0.28;
      },
      laufen(t) {
        ruhe();
        const p = t * TAU * 0.95, s = Math.sin(p), c = Math.cos(p);
        G.beinL.rotation.x = -s * 0.5; G.beinR.rotation.x = s * 0.5;
        G.knieL.rotation.x = 0.08 + 0.75 * Math.pow(Math.max(0, c), 1.4); G.knieR.rotation.x = 0.08 + 0.75 * Math.pow(Math.max(0, -c), 1.4);
        G.fussL.rotation.x = -G.knieL.rotation.x * 0.3 + Math.max(0, s) * 0.25; G.fussR.rotation.x = -G.knieR.rotation.x * 0.3 + Math.max(0, -s) * 0.25;
        G.schulterL.rotation.x = s * 0.45; G.schulterR.rotation.x = -s * 0.45;
        G.ellbogenL.rotation.x = -0.35 - Math.max(0, -s) * 0.3; G.ellbogenR.rotation.x = -0.35 - Math.max(0, s) * 0.3;
        G.koerper.position.y = Math.abs(c) * 0.035 - 0.01;
        G.rumpf.rotation.y = s * 0.09; G.rumpf.rotation.x = 0.05; G.kopf.rotation.y = -s * 0.07; G.kopf.rotation.x = -0.04;
        G.huefte.rotation.z = s * 0.03;
      },
      rennen(t) {
        ruhe();
        const p = t * TAU * 1.45, s = Math.sin(p), c = Math.cos(p);
        G.beinL.rotation.x = -s * 0.85; G.beinR.rotation.x = s * 0.85;
        G.knieL.rotation.x = 0.25 + 1.25 * Math.pow(Math.max(0, c), 1.2); G.knieR.rotation.x = 0.25 + 1.25 * Math.pow(Math.max(0, -c), 1.2);
        G.fussL.rotation.x = -0.2 * c; G.fussR.rotation.x = 0.2 * c;
        G.schulterL.rotation.x = s * 0.9; G.schulterR.rotation.x = -s * 0.9;
        G.ellbogenL.rotation.x = -1.35; G.ellbogenR.rotation.x = -1.35;
        G.koerper.position.y = Math.abs(c) * 0.07;
        G.rumpf.rotation.x = 0.2; G.rumpf.rotation.y = s * 0.14; G.kopf.rotation.x = -0.15; G.kopf.rotation.y = -s * 0.1;
      },
      winken(t) {
        P.stehen(t);
        G.schulterR.rotation.z = -2.55; G.schulterR.rotation.x = -0.25;
        G.ellbogenR.rotation.x = 0; G.ellbogenR.rotation.z = -0.35 + Math.sin(t * 11) * 0.45;
        G.rumpf.rotation.z = 0.05; G.kopf.rotation.z = -0.1; G.kopf.rotation.y = 0;
      },
      jubeln(t) {
        ruhe();
        const h = Math.abs(Math.sin(t * 5.5));
        G.koerper.position.y = h * 0.16;
        G.knieL.rotation.x = G.knieR.rotation.x = (1 - h) * 0.6; G.beinL.rotation.x = G.beinR.rotation.x = -(1 - h) * 0.35;
        G.fussL.rotation.x = G.fussR.rotation.x = -(1 - h) * 0.2;
        G.schulterL.rotation.z = 2.65 + Math.sin(t * 11) * 0.12; G.schulterR.rotation.z = -2.65 - Math.sin(t * 11) * 0.12;
        G.ellbogenL.rotation.z = G.ellbogenR.rotation.z = 0; G.ellbogenL.rotation.x = G.ellbogenR.rotation.x = -0.25;
        G.kopf.rotation.x = -0.18;
      },
      zaubern(t) {
        // 0–0.3 ausholen, 0.3–0.5 Arm nach vorn stoßen, danach halten (leichtes Pulsieren)
        ruhe();
        const aus = glatt(t / 0.3), stoss = glatt((t - 0.3) / 0.2);
        G.beinL.rotation.x = -0.32; G.beinR.rotation.x = 0.3; G.knieL.rotation.x = 0.3; G.knieR.rotation.x = 0.15; G.fussL.rotation.x = 0.05;
        G.koerper.position.y = -0.03;
        G.rumpf.rotation.x = mix(-0.05 * aus, 0.12, stoss); G.rumpf.rotation.y = mix(0.35 * aus, -0.12, stoss);
        G.schulterR.rotation.x = mix(0.6 * aus, -1.5, stoss) + (t > 0.5 ? Math.sin(t * 30) * 0.02 : 0);
        G.schulterR.rotation.z = mix(-0.2, -0.05, stoss);
        G.ellbogenR.rotation.x = mix(-1.1 * aus, -0.05, stoss);
        G.schulterL.rotation.x = -0.75; G.schulterL.rotation.z = 0.25; G.ellbogenL.rotation.x = -0.95;
        G.kopf.rotation.x = 0.05; G.kopf.rotation.y = -G.rumpf.rotation.y * 0.6;
      },
      springen(t) {
        // ca. 1 s: Ducken, Absprung, Flug (Faust hoch wie auf dem Plakat), Landung
        ruhe();
        const D = 1.0, k = klemme(t / D, 0, 1);
        const hock = k < 0.18 ? glatt(k / 0.18) : k > 0.86 ? 1 - glatt((k - 0.86) / 0.14) : 0;
        const flug = k > 0.18 && k < 0.86 ? (k - 0.18) / 0.68 : -1;
        if (flug >= 0) {
          G.koerper.position.y = Math.sin(flug * Math.PI) * 0.75;
          G.beinL.rotation.x = -1.0; G.knieL.rotation.x = 1.5; G.beinR.rotation.x = 0.15; G.knieR.rotation.x = 0.9;
          G.schulterR.rotation.z = -2.8; G.ellbogenR.rotation.z = -0.2; G.schulterL.rotation.x = -0.6; G.schulterL.rotation.z = 0.7; G.ellbogenL.rotation.x = -1.4;
          G.rumpf.rotation.x = -0.08; G.kopf.rotation.x = -0.12;
        } else {
          G.koerper.position.y = -hock * 0.16;
          G.beinL.rotation.x = G.beinR.rotation.x = -hock * 0.6; G.knieL.rotation.x = G.knieR.rotation.x = hock * 1.2; G.fussL.rotation.x = G.fussR.rotation.x = -hock * 0.55;
          G.rumpf.rotation.x = hock * 0.35; G.schulterL.rotation.x = G.schulterR.rotation.x = hock * 0.7;
        }
      },
      ducken(t) {
        // schnell in die Hocke, Arme über den Kopf, wackeln
        ruhe();
        const k = glatt(t / 0.18) * (1 - glatt((t - 1.0) / 0.3));
        G.koerper.position.y = -k * 0.24;
        G.beinL.rotation.x = G.beinR.rotation.x = -k * 0.85; G.knieL.rotation.x = G.knieR.rotation.x = k * 1.7; G.fussL.rotation.x = G.fussR.rotation.x = -k * 0.85;
        G.beinL.rotation.z = k * 0.12; G.beinR.rotation.z = -k * 0.12;
        G.rumpf.rotation.x = k * 0.45; G.kopf.rotation.x = k * 0.35;
        G.schulterL.rotation.x = G.schulterR.rotation.x = -k * 2.6; G.schulterL.rotation.z = k * 0.5; G.schulterR.rotation.z = -k * 0.5;
        G.ellbogenL.rotation.x = G.ellbogenR.rotation.x = -k * 1.5;
        G.rumpf.rotation.z = Math.sin(t * 22) * 0.05 * k;
      },
      abklatschen(t) {
        P.stehen(t);
        const k = glatt(t / 0.3);
        G.schulterR.rotation.x = -2.55 * k; G.schulterR.rotation.z = -0.45 * k; G.ellbogenR.rotation.x = -0.2 * k;
        G.rumpf.rotation.y = -0.2 * k; G.kopf.rotation.x = -0.1 * k;
      }
    };

    // ---------- öffentliche Schnittstelle ----------
    root.anim = { name: "stehen", t: 0, tempo: 1 };
    root.spiele = (name, o) => { if (!P[name]) name = "stehen"; if (root.anim.name !== name || (o && o.neu)) root.anim = { name, t: (o && o.ab) || 0, tempo: (o && o.tempo) || 1 }; return root; };
    root.gesicht = a => { ausdruck = a || "froh"; return root; };
    root.blick = b => { blick = klemme(b || 0, -1, 1); return root; };
    root.helm = an => { helmG.visible = !!an; kappe.visible = true; return root; };
    root.tablet = an => { tablet.visible = !!an; return root; };
    root.handR = AR.hand; root.handL = AL.hand; root.kopfPunkt = schaedel; root.gelenke = G;
    root.update = dt => {
      const a = root.anim; a.t += dt * a.tempo;
      P[a.name](a.t);
      blinzT -= dt; if (blinzT <= 0) { zuK = 0.13; blinzT = 2 + Math.random() * 3; }
      if (zuK > 0) zuK -= dt;
      bildschirm.material.color.setScalar(0.75 + 0.25 * Math.sin(a.t * 6));
      maleGesicht();
    };
    Object.keys(P).forEach(n => { root[n] = t => { P[n](t); return root; }; });
    root.dispose = () => W.entsorgen(root);
    root.helm(!!opts.helm); root.tablet(!!opts.tablet);
    P.stehen(0); maleGesicht();
    return root;
  }

  // ======================================================================
  // Sandmonster
  // ======================================================================
  const SAND = { hell: "#ffcf6b", mitte: "#f5b942", schatten: "#e09a2b", glanz: "#ffe7a3", auge: "#2b2550", koerperOben: "#ffc54f", koerperMitte: "#f3a72e", koerperUnten: "#e0891c" };

  function gesichtMonster(g, w, h, aus) {
    // Mund und Bäckchen (unterhalb der 3D-Augen)
    g.clearRect(0, 0, w, h);
    const cx = w / 2, my = 92;
    g.save(); g.translate(cx, my); g.scale(1.3, 1.3); g.translate(-cx, -my);
    g.lineCap = "round"; g.lineJoin = "round";
    if (aus === "froh" || aus === "jubel") {
      [-1, 1].forEach(s => { const r = g.createRadialGradient(cx + s * 150, my - 22, 4, cx + s * 150, my - 22, 50); r.addColorStop(0, "rgba(255,140,190,.95)"); r.addColorStop(1, "rgba(255,140,190,0)"); g.fillStyle = r; g.fillRect(cx + s * 150 - 55, my - 80, 110, 110); });
      g.fillStyle = SAND.auge; g.beginPath(); g.moveTo(cx - 62, my - 18); g.quadraticCurveTo(cx, my - 4, cx + 62, my - 18); g.quadraticCurveTo(cx + 46, my + 64, cx, my + 66); g.quadraticCurveTo(cx - 46, my + 64, cx - 62, my - 18); g.fill();
      g.save(); g.clip(); g.fillStyle = "#ff7aa8"; g.beginPath(); g.ellipse(cx, my + 60, 40, 26, 0, 0, TAU); g.fill();
      g.fillStyle = "#ffffff"; g.fillRect(cx - 30, my - 20, 22, 20); g.fillRect(cx + 8, my - 20, 22, 20); g.restore();
    } else if (aus === "kichern") {
      g.fillStyle = SAND.auge; g.beginPath(); g.ellipse(cx + 6, my + 12, 50, 36, -0.1, 0, TAU); g.fill();
      g.save(); g.clip(); g.fillStyle = "#ff7aa8"; g.beginPath(); g.ellipse(cx + 8, my + 44, 34, 20, 0, 0, TAU); g.fill();
      g.fillStyle = "#fff"; g.fillRect(cx - 22, my - 26, 18, 18); g.fillRect(cx + 14, my - 26, 18, 18); g.restore();
    } else if (aus === "oh") {
      g.fillStyle = SAND.auge; g.beginPath(); g.ellipse(cx, my + 14, 26, 32, 0, 0, TAU); g.fill();
      g.fillStyle = "#ff7aa8"; g.beginPath(); g.ellipse(cx, my + 32, 14, 9, 0, 0, TAU); g.fill();
    } else { // frech: schiefes Grinsen, Zunge raus
      g.fillStyle = "#ff7aa8"; g.beginPath(); g.ellipse(cx + 20, my + 18, 20, 26, 0.15, 0, TAU); g.fill();
      g.strokeStyle = "rgba(200,70,120,.6)"; g.lineWidth = 4; g.beginPath(); g.moveTo(cx + 21, my + 4); g.lineTo(cx + 23, my + 26); g.stroke();
      g.strokeStyle = SAND.auge; g.lineWidth = 13; g.beginPath(); g.moveTo(cx - 60, my - 8); g.quadraticCurveTo(cx, my + 16, cx + 64, my - 30); g.stroke();
    }
    g.restore();
  }

  function monster(opts) {
    const THREE = window.THREE; opts = opts || {};
    const W = werkzeug(THREE, opts.srgb !== false);
    const { std, mesh, kugel, merk } = W;
    const root = new THREE.Group(); root.name = "Sandmonster";

    // Sand-Körnung als Textur
    const kcv = leinwand(256, 256), kg = kcv.getContext("2d");
    kg.fillStyle = "#ffffff"; kg.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = 0.82 + Math.random() * 0.18; kg.fillStyle = `rgba(${Math.round(255 * v)},${Math.round(236 * v)},${Math.round(200 * v)},.55)`; kg.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5); }
    const kTex = W.tex(kcv); kTex.wrapS = kTex.wrapT = THREE.RepeatWrapping; kTex.repeat.set(2, 2);

    const R = 0.5;
    const mKoerper = std("#ffffff", { map: kTex, vertexColors: true, roughness: 0.92, emissive: W.farbe("#ff9a1a"), emissiveIntensity: 0.05 });
    const mHand = std(SAND.koerperMitte, { map: kTex, roughness: 0.9, emissive: W.farbe("#ff9a1a"), emissiveIntensity: 0.05 });
    const mHuegel = std("#ffffff", { map: kTex, vertexColors: true, roughness: 1 });

    const sprung = new THREE.Group(); root.add(sprung);        // für Auftauchen/Hüpfen
    const koerper = new THREE.Group(); koerper.position.y = R * 0.92; sprung.add(koerper); // Mittelpunkt, für Quetschen/Wackeln

    // Körper mit Farbverlauf (oben hell, unten sattes Sandorange) und leichten Beulen
    const kGeo = merk(new THREE.SphereGeometry(R, 40, 30));
    {
      const p = kGeo.attributes.position, c = new Float32Array(p.count * 3);
      const ch = W.farbe(SAND.koerperOben), cm = W.farbe(SAND.koerperMitte), cs = W.farbe(SAND.koerperUnten), tmp = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const vorn = z > R * 0.35 && y > -R * 0.5 ? 0 : 1; // Gesicht glatt lassen
        const beule = 1 + vorn * (0.035 * Math.sin(x * 13 + y * 7) * Math.sin(z * 11 - y * 5));
        p.setXYZ(i, x * beule, y * beule, z * beule);
        const k = (y / R + 1) / 2; // 0 unten .. 1 oben
        if (k > 0.45) tmp.copy(cm).lerp(ch, glatt((k - 0.45) / 0.45)); else tmp.copy(cs).lerp(cm, glatt(k / 0.45));
        c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b;
      }
      kGeo.setAttribute("color", new THREE.BufferAttribute(c, 3)); kGeo.computeVertexNormals();
    }
    const bauch = mesh(kGeo, mKoerper); bauch.scale.set(1.04, 0.94, 0.94); koerper.add(bauch);
    // Klümpchen oben (wie im 2D-Spiel)
    [[-0.2, 0.39, 0.0, 0.15], [0.02, 0.45, -0.03, 0.17], [0.23, 0.38, 0.0, 0.14]].forEach(([x, y, z, r]) => koerper.add(mesh(kugel(r, 16, 12), mHand, x, y, z)));
    // Füßchen
    [-1, 1].forEach(s => { const f = mesh(kugel(0.11, 14, 10), mHand, s * 0.2, -R * 0.84, 0.2); f.scale.set(1.1, 0.6, 1.2); koerper.add(f); });

    // Riesige Kulleraugen (3D)
    const mWeiss = std("#ffffff", { roughness: 0.25 }), mIris = std("#5a3a8a", { roughness: 0.25 }), mGlanz = merk(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const augen = [];
    [-1, 1].forEach(s => {
      const a = new THREE.Group(); a.position.set(s * 0.2, 0.13, R * 0.78); a.rotation.y = s * 0.3; koerper.add(a);
      const ap = new THREE.Group(); a.add(ap); // Blinzel-Skala
      const ball = mesh(kugel(0.19, 26, 20), mWeiss); ball.scale.set(1, 1.1, 0.85); ap.add(ball);
      const iris = new THREE.Group(); iris.position.z = 0.135; ap.add(iris);
      const ir = mesh(kugel(0.1, 20, 14), mIris); ir.scale.set(1, 1.08, 0.4); iris.add(ir);
      const pu = mesh(kugel(0.055, 14, 10), merk(new THREE.MeshBasicMaterial({ color: 0x120d22 })), 0, 0, 0.022); pu.scale.set(1, 1.08, 0.4); iris.add(pu);
      const g1 = mesh(kugel(0.034, 8, 6), mGlanz, -0.035, 0.045, 0.04); iris.add(g1);
      const g2 = mesh(kugel(0.015, 6, 4), mGlanz, 0.04, -0.04, 0.04); iris.add(g2);
      // freches Lid (halb zu) – nur verzaubert, nur links
      const lid = mesh(merk(new THREE.SphereGeometry(0.198, 20, 10, 0, TAU, 0, Math.PI / 2)), mHand); lid.scale.set(1.0, 1.1, 0.9); lid.rotation.x = 0.5; lid.rotation.z = s * -0.3; ap.add(lid);
      lid.visible = false;
      // hochgezogene Augenbraue
      const braue = mesh(kugel(1, 12, 8), std(SAND.schatten, { roughness: 0.8 }), 0.01, 0.235, 0.11); braue.scale.set(0.11, 0.03, 0.04); braue.rotation.z = -s * 0.28; braue.visible = false; a.add(braue);
      augen.push({ a, ap, iris, lid, braue, s });
    });
    // Mund/Bäckchen als Textur
    const MW = 512, MH = 256, mcv = leinwand(MW, MH), mctx = mcv.getContext("2d"), mTex = W.tex(mcv);
    const mMaske = std("#ffffff", { map: mTex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
    const maske = mesh(merk(new THREE.SphereGeometry(R * 1.006, 28, 16, Math.PI / 2 - 0.95, 1.9, 1.5, 0.85)), mMaske); maske.renderOrder = 2;
    maske.scale.copy(bauch.scale); koerper.add(maske);

    // Händchen mit drei Fingerchen
    function hand(s) {
      const pv = new THREE.Group(); pv.position.set(s * R * 0.98, -0.06, 0.12); koerper.add(pv);
      const h = new THREE.Group(); h.position.set(s * 0.08, 0, 0); pv.add(h);
      const ball = mesh(kugel(0.1, 14, 10), mHand); ball.scale.set(1, 0.9, 0.9); h.add(ball);
      [-0.05, 0, 0.05].forEach((y, i) => { const f = mesh(kugel(0.04, 8, 6), mHand, s * 0.08, y + 0.03, 0.03 - Math.abs(i - 1) * 0.02); h.add(f); });
      return pv;
    }
    const handL = hand(-1), handR = hand(1);

    // Sandhügel (bleibt am Boden)
    const hGeo = merk(new THREE.SphereGeometry(0.95, 30, 8, 0, TAU, 0, Math.PI / 2));
    {
      const p = hGeo.attributes.position, c = new Float32Array(p.count * 3), a = W.farbe(SAND.mitte), b = W.farbe(SAND.hell), tmp = new THREE.Color();
      for (let i = 0; i < p.count; i++) { const k = p.getY(i) / 0.95; tmp.copy(a).lerp(b, k * 0.8 + Math.random() * 0.15); c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b; }
      hGeo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    }
    const huegel = mesh(hGeo, mHuegel, 0, -0.02, 0); huegel.scale.set(1, 0.22, 1); root.add(huegel);
    huegel.visible = opts.huegel !== false;

    // Zubehör für entzauberte Freunde
    const acc = new THREE.Group(); koerper.add(acc);
    function zubehoer(name) {
      while (acc.children.length) acc.remove(acc.children[0]);
      if (!name) return;
      const top = R * 0.95;
      const farb = { schleife: "#ff5d8f", schleife2: "#16b5b0", blume: "#ff9ec4", blume2: "#7ff3ff", kappe: "#16b5b0", muetze: "#ff5d8f" }[name] || "#ff5d8f";
      const m = std(farb, { roughness: 0.5 }), w = std("#ffffff", { roughness: 0.5 });
      if (name === "schleife" || name === "schleife2") {
        const g = new THREE.Group(); g.position.set(0.2, top + 0.02, 0.05); g.rotation.z = -0.3; acc.add(g);
        [-1, 1].forEach(s => { const c = mesh(merk(new THREE.ConeGeometry(0.09, 0.17, 10)), m, s * 0.085, 0, 0); c.rotation.z = s * Math.PI / 2; g.add(c); });
        g.add(mesh(kugel(0.04, 10, 8), w));
      } else if (name === "blume" || name === "blume2") {
        const g = new THREE.Group(); g.position.set(-0.22, top - 0.02, 0.1); g.rotation.set(0.3, 0, 0.4); acc.add(g);
        for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; const b = mesh(kugel(0.05, 10, 8), m, Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0); b.scale.z = 0.5; g.add(b); }
        g.add(mesh(kugel(0.04, 10, 8), std("#ffe58a")));
      } else if (name === "kappe" || name === "muetze") {
        const g = new THREE.Group(); g.position.set(0, top - 0.06, 0); acc.add(g);
        const k = mesh(merk(new THREE.SphereGeometry(0.33, 20, 10, 0, TAU, 0, Math.PI / 2)), m); g.add(k);
        if (name === "kappe") { const s = mesh(kugel(1, 16, 8), std("#0b7a76"), 0, 0.01, 0.3); s.scale.set(0.24, 0.025, 0.16); g.add(s); }
        else { const r = mesh(merk(new THREE.TorusGeometry(0.32, 0.04, 8, 20)), w); r.rotation.x = Math.PI / 2; g.add(r); }
        g.add(mesh(kugel(name === "kappe" ? 0.04 : 0.07, 10, 8), w, 0, 0.34, 0));
      } else if (name === "krone") {
        const g = new THREE.Group(); g.position.set(0, top + 0.02, 0); acc.add(g);
        const gm = std("#ffe58a", { metalness: 0.7, roughness: 0.3 });
        g.add(mesh(W.zyl(0.16, 0.15, 0.08, 16), gm));
        for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; const c = mesh(merk(new THREE.ConeGeometry(0.035, 0.1, 6)), gm, Math.cos(a) * 0.15, 0.08, Math.sin(a) * 0.15); g.add(c); }
        g.add(mesh(kugel(0.03, 8, 6), std("#ff5d8f"), 0, 0.02, 0.16));
      } else if (name === "stern") {
        const sh = new THREE.Shape();
        for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + Math.PI / 2, r = k % 2 ? 0.05 : 0.11; k ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
        const st = mesh(merk(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false })), std("#16b5b0"), 0.22, top + 0.04, 0.05); st.rotation.z = -0.3; acc.add(st);
      } else if (name === "spross") {
        acc.add(mesh(W.zyl(0.012, 0.012, 0.16, 6), std("#3fae5a"), 0, top + 0.1, 0));
        [-1, 1].forEach(s => { const b = mesh(kugel(1, 10, 8), std("#7be08a"), s * 0.06, top + 0.18, 0); b.scale.set(0.07, 0.025, 0.04); b.rotation.z = s * 0.5; acc.add(b); });
      } else if (name === "punkte") {
        [[-0.32, 0.0], [0.34, -0.02], [-0.2, -0.3], [0.22, -0.3]].forEach(([x, y], k) => { const p = mesh(kugel(0.035, 8, 6), std(k % 2 ? "#ff9ec4" : "#7ff3ff"), x, y, Math.sqrt(Math.max(0, R * R - x * x - y * y)) * 0.97); acc.add(p); });
      } else if (name === "muschel") {
        const g = mesh(merk(new THREE.SphereGeometry(0.09, 12, 6, 0, Math.PI)), std("#ffd9e8"), -0.22, top - 0.02, 0.1); g.rotation.z = 0.4; acc.add(g);
      }
    }

    // Glitzernebel (verzaubert): orbitierende Punkte + weiche Nebelwolken
    const glitzer = partikel({ max: 90, additiv: true }); root.add(glitzer); glitzer.renderOrder = 7;
    const effekte = partikel({ max: 420, additiv: true }); root.add(effekte);
    const sand = partikel({ max: 260, additiv: false }); root.add(sand);
    const nebelCv = leinwand(64, 64), ng = nebelCv.getContext("2d"), nr = ng.createRadialGradient(32, 32, 0, 32, 32, 32);
    nr.addColorStop(0, "rgba(255,255,255,.9)"); nr.addColorStop(1, "rgba(255,255,255,0)"); ng.fillStyle = nr; ng.fillRect(0, 0, 64, 64);
    const nebelTex = merk(new THREE.CanvasTexture(nebelCv));
    const nebel = [];
    for (let i = 0; i < 7; i++) {
      const sm = merk(new THREE.SpriteMaterial({ map: nebelTex, color: i % 2 ? 0x6ff0e6 : 0xc39bff, transparent: true, opacity: 0.4, depthWrite: false }));
      const sp = new THREE.Sprite(sm); sp.scale.setScalar(0.55); root.add(sp); nebel.push(sp);
    }
    const glitzerDaten = [];
    for (let i = 0; i < 26; i++) glitzerDaten.push({ a: Math.random() * TAU, r: 0.6 + Math.random() * 0.35, h: 0.1 + Math.random() * 1.0, v: (0.5 + Math.random()) * (i % 2 ? 1 : -1), naechst: Math.random() * 0.3 });

    // ---------- Zustand ----------
    let verz = opts.verzaubert !== false, zauberK = verz ? 1 : 0, ausdruck = verz ? "frech" : "froh", aKey = "", blinzT = 1, zu = 0, helligkeit = verz ? 0 : 1, T = 0;
    function maleMund() { if (aKey === ausdruck) return; aKey = ausdruck; gesichtMonster(mctx, MW, MH, ausdruck); mTex.needsUpdate = true; }
    function zeigeVerzaubert() {
      augen.forEach(o => { o.lid.visible = verz && o.s < 0 && ausdruck !== "kichern"; o.braue.visible = verz && o.s > 0; });
    }
    const basis = { sprung: sprung.position.clone(), koerper: koerper.position.clone() };
    function ruhe() {
      sprung.position.copy(basis.sprung); sprung.rotation.set(0, 0, 0);
      koerper.position.copy(basis.koerper); koerper.rotation.set(0, 0, 0); koerper.scale.set(1, 1, 1);
      handL.rotation.set(0, 0, 0); handR.rotation.set(0, 0, 0);
      augen.forEach(o => { o.iris.position.x = 0; o.iris.position.y = 0; });
    }
    const wob = (t, f, a) => { const w = Math.sin(t * f) * a; koerper.scale.set(1 + w, 1 - w, 1 + w); };
    function sandSpritzer(n, staerke) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = (0.6 + Math.random()) * staerke;
        sand.emit({ x: Math.cos(a) * 0.5, y: 0.08, z: Math.sin(a) * 0.5, vx: Math.cos(a) * v * 0.8, vy: 1.2 + Math.random() * 2.2 * staerke, vz: Math.sin(a) * v * 0.8,
          farbe: [SAND.hell, SAND.mitte, SAND.glanz][i % 3], groesse: 0.05 + Math.random() * 0.06, leben: 0.7 + Math.random() * 0.5, schwerkraft: 7, typ: 0 });
      }
    }
    function glitzerExplosion(n, farben, staerke) {
      for (let i = 0; i < n; i++) {
        const u = Math.random() * 2 - 1, th = Math.random() * TAU, s = Math.sqrt(1 - u * u), v = (1.2 + Math.random() * 2.2) * (staerke || 1);
        effekte.emit({ x: s * Math.cos(th) * 0.4, y: koerper.position.y + u * 0.4, z: s * Math.sin(th) * 0.4, vx: s * Math.cos(th) * v, vy: u * v + 0.8, vz: s * Math.sin(th) * v,
          farbe: farben[i % farben.length], groesse: 0.08 + Math.random() * 0.1, leben: 0.8 + Math.random() * 0.8, bremse: 0.25, schwerkraft: 1.2, typ: 1 });
      }
    }
    function herzchen(n) {
      for (let i = 0; i < n; i++) sand.emit({ x: (Math.random() - 0.5) * 0.9, y: 0.9 + Math.random() * 0.4, z: 0.2 + Math.random() * 0.3, vx: (Math.random() - 0.5) * 0.5, vy: 0.6 + Math.random() * 0.6, vz: 0.1,
        farbe: ["#ff5d8f", "#ff9ec4", "#ff7aa8"][i % 3], groesse: 0.13 + Math.random() * 0.08, leben: 1.6 + Math.random() * 0.8, bremse: 0.6, typ: 2 });
    }

    // ---------- Bewegungen ----------
    const P = {
      sitzen(t) { ruhe(); wob(t, 3.2, 0.025); handL.rotation.z = Math.sin(t * 4) * 0.15; handR.rotation.z = -Math.sin(t * 4 + 1) * 0.15; },
      auftauchen(t) {
        // ca. 1.6 s: aus dem Sand buddeln, mit Sand-Spritzern
        ruhe();
        const k = glatt(t / 1.3);
        sprung.position.y = -1.05 * (1 - k) + Math.sin(k * Math.PI) * 0.18;
        koerper.rotation.z = Math.sin(t * 18) * 0.12 * (1 - k);
        wob(t, 9, 0.06 * (1 - k * 0.6));
        handL.rotation.z = -0.8 * Math.sin(t * 14); handR.rotation.z = 0.8 * Math.sin(t * 14 + 1);
        if (t < 1.25 && Math.random() < 0.6) sandSpritzer(3, 1.1);
      },
      abtauchen(t) {
        ruhe();
        const k = glatt(t / 1.1);
        sprung.position.y = -1.1 * k; koerper.rotation.z = Math.sin(t * 20) * 0.1;
        if (t < 1.0 && Math.random() < 0.5) sandSpritzer(3, 0.9);
      },
      wackeln(t) { ruhe(); koerper.rotation.z = Math.sin(t * 7) * 0.16; wob(t, 7, 0.04); handL.rotation.z = Math.sin(t * 7) * 0.5; handR.rotation.z = Math.sin(t * 7) * 0.5; },
      huepfen(t) {
        ruhe();
        const p = (t * 1.6) % 1, h = Math.sin(p * Math.PI);
        sprung.position.y = h * 0.45;
        const quetsch = p < 0.12 ? (1 - p / 0.12) : p > 0.88 ? (p - 0.88) / 0.12 : 0;
        koerper.scale.set(1 + quetsch * 0.12, 1 - quetsch * 0.16 + h * 0.06, 1 + quetsch * 0.12);
        handL.rotation.z = -h * 1.2; handR.rotation.z = h * 1.2;
      },
      kichern(t) {
        ruhe(); sprung.position.y = Math.abs(Math.sin(t * 13)) * 0.06; koerper.rotation.z = Math.sin(t * 9) * 0.08; wob(t, 26, 0.03);
        handL.rotation.z = -0.9; handL.rotation.y = 0.6; handR.rotation.z = 0.9; handR.rotation.y = -0.6;
      },
      getroffen(t) {
        // ca. 0.9 s: zusammenzucken, wackeln, Glitzer platzt ab
        ruhe();
        const d = Math.exp(-t * 3.2);
        koerper.rotation.z = Math.sin(t * 24) * 0.28 * d; koerper.rotation.x = -0.25 * d;
        wob(t, 20, 0.12 * d); sprung.position.z = -0.12 * d;
        handL.rotation.z = 1.2 * d; handR.rotation.z = -1.2 * d;
        augen.forEach(o => { o.iris.position.x = Math.sin(t * 30) * 0.02 * d; });
      },
      werfen(t) {
        // ca. 0.8 s: rechte Hand holt aus und wirft
        ruhe();
        const aus = glatt(t / 0.35), wurf = glatt((t - 0.35) / 0.15);
        handR.rotation.z = mix(1.9 * aus, -0.4, wurf); handR.rotation.y = mix(-0.4 * aus, 0.6, wurf);
        koerper.rotation.z = mix(-0.2 * aus, 0.18, wurf) * (1 - glatt((t - 0.6) / 0.3));
        koerper.rotation.y = mix(-0.3 * aus, 0.25, wurf) * (1 - glatt((t - 0.6) / 0.3));
        wob(t, 6, 0.03);
      },
      entzaubern(t) {
        // ca. 2 s: zittern, leuchten, Glitzer-Explosion, wird hell und fröhlich
        ruhe();
        const vor = t < 1.0;
        koerper.rotation.z = vor ? Math.sin(t * 40) * 0.08 * t : Math.sin(t * 6) * 0.1 * Math.exp(-(t - 1));
        wob(t, vor ? 30 : 8, vor ? 0.04 * t : 0.08 * Math.exp(-(t - 1) * 2));
        sprung.position.y = vor ? 0 : Math.max(0, Math.sin((t - 1.0) * 5)) * 0.35 * Math.exp(-(t - 1));
        handL.rotation.z = vor ? 0 : -1.2; handR.rotation.z = vor ? 0 : 1.2;
      },
      jubeln(t) { P.huepfen(t); handL.rotation.z = -1.6 - Math.sin(t * 12) * 0.3; handR.rotation.z = 1.6 + Math.sin(t * 12) * 0.3; }
    };

    let entzT = -1;
    root.anim = { name: opts.verzaubert === false ? "sitzen" : "sitzen", t: 0, tempo: 1 };
    root.spiele = (name, o) => {
      if (!P[name]) name = "sitzen";
      if (root.anim.name !== name || (o && o.neu)) root.anim = { name, t: (o && o.ab) || 0, tempo: (o && o.tempo) || 1 };
      if (name === "entzaubern") entzT = 0;
      if (name === "kichern") root.gesicht("kichern"); else if (name === "getroffen") root.gesicht("oh");
      return root;
    };
    root.gesicht = a => { ausdruck = a || (verz ? "frech" : "froh"); zeigeVerzaubert(); return root; };
    root.verzaubert = an => { verz = !!an; zauberK = verz ? Math.max(zauberK, 0.01) : 0; helligkeit = verz ? 0 : 1; root.gesicht(verz ? "frech" : "froh"); return root; };
    root.zauber = k => { zauberK = klemme(k, 0, 1); return root; };
    root.zubehoer = zubehoer;
    root.huegel = an => { huegel.visible = !!an; return root; };
    root.handR = handR; root.handL = handL; root.koerper = koerper;
    root.sandSpritzer = sandSpritzer; root.glitzerExplosion = glitzerExplosion; root.herzchen = herzchen;
    root.update = dt => {
      T += dt;
      const a = root.anim; a.t += dt * a.tempo;
      P[a.name](a.t);
      // Entzaubern: Effekte zeitgesteuert
      if (entzT >= 0) {
        const vorher = entzT; entzT += dt * a.tempo;
        const kreuzt = x => vorher < x && entzT >= x;
        if (entzT < 1) { mKoerper.emissiveIntensity = 0.05 + entzT * 0.7; if (Math.random() < 0.5) glitzerExplosion(2, ["#ffffff", "#ffe58a"], 0.4); }
        if (kreuzt(1.0)) {
          glitzerExplosion(170, ["#b48cff", "#4fe0d8", "#ffd166", "#ffffff", "#ff9ee6"], 1.5);
          verz = false; zauberK = 0; root.gesicht("froh"); helligkeit = 1;
        }
        if (entzT > 1) mKoerper.emissiveIntensity = Math.max(0.05, 0.76 * Math.exp(-(entzT - 1) * 3));
        if (kreuzt(1.15) || kreuzt(1.6) || kreuzt(2.1)) herzchen(5);
        if (entzT > 2.6) entzT = -1;
      }
      // Glitzernebel
      const zk = zauberK;
      nebel.forEach((sp, i) => {
        const w = T * 0.7 + i / nebel.length * TAU;
        sp.visible = zk > 0.01;
        sp.position.set(Math.cos(w) * 0.62, koerper.position.y + sprung.position.y + Math.sin(w * 1.3 + i) * 0.3, Math.sin(w) * 0.5 - 0.1);
        sp.material.opacity = 0.42 * zk; sp.scale.setScalar(0.5 + 0.25 * zk + Math.sin(T * 2 + i) * 0.06);
      });
      if (zk > 0.01) glitzerDaten.forEach((d, i) => {
        d.a += d.v * dt * 1.3; d.naechst -= dt;
        if (d.naechst <= 0 && Math.random() < zk) {
          d.naechst = 0.12 + Math.random() * 0.25;
          glitzer.emit({ x: Math.cos(d.a) * d.r, y: d.h + sprung.position.y, z: Math.sin(d.a) * d.r * 0.8, vx: -Math.sin(d.a) * 0.3, vy: 0.15, vz: Math.cos(d.a) * 0.3,
            farbe: ["#c9a6ff", "#7ff3ff", "#ffffff", "#ff9ee6"][i % 4], groesse: 0.06 + Math.random() * 0.05, leben: 0.7, typ: 1 });
        }
      });
      // Farbe: verzaubert etwas matter, entzaubert strahlend hell
      const ziel = verz ? 0.9 : 1.0; helligkeit += ((verz ? 0 : 1) - helligkeit) * Math.min(1, dt * 3);
      mKoerper.color.setScalar(mix(ziel, 1.0, helligkeit)); mHand.color.copy(W.farbe(SAND.koerperMitte)).multiplyScalar(mix(0.9, 1.04, helligkeit));
      // Blinzeln
      blinzT -= dt; if (blinzT <= 0) { zu = 0.14; blinzT = 1.6 + Math.random() * 3; }
      if (zu > 0) zu -= dt;
      const auf = ausdruck === "kichern" ? 0.35 : zu > 0 ? 0.12 : 1;
      augen.forEach(o => { o.ap.scale.y += (auf - o.ap.scale.y) * Math.min(1, dt * 30); if (verz && ausdruck !== "kichern" && a.name !== "getroffen") o.iris.position.x = 0.02 + Math.sin(T * 0.7) * 0.012; });
      zeigeVerzaubert();
      maleMund();
      glitzer.update(dt); effekte.update(dt); sand.update(dt);
    };
    Object.keys(P).forEach(n => { root[n] = t => { P[n](t); return root; }; });
    root.dispose = () => { glitzer.dispose(); effekte.dispose(); sand.dispose(); W.entsorgen(root); };
    if (opts.acc) zubehoer(opts.acc);
    root.gesicht(ausdruck); P.sitzen(0); maleMund();
    return root;
  }

  window.LC_MODELLE = { leon, monster, partikel };
})();
