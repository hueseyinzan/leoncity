/* LeonCity – Wahrzeichen in 3D: eigene, detailreiche Modelle für besondere Gebäude.
 * Alles selbst ausgedacht und verspielt gezeichnet – keine Logos, keine fremden Markenbilder.
 *
 *   LC_WAHRZEICHEN3D.hat(id)                      -> bool
 *   LC_WAHRZEICHEN3D.bauen(def, lvl, opts)        -> { gruppe, top, funkel, nachtMats, mats }
 *       def   Eintrag aus LC_DATA.gebaeude (def.modell3d = Modell-Id, sonst def.id)
 *       lvl   Stufe 1..5 (höher, größer, mehr Schmuck)
 *       opts  { detail: "niedrig" | "hoch" | "ultra", THREE, srgb (Standard true: Farben linear wie in render3d) }
 *   LC_WAHRZEICHEN3D.ids                          -> Liste der Modell-Ids
 *   LC_WAHRZEICHEN3D.aufraeumen()                 -> gibt zwischengespeicherte Materialien/Texturen frei
 *
 * Maßstab wie render3d.js: ein Feld ist 1 x 1, Grundfläche ca. 0.94 x 0.94 um (0, 0), Boden bei y = 0.
 * Die Vorderseiten zeigen nach +x und +z (dorthin schaut die Stadtkamera).
 * Gleiche Materialien werden pro Gebäude zu einem Mesh zusammengefasst (wenige Draw Calls).
 * Materialien und Schild-Texturen werden modulweit wiederverwendet; die Geometrien gehören dem Gebäude
 * (render3d.js gibt sie beim Abreißen/Umbauen mit geometry.dispose() frei).
 * Leuchtende Teile (Fenster, Schilder, Glühbirnen) stehen in nachtMats mit userData.nachtStark / nachtBasis.
 */
