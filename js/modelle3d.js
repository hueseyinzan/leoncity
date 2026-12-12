/* LeonCity – 3D-Figuren (three.js r128): Leon, Stadtbewohner und die Sandmonster.
 * Nur Fabrikfunktionen, kein eigenes Rendern. Jede Figur ist eine THREE.Group mit
 *   .update(dt)            – Animation weiterlaufen lassen (Blinzeln, Glitzer, aktuelle Bewegung)
 *   .spiele(name, opts)    – Bewegung wählen (Zeit startet bei 0), .anim = { name, t }
 *   .dispose()             – Geometrien, Materialien und Texturen freigeben und aus der Szene nehmen
 * Leon:    LC_MODELLE.leon({ helm, tablet, srgb })
 *          Bewegungen: stehen, laufen, rennen, winken, jubeln, zaubern, springen, ducken, abklatschen
 *          (auch direkt aufrufbar als Pose-Funktion: leon.laufen(t) usw.), .gesicht("froh"|"lachen"|"staunen"|"konzentriert"|"ups"), .blick(x)
 *          .handR / .handL (Object3D, z. B. für getWorldPosition), .helm(bool), .tablet(bool)
 *          .update(dt, zustand) – zustand optional ("stehen" | "laufen" | "gehen" | "winken" | ...), wechselt dann die Bewegung
 * Person:  LC_MODELLE.person({ typ, seed, weiblich, haut, haarFarbe, farbe, einfach, srgb }) – Stadtbewohner im gleichen Stil
 *          typ: "kind" | "erwachsener" | "tourist" | "einkaeufer" | "koch" | "bauarbeiter" | "jogger" (ohne typ: zufällig, siehe LC_MODELLE.personTypen)
 *          seed: gleiche Zahl = gleiche Person; einfach: true = Hände ohne Finger (weniger Teile)
 *          .update(dt, zustand) mit zustand "gehen" | "stehen" | "winken" (Jogger rennen bei "gehen"); alle Leon-Bewegungen gehen auch
 *          .geschwindigkeit.gehen = passende Schrittgeschwindigkeit (Einheiten/s bei scale 1), .typ, .gesicht(), .blick(), .dispose()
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
  // Figuren: Leon und die Stadtbewohner – gemeinsamer Baukasten
  // weiche Formen (Kapseln, Drehkörper), Randlicht, Gesicht als Leinwand-Textur
  // ======================================================================
  const LEON_HAUT = "#b8875a", LEON_HAAR = "#050508", LEON_HAAR_SEITE = "#3a302c";
  const HAUT = "#c9936a", HAAR = "#0e0d14", HAAR_SEITE = "#6e5242";
  const HOODIE = "#151d40", HOODIE_HELL = "#26336e", HOODIE_DUNKEL = "#0f1636", JEANS = "#2f5596", JEANS_HELL = "#4d74b8", JEANS_NAHT = "#e9b24a";
  const HOODIE_NAHT = "#3a4a94", HAAR_GLANZ = "#4a4a62"; // nur Ultra: Steppnähte am Hoodie, Glanzlicht im Haar

  function zufall(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // Farbe heller (k > 1) oder dunkler (k < 1)
  function ton(hex, k) {
    const c = parseInt(hex.slice(1), 16), f = x => Math.round(klemme(x, 0, 255)).toString(16).padStart(2, "0");
    if (k > 1) { const m = k - 1; return "#" + f(mix(c >> 16 & 255, 255, m)) + f(mix(c >> 8 & 255, 255, m)) + f(mix(c & 255, 255, m)); }
    return "#" + f((c >> 16 & 255) * k) + f((c >> 8 & 255) * k) + f((c & 255) * k);
  }

  // Randlicht: warmer Saum an der Silhouette (Fresnel), eingebaut in MeshStandardMaterial
  function mitRand(mat, farbe, staerke) {
    const u = { value: staerke }, f = { value: farbe };
    mat.onBeforeCompile = sh => {
      sh.uniforms.uRand = u; sh.uniforms.uRandFarbe = f;
      sh.fragmentShader = "uniform float uRand;\nuniform vec3 uRandFarbe;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n\t{ float rk = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0); totalEmissiveRadiance += uRandFarbe * (uRand * rk * rk * rk); }");
    };
    mat.customProgramCacheKey = () => "lcRand";
    return mat;
  }

  // Kapsel (oben Radius r1 bei y = 0, unten Radius r2 bei y = -len) – hängt am Gelenk
  function kapselGeo(THREE, r1, r2, len, seg) {
    const p = [], n = THREE.SPARSAM ? 3 : 5;
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * r2), -len + Math.sin(a) * r2)); }
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * r1), Math.sin(a) * r1)); }
    return new THREE.LatheGeometry(p, seg || 14);
  }

  // Sparsame Ultra-Passanten: gleiche Formen, weniger Segmente (Details kommen aus den Texturen).
  // Liefert ein THREE-Ersatzobjekt, dessen Geometrie-Bausteine die Segmentzahlen mit k verkleinern.
  function sparsamesTHREE(THREE, k) {
    const S = (n, def, min) => Math.max(min || 5, Math.round((n || def) * k));
    const T = Object.create(THREE);
    T.SphereGeometry = function (r, w, h, a, b, c, d) { return new THREE.SphereGeometry(r, S(w, 32, 6), S(h, 16, 4), a, b, c, d); };
    T.CylinderGeometry = function (r1, r2, h, rs, hs, offen, a, b) { return new THREE.CylinderGeometry(r1, r2, h, S(rs, 8, 6), hs, offen, a, b); };
    T.TorusGeometry = function (r, t, rs, ts, arc) { return new THREE.TorusGeometry(r, t, S(rs, 8, 3), S(ts, 6, 6), arc); };
    T.LatheGeometry = function (pts, seg, a, b) { return new THREE.LatheGeometry(pts, S(seg, 12, 6), a, b); };
    T.ConeGeometry = function (r, h, rs, hs, offen, a, b) { return new THREE.ConeGeometry(r, h, S(rs, 8, 4), hs, offen, a, b); };
    T.IcosahedronGeometry = function (r) { return new THREE.IcosahedronGeometry(r, 0); };
    T.ExtrudeGeometry = function (sh, o) { return new THREE.ExtrudeGeometry(sh, Object.assign({}, o, { bevelSegments: 1, curveSegments: 3 })); };
    T.SPARSAM = true;
    return T;
  }

  // Viele kleine Teile zu einer Geometrie (eine Zeichnung statt vieler) – mit Vertexfarben
  function verschmelze(THREE, teile) {
    let n = 0;
    const gs = teile.map(t => { const g = t.geo.index ? t.geo.toNonIndexed() : t.geo.clone(); g.applyMatrix4(t.matrix); n += g.attributes.position.count; return g; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    gs.forEach((g, i) => {
      const m = g.attributes.position.count, c = teile[i].farbe;
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      for (let k = 0; k < m; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; }
      o += m; g.dispose(); if (teile[i].weg) teile[i].geo.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return out;
  }

  // Kopfform (Faktor für den Radius, Eingabe: Einheitsvektor): Pausbacken, kleines Kinn, runder Hinterkopf
  let KF_W = 0.065, KF_K = -0.07, KF_WY = -0.4, KF_J = 0, KF_C = 0, KF_U = 0, KF_UL = 0; // Wangen- und Kinnform der gerade gebauten Figur
  function kopfFaktor(x, y, z) {
    const ax = Math.abs(x);
    const wange = KF_W * Math.exp(-((ax - 0.58) * (ax - 0.58) + (y - KF_WY) * (y - KF_WY) + (z - 0.66) * (z - 0.66)) / 0.07);
    // optional: Kieferlinie (Seiten unten schmaler) und kleines, definiertes Kinn (unten Mitte länger)
    const kiefer = KF_J ? -KF_J * glatt((-y + 0.02) / 0.7) * Math.max(glatt((ax - 0.1) / 0.55), 1.3 * glatt((0.25 - z) / 0.5)) : 0;
    const kinnL = KF_C ? KF_C * Math.exp(-(ax * ax / 0.05 + (y + 0.82) * (y + 0.82) / 0.07)) * glatt((z + 0.1) / 0.6) : 0;
    const kinn = KF_K * glatt((-y - 0.55) / 0.45) * (0.6 + 0.4 * ax);
    const hinten = 0.045 * glatt((-z - 0.15) / 0.6) * glatt((y + 0.35) / 0.6);
    // optional: sanfte, runde Verjüngung im unteren Drittel (nur in der Breite, Kinn bleibt rund)
    const unten = KF_U ? -KF_U * glatt((-y - 0.12) / 0.8) * x * x : 0;
    // nur Ultra: weiche Wangenäpfel, sanft gerundetes Kinn, minimal schmalere Schläfen
    const ultra = KF_UL ? KF_UL * (0.022 * Math.exp(-((ax - 0.4) * (ax - 0.4) / 0.03 + (y + 0.26) * (y + 0.26) / 0.025 + (z - 0.82) * (z - 0.82) / 0.05))
      + 0.016 * Math.exp(-(ax * ax / 0.03 + (y + 0.8) * (y + 0.8) / 0.03)) * glatt((z + 0.1) / 0.5)
      - 0.012 * Math.exp(-((ax - 0.85) * (ax - 0.85) / 0.03 + (y - 0.3) * (y - 0.3) / 0.04)) * glatt((z + 0.2) / 0.5)) : 0;
    return 1 + wange + kinn + hinten + kiefer + kinnL + unten + ultra;
  }
  function formeKopf(geo) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z) || 1, k = kopfFaktor(x / l, y / l, z / l);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Haaransatz (y des Einheitsvektors) abhängig vom Winkel phi (0 = vorn, PI = hinten)
  function haaransatz(phi, o) {
    const st = o.stirn == null ? 0.5 : o.stirn, sl = o.schlaefe == null ? 0.16 : o.schlaefe, nk = o.nacken == null ? -0.42 : o.nacken;
    return phi < 0.55 ? st - phi * 0.12 : phi < 1.35 ? mix(st - 0.066, sl, glatt((phi - 0.55) / 0.8)) : mix(sl, nk, glatt((phi - 1.35) / 1.3));
  }

  // Haarkappe: Kugel, die nur oberhalb des Haaransatzes bleibt; Kante sauber auf den Ansatz geschoben; optional Fade an den Seiten
  function haarGeo(THREE, KR, W, o) {
    const geo = W.merk(new THREE.SphereGeometry(KR, o.seg ? o.seg[0] : o.hq ? 64 : 36, o.seg ? o.seg[1] : o.hq ? 44 : 26));
    const p = geo.attributes.position, n = p.count, drin = new Uint8Array(n), col = new Float32Array(n * 3);
    const dunkel = W.farbe(o.farbe), seite = W.farbe(o.seite || o.farbe), tmp = new THREE.Color(), dk = o.dick == null ? 0.07 : o.dick;
    for (let i = 0; i < n; i++) {
      const x = p.getX(i) / KR, y = p.getY(i) / KR, z = p.getZ(i) / KR;
      const phi = Math.abs(Math.atan2(x, z)), grenze = haaransatz(phi, o), ueber = y - grenze;
      const dicke = kopfFaktor(x, y, z) * (1.026 + dk * glatt((y - 0.35) / 0.6) + 0.02 * glatt(ueber / 0.3));
      drin[i] = ueber > -0.12 && (!o.nurSeite || (y < 0.3 && phi > 0.8)) ? 1 : 0;
      if (ueber < 0) {
        const hr = Math.sqrt(Math.max(0, 1 - grenze * grenze)), w = Math.atan2(x, z);
        p.setXYZ(i, Math.sin(w) * hr * KR * dicke, grenze * KR * dicke, Math.cos(w) * hr * KR * dicke);
      } else p.setXYZ(i, p.getX(i) * dicke, p.getY(i) * dicke, p.getZ(i) * dicke);
      const k = o.fade ? glatt(ueber / 0.28) * (phi > 0.6 ? 1 : 0) + (phi <= 0.6 ? 1 : 0) : 1;
      tmp.copy(seite).lerp(dunkel, klemme(k, 0, 1));
      if (o.streifen) tmp.multiplyScalar(1 + 0.35 * Math.max(0, Math.sin((x - 0.45 * z) * 46)) * glatt(ueber / 0.2));
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    const idx = geo.index.array, neu = [];
    for (let k = 0; k < idx.length; k += 3) if (drin[idx[k]] && drin[idx[k + 1]] && drin[idx[k + 2]]) neu.push(idx[k], idx[k + 1], idx[k + 2]);
    geo.setIndex(neu); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    return geo;
  }

  // Seitlich gekämmter Pony: flache, schräg über die Stirn gelegte Strähnen (von Leons rechter Seite zur linken Stirnseite)
  function ponyGeo(THREE, KR, W, o) {
    const S = o.straehnen, NT = o.ultra ? 16 : o.hq ? 12 : 7, NV = o.ultra ? 5 : 5, pos = [], col = [], idx = [];
    const basis = W.farbe(o.farbe), tmp = new THREE.Color(), glanz = o.glanz ? W.farbe(o.glanz) : null;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t0 = new THREE.Vector3(), q = new THREE.Vector3(), ax = new THREE.Vector3();
    const kugel = (x, y, v) => v.set(x, y, Math.sqrt(Math.max(0.02, 1 - x * x - y * y))).normalize();
    S.forEach((s, si) => {
      kugel(s[0], s[1], a); kugel(s[2], s[3], b); const w = s[4], hell = 0.9 + 0.25 * ((si * 37) % 7) / 7;
      const start = pos.length / 3;
      for (let i = 0; i <= NT; i++) {
        const t = i / NT;
        c.copy(a).lerp(b, t); c.y += Math.sin(t * Math.PI) * 0.035; c.normalize();
        t0.copy(b).sub(a); t0.addScaledVector(c, -t0.dot(c)).normalize(); ax.crossVectors(c, t0).normalize();
        const breite = w * (1 - 0.9 * Math.pow(t, 2.2)) * (0.75 + 0.25 * Math.sin(Math.min(1, t * 4) * Math.PI / 2));
        for (let j = 0; j < NV; j++) {
          const v = j / (NV - 1) * 2 - 1;
          q.copy(c).addScaledVector(ax, v * breite).normalize();
          const r = KR * kopfFaktor(q.x, q.y, q.z) * (1.05 + (o.kappe || 0) * glatt((q.y - 0.35) / 0.6) + o.dicke * (1 - v * v) * (1 - 0.7 * t) + 0.012 * Math.sin(t * Math.PI));
          pos.push(q.x * r, q.y * r, q.z * r);
          tmp.copy(basis).multiplyScalar(hell * (1 + 0.3 * (1 - Math.abs(v)) * (1 - t)));
          if (glanz) { tmp.multiplyScalar(0.8 + 0.25 * (1 - v * v)); tmp.lerp(glanz, 0.55 * Math.exp(-(q.y - 0.74) * (q.y - 0.74) / 0.004) * (1 - v * v) * glatt((q.z + 0.2) / 0.6)); }
          col.push(tmp.r, tmp.g, tmp.b);
        }
      }
      for (let i = 0; i < NT; i++) for (let j = 0; j < NV - 1; j++) {
        const k = start + i * NV + j;
        idx.push(k, k + NV, k + 1, k + 1, k + NV, k + NV + 1);
      }
    });
    const g = W.merk(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  // Haarsträhnen: flache, leicht gebogene Spitzen, die vom Wirbel weg nach vorn/oben stehen (Volumen oben, Tolle vorn)
  function straehnenGeo(THREE, KR, W, o, rnd) {
    const teile = [], wirbel = new THREE.Vector3(o.wx || 0, o.wy == null ? 0.72 : o.wy, o.wz == null ? -0.69 : o.wz).normalize();
    const basis = new THREE.ConeGeometry(1, 1, o.hq ? 10 : 7, o.hq ? 4 : 3, true); basis.translate(0, 0.5, 0);
    const c1 = W.farbe(o.farbe), c2 = W.farbe(o.farbe2 || o.farbe);
    const d = new THREE.Vector3(), t = new THREE.Vector3(), x = new THREE.Vector3(), dir = new THREE.Vector3(), nn = new THREE.Vector3(), m = new THREE.Matrix4();
    let versuche = 0;
    while (teile.length < o.n && versuche++ < o.n * 60) {
      d.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); const l2 = d.lengthSq(); if (l2 > 1 || l2 < 0.02) continue; d.normalize();
      const phi = Math.abs(Math.atan2(d.x, d.z));
      if (d.y < haaransatz(phi, o) + (o.rand == null ? 0.17 : o.rand)) continue;
      if (o.nurVorn && d.z < 0.15) continue;
      if (d.z < (o.minZ == null ? -0.35 : o.minZ)) continue;
      const vorn = glatt((d.z - 0.1) / 0.65);
      t.copy(d).sub(wirbel); t.addScaledVector(d, -t.dot(d)); if (t.lengthSq() < 1e-4) t.set(0, 0, 1).addScaledVector(d, -d.z); t.normalize();
      dir.copy(t).addScaledVector(d, mix(o.liftH == null ? 0.12 : o.liftH, o.liftV == null ? 0.7 : o.liftV, vorn)).normalize();
      x.crossVectors(dir, d).normalize(); nn.crossVectors(x, dir).normalize();
      const len = KR * mix(o.lH == null ? 0.3 : o.lH, o.lV == null ? 0.55 : o.lV, vorn) * (0.85 + rnd() * 0.3);
      const br = KR * (o.breite == null ? 0.17 : o.breite) * (0.85 + rnd() * 0.35);
      const knick = mix(o.knickH == null ? 0.5 : o.knickH, o.knickV == null ? 0.18 : o.knickV, vorn);
      const g = basis.clone(), pa = g.attributes.position;
      for (let k = 0; k < pa.count; k++) { const yy = pa.getY(k); pa.setXYZ(k, pa.getX(k) * br * (1 - yy * 0.15), yy * len, pa.getZ(k) * br * 0.5 - knick * yy * yy * len); }
      g.computeVertexNormals();
      const kf = kopfFaktor(d.x, d.y, d.z) * KR * (1.02 + (o.dick == null ? 0.07 : o.dick) * glatt((d.y - 0.35) / 0.6));
      m.makeBasis(x, dir, nn); m.setPosition(d.x * kf, d.y * kf, d.z * kf);
      teile.push({ geo: g, matrix: m.clone(), farbe: c1.clone().lerp(c2, rnd()), weg: true });
    }
    basis.dispose();
    return W.merk(verschmelze(THREE, teile));
  }

  // Ultra: Haar als geschichtete Büschel (flache, spitz zulaufende Bänder) – vom Wirbel hinten oben nach vorn und
  // zur Seite gekämmt, an den Seiten kurz und nach unten; Glanzband über dem Oberkopf
  function buescheGeo(THREE, KR, W, o, rnd) {
    const NT = o.nt || 6, NV = 4, pos = [], col = [], idx = [], SW = o.schwungK == null ? 0.75 : o.schwungK, LK = o.laenge || 1;
    const c1 = W.farbe(o.farbe), cS = W.farbe(o.seite || o.farbe), cG = W.farbe(o.glanz || "#8a8fb8"), tmp = new THREE.Color();
    const wirbel = (o.wirbel ? new THREE.Vector3().fromArray(o.wirbel) : new THREE.Vector3(0.12, 0.6, -0.79)).normalize(), schwung = new THREE.Vector3(0.55, -0.12, 1), runter = new THREE.Vector3(0, -1, -0.25);
    const d = new THREE.Vector3(), dir = new THREE.Vector3(), t2 = new THREE.Vector3(), c = new THREE.Vector3(), ax = new THREE.Vector3(), q = new THREE.Vector3();
    const tang = (v, at, out) => out.copy(v).addScaledVector(at, -v.dot(at)).normalize();
    let n = 0, versuche = 0;
    while (n < o.n && versuche++ < o.n * 80) {
      d.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); const l2 = d.lengthSq(); if (l2 > 1 || l2 < 0.02) continue; d.normalize();
      const phi = Math.abs(Math.atan2(d.x, d.z)), grenze = haaransatz(phi, o);
      if (d.y < grenze + 0.05) continue;
      if (!o.ohnePony && d.z > 0.3 && d.y < 0.9 && phi < 0.9) continue; // vorn liegt der Pony
      const lage = n / o.n, oben = glatt((d.y - 0.25) / 0.55), vorn = glatt((d.z + 0.2) / 0.8), seite = 1 - oben;
      const L = mix(0.2, 0.46, oben) * LK * (0.8 + rnd() * 0.4), w = mix(0.075, 0.14, oben) * (o.breite || 1) * (0.8 + rnd() * 0.35), hell = 0.86 + rnd() * 0.24;
      const start = pos.length / 3;
      c.copy(d);
      tang(t2.copy(d).sub(wirbel), d, dir); if (!isFinite(dir.x)) dir.set(0, 0, 1);
      dir.lerp(tang(schwung, d, t2), SW * oben * vorn).lerp(tang(runter, d, t2), 0.85 * seite).normalize();
      for (let i = 0; i <= NT; i++) {
        const t = i / NT;
        if (i > 0) { // weiter entlang der Kopfform, aber nie unter den Haaransatz (keine Spitzen auf der Haut)
          q.copy(c).addScaledVector(dir, L / NT).normalize();
          if (q.y > haaransatz(Math.abs(Math.atan2(q.x, q.z)), o) + 0.03) c.copy(q);
          tang(dir, c, dir); dir.lerp(tang(runter, c, t2), 0.06 * seite + 0.02).normalize(); }
        ax.crossVectors(c, dir).normalize();
        const breite = w * (1 - 0.92 * Math.pow(t, 1.8)) * (0.7 + 0.3 * Math.sin(Math.min(1, t * 3) * Math.PI / 2));
        for (let j = 0; j < NV; j++) {
          const v = j / (NV - 1) * 2 - 1;
          q.copy(c).addScaledVector(ax, v * breite).normalize();
          const ueber = q.y - haaransatz(Math.abs(Math.atan2(q.x, q.z)), o);
          const r = KR * kopfFaktor(q.x, q.y, q.z) * (1.03 + (o.dick || 0.03) * glatt((q.y - 0.35) / 0.6) + 0.02 * glatt(ueber / 0.3) + 0.004 + lage * 0.012 * oben
            + 0.016 * (1 - v * v) * (1 - 0.7 * t) * mix(0.4, 1, oben) + 0.008 * Math.sin(t * Math.PI) * oben);
          pos.push(q.x * r, q.y * r, q.z * r);
          const fade = o.seite ? glatt(ueber / 0.28) * (Math.abs(Math.atan2(q.x, q.z)) > 0.6 ? 1 : 0) + (Math.abs(Math.atan2(q.x, q.z)) <= 0.6 ? 1 : 0) : 1;
          tmp.copy(cS).lerp(c1, klemme(fade, 0, 1)).multiplyScalar(hell * (0.72 + 0.4 * (1 - v * v)) * (1 - 0.25 * t));
          tmp.lerp(cG, 0.38 * Math.exp(-(q.y - 0.74) * (q.y - 0.74) / 0.005) * (1 - v * v) * glatt((q.z + 0.3) / 0.6));
          col.push(tmp.r, tmp.g, tmp.b);
        }
      }
      for (let i = 0; i < NT; i++) for (let j = 0; j < NV - 1; j++) { const k = start + i * NV + j; idx.push(k, k + NV, k + 1, k + 1, k + NV, k + NV + 1); }
      n++;
    }
    const g = W.merk(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // Ultra: geripptes Bündchen (Zylinder mit feinen Längsrippen)
  function rippGeo(THREE, r1, r2, h, n, amp) {
    const g = new THREE.CylinderGeometry(r1, r2, h, n * 4, 2, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), w = Math.atan2(x, z), k = 1 + amp * (0.5 + 0.5 * Math.cos(w * n)); p.setX(i, x * k); p.setZ(i, z * k); }
    g.computeVertexNormals();
    return g;
  }
  // Ultra: Jeansstoff (Köper-Diagonale, hellere Front, weiche Knitterfalten an Knie und Saum)
  function jeansLeinwand(grund, hell) {
    const cv = leinwand(256, 512), g = cv.getContext("2d");
    g.fillStyle = grund; g.fillRect(0, 0, 256, 512);
    const vf = g.createLinearGradient(0, 0, 256, 0); // u = 0 / 1 ist vorn
    vf.addColorStop(0, hell); vf.addColorStop(0.16, "rgba(0,0,0,0)"); vf.addColorStop(0.84, "rgba(0,0,0,0)"); vf.addColorStop(1, hell);
    g.globalAlpha = 0.45; g.fillStyle = vf; g.fillRect(0, 0, 256, 512); g.globalAlpha = 1;
    g.lineWidth = 1;
    for (let k = -512; k < 512; k += 4) { g.strokeStyle = k % 8 ? "rgba(255,255,255,.05)" : "rgba(10,20,60,.07)"; g.beginPath(); g.moveTo(k, 512); g.lineTo(k + 512, 0); g.stroke(); }
    [[40, 0.18], [70, 0.14], [100, 0.1], [430, 0.12], [462, 0.16], [490, 0.12]].forEach(([y, a], i) => {
      for (const [dy, f] of [[-5, "rgba(255,255,255," + a + ")"], [4, "rgba(8,16,50," + (a * 1.1) + ")"]]) {
        g.strokeStyle = f; g.lineWidth = 5; g.beginPath();
        for (let x = 0; x <= 256; x += 8) { const yy = y + dy + Math.sin(x / 256 * TAU * 2 + i) * 6; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
        g.stroke();
      }
    });
    return cv;
  }

  // Locken: viele kleine Kugeln auf der Kappe
  function lockenGeo(THREE, KR, W, o, rnd) {
    const teile = [], basis = new THREE.IcosahedronGeometry(1, 1), d = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const c1 = W.farbe(o.farbe), c2 = W.farbe(o.farbe2 || o.farbe);
    let versuche = 0;
    while (teile.length < o.n && versuche++ < o.n * 60) {
      d.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); const l2 = d.lengthSq(); if (l2 > 1 || l2 < 0.02) continue; d.normalize();
      if (d.y < haaransatz(Math.abs(Math.atan2(d.x, d.z)), o) + 0.06) continue;
      const r = KR * (0.17 + rnd() * 0.07), kf = kopfFaktor(d.x, d.y, d.z) * KR * 1.06;
      s.setScalar(r); q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      m.compose(new THREE.Vector3(d.x * kf, d.y * kf, d.z * kf), q, s);
      teile.push({ geo: basis, matrix: m.clone(), farbe: c1.clone().lerp(c2, rnd()) });
    }
    const out = verschmelze(THREE, teile); basis.dispose();
    return W.merk(out);
  }

  // Gesicht auf die Leinwand malen. Logische Größe 512 × 428 (x = Seite, y = Stirn bis Kinn)
  function gesichtMalen(g, o) {
    const w = 512, h = 428;
    g.clearRect(0, 0, w, h);
    const cx = w / 2, A = o.augGr || 1, ey = 200 + (o.augY || 0), ex = 108 + (A - 1) * 20 + (o.augAbst || 0), aus = o.ausdruck, zu = o.zu, blick = o.blick || 0;
    const linie = "#2a2030", iris = o.iris || "#5a3626", haut = o.haut || HAUT;
    g.lineCap = "round"; g.lineJoin = "round";
    if (o.schatten) { // leicht dunklere Haut an Schläfen und Kieferlinie
      [[-1, 0], [1, 0]].forEach(([s]) => {
        [[cx + s * 214, 120, 64, 0.2], [cx + s * 196, 336, 66, 0.22]].forEach(([x, y, r, a]) => {
          const gr = g.createRadialGradient(x, y, 4, x, y, r); gr.addColorStop(0, "rgba(110,62,34," + a + ")"); gr.addColorStop(1, "rgba(110,62,34,0)");
          g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
        });
      });
    }
    // Bäckchen
    [-1, 1].forEach(s => {
      const r = g.createRadialGradient(cx + s * 152, 298, 4, cx + s * 152, 298, 58);
      r.addColorStop(0, "rgba(255,100,105," + (o.backen == null ? 0.55 : o.backen) + ")"); r.addColorStop(1, "rgba(255,120,110,0)");
      g.fillStyle = r; g.fillRect(cx + s * 152 - 62, 236, 124, 124);
    });
    if (o.sommersprossen) {
      g.fillStyle = "rgba(150,80,50,.5)";
      [[-176, 262], [-154, 280], [-132, 258], [-150, 248], [132, 258], [154, 280], [176, 262], [150, 248]].forEach(p => { g.beginPath(); g.arc(cx + p[0], p[1], 5, 0, TAU); g.fill(); });
    }
    // Augenbrauen: kräftige, weiche Bögen
    g.strokeStyle = o.braue || HAAR;
    [-1, 1].forEach(s => {
      const hoch = aus === "staunen" ? -28 : aus === "konzentriert" ? 6 : aus === "ups" ? -14 : aus === "lachen" ? -10 : 0;
      const schraeg = aus === "konzentriert" ? 16 : aus === "ups" ? -14 : aus === "staunen" ? -6 : 0;
      const x0 = cx + s * (ex - 48 * A - (o.braueInnen || 0)), x1 = cx + s * (ex + 46 * A);
      const keck = (aus === "verschmitzt" || (o.keck && (aus === "grinsen" || aus === "froh"))) && s === 1 ? -9 : 0;
      const nah = o.braueNah || 0;
      const y0 = ey - 72 * A + hoch + schraeg + keck + nah, ym = ey - (o.braueFlach ? 77 : o.braueGerade ? 84 : 96) * A + hoch + keck + nah, y1 = ey - 76 * A + hoch - schraeg * 0.3 + keck + nah;
      if (o.fein) { g.save(); if (!o.billig) g.filter = "blur(1.6px)"; g.globalAlpha = 0.88; }
      g.lineWidth = 13 * (o.braueDicke || 1); g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx + s * ex, ym, x1, y1); g.stroke();
      g.lineWidth = 21 * (o.braueDicke || 1); g.beginPath(); g.moveTo(mix(x0, x1, 0.12), mix(y0, ym, 0.3) + 2); g.quadraticCurveTo(cx + s * (ex - 6), ym + 2, mix(x0, x1, 0.62), mix(ym, y1, 0.4) + 3); g.stroke();
      if (o.fein) { // weiche Brauen: feine Härchen in Wuchsrichtung über dem weichen Grund
        g.restore(); g.save(); g.lineWidth = 1.7; g.globalAlpha = 0.75;
        const dk = (o.braueDicke || 1) * 9;
        for (let k = 0; k < 46; k++) {
          const t = (k + 0.5) / 46, u = 1 - t, px = u * u * x0 + 2 * u * t * (cx + s * ex) + t * t * x1, py = u * u * y0 + 2 * u * t * ym + t * t * y1;
          const tx = 2 * u * (cx + s * ex - x0) + 2 * t * (x1 - cx - s * ex), ty = 2 * u * (ym - y0) + 2 * t * (y1 - ym), tl = Math.hypot(tx, ty) || 1;
          const off = (((k * 53) % 11) / 10 - 0.5) * dk * (1 - 0.5 * t), steil = mix(-0.9, -0.25, t);
          const ax = px - ty / tl * off * -1, ay = py + tx / tl * off * -1 + 2;
          const l = 9 + ((k * 31) % 5);
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + (tx / tl) * l * 0.8, ay + (ty / tl) * l * 0.8 + steil * l * 0.6); g.stroke();
        }
        g.restore();
      }
    });
    // Augen: groß, Iris mit Verlauf, zwei Glanzpunkte, dicke Oberlid-Linie
    [-1, 1].forEach(s => {
      const x = cx + s * ex, rx = 50 * A, ryV = 61 * A * (o.augFlach || 1);
      if (aus === "ups") {
        g.strokeStyle = linie; g.lineWidth = 11; g.beginPath();
        g.moveTo(x - s * 30, ey - 22); g.lineTo(x + s * 18, ey); g.lineTo(x - s * 30, ey + 22); g.stroke(); return;
      }
      if (zu > 0.6) {
        g.strokeStyle = linie; g.lineWidth = 10; g.beginPath(); g.moveTo(x - 42 * A, ey + 4); g.quadraticCurveTo(x, ey + 28 * A, x + 42 * A, ey + 4); g.stroke();
        if (o.wimpern) { g.lineWidth = 6; g.beginPath(); g.moveTo(x + s * 40 * A, ey + 6); g.lineTo(x + s * 54 * A, ey - 2); g.stroke(); }
        return;
      }
      const ry = aus === "lachen" ? ryV * (o.lachAuge ? o.lachAuge + 0.1 : 0.78) : aus === "grinsen" ? ryV * (o.lachAuge || 0.66) : ryV;
      // Mandelform: innen etwas tiefer, außen leicht angehoben, oben flacher Bogen
      const mandel = !!o.augForm, ia = x - s * rx, aa = x + s * rx, iy0 = ey + ry * 0.12, ay0 = ey - ry * 0.1;
      const augPfad = () => { g.beginPath(); if (mandel) { g.moveTo(ia, iy0); g.bezierCurveTo(x - s * rx * 0.55, ey - ry * 1.32, x + s * rx * 0.55, ey - ry * 1.38, aa, ay0); g.bezierCurveTo(x + s * rx * 0.6, ey + ry * 1.22, x - s * rx * 0.5, ey + ry * 1.18, ia, iy0); g.closePath(); } else g.ellipse(x, ey, rx, ry, 0, 0, TAU); };
      g.save();
      augPfad(); g.fillStyle = "#ffffff"; g.fill(); g.clip();
      const ix = x + blick * 15 * A + s * 2, iy = ey + 7 * A * (o.augFlach || 1), ir = 38 * A * (o.irisGr || 1);
      const gi = g.createRadialGradient(ix, iy + ir * 0.45, ir * 0.08, ix, iy, ir);
      gi.addColorStop(0, ton(iris, 1.55)); gi.addColorStop(0.6, iris); gi.addColorStop(1, ton(iris, 0.55));
      g.fillStyle = gi; g.beginPath(); g.arc(ix, iy, ir, 0, TAU); g.fill();
      if (o.fein) { // Iris: feine helle Fasern, dunkler Ring am Rand, weiche Pupille, zwei Glanzlichter
        const gw = g.createRadialGradient(ix, iy + ir * 0.35, ir * 0.1, ix, iy + ir * 0.2, ir * 0.95); gw.addColorStop(0, "rgba(214,150,92,.55)"); gw.addColorStop(0.55, "rgba(160,100,60,.18)"); gw.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gw; g.beginPath(); g.arc(ix, iy, ir, 0, TAU); g.fill();
        g.lineWidth = 1.1;
        for (let k = 0; k < 44; k++) {
          const w = k / 44 * TAU + ((k * 7) % 3) * 0.03, r0 = ir * (0.6 + ((k * 13) % 4) * 0.02), r1 = ir * (0.86 + ((k * 17) % 5) * 0.025);
          g.strokeStyle = k % 3 ? "rgba(235,180,120,.28)" : "rgba(40,20,12,.25)";
          g.beginPath(); g.moveTo(ix + Math.cos(w) * r0, iy + Math.sin(w) * r0); g.lineTo(ix + Math.cos(w + 0.05) * r1, iy + Math.sin(w + 0.05) * r1); g.stroke();
        }
        g.strokeStyle = "rgba(20,10,10,.7)"; g.lineWidth = 3.2; g.beginPath(); g.arc(ix, iy, ir * 0.96, 0, TAU); g.stroke();
        const gp = g.createRadialGradient(ix, iy, ir * 0.42, ix, iy, ir * 0.6); gp.addColorStop(0, "#0b0710"); gp.addColorStop(1, "rgba(11,7,16,0)");
        g.fillStyle = gp; g.beginPath(); g.arc(ix, iy, ir * 0.6, 0, TAU); g.fill();
        const gh = g.createRadialGradient(ix - ir * 0.34, iy - ir * 0.38, 0, ix - ir * 0.34, iy - ir * 0.38, ir * 0.48); gh.addColorStop(0, "rgba(255,255,255,1)"); gh.addColorStop(0.62, "rgba(255,255,255,.95)"); gh.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gh; g.beginPath(); g.ellipse(ix - ir * 0.34, iy - ir * 0.38, ir * 0.4, ir * 0.46, -0.4, 0, TAU); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(ix + ir * 0.42, iy + ir * 0.36, ir * 0.13, 0, TAU); g.fill();
        g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.ellipse(ix + ir * 0.05, iy + ir * 0.62, ir * 0.35, ir * 0.1, 0, 0, TAU); g.fill();
      } else {
      g.fillStyle = "#120d18"; g.beginPath(); g.arc(ix, iy, ir * 0.55, 0, TAU); g.fill();
      g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(ix - ir * 0.36, iy - ir * 0.4, ir * 0.36, ir * 0.42, -0.4, 0, TAU); g.fill();
      g.beginPath(); g.arc(ix + ir * 0.42, iy + ir * 0.38, ir * 0.16, 0, TAU); g.fill();
      }
      const sch = g.createLinearGradient(0, ey - ry, 0, ey - ry + 26 * A); sch.addColorStop(0, "rgba(70,30,50,.35)"); sch.addColorStop(1, "rgba(70,30,50,0)");
      g.fillStyle = sch; g.fillRect(x - rx, ey - ry, rx * 2, 26 * A);
      if (aus === "lachen" || aus === "grinsen") { g.fillStyle = haut; g.beginPath(); g.ellipse(x, ey + ry + 16, rx + 8, 30, 0, 0, TAU); g.fill(); }
      g.restore();
      g.strokeStyle = linie; g.lineWidth = 9 * A * (o.lidDick || 1); g.beginPath();
      if (mandel) { g.moveTo(ia, iy0); g.bezierCurveTo(x - s * rx * 0.55, ey - ry * 1.32, x + s * rx * 0.55, ey - ry * 1.38, aa, ay0); } else g.ellipse(x, ey, rx, ry, 0, Math.PI * 1.04, Math.PI * 1.96);
      g.stroke();
      if (o.fein) { // feine Wimpern entlang des Oberlids (außen etwas länger) und ein zarter Unterlid-Strich
        g.lineWidth = 2.3 * A;
        for (let k = 0; k < 15; k++) {
          const t = 0.18 + k / 14 * 0.8, u = 1 - t;
          const P0x = ia, P1x = x - s * rx * 0.55, P2x = x + s * rx * 0.55, P3x = aa, P0y = iy0, P1y = ey - ry * 1.32, P2y = ey - ry * 1.38, P3y = ay0;
          const px = mandel ? u * u * u * P0x + 3 * u * u * t * P1x + 3 * u * t * t * P2x + t * t * t * P3x : x + s * rx * Math.cos(Math.PI - t * Math.PI * 0.92);
          const py = mandel ? u * u * u * P0y + 3 * u * u * t * P1y + 3 * u * t * t * P2y + t * t * t * P3y : ey - ry * Math.sin(Math.PI - t * Math.PI * 0.92);
          const l = (5 + 9 * t * t) * A, w = -1.25 + t * 0.85;
          g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + s * Math.cos(w) * l * 0.4, py - l * 0.7, px + s * Math.cos(w) * l, py + Math.sin(w) * l); g.stroke();
        }
        g.save(); g.strokeStyle = "rgba(90,50,60,.32)"; g.lineWidth = 2.4 * A; g.beginPath();
        if (mandel) { g.moveTo(mix(ia, aa, 0.12), mix(iy0, ay0, 0.12) + ry * 0.12); g.bezierCurveTo(x - s * rx * 0.4, ey + ry * 1.05, x + s * rx * 0.55, ey + ry * 1.08, mix(ia, aa, 0.95), mix(iy0, ay0, 0.95) + ry * 0.08); }
        else g.ellipse(x, ey, rx * 0.95, ry * 0.95, 0, 0.15, Math.PI - 0.15);
        g.stroke(); g.restore();
      } else if (o.wimpernDicht) { // kurze, dichte Wimpern am äußeren Oberlid (nicht verspielt)
        g.lineWidth = 4.5 * A;
        [0.55, 0.72, 0.88].forEach((t, k) => { const px = mix(x, aa, t), py = mix(ey - ry * 1.0, ay0, t * t) - 2; g.beginPath(); g.moveTo(px, py); g.lineTo(px + s * (7 + k * 3) * A, py - (10 - k * 2) * A); g.stroke(); });
      }
      if (o.wimpern) {
        g.lineWidth = 6.5 * A;
        [0.0, 0.22].forEach(k => { const a = -0.25 - k; g.beginPath(); g.moveTo(x + s * rx * Math.cos(a), ey + ry * Math.sin(a)); g.lineTo(x + s * (rx * Math.cos(a) + 16 * A), ey + ry * Math.sin(a) - 12 * A); g.stroke(); });
      }
    });
    // Schnurrbart (bei Bart)
    const my = 330;
    if (o.fein) { // zarte Nasenschatten unter der Spitze und an den Flügeln, kleine Lichtkante
      const ns = g.createRadialGradient(cx, 302, 2, cx, 302, 34); ns.addColorStop(0, "rgba(170,90,70,.26)"); ns.addColorStop(1, "rgba(170,90,70,0)");
      g.save(); g.translate(cx, 302); g.scale(1, 0.4); g.translate(-cx, -302); g.fillStyle = ns; g.fillRect(cx - 40, 262, 80, 80); g.restore();
      [-1, 1].forEach(s => { const fg = g.createRadialGradient(cx + s * 30, 282, 1, cx + s * 30, 282, 16); fg.addColorStop(0, "rgba(170,90,70,.16)"); fg.addColorStop(1, "rgba(170,90,70,0)"); g.fillStyle = fg; g.fillRect(cx + s * 30 - 16, 266, 32, 32); });
      const sw = g.createRadialGradient(cx, 312, 1, cx, 312, 10); sw.addColorStop(0, "rgba(190,110,90,.12)"); sw.addColorStop(1, "rgba(190,110,90,0)"); g.fillStyle = sw; g.fillRect(cx - 10, 302, 20, 20);
    }
    if (o.bart) { g.fillStyle = o.bart; g.beginPath(); g.moveTo(cx - 84, my - 8); g.quadraticCurveTo(cx - 40, my - 44, cx, my - 26); g.quadraticCurveTo(cx + 40, my - 44, cx + 84, my - 8); g.quadraticCurveTo(cx + 40, my - 18, cx, my - 12); g.quadraticCurveTo(cx - 40, my - 18, cx - 84, my - 8); g.fill(); }
    // Mund
    if (aus === "lachen" || aus === "jubel") {
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.moveTo(cx - 72, my - 14); g.quadraticCurveTo(cx, my - 2, cx + 72, my - 14); g.quadraticCurveTo(cx + 52, my + 64, cx, my + 66); g.quadraticCurveTo(cx - 52, my + 64, cx - 72, my - 14); g.fill();
      g.save(); g.clip();
      g.fillStyle = "#ffffff"; g.fillRect(cx - 72, my - 20, 144, 27);
      g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 60, 40, 23, 0, 0, TAU); g.fill();
      g.restore();
    } else if (aus === "staunen") {
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.ellipse(cx, my + 8, 24, 30, 0, 0, TAU); g.fill();
      g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 24, 14, 9, 0, 0, TAU); g.fill();
    } else if (aus === "ups") {
      g.strokeStyle = "#7a2b3a"; g.lineWidth = 11; g.beginPath(); g.moveTo(cx - 48, my + 10);
      for (let k = 1; k <= 4; k++) g.lineTo(cx - 48 + k * 24, my + 10 + (k % 2 ? -12 : 0)); g.stroke();
    } else if (aus === "konzentriert") {
      g.strokeStyle = "#7a2b3a"; g.lineWidth = 12; g.beginPath(); g.moveTo(cx - 44, my + 6); g.quadraticCurveTo(cx + 6, my + 24, cx + 52, my - 6); g.stroke();
    } else if (aus === "laecheln") {
      g.strokeStyle = "#7a2b3a"; g.lineWidth = 11; g.beginPath(); g.moveTo(cx - 54, my - 6); g.quadraticCurveTo(cx, my + 30, cx + 54, my - 6); g.stroke();
    } else if (aus === "grinsen") { // freundliches Lächeln, leicht geöffnet, durchgehende gleichmäßige obere Zahnreihe
      g.save(); if (o.schief) { g.translate(cx, my); g.rotate(-o.schief); g.translate(-cx + 6, -my - 2); }
      if (o.mundBreite) { g.translate(cx, my); g.scale(o.mundBreite, 1); g.translate(-cx, -my); }
      if (o.unterlippe) { g.strokeStyle = "rgba(176,92,84,.65)"; g.lineWidth = 13; g.beginPath(); g.moveTo(cx - 52, my + 20); g.quadraticCurveTo(cx, my + 48, cx + 52, my + 20); g.stroke(); }
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.moveTo(cx - 84, my - 14); g.quadraticCurveTo(cx, my - 2, cx + 84, my - 14); g.quadraticCurveTo(cx + 52, my + 30, cx, my + 32); g.quadraticCurveTo(cx - 52, my + 30, cx - 84, my - 14); g.fill();
      g.save(); g.clip();
      g.fillStyle = "#fbf8f2"; g.beginPath(); g.moveTo(cx - 84, my - 20); g.quadraticCurveTo(cx, my - 8, cx + 84, my - 20); g.lineTo(cx + 84, my - 4); g.quadraticCurveTo(cx, my + 26, cx - 84, my - 4); g.closePath(); g.fill();
      if (o.fein) { // gleichmäßige Zähne: ganz feine Fugen, oben ein Hauch Schatten, unten heller Saum
        const zs = g.createLinearGradient(0, my - 12, 0, my + 2); zs.addColorStop(0, "rgba(150,90,90,.28)"); zs.addColorStop(1, "rgba(150,90,90,0)"); g.fillStyle = zs; g.fillRect(cx - 84, my - 14, 168, 16);
        g.strokeStyle = "rgba(170,150,140,.42)"; g.lineWidth = 1.3;
        [-3, -2, -1, 0, 1, 2, 3].forEach(k => { const x = cx + k * 19, yo = my - 8 + Math.pow(Math.abs(k) / 4, 2) * -6; g.beginPath(); g.moveTo(x, yo + 2); g.lineTo(x, yo + 12 + (4 - Math.abs(k)) * 1.6); g.stroke(); });
      }
      g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 32, 30, 11, 0, 0, TAU); g.fill();
      g.restore();
      if (o.fein) { // Lippen: zarte Oberlippen-Kante, weiche Unterlippe mit kleinem Glanz
        g.strokeStyle = "rgba(150,62,70,.45)"; g.lineWidth = 2.6; g.beginPath(); g.moveTo(cx - 84, my - 14); g.quadraticCurveTo(cx, my - 2, cx + 84, my - 14); g.stroke();
        g.strokeStyle = "rgba(200,100,104,.16)"; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - 40, my + 30); g.quadraticCurveTo(cx, my + 40, cx + 40, my + 30); g.stroke();
      }
      g.strokeStyle = "rgba(160,80,70,.55)"; g.lineWidth = 5;
      g.beginPath(); g.arc(cx - 94, my - 18, 11, -0.4, 1.2); g.stroke();
      g.beginPath(); g.arc(cx + 94, my - 18, 11, Math.PI - 1.2, Math.PI + 0.4); g.stroke();
      g.restore();
    } else if (aus === "verschmitzt") { // selbstbewusst, Mund zu, rechter Mundwinkel etwas höher
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.moveTo(cx - 60, my - 4); g.quadraticCurveTo(cx - 4, my + 30, cx + 68, my - 24); g.quadraticCurveTo(cx + 6, my + 12, cx - 60, my - 4); g.fill();
      g.strokeStyle = "#7a2b3a"; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - 60, my - 4); g.quadraticCurveTo(cx - 4, my + 30, cx + 68, my - 24); g.stroke();
      g.strokeStyle = "rgba(150,70,55,.55)"; g.lineWidth = 5; g.beginPath(); g.arc(cx + 80, my - 28, 11, Math.PI - 1.1, Math.PI + 0.5); g.stroke();
    } else { // froh: breites Lächeln mit Zähnchen und Grübchen
      g.fillStyle = "#7a2b3a"; g.beginPath(); g.moveTo(cx - 78, my - 10); g.quadraticCurveTo(cx, my + 8, cx + 78, my - 10); g.quadraticCurveTo(cx + 48, my + 50, cx, my + 52); g.quadraticCurveTo(cx - 48, my + 50, cx - 78, my - 10); g.fill();
      g.save(); g.clip(); g.fillStyle = "#ffffff"; g.fillRect(cx - 78, my - 22, 156, 27); g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 50, 34, 18, 0, 0, TAU); g.fill(); g.restore();
      g.strokeStyle = "rgba(160,80,70,.55)"; g.lineWidth = 5;
      g.beginPath(); g.arc(cx - 88, my - 14, 11, -0.4, 1.2); g.stroke();
      g.beginPath(); g.arc(cx + 88, my - 14, 11, Math.PI - 1.2, Math.PI + 0.4); g.stroke();
    }
  }

  function kroneForm(THREE) {
    const s = new THREE.Shape(), b = 0.075, h = 0.06;
    s.moveTo(-b, 0); s.lineTo(-b - 0.008, h); s.lineTo(-b * 0.45, h * 0.52); s.lineTo(0, h * 1.18); s.lineTo(b * 0.45, h * 0.52); s.lineTo(b + 0.008, h); s.lineTo(b, 0); s.lineTo(-b, 0);
    return s;
  }
  function sternForm(THREE, r) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
    return s;
  }
  function herzForm(THREE, r) {
    const s = new THREE.Shape();
    s.moveTo(0, -r); s.bezierCurveTo(r * 0.6, -r * 0.4, r * 1.15, r * 0.1, r * 0.95, r * 0.55); s.bezierCurveTo(r * 0.75, r * 1.0, r * 0.15, r * 0.95, 0, r * 0.5);
    s.bezierCurveTo(-r * 0.15, r * 0.95, -r * 0.75, r * 1.0, -r * 0.95, r * 0.55); s.bezierCurveTo(-r * 1.15, r * 0.1, -r * 0.6, -r * 0.4, 0, -r);
    return s;
  }
  // Muster für Urlaubshemden: Blüten und Blätter
  function musterLeinwand(grund, a, b) {
    const c = leinwand(256, 256), g = c.getContext("2d");
    g.fillStyle = grund; g.fillRect(0, 0, 256, 256);
    const blume = (x, y, r, f) => { g.fillStyle = f; for (let i = 0; i < 5; i++) { const w = i * TAU / 5; g.beginPath(); g.arc(x + Math.cos(w) * r * 0.6, y + Math.sin(w) * r * 0.6, r * 0.5, 0, TAU); g.fill(); } g.fillStyle = "#fff3a0"; g.beginPath(); g.arc(x, y, r * 0.3, 0, TAU); g.fill(); };
    const blatt = (x, y, r, w) => { g.fillStyle = "#2fbf71"; g.save(); g.translate(x, y); g.rotate(w); g.beginPath(); g.ellipse(0, 0, r, r * 0.4, 0, 0, TAU); g.fill(); g.restore(); };
    [[40, 50], [170, 30], [110, 140], [220, 170], [30, 200], [150, 240]].forEach((p, i) => { blatt(p[0] + 24, p[1] + 14, 22, i); blume(p[0], p[1], 26, i % 2 ? a : b); });
    return c;
  }

  // ----------------------------------------------------------------------
  // Der Baukasten: baut eine Figur aus der Beschreibung c und liefert Gruppe + Gelenke + Posen
  // ----------------------------------------------------------------------
  // Weicher Übergang zwischen zwei Bewegungen: merkt sich die letzte Haltung und blendet sie kurz aus
  function blender(objs) {
    const alt = objs.map(o => ({ r: o.rotation.clone(), p: o.position.clone(), s: o.scale.clone() }));
    let k = 1, d = 0.2;
    return {
      merke(dauer) { objs.forEach((o, i) => { alt[i].r.copy(o.rotation); alt[i].p.copy(o.position); alt[i].s.copy(o.scale); }); k = 0; d = dauer || 0.2; },
      anwenden(dt) {
        if (k >= 1) return;
        k = Math.min(1, k + Math.max(0, dt) / d); const e = 1 - glatt(k); if (e <= 0) return;
        objs.forEach((o, i) => { const a = alt[i], r = o.rotation; r.set(r.x + (a.r.x - r.x) * e, r.y + (a.r.y - r.y) * e, r.z + (a.r.z - r.z) * e); o.position.lerp(a.p, e); o.scale.lerp(a.s, e); });
      }
    };
  }

  function figur(THREE, W, c, rnd) {
    const { std, mesh, merk } = W;
    const D = Object.assign({ KR: 0.29, OB: 0.25, UB: 0.25, FH: 0.1, RH: 0.44, BR: 0.205, TZ: 0.72, OA: 0.21, UA: 0.19, beinR: 0.078, armR: 0.06, handGr: 1 }, c.masse || {});
    const KR = D.KR, fx = D.BR / 0.212, fy = D.RH / 0.455;
    KF_W = c.kopfForm ? c.kopfForm.wange : 0.065; KF_K = c.kopfForm ? c.kopfForm.kinn : -0.07;
    KF_WY = c.kopfForm && c.kopfForm.wangeY != null ? c.kopfForm.wangeY : -0.4; KF_J = (c.kopfForm && c.kopfForm.kiefer) || 0; KF_C = (c.kopfForm && c.kopfForm.kinnL) || 0; KF_U = (c.kopfForm && c.kopfForm.unten) || 0;
    const U = !!c.ultra; KF_UL = U && !c.sparsam ? 1 : 0; // Ultra-Detailstufe: alles Zusätzliche hängt an U
    const SP = U && !!c.sparsam; // Ultra für Passanten: Details aus Texturen, wenige Dreiecke (≤ 6k)
    if (SP) THREE = sparsamesTHREE(THREE, 0.45);
    const cache = {};
    const geo = (k, fn) => cache[k] || (cache[k] = merk(fn()));
    const kap = (r1, r2, l, s) => geo("k" + [r1, r2, l, s].join(","), () => kapselGeo(THREE, r1, r2, l, s || 14));
    const ku = (r, a, b) => geo("s" + [r, a, b].join(","), () => new THREE.SphereGeometry(r, a || 18, b || 12));
    const zy = (r1, r2, hh, s, offen) => geo("z" + [r1, r2, hh, s, offen].join(","), () => new THREE.CylinderGeometry(r1, r2, hh, s || 16, 1, !!offen));
    const RANDF = W.farbe(c.randFarbe || "#ffdcb0");
    const mat = (hex, o, rand) => { const m = std(hex, o); return rand === 0 ? m : mitRand(m, RANDF, 0.42 * (rand == null ? 1 : rand)); };
    // Ultra: physikalisches Material (Stoff mit leichtem Samtschimmer), reagiert dezent auf die Umgebung
    const matP = (hex, o, rand) => { const m = merk(new THREE.MeshPhysicalMaterial(Object.assign({ color: W.farbe(hex), roughness: 0.85, metalness: 0 }, o || {}))); return rand === 0 ? m : mitRand(m, RANDF, 0.42 * (rand == null ? 1 : rand)); };
    const O = c.oberteil, HS = c.hose, SC = c.schuhe;

    const mHaut = U ? mat(c.haut, { roughness: 0.62, envMapIntensity: 0.75 }, 0.7) : mat(c.haut, { roughness: 0.55 }, 0.7), mHautD = mat(ton(c.haut, 0.82), { roughness: 0.6 }, 0.5);
    let musterTex = null;
    if (O.muster) { musterTex = W.tex(musterLeinwand(O.farbe, O.akzent || "#ff6fb5", O.akzent2 || "#ffffff")); musterTex.wrapS = musterTex.wrapT = THREE.RepeatWrapping; musterTex.repeat.set(3, 2); }
    const stoff = U ? (hex, o, r) => matP(hex, Object.assign({ sheen: W.farbe("#38468c"), envMapIntensity: 0.45 }, o), r) : mat;
    const mOber = stoff(musterTex ? "#ffffff" : O.farbe, { roughness: 0.85, map: musterTex });
    const mOberH = stoff(O.hell || ton(O.farbe, 1.18), { roughness: 0.85 }), mOberD = stoff(O.dunkel || ton(O.farbe, 0.75), { roughness: 0.9 });
    const mAkzent = mat(O.akzent || "#ffc531", { roughness: 0.5 });
    const mHose = mat(HS.farbe, { roughness: 0.8 }), mHoseH = mat(HS.hell || ton(HS.farbe, 1.2), { roughness: 0.85 });
    const mWeiss = mat("#ffffff", { roughness: 0.45 }), mGold = U ? mat("#ffc531", { metalness: 1, roughness: 0.24, envMapIntensity: 1.25, emissive: W.farbe("#ff9d00"), emissiveIntensity: 0.14 }, 0.5) : mat("#ffc531", { metalness: 0.85, roughness: 0.28, emissive: W.farbe("#ff9d00"), emissiveIntensity: 0.18 }, 0.5);
    let mHoseU = null, mMetall = null, mNahtU = null;
    if (U) {
      const jt = W.tex(jeansLeinwand(HS.farbe, HS.hell || ton(HS.farbe, 1.25))); jt.anisotropy = 4;
      mHoseU = matP("#ffffff", { map: jt, roughness: 0.9, sheen: W.farbe("#3b5a9a"), envMapIntensity: 0.4 });
      mMetall = mat("#f1d27a", { metalness: 1, roughness: 0.2, envMapIntensity: 1.3 }, 0.3);
      mNahtU = mat(HS.naht || (SP ? ton(HS.farbe, 1.35) : "#e9b24a"), { roughness: 0.6 }, 0);
    }
    const mSchuh = mat(SC.farbe || "#ffffff", { roughness: 0.45 }), mSohle = mat(SC.sohle || "#eceaf5", { roughness: 0.6 }), mSchuhA = mat(SC.akzent || "#18b6c9", { roughness: 0.5 });

    const root = new THREE.Group();
    const koerper = new THREE.Group(); root.add(koerper);
    const hueftY = D.OB + D.UB + D.FH;
    const huefte = new THREE.Group(); huefte.position.y = hueftY; koerper.add(huefte);

    // ---------- Rumpf-Profil (Drehkörper) ----------
    const profRoh = c.weiblich
      ? [[0, 0], [0.19, 0], [0.205, 0.03], [0.205, 0.09], [0.188, 0.19], [0.2, 0.29], [0.198, 0.34], [0.18, 0.39], [0.14, 0.43], [0.08, 0.45], [0, 0.455]]
      : [[0, 0], [0.185, 0], [0.2, 0.03], [0.212, 0.1], [0.212, 0.22], [0.206, 0.32], [0.19, 0.38], [0.15, 0.425], [0.08, 0.45], [0, 0.455]];
    const prof = profRoh.map(p => new THREE.Vector2(p[0] * fx * (c.bauch ? 1 + c.bauch * Math.sin(klemme(p[1] / 0.36, 0, 1) * Math.PI) : 1), p[1] * fy));
    const rBei = y => { for (let i = 1; i < prof.length; i++) if (prof[i].y >= y) { const a = prof[i - 1], b = prof[i]; return mix(a.x, b.x, (y - a.y) / Math.max(1e-6, b.y - a.y)); } return 0; };
    const vorn = y => rBei(y) * D.TZ;

    // ---------- Becken + Beine ----------
    const becken = mesh(U ? ku(1, 14, 8) : ku(1, 20, 12), HS.art === "rock" ? mHaut : mHose, 0, 0.01, 0); becken.scale.set(D.BR * 0.8, 0.08, D.BR * 0.8 * D.TZ * 1.05); huefte.add(becken);
    if (HS.art !== "rock") { const gurt = mesh(zy(rBei(0.02) * 0.97, rBei(0.02) * 0.95, 0.035, 22), mHoseH, 0, 0.045, 0); gurt.scale.z = D.TZ; huefte.add(gurt); }
    else {
      const rock = mesh(geo("rock", () => new THREE.LatheGeometry([new THREE.Vector2(D.BR * 1.28, -D.OB * 0.62), new THREE.Vector2(D.BR * 1.12, -D.OB * 0.3), new THREE.Vector2(D.BR * 0.96, 0.06)], 26)), mat(HS.farbe, { roughness: 0.8, side: THREE.DoubleSide }));
      rock.scale.z = D.TZ * 1.05; huefte.add(rock);
    }
    function schuh(f, s) {
      const L = 0.15 * (D.schuhGr || 1), B = 0.075 * (D.schuhGr || 1);
      const sohleGeo = geo("sohle", () => {
        const pts = [], yf = -1.05 * L + B, yb = 0.72 * L - B * 0.9, NS = SP ? 5 : 10;
        for (let i = 0; i <= NS; i++) { const a = i / NS * Math.PI; pts.push(new THREE.Vector2(B * Math.cos(a), yf - B * Math.sin(a))); }
        for (let i = 0; i <= NS; i++) { const a = Math.PI + i / NS * Math.PI; pts.push(new THREE.Vector2(B * 0.9 * Math.cos(a), yb - B * 0.9 * Math.sin(a))); }
        const gg = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 4 });
        gg.rotateX(-Math.PI / 2); return gg;
      });
      const so = mesh(sohleGeo, mSohle, 0, -0.068, 0.02); f.add(so);
      const ob = mesh(ku(1, 20, 12), mSchuh, 0, -0.022, 0.03); ob.scale.set(B * 0.93, 0.05, L * 0.9); f.add(ob);
      const kappe = mesh(ku(1, 14, 10), c.stiefel ? mSchuh : mWeiss, 0, -0.04, 0.03 + L * 0.58); kappe.scale.set(B * 0.86, 0.036, B * 0.9); f.add(kappe);
      [-1, 1].forEach(q => { const st = mesh(ku(1, 10, 6), mSchuhA, q * B * 0.86, -0.036, 0.02); st.scale.set(0.012, 0.026, L * 0.5); st.rotation.x = -0.15; f.add(st); });
      const zunge = mesh(ku(1, 10, 8), mSchuhA, 0, 0.004, 0.065); zunge.scale.set(0.038, 0.022, 0.055); zunge.rotation.x = 0.4; f.add(zunge);
      if (c.stiefel) f.add(mesh(zy(B * 0.85, B * 0.9, 0.09, 16), mSchuh, 0, 0.0, 0.0));
      else { const kr = mesh(geo("schaft", () => new THREE.TorusGeometry(B * 0.68, 0.014, 6, 16)), mSchuhA, 0, -0.004, -0.005); kr.rotation.x = Math.PI / 2; f.add(kr); }
      if (U && SP) { const st = mesh(sohleGeo, mSchuhA, 0, -0.06, 0.02); st.scale.set(1.035, 0.28, 1.02); f.add(st); }
      else if (U) { // Ultra: glatteres Obermaterial, Sohlenstreifen, Schnürsenkel mit Ösen, Fersenlasche
        ob.geometry = ku(1, 20, 10); kappe.geometry = ku(1, 16, 8);
        const st = mesh(sohleGeo, mSchuhA, 0, -0.06, 0.02); st.scale.set(1.035, 0.28, 1.02); f.add(st);
        const mSenkel = mat("#ffffff", { roughness: 0.7 }, 0.3);
        [0.0, 0.03, 0.06].forEach((dz, i) => {
          const z = 0.05 + dz, y = -0.022 + 0.05 * Math.sqrt(Math.max(0, 1 - Math.pow((z - 0.03) / (L * 0.9), 2))) + 0.004, br = B * (0.62 - i * 0.05);
          [-1, 1].forEach(q => { const se = mesh(zy(0.0042, 0.0042, br * 1.04, 5, true), mSenkel, 0, y, z + q * 0.004); se.rotation.z = Math.PI / 2; se.rotation.y = q * 0.3; f.add(se);
            const oe = mesh(ku(0.005, 5, 3), mSchuhA, q * br * 0.55, y - 0.002, z); f.add(oe); });
        });
        const lasche = mesh(ku(1, 10, 8), mSchuhA, 0, 0.004, -L * 0.62 + 0.02); lasche.scale.set(0.018, 0.03, 0.01); f.add(lasche);
      }
    }
    function bein(s) {
      const b = new THREE.Group(); b.position.set(s * D.BR * 0.42, -0.02, 0); huefte.add(b);
      const r = D.beinR, art = HS.art;
      if (art === "kurz") { b.add(mesh(kap(r * 1.22, r * 1.16, D.OB * 0.52), mHose)); b.add(mesh(kap(r * 0.8, r * 0.74, D.OB), mHaut)); }
      else if (art === "rock") b.add(mesh(kap(r * 0.8, r * 0.74, D.OB), mHaut));
      else b.add(mesh(kap(r, r * 0.88, D.OB, U ? 14 : undefined), U ? mHoseU : mHose));
      if (HS.naht && art === "lang") { const n = mesh(kap(0.0035, 0.0035, D.OB * 0.9, 4), mat(HS.naht, { roughness: 0.6 }, 0), s * r * 0.95, -0.01, 0); n.rotation.z = s * 0.05; b.add(n); }
      if (U && !SP && art === "lang") { // Ultra: Innennaht, doppelte Steppung außen, Gesäßtasche
        const n2 = mesh(kap(0.0028, 0.0028, D.OB * 0.86, 4), mNahtU, -s * r * 0.9, -0.03, 0); n2.rotation.z = -s * 0.04; b.add(n2);
        const n3 = mesh(kap(0.0025, 0.0025, D.OB * 0.88, 4), mNahtU, s * r * 0.93, -0.012, -0.009); n3.rotation.z = s * 0.05; b.add(n3);
        const gt = mesh(ku(1, 14, 8), mHoseU, s * r * 0.1, -0.07, -r * 0.86); gt.scale.set(r * 0.62, 0.055, 0.014); gt.rotation.y = s * 0.12; b.add(gt);
        const gn = mesh(geo("gnaht", () => new THREE.TorusGeometry(1, 0.06, 4, 20, Math.PI)), mNahtU, s * r * 0.1, -0.06, -r * 0.875); gn.scale.set(r * 0.42, 0.04, 0.04); gn.rotation.set(0, s * 0.12 + Math.PI, Math.PI); b.add(gn);
      }
      const knie = new THREE.Group(); knie.position.y = -D.OB; b.add(knie);
      const lang = art === "lang";
      knie.add(mesh(kap(lang ? r * 0.88 : r * 0.74, lang ? r * 0.84 : r * 0.62, D.UB, U && lang ? 14 : undefined), lang ? (U ? mHoseU : mHose) : mHaut));
      if (lang && HS.umschlag) knie.add(mesh(zy(r * 0.95, r * 0.95, 0.045, U ? 30 : 16), mHoseH, 0, -D.UB + 0.03, 0));
      if (U && !SP && lang) {
        [-1, 1].forEach(q => { const n = mesh(kap(0.0028, 0.0028, D.UB * 0.84, 4), mNahtU, q * r * 0.83, -0.01, 0); n.rotation.z = q * 0.01; knie.add(n); });
        const us = mesh(geo("usnaht", () => new THREE.TorusGeometry(r * 0.955, 0.0022, 3, 28)), mNahtU, 0, -D.UB + 0.05, 0); us.rotation.x = Math.PI / 2; knie.add(us);
      }
      if (!lang) knie.add(mesh(zy(r * 0.66, r * 0.68, 0.05, 14), mat(c.socke || "#ffffff", { roughness: 0.8 }), 0, -D.UB + 0.03, 0));
      const fuss = new THREE.Group(); fuss.position.y = -D.UB; knie.add(fuss);
      schuh(fuss, s);
      return { b, knie, fuss };
    }
    const BL = bein(1), BR = bein(-1);

    // ---------- Rumpf ----------
    const rumpf = new THREE.Group(); rumpf.position.y = 0.015; huefte.add(rumpf);
    const torso = mesh(geo("torso", () => new THREE.LatheGeometry(prof, U ? 30 : 26)), mOber); torso.scale.z = D.TZ; rumpf.add(torso);
    const vornAuf = (m, y, dz) => { m.position.set(m.position.x, y, vorn(y) + (dz || 0)); return m; };
    const art = O.art;
    if (art !== "tanktop") { const bund = mesh(U ? geo("ripp", () => rippGeo(THREE, rBei(0.03) + 0.006, rBei(0) + 0.006, 0.05, 28, 0.025)) : zy(rBei(0.03) + 0.006, rBei(0) + 0.006, 0.05, 26), mOberD, 0, 0.026, 0); bund.scale.z = D.TZ * 1.02; rumpf.add(bund); }
    if (art === "hoodie") {
      // Bauchtasche mit dunklen Eingriffen
      const tf = new THREE.Shape(), tb = 0.125 * fx, th = 0.12 * fy;
      tf.moveTo(-tb, 0); tf.lineTo(tb, 0); tf.lineTo(tb * 0.72, th); tf.lineTo(-tb * 0.72, th); tf.lineTo(-tb, 0);
      const tasche = vornAuf(mesh(geo("tasche", () => new THREE.ExtrudeGeometry(tf, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.01, bevelSegments: 2 })), mOberH, 0, 0, 0), 0.055 * fy, -0.012);
      tasche.rotation.x = -0.1; rumpf.add(tasche);
      if (U) { // Ultra: dunkle Eingriffe an den Schrägen, Steppnaht oben
        const mEin = stoff("#0a1030", { roughness: 0.95 });
        [-1, 1].forEach(q => {
          const ax0 = q * tb, ax1 = q * tb * 0.72, l = Math.hypot(ax1 - ax0, th);
          const ein = mesh(geo("tein", () => new THREE.BoxGeometry(0.011, 1, 0.006)), mEin, (ax0 + ax1) / 2 - q * 0.011, th / 2, 0.019); ein.scale.y = l * 0.86; ein.rotation.z = Math.atan2(ax0 - ax1, th); tasche.add(ein);
        });
        const sn = mesh(zy(0.0022, 0.0022, tb * 1.36, 4), stoff(HOODIE_NAHT, { roughness: 0.8 }, 0), 0, th - 0.004, 0.0185); sn.rotation.z = Math.PI / 2; tasche.add(sn);
      }
      // Kapuze: dicker Kragenwulst + Stoff auf dem Rücken
      const kragen = mesh(geo("kragen", () => new THREE.TorusGeometry(0.098 * fx, 0.04 * fx, 10, 24)), mOberH, 0, 0.432 * fy, -0.012); kragen.rotation.x = Math.PI / 2 - 0.25; kragen.scale.set(1.08, 1.18, 1); rumpf.add(kragen);
      const kap1 = mesh(ku(1, 18, 12), mOber, 0, 0.37 * fy, -vorn(0.37 * fy) + 0.02); kap1.scale.set(0.17 * fx, 0.15 * fy, 0.07); kap1.rotation.x = 0.25; rumpf.add(kap1);
      const kap2 = mesh(ku(1, 18, 10), mOberD, 0, 0.36 * fy, -vorn(0.36 * fy) - 0.012); kap2.scale.set(0.11 * fx, 0.1 * fy, 0.035); kap2.rotation.x = 0.25; rumpf.add(kap2);
      if (U) { // Ultra: Kapuze feiner, Mittelnaht auf dem Rücken
        kragen.geometry = geo("kragenU", () => new THREE.TorusGeometry(0.098 * fx, 0.04 * fx, 10, 32)); kap1.geometry = ku(1, 22, 13); kap2.geometry = ku(1, 18, 10);
        const hn = mesh(kap(0.003, 0.003, 0.15 * fy, 4), stoff(HOODIE_NAHT, { roughness: 0.8 }, 0), 0, 0.445 * fy, -vorn(0.37 * fy) - 0.042); hn.rotation.x = 0.35; rumpf.add(hn);
      }
      if (O.kordeln !== false && U) [-1, 1].forEach(s => { // Ultra: weiche Kordeln aus Ösen, Metallspitzen
        const p0 = new THREE.Vector3(s * 0.038 * fx, 0.425 * fy, vorn(0.425 * fy) + 0.016), p1 = new THREE.Vector3(s * 0.046 * fx, 0.37 * fy, vorn(0.37 * fy) + 0.026), p2 = new THREE.Vector3(s * 0.05 * fx, 0.3 * fy, vorn(0.3 * fy) + 0.02);
        const kurve = new THREE.CatmullRomCurve3([p0, p1, p2]);
        rumpf.add(mesh(merk(new THREE.TubeGeometry(kurve, 14, 0.0068, 7)), mWeiss));
        const oese = mesh(geo("koese", () => new THREE.TorusGeometry(0.0105, 0.0035, 6, 14)), mMetall, p0.x, p0.y + 0.004, p0.z - 0.003); oese.rotation.x = -0.25; rumpf.add(oese);
        const tan = kurve.getTangent(1), sp = mesh(geo("kspitze", () => kapselGeo(THREE, 0.0085, 0.0078, 0.026, 10)), mMetall); sp.position.copy(p2);
        sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tan); rumpf.add(sp);
      });
      else if (O.kordeln !== false) [-1, 1].forEach(s => {
        const k = mesh(kap(0.0075, 0.0075, 0.13 * fy, 6), mWeiss, s * 0.04 * fx, 0.415 * fy, vorn(0.415 * fy) + 0.018); k.rotation.x = -0.3; k.rotation.z = s * 0.05; rumpf.add(k);
        k.add(mesh(zy(0.011, 0.011, 0.028, 8), mGold, 0, -0.13 * fy - 0.008, 0));
      });
    } else if (art === "tshirt" || art === "weste") {
      const kr = mesh(geo("tkragen", () => new THREE.TorusGeometry(0.085 * fx, 0.018, 8, 22)), mOberD, 0, 0.44 * fy, 0.0); kr.rotation.x = Math.PI / 2 - 0.2; rumpf.add(kr);
    } else if (art === "tanktop") {
      const kr = mesh(geo("tkragen2", () => new THREE.TorusGeometry(0.1 * fx, 0.014, 6, 22)), mOberD, 0, 0.42 * fy, 0.01); kr.rotation.x = Math.PI / 2 - 0.35; kr.scale.set(1, 1.3, 1); rumpf.add(kr);
      const st = mesh(zy(rBei(0.25 * fy) + 0.004, rBei(0.2 * fy) + 0.004, 0.05 * fy, 26), mAkzent, 0, 0.225 * fy, 0); st.scale.z = D.TZ * 1.02; rumpf.add(st);
    } else if (art === "jacke") {
      const st = vornAuf(mesh(geo("jstreif", () => new THREE.BoxGeometry(0.08 * fx, 0.3 * fy, 0.012)), mat(O.innen || "#ffffff", { roughness: 0.8 }), 0, 0, 0), 0.2 * fy, -0.002); rumpf.add(st);
      [-1, 1].forEach(s => {
        const rv = mesh(kap(0.012, 0.012, 0.34 * fy, 6), mOberH, s * 0.046 * fx, 0.375 * fy, vorn(0.2 * fy) + 0.004); rv.rotation.x = 0.06; rumpf.add(rv);
        const kr = mesh(ku(1, 12, 8), mOberH, s * 0.075 * fx, 0.415 * fy, vorn(0.4 * fy) + 0.012); kr.scale.set(0.05 * fx, 0.04 * fy, 0.018); kr.rotation.z = s * 0.6; rumpf.add(kr);
      });
      const jk = mesh(geo("jkragen", () => new THREE.TorusGeometry(0.09 * fx, 0.026, 8, 22)), mOberH, 0, 0.44 * fy, -0.01); jk.rotation.x = Math.PI / 2 - 0.3; rumpf.add(jk);
    } else if (art === "kochjacke") {
      [-1, 1].forEach(s => [0.12, 0.2, 0.28, 0.36].forEach(y => rumpf.add(vornAuf(mesh(ku(0.012, 8, 6), mat("#c9cfe0", { roughness: 0.4 }), s * 0.06 * fx, 0, 0), y * fy, 0.003))));
      rumpf.add(mesh(zy(0.088 * fx, 0.094 * fx, 0.045, 18), mOberH, 0, 0.445 * fy, 0));
      const tuch = vornAuf(mesh(ku(1, 12, 8), mAkzent, 0, 0, 0), 0.4 * fy, 0.01); tuch.scale.set(0.05, 0.03, 0.03); rumpf.add(tuch);
      const zipfel = vornAuf(mesh(geo("zipfel", () => new THREE.ConeGeometry(0.035, 0.07, 8)), mAkzent, 0, 0, 0), 0.36 * fy, 0.006); zipfel.rotation.x = Math.PI; rumpf.add(zipfel);
    }
    if (O.print) {
      const form = O.print === "herz" ? herzForm(THREE, 0.045) : sternForm(THREE, 0.055);
      const pr = vornAuf(mesh(geo("print" + O.print, () => new THREE.ExtrudeGeometry(form, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 })), mAkzent, 0, 0, 0), 0.27 * fy, -0.004);
      pr.rotation.x = -0.1; rumpf.add(pr);
    }
    if (art === "weste") {
      const wp = prof.filter(p => p.y > 0.02 && p.y < 0.43 * fy).map(p => new THREE.Vector2(p.x * 1.07 + 0.004, p.y));
      const weste = mesh(geo("weste", () => new THREE.LatheGeometry(wp, 26)), mat(O.weste || "#ff7a1a", { roughness: 0.7, side: THREE.DoubleSide })); weste.scale.z = D.TZ; rumpf.add(weste);
      const mRef = mat("#eef4ff", { roughness: 0.25, metalness: 0.3, emissive: W.farbe("#9fb4ff"), emissiveIntensity: 0.25 }, 0.3);
      [0.12, 0.26].forEach(y => { const b = mesh(zy(rBei(y * fy) * 1.08 + 0.008, rBei(y * fy) * 1.08 + 0.008, 0.026, 26, true), mRef, 0, y * fy, 0); b.scale.z = D.TZ; rumpf.add(b); });
    }
    if (O.krone) {
      const krone = vornAuf(mesh(geo("krone", () => new THREE.ExtrudeGeometry(kroneForm(THREE), { depth: 0.005, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 3 })), mGold, 0, 0, 0), 0.235 * fy, -0.004);
      krone.scale.setScalar(1.2); krone.rotation.x = -0.14; rumpf.add(krone);
      [-0.098, 0, 0.098].forEach((x, i) => { const y = 0.235 * fy + (i === 1 ? 0.088 : 0.075); rumpf.add(vornAuf(mesh(ku(0.013, 10, 8), mGold, x, 0, 0), y, 0.006)); });
      if (U) { // Ultra: scharfer dunkelgoldener Rand hinter der Krone, Stirnband-Linie und drei kleine Steine
        const rand = vornAuf(mesh(geo("kroneR", () => new THREE.ShapeGeometry(kroneForm(THREE)).scale(1.16, 1.14, 1).translate(0, -0.0055, 0)), mat("#b87a12", { metalness: 0.9, roughness: 0.35, envMapIntensity: 1.1 }, 0.3), 0, 0, 0), 0.235 * fy, -0.0075);
        rand.scale.setScalar(1.2); rand.rotation.x = -0.14; rumpf.add(rand);
        const bandY = 0.235 * fy + 0.012;
        const band = vornAuf(mesh(geo("kband", () => new THREE.BoxGeometry(0.17, 0.006, 0.004)), mat("#b87a12", { metalness: 0.9, roughness: 0.35 }, 0), 0, 0, 0), bandY, 0.009); band.rotation.x = -0.14; rumpf.add(band);
        [["#ff4f7a", -0.05], ["#2fd4c4", 0], ["#ff4f7a", 0.05]].forEach(([f, x]) => { const st = vornAuf(mesh(ku(0.0075, 10, 6), mat(f, { roughness: 0.15, metalness: 0.1, envMapIntensity: 1.4 }, 0.3), x, 0, 0), bandY + 0.024, 0.01); st.scale.z = 0.55; rumpf.add(st); });
      }
    }

    // ---------- Arme und Hände ----------
    function handBauen(hg, s) {
      const g = new THREE.Group(); g.scale.setScalar(D.handGr); hg.add(g);
      const palm = mesh(U ? ku(1, 16, 11) : ku(1, 14, 10), mHaut, 0, -0.012, 0); palm.scale.set(0.031, 0.047, 0.045); g.add(palm);
      if (c.finger !== false) {
        [-0.027, -0.009, 0.009, 0.027].forEach((z, i) => {
          const l = [0.03, 0.036, 0.038, 0.034][i];
          const f = mesh(kap(0.0112, 0.0102, l, 8), mHaut, -s * 0.004, -0.046, z * 0.95); f.rotation.z = -s * 0.32; f.rotation.x = z * 2.2; g.add(f);
        });
      }
      const d = mesh(kap(0.0125, 0.011, 0.03, 8), mHaut, -s * 0.016, -0.012, 0.036); d.rotation.x = -0.75; d.rotation.z = -s * 0.45; g.add(d);
      if (U) { const ballen = mesh(ku(1, 10, 8), mHaut, -s * 0.01, -0.02, 0.024); ballen.scale.set(0.016, 0.026, 0.018); ballen.rotation.x = -0.5; g.add(ballen); } // Daumenballen
    }
    function arm(s) {
      const sch = new THREE.Group(); sch.position.set(s * (D.BR - 0.008 * fx), D.RH * 0.8, 0); rumpf.add(sch);
      const r = D.armR, aer = O.aermel || "lang", lang = aer === "lang";
      const mA = mOber;
      if (aer === "ohne") sch.add(mesh(kap(r * 0.86, r * 0.78, D.OA), mHaut));
      else if (aer === "kurz") { sch.add(mesh(kap(r * 1.14, r * 1.12, D.OA * 0.45), mA)); sch.add(mesh(kap(r * 0.84, r * 0.76, D.OA), mHaut)); }
      else sch.add(mesh(kap(r * 1.06, r * 0.95, D.OA, U ? 14 : undefined), mA));
      const ell = new THREE.Group(); ell.position.y = -D.OA; sch.add(ell);
      ell.add(mesh(kap(lang ? r * 0.95 : r * 0.76, lang ? r * 0.88 : r * 0.66, D.UA, U ? 14 : undefined), lang ? mA : mHaut));
      if (lang) ell.add(mesh(U ? geo("aripp", () => rippGeo(THREE, r * 0.92, r * 0.9, 0.046, 14, 0.05)) : zy(r * 0.92, r * 0.9, 0.04, 14), mOberD, 0, -D.UA + 0.012, 0));
      if (c.armband) ell.add(mesh(zy(r * 0.76, r * 0.74, 0.04, 12), mAkzent, 0, -D.UA + 0.01, 0));
      const hand = new THREE.Group(); hand.position.y = -D.UA - 0.03; ell.add(hand);
      handBauen(hand, s);
      return { sch, ell, hand };
    }
    const AL = arm(1), AR = arm(-1);

    // ---------- Hals und Kopf ----------
    const HALS = c.hals || 1.1;
    rumpf.add(mesh(kap(0.056 * fx, 0.062 * fx, 0.1, U ? 16 : 12), mHaut, 0, D.RH * (HALS + 0.02), 0));
    const kopf = new THREE.Group(); kopf.position.set(0, D.RH * HALS, 0.01); rumpf.add(kopf);
    const schaedel = new THREE.Group(); schaedel.position.y = KR * 0.92 * (c.kopfSkala ? c.kopfSkala[1] / 1.04 : 1); if (c.kopfSkala) schaedel.scale.fromArray(c.kopfSkala); else schaedel.scale.set(1, 1.04, 0.97); kopf.add(schaedel);
    const HQ = !!c.gesichtGross;
    schaedel.add(mesh(formeKopf(merk(new THREE.SphereGeometry(KR, SP ? 40 : U ? 42 : HQ ? 40 : 26, SP ? 31 : U ? 30 : HQ ? 30 : 18))), mHaut));
    [-1, 1].forEach(s => {
      const o = mesh(ku(1, 14, 10), mHaut, s * KR * 0.96, -KR * 0.06, -KR * 0.03); const og = c.ohrGr || 1; o.scale.set(KR * 0.14 * og, KR * 0.25 * og, KR * 0.19 * og); o.position.x = s * KR * (0.96 + (og - 1) * 0.12); o.rotation.y = s * (c.ohrenAb || 0.35); schaedel.add(o);
      const oi = mesh(ku(1, 10, 8), mHautD, s * KR * (1.03 + (og - 1) * 0.2), -KR * 0.06, KR * 0.0); oi.scale.set(KR * 0.05 * og, KR * 0.15 * og, KR * 0.1 * og); oi.rotation.y = s * (c.ohrenAb || 0.35); schaedel.add(oi);
    });
    const NS = c.nase || [0.12, 0.095, 0.1, 0.985]; const nase = mesh(U ? ku(1, 18, 12) : ku(1, 14, 10), mHaut, 0, -KR * 0.17, KR * NS[3]); nase.scale.set(KR * NS[0], KR * NS[1], KR * NS[2]); schaedel.add(nase);
    if (c.naseRuecken) { // Nasenrücken + Nasenflügel: mittelgroß, unten breiter, runde Spitze
      const nr = mesh(ku(1, 14, 10), mHaut, 0, -KR * 0.08, KR * 0.935); nr.scale.set(KR * 0.055, KR * 0.12, KR * 0.045); nr.rotation.x = -0.32; schaedel.add(nr);
      [-1, 1].forEach(s => { const fl = mesh(ku(1, 12, 8), mHaut, s * KR * 0.062, -KR * 0.19, KR * 0.94); fl.scale.set(KR * 0.05, KR * 0.045, KR * 0.05); schaedel.add(fl); });
    }
    // Gesicht: Leinwand-Textur auf einer Kappe vor dem Kopf (gleich verformt wie der Kopf)
    const GS = U ? 1024 : c.gesichtGross ? 512 : 256, gcv = leinwand(GS, GS), gctx = gcv.getContext("2d");
    const gTex = W.tex(gcv); if (U) gTex.anisotropy = 8;
    const gMat = std("#ffffff", { map: gTex, transparent: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
    const PHI = 1.5, TH0 = 0.95, TH = 1.25;
    const maske = mesh(formeKopf(merk(new THREE.SphereGeometry(KR * 1.004, SP ? 38 : HQ ? 30 : 20, SP ? 26 : HQ ? 22 : 14, Math.PI / 2 - PHI / 2, PHI, TH0, TH))), gMat);
    maske.renderOrder = 2; schaedel.add(maske);

    // ---------- Frisur ----------
    const HF = c.frisur || { art: "kurz", farbe: HAAR };
    const mHaar = mitRand(std("#ffffff", U ? { vertexColors: true, roughness: 0.72, envMapIntensity: 0.2 } : { vertexColors: true, roughness: 0.8 }), c.haarRand ? W.farbe(c.haarRand[0]) : RANDF, c.haarRand ? c.haarRand[1] : 0.2);
    const mHaarE = mat(HF.farbe, U ? { roughness: 0.6, envMapIntensity: 0.4 } : { roughness: 0.72 }, 0.45);
    const hut = !!(c.hut && c.hut !== "stirnband");
    const frisur = new THREE.Group(); schaedel.add(frisur);
    let straehnen = null;
    const hf2 = HF.farbe2 || ton(HF.farbe, 1.18);
    if (HF.art !== "glatze") {
      frisur.add(mesh(haarGeo(THREE, KR, W, { hq: HQ, seg: U ? [36, 24] : null, farbe: U ? ton(HF.farbe, 0.8) : HF.farbe, seite: HF.seite, fade: !!HF.seite, streifen: HF.art === "leon" && !U, stirn: HF.stirn, dick: HF.art === "leon" ? 0.03 : 0.05, nacken: HF.art === "lang" || HF.art === "zopf" || HF.art === "dutt" ? -0.5 : undefined }), mHaar));
    } else frisur.add(mesh(haarGeo(THREE, KR, W, { hq: HQ, farbe: HF.farbe, nurSeite: true, dick: 0.0 }), mHaar));
    if (HF.art === "leon") {
      // sehr kurz: oben nur leicht länger, vorn kurz nach vorn/oben gestylt, keine Locken, kaum Volumen
      // oben 3–4 cm, nach vorn und leicht zur Seite gekämmt: glatte Tolle vorn statt einzelner Spitzen
      straehnen = new THREE.Group(); frisur.add(straehnen);
      // flach anliegender Pony, schräg von Leons rechter Seite (Betrachter links) zur linken Stirnseite; Spitzen enden kurz über der Braue
      const PONY = [
        [-0.66, 0.66, -0.3, 0.66, 0.15], [-0.5, 0.78, -0.08, 0.62, 0.185], [-0.32, 0.84, 0.14, 0.565, 0.2], [-0.12, 0.88, 0.34, 0.49, 0.2],
        [0.06, 0.88, 0.5, 0.4, 0.185], [0.24, 0.84, 0.62, 0.38, 0.15], [0.42, 0.76, 0.7, 0.5, 0.115]];
      const pony = mesh(ponyGeo(THREE, KR, W, { hq: HQ, farbe: HF.farbe, kappe: 0.03, dicke: 0.024, straehnen: PONY, ultra: U, glanz: U ? HAAR_GLANZ : null }), mHaar);
      straehnen.add(pony);
      if (U) { // Ultra: schmalere Zwischensträhnen obendrauf (Schichtung) und Büschel auf Oberkopf, Seiten und Hinterkopf
        const zw = [];
        for (let i = 0; i < PONY.length - 1; i++) { const a = PONY[i], b = PONY[i + 1]; zw.push([mix(a[0], b[0], 0.5), mix(a[1], b[1], 0.5) + 0.02, mix(a[2], b[2], 0.5) - 0.02, mix(a[3], b[3], 0.5) + 0.05, Math.min(a[4], b[4]) * 0.55]); }
        straehnen.add(mesh(ponyGeo(THREE, KR, W, { hq: HQ, farbe: ton(HF.farbe, 1.12), kappe: 0.034, dicke: 0.03, straehnen: zw, glanz: HAAR_GLANZ }), mHaar));
        straehnen.add(mesh(buescheGeo(THREE, KR, W, { n: 46, farbe: HF.farbe, seite: HF.seite, glanz: HAAR_GLANZ, stirn: HF.stirn, dick: 0.03 }, zufall(31)), mHaar));
      }
    } else if (U && SP && HF.art !== "glatze" && HF.art !== "locken" && !(hut && HF.art === "kurz")) { // Ultra-Passanten: Büschel mit Glanz
      const lang = HF.art !== "kurz";
      straehnen = mesh(buescheGeo(THREE, KR, W, { n: lang ? 22 : 24, nt: 4, farbe: HF.farbe, glanz: ton(HF.farbe, HF.farbe === "#c9c9d6" ? 1.15 : 1.9), ohnePony: true,
        wirbel: lang ? [0.25, 1, 0.15] : [0, 0.6, -0.8], schwungK: lang ? 0 : 0.45, laenge: lang ? 1.25 : 0.85, breite: 1.3, stirn: lang ? 0.45 : 0.5, dick: 0.05 }, rnd), mHaar);
      frisur.add(straehnen);
      if (HF.art === "lang") {
        const hinten = mesh(ku(1, 22, 16), mHaarE, 0, -KR * 0.52, -KR * 0.34); hinten.scale.set(KR * 1.02, KR * 1.12, KR * 0.72); frisur.add(hinten);
        [-1, 1].forEach(s => { const l = mesh(kap(KR * 0.2, KR * 0.24, KR * 0.95, 12), mHaarE, s * KR * 0.86, KR * 0.25, -KR * 0.12); l.rotation.z = -s * 0.12; frisur.add(l); });
      } else if (HF.art === "zopf") {
        const z = mesh(kap(KR * 0.2, KR * 0.13, KR * 1.05, 12), mHaarE, 0, KR * 0.25, -KR * 1.0); z.rotation.x = 0.35; frisur.add(z);
        frisur.add(mesh(zy(KR * 0.17, KR * 0.17, KR * 0.1, 12), mat(c.haarband || "#ff5d8f", { roughness: 0.5 }), 0, KR * 0.28, -KR * 1.0));
      } else if (HF.art === "dutt") {
        const d = mesh(ku(KR * 0.42, 18, 14), mHaarE, 0, KR * 0.95, -KR * 0.42); frisur.add(d);
      }
    } else if (HF.art === "kurz" && !hut) {
      straehnen = mesh(straehnenGeo(THREE, KR, W, { hq: HQ, n: 18, farbe: HF.farbe, farbe2: hf2, lV: 0.42, lH: 0.3, liftV: 0.35, liftH: 0.08, breite: 0.24, knickV: 0.12, knickH: 0.25, rand: 0.1, wy: 0.55, wz: -0.83, dick: 0.05 }, rnd), mHaar); frisur.add(straehnen);
    } else if (HF.art === "locken" && !hut) {
      frisur.add(mesh(lockenGeo(THREE, KR, W, { n: 46, farbe: HF.farbe, farbe2: hf2 }, rnd), mHaar));
    } else if (HF.art === "lang" || HF.art === "zopf" || HF.art === "dutt") {
      if (!hut) { straehnen = mesh(straehnenGeo(THREE, KR, W, { hq: HQ, n: 16, farbe: HF.farbe, farbe2: hf2, nurVorn: true, lV: 0.45, lH: 0.4, liftV: -0.05, liftH: 0.0, breite: 0.3, knickV: 0.3, knickH: 0.3, rand: 0.06, wy: 0.4, wz: -0.92, dick: 0.05 }, rnd), mHaar); frisur.add(straehnen); }
      if (HF.art === "lang") {
        const hinten = mesh(ku(1, 22, 16), mHaarE, 0, -KR * 0.52, -KR * 0.34); hinten.scale.set(KR * 1.02, KR * 1.12, KR * 0.72); frisur.add(hinten);
        [-1, 1].forEach(s => { const l = mesh(kap(KR * 0.2, KR * 0.24, KR * 0.95, 12), mHaarE, s * KR * 0.86, KR * 0.25, -KR * 0.12); l.rotation.z = -s * 0.12; frisur.add(l); });
      } else if (HF.art === "zopf") {
        const z = mesh(kap(KR * 0.2, KR * 0.13, KR * 1.05, 12), mHaarE, 0, KR * 0.25, -KR * 1.0); z.rotation.x = 0.35; frisur.add(z);
        frisur.add(mesh(zy(KR * 0.17, KR * 0.17, KR * 0.1, 12), mat(c.haarband || "#ff5d8f", { roughness: 0.5 }), 0, KR * 0.28, -KR * 1.0));
      } else {
        const d = mesh(ku(KR * 0.42, 18, 14), mHaarE, 0, KR * 0.95, -KR * 0.42); frisur.add(d);
        const band = mesh(geo("dband", () => new THREE.TorusGeometry(KR * 0.3, KR * 0.05, 6, 18)), mat(c.haarband || "#ff5d8f", { roughness: 0.5 }), 0, KR * 0.8, -KR * 0.35); band.rotation.x = Math.PI / 2 + 0.5; frisur.add(band);
      }
    }
    if (c.bart) {
      const bg = formeKopf(merk(new THREE.SphereGeometry(KR * 1.035, 28, 10, Math.PI / 2 - 1.05, 2.1, 1.98, 0.9)));
      schaedel.add(mesh(bg, mat(c.bart, { roughness: 0.75, side: THREE.DoubleSide }, 0.6)));
    }

    // ---------- Kopfbedeckungen, Brille ----------
    const zub = {};
    function helmBauen(farbe) {
      const g = new THREE.Group(); g.position.set(0, KR * 0.22, -0.01); g.rotation.x = -0.12; schaedel.add(g);
      const mH = mat(farbe, { roughness: 0.32, metalness: 0.1 });
      g.add(mesh(geo("helm", () => new THREE.SphereGeometry(KR * 1.14, 28, 12, 0, TAU, 0, Math.PI / 2)), mH));
      const krempe = mesh(zy(KR * 1.2, KR * 1.23, 0.022, 30), mH, 0, 0.0, 0.035); krempe.scale.z = 1.08; g.add(krempe);
      const schild = mesh(ku(1, 16, 8), mH, 0, 0.0, KR * 0.82); schild.scale.set(KR * 0.75, 0.02, KR * 0.45); g.add(schild);
      const grat = mesh(geo("grat", () => new THREE.TorusGeometry(KR * 1.14, 0.025, 6, 20, Math.PI)), mat(ton(farbe, 0.85), { roughness: 0.4 })); grat.rotation.y = Math.PI / 2; g.add(grat);
      return g;
    }
    if (c.hut === "helm") zub.helm = helmBauen(c.hutFarbe || "#ffc531");
    else if (c.hut === "sonnenhut") {
      const g = new THREE.Group(); g.position.y = KR * 0.42; g.rotation.x = -0.1; schaedel.add(g);
      const mS = mat(c.hutFarbe || "#ffe7a0", { roughness: 0.9 });
      const kr = mesh(geo("hkrone", () => new THREE.SphereGeometry(KR * 1.04, 26, 10, 0, TAU, 0, Math.PI / 2)), mS); kr.scale.y = 0.85; g.add(kr);
      g.add(mesh(zy(KR * 1.95, KR * 2.0, 0.022, 36), mS, 0, 0.0, 0));
      g.add(mesh(zy(KR * 1.05, KR * 1.06, KR * 0.2, 26, true), mat(c.hutBand || "#ff5d73", { roughness: 0.6, side: THREE.DoubleSide }), 0, KR * 0.12, 0));
      zub.hut = g;
    } else if (c.hut === "kappe") {
      const g = new THREE.Group(); g.position.y = KR * 0.12; g.rotation.x = -0.08; schaedel.add(g);
      const mK = mat(c.hutFarbe || "#ff5d73", { roughness: 0.7 });
      g.add(mesh(geo("kappe", () => new THREE.SphereGeometry(KR * 1.1, 26, 12, 0, TAU, 0, Math.PI / 2)), mK));
      const sch = mesh(ku(1, 18, 8), mat(c.hutFarbe2 || "#ffffff", { roughness: 0.7 }), 0, KR * 0.05, KR * 0.98); sch.scale.set(KR * 0.72, KR * 0.06, KR * 0.6); g.add(sch);
      g.add(mesh(ku(KR * 0.09, 8, 6), mat(c.hutFarbe2 || "#ffffff", { roughness: 0.7 }), 0, KR * 1.1, 0));
      zub.hut = g;
    } else if (c.hut === "kochmuetze") {
      const g = new THREE.Group(); g.position.y = KR * 0.5; schaedel.add(g);
      const mW = mat("#ffffff", { roughness: 0.95 });
      g.add(mesh(zy(KR * 1.0, KR * 1.02, KR * 0.42, 26), mW, 0, KR * 0.2, 0));
      for (let i = 0; i < 6; i++) { const w = i / 6 * TAU; g.add(mesh(ku(KR * 0.5, 14, 10), mW, Math.cos(w) * KR * 0.55, KR * 0.72, Math.sin(w) * KR * 0.55)); }
      g.add(mesh(ku(KR * 0.6, 16, 12), mW, 0, KR * 0.92, 0));
      zub.hut = g;
    } else if (c.hut === "stirnband") {
      const sb = mesh(geo("stirnb", () => new THREE.TorusGeometry(KR * 0.93, KR * 0.075, 8, 30)), mat(c.hutFarbe || "#ff4fa3", { roughness: 0.7 }), 0, KR * 0.42, -KR * 0.01);
      sb.rotation.x = Math.PI / 2 + 0.12; sb.scale.set(1.02, 1, 1); schaedel.add(sb); zub.hut = sb;
    }
    if (c.brille) {
      const g = new THREE.Group(); schaedel.add(g);
      const mB = mat(c.brilleFarbe || "#2b2550", { roughness: 0.3, metalness: 0.3 }, 0.3);
      const ex = KR * 0.31, ey = KR * 0.02, ez = KR * 1.0, rr = KR * 0.21;
      [-1, 1].forEach(s => {
        const ring = mesh(geo("bring", () => new THREE.TorusGeometry(rr, KR * 0.025, 6, SP ? 36 : 22)), mB, s * ex, ey, ez); g.add(ring);
        if (c.brille === "sonne") { const gl = mesh(geo("bglas", () => new THREE.CircleGeometry(rr, 22)), merk(new THREE.MeshStandardMaterial({ color: W.farbe("#1c2448"), roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.85 })), s * ex, ey, ez - 0.002); g.add(gl); }
        const v0 = new THREE.Vector3(s * (ex + rr * 0.95), ey + KR * 0.02, ez - KR * 0.06), v1 = new THREE.Vector3(s * KR * 0.99, ey + KR * 0.01, KR * 0.02);
        const bue = mesh(zy(KR * 0.018, KR * 0.018, v0.distanceTo(v1), 5), mB); bue.position.copy(v0).add(v1).multiplyScalar(0.5);
        bue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v1.clone().sub(v0).normalize()); g.add(bue);
      });
      const steg = mesh(zy(KR * 0.02, KR * 0.02, ex * 2 - rr * 2, 5), mB, 0, ey + KR * 0.04, ez + KR * 0.02); steg.rotation.z = Math.PI / 2; g.add(steg);
      zub.brille = g;
    }
    if (c.kamera) {
      const g = new THREE.Group(); vornAuf(g, 0.27 * fy, 0.045); rumpf.add(g);
      g.add(mesh(geo("kbox", () => new THREE.BoxGeometry(0.13, 0.085, 0.06)), mat("#30344a", { roughness: 0.4, metalness: 0.3 })));
      const ob = mesh(zy(0.03, 0.032, 0.045, 16), mat("#1c1f2e", { roughness: 0.3 }), 0.012, -0.004, 0.045); ob.rotation.x = Math.PI / 2; g.add(ob);
      const gl = mesh(ku(0.022, 12, 8), mat("#6fd8ff", { roughness: 0.05, metalness: 0.4 }, 0.3), 0.012, -0.004, 0.066); gl.scale.z = 0.35; g.add(gl);
      g.add(mesh(geo("kblitz", () => new THREE.BoxGeometry(0.03, 0.02, 0.03)), mat("#dfe4f2", { roughness: 0.3, metalness: 0.6 }), -0.035, 0.05, 0));
      const gurt = mesh(geo("kgurt", () => new THREE.TorusGeometry(0.13 * fx, 0.007, 4, 28)), mat(c.kameraGurt || "#ff5d73", { roughness: 0.7 }), 0, 0.37 * fy, 0.03); gurt.rotation.x = 1.05; gurt.scale.set(1.15, 1, 1); rumpf.add(gurt);
      zub.kamera = g;
    }
    if (c.tueten) {
      zub.tueten = [AL.hand, AR.hand].map((h, i) => {
        const g = new THREE.Group(); g.position.set(0, -0.02, 0); h.add(g);
        const farbe = c.tueten[i % c.tueten.length];
        const henkel = mesh(geo("thenkel", () => new THREE.TorusGeometry(0.045, 0.006, 4, 14, Math.PI)), mat(ton(farbe, 0.8), { roughness: 0.6 }), 0, -0.075, 0); henkel.rotation.y = Math.PI / 2; g.add(henkel);
        g.add(mesh(geo("tbox", () => new THREE.BoxGeometry(0.12, 0.25, 0.22)), mat(farbe, { roughness: 0.75 }), 0, -0.2, 0));
        g.add(mesh(geo("trand", () => new THREE.BoxGeometry(0.122, 0.035, 0.222)), mat(ton(farbe, 1.3), { roughness: 0.75 }), 0, -0.09, 0));
        g.add(mesh(ku(0.035, 10, 8), mat("#7be05a", { roughness: 0.7 }), 0.0, -0.06, 0.05));
        return g;
      });
    }

    // Sonnenschirm (Oma), Eistüte (Kind) – in der linken Hand, bleiben beim Gehen aufrecht; Rucksack (Tourist)
    if (c.schirm) {
      const g = new THREE.Group(); g.position.set(0, -0.02, 0.01); AL.hand.add(g);
      const mStock = mat("#fff4dc", { roughness: 0.5 }, 0.3);
      g.add(mesh(zy(0.007, 0.007, 0.95, 6), mStock, 0, 0.42, 0));
      g.add(mesh(kap(0.012, 0.012, 0.06, 6), mStock, 0, -0.02, 0));
      const sc = leinwand(64, 8), sg = sc.getContext("2d"); for (let i = 0; i < 8; i++) { sg.fillStyle = i % 2 ? "#ffffff" : c.schirm; sg.fillRect(i * 8, 0, 8, 8); }
      const dach = mesh(geo("schirmdach", () => new THREE.ConeGeometry(0.46, 0.17, SP ? 30 : 16, 1, true)), mat("#ffffff", { roughness: 0.7, side: THREE.DoubleSide, map: W.tex(sc) }, 0.3), 0, 0.84, 0); g.add(dach);
      const rand = mesh(geo("schirmrand", () => new THREE.TorusGeometry(0.46, 0.008, 4, SP ? 50 : 24)), mat(c.schirm, { roughness: 0.6 }, 0.2), 0, 0.755, 0); rand.rotation.x = Math.PI / 2; g.add(rand);
      g.add(mesh(ku(0.016, 8, 6), mGold, 0, 0.935, 0));
      zub.schirm = g;
    }
    if (c.eis) {
      const g = new THREE.Group(); g.position.set(0, -0.035, 0.02); AL.hand.add(g);
      const tuete = mesh(geo("eistuete", () => new THREE.ConeGeometry(0.034, 0.1, 10, 1)), mat("#f0bd6c", { roughness: 0.8 }, 0.3), 0, 0.04, 0); tuete.rotation.x = Math.PI; g.add(tuete);
      g.add(mesh(ku(0.036, 12, 9), mat(c.eis, { roughness: 0.55 }, 0.4), 0, 0.1, 0));
      g.add(mesh(ku(0.031, 12, 9), mat("#fff3d6", { roughness: 0.55 }, 0.4), 0.004, 0.148, 0));
      g.add(mesh(ku(0.009, 6, 5), mat("#ff4f6d", { roughness: 0.3 }, 0.3), 0.004, 0.182, 0));
      zub.eis = g;
    }
    if (c.rucksack) {
      const g = new THREE.Group(); g.position.set(0, 0.24 * fy, -rBei(0.24 * fy) * D.TZ - 0.035); rumpf.add(g);
      const mR = mat(c.rucksack, { roughness: 0.7 });
      const sack = mesh(ku(1, 14, 10), mR); sack.scale.set(0.13 * fx, 0.16 * fy, 0.06); g.add(sack);
      const fach = mesh(ku(1, 10, 8), mat(ton(c.rucksack, 1.2), { roughness: 0.7 }), 0, -0.05 * fy, -0.045); fach.scale.set(0.085 * fx, 0.07 * fy, 0.03); g.add(fach);
      [-1, 1].forEach(q => { const gu = mesh(geo("rgurt", () => new THREE.TorusGeometry(0.11 * fy, 0.008, 4, 14, Math.PI)), mR, q * 0.07 * fx, 0.02, rBei(0.24 * fy) * D.TZ * 0.5 + 0.02); gu.rotation.y = Math.PI / 2; gu.scale.z = 1.9; g.add(gu); });
      zub.rucksack = g;
    }
    function halten() {
      const g = zub.schirm || zub.eis; if (!g) return;
      const eis = !zub.schirm;
      G.schulterL.rotation.x = mix(G.schulterL.rotation.x, eis ? -0.35 : -0.3, 0.85); G.schulterL.rotation.z = eis ? 0.22 : 0.3;
      G.ellbogenL.rotation.x = eis ? -1.55 : -1.15; G.ellbogenL.rotation.z = 0; G.handL.rotation.set(0, 0, 0);
      g.rotation.x = -(G.schulterL.rotation.x + G.ellbogenL.rotation.x + G.rumpf.rotation.x);
      g.rotation.z = -(G.schulterL.rotation.z + G.rumpf.rotation.z + G.huefte.rotation.z);
    }

    // ---------- Gelenke, Grundhaltung ----------
    const G = { koerper, huefte, rumpf, kopf, schaedel, beinL: BL.b, knieL: BL.knie, fussL: BL.fuss, beinR: BR.b, knieR: BR.knie, fussR: BR.fuss, schulterL: AL.sch, ellbogenL: AL.ell, handL: AL.hand, schulterR: AR.sch, ellbogenR: AR.ell, handR: AR.hand };
    const basis = new Map();
    Object.values(G).forEach(o => basis.set(o, { p: o.position.clone(), s: o.scale.clone() }));
    function ruhe() {
      Object.values(G).forEach(o => { const b = basis.get(o); o.position.copy(b.p); o.rotation.set(0, 0, 0); o.scale.copy(b.s); });
      G.schulterL.rotation.z = 0.12; G.schulterR.rotation.z = -0.12; G.ellbogenL.rotation.x = -0.18; G.ellbogenR.rotation.x = -0.18;
    }
    const tragen = !!c.tueten;
    function armeTragen(t) {
      halten();
      if (!tragen) return;
      [["L", 1], ["R", -1]].forEach(([k, s]) => { G["schulter" + k].rotation.x *= 0.25; G["schulter" + k].rotation.z = s * 0.2; G["ellbogen" + k].rotation.x = -0.06; });
      zub.tueten.forEach((g, i) => { const k = i ? "R" : "L"; g.rotation.x = -(G["schulter" + k].rotation.x + G["ellbogen" + k].rotation.x + G.rumpf.rotation.x) + Math.sin(t * 6 + i) * 0.05; g.rotation.z = -G["schulter" + k].rotation.z; });
    }

    // ---------- Posen (t in Sekunden) ----------
    const P = {
      stehen(t) {
        ruhe();
        const atem = Math.sin(t * 2.1), w = Math.sin(t * 0.55), w2 = Math.sin(t * 0.9 + 1);
        G.huefte.rotation.z = 0.05 + w * 0.03; G.huefte.position.x = 0.015 + w * 0.012; G.rumpf.rotation.z = -0.07 - w * 0.035;
        G.beinL.rotation.z = -0.05; G.beinR.rotation.z = -0.02; G.knieR.rotation.x = 0.14; G.beinR.rotation.x = -0.07; G.fussR.rotation.y = -0.2;
        G.rumpf.scale.set(1 + atem * 0.008, 1 + atem * 0.015, 1 + atem * 0.012); G.rumpf.rotation.x = -0.03 + atem * 0.01;
        G.kopf.rotation.z = 0.06 + Math.sin(t * 0.7) * 0.05; G.kopf.rotation.y = Math.sin(t * 0.45) * 0.16 + w2 * 0.04; G.kopf.rotation.x = -0.05 - atem * 0.015;
        G.schulterL.position.y += atem * 0.004; G.schulterR.position.y += atem * 0.004;
        G.schulterL.rotation.z = 0.16 + atem * 0.025; G.schulterR.rotation.z = -0.18 - atem * 0.025; G.schulterL.rotation.x = 0.08 + w * 0.04; G.schulterR.rotation.x = -0.1 - w * 0.04;
        G.ellbogenL.rotation.x = -0.35; G.ellbogenR.rotation.x = -0.28;
        if (c.handHuefte) { G.schulterR.rotation.z = -0.72 - atem * 0.02; G.schulterR.rotation.x = -0.22; G.ellbogenR.rotation.x = 0; G.ellbogenR.rotation.z = 1.7; G.handR.rotation.z = 0.4; }
        armeTragen(t);
      },
      laufen(t) {
        ruhe();
        const p = t * TAU * 0.95, s = Math.sin(p), c2 = Math.cos(p);
        G.beinL.rotation.x = -s * 0.55; G.beinR.rotation.x = s * 0.55;
        G.knieL.rotation.x = 0.08 + 0.8 * Math.pow(Math.max(0, c2), 1.4); G.knieR.rotation.x = 0.08 + 0.8 * Math.pow(Math.max(0, -c2), 1.4);
        G.fussL.rotation.x = -G.knieL.rotation.x * 0.3 + Math.max(0, s) * 0.25; G.fussR.rotation.x = -G.knieR.rotation.x * 0.3 + Math.max(0, -s) * 0.25;
        G.schulterL.rotation.x = s * 0.62; G.schulterR.rotation.x = -s * 0.62; G.schulterL.rotation.z = 0.14; G.schulterR.rotation.z = -0.14;
        G.ellbogenL.rotation.x = -0.45 - Math.max(0, -s) * 0.5; G.ellbogenR.rotation.x = -0.45 - Math.max(0, s) * 0.5;
        G.koerper.position.y = Math.abs(c2) * 0.045 - 0.012;
        G.huefte.rotation.y = -s * 0.1; G.huefte.rotation.z = s * 0.04;
        G.rumpf.rotation.y = s * 0.17; G.rumpf.rotation.x = 0.07; G.rumpf.rotation.z = -s * 0.03;
        G.kopf.rotation.y = -s * 0.11; G.kopf.rotation.x = -0.06 + Math.cos(2 * p) * 0.035; G.kopf.rotation.z = s * 0.04;
        armeTragen(t);
      },
      rennen(t) {
        ruhe();
        const p = t * TAU * 1.45, s = Math.sin(p), c2 = Math.cos(p);
        G.beinL.rotation.x = -s * 0.9; G.beinR.rotation.x = s * 0.9;
        G.knieL.rotation.x = 0.25 + 1.35 * Math.pow(Math.max(0, c2), 1.2); G.knieR.rotation.x = 0.25 + 1.35 * Math.pow(Math.max(0, -c2), 1.2);
        G.fussL.rotation.x = -0.2 * c2; G.fussR.rotation.x = 0.2 * c2;
        G.schulterL.rotation.x = s * 1.0; G.schulterR.rotation.x = -s * 1.0; G.schulterL.rotation.z = 0.18; G.schulterR.rotation.z = -0.18;
        G.ellbogenL.rotation.x = -1.4; G.ellbogenR.rotation.x = -1.4;
        G.koerper.position.y = Math.abs(c2) * 0.08;
        G.huefte.rotation.y = -s * 0.12;
        G.rumpf.rotation.x = 0.22; G.rumpf.rotation.y = s * 0.2; G.kopf.rotation.x = -0.17 + Math.cos(2 * p) * 0.04; G.kopf.rotation.y = -s * 0.12;
      },
      winken(t) {
        P.stehen(t);
        const k = glatt(t / 0.25), sw = Math.sin(t * 10);
        G.koerper.position.y = Math.abs(Math.sin(t * 5)) * 0.012 * k;
        G.schulterR.rotation.z = mix(G.schulterR.rotation.z, -2.5, k); G.schulterR.rotation.x = -0.25 * k;
        G.ellbogenR.rotation.x = 0; G.ellbogenR.rotation.z = mix(G.ellbogenR.rotation.z, -0.35 + sw * 0.5, k); G.handR.rotation.z *= 1 - k;
        G.rumpf.rotation.z = mix(G.rumpf.rotation.z, 0.06 + sw * 0.02, k); G.kopf.rotation.z = -0.12 * k; G.kopf.rotation.y *= 1 - k * 0.8;
      },
      jubeln(t) {
        ruhe();
        const per = 0.7, ph = (t % per) / per;
        if (Math.floor(t / per) % 3 === 2) {
          // „Yes!“: rechte Faust pumpt zweimal, leichtes Wippen in den Knien
          const b = Math.abs(Math.sin(ph * TAU)), w = Math.sin(ph * TAU * 2);
          G.koerper.position.y = -b * 0.05; G.beinL.rotation.x = G.beinR.rotation.x = -b * 0.25; G.knieL.rotation.x = G.knieR.rotation.x = 0.1 + b * 0.5; G.fussL.rotation.x = G.fussR.rotation.x = -b * 0.25;
          G.schulterR.rotation.z = mix(-2.75, -1.35, b); G.schulterR.rotation.x = -0.2; G.ellbogenR.rotation.z = mix(-0.1, -1.6, b);
          G.schulterL.rotation.z = 0.45; G.schulterL.rotation.x = 0.2; G.ellbogenL.rotation.x = -1.1 - b * 0.3;
          G.rumpf.rotation.x = b * 0.1; G.rumpf.rotation.y = -0.15 + w * 0.05; G.huefte.rotation.z = w * 0.04;
          G.kopf.rotation.x = -0.25 + b * 0.12; G.kopf.rotation.z = 0.08;
          return;
        }
        if (ph < 0.64) {
          const f = ph / 0.64, hb = Math.sin(f * Math.PI);
          G.koerper.position.y = hb * 0.26;
          G.beinL.rotation.x = -hb * 0.55; G.beinR.rotation.x = -hb * 0.3; G.knieL.rotation.x = hb * 1.1; G.knieR.rotation.x = hb * 0.8;
          G.fussL.rotation.x = G.fussR.rotation.x = 0.3 * hb;
          G.schulterL.rotation.z = 2.7 + Math.sin(t * 13) * 0.12; G.schulterR.rotation.z = -2.7 - Math.sin(t * 13) * 0.12;
          G.ellbogenL.rotation.x = G.ellbogenR.rotation.x = -0.2; G.rumpf.rotation.x = -0.1 * hb;
        } else {
          const k = Math.sin((ph - 0.64) / 0.36 * Math.PI);
          G.koerper.position.y = -k * 0.09;
          G.beinL.rotation.x = G.beinR.rotation.x = -k * 0.5; G.knieL.rotation.x = G.knieR.rotation.x = k * 1.0; G.fussL.rotation.x = G.fussR.rotation.x = -k * 0.5;
          G.rumpf.rotation.x = k * 0.22; G.rumpf.scale.y = 1 - k * 0.04;
          G.schulterL.rotation.z = 2.3; G.schulterR.rotation.z = -2.3; G.ellbogenL.rotation.x = G.ellbogenR.rotation.x = -0.5;
        }
        G.kopf.rotation.x = -0.2; G.kopf.rotation.z = Math.sin(t * 4) * 0.08; G.rumpf.rotation.y = Math.sin(t * 4.5) * 0.12;
      },
      zaubern(t) {
        // 0–0.3 ausholen (Drehung, Arm nach hinten), 0.3–0.45 Ausfallschritt + Arm nach vorn stoßen, danach halten und pulsieren
        ruhe();
        const aus = glatt(t / 0.3), stoss = glatt((t - 0.3) / 0.15), halt = t > 0.45 ? Math.sin(t * 28) : 0;
        const rueck = t > 0.45 ? Math.exp(-(t - 0.45) * 6) : 0;
        G.beinL.rotation.x = mix(-0.1 * aus, -0.62, stoss); G.beinR.rotation.x = mix(0.15 * aus, 0.42, stoss);
        G.knieL.rotation.x = mix(0.35 * aus, 0.55, stoss); G.knieR.rotation.x = mix(0.25 * aus, 0.12, stoss); G.fussL.rotation.x = mix(0, 0.12, stoss); G.fussR.rotation.x = mix(0, -0.25, stoss);
        G.koerper.position.y = mix(-0.04 * aus, -0.075, stoss) - rueck * 0.01;
        G.rumpf.rotation.x = mix(-0.12 * aus, 0.18, stoss) - rueck * 0.08; G.rumpf.rotation.y = mix(0.55 * aus, -0.2, stoss); G.huefte.rotation.y = mix(0.2 * aus, -0.1, stoss);
        G.schulterR.rotation.x = mix(0.9 * aus, -1.55, stoss) + halt * 0.02 - rueck * 0.15; G.schulterR.rotation.z = mix(-0.3, -0.06, stoss);
        G.ellbogenR.rotation.x = mix(-1.3 * aus, -0.04, stoss);
        G.handR.rotation.x = mix(0, -0.9, stoss); G.handR.rotation.y = mix(0, 0.4, stoss);
        G.schulterL.rotation.x = mix(-0.8 * aus, 0.55, stoss); G.schulterL.rotation.z = mix(0.3, 0.45, stoss); G.ellbogenL.rotation.x = mix(-1.0 * aus, -0.7, stoss);
        G.kopf.rotation.x = mix(0, 0.06, stoss); G.kopf.rotation.y = -G.rumpf.rotation.y * 0.7; G.kopf.rotation.z = -0.05 * stoss;
      },
      springen(t) {
        // ca. 1 s: Ducken, Absprung, Flug (Faust hoch wie auf dem Plakat), Landung
        ruhe();
        const D1 = 1.0, k = klemme(t / D1, 0, 1);
        const hock = k < 0.18 ? glatt(k / 0.18) : k > 0.86 ? 1 - glatt((k - 0.86) / 0.14) : 0;
        const flug = k > 0.18 && k < 0.86 ? (k - 0.18) / 0.68 : -1;
        if (flug >= 0) {
          const hb = Math.sin(flug * Math.PI);
          G.koerper.position.y = hb * 0.75;
          G.beinL.rotation.x = -1.0; G.knieL.rotation.x = 1.5; G.beinR.rotation.x = 0.15 + hb * 0.2; G.knieR.rotation.x = 0.9;
          G.schulterR.rotation.z = -2.85; G.ellbogenR.rotation.z = -0.2; G.schulterL.rotation.x = -0.6; G.schulterL.rotation.z = 0.8; G.ellbogenL.rotation.x = -1.4;
          G.rumpf.rotation.x = -0.1; G.kopf.rotation.x = -0.15;
          const st = 1 - glatt(flug / 0.35);   // kurz nach dem Absprung lang gestreckt
          G.koerper.scale.x *= 1 - 0.03 * st; G.koerper.scale.z *= 1 - 0.03 * st; G.koerper.scale.y *= 1 + 0.06 * st;
        } else {
          G.koerper.position.y = -hock * 0.16;
          G.koerper.scale.x *= 1 + 0.035 * hock; G.koerper.scale.z *= 1 + 0.035 * hock; G.koerper.scale.y *= 1 - 0.06 * hock;
          G.beinL.rotation.x = G.beinR.rotation.x = -hock * 0.6; G.knieL.rotation.x = G.knieR.rotation.x = hock * 1.2; G.fussL.rotation.x = G.fussR.rotation.x = -hock * 0.55;
          G.rumpf.rotation.x = hock * 0.35; G.schulterL.rotation.x = G.schulterR.rotation.x = hock * 0.8;
        }
      },
      ducken(t) {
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
        G.schulterR.rotation.x = -2.55 * k; G.schulterR.rotation.z = -0.45 * k; G.ellbogenR.rotation.x = -0.2 * k; G.ellbogenR.rotation.z *= 1 - k; G.handR.rotation.z *= 1 - k;
        G.rumpf.rotation.y = -0.2 * k; G.kopf.rotation.x = -0.1 * k;
        G.koerper.position.y = Math.max(0, Math.sin(klemme((t - 0.15) / 0.4, 0, 1) * Math.PI)) * 0.08;
      }
    };

    // ---------- Gesicht, Blinzeln, Zustand ----------
    const GF = c.gesicht || {};
    let ausdruck = GF.ausdruck || "froh", blick = 0, blinzT = 1 + (rnd ? rnd() : Math.random()) * 2, zuK = 0, schluessel = "";
    const malOpt = Object.assign({}, GF, { haut: c.haut, braue: GF.braue || ton(HF.farbe, 0.85), wimpern: !!c.weiblich || GF.wimpern, bart: c.bart || null, fein: U, billig: SP });
    function maleGesicht() {
      const zu = zuK > 0 ? 1 : 0, k = ausdruck + "|" + zu + "|" + Math.round(blick * 4);
      if (k === schluessel) return;
      schluessel = k;
      const sk = GS / 512;
      gctx.setTransform(sk, 0, 0, sk * 512 / 428, 0, 0);
      malOpt.ausdruck = (ausdruck === "froh" && GF.frohAls) || ausdruck; malOpt.zu = zu; malOpt.blick = blick;
      gesichtMalen(gctx, malOpt);
      gTex.needsUpdate = true;
    }
    const ALIAS = { gehen: c.rennt ? "rennen" : "laufen" };
    root.anim = { name: "stehen", t: 0, tempo: 1 };
    // ---------- Lebendigkeit (läuft automatisch in update): Überblenden, Landung, Kurvenneigung, Ruhe-Aktionen ----------
    const UEB = blender(Object.values(G));
    let landT = -1, ruheAn = c.ruheAktionen !== false, handyObj = null, gierAlt = null, neigung = 0, neigungAn = 0;
    const RUHE_P = 7 + Math.random() * 3, RUHE_S = Math.floor(Math.random() * 97);
    const RUHE_L = c.ruheListe || (c.tueten ? ["umschauen", "fuss"] : ["umschauen", "fuss", "winken", "strecken"]);
    root.spiele = (name, o) => {
      name = ALIAS[name] || name; if (!P[name]) name = "stehen";
      if (root.anim.name !== name || (o && o.neu)) {
        const von = root.anim;
        if (!(o && o.hart)) UEB.merke(name === "springen" ? 0.08 : von.name === "springen" ? 0.1 : 0.2);
        if (von.name === "springen" && name !== "springen" && von.t > 0.25) landT = 0;
        root.anim = { name, t: (o && o.ab) || 0, tempo: (o && o.tempo) || 1 };
      }
      return root;
    };
    root.ruheAktionen = an => { ruheAn = !!an; return root; };
    root.ruhePlan = () => ({ takt: RUHE_P, start: 3.5, liste: RUHE_L.map((x, n) => RUHE_L[(n * 7 + RUHE_S) % RUHE_L.length]) });
    function ruheAktion(t) {
      // nach ein paar Sekunden Stehen: ab und zu umschauen, strecken, mit dem Fuß tippen, winken oder aufs Handy schauen
      if (t < 3.5 || !RUHE_L.length) return;
      const ts = t - 3.5, n = Math.floor(ts / RUHE_P), u = ts - n * RUHE_P;
      let art = RUHE_L[(n * 7 + RUHE_S) % RUHE_L.length];
      if (art === "handy" && !handyObj) art = "umschauen";
      const dauer = art === "handy" ? 3.2 : art === "fuss" ? 1.8 : art === "winken" ? 2.0 : 2.4;
      if (u > dauer) return;
      const e = glatt(u / 0.4) * (1 - glatt((u - dauer + 0.4) / 0.4));
      if (art === "umschauen") {
        const w = Math.sin(u / dauer * TAU);
        G.kopf.rotation.y += w * 0.7 * e; G.rumpf.rotation.y += w * 0.14 * e; G.kopf.rotation.x -= 0.06 * e;
      } else if (art === "strecken") {
        G.schulterL.rotation.z = mix(G.schulterL.rotation.z, 2.75, e); G.schulterR.rotation.z = mix(G.schulterR.rotation.z, -2.75, e);
        G.schulterL.rotation.x *= 1 - e; G.schulterR.rotation.x *= 1 - e;
        G.ellbogenL.rotation.x *= 1 - e; G.ellbogenR.rotation.x *= 1 - e; G.ellbogenR.rotation.z *= 1 - e; G.handR.rotation.z *= 1 - e;
        G.rumpf.rotation.x -= 0.1 * e; G.rumpf.rotation.z *= 1 - e; G.kopf.rotation.x -= 0.2 * e; G.koerper.position.y += 0.025 * e;
        G.fussL.rotation.x -= 0.2 * e; G.fussR.rotation.x -= 0.2 * e;
      } else if (art === "fuss") {
        G.fussR.rotation.x += -0.32 * Math.max(0, Math.sin(u * 11)) * e; G.kopf.rotation.z += Math.sin(u * 5.5) * 0.05 * e;
      } else if (art === "winken") {
        const sw = Math.sin(u * 10);
        G.schulterR.rotation.z = mix(G.schulterR.rotation.z, -2.5, e); G.schulterR.rotation.x *= 1 - e;
        G.ellbogenR.rotation.x *= 1 - e; G.ellbogenR.rotation.z = mix(G.ellbogenR.rotation.z, -0.35 + sw * 0.5, e); G.handR.rotation.z *= 1 - e;
        G.kopf.rotation.z = mix(G.kopf.rotation.z, -0.12, e);
      } else if (art === "handy") {
        G.schulterR.rotation.z = mix(G.schulterR.rotation.z, -0.05, e); G.schulterR.rotation.x = mix(G.schulterR.rotation.x, -0.5, e);
        G.ellbogenR.rotation.z *= 1 - e; G.ellbogenR.rotation.x = mix(G.ellbogenR.rotation.x, -1.75, e); G.handR.rotation.z *= 1 - e; G.handR.rotation.x = mix(0, 0.35, e);
        G.kopf.rotation.x += 0.32 * e; G.kopf.rotation.y *= 1 - e * 0.85; G.rumpf.rotation.x += 0.04 * e;
        if (handyObj) handyObj.visible = e > 0.3;
      }
    }
    function landung(dt) {
      landT += dt; if (landT >= 0.28) { landT = -1; return; }
      const k = Math.sin(landT / 0.28 * Math.PI);
      G.koerper.position.y -= k * 0.06; G.koerper.scale.y *= 1 - 0.06 * k; G.koerper.scale.x *= 1 + 0.035 * k; G.koerper.scale.z *= 1 + 0.035 * k;
      G.beinL.rotation.x -= k * 0.3; G.beinR.rotation.x -= k * 0.3; G.knieL.rotation.x += k * 0.6; G.knieR.rotation.x += k * 0.6; G.fussL.rotation.x -= k * 0.3; G.fussR.rotation.x -= k * 0.3;
      G.rumpf.rotation.x += k * 0.12; G.schulterL.rotation.z += k * 0.3; G.schulterR.rotation.z -= k * 0.3;
    }
    function kurve(dt, name) {
      // beim Laufen in die Kurve legen (aus der Drehgeschwindigkeit der Figur)
      const gier = root.rotation.y;
      let soll = 0;
      if (gierAlt !== null && dt > 0) {
        let d = gier - gierAlt; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
        const f = name === "rennen" ? 1 : name === "laufen" ? 0.55 : 0;
        soll = klemme(-(d / dt) * 0.07, -0.2, 0.2) * f;
      }
      gierAlt = gier;
      if (dt > 0) neigung += (soll - neigung) * Math.min(1, dt * 7);
      const neu = Math.abs(neigung) < 1e-4 ? 0 : neigung;
      if (neu !== neigungAn) { root.rotation.z += neu - neigungAn; neigungAn = neu; }
    }
    root.gesicht = a => { ausdruck = a || "froh"; return root; };
    root.blick = b => { blick = klemme(b || 0, -1, 1); return root; };
    root.handR = AR.hand; root.handL = AL.hand; root.kopfPunkt = schaedel; root.gelenke = G;
    // ungefähre Geschwindigkeit (Einheiten pro Sekunde bei scale 1), damit die Füße beim Verschieben nicht rutschen
    root.geschwindigkeit = { laufen: 0.95 * 1.75 * (D.OB + D.UB), gehen: (c.rennt ? 1.45 * 2.6 : 0.95 * 1.75) * (D.OB + D.UB), rennen: 1.45 * 2.6 * (D.OB + D.UB) };
    let blickT = 2, blickZiel = 0;
    function update(dt, zustand) {
      if (zustand) root.spiele(zustand);
      const a = root.anim; a.t += dt * a.tempo;
      P[a.name](a.t);
      if (handyObj) handyObj.visible = false;
      if (a.name === "stehen" && ruheAn) ruheAktion(a.t);
      halten();
      UEB.anwenden(dt);
      if (landT >= 0) landung(dt);
      kurve(dt, a.name);
      blinzT -= dt; if (blinzT <= 0) { zuK = 0.13; blinzT = 2 + Math.random() * 3; }
      if (zuK > 0) zuK -= dt;
      if (c.autoGesicht) {
        ausdruck = a.name === "winken" || a.name === "jubeln" ? "lachen" : (GF.ausdruck || "froh");
        blickT -= dt; if (blickT <= 0) { blickZiel = Math.random() < 0.5 ? 0 : (Math.random() * 2 - 1) * 0.8; blickT = 1.5 + Math.random() * 3; }
        blick += (blickZiel - blick) * Math.min(1, dt * 8);
      }
      maleGesicht();
    }
    Object.keys(P).forEach(n => { root[n] = t => { P[n](t); return root; }; });
    return { root, G, P, update, maleGesicht, zub, straehnen, schaedel, AL, AR, D, mat, geo, kap, ku, zy, helmBauen, frisur, setzeHandy: o => { handyObj = o; } };
  }

  // ----------------------------------------------------------------------
  // Leon
  // ----------------------------------------------------------------------
  function leon(opts) {
    const THREE = window.THREE; opts = opts || {};
    const W = werkzeug(THREE, opts.srgb !== false);
    // Gesichts-Varianten (Körper bei allen gleich): A dezent (Haut, Haarfarbe, Brauen), B = A + Mandelaugen,
    // abstehende Ohren, vollere Wangen, C = B + schiefes Grinsen und schmale Lach-Augen, D = weiches Oval (Option). Standard: B
    const VAR = String(opts.gesicht || "B").toUpperCase(), vB = VAR !== "A", vC = VAR === "C";
    const gesicht = { iris: "#3a2216", augGr: 1.0, braue: "#120e0d", braueDicke: 1.4, braueGerade: true, lidDick: 1.35, backen: 0.35, frohAls: "grinsen" };
    Object.assign(gesicht, { iris: "#2e1a10", braue: "#060507", braueDicke: 1.65, braueNah: 12, backen: 0.22 });
    if (vB) Object.assign(gesicht, { augForm: "mandel", wimpernDicht: true, lidDick: 1.45, braueNah: 16, backen: 0.26 });
    if (vC) Object.assign(gesicht, { schief: 0.13, lachAuge: 0.5, keck: true });
    // D: weiches, breites Oval mit Kieferlinie und kleinem Kinn, realistischere Mandelaugen, gerade Brauen, Nase mit Rücken
    const vD = VAR === "D";
    if (vD) Object.assign(gesicht, { augGr: 0.86, augFlach: 0.78, irisGr: 1.18, augY: 8, augAbst: 2, lidDick: 2.15, wimpernDicht: false, augForm: "mandel",
      braueNah: 20, braueFlach: true, braueInnen: 12, braueDicke: 1.7, lachAuge: 0.86, mundBreite: 0.8, unterlippe: true, schatten: true, backen: 0.16 });
    // Ultra-Detailstufe: opts.detail === "ultra" oder die Effekt-Stufe steht gerade auf Ultra (sonst alles wie bisher)
    const ULTRA = opts.detail === "ultra" || (opts.detail == null && !!(window.LC_EFFEKTE && window.LC_EFFEKTE.aktuelleStufe === "ultra"));
    const F = figur(THREE, W, {
      ultra: ULTRA, haut: LEON_HAUT, gesichtGross: true, handHuefte: true, ruheListe: ["umschauen", "handy", "strecken", "fuss"],
      kopfForm: VAR === "D" ? { wange: 0.045, wangeY: -0.12, kinn: 0, unten: 0.2 } : { wange: vB ? 0.1 : 0.075, kinn: -0.045 },
      kopfSkala: VAR === "D" ? [1.0, 1.12, 0.96] : [vB ? 1.05 : 1.03, 1.0, 0.97], bauch: 0.09,
      ohrenAb: vB ? 1.2 : 0.75, ohrGr: vB ? 1.2 : 1, nase: VAR === "D" ? [0.118, 0.088, 0.058, 0.958] : vB ? [0.13, 0.082, 0.075, 0.985] : undefined, naseRuecken: VAR === "D",
      haarRand: ["#b9c4ff", 0.12],
      frisur: { art: "leon", farbe: LEON_HAAR, seite: LEON_HAAR_SEITE, stirn: 0.6 },
      oberteil: { art: "hoodie", farbe: HOODIE, hell: HOODIE_HELL, dunkel: HOODIE_DUNKEL, aermel: "lang", krone: true, kordeln: true },
      hose: { art: "lang", farbe: JEANS, hell: JEANS_HELL, naht: JEANS_NAHT, umschlag: true },
      schuhe: { farbe: "#f3e7cf", akzent: "#e3cfa6", sohle: "#ffffff" },
      gesicht,
      masse: { KR: 0.228, OB: 0.3, UB: 0.28, RH: 0.5, BR: 0.228, TZ: 0.78, OA: 0.23, UA: 0.21, beinR: 0.086, armR: 0.064, handGr: 1.0 }
    }, zufall(7));
    const root = F.root; root.name = "Leon"; root.userData.gesicht = VAR; root.userData.detail = ULTRA ? "ultra" : "normal";
    // optionaler Bauhelm (dann ohne die abstehenden Strähnen)
    const helmG = F.helmBauen("#ffc531");
    // optionales Zauber-Tablet (leuchtet türkis)
    const tablet = new THREE.Group(); tablet.position.set(0, -0.04, 0.05); tablet.rotation.set(-1.2, 0, 0); F.AL.hand.add(tablet);
    tablet.add(W.mesh(W.merk(new THREE.BoxGeometry(0.2, 0.014, 0.15)), W.std("#2a3150", { roughness: 0.35, metalness: 0.4 })));
    const bildschirm = W.mesh(W.merk(new THREE.PlaneGeometry(0.18, 0.13)), W.merk(new THREE.MeshBasicMaterial({ color: W.farbe("#5ff0ff") })), 0, 0.0085, 0); bildschirm.rotation.x = -Math.PI / 2; tablet.add(bildschirm);
    // kleines Handy für die Ruhe-Aktion „aufs Handy schauen“ (nur sichtbar, solange er draufschaut)
    const handy = new THREE.Group(); handy.position.set(0, -0.07, 0.03); handy.rotation.set(-1.1, 0, 0); handy.visible = false; F.AR.hand.add(handy);
    handy.add(W.mesh(W.merk(new THREE.BoxGeometry(0.075, 0.14, 0.012)), W.std("#4fe0d8", { roughness: 0.4 })));
    const handyBild = W.mesh(W.merk(new THREE.PlaneGeometry(0.062, 0.118)), W.merk(new THREE.MeshBasicMaterial({ color: W.farbe("#e9fbff") })), 0, 0, 0.0065); handy.add(handyBild);
    F.setzeHandy(handy);
    root.helm = an => { helmG.visible = !!an; if (F.straehnen) F.straehnen.visible = !an; return root; };
    root.tablet = an => { tablet.visible = !!an; F.setzeHandy(an ? null : handy); if (an) handy.visible = false; return root; };
    root.update = (dt, zustand) => { F.update(dt, zustand); if (tablet.visible) bildschirm.material.color.setScalar(0.75 + 0.25 * Math.sin(root.anim.t * 6)); };
    root.dispose = () => W.entsorgen(root);
    root.helm(!!opts.helm); root.tablet(!!opts.tablet);
    F.P.stehen(0); F.maleGesicht();
    return root;
  }

  // ----------------------------------------------------------------------
  // Stadtbewohner: LC_MODELLE.person({ typ, seed, weiblich, haut, haarFarbe, farbe, srgb })
  // typ: kind | erwachsener | tourist | einkaeufer | koch | bauarbeiter | jogger (sonst zufällig)
  // ----------------------------------------------------------------------
  const TYPEN = ["kind", "erwachsener", "tourist", "einkaeufer", "koch", "bauarbeiter", "jogger"];
  const HAUTTOENE = ["#f6d3b8", "#eec39a", "#e0ab82", "#c98a62", "#a86b4a", "#7d4d35", "#f2c6a2", "#d69c72", "#b97a52", "#93603f"];
  const HAARFARBEN = ["#1a1726", "#2b2233", "#4a2f24", "#6b4630", "#e8b85a", "#f2d27c", "#c8582b", "#1d2a4a", "#a0522d", "#f0e0b0", "#8a5a3a", "#d98a4a"];
  const KLEID = ["#ff5d73", "#ff8a3d", "#ffc531", "#3ccf91", "#18b6c9", "#3d7bff", "#8f5cff", "#ff6fb5", "#2fd4c4", "#ff4f4f", "#7be05a", "#ffffff", "#5a6cff", "#ffd84a"];
  const HOSEN = ["#2f5596", "#3a4d8f", "#1e2a4a", "#f2f2f2", "#5a6b8c", "#2fa3a0", "#e0485f", "#7a5cd6", "#4d74b8", "#22344f"];
  const SCHUHE = ["#ffffff", "#ff5d73", "#18b6c9", "#ffc531", "#3d7bff", "#2b2f45", "#7be05a", "#ff8a3d"];
  const AUGEN = ["#5a3626", "#6a3f26", "#3b6fb0", "#3f8f5a", "#2b2550"];

  function personKonfig(typ, rnd, o) {
    const wahl = a => a[Math.floor(rnd() * a.length)];
    const anders = (a, x) => { let y = wahl(a); for (let i = 0; i < 6 && y === x; i++) y = wahl(a); return y; };
    const kind = typ === "kind";
    const weiblich = o.weiblich != null ? !!o.weiblich : (typ === "bauarbeiter" ? rnd() < 0.3 : rnd() < 0.5);
    const haut = o.haut || wahl(HAUTTOENE);
    let haarF = o.haarFarbe || wahl(HAARFARBEN);
    if (!kind && !o.haarFarbe && rnd() < 0.12) haarF = "#c9c9d6";
    const k1 = o.farbe || wahl(KLEID), k2 = anders(KLEID, k1);
    const c = {
      haut, weiblich, autoGesicht: true,
      frisur: { art: weiblich ? wahl(kind ? ["zopf", "lang", "locken", "dutt"] : ["lang", "zopf", "dutt", "locken", "kurz"]) : wahl(kind ? ["kurz", "kurz", "locken"] : ["kurz", "kurz", "locken", "glatze"]), farbe: haarF },
      oberteil: { art: wahl(["tshirt", "tshirt", "jacke", "hoodie"]), farbe: k1, akzent: k2, aermel: "lang" },
      hose: { art: weiblich && rnd() < 0.35 ? "rock" : "lang", farbe: wahl(HOSEN) },
      schuhe: { farbe: wahl(SCHUHE), akzent: k2, sohle: "#f4f2fb" },
      gesicht: { iris: wahl(AUGEN), augGr: kind ? 1.0 : 0.86, backen: kind ? 0.55 : 0.35, sommersprossen: rnd() < 0.15 },
      masse: kind
        ? { KR: 0.28, OB: 0.22, UB: 0.21, RH: 0.4, BR: 0.19, OA: 0.19, UA: 0.17, beinR: 0.07, armR: 0.054, handGr: 0.92 }
        : { KR: 0.26, OB: 0.33, UB: 0.32, RH: 0.56, BR: weiblich ? 0.2 : 0.232, TZ: 0.7, OA: 0.27, UA: 0.25, beinR: weiblich ? 0.08 : 0.088, armR: weiblich ? 0.058 : 0.066, handGr: 1.12, schuhGr: 1.12 },
      finger: o.einfach ? false : true
    };
    if (c.oberteil.art === "tshirt") { c.oberteil.aermel = "kurz"; if (rnd() < 0.6) c.oberteil.print = rnd() < 0.5 ? "stern" : "herz"; }
    if (c.oberteil.art === "hoodie") c.oberteil.kordeln = true;
    if (!kind && !weiblich && rnd() < 0.3) c.bart = ton(haarF, 0.95);
    if (!kind && rnd() < 0.22) c.brille = true;
    switch (typ) {
      case "kind":
        if (!weiblich && rnd() < 0.45) { c.hut = "kappe"; c.hutFarbe = k2; }
        if (rnd() < 0.5) c.hose.art = weiblich && rnd() < 0.5 ? "rock" : "kurz";
        c.hose.farbe = wahl(HOSEN); c.haarband = k2;
        break;
      case "tourist":
        c.oberteil = { art: "tshirt", aermel: "kurz", farbe: wahl(["#18b6c9", "#ff6fb5", "#3d7bff", "#ff8a3d", "#2fd4c4"]), akzent: "#ffe14d", akzent2: "#ffffff", muster: true };
        c.hose = { art: weiblich && rnd() < 0.4 ? "rock" : "kurz", farbe: wahl(["#f2f2f2", "#9fe3ff", "#ffe08a", "#5a6b8c", "#2fa3a0"]) };
        c.hut = "sonnenhut"; c.hutFarbe = "#ffe7a0"; c.hutBand = wahl(["#ff5d73", "#18b6c9", "#8f5cff"]);
        c.kamera = true; c.kameraGurt = k2; if (rnd() < 0.6) c.brille = "sonne";
        break;
      case "einkaeufer":
        c.tueten = [wahl(["#ff5d73", "#ffc531", "#18b6c9", "#8f5cff"]), wahl(["#3ccf91", "#ff8a3d", "#ff6fb5", "#3d7bff"])];
        if (rnd() < 0.5) c.oberteil = { art: "jacke", farbe: k1, akzent: k2, aermel: "lang", innen: anders(KLEID, k1) };
        break;
      case "koch":
        c.oberteil = { art: "kochjacke", farbe: "#ffffff", hell: "#f4f6ff", dunkel: "#e3e7f5", akzent: "#ff4f4f", aermel: "lang" };
        c.hose = { art: "lang", farbe: "#2a3350" }; c.hut = "kochmuetze"; c.schuhe = { farbe: "#2b2f45", akzent: "#3d4566", sohle: "#ffffff" };
        if (c.frisur.art === "lang") c.frisur.art = "dutt";
        break;
      case "bauarbeiter":
        c.oberteil = { art: "weste", aermel: "kurz", farbe: wahl(["#3d7bff", "#ffffff", "#18b6c9", "#5a6cff"]), weste: wahl(["#ff7a1a", "#ff8f1f", "#d8ff3a"]), akzent: "#ffffff" };
        c.hose = { art: "lang", farbe: wahl(["#2f5596", "#3a4d8f", "#4d74b8"]), umschlag: true };
        c.hut = "helm"; c.hutFarbe = wahl(["#ffc531", "#ff9d1f", "#ffffff"]);
        c.schuhe = { farbe: "#3a3f55", akzent: "#ffc531", sohle: "#ffcf6b" }; c.stiefel = true;
        if (c.frisur.art === "lang") c.frisur.art = "zopf";
        break;
      case "jogger":
        c.oberteil = { art: rnd() < 0.5 ? "tanktop" : "tshirt", aermel: "kurz", farbe: wahl(["#ff4fa3", "#7be05a", "#18b6c9", "#ff8a3d", "#5a6cff", "#ffd84a"]), akzent: k2 };
        if (c.oberteil.art === "tanktop") c.oberteil.aermel = "ohne";
        c.hose = { art: "kurz", farbe: wahl(["#1e2a4a", "#2b2f45", "#3d7bff", "#8f5cff"]) };
        c.hut = "stirnband"; c.hutFarbe = k2; c.armband = true;
        c.schuhe = { farbe: wahl(["#ff4fa3", "#7be05a", "#2fd4c4", "#ffd84a", "#ff8a3d"]), akzent: "#ffffff", sohle: "#ffffff" };
        c.rennt = true; c.gesicht.ausdruck = "laecheln";
        if (c.frisur.art === "lang" || c.frisur.art === "dutt") c.frisur.art = "zopf";
        break;
      default: break; // erwachsener: wie oben gewürfelt
    }
    // Mehr Abwechslung: Looks je Typ (Sommerkleid, Kappe + Shorts, Oma mit Sonnenschirm, Opa mit Strohhut, Eis-Kind, Rucksack-Tourist …)
    const PASTELL = ["#ffb3d1", "#9fe3ff", "#ffe08a", "#c7b3ff", "#a8f0c8", "#ffc6a0"];
    let look = o.look || null;
    if (!look) {
      if (typ === "erwachsener") look = wahl(weiblich ? ["sommerkleid", "oma", "kappe", "laessig", "sommerkleid"] : ["kappe", "opa", "strohhut", "laessig"]);
      else if (typ === "kind") look = wahl(weiblich ? ["eis", "kleidchen", "laessig"] : ["eis", "kappe", "laessig"]);
      else if (typ === "tourist") look = wahl(["sonnenhut", "rucksack"]);
      else look = typ;
    }
    if (look === "sommerkleid" || look === "kleidchen") {
      const f = wahl(["#ff6fb5", "#ffb3d1", "#2fd4c4", "#ffd84a", "#9fe3ff", "#c7b3ff", "#ff8a3d"]);
      c.oberteil = { art: "tshirt", aermel: "kurz", farbe: f, akzent: "#ffffff", akzent2: anders(PASTELL, f), muster: rnd() < 0.6 };
      c.hose = { art: "rock", farbe: f }; c.weiblich = true;
      if (look === "sommerkleid" && rnd() < 0.6) { c.hut = "sonnenhut"; c.hutFarbe = "#fff0b8"; c.hutBand = anders(KLEID, f); }
      if (c.frisur.art === "kurz" || c.frisur.art === "glatze") c.frisur.art = "lang";
      c.schuhe = { farbe: wahl(["#ffffff", "#ffd84a", "#ff6fb5"]), akzent: "#ffffff", sohle: "#fff4dc" };
    } else if (look === "kappe") {
      c.hut = "kappe"; c.hutFarbe = wahl(["#ff5d73", "#3d7bff", "#ffc531", "#18b6c9", "#7be05a"]); c.hutFarbe2 = "#ffffff";
      c.hose = { art: "kurz", farbe: wahl(["#f2f2f2", "#9fe3ff", "#2fa3a0", "#5a6b8c", "#ffe08a"]) };
      if (c.oberteil.art !== "tshirt") c.oberteil = { art: "tshirt", aermel: "kurz", farbe: k1, akzent: k2 };
      if (c.frisur.art === "dutt") c.frisur.art = "zopf";
    } else if (look === "oma" || look === "opa") {
      c.frisur = { art: look === "oma" ? "dutt" : wahl(["kurz", "glatze"]), farbe: wahl(["#d9d9e3", "#c9c9d6", "#eeeef4"]) };
      c.brille = rnd() < 0.7 ? true : c.brille; c.brilleFarbe = wahl(["#8f5cff", "#ff5d73", "#2b2550"]);
      if (look === "oma") {
        c.oberteil = { art: "jacke", aermel: "lang", farbe: wahl(["#c7b3ff", "#ffb3d1", "#9fe3ff", "#a8f0c8"]), akzent: "#ffffff", innen: "#ffffff" };
        c.hose = { art: "rock", farbe: wahl(["#8f5cff", "#3d7bff", "#ff6fb5", "#2fa3a0"]) };
        c.schirm = wahl(["#ff6fb5", "#8f5cff", "#18b6c9", "#ffc531"]); c.bart = null;
      } else {
        c.oberteil = { art: "tshirt", aermel: "kurz", farbe: wahl(["#ffffff", "#9fe3ff", "#ffe08a"]), akzent: k2, akzent2: "#ffffff", muster: rnd() < 0.5 };
        c.hose = { art: "lang", farbe: wahl(["#efe4cc", "#d8dce8", "#5a6b8c"]) };
        c.hut = "sonnenhut"; c.hutFarbe = "#ffe7a0"; c.hutBand = wahl(["#3d7bff", "#ff5d73", "#2fa3a0"]);
      }
      c.schuhe = { farbe: wahl(["#ffffff", "#f3e7cf", "#c7b3ff"]), akzent: "#e3cfa6", sohle: "#ffffff" };
    } else if (look === "strohhut") {
      c.hut = "sonnenhut"; c.hutFarbe = "#ffe7a0"; c.hutBand = wahl(["#ff5d73", "#18b6c9", "#2b2550"]);
      c.hose = { art: "kurz", farbe: wahl(["#f2f2f2", "#ffe08a", "#2fa3a0", "#9fe3ff"]) };
      c.oberteil = { art: "tshirt", aermel: "kurz", farbe: k1, akzent: k2, akzent2: "#ffffff", muster: rnd() < 0.7 };
    } else if (look === "eis") {
      c.eis = wahl(["#ff9ec7", "#a8f0c8", "#ffe08a", "#c7b3ff", "#ffb07a"]);
      c.hose.art = weiblich ? (rnd() < 0.5 ? "rock" : "kurz") : "kurz"; c.gesicht.ausdruck = "laecheln";
      if (rnd() < 0.5) { c.hut = "kappe"; c.hutFarbe = k2; }
    } else if (look === "rucksack") {
      c.hut = "kappe"; c.hutFarbe = wahl(["#ffc531", "#ff5d73", "#18b6c9"]); c.hutFarbe2 = "#ffffff";
      c.rucksack = wahl(["#ff8a3d", "#3d7bff", "#7be05a", "#ff5d73", "#8f5cff"]);
    }
    c.look = look;
    if (c.hut && c.hut !== "stirnband" && (c.frisur.art === "dutt")) c.frisur.art = "lang";
    // Ultra: weichere Gesichtsdetails und sparsame Geometrie (≤ 6k Dreiecke), sonst wie bisher
    if (o.ultra) { c.ultra = true; c.sparsam = true; }
    return c;
  }

  function person(opts) {
    const THREE = window.THREE; opts = opts || {};
    const seed = opts.seed != null ? opts.seed : Math.floor(Math.random() * 1e9);
    const rnd = zufall(seed * 7919 + 17);
    const typ = TYPEN.includes(opts.typ) ? opts.typ : TYPEN[Math.floor(rnd() * TYPEN.length)];
    const W = werkzeug(THREE, opts.srgb !== false);
    const ultra = opts.detail === "ultra" || (opts.detail == null && !!(window.LC_EFFEKTE && window.LC_EFFEKTE.aktuelleStufe === "ultra"));
    const c = personKonfig(typ, rnd, Object.assign({}, opts, { ultra }));
    const F = figur(THREE, W, c, rnd);
    const root = F.root; root.name = "Person:" + typ; root.typ = typ; root.weiblich = c.weiblich;
    root.userData.look = c.look; root.userData.detail = ultra ? "ultra" : "normal";
    root.update = (dt, zustand) => F.update(dt, zustand);
    root.dispose = () => W.entsorgen(root);
    F.P.stehen(rnd() * 5); F.maleGesicht();
    root.anim.t = rnd() * 5;
    return root;
  }

  // ======================================================================
  // Sandmonster
  // ======================================================================
  const SAND = { hell: "#ffcf6b", mitte: "#f5b942", schatten: "#e09a2b", glanz: "#ffe7a3", auge: "#2b2550", koerperOben: "#ffc54f", koerperMitte: "#f3a72e", koerperUnten: "#e0891c", glut: "#ff9a1a", rand: "#ffb257" };
  // Spinatmonster: frisches Blattgrün (hell und saftig, kein Oliv/Braun)
  const SPINAT = { hell: "#8ff07a", mitte: "#4fd365", schatten: "#2fae52", glanz: "#d4ffb8", auge: "#2b2550", koerperOben: "#7ff06a", koerperMitte: "#3fcf5c", koerperUnten: "#22b357", glut: "#5cff7a", rand: "#c8ff8a" };

  // Ultra-Texturen der Monster (einmal gemalt, wiederholbar): weiche Sandkörnung mit Glitzerkörnchen
  function sandLeinwand() {
    const N = 512, cv = leinwand(N, N), g = cv.getContext("2d"), r = zufall(11);
    g.fillStyle = "#fff6e6"; g.fillRect(0, 0, N, N);
    const korn = (x, y, rad, farbe) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad); gr.addColorStop(0, farbe); gr.addColorStop(1, "rgba(255,240,210,0)"); g.fillStyle = gr; g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2); } };
    for (let i = 0; i < 2200; i++) { const v = 0.8 + r() * 0.2; korn(r() * N, r() * N, 1.5 + r() * 3, `rgba(${Math.round(240 * v)},${Math.round(214 * v)},${Math.round(170 * v)},.7)`); }
    for (let i = 0; i < 260; i++) korn(r() * N, r() * N, 1 + r() * 1.6, "rgba(255,255,250,.95)"); // helle Glitzerkörnchen
    return cv;
  }
  // Spinatblatt: weiche Zellflecken und helle, verzweigte Blattadern
  function blattLeinwand() {
    const N = 512, cv = leinwand(N, N), g = cv.getContext("2d"), r = zufall(12);
    g.fillStyle = "#f2fff0"; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 500; i++) { const x = r() * N, y = r() * N, rad = 6 + r() * 14, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, "rgba(200,235,200,.45)"); gr.addColorStop(1, "rgba(200,235,200,0)"); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    g.lineCap = "round"; g.strokeStyle = "rgba(255,255,255,.9)";
    const ast = (x, y, w, l, d) => { if (d > 4 || l < 6) return; const x2 = x + Math.cos(w) * l, y2 = y + Math.sin(w) * l; g.lineWidth = Math.max(0.8, 4 - d); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x2) / 2 + (r() - 0.5) * 8, (y + y2) / 2 + (r() - 0.5) * 8, x2, y2); g.stroke();
      ast(x2, y2, w + 0.5 + r() * 0.3, l * 0.6, d + 1); ast(x2, y2, w - 0.5 - r() * 0.3, l * 0.6, d + 1); };
    for (let i = 0; i < 5; i++) ast(r() * N, N + 10, -Math.PI / 2 + (r() - 0.5) * 0.4, 90 + r() * 50, 0);
    return cv;
  }
  // Kulleraugen-Iris: Verlauf, dunkler Rand, große Pupille, Glanzpunkte und ein kleines Sternchen
  function irisLeinwand(farbe) {
    const N = 256, cv = leinwand(N, N), g = cv.getContext("2d"), c = N / 2;
    const gi = g.createRadialGradient(c, c + 34, 8, c, c, c); gi.addColorStop(0, ton(farbe, 2.1)); gi.addColorStop(0.5, ton(farbe, 1.35)); gi.addColorStop(1, ton(farbe, 0.7));
    g.fillStyle = gi; g.beginPath(); g.arc(c, c, c - 2, 0, TAU); g.fill();
    g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 2;
    for (let k = 0; k < 30; k++) { const w = k / 30 * TAU; g.beginPath(); g.moveTo(c + Math.cos(w) * 62, c + Math.sin(w) * 62); g.lineTo(c + Math.cos(w) * 104, c + Math.sin(w) * 104); g.stroke(); }
    g.strokeStyle = ton(farbe, 0.5); g.lineWidth = 7; g.beginPath(); g.arc(c, c, c - 5, 0, TAU); g.stroke();
    g.fillStyle = "#1a1030"; g.beginPath(); g.arc(c, c + 2, 54, 0, TAU); g.fill(); // große, runde Pupille
    const gp = g.createRadialGradient(c, c + 30, 4, c, c + 30, 40); gp.addColorStop(0, "rgba(140,110,220,.55)"); gp.addColorStop(1, "rgba(140,110,220,0)"); g.fillStyle = gp; g.beginPath(); g.arc(c, c + 2, 54, 0, TAU); g.fill();
    g.fillStyle = "#ffffff";
    const stern = (x, y, r) => { g.beginPath(); for (let i = 0; i < 8; i++) { const w = i / 8 * TAU, rr = i % 2 ? r * 0.32 : r; g.lineTo(x + Math.cos(w) * rr, y + Math.sin(w) * rr); } g.closePath(); g.fill(); };
    stern(c + 36, c - 36, 15); g.beginPath(); g.arc(c - 20, c + 46, 5, 0, TAU); g.fill();
    return cv;
  }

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
    const spinat = opts.art === "spinat", F = spinat ? SPINAT : SAND;
    const root = new THREE.Group(); root.name = spinat ? "Spinatmonster" : "Sandmonster";
    // Ultra: feinere Sandkörnung bzw. Blattstruktur, glattere Formen, Kulleraugen mit gemalter Iris und Glitzerlichtern
    const ULTRA = opts.detail === "ultra" || (opts.detail == null && !!(window.LC_EFFEKTE && window.LC_EFFEKTE.aktuelleStufe === "ultra"));
    root.userData.detail = ULTRA ? "ultra" : "normal";

    // Sand-Körnung als Textur
    let kcv;
    if (ULTRA) kcv = spinat ? blattLeinwand() : sandLeinwand();
    else {
      kcv = leinwand(256, 256); const kg = kcv.getContext("2d");
      kg.fillStyle = "#ffffff"; kg.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2600; i++) { const v = 0.82 + Math.random() * 0.18; kg.fillStyle = `rgba(${Math.round(255 * v)},${Math.round(236 * v)},${Math.round(200 * v)},.55)`; kg.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5); }
    }
    const kTex = W.tex(kcv); kTex.wrapS = kTex.wrapT = THREE.RepeatWrapping; kTex.repeat.set(2, 2); if (ULTRA) kTex.anisotropy = 4;

    const R = 0.5;
    // sandig-weiche Oberfläche: Körnung als Farbe und Relief, warmer Schimmer an den Rändern (wie Licht, das durch Sand scheint)
    const BS = ULTRA ? 0.012 : 0.022, UE = ULTRA ? { envMapIntensity: spinat ? 0.6 : 0.4 } : {};
    const mKoerper = mitRand(std("#ffffff", Object.assign({ map: kTex, bumpMap: kTex, bumpScale: BS, vertexColors: true, roughness: ULTRA && spinat ? 0.62 : 0.92, emissive: W.farbe(F.glut), emissiveIntensity: 0.06 }, UE)), W.farbe(F.rand), 0.36);
    const mHand = mitRand(std(F.koerperMitte, Object.assign({ map: kTex, bumpMap: kTex, bumpScale: BS, roughness: ULTRA && spinat ? 0.62 : 0.9, emissive: W.farbe(F.glut), emissiveIntensity: 0.06 }, UE)), W.farbe(F.rand), 0.32);
    const mHuegel = std("#ffffff", { map: kTex, vertexColors: true, roughness: 1 });

    const sprung = new THREE.Group(); root.add(sprung);        // für Auftauchen/Hüpfen
    const koerper = new THREE.Group(); koerper.position.y = R * 0.92; sprung.add(koerper); // Mittelpunkt, für Quetschen/Wackeln

    // Körper mit Farbverlauf (oben hell, unten sattes Sandorange) und leichten Beulen
    const kGeo = merk(new THREE.SphereGeometry(R, ULTRA ? 64 : 40, ULTRA ? 48 : 30));
    {
      const p = kGeo.attributes.position, c = new Float32Array(p.count * 3);
      const ch = W.farbe(F.koerperOben), cm = W.farbe(F.koerperMitte), cs = W.farbe(F.koerperUnten), tmp = new THREE.Color();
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
    if (!spinat) [[-0.2, 0.39, 0.0, 0.15], [0.02, 0.45, -0.03, 0.17], [0.23, 0.38, 0.0, 0.14]].forEach(([x, y, z, r]) => koerper.add(mesh(kugel(r, 16, 12), mHand, x, y, z)));
    else {
      // Spinatblätter: oben ein lustiger Blätterschopf, rundherum eine Blätterkrause
      const mBlatt = std(F.hell, { roughness: 0.55, side: THREE.DoubleSide, emissive: W.farbe(F.glut), emissiveIntensity: 0.05 });
      const mAder = std(F.glanz, { roughness: 0.6 });
      const bGeo = merk(new THREE.SphereGeometry(1, 14, 10)), aGeo = merk(new THREE.CylinderGeometry(0.006, 0.01, 1, 5));
      const blatt = (laenge, breite, x, y, z, rx, ry, rz, mat) => {
        const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(rx, ry, rz, "YXZ"); koerper.add(g);
        const b = mesh(bGeo, mat || mBlatt, 0, laenge * 0.5, 0); b.scale.set(breite, laenge * 0.5, breite * 0.22); g.add(b);
        const a = mesh(aGeo, mAder, 0, laenge * 0.48, breite * 0.2); a.scale.set(1, laenge * 0.9, 1); g.add(a);
        return g;
      };
      const schopf = [];
      [[-0.5, 0.15, 0.2], [-0.18, 0.21, 0.05], [0.12, 0.23, -0.05], [0.45, 0.17, 0.15], [0, 0.18, -0.35]].forEach(([w, l, z], i) =>
        schopf.push(blatt(l, 0.075, w * 0.3, 0.4, z * 0.3, -0.15 + z, 0, -w * 1.5, i % 2 ? null : mHand)));
      root.blattSchopf = schopf;
      for (let i = 0; i < 10; i++) { const w = i / 10 * TAU + 0.3; if (Math.cos(w) > 0.55) continue; // vorne (Gesicht) frei lassen
        const x = Math.sin(w) * R * 0.86, z = Math.cos(w) * R * 0.86;
        blatt(0.17, 0.07, x, -0.08 + (i % 2) * 0.12, z, 1.1, w, 0, i % 2 ? mHand : null); }
    }
    // Füßchen
    [-1, 1].forEach(s => { const f = mesh(kugel(0.11, 14, 10), mHand, s * 0.2, -R * 0.84, 0.2); f.scale.set(1.1, 0.6, 1.2); koerper.add(f); });

    // Riesige Kulleraugen (3D)
    // glänzende Augen mit Klarlack: spiegeln den Abendhimmel
    const glasAuge = hex => merk(new THREE.MeshPhysicalMaterial({ color: W.farbe(hex), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2 }));
    const mWeiss = glasAuge("#ffffff"), mIris = glasAuge("#5a3a8a"), mGlanz = merk(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const augen = []; let irisTex = null;
    [-1, 1].forEach(s => {
      const a = new THREE.Group(); a.position.set(s * 0.2, 0.13, R * 0.78); a.rotation.y = s * 0.3; koerper.add(a);
      const ap = new THREE.Group(); a.add(ap); // Blinzel-Skala
      const ball = mesh(kugel(0.19, 26, 20), mWeiss); ball.scale.set(1, 1.1, 0.85); ap.add(ball);
      const iris = new THREE.Group(); iris.position.z = 0.135; ap.add(iris);
      const ir = mesh(kugel(0.1, 20, 14), mIris); ir.scale.set(1, 1.08, 0.4); iris.add(ir);
      const pu = mesh(kugel(0.055, 14, 10), merk(new THREE.MeshBasicMaterial({ color: 0x120d22 })), 0, 0, 0.022); pu.scale.set(1, 1.08, 0.4); iris.add(pu);
      if (ULTRA) { // gemalte Iris mit Verlauf, Funkeln und Sternchen-Glanz auf einer Scheibe vor der Iris
        if (!irisTex) irisTex = W.tex(irisLeinwand("#7a4fc0"));
        ball.geometry = kugel(0.19, 40, 30);
        const sch = mesh(merk(new THREE.CircleGeometry(0.104, 48)), merk(new THREE.MeshPhysicalMaterial({ map: irisTex, transparent: true, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2 })), 0, 0, 0.046);
        sch.scale.y = 1.08; iris.add(sch); pu.visible = false;
      }
      const g1 = mesh(ULTRA ? kugel(0.034, 20, 14) : kugel(0.034, 8, 6), mGlanz, -0.035, 0.045, 0.04); iris.add(g1);
      const g2 = mesh(ULTRA ? kugel(0.015, 14, 10) : kugel(0.015, 6, 4), mGlanz, 0.04, -0.04, 0.04); iris.add(g2);
      if (ULTRA) { g1.scale.z = 0.5; g2.scale.z = 0.5; }
      // freches Lid (halb zu) – nur verzaubert, nur links
      const lid = mesh(merk(new THREE.SphereGeometry(0.198, 20, 10, 0, TAU, 0, Math.PI / 2)), mHand); lid.scale.set(1.0, 1.1, 0.9); lid.rotation.x = 0.5; lid.rotation.z = s * -0.3; ap.add(lid);
      lid.visible = false;
      // hochgezogene Augenbraue
      const braue = mesh(kugel(1, 12, 8), std(F.schatten, { roughness: 0.8 }), 0.01, 0.235, 0.11); braue.scale.set(0.11, 0.03, 0.04); braue.rotation.z = -s * 0.28; braue.visible = false; a.add(braue);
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
    const M_S = Math.random() * 5;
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
          farbe: [F.hell, F.mitte, F.glanz][i % 3], groesse: 0.05 + Math.random() * 0.06, leben: 0.7 + Math.random() * 0.5, schwerkraft: 7, typ: 0 });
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
      sitzen(t) {
        // atmen, leicht wippen, umschauen – und ab und zu fröhlich winken
        ruhe(); wob(t, 3.2, 0.025);
        sprung.position.y += Math.abs(Math.sin(t * 2.2)) * 0.022;
        koerper.rotation.y = Math.sin(t * 0.45 + M_S) * 0.18; koerper.rotation.z = Math.sin(t * 0.9 + M_S) * 0.035;
        handL.rotation.z = Math.sin(t * 4) * 0.15; handR.rotation.z = -Math.sin(t * 4 + 1) * 0.15;
        const u = (t + M_S * 3) % 8.5;
        if (u > 4 && u < 6.2) {
          const e = glatt((u - 4) / 0.3) * (1 - glatt((u - 5.9) / 0.3));
          handR.rotation.z = mix(handR.rotation.z, 2.0 + Math.sin(u * 14) * 0.35, e); koerper.rotation.z -= 0.08 * e; sprung.position.y += Math.abs(Math.sin(u * 7)) * 0.03 * e;
        }
      },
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
    const MUEB = blender([sprung, koerper, handL, handR]);
    root.anim = { name: opts.verzaubert === false ? "sitzen" : "sitzen", t: 0, tempo: 1 };
    root.spiele = (name, o) => {
      if (!P[name]) name = "sitzen";
      if (root.anim.name !== name || (o && o.neu)) {
        if (name !== "auftauchen" && !(o && o.hart)) MUEB.merke(0.18);
        root.anim = { name, t: (o && o.ab) || 0, tempo: (o && o.tempo) || 1 };
      }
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
      MUEB.anwenden(dt);
      if (root.blattSchopf) root.blattSchopf.forEach((b, i) => { if (b.userData.rz === undefined) b.userData.rz = b.rotation.z; b.rotation.z = b.userData.rz + Math.sin(T * 3.1 + i * 1.7) * 0.12; });
      // bei Bewegung rieselt feiner Sand vom Körper
      if (a.name !== "sitzen" && root.visible && Math.random() < dt * 9) {
        const w = Math.random() * TAU, h = 0.2 + Math.random() * 0.5;
        sand.emit({ x: Math.cos(w) * R * 0.95, y: koerper.position.y + sprung.position.y + h - 0.35, z: Math.sin(w) * R * 0.85, vx: Math.cos(w) * 0.2, vy: -0.1, vz: Math.sin(w) * 0.2,
          farbe: [F.hell, F.mitte, F.glanz][Math.floor(Math.random() * 3)], groesse: 0.025 + Math.random() * 0.025, leben: 0.6 + Math.random() * 0.4, schwerkraft: 4, typ: 0 });
      }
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
      mKoerper.color.setScalar(mix(ziel, 1.0, helligkeit)); mHand.color.copy(W.farbe(F.koerperMitte)).multiplyScalar(mix(0.9, 1.04, helligkeit));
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

  window.LC_MODELLE = { leon, person, monster, partikel, personTypen: TYPEN.slice() };
})();
