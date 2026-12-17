/* LeonCity – Fahrzeuge (three.js r128): Hüseyins Lambo, Leons Hoverboard und eine Arcade-Fahrphysik.
 * Eigenständiges Modul, window.LC_FAHRZEUG. Alles prozedural (keine Bilder, keine Logos, keine Markennamen).
 *
 *   const auto  = LC_FAHRZEUG.lambo({ laenge: 4.55, bremssattel: "#d4202a", detail: "ultra"|"hoch"|"niedrig" })
 *       -> THREE.Group (Front zeigt nach +z, Räder auf y = 0, Mitte über dem Ursprung; echtes Maß 4,55 x 1,93 x 1,17 m)
 *       .nachtMats (Scheinwerfer, Rücklicht) .statistik() -> { dreiecke, drawCalls }
 *       .lenken(winkel) .rollen(strecke) .tueren(0..1) .licht(bool) .boost(0..1) .update(dt) .dispose()
 *   const board = LC_FAHRZEUG.hoverboard({ laenge: 1.15 }) -> THREE.Group (schwebt, leuchtet türkis)
 *       .aufsteigen(figur) .neigen(roll, nick) .boost(0..1) .update(dt) .dispose()
 *   const f = LC_FAHRZEUG.fahrer({ fahrzeug, kollisionTest(x, z) -> bool, boden(x, z) -> y, effekte: fx, scene })
 *       f.update(dt, stickX, stickY, boost)   stickX: -1 links … +1 rechts, stickY: +1 Gas … -1 Bremse/Rückwärts, boost: bool
 *       f.kamera(camera, dt, { abstand, hoehe, fov })   Verfolger-Kamera
 *       f.position (Vector3), f.yaw, f.tempo, f.tempo01, f.boostTank, f.drift, f.setze(x, z, yaw), f.on("crash"|"boost"|"drift", fn), f.dispose()
 * Farben als sRGB, umgerechnet für outputEncoding = sRGBEncoding (opts.srgb = false für lineare Ausgabe).
 *
 * STADTAUTOS (Verkehr) – 9 freundliche Typen, keine Marken:
 *   LC_FAHRZEUG.stadtAutoArten = ["kompakt", "familie", "taxi", "cabrio", "bus", "eiswagen", "lieferwagen", "stadtwache", "mini"]
 *   const a = LC_FAHRZEUG.stadtAuto(art, { detail: "niedrig"|"hoch"|"ultra", farbe: "#ff7b6b", meter: METER })  -> THREE.Group
 *     Achsen: Front zeigt nach +z, Fahrerseite (links) nach +x, oben = +y.
 *     Pivot: Mitte der Grundfläche auf dem Boden (Räder stehen auf y = 0, Mitte zwischen Bug und Heck).
 *     Gebaut in Metern, skaliert mit opts.meter (Welteinheiten pro Meter, render3d: METER = 0.08) oder opts.laenge (Gesamtlänge).
 *     Größen: Kompakt 3,9 x 1,76 x 1,52 m, SUV 4,6 x 1,9 x 1,78, Taxi/Stadtwache 4,6 x 1,8 x 1,48, Cabrio 4,3 m, Bus 6,4 x 2,1 x 2,7,
 *             Eiswagen 5,0 x 2,0 x 2,5 (+Eistüte), Lieferwagen 4,7 x 1,9 x 2,05, Mini 3,2 x 1,62 x 1,5.  a.masse = {laenge, breite, hoehe} in Welteinheiten.
 *     Immer 4 Meshes = 4 Draw Calls (lack / deko / glas / licht), Ultra ≤ 3000 Dreiecke, niedrig ≈ 300.  a.dreiecke, a.drawCalls
 *     a.nachtMats: leuchtende Materialien mit userData.nachtStark / nachtBasis (wie LC_WAHRZEICHEN3D), geteilt von allen Autos.
 *     Spiegelt scene.environment automatisch (Glas und Klarlack), es braucht kein eigenes envMap.
 *   Viele Autos (empfohlen für den Verkehr, 36 Autos = 9 Typen x 4 = 36 Draw Calls):
 *     const v = LC_FAHRZEUG.stadtAutoInstanzen(liste | anzahl, { detail, meter: METER })   liste: ["taxi", {art:"kompakt", farbe:"#ff8fc8"}, …]
 *     scene.add(v.gruppe); v.nachtMats.forEach(m => nachtMats.push(m));
 *     pro Bild: v.setze(i, x, yBoden, z, yaw[, skala]) für jedes Auto, danach einmal v.fertig().   anzahl(n) zeigt nur die ersten n.
 *     yaw = 0 heißt Front nach +z. Wer bisher Autos mit Front nach +x und rotation.y = r gedreht hat, nimmt yaw = r + PI/2.
 *     v.farbe(i, hex), v.dreiecke, v.drawCalls, v.mats, v.dispose().  LC_FAHRZEUG.stadtAutoAufraeumen() gibt geteilte Ressourcen frei.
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
  // Hüseyins Lambo (satiniert schwarz, schwarze Schmiedefelgen, rote Bremssättel, schwarzer Innenraum mit roter Naht)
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
  // Innenraum-/Waben-Atlas: oben Sitzbezug (Schwarz, rote Waben-Naht), Mitte Wabengitter, unten Anthrazit und Tiefschwarz
  const ATLAS = { sitz: [0.02, 0.51, 0.42, 0.99], gitter: [0.01, 0.26, 0.99, 0.49], gitterSchmal: [0.01, 0.26, 0.5, 0.49], innen: [0.05, 0.14, 0.95, 0.24], schwarz: [0.05, 0.01, 0.95, 0.11],
    weiss: [0.875, 0.895, 0.969, 0.969], rot: [0.875, 0.777, 0.969, 0.852], silber: [0.875, 0.66, 0.969, 0.734] };
  function atlasTextur(W, srgb) {
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 512; const c = cv.getContext("2d");
    const hex = (cx, cy, r) => { c.beginPath(); for (let k = 0; k <= 6; k++) { const a = k * PI / 3; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; k ? c.lineTo(x, y) : c.moveTo(x, y); } };
    const wabe = (y0, y1, r, f) => { for (let i = -1, x = 0; x < 512 + r * 2; i++, x = i * r * 1.5) for (let y = y0 - r + (i & 1 ? r * 0.866 : 0); y < y1 + r; y += r * 1.732) f(x, y); };
    // Sitzbezug
    c.fillStyle = "#1f2126"; c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 2500; i++) { c.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.08)"; c.fillRect(Math.random() * 512, Math.random() * 256, 2, 2); }
    c.save(); c.beginPath(); c.rect(0, 0, 512, 256); c.clip();
    c.strokeStyle = "rgba(226,38,48,0.9)"; c.lineWidth = 1.6; c.setLineDash([4, 3]);
    wabe(0, 256, 24, (x, y) => { hex(x, y, 20.5); c.stroke(); });
    c.restore(); c.setLineDash([]);
    c.fillStyle = "#f4f6f8"; c.fillRect(440, 8, 64, 54); c.fillStyle = "#d4202a"; c.fillRect(440, 68, 64, 54); c.fillStyle = "#c9ced6"; c.fillRect(440, 128, 64, 54);   // Weiß, Rot, Silber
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

  // Geometrien mit Vertex-Farben verschmelzen (für die Räder: Reifen, Felge, Scheibe in einem Draw Call)
  function verschmelzenFarbig(liste, srgb) {
    let n = 0; const teile = liste.map(([g, m, hex]) => { const q = g.index ? g.toNonIndexed() : g.clone(); if (m) q.applyMatrix4(m); n += q.attributes.position.count; g.dispose(); return [q, hex]; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    teile.forEach(([q, hex]) => {
      const c = new THREE.Color(hex); if (srgb) c.convertSRGBToLinear();
      pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3);
      for (let i = 0; i < q.attributes.position.count; i++) { col[(o + i) * 3] = c.r; col[(o + i) * 3 + 1] = c.g; col[(o + i) * 3 + 2] = c.b; }
      o += q.attributes.position.count; q.dispose();
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere(); return g;
  }

  // Hüseyins Lambo: flacher Mittelmotor-Keil, 4,55 m lang, 1,93 m breit, 1,17 m hoch, Radstand 2,62 m.
  // Modell in Metern (Front +z, Räder auf y = 0, Mitte zwischen Bug und Heck über dem Ursprung), skaliert auf opts.laenge.
  // opts: laenge, farbe, bremssattel (Standard Rot #d4202a), detail ("ultra" | "hoch" | "niedrig"), srgb
  function lambo(opts) {
    opts = opts || {};
    const srgb = opts.srgb !== false, W = werkzeug(srgb);
    const LAENGE = opts.laenge || 4.55, s = LAENGE / 4.55;
    const QS = {
      ultra: { g: 0.05, bogen: 16, rad: 44, speichen: 10, innen: true, lamellen: 0.075 },
      hoch: { g: 0.1, bogen: 10, rad: 28, speichen: 10, innen: true, lamellen: 0.13 },
      niedrig: { g: 0.4, bogen: 4, rad: 12, speichen: 5, innen: false, lamellen: 0, einfach: true }
    };
    const Q = QS[opts.detail] || QS.ultra, V2 = (x, y) => new THREE.Vector2(x, y);
    const root = new THREE.Group(); root.name = "Hüseyins Lambo";
    const modell = new THREE.Group(); modell.scale.setScalar(s); root.add(modell);
    const koerper = new THREE.Group(); modell.add(koerper);        // neigt sich in Kurven
    const SATTEL = opts.bremssattel || "#d4202a";                     // Bremssattel-Farbe (eine Zeile: z. B. "#ffc21a" für Gelb)
    const M = {
      lack: W.phys(opts.farbe || "#2a2c30", { roughness: 0.52, metalness: 0.15, clearcoat: 0.2, clearcoatRoughness: 0.6, envMapIntensity: 0.8, name: "lack-satin" }),
      dunkel: W.std("#0a0c10", { roughness: 0.2, metalness: 0.4, envMapIntensity: 1.2, name: "schwarz-glanz" }),
      glas: W.phys("#8098aa", { roughness: 0.03, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4, transparent: true, opacity: 0.5, name: "glas-getoent" }),
      innen: W.std("#ffffff", { map: atlasTextur(W, srgb), roughness: 0.8, side: THREE.DoubleSide, name: "innenraum-waben" }),
      rad: W.std("#ffffff", { vertexColors: true, roughness: 0.38, metalness: 0.25, envMapIntensity: 0.9, name: "raeder" }),
      gelb: W.std(SATTEL, { roughness: 0.32, metalness: 0.1, side: THREE.DoubleSide, name: "bremssattel" }),
      front: W.leucht("#e6fbff", 7), rueck: W.leucht("#ff1236", 5), tuerkis: W.leucht("#1fe0d0", 3)
    };
    M.lack.sheen = W.farbe("#62707e");       // satiniert: weicher kühl-grauer Schimmer an Kanten und Rundungen
    M.front.name = "scheinwerfer"; M.rueck.name = "ruecklicht"; M.rueck.color.copy(W.farbe("#3a0610"));
    M.glas.userData.lcFxSkip = true;
    [M.front, M.rueck, M.tuerkis].forEach(m => { m.userData.lcFxSkip = false; });
    M.front.userData.nachtStark = 7; M.front.userData.nachtBasis = 0.15; M.rueck.userData.nachtStark = 5; M.rueck.userData.nachtBasis = 0.3;

    const ZE = 2.275, ZV = 1.275, ZH = -1.345, RR = 0.335, RY = 0.335, RA = 0.355;   // halbe Länge, Achsen (Radstand 2,62), Rad- und Radhaus-Radius
    const ZT1 = 0.88, ZT2 = -0.58, HZ = -ZE, ZD = -2.125, ZN = 2.2;   // Tür vorn/hinten, Heck, Heckdeckel-Kante, Bugspitze (0,9 m vor der Vorderachse, keilförmig auf ca. 0,27 m Höhe)
    const zFl = y => ZD - (0.88 - y) / 0.43 * 0.15, NEIG = Math.atan2(0.15, 0.43);   // Heckfläche: von 0,88 m bis 0,45 m, oben leicht nach innen geneigt
    const B = THREE.BoxGeometry, box = (w, h, d, x, y, z, rx, ry, rz) => [new B(w, h, d), M4(x, y, z, rx, ry, rz)];

    // --- Seitenprofil und Querschnitte (z = Bug 2,125 … Heck -2,275) ---
    const T = {
      yb: [[2.2, 0.245], [2.16, 0.21], [2.12, 0.19], [2.09, 0.18], [1.95, 0.18], [1.6, 0.2], [0.8, 0.2], [-0.9, 0.2], [-1.8, 0.21], [-2.1, 0.22], [-2.275, 0.25]],
      wS: [[2.2, 0.58], [2.16, 0.64], [2.125, 0.69], [2.07, 0.77], [1.95, 0.86], [1.7, 0.93], [1.275, 0.965], [0.9, 0.95], [0.4, 0.915], [-0.2, 0.915], [-0.7, 0.94], [-1.0, 0.962], [-1.345, 0.967], [-1.75, 0.956], [-2.0, 0.93], [-2.125, 0.89], [-2.2, 0.84], [-2.275, 0.78]],   // runde, breite Hinterkotflügel, Heck zieht ein
      yS: [[2.2, 0.26], [2.14, 0.3], [2.06, 0.35], [1.95, 0.41], [1.8, 0.5], [1.5, 0.56], [1.1, 0.53], [0.7, 0.48], [0.0, 0.6], [-0.55, 0.725], [-0.9, 0.745], [-1.345, 0.72], [-1.8, 0.65], [-2.125, 0.58], [-2.2, 0.55], [-2.275, 0.4]],
      yT: [[2.2, 0.275], [2.14, 0.33], [2.06, 0.39], [1.95, 0.47], [1.8, 0.55], [1.675, 0.64], [1.275, 0.725], [1.025, 0.77], [0.5, 0.79], [0.0, 0.8], [-0.6, 0.815], [-1.0, 0.835], [-1.345, 0.85], [-1.75, 0.86], [-2.0, 0.868], [-2.125, 0.875], [-2.2, 0.67], [-2.275, 0.45]],   // Gürtellinie 0,66 vorn bis 0,78 am Hinterkotflügel
      wT: [[2.2, 0.46], [2.16, 0.52], [2.125, 0.57], [2.06, 0.65], [1.95, 0.75], [1.675, 0.83], [1.275, 0.86], [1.025, 0.85], [0.4, 0.82], [-0.3, 0.83], [-0.8, 0.85], [-1.345, 0.855], [-1.75, 0.84], [-2.0, 0.8], [-2.125, 0.76], [-2.2, 0.7], [-2.275, 0.62]],   // von hinten ein Trapez
      yC: [[2.2, 0.285], [2.14, 0.345], [2.06, 0.41], [1.95, 0.49], [1.8, 0.57], [1.675, 0.635], [1.275, 0.775], [1.025, 0.84]],   // spitze Keil-Front, Haube fällt flach zur Bugspitze ab
      // Dach: sehr flache Frontscheibe bis zum Scheitel 1,16 m, dann eine durchgehende, leicht gewölbte Linie bis zur Heckkante
      yR: [[1.025, 0.845], [0.85, 0.915], [0.65, 0.99], [0.5, 1.04], [0.38, 1.077], [0.25, 1.115], [0.12, 1.145], [0.0, 1.16], [-0.2, 1.158], [-0.5, 1.13], [-0.825, 1.08], [-1.125, 1.03], [-1.425, 0.975], [-1.7, 0.935], [-1.975, 0.9], [-2.125, 0.88]],
      wR: [[1.025, 0.8], [0.7, 0.72], [0.3, 0.675], [-0.5, 0.675], [-0.9, 0.69], [-1.4, 0.72], [-1.9, 0.72], [-2.125, 0.7]]
    };
    const radD = z => Math.min(Math.abs(z - ZV), Math.abs(z - ZH));
    function param(z) {
      const d = radD(z), f = Math.max(0, 1 - (d / 0.8) * (d / 0.8));
      let yb = tabelle(T.yb, z); if (d <= RA + 1e-6) yb = Math.max(yb, RY + Math.sqrt(Math.max(0, RA * RA - d * d)));
      const wS = tabelle(T.wS, z) + 0.006 * f;
      const yS = Math.max(tabelle(T.yS, z), d < 0.6 ? RY + RA - 0.035 - 0.5 * d * d : 0);
      const yT = Math.max(tabelle(T.yT, z), yS + 0.02), wT = Math.min(tabelle(T.wT, z), wS - 0.05);
      const yC = z > 1.025 ? Math.max(tabelle(T.yC, z), yT + 0.012) : z < ZD ? yT + 0.005 : yT - 0.02;   // glatte, leicht gewölbte Haube
      return { yb, wS, yS, yT, wT, yC };
    }
    const spitzX = (x, z) => { const w = klemme((z - 1.75) / 0.375, 0, 1); return 0.11 * w * w * (x / 0.95) * (x / 0.95); };   // Bug läuft in der Draufsicht spitz zu
    // Seitlicher Lufteinlass vor dem Hinterrad: in die Karosserie geschnittene, schattige Mulde (vorn schräg, hinten tiefer)
    const einlassVorn = y => -0.56 - (0.78 - y) * 0.55, EIN_H = -0.975;   // Vorderkante stark schräg: kantige Hutze
    const imEinlass = (z, y) => z < einlassVorn(y) && z > EIN_H && y < 0.74 && y > 0.215;
    const einlassTiefe = (z, y) => imEinlass(z, y) ? 0.05 + 0.08 * klemme((einlassVorn(y) - z) / 0.25, 0, 1) : 0;
    function schnitt(z) {
      const q = param(z), h = q.yS - q.yb;
      // Schweller mit kleiner Lippe, Flanke, scharfe Bügelfalte (doppelter Punkt), Schulter, Oberkante
      const r = [[q.wS - 0.07, q.yb], [q.wS - 0.01, q.yb + Math.min(0.035, h * 0.2)], [q.wS - 0.042, q.yb + Math.min(0.085, h * 0.4)], [q.wS - 0.006, q.yb + h * 0.66],
        [q.wS + 0.006, q.yS], [q.wS + 0.006, q.yS], [q.wS - 0.035, (q.yS + q.yT) / 2], [q.wT, q.yT], [q.wT * 0.6, q.yC + (q.yT - q.yC) * 0.3]];
      for (let j = 1; j <= 6; j++) r[j][0] -= einlassTiefe(z, r[j][1]);
      const pts = r.concat([[0, q.yC]], r.slice().reverse().map(p => [-p[0], p[1]]));
      return pts.map(p => [p[0], p[1], z - spitzX(p[0], z)]);
    }
    function stationen(feste, g) {
      const a = feste.slice().sort((x, y) => y - x), b = [];
      a.forEach(z => { if (!b.length || b[b.length - 1] - z > 0.004) b.push(z); });
      const out = [];
      for (let i = 0; i < b.length; i++) { out.push(b[i]); if (i < b.length - 1) { const gap = b[i] - b[i + 1], n = Math.floor(gap / g); for (let k = 1; k <= n; k++) out.push(b[i] - gap * k / (n + 1)); } }
      return out;
    }
    const fest = [ZN, ZN - 0.012, ZN - 0.035, ZN - 0.08, 1.95, 1.8, 1.675, ZT1, 0.6, 0.37, 0.0, -0.3, ZT2, -0.6, -0.64, -0.68, -0.72, -0.76, -0.78, -0.83, -0.88, -0.93, EIN_H, -1.9, -2.0, ZD, -2.16, -2.2, -2.24, -ZE + 0.012, -ZE];
    [ZV, ZH].forEach(zw => { fest.push(zw + RA + 0.004, zw - RA - 0.004); for (let k = 0; k <= Q.bogen; k++) fest.push(zw + RA * Math.cos(PI * k / Q.bogen)); });
    const kz = stationen(fest, Q.g);
    const KS = kz.map(schnitt);
    const seiteK = k => k <= 8 ? [1, k] : [-1, 17 - k];
    const koerperT = loftTeile(KS, (i, k) => {
      const [sd, j] = seiteK(k); if (j === 4) return null;
      const zm = (kz[i] + kz[i + 1]) / 2, kk = sd > 0 ? k : k + 1, ya = KS[i][kk][1], yb2 = KS[i][sd > 0 ? k + 1 : k][1];
      if (j >= 1 && j <= 6 && imEinlass(zm, (ya + yb2) / 2) && imEinlass(zm, Math.min(ya, yb2) + 0.005)) return "einlass";
      if (zm < ZT1 && zm > ZT2 && j >= 2 && j <= 6) return sd > 0 ? "t1" : "t0";
      return "lack";
    });
    // Oberbau: Seitenscheiben, Dach, Frontscheibe, Motorabdeckung (sitzt auf der Gürtellinie)
    const fensterOben = zm => zm > 0.35 ? 0.72 : 0.72 * Math.pow(klemme(1 - (0.35 - zm) / 0.95, 0, 1), 0.8);   // Fenster läuft bei z ≈ -0,6 spitz aus
    // Seitenband zwischen Gürtel und Dachkante: Unterkante des Fensters steigt hinten stetig an (lange, flache Seitenscheibe mit Spitze oben)
    const BAND = z => { const lo = 0.82 - fensterOben(z) * 0.82 / 0.72, lr = Math.min(0.82, lo + 0.05); return [0, lo, lr, lr + (0.82 - lr) * 0.5, 0.82, 0.87]; };   // Gürtel | schwarzer Rahmen | Glas | Glas | schmaler Rahmen | Dachkante
    function oberSchnitt(z) {
      const q = param(z), yB = q.yT, wB = q.wT, yR = Math.max(yB + 0.006, tabelle(T.yR, z)), wR = Math.min(tabelle(T.wR, z), wB - 0.01), yK = Math.max(yB + 0.004, yR - 0.035);
      const r = BAND(z).map(t => [mix(wB, wR, t) + Math.sin(PI * t) * 0.025, mix(yB, yK, t)]);
      r.push([wR, yK], [wR * 0.88, Math.max(yK, yR - 0.006)], [wR * 0.48, yR]);
      return r.concat([[0, yR + 0.004]], r.slice().reverse().map(p => [-p[0], p[1]])).map(p => [p[0], p[1], z]);
    }
    const GZ = stationen([1.025, 1.0, 0.95, ZT1, 0.65, 0.5, 0.38, 0.3, 0.225, 0.05, -0.225, ZT2, -0.725, -0.825, -1.125, -1.425, -1.7, -1.975, ZD], Q.g * 1.4).filter(z => z <= 1.025 && z >= ZD);
    if (!Q.einfach) [-0.3, -0.36, -0.42, -0.48, -0.54, -0.62, -0.67, -0.7].forEach(z => GZ.push(z));   // feine Stufen am spitz auslaufenden Fenster
    GZ.sort((a, b) => b - a);
    const GS = GZ.map(oberSchnitt);
    const kabineT = loftTeile(GS, (i, k) => {
      const [sd, j] = k <= 8 ? [1, k] : [-1, 17 - k];
      const zm = (GZ[i] + GZ[i + 1]) / 2, tuer = zm < ZT1 && zm > ZT2, pre = tuer ? (sd > 0 ? "t1_" : "t0_") : "";
      const fenster = zm < 1.0 && zm > -0.725;
      const offen = fenster && fensterOben(zm) > 0.005;
      if (j === 0) return pre + "lack";
      if (j === 1) return offen ? pre + "dunkel" : pre + "lack";      // schwarzer Rahmen unten
      if (j <= 3) return offen ? pre + "glas" : pre + "lack";
      if (j === 4) return offen ? pre + "dunkel" : pre + "lack";      // schmaler schwarzer Rahmen oben
      if (j === 5) return pre + "lack";                               // Dachkante in Wagenfarbe
      if (zm > 0.3 && zm < 1.02) return "glas";                      // Frontscheibe
      return "lack";
    });
    // Treffer-Tests auf der Außenhaut (zum Platzieren von Lichtern, Einlässen, Lamellen)
    const ray = new THREE.Raycaster(), haut = new THREE.Mesh(koerperT.alle), hautK = new THREE.Mesh(kabineT.alle);
    function treffer(o, r, kab) { ray.set(o, r); const h = ray.intersectObject(kab ? hautK : haut, false)[0]; return h ? { p: h.point, n: h.face.normal.clone() } : null; }
    const oben = (x, z, ab, kab) => { const h = treffer(V3(x, 3, z), V3(0, -1, 0), kab); return h ? { p: h.p.add(h.n.clone().multiplyScalar(ab || 0)), n: h.n } : { p: V3(x, 0.8, z), n: V3(0, 1, 0) }; };
    const seite = (sd, y, z, ab) => { const h = treffer(V3(sd * 2, y, z), V3(-sd, 0, 0)); return h ? h.p.add(V3(sd * (ab || 0), 0, 0)) : V3(sd * 0.95, y, z); };
    const hinten = (x, y, ab) => { const h = treffer(V3(x, y, -3), V3(0, 0, 1)); return h ? h.p.add(V3(0, 0, -(ab || 0))) : V3(x, y, HZ); };
    function projDreieck(A, Bq, C, r, N) {
      const P = (i, j) => { const v = A.clone().add(Bq.clone().sub(A).multiplyScalar(i / N)).add(C.clone().sub(A).multiplyScalar(j / N)); const h = treffer(v, r); return h ? h.p.sub(r.clone().multiplyScalar(0.006)) : null; };
      const pos = [], uv = [], tri = (...ij) => { const q = ij.map(([i, j]) => P(i, j)); if (q.some(p => !p)) return; q.forEach((p, n) => { pos.push(p.x, p.y, p.z); uv.push(ij[n][0] / N, ij[n][1] / N); }); };
      for (let i = 0; i < N; i++) for (let j = 0; i + j < N; j++) { tri([i, j], [i + 1, j], [i, j + 1]); if (i + j < N - 1) tri([i + 1, j], [i + 1, j + 1], [i, j + 1]); }
      if (!pos.length) { pos.push(0, 0, 0, 0, 0, 0, 0, 0, 0); uv.push(0, 0, 0, 0, 0, 0); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uv), 2)); g.computeVertexNormals();
      const n0 = V3(g.attributes.normal.getX(0), g.attributes.normal.getY(0), g.attributes.normal.getZ(0));
      if (n0.dot(r) > 0) { const a = g.attributes.position.array, u = g.attributes.uv.array; for (let t = 0; t < a.length; t += 9) for (let c = 0; c < 3; c++) { const x = a[t + 3 + c]; a[t + 3 + c] = a[t + 6 + c]; a[t + 6 + c] = x; } for (let t = 0; t < u.length; t += 6) for (let c = 0; c < 2; c++) { const x = u[t + 2 + c]; u[t + 2 + c] = u[t + 4 + c]; u[t + 4 + c] = x; } g.computeVertexNormals(); }
      return g;
    }
    const projViereck = (a, b, c, d, r, N) => [projDreieck(a, b, d, r, N), projDreieck(c, d, b, r, N)];

    // Teile-Listen: fest am Körper (K) und an den Türen (TU[0] = rechts, TU[1] = links/Fahrerseite +x)
    const K = { lack: [], dunkel: [], glas: [], innen: [], front: [], rueck: [] };
    const TU = [0, 1].map(() => ({ lack: [], dunkel: [], glas: [], innen: [] }));
    const ins = (liste, g, m, r) => { uvBereich(g, r || ATLAS.innen); liste.push([g, m || null]); };
    K.lack.push([koerperT.lack, null], [kappe(KS[0], true), null], [kappe(KS[KS.length - 1], false), null], [kappe(GS[GS.length - 1], false), null]);
    if (koerperT.einlass) K.dunkel.push([koerperT.einlass, null]);
    ["lack", "dunkel", "glas"].forEach(n => { if (kabineT[n]) K[n].push([kabineT[n], null]); [0, 1].forEach(t => { if (kabineT["t" + t + "_" + n]) TU[t][n].push([kabineT["t" + t + "_" + n], null]); }); });
    [0, 1].forEach(t => {
      TU[t].lack.push([koerperT["t" + t], null]);
      const iv = koerperT["t" + t].toNonIndexed(); uvKonst(iv, ATLAS.innen); iv.applyMatrix4(new THREE.Matrix4().makeScale(0.96, 1, 1)); TU[t].innen.push([iv, null]);   // Tür-Innenverkleidung
    });

    // --- Front: Splitter-Lippe, große Einlässe mit Lamelle, Scheinwerfer mit Y-Signatur ---
    {
      // Lippe folgt dem Grundriss der Front (nur 2-3 cm Überstand, nicht breiter als die Karosserie)
      const sh = new THREE.Shape(), xs = []; for (let x = -0.78; x <= 0.781; x += 0.0975) xs.push(x);
      xs.forEach((x, i) => { const h = treffer(V3(x, 0.215, 3), V3(0, 0, -1)), z = (h ? h.p.z : 1.8) + 0.02 * (1 - Math.abs(x) / 1.6); i ? sh.lineTo(x, z) : sh.moveTo(x, z); });
      sh.lineTo(0.78, 1.72); sh.lineTo(-0.78, 1.72); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false }); g.rotateX(PI / 2); g.translate(0, 0.19, 0);
      K.dunkel.push([g, null]);
    }
    const VORN = V3(0, 0, -1);
    [-1, 1].forEach(sd => {
      projViereck(V3(sd * 0.27, 0.19, 3), V3(sd * 0.6, 0.19, 3), V3(sd * 0.62, 0.38, 3), V3(sd * 0.32, 0.35, 3), VORN, 4).forEach(g => ins(K.innen, g, null, ATLAS.gitterSchmal));
      const a = treffer(V3(sd * 0.29, 0.28, 3), VORN), b = treffer(V3(sd * 0.6, 0.3, 3), VORN), c = treffer(V3(sd * 0.45, 0.2, 3), VORN), d = treffer(V3(sd * 0.48, 0.36, 3), VORN);
      if (a && b) K.dunkel.push(stab(a.p.add(V3(0, 0, 0.012)), b.p.add(V3(0, 0, 0.012)), 0.03, 0.02, V3(0, 1, 0)));          // waagrechte Lamelle
      if (c && d) K.dunkel.push(stab(c.p.add(V3(0, 0, 0.012)), d.p.add(V3(0, 0, 0.012)), 0.025, 0.02, V3(0, 0, 1)));       // senkrechter Steg
    });
    projViereck(V3(-0.25, 0.19, 3), V3(0.25, 0.19, 3), V3(0.25, 0.34, 3), V3(-0.25, 0.34, 3), VORN, 2).forEach(g => ins(K.innen, g, null, ATLAS.gitterSchmal));
    const RUNTER = V3(0, -1, 0), linsen = [];
    const seg = (x1, z1, x2, z2, w, liste) => { const a = oben(x1, z1, 0.012), b = oben(x2, z2, 0.012); liste.push(stab(a.p, b.p, w, 0.006, a.n.clone().add(b.n).normalize())); };
    [-1, 1].forEach(sd => {
      const I = [0.33, 2.03], O = [0.8, 1.84], H = [0.03, -0.11];     // innen-vorn, außen-vorn, Tiefe nach hinten
      const P = (k, q) => [sd * (I[0] + (O[0] - I[0]) * k + H[0] * q), I[1] + (O[1] - I[1]) * k + H[1] * q];
      const v3 = ([x, z]) => V3(x, 3, z);
      linsen.push([projDreieck(v3(P(0, 0)), v3(P(1, 0)), v3(P(0, 1)), RUNTER, 3), null], [projDreieck(v3(P(1, 1)), v3(P(0, 1)), v3(P(1, 0)), RUNTER, 3), null]);
      for (let k = 0; k < 3; k++) seg(...P(0.04 + k * 0.31, 0.82), ...P(0.04 + (k + 1) * 0.31, 0.82), 0.013, K.front);   // obere Leiste
      seg(...P(0.5, 0.45), ...P(0.88, 0.45), 0.015, K.front);                                                              // Y-Stiel
      seg(...P(0.5, 0.45), ...P(0.26, 0.1), 0.015, K.front); seg(...P(0.5, 0.45), ...P(0.26, 0.8), 0.015, K.front);         // Y-Arme
      // kleine weiße Seitenmarkierungen vorn und hinten
      ins(K.innen, new B(0.012, 0.025, 0.09), M4(seite(sd, 0.43, 1.62, 0.004).x, 0.43, 1.62), ATLAS.weiss);
      ins(K.innen, new B(0.012, 0.025, 0.09), M4(seite(sd, 0.47, -1.93, 0.004).x, 0.47, -1.93), ATLAS.weiss);
    });
    K.glas.push(...linsen);

    // --- Seite: Lufteinlass hinter der Tür mit waagrechten Lamellen, scharfer schwarzer Schweller, Türgriff, Spiegel ---
    [-1, 1].forEach(sd => {
      const R = V3(-sd, 0, 0), q = (y, z) => V3(sd * 2, y, z);
      [0.36, 0.5, 0.64].forEach(y => {
        const a = seite(sd, y, einlassVorn(y) - 0.03, 0.006), b = seite(sd, y, EIN_H + 0.02, 0.006);
        K.dunkel.push(stab(a, b, 0.016, 0.008, V3(0, 1, 0)));
      });
      const za = ZV - RA - 0.02, zb = ZH + RA + 0.02, a = seite(sd, 0.17, za), b = seite(sd, 0.17, zb);
      K.dunkel.push(stab(a.add(V3(sd * 0.012, 0, 0)), b.add(V3(sd * 0.012, 0, 0)), 0.065, 0.018, V3(sd, 0, 0)));      // Schweller-Blatt
      ins(K.innen, new B(0.008, 0.01, 0.12), M4(b.x + sd * 0.01, 0.19, -0.86), ATLAS.silber);                     // schmale silberne Markierung
      // Türgriff: schmal, waagrecht, eingelassen
      const tg = seite(sd, 0.66, -0.42, 0.002); TU[sd > 0 ? 1 : 0].dunkel.push([new B(0.008, 0.018, 0.17), M4(tg.x, tg.y, tg.z)]);
      // Spiegel an der Tür
      const sp = V3(sd * 0.97, 0.87, 0.68), fuss = V3(sd * 0.83, 0.8, 0.74);
      const t = TU[sd > 0 ? 1 : 0];
      t.lack.push([new THREE.SphereGeometry(1, 12, 8), M4(sp.x, sp.y, sp.z, 0, sd * 0.15, 0, 0.12, 0.06, 0.08)]);
      t.dunkel.push(stab(fuss, V3(sp.x - sd * 0.07, sp.y - 0.02, sp.z), 0.03, 0.03));
      t.dunkel.push([new THREE.CircleGeometry(1, 12), M4(sp.x, sp.y, sp.z - 0.075, 0, PI + sd * 0.15, 0, 0.105, 0.05, 1)]);
    });

    // --- Heck: Flügel auf zwei Stützen, Lamellen, Mittelfinne, Waben-Gitter, Sechseck-Endrohre, Rückleuchten-Band, Diffusor ---
    {
      const yF = 1.0, zF = -2.025, tief = 0.3;                                                                     // dünnes Blatt über der Heckkante
      K.dunkel.push(box(1.6, 0.016, tief, 0, yF, zF, -0.05));
      [-1, 1].forEach(sd => {
        K.dunkel.push([new B(0.1, 0.014, tief), M4(sd * 0.84, yF - 0.012, zF, -0.05, 0, sd * -0.3)]);              // Enden leicht nach unten
        K.dunkel.push([new B(0.012, 0.05, tief * 0.8), M4(sd * 0.89, yF - 0.04, zF)]);                             // kleine Endplatten
        const f = oben(sd * 0.2, zF + 0.02, 0, true);
        K.dunkel.push(stab(f.p, V3(sd * 0.2, yF - 0.01, zF + 0.02), 0.07, 0.018, V3(1, 0, 0)));                    // kurze, schlanke Stütze
      });
      if (Q.lamellen) for (let z = -0.82; z > -1.9; z -= Q.lamellen) [-1, 1].forEach(sd => { const a = oben(sd * 0.1, z, 0.002, true), b = oben(sd * 0.46, z, 0.002, true); K.dunkel.push(stab(a.p, b.p, 0.032, 0.008, a.n)); });
      // Mittelfinne: vom Dach in die Motorabdeckung
      let vor = null;
      for (let z = -0.9; z >= -1.8; z -= 0.15) { const p = oben(0, z, 0.008, true).p; if (vor) K.lack.push(stab(vor, p, 0.09, 0.022, V3(0, 1, 0))); vor = p; }   // flacher Mittelrücken
      // Heckfläche (kurz, oben nach innen geneigt): Teile sitzen auf der schrägen Ebene z = zFl(y)
      const HF = (x, y, ab) => M4(x, y, zFl(y) - (ab || 0), NEIG);
      { const g = new THREE.PlaneGeometry(1.06, 0.36); g.rotateY(PI); ins(K.innen, g, HF(0, 0.65, 0.006), ATLAS.gitter); }   // Waben-Gitter über die ganze Breite
      [-1, 1].forEach(sd => {
        // kräftige schwarze Eck-Keile, nach innen zeigend
        const sh = new THREE.Shape(); [[0.56, 0.18], [0.7, 0.18], [0.7, -0.2], [0.6, -0.2], [0.4, -0.05]].forEach(([x, y], i) => i ? sh.lineTo(sd * x, y) : sh.moveTo(sd * x, y)); sh.closePath();
        const g = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }); g.translate(0, 0, -0.04);
        K.dunkel.push([g, HF(0, 0.65)]);
        // Rückleuchte: schmal, dunkelrot, Y/Pfeil nach innen, außen im Band, etwas um die Ecke
        const yl = 0.848, zl = zFl(yl) - 0.03;
        K.rueck.push(stab([sd * 0.72, yl, zl], [sd * 0.56, yl, zl], 0.02, 0.016, V3(0, 0, -1)));
        K.rueck.push(stab([sd * 0.56, yl, zl], [sd * 0.48, yl + 0.024, zl], 0.014, 0.016, V3(0, 0, -1)));
        K.rueck.push(stab([sd * 0.56, yl, zl], [sd * 0.48, yl - 0.024, zl], 0.014, 0.016, V3(0, 0, -1)));
        K.rueck.push(stab([sd * 0.745, yl, zl + 0.01], [sd * 0.79, yl, zl + 0.16], 0.018, 0.016, V3(sd, 0, 0)));
        K.dunkel.push(stab([sd * 0.73, yl, zl + 0.02], [sd * 0.775, yl, zl + 0.17], 0.075, 0.02, V3(sd, 0, 0)));   // Band um die Ecke
        // große Sechseck-Endrohre (ca. 15 cm), hoch im Gitter, links und rechts vom Kennzeichen
        const ex = sd * 0.3, ey = 0.62, ez = zFl(ey);
        { const g = new THREE.CylinderGeometry(0.078, 0.078, 0.18, 6, 1, true); g.rotateX(PI / 2); K.dunkel.push([g, M4(ex, ey, ez - 0.04, 0, 0, PI / 6)]); }
        { const g = new THREE.RingGeometry(0.062, 0.08, 6); g.rotateY(PI); ins(K.innen, g, M4(ex, ey, ez - 0.131, 0, 0, PI / 6), ATLAS.silber); }
        { const g = new THREE.CircleGeometry(0.063, 6); g.rotateY(PI); ins(K.innen, g, M4(ex, ey, ez - 0.07, 0, 0, PI / 6), ATLAS.schwarz); }
        ins(K.innen, new B(0.07, 0.03, 0.01), M4(sd * 0.68, 0.34, HZ - 0.006), ATLAS.weiss);                          // kleiner weißer Rückstrahler an der Ecke
      });
      K.dunkel.push([new B(1.5, 0.07, 0.04), HF(0, 0.848, 0.012)]);                                                 // dünnes schwarzes Band, Mitte als Schlitz
      K.lack.push([new B(0.46, 0.13, 0.03), HF(0, 0.52, 0.012)]);                                                   // glatte Fläche im matten Lack (kein Kennzeichen am Lambo)
      // großer Diffusor mit senkrechten, nach hinten ansteigenden Finnen
      K.dunkel.push(box(1.32, 0.14, 0.05, 0, 0.33, HZ - 0.005));
      K.dunkel.push(box(1.36, 0.02, 0.5, 0, 0.215, HZ + 0.16, 0.22));
      for (let i = 0; i < 7; i++) K.dunkel.push(box(0.018, 0.12, 0.42, -0.54 + i * 0.18, 0.25, HZ + 0.12, 0.22));
    }
    // Unterboden und Radhäuser
    ins(K.innen, new B(1.5, 0.02, 4.2), M4(0, 0.16, 0), ATLAS.schwarz);
    [ZV, ZH].forEach(zw => [-1, 1].forEach(sd => { const g = new THREE.CylinderGeometry(RA - 0.006, RA - 0.006, 0.5, 16, 1, true, 0, PI); g.rotateZ(PI / 2); ins(K.innen, g, M4(sd * 0.72, RY, zw), ATLAS.schwarz); }));

    // --- Innenraum: schwarze Schalensitze mit roter Naht, rote Gurte, schwarzes Armaturenbrett, Lenkrad unten abgeflacht ---
    ins(K.innen, new B(1.7, 0.03, 1.9), M4(0, 0.2, -0.05), ATLAS.schwarz);
    ins(K.innen, new B(1.6, 0.6, 0.05), M4(0, 0.5, -0.74));
    [-1, 1].forEach(sd => {
      const x = sd * 0.36;
      ins(K.innen, new B(0.46, 0.1, 0.5), M4(x, 0.27, -0.14), ATLAS.sitz);
      ins(K.innen, new B(0.46, 0.62, 0.12), M4(x, 0.6, -0.45, -0.28), ATLAS.sitz);
    });
    if (Q.innen) {
      ins(K.innen, new B(1.6, 0.4, 0.06), M4(0, 0.44, 0.82));
      ins(K.innen, new B(1.62, 0.13, 0.36), M4(0, 0.69, 0.62, 0.12));
      ins(K.innen, new B(0.24, 0.24, 1.0), M4(0, 0.32, 0.12));
      [-1, 1].forEach(sd => {
        const x = sd * 0.36, lehne = M4(x, 0.6, -0.45, -0.28), L = (lx, ly, lz) => lehne.clone().multiply(M4(lx, ly, lz));
        [-1, 1].forEach(q => { ins(K.innen, new B(0.07, 0.1, 0.48), M4(x + q * 0.22, 0.32, -0.14), ATLAS.sitz); ins(K.innen, new B(0.08, 0.52, 0.16), L(q * 0.22, -0.02, 0.03), ATLAS.sitz); });
        ins(K.innen, new B(0.26, 0.17, 0.1), L(0, 0.38, 0.01), ATLAS.sitz);
        ins(K.innen, new B(0.012, 0.5, 0.004), L(-0.13, -0.02, 0.066), ATLAS.rot); ins(K.innen, new B(0.012, 0.5, 0.004), L(0.13, -0.02, 0.066), ATLAS.rot);   // rote Akzente
        { const [g, m] = stab(new THREE.Vector3().setFromMatrixPosition(L(sd * 0.15, 0.24, 0.075)), V3(x - sd * 0.17, 0.34, -0.26), 0.045, 0.006); ins(K.innen, g, m, ATLAS.rot); }   // roter Gurt
      });
      const lenkM = M4(0.36, 0.72, 0.36, 0.32, PI, 0);
      { const g = new THREE.TorusGeometry(0.16, 0.02, 6, 20, PI * 1.62); g.rotateZ(-PI * 0.31 + PI); ins(K.innen, g, lenkM, ATLAS.schwarz); }
      ins(K.innen, new B(0.2, 0.034, 0.03), lenkM.clone().multiply(M4(0, -0.135, 0)), ATLAS.schwarz);                 // flacher Boden
      ins(K.innen, new B(0.08, 0.08, 0.045), lenkM, ATLAS.schwarz);
      [-1, 1].forEach(q => ins(K.innen, new B(0.12, 0.022, 0.015), lenkM.clone().multiply(M4(q * 0.08, -0.01, 0)), ATLAS.schwarz));
      ins(K.innen, new B(0.018, 0.012, 0.012), lenkM.clone().multiply(M4(0, 0.16, 0.005)), ATLAS.rot);
    }

    // --- Meshes: Körper geschlossen (Türen eingeschmolzen, weniger Draw Calls) und offen (Türen eigenständig) ---
    const zuGeo = {}, aufGeo = {}, kMesh = {};
    const MATS = { lack: M.lack, dunkel: M.dunkel, glas: M.glas, innen: M.innen, front: M.front, rueck: M.rueck };
    Object.keys(K).forEach(n => {
      const tl = TU[0][n] ? TU[0][n].concat(TU[1][n]) : [];
      const kopie = l => l.map(([g, m]) => [g.clone(), m]);
      aufGeo[n] = tl.length ? W.merk(verschmelzen(kopie(K[n]))) : null;
      zuGeo[n] = W.merk(verschmelzen(K[n].concat(kopie(tl))));
      const me = new THREE.Mesh(zuGeo[n], MATS[n]); me.castShadow = n !== "glas"; me.name = n; if (n === "glas") me.renderOrder = 2; koerper.add(me); kMesh[n] = me;
    });
    // Scherentüren: drehen um das vordere Scharnier nach oben
    const tueren = [-1, 1].map(sd => {
      const tl = TU[sd > 0 ? 1 : 0];
      const piv = new THREE.Group(); piv.position.set(sd * 0.86, 0.62, ZT1); koerper.add(piv); piv.visible = false;
      const t = new THREE.Group(); t.position.set(-sd * 0.86, -0.62, -ZT1); piv.add(t);
      Object.keys(tl).forEach(n => { if (!tl[n].length) return; const me = new THREE.Mesh(W.merk(verschmelzen(tl[n])), MATS[n]); me.castShadow = n !== "glas"; if (n === "glas") me.renderOrder = 2; t.add(me); });
      return piv;
    });
    [koerperT, kabineT].forEach(o => Object.keys(o).forEach(k => { if (k !== "alle") o[k].dispose(); }));
    koerperT.alle.dispose(); kabineT.alle.dispose();
    let tuerOffen = false;
    function tuerZustand(offen) {
      if (offen === tuerOffen) return; tuerOffen = offen;
      Object.keys(kMesh).forEach(n => { if (aufGeo[n]) kMesh[n].geometry = offen ? aufGeo[n] : zuGeo[n]; });
      tueren.forEach(t => { t.visible = offen; });
    }
    // --- Unterboden-Leuchten (türkis, beim Boost) ---
    const unterLicht = new THREE.Mesh(W.merk(new B(1.5, 0.02, 3.2)), M.tuerkis); unterLicht.position.y = 0.13; unterLicht.visible = false; koerper.add(unterLicht);

    // --- Räder (instanziert: 1 Draw Call für Reifen + Felgen + Scheiben, 1 für die Bremssättel) ---
    // 20-Zoll-Schmiedefelge glänzend schwarz, 5 Y-Doppelspeichen, Niederquerschnitt-Reifen, schlichte Nabenkappe
    const TW = 0.27, AX = TW / 2, RF = 0.256;
    const radGeo = (() => {
      const t = [], ax = V3(1, 0, 0), n = Q.rad;
      const p = Q.einfach ? [V2(RR, -AX), V2(RR, AX), V2(RF + 0.006, AX)] : [V2(RF + 0.006, -AX), V2(RR - 0.014, -AX), V2(RR, -AX + 0.035), V2(RR, AX - 0.035), V2(RR - 0.014, AX), V2(RF + 0.006, AX), V2(RF + 0.006, AX - 0.03)];
      const reifen = new THREE.LatheGeometry(p, n); reifen.rotateZ(-PI / 2); t.push([reifen, null, "#17181b"]);
      if (!Q.einfach) { const g = new THREE.CylinderGeometry(RF, RF, TW - 0.03, n, 1, true); g.rotateZ(PI / 2); innenSeite(g); t.push([g, M4(-0.01, 0, 0), "#0c0d10"]); }        // Felgenbett
      { const g = new THREE.RingGeometry(RF - 0.03, RF + 0.007, n, 1); g.rotateY(PI / 2); t.push([g, M4(AX - 0.012, 0, 0), "#0b0c0f"]); }                  // Felgenhorn
      { const g = new THREE.CircleGeometry(0.19, n); g.rotateY(PI / 2); t.push([g, M4(AX - 0.135, 0, 0), "#26292e"]); }                                   // Bremsscheibe
      { const g = new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12); g.rotateZ(PI / 2); t.push([g, M4(AX - 0.07, 0, 0), "#0b0c0f"]); }                   // Nabe
      { const g = new THREE.CircleGeometry(0.036, 12); g.rotateY(PI / 2); t.push([g, M4(AX - 0.043, 0, 0), "#2b2f36"]); }                                  // schlichte Kappe
      const xs = r => AX - 0.07 + (r / RF) * 0.056;   // konkave Felge: innen tiefer
      // 5 Paare Y-Doppelspeichen (10 dünne Speichen), viel Luft dazwischen, damit der rote Sattel gut zu sehen ist
      const paare = 5;
      for (let i = 0; i < paare; i++) {
        const a = i * TAU / paare, P = (r, w) => V3(xs(r), Math.cos(a + w) * r, Math.sin(a + w) * r);
        if (Q.einfach) { t.push(stab(P(0.06, 0), P(RF - 0.004, 0), 0.05, 0.026, ax).concat("#0b0c0f")); continue; }
        t.push(stab(P(0.065, 0), P(0.105, 0), 0.034, 0.03, ax).concat("#0b0c0f"));
        [-1, 1].forEach(w => {
          t.push(stab(P(0.1, 0), P(0.17, w * 0.1), 0.017, 0.026, ax).concat("#0b0c0f"));
          t.push(stab(P(0.165, w * 0.1), P(RF - 0.004, w * 0.13), 0.015, 0.024, ax).concat("#0b0c0f"));
        });
      }
      return W.merk(verschmelzenFarbig(t, srgb));
    })();
    const sattelGeo = (() => {   // Sattel hinter der Achse, zwischen Scheibe und Speichen
      const t = [], x = AX - 0.105, r = 0.175;
      for (let k = 0; k < 3; k++) { const a0 = -0.55 + k * 0.37, a1 = a0 + 0.37; t.push(stab(V3(x, Math.sin(a0) * r, -Math.cos(a0) * r), V3(x, Math.sin(a1) * r, -Math.cos(a1) * r), 0.05, 0.075, V3(1, 0, 0))); }
      return W.merk(verschmelzen(t));
    })();
    const radIM = new THREE.InstancedMesh(radGeo, M.rad, 4), sattelIM = new THREE.InstancedMesh(sattelGeo, M.gelb, 4);
    [radIM, sattelIM].forEach(im => { im.castShadow = true; im.frustumCulled = false; modell.add(im); });
    const raeder = [[0.825, ZV, true], [-0.825, ZV, true], [0.8, ZH, false], [-0.8, ZH, false]].map(([x, z, vorn]) => {
      const lenk = new THREE.Group(); lenk.position.set(x, RY, z); modell.add(lenk);
      const spin = new THREE.Group(); lenk.add(spin);
      return { lenk, spin, vorn, x, z };
    });
    const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), mFlip = new THREE.Matrix4().makeRotationY(PI), mRotX = new THREE.Matrix4().makeRotationX(PI), mRotZ = new THREE.Matrix4().makeRotationZ(PI);
    function raederSync() {
      raeder.forEach((r, i) => {
        const sd = Math.sign(r.x), breit = r.vorn ? 0.245 / TW : 0.305 / TW, gr = r.vorn ? 1 : 1.03;
      const sRot = r.vorn ? (sd > 0 ? null : mRotZ) : (sd > 0 ? mRotX : mFlip);   // Sattel vorn hinter, hinten vor der Achse – nur Drehungen, keine negative Skalierung
        r.lenk.updateMatrix(); r.spin.updateMatrix();
        mA.multiplyMatrices(r.lenk.matrix, r.spin.matrix); if (sd < 0) mA.multiply(mFlip);
        mA.multiply(mB.makeScale(breit, gr, gr)); radIM.setMatrixAt(i, mA);
        mA.copy(r.lenk.matrix); if (sRot) mA.multiply(sRot); mA.multiply(mB.makeScale(breit, gr, gr)); sattelIM.setMatrixAt(i, mA);
      });
      radIM.instanceMatrix.needsUpdate = true; sattelIM.instanceMatrix.needsUpdate = true;
    }
    raederSync();

    // --- Boost-Flammen aus den beiden Sechseck-Endrohren ---
    const AUS = [[-0.36, 0.6, HZ - 0.12], [0.36, 0.6, HZ - 0.12]];
    const flMat = flammenMat(W, "#e8ffff", "#ff8a3d"), flKern = flammenMat(W, "#ffffff", "#5ff0ff");
    const flG = W.merk(new THREE.ConeGeometry(0.1, 0.9, 14, 1, true)); flG.rotateX(-PI / 2); flG.translate(0, 0, -0.45);
    const flammen = [];
    AUS.forEach(([x, y, z]) => {
      const a = new THREE.Mesh(flG, flMat); a.position.set(x, y, z); a.visible = false; koerper.add(a);
      const b = new THREE.Mesh(flG, flKern); b.scale.set(0.55, 0.55, 0.7); a.add(b);
      flammen.push(a);
    });

    // --- Zustand / API ---
    let tuerK = 0, tuerSoll = 0, boostK = 0, zeit = 0, lichtAn = true;
    root.userData.fahrzeugArt = "lambo";
    root.userData.laenge = LAENGE; root.userData.breite = 1.93 * s; root.userData.radR = RR * s;
    root.userData.raederLokal = raeder.map(r => new THREE.Vector3(r.x * s, 0, r.z * s));
    root.userData.auspuffLokal = AUS.map(([x, y, z]) => new THREE.Vector3(x * s, y * s, (z + 0.03) * s));
    root.userData.frontLokal = new THREE.Vector3(0, 0.45 * s, (ZN + 0.04) * s);
    root.userData.sitzLokal = new THREE.Vector3(0.36 * s, 0.32 * s, -0.14 * s);   // Fahrersitz (links)
    root.koerper = koerper; root.raeder = raeder; root.materialien = M; root.nachtMats = [M.front, M.rueck];
    root.lenken = w => { raeder.forEach(r => { if (r.vorn) r.lenk.rotation.y = w; }); raederSync(); return root; };
    root.rollen = strecke => { const a = strecke / (RR * s); raeder.forEach(r => { r.spin.rotation.x += a; }); raederSync(); return root; };
    root.tueren = k => { tuerSoll = klemme(k, 0, 1); return root; };
    root.licht = an => { lichtAn = !!an; M.front.emissiveIntensity = an ? 7 : 0.15; M.rueck.emissiveIntensity = an ? 5 : 0.3; return root; };
    root.bremslicht = k => { M.rueck.emissiveIntensity = (lichtAn ? 5 : 0.3) + k * 6; return root; };
    root.boost = k => { boostK = klemme(k, 0, 1); return root; };
    root.neigen = (roll, nick) => { koerper.rotation.z = roll; koerper.rotation.x = nick; return root; };
    root.update = dt => {
      zeit += dt;
      tuerK += (tuerSoll - tuerK) * Math.min(1, dt * 4);
      if (tuerSoll === 0 && tuerK < 0.003) tuerK = 0;
      tuerZustand(tuerK > 0);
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
    // sichtbare Dreiecke und Draw Calls (zum Prüfen des Budgets)
    root.statistik = () => {
      let dreiecke = 0, drawCalls = 0;
      root.traverseVisible(o => { if (!o.isMesh) return; const n = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; dreiecke += o.isInstancedMesh ? n * o.count : n; drawCalls++; });
      return { dreiecke, drawCalls };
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
    }, {
      // Fahrgefühl (Arcade): Anfahr-Schub, Lenk-Tempo, Heck-Schwung, Federung der Karosserie, Boost-Schub
      kick: 0, lenkRate: 10, angRate: board ? 7 : 9, driftSchwung: 1, rollK: board ? 0.12 : 0.05, rollMax: 0.12, nickK: 0.012, nickMax: 0.05,
      feder: 0, daempf: 12, boostKick: 0, boostFov: board ? 9 : 11, boostShake: 0.08, tankAb: 2.6, tankAuf: 4.5, prall: 0.3, radLenk: 0.5
    }, o.physik || {});
    const fx = o.effekte || null;
    const kollision = o.kollisionTest || (() => false);
    const boden = o.boden || (() => 0);
    const vel = new THREE.Vector2(), fwd = new THREE.Vector2(), lat = new THREE.Vector2();
    const position = new THREE.Vector3().copy(fz.position);
    let yaw = fz.rotation.y, angV = 0, vF = 0, vFalt = 0, drift = 0, boostTank = 1, boostAn = false, boostK = 0, lenkW = 0, zeit = 0, staubT = 0, crashT = 0, roll = 0, nick = 0, driftZeit = 0, rollV = 0, nickV = 0;
    const hoerer = {};
    const sende = (n, d) => (hoerer[n] || []).forEach(f => { try { f(d); } catch (e) { } });
    // Spuren und Speed-Lines kommen in die Szene, sobald es eine gibt
    const spuren = spurenBauen(board ? { breite: 0.22 * L / 1.15, farbe: "#3ff3e6", alpha: 0.55, additiv: true, leben: 1.6, max: 260 } : { breite: 0.26 * L / 4.2 * 1.0 + 0.0, farbe: "#30333f", alpha: 0.42, leben: 7, max: 900 });
    const sl = speedLinesBauen(board ? 22 : 34);
    let szene = o.scene || null;
    function szeneSichern() { if (!szene) { let p = fz; while (p.parent) p = p.parent; if (p.isScene) szene = p; } if (szene && !spuren.mesh.parent) { szene.add(spuren.mesh); szene.add(sl.lines); } }
    const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3();
    const weltPunkt = (lok, out) => out.copy(lok).applyAxisAngle(THREE.Object3D.DefaultUp, yaw).add(position);
    // Mittellinie (vorn, Mitte, hinten) und die vier Ecken (etwas eingerückt), damit auch die Flanken an Wänden anstoßen
    const halbB = (fz.userData.breite || L * 0.43) * 0.42;
    function blockiert(x, z) {
      const f = L * 0.42, fe = L * 0.36, bx = lat.x * halbB, bz = lat.y * halbB;
      return kollision(x, z) || kollision(x + fwd.x * f, z + fwd.y * f) || kollision(x - fwd.x * f, z - fwd.y * f) ||
        kollision(x + fwd.x * fe + bx, z + fwd.y * fe + bz) || kollision(x + fwd.x * fe - bx, z + fwd.y * fe - bz) ||
        kollision(x - fwd.x * fe + bx, z - fwd.y * fe + bz) || kollision(x - fwd.x * fe - bx, z - fwd.y * fe - bz);
    }
    // Gelände unter Mitte, Front, Heck und beiden Seiten; Höhe weich nachgeführt, aber nie unter der Oberfläche
    const hang = { y: null, n: 0, r: 0 };
    fz.rotation.order = "YXZ";
    function bodenLage(dt) {
      const px = position.x, pz = position.z, fL = L * 0.47, fB = halbB * 1.15;
      const hV = boden(px + fwd.x * fL, pz + fwd.y * fL) || 0, hH = boden(px - fwd.x * fL, pz - fwd.y * fL) || 0;
      const hR = boden(px + lat.x * fB, pz + lat.y * fB) || 0, hL = boden(px - lat.x * fB, pz - lat.y * fB) || 0;
      // Neigung (Nicken/Rollen) weich nachführen
      const k = dt > 0 ? 1 - Math.exp(-dt * 10) : 1;
      hang.n += (Math.atan2(hV - hH, 2 * fL) - hang.n) * k; hang.r += (Math.atan2(hR - hL, 2 * fB) - hang.r) * k;
      // Höhe: die geneigte Unterseite muss an Mitte, Front, Heck, Seiten und allen vier Ecken über dem Boden liegen
      const tn = Math.tan(hang.n), tr = Math.tan(hang.r);
      let soll = boden(px, pz) || 0;
      for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
        if (!a && !c) continue;
        const h = a && !c ? (a > 0 ? hV : hH) : c && !a ? (c > 0 ? hR : hL) : (boden(px + fwd.x * fL * a + lat.x * fB * c, pz + fwd.y * fL * a + lat.y * fB * c) || 0);
        const y = h - tn * fL * a - tr * fB * c; if (y > soll) soll = y;
      }
      if (hang.y === null || dt <= 0) hang.y = soll;
      hang.y += (soll - hang.y) * (1 - Math.exp(-dt * 14));
      if (hang.y < soll) hang.y = soll;   // bergauf sofort mit: nie im Sand
      position.y = hang.y;
    }
    function update(dt, sx, sy, boost) {
      dt = klemme(dt || 0, 0, 0.05); if (dt <= 0) return api;
      szeneSichern();
      zeit += dt; sx = klemme(sx || 0, -1, 1); sy = klemme(sy || 0, -1, 1);
      fwd.set(Math.sin(yaw), Math.cos(yaw)); lat.set(Math.cos(yaw), -Math.sin(yaw));
      vF = vel.dot(fwd); let vL = vel.dot(lat);
      // Boost
      const willBoost = !!boost && boostTank > 0.02 && sy >= -0.1;
      if (willBoost && !boostAn) {
        sende("boost", { an: true }); if (fx) { fx.fovKick(P.boostFov, 0.7); fx.shake(P.boostShake, 0.35); }
        if (vF > -0.05 * L) { vF += P.boostKick; nickV -= P.boostKick / L * 0.9; }   // Turbo-Tritt: spürbarer Schub nach vorn, Nase hebt sich
      }
      if (!willBoost && boostAn) sende("boost", { an: false });
      boostAn = willBoost;
      boostTank = klemme(boostTank + (boostAn ? -dt / P.tankAb : dt / P.tankAuf), 0, 1);
      boostK += ((boostAn ? 1 : 0) - boostK) * Math.min(1, dt * 6);
      const vMax = mix(P.vMax, P.vBoost, boostK);
      // Gas / Bremse
      let bremst = false;
      if (sy > 0.05) { if (vF < -0.2) { vF += P.bremse * sy * dt; bremst = true; } else { const lo = 1 - klemme(vF / P.vMax, 0, 1); vF += P.beschl * sy * dt * (1 - 0.6 * klemme(vF / vMax, 0, 1)) * (1 + P.kick * lo * lo); } }
      else if (sy < -0.05) { if (vF > 0.2) { vF -= P.bremse * -sy * dt; bremst = true; } else vF = Math.max(-P.vRueck, vF - P.beschl * 0.6 * -sy * dt); }
      if (boostAn) vF += P.beschl * 1.4 * dt;
      vF -= vF * P.rollWid * dt * (Math.abs(sy) < 0.05 ? 1.6 : 1);
      if (vF > vMax) vF = mix(vF, vMax, Math.min(1, dt * 3));
      // Lenkung + Driften
      const t01 = klemme(Math.abs(vF) / P.vMax, 0, 1.6);
      const driftWunsch = Math.abs(sx) > 0.55 && vF > P.vMax * P.driftAb ? 1 : 0;
      drift += (driftWunsch - drift) * Math.min(1, dt * (driftWunsch ? 3 : 2.2));
      lenkW += (sx - lenkW) * Math.min(1, dt * P.lenkRate);
      const lenkKraft = klemme(Math.abs(vF) / (P.vMax * 0.2), 0, 1) * (1 - 0.32 * klemme(t01, 0, 1)) * (1 + drift * 0.45);
      const zielAng = -lenkW * P.lenk * lenkKraft * Math.sign(vF || 1);
      angV += (zielAng - angV) * Math.min(1, dt * P.angRate);
      const yawAlt = yaw, frei0 = !blockiert(position.x, position.z);
      yaw += angV * dt;
      fwd.set(Math.sin(yaw), Math.cos(yaw)); lat.set(Math.cos(yaw), -Math.sin(yaw));
      if (frei0 && blockiert(position.x, position.z)) { yaw = yawAlt; angV *= -0.2; }   // nicht in die Wand hineindrehen (sonst klemmt das Auto)
      // seitliche Haftung
      vL *= Math.exp(-mix(P.griff, P.griffDrift, drift) * dt);
      if (drift > 0.3) vL += -lenkW * vF * 0.16 * drift * dt * 4 * P.driftSchwung;   // Heck schwingt aus
      fwd.set(Math.sin(yaw), Math.cos(yaw)); lat.set(Math.cos(yaw), -Math.sin(yaw));
      vel.set(fwd.x * vF + lat.x * vL, fwd.y * vF + lat.y * vL);
      // Bewegen + Kollision (mit Gleiten an Wänden)
      const nx = position.x + vel.x * dt, nz = position.z + vel.y * dt;
      crashT -= dt;
      if (!frei0 || !blockiert(nx, nz)) { position.x = nx; position.z = nz; }   // steckt es schon fest (z. B. nach dem Einsteigen), darf es frei herausfahren
      else {
        const wucht = vel.length();
        if (!blockiert(nx, position.z)) { position.x = nx; vel.y *= -0.2; vel.x *= 0.7; }
        else if (!blockiert(position.x, nz)) { position.z = nz; vel.x *= -0.2; vel.y *= 0.7; }
        else { vel.multiplyScalar(-P.prall); }
        if (wucht > P.vMax * 0.25 && crashT <= 0) {
          crashT = 0.35;
          const k = klemme(wucht / P.vMax, 0, 1.5);
          sende("crash", { wucht: k, x: position.x + fwd.x * L * 0.5, z: position.z + fwd.y * L * 0.5 });
          nickV += k * 1.6 * (vF >= 0 ? 1 : -1); rollV += (Math.random() - 0.5) * k * 1.2;   // Karosserie wippt nach
          if (fx) { fx.shake(0.05 + k * 0.1, 0.3 + k * 0.15); weltPunkt(fz.userData.frontLokal, tmpV); fx.partikel("glitzer", tmpV, { menge: 0.5 + k * 0.6, skala: L / 4.2 * (board ? 2.5 : 1) }); }   // sanft: leichtes Wackeln, Glitzer statt Funken
        }
      }
      vF = vel.dot(fwd);
      // Boden: das Fahrzeug liegt auf dem Gelände auf (Dünen, Sand) und neigt sich mit dem Hang; nie darin versunken
      bodenLage(dt);
      // Darstellung
      fz.position.copy(position); fz.rotation.y = yaw; fz.rotation.x = -hang.n; fz.rotation.z = hang.r;
      const beschl = (vF - vFalt) / dt; vFalt = vF;
      const rollZiel = klemme(-angV * vF / L * P.rollK, -P.rollMax, P.rollMax) * (board ? 2.2 : 1), nickZiel = klemme(-beschl / L * P.nickK, -P.nickMax, P.nickMax);
      if (P.feder > 0) {   // gefederte Karosserie: neigt sich in Kurven, taucht beim Bremsen ein, schwingt kurz nach
        rollV += ((rollZiel - roll) * P.feder - rollV * P.daempf) * dt; roll += rollV * dt;
        nickV += ((nickZiel - nick) * P.feder - nickV * P.daempf) * dt; nick += nickV * dt;
        roll = klemme(roll, -P.rollMax * 1.6, P.rollMax * 1.6); nick = klemme(nick, -P.nickMax * 1.8, P.nickMax * 1.8);
      } else {
        roll += (rollZiel - roll) * Math.min(1, dt * 6);
        nick += (nickZiel - nick) * Math.min(1, dt * 5);
      }
      fz.neigen(roll, nick + (board ? -0.05 * boostK : 0));
      fz.lenken(lenkW * P.radLenk); fz.rollen(vF * dt); fz.boost(boostK); fz.bremslicht(bremst ? 1 : 0);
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
    function setze(x, z, w) { position.set(x, boden(x, z) || 0, z); if (w !== undefined) yaw = w; vel.set(0, 0); vF = 0; angV = 0; kam.neu = true; fwd.set(Math.sin(yaw), Math.cos(yaw)); lat.set(Math.cos(yaw), -Math.sin(yaw)); hang.y = null; hang.n = hang.r = 0; bodenLage(0); fz.position.copy(position); fz.rotation.y = yaw; fz.rotation.x = -hang.n; fz.rotation.z = hang.r; ["b", 2, 3].forEach(i => spuren.punkt(i, 0, 0, 0, false)); }
    const api = {
      update, kamera, setze,
      on(n, f) { (hoerer[n] = hoerer[n] || []).push(f); return api; },
      get position() { return position; }, get yaw() { return yaw; }, get tempo() { return Math.abs(vF); }, get tempo01() { return klemme(Math.abs(vF) / P.vMax, 0, 1.5); },
      get boostTank() { return boostTank; }, get boost() { return boostK; }, get drift() { return drift; }, physik: P, spuren: spuren.mesh,
      // Anstoßen (Auto, Hindernis): n zeigt vom Hindernis weg. Geschwindigkeit wird zurückgeworfen, Karosserie wippt. Gibt die Aufprall-Wucht zurück.
      stoss(nx, nz, so) {
        so = so || {};
        const vn = vel.x * nx + vel.y * nz, prall = so.prall === undefined ? 0.6 : so.prall;
        if (vn < 0) { vel.x -= vn * (1 + prall) * nx; vel.y -= vn * (1 + prall) * nz; }
        const vn2 = vel.x * nx + vel.y * nz, mn = so.min || 0;
        if (vn2 < mn) { vel.x += (mn - vn2) * nx; vel.y += (mn - vn2) * nz; }
        const w = Math.max(0, -vn);
        if (so.dreh) angV += so.dreh;
        nickV += klemme(w / L, 0, 4) * 0.9 * (so.vorn === false ? -1 : 1); rollV += (Math.random() - 0.5) * klemme(w / L, 0, 4) * 0.8;
        vF = vel.dot(fwd);
        return w;
      },
      kameraZuruecksetzen(cam) { kam.neu = true; if (cam && kam.fov0 !== null) { cam.fov = kam.fov0; cam.updateProjectionMatrix(); } kam.fov0 = null; },
      dispose() { spuren.dispose(); if (sl.lines.parent) sl.lines.parent.remove(sl.lines); sl.geo.dispose(); sl.mat.dispose(); }
    };
    setze(position.x, position.z, yaw);
    return api;
  }

  // ======================================================================
  // Stadtautos (Verkehr): neun freundliche Autotypen, ohne Marken und Logos.
  // Gebaut in Metern (Front nach +z, Räder auf y = 0, Mitte des Autos über dem Ursprung).
  // Je Typ und Detailstufe gibt es genau 4 verschmolzene Geometrien = 4 Draw Calls pro Auto:
  //   lack  (Karosserie, Klarlack, Farbe pro Auto)       deko (Reifen, Felgen, Stoßfänger, Fahrer, Schilder: ein Textur-Atlas)
  //   glas  (getönt, transparent, spiegelt scene.environment)   licht (Scheinwerfer, Rücklichter, TAXI-Schild, Lichtbalken: leuchten nachts)
  // Material und Geometrie werden zwischen allen Autos geteilt (Cache), dispose() eines Autos gibt sie nicht frei.
  // ======================================================================
  const SA_FONT = '"Nunito", "Arial Rounded MT Bold", "Trebuchet MS", "Inter", "DejaVu Sans", sans-serif';
  const SA_SW = {
    reifen: "#454a5a", trim: "#6a7286", grill: "#58607a", stoss: "#d3dae4", chrom: "#f1f5fa", weiss: "#ffffff", unter: "#5d6578",
    innen: "#f3e4cc", sitz: "#ff8f7d", sitz2: "#7fd6e0", haut1: "#f6d0aa", haut2: "#c98e62", haut3: "#e9b48a",
    haar1: "#7a5238", haar2: "#f2c45f", haar3: "#4a4060", shirt1: "#ff7a6b", shirt2: "#4fb3ff", shirt3: "#7bdc9a", shirt4: "#ffd23f", shirt5: "#c792ff",
    waffel: "#e8b66e", kugel1: "#ff9ccf", kugel2: "#9ef0cf", kugel3: "#fff1c7", kirsche: "#ff4f7a",
    tuerkis: "#19c3b8", himmel: "#67c3ff", gelb: "#ffd23f", pink: "#ff8fc8", koralle: "#ff7b6b", gold: "#f2c14e", minze: "#7fe3b8", spiegel: "#d6ecff"
  };
  // Typen: Maße in Metern. belt = Gürtellinie (Oberkante Blech) über z, zA..zD = Frontscheibe unten/oben, Heckscheibe oben/unten.
  const SA_ARTEN = {
    kompakt: { name: "Kompakt-Flitzer", farbe: "#1fc8c0", L: 3.9, B: 1.76, H: 1.52, R: 0.31, tw: 0.2, yB: 0.3, achsen: [1.28, -1.3],
      belt: [[1.95, 0.62], [1.75, 0.74], [1.2, 0.86], [0.7, 0.92], [-1.5, 0.98], [-1.95, 0.94]], zA: 0.62, zB: -0.12, zC: -1.5, zD: -1.85,
      pfosten: [[-0.62, -0.72]], tueren: [0.58, -0.66], griffe: [-0.52], felge: "weiss", fahrerZ: -0.5, extra: "dachstreifen" },
    familie: { name: "Familien-SUV", farbe: "#5bbcff", L: 4.6, B: 1.9, H: 1.78, R: 0.38, tw: 0.25, yB: 0.42, achsen: [1.45, -1.42], nase: 0.9, heck: 0.94, wDach: 0.84,
      belt: [[2.3, 0.85], [2.05, 0.98], [1.3, 1.06], [0.9, 1.08], [-2.0, 1.12], [-2.3, 1.1]], zA: 0.85, zB: 0.2, zC: -1.95, zD: -2.2,
      pfosten: [[-0.6, -0.72], [-1.62, -1.74]], tueren: [0.8, -0.66, -1.62], griffe: [-0.5, -1.5], felge: "silber", fahrerZ: -0.25, extra: "suv" },
    taxi: { name: "Taxi", farbe: "#ffd23f", L: 4.6, B: 1.8, H: 1.48, R: 0.32, tw: 0.22, yB: 0.3, achsen: [1.42, -1.38],
      belt: [[2.3, 0.66], [2.05, 0.78], [1.3, 0.88], [0.9, 0.9], [-1.6, 0.96], [-2.05, 0.98], [-2.3, 0.92]], zA: 0.95, zB: 0.15, zC: -0.95, zD: -1.6,
      pfosten: [[-0.36, -0.46]], tueren: [0.85, -0.4, -1.25], griffe: [-0.27, -1.12], felge: "silber", fahrerZ: -0.28, extra: "taxi" },
    cabrio: { name: "Cabrio", farbe: "#ff7b6b", L: 4.3, B: 1.8, H: 1.15, R: 0.32, tw: 0.22, yB: 0.3, achsen: [1.35, -1.3], nase: 0.85, offen: true,
      belt: [[2.15, 0.62], [1.9, 0.74], [1.2, 0.84], [0.6, 0.86], [-1.6, 0.9], [-2.15, 0.86]], zA: 0.62, zB: 0.3, zC: -1.2, zD: -1.35,
      tueren: [0.5, -0.75], griffe: [-0.62], felge: "gold", fahrerZ: -0.32, extra: "cabrio" },
    bus: { name: "Stadtrundfahrt-Bus", farbe: "#f2c14e", L: 6.4, B: 2.1, H: 2.7, R: 0.42, tw: 0.26, yB: 0.42, achsen: [2.15, -1.95], nase: 0.94, heck: 0.95, wDach: 0.92, crown: 0.04, dachAbfall: 0.01, luecke: 2.2,
      belt: [[3.2, 0.95], [3.1, 1.05], [2.9, 1.12], [-3.1, 1.12], [-3.2, 1.05]], zA: 3.05, zB: 2.75, zC: -3.0, zD: -3.12,
      pfosten: [[1.62, 1.5], [0.52, 0.4], [-0.58, -0.7], [-1.68, -1.8]], tueren: [2.55, 1.72], griffe: [], felge: "silber", fahrerZ: 2.3, extra: "bus" },
    eiswagen: { name: "Eiswagen", farbe: "#ff8fc8", L: 5.0, B: 2.0, H: 2.5, R: 0.36, tw: 0.24, yB: 0.38, achsen: [1.75, -1.6], nase: 0.9, heck: 0.95, wDach: 0.9, heckscheibe: false, luecke: 1.4,
      belt: [[2.5, 0.78], [2.3, 0.92], [1.9, 1.04], [1.45, 1.06], [1.0, 1.08], [0.8, 2.2], [-2.5, 2.2]], zA: 1.6, zB: 1.15, zC: -2.3, zD: -2.45,
      pfosten: [[0.88, -2.6]], tueren: [1.62, 0.9], griffe: [1.0], felge: "weiss", fahrerZ: 0.95, extra: "eis" },
    lieferwagen: { name: "LeonCity Express", farbe: "#ffffff", L: 4.7, B: 1.9, H: 2.05, R: 0.34, tw: 0.23, yB: 0.36, achsen: [1.6, -1.5], nase: 0.88, heck: 0.95, wDach: 0.9, heckscheibe: false,
      belt: [[2.35, 0.74], [2.15, 0.86], [1.8, 0.98], [1.3, 1.04], [0.95, 1.06], [0.76, 1.78], [-2.35, 1.78]], zA: 1.4, zB: 0.9, zC: -2.2, zD: -2.32,
      pfosten: [[0.72, -2.6]], tueren: [1.4, 0.74], griffe: [0.86], felge: "silber", fahrerZ: 0.72, extra: "express" },
    stadtwache: { name: "Stadtwache", farbe: "#ffffff", L: 4.6, B: 1.8, H: 1.48, R: 0.32, tw: 0.22, yB: 0.3, achsen: [1.42, -1.38],
      belt: [[2.3, 0.66], [2.05, 0.78], [1.3, 0.88], [0.9, 0.9], [-1.6, 0.96], [-2.05, 0.98], [-2.3, 0.92]], zA: 0.95, zB: 0.15, zC: -0.95, zD: -1.6,
      pfosten: [[-0.36, -0.46]], tueren: [0.85, -0.4, -1.25], griffe: [-0.27, -1.12], felge: "weiss", fahrerZ: -0.28, extra: "wache" },
    mini: { name: "Knuddel-Mini", farbe: "#7fe3b8", L: 3.2, B: 1.62, H: 1.5, R: 0.29, tw: 0.19, yB: 0.3, achsen: [1.0, -1.02], nase: 0.84, heck: 0.84, wDach: 0.82, dachAbfall: 0.02,
      belt: [[1.6, 0.66], [1.4, 0.78], [1.0, 0.86], [-1.2, 0.92], [-1.6, 0.86]], zA: 0.62, zB: 0.05, zC: -0.95, zD: -1.45,
      pfosten: [], tueren: [0.55, -0.6], griffe: [-0.48], felge: "weiss", fahrerZ: -0.3, extra: "dachweiss" }
  };
  const SA_LISTE = Object.keys(SA_ARTEN);
  const SA_DETAIL = {
    ultra: { ring: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], luecke: 0.26, enden: true, rad: 14, rand: 4, zyl: 12, kugel: [8, 6], mehr: true },
    hoch: { ring: [0, 1, 2, 3, 5, 6, 7, 8, 10], luecke: 0.4, enden: true, rad: 10, rand: 3, zyl: 10, kugel: [6, 4], mehr: true },
    niedrig: { ring: [0, 5, 6, 8, 10], luecke: 9, enden: false, rad: 7, rand: 0, zyl: 5, kugel: [6, 4], mehr: false }
  };
  const saDetail = d => SA_DETAIL[d] ? d : "ultra";

  // ---- Textur-Atlas (einmal pro srgb-Variante) ----
  function saAtlas(srgb) {
    const W = 1024, H = 1024, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const c = cv.getContext("2d"), R = {};
    const reg = (n, x, y, w, h, p) => { p = p === undefined ? 2 : p; R[n] = [(x + p) / W, 1 - (y + h - p) / H, (x + w - p) / W, 1 - (y + p) / H]; };
    const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
    const text = (t, x, y, w, h, farbe, groesse, rand) => {
      let px = groesse; c.font = "900 " + px + "px " + SA_FONT;
      while (c.measureText(t).width > w * 0.9 && px > 8) { px -= 2; c.font = "900 " + px + "px " + SA_FONT; }
      c.textAlign = "center"; c.textBaseline = "middle";
      if (rand) { c.lineWidth = px * 0.16; c.strokeStyle = rand; c.lineJoin = "round"; c.strokeText(t, x + w / 2, y + h / 2 + px * 0.04); }
      c.fillStyle = farbe; c.fillText(t, x + w / 2, y + h / 2 + px * 0.04);
    };
    const stern = (cx, cy, r, farbe) => { c.beginPath(); for (let k = 0; k < 10; k++) { const a = -PI / 2 + k * PI / 5, q = k & 1 ? r * 0.45 : r; c.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } c.closePath(); c.fillStyle = farbe; c.fill(); };
    c.fillStyle = "#ffffff"; c.fillRect(0, 0, W, H);
    // Farbfelder 48 x 48 (UV mittig, kein Ausbluten in den Mipmaps)
    Object.keys(SA_SW).forEach((n, i) => { const x = (i % 21) * 48, y = Math.floor(i / 21) * 48; c.fillStyle = SA_SW[n]; c.fillRect(x, y, 48, 48); reg("f_" + n, x, y, 48, 48, 20); });
    // Felgen 160 x 160: Fünf-Speichen, freundlich hell
    const felge = (n, x, rand, speiche, mitte) => {
      const y = 96, s = 160, cx = x + s / 2, cy = y + s / 2, r = s / 2 - 3;
      c.fillStyle = SA_SW.reifen; c.fillRect(x, y, s, s);
      let g = c.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
      g.addColorStop(0, "#ffffff"); g.addColorStop(1, rand); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
      c.fillStyle = "#7d8598"; c.beginPath(); c.arc(cx, cy, r * 0.8, 0, TAU); c.fill();
      for (let k = 0; k < 5; k++) {
        c.save(); c.translate(cx, cy); c.rotate(k * TAU / 5);
        g = c.createLinearGradient(-r * 0.12, 0, r * 0.12, 0); g.addColorStop(0, speiche); g.addColorStop(0.5, "#ffffff"); g.addColorStop(1, speiche);
        c.fillStyle = g; rr(-r * 0.13, -r * 0.86, r * 0.26, r * 0.86, r * 0.1); c.fill(); c.restore();
      }
      c.strokeStyle = rand; c.lineWidth = r * 0.07; c.beginPath(); c.arc(cx, cy, r * 0.8, 0, TAU); c.stroke();
      c.fillStyle = mitte; c.beginPath(); c.arc(cx, cy, r * 0.2, 0, TAU); c.fill();
      c.fillStyle = "rgba(255,255,255,0.7)"; c.beginPath(); c.arc(cx - r * 0.06, cy - r * 0.06, r * 0.07, 0, TAU); c.fill();
      reg("felge_" + n, x, y, s, s, 0);
    };
    felge("silber", 0, "#c7d0dc", "#dfe5ee", "#8fd8ff");
    felge("weiss", 160, "#ffffff", "#ffffff", "#19c3b8");
    felge("gold", 320, "#f2c14e", "#ffe08a", "#ffffff");
    // Lichter 80 x 80
    const lampe = (n, x, y, innen, mitte, aussen) => {
      const cx = x + 40, cy = y + 40, g = c.createRadialGradient(cx, cy, 2, cx, cy, 40);
      g.addColorStop(0, innen); g.addColorStop(0.55, mitte); g.addColorStop(1, aussen); c.fillStyle = g; c.fillRect(x, y, 80, 80);
      c.strokeStyle = "rgba(255,255,255,0.55)"; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 24, 0, TAU); c.stroke();
      reg(n, x, y, 80, 80, 6);
    };
    lampe("l_vorn", 480, 96, "#ffffff", "#fff6d8", "#ffe49a");
    lampe("l_hinten", 560, 96, "#ffd6dc", "#ff4766", "#e0204a");
    lampe("l_blau", 640, 96, "#f0fbff", "#59c8ff", "#2a9cff");
    lampe("l_tuerkis", 720, 96, "#effffd", "#3de8d8", "#14bfb2");
    lampe("l_blinker", 800, 96, "#fff6e0", "#ffbe55", "#ff9a1f");
    // Nummernschild "LC 123"
    c.fillStyle = "#ffffff"; rr(4, 260, 248, 56, 10); c.fill(); c.lineWidth = 5; c.strokeStyle = "#2b3a67"; rr(6, 262, 244, 52, 9); c.stroke();
    c.fillStyle = "#4fb3ff"; rr(10, 266, 30, 44, 5); c.fill(); stern(25, 288, 9, "#ffd23f");
    text("LC 123", 40, 258, 212, 60, "#2b3a67", 46);
    reg("schild", 0, 256, 256, 64, 1);
    // TAXI-Schild
    c.fillStyle = "#ffd23f"; c.fillRect(256, 256, 256, 64); c.strokeStyle = "#ffffff"; c.lineWidth = 6; rr(262, 262, 244, 52, 10); c.stroke();
    text("TAXI", 256, 256, 256, 64, "#2b3a67", 50);
    reg("taxi", 256, 256, 256, 64, 1);
    // Zielanzeige Bus
    c.fillStyle = "#33406a"; c.fillRect(512, 256, 256, 64); text("STADTRUNDFAHRT", 512, 256, 256, 64, "#ffc94a", 36);
    reg("ziel", 512, 256, 256, 64, 1);
    // Markise (Eiswagen)
    for (let k = 0; k < 8; k++) { c.fillStyle = k & 1 ? "#ffffff" : "#ff8fc8"; c.fillRect(768 + k * 32, 256, 32, 64); }
    reg("markise", 768, 256, 256, 64, 1);
    // Karo-Band (Taxi) 512 x 32
    for (let k = 0; k < 32; k++) for (let j = 0; j < 2; j++) { c.fillStyle = (k + j) & 1 ? "#ffffff" : "#34406b"; c.fillRect(k * 16, 320 + j * 16, 16, 16); }
    reg("karo", 0, 320, 512, 32, 0);
    // Schriftzüge 512 x 112
    c.fillStyle = "#ff7b6b"; rr(4, 356, 504, 104, 30); c.fill();
    c.fillStyle = "#ffffff"; rr(20, 380, 56, 56, 8); c.fill(); c.fillStyle = "#ffd23f"; c.fillRect(44, 380, 8, 56); c.fillRect(20, 404, 56, 8);
    text("LeonCity Express", 84, 352, 420, 112, "#ffffff", 60);
    reg("express", 0, 352, 512, 112, 1);
    c.fillStyle = "#19c3b8"; c.fillRect(512, 352, 512, 112); c.fillStyle = "#ffffff"; c.fillRect(512, 356, 512, 8); c.fillRect(512, 452, 512, 8);
    stern(560, 408, 30, "#ffd23f"); stern(976, 408, 30, "#ffd23f");
    text("STADTWACHE", 596, 352, 344, 112, "#ffffff", 62);
    reg("wache", 512, 352, 512, 112, 1);
    c.fillStyle = "#5bbcff"; c.fillRect(0, 464, 512, 112); c.fillStyle = "#ffffff"; c.fillRect(0, 468, 512, 6); c.fillRect(0, 566, 512, 6);
    text("LeonCity Tour", 0, 464, 512, 112, "#ffffff", 64, "#2a8fe0");
    reg("tour", 0, 464, 512, 112, 1);
    // Eiswagen: Schild "EIS" mit Waffel
    c.fillStyle = "#ffffff"; rr(516, 468, 248, 104, 26); c.fill(); c.strokeStyle = "#ff8fc8"; c.lineWidth = 8; rr(522, 474, 236, 92, 22); c.stroke();
    c.fillStyle = "#e8b66e"; c.beginPath(); c.moveTo(552, 500); c.lineTo(588, 500); c.lineTo(570, 556); c.closePath(); c.fill();
    c.fillStyle = "#ff9ccf"; c.beginPath(); c.arc(570, 494, 18, 0, TAU); c.fill(); c.fillStyle = "#9ef0cf"; c.beginPath(); c.arc(570, 476, 13, 0, TAU); c.fill();
    text("EIS", 600, 464, 160, 112, "#ff5fa8", 78);
    reg("eis", 512, 464, 256, 112, 1);
    // Eiswagen: Verkaufsfenster mit Eisbechern
    c.fillStyle = "#ffffff"; c.fillRect(768, 464, 256, 112); c.fillStyle = "#cfefff"; rr(780, 474, 232, 92, 12); c.fill();
    c.fillStyle = "rgba(255,255,255,0.7)"; c.beginPath(); c.moveTo(790, 560); c.lineTo(840, 480); c.lineTo(860, 480); c.lineTo(810, 560); c.fill();
    ["#ff9ccf", "#9ef0cf", "#fff1c7", "#ffd23f", "#c792ff"].forEach((f, k) => { const x = 820 + k * 40; c.fillStyle = "#ffffff"; c.fillRect(x - 14, 536, 28, 22); c.fillStyle = f; c.beginPath(); c.arc(x, 532, 15, 0, TAU); c.fill(); });
    c.fillStyle = "#ff8fc8"; c.fillRect(768, 556, 256, 20);
    reg("eisfenster", 768, 464, 256, 112, 1);
    const t = new THREE.CanvasTexture(cv); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
    return { tex: t, R };
  }

  const SA_RES = new Map();
  function saRes(srgb) {
    let r = SA_RES.get(srgb); if (r) return r;
    const farbe = hex => { const c = new THREE.Color(hex); return srgb ? c.convertSRGBToLinear() : c; };
    const atlas = saAtlas(srgb);
    const deko = new THREE.MeshStandardMaterial({ map: atlas.tex, roughness: 0.5, metalness: 0.05, name: "stadtauto-deko" });
    const glas = new THREE.MeshPhysicalMaterial({ color: farbe("#bfe6ff"), roughness: 0.04, metalness: 0.25, reflectivity: 0.9, clearcoat: 1, clearcoatRoughness: 0.04,
      envMapIntensity: 1.8, transparent: true, opacity: 0.58, name: "stadtauto-glas" });
    const licht = new THREE.MeshStandardMaterial({ map: atlas.tex, emissiveMap: atlas.tex, emissive: farbe("#ffffff"), emissiveIntensity: 0.3, roughness: 0.25, metalness: 0, name: "stadtauto-licht" });
    licht.userData.nachtStark = 2.4; licht.userData.nachtBasis = 0.3;
    [deko, glas, licht].forEach(m => { m.userData.lcFxSkip = true; });
    glas.userData.lcFxSkip = true; licht.userData.lcFxSkip = false;
    const lacke = new Map();
    function lack(hex, detail, instanz) {
      const k = (instanz ? "#ffffff*" : hex) + detail; let m = lacke.get(k);
      if (!m) {
        m = detail === "niedrig"
          ? new THREE.MeshStandardMaterial({ color: farbe(instanz ? "#ffffff" : hex), roughness: 0.32, metalness: 0.05, envMapIntensity: 0.7 })
          : new THREE.MeshPhysicalMaterial({ color: farbe(instanz ? "#ffffff" : hex), roughness: 0.34, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.75 });
        m.name = "stadtauto-lack"; m.userData.lcFxSkip = true; lacke.set(k, m);
      }
      return m;
    }
    r = { srgb, farbe, atlas, deko, glas, licht, lack, lacke, geo: new Map() };
    SA_RES.set(srgb, r); return r;
  }

  // ---- Profil eines Typs ----
  function saProfil(sp) {
    const L2 = sp.L / 2, w = sp.B / 2, nase = sp.nase || 0.86, heck = sp.heck || 0.9;
    const tB = [[L2, sp.yB + 0.12], [L2 - 0.3, sp.yB], [-L2 + 0.3, sp.yB], [-L2, sp.yB + 0.12]];
    const tW = [[L2, w * nase], [L2 - 0.15, w * (nase + (1 - nase) * 0.75)], [L2 - 0.45, w], [-L2 + 0.45, w], [-L2 + 0.15, w * (heck + (1 - heck) * 0.75)], [-L2, w * heck]];
    const yB = z => tabelle(tB, z), yG = z => tabelle(sp.belt, z), wK = z => tabelle(tW, z);
    const crown = sp.crown || 0.035, dA = sp.dachAbfall === undefined ? 0.03 : sp.dachAbfall, wDach = sp.wDach || 0.8;
    const yD = z => {
      if (sp.offen || z >= sp.zA || z <= sp.zD) return yG(z) + crown;
      if (z >= sp.zB) { const k = (sp.zA - z) / (sp.zA - sp.zB), b = yG(sp.zA) + crown; return b + (sp.H - b) * (1 - Math.pow(1 - k, 1.7)); }
      if (z >= sp.zC) { const k = (sp.zB - z) / (sp.zB - sp.zC); return sp.H - dA * k * k; }
      const k = (sp.zC - z) / (sp.zC - sp.zD), top = sp.H - dA, b = yG(sp.zD) + crown; return top + (b - top) * Math.pow(k, 1.4);
    };
    const wD = z => {
      const wk = wK(z); if (sp.offen || z >= sp.zA || z <= sp.zD) return wk * 0.93;
      if (z >= sp.zB) return wk * mix(0.93, wDach, (sp.zA - z) / (sp.zA - sp.zB));
      if (z >= sp.zC) return wk * wDach;
      return wk * mix(wDach, 0.93, (sp.zC - z) / (sp.zC - sp.zD));
    };
    // Ringpunkte (eine Seite, logischer Index 0..10) bei z
    const ring = z => {
      const b = yB(z), g = yG(z), d = yD(z), wk = wK(z), wd = wD(z), h = g - b, s = d - g, ws = wk * 0.93;
      return [[wk * 0.84, b], [wk * 0.965, b + Math.min(0.07, h * 0.15)], [wk, b + h * 0.32], [wk, b + h * 0.78], [wk * 0.985, g - Math.min(0.03, h * 0.06)], [wk * 0.95, g],
        [mix(ws, wd, 0.05), g + 0.012 + s * 0.03], [mix(ws, wd, 0.55), g + s * 0.5], [wd, d - Math.min(0.08, s * 0.25)], [wd * 0.93, d - Math.min(0.025, s * 0.08)], [wd * 0.55, d]];
    };
    return { L2, yB, yG, yD, wK, wD, ring };
  }
  function saZone(sp, z) { return z > sp.zA ? "vorn" : z > sp.zB ? "scheibeV" : z > sp.zC ? "dach" : z > sp.zD ? "scheibeH" : "hinten"; }

  // ---- Geometrie eines Typs (Meter), gecacht pro Typ und Detailstufe ----
  function saGeo(art, detail, res) {
    const key = art + "|" + detail; let G = res.geo.get(key); if (G) return G;
    const sp = SA_ARTEN[art], D = SA_DETAIL[detail], P = saProfil(sp), A = res.atlas.R;
    const teile = { lack: [], deko: [], glas: [], licht: [] };
    const add = (teil, g, m) => { teile[teil].push([g, m || null]); return g; };
    const fb = (g, n) => uvKonst(g, A["f_" + n]);
    const be = (g, n) => uvBereich(g, A[n]);
    const L2 = P.L2, mehr = D.mehr;

    // 1) Karosserie-Loft
    let st = [L2, -L2, sp.zA, sp.zB, sp.zC, sp.zD];
    if (D.enden) st.push(L2 - 0.07, L2 - 0.22, L2 - 0.45, -L2 + 0.07, -L2 + 0.22, -L2 + 0.45);
    if (detail !== "niedrig") (sp.pfosten || []).forEach(p => st.push(p[0], p[1]));
    if (detail !== "niedrig") sp.belt.forEach(b => st.push(b[0]));
    st = st.filter(z => z <= L2 && z >= -L2).sort((a, b) => b - a);
    const st2 = [];
    st.forEach(z => { if (!st2.length || st2[st2.length - 1] - z > 0.02) st2.push(z); });
    st = [];
    for (let i = 0; i < st2.length; i++) {
      st.push(st2[i]);
      if (i < st2.length - 1) { const gap = st2[i] - st2[i + 1], n = Math.floor(gap / (D.luecke * (detail === "niedrig" ? 1 : sp.luecke || 1))); for (let k = 1; k <= n; k++) st.push(st2[i] - gap * k / (n + 1)); }
    }
    const idx = D.ring, nh = idx.length, ringN = nh * 2 + 1;
    const schnitte = st.map(z => {
      const r = P.ring(z), pkt = [];
      idx.forEach(j => pkt.push([r[j][0], r[j][1], z]));
      pkt.push([0, P.yD(z), z]);
      for (let j = nh - 1; j >= 0; j--) pkt.push([-r[idx[j]][0], r[idx[j]][1], z]);
      return pkt;
    });
    const logisch = k => idx[k < nh ? k : ringN - 2 - k];
    const pfosten = z => (sp.pfosten || []).some(p => z < p[0] && z > p[1]);
    const lo = loftTeile(schnitte, (i, k) => {
      const zm = (st[i] + st[i + 1]) / 2, li = logisch(k), rolle = li <= 5 ? "k" : li <= 7 ? "s" : "r", zone = saZone(sp, zm);
      if (rolle === "k" || zone === "vorn" || zone === "hinten") return "lack";
      if (sp.offen) return rolle === "r" && zm < sp.zB + 0.05 && zm > sp.zC ? "innen" : "lack";
      if (zone === "scheibeV") return rolle === "r" ? "glas" : "lack";
      if (zone === "scheibeH") return rolle === "r" && sp.heckscheibe !== false ? "glas" : "lack";
      return rolle === "s" && !pfosten(zm) ? "glas" : "lack";
    });
    add("lack", lo.lack); if (lo.glas) add("glas", lo.glas); if (lo.innen) add("deko", fb(lo.innen, "innen"));
    // Bug und Heck schließen (Fächer, nach außen gerichtet)
    const kappe2 = (pkt, dirZ) => {
      const n = pkt.length, c = [0, 0, 0]; pkt.forEach(p => { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; });
      const arr = [];
      for (let j = 0; j < n; j++) { const p = pkt[j], q = pkt[(j + 1) % n]; if (dirZ > 0) arr.push(...c, ...q, ...p); else arr.push(...c, ...p, ...q); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(arr), 3)); g.computeVertexNormals();
      let nz = 0; for (let i = 0; i < g.attributes.normal.count; i++) nz += g.attributes.normal.getZ(i);
      if (nz * dirZ < 0) { for (let i = 0; i < arr.length; i += 9) for (let k = 0; k < 3; k++) { const t = arr[i + 3 + k]; arr[i + 3 + k] = arr[i + 6 + k]; arr[i + 6 + k] = t; } g.attributes.position.needsUpdate = true; g.computeVertexNormals(); }
      return g;
    };
    add("lack", kappe2(schnitte[0], 1)); add("lack", kappe2(schnitte[schnitte.length - 1], -1));
    // Unterboden
    if (mehr) add("deko", fb(new THREE.PlaneGeometry(P.wK(0) * 1.7, sp.L - 0.3), "unter"), M4(0, sp.yB + 0.01, 0, PI / 2));

    // 2) Räder: Reifen (Lathe, gerundet) + Felgenscheibe + Radlauf-Bogen
    const R = sp.R, tw = sp.tw, ri = R * 0.66;
    const reifenGeo = seite => {
      const p = [];
      if (D.rand) {
        p.push(new THREE.Vector2(R - 0.01, -tw / 2), new THREE.Vector2(R, -tw / 2 + 0.04), new THREE.Vector2(R, tw / 2 - 0.05), new THREE.Vector2(R - 0.014, tw / 2 - 0.014),
          new THREE.Vector2(R - 0.045, tw / 2), new THREE.Vector2(ri, tw / 2), new THREE.Vector2(ri, tw / 2 - 0.045));
      } else p.push(new THREE.Vector2(R, -tw / 2), new THREE.Vector2(R, tw / 2));
      const g = fb(new THREE.LatheGeometry(p, D.rad), "reifen");
      g.rotateZ(seite > 0 ? -PI / 2 : PI / 2);
      return g;
    };
    sp.achsen.forEach(az => [1, -1].forEach(s => {
      const xa = P.wK(az) + 0.02, xm = s * (xa - tw / 2);
      const t = reifenGeo(s); t.translate(xm, R, az); add("deko", t);
      const f = be(new THREE.CircleGeometry(ri * 1.01, D.rad), "felge_" + sp.felge); f.rotateY(s > 0 ? PI / 2 : -PI / 2); f.translate(s * (xa - (D.rand ? 0.04 : 0.002)), R, az); add("deko", f);
      if (mehr) { const b = fb(new THREE.RingGeometry(R + 0.025, R + 0.085, 10, 1, 0, PI), "trim"); b.rotateY(s > 0 ? PI / 2 : -PI / 2); b.translate(s * (P.wK(az) + 0.006), R, az); add("deko", b); }
    }));

    // 3) Lichter, Grill, Stoßfänger, Nummernschilder
    const zf = L2, wf = P.wK(L2 - 0.03), yh = Math.min(P.yG(L2 - 0.05) - 0.11, sp.yB + 0.52);
    const zh = -L2, wh = P.wK(-L2 + 0.03), yt = Math.min(P.yG(-L2 + 0.05) - 0.12, sp.yB + 0.6);
    const zyl = n => new THREE.CylinderGeometry(1, 1, 1, n, 1, false);
    [1, -1].forEach(s => {
      // runde, freundliche Scheinwerfer ("Augen")
      add("licht", be(zyl(D.zyl), "l_vorn"), M4(s * (wf - 0.24), yh, zf - 0.02, PI / 2, 0, 0, 0.14, 0.1, 0.11));
      add("licht", be(zyl(D.zyl), "l_hinten"), M4(s * (wh - 0.17), yt, zh + 0.01, PI / 2, 0, 0, 0.12, 0.08, 0.085));
      if (mehr) {
        add("licht", be(new THREE.BoxGeometry(0.1, 0.05, 0.04), "l_blinker"), M4(s * (wf - 0.08), yh - 0.1, zf - 0.02));
        add("deko", fb(new THREE.CylinderGeometry(1, 1, 1, D.zyl, 1, true), "chrom"), M4(s * (wf - 0.24), yh, zf - 0.025, PI / 2, 0, 0, 0.155, 0.1, 0.125));
      }
    });
    add("deko", fb(new THREE.BoxGeometry(wf * 2 * 0.96, 0.16, 0.2), "stoss"), M4(0, sp.yB + 0.06, zf - 0.05));
    add("deko", fb(new THREE.BoxGeometry(wh * 2 * 0.96, 0.16, 0.2), "stoss"), M4(0, sp.yB + 0.06, zh + 0.05));
    if (mehr) {
      add("deko", fb(new THREE.BoxGeometry(Math.max(0.3, wf * 2 - 0.86), 0.1, 0.05), "grill"), M4(0, yh - 0.02, zf - 0.005));
      add("deko", be(new THREE.PlaneGeometry(0.46, 0.115), "schild"), M4(0, sp.yB + 0.07, zf + 0.052));
      add("deko", be(new THREE.PlaneGeometry(0.46, 0.115), "schild"), M4(0, sp.yB + 0.07, zh - 0.052, 0, PI));
    }

    // 4) Spiegel, Türfugen, Griffe
    if (mehr && !sp.offen) {
      [1, -1].forEach(s => {
        const zs = sp.zA - 0.1, ys = P.yG(zs) + 0.08, xs = P.wK(zs);
        add("lack", new THREE.SphereGeometry(1, D.kugel[0], D.kugel[1]), M4(s * (xs + 0.09), ys, zs, 0, 0, 0, 0.09, 0.065, 0.055));
        add("deko", fb(new THREE.BoxGeometry(0.1, 0.025, 0.04), "trim"), M4(s * (xs + 0.03), ys - 0.02, zs));
        add("deko", fb(new THREE.PlaneGeometry(0.11, 0.08), "spiegel"), M4(s * (xs + 0.09), ys, zs - 0.056, 0, PI, 0, 1.4, 1));
      });
    }
    if (mehr) {
      const ry = s => s > 0 ? PI / 2 : -PI / 2;
      [1, -1].forEach(s => {
        (sp.tueren || []).forEach(z => {
          const y0 = P.yB(z) + (P.yG(z) - P.yB(z)) * 0.2, y1 = Math.min(P.yG(z) - 0.03, sp.yB + 1.25);
          add("deko", fb(new THREE.PlaneGeometry(0.012, y1 - y0), "trim"), M4(s * (P.wK(z) + 0.004), (y0 + y1) / 2, z, 0, ry(s)));
        });
        (sp.griffe || []).forEach(z => { const y = P.yB(z) + (P.yG(z) - P.yB(z)) * 0.74; add("deko", fb(new THREE.PlaneGeometry(0.16, 0.035), "chrom"), M4(s * (P.wK(z) + 0.005), y, z, 0, ry(s))); });
      });
    }

    // 5) Fahrer-Silhouette (sitzt links, in Fahrtrichtung)
    const typNr = SA_LISTE.indexOf(art);
    const person = (x, z, yKopf, nr, sitzt) => {
      const haut = ["haut1", "haut2", "haut3"][nr % 3], haar = ["haar1", "haar2", "haar3"][(nr + 1) % 3], shirt = "shirt" + (1 + nr % 5);
      add("deko", fb(new THREE.SphereGeometry(0.105, D.kugel[0], D.kugel[1]), haut), M4(x, yKopf, z));
      add("deko", fb(new THREE.SphereGeometry(0.113, D.kugel[0], Math.max(3, D.kugel[1] - 2), 0, TAU, 0, PI * 0.55), haar), M4(x, yKopf + 0.012, z - 0.012, -0.25));
      if (sitzt) add("deko", fb(new THREE.CylinderGeometry(0.13, 0.19, 0.42, D.kugel[0]), shirt), M4(x, yKopf - 0.32, z - 0.02, 0, 0, 0, 1, 1, 0.75));
    };
    if (mehr) {
      const zF = sp.fahrerZ, kopf = sp.offen ? P.yG(zF) + 0.52 : Math.min(sp.H - 0.24, P.yG(zF) + 0.4);
      person(P.wK(zF) * 0.42, zF, kopf, typNr, true);
    }

    // 6) Typ-Extras
    const ryS = s => s > 0 ? PI / 2 : -PI / 2;
    const seitlich = (n, z, y, l, h, s, mat) => add(mat || "deko", be(new THREE.PlaneGeometry(l, h), n), M4(s * (P.wK(z) + 0.007), y, z, 0, ryS(s)));
    const dachMitte = (sp.zB + sp.zC) / 2;
    if (sp.extra === "taxi") {
      add("licht", be(new THREE.BoxGeometry(0.52, 0.17, 0.17), "taxi"), M4(0, sp.H + 0.08, dachMitte + 0.1));
      add("deko", fb(new THREE.BoxGeometry(0.3, 0.025, 0.12), "trim"), M4(0, sp.H - 0.0, dachMitte + 0.1));
      if (mehr) [1, -1].forEach(s => seitlich("karo", -0.2, sp.yB + (0.9 - sp.yB) * 0.55, 3.0, 0.08, s));
    }
    if (sp.extra === "wache") {
      add("deko", fb(new THREE.BoxGeometry(1.0, 0.06, 0.24), "chrom"), M4(0, sp.H + 0.02, dachMitte + 0.1));
      add("licht", be(new THREE.BoxGeometry(0.44, 0.1, 0.2, 1, 1, 1), "l_blau"), M4(0.25, sp.H + 0.09, dachMitte + 0.1));
      add("licht", be(new THREE.BoxGeometry(0.44, 0.1, 0.2, 1, 1, 1), "l_tuerkis"), M4(-0.25, sp.H + 0.09, dachMitte + 0.1));
      [1, -1].forEach(s => seitlich("wache", -0.2, sp.yB + (0.9 - sp.yB) * 0.53, 2.6, 0.27, s));
    }
    if (sp.extra === "dachstreifen" && mehr) [0.14, -0.14].forEach(x => add("deko", fb(new THREE.PlaneGeometry(0.16, (sp.zB - sp.zC) * 0.85), "weiss"), M4(x, sp.H + 0.004, (sp.zB + sp.zC) / 2 + 0.06, -PI / 2)));
    if (sp.extra === "dachweiss" && mehr) add("deko", fb(new THREE.PlaneGeometry(P.wK(0) * 1.4, (sp.zB - sp.zC) * 0.8), "weiss"), M4(0, sp.H + 0.003, (sp.zB + sp.zC) / 2 + 0.04, -PI / 2));
    if (sp.extra === "suv" && mehr) {
      [1, -1].forEach(s => {
        add("deko", fb(new THREE.BoxGeometry(0.05, 0.05, (sp.zB - sp.zC) * 0.86), "chrom"), M4(s * P.wK(0) * 0.66, sp.H + 0.05, dachMitte));
        [sp.zB - 0.15, sp.zC + 0.15].forEach(z => add("deko", fb(new THREE.BoxGeometry(0.05, 0.06, 0.06), "trim"), M4(s * P.wK(0) * 0.66, sp.H + 0.02, z)));
        seitlich("f_stoss", 0, sp.yB + 0.1, 2.4, 0.16, s);
      });
    }
    if (sp.extra === "cabrio") {
      const za = sp.zA, zb = sp.zB, ya = P.yG(za) + 0.02, yb = sp.H, wq = P.wK(za) * 0.84;
      const lang = Math.hypot(za - zb, yb - ya), winkel = Math.atan2(za - zb, yb - ya);
      const sch = new THREE.PlaneGeometry(wq * 2, lang); sch.rotateX(-winkel); add("glas", sch, M4(0, (ya + yb) / 2, (za + zb) / 2));
      add("lack", new THREE.BoxGeometry(wq * 2 + 0.06, 0.05, 0.05), M4(0, yb, zb));
      [1, -1].forEach(s => add("lack", new THREE.BoxGeometry(0.04, lang, 0.05), M4(s * (wq + 0.01), (ya + yb) / 2, (za + zb) / 2, -winkel)));
      [1, -1].forEach(s => add("deko", fb(new THREE.BoxGeometry(0.46, 0.55, 0.12), "sitz2"), M4(s * P.wK(0) * 0.42, P.yG(-0.6) + 0.08, -0.62, -0.15)));
      add("deko", fb(new THREE.BoxGeometry(P.wK(0) * 1.5, 0.32, 0.14), "sitz2"), M4(0, P.yG(-1.1) + 0.06, -1.15, -0.15));
      add("deko", fb(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 12), "grill"), M4(P.wK(0) * 0.42, P.yG(0.1) + 0.2, 0.05, -1.1));
    }
    if (sp.extra === "bus") {
      [1, -1].forEach(s => seitlich("tour", -0.3, sp.yB + 0.42, 4.4, 0.4, s));
      add("licht", be(new THREE.BoxGeometry(1.3, 0.2, 0.06), "ziel"), M4(0, sp.H - 0.13, sp.zB + 0.03));
      if (mehr) {
        [[1, 0.95], [-1, -1.1]].forEach(([s, z], k) => person(s * P.wK(z) * 0.55, z, 1.62, typNr + k + 1, false));
        add("deko", fb(new THREE.BoxGeometry(1.0, 0.16, 1.4), "weiss"), M4(0, sp.H + 0.05, -0.8));
      }
    }
    if (sp.extra === "eis") {
      [1, -1].forEach(s => {
        seitlich(s < 0 ? "eisfenster" : "eis", -0.5, 1.45, 1.9, 1.9 * 112 / 256, s);
        if (mehr) seitlich("f_kugel2", -0.6, sp.yB + 0.26, 3.6, 0.12, s);
        if (mehr) { const aw = new THREE.BoxGeometry(0.02, 0.36, 2.0); be(aw, "markise"); add("deko", aw, M4(s * (P.wK(0) + 0.15), 2.05, -0.5, 0, 0, s * 0.95)); }
      });
      const kz = -0.9, ky = sp.H + 0.02;
      add("deko", fb(new THREE.ConeGeometry(0.26, 0.6, D.zyl), "waffel"), M4(0, ky + 0.3, kz, PI));
      add("deko", fb(new THREE.SphereGeometry(0.29, D.kugel[0], D.kugel[1]), "kugel1"), M4(0, ky + 0.66, kz));
      if (mehr) {
        add("deko", fb(new THREE.SphereGeometry(0.23, D.kugel[0], D.kugel[1]), "kugel2"), M4(0, ky + 0.92, kz));
        add("deko", fb(new THREE.SphereGeometry(0.07, 6, 4), "kirsche"), M4(0, ky + 1.16, kz));
      }
    }
    if (sp.extra === "express") {
      [1, -1].forEach(s => seitlich("express", -0.75, 1.12, 2.7, 2.7 * 112 / 512, s));
      if (mehr) add("deko", fb(new THREE.PlaneGeometry(0.012, 1.25), "trim"), M4(0, 0.36 + 0.75, -L2 - 0.003, 0, PI));
    }

    // verschmelzen
    G = {};
    Object.keys(teile).forEach(n => { if (teile[n].length) G[n] = verschmelzen(teile[n]); });
    [lo.alle].forEach(g => g.dispose());
    G.dreiecke = Object.keys(teile).reduce((s, n) => s + (G[n] ? G[n].attributes.position.count / 3 : 0), 0);
    G.drawCalls = Object.keys(teile).filter(n => G[n]).length;
    res.geo.set(key, G);
    return G;
  }

  const SA_TEILE = ["lack", "deko", "glas", "licht"];
  function saArt(art) { return SA_ARTEN[art] ? art : (SA_LISTE[Math.abs(parseInt(art, 10) || 0) % SA_LISTE.length]); }

  // Ein einzelnes Stadtauto (eigene Meshes, geteilte Geometrie und Materialien)
  function stadtAuto(art, opts) {
    opts = opts || {};
    art = saArt(art);
    const detail = saDetail(opts.detail), res = saRes(opts.srgb !== false), sp = SA_ARTEN[art], G = saGeo(art, detail, res);
    const skala = opts.laenge ? opts.laenge / sp.L : (opts.meter || 1);
    const root = new THREE.Group(); root.name = "Stadtauto " + sp.name;
    const modell = new THREE.Group(); modell.scale.setScalar(skala); root.add(modell);
    const mats = { lack: res.lack(opts.farbe || sp.farbe, detail, false), deko: res.deko, glas: res.glas, licht: res.licht };
    SA_TEILE.forEach(n => {
      if (!G[n]) return;
      const m = new THREE.Mesh(G[n], mats[n]); m.name = n;
      m.castShadow = n === "lack" || n === "deko"; m.receiveShadow = n === "lack";
      if (n === "glas") m.renderOrder = 2;
      modell.add(m);
    });
    root.art = art; root.typ = sp.name; root.nachtMats = [res.licht]; root.userData.nachtMats = root.nachtMats;
    root.mats = mats; root.dreiecke = G.dreiecke; root.drawCalls = G.drawCalls;
    root.masse = { laenge: sp.L * skala, breite: (sp.B + 0.2) * skala, hoehe: sp.H * skala };
    root.dispose = () => { if (root.parent) root.parent.remove(root); };   // Geometrie/Material sind geteilt
    return root;
  }

  // Viele Autos billig: pro Typ ein InstancedMesh je Material (Typen × 4 Draw Calls, egal wie viele Autos).
  function stadtAutoInstanzen(liste, opts) {
    opts = opts || {};
    if (typeof liste === "number") { const n = liste; liste = []; for (let i = 0; i < n; i++) liste.push(SA_LISTE[i % SA_LISTE.length]); }
    const detail = saDetail(opts.detail), res = saRes(opts.srgb !== false), meter = opts.meter || 1;
    const gruppe = new THREE.Group(); gruppe.name = "Stadtverkehr";
    const proArt = {}, slots = liste.map(e => {
      const art = saArt(typeof e === "string" || typeof e === "number" ? e : e.art);
      proArt[art] = (proArt[art] || 0) + 1;
      return { art, idx: proArt[art] - 1, farbe: (e && e.farbe) || SA_ARTEN[art].farbe };
    });
    const typen = {}; let dreiecke = 0, drawCalls = 0;
    Object.keys(proArt).forEach(art => {
      const G = saGeo(art, detail, res), ms = [];
      SA_TEILE.forEach(n => {
        if (!G[n]) return;
        const im = new THREE.InstancedMesh(G[n], n === "lack" ? res.lack("#ffffff", detail, true) : res[n], proArt[art]);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.name = art + "-" + n;
        im.castShadow = n === "lack" || n === "deko"; im.receiveShadow = n === "lack"; if (n === "glas") im.renderOrder = 2;
        gruppe.add(im); ms.push(im); drawCalls++;
      });
      typen[art] = { ms, lack: ms.find(m => m.name.endsWith("-lack")), G };
    });
    slots.forEach(s => { typen[s.art].lack.setColorAt(s.idx, res.farbe(s.farbe)); dreiecke += typen[s.art].G.dreiecke; });
    Object.values(typen).forEach(t => { if (t.lack.instanceColor) t.lack.instanceColor.needsUpdate = true; });
    const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    const api = {
      gruppe, arten: slots.map(s => s.art), anzahlGesamt: slots.length, nachtMats: [res.licht],
      mats: [res.deko, res.glas, res.licht, res.lack("#ffffff", detail, true)], dreiecke, drawCalls,
      // Auto i setzen: Weltposition (x, y = Boden, z), yaw = Drehung um y (0 = Front nach +z), skala = Zusatzfaktor (0 = unsichtbar)
      setze(i, x, y, z, yaw, skala) {
        const s = slots[i]; if (!s) return;
        pos.set(x, y, z); q.setFromAxisAngle(Y, yaw || 0); const k = meter * (skala === undefined ? 1 : skala); sc.set(k, k, k);
        m4.compose(pos, q, sc); typen[s.art].ms.forEach(im => im.setMatrixAt(s.idx, m4));
      },
      matrix(i, mat) { const s = slots[i]; if (s) typen[s.art].ms.forEach(im => im.setMatrixAt(s.idx, mat)); },
      farbe(i, hex) { const s = slots[i]; if (!s) return; typen[s.art].lack.setColorAt(s.idx, res.farbe(hex)); typen[s.art].lack.instanceColor.needsUpdate = true; },
      fertig() { Object.values(typen).forEach(t => t.ms.forEach(im => { im.instanceMatrix.needsUpdate = true; })); },
      // nur die ersten n Autos der Liste zeigen (z. B. 18 normal, 36 auf Ultra)
      anzahl(n) { Object.keys(typen).forEach(art => { let c = 0; for (let i = 0; i < Math.min(n, slots.length); i++) if (slots[i].art === art) c++; typen[art].ms.forEach(im => { im.count = c; }); }); },
      dispose() { if (gruppe.parent) gruppe.parent.remove(gruppe); Object.values(typen).forEach(t => t.ms.forEach(im => { if (im.dispose) im.dispose(); })); }
    };
    for (let i = 0; i < slots.length; i++) api.setze(i, 0, -999, 0, 0, 0);
    api.fertig();
    return api;
  }
  // Alle geteilten Stadtauto-Ressourcen freigeben (nur beim Verlassen der 3D-Welt nötig)
  function stadtAutoAufraeumen() {
    SA_RES.forEach(r => { r.geo.forEach(G => SA_TEILE.forEach(n => G[n] && G[n].dispose())); r.lacke.forEach(m => m.dispose()); [r.deko, r.glas, r.licht, r.atlas.tex].forEach(x => x.dispose()); });
    SA_RES.clear();
  }
  const stadtAutoNachtMats = srgb => [saRes(srgb !== false).licht];

  window.LC_FAHRZEUG = { lambo, hoverboard, fahrer, stadtAuto, stadtAutoInstanzen, stadtAutoNachtMats, stadtAutoAufraeumen, stadtAutoArten: SA_LISTE.slice(), stadtAutoTypen: SA_ARTEN, version: "1.2" };
})();