(function () {
  "use strict";
  const TAU = Math.PI * 2, PI = Math.PI;
  const FONT = "Fredoka, Nunito, system-ui, sans-serif";

  // ---------- Zwischenspeicher (modulweit) ----------
  let T3 = null, SRGB = true;
  const matCache = new Map(), texCache = new Map(), geoCache = new Map();
  const nachtListe = [];
  function farbeLin(hex) { const c = new T3.Color(hex); return SRGB ? c.convertSRGBToLinear() : c; }
  function gc(k, f) { let g = geoCache.get(k); if (!g) { g = f(); geoCache.set(k, g); } return g; }

  // Material: std(name, eigenschaften) – Farben als Hex-Strings, werden linearisiert
  function mat(name, o) {
    const key = name + (SRGB ? "" : "|s");
    let m = matCache.get(key);
    if (m) return m;
    const p = Object.assign({ roughness: 0.55, metalness: 0.05 }, o);
    ["color", "emissive"].forEach(k => { if (typeof p[k] === "string") p[k] = farbeLin(p[k]); });
    const nacht = p.nacht, basis = p.nachtBasis; delete p.nacht; delete p.nachtBasis;
    // Spiegelungen wie in render3d.js: Metall 0.9, alles andere 0.45 der Umgebung
    p.envMapIntensity = (p.envMapIntensity === undefined ? 1 : p.envMapIntensity) * (p.metalness > 0.4 ? 0.9 : 0.45);
    m = new T3.MeshStandardMaterial(p);
    m.name = "wz_" + name;
    if (nacht) { m.userData.nachtStark = nacht; m.userData.nachtBasis = basis || 0; if (!nachtListe.includes(m)) nachtListe.push(m); }
    m.userData.env = m.envMapIntensity;
    matCache.set(key, m);
    return m;
  }
  // Einfache Farben landen als Vertex-Farbe in EINEM gemeinsamen Material (matt bzw. glänzend) – spart Draw Calls
  const vcMarke = (hex, glanz) => { const k = (glanz ? "vg" : "vm") + hex; let m = matCache.get(k); if (!m) { m = { userData: { vc: hex, glanz } }; matCache.set(k, m); } return m; };
  const F = hex => vcMarke(hex, false);                                                    // einfache Farbe
  const FG = hex => vcMarke(hex, true);
  const FE = hex => mat("f" + hex, { color: hex });                                         // echtes Einzelmaterial (für InstancedMesh)                                                    // glänzend (Kacheln, Lack)
  const MM = {
    weiss: () => mat("weiss", { color: "#ffffff", roughness: 0.6 }),
    creme: () => mat("creme", { color: "#fff4dc", roughness: 0.65 }),
    sockel: () => mat("sockel", { color: "#f3eee4", roughness: 0.78 }),
    gold: () => mat("gold", { color: "#ffc531", metalness: 0.95, roughness: 0.22, envMapIntensity: 1.4 }),
    goldHell: () => mat("goldHell", { color: "#ffe58a", metalness: 0.85, roughness: 0.25, envMapIntensity: 1.3 }),
    tuerkis: () => mat("tuerkis", { color: "#16b5b0", roughness: 0.35, metalness: 0.2 }),
    tuerkisHell: () => mat("tuerkisHell", { color: "#4fe0d8", roughness: 0.3, metalness: 0.15 }),
    wasser: () => mat("wasser", { color: "#46e3ea", roughness: 0.05, metalness: 0.1, envMapIntensity: 1.2 }),
    flach: () => mat("flach", { color: "#9ff3ef", roughness: 0.08, metalness: 0.05, envMapIntensity: 1.1 }),
    sand: () => mat("sand", { color: "#ffe2a3", roughness: 0.95 }),
    sandHell: () => mat("sandHell", { color: "#fff0c8", roughness: 0.95 }),
    blatt: () => mat("blatt", { color: "#3fcf5c", roughness: 0.6, side: T3.DoubleSide }),
    blattHell: () => mat("blattHell", { color: "#7be08a", roughness: 0.6, side: T3.DoubleSide }),
    stamm: () => mat("stamm", { color: "#f5c96e", roughness: 0.8 }),
    glas: () => mat("glas", { color: "#bfefff", roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.22, depthWrite: false, emissive: "#ffd890", emissiveIntensity: 0, nacht: 0.35 }),
    fenster: () => mat("fenster", { color: "#5fb4e8", roughness: 0.08, metalness: 0.6, envMapIntensity: 1.4, emissive: "#ffd890", emissiveIntensity: 0, nacht: 1.2 }),
    vc: () => mat("vc", { color: "#ffffff", vertexColors: true, roughness: 0.55 }),
    vcGlanz: () => mat("vcGlanz", { color: "#ffffff", vertexColors: true, roughness: 0.3, metalness: 0.15 }),
    birne: () => mat("birne", { color: "#fff6c9", roughness: 0.3, emissive: "#ffe38a", emissiveIntensity: 0.45, nacht: 2.2, nachtBasis: 0.45 }),
    licht: () => mat("licht", { color: "#ffffff", roughness: 0.3, emissive: "#ffd36b", emissiveIntensity: 0.1, nacht: 1.6, nachtBasis: 0.1 })
  };

  function leinwand(w, h, f) { const c = document.createElement("canvas"); c.width = w; c.height = h; f(c.getContext("2d"), w, h); return c; }
  function texAus(key, w, h, f) {
    let t = texCache.get(key);
    if (t) return t;
    t = new T3.CanvasTexture(leinwand(w, h, f));
    if (SRGB) t.encoding = T3.sRGBEncoding;
    t.anisotropy = 4;
    texCache.set(key, t);
    return t;
  }
  function rund(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); g.fill(); }
  // Schild mit Goldrahmen (wie die Leuchtschilder der Stadt)
  function schildMat(text, grund, schrift, w, h) {
    w = w || 512; h = h || 128;
    const key = "schild|" + text + "|" + grund + "|" + (schrift || "") + "|" + w + "x" + h;
    if (matCache.has(key)) return matCache.get(key);
    const tx = texAus(key, w, h, g => {
      const gl = g.createLinearGradient(0, 0, 0, h); gl.addColorStop(0, "#fff1a8"); gl.addColorStop(0.5, "#ffc531"); gl.addColorStop(1, "#ffdf6e");
      g.fillStyle = gl; rund(g, 0, 0, w, h, 30);
      g.fillStyle = "#ffffff"; rund(g, 10, 10, w - 20, h - 20, 26);
      g.fillStyle = grund; rund(g, 17, 17, w - 34, h - 34, 20);
      g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(28, 22, w - 56, h * 0.15);
      let fs = Math.round(h * 0.5); g.font = `700 ${fs}px ${FONT}`;
      while (g.measureText(text).width > w - 60 && fs > 20) { fs -= 2; g.font = `700 ${fs}px ${FONT}`; }
      g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 10; g.strokeStyle = "rgba(6,59,58,.3)"; g.strokeText(text, w / 2, h / 2 + 2);
      g.fillStyle = schrift || "#ffffff"; g.fillText(text, w / 2, h / 2);
    });
    const m = new T3.MeshStandardMaterial({ map: tx, roughness: 0.4, emissive: farbeLin("#ffffff"), emissiveMap: tx, emissiveIntensity: 0.18, envMapIntensity: 0.45 });
    m.userData.nachtStark = 0.9; m.userData.nachtBasis = 0.18; nachtListe.push(m);
    matCache.set(key, m);
    return m;
  }

  // ---------- Bau-Kit: sammelt Teile pro Material und fügt sie zu je einem Mesh zusammen ----------
  const _q = () => new T3.Quaternion(), _v = () => new T3.Vector3();
  function mx(x, y, z, sx, sy, sz, rx, ry, rz) {
    const e = new T3.Euler(rx || 0, ry || 0, rz || 0, "YXZ");
    return new T3.Matrix4().compose(new T3.Vector3(x, y, z), _q().setFromEuler(e), new T3.Vector3(sx, sy, sz));
  }
  function geos() {
    return {
      box: gc("box", () => new T3.BoxGeometry(1, 1, 1)),
      zyl: n => gc("zyl" + n, () => { const g = new T3.CylinderGeometry(1, 1, 1, n); g.translate(0, 0.5, 0); return g; }),
      zylT: (n, rt) => gc("zylT" + n + "_" + rt, () => { const g = new T3.CylinderGeometry(rt, 1, 1, n); g.translate(0, 0.5, 0); return g; }),
      kegel: n => gc("kegel" + n, () => { const g = new T3.ConeGeometry(1, 1, n); g.translate(0, 0.5, 0); return g; }),
      kugel: n => gc("kugel" + n, () => new T3.SphereGeometry(1, n, Math.max(4, Math.round(n * 0.65)))),
      halb: n => gc("halb" + n, () => new T3.SphereGeometry(1, n, Math.max(3, Math.round(n * 0.35)), 0, TAU, 0, PI / 2)),
      ebene: gc("ebene", () => new T3.PlaneGeometry(1, 1)),
      torus: (n, t) => gc("torus" + n + "_" + t, () => new T3.TorusGeometry(1, t, 6, n)),
      bogen: (n, t, a) => gc("bogen" + n + "_" + t + "_" + a, () => new T3.TorusGeometry(1, t, 6, n, a)),
      zwiebel: n => gc("zwiebel" + n, () => new T3.LatheGeometry([[0, 1], [0.05, 0.93], [0.16, 0.78], [0.42, 0.5], [0.5, 0.32], [0.45, 0.14], [0.32, 0]].map(p => new T3.Vector2(p[0], p[1])).reverse(), n)),
      dach: gc("dach4", () => { const g = new T3.ConeGeometry(1, 1, 4, 1); g.rotateY(PI / 4); g.translate(0, 0.5, 0); g.scale(Math.SQRT2, 1, Math.SQRT2); return g; }),
      tonne: n => gc("tonne" + n, () => { const g = new T3.CylinderGeometry(1, 1, 1, n, 1, true, -PI / 2, PI); g.rotateZ(PI / 2); return g; }) // halbe Röhre entlang x (Wölbung nach oben)
    };
  }
  class Kit {
    constructor(detail) {
      this.D = detail === "ultra" ? 2 : detail === "niedrig" ? 0 : 1;
      this.seg = [8, 14, 22][this.D];
      this.slots = new Map(); this.top = 0; this.funkel = []; this.objekte = []; this.G = geos();
    }
    geo(m, geo, matrix) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      g.applyMatrix4(matrix);
      if (m.userData && m.userData.vc && !m.isMaterial) {
        const c = farbeLin(m.userData.vc), n = g.attributes.position.count, a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
        g.setAttribute("color", new T3.BufferAttribute(a, 3));
        m = m.userData.glanz ? MM.vcGlanz() : MM.vc();
      }
      let s = this.slots.get(m); if (!s) this.slots.set(m, s = []); s.push(g);
      g.computeBoundingBox(); this.top = Math.max(this.top, g.boundingBox.max.y);
      return this;
    }
    box(m, w, h, d, x, y0, z, ry, rx, rz) { return this.geo(m, this.G.box, mx(x, y0 + h / 2, z, w, h, d, rx, ry, rz)); }
    zyl(m, r, h, x, y0, z, seg, rz, rx, ry) { return this.geo(m, this.G.zyl(seg || this.seg), mx(x, y0, z, r, h, r, rx, ry, rz)); }
    zylE(m, rx_, rz_, h, x, y0, z, seg) { return this.geo(m, this.G.zyl(seg || this.seg), mx(x, y0, z, rx_, h, rz_)); }
    konus(m, r, rt, h, x, y0, z, seg) { return this.geo(m, this.G.zylT(seg || this.seg, rt), mx(x, y0, z, r, h, r)); }
    kegel(m, r, h, x, y0, z, seg, rx, rz) { return this.geo(m, this.G.kegel(seg || this.seg), mx(x, y0, z, r, h, r, rx, 0, rz)); }
    kugel(m, r, x, y, z, sy, sz, seg) { return this.geo(m, this.G.kugel(seg || Math.max(8, this.seg - 4)), mx(x, y, z, r, r * (sy || 1), r * (sz || 1))); }
    ellip(m, sx, sy, sz, x, y, z, rx, ry, rz, seg) { return this.geo(m, this.G.kugel(seg || Math.max(8, this.seg - 4)), mx(x, y, z, sx, sy, sz, rx, ry, rz)); }
    halb(m, r, x, y0, z, sy, seg) { return this.geo(m, this.G.halb(seg || this.seg), mx(x, y0, z, r, r * (sy || 1), r)); }
    zwiebel(m, r, h, x, y0, z) { return this.geo(m, this.G.zwiebel(Math.max(10, this.seg)), mx(x, y0, z, r * 2, h, r * 2)); }
    ring(m, r, dicke, x, y, z, rx, ry, seg) { return this.geo(m, this.G.torus(seg || this.seg + 6, 0.12), mx(x, y, z, r, r, dicke / 0.12 * r * 0.12 / r, rx === undefined ? PI / 2 : rx, ry || 0)); }
    torus(m, r, rohr, x, y, z, rx, ry, rz, seg) { const t = Math.max(0.02, Math.min(0.5, rohr / r)); return this.geo(m, this.G.torus(seg || this.seg + 6, +t.toFixed(3)), mx(x, y, z, r, r, r, rx === undefined ? PI / 2 : rx, ry, rz)); }
    dach(m, w, h, d, x, y0, z) { return this.geo(m, this.G.dach, mx(x, y0, z, w / 2, h, d / 2)); }
    ebene(m, w, h, x, y, z, ry, rx) { return this.geo(m, this.G.ebene, mx(x, y, z, w, h, 1, rx, ry)); }
    // Schild mit Goldrahmen, Vorderseite zeigt in Richtung ry
    schild(text, grund, x, y, z, b, ry, o) {
      o = o || {};
      const h = b * (o.verh || 0.25), s = Math.sin(ry), c = Math.cos(ry);
      this.box(MM.goldHell(), b + 0.025, h + 0.025, 0.02, x, y, z, ry);
      this.ebene(schildMat(text, grund, o.schrift, o.pw, o.ph), b, h, x + s * 0.0105, y + h / 2 + 0.0125, z + c * 0.0105, ry);
      return this;
    }
    // Palme ohne Braun: goldgelber Stamm, saftige Blätter
    palme(x, z, s, y0) {
      y0 = y0 || 0;
      const n = [5, 7, 9][this.D], neig = ((x * 13.7 + z * 7.1) % 1) * 0.3 - 0.15, h = 0.32 * s;
      const tx = x + Math.sin(neig) * h, tz = z + Math.cos(neig * 2) * 0.02 * s, ty = y0 + h;
      this.geo(MM.stamm(), this.G.zylT(this.D ? 7 : 5, 0.7), mx(x, y0, z, 0.016 * s, h, 0.016 * s, 0, 0, -neig));
      if (this.D >= 1) for (let i = 1; i < 4; i++) { const k = i / 4; this.geo(MM.sandHell(), this.G.zyl(7), mx(x + Math.sin(neig) * h * k, y0 + h * k, z, 0.016 * s * (1 - k * 0.3) + 0.002, 0.008 * s, 0.016 * s * (1 - k * 0.3) + 0.002, 0, 0, -neig)); }
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + x * 3 + z * 5, d = 0.35 + (i % 2) * 0.25, L = 0.17 * s;
        const dx = Math.cos(a) * Math.cos(d), dy = -Math.sin(d), dz = -Math.sin(a) * Math.cos(d);
        this.ellip(i % 2 ? MM.blattHell() : MM.blatt(), L / 2, 0.006 * s + 0.002, 0.028 * s, tx + dx * L / 2, ty + dy * L / 2 + 0.01 * s, tz + dz * L / 2, 0, a, -d, 8);
      }
      this.kugel(MM.goldHell(), 0.014 * s, tx, ty, tz, 1, 1, 8);
      return this;
    }
    // Pflanzkübel mit Busch
    kuebel(x, z, y0, farbeTopf, farbeBusch) {
      this.konus(F(farbeTopf || "#ff9ec4"), 0.022, 1.25, 0.03, x, y0, z, 10);
      this.kugel(F(farbeBusch || "#5fd36b"), 0.03, x, y0 + 0.045, z, 0.9);
      return this;
    }
    bauen() {
      const grp = new T3.Group();
      for (const [m, teile] of this.slots) {
        let n = 0; teile.forEach(g => { n += g.attributes.position.count; });
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = m.vertexColors ? new Float32Array(n * 3) : null;
        let o = 0;
        teile.forEach(g => {
          const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
          pos.set(P.array, o * 3);
          if (N) nor.set(N.array, o * 3);
          if (U) uv.set(U.array, o * 2);
          if (col && g.attributes.color) col.set(g.attributes.color.array, o * 3);
          o += P.count; g.dispose();
        });
        const bg = new T3.BufferGeometry();
        bg.setAttribute("position", new T3.BufferAttribute(pos, 3));
        bg.setAttribute("normal", new T3.BufferAttribute(nor, 3));
        bg.setAttribute("uv", new T3.BufferAttribute(uv, 2));
        if (col) bg.setAttribute("color", new T3.BufferAttribute(col, 3));
        bg.computeBoundingSphere();
        const me = new T3.Mesh(bg, m);
        me.castShadow = !m.transparent; me.receiveShadow = true;
        if (m.transparent) me.renderOrder = 1;
        grp.add(me);
      }
      this.slots.clear();
      this.objekte.forEach(o => grp.add(o));
      return grp;
    }
  }
  const sockel = (k, hex, h) => k.box(F(hex || "#f3eee4"), 0.94, h || 0.04, 0.94, 0, 0, 0);
  function krone(k, y, s) {
    s = s || 1;
    k.zyl(MM.gold(), 0.07 * s, 0.03 * s, 0, y, 0, 12);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.kegel(MM.gold(), 0.018 * s, 0.05 * s, Math.cos(a) * 0.06 * s, y + 0.03 * s, Math.sin(a) * 0.06 * s, 6); k.kugel(F(["#ff5d8f", "#4fe0d8", "#b48cff", "#5fd36b", "#ffffff"][i]), 0.01 * s, Math.cos(a) * 0.06 * s, y + 0.085 * s, Math.sin(a) * 0.06 * s, 1, 1, 6); }
    k.funkel.push([0, y + 0.1 * s, 0]);
  }
  // Glühbirnen-Reihe von a nach b
  function birnen(k, n, ax, ay, az, bx, by, bz, r) {
    for (let i = 0; i < n; i++) { const t = n === 1 ? 0.5 : i / (n - 1); k.kugel(MM.birne(), r || 0.008, ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, 1, 1, 6); }
  }
  // Rundbogen-Fenster in einer Wand: Fläche zeigt in Richtung ry (0 = +z, PI/2 = +x)
  function bogenFenster(k, m, x, y0, z, b, h, ry, rahmen) {
    const s = Math.sin(ry), c = Math.cos(ry);
    if (rahmen) { k.box(rahmen, b + 0.016, h + 0.008, 0.008, x - s * 0.001, y0 - 0.004, z - c * 0.001, ry); k.geo(rahmen, k.G.zyl(k.D ? 16 : 10), mx(x - s * 0.001, y0 + h, z - c * 0.001, b / 2 + 0.008, 0.008, b / 2 + 0.008, PI / 2, ry)); }
    k.box(m, b, h, 0.01, x + s * 0.003, y0, z + c * 0.003, ry);
    k.geo(m, k.G.zyl(k.D ? 16 : 10), mx(x + s * 0.003, y0 + h, z + c * 0.003, b / 2, 0.01, b / 2, PI / 2, ry));
  }

  // =====================================================================
  // Sushi-Restaurant: Glasfront mit Sushi-Laufband, Pagodendach, Riesen-Sushi auf dem Dach
  // =====================================================================
  function sushiRestaurant(k, def, lvl) {
    const D = k.D, w = 0.66, d = 0.6, x0 = -0.05, z0 = -0.07, H = 0.22 + 0.045 * (lvl - 1), y0 = 0.04;
    const pink = "#ff5d8f", wand = MM.weiss(), roof = FG("#16b5b0");
    sockel(k, "#fff1e0");
    // Weg aus Trittsteinen zur Tür
    for (let i = 0; i < (D ? 4 : 2); i++) k.zylE(F("#ffe2ec"), 0.035, 0.025, 0.012, 0.36 - i * 0.02, 0.04, 0.3 + i * 0.045, 10);
    // Boden innen, hintere/linke Wand massiv, vorne/rechts Glas
    k.box(F("#fff6e8"), w, 0.012, d, x0, y0, z0);
    k.box(wand, w, H, 0.03, x0, y0, z0 - d / 2 + 0.015);
    k.box(wand, 0.03, H, d, x0 - w / 2 + 0.015, y0, z0);
    k.box(F("#ffd1e0"), w - 0.04, 0.05, 0.005, x0, y0 + H * 0.55, z0 - d / 2 + 0.032); // rosa Wandstreifen innen
    const zv = z0 + d / 2, xr = x0 + w / 2;
    k.box(F(pink), w, 0.035, 0.03, x0, y0, zv - 0.015);       // Sockelleiste vorne
    k.box(F(pink), 0.03, 0.035, d, xr - 0.015, y0, z0);
    k.box(MM.glas(), w - 0.02, H - 0.04, 0.008, x0, y0 + 0.035, zv - 0.012);
    k.box(MM.glas(), 0.008, H - 0.04, d - 0.02, xr - 0.012, y0 + 0.035, z0);
    const pf = D ? 5 : 3;
    for (let i = 0; i < pf; i++) { const t = i / (pf - 1); k.box(MM.tuerkis(), 0.018, H, 0.022, x0 - w / 2 + 0.01 + t * (w - 0.02), y0, zv - 0.011); k.box(MM.tuerkis(), 0.022, H, 0.018, xr - 0.011, y0, z0 - d / 2 + 0.01 + t * (d - 0.02)); }
    k.box(MM.tuerkis(), w, 0.016, 0.024, x0, y0 + H - 0.016, zv - 0.012);
    k.box(MM.tuerkis(), 0.024, 0.016, d, xr - 0.012, y0 + H - 0.016, z0);
    // Laufband-Tresen direkt hinter der Glasfront (Stadion-Form, lang und schmal)
    const bx = x0 + 0.02, bz = zv - 0.13, la = 0.4, rr = 0.055, th = y0 + 0.07;
    k.box(MM.creme(), la, 0.07 - 0.012, rr * 2 + 0.03, bx, y0 + 0.012, bz);
    [-1, 1].forEach(s => k.zyl(MM.creme(), rr + 0.015, 0.07 - 0.012, bx + s * la / 2, y0 + 0.012, bz, 16));
    k.box(MM.tuerkis(), la, 0.008, rr * 2 + 0.02, bx, th, bz);
    [-1, 1].forEach(s => k.zyl(MM.tuerkis(), rr + 0.01, 0.008, bx + s * la / 2, th, bz, 16));
    k.box(F("#ffffff"), la, 0.012, rr * 2 - 0.03, bx, th + 0.002, bz);     // Mittelinsel
    [-1, 1].forEach(s => k.zyl(F("#ffffff"), rr - 0.015, 0.012, bx + s * la / 2, th + 0.002, bz, 16));
    laufband(k, bx, th + 0.008, bz, la, rr - 0.005, D);
    // Hocker vor dem Band (innen hinter dem Glas sichtbar) und Koch
    if (D >= 1) for (let i = 0; i < 4; i++) { const x = bx - 0.18 + i * 0.12; k.zyl(F(pink), 0.018, 0.008, x, y0 + 0.05, bz - rr - 0.05, 10); k.zyl(MM.goldHell(), 0.005, 0.04, x, y0 + 0.012, bz - rr - 0.05, 6); }
    {
      const kx = bx + 0.05, kz = bz - 0.2;
      k.konus(MM.weiss(), 0.03, 0.8, 0.1, kx, y0 + 0.012, kz, 10);
      k.kugel(F("#ffd9b8"), 0.026, kx, y0 + 0.135, kz);
      k.zyl(MM.weiss(), 0.022, 0.035, kx, y0 + 0.155, kz, 10); k.kugel(MM.weiss(), 0.03, kx, y0 + 0.195, kz, 0.7);
      if (D >= 1) { k.kugel(F("#2b2550"), 0.004, kx - 0.01, y0 + 0.14, kz + 0.024, 1, 1, 6); k.kugel(F("#2b2550"), 0.004, kx + 0.01, y0 + 0.14, kz + 0.024, 1, 1, 6); k.box(F("#ff7aa8"), 0.014, 0.004, 0.004, kx, y0 + 0.124, kz + 0.025); }
    }
    // Pagodendach mit hochgebogenen Ecken
    const yd = y0 + H;
    k.box(MM.weiss(), w + 0.06, 0.025, d + 0.06, x0, yd, z0);
    k.dach(roof, w + 0.16, 0.12 + 0.01 * lvl, d + 0.16, x0, yd + 0.025, z0);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.kegel(MM.gold(), 0.012, 0.06, x0 + sx * (w / 2 + 0.07), yd + 0.02, z0 + sz * (d / 2 + 0.07), 6, sz * 0.7, -sx * 0.7);
    let yt = yd + 0.025 + 0.12 + 0.01 * lvl;
    if (lvl >= 3) {
      const w2 = w * 0.52, d2 = d * 0.52, h2 = 0.1 + 0.02 * (lvl - 3);
      k.box(wand, w2, h2, d2, x0, yd + 0.06, z0);
      k.box(MM.fenster(), w2 + 0.004, h2 * 0.45, 0.01, x0, yd + 0.06 + h2 * 0.3, z0 + d2 / 2); k.box(MM.fenster(), 0.01, h2 * 0.45, d2 + 0.004, x0 + w2 / 2, yd + 0.06 + h2 * 0.3, z0);
      k.dach(roof, w2 + 0.12, 0.1, d2 + 0.12, x0, yd + 0.06 + h2, z0);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.kegel(MM.gold(), 0.01, 0.05, x0 + sx * (w2 / 2 + 0.055), yd + 0.055 + h2, z0 + sz * (d2 / 2 + 0.055), 6, sz * 0.7, -sx * 0.7);
      yt = yd + 0.06 + h2 + 0.1;
    }
    k.zyl(MM.gold(), 0.006, 0.05, x0, yt - 0.01, z0, 6); k.kugel(MM.gold(), 0.014, x0, yt + 0.045, z0);
    // Riesen-Sushi auf dem Vordach: Maki-Rolle und Nigiri (wächst mit der Stufe)
    const s = 0.8 + lvl * 0.07, mxp = x0 + 0.2, mzp = z0 + 0.22, my = yd + 0.03;
    k.zyl(F("#2fbf6a"), 0.06 * s, 0.07 * s, mxp, my + 0.01, mzp, 18, 0, PI / 2 - 0.25, PI / 4);
    sushiRolleDeckel(k, mxp, my + 0.01, mzp, s);
    k.ellip(MM.weiss(), 0.07 * s, 0.032 * s, 0.04 * s, x0 - 0.12, yd + 0.14, z0 + 0.25, 0, PI / 4, 0);
    k.ellip(F("#ff8a6a"), 0.075 * s, 0.014 * s, 0.045 * s, x0 - 0.12, yd + 0.172, z0 + 0.25, 0, PI / 4, 0.06);
    if (D >= 1) for (let i = -1; i <= 1; i++) k.box(F("#ffd6c8"), 0.006 * s, 0.003, 0.07 * s, x0 - 0.12 + i * 0.03 * s * 0.7, yd + 0.186, z0 + 0.25 + i * 0.03 * s * 0.7, PI / 4 + PI / 2);
    if (D >= 2) { // Essstäbchen über Kreuz
      k.box(F(pink), 0.008, 0.008, 0.26, x0 - 0.1, yd + 0.2, z0 + 0.25, PI / 4 + 0.25, 0.25);
      k.box(F(pink), 0.008, 0.008, 0.26, x0 - 0.1, yd + 0.205, z0 + 0.25, PI / 4 - 0.25, -0.25);
    }
    k.funkel.push([mxp, my + 0.16 * s, mzp]);
    // Lampions an der Dachkante
    const nl = [2, 4, 6][D];
    for (let i = 0; i < nl; i++) {
      const t = i % 2 ? 1 - Math.floor(i / 2) * 0.09 : Math.floor(i / 2) * 0.09, lx = x0 - w / 2 + 0.03 + t * (w - 0.06), lz = zv + 0.05;
      k.zyl(MM.goldHell(), 0.002, 0.03, lx, yd - 0.03, lz, 4);
      k.kugel(mat("lampion", { color: "#ff6f9c", roughness: 0.5, emissive: "#ff9ec4", emissiveIntensity: 0.15, nacht: 1.3, nachtBasis: 0.15 }), 0.022, lx, yd - 0.045, lz, 1.25);
      k.zyl(MM.gold(), 0.012, 0.006, lx, yd - 0.077, lz, 8);
    }
    // Eingang rechts mit Stoffvorhang
    const ez = z0 + 0.12;
    k.box(F("#ffe9f1"), 0.012, H - 0.05, 0.12, xr + 0.004, y0 + 0.035, ez);
    for (let i = 0; i < 3; i++) { k.box(F(pink), 0.006, 0.07, 0.036, xr + 0.014, y0 + H - 0.09, ez - 0.04 + i * 0.04); if (D >= 1) k.zylE(MM.weiss(), 0.004, 0.009, 0.002, xr + 0.017, y0 + H - 0.05, ez - 0.04 + i * 0.04, 10); }
    // Name
    k.schild("Sushi", pink, x0 + 0.14, yd + 0.05, zv + 0.03, 0.24, 0);
    // Garten: Bambus, Koi-Teich
    if (D >= 1) for (let i = 0; i < 4 + D * 2; i++) { const x = x0 - w / 2 - 0.05 + (i % 2) * 0.03, z = z0 - d / 2 + 0.06 + i * 0.07, h = 0.22 + (i % 3) * 0.05; k.zyl(FG("#4fd365"), 0.007, h, x, 0.04, z, 6); for (let j = 1; j < 4; j++) k.zyl(FG("#8ff07a"), 0.009, 0.006, x, 0.04 + h * j / 4, z, 6); k.ellip(MM.blattHell(), 0.03, 0.004, 0.01, x + 0.02, 0.04 + h, z, 0, i, -0.4, 6); }
    if (D >= 2) {
      const px = 0.33, pz = -0.3;
      k.zylE(MM.weiss(), 0.1, 0.085, 0.015, px, 0.04, pz, 22); k.zylE(MM.wasser(), 0.088, 0.073, 0.016, px, 0.042, pz, 22);
      [[0.03, 0.01, 0.5], [-0.035, -0.02, 2.2], [0.0, 0.035, 4.0]].forEach(([a, b, r], i) => { k.ellip(F(i === 1 ? "#ffffff" : "#ff9a5c"), 0.016, 0.006, 0.007, px + a, 0.06, pz + b, 0, r, 0, 8); k.kegel(F("#ff9a5c"), 0.006, 0.012, px + a - Math.cos(r) * 0.02, 0.06, pz + b + Math.sin(r) * 0.02, 5, 0, PI / 2); });
      k.ellip(MM.blattHell(), 0.022, 0.003, 0.022, px - 0.04, 0.059, pz + 0.03, 0, 0, 0, 10); k.kugel(F("#ff9ec4"), 0.008, px - 0.04, 0.064, pz + 0.03);
      for (const [a, b] of [[0.1, 0.03], [0.06, 0.08], [-0.09, -0.05]]) k.kugel(F("#f4f0ff"), 0.018, px + a, 0.05, pz + b, 0.6);
      // Steinlaterne (hell)
      const lx = 0.36, lz = 0.06;
      k.box(F("#f4f0ff"), 0.05, 0.012, 0.05, lx, 0.04, lz); k.zyl(F("#f4f0ff"), 0.01, 0.06, lx, 0.052, lz, 8);
      k.box(MM.licht(), 0.036, 0.03, 0.036, lx, 0.112, lz); k.dach(F("#f4f0ff"), 0.07, 0.035, 0.07, lx, 0.142, lz);
    }
    if (lvl >= 5) { k.box(MM.gold(), w + 0.08, 0.012, d + 0.08, x0, yd + 0.018, z0); krone(k, yt + 0.07, 0.9); }
  }
  function sushiRolleDeckel(k, x, y, z, s) {
    // Deckfläche der liegenden Rolle: Reis (weiß), Füllung (lachs + gurke)
    const ry = PI / 4, rz = PI / 2 - 0.25, L = 0.07 * s;
    const ax = Math.cos(ry) * Math.sin(rz), ay = Math.cos(rz), az = -Math.sin(ry) * Math.sin(rz); // Richtung der Zylinder-Achse
    const ex = x + ax * L, ey = y + ay * L, ez = z + az * L;
    k.geo(MM.weiss(), k.G.zyl(18), mx(ex, ey, ez, 0.052 * s, 0.004, 0.052 * s, 0, ry, -rz));
    k.geo(F("#ff8a6a"), k.G.zyl(10), mx(ex + ax * 0.003, ey + ay * 0.003, ez + az * 0.003, 0.02 * s, 0.003, 0.02 * s, 0, ry, -rz));
    k.geo(F("#8ff07a"), k.G.zyl(8), mx(ex + ax * 0.004 + 0.01 * s, ey + ay * 0.004 + 0.012 * s, ez + az * 0.004, 0.009 * s, 0.003, 0.009 * s, 0, ry, -rz));
  }
  // Sushi-Laufband: hoch/ultra als InstancedMesh, das sich wirklich dreht; niedrig fest zusammengefügt
  function laufband(k, cx, y, cz, la, r, D) {
    const n = [6, 10, 14][D];
    const L = 2 * la + TAU * r;
    const punkt = u => {
      let s = ((u % 1) + 1) % 1 * L;
      if (s < la) return [cx - la / 2 + s, cz + r];
      s -= la; if (s < PI * r) { const a = s / r; return [cx + la / 2 + Math.sin(a) * r, cz + Math.cos(a) * r]; }
      s -= PI * r; if (s < la) return [cx + la / 2 - s, cz - r];
      s -= la; const a = s / r; return [cx - la / 2 - Math.sin(a) * r, cz - Math.cos(a) * r];
    };
    const tellerF = ["#ff9ec4", "#ffd166", "#4fe0d8"], belag = ["#ff8a6a", "#ffb199", "#fff1c6", "#8ff07a"];
    // Bauteile eines Tellers (lokal um 0)
    const teile = [
      { m: i => FE(tellerF[i % 3]), g: () => new T3.CylinderGeometry(0.028, 0.022, 0.006, D ? 14 : 8).translate(0, 0.003, 0) },
      { m: () => MM.weiss(), g: () => new T3.BoxGeometry(0.034, 0.016, 0.018).translate(0, 0.014, 0) },
      { m: i => FE(belag[i % 4]), g: () => new T3.BoxGeometry(0.04, 0.007, 0.022).translate(0, 0.025, 0) }
    ];
    if (D === 0) {
      for (let i = 0; i < n; i++) { const [px, pz] = punkt(i / n); teile.forEach(t => k.geo(t.m(i), t.g(), mx(px, y, pz, 1, 1, 1))); }
      return;
    }
    // ein InstancedMesh pro Material (Teller in drei Farben, Reis, Beläge)
    const gruppen = new Map();
    for (let i = 0; i < n; i++) teile.forEach((t, ti) => { const m = t.m(i), key = ti + "|" + m.uuid; let e = gruppen.get(key); if (!e) gruppen.set(key, e = { m, ti, idx: [] }); e.idx.push(i); });
    const ims = [];
    const dummy = new T3.Object3D();
    gruppen.forEach(e => {
      const im = new T3.InstancedMesh(teile[e.ti].g(), e.m, e.idx.length);
      im.userData.idx = e.idx; im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false;
      ims.push(im); k.objekte.push(im);
    });
    let letzt = -1;
    const stellen = t => {
      ims.forEach(im => {
        im.userData.idx.forEach((i, j) => {
          const u = i / n + t * 0.035, [px, pz] = punkt(u), [qx, qz] = punkt(u + 0.004);
          dummy.position.set(px, y, pz); dummy.rotation.set(0, Math.atan2(-(qz - pz), qx - px), 0); dummy.updateMatrix();
          im.setMatrixAt(j, dummy.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
      });
    };
    stellen(0);
    ims[0].onBeforeRender = () => { const t = performance.now() / 1000; if (Math.abs(t - letzt) < 0.03) return; letzt = t; stellen(t); };
  }

  // =====================================================================
  // Salmegg Restaurant: direkt an der Promenade am Wasser – Terrasse über dem Meer, Steg, Laternen
  // =====================================================================
  function salmeggRestaurant(k, def, lvl) {
    const D = k.D, y0 = 0.04, H = 0.2 + 0.05 * (lvl - 1), wand = MM.weiss();
    // hinten Land (Promenade), vorne Wasser mit weißer Kaimauer
    k.box(F("#f6f0ff"), 0.94, y0, 0.5, 0, 0, -0.22);
    k.box(F("#e6fbff"), 0.94, 0.006, 0.08, 0, y0, -0.01);                 // Promenadenweg
    if (D >= 1) for (let i = 0; i < 8; i++) k.box(F("#bff4f0"), 0.05, 0.002, 0.07, -0.42 + i * 0.12, y0 + 0.006, -0.01);
    k.box(MM.weiss(), 0.94, 0.03, 0.46, 0, 0, 0.24);                       // Beckenboden/Rand
    k.box(MM.wasser(), 0.92, 0.032, 0.44, 0, 0, 0.24);
    if (D >= 1) {
      const wellen = mat("meerwellen", { map: texAus("meerwellen", 128, 128, g => { g.fillStyle = "#4fe0e8"; g.fillRect(0, 0, 128, 128); g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 3; for (let i = 0; i < 8; i++) { g.beginPath(); for (let x = 0; x <= 128; x += 8) g.lineTo(x, i * 17 + 6 + Math.sin(x * 0.1 + i * 2) * 4); g.stroke(); } }), roughness: 0.05, metalness: 0.1, envMapIntensity: 1.2 });
      k.ebene(wellen, 0.92, 0.44, 0, 0.0325, 0.24, 0, -PI / 2);
    }
    const wy = 0.033; // Wasserspiegel
    // Restaurant-Haus auf der Promenade
    const w = 0.62, d = 0.3, x0 = -0.1, z0 = -0.27, zv = z0 + d / 2, xr = x0 + w / 2;
    k.box(wand, w, H, d, x0, y0, z0);
    const nb = 3;
    for (let i = 0; i < nb; i++) {
      const t = (i + 0.5) / nb;
      if (i !== 1) bogenFenster(k, MM.fenster(), x0 - w / 2 + t * w, y0 + 0.035, zv + 0.001, 0.09, H * 0.42, 0, MM.tuerkis());
      if (i < 2) bogenFenster(k, MM.fenster(), xr + 0.001, y0 + 0.035, z0 - d / 2 + (i + 0.5) / 2 * d, 0.08, H * 0.42, PI / 2, MM.tuerkis());
    }
    bogenFenster(k, FG("#16b5b0"), x0, y0, zv + 0.002, 0.11, H * 0.55, 0, MM.goldHell());
    if (lvl >= 2) for (let i = 0; i < nb; i++) { const t = (i + 0.5) / nb; k.box(MM.fenster(), 0.06, 0.045, 0.01, x0 - w / 2 + t * w, y0 + H * 0.8, zv + 0.002); }
    k.box(MM.tuerkisHell(), w + 0.008, 0.02, d + 0.008, x0, y0 + H - 0.05, z0);
    k.box(MM.gold(), w + 0.03, 0.014, d + 0.03, x0, y0 + H, z0);
    // Markise über dem Eingang (Streifen)
    const nm = D ? 8 : 4;
    for (let i = 0; i < nm; i++) k.box(F(i % 2 ? "#ffffff" : "#16b5b0"), w * 0.9 / nm, 0.008, 0.09, x0 - w * 0.45 + (i + 0.5) * w * 0.9 / nm, y0 + H * 0.66, zv + 0.045, 0, 0.35);
    // Dachterrasse mit Brüstung und Schirmen
    const yd = y0 + H + 0.014;
    const nz = [4, 6, 8][D];
    for (let i = 0; i < nz; i++) { const t = (i + 0.5) / nz; k.box(wand, 0.035, 0.03, 0.018, x0 - w / 2 + t * w, yd, zv); k.box(wand, 0.018, 0.03, 0.035, xr, yd, z0 - d / 2 + t * d); }
    k.box(wand, w, 0.016, 0.018, x0, yd, zv); k.box(wand, 0.018, 0.016, d, xr, yd, z0); k.box(wand, w, 0.016, 0.018, x0, yd, z0 - d / 2); k.box(wand, 0.018, 0.016, d, x0 - w / 2, yd, z0);
    [["#ff5d8f", x0 - 0.14, z0 + 0.02], ["#ffd166", x0 + 0.12, z0 + 0.03]].forEach(([f, x, z]) => { k.zyl(MM.weiss(), 0.004, 0.1, x, yd, z, 5); k.kegel(F(f), 0.07, 0.032, x, yd + 0.09, z, D ? 10 : 6); k.zyl(MM.weiss(), 0.028, 0.006, x, yd + 0.04, z, 10); });
    // Goldener Fisch als Wetterfahne (Wahrzeichen des Restaurants)
    {
      const fx = x0 + 0.0, fz = z0 - 0.06, fy = yd + 0.14 + 0.02 * lvl;
      k.zyl(MM.gold(), 0.005, fy - yd, fx, yd, fz, 6);
      k.ellip(MM.gold(), 0.06, 0.032, 0.014, fx, fy + 0.03, fz, 0, PI / 4, 0);
      k.geo(MM.gold(), k.G.kegel(4), mx(fx - 0.06 * Math.cos(PI / 4), fy + 0.03, fz + 0.06 * Math.sin(PI / 4), 0.03, 0.05, 0.008, 0, PI / 4, PI / 2));
      k.kugel(MM.weiss(), 0.008, fx + 0.03 * Math.cos(PI / 4), fy + 0.038, fz - 0.03 * Math.sin(PI / 4) + 0.009);
      k.funkel.push([fx, fy + 0.08, fz]);
    }
    // Terrasse über dem Wasser auf Stelzen
    const tx0 = -0.42, tx1 = 0.16, tz0 = 0.03, tz1 = 0.3, ty = 0.06;
    const deck = mat("deck", { color: "#fdf3dc", roughness: 0.8 });
    k.box(deck, tx1 - tx0, 0.014, tz1 - tz0, (tx0 + tx1) / 2, ty, (tz0 + tz1) / 2);
    if (D >= 1) for (let i = 0; i < 10; i++) k.box(F("#f3e6c4"), 0.004, 0.0015, tz1 - tz0 - 0.01, tx0 + 0.03 + i * (tx1 - tx0 - 0.06) / 9, ty + 0.014, (tz0 + tz1) / 2);
    for (const x of [tx0 + 0.02, (tx0 + tx1) / 2, tx1 - 0.02]) for (const z of [tz0 + 0.06, tz1 - 0.02]) k.zyl(MM.weiss(), 0.01, ty - 0.005, x, 0.005, z, 8);
    // Geländer
    const gh = 0.045, gy = ty + 0.014;
    const pf = (ax, az, bx, bz, n) => { for (let i = 0; i <= n; i++) { const t = i / n; k.box(MM.weiss(), 0.008, gh, 0.008, ax + (bx - ax) * t, gy, az + (bz - az) * t); } };
    pf(tx0, tz1, tx1, tz1, D ? 10 : 5); pf(tx0, tz0, tx0, tz1, D ? 4 : 2);
    k.box(MM.tuerkis(), tx1 - tx0, 0.008, 0.012, (tx0 + tx1) / 2, gy + gh, tz1); k.box(MM.tuerkis(), 0.012, 0.008, tz1 - tz0, tx0, gy + gh, (tz0 + tz1) / 2);
    // Tische mit Schirmen auf der Terrasse
    [[-0.32, 0.17, "#ff5d8f"], [-0.12, 0.2, "#4fe0d8"], [0.06, 0.15, "#ffd166"]].slice(0, D ? 3 : 2).forEach(([x, z, f], i) => {
      k.zyl(MM.weiss(), 0.035, 0.006, x, gy + 0.05, z, 14); k.zyl(MM.goldHell(), 0.005, 0.05, x, gy, z, 6);
      [-1, 1].forEach(s => { k.box(F("#4fe0d8"), 0.026, 0.006, 0.026, x + s * 0.055, gy + 0.028, z); k.box(F("#4fe0d8"), 0.006, 0.035, 0.026, x + s * 0.068, gy + 0.028, z); });
      if (D >= 1) { k.zyl(MM.weiss(), 0.003, 0.11, x, gy + 0.05, z, 5); k.kegel(F(f), 0.06, 0.028, x, gy + 0.15, z, 10); k.kugel(F("#ff8a6a"), 0.008, x + 0.012, gy + 0.062, z); k.zyl(F("#fff1c6"), 0.012, 0.004, x - 0.012, gy + 0.056, z + 0.008, 10); }
    });
    // Laternen auf den Geländerpfosten (leuchten nachts)
    const laterne = (x, z, y) => { k.zyl(MM.gold(), 0.004, 0.07, x, y, z, 5); k.box(MM.licht(), 0.022, 0.03, 0.022, x, y + 0.07, z); k.dach(MM.gold(), 0.034, 0.018, 0.034, x, y + 0.1, z); k.kugel(MM.gold(), 0.005, x, y + 0.12, z); };
    [[tx0, tz1], [(tx0 + tx1) / 2, tz1], [tx1, tz1], [tx0, tz0]].slice(0, D ? 4 : 2).forEach(([x, z]) => laterne(x, z, gy + gh));
    if (D >= 1) birnen(k, D === 2 ? 14 : 8, tx0, gy + gh + 0.09, tz1, tx1, gy + gh + 0.09, tz1, 0.0065);
    // Steg ins Wasser mit Laterne am Ende und Boot
    const sx0 = tx1, sx1 = 0.45, sz = 0.24, sw = 0.07;
    k.box(deck, sx1 - sx0, 0.012, sw, (sx0 + sx1) / 2, ty - 0.004, sz);
    if (D >= 1) for (let i = 0; i < 8; i++) k.box(F("#f3e6c4"), 0.0015, 0.0015, sw - 0.006, sx0 + 0.02 + i * (sx1 - sx0 - 0.03) / 7, ty + 0.008, sz);
    for (let i = 0; i < 3; i++) { const x = sx0 + 0.06 + i * 0.1; for (const s of [-1, 1]) k.zyl(MM.weiss(), 0.008, ty, x, 0.003, sz + s * (sw / 2 - 0.006), 8); }
    if (D >= 1) for (const s of [-1, 1]) k.zyl(MM.tuerkisHell(), 0.01, 0.03, sx1 - 0.015, ty + 0.008, sz + s * 0.025, 8); // Poller
    laterne(sx1 - 0.015, sz, ty + 0.008);
    boot(k, 0.33, wy + 0.008, 0.37, 0.1, "#16b5b0");
    if (D >= 2) {
      // Rettungsring, Fische im Wasser, Möwen-Pfosten
      k.torus(F("#ff5d8f"), 0.018, 0.006, tx1 - 0.06, gy + 0.03, tz1 + 0.008, 0, 0);
      for (const [a, b, r] of [[-0.2, 0.4, 0.5], [0.0, 0.42, 2.4], [0.24, 0.08, 4]]) { k.ellip(F("#ff9a5c"), 0.016, 0.005, 0.007, a, wy + 0.001, b, 0, r, 0, 8); k.kegel(F("#ff9a5c"), 0.006, 0.012, a - Math.cos(r) * 0.02, wy + 0.001, b + Math.sin(r) * 0.02, 5, 0, PI / 2); }
      boot(k, -0.3, wy + 0.008, 0.4, -0.3, "#ff9ec4");
    }
    // Pflanzen und Palmen an der Promenade
    k.kuebel(xr + 0.05, z0 - 0.1, y0, "#4fe0d8"); k.kuebel(xr + 0.05, zv + 0.02, y0, "#ff9ec4", "#7be08a");
    k.palme(0.38, -0.38, 0.45, y0);
    if (D >= 1) k.palme(-0.44, -0.4, 0.38, y0);
    k.schild(def.name || "Salmegg", "#16b5b0", x0 + 0.08, y0 + H * 0.72, zv + 0.012, 0.32, 0, { verh: 0.22 });
    if (lvl >= 3) {
      const w2 = w * 0.42, d2 = d * 0.6, h2 = 0.1 + 0.02 * (lvl - 3), x2 = x0 + 0.17, z2 = z0 - 0.03;
      k.box(wand, w2, h2, d2, x2, yd, z2);
      bogenFenster(k, MM.fenster(), x2, yd + 0.02, z2 + d2 / 2 + 0.001, 0.05, h2 * 0.5, 0, MM.tuerkis());
      bogenFenster(k, MM.fenster(), x2 + w2 / 2 + 0.001, yd + 0.02, z2, 0.05, h2 * 0.5, PI / 2, MM.tuerkis());
      k.box(MM.gold(), w2 + 0.02, 0.012, d2 + 0.02, x2, yd + h2, z2);
      k.zyl(MM.weiss(), 0.045, 0.03, x2, yd + h2 + 0.012, z2, 14); k.halb(lvl >= 5 ? MM.gold() : MM.tuerkisHell(), 0.05, x2, yd + h2 + 0.042, z2, 1.1);
      if (lvl >= 5) krone(k, yd + h2 + 0.11, 0.8);
    }
  }

  // =====================================================================
  // Kino: Lichterbaldachin "Heute: Terminal", Leuchtschild KINO, Riesen-Popcorn
  // =====================================================================
  function kino(k, def, lvl) {
    const D = k.D, w = 0.68, d = 0.58, x0 = -0.06, z0 = -0.09, H = 0.3 + 0.07 * (lvl - 1), y0 = 0.04;
    const rosa = "#ffd6ea", lila = "#b48cff", pink = "#ff5d8f";
    sockel(k, "#fff3fa");
    k.box(F(rosa), w, H, d, x0, y0, z0);
    const zv = z0 + d / 2, xr = x0 + w / 2;
    // Lila Lisenen und Goldkanten (Art-déco)
    const nl = D ? 6 : 4;
    for (let i = 0; i < nl; i++) { const t = i / (nl - 1); k.box(F(lila), 0.03, H, 0.012, x0 - w / 2 + 0.015 + t * (w - 0.03), y0, zv + 0.004); k.box(F(lila), 0.012, H, 0.03, xr + 0.004, y0, z0 - d / 2 + 0.015 + t * (d - 0.03)); }
    k.box(MM.gold(), w + 0.03, 0.02, d + 0.03, x0, y0 + H, z0);
    if (D >= 1) { k.box(F(lila), w + 0.016, 0.03, d + 0.016, x0, y0 + H - 0.05, z0); for (let i = 0; i < 5; i++) k.box(MM.goldHell(), 0.04, 0.05 + (i === 2 ? 0.04 : 0), 0.012, x0 - 0.12 + i * 0.06, y0 + H + 0.02, zv - 0.01); }
    // Eingang: Glastüren, rosa Teppich, Kordel-Pfosten
    k.box(MM.fenster(), 0.26, 0.13, 0.012, x0, y0 + 0.002, zv + 0.008);
    for (let i = 0; i < 3; i++) k.box(MM.gold(), 0.008, 0.13, 0.016, x0 - 0.13 + i * 0.13, y0, zv + 0.01);
    k.box(F(pink), 0.16, 0.004, 0.24, x0, y0, zv + 0.12);
    if (D >= 1) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = x0 + s * 0.11, z = zv + 0.04 + i * 0.08; k.zyl(MM.gold(), 0.006, 0.05, x, y0, z, 6); k.kugel(MM.gold(), 0.009, x, y0 + 0.055, z); if (i < 2) k.box(F(pink), 0.004, 0.004, 0.08, x, y0 + 0.042, z + 0.04); }
    // Baldachin mit Lichterrand und Leuchttafel "Heute: Terminal"
    const by = y0 + 0.16, bt = 0.13, bb = w + 0.04;
    const bh = 0.075;
    k.box(MM.weiss(), bb, bh, bt, x0, by, zv + bt / 2);
    k.box(F(pink), bb + 0.01, 0.012, bt + 0.01, x0, by + bh, zv + bt / 2);
    const tafel = mat("kinotafel", { map: texAus("kinotafel", 1024, 128, (g, W, Hh) => {
      g.fillStyle = "#fffaf0"; g.fillRect(0, 0, W, Hh);
      g.fillStyle = "#ffe0ef"; g.fillRect(0, 0, W, 14); g.fillRect(0, Hh - 14, W, 14);
      g.font = `700 70px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "#9b6bff"; g.fillText("HEUTE:", 190, 68);
      g.fillStyle = "#ff3d7f"; g.fillText("TERMINAL", 600, 68);
      g.fillStyle = "#ffc531"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(880 + i * 40, 68, 10, 0, TAU); g.fill(); }
    }), roughness: 0.4, emissive: "#ffffff", nacht: 1.0, nachtBasis: 0.2 });
    tafel.emissiveMap = tafel.map;
    k.ebene(tafel, bb - 0.05, 0.055, x0, by + bh / 2, zv + bt + 0.002, 0);
    const nb = [8, 14, 24][D];
    birnen(k, nb, x0 - bb / 2 + 0.01, by - 0.004, zv + bt + 0.004, x0 + bb / 2 - 0.01, by - 0.004, zv + bt + 0.004, 0.006);
    if (D >= 1) birnen(k, nb, x0 - bb / 2 + 0.01, by + bh + 0.016, zv + bt + 0.004, x0 + bb / 2 - 0.01, by + bh + 0.016, zv + bt + 0.004, 0.006);
    // Plakatkästen neben dem Eingang (nur Schrift, keine Bilder)
    const plakat = mat("kinoplakat", { map: texAus("kinoplakat", 256, 384, (g, W, Hh) => {
      const lg = g.createLinearGradient(0, 0, 0, Hh); lg.addColorStop(0, "#9ff0ff"); lg.addColorStop(1, "#d9c8ff");
      g.fillStyle = lg; g.fillRect(0, 0, W, Hh);
      g.fillStyle = "rgba(255,255,255,.55)"; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(30 + (i * 67) % 200, 40 + (i * 113) % 300, 6 + (i % 3) * 3, 0, TAU); g.fill(); }
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffffff"; g.strokeStyle = "rgba(155,107,255,.8)"; g.lineWidth = 8;
      g.font = `700 54px ${FONT}`; g.strokeText("Leons", 128, 120); g.fillText("Leons", 128, 120);
      g.font = `700 36px ${FONT}`; g.strokeText("Lieblings-", 128, 190); g.fillText("Lieblings-", 128, 190); g.strokeText("film", 128, 236); g.fillText("film", 128, 236);
      g.fillStyle = "#ff3d7f"; g.font = `700 30px ${FONT}`; g.fillText("HEUTE", 128, 320);
    }), roughness: 0.4, emissive: "#ffffff", nacht: 0.8, nachtBasis: 0.12 });
    plakat.emissiveMap = plakat.map;
    for (const s of [-1, 1]) { const x = x0 + s * 0.25; k.box(MM.gold(), 0.085, 0.12, 0.01, x, y0 + 0.02, zv + 0.004); k.ebene(plakat, 0.07, 0.105, x, y0 + 0.08, zv + 0.0095, 0); }
    // Senkrechtes Leuchtschild "KINO" an der Ecke
    let vx = xr + 0.02, vz = zv - 0.04;
    const vh = H * 0.62 + 0.1, vy = y0 + H - vh * 0.5 + 0.08;
    const kinoSchild = mat("kinoschild", { map: texAus("kinoschild", 128, 512, (g, W, Hh) => {
      g.fillStyle = "#ffc531"; rund(g, 0, 0, W, Hh, 28); g.fillStyle = "#ff3d7f"; rund(g, 10, 10, W - 20, Hh - 20, 22);
      g.font = `700 100px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffffff";
      "KINO".split("").forEach((c, i) => g.fillText(c, W / 2, 70 + i * 122));
    }), roughness: 0.4, emissive: "#ffffff", nacht: 1.2, nachtBasis: 0.22 });
    kinoSchild.emissiveMap = kinoSchild.map;
    const q = Math.SQRT1_2, bx_ = vx + 0.03, bz_ = vz + 0.03;
    k.box(MM.gold(), 0.1, vh + 0.02, 0.026, bx_, vy - 0.01, bz_, PI / 4);
    k.ebene(kinoSchild, 0.085, vh, bx_ + q * 0.0135, vy + vh / 2, bz_ + q * 0.0135, PI / 4);
    if (D >= 1) { const n = D === 2 ? 10 : 6; for (let i = 0; i < n; i++) { const y = vy + (i + 0.5) / n * vh; for (const o of [-1, 1]) k.kugel(MM.birne(), 0.006, bx_ + q * 0.016 + o * q * 0.047, y, bz_ + q * 0.016 - o * q * 0.047, 1, 1, 6); } }
    vx = bx_ - 0.02; vz = bz_;
    k.kugel(MM.gold(), 0.016, vx + 0.02, vy + vh + 0.02, vz);
    // Filmrolle an der Fassade
    if (D >= 1) {
      const rx_ = x0 - 0.17, ry_ = y0 + H - 0.1;
      k.torus(MM.gold(), 0.05, 0.008, rx_, ry_, zv + 0.012, 0, 0);
      k.geo(MM.goldHell(), k.G.zyl(18), mx(rx_, ry_, zv + 0.006, 0.048, 0.008, 0.048, PI / 2));
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.geo(MM.tuerkisHell(), k.G.zyl(10), mx(rx_ + Math.cos(a) * 0.027, ry_ + Math.sin(a) * 0.027, zv + 0.011, 0.012, 0.004, 0.012, PI / 2)); }
    }
    // Riesen-Popcorn auf dem Dach
    const s = 0.85 + 0.06 * lvl, px = x0 - 0.06, pz = z0 - 0.02, py = y0 + H + 0.02;
    const tuete = mat("popcorn", { map: texAus("popcornStreifen", 128, 16, (g, W) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#ff3d7f"; g.fillRect(i * W / 8, 0, W / 8, 16); } }), roughness: 0.45 });
    k.geo(tuete, k.G.zylT(D ? 24 : 12, 1.35), mx(px, py, pz, 0.1 * s, 0.2 * s, 0.1 * s));
    k.zyl(MM.weiss(), 0.137 * s, 0.012, px, py + 0.2 * s - 0.006, pz, D ? 24 : 12);
    const nk = [10, 22, 40][D];
    for (let i = 0; i < nk; i++) {
      const a = i * 2.39996, rr = Math.sqrt((i + 0.5) / nk) * 0.12 * s, hh = (1 - rr / (0.13 * s)) * 0.07 * s;
      k.kugel(F(i % 4 === 0 ? "#fff0a8" : "#fff9e8"), (0.026 + (i % 3) * 0.006) * s, px + Math.cos(a) * rr, py + 0.2 * s + hh, pz + Math.sin(a) * rr, 0.85, 1, D ? 8 : 6);
    }
    k.funkel.push([px, py + 0.33 * s, pz]);
    // Kassenhäuschen
    if (D >= 1) { const tx = 0.33, tz = 0.32; k.box(F(rosa), 0.08, 0.08, 0.08, tx, y0, tz); k.box(MM.fenster(), 0.06, 0.04, 0.084, tx, y0 + 0.04, tz); k.box(MM.fenster(), 0.084, 0.04, 0.06, tx, y0 + 0.04, tz); k.halb(MM.gold(), 0.05, tx, y0 + 0.08, tz, 0.8); k.kugel(MM.goldHell(), 0.01, tx, y0 + 0.125, tz); }
    // Scheinwerfer (ultra): zwei leuchtende Lichtkegel in den Himmel
    if (D >= 2) {
      const strahl = mat("kinostrahl", { color: "#e8dcff", emissive: "#d9c8ff", emissiveIntensity: 0.6, transparent: true, opacity: 0.1, depthWrite: false, side: T3.DoubleSide, roughness: 1, nacht: 1.2, nachtBasis: 0.4 });
      [[-0.4, 0.38, 0.25], [-0.4, -0.38, -0.3]].forEach(([x, z, nz]) => { k.zyl(MM.weiss(), 0.025, 0.03, x, y0, z, 10); k.geo(strahl, k.G.kegel(12), mx(x + nz * 0.25, y0 + 0.03 + 0.35, z, 0.05, -0.7, 0.05, 0, 0, nz)); });
      // goldene Sterne im Weg
      for (let i = 0; i < 4; i++) k.geo(MM.goldHell(), k.G.kegel(5), mx(x0 - 0.3 + i * 0.075, y0 + 0.001, zv + 0.1 + (i % 2) * 0.05, 0.022, 0.003, 0.022));
    }
    k.palme(-0.42, 0.4, 0.42, 0.04);
    if (lvl >= 4) k.palme(0.42, -0.42, 0.42, 0.04);
    if (lvl >= 5) krone(k, py + 0.36 * s, 0.9);
  }

  // =====================================================================
  // Nana Princess: weiße Würfelhäuser, blaue Kuppeln, Pool – wie auf einer griechischen Insel
  // =====================================================================
  function nanaPrincess(k, def, lvl) {
    const D = k.D, y0 = 0.04, blau = "#2f86f0", blauHell = "#7cc0ff";
    const kuppel = FG(blau), wand = MM.weiss();
    sockel(k, "#fbf8f2");
    // Würfelhäuser in Terrassen (hinten höher), jede Stufe mehr
    const bloecke = [
      [-0.2, -0.24, 0.46, 0.36, 0.16],
      [0.22, -0.28, 0.34, 0.3, 0.13],
      [-0.3, 0.06, 0.28, 0.26, 0.11],
      [-0.2, -0.26, 0.34, 0.24, 0.12, 1],
      [0.22, -0.3, 0.22, 0.2, 0.11, 1],
      [-0.26, -0.28, 0.2, 0.16, 0.1, 2]
    ];
    const anzahl = [3, 4, 5, 6, 6][lvl - 1];
    const stockY = {};
    const dekoTuer = (x, y, z, ry, b, h) => { const s = Math.sin(ry), c = Math.cos(ry); k.box(F(blau), b, h, 0.008, x + s * 0.002, y, z + c * 0.002, ry); if (D >= 1) { k.geo(F(blau), k.G.zyl(10), mx(x + s * 0.002, y + h, z + c * 0.002, b / 2, 0.008, b / 2, PI / 2, ry)); } };
    bloecke.slice(0, anzahl).forEach(([x, z, w, d, h, st], i) => {
      st = st || 0;
      const yb = st === 0 ? y0 : stockY[st - 1] || y0;
      k.box(wand, w, h, d, x, yb, z);
      // runde, dicke Dachkante (handgemacht)
      k.box(wand, w + 0.016, 0.014, d + 0.016, x, yb + h, z);
      if (D >= 1) { k.box(F("#f4f0ff"), w + 0.004, 0.012, d + 0.004, x, yb, z); }
      // blaue Türen und Fensterläden
      const nf = Math.max(1, Math.round(w / 0.14));
      for (let j = 0; j < nf; j++) {
        const fx = x - w / 2 + (j + 0.5) * w / nf;
        if (j === 0 && st === 0) dekoTuer(fx, yb, z + d / 2, 0, 0.05, h * 0.5);
        else { k.box(MM.fenster(), 0.04, 0.045, 0.008, fx, yb + h * 0.4, z + d / 2 + 0.002); if (D >= 1) { k.box(F(blau), 0.018, 0.05, 0.006, fx - 0.03, yb + h * 0.38, z + d / 2 + 0.004); k.box(F(blau), 0.018, 0.05, 0.006, fx + 0.03, yb + h * 0.38, z + d / 2 + 0.004); } }
      }
      const ns = Math.max(1, Math.round(d / 0.14));
      for (let j = 0; j < ns; j++) { const fz = z - d / 2 + (j + 0.5) * d / ns; k.box(MM.fenster(), 0.008, 0.045, 0.04, x + w / 2 + 0.002, yb + h * 0.4, fz); if (D >= 1) k.box(F(blau), 0.006, 0.006, 0.06, x + w / 2 + 0.005, yb + h * 0.4 + 0.05, fz); }
      stockY[st] = Math.max(stockY[st] || 0, yb + h + 0.014);
      // Bougainvillea an der Wand
      if (D >= 1 && i % 2 === 0) for (let j = 0; j < 3 + D * 2; j++) k.kugel(F(j % 3 ? "#ff6fb5" : "#ff9ee6"), 0.02 + (j % 2) * 0.008, x + w / 2 - 0.02 - j * 0.025, yb + h - 0.01 - (j % 3) * 0.02, z + d / 2 + 0.01, 0.8);
    });
    // Kirche/Kapelle mit großer blauer Kuppel
    const ky = stockY[0] || y0, kx = -0.2, kz = -0.24;
    k.zyl(wand, 0.085, 0.07, kx + 0.05, ky, kz + 0.02, 18);
    k.halb(kuppel, 0.095, kx + 0.05, ky + 0.07, kz + 0.02, 0.95);
    k.zyl(MM.gold(), 0.004, 0.04, kx + 0.05, ky + 0.16, kz + 0.02, 5); k.kugel(MM.gold(), 0.01, kx + 0.05, ky + 0.205, kz + 0.02);
    k.funkel.push([kx + 0.05, ky + 0.24, kz + 0.02]);
    // kleine Kuppeln
    const kleine = [[0.22, -0.28, stockY[0]], [-0.3, 0.06, y0 + 0.11 + 0.014]].slice(0, lvl >= 2 ? 2 : 1);
    if (lvl >= 4) kleine.push([-0.26, -0.28, stockY[1] || ky]);
    kleine.forEach(([x, z, y]) => { k.zyl(wand, 0.045, 0.035, x, y, z, 14); k.halb(kuppel, 0.05, x, y + 0.035, z, 0.95); k.kugel(MM.gold(), 0.007, x, y + 0.09, z); });
    // Glockenturm mit Bögen
    if (lvl >= 2 || D >= 1) {
      const gx = 0.36, gz = -0.12, gh = 0.24 + 0.03 * lvl;
      k.box(wand, 0.09, gh, 0.08, gx, y0, gz);
      k.box(F(blauHell), 0.05, 0.06, 0.084, gx, y0 + gh - 0.08, gz); k.box(F(blauHell), 0.094, 0.06, 0.04, gx, y0 + gh - 0.08, gz);
      k.kugel(MM.gold(), 0.014, gx, y0 + gh - 0.05, gz, 1.1);
      k.box(wand, 0.1, 0.012, 0.09, gx, y0 + gh, gz);
      k.halb(kuppel, 0.045, gx, y0 + gh + 0.012, gz, 1.1); k.zyl(MM.gold(), 0.003, 0.035, gx, y0 + gh + 0.06, gz, 5);
    }
    // Pool vorne rechts mit Liegen und Schirmen
    const px = 0.13, pz = 0.22, pw = 0.46, pd = 0.24;
    k.box(wand, pw + 0.04, 0.03, pd + 0.04, px, y0, pz);
    k.box(MM.wasser(), pw, 0.032, pd, px, y0, pz);
    if (D >= 1) {
      const wellen = mat("poolwellen", { map: texAus("poolwellen", 128, 128, g => { g.fillStyle = "#5fe6ee"; g.fillRect(0, 0, 128, 128); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); for (let x = 0; x <= 128; x += 8) g.lineTo(x, i * 15 + Math.sin(x * 0.12 + i) * 4); g.stroke(); } }), roughness: 0.05, metalness: 0.1, envMapIntensity: 1.2 });
      k.ebene(wellen, pw, pd, px, y0 + 0.0325, pz, 0, -PI / 2);
    }
    if (D >= 2) { k.torus(F("#ff6fb5"), 0.025, 0.009, px + 0.1, y0 + 0.035, pz + 0.03); k.torus(F("#ffd166"), 0.022, 0.008, px - 0.12, y0 + 0.035, pz - 0.05); for (const o of [-0.01, 0.01]) k.box(MM.goldHell(), 0.003, 0.05, 0.003, px - pw / 2 + 0.03 + o * 2, y0 + 0.02, pz - pd / 2 + 0.005); }
    const lieg = D ? 4 : 2;
    for (let i = 0; i < lieg; i++) { const x = px - pw / 2 + 0.05 + i * 0.11, z = pz + pd / 2 + 0.06; k.box(wand, 0.035, 0.012, 0.08, x, y0, z); k.box(F(i % 2 ? blauHell : blau), 0.032, 0.006, 0.06, x, y0 + 0.012, z + 0.008); k.box(F(blau), 0.032, 0.006, 0.025, x, y0 + 0.022, z - 0.03, 0, -0.6); }
    [[px - pw / 2 + 0.1, pz + pd / 2 + 0.09], [px + 0.12, pz + pd / 2 + 0.09]].slice(0, D ? 2 : 1).forEach(([x, z]) => { k.zyl(MM.weiss(), 0.003, 0.1, x, y0, z, 5); k.kegel(F(blau), 0.05, 0.025, x, y0 + 0.1, z, D ? 12 : 8); if (D >= 1) k.kegel(MM.weiss(), 0.02, 0.012, x, y0 + 0.115, z, 8); });
    // Treppe zur oberen Terrasse
    if (D >= 1) for (let i = 0; i < 4; i++) k.box(wand, 0.06, 0.02 + i * 0.02, 0.03, -0.05, y0, 0.02 + (3 - i) * 0.03 - 0.06);
    // Windmühle (ab Stufe 4, nicht auf niedrig)
    if (lvl >= 4 && D >= 1) {
      const mx_ = -0.38, mz = 0.36;
      k.konus(wand, 0.05, 0.85, 0.16, mx_, y0, mz, 14); k.kegel(F(blau), 0.05, 0.05, mx_, y0 + 0.16, mz, 14);
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; k.box(MM.weiss(), 0.008, 0.11, 0.004, mx_ + 0.04, y0 + 0.15 + Math.cos(a) * 0.055, mz + 0.045 + 0, PI / 4, 0, a); k.box(F(blauHell), 0.03, 0.08, 0.002, mx_ + 0.042 + Math.sin(a) * 0.0, y0 + 0.15 + Math.cos(a) * 0.06, mz + 0.047, PI / 4, 0, a); }
      k.kugel(MM.gold(), 0.01, mx_ + 0.04, y0 + 0.15, mz + 0.045);
    }
    k.kuebel(0.42, -0.42, y0, blau, "#7be08a"); k.kuebel(0.42, 0.0, y0, blau, "#ff9ee6");
    k.palme(0.4, -0.33, 0.42, y0 - 0.0);
    if (D >= 2) k.palme(-0.42, -0.42, 0.4, y0);
    k.schild(def.name || "Nana Princess", blau, px, y0 + 0.03, pz - pd / 2 - 0.035, 0.32, 0, { verh: 0.2 });
    if (lvl >= 5) { k.box(MM.gold(), 0.46 + 0.02, 0.01, 0.36 + 0.02, -0.2, ky - 0.012, -0.24); krone(k, ky + 0.24, 0.9); }
  }

  // =====================================================================
  // Flughafen-Terminal: Glashalle mit Wellendach, Tower, Fluggastbrücke und ein kleines Flugzeug
  // =====================================================================
  function flughafen(k, def, lvl) {
    const D = k.D, y0 = 0.03, H = 0.15 + 0.035 * (lvl - 1);
    sockel(k, "#eef4f8", 0.03);
    // Vorfeld mit goldenen Linien
    k.box(F("#e2f6f7"), 0.94, 0.004, 0.5, 0, y0, 0.22);
    k.box(MM.goldHell(), 0.9, 0.004, 0.012, 0, y0 + 0.003, 0.25);
    if (D >= 1) for (let i = 0; i < 6; i++) k.box(MM.weiss(), 0.06, 0.003, 0.012, -0.38 + i * 0.15, y0 + 0.004, 0.43);
    // Halle
    const hw = 0.82, hd = 0.32, hx = -0.04, hz = -0.25;
    k.box(F("#f6fbff"), hw, 0.02, hd, hx, y0, hz);
    k.box(MM.fenster(), hw - 0.02, H, hd - 0.04, hx, y0 + 0.02, hz - 0.01);
    const ns = D ? 9 : 5;
    for (let i = 0; i < ns; i++) { const x = hx - hw / 2 + 0.02 + i * (hw - 0.04) / (ns - 1); k.box(MM.weiss(), 0.014, H, 0.014, x, y0 + 0.02, hz + hd / 2 - 0.02); }
    k.box(MM.weiss(), hw - 0.01, 0.012, 0.014, hx, y0 + 0.02 + H * 0.5, hz + hd / 2 - 0.02);
    k.box(MM.weiss(), 0.014, H, hd - 0.04, hx + hw / 2 - 0.01, y0 + 0.02, hz - 0.01);
    // Wellendach: halbe Röhre, leicht überstehend
    const dachM = mat("terminaldach", { color: "#ffffff", roughness: 0.4, metalness: 0.1, side: T3.DoubleSide });
    k.geo(dachM, k.G.tonne(D ? 24 : 12), mx(hx, y0 + 0.02 + H, hz, hw + 0.06, 0.07 + 0.006 * lvl, hd / 2 + 0.05));
    k.box(MM.tuerkis(), hw + 0.06, 0.012, 0.014, hx, y0 + 0.012 + H, hz + hd / 2 + 0.045);
    if (lvl >= 5) k.box(MM.gold(), hw + 0.07, 0.014, 0.016, hx, y0 + 0.022 + H, hz + hd / 2 + 0.046);
    // Oberlichter auf dem Dach
    if (D >= 1) for (let i = 0; i < 4; i++) k.box(MM.fenster(), 0.08, 0.01, 0.06, hx - 0.3 + i * 0.2, y0 + 0.02 + H + 0.06 + 0.006 * lvl, hz);
    // Abflug-Anzeige über dem Eingang
    const anz = mat("abflug", { map: texAus("abflugtafel", 512, 128, (g, W, Hh) => {
      g.fillStyle = "#1f6fd6"; rund(g, 0, 0, W, Hh, 18);
      g.fillStyle = "#ffffff"; g.font = `700 44px ${FONT}`; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText("ABFLUG", 24, 38);
      g.fillStyle = "#ffe58a"; g.font = `700 34px ${FONT}`; g.fillText("10:15  LEON CITY", 24, 92);
      g.fillStyle = "#7ff3ff"; g.fillText("Gate 1", 370, 38);
    }), roughness: 0.4, emissive: "#ffffff", nacht: 1.0, nachtBasis: 0.25 });
    anz.emissiveMap = anz.map;
    k.box(MM.weiss(), 0.24, 0.07, 0.012, hx - 0.2, y0 + H - 0.06, hz + hd / 2 - 0.006);
    k.ebene(anz, 0.22, 0.055, hx - 0.2, y0 + H - 0.025, hz + hd / 2 + 0.001, 0);
    k.schild(def.name || "Terminal", "#16b5b0", hx + 0.14, y0 + H - 0.07, hz + hd / 2 + 0.005, 0.34, 0, { verh: 0.2 });
    // Tower
    const tx = 0.36, tz = -0.36, th = 0.36 + 0.07 * lvl;
    k.konus(MM.weiss(), 0.05, 0.7, th, tx, y0, tz, D ? 16 : 10);
    if (D >= 1) for (let i = 1; i < 4; i++) k.zyl(MM.tuerkisHell(), 0.05 * (1 - 0.3 * i / 4) + 0.002, 0.008, tx, y0 + th * i / 4, tz, 14);
    k.konus(MM.weiss(), 0.06, 1.25, 0.03, tx, y0 + th, tz, 16);
    k.zyl(MM.fenster(), 0.07, 0.05, tx, y0 + th + 0.03, tz, 16);
    if (D >= 1) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.box(MM.weiss(), 0.006, 0.05, 0.006, tx + Math.cos(a) * 0.07, y0 + th + 0.03, tz + Math.sin(a) * 0.07); }
    k.konus(MM.tuerkis(), 0.078, 0.6, 0.03, tx, y0 + th + 0.08, tz, 16);
    k.zyl(MM.weiss(), 0.003, 0.08, tx, y0 + th + 0.11, tz, 5);
    k.kugel(mat("towerlicht", { color: "#ff9ec4", emissive: "#ff5d8f", emissiveIntensity: 0.6, nacht: 2, nachtBasis: 0.6 }), 0.01, tx, y0 + th + 0.19, tz);
    k.funkel.push([tx, y0 + th + 0.22, tz]);
    // Fluggastbrücke
    k.box(MM.weiss(), 0.06, 0.05, 0.17, 0.1, y0 + 0.07, -0.03);
    k.box(MM.fenster(), 0.062, 0.015, 0.15, 0.1, y0 + 0.095, -0.03);
    k.zyl(MM.weiss(), 0.01, 0.07, 0.1, y0, 0.03, 8); k.box(MM.goldHell(), 0.04, 0.008, 0.02, 0.1, y0, 0.03);
    // Flugzeug (eigene, verspielte Bemalung)
    flugzeug(k, -0.02, y0 + 0.06, 0.2, D, lvl);
    // Gepäckwagen, Tankwagen, Windsack (ultra)
    if (D >= 2) {
      for (let i = 0; i < 3; i++) { const x = 0.3 + i * 0.05, z = 0.12; k.box(F("#4fe0d8"), 0.04, 0.012, 0.03, x, y0 + 0.008, z); k.box(F(["#ff9ec4", "#ffd166", "#b48cff"][i]), 0.03, 0.025, 0.024, x, y0 + 0.02, z); for (const s of [-1, 1]) k.zyl(MM.weiss(), 0.006, 0.004, x + s * 0.014, y0 + 0.004, z + 0.016, 8, 0, PI / 2); }
      k.box(F("#ffd166"), 0.05, 0.03, 0.035, 0.42, y0 + 0.006, 0.08); k.box(MM.fenster(), 0.02, 0.016, 0.036, 0.44, y0 + 0.02, 0.08);
      // Windsack
      const wx = -0.43, wz = 0.43; k.zyl(MM.weiss(), 0.004, 0.17, wx, y0, wz, 5);
      for (let i = 0; i < 4; i++) k.geo(F(i % 2 ? "#ffffff" : "#ff7aa8"), k.G.zylT(10, 0.8), mx(wx + 0.012 + i * 0.022, y0 + 0.16, wz, 0.012 * (1 - i * 0.12), 0.022, 0.012 * (1 - i * 0.12), 0, 0, -PI / 2 - 0.15));
      // Rollfeld-Lichter
      for (let i = 0; i < 8; i++) k.kugel(MM.birne(), 0.006, -0.42 + i * 0.12, y0 + 0.006, 0.46, 1, 1, 6);
    }
    if (lvl >= 4) {
      // zweiter Flügel mit kleiner Kuppel (Wartebereich)
      k.box(MM.fenster(), 0.2, H * 0.7, 0.14, -0.36, y0 + 0.02, 0.0 - 0.02);
      k.box(MM.weiss(), 0.22, 0.014, 0.16, -0.36, y0 + 0.02 + H * 0.7, -0.02);
      k.halb(lvl >= 5 ? MM.gold() : MM.tuerkisHell(), 0.06, -0.36, y0 + 0.034 + H * 0.7, -0.02, 0.8);
    }
    k.palme(-0.43, -0.05, 0.36, y0);
    if (D >= 1) k.palme(0.43, -0.14, 0.36, y0);
    if (lvl >= 5) krone(k, y0 + th + 0.27, 0.8);
  }
  function flugzeug(k, x, y, z, D, lvl) {
    const L = 0.46, r = 0.036, rumpf = MM.weiss(), seg = D ? 18 : 10;
    // Rumpf entlang x
    k.geo(rumpf, k.G.zyl(seg), mx(x - L * 0.32, y, z, r, L * 0.62, r, 0, 0, -PI / 2));
    k.geo(rumpf, k.G.kugel(seg), mx(x + L * 0.3, y, z, L * 0.16, r, r));                     // Nase
    k.geo(rumpf, k.G.zylT(seg, 0.25), mx(x - L * 0.32, y, z, r, L * 0.2, r, 0, 0, PI / 2));  // Heck
    k.geo(MM.fenster(), k.G.kugel(10), mx(x + L * 0.38, y + r * 0.35, z, 0.03, 0.016, 0.026)); // Cockpit
    // Zierstreifen türkis + gold (eigene Bemalung)
    k.geo(MM.tuerkis(), k.G.zyl(seg), mx(x - L * 0.3, y - r * 0.2, z, r * 1.01, L * 0.6, r * 1.01, 0, 0, -PI / 2).multiply(new T3.Matrix4().makeScale(1, 1, 0.25)));
    if (D >= 1) for (let i = 0; i < 10; i++) { const fx = x - L * 0.25 + i * 0.026; k.geo(MM.fenster(), k.G.kugel(6), mx(fx, y + r * 0.35, z + r * 0.92, 0.006, 0.007, 0.003)); }
    // Flügel (gepfeilt) und Triebwerke
    [-1, 1].forEach(s => {
      k.box(rumpf, 0.09, 0.008, 0.2, x - 0.02, y - r * 0.4, z + s * 0.1, s * 0.45);
      k.box(MM.tuerkisHell(), 0.03, 0.009, 0.015, x - 0.06 - 0.03, y - r * 0.4, z + s * 0.19, s * 0.45);
      k.geo(MM.weiss(), k.G.zyl(D ? 12 : 8), mx(x + 0.035, y - r * 0.95, z + s * 0.075, 0.017, 0.06, 0.017, 0, 0, -PI / 2));
      k.geo(MM.gold(), k.G.zyl(D ? 12 : 8), mx(x + 0.04, y - r * 0.95, z + s * 0.075, 0.0175, 0.008, 0.0175, 0, 0, -PI / 2));
      k.box(rumpf, 0.04, 0.005, 0.07, x - L * 0.42, y + 0.005, z + s * 0.035, s * 0.4);
    });
    // Seitenleitwerk mit Stern
    k.box(MM.tuerkis(), 0.07, 0.09, 0.008, x - L * 0.44, y + 0.02, z, 0, 0, 0.45);
    k.box(MM.gold(), 0.075, 0.012, 0.009, x - L * 0.43, y + 0.06, z, 0, 0, 0.45);
    if (D >= 1) { k.geo(MM.goldHell(), k.G.kegel(5), mx(x - L * 0.46, y + 0.075, z + 0.005, 0.016, 0.004, 0.016, PI / 2)); k.geo(MM.goldHell(), k.G.kegel(5), mx(x - L * 0.46, y + 0.075, z - 0.005, 0.016, 0.004, 0.016, -PI / 2)); }
    // Fahrwerk
    for (const [a, b] of [[x + L * 0.25, 0], [x - 0.03, 0.03], [x - 0.03, -0.03]]) { k.zyl(MM.weiss(), 0.003, y - 0.03 - 0.008, a, 0.03 + 0.008, z + b, 5); k.geo(F("#5a6a8a"), k.G.zyl(8), mx(a, 0.03 + 0.008, z + b - 0.004, 0.008, 0.008, 0.008, PI / 2)); }
  }

  // =====================================================================
  // Taj-Hotel auf der Palme: Palast mit goldenen Zwiebelkuppeln auf einer palmenförmigen Insel
  // =====================================================================
  function tajHotel(k, def, lvl) {
    const D = k.D;
    // Meer (ganze Kachel) mit weißem Rand
    k.box(MM.weiss(), 0.96, 0.02, 0.96, 0, 0, 0);
    k.box(MM.wasser(), 0.92, 0.024, 0.92, 0, 0, 0);
    // Palmeninsel: Wedel fächern nach vorne zur Kamera (+x +z), der Stamm läuft nach hinten zum Palast, Sichel außen herum
    const yI = 0.024, inselH = 0.018, hx = 0.07, hz = 0.07;   // Mitte der Palmkrone
    k.geo(MM.flach(), k.G.zyl(28), mx(hx - 0.02, yI, hz - 0.02, 0.38, 0.002, 0.38));     // helles Flachwasser
    const sand = MM.sand();
    // Stamm (nach hinten-links)
    k.geo(sand, k.G.zyl(16), mx(-0.12, yI, -0.12, 0.075, inselH, 0.3, 0, PI / 4));
    k.geo(MM.weiss(), k.G.box, mx(-0.37, yI + 0.008, -0.37, 0.05, 0.016, 0.14, 0, PI / 4)); // Damm zum Ufer
    k.zyl(sand, 0.05, inselH, hx, yI, hz, 18);
    // Wedel (Winkel th: Richtung (cos th, sin th) in x/z, vorne = PI/4)
    const nw = [7, 9, 11][D];
    for (let i = 0; i < nw; i++) {
      const th = PI / 4 + (i / (nw - 1) - 0.5) * PI * 1.3, cs = Math.cos(th), sn = Math.sin(th);
      const Lw = 0.3, m0 = 0.03 + Lw / 2;
      k.ellip(sand, Lw / 2, inselH, 0.03, hx + cs * m0, yI, hz + sn * m0, 0, -th, 0, 12);
      if (D >= 1) k.ellip(MM.sandHell(), Lw * 0.46, inselH + 0.002, 0.013, hx + cs * m0, yI, hz + sn * m0, 0, -th, 0, 10);
      const e = 0.03 + Lw * 0.86;
      if (D >= 1 && i % 2 === 0) k.palme(hx + cs * e, hz + sn * e, 0.3, yI + 0.012);
      if (D >= 2 && i % 2 === 1) { const v = 0.03 + Lw * 0.62; k.box(MM.weiss(), 0.03, 0.02, 0.03, hx + cs * v, yI + 0.012, hz + sn * v, -th); k.box(MM.tuerkisHell(), 0.034, 0.006, 0.034, hx + cs * v, yI + 0.032, hz + sn * v, -th); }
    }
    // Sichel (Wellenbrecher) vorne herum, öffnet sich nach hinten
    const sR = 0.37, th0 = PI / 4 - PI * 0.68;
    k.geo(sand, k.G.bogen(D ? 40 : 20, 0.07, PI * 1.36), mx(hx - 0.02, yI + 0.004, hz - 0.02, sR, sR, sR, PI / 2, 0, th0).multiply(new T3.Matrix4().makeScale(1, 1, 0.35)));
    const sichel = th => [hx - 0.02 + Math.cos(th) * sR, hz - 0.02 + Math.sin(th) * sR];
    // Palast-Plattform hinten auf dem Stamm
    const px = -0.17, pz = -0.17, pr = 0.16, y0 = yI + inselH;
    k.zyl(MM.creme(), pr, 0.03, px, yI, pz, 28);
    k.zyl(MM.gold(), pr + 0.005, 0.008, px, y0 + 0.012, pz, 28);
    const H = 0.18 + 0.045 * lvl, w = 0.22, d = 0.19;
    const yB = y0 + 0.012;
    k.box(MM.creme(), w, H, d, px, yB, pz);
    k.box(MM.gold(), w + 0.016, 0.012, d + 0.016, px, yB + H, pz);
    k.box(MM.tuerkisHell(), w + 0.006, 0.016, d + 0.006, px, yB + H - 0.04, pz);
    // Große Bogen-Portale (Iwan) vorne und rechts, Fensterreihen
    for (const ry of [0, PI / 2]) {
      const s = Math.sin(ry), c = Math.cos(ry), fx = px + s * (w / 2), fz = pz + c * (d / 2);
      k.box(MM.weiss(), 0.11, H * 0.82, 0.02, fx + s * 0.006, yB, fz + c * 0.006, ry);
      bogenFenster(k, FG("#16b5b0"), fx + s * 0.017, yB, fz + c * 0.017, 0.07, H * 0.5, ry, MM.gold());
      for (const o of [-1, 1]) for (let r = 0; r < (lvl >= 3 ? 2 : 1); r++) {
        const ox = c * o * 0.09, oz = -s * o * 0.09, yy = yB + 0.03 + r * H * 0.42;
        bogenFenster(k, MM.fenster(), fx + ox + s * 0.002, yy, fz + oz + c * 0.002, 0.04, H * 0.22, ry, D >= 1 ? MM.goldHell() : null);
      }
    }
    // Hauptkuppel
    const yK = yB + H + 0.012, rk = 0.085 + 0.008 * lvl;
    k.zyl(MM.creme(), rk * 0.8, 0.05, px, yK, pz, 24);
    if (D >= 1) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.box(MM.goldHell(), 0.006, 0.05, 0.006, px + Math.cos(a) * rk * 0.8, yK, pz + Math.sin(a) * rk * 0.8); }
    k.zwiebel(MM.gold(), rk, rk * 2.3, px, yK + 0.05, pz);
    k.zyl(MM.gold(), 0.005, 0.06, px, yK + 0.05 + rk * 2.3, pz, 6);
    k.kugel(MM.goldHell(), 0.012, px, yK + 0.05 + rk * 2.3 + 0.05, pz);
    k.funkel.push([px, yK + 0.05 + rk * 2.3 + 0.08, pz]);
    // Ecktürme / Minarette
    const ecken = [[1, 1], [-1, 1], [1, -1], [-1, -1]].slice(0, lvl >= 3 ? 4 : lvl >= 2 ? 3 : 2);
    ecken.forEach(([sx, sz]) => {
      const mxp = px + sx * (w / 2 + 0.02), mzp = pz + sz * (d / 2 + 0.02), mh = H + 0.1 + 0.03 * lvl;
      k.zyl(MM.weiss(), 0.022, mh, mxp, yB - 0.01, mzp, 14);
      k.zyl(MM.gold(), 0.03, 0.008, mxp, yB + mh * 0.55, mzp, 14);
      if (D >= 1) k.zyl(MM.tuerkisHell(), 0.024, 0.01, mxp, yB + mh * 0.3, mzp, 14);
      k.zyl(MM.gold(), 0.03, 0.008, mxp, yB + mh - 0.01, mzp, 14);
      k.zwiebel(MM.gold(), 0.03, 0.07, mxp, yB + mh - 0.004, mzp);
      k.zyl(MM.gold(), 0.003, 0.025, mxp, yB + mh + 0.064, mzp, 5);
    });
    // kleine Seitenkuppeln
    if (lvl >= 4) for (const [sx, sz] of [[1, -0.2], [-0.2, 1]]) { const x = px + sx * w * 0.32, z = pz + sz * d * 0.32; k.zyl(MM.creme(), 0.035, 0.03, x, yK, z, 14); k.zwiebel(MM.goldHell(), 0.035, 0.08, x, yK + 0.03, z); }
    // Gärten, Brunnen, Laternen auf der Plattform
    if (D >= 1) {
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; const x = px + Math.cos(a) * (pr - 0.02), z = pz + Math.sin(a) * (pr - 0.02); if (Math.abs(Math.atan2(-(z - pz), x - px) + PI / 4) < 0.5) continue; k.kugel(F(i % 3 ? "#5fd36b" : "#ff9ee6"), 0.014, x, y0 + 0.024, z, 0.8); }
      const fx = px + 0.11, fz = pz + 0.02; k.zyl(MM.weiss(), 0.03, 0.012, fx, y0 + 0.012, fz, 16); k.zyl(MM.wasser(), 0.024, 0.013, fx, y0 + 0.012, fz, 16);
      if (D >= 2) { const spr = mat("fontaene", { color: "#e8ffff", transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false, emissive: "#bff7ff", emissiveIntensity: 0.2 }); k.kegel(spr, 0.012, 0.06, fx, y0 + 0.024, fz, 8); }
    }
    // Boote (hoch/ultra) und Lichter an der Sichel (ultra)
    if (D >= 1) boot(k, 0.38, 0.03, -0.3, 1.2, "#ff5d8f");
    if (D >= 2) {
      boot(k, -0.3, 0.03, 0.38, 0.35, "#4fe0d8");
      for (let i = 0; i < 16; i++) { const [x, z] = sichel(th0 + i / 15 * PI * 1.36); k.kugel(MM.birne(), 0.006, x, yI + 0.024, z, 1, 1, 6); }
    }
    k.schild("Taj-Hotel", "#ffb020", px + 0.15, y0, pz + 0.15, 0.2, PI / 4, { verh: 0.24 });
    if (lvl >= 5) krone(k, yK + 0.05 + rk * 2.3 + 0.1, 1.0);
  }
  function boot(k, x, y, z, ry, farbe) {
    k.geo(MM.weiss(), k.G.kugel(12), mx(x, y, z, 0.06, 0.018, 0.022, 0, ry));
    k.geo(F(farbe), k.G.box, mx(x, y + 0.004, z, 0.11, 0.008, 0.042, 0, ry));
    k.geo(MM.weiss(), k.G.box, mx(x - Math.cos(ry) * 0.01, y + 0.018, z + Math.sin(ry) * 0.01, 0.04, 0.02, 0.028, 0, ry));
    k.geo(MM.fenster(), k.G.box, mx(x - Math.cos(ry) * 0.008, y + 0.024, z + Math.sin(ry) * 0.008, 0.041, 0.008, 0.029, 0, ry));
  }

  // ---------- Verzeichnis ----------
  const MODELLE = {
    sushi_restaurant: sushiRestaurant,
    salmegg_restaurant: salmeggRestaurant,
    kino,
    nana_princess: nanaPrincess,
    flughafen_terminal: flughafen,
    taj_hotel: tajHotel
  };
  const idVon = def => (def && (def.modell3d || def.id)) || "";
  function hat(id) { return Object.prototype.hasOwnProperty.call(MODELLE, typeof id === "object" ? idVon(id) : id); }
  function bauen(def, lvl, opts) {
    opts = opts || {};
    T3 = opts.THREE || window.THREE;
    SRGB = opts.srgb !== false;
    const f = MODELLE[idVon(def)];
    if (!T3 || !f) return null;
    const k = new Kit(opts.detail || "hoch");
    f(k, def || {}, Math.max(1, Math.min(5, lvl | 0 || 1)));
    const gruppe = k.bauen();
    gruppe.name = "Wahrzeichen_" + idVon(def);
    const mats = [];
    gruppe.traverse(o => { if (o.material && !mats.includes(o.material)) mats.push(o.material); });
    return { gruppe, top: Math.max(0.2, k.top), funkel: k.funkel, nachtMats: mats.filter(m => m.userData.nachtStark), mats };
  }
  function aufraeumen() {
    matCache.forEach(m => m.dispose && m.dispose()); matCache.clear();
    texCache.forEach(t => t.dispose()); texCache.clear();
    geoCache.forEach(g => g.dispose()); geoCache.clear();
    nachtListe.length = 0;
  }
  window.LC_WAHRZEICHEN3D = { hat, bauen, aufraeumen, ids: Object.keys(MODELLE) };
})();
