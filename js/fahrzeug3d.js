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
  // Hüseyins Lambo (mattschwarz, goldene Felgen)
  // ======================================================================
  function lambo(opts) {
    opts = opts || {};
    const W = werkzeug(opts.srgb !== false);
    const LAENGE = opts.laenge || 4.2, s = LAENGE / 4.44;
    const root = new THREE.Group(); root.name = "Hüseyins Lambo";
    const modell = new THREE.Group(); modell.scale.setScalar(s); root.add(modell);
    const koerper = new THREE.Group(); modell.add(koerper);        // neigt sich in Kurven
    const M = {
      lack: W.phys(opts.farbe || "#1a1f2e", { roughness: 0.42, metalness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.3, name: "lack-matt" }),
      dunkel: W.std("#101218", { roughness: 0.75, metalness: 0.2, name: "dunkel" }),
      glas: W.phys("#2c5d78", { roughness: 0.04, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6, name: "glas" }),
      gold: W.std("#ffc531", { roughness: 0.2, metalness: 1, envMapIntensity: 1.4, name: "gold" }),
      reifen: W.std("#2a2c34", { roughness: 0.85, name: "reifen" }),
      felgeInnen: W.std("#3a3d48", { roughness: 0.5, metalness: 0.6 }),
      front: W.leucht("#e6fbff", 7), rueck: W.leucht("#ff2d5e", 5), tuerkis: W.leucht("#1fe0d0", 3)
    };
    M.front.name = "scheinwerfer"; M.rueck.name = "ruecklicht";
    [M.front, M.rueck, M.tuerkis].forEach(m => { m.userData.lcFxSkip = false; });
    const RV = 1.32, RH = -1.36, RY = 0.33, RR = 0.33, NOTCH = 0.4, SPUR = 0.9;   // Radstand, Radhöhe, Radius, Spur

    // --- Unterkörper: Keilform mit Radhäusern ---
    const p = [[2.06, 0.2], [2.24, 0.34], [2.22, 0.56], [1.05, 0.86], [-1.3, 0.93], [-1.78, 0.93], [-2.2, 0.87], [-2.24, 0.5], [-2.12, 0.22]];
    p.push([RH - NOTCH, 0.2]); bogen(p, RH, RY, NOTCH, PI, 0, 10); p.push([RH + NOTCH, 0.2]);
    p.push([RV - NOTCH, 0.2]); bogen(p, RV, RY, NOTCH, PI, 0, 10); p.push([RV + NOTCH, 0.2]);
    const unten = new THREE.Mesh(W.merk(profilKoerper(p, 1.84, 0.08)), M.lack); unten.castShadow = true; koerper.add(unten);
    // --- Kabine (Glas) und Dach ---
    const kab = new THREE.Mesh(W.merk(profilKoerper([[1.08, 0.84], [0.1, 1.17], [-0.75, 1.17], [-1.62, 0.91], [-1.62, 0.86], [1.08, 0.8]], 1.32, 0.07)), M.glas);
    kab.castShadow = true; koerper.add(kab);
    const dachG = profilKoerper([[0.2, 1.205], [-0.82, 1.2], [-0.9, 1.15], [0.28, 1.16]], 1.24, 0.04);
    // --- dunkle Teile: Lufteinlässe, Splitter, Diffusor, Lamellen, Spiegel, Türfugen ---
    const B = THREE.BoxGeometry, dunkleTeile = [[W.merk(dachG), null]];
    const box = (w, h, d, x, y, z, rx, ry, rz) => [new B(w, h, d), M4(x, y, z, rx, ry, rz)];
    dunkleTeile.push(box(1.7, 0.08, 0.3, 0, 0.24, 2.12));                        // Front-Splitter
    dunkleTeile.push(box(0.55, 0.14, 0.06, 0.55, 0.38, 2.3, 0, 0.25, 0));        // Front-Einlässe
    dunkleTeile.push(box(0.55, 0.14, 0.06, -0.55, 0.38, 2.3, 0, -0.25, 0));
    dunkleTeile.push(box(1.5, 0.2, 0.1, 0, 0.3, -2.29));                        // Diffusor
    for (let i = 0; i < 5; i++) dunkleTeile.push(box(1.1, 0.03, 0.08, 0, 0.955 - i * 0.012, -1.0 - i * 0.17, -0.08));   // Motor-Lamellen
    [-1, 1].forEach(sd => {
      dunkleTeile.push(box(0.06, 0.26, 0.7, sd * 1.0, 0.62, -0.72, 0, 0, sd * 0.12));                                     // Seiten-Lufteinlass
      dunkleTeile.push(box(0.2, 0.07, 0.12, sd * 0.86, 0.98, 0.72));                                                     // Spiegel
      dunkleTeile.push(box(0.012, 0.42, 0.02, sd * 1.012, 0.62, 0.62));                                                   // Türfuge vorn
      dunkleTeile.push(box(0.012, 0.36, 0.02, sd * 1.012, 0.62, -0.36));                                                  // Türfuge hinten
    });
    dunkleTeile.push(box(1.62, 0.04, 0.3, 0, 1.06, -2.02, 0.12));                     // Heckflügel
    dunkleTeile.push(box(0.05, 0.14, 0.12, 0.55, 0.98, -2.0)); dunkleTeile.push(box(0.05, 0.14, 0.12, -0.55, 0.98, -2.0));
    const dunkel = new THREE.Mesh(W.merk(verschmelzen(dunkleTeile)), M.dunkel); dunkel.castShadow = true; koerper.add(dunkel);
    dunkleTeile.forEach(([g]) => g.dispose && g.dispose());
    // --- goldene Akzente: Zierlinie, Auspuffringe, Spiegelkappen ---
    const goldTeile = [];
    [-1, 1].forEach(sd => { goldTeile.push([new B(0.02, 0.025, 2.9), M4(sd * 1.012, 0.42, 0.05)]); goldTeile.push([new B(0.03, 0.03, 0.14), M4(sd * 0.96, 0.98, 0.72)]); });
    [-0.2, 0.2].forEach(x => goldTeile.push([new THREE.TorusGeometry(0.085, 0.022, 8, 18), M4(x, 0.36, -2.36)]));
    goldTeile.push([new B(1.5, 0.02, 0.04), M4(0, 0.25, 2.31)]);
    const goldM = new THREE.Mesh(W.merk(verschmelzen(goldTeile)), M.gold); koerper.add(goldM);
    goldTeile.forEach(([g]) => g.dispose());
    // --- Licht: schmale, schräge Scheinwerfer, Rücklichter in Pfeilform ---
    const vorne = [], hinten = [];
    [-1, 1].forEach(sd => {
      vorne.push([new B(0.5, 0.04, 0.14), M4(sd * 0.62, 0.668, 2.08, 0.25, sd * 0.3, sd * -0.06)]);
      vorne.push([new B(0.16, 0.03, 0.1), M4(sd * 0.9, 0.64, 1.98, 0.25, sd * 0.6, 0)]);
      hinten.push([new B(0.46, 0.05, 0.04), M4(sd * 0.62, 0.74, -2.335, 0, 0, sd * 0.28)]);
      hinten.push([new B(0.46, 0.05, 0.04), M4(sd * 0.62, 0.62, -2.335, 0, 0, sd * -0.28)]);
    });
    hinten.push([new B(0.6, 0.03, 0.04), M4(0, 0.68, -2.34)]);
    const frontL = new THREE.Mesh(W.merk(verschmelzen(vorne)), M.front); koerper.add(frontL);
    const heckL = new THREE.Mesh(W.merk(verschmelzen(hinten)), M.rueck); koerper.add(heckL);
    vorne.concat(hinten).forEach(([g]) => g.dispose());
    // --- Scherentüren (angedeutet): Türblatt dreht um das vordere Scharnier nach oben ---
    const tuerG = W.merk(new B(0.03, 0.34, 0.92));
    const tueren = [-1, 1].map(sd => {
      const piv = new THREE.Group(); piv.position.set(sd * 1.0, 0.84, 0.62); koerper.add(piv);
      const t = new THREE.Mesh(tuerG, M.lack); t.position.set(0, -0.2, -0.47); piv.add(t);
      const fenster = new THREE.Mesh(W.merk(new B(0.02, 0.2, 0.7)), M.glas); fenster.position.set(sd * -0.04, 0.12, -0.4); fenster.rotation.z = sd * 0.25; piv.add(fenster);
      return piv;
    });
    // --- Unterboden-Leuchten (türkis, beim Boost) ---
    const unterLicht = new THREE.Mesh(W.merk(new B(1.5, 0.02, 3.2)), M.tuerkis); unterLicht.position.y = 0.16; unterLicht.visible = false; koerper.add(unterLicht);
    // --- Räder ---
    const reifenG = W.merk(new THREE.CylinderGeometry(RR, RR, 0.3, 26)); reifenG.rotateZ(PI / 2);
    const flankeG = W.merk(new THREE.TorusGeometry(RR - 0.02, 0.045, 8, 26)); flankeG.rotateY(PI / 2);
    function felgeGeo(sd) {
      const t = [];
      t.push([new THREE.CylinderGeometry(0.235, 0.235, 0.04, 26), M4(sd * 0.13, 0, 0, 0, 0, PI / 2)]);
      t.push([new THREE.TorusGeometry(0.235, 0.02, 6, 26), M4(sd * 0.155, 0, 0, 0, PI / 2, 0)]);
      for (let i = 0; i < 5; i++) { const a = i * TAU / 5; t.push([new B(0.03, 0.2, 0.05), M4(sd * 0.165, Math.cos(a) * 0.1, Math.sin(a) * 0.1, a, 0, 0)]); }
      t.push([new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12), M4(sd * 0.175, 0, 0, 0, 0, PI / 2)]);
      const g = verschmelzen(t); t.forEach(([q]) => q.dispose()); return W.merk(g);
    }
    const felgeL = felgeGeo(1), felgeR = felgeGeo(-1);
    const innenG = W.merk(new THREE.CircleGeometry(0.22, 20));
    const sattelG = W.merk(new B(0.05, 0.12, 0.16));
    const raeder = [[SPUR, RV, true], [-SPUR, RV, true], [SPUR, RH, false], [-SPUR, RH, false]].map(([x, z, vorn]) => {
      const sd = Math.sign(x);
      const lenk = new THREE.Group(); lenk.position.set(x, RY, z); modell.add(lenk);
      const spin = new THREE.Group(); lenk.add(spin);
      const reifen = new THREE.Mesh(reifenG, M.reifen); reifen.castShadow = true; spin.add(reifen);
      spin.add(new THREE.Mesh(flankeG, M.reifen));
      const f = new THREE.Mesh(sd > 0 ? felgeL : felgeR, M.gold); spin.add(f);
      const innen = new THREE.Mesh(innenG, M.felgeInnen); innen.position.x = sd * 0.1; innen.rotation.y = sd * PI / 2; spin.add(innen);
      const sattel = new THREE.Mesh(sattelG, M.tuerkis); sattel.position.set(sd * 0.11, 0.1, -0.1); lenk.add(sattel);
      return { lenk, spin, vorn, x, z };
    });
    // --- Boost-Flammen aus den Auspuffrohren ---
    const flMat = flammenMat(W, "#e8ffff", "#ff8a3d"), flKern = flammenMat(W, "#ffffff", "#5ff0ff");
    const flG = W.merk(new THREE.ConeGeometry(0.11, 0.9, 14, 1, true)); flG.rotateX(-PI / 2); flG.translate(0, 0, -0.45);   // Spitze nach hinten (-z)
    const flammen = [];
    [-0.2, 0.2].forEach(x => {
      const a = new THREE.Mesh(flG, flMat); a.position.set(x, 0.36, -2.38); a.visible = false; koerper.add(a);
      const b = new THREE.Mesh(flG, flKern); b.scale.set(0.55, 0.55, 0.7); a.add(b);
      flammen.push(a);
    });

    // --- Zustand / API ---
    let tuerK = 0, tuerSoll = 0, boostK = 0, zeit = 0, lichtAn = true;
    root.userData.fahrzeugArt = "lambo";
    root.userData.laenge = LAENGE; root.userData.breite = 2.0 * s; root.userData.radR = RR * s;
    root.userData.raederLokal = raeder.map(r => new THREE.Vector3(r.x * s, 0, r.z * s));
    root.userData.auspuffLokal = [new THREE.Vector3(-0.2 * s, 0.36 * s, -2.35 * s), new THREE.Vector3(0.2 * s, 0.36 * s, -2.35 * s)];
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
