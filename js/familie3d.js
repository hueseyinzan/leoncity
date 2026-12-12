/* LeonCity – Leons Familie in 3D: Mama Yagmur und Hüseyin (Mamas Freund), three.js r128.
 * Gleicher Stil und gleiche Maßstäbe wie LC_MODELLE.person() (weiche Kapseln, Drehkörper, Randlicht,
 * Gesicht als Leinwand-Textur), aber mit eigenem Aussehen. Nur Fabrikfunktionen, kein eigenes Rendern.
 *
 *   const mama = LC_FAMILIE.yagmur({ gesicht: "A", kleid: "tuerkis", srgb: true });   // kleid: "tuerkis" | "rosa"
 *   const hue  = LC_FAMILIE.hueseyin({ gesicht: "A", srgb: true });
 *   gesicht: "A" (Standard) | "B" | "C" – kleine Gesichts-Varianten, siehe VARIANTEN unten.
 *
 * Jede Figur ist eine THREE.Group (schaut in +z, Füße bei y = 0) mit
 *   .update(dt, zustand)   – Animation weiterlaufen lassen; zustand optional ("stehen" | "gehen" | "winken" | ...)
 *   .spiele(name, opts)    – Bewegung wählen: stehen, laufen (= gehen), winken, jubeln, telefonieren; .anim = { name, t }
 *   .gesicht("froh" | "lachen" | "staunen"), .blick(-1..1), .handR / .handL, .gelenke, .geschwindigkeit.gehen
 *   .groesse  – echte Größe in Metern (Hüseyin 1,80, Yagmur 1,68)
 *   .hoehe    – Höhe des Modells in eigenen Einheiten (bei scale 1)
 *   .aufGroesse(einheitenProMeter) – skaliert die Figur auf ihre echte Größe in der Welt (gibt die Figur zurück)
 *   .dispose() – Geometrien, Materialien, Texturen freigeben und aus der Szene nehmen
 *
 * Platzieren in der Stadt (render3d.js, dort gilt METER = 0.08):
 *   const hue = LC_FAMILIE.hueseyin({ srgb: true }).aufGroesse(METER);     // 1,80 m groß
 *   hue.position.set(lamboX + 0.12, 0, lamboZ + 0.05);                      // neben die Fahrertür seines Lambos
 *   hue.rotation.y = Math.atan2(leonX - hue.position.x, leonZ - hue.position.z); // zu Leon schauen
 *   scene.add(hue);   // im Bild-Loop: hue.update(dt) – steht locker da; hue.spiele("winken") wenn Leon nah ist,
 *                     // hue.spiele("telefonieren") passt zum Joker „Hüseyin anrufen“.
 *   const mama = LC_FAMILIE.yagmur({ srgb: true }).aufGroesse(METER);       // 1,68 m groß
 *   mama.position.set(px, 0, pz); scene.add(mama);                         // auf die Promenade
 *   // Spazieren: mama.update(dt, "gehen") und pro Bild um mama.geschwindigkeit.gehen * dt * mama.scale.x vorwärts schieben.
 *   Schatten: figur.traverse(o => { if (o.isMesh) o.castShadow = true; });
 * Beide Figuren haben je unter 8000 Dreiecke (siehe .dreiecke).
 */
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  const glatt = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, k) => a + (b - a) * k;

  // ---------------------------------------------------------------- Werkzeug (wie in modelle3d.js)
  function werkzeug(THREE, srgb) {
    const weg = [];
    const merk = x => { weg.push(x); return x; };
    const farbe = hex => { const c = new THREE.Color(hex); return srgb ? c.convertSRGBToLinear() : c; };
    const std = (hex, o) => merk(new THREE.MeshStandardMaterial(Object.assign({ color: farbe(hex), roughness: 0.7, metalness: 0 }, o || {})));
    const tex = cv => { const t = merk(new THREE.CanvasTexture(cv)); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 2; return t; };
    const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); return m; };
    function entsorgen(gruppe) {
      if (gruppe.parent) gruppe.parent.remove(gruppe);
      weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) {} });
      weg.length = 0;
    }
    return { merk, farbe, std, tex, mesh, entsorgen };
  }
  function leinwand(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function ton(hex, k) {
    const c = parseInt(hex.slice(1), 16), f = x => Math.round(klemme(x, 0, 255)).toString(16).padStart(2, "0");
    if (k > 1) { const m = k - 1; return "#" + f(mix(c >> 16 & 255, 255, m)) + f(mix(c >> 8 & 255, 255, m)) + f(mix(c & 255, 255, m)); }
    return "#" + f((c >> 16 & 255) * k) + f((c >> 8 & 255) * k) + f((c & 255) * k);
  }
  function zufall(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // Randlicht (gleicher Shader-Schnipsel wie modelle3d.js)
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
  function kapselGeo(THREE, r1, r2, len, seg) {
    const p = [], n = 3;
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * r2), -len + Math.sin(a) * r2)); }
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; p.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * r1), Math.sin(a) * r1)); }
    return new THREE.LatheGeometry(p, seg || 10);
  }
  function verschmelze(THREE, teile) {
    let n = 0;
    const gs = teile.map(t => { const g = t.geo.index ? t.geo.toNonIndexed() : t.geo.clone(); g.applyMatrix4(t.matrix); n += g.attributes.position.count; return g; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    gs.forEach((g, i) => {
      const m = g.attributes.position.count, c = teile[i].farbe;
      pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
      for (let k = 0; k < m; k++) { col[(o + k) * 3] = c.r; col[(o + k) * 3 + 1] = c.g; col[(o + k) * 3 + 2] = c.b; }
      o += m; g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return out;
  }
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

  // ---------------------------------------------------------------- Kopfform
  // Faktor für den Kopfradius (Eingabe: Einheitsvektor). wange = Wangenknochen (wangeY = Höhe), kiefer = kantige
  // Kieferlinie, kinnV = definiertes Kinn, unten = weiches Oval (unten schmaler)
  function kopfFormer(p) {
    return (x, y, z) => {
      const ax = Math.abs(x);
      const wange = p.wange * Math.exp(-((ax - 0.6) * (ax - 0.6) + (y - p.wangeY) * (y - p.wangeY) + (z - 0.62) * (z - 0.62)) / 0.06);
      const kinn = -0.07 * glatt((-y - 0.55) / 0.45) * (0.6 + 0.4 * ax);
      const kiefer = p.kiefer * glatt((-y - 0.1) / 0.5) * glatt((ax - 0.25) / 0.45) * glatt((z + 0.3) / 0.5);
      const kinnV = p.kinnV * Math.exp(-(ax * ax / 0.07 + (y + 0.8) * (y + 0.8) / 0.06)) * glatt(z / 0.5);
      const hinten = 0.045 * glatt((-z - 0.15) / 0.6) * glatt((y + 0.35) / 0.6);
      const unten = -p.unten * glatt((-y - 0.12) / 0.8) * x * x;
      return 1 + wange + kinn + kiefer + kinnV + hinten + unten;
    };
  }
  function forme(geo, kf) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z) || 1, k = kf(x / l, y / l, z / l);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    geo.computeVertexNormals();
    return geo;
  }
  function haaransatz(phi, o) {
    const st = o.stirn, sl = o.schlaefe, nk = o.nacken;
    return phi < 0.55 ? st - phi * 0.12 : phi < 1.35 ? mix(st - 0.066, sl, glatt((phi - 0.55) / 0.8)) : mix(sl, nk, glatt((phi - 1.35) / 1.3));
  }
  // Haarkappe: Kugel nur oberhalb des Haaransatzes; o.dicke(x,y,z) Zusatzdicke, o.faerbe(col, x,y,z, ueber)
  function haarKappe(THREE, W, KR, kf, o) {
    const geo = W.merk(new THREE.SphereGeometry(KR, o.ws || 30, o.hs || 20));
    const p = geo.attributes.position, n = p.count, drin = new Uint8Array(n), col = new Float32Array(n * 3), tmp = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = p.getX(i) / KR, y = p.getY(i) / KR, z = p.getZ(i) / KR;
      const phi = Math.abs(Math.atan2(x, z)), grenze = haaransatz(phi, o) + (o.ansatzX ? o.ansatzX(x, z) : 0), ueber = y - grenze;
      const dicke = kf(x, y, z) * (1.022 + o.dicke(x, y, z) + 0.015 * glatt(ueber / 0.3));
      drin[i] = ueber > -0.12 ? 1 : 0;
      if (ueber < 0) {
        const hr = Math.sqrt(Math.max(0, 1 - grenze * grenze)), w = Math.atan2(x, z);
        p.setXYZ(i, Math.sin(w) * hr * KR * dicke, grenze * KR * dicke, Math.cos(w) * hr * KR * dicke);
      } else p.setXYZ(i, p.getX(i) * dicke, p.getY(i) * dicke, p.getZ(i) * dicke);
      o.faerbe(tmp, x, y, z, ueber, phi);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    const idx = geo.index.array, neu = [];
    for (let k = 0; k < idx.length; k += 3) if (drin[idx[k]] && drin[idx[k + 1]] && drin[idx[k + 2]]) neu.push(idx[k], idx[k + 1], idx[k + 2]);
    geo.setIndex(neu); geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    return geo;
  }
  // Strähne als flache Röhre entlang einer Kurve (pkt: Vector3-Liste). breite(t), dicke(t), farbe(t) -> Color
  function straehneDazu(THREE, puffer, pkt, o) {
    const kurve = new THREE.CatmullRomCurve3(pkt, false, "centripetal");
    const N = o.n || 12, R = o.r || 5, start = puffer.pos.length / 3;
    const P = new THREE.Vector3(), T = new THREE.Vector3(), A = new THREE.Vector3(), S = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      kurve.getPointAt(t, P); kurve.getTangentAt(t, T);
      if (o.aussen) o.aussen(P, A); else A.set(P.x, 0, P.z);
      A.addScaledVector(T, -A.dot(T)); if (A.lengthSq() < 1e-8) A.set(0, 0, 1); A.normalize();
      S.crossVectors(T, A).normalize();
      const b = o.breite(t), d = o.dicke(t);
      o.farbe(t, c);
      for (let j = 0; j < R; j++) {
        const w = j / R * TAU, cw = Math.cos(w), sw = Math.sin(w);
        puffer.pos.push(P.x + S.x * cw * b + A.x * sw * d, P.y + S.y * cw * b + A.y * sw * d, P.z + S.z * cw * b + A.z * sw * d);
        const hell = 0.86 + 0.2 * Math.max(0, sw) + 0.06 * cw;
        puffer.col.push(c.r * hell, c.g * hell, c.b * hell);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
      const a = start + i * R + j, b = start + i * R + (j + 1) % R, a2 = a + R, b2 = b + R;
      puffer.idx.push(a, a2, b, b, a2, b2);
    }
  }
  function pufferGeo(THREE, W, puffer) {
    const g = W.merk(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(puffer.pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(puffer.col, 3));
    g.setIndex(puffer.idx); g.computeVertexNormals();
    return g;
  }

  // ---------------------------------------------------------------- Gesicht (Leinwand 512 x 512, gezeichnet in 512 x 432)
  // Die Maske deckt PHI x TH (Bogenmaß) vor dem Kopf ab; 512 x 432 hält Kreise rund.
  const M_PHI = 1.6, M_TH0 = 0.9, M_TH = 1.35, LW = 512, LH = 432;
  function aufMaske(x, y) { // Einheitsvektor (vorn) -> Leinwand-Punkt
    const z = Math.sqrt(Math.max(1e-4, 1 - x * x - y * y)), phi = Math.atan2(z, -x), th = Math.acos(klemme(y, -1, 1));
    return [(phi - (Math.PI / 2 - M_PHI / 2)) / M_PHI * LW, (th - M_TH0) / M_TH * LH];
  }
  // Bartschatten (Hüseyin): 0..1 auf dem Kopf (Einheitsvektor)
  function bartMenge(x, y, z) {
    if (z < -0.3) return 0;
    const ax = Math.abs(x);
    const linie = mix(-0.255, 0.1, glatt((ax - 0.36) / 0.5));
    let b = glatt((linie - y) / 0.08);
    const m = (x / 0.2) * (x / 0.2) + ((y + 0.37) / 0.045) * ((y + 0.37) / 0.045);
    if (m < 1.6) b *= 0.25 + 0.75 * glatt((m - 0.7) / 0.9);
    return b * glatt((z + 0.3) / 0.35);
  }

  // Bartschatten als glatte Alpha-Fläche (Leinwand-Koordinaten LW x LH), einmal gerechnet und weich skaliert
  const BART_CACHE = {};
  function bartSchatten(farbe, staerke, k) {
    const key = farbe + staerke;
    if (BART_CACHE[key]) return BART_CACHE[key];
    const w = 160, h = 135, cv = leinwand(w, h), g = cv.getContext("2d"), id = g.createImageData(w, h);
    const c = parseInt(farbe.slice(1), 16), R = c >> 16 & 255, G = c >> 8 & 255, B = c & 255;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const phi = (i + 0.5) / w * M_PHI + (Math.PI / 2 - M_PHI / 2), th = (j + 0.5) / h * M_TH + M_TH0;
      const r = Math.sin(th), x = -r * Math.cos(phi), y = Math.cos(th), z = r * Math.sin(phi);
      // zum Maskenrand hin ausblenden: dort übernimmt der (gleich weiche) Schatten in den Kopf-Vertexfarben
      const rand = glatt(Math.min(i, w - 1 - i) / (w * 0.12)) * glatt(Math.min(j, h - 1 - j) / (h * 0.1));
      const b = bartMenge(x, y, z), q = (j * w + i) * 4;
      id.data[q] = R; id.data[q + 1] = G; id.data[q + 2] = B; id.data[q + 3] = Math.round(255 * klemme(b * staerke * 0.16 * rand, 0, 1));
    }
    g.putImageData(id, 0, 0);
    return (BART_CACHE[key] = cv);
  }

  function maleGesicht(g, o) {
    const V = o.v, aus = o.aus, A = V.augGr || 1, cx = LW / 2, ey = 205 + (V.augY || 0), ex = 104 + (V.augAbst || 0), blick = o.blick || 0;
    const my = 334 + (V.mundY || 0);
    const K = o.k || 1;
    g.setTransform(K, 0, 0, K * 512 / LH, 0, 0);
    g.clearRect(0, 0, LW, LH);
    g.lineCap = "round"; g.lineJoin = "round";
    // Bäckchen
    [-1, 1].forEach(s => {
      const bx = cx + s * 150, by = 280, r = g.createRadialGradient(bx, by, 4, bx, by, 58);
      r.addColorStop(0, "rgba(255,105,115," + V.backen + ")"); r.addColorStop(1, "rgba(255,120,120,0)");
      g.fillStyle = r; g.fillRect(bx - 62, by - 62, 124, 124);
    });
    // Bartschatten: weich und gleichmäßig (kurz rasiert), als glatter Verlauf statt Punkte; Schnurrbart nur als zarter Schatten
    if (V.bart) {
      g.drawImage(bartSchatten(V.bartFarbe, V.bart, o.k), 0, 0, LW, LH);
      g.save(); g.filter = "blur(" + (4 * (o.k || 1)) + "px)"; g.fillStyle = V.bartFarbe;
      g.globalAlpha = V.bart * 0.3;
      g.beginPath(); g.moveTo(cx - 66, my - 8); g.quadraticCurveTo(cx - 36, my - 34, cx, my - 26); g.quadraticCurveTo(cx + 36, my - 34, cx + 66, my - 8);
      g.quadraticCurveTo(cx + 34, my - 16, cx, my - 13); g.quadraticCurveTo(cx - 34, my - 16, cx - 66, my - 8); g.fill();
      g.globalAlpha = V.bart * 0.18; g.beginPath(); g.ellipse(cx, my + 36, 26, 14, 0, 0, TAU); g.fill();
      g.restore();
      if (o.fein) { // ganz feine, gleichmäßig verteilte Härchen – nur als Struktur, kaum sichtbar
        const rnd = zufall(31); g.fillStyle = V.bartFarbe;
        for (let i = 0; i < 2600; i++) {
          const x = rnd() * 1.8 - 0.9, y = -0.15 - rnd() * 0.85, z2 = 1 - x * x - y * y; if (z2 < 0.05) continue;
          const b = bartMenge(x, y, Math.sqrt(z2)); if (b < 0.3) continue;
          const [px, py] = aufMaske(x, y); g.globalAlpha = 0.07 * V.bart; g.fillRect(px, py, 0.9, 1.6);
        }
        g.globalAlpha = 1;
      }
    }
    // Augenbrauen: als gefüllte Form (innen dick, außen spitz)
    g.fillStyle = V.braue;
    [-1, 1].forEach(s => {
      const hoch = aus === "staunen" ? -18 : aus === "lachen" ? -8 : 0, keck = V.keck && s === 1 ? -7 : 0;
      const x0 = cx + s * (ex - 52 * A), x1 = cx + s * (ex + 50 * A), xm = cx + s * (ex + 6);
      const y0 = ey - V.braueY + 14 + hoch, ym = ey - V.braueY - V.braueBogen + hoch + keck, y1 = ey - V.braueY + 10 + hoch + keck;
      const d = V.braueDicke;
      if (o.fein) { g.save(); g.filter = "blur(" + (1.4 * K) + "px)"; g.globalAlpha = 0.85; }
      g.beginPath(); g.moveTo(x0, y0 + d * 0.5);
      g.quadraticCurveTo(xm - s * 10, ym - d * 0.55, x1, y1);
      g.quadraticCurveTo(xm - s * 6, ym + d * 0.55, x0, y0 + d * 1.1 + 2);
      g.closePath(); g.fill();
      if (o.fein) {
        g.restore(); g.save(); g.strokeStyle = V.braue; g.lineWidth = 1.3; g.globalAlpha = 0.7;
        for (let i = 0; i < 34; i++) {
          const t = (i + 0.5) / 34, u = 1 - t, px = u * u * x0 + 2 * u * t * (xm - s * 10) + t * t * x1, py = u * u * (y0 + d * 0.8) + 2 * u * t * ym + t * t * y1;
          const off = (((i * 37) % 9) / 8 - 0.5) * d * 0.9 * (1 - 0.6 * t), l = 6 + (i * 13) % 5;
          g.beginPath(); g.moveTo(px, py + off); g.lineTo(px + s * l * 0.85, py + off - l * mix(0.7, 0.15, t)); g.stroke();
        }
        g.restore();
      }
    });
    // Augen: Mandelform, dunkelbraune Iris, zwei Glanzpunkte, kräftiges Oberlid
    const linie = "#22161a";
    [-1, 1].forEach(s => {
      const x = cx + s * ex, rx = 44 * A, ryV = 47 * A * (V.augFlach || 1);
      if (o.zu || (aus === "lachen" && V.lachZu)) {
        g.strokeStyle = linie; g.lineWidth = 9; g.beginPath();
        if (o.zu) { g.moveTo(x - rx * 0.9, ey + 4); g.quadraticCurveTo(x, ey + 22, x + rx * 0.9, ey + 4); }
        else { g.moveTo(x - rx * 0.9, ey + 10); g.quadraticCurveTo(x, ey - 18, x + rx * 0.9, ey + 10); }
        g.stroke();
        if (V.wimpern) { g.lineWidth = 6; g.beginPath(); g.moveTo(x + s * rx * 0.85, ey + 6); g.lineTo(x + s * (rx + 12), ey - 4); g.stroke(); }
        return;
      }
      const ry = aus === "lachen" ? ryV * 0.78 : aus === "staunen" ? ryV * 1.08 : ryV;
      const ia = x - s * rx, aa = x + s * rx, iy0 = ey + ry * 0.14, ay0 = ey - ry * 0.12;
      const pfad = () => { g.beginPath(); g.moveTo(ia, iy0); g.bezierCurveTo(x - s * rx * 0.55, ey - ry * 1.3, x + s * rx * 0.55, ey - ry * 1.36, aa, ay0); g.bezierCurveTo(x + s * rx * 0.6, ey + ry * 1.18, x - s * rx * 0.5, ey + ry * 1.16, ia, iy0); g.closePath(); };
      g.save(); pfad(); g.fillStyle = "#ffffff"; g.fill(); g.clip();
      const ix = x + blick * 13 * A + s * 2, iy = ey + 4 * A, ir = 33 * A * (V.irisGr || 1);
      const gi = g.createRadialGradient(ix, iy + ir * 0.45, ir * 0.08, ix, iy, ir);
      gi.addColorStop(0, ton(V.iris, 1.6)); gi.addColorStop(0.6, V.iris); gi.addColorStop(1, ton(V.iris, 0.5));
      g.fillStyle = gi; g.beginPath(); g.arc(ix, iy, ir, 0, TAU); g.fill();
      if (o.fein) { // feine Irisfasern, dunkler Rand, weiche Pupille, Glanzlichter
        g.lineWidth = 1;
        for (let k = 0; k < 40; k++) { const w = k / 40 * TAU, r0 = ir * 0.58, r1 = ir * (0.86 + ((k * 7) % 4) * 0.03);
          g.strokeStyle = k % 3 ? "rgba(240,190,130,.26)" : "rgba(30,15,10,.22)"; g.beginPath(); g.moveTo(ix + Math.cos(w) * r0, iy + Math.sin(w) * r0); g.lineTo(ix + Math.cos(w + 0.05) * r1, iy + Math.sin(w + 0.05) * r1); g.stroke(); }
        g.strokeStyle = "rgba(20,10,10,.6)"; g.lineWidth = 2.6; g.beginPath(); g.arc(ix, iy, ir * 0.96, 0, TAU); g.stroke();
        const gp = g.createRadialGradient(ix, iy, ir * 0.4, ix, iy, ir * 0.58); gp.addColorStop(0, "#0d0809"); gp.addColorStop(1, "rgba(13,8,9,0)");
        g.fillStyle = gp; g.beginPath(); g.arc(ix, iy, ir * 0.58, 0, TAU); g.fill();
        const gh = g.createRadialGradient(ix - ir * 0.32, iy - ir * 0.38, 0, ix - ir * 0.32, iy - ir * 0.38, ir * 0.44); gh.addColorStop(0, "#fff"); gh.addColorStop(0.6, "rgba(255,255,255,.95)"); gh.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gh; g.beginPath(); g.ellipse(ix - ir * 0.32, iy - ir * 0.38, ir * 0.38, ir * 0.44, -0.4, 0, TAU); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(ix + ir * 0.4, iy + ir * 0.36, ir * 0.12, 0, TAU); g.fill();
        g.fillStyle = "rgba(255,255,255,.3)"; g.beginPath(); g.ellipse(ix, iy + ir * 0.6, ir * 0.34, ir * 0.1, 0, 0, TAU); g.fill();
      } else {
      g.fillStyle = "#120b0c"; g.beginPath(); g.arc(ix, iy, ir * 0.52, 0, TAU); g.fill();
      g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(ix - ir * 0.34, iy - ir * 0.4, ir * 0.34, ir * 0.4, -0.4, 0, TAU); g.fill();
      g.beginPath(); g.arc(ix + ir * 0.4, iy + ir * 0.36, ir * 0.15, 0, TAU); g.fill();
      }
      const sch = g.createLinearGradient(0, ey - ry, 0, ey - ry + 24 * A); sch.addColorStop(0, "rgba(70,30,40,.35)"); sch.addColorStop(1, "rgba(70,30,40,0)");
      g.fillStyle = sch; g.fillRect(x - rx, ey - ry * 1.3, rx * 2, 30 * A);
      g.restore();
      g.strokeStyle = linie; g.lineWidth = 8.5 * A * (V.lid || 1);
      g.beginPath(); g.moveTo(ia, iy0); g.bezierCurveTo(x - s * rx * 0.55, ey - ry * 1.3, x + s * rx * 0.55, ey - ry * 1.36, aa, ay0); g.stroke();
      if (V.wimpern) { // geschwungene Wimpern außen
        g.lineWidth = 5.5 * A;
        [[0.62, 9, 12], [0.8, 12, 11], [0.95, 15, 8]].forEach(([t, dx, dy]) => {
          const px = mix(x, aa, t), py = mix(ey - ry * 1.02, ay0, t * t) - 1;
          g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + s * dx * 0.4 * A, py - dy * A, px + s * dx * A, py - dy * 1.1 * A); g.stroke();
        });
      }
      if (o.fein) { // feine Wimpern am ganzen Oberlid (bei Yagmur länger, bei Hüseyin nur angedeutet)
        g.strokeStyle = linie; g.lineWidth = (V.wimpern ? 2.2 : 1.6) * A;
        for (let k = 0; k < 14; k++) {
          const t = 0.15 + k / 13 * 0.82, u = 1 - t;
          const px = u * u * u * ia + 3 * u * u * t * (x - s * rx * 0.55) + 3 * u * t * t * (x + s * rx * 0.55) + t * t * t * aa;
          const py = u * u * u * iy0 + 3 * u * u * t * (ey - ry * 1.3) + 3 * u * t * t * (ey - ry * 1.36) + t * t * t * ay0;
          const l = (V.wimpern ? 6 + 10 * t * t : 3 + 4 * t) * A;
          g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + s * l * 0.3, py - l * 0.8, px + s * l * 0.8, py - l * 0.9); g.stroke();
        }
      }
      // Unterlid ganz zart
      g.strokeStyle = "rgba(120,60,60,.28)"; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x - s * rx * 0.55, ey + ry * 0.95); g.quadraticCurveTo(x + s * rx * 0.1, ey + ry * 1.12, x + s * rx * 0.75, ey + ry * 0.62); g.stroke();
    });
    // Nasenschatten
    if (o.fein) {
      g.save(); g.filter = "blur(" + (3 * K) + "px)"; g.fillStyle = "rgba(150,75,55,.22)"; g.beginPath(); g.ellipse(cx, my - 46, 24, 7, 0, 0, TAU); g.fill();
      g.fillStyle = "rgba(150,75,55,.12)"; [-1, 1].forEach(s => { g.beginPath(); g.ellipse(cx + s * 24, my - 58, 8, 10, 0, 0, TAU); g.fill(); }); g.restore();
    } else {
    g.strokeStyle = "rgba(120,60,40,.25)"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(cx - 20, my - 52); g.quadraticCurveTo(cx, my - 42, cx + 20, my - 52); g.stroke();
    }
    // Mund
    const L = V.lippe;
    if (aus === "lachen" || aus === "staunen" || V.mund === "offen") {
      if (aus === "staunen") {
        g.fillStyle = "#7a2b3a"; g.beginPath(); g.ellipse(cx, my + 8, 20, 26, 0, 0, TAU); g.fill();
        if (L) { g.strokeStyle = L; g.lineWidth = 7; g.stroke(); }
      } else {
        const b = V.mundBreite || 62;
        g.fillStyle = "#7a2b3a"; g.beginPath(); g.moveTo(cx - b, my - 10); g.quadraticCurveTo(cx, my + 2, cx + b, my - 12); g.quadraticCurveTo(cx + b * 0.62, my + 40, cx, my + 42); g.quadraticCurveTo(cx - b * 0.62, my + 40, cx - b, my - 10); g.fill();
        g.save(); g.clip();
        g.fillStyle = "#fbf8f2"; g.beginPath(); g.moveTo(cx - b, my - 18); g.quadraticCurveTo(cx, my - 6, cx + b, my - 20); g.lineTo(cx + b, my - 2); g.quadraticCurveTo(cx, my + 18, cx - b, my - 2); g.closePath(); g.fill();
        g.fillStyle = "#ff8a9a"; g.beginPath(); g.ellipse(cx, my + 40, 26, 12, 0, 0, TAU); g.fill();
        g.restore();
        if (L) { // Lippen rosé-rot
          g.strokeStyle = L; g.lineWidth = 8;
          g.beginPath(); g.moveTo(cx - b, my - 10); g.quadraticCurveTo(cx - b * 0.3, my - 18, cx, my - 12); g.quadraticCurveTo(cx + b * 0.3, my - 18, cx + b, my - 12); g.stroke();
          g.lineWidth = 9; g.beginPath(); g.moveTo(cx - b * 0.9, my - 4); g.quadraticCurveTo(cx - b * 0.6, my + 40, cx, my + 44); g.quadraticCurveTo(cx + b * 0.6, my + 40, cx + b * 0.9, my - 6); g.stroke();
        }
      }
    } else if (V.mund === "schmunzeln") { // geschlossen, selbstbewusst, rechter Mundwinkel etwas höher
      const sch = V.schief || 0;
      g.strokeStyle = "#6e2f2c"; g.lineWidth = 10;
      g.beginPath(); g.moveTo(cx - 50, my - 6 + sch * 4); g.quadraticCurveTo(cx - 4, my + 22, cx + 56, my - 12 - sch * 12); g.stroke();
      g.strokeStyle = "rgba(170,90,70,.45)"; g.lineWidth = 9;
      g.beginPath(); g.moveTo(cx - 24, my + 22); g.quadraticCurveTo(cx + 4, my + 32, cx + 28, my + 20); g.stroke();
      g.strokeStyle = "rgba(120,55,45,.3)"; g.lineWidth = 4;
      g.beginPath(); g.arc(cx + 66, my - 16 - sch * 12, 10, Math.PI - 1.1, Math.PI + 0.5); g.stroke();
      g.beginPath(); g.arc(cx - 60, my - 6, 9, -0.5, 1.0); g.stroke();
    } else { // warmes, geschlossenes Lächeln mit vollen Lippen
      const b = V.mundBreite || 56;
      g.fillStyle = L || "#c84a5a";
      g.beginPath(); g.moveTo(cx - b, my - 8);
      g.quadraticCurveTo(cx - b * 0.45, my - 22, cx, my - 14); g.quadraticCurveTo(cx + b * 0.45, my - 22, cx + b, my - 8);
      g.quadraticCurveTo(cx + b * 0.5, my + 30, cx, my + 32); g.quadraticCurveTo(cx - b * 0.5, my + 30, cx - b, my - 8); g.fill();
      g.strokeStyle = ton(L || "#c84a5a", 0.55); g.lineWidth = 5;
      g.beginPath(); g.moveTo(cx - b, my - 8); g.quadraticCurveTo(cx, my + 14, cx + b, my - 8); g.stroke();
      g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.ellipse(cx + 8, my + 18, 16, 5, 0, 0, TAU); g.fill();
      g.strokeStyle = "rgba(170,80,70,.45)"; g.lineWidth = 4.5;
      g.beginPath(); g.arc(cx - b - 10, my - 12, 9, -0.4, 1.1); g.stroke();
      g.beginPath(); g.arc(cx + b + 10, my - 12, 9, Math.PI - 1.1, Math.PI + 0.4); g.stroke();
    }
  }

  // ---------------------------------------------------------------- Figur bauen
  function figur(THREE, W, c) {
    const { std, mesh, merk } = W;
    const D = c.masse, KR = D.KR, fx = D.BR / 0.212, fy = D.RH / 0.455;
    const kf = kopfFormer(c.kopfForm);
    const U = !!c.ultra, UF = U ? 1.6 : 1; // Ultra: feinere Rundungen, Texturen in doppelter Auflösung
    const cache = {};
    const geo = (k, fn) => cache[k] || (cache[k] = merk(fn()));
    const kap = (r1, r2, l, s) => geo("k" + [r1, r2, l, s].join(","), () => kapselGeo(THREE, r1, r2, l, Math.round((s || 8) * UF)));
    const ku = (r, a, b) => geo("s" + [r, a, b].join(","), () => new THREE.SphereGeometry(r, Math.round((a || 10) * UF), Math.round((b || 7) * UF)));
    const zy = (r1, r2, hh, s, offen) => geo("z" + [r1, r2, hh, s, offen].join(","), () => new THREE.CylinderGeometry(r1, r2, hh, Math.round((s || 14) * UF), 1, !!offen));
    const RANDF = W.farbe(c.randFarbe || "#ffdcb0");
    const mat = (hex, o, rand) => { const m = std(hex, o); return rand === 0 ? m : mitRand(m, RANDF, 0.42 * (rand == null ? 1 : rand)); };
    // Ultra: Stoffe als physikalisches Material mit leichtem Schimmer, reagieren dezent auf die Umgebung
    const stoff = U ? (hex, o, rand) => { const m = merk(new THREE.MeshPhysicalMaterial(Object.assign({ color: W.farbe(hex), roughness: 0.8, metalness: 0, sheen: W.farbe(ton(hex, 1.3)).multiplyScalar(0.35), envMapIntensity: 0.5 }, o || {})));
      return rand === 0 ? m : mitRand(m, RANDF, 0.42 * (rand == null ? 1 : rand)); } : mat;

    const mHaut = U ? mat(c.haut, { roughness: 0.6, envMapIntensity: 0.7 }, 0.7) : mat(c.haut, { roughness: 0.55 }, 0.7), mHautD = mat(ton(c.haut, 0.82), { roughness: 0.6 }, 0.5);
    const mHose = stoff(c.hose.farbe, { roughness: 0.8 }), mHoseH = stoff(c.hose.hell || ton(c.hose.farbe, 1.15), { roughness: 0.8 });
    const mAermel = stoff(c.oberteil.farbe, { roughness: 0.8 }), mAermelD = stoff(c.oberteil.manschette || ton(c.oberteil.farbe, 0.85), { roughness: 0.7 });
    const mGold = mat("#ffc531", { metalness: 0.85, roughness: 0.28, emissive: W.farbe("#ff9d00"), emissiveIntensity: 0.18 }, 0.5);
    const mSilber = mat("#e8edf5", { metalness: 0.9, roughness: 0.22, emissive: W.farbe("#9fb4d6"), emissiveIntensity: 0.12 }, 0.4);
    const mPerle = mat("#fffaf0", { roughness: 0.18, metalness: 0.1, emissive: W.farbe("#fff1dc"), emissiveIntensity: 0.15 }, 0.6);
    const SC = c.schuhe, mSchuh = mat(SC.farbe, { roughness: 0.4, metalness: SC.metall || 0 }), mSohle = mat(SC.sohle, { roughness: 0.6 });

    const root = new THREE.Group();
    const koerper = new THREE.Group(); root.add(koerper);
    const hueftY = D.OB + D.UB + D.FH;
    const huefte = new THREE.Group(); huefte.position.y = hueftY; koerper.add(huefte);

    const profRoh = c.weiblich
      ? [[0, 0], [0.19, 0], [0.205, 0.03], [0.205, 0.09], [0.182, 0.18], [0.2, 0.28], [0.2, 0.33], [0.18, 0.39], [0.14, 0.43], [0.08, 0.45], [0, 0.455]]
      : [[0, 0], [0.19, 0], [0.205, 0.03], [0.214, 0.1], [0.216, 0.22], [0.214, 0.32], [0.198, 0.38], [0.155, 0.425], [0.08, 0.45], [0, 0.455]];
    const prof = profRoh.map(p => new THREE.Vector2(p[0] * fx, p[1] * fy));
    const rBei = y => { for (let i = 1; i < prof.length; i++) if (prof[i].y >= y) { const a = prof[i - 1], b = prof[i]; return mix(a.x, b.x, (y - a.y) / Math.max(1e-6, b.y - a.y)); } return 0; };
    const vorn = y => rBei(y) * D.TZ;
    // v-Koordinate der Drehkörper-Textur für eine Höhe y (v läuft über die Profilpunkte)
    const vBei = y => { for (let i = 1; i < prof.length; i++) if (prof[i].y >= y) { const a = prof[i - 1], b = prof[i]; return (i - 1 + (y - a.y) / Math.max(1e-6, b.y - a.y)) / (prof.length - 1); } return 1; };

    // ---------- Beine ----------
    function schuh(f) {
      const L = 0.15 * (D.schuhGr || 1), B = 0.07 * (D.schuhGr || 1);
      const so = mesh(ku(1, 14, 6), mSohle, 0, -0.062, 0.03); so.scale.set(B * 1.02, 0.018, L * 0.98); f.add(so);
      const ob = mesh(ku(1, 14, 8), mSchuh, 0, -0.03, 0.03); ob.scale.set(B * 0.95, c.ballerina ? 0.032 : 0.048, L * 0.92); f.add(ob);
      if (c.ballerina) { const sp = mesh(ku(0.016, 8, 6), mGold, 0, -0.006, 0.03 + L * 0.55); f.add(sp); }
      else { const st = mesh(ku(1, 8, 6), mat(SC.akzent, { roughness: 0.5 }), 0, -0.01, 0.06); st.scale.set(B * 0.6, 0.02, L * 0.42); st.rotation.x = 0.35; f.add(st); }
    }
    const HS = c.hose;
    function bein(s) {
      const b = new THREE.Group(); b.position.set(s * D.BR * 0.42, -0.02, 0); huefte.add(b);
      const r = D.beinR, lang = HS.art === "lang";
      b.add(mesh(kap(lang ? r : r * 0.8, lang ? r * 0.88 : r * 0.72, D.OB), lang ? mHose : mHaut));
      const knie = new THREE.Group(); knie.position.y = -D.OB; b.add(knie);
      knie.add(mesh(kap(lang ? r * 0.88 : r * 0.72, lang ? r * 0.84 : r * 0.56, D.UB), lang ? mHose : mHaut));
      if (lang) knie.add(mesh(zy(r * 0.9, r * 0.9, 0.035, 12), mHoseH, 0, -D.UB + 0.03, 0));
      const fuss = new THREE.Group(); fuss.position.y = -D.UB; knie.add(fuss);
      schuh(fuss);
      return { b, knie, fuss };
    }
    const BL = bein(1), BR = bein(-1);

    // ---------- Rumpf (Drehkörper mit gemalter Kleidung: vorn = Mitte der Textur) ----------
    const rumpf = new THREE.Group(); rumpf.position.y = 0.015; huefte.add(rumpf);
    const rcv = leinwand(512 * UF, 256 * UF), rg = rcv.getContext("2d");
    if (U) rg.setTransform(UF, 0, 0, UF, 0, 0);
    c.rumpfMalen(rg, 512, 256, vBei, fy, U);
    if (U) { // feine Stoffstruktur (Köper) über der ganzen Kleidung
      rg.globalAlpha = 0.05; rg.strokeStyle = "#000000"; rg.lineWidth = 0.6;
      for (let k = -256; k < 512; k += 3) { rg.beginPath(); rg.moveTo(k, 256); rg.lineTo(k + 256, 0); rg.stroke(); }
      rg.globalAlpha = 1;
    }
    const rTex = W.tex(rcv); if (U) rTex.anisotropy = 4;
    const torso = mesh(merk(new THREE.LatheGeometry(prof, U ? 40 : 20, Math.PI)), stoff("#ffffff", { roughness: 0.8, map: rTex })); torso.scale.z = D.TZ; rumpf.add(torso);
    const zub = {};

    // ---------- Arme ----------
    function arm(s) {
      const sch = new THREE.Group(); sch.position.set(s * (D.BR - 0.008 * fx), D.RH * 0.8, 0); rumpf.add(sch);
      const r = D.armR, kurz = c.oberteil.aermel === "kurz";
      if (kurz) { sch.add(mesh(kap(r * 1.22, r * 1.2, D.OA * 0.42), mAermel)); sch.add(mesh(kap(r * 0.86, r * 0.76, D.OA), mHaut)); }
      else sch.add(mesh(kap(r * 1.06, r * 0.95, D.OA), mAermel));
      const ell = new THREE.Group(); ell.position.y = -D.OA; sch.add(ell);
      ell.add(mesh(kap(kurz ? r * 0.76 : r * 0.95, kurz ? r * 0.64 : r * 0.88, D.UA), kurz ? mHaut : mAermel));
      if (!kurz) ell.add(mesh(zy(r * 0.84, r * 0.84, 0.035, 12), mAermelD, 0, -D.UA + 0.004, 0));
      const hand = new THREE.Group(); hand.position.y = -D.UA - 0.03; ell.add(hand);
      const hg = new THREE.Group(); hg.scale.setScalar(D.handGr); hand.add(hg);
      const palm = mesh(ku(1, 10, 8), mHaut, 0, -0.012, 0); palm.scale.set(0.03, 0.046, 0.044); hg.add(palm);
      const fi = mesh(ku(1, 10, 6), mHaut, -s * 0.004, -0.055, 0); fi.scale.set(0.022, 0.032, 0.04); fi.rotation.z = -s * 0.25; hg.add(fi);
      const d = mesh(kap(0.0125, 0.011, 0.03, 6), mHaut, -s * 0.016, -0.012, 0.036); d.rotation.x = -0.75; d.rotation.z = -s * 0.45; hg.add(d);
      return { sch, ell, hand };
    }
    const AL = arm(1), AR = arm(-1);

    // ---------- Hals, Kopf ----------
    const HALS = c.hals || 1.1;
    rumpf.add(mesh(kap(0.056 * fx, 0.062 * fx, 0.1, 10), mHaut, 0, D.RH * (HALS + 0.02), 0));
    const kopf = new THREE.Group(); kopf.position.set(0, D.RH * HALS, 0.01); rumpf.add(kopf);
    const schaedel = new THREE.Group(); schaedel.position.y = KR * 0.92; schaedel.scale.fromArray(c.kopfSkala || [1, 1.04, 0.97]); kopf.add(schaedel);
    // Kopf mit Vertexfarben (Haut, optional Bartschatten)
    const kgeo = forme(merk(new THREE.SphereGeometry(KR, U ? 48 : 22, U ? 36 : 16)), kf);
    {
      const p = kgeo.attributes.position, col = new Float32Array(p.count * 3), h = W.farbe(c.haut), b = W.farbe(c.bartFarbe || "#2a2224"), t = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), l = Math.hypot(x, y, z);
        const m = c.bart ? bartMenge(x / l, y / l, z / l) * c.bart * 0.55 : 0;
        t.copy(h).lerp(b, m); col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
      }
      kgeo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    }
    schaedel.add(mesh(kgeo, mitRand(std("#ffffff", U ? { roughness: 0.6, envMapIntensity: 0.7, vertexColors: true } : { roughness: 0.55, vertexColors: true }), RANDF, 0.3)));
    [-1, 1].forEach(s => {
      const o = mesh(ku(1, 10, 8), mHaut, s * KR * 0.96, -KR * 0.06, -KR * 0.03); o.scale.set(KR * 0.13, KR * 0.24, KR * 0.18); o.rotation.y = s * 0.5; schaedel.add(o);
      const oi = mesh(ku(1, 8, 6), mHautD, s * KR * 1.03, -KR * 0.06, 0); oi.scale.set(KR * 0.05, KR * 0.14, KR * 0.09); oi.rotation.y = s * 0.5; schaedel.add(oi);
      if (c.ohrringe) { const pe = mesh(ku(KR * 0.055, 8, 6), mPerle, s * KR * 1.0, -KR * 0.27, KR * 0.02); schaedel.add(pe); }
    });
    const NS = c.nase; const nase = mesh(ku(1, 12, 8), mHaut, 0, -KR * 0.17, KR * NS[3]); nase.scale.set(KR * NS[0], KR * NS[1], KR * NS[2]); schaedel.add(nase);
    const nr = mesh(ku(1, 10, 8), mHaut, 0, -KR * 0.07, KR * (NS[3] - 0.045)); nr.scale.set(KR * 0.05, KR * 0.12, KR * 0.045); nr.rotation.x = -0.3; schaedel.add(nr);
    // Gesichtsmaske
    const GS = U ? 1024 : 512, gcv = leinwand(GS, GS), gctx = gcv.getContext("2d"), gTex = W.tex(gcv); if (U) gTex.anisotropy = 8;
    const gMat = std("#ffffff", { map: gTex, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
    const maske = mesh(forme(merk(new THREE.SphereGeometry(KR * 1.004, U ? 40 : 20, U ? 28 : 13, Math.PI / 2 - M_PHI / 2, M_PHI, M_TH0, M_TH)), kf), gMat);
    maske.renderOrder = 2; schaedel.add(maske);
    // Frisur (von der Figur gebaut, bekommt Kopf-Werkzeuge)
    const mHaar = mitRand(std("#ffffff", U ? { vertexColors: true, roughness: 0.58, envMapIntensity: 0.3, side: THREE.DoubleSide } : { vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }), W.farbe(c.haarRand || "#ffe0b0"), 0.28);
    const frisur = new THREE.Group(); schaedel.add(frisur);
    c.frisurBauen({ THREE, W, KR, kf, frisur, kopf, schaedel, mHaar, mesh, D, fx, fy, U });
    // Kleidungsteile in 3D (Kragen, Rock, Schmuck ...)
    c.extras({ THREE, W, mat, stoff, mesh, ku, zy, kap, rumpf, huefte, kopf, AL, AR, D, fx, fy, rBei, vorn, mGold, mSilber, mPerle, zub, KR, U });

    // ---------- Gelenke, Grundhaltung ----------
    const G = { koerper, huefte, rumpf, kopf, schaedel, beinL: BL.b, knieL: BL.knie, fussL: BL.fuss, beinR: BR.b, knieR: BR.knie, fussR: BR.fuss, schulterL: AL.sch, ellbogenL: AL.ell, handL: AL.hand, schulterR: AR.sch, ellbogenR: AR.ell, handR: AR.hand };
    const basis = new Map();
    Object.values(G).forEach(o => basis.set(o, { p: o.position.clone(), s: o.scale.clone() }));
    function ruhe() {
      Object.values(G).forEach(o => { const b = basis.get(o); o.position.copy(b.p); o.rotation.set(0, 0, 0); o.scale.copy(b.s); });
      G.schulterL.rotation.z = 0.12; G.schulterR.rotation.z = -0.12; G.ellbogenL.rotation.x = -0.18; G.ellbogenR.rotation.x = -0.18;
    }
    const wg = c.weiblich ? 1 : 0;
    const P = {
      stehen(t) {
        ruhe();
        const atem = Math.sin(t * 2.1), w = Math.sin(t * 0.55), w2 = Math.sin(t * 0.9 + 1);
        G.huefte.rotation.z = 0.04 + wg * 0.03 + w * 0.025; G.huefte.position.x = 0.012 + w * 0.01; G.rumpf.rotation.z = -0.06 - wg * 0.02 - w * 0.03;
        G.beinL.rotation.z = -0.04; G.beinR.rotation.z = -0.02 - wg * 0.04; G.knieR.rotation.x = 0.12; G.beinR.rotation.x = -0.06; G.fussR.rotation.y = -0.2;
        G.rumpf.scale.set(1 + atem * 0.008, 1 + atem * 0.014, 1 + atem * 0.012); G.rumpf.rotation.x = -0.03 + atem * 0.01;
        G.kopf.rotation.z = 0.05 + wg * 0.04 + Math.sin(t * 0.7) * 0.04; G.kopf.rotation.y = Math.sin(t * 0.45) * 0.14 + w2 * 0.04; G.kopf.rotation.x = -0.04 - atem * 0.015;
        G.schulterL.rotation.z = 0.14 + atem * 0.02; G.schulterR.rotation.z = -0.16 - atem * 0.02; G.schulterL.rotation.x = 0.06 + w * 0.03; G.schulterR.rotation.x = -0.08 - w * 0.03;
        G.ellbogenL.rotation.x = -0.32; G.ellbogenR.rotation.x = -0.26;
        if (c.handTasche) { G.schulterR.rotation.z = -0.22; G.schulterR.rotation.x = 0.12; G.ellbogenR.rotation.x = -0.12; G.handR.rotation.y = -0.4; }
      },
      laufen(t) {
        ruhe();
        const p = t * TAU * 0.95, s = Math.sin(p), c2 = Math.cos(p), sw = c.weiblich ? 0.4 : 0.55;
        G.beinL.rotation.x = -s * sw; G.beinR.rotation.x = s * sw;
        G.knieL.rotation.x = 0.08 + 0.7 * Math.pow(Math.max(0, c2), 1.4); G.knieR.rotation.x = 0.08 + 0.7 * Math.pow(Math.max(0, -c2), 1.4);
        G.fussL.rotation.x = -G.knieL.rotation.x * 0.3 + Math.max(0, s) * 0.25; G.fussR.rotation.x = -G.knieR.rotation.x * 0.3 + Math.max(0, -s) * 0.25;
        G.schulterL.rotation.x = s * 0.45; G.schulterR.rotation.x = -s * 0.45; G.schulterL.rotation.z = 0.14; G.schulterR.rotation.z = -0.14;
        G.ellbogenL.rotation.x = -0.35 - Math.max(0, -s) * 0.4; G.ellbogenR.rotation.x = -0.35 - Math.max(0, s) * 0.4;
        G.koerper.position.y = Math.abs(c2) * 0.035 - 0.01;
        G.huefte.rotation.y = -s * (0.08 + wg * 0.05); G.huefte.rotation.z = s * (0.035 + wg * 0.03);
        G.rumpf.rotation.y = s * 0.14; G.rumpf.rotation.x = 0.04; G.rumpf.rotation.z = -s * 0.03;
        G.kopf.rotation.y = -s * 0.1; G.kopf.rotation.x = -0.05 + Math.cos(2 * p) * 0.03; G.kopf.rotation.z = s * 0.03;
      },
      winken(t) {
        P.stehen(t);
        const k = glatt(t / 0.25), sw = Math.sin(t * 10);
        G.koerper.position.y = Math.abs(Math.sin(t * 5)) * 0.01 * k;
        G.schulterR.rotation.z = mix(G.schulterR.rotation.z, -2.5, k); G.schulterR.rotation.x = -0.25 * k;
        G.ellbogenR.rotation.x = 0; G.ellbogenR.rotation.z = mix(0, -0.35 + sw * 0.5, k); G.handR.rotation.set(0, 0, 0);
        G.rumpf.rotation.z = mix(G.rumpf.rotation.z, 0.06 + sw * 0.02, k); G.kopf.rotation.z = -0.12 * k; G.kopf.rotation.y *= 1 - k * 0.8;
      },
      jubeln(t) {
        ruhe();
        const ph = (t % 0.8) / 0.8, hb = Math.max(0, Math.sin(ph * TAU));
        G.koerper.position.y = hb * 0.12;
        G.knieL.rotation.x = G.knieR.rotation.x = (1 - hb) * 0.35; G.beinL.rotation.x = G.beinR.rotation.x = -(1 - hb) * 0.18; G.fussL.rotation.x = G.fussR.rotation.x = -(1 - hb) * 0.15;
        G.schulterL.rotation.z = 2.6 + Math.sin(t * 12) * 0.1; G.schulterR.rotation.z = -2.6 - Math.sin(t * 12) * 0.1;
        G.ellbogenL.rotation.x = G.ellbogenR.rotation.x = -0.25;
        G.kopf.rotation.x = -0.18; G.kopf.rotation.z = Math.sin(t * 4) * 0.08; G.rumpf.rotation.y = Math.sin(t * 4.5) * 0.1;
      },
      telefonieren(t) { // Handy ans rechte Ohr, linke Hand locker, ab und zu nicken
        P.stehen(t);
        const k = glatt(t / 0.35);
        G.schulterR.rotation.x = mix(G.schulterR.rotation.x, -1.5, k); G.schulterR.rotation.z = mix(G.schulterR.rotation.z, -0.3, k);
        G.ellbogenR.rotation.x = mix(G.ellbogenR.rotation.x, -2.05, k); G.ellbogenR.rotation.y = mix(0, 0.15, k); G.ellbogenR.rotation.z = mix(0, 0.55, k); G.schulterR.rotation.y = mix(0, 0.35, k);
        G.handR.rotation.set(mix(0, 0.15, k), mix(0, -0.9, k), mix(0, 0.25, k));
        G.kopf.rotation.z = mix(G.kopf.rotation.z, -0.12, k); G.kopf.rotation.y *= 1 - k * 0.6; G.kopf.rotation.x += Math.max(0, Math.sin(t * 3)) * 0.07 * k;
        if (zub.handy) zub.handy.visible = k > 0.4;
      }
    };
    const GF = c.gesicht;
    let ausdruck = "froh", blick = 0, blinzT = 1 + Math.random() * 2, zuK = 0, schluessel = "";
    function maleG() {
      const zu = zuK > 0 ? 1 : 0, k = ausdruck + "|" + zu + "|" + Math.round(blick * 4);
      if (k === schluessel) return;
      schluessel = k;
      maleGesicht(gctx, { v: GF, aus: ausdruck, zu, blick, k: GS / 512, fein: U });
      gTex.needsUpdate = true;
    }
    const ALIAS = { gehen: "laufen", rennen: "laufen", spazieren: "laufen", anrufen: "telefonieren" };
    root.anim = { name: "stehen", t: 0, tempo: 1 };
    const UEB = blender(Object.values(G));
    let ruheAn = true, eigenAusdruck = null;
    const RUHE_P = 7 + Math.random() * 3;
    root.spiele = (name, o) => {
      name = ALIAS[name] || name; if (!P[name]) name = "stehen";
      if (root.anim.name !== name || (o && o.neu)) {
        if (!(o && o.hart)) UEB.merke(0.22);
        root.anim = { name, t: (o && o.ab) || 0, tempo: (o && o.tempo) || 1 };
      }
      return root;
    };
    root.ruheAktionen = an => { ruheAn = !!an; return root; };
    function ruheAktion(t) { // nach ein paar Sekunden: umschauen oder die eigene Ruhe-Geste (Uhr ansehen / Haare zurückstreichen)
      if (t < 3.5) return;
      const ts = t - 3.5, n = Math.floor(ts / RUHE_P), u = ts - n * RUHE_P, dauer = 2.4;
      if (u > dauer) return;
      const e = glatt(u / 0.4) * (1 - glatt((u - dauer + 0.4) / 0.4));
      if (n % 2 === 0) { const w = Math.sin(u / dauer * TAU); G.kopf.rotation.y += w * 0.6 * e; G.rumpf.rotation.y += w * 0.12 * e; }
      else if (c.ruheGeste === "uhr") { // linkes Handgelenk hoch, auf die Uhr schauen
        G.schulterL.rotation.x = mix(G.schulterL.rotation.x, -0.75, e); G.schulterL.rotation.z = mix(G.schulterL.rotation.z, 0.05, e);
        G.ellbogenL.rotation.x = mix(G.ellbogenL.rotation.x, -1.45, e); G.ellbogenL.rotation.y = mix(0, -0.9, e);
        G.kopf.rotation.x += 0.3 * e; G.kopf.rotation.y = mix(G.kopf.rotation.y, 0.35, e);
      } else { // rechte Hand streicht die Haare hinters Ohr
        G.schulterR.rotation.x = mix(G.schulterR.rotation.x, -0.6, e); G.schulterR.rotation.z = mix(G.schulterR.rotation.z, -0.55, e);
        G.ellbogenR.rotation.x = mix(G.ellbogenR.rotation.x, -2.3, e); G.handR.rotation.y = mix(0, -0.6, e);
        G.kopf.rotation.z = mix(G.kopf.rotation.z, 0.14, e);
      }
    }
    root.gesicht = a => { eigenAusdruck = a || null; ausdruck = a || "froh"; return root; };
    root.blick = b => { blick = klemme(b || 0, -1, 1); return root; };
    root.handR = AR.hand; root.handL = AL.hand; root.kopfPunkt = schaedel; root.gelenke = G;
    root.geschwindigkeit = { laufen: 0.95 * 1.6 * (D.OB + D.UB), gehen: 0.95 * 1.6 * (D.OB + D.UB) };
    let blickT = 2, blickZiel = 0;
    function update(dt, zustand) {
      if (zustand) root.spiele(zustand);
      const a = root.anim; a.t += dt * a.tempo;
      if (zub.handy) zub.handy.visible = false;
      P[a.name](a.t);
      if (a.name === "stehen" && ruheAn) ruheAktion(a.t);
      UEB.anwenden(dt);
      blinzT -= dt; if (blinzT <= 0) { zuK = 0.13; blinzT = 2 + Math.random() * 3; }
      if (zuK > 0) zuK -= dt;
      if (!eigenAusdruck) ausdruck = a.name === "winken" || a.name === "jubeln" ? "lachen" : "froh";
      blickT -= dt; if (blickT <= 0) { blickZiel = Math.random() < 0.5 ? 0 : (Math.random() * 2 - 1) * 0.7; blickT = 1.5 + Math.random() * 3; }
      blick += (blickZiel - blick) * Math.min(1, dt * 8);
      maleG();
    }
    Object.keys(P).forEach(n => { root[n] = t => { P[n](t); return root; }; });
    return { root, G, P, update, maleG, zub };
  }

  // Ultra: opts.detail === "ultra" oder die Effekt-Stufe steht gerade auf Ultra
  function istUltra(opts) { return opts.detail === "ultra" || (opts.detail == null && !!(window.LC_EFFEKTE && window.LC_EFFEKTE.aktuelleStufe === "ultra")); }
  function fertig(THREE, W, F, name, groesse, variante) {
    const root = F.root; root.name = name; root.userData.gesicht = variante;
    root.update = (dt, zustand) => F.update(dt, zustand);
    root.dispose = () => W.entsorgen(root);
    F.P.stehen(0); F.maleG();
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    root.hoehe = box.max.y - Math.min(0, box.min.y);
    root.groesse = groesse;
    root.aufGroesse = einheitenProMeter => { root.scale.setScalar(groesse * einheitenProMeter / root.hoehe); return root; };
    let n = 0; root.traverse(o => { if (o.isMesh && o.geometry) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    root.dreiecke = Math.round(n);
    return root;
  }

  // ======================================================================
  // Hüseyin: ca. 1,80 m, kurze schwarze Haare (Seiten kurz, oben Volumen nach oben/hinten), gepflegter Dreitagebart,
  // olivfarbene Haut, dunkelbraune Augen, kräftige Brauen, markantes Kinn, selbstbewusstes Schmunzeln.
  // Hellgrauer Blazer, weißes Hemd mit offenem Kragen, cremefarbene Hose, silberne Uhr links.
  // ======================================================================
  const H_VAR = {
    A: { gesicht: { mund: "schmunzeln", schief: 1, keck: true, braueY: 66, braueBogen: 12, braueDicke: 15, augFlach: 0.82, iris: "#3a2214", backen: 0.12, bart: 1, lid: 1.25 }, bart: 1.0, kiefer: 0.075, kinnV: 0.05 },
    B: { gesicht: { mund: "schmunzeln", schief: 0.6, keck: false, braueY: 60, braueBogen: 6, braueDicke: 17, augFlach: 0.76, iris: "#2e1b10", backen: 0.1, bart: 1.25, lid: 1.35, augY: 4 }, bart: 1.3, kiefer: 0.11, kinnV: 0.07 },
    C: { gesicht: { mund: "schmunzeln", schief: 0.4, keck: true, braueY: 70, braueBogen: 13, braueDicke: 13, augGr: 1.1, augFlach: 0.92, iris: "#43281a", backen: 0.18, bart: 0.75, lid: 1.15 }, bart: 0.75, kiefer: 0.045, kinnV: 0.03 }
  };
  function hueseyin(opts) {
    const THREE = window.THREE; opts = opts || {};
    const VAR = H_VAR[String(opts.gesicht || "A").toUpperCase()] ? String(opts.gesicht || "A").toUpperCase() : "A", HV = H_VAR[VAR];
    const W = werkzeug(THREE, opts.srgb !== false), ULTRA = istUltra(opts);
    const HAUT = "#c48c62", HAAR = "#0b0a0e", BART = "#221b1e";
    const BLAZER = "#9198a8", HEMD = "#fbfbfd";
    const gesicht = Object.assign({ braue: "#141217", bartFarbe: BART, lippe: null, wimpern: false, lachZu: false, mundBreite: 58 }, HV.gesicht);
    const F = figur(THREE, W, {
      ultra: ULTRA, weiblich: false, haut: HAUT, bart: HV.bart, bartFarbe: BART, gesicht, ruheGeste: "uhr", handTasche: false,
      kopfForm: { wange: 0.035, wangeY: -0.15, kiefer: HV.kiefer, kinnV: HV.kinnV, unten: 0 },
      kopfSkala: [0.98, 1.06, 0.97], nase: [0.11, 0.1, 0.09, 0.975],
      masse: { KR: 0.25, OB: 0.36, UB: 0.35, FH: 0.1, RH: 0.6, BR: 0.24, TZ: 0.7, OA: 0.29, UA: 0.27, beinR: 0.088, armR: 0.068, handGr: 1.12, schuhGr: 1.14 },
      oberteil: { farbe: BLAZER, aermel: "lang", manschette: HEMD },
      hose: { art: "lang", farbe: "#efe4cc", hell: "#f6eedc" },
      schuhe: { farbe: "#ffffff", sohle: "#d9dde6", akzent: "#c3c8d2" },
      haarRand: "#c9d4ff",
      rumpfMalen(g, w, h, vBei, fy, U) {
        // Blazer hellgrau, vorn offen: weißes Hemd mit offenem Kragen (Haut im V), Revers, zwei Knöpfe, türkises Einstecktuch
        g.fillStyle = BLAZER; g.fillRect(0, 0, w, h);
        const Y = y => (1 - vBei(y * fy)) * h, cx = w / 2;   // y im Profil (0..0.455) -> Pixel (oben = Hals)
        g.fillStyle = "rgba(255,255,255,.08)"; for (let i = 0; i < w; i += 6) g.fillRect(i, 0, 2, h);
        g.fillStyle = HEMD; g.beginPath(); g.moveTo(cx - 44, Y(0.47)); g.lineTo(cx + 44, Y(0.47)); g.lineTo(cx + 6, Y(0.17)); g.lineTo(cx - 6, Y(0.17)); g.closePath(); g.fill();
        g.fillStyle = HAUT; g.beginPath(); g.moveTo(cx - 20, Y(0.47)); g.lineTo(cx + 20, Y(0.47)); g.lineTo(cx, Y(0.355)); g.closePath(); g.fill();
        g.fillStyle = "#dfe2ea"; g.beginPath(); g.moveTo(cx - 22, Y(0.45)); g.lineTo(cx - 3, Y(0.37)); g.lineTo(cx - 38, Y(0.39)); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(cx + 22, Y(0.45)); g.lineTo(cx + 3, Y(0.37)); g.lineTo(cx + 38, Y(0.39)); g.closePath(); g.fill();
        g.fillStyle = "#a9b0bd";
        [-1, 1].forEach(s => { g.beginPath(); g.moveTo(cx + s * 44, Y(0.47)); g.lineTo(cx + s * 62, Y(0.42)); g.lineTo(cx + s * 50, Y(0.36)); g.lineTo(cx + s * 7, Y(0.17)); g.lineTo(cx + s * 30, Y(0.36)); g.closePath(); g.fill(); });
        g.strokeStyle = "#8f97a6"; g.lineWidth = 2;
        [-1, 1].forEach(s => { g.beginPath(); g.moveTo(cx + s * 44, Y(0.47)); g.lineTo(cx + s * 6, Y(0.17)); g.lineTo(cx + s * 4, 0 + h); g.stroke(); });
        g.fillStyle = "#e9edf4"; [0.14, 0.06].forEach(y => { g.beginPath(); g.arc(cx + 4, Y(y), 5, 0, TAU); g.fill(); });
        g.fillStyle = "#9aa2b0"; g.fillRect(cx - 98, Y(0.33), 40, 4);   // Brusttasche (seine linke Seite = Bild links)
        g.fillStyle = "#2fd4c4"; g.beginPath(); g.moveTo(cx - 94, Y(0.33)); g.lineTo(cx - 86, Y(0.37)); g.lineTo(cx - 78, Y(0.345)); g.lineTo(cx - 70, Y(0.372)); g.lineTo(cx - 64, Y(0.33)); g.closePath(); g.fill();
        g.fillStyle = "#9aa2b0"; [-1, 1].forEach(s => g.fillRect(cx + s * 80 - 22, Y(0.07), 44, 4));
        g.fillStyle = "#aeb5c2"; g.fillRect(0, h - 10, w, 10);
        if (U) { // Ultra: feine Steppnaht an Revers, Tasche und Saum, zarte Schattierung an den Seiten
          g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 0.9; g.setLineDash([2.5, 2]);
          [-1, 1].forEach(s => { g.beginPath(); g.moveTo(cx + s * 41, Y(0.465)); g.lineTo(cx + s * 58, Y(0.42)); g.lineTo(cx + s * 47, Y(0.36)); g.lineTo(cx + s * 9, Y(0.18)); g.stroke(); });
          g.strokeRect(cx - 99, Y(0.33) - 1, 42, 6); [-1, 1].forEach(s => g.strokeRect(cx + s * 80 - 23, Y(0.07) - 1, 46, 6));
          g.beginPath(); g.moveTo(0, h - 12); g.lineTo(w, h - 12); g.stroke(); g.setLineDash([]);
          const sd = g.createLinearGradient(0, 0, w, 0); sd.addColorStop(0, "rgba(60,70,90,.18)"); sd.addColorStop(0.25, "rgba(60,70,90,0)"); sd.addColorStop(0.75, "rgba(60,70,90,0)"); sd.addColorStop(1, "rgba(60,70,90,.18)");
          g.fillStyle = sd; g.fillRect(0, 0, w, h);
        }
      },
      frisurBauen(k) {
        const { THREE, W, KR, kf, frisur, mHaar, mesh, U } = k;
        const schwarz = W.farbe(HAAR), seite = W.farbe("#2e2729"), glanz = W.farbe(U ? "#3a3a4c" : "#24232c");
        // Kappe: Seiten ganz kurz (Fade, Haut schimmert durch), oben mehr Volumen
        frisur.add(mesh(haarKappe(THREE, W, KR, kf, {
          stirn: 0.5, schlaefe: 0.12, nacken: -0.45, ws: U ? 44 : 26, hs: U ? 30 : 18,
          dicke: (x, y, z) => 0.012 + 0.1 * glatt((y - 0.3) / 0.55) + 0.07 * Math.exp(-((z - 0.5) * (z - 0.5) + (y - 0.78) * (y - 0.78)) / 0.08),
          faerbe: (col, x, y, z, ueber, phi) => { const f = phi > 0.7 ? glatt((y - 0.05) / 0.4) : 1; col.copy(seite).lerp(schwarz, f); }
        }), mHaar));
        // oben: Strähnen nach oben und leicht nach hinten gebürstet (vorn etwas Tolle)
        const rnd = zufall(77), teile = [], basis = new THREE.ConeGeometry(1, 1, U ? 7 : 5, U ? 3 : 2, true); basis.translate(0, 0.5, 0);
        const d = new THREE.Vector3(), t = new THREE.Vector3(), x = new THREE.Vector3(), dir = new THREE.Vector3(), nn = new THREE.Vector3(), m = new THREE.Matrix4();
        let vers = 0;
        while (teile.length < (U ? 54 : 30) && vers++ < 3000) {
          d.set(rnd() * 2 - 1, rnd() * 0.6 + 0.4, rnd() * 2 - 1); if (d.lengthSq() > 1) continue; d.normalize();
          const phi = Math.abs(Math.atan2(d.x, d.z));
          if (d.y < haaransatz(phi, { stirn: 0.5, schlaefe: 0.12, nacken: -0.45 }) + 0.2 || d.y < 0.5 || d.z < -0.5) continue;
          const vornK = glatt((d.z + 0.1) / 0.8);
          t.set(d.x * 0.25, 0, -1); t.addScaledVector(d, -t.dot(d)).normalize();   // nach hinten
          dir.copy(t).addScaledVector(d, mix(0.08, 0.5, vornK)).normalize();        // vorn steiler nach oben
          x.crossVectors(dir, d).normalize(); nn.crossVectors(x, dir).normalize();
          const len = KR * mix(0.22, 0.34, vornK) * (0.85 + rnd() * 0.3), br = KR * (U ? 0.2 : 0.26) * (0.85 + rnd() * 0.3), knick = mix(0.7, 0.45, vornK);
          const g = basis.clone(), pa = g.attributes.position;
          for (let i = 0; i < pa.count; i++) { const yy = pa.getY(i); pa.setXYZ(i, pa.getX(i) * br * (1 - yy * 0.2), yy * len, pa.getZ(i) * br * 0.3 - knick * yy * yy * len); }
          g.computeVertexNormals();
          const r = kf(d.x, d.y, d.z) * KR * (1.0 + 0.1 * glatt((d.y - 0.3) / 0.55) + 0.02);
          m.makeBasis(x, dir, nn); m.setPosition(d.x * r, d.y * r, d.z * r);
          teile.push({ geo: g, matrix: m.clone(), farbe: schwarz.clone().lerp(glanz, U ? 0.25 + 0.75 * Math.exp(-(d.y - 0.8) * (d.y - 0.8) / 0.01) * rnd() : rnd() * 0.8) });
        }
        basis.dispose();
        const sg = W.merk(verschmelze(THREE, teile));
        teile.forEach(tl => tl.geo.dispose());
        frisur.add(mesh(sg, mHaar));
      },
      extras(k) {
        const { THREE, W, mat, stoff, mesh, ku, zy, kap, rumpf, huefte, AL, AR, D, fx, fy, rBei, vorn, mSilber, zub, U } = k;
        const mBl = stoff(BLAZER, { roughness: 0.8 }), mHe = stoff(HEMD, { roughness: 0.55 });
        if (U) { // Ultra: echte Knöpfe, Einstecktuch, Hemdknopf
          const mKn = mat("#e9edf4", { roughness: 0.3, metalness: 0.2, envMapIntensity: 1.1 }, 0.3);
          [0.14, 0.06].forEach(y => { const kn = mesh(zy(0.012, 0.012, 0.006, 12), mKn, 0.008, y * fy, vorn(y * fy) + 0.004); kn.rotation.x = Math.PI / 2; rumpf.add(kn); });
          const tuch = mesh(W.merk(new THREE.ConeGeometry(0.018, 0.03, 4)), mat("#2fd4c4", { roughness: 0.6 }, 0.3), -0.105 * fx, 0.345 * fy, vorn(0.34 * fy) + 0.004); tuch.rotation.z = 0.15; rumpf.add(tuch);
        }
        // Blazer-Saum über der Hüfte und Kragen hinten
        const saum = mesh(W.merk(new THREE.LatheGeometry([new THREE.Vector2(rBei(0.02) * 1.06, -0.1), new THREE.Vector2(rBei(0.02) * 1.05, 0.0), new THREE.Vector2(rBei(0.04) * 1.01, 0.05)], 22)), mat(BLAZER, { roughness: 0.8, side: THREE.DoubleSide }));
        saum.scale.z = D.TZ * 1.04; rumpf.add(saum);
        const kr = mesh(W.merk(new THREE.TorusGeometry(0.082 * fx, 0.024, 6, 18, Math.PI * 1.25)), mBl, 0, 0.44 * fy, -0.012); kr.rotation.x = Math.PI / 2 - 0.25; kr.rotation.z = -Math.PI * 0.125 + Math.PI; rumpf.add(kr);
        [-1, 1].forEach(s => { // offener Hemdkragen
          const sp = mesh(ku(1, 8, 6), mHe, s * 0.045 * fx, 0.445 * fy, 0.075 * fx); sp.scale.set(0.032, 0.012, 0.03); sp.rotation.set(-0.5, 0, s * 0.6); rumpf.add(sp);
        });
        // Silberne Uhr am linken Handgelenk
        const uhr = new THREE.Group(); uhr.position.set(0, -D.UA + 0.03, 0); AL.ell.add(uhr);
        uhr.add(mesh(zy(D.armR * 0.92, D.armR * 0.92, 0.03, 14), mSilber));
        const zf = mesh(zy(0.026, 0.026, 0.012, 14), mSilber, D.armR * 0.92, 0, 0); zf.rotation.z = Math.PI / 2; uhr.add(zf);
        const gl = mesh(zy(0.02, 0.02, 0.004, 14), mat("#2b3a66", { roughness: 0.1, metalness: 0.3 }, 0.2), D.armR * 0.92 + 0.007, 0, 0); gl.rotation.z = Math.PI / 2; uhr.add(gl);
        zub.uhr = uhr;
        // Handy (für „Hüseyin anrufen“)
        const h = new THREE.Group(); h.position.set(-0.01, -0.03, 0.02); h.rotation.set(0, 0, 0); AR.hand.add(h);
        h.add(mesh(W.merk(new THREE.BoxGeometry(0.02, 0.15, 0.075)), mat("#2b3150", { roughness: 0.35, metalness: 0.4 }, 0.3)));
        const bs = mesh(W.merk(new THREE.PlaneGeometry(0.065, 0.13)), W.merk(new THREE.MeshBasicMaterial({ color: W.farbe("#5ff0ff") })), -0.011, 0, 0); bs.rotation.y = -Math.PI / 2; h.add(bs);
        h.visible = false; zub.handy = h;
      }
    });
    return fertig(THREE, W, F, "Hueseyin", 1.8, VAR);
  }

  // ======================================================================
  // Mama Yagmur: ca. 1,68 m, lange, voluminöse Wellen bis zur Taille mit Seitenscheitel, Ansatz dunkelbraun,
  // Längen Karamell/Honigblond (Balayage); hell-warme Haut, braune Augen, geschwungene Brauen, rosé-rote Lippen,
  // warmes Lächeln, Perlenkette + Perlenohrstecker. Kleid türkis (oder rosa) mit Gold – hell und fröhlich.
  // ======================================================================
  const Y_VAR = {
    A: { gesicht: { mund: "zu", braueY: 72, braueBogen: 20, braueDicke: 11, augFlach: 0.95, iris: "#5a3220", backen: 0.38, mundBreite: 50 }, wange: 0.075, unten: 0.12 },
    B: { gesicht: { mund: "offen", braueY: 74, braueBogen: 22, braueDicke: 10, augFlach: 0.8, iris: "#61361f", backen: 0.42, mundBreite: 56, lachZu: false }, wange: 0.085, unten: 0.14 },
    C: { gesicht: { mund: "zu", braueY: 80, braueBogen: 18, braueDicke: 10, augGr: 1.12, augFlach: 1.0, irisGr: 1.06, iris: "#6a3c22", backen: 0.5, mundBreite: 44 }, wange: 0.06, unten: 0.05 }
  };
  const KLEIDER = {
    tuerkis: { farbe: "#29cfc4", hell: "#6fe6dc", dunkel: "#14a99f" },
    rosa: { farbe: "#ff9ec7", hell: "#ffc4dd", dunkel: "#f077a8" }
  };
  function yagmur(opts) {
    const THREE = window.THREE; opts = opts || {};
    const VAR = Y_VAR[String(opts.gesicht || "A").toUpperCase()] ? String(opts.gesicht || "A").toUpperCase() : "A", YV = Y_VAR[VAR];
    const K = KLEIDER[opts.kleid] || KLEIDER.tuerkis;
    const W = werkzeug(THREE, opts.srgb !== false), ULTRA = istUltra(opts);
    const HAUT = "#e9b48a";
    const ANSATZ = "#3f2519", MITTE = "#6e4128", KARAMELL = "#b87a3f", HONIG = "#dcab5e";
    const gesicht = Object.assign({ braue: "#3a2219", lippe: "#d6455f", wimpern: true, lid: 1.2 }, YV.gesicht);
    const F = figur(THREE, W, {
      ultra: ULTRA, weiblich: true, haut: HAUT, gesicht, ruheGeste: "haare", ohrringe: true,
      kopfForm: { wange: YV.wange, wangeY: -0.08, kiefer: 0, kinnV: 0.02, unten: YV.unten },
      kopfSkala: [0.97, 1.06, 0.97], nase: [0.085, 0.07, 0.07, 0.98],
      masse: { KR: 0.25, OB: 0.33, UB: 0.32, FH: 0.1, RH: 0.53, BR: 0.198, TZ: 0.72, OA: 0.26, UA: 0.24, beinR: 0.076, armR: 0.054, handGr: 1.0, schuhGr: 1.0 },
      oberteil: { farbe: K.farbe, aermel: "kurz" },
      hose: { art: "rock", farbe: K.farbe },
      schuhe: { farbe: "#ffd24a", sohle: "#ffe9a8", metall: 0.4 }, ballerina: true,
      haarRand: "#ffe2b0",
      rumpfMalen(g, w, h, vBei, fy, U) {
        // Kleid-Oberteil mit rundem Ausschnitt (Haut), Goldsaum am Ausschnitt, feine Falten
        g.fillStyle = K.farbe; g.fillRect(0, 0, w, h);
        const Y = y => (1 - vBei(y * fy)) * h, cx = w / 2;
        g.fillStyle = K.hell; for (let i = 0; i < w; i += 22) g.fillRect(i, Y(0.17), 3, h - Y(0.17));
        g.fillStyle = HAUT; g.beginPath(); g.moveTo(cx - 70, -2); g.lineTo(cx - 70, Y(0.43)); g.quadraticCurveTo(cx, Y(0.32), cx + 70, Y(0.43)); g.lineTo(cx + 70, -2); g.closePath(); g.fill();
        g.fillStyle = HAUT; g.fillRect(0, 0, w, Math.max(2, Y(0.445)));
        g.strokeStyle = "#ffc531"; g.lineWidth = 6; g.beginPath(); g.moveTo(cx - 72, Y(0.43)); g.quadraticCurveTo(cx, Y(0.315), cx + 72, Y(0.43)); g.stroke();
        g.fillStyle = K.dunkel; g.fillRect(0, h - 6, w, 6);
        if (U) { // Ultra: weiche Faltenschatten statt harter Streifen, feine Goldpunkte am Ausschnitt
          for (let i = 0; i < w; i += 22) { const fg = g.createLinearGradient(i - 8, 0, i + 14, 0); fg.addColorStop(0, "rgba(0,60,60,0)"); fg.addColorStop(0.5, "rgba(0,60,60,.08)"); fg.addColorStop(1, "rgba(0,60,60,0)"); g.fillStyle = fg; g.fillRect(i - 8, Y(0.17), 22, h - Y(0.17)); }
          g.fillStyle = "#fff3c4"; for (let t = 0; t <= 1; t += 1 / 16) { const x = cx - 72 + t * 144, u = 1 - t, y = u * u * Y(0.43) + 2 * u * t * Y(0.315) + t * t * Y(0.43); g.beginPath(); g.arc(x, y + 5, 1.4, 0, TAU); g.fill(); }
        }
      },
      frisurBauen(k) {
        const { THREE, W, KR, kf, frisur, kopf, mHaar, mesh, D, fx, U } = k;
        const cA = W.farbe(ANSATZ), cM = W.farbe(MITTE), cK = W.farbe(KARAMELL), cH = W.farbe(HONIG), cG = W.farbe("#ffe2a6");
        const verlauf = (t, out, hell) => { // Ansatz dunkel -> Karamell -> Honig; Ultra: weiches Glanzband auf den Längen
          if (t < 0.25) out.copy(cA).lerp(cM, glatt(t / 0.25));
          else if (t < 0.6) out.copy(cM).lerp(cK, glatt((t - 0.25) / 0.35));
          else out.copy(cK).lerp(cH, glatt((t - 0.6) / 0.4) * hell);
          if (U) out.lerp(cG, 0.32 * Math.exp(-(t - 0.42) * (t - 0.42) / 0.006) + 0.18 * Math.exp(-(t - 0.78) * (t - 0.78) / 0.004));
          return out;
        };
        const NQ = U ? 1.7 : 1, RQ = U ? 6 : 4;
        // Kappe mit Seitenscheitel (Scheitel auf ihrer rechten Seite = Bild links), viel Volumen
        const scheitel = -0.32;
        frisur.add(mesh(haarKappe(THREE, W, KR, kf, {
          stirn: 0.56, schlaefe: 0.02, nacken: -0.7, ws: U ? 44 : 26, hs: U ? 28 : 16,
          ansatzX: (x, z) => z > 0 ? -0.08 * Math.exp(-((x - 0.25) * (x - 0.25)) / 0.08) : 0,
          dicke: (x, y, z) => 0.05 + 0.1 * glatt((y + 0.2) / 0.8) + 0.04 * glatt((x - scheitel) / 0.5) * glatt(y / 0.6),
          faerbe: (col, x, y, z, ueber) => { col.copy(cA).lerp(cM, glatt((0.3 - y) / 1.0) * 0.8); if (Math.abs(x - scheitel) < 0.03 && z > 0 && y > 0.5) col.multiplyScalar(0.6); }
        }), mHaar));
        // Vorderhaare: großer Schwung vom Scheitel über die Stirn zur anderen Seite, dann seitlich runter
        const puffer = { pos: [], col: [], idx: [] }, V = (x, y, z) => new THREE.Vector3(x * KR, y * KR, z * KR);
        const aussenKopf = (P, A) => A.copy(P).normalize();
        const kc = new THREE.Color();
        const schwung = [
          [V(-0.32, 1.02, 0.45), V(0.05, 1.0, 0.64), V(0.5, 0.78, 0.72), V(0.88, 0.32, 0.6), V(1.02, -0.2, 0.4)],
          [V(-0.3, 1.04, 0.3), V(0.15, 1.04, 0.46), V(0.62, 0.84, 0.52), V(0.98, 0.4, 0.36), V(1.08, -0.1, 0.18)],
          [V(-0.34, 0.98, 0.58), V(-0.12, 0.9, 0.82), V(0.3, 0.72, 0.86), V(0.7, 0.46, 0.8), V(0.95, 0.0, 0.62)],
          [V(-0.36, 1.0, 0.5), V(-0.62, 0.8, 0.64), V(-0.88, 0.4, 0.56), V(-1.02, -0.1, 0.38)],
          [V(-0.34, 1.02, 0.3), V(-0.7, 0.86, 0.4), V(-1.0, 0.42, 0.3), V(-1.08, -0.08, 0.15)]
        ];
        schwung.forEach((pk, i) => straehneDazu(THREE, puffer, pk, { n: Math.round(6 * NQ), r: RQ, aussen: aussenKopf,
          breite: t => KR * (0.2 + 0.06 * Math.sin(t * Math.PI)) * (1 - 0.35 * t), dicke: t => KR * 0.07 * (1 - 0.4 * t),
          farbe: (t, c) => verlauf(t * 0.3, c, 1).multiplyScalar(0.95 + 0.1 * (i % 2)) }));
        frisur.add(mesh(pufferGeo(THREE, W, puffer), mHaar));
        // Lange Wellen: hängen am Kopf (nicht am Schädel, damit nichts verzerrt), bis zur Taille
        const lang = { pos: [], col: [], idx: [] };
        const KY = KR * 0.92;            // Schädelmitte im Kopf-System
        const unten = -(k.D.RH * 0.92);  // Taille relativ zum Kopf
        const rnd = zufall(5);
        const welle = (a, rx, rz, y0, y1, phase, amp, vornOff) => {
          const pk = [];
          for (let i = 0; i <= 7; i++) {
            const t = i / 7, y = mix(y0, y1, t);
            const r = t < 0.12 ? mix(0.95, 1.18, t / 0.12) : 1.18 + 0.22 * Math.sin(Math.min(1, (t - 0.12) / 0.5) * Math.PI / 2) - 0.12 * glatt((t - 0.7) / 0.3);
            const w = a + amp * Math.sin(t * 9 + phase) * glatt(t / 0.3);
            pk.push(new THREE.Vector3(Math.sin(w) * rx * r, y, Math.cos(w) * rz * r + (vornOff || 0) * glatt((t - 0.2) / 0.4)));
          }
          return pk;
        };
        const hellAnteil = i => 0.75 + 0.25 * ((i * 7) % 5) / 4;
        // Rücken und Seiten (a = Winkel um die Hochachse, 0 = vorn)
        const N = U ? 26 : 16;
        for (let i = 0; i < N; i++) {
          const a = Math.PI + (i / (N - 1) - 0.5) * 2 * 1.9 + (rnd() - 0.5) * 0.08;
          const seite = Math.abs(Math.sin(a));
          const y1 = unten * (0.92 + rnd() * 0.12) - 0.04 * seite;
          const pk = welle(a, KR * 1.12 + 0.03 * seite, KR * 0.95, KY + KR * (0.45 - 0.35 * seite), y1, rnd() * 6, 0.07, 0);
          const hl = hellAnteil(i);
          straehneDazu(THREE, lang, pk, { n: Math.round(8 * NQ), r: RQ,
            breite: t => KR * (U ? 0.22 : 0.3) * (1 + 0.33 * Math.sin(t * Math.PI)) * (1 - 0.6 * glatt((t - 0.75) / 0.25)),
            dicke: t => KR * (0.1 + 0.03 * Math.sin(t * Math.PI)) * (1 - 0.6 * glatt((t - 0.8) / 0.2)),
            farbe: (t, c) => verlauf(t, c, hl) });
        }
        // zwei Wellen vorn über die Schultern (rahmen das Gesicht)
        [-1, 1].forEach((s, j) => {
          const pk = [V(s * 0.95, 0.35, 0.2), V(s * 1.12, -0.25, 0.28), V(s * 1.05, -0.9, 0.42), V(s * 0.88, -1.6, 0.66), V(s * 0.95, -2.25, 0.7), V(s * 0.8, -2.85, 0.68)]
            .map(v => { v.y += KY; return v; });
          pk.forEach((v, i) => { v.x += s * Math.sin(i * 1.7 + j) * KR * 0.08; });
          straehneDazu(THREE, lang, pk, { n: Math.round(10 * NQ), r: RQ,
            aussen: (P, A) => A.set(P.x * 0.6, 0, Math.max(0.3, P.z / KR)),
            breite: t => KR * (0.22 + 0.06 * Math.sin(t * Math.PI)) * (1 - 0.6 * glatt((t - 0.75) / 0.25)),
            dicke: t => KR * 0.09 * (1 - 0.5 * glatt((t - 0.8) / 0.2)),
            farbe: (t, c) => verlauf(t, c, j ? 1 : 0.85) });
        });
        const lg = mesh(pufferGeo(THREE, W, lang), mHaar); kopf.add(lg);
      },
      extras(k) {
        const { THREE, W, mat, stoff, mesh, ku, zy, rumpf, huefte, AR, D, fx, fy, rBei, vorn, mGold, mPerle, KR, U } = k;
        const mK = stoff(K.farbe, { roughness: 0.75, side: THREE.DoubleSide });
        // Rock: A-Linie bis unter das Knie, goldener Saum, goldener Gürtel
        const rb = rBei(0.03), rl = D.OB + D.UB * 0.32;
        const rockGeo = W.merk(new THREE.LatheGeometry([new THREE.Vector2(D.BR * 1.5, -rl), new THREE.Vector2(D.BR * 1.36, -rl * 0.6), new THREE.Vector2(D.BR * 1.14, -rl * 0.25), new THREE.Vector2(rb * 1.02, 0.02), new THREE.Vector2(rb * 0.98, 0.07)], U ? 64 : 24));
        if (U) { // Ultra: weiche Faltenwellen nach unten hin
          const p = rockGeo.attributes.position;
          for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = Math.atan2(x, z), f = 1 + 0.035 * glatt(-y / rl) * Math.cos(w * 14); p.setX(i, x * f); p.setZ(i, z * f); }
          rockGeo.computeVertexNormals();
        }
        const rock = mesh(rockGeo, mK);
        rock.scale.z = D.TZ * 1.1; huefte.add(rock);
        const saum = mesh(zy(D.BR * 1.5 + 0.004, D.BR * 1.51 + 0.004, 0.028, 24, true), mat("#ffc531", { metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }, 0.4), 0, -rl + 0.014, 0);
        saum.scale.z = D.TZ * 1.1; if (U) { saum.scale.x *= 1.04; saum.scale.z *= 1.04; } huefte.add(saum);
        const g = mesh(zy(rBei(0.16 * fy) * 1.03 + 0.004, rBei(0.16 * fy) * 1.03 + 0.004, 0.035, 24), mGold, 0, 0.16 * fy, 0); g.scale.z = D.TZ * 1.03; rumpf.add(g);
        const sch = mesh(ku(1, 10, 6), mGold, 0, 0.16 * fy, vorn(0.16 * fy) + 0.008); sch.scale.set(0.03, 0.022, 0.012); rumpf.add(sch);
        // Perlenkette um den Halsansatz
        const kette = [], kg = new THREE.OctahedronGeometry(0.0135, 0), mm = new THREE.Matrix4(), weiss = W.farbe("#fffaf0");
        const yK = 0.425 * fy, rx = 0.085 * fx, rz = 0.085 * fx * 0.95;
        for (let i = 0; i < 26; i++) {
          const w = i / 26 * TAU, vornK = Math.max(0, Math.cos(w));
          mm.makeTranslation(Math.sin(w) * rx * (1 + 0.15 * vornK), yK - vornK * vornK * 0.05 * fy, Math.cos(w) * rz * (1 + 0.45 * vornK) + 0.01);
          kette.push({ geo: kg, matrix: mm.clone(), farbe: weiss });
        }
        const kGeo = W.merk(verschmelze(THREE, kette)); kg.dispose();
        rumpf.add(mesh(kGeo, mitRand(W.std("#ffffff", { vertexColors: true, roughness: 0.18, metalness: 0.1, emissive: W.farbe("#fff1dc"), emissiveIntensity: 0.15 }), W.farbe("#ffffff"), 0.4)));
        // goldener Armreif rechts
        const reif = mesh(W.merk(new THREE.TorusGeometry(D.armR * 0.72, 0.007, 5, 14)), mGold, 0, -D.UA + 0.01, 0); reif.rotation.x = Math.PI / 2; AR.ell.add(reif);
        // Ärmel mit Goldkante
        [k.AL, k.AR].forEach(a => { const kk = mesh(zy(D.armR * 1.22, D.armR * 1.22, 0.012, 12, true), mat("#ffc531", { metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }, 0.3), 0, -D.OA * 0.42 - 0.01, 0); a.sch.add(kk); });
      }
    });
    return fertig(THREE, W, F, "Yagmur", 1.68, VAR);
  }

  window.LC_FAMILIE = { yagmur, hueseyin, varianten: ["A", "B", "C"] };
})();
