/* LeonCity – Fahrzeuge (three.js r128): Hüseyins Lambo, Leons Hoverboard und eine Arcade-Fahrphysik.
 * Eigenständiges Modul, window.LC_FAHRZEUG. Alles prozedural (keine Bilder, keine Logos, keine Markennamen).
 *
 *   const auto  = LC_FAHRZEUG.lambo({ laenge: 4.2 })        -> THREE.Group (Front zeigt nach +z, Räder auf y = 0)
 *       .lenken(winkel) .rollen(strecke) .tueren(0..1) .licht(bool) .boost(0..1) .update(dt) .dispose()
 *   const board = LC_FAHRZEUG.hoverboard({ laenge: 1.15 }) -> THREE.Group (schwebt, leuchtet türkis)
 *       .aufsteigen(figur) .neigen(roll, nick) .boost(0..1) .update(dt) .dispose()
 *   const f = LC_FAHRZEUG.fahrer({ fahrzeug, kollisionTest(x, z) -> bool, boden(x, z) -> y, effekte: fx, scene })
 *       f.update(dt, stickX, stickY, boost)   stickX: -1 links … +1 rechts, stickY: +1 Gas … -1 Bremse/Rückwärts, boost: bool
 *       f.kamera(camera, dt, { abstand, hoehe, fov })   Verfolger-Kamera
 *       f.position (Vector3), f.yaw, f.tempo, f.tempo01, f.boostTank, f.drift, f.setze(x, z, yaw), f.on("crash"|"boost"|"drift", fn), f.dispose()
 * Farben als sRGB, umgerechnet für outputEncoding = sRGBEncoding (opts.srgb = false für lineare Ausgabe).
 */
(function () {
  "use strict";
  const THREE = window.THREE;
  if (!THREE) { console.warn("LC_FAHRZEUG: three.js fehlt"); return; }
  const PI = Math.PI, TAU = PI * 2;
  const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, k) => a + (b - a) * k;

  function werkzeug(srgb) {
    const weg = [];
    const merk = x => { weg.push(x); return x; };
    const farbe = hex => { const c = new THREE.Color(hex); return srgb ? c.convertSRGBToLinear() : c; };
    const std = (hex, o) => merk(new THREE.MeshStandardMaterial(Object.assign({ color: farbe(hex), roughness: 0.6, metalness: 0 }, o || {})));
    const phys = (hex, o) => merk(new THREE.MeshPhysicalMaterial(Object.assign({ color: farbe(hex), roughness: 0.5, metalness: 0 }, o || {})));
    const leucht = (hex, st) => merk(new THREE.MeshStandardMaterial({ color: farbe("#ffffff"), emissive: farbe(hex), emissiveIntensity: st || 2, roughness: 0.3, toneMapped: true }));
    function entsorgen(g) { if (g.parent) g.parent.remove(g); weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) { } }); weg.length = 0; }
    return { merk, farbe, std, phys, leucht, entsorgen };
  }

  // Geometrien gleichen Materials zu einer verschmelzen (weniger Draw Calls). Nur position + normal (+ uv falls überall da).
  function verschmelzen(liste) {
    let n = 0; const teile = liste.map(([g, m]) => { const q = g.index ? g.toNonIndexed() : g.clone(); if (m) q.applyMatrix4(m); n += q.attributes.position.count; return q; });
    const mitUv = teile.every(q => q.attributes.uv);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = mitUv ? new Float32Array(n * 2) : null;
    let o = 0;
    teile.forEach(q => { pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3); if (uv) uv.set(q.attributes.uv.array, o * 2); o += q.attributes.position.count; q.dispose(); });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); if (uv) g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    return g;
  }
  const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy || 1, sz || 1));

  // Seitenprofil (x = längs, y = hoch) -> extrudiert über die Breite, Front zeigt danach nach +z
  function profilKoerper(punkte, breite, bevel) {
    const s = new THREE.Shape(); punkte.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
    const g = new THREE.ExtrudeGeometry(s, { depth: breite, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 3, steps: 1, curveSegments: 6 });
    g.translate(0, 0, -breite / 2); g.rotateY(-PI / 2); g.computeVertexNormals();
    return g;
  }
  function bogen(arr, cx, cy, r, a0, a1, n) { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; arr.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } }

  // Flammen-Material (additiv, flackert) – für Boost
  function flammenMat(W, kern, rand) {
    return W.merk(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uZeit: { value: 0 }, uStaerke: { value: 0 }, uKern: { value: W.farbe(kern) }, uRand: { value: W.farbe(rand) } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
      fragmentShader: [
        "uniform float uZeit; uniform float uStaerke; uniform vec3 uKern; uniform vec3 uRand; varying vec2 vUv;",
        "void main(){ float y = vUv.y; float fl = 0.75 + 0.25*sin(uZeit*40.0 + vUv.x*TAU_F*3.0);",
        "  float a = pow(y, 1.6)*fl*uStaerke; vec3 c = mix(uRand, uKern, pow(y, 3.0));",
        "  gl_FragColor = vec4(c*6.0, a);", "#include <tonemapping_fragment>", "#include <encodings_fragment>", "}"].join("\n").replace("TAU_F", "6.2832")
    }));
  }

  // ======================================================================
  // Hüseyins Lambo (mattschwarz, schwarze Schmiedefelgen, gelbe Bremssättel, Waben-Innenraum)
  // ======================================================================
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // Wertetabelle [[z, wert], …] mit absteigendem z, weich interpoliert
  function tabelle(t, z) {
    if (z >= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) if (z >= t[i][0]) {
      const [z0, v0] = t[i - 1], [z1, v1] = t[i], k = (z - z0) / (z1 - z0), e = k * k * (3 - 2 * k);
      return v0 + (v1 - v0) * (0.5 * k + 0.5 * e);
    }
    return t[t.length - 1][1];
  }
  // Quader zwischen zwei Punkten (Länge entlang a→b, Breite w quer, Dicke h entlang "oben")
  function stab(a, b, w, h, oben) {
    const A = a.isVector3 ? a : V3(a[0], a[1], a[2]), Bp = b.isVector3 ? b : V3(b[0], b[1], b[2]);
    const m = new THREE.Matrix4().lookAt(A, Bp, oben || V3(0, 1, 0)); m.setPosition(A.clone().add(Bp).multiplyScalar(0.5));
    return [new THREE.BoxGeometry(w, h, A.distanceTo(Bp)), m];
  }
  function innenSeite(g) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const x = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = x; } const n = g.attributes.normal.array; for (let i = 0; i < n.length; i++) n[i] = -n[i]; return g; }
  function uvBereich(g, r) { const uv = g.attributes.uv; if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + uv.getY(i) * (r[3] - r[1])); return g; }
  function uvKonst(g, r) { const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = (r[0] + r[2]) / 2; a[i * 2 + 1] = (r[1] + r[3]) / 2; } g.setAttribute("uv", new THREE.BufferAttribute(a, 2)); return g; }
  // Loft aus Querschnitten (gleiche Punktzahl); klasse(i, k) ordnet jedes Viereck einem Teil zu (null = weglassen).
  // Normalen werden über alle Teile gemeinsam berechnet, damit Türen nahtlos im Körper sitzen.
  function loftTeile(schnitte, klasse) {
    const n = schnitte.length, m = schnitte[0].length, pos = new Float32Array(n * m * 3);
    schnitte.forEach((s, i) => s.forEach((p, j) => pos.set(p, (i * m + j) * 3)));
    const alle = [], teile = {};
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < m - 1; k++) {
      const key = klasse(i, k); if (key === null) continue;
      const a = i * m + k, b = (i + 1) * m + k, c = (i + 1) * m + k + 1, d = i * m + k + 1, q = [a, b, d, b, c, d];
      alle.push(...q); (teile[key] = teile[key] || []).push(...q);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(alle); g.computeVertexNormals();
    const out = { alle: g };
    Object.keys(teile).forEach(key => { const t = new THREE.BufferGeometry(); t.setAttribute("position", g.attributes.position); t.setAttribute("normal", g.attributes.normal); t.setIndex(teile[key]); out[key] = t; });
    return out;
  }
  // Fächer-Deckel für Bug/Heck
  function kappe(pkt, vorn) {
    const n = pkt.length, c = [0, 0, 0]; pkt.forEach(p => { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; });
    const arr = [];
    for (let j = 0; j < n; j++) { const p = pkt[j], q = pkt[(j + 1) % n]; arr.push(...c, ...(vorn ? p : q), ...(vorn ? q : p)); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arr), 3)); g.computeVertexNormals();
    return g;
  }
  // Innenraum-/Waben-Atlas: oben Sitzbezug (Anthrazit, gelbe Waben-Naht), Mitte Wabengitter, unten Anthrazit und Tiefschwarz
  const ATLAS = { sitz: [0.02, 0.51, 0.42, 0.99], gitter: [0.01, 0.26, 0.99, 0.49], gitterSchmal: [0.01, 0.26, 0.5, 0.49], innen: [0.05, 0.14, 0.95, 0.24], schwarz: [0.05, 0.01, 0.95, 0.11] };
  function atlasTextur(W, srgb) {
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 512; const c = cv.getContext("2d");
    const hex = (cx, cy, r) => { c.beginPath(); for (let k = 0; k <= 6; k++) { const a = k * PI / 3; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; k ? c.lineTo(x, y) : c.moveTo(x, y); } };
    const wabe = (y0, y1, r, f) => { for (let i = -1, x = 0; x < 512 + r * 2; i++, x = i * r * 1.5) for (let y = y0 - r + (i & 1 ? r * 0.866 : 0); y < y1 + r; y += r * 1.732) f(x, y); };
    // Sitzbezug
    c.fillStyle = "#33353d"; c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 2500; i++) { c.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.08)"; c.fillRect(Math.random() * 512, Math.random() * 256, 2, 2); }
    c.save(); c.beginPath(); c.rect(0, 0, 512, 256); c.clip();
    c.strokeStyle = "rgba(255,194,26,0.85)"; c.lineWidth = 1.6; c.setLineDash([4, 3]);
    wabe(0, 256, 24, (x, y) => { hex(x, y, 20.5); c.stroke(); });
    c.restore(); c.setLineDash([]);
    // Wabengitter (Lufteinlässe, Heck)
    c.fillStyle = "#050506"; c.fillRect(0, 256, 512, 128);
    c.save(); c.beginPath(); c.rect(0, 256, 512, 128); c.clip();
    c.strokeStyle = "#3a3e48"; c.lineWidth = 3;
    wabe(256, 384, 13, (x, y) => { hex(x, y, 12); c.stroke(); });
    c.strokeStyle = "rgba(255,255,255,0.10)"; c.lineWidth = 1.5;
    wabe(256, 384, 13, (x, y) => { c.beginPath(); c.moveTo(x - 12, y); c.lineTo(x - 6, y - 10.4); c.lineTo(x + 6, y - 10.4); c.stroke(); });
    c.restore();
    c.fillStyle = "#32343b"; c.fillRect(0, 384, 512, 64);
    c.fillStyle = "#0b0c0f"; c.fillRect(0, 448, 512, 64);
    const t = W.merk(new THREE.CanvasTexture(cv)); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return t;
  }

  function lambo(opts) {
    opts = opts || {};
    const srgb = opts.srgb !== false, W = werkzeug(srgb);
    const LAENGE = opts.laenge || 4.2, s = LAENGE / 4.44;
    const root = new THREE.Group(); root.name = "Hüseyins Lambo";
    const modell = new THREE.Group(); modell.scale.setScalar(s); root.add(modell);
    const koerper = new THREE.Group(); modell.add(koerper);        // neigt sich in Kurven
    const M = {
      lack: W.phys(opts.farbe || "#1c2130", { roughness: 0.74, metalness: 0.05, reflectivity: 0.3, clearcoat: 0.05, clearcoatRoughness: 0.8, name: "lack-matt" }),
      dunkel: W.std("#0d1119", { roughness: 0.32, metalness: 0.6, name: "schwarz-glanz" }),
      glas: W.phys("#18303f", { roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5, transparent: true, opacity: 0.55, name: "glas" }),
      gold: W.std("#ffc531", { roughness: 0.2, metalness: 1, envMapIntensity: 1.4, name: "gold" }),
      reifen: W.std("#25272e", { roughness: 0.85, name: "reifen" }),
      felgeInnen: W.std("#3b4049", { roughness: 0.45, metalness: 0.5, name: "bremsscheibe" }),
      gelb: W.std("#ffc21a", { roughness: 0.38, metalness: 0.05, name: "bremssattel-gelb" }),
      innen: W.std("#ffffff", { map: atlasTextur(W, srgb), roughness: 0.82, side: THREE.DoubleSide, name: "innenraum-waben" }),
      front: W.leucht("#e6fbff", 7), rueck: W.leucht("#ff2d5e", 5), tuerkis: W.leucht("#1fe0d0", 3)
    };
    M.front.name = "scheinwerfer"; M.rueck.name = "ruecklicht"; M.rueck.color.copy(W.farbe("#3a0610"));
    M.glas.userData.lcFxSkip = true;          // keine Gebäude-Sprossen auf den Autoscheiben
    [M.front, M.rueck, M.tuerkis].forEach(m => { m.userData.lcFxSkip = false; });
    const RV = 1.32, RH = -1.36, RY = 0.33, RR = 0.33, SPUR = 0.9, RA = 0.385;   // Radstand, Radhöhe, Radius, Spur, Radhaus
    const ZT1 = 0.8, ZT2 = -0.36;                                             // Scherentür: Vorder-/Hinterkante
    const HZ = y => -2.24 + 0.1 * klemme(1 - (y - 0.3) / 0.62, 0, 1), HW = -0.16;   // Heckfläche (leicht geneigt)
    const B = THREE.BoxGeometry, box = (w, h, d, x, y, z, rx, ry, rz) => [new B(w, h, d), M4(x, y, z, rx, ry, rz)];

    // --- Karosserie als Loft: Querschnitte von der Nase (z = 2.24) bis zum Heck (z = -2.24) ---
    const T = {
      yb: [[2.24, 0.27], [2.0, 0.22], [-1.95, 0.22], [-2.24, 0.3]],
      wS: [[2.24, 0.72], [2.12, 0.86], [1.9, 0.92], [1.32, 0.95], [0.9, 0.94], [0.3, 0.93], [-0.4, 0.95], [-1.0, 0.98], [-1.36, 0.99], [-2.0, 0.97], [-2.24, 0.9]],
      yS: [[2.24, 0.36], [2.0, 0.5], [1.6, 0.6], [0.9, 0.63], [0.3, 0.64], [-0.4, 0.68], [-1.0, 0.74], [-1.6, 0.79], [-2.24, 0.8]],
      yT: [[2.24, 0.44], [2.1, 0.53], [1.9, 0.63], [1.6, 0.74], [1.32, 0.79], [1.0, 0.81], [0.8, 0.83], [0.3, 0.85], [-0.4, 0.87], [-1.0, 0.92], [-1.4, 0.96], [-1.9, 0.96], [-2.24, 0.92]],
      yC: [[2.24, 0.44], [2.1, 0.5], [1.9, 0.57], [1.6, 0.64], [1.32, 0.69], [1.0, 0.76], [0.85, 0.82], [0.3, 0.85], [-0.4, 0.87], [-1.0, 0.92], [-1.4, 0.94], [-1.9, 0.94], [-2.24, 0.92]],
      wT: [[2.24, 0.6], [2.0, 0.74], [1.6, 0.82], [1.32, 0.84], [0.9, 0.82], [0.3, 0.8], [-0.4, 0.82], [-1.0, 0.86], [-1.4, 0.88], [-2.0, 0.86], [-2.24, 0.8]],
      yR: [[0.9, 0.0], [0.62, 0.98], [0.3, 1.1], [0.05, 1.17], [-0.2, 1.19], [-0.6, 1.17], [-0.95, 1.1], [-1.3, 1.04], [-1.75, 0.975]],
      wR: [[0.9, 0.62], [0.6, 0.56], [0.05, 0.5], [-0.6, 0.5], [-1.0, 0.52], [-1.4, 0.58], [-1.75, 0.66]]
    };
    const radZ = [RV, RH];
    const radD = z => Math.min(Math.abs(z - RV), Math.abs(z - RH));
    function param(z) {
      const d = radD(z), f = Math.max(0, 1 - (d / 0.75) * (d / 0.75));
      let yb = tabelle(T.yb, z); if (d <= RA + 1e-6) yb = Math.max(yb, RY + Math.sqrt(Math.max(0, RA * RA - d * d)));
      const wS = tabelle(T.wS, z) + 0.035 * f;
      const yS = Math.max(tabelle(T.yS, z), d < 0.7 ? RY + RA + 0.05 - 0.6 * d * d : 0);
      const yT = Math.max(tabelle(T.yT, z), yS + 0.035), yC = Math.max(tabelle(T.yC, z), yS + 0.02);
      const wT = Math.min(tabelle(T.wT, z), wS - 0.05);
      const sk = z < 0.85 && z > -0.95 ? Math.sin((0.85 - z) / 1.8 * PI) : 0;   // leichte Einbuchtung an Tür und Lufteinlass
      return { yb, wS, yS, yT, yC, wT, sk };
    }
    function schnitt(z) {
      const q = param(z), y1 = q.yb + Math.min(0.09, (q.yS - q.yb) * 0.35);
      const r = [[q.wS - 0.05, q.yb], [q.wS, y1], [q.wS - 0.03 * q.sk, (y1 + q.yS) / 2], [q.wS + 0.012, q.yS], [q.wS + 0.012, q.yS], [q.wT, q.yT], [q.wT * 0.5, q.yC + (q.yT - q.yC) * 0.25], [0, q.yC]];
      const l = r.slice(0, 7).reverse().map(p => [-p[0], p[1]]);
      const w = klemme((z - 1.55) / 0.69, 0, 1), spitz = 0.16 * w * w;       // Bug läuft in der Draufsicht spitz zu
      const h = klemme((-2.0 - z) / 0.24, 0, 1) * 0.1;                     // Heck unten eingezogen
      return r.concat(l).map(p => [p[0], p[1], z - spitz * (p[0] / 0.9) * (p[0] / 0.9) + h * klemme(1 - (p[1] - 0.3) / 0.62, 0, 1)]);
    }
    const kz = [2.24, 2.2, 2.12, 2.0, 1.85];
    [RV, RH].forEach((zw, n) => {
      const st = [zw + RA + 0.004]; for (let k = 0; k <= 10; k++) st.push(zw + RA * Math.cos(PI * k / 10)); st.push(zw - RA - 0.004);
      kz.push(...st);
      if (n === 0) kz.push(0.8, 0.62, 0.4, 0.15, -0.1, -0.36, -0.6, -0.8);
    });
    kz.push(-1.9, -2.05, -2.16, -2.24);
    const KS = kz.map(schnitt);
    const tuerTeil = (zm, k) => zm < ZT1 && zm > ZT2 ? ([1, 2, 4].includes(k) ? "tuerL" : [9, 11, 12].includes(k) ? "tuerR" : null) : null;
    // (+x ist von innen gesehen links → "tuerL" = Fahrerseite)
    const koerperT = loftTeile(KS, (i, k) => { if (k === 3 || k === 10) return null; return tuerTeil((kz[i] + kz[i + 1]) / 2, k) || "lack"; });
    // Kabine (Glas + Dach + Motorabdeckung)
    const GZ = [0.9, 0.8, 0.62, 0.45, 0.25, 0.05, -0.15, -0.36, -0.55, -0.75, -0.95, -1.15, -1.35, -1.55, -1.75];
    const GS = GZ.map(z => {
      const q = param(z), yB = q.yT - 0.012, wB = q.wT - 0.03, yR = Math.max(yB + 0.004, tabelle(T.yR, z)), wR = Math.min(tabelle(T.wR, z), wB);
      const r = [[wB, yB], [wR, Math.max(yB, yR - 0.035)], [wR * 0.55, Math.max(yB, yR - 0.006)], [0, yR]];
      return r.concat(r.slice(0, 3).reverse().map(p => [-p[0], p[1]])).map(p => [p[0], p[1], z]);
    });
    const kabineT = loftTeile(GS, (i, k) => {
      const zm = (GZ[i] + GZ[i + 1]) / 2;
      if (k === 0 || k === 5) { if (zm < ZT1 && zm > ZT2) return k === 0 ? "tuerL" : "tuerR"; return zm < 0.8 && zm > -0.95 ? "glas" : "lack"; }
      return zm > 0.04 ? "glas" : "lack";
    });
    // Treffer-Tests auf der Außenhaut (zum exakten Platzieren von Lichtern, Einlässen, Lamellen)
    const ray = new THREE.Raycaster(), haut = new THREE.Mesh(koerperT.alle), hautK = new THREE.Mesh(kabineT.alle);
    function treffer(o, r, kab) { ray.set(o, r); const h = ray.intersectObject(kab ? hautK : haut, false)[0]; return h ? { p: h.point, n: h.face.normal.clone() } : null; }
    const oben = (x, z, ab, kab) => { const h = treffer(V3(x, 3, z), V3(0, -1, 0), kab); return h ? { p: h.p.add(h.n.clone().multiplyScalar(ab || 0)), n: h.n } : { p: V3(x, 0.8, z), n: V3(0, 1, 0) }; };
    function projDreieck(A, Bq, C, r, N) {
      const P = (i, j) => { const v = A.clone().add(Bq.clone().sub(A).multiplyScalar(i / N)).add(C.clone().sub(A).multiplyScalar(j / N)); const h = treffer(v, r); return h ? h.p.sub(r.clone().multiplyScalar(0.006)) : null; };
      const pos = [], uv = [], tri = (...ij) => { const q = ij.map(([i, j]) => P(i, j)); if (q.some(p => !p)) return; q.forEach((p, n) => { pos.push(p.x, p.y, p.z); uv.push(ij[n][0] / N, ij[n][1] / N); }); };
      for (let i = 0; i < N; i++) for (let j = 0; i + j < N; j++) {
        tri([i, j], [i + 1, j], [i, j + 1]);
        if (i + j < N - 1) tri([i + 1, j], [i + 1, j + 1], [i, j + 1]);
      }
      if (!pos.length) { pos.push(0, 0, 0, 0, 0, 0, 0, 0, 0); uv.push(0, 0, 0, 0, 0, 0); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals();
      const n0 = V3(g.attributes.normal.getX(0), g.attributes.normal.getY(0), g.attributes.normal.getZ(0));
      if (n0.dot(r) > 0) { const a = g.attributes.position.array, u = g.attributes.uv.array; for (let t = 0; t < a.length; t += 9) for (let c = 0; c < 3; c++) { const x = a[t + 3 + c]; a[t + 3 + c] = a[t + 6 + c]; a[t + 6 + c] = x; } for (let t = 0; t < u.length; t += 6) for (let c = 0; c < 2; c++) { const x = u[t + 2 + c]; u[t + 2 + c] = u[t + 4 + c]; u[t + 4 + c] = x; } g.computeVertexNormals(); }
      return g;
    }

    // --- Lack: Karosserie, Bug-/Heckdeckel, Dach und Motorabdeckung ---
    const lackTeile = [[koerperT.lack, null], [kappe(KS[0], true), null], [kappe(KS[KS.length - 1], false), null], [kabineT.lack, null]];
    const lackM = new THREE.Mesh(W.merk(verschmelzen(lackTeile)), M.lack); lackM.castShadow = true; koerper.add(lackM);
    
    // --- Glanzschwarz: Splitter, Schweller, Heckflügel, Diffusor, Auspuff, Lamellen, Scheinwerfer-Gehäuse ---
    const dunkleTeile = [];
    [-1, 1].forEach(sd => {
      const a = treffer(V3(sd * 2, 0.27, 0.86), V3(-sd, 0, 0)), b = treffer(V3(sd * 2, 0.27, -0.92), V3(-sd, 0, 0));
      if (a && b) dunkleTeile.push(stab(a.p.add(V3(sd * 0.02, 0, 0)), b.p.add(V3(sd * 0.02, 0, 0)), 0.05, 0.03, V3(sd, 0, 0)));   // Schweller-Blatt
    });
    dunkleTeile.push(box(1.7, 0.035, 0.3, 0, 1.075, -1.99, -0.1));                     // Heckflügel (fest)
    [-1, 1].forEach(sd => {
      dunkleTeile.push(box(0.025, 0.15, 0.36, sd * 0.85, 1.06, -2.0));                 // Endplatten
      dunkleTeile.push(stab([sd * 0.42, 0.9, -1.9], [sd * 0.45, 1.07, -1.98], 0.04, 0.1, V3(1, 0, 0)));   // Stützen
    });
    for (let i = 0; i < 5; i++) dunkleTeile.push(box(0.022, 0.11, 0.3, -0.44 + i * 0.22, 0.28, -2.04));   // Diffusor-Finnen
    [-0.13, 0.13].forEach(x => { const g = new THREE.CylinderGeometry(0.075, 0.075, 0.12, 6); g.rotateX(PI / 2); dunkleTeile.push([g, M4(x, 0.52, HZ(0.52) - 0.015)]); });   // Auspuff (sechseckig)
    // Motorabdeckung: Lamellen links und rechts
    for (let i = 0; i < 6; i++) [-1, 1].forEach(sd => {
      const z = -1.02 - i * 0.12, a = oben(sd * 0.08, z, 0.006, true), b = oben(sd * 0.44, z, 0.006, true);
      dunkleTeile.push(stab(a.p, b.p, 0.045, 0.018, a.n));
    });
    // Scheinwerfer: flaches, schräges Gehäuse auf der Kotflügelkante mit Y-Tagfahrlicht
    const licht = [], linsen = [], RUNTER = V3(0, -1, 0);
    const seg = (x1, z1, x2, z2, w, liste) => { const a = oben(x1, z1, 0.012), b = oben(x2, z2, 0.012); (liste || licht).push(stab(a.p, b.p, w, 0.006, a.n.clone().add(b.n).normalize())); };
    [-1, 1].forEach(sd => {
      const I = [0.4, 2.12], O = [0.84, 1.9], H = [0, -0.085];     // innen-vorn, außen-vorn, Tiefe nach hinten
      const P = (k, q) => [sd * (I[0] + (O[0] - I[0]) * k + H[0] * q), I[1] + (O[1] - I[1]) * k + H[1] * q];
      const v3 = ([x, z]) => V3(x, 3, z);
      linsen.push([projDreieck(v3(P(0, 0)), v3(P(1, 0)), v3(P(0, 1)), RUNTER, 3), null], [projDreieck(v3(P(1, 1)), v3(P(0, 1)), v3(P(1, 0)), RUNTER, 3), null]);
      for (let k = 0; k < 3; k++) seg(...P(0.04 + k * 0.31, 0.82), ...P(0.04 + (k + 1) * 0.31, 0.82), 0.014);   // obere Leiste
      seg(...P(0.5, 0.45), ...P(0.86, 0.45), 0.016);                                                         // Y-Stiel
      seg(...P(0.5, 0.45), ...P(0.28, 0.12), 0.016); seg(...P(0.5, 0.45), ...P(0.28, 0.78), 0.016);           // Y-Arme
    });
    // Rücklicht: schmale Leiste mit Y-Enden
    dunkleTeile.push(box(1.78, 0.07, 0.03, 0, 0.855, HZ(0.855) - 0.004, HW));
    const heck = [];
    [-1, 1].forEach(sd => {
      heck.push(box(0.54, 0.026, 0.02, sd * 0.59, 0.855, HZ(0.855) - 0.016, HW));
      heck.push(stab([sd * 0.7, 0.855, HZ(0.855) - 0.018], [sd * 0.87, 0.82, HZ(0.82) - 0.018], 0.02, 0.02, V3(0, 0, 1)));
      heck.push(stab([sd * 0.7, 0.855, HZ(0.855) - 0.018], [sd * 0.87, 0.89, HZ(0.89) - 0.018], 0.02, 0.02, V3(0, 0, 1)));
    });
    heck.push(box(0.64, 0.012, 0.02, 0, 0.855, HZ(0.855) - 0.016, HW));
    const glasM = new THREE.Mesh(W.merk(verschmelzen([[kabineT.glas, null]].concat(linsen))), M.glas); koerper.add(glasM);
    const dunkelM = new THREE.Mesh(W.merk(verschmelzen(dunkleTeile)), M.dunkel); dunkelM.castShadow = true; koerper.add(dunkelM);
    const frontL = new THREE.Mesh(W.merk(verschmelzen(licht)), M.front); koerper.add(frontL);
    const heckL = new THREE.Mesh(W.merk(verschmelzen(heck)), M.rueck); koerper.add(heckL);

    // --- Waben-Atlas: Lufteinlässe, Heckgitter, Innenraum, Sitze, Radhäuser ---
    const innen = [];
    const ins = (g, m, r) => { uvBereich(g, r || ATLAS.innen); innen.push([g, m || null]); };
    [-1, 1].forEach(sd => {
      ins(projDreieck(V3(sd * 0.28, 0.285, 3), V3(sd * 0.72, 0.285, 3), V3(sd * 0.76, 0.425, 3), V3(0, 0, -1), 5), null, ATLAS.gitterSchmal);       // Front-Einlässe
      ins(projDreieck(V3(sd * 2, 0.58, -0.4), V3(sd * 2, 0.73, -0.93), V3(sd * 2, 0.37, -0.93), V3(-sd, 0, 0), 5), null, ATLAS.gitterSchmal);   // Seiten-Einlass
    });
    ins(projDreieck(V3(-0.24, 0.285, 3), V3(0.24, 0.285, 3), V3(-0.24, 0.39, 3), V3(0, 0, -1), 2), null, ATLAS.gitterSchmal);
    ins(projDreieck(V3(0.24, 0.39, 3), V3(-0.24, 0.39, 3), V3(0.24, 0.285, 3), V3(0, 0, -1), 2), null, ATLAS.gitterSchmal);
    ins(new B(1.4, 0.02, 4.1), M4(0, 0.2, 0), ATLAS.schwarz);                         // Unterboden
    ins(new B(1.2, 0.03, 0.2), M4(0, 0.215, 2.13), ATLAS.schwarz);                     // Front-Splitter (Carbon matt)
    ins(new B(1.3, 0.025, 0.32), M4(0, 0.215, -2.1), ATLAS.schwarz);                   // Diffusor-Platte
    { const g = new THREE.PlaneGeometry(1.56, 0.44); g.rotateY(PI); ins(g, M4(0, 0.54, HZ(0.54) - 0.007, HW), ATLAS.gitter); }          // Heckgitter
    [-0.13, 0.13].forEach(x => { const g = new THREE.CircleGeometry(0.052, 6); g.rotateY(PI); ins(g, M4(x, 0.52, HZ(0.52) - 0.077), ATLAS.schwarz); });
    // Radhäuser
    radZ.forEach(zw => [-1, 1].forEach(sd => { const g = new THREE.CylinderGeometry(RA - 0.006, RA - 0.006, 0.52, 14, 1, true, 0, PI); g.rotateZ(PI / 2); ins(g, M4(sd * 0.76, RY, zw), ATLAS.schwarz); }));
    // Innenraum
    ins(new B(1.84, 0.04, 1.8), M4(0, 0.3, -0.08));
    [-1, 1].forEach(sd => ins(new B(0.16, 0.12, 1.2), M4(sd * 0.85, 0.36, 0.22)));          // Schweller innen
    ins(new B(1.6, 0.45, 0.06), M4(0, 0.52, 0.84));
    ins(new B(1.56, 0.13, 0.34), M4(0, 0.77, 0.66, 0.08));
    ins(new B(0.42, 0.06, 0.16), M4(0.36, 0.85, 0.6, 0.1));
    ins(new B(0.22, 0.26, 0.95), M4(0, 0.44, 0.15));
    ins(new B(1.6, 0.68, 0.05), M4(0, 0.62, -0.95));
    [-1, 1].forEach(sd => ins(new B(0.04, 0.55, 0.6), M4(sd * 0.84, 0.58, -0.66)));
    // Lenkrad
    const lenkM = M4(0.36, 0.78, 0.42, 0.35, PI, 0);
    { const g = new THREE.TorusGeometry(0.135, 0.022, 6, 18); ins(g, lenkM); }
    ins(new B(0.07, 0.07, 0.04), lenkM);
    [0, 2.1, -2.1].forEach(a => ins(new B(0.02, 0.12, 0.015), lenkM.clone().multiply(M4(Math.sin(a) * 0.065, -Math.cos(a) * 0.065, 0, 0, 0, a))));
    ins(new B(0.05, 0.2, 0.05), M4(0.36, 0.73, 0.55, 0.35 + PI / 2));
    // Sportsitze mit gelber Wabensteppung, goldenes "H" auf der Kopfstütze
    const gelb = [], gold = [];
    [-1, 1].forEach(sd => {
      const x = sd * 0.36;
      ins(new B(0.44, 0.1, 0.5), M4(x, 0.36, 0.02), ATLAS.sitz);
      [-1, 1].forEach(q => ins(new B(0.06, 0.09, 0.48), M4(x + q * 0.22, 0.41, 0.02), ATLAS.sitz));
      const lehne = M4(x, 0.68, -0.27, -0.26);
      const L = (lx, ly, lz) => lehne.clone().multiply(M4(lx, ly, lz));
      ins(new B(0.44, 0.58, 0.12), lehne, ATLAS.sitz);
      [-1, 1].forEach(q => ins(new B(0.07, 0.5, 0.16), L(q * 0.215, -0.02, 0.03), ATLAS.sitz));
      ins(new B(0.28, 0.19, 0.11), L(0, 0.38, 0), ATLAS.sitz);
      [-1, 1].forEach(q => { gelb.push([new B(0.008, 0.5, 0.004), L(q * 0.15, -0.04, 0.062)]); gelb.push([new B(0.008, 0.004, 0.46), M4(x + q * 0.15, 0.412, 0.02)]); });
      gelb.push([new B(0.3, 0.006, 0.004), L(0, 0.29, 0.062)]);
      gold.push([new B(0.014, 0.075, 0.006), L(-0.026, 0.38, 0.058)], [new B(0.014, 0.075, 0.006), L(0.026, 0.38, 0.058)], [new B(0.052, 0.014, 0.006), L(0, 0.38, 0.058)]);
    });
    gelb.push([new B(0.012, 0.006, 0.9), M4(0.1, 0.574, 0.15)], [new B(0.012, 0.006, 0.9), M4(-0.1, 0.574, 0.15)]);
    gelb.push([new B(0.02, 0.03, 0.012), lenkM.clone().multiply(M4(0, 0.135, 0))]);
    const innenM = new THREE.Mesh(W.merk(verschmelzen(innen)), M.innen); koerper.add(innenM);
    const gelbM = new THREE.Mesh(W.merk(verschmelzen(gelb)), M.gelb); koerper.add(gelbM);
    const goldM = new THREE.Mesh(W.merk(verschmelzen(gold)), M.gold); koerper.add(goldM);

    // --- Scherentüren: Türblatt (Außenhaut + Fenster + Innenverkleidung + Spiegel) dreht um das vordere Scharnier nach oben ---
    const tueren = [-1, 1].map(sd => {
      const key = sd > 0 ? "tuerL" : "tuerR";
      const piv = new THREE.Group(); piv.position.set(sd * 0.86, 0.62, ZT1); koerper.add(piv);
      const t = new THREE.Group(); t.position.set(-sd * 0.86, -0.62, -ZT1); piv.add(t);
      const sp = V3(sd * 0.97, 0.94, 0.64);
      const aussen = new THREE.Mesh(W.merk(verschmelzen([[koerperT[key], null], [new B(0.2, 0.1, 0.13), M4(sp.x, sp.y, sp.z, 0, sd * -0.12, 0)]])), M.lack); aussen.castShadow = true; t.add(aussen);
      t.add(new THREE.Mesh(W.merk(verschmelzen([[kabineT[key], null]])), M.glas));
      const iv = koerperT[key].toNonIndexed(); uvKonst(iv, ATLAS.innen); iv.applyMatrix4(new THREE.Matrix4().makeScale(0.965, 1, 1));
      t.add(new THREE.Mesh(W.merk(verschmelzen([[iv, null]])), M.innen));
      t.add(new THREE.Mesh(W.merk(verschmelzen([stab([sd * 0.8, 0.86, 0.68], [sp.x - sd * 0.06, sp.y - 0.02, sp.z + 0.01], 0.035, 0.03), [new B(0.17, 0.075, 0.01), M4(sp.x, sp.y, sp.z - 0.068, 0, sd * -0.12, 0)]])), M.dunkel));
      return piv;
    });
    [koerperT, kabineT].forEach(o => Object.keys(o).forEach(k => { if (k !== "alle") o[k].dispose(); }));
    koerperT.alle.dispose(); kabineT.alle.dispose();
    // --- Unterboden-Leuchten (türkis, beim Boost) ---
    const unterLicht = new THREE.Mesh(W.merk(new B(1.5, 0.02, 3.2)), M.tuerkis); unterLicht.position.y = 0.16; unterLicht.visible = false; koerper.add(unterLicht);
    // --- Räder: schwarze Y-Speichen-Schmiedefelge, Bremsscheibe, gelber Sattel ---
    const reifenG = (() => { const a = new THREE.CylinderGeometry(RR, RR, 0.3, 26, 1, true); a.rotateZ(PI / 2); const b = new THREE.TorusGeometry(RR - 0.02, 0.045, 8, 26); b.rotateY(PI / 2); const g = verschmelzen([[a, M4(0, 0, 0)], [b, M4(0.12, 0, 0)], [b, M4(-0.12, 0, 0)]]); a.dispose(); b.dispose(); return W.merk(g); })();
    function felgeGeo(sd) {
      const t = [], x = sd * 0.135, ax = V3(1, 0, 0);
      { const g = new THREE.TorusGeometry(0.245, 0.017, 6, 28); g.rotateY(PI / 2); t.push([g, M4(x + sd * 0.005, 0, 0)]); }
      { const g = new THREE.CylinderGeometry(0.25, 0.25, 0.2, 24, 1, true); g.rotateZ(PI / 2); innenSeite(g); t.push([g, M4(sd * 0.04, 0, 0)]); }   // Felgenbett (von innen sichtbar)
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5, p = (r, w) => V3(x, Math.cos(a + w) * r, Math.sin(a + w) * r);
        t.push(stab(p(0.045, 0), p(0.13, 0), 0.036, 0.03, ax));
        t.push(stab(p(0.125, 0), p(0.238, 0.2), 0.024, 0.028, ax));
        t.push(stab(p(0.125, 0), p(0.238, -0.2), 0.024, 0.028, ax));
      }
      t.push([new THREE.CylinderGeometry(0.058, 0.058, 0.05, 10), M4(x, 0, 0, 0, 0, PI / 2)]);
      const g = verschmelzen(t); t.forEach(([q]) => q.dispose()); return W.merk(g);
    }
    const felgeL = felgeGeo(1), felgeR = felgeGeo(-1);
    const scheibeG = W.merk(new THREE.CircleGeometry(0.2, 20));
    const sattelG = W.merk(verschmelzen([[new B(0.06, 0.13, 0.08), M4(0, 0, 0)], [new B(0.06, 0.07, 0.06), M4(0, -0.08, 0.035, 0.5)]]));
    const raeder = [[SPUR, RV, true], [-SPUR, RV, true], [SPUR, RH, false], [-SPUR, RH, false]].map(([x, z, vorn]) => {
      const sd = Math.sign(x);
      const lenk = new THREE.Group(); lenk.position.set(x, RY, z); modell.add(lenk);
      const spin = new THREE.Group(); lenk.add(spin);
      const reifen = new THREE.Mesh(reifenG, M.reifen); reifen.castShadow = true; spin.add(reifen);
      spin.add(new THREE.Mesh(sd > 0 ? felgeL : felgeR, M.dunkel));
      const sch = new THREE.Mesh(scheibeG, M.felgeInnen); sch.position.x = sd * 0.06; sch.rotation.y = sd * PI / 2; spin.add(sch);
      const sattel = new THREE.Mesh(sattelG, M.gelb); sattel.position.set(sd * 0.09, 0.12, -0.11); sattel.rotation.x = -0.75; lenk.add(sattel);
      return { lenk, spin, vorn, x, z };
    });
    // --- Boost-Flammen aus den beiden Sechseck-Endrohren ---
    const AUS = [[-0.13, 0.52, HZ(0.52) - 0.08], [0.13, 0.52, HZ(0.52) - 0.08]];
    const flMat = flammenMat(W, "#e8ffff", "#ff8a3d"), flKern = flammenMat(W, "#ffffff", "#5ff0ff");
    const flG = W.merk(new THREE.ConeGeometry(0.1, 0.9, 14, 1, true)); flG.rotateX(-PI / 2); flG.translate(0, 0, -0.45);   // Spitze nach hinten (-z)
    const flammen = [];
    AUS.forEach(([x, y, z]) => {
      const a = new THREE.Mesh(flG, flMat); a.position.set(x, y, z); a.visible = false; koerper.add(a);
      const b = new THREE.Mesh(flG, flKern); b.scale.set(0.55, 0.55, 0.7); a.add(b);
      flammen.push(a);
    });

    // --- Zustand / API ---
    let tuerK = 0, tuerSoll = 0, boostK = 0, zeit = 0, lichtAn = true;
    root.userData.fahrzeugArt = "lambo";
    root.userData.laenge = LAENGE; root.userData.breite = 2.0 * s; root.userData.radR = RR * s;
    root.userData.raederLokal = raeder.map(r => new THREE.Vector3(r.x * s, 0, r.z * s));
    root.userData.auspuffLokal = AUS.map(([x, y, z]) => new THREE.Vector3(x * s, y * s, (z + 0.03) * s));
    root.userData.frontLokal = new THREE.Vector3(0, 0.5 * s, 2.25 * s);
    root.koerper = koerper; root.raeder = raeder; root.materialien = M;
    root.lenken = w => { raeder.forEach(r => { if (r.vorn) r.lenk.rotation.y = w; }); return root; };
    root.rollen = strecke => { const a = strecke / (RR * s); raeder.forEach(r => { r.spin.rotation.x += a; }); return root; };
    root.tueren = k => { tuerSoll = klemme(k, 0, 1); return root; };
    root.licht = an => { lichtAn = !!an; M.front.emissiveIntensity = an ? 7 : 0.15; M.rueck.emissiveIntensity = an ? 5 : 0.3; return root; };
    root.bremslicht = k => { M.rueck.emissiveIntensity = (lichtAn ? 5 : 0.3) + k * 6; return root; };
    root.boost = k => { boostK = klemme(k, 0, 1); return root; };
    root.neigen = (roll, nick) => { koerper.rotation.z = roll; koerper.rotation.x = nick; return root; };
    root.update = dt => {
      zeit += dt;
      tuerK += (tuerSoll - tuerK) * Math.min(1, dt * 4);
      tueren.forEach(t => { t.rotation.x = tuerK * 1.15; t.rotation.y = 0; });
      flammen.forEach((f, i) => {
        f.visible = boostK > 0.02;
        const fl = 0.85 + 0.15 * Math.sin(zeit * 37 + i * 2) + 0.1 * Math.sin(zeit * 71 + i);
        f.scale.set(0.8 + boostK * 0.4, 0.8 + boostK * 0.4, boostK * fl * 1.3);
      });
      flMat.uniforms.uZeit.value = flKern.uniforms.uZeit.value = zeit;
      flMat.uniforms.uStaerke.value = boostK; flKern.uniforms.uStaerke.value = boostK;
      unterLicht.visible = boostK > 0.05; M.tuerkis.emissiveIntensity = 3 + boostK * 4;
    };
    root.dispose = () => W.entsorgen(root);
    root.traverse(o => { if (o.isMesh) o.receiveShadow = false; });
    root.licht(true);
    return root;
  }

  // ======================================================================
  // Leons Hoverboard (schwebt, leuchtet türkis)
  // ======================================================================
  function kapsel(laenge, breite) {
    const r = breite / 2, h = laenge / 2 - r, s = new THREE.Shape();
    s.moveTo(-r, -h); s.lineTo(-r, h); s.absarc(0, h, r, PI, 0, true); s.lineTo(r, -h); s.absarc(0, -h, r, 0, -PI, true);
    return s;
  }
  function hoverboard(opts) {
    opts = opts || {};
    const W = werkzeug(opts.srgb !== false);
    const LAENGE = opts.laenge || 1.15, s = LAENGE / 1.1;
    const root = new THREE.Group(); root.name = "Leons Hoverboard";
    const schwebe = new THREE.Group(); root.add(schwebe);              // Auf und Ab
    const brett = new THREE.Group(); brett.scale.setScalar(s); schwebe.add(brett);   // Neigung
    const HOEHE = 0.28;
    // Oberseite: Canvas-Textur (weiß, türkise Streifen, goldene Sterne)
    const cv = document.createElement("canvas"); cv.width = 128; cv.height = 512;
    const g = cv.getContext("2d");
    const lg = g.createLinearGradient(0, 0, 0, 512); lg.addColorStop(0, "#ffffff"); lg.addColorStop(1, "#eafcff");
    g.fillStyle = lg; g.fillRect(0, 0, 128, 512);
    g.fillStyle = "#19c6c0"; g.fillRect(0, 150, 128, 26); g.fillRect(0, 336, 128, 26);
    g.fillStyle = "#7ff6ff"; g.fillRect(0, 182, 128, 8); g.fillRect(0, 322, 128, 8);
    const stern = (x, y, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); };
    g.fillStyle = "#ffc531"; stern(64, 256, 34); g.fillStyle = "#ffe58a"; stern(40, 60, 12); stern(88, 452, 12);
    const tex = W.merk(new THREE.CanvasTexture(cv)); if (opts.srgb !== false) tex.encoding = THREE.sRGBEncoding;
    tex.repeat.set(1 / 0.34, 1 / 1.1); tex.offset.set(0.5, 0.5); tex.anisotropy = 4;
    const M = {
      deck: W.std("#ffffff", { map: tex, roughness: 0.35, metalness: 0.05 }),
      rand: W.std("#f2fbff", { roughness: 0.3, metalness: 0.2 }),
      gold: W.std("#ffc531", { roughness: 0.2, metalness: 1, name: "gold" }),
      leucht: W.leucht("#1fe8da", 5)
    };
    const deckG = W.merk(new THREE.ExtrudeGeometry(kapsel(1.1, 0.34), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 16 }));
    deckG.rotateX(-PI / 2);     // Form-y -> -z, Dicke -> +y
    const deck = new THREE.Mesh(deckG, [M.deck, M.leucht]); deck.castShadow = true; brett.add(deck);
    // Leuchtkante unter dem Deck
    const aussen = kapsel(1.17, 0.42), innen = kapsel(1.02, 0.28);
    aussen.holes.push(new THREE.Path(innen.getPoints(24).reverse()));
    const kanteG = W.merk(new THREE.ExtrudeGeometry(aussen, { depth: 0.025, bevelEnabled: false, curveSegments: 16 })); kanteG.rotateX(-PI / 2);
    const kanteM = new THREE.Mesh(kanteG, M.leucht); kanteM.position.y = -0.012; brett.add(kanteM);
    // Schwebe-Düsen
    const duese = W.merk(new THREE.CylinderGeometry(0.085, 0.1, 0.06, 20));
    const dueseL = W.merk(new THREE.CircleGeometry(0.075, 20)); dueseL.rotateX(PI / 2);
    [-0.32, 0.32].forEach(z => {
      const d = new THREE.Mesh(duese, M.rand); d.position.set(0, -0.05, z); brett.add(d);
      const l = new THREE.Mesh(dueseL, M.leucht); l.position.set(0, -0.082, z); brett.add(l);
    });
    // Goldene Nase und kleine Heckflossen
    const nase = new THREE.Mesh(W.merk(new THREE.TorusGeometry(0.15, 0.018, 8, 20, PI)), M.gold); nase.rotation.x = -PI / 2; nase.position.set(0, 0.03, 0.4); brett.add(nase);
    [-1, 1].forEach(sd => { const f = new THREE.Mesh(W.merk(new THREE.BoxGeometry(0.015, 0.08, 0.12)), M.gold); f.position.set(sd * 0.12, -0.04, -0.5); f.rotation.z = sd * 0.4; brett.add(f); });
    // Leuchtschein am Boden (additiv, Canvas-Verlauf)
    const gc = document.createElement("canvas"); gc.width = gc.height = 128;
    const gg = gc.getContext("2d"), rg = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, "rgba(190,255,250,1)"); rg.addColorStop(0.4, "rgba(40,235,225,.7)"); rg.addColorStop(1, "rgba(20,200,200,0)");
    gg.fillStyle = rg; gg.fillRect(0, 0, 128, 128);
    const glowT = W.merk(new THREE.CanvasTexture(gc));
    const glowM = W.merk(new THREE.MeshBasicMaterial({ map: glowT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: W.farbe("#9ffcff"), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    const glow = new THREE.Mesh(W.merk(new THREE.PlaneGeometry(1.1 * s, 1.8 * s)), glowM); glow.rotation.x = -PI / 2; glow.position.y = 0.05 * s; glow.renderOrder = 2; root.add(glow);
    // Boost-Düsen (türkise Flammen nach hinten)
    const flMat = flammenMat(W, "#ffffff", "#19d3c5");
    const flG = W.merk(new THREE.ConeGeometry(0.06, 0.6, 12, 1, true)); flG.rotateX(-PI / 2); flG.translate(0, 0, -0.3);
    const flammen = [-0.07, 0.07].map(x => { const f = new THREE.Mesh(flG, flMat); f.position.set(x, 0.0, -0.56); f.visible = false; brett.add(f); return f; });

    let zeit = Math.random() * 10, boostK = 0, reiter = null;
    root.userData.fahrzeugArt = "hoverboard";
    root.userData.laenge = LAENGE; root.userData.breite = 0.36 * s;
    root.userData.raederLokal = [new THREE.Vector3(0, 0, -0.45 * s)];
    root.userData.auspuffLokal = [new THREE.Vector3(0, HOEHE, -0.6 * s)];
    root.userData.frontLokal = new THREE.Vector3(0, HOEHE, 0.55 * s);
    root.schwebeHoehe = HOEHE * s;
    root.brett = brett;
    schwebe.position.y = HOEHE * s;
    root.aufsteigen = fig => { if (reiter && reiter.parent === brett) brett.remove(reiter); reiter = fig; if (fig) { fig.position.set(0, 0.075, 0); fig.rotation.set(0, -0.35, 0); fig.scale.divideScalar(s); brett.add(fig); } return root; };
    root.neigen = (roll, nick) => { brett.rotation.z = roll; brett.rotation.x = nick; return root; };
    root.boost = k => { boostK = klemme(k, 0, 1); return root; };
    root.lenken = () => root; root.rollen = () => root; root.licht = () => root; root.tueren = () => root; root.bremslicht = () => root;
    root.update = dt => {
      zeit += dt;
      schwebe.position.y = HOEHE * s + Math.sin(zeit * 2.6) * 0.035 * s;
      const p = 0.75 + 0.25 * Math.sin(zeit * 5.0);
      M.leucht.emissiveIntensity = 4 + p * 2 + boostK * 4;
      glowM.color.setRGB(0.55, 1.3, 1.3).multiplyScalar(0.8 + 0.3 * p + boostK * 0.6);
      glow.scale.setScalar(1 - (schwebe.position.y - HOEHE * s) / (0.2 * s));
      flammen.forEach((f, i) => { f.visible = boostK > 0.02; f.scale.set(1, 1, boostK * (0.85 + 0.15 * Math.sin(zeit * 43 + i * 3))); });
      flMat.uniforms.uZeit.value = zeit; flMat.uniforms.uStaerke.value = boostK;
    };
    root.dispose = () => { if (reiter && reiter.parent === brett) brett.remove(reiter); W.entsorgen(root); };
    return root;
  }

  // ======================================================================
  // Reifenspuren / Leuchtspur: Bandstreifen mit Altersverblassen
  // ======================================================================
  function spurenBauen(o) {
    const MAX = o.max || 700, breite = o.breite || 0.18, leben = o.leben || 6;
    const pos = new Float32Array(MAX * 6 * 3), geb = new Float32Array(MAX * 6), seite = new Float32Array(MAX * 6);
    const geo = new THREE.BufferGeometry();
    const aP = new THREE.BufferAttribute(pos, 3), aG = new THREE.BufferAttribute(geb, 1), aS = new THREE.BufferAttribute(seite, 1);
    [aP, aG, aS].forEach(a => a.setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("position", aP); geo.setAttribute("aGeb", aG); geo.setAttribute("aSeite", aS);
    geb.fill(-999);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: o.additiv ? THREE.AdditiveBlending : THREE.NormalBlending,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uZeit: { value: 0 }, uLeben: { value: leben }, uFarbe: { value: new THREE.Color(o.farbe || "#2c2f3a").convertSRGBToLinear() }, uAlpha: { value: o.alpha || 0.5 } },
      vertexShader: "attribute float aGeb; attribute float aSeite; varying float vA; varying float vS; uniform float uZeit; uniform float uLeben; void main(){ float k = clamp((uZeit - aGeb)/uLeben, 0.0, 1.0); vA = 1.0 - k*k; vS = aSeite; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 uFarbe; uniform float uAlpha; varying float vA; varying float vS; void main(){ float r = 1.0 - smoothstep(0.55, 1.0, abs(vS)); gl_FragColor = vec4(uFarbe, vA*uAlpha*r);\n#include <encodings_fragment>\n}"
    });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.userData.lcFxSkip = true; mesh.renderOrder = 1;
    let idx = 0, zeit = 0;
    const spuren = {};   // id -> letzter Punkt {x,y,z,nx,nz}
    function punkt(id, x, y, z, aktiv) {
      const l = spuren[id];
      if (!aktiv) { spuren[id] = null; return; }
      if (!l) { spuren[id] = { x, y, z }; return; }
      const dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz);
      if (d < breite * 0.6) return;
      const nx = -dz / d * breite / 2, nz = dx / d * breite / 2;
      const q = [[l.x - nx, l.y, l.z - nz, -1], [l.x + nx, l.y, l.z + nz, 1], [x + nx, y, z + nz, 1], [l.x - nx, l.y, l.z - nz, -1], [x + nx, y, z + nz, 1], [x - nx, y, z - nz, -1]];
      const b = idx * 6;
      q.forEach((v, i) => { pos[(b + i) * 3] = v[0]; pos[(b + i) * 3 + 1] = v[1]; pos[(b + i) * 3 + 2] = v[2]; geb[b + i] = zeit; seite[b + i] = v[3]; });
      idx = (idx + 1) % MAX;
      aP.needsUpdate = aG.needsUpdate = aS.needsUpdate = true;
      spuren[id] = { x, y, z };
    }
    return { mesh, punkt, update(dt) { zeit += dt; mat.uniforms.uZeit.value = zeit; }, dispose() { if (mesh.parent) mesh.parent.remove(mesh); geo.dispose(); mat.dispose(); } };
  }

  // Speed-Lines: helle Striche, die am Fahrzeug vorbeiziehen
  function speedLinesBauen(n) {
    const pos = new Float32Array(n * 6), geo = new THREE.BufferGeometry(); const a = new THREE.BufferAttribute(pos, 3); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute("position", a);
    const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.userData.lcFxSkip = true; lines.visible = false;
    const st = []; for (let i = 0; i < n; i++) st.push({ w: Math.random() * TAU, r: 0.7 + Math.random() * 0.9, h: Math.random(), z: Math.random() * 2 - 1, v: 0.8 + Math.random() * 0.6 });
    return { lines, st, a, pos, mat, geo };
  }

  // ======================================================================
  // Fahrer: Arcade-Fahrphysik + Effekte + Kamera
  // ======================================================================
  function fahrer(o) {
    o = o || {};
    const fz = o.fahrzeug; if (!fz) throw new Error("LC_FAHRZEUG.fahrer braucht { fahrzeug }");
    const art = fz.userData.fahrzeugArt || "lambo", board = art === "hoverboard";
    const L = fz.userData.laenge || 4.2;
    const P = Object.assign(board ? {
      vMax: 4.2 * L, vBoost: 6.5 * L, beschl: 3.6 * L, bremse: 6 * L, vRueck: 1.2 * L, lenk: 2.7, griff: 4.5, griffDrift: 1.2, rollWid: 0.5, driftAb: 0.55
    } : {
      vMax: 3.4 * L, vBoost: 5.2 * L, beschl: 2.2 * L, bremse: 4.5 * L, vRueck: 0.9 * L, lenk: 1.9, griff: 9, griffDrift: 1.5, rollWid: 0.35, driftAb: 0.6
    }, o.physik || {});
    const fx = o.effekte || null;
    const kollision = o.kollisionTest || (() => false);
    const boden = o.boden || (() => 0);
    const vel = new THREE.Vector2(), fwd = new THREE.Vector2(), lat = new THREE.Vector2();
    const position = new THREE.Vector3().copy(fz.position);
    let yaw = fz.rotation.y, angV = 0, vF = 0, vFalt = 0, drift = 0, boostTank = 1, boostAn = false, boostK = 0, lenkW = 0, zeit = 0, staubT = 0, crashT = 0, roll = 0, nick = 0, driftZeit = 0;
    const hoerer = {};
    const sende = (n, d) => (hoerer[n] || []).forEach(f => { try { f(d); } catch (e) { } });
    // Spuren und Speed-Lines kommen in die Szene, sobald es eine gibt
    const spuren = spurenBauen(board ? { breite: 0.22 * L / 1.15, farbe: "#3ff3e6", alpha: 0.55, additiv: true, leben: 1.6, max: 260 } : { breite: 0.26 * L / 4.2 * 1.0 + 0.0, farbe: "#30333f", alpha: 0.42, leben: 7, max: 900 });
    const sl = speedLinesBauen(board ? 22 : 34);
    let szene = o.scene || null;
    function szeneSichern() { if (!szene) { let p = fz; while (p.parent) p = p.parent; if (p.isScene) szene = p; } if (szene && !spuren.mesh.parent) { szene.add(spuren.mesh); szene.add(sl.lines); } }
    const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();
    const weltPunkt = (lok, out) => out.copy(lok).applyAxisAngle(THREE.Object3D.DefaultUp, yaw).add(position);
    function blockiert(x, z) {
      const f = L * 0.42;
      return kollision(x, z) || kollision(x + fwd.x * f, z + fwd.y * f) || kollision(x - fwd.x * f, z - fwd.y * f);
    }
    function update(dt, sx, sy, boost) {
      dt = klemme(dt || 0, 0, 0.05); if (dt <= 0) return api;
      szeneSichern();
      zeit += dt; sx = klemme(sx || 0, -1, 1); sy = klemme(sy || 0, -1, 1);
      fwd.set(Math.sin(yaw), Math.cos(yaw)); lat.set(Math.cos(yaw), -Math.sin(yaw));
      vF = vel.dot(fwd); let vL = vel.dot(lat);
      // Boost
      const willBoost = !!boost && boostTank > 0.02 && sy >= -0.1;
      if (willBoost && !boostAn) { sende("boost", { an: true }); if (fx) { fx.fovKick(board ? 9 : 11, 0.7); fx.shake(0.08, 0.3); } }
      if (!willBoost && boostAn) sende("boost", { an: false });
      boostAn = willBoost;
      boostTank = klemme(boostTank + (boostAn ? -dt / 2.6 : dt / 4.5), 0, 1);
      boostK += ((boostAn ? 1 : 0) - boostK) * Math.min(1, dt * 6);
      const vMax = mix(P.vMax, P.vBoost, boostK);
      // Gas / Bremse
      let bremst = false;
      if (sy > 0.05) { if (vF < -0.2) { vF += P.bremse * sy * dt; bremst = true; } else vF += P.beschl * sy * dt * (1 - 0.6 * klemme(vF / vMax, 0, 1)); }
      else if (sy < -0.05) { if (vF > 0.2) { vF -= P.bremse * -sy * dt; bremst = true; } else vF = Math.max(-P.vRueck, vF - P.beschl * 0.6 * -sy * dt); }
      if (boostAn) vF += P.beschl * 1.4 * dt;
      vF -= vF * P.rollWid * dt * (Math.abs(sy) < 0.05 ? 1.6 : 1);
      if (vF > vMax) vF = mix(vF, vMax, Math.min(1, dt * 3));
      // Lenkung + Driften
      const t01 = klemme(Math.abs(vF) / P.vMax, 0, 1.6);
      const driftWunsch = Math.abs(sx) > 0.55 && vF > P.vMax * P.driftAb ? 1 : 0;
      drift += (driftWunsch - drift) * Math.min(1, dt * (driftWunsch ? 3 : 2.2));
      lenkW += (sx - lenkW) * Math.min(1, dt * 10);
      const lenkKraft = klemme(Math.abs(vF) / (P.vMax * 0.2), 0, 1) * (1 - 0.32 * klemme(t01, 0, 1)) * (1 + drift * 0.45);
      const zielAng = -lenkW * P.lenk * lenkKraft * Math.sign(vF || 1);
      angV += (zielAng - angV) * Math.min(1, dt * (board ? 7 : 9));
      yaw += angV * dt;
      // seitliche Haftung
      vL *= Math.exp(-mix(P.griff, P.griffDrift, drift) * dt);
      if (drift > 0.3) vL += -lenkW * vF * 0.16 * drift * dt * 4;   // Heck schwingt aus
      fwd.set(Math.sin(yaw), Math.cos(yaw)); lat.set(Math.cos(yaw), -Math.sin(yaw));
      vel.set(fwd.x * vF + lat.x * vL, fwd.y * vF + lat.y * vL);
      // Bewegen + Kollision (mit Gleiten an Wänden)
      const nx = position.x + vel.x * dt, nz = position.z + vel.y * dt;
      crashT -= dt;
      if (!blockiert(nx, nz)) { position.x = nx; position.z = nz; }
      else {
        const wucht = vel.length();
        if (!blockiert(nx, position.z)) { position.x = nx; vel.y *= -0.2; vel.x *= 0.7; }
        else if (!blockiert(position.x, nz)) { position.z = nz; vel.x *= -0.2; vel.y *= 0.7; }
        else { vel.multiplyScalar(-0.3); }
        if (wucht > P.vMax * 0.25 && crashT <= 0) {
          crashT = 0.35;
          const k = klemme(wucht / P.vMax, 0, 1.5);
          sende("crash", { wucht: k });
          if (fx) { fx.shake(0.12 + k * 0.3, 0.35 + k * 0.2); weltPunkt(fz.userData.frontLokal, tmpV); fx.partikel(board ? "glitzer" : "funken", tmpV, { menge: 0.5 + k * 0.6, skala: L / 4.2 * (board ? 2.5 : 1) }); }
        }
      }
      vF = vel.dot(fwd);
      // Boden
      position.y = boden(position.x, position.z) || 0;
      // Darstellung
      fz.position.copy(position); fz.rotation.y = yaw;
      const beschl = (vF - vFalt) / dt; vFalt = vF;
      roll += (klemme(-angV * vF / L * (board ? 0.12 : 0.05), -0.12, 0.12) * (board ? 2.2 : 1) - roll) * Math.min(1, dt * 6);
      nick += (klemme(-beschl / L * 0.012, -0.05, 0.05) - nick) * Math.min(1, dt * 5);
      fz.neigen(roll, nick + (board ? -0.05 * boostK : 0));
      fz.lenken(lenkW * 0.5); fz.rollen(vF * dt); fz.boost(boostK); fz.bremslicht(bremst ? 1 : 0);
      fz.update(dt);
      // Spuren + Staub
      spuren.update(dt);
      const quietscht = drift > 0.35 || (bremst && Math.abs(vF) > P.vMax * 0.45);
      if (quietscht && !driftZeit) sende("drift", { an: true });
      if (!quietscht && driftZeit) sende("drift", { an: false });
      driftZeit = quietscht ? driftZeit + dt : 0;
      const rL = fz.userData.raederLokal;
      if (board) { weltPunkt(rL[0], tmpV); spuren.punkt("b", tmpV.x, position.y + 0.02, tmpV.z, Math.abs(vF) > 0.3 * L); }
      else { [2, 3].forEach(i => { weltPunkt(rL[i], tmpV); spuren.punkt(i, tmpV.x, position.y + 0.012, tmpV.z, quietscht); }); }
      staubT -= dt;
      if (fx && staubT <= 0) {
        if (!board && quietscht) { staubT = 0.05; [2, 3].forEach(i => { weltPunkt(rL[i], tmpV); tmpV.y += 0.05 * L / 4.2; fx.partikel("staub", tmpV, { menge: 0.35, skala: L / 4.2 * 1.4, richtung: { x: -vel.x * 0.15, y: 0, z: -vel.y * 0.15 } }); }); }
        else if (boostAn) { staubT = 0.06; fz.userData.auspuffLokal.forEach(a => { weltPunkt(a, tmpV); fx.partikel(board ? "glitzer" : "funken", tmpV, { menge: board ? 0.15 : 0.12, skala: L / 4.2 * (board ? 2.2 : 0.7), richtung: { x: -fwd.x * 2, y: 0.3, z: -fwd.y * 2 } }); }); }
      }
      // Speed-Lines
      const slK = klemme(boostK * 0.9 + klemme((t01 - 0.85) * 2, 0, 0.4), 0, 1);
      sl.lines.visible = slK > 0.02; sl.mat.opacity = slK * 0.75;
      if (sl.lines.visible) {
        const lg = L * (board ? 1.4 : 0.9), rad = L * (board ? 1.1 : 0.75);
        sl.st.forEach((q, i) => {
          q.z -= dt * q.v * (Math.abs(vF) + L) / (L * 1.6);
          if (q.z < -1) { q.z = 1; q.w = Math.random() * TAU; q.r = 0.7 + Math.random() * 0.9; q.h = Math.random(); }
          const lx = Math.cos(q.w) * rad * q.r, ly = Math.abs(Math.sin(q.w)) * rad * q.r * 0.8 + L * 0.1, lz = q.z * L * 1.6;
          tmpW.set(lx, ly, lz); weltPunkt(tmpW, tmpV); sl.pos.set([tmpV.x, tmpV.y, tmpV.z], i * 6);
          tmpW.set(lx, ly, lz - lg); weltPunkt(tmpW, tmpV); sl.pos.set([tmpV.x, tmpV.y, tmpV.z], i * 6 + 3);
        });
        sl.a.needsUpdate = true;
      }
      return api;
    }
    // Verfolger-Kamera: hinter und über dem Fahrzeug, schaut etwas voraus, FOV wächst mit dem Tempo
    const kam = { pos: new THREE.Vector3(), ziel: new THREE.Vector3(), neu: true, fov0: null };
    function kamera(cam, dt, ko) {
      ko = ko || {};
      const t01 = klemme(Math.abs(vF) / P.vMax, 0, 1.5);
      const ab = (ko.abstand || (board ? 3.6 : 1.55)) * L * (1 + t01 * 0.12 + boostK * 0.1);
      const hoch = (ko.hoehe || (board ? 1.5 : 0.55)) * L;
      const sollPos = tmpV.set(position.x - Math.sin(yaw) * ab, position.y + hoch, position.z - Math.cos(yaw) * ab);
      const sollZiel = tmpW.set(position.x + Math.sin(yaw) * L * 0.9, position.y + L * (board ? 0.45 : 0.18), position.z + Math.cos(yaw) * L * 0.9);
      if (kam.neu) { kam.pos.copy(sollPos); kam.ziel.copy(sollZiel); kam.neu = false; }
      const k = 1 - Math.exp(-dt * (ko.weich || 5)), kz = 1 - Math.exp(-dt * 10);
      kam.pos.lerp(sollPos, k); kam.ziel.lerp(sollZiel, kz);
      // Kamera nicht unter den Boden
      const by = boden(kam.pos.x, kam.pos.z) || 0; if (kam.pos.y < by + L * 0.15) kam.pos.y = by + L * 0.15;
      cam.position.copy(kam.pos); cam.lookAt(kam.ziel);
      if (ko.fov !== false && cam.isPerspectiveCamera) {
        if (kam.fov0 === null) kam.fov0 = cam.fov;
        const soll = kam.fov0 + t01 * 7 + boostK * 6;
        cam.fov += (soll - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
      }
      return cam;
    }
    function setze(x, z, w) { position.set(x, boden(x, z) || 0, z); if (w !== undefined) yaw = w; vel.set(0, 0); vF = 0; angV = 0; kam.neu = true; fz.position.copy(position); fz.rotation.y = yaw; ["b", 2, 3].forEach(i => spuren.punkt(i, 0, 0, 0, false)); }
    const api = {
      update, kamera, setze,
      on(n, f) { (hoerer[n] = hoerer[n] || []).push(f); return api; },
      get position() { return position; }, get yaw() { return yaw; }, get tempo() { return Math.abs(vF); }, get tempo01() { return klemme(Math.abs(vF) / P.vMax, 0, 1.5); },
      get boostTank() { return boostTank; }, get boost() { return boostK; }, get drift() { return drift; }, physik: P, spuren: spuren.mesh,
      kameraZuruecksetzen(cam) { kam.neu = true; if (cam && kam.fov0 !== null) { cam.fov = kam.fov0; cam.updateProjectionMatrix(); } kam.fov0 = null; },
      dispose() { spuren.dispose(); if (sl.lines.parent) sl.lines.parent.remove(sl.lines); sl.geo.dispose(); sl.mat.dispose(); }
    };
    setze(position.x, position.z, yaw);
    return api;
  }

  window.LC_FAHRZEUG = { lambo, hoverboard, fahrer, version: "1.0" };
})();
