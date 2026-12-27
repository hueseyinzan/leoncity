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
      this.slots = new Map(); this.top = 0; this.funkel = []; this.objekte = []; this.dreh = []; this.G = geos();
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

  // ---------- Hilfen für runde Fronten und schräge Flächen ----------
  // Kreis-Ausschnitt eines Zylinders: Winkel t0 ab +z, in Richtung +x (wie THREE.CylinderGeometry), offen = ohne Deckel
  const sektorG = (n, t0, tl, offen) => gc("sek" + n + "_" + t0.toFixed(3) + "_" + tl.toFixed(3) + (offen ? "o" : ""), () => { const g = new T3.CylinderGeometry(1, 1, 1, n, 1, !!offen, t0, tl); g.translate(0, 0.5, 0); return g; });
  function sektor(k, m, r, h, x, y0, z, t0, tl, offen, n) { return k.geo(m, sektorG(n || k.seg + 6, t0, tl, offen), mx(x, y0, z, r, h, r)); }
  // Punkt im gedrehten Rahmen (rx, ry wie mx): lokales y = Achse der Scheibe, lokales -z = "oben" auf der Scheibe
  function rahmenP(x, y, z, rx, ry) { const m = mx(x, y, z, 1, 1, 1, rx, ry, 0); return (a, b, c) => new T3.Vector3(a, b, c).applyMatrix4(m); }
  function teilIn(k, L, m, geo, a, b, c, sx, sy, sz, rx, ry) { const p = L(a, b, c); return k.geo(m, geo, mx(p.x, p.y, p.z, sx, sy, sz, rx, ry)); }
  // Lichterkette mit Durchhang von a nach b
  function lichterkette(k, n, a, b, sag, r) {
    const p = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) { const q = p((i + 0.5) / n); k.kugel(MM.birne(), r || 0.007, q[0], q[1], q[2], 1, 1, 6); }
    if (k.D >= 1) for (let i = 0; i < 4; i++) { const P = p(i / 4), Q = p((i + 1) / 4); rohr(k, MM.weiss(), P[0], P[1], P[2], Q[0], Q[1], Q[2], 0.0016, 4); }
  }

  // =====================================================================
  // Kino Cinemix: großer Multiplex mit runder Glasfront, goldenem Lichter-Baldachin,
  // Plakatwand, rotem Teppich und Riesen-Popcorn auf dem Dach
  // =====================================================================
  function kino(k, def, lvl) {
    const D = k.D, y0 = 0.04, rosa = "#ffd6ea", lila = "#c9b2ff", pink = "#ff5d8f", rot = "#ff3d5a";
    sockel(k, "#fff3fa");
    // Kinosaal-Block hinten (wird mit der Stufe höher)
    const H = 0.34 + 0.06 * (lvl - 1), bw = 0.82, bd = 0.4, bx = -0.04, bz = -0.24, xr = bx + bw / 2, zv = bz + bd / 2;
    k.box(F(rosa), bw, H, bd, bx, y0, bz);
    k.box(F(lila), bw + 0.008, 0.035, bd + 0.008, bx, y0 + H - 0.065, bz);
    k.box(MM.gold(), bw + 0.024, 0.02, bd + 0.024, bx, y0 + H, bz);
    if (D >= 1) for (let i = 0; i < 7; i++) k.box(MM.goldHell(), 0.035, 0.03 + (i === 3 ? 0.05 : i % 2 ? 0.015 : 0.03), 0.012, bx - 0.24 + i * 0.08, y0 + H + 0.02, zv - 0.01);   // Art-déco-Zacken
    // Plakatwand an der rechten Seite (nur gemalte Fantasie-Filme)
    const plakat = mat("kpPlakat", { map: texAus("kpPlakat", 768, 384, (g, W, Hh) => {
      const filme = [["#9ff0ff", "#d9c8ff", "WELTALL"], ["#c8ffe0", "#fff3a0", "DINO-PARK"], ["#ffd1e6", "#ffe6b0", "TERMINAL"]];
      filme.forEach(([a, b, titel], i) => {
        const x = i * 256;
        g.fillStyle = "#ffc531"; g.fillRect(x + 6, 6, 244, Hh - 12);
        const lg = g.createLinearGradient(0, 20, 0, Hh - 20); lg.addColorStop(0, a); lg.addColorStop(1, b);
        g.fillStyle = lg; g.fillRect(x + 18, 18, 220, Hh - 36);
        g.fillStyle = "rgba(255,255,255,.7)"; for (let j = 0; j < 7; j++) { g.beginPath(); g.arc(x + 40 + (j * 61) % 180, 40 + (j * 97) % 200, 4 + (j % 3) * 2, 0, TAU); g.fill(); }
        if (i === 0) { g.fillStyle = "#ff9ec4"; g.beginPath(); g.arc(x + 128, 150, 56, 0, TAU); g.fill(); g.strokeStyle = "#ffffff"; g.lineWidth = 10; g.beginPath(); g.ellipse(x + 128, 150, 92, 22, -0.3, 0, TAU); g.stroke(); }
        if (i === 1) { g.fillStyle = "#5fd36b"; g.beginPath(); g.ellipse(x + 120, 175, 62, 40, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(x + 175, 118, 26, 20, 0, 0, TAU); g.fill(); g.fillRect(x + 160, 120, 22, 60); g.fillStyle = "#ffffff"; g.beginPath(); g.arc(x + 182, 112, 6, 0, TAU); g.fill(); }
        if (i === 2) { g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(x + 128, 150, 80, 16, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(x + 110, 150); g.lineTo(x + 150, 92); g.lineTo(x + 165, 92); g.lineTo(x + 145, 150); g.fill(); g.beginPath(); g.moveTo(x + 112, 150); g.lineTo(x + 150, 206); g.lineTo(x + 165, 206); g.lineTo(x + 145, 150); g.fill(); g.fillRect(x + 50, 132, 14, 22); }
        g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 ${titel.length > 7 ? 38 : 44}px ${FONT}`;
        g.lineWidth = 8; g.strokeStyle = "rgba(155,107,255,.85)"; g.strokeText(titel, x + 128, 290); g.fillStyle = "#ffffff"; g.fillText(titel, x + 128, 290);
        g.fillStyle = "#ff3d7f"; g.font = `700 26px ${FONT}`; g.fillText("BALD", x + 128, 336);
      });
    }), roughness: 0.4, emissive: "#ffffff", nacht: 0.8, nachtBasis: 0.12 });
    plakat.emissiveMap = plakat.map;
    const reihen = lvl >= 3 ? 2 : 1;
    for (let r = 0; r < reihen; r++) {
      const py = y0 + 0.05 + r * 0.19;
      k.box(MM.gold(), 0.012, 0.16, 0.3, xr + 0.004, py, -0.275);
      k.ebene(plakat, 0.28, 0.14, xr + 0.0105, py + 0.08, -0.275, PI / 2);
    }
    if (D >= 1) birnen(k, D === 2 ? 12 : 7, xr + 0.012, y0 + 0.215 + (reihen - 1) * 0.19, -0.42, xr + 0.012, y0 + 0.215 + (reihen - 1) * 0.19, -0.13, 0.006);
    // Senkrechtes Leuchtschild "KINO" vorne an der rechten Seite
    const kinoSchild = mat("kpSchild", { map: texAus("kpSchild", 128, 512, (g, W, Hh) => {
      g.fillStyle = "#ffc531"; rund(g, 0, 0, W, Hh, 28); g.fillStyle = "#ff3d7f"; rund(g, 10, 10, W - 20, Hh - 20, 22);
      g.font = `700 100px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffffff";
      "KINO".split("").forEach((c, i) => g.fillText(c, W / 2, 70 + i * 122));
    }), roughness: 0.4, emissive: "#ffffff", nacht: 1.2, nachtBasis: 0.22 });
    kinoSchild.emissiveMap = kinoSchild.map;
    const vh = H * 0.62 + 0.12, vy = y0 + H + 0.12 - vh, vz = -0.085;
    k.box(MM.gold(), 0.026, vh + 0.02, 0.1, xr + 0.017, vy - 0.01, vz);
    k.ebene(kinoSchild, 0.085, vh, xr + 0.031, vy + vh / 2, vz, PI / 2);
    if (D >= 1) { const n = D === 2 ? 10 : 6; for (let i = 0; i < n; i++) { const y = vy + (i + 0.5) / n * vh; for (const o of [-1, 1]) k.kugel(MM.birne(), 0.006, xr + 0.032, y, vz + o * 0.047, 1, 1, 6); } }
    k.kugel(MM.gold(), 0.016, xr + 0.017, vy + vh + 0.025, vz);
    // Foyer mit runder Glasfront (zeigt zur Kamera)
    const R = 0.385, fz = zv, Hf = 0.19 + 0.02 * (lvl - 1), t0 = -PI / 2, tl = PI, nS = D ? 28 : 16;
    const glas = mat("kpGlas", { color: "#a8ecff", roughness: 0.05, metalness: 0.35, transparent: true, opacity: 0.4, depthWrite: false, emissive: "#ffe6a8", emissiveIntensity: 0.05, nacht: 0.7, nachtBasis: 0.05, envMapIntensity: 1.3 });
    sektor(k, F(pink), R + 0.008, 0.022, 0, y0, fz, t0, tl, false, nS);
    sektor(k, F("#fff6fb"), R - 0.004, 0.003, 0, y0 + 0.022, fz, t0, tl, false, nS);
    // innen: Popcorn-Theke, Leuchttafel, Popcorn-Maschine
    k.box(MM.weiss(), 0.3, 0.06, 0.06, -0.05, y0 + 0.025, fz + 0.09);
    k.box(F(pink), 0.302, 0.012, 0.062, -0.05, y0 + 0.085, fz + 0.09);
    k.box(MM.licht(), 0.26, 0.05, 0.006, -0.05, y0 + 0.12, fz + 0.004);
    k.box(F(rot), 0.05, 0.05, 0.05, 0.13, y0 + 0.025, fz + 0.07); k.box(MM.glas(), 0.05, 0.05, 0.05, 0.13, y0 + 0.075, fz + 0.07);
    for (let i = 0; i < (D ? 6 : 3); i++) k.kugel(F("#fff6c9"), 0.01, 0.12 + (i % 3) * 0.01, y0 + 0.085 + Math.floor(i / 3) * 0.012, fz + 0.065 + (i % 2) * 0.01, 1, 1, 6);
    sektor(k, glas, R, Hf - 0.022, 0, y0 + 0.022, fz, t0, tl, true, nS);
    const nm = [5, 9, 13][D];
    for (let i = 0; i <= nm; i++) { const a = t0 + i / nm * tl; k.box(MM.gold(), 0.012, Hf - 0.022, 0.012, Math.sin(a) * R, y0 + 0.022, fz + Math.cos(a) * R, a); }
    sektor(k, MM.gold(), R + 0.003, 0.008, 0, y0 + Hf * 0.58, fz, t0, tl, true, nS);
    // Eingangstüren mit Goldrahmen in der Mitte der Rundung
    { const a = PI / 4, x = Math.sin(a) * (R + 0.004), z = fz + Math.cos(a) * (R + 0.004); k.box(MM.gold(), 0.14, 0.012, 0.014, x, y0 + 0.13, z, a); for (const o of [-1, 0, 1]) k.box(MM.gold(), 0.01, 0.11, 0.016, x + Math.cos(a) * o * 0.065, y0 + 0.022, z - Math.sin(a) * o * 0.065, a); }
    // Dach und goldener Baldachin mit Glühbirnen
    sektor(k, MM.weiss(), R + 0.03, 0.022, 0, y0 + Hf, fz, t0, tl, false, nS);
    sektor(k, MM.gold(), R + 0.04, 0.05, 0, y0 + Hf + 0.022, fz, t0, tl, false, nS);
    sektor(k, F(pink), R + 0.043, 0.012, 0, y0 + Hf + 0.041, fz, t0, tl, true, nS);
    sektor(k, F(rosa), R + 0.022, 0.005, 0, y0 + Hf + 0.072, fz, t0, tl, false, nS);
    const nb = [10, 18, 30][D], Rb = R + 0.046;
    for (let i = 0; i < nb; i++) { const a = t0 + (i + 0.5) / nb * tl; k.kugel(MM.birne(), 0.007, Math.sin(a) * Rb, y0 + Hf + 0.031, fz + Math.cos(a) * Rb, 1, 1, 6); if (D >= 1) k.kugel(MM.birne(), 0.007, Math.sin(a) * Rb, y0 + Hf + 0.063, fz + Math.cos(a) * Rb, 1, 1, 6); }
    // Leuchttafel "HEUTE: TERMINAL" vorne am Baldachin
    const tafel = mat("kpTafel", { map: texAus("kpTafel", 1024, 160, (g, W, Hh) => {
      g.fillStyle = "#fffaf0"; g.fillRect(0, 0, W, Hh);
      g.fillStyle = "#ffe0ef"; g.fillRect(0, 0, W, 16); g.fillRect(0, Hh - 16, W, 16);
      g.font = `700 80px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillStyle = "#9b6bff"; g.fillText("HEUTE:", 200, 84);
      g.fillStyle = "#ff3d7f"; g.fillText("TERMINAL", 620, 84);
      g.fillStyle = "#ffc531"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(900 + i * 40, 84, 11, 0, TAU); g.fill(); }
    }), roughness: 0.4, emissive: "#ffffff", nacht: 1.0, nachtBasis: 0.2 });
    tafel.emissiveMap = tafel.map;
    { const a = PI / 4, Rt = R + 0.07, x = Math.sin(a) * Rt, z = fz + Math.cos(a) * Rt; k.box(MM.goldHell(), 0.32, 0.066, 0.014, x, y0 + Hf + 0.014, z, a); k.ebene(tafel, 0.3, 0.05, x + Math.sin(a) * 0.0075, y0 + Hf + 0.047, z + Math.cos(a) * 0.0075, a); }
    // Lounge mit zweiter Glasrunde (ab Stufe 3)
    let yTop = y0 + Hf + 0.077;
    if (lvl >= 3) {
      const R2 = R * 0.62, h2 = 0.07 + 0.012 * (lvl - 3);
      sektor(k, F(rosa), R2, 0.012, 0, yTop, fz, t0, tl, false, nS);
      sektor(k, glas, R2 - 0.004, h2, 0, yTop + 0.012, fz, t0, tl, true, nS);
      for (let i = 0; i <= 6; i++) { const a = t0 + i / 6 * tl; k.box(MM.gold(), 0.01, h2, 0.01, Math.sin(a) * R2, yTop + 0.012, fz + Math.cos(a) * R2, a); }
      sektor(k, MM.gold(), R2 + 0.012, 0.016, 0, yTop + 0.012 + h2, fz, t0, tl, false, nS);
      yTop += 0.028 + h2;
    }
    // Name auf dem Dach
    { const a = PI / 4, rr = lvl >= 3 ? R * 0.3 : R * 0.5; k.schild("Cinemix", pink, Math.sin(a) * rr, yTop, fz + Math.cos(a) * rr, 0.34, a, { verh: 0.22 }); }
    // Filmrolle oben an der Fassade (ab Stufe 2)
    if (lvl >= 2 && D >= 1) {
      const rx_ = bx - 0.3, ry_ = y0 + H - 0.075;
      k.torus(MM.gold(), 0.045, 0.008, rx_, ry_, zv + 0.012, 0, 0);
      k.geo(MM.goldHell(), k.G.zyl(18), mx(rx_, ry_, zv + 0.004, 0.043, 0.008, 0.043, PI / 2));
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.geo(MM.tuerkisHell(), k.G.zyl(10), mx(rx_ + Math.cos(a) * 0.024, ry_ + Math.sin(a) * 0.024, zv + 0.01, 0.011, 0.004, 0.011, PI / 2)); }
    }
    // Roter Teppich vom Foyer bis zur Ecke, mit goldenen Kordel-Pfosten
    {
      const a0 = PI / 4, ax = Math.sin(a0) * R, az = fz + Math.cos(a0) * R, ex = 0.45, ez = 0.45, dx = ex - ax, dz = ez - az, L = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
      k.box(F(rot), 0.11, 0.005, L + 0.02, ax + dx / 2, y0, az + dz / 2, ang);
      if (D >= 1) for (const s of [-1, 1]) {
        const nx = Math.cos(ang) * 0.072 * s, nz = -Math.sin(ang) * 0.072 * s, n = 3, P = [];
        for (let i = 0; i < n; i++) { const t = 0.2 + i * 0.33; const x = ax + dx * t + nx, z = az + dz * t + nz; P.push([x, z]); k.zyl(MM.gold(), 0.005, 0.05, x, y0, z, 6); k.kugel(MM.gold(), 0.009, x, y0 + 0.055, z, 1, 1, 8); }
        for (let i = 0; i < n - 1; i++) rohr(k, F(rot), P[i][0], y0 + 0.044, P[i][1], P[i + 1][0], y0 + 0.044, P[i + 1][1], 0.003, 4);
      }
      if (lvl >= 4 && D >= 1) for (let i = 0; i < 4; i++) { const t = 0.15 + i * 0.24, s = i % 2 ? 1 : -1; k.geo(MM.goldHell(), sternG(), mx(ax + dx * t + Math.cos(ang) * 0.03 * s, y0 + 0.007, az + dz * t - Math.sin(ang) * 0.03 * s, 0.016, 0.016, 0.02, -PI / 2, ang)); }
    }
    // Popcorn-Wagen am Teppich (ab Stufe 2)
    if (lvl >= 2) {
      const cx = 0.1, cz = 0.4;
      k.box(MM.weiss(), 0.08, 0.06, 0.05, cx, y0 + 0.015, cz); k.box(F(rot), 0.082, 0.014, 0.052, cx, y0 + 0.04, cz);
      for (const o of [-1, 1]) k.geo(F("#ff9ec4"), k.G.zyl(10), mx(cx + o * 0.03, y0 + 0.015, cz + 0.026, 0.014, 0.006, 0.014, PI / 2));
      k.box(MM.glas(), 0.06, 0.04, 0.04, cx, y0 + 0.075, cz);
      for (let i = 0; i < (D ? 5 : 2); i++) k.kugel(F("#fff6c9"), 0.011, cx - 0.02 + (i % 3) * 0.02, y0 + 0.087 + Math.floor(i / 3) * 0.012, cz + (i % 2 ? 0.008 : -0.008), 1, 1, 6);
      k.dach(F(pink), 0.1, 0.035, 0.07, cx, y0 + 0.115, cz);
    }
    // Riesen-Popcorn auf dem Saal-Dach
    const s = 0.85 + 0.06 * lvl, px = bx - 0.16, pz = bz - 0.03, py = y0 + H + 0.02;
    const tuete = mat("popcorn", { map: texAus("popcornStreifen", 128, 16, (g, W) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#ff3d7f"; g.fillRect(i * W / 8, 0, W / 8, 16); } }), roughness: 0.45 });
    k.geo(tuete, k.G.zylT(D ? 24 : 12, 1.35), mx(px, py, pz, 0.1 * s, 0.2 * s, 0.1 * s));
    k.zyl(MM.weiss(), 0.137 * s, 0.012, px, py + 0.2 * s - 0.006, pz, D ? 24 : 12);
    const nk = [10, 22, 40][D];
    for (let i = 0; i < nk; i++) {
      const a = i * 2.39996, rr = Math.sqrt((i + 0.5) / nk) * 0.12 * s, hh = (1 - rr / (0.13 * s)) * 0.07 * s;
      k.kugel(F(i % 4 === 0 ? "#fff0a8" : "#fff9e8"), (0.026 + (i % 3) * 0.006) * s, px + Math.cos(a) * rr, py + 0.2 * s + hh, pz + Math.sin(a) * rr, 0.85, 1, D ? 8 : 6);
    }
    k.funkel.push([px, py + 0.33 * s, pz]);
    // Riesige 3D-Brille auf dem Dach (ab Stufe 4)
    if (lvl >= 4) {
      const gx = bx + 0.2, gz = bz, gy = y0 + H + 0.06;
      k.box(MM.weiss(), 0.2, 0.012, 0.012, gx, gy + 0.05, gz);
      for (const o of [-1, 1]) { k.box(MM.weiss(), 0.085, 0.06, 0.014, gx + o * 0.05, gy, gz); k.box(mat(o < 0 ? "kpBrilleR" : "kpBrilleB", { color: o < 0 ? "#ff6f9c" : "#4fe0d8", roughness: 0.2, emissive: o < 0 ? "#ff6f9c" : "#4fe0d8", emissiveIntensity: 0.2, nacht: 0.8, nachtBasis: 0.2 }), 0.07, 0.045, 0.016, gx + o * 0.05, gy + 0.008, gz); }
      k.zyl(MM.goldHell(), 0.006, 0.06, gx, y0 + H, gz, 6);
    }
    // Scheinwerfer: Lichtkegel in den Himmel
    if (D >= 2 || (D >= 1 && lvl >= 4)) {
      const strahl = mat("kinostrahl", { color: "#e8dcff", emissive: "#d9c8ff", emissiveIntensity: 0.6, transparent: true, opacity: 0.1, depthWrite: false, side: T3.DoubleSide, roughness: 1, nacht: 1.2, nachtBasis: 0.4 });
      [[0.3, -0.38, 0.3], [-0.38, -0.38, -0.3]].forEach(([x, z, nz]) => { k.zyl(MM.weiss(), 0.025, 0.03, x, y0 + H + 0.02, z, 10); k.geo(strahl, k.G.kegel(12), mx(x + nz * 0.25, y0 + H + 0.05 + 0.35, z, 0.05, -0.7, 0.05, 0, 0, nz)); });
    }
    k.palme(-0.42, 0.41, 0.42, y0);
    if (lvl >= 3) k.palme(0.43, -0.43, 0.36, y0);
    if (lvl >= 5) krone(k, py + 0.36 * s, 0.9);
  }

  // =====================================================================
  // Tennisplatz: türkiser Platz mit weißen Linien, Netz, Ballmaschine, Schiedsrichter-Stuhl,
  // ab Stufe 2 Tribüne, ab 3 Flutlicht, ab 4 Anzeigetafel und Sonnendach, Stufe 5 goldener Pokal
  // =====================================================================
  function sonnenschirmH(k, x, z, yb, h, farbe, r) {
    k.zyl(MM.weiss(), 0.004, h, x, yb, z, 6);
    k.kegel(F(farbe), r || 0.085, 0.035, x, yb + h - 0.01, z, k.D ? 10 : 6);
  }
  function tennisplatz(k, def, lvl) {
    const D = k.D, y0 = 0.04, cw = 0.86, cd = 0.5, cz = 0.09, ball = "#e8ff4a";
    sockel(k, "#e9fbf3");
    const platz = mat("tennisPlatz", { map: texAus("tennisPlatz", 512, 320, (g, W, Hh) => {
      g.fillStyle = "#6fdc7a"; g.fillRect(0, 0, W, Hh);
      const x0 = 44, y0_ = 36, w = W - 88, h = Hh - 72;
      g.fillStyle = "#22bfb3"; g.fillRect(x0, y0_, w, h);
      g.fillStyle = "#3fd3c6"; g.fillRect(x0 + w * 0.23, y0_ + h * 0.125, w * 0.54, h * 0.75);
      g.strokeStyle = "#ffffff"; g.lineWidth = 5;
      g.strokeRect(x0, y0_, w, h);
      g.beginPath(); g.moveTo(x0, y0_ + h * 0.125); g.lineTo(x0 + w, y0_ + h * 0.125); g.moveTo(x0, y0_ + h * 0.875); g.lineTo(x0 + w, y0_ + h * 0.875);
      g.moveTo(x0 + w * 0.23, y0_ + h * 0.125); g.lineTo(x0 + w * 0.23, y0_ + h * 0.875); g.moveTo(x0 + w * 0.77, y0_ + h * 0.125); g.lineTo(x0 + w * 0.77, y0_ + h * 0.875);
      g.moveTo(x0 + w * 0.23, y0_ + h / 2); g.lineTo(x0 + w * 0.77, y0_ + h / 2);
      g.moveTo(x0, y0_ + h / 2); g.lineTo(x0 + 12, y0_ + h / 2); g.moveTo(x0 + w, y0_ + h / 2); g.lineTo(x0 + w - 12, y0_ + h / 2);
      g.stroke();
    }), roughness: 0.85 });
    k.box(F("#ffffff"), cw + 0.02, 0.006, cd + 0.02, 0, y0, cz);
    k.ebene(platz, cw, cd, 0, y0 + 0.0065, cz, 0, -PI / 2);
    // Netz (Gitter-Textur) mit weißem Band und Pfosten
    const netz = mat("tennisNetz", { map: texAus("tennisNetz", 256, 64, (g, W, Hh) => {
      g.clearRect(0, 0, W, Hh); g.fillStyle = "rgba(255,255,255,.95)";
      for (let x = 0; x < W; x += 8) g.fillRect(x, 0, 2, Hh);
      for (let y = 10; y < Hh; y += 8) g.fillRect(0, y, W, 2);
      g.fillRect(0, 0, W, 10);
    }), roughness: 0.8, alphaTest: 0.4, side: T3.DoubleSide });
    const nh = 0.055, nb = cd - 0.02;
    k.ebene(netz, nb, nh, 0, y0 + 0.0065 + nh / 2, cz, PI / 2);
    for (const s of [-1, 1]) { k.zyl(MM.weiss(), 0.008, nh + 0.012, 0, y0, cz + s * (nb / 2 + 0.006), 8); k.kugel(MM.goldHell(), 0.009, 0, y0 + nh + 0.014, cz + s * (nb / 2 + 0.006), 1, 1, 8); }
    // Bälle auf dem Platz
    [[0.22, 0.2], [0.3, -0.05], [-0.15, 0.25], [0.12, -0.08], [-0.28, -0.04]].slice(0, D ? 5 : 2).forEach(([x, z]) => k.kugel(F(ball), 0.009, x, y0 + 0.016, z, 1, 1, 8));
    // Ballmaschine hinten links, zielt übers Netz
    {
      const mx_ = -0.36, mz = cz - 0.08;
      k.box(F("#ff7fb0"), 0.07, 0.05, 0.06, mx_, y0 + 0.014, mz);
      k.box(MM.weiss(), 0.072, 0.008, 0.062, mx_, y0 + 0.064, mz);
      for (const o of [-1, 1]) k.geo(F("#ffffff"), k.G.zyl(10), mx(mx_ - 0.02, y0 + 0.014, mz + o * 0.031, 0.014, 0.006, 0.014, PI / 2));
      k.konus(mat("tennisTrichter", { color: "#bff6ff", roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45, depthWrite: false }), 0.022, 1.7, 0.05, mx_, y0 + 0.072, mz, 12);
      const nbB = D ? 6 : 3;
      for (let i = 0; i < nbB; i++) { const a = i * 2.1; k.kugel(F(ball), 0.01, mx_ + Math.cos(a) * 0.014 * (i % 2 + 0.3), y0 + 0.09 + Math.floor(i / 3) * 0.014, mz + Math.sin(a) * 0.014 * (i % 2 + 0.3), 1, 1, 8); }
      rohr(k, MM.tuerkis(), mx_ + 0.02, y0 + 0.045, mz, mx_ + 0.09, y0 + 0.07, mz, 0.011, D ? 10 : 6);
      k.kugel(F(ball), 0.009, mx_ + 0.2, y0 + 0.13, mz + 0.02, 1, 1, 8);   // fliegender Ball
      if (D >= 1) k.kugel(F(ball), 0.009, mx_ + 0.31, y0 + 0.15, mz + 0.03, 1, 1, 8);
    }
    // Schiedsrichter-Stuhl vorne am Netz
    {
      const sx = 0, sz = cz + cd / 2 + 0.06;
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(MM.weiss(), 0.008, 0.13, 0.008, sx + a * 0.022, y0, sz + b * 0.018);
      k.box(F("#4fe0d8"), 0.056, 0.01, 0.046, sx, y0 + 0.13, sz);
      k.box(F("#4fe0d8"), 0.056, 0.045, 0.008, sx, y0 + 0.14, sz + 0.02);
      if (D >= 1) for (let i = 0; i < 3; i++) k.box(MM.weiss(), 0.05, 0.005, 0.006, sx, y0 + 0.03 + i * 0.035, sz - 0.019);
      sonnenschirmH(k, sx, sz, y0 + 0.14, 0.12, "#ffd84a", 0.06);
    }
    // Bank und Zaun (weiße Pfosten, türkise Latte) an der linken Seite
    k.box(MM.weiss(), 0.16, 0.008, 0.04, 0.24, y0 + 0.03, cz + cd / 2 + 0.06);
    for (const o of [-1, 1]) k.box(MM.weiss(), 0.008, 0.03, 0.03, 0.24 + o * 0.07, y0, cz + cd / 2 + 0.06);
    if (D >= 1) { k.box(F("#ff9ec4"), 0.05, 0.03, 0.025, 0.2, y0 + 0.038, cz + cd / 2 + 0.06); k.kugel(F(ball), 0.008, 0.27, y0 + 0.046, cz + cd / 2 + 0.06, 1, 1, 6); }
    const fy = 0.13, fn = D ? 7 : 4;
    for (let i = 0; i < fn; i++) { const t = i / (fn - 1); k.zyl(MM.weiss(), 0.006, fy, -0.45, y0, -0.45 + t * 0.9, 6); }
    k.box(F("#4fe0d8"), 0.008, 0.012, 0.9, -0.45, y0 + fy - 0.012, 0);
    if (D >= 1) k.box(F("#c8f5ec"), 0.004, fy - 0.03, 0.9, -0.45, y0 + 0.01, 0);
    // Tribüne hinten (ab Stufe 2), mit Sonnendach ab Stufe 4
    if (lvl >= 2) {
      const tz = -0.33, stufen = lvl >= 3 ? 3 : 2, farben = ["#ff7fb0", "#4fe0d8", "#ffd84a", "#b48cff", "#7fd6ff"];
      for (let i = 0; i < stufen; i++) {
        const zz = tz + 0.05 - i * 0.045, hh = 0.03 + i * 0.03;
        k.box(MM.weiss(), 0.66, hh, 0.045, 0.02, y0, zz);
        if (D >= 1) for (let j = 0; j < 9; j++) k.box(F(farben[(i + j) % farben.length]), 0.05, 0.014, 0.03, -0.27 + j * 0.073, y0 + hh, zz);
      }
      if (D >= 1) for (let j = 0; j < 4; j++) { const x = -0.22 + j * 0.15, i = j % stufen, zz = tz + 0.05 - i * 0.045, hh = 0.03 + i * 0.03; k.kugel(F(farben[j + 1]), 0.014, x, y0 + hh + 0.03, zz, 1.2); k.kugel(F("#ffd9b8"), 0.011, x, y0 + hh + 0.058, zz); }
      if (lvl >= 4) {
        const yd = y0 + 0.24;
        for (const x of [-0.3, 0.34]) k.zyl(MM.goldHell(), 0.007, yd - y0, x, y0, tz - 0.08, 6);
        k.box(F("#ffffff"), 0.72, 0.012, 0.2, 0.02, yd, tz - 0.01, 0, -0.18);
        for (let j = 0; j < 8; j++) k.halb(F(j % 2 ? "#ffffff" : "#4fe0d8"), 0.045, -0.3 + j * 0.091, yd - 0.004, tz + 0.09, 0.6, 8);
      }
    }
    // Flutlicht (ab Stufe 3)
    if (lvl >= 3) for (const [x, z] of [[0.44, -0.2], [-0.44, 0.42]]) {
      const ry = Math.atan2(-x, cz - z);
      k.zyl(MM.weiss(), 0.009, 0.42, x, y0, z, 6);
      k.box(MM.gold(), 0.08, 0.05, 0.022, x, y0 + 0.42, z, ry);
      k.box(MM.licht(), 0.07, 0.04, 0.006, x + Math.sin(ry) * 0.012, y0 + 0.425, z + Math.cos(ry) * 0.012, ry);
    }
    // Anzeigetafel (ab Stufe 4) bzw. Namensschild
    { const gross = lvl >= 4, sb = gross ? 0.22 : 0.2, sy0 = y0 + (gross ? 0.16 : 0.08);
      for (const o of [-1, 1]) k.box(MM.weiss(), 0.01, sy0 - y0, 0.01, (gross ? 0.33 : 0.3) + o * sb * 0.4, y0, -0.44);
      k.schild(gross ? "Leon 6:4" : "Tennis", "#16b5b0", gross ? 0.33 : 0.3, sy0, -0.44, sb, 0, { verh: gross ? 0.3 : 0.28 }); }
    // Goldener Pokal (Stufe 5)
    if (lvl >= 5) {
      const px = 0.4, pz = 0.4;
      k.box(MM.weiss(), 0.07, 0.04, 0.07, px, y0, pz);
      k.zyl(MM.gold(), 0.012, 0.04, px, y0 + 0.04, pz, 8);
      k.konus(MM.gold(), 0.02, 2.2, 0.07, px, y0 + 0.075, pz, 14);
      for (const o of [-1, 1]) k.torus(MM.gold(), 0.016, 0.004, px + o * 0.04, y0 + 0.12, pz - o * 0.04, 0, PI / 4, 0, 10);
      krone(k, y0 + 0.18, 0.7);
    } else if (D >= 1) k.kuebel(0.4, 0.42, y0);
  }

  // =====================================================================
  // Waffel-Hütte: Pastell-Kiosk, Riesen-Waffel mit Puderzucker, Erdbeeren und Sahne auf dem Dach
  // =====================================================================
  function waffelhuette(k, def, lvl) {
    const D = k.D, y0 = 0.04, w = 0.46, d = 0.38, x0 = -0.08, z0 = -0.1, H = 0.2 + 0.025 * (lvl - 1);
    const mint = "#c8f5e6", rosa = "#ffd1e6", pink = "#ff7fb0", gelb = "#ffd84a", erdbeer = "#ff3b5c";
    sockel(k, "#fff6fb");
    for (let i = 0; i < 6; i++) k.box(F(i % 2 ? "#ffffff" : rosa), 0.1, 0.006, 0.1, 0.36 - (i % 3) * 0.1, y0, 0.25 + Math.floor(i / 3) * 0.1);   // Kachel-Terrasse
    // Hütte
    k.box(F(mint), w, H, d, x0, y0, z0);
    k.box(F(pink), w + 0.02, 0.035, d + 0.02, x0, y0, z0);
    for (const [sx, sz] of [[-1, 1], [1, 1], [1, -1]]) k.box(MM.weiss(), 0.026, H, 0.026, x0 + sx * w / 2, y0, z0 + sz * d / 2);
    const zv = z0 + d / 2, xr = x0 + w / 2;
    // Verkaufsfenster vorne mit Theke, innen das Waffeleisen
    k.box(F("#fff6c9"), w * 0.7, H * 0.44, 0.006, x0, y0 + H * 0.38, zv - 0.03);
    k.box(F("#ffe58a"), 0.08, 0.02, 0.05, x0 - 0.05, y0 + H * 0.38, zv - 0.06);
    k.box(F("#ffffff"), 0.08, 0.008, 0.05, x0 - 0.05, y0 + H * 0.38 + 0.03, zv - 0.06, 0, -0.5);
    k.box(F(gelb), w * 0.8, 0.02, 0.07, x0, y0 + H * 0.36, zv + 0.03);
    for (const o of [-1, 1]) k.box(F(mint), w * 0.15, H * 0.46, 0.02, x0 + o * w * 0.425, y0 + H * 0.36, zv - 0.01);
    if (D >= 1) { k.zylE(F("#ffcf5a"), 0.026, 0.026, 0.008, x0 + 0.08, y0 + H * 0.36 + 0.02, zv + 0.03, 12); k.zylE(F("#ffffff"), 0.02, 0.02, 0.004, x0 + 0.08, y0 + H * 0.36 + 0.028, zv + 0.03, 12); k.kugel(F(erdbeer), 0.008, x0 + 0.08, y0 + H * 0.36 + 0.036, zv + 0.03, 1, 1, 6); }
    // Seitenfenster mit Waffel-Auslage
    k.box(MM.fenster(), 0.01, H * 0.4, d * 0.55, xr + 0.002, y0 + H * 0.4, z0);
    k.box(F(gelb), 0.05, 0.012, d * 0.6, xr + 0.025, y0 + H * 0.36, z0);
    if (D >= 1) for (let i = 0; i < 3; i++) k.zylE(F("#ffcf5a"), 0.02, 0.02, 0.006, xr + 0.03, y0 + H * 0.36 + 0.012, z0 - 0.07 + i * 0.07, 10);
    // Markise: rosa-weiße Streifen (schräg)
    const n = 7, sb = w / n;
    for (let i = 0; i < n; i++) k.box(FG(i % 2 ? "#ffffff" : pink), sb, 0.012, 0.15, x0 - w / 2 + sb / 2 + i * sb, y0 + H - 0.03, zv + 0.065, 0, 0.35);
    if (D >= 1) for (let i = 0; i < n; i++) k.kugel(F(i % 2 ? pink : "#ffffff"), 0.012, x0 - w / 2 + sb / 2 + i * sb, y0 + H - 0.075, zv + 0.135, 1, 1, 6);
    // Dach mit Zuckerguss-Rand
    const yd = y0 + H;
    k.box(F(rosa), w + 0.05, 0.025, d + 0.05, x0, yd, z0);
    const nz = [6, 10, 14][D];
    for (let i = 0; i < nz; i++) { const t = (i + 0.5) / nz; k.kugel(MM.weiss(), 0.016, x0 - w / 2 - 0.02 + t * (w + 0.04), yd + 0.003, zv + 0.026, 1.1, 0.6, 8); k.kugel(MM.weiss(), 0.016, xr + 0.026, yd + 0.003, z0 - d / 2 - 0.02 + t * (d + 0.04), 1.1, 0.6, 8); }
    // Sahne-Schild "Waffeln" vorne auf dem Dach: Sahnewolke + Erdbeere obendrauf
    const sx = x0 + 0.1, sz = zv + 0.02;
    k.schild("Waffeln", pink, sx, yd + 0.02, sz, 0.2, 0, { verh: 0.3 });
    if (D >= 1) { for (let i = 0; i < 5; i++) k.kugel(MM.weiss(), 0.022 - Math.abs(i - 2) * 0.003, sx - 0.08 + i * 0.04, yd + 0.095 + (i === 2 ? 0.008 : 0), sz - 0.005, 0.8, 0.7, 8); k.kugel(F(erdbeer), 0.016, sx, yd + 0.125, sz, 1.15, 1, 8); k.kegel(F("#5fd36b"), 0.01, 0.012, sx, yd + 0.138, sz, 5); }
    // Riesen-Waffel (rund, steht schräg auf dem Dach, wächst mit der Stufe)
    const s = 0.85 + 0.07 * lvl, r = 0.15 * s, th = 0.035 * s, ry = PI / 4, rx = PI / 2 - 0.28;
    const wx = x0 - 0.06, wz = z0 - 0.06, wy = yd + 0.035 + r * 0.98;
    const waffel = mat("waffel", { map: texAus("waffelGitter", 256, 256, (g, W, Hh) => {
      g.fillStyle = "#ffcf5a"; g.fillRect(0, 0, W, Hh);
      const n = 8, c = W / n;
      g.fillStyle = "#f7b93e"; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) g.fillRect(i * c + 5, j * c + 5, c - 10, c - 10);
      g.fillStyle = "#ffe08a"; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) g.fillRect(i * c + 5, j * c + 5, c - 10, 4);
      g.fillStyle = "rgba(255,255,255,.92)"; for (let i = 0; i < 160; i++) { const x = (i * 73.3) % W, y = (i * 41.7 + (i % 7) * 13) % Hh; g.beginPath(); g.arc(x, y, 1.5 + (i % 3), 0, TAU); g.fill(); }
    }), roughness: 0.6 });
    for (const o of [-1, 1]) k.box(MM.goldHell(), 0.012, r * 0.6, 0.012, wx + Math.cos(ry) * o * r * 0.5, yd + 0.025, wz - Math.sin(ry) * o * r * 0.5, ry);
    k.box(MM.goldHell(), r * 1.4, 0.012, 0.05, wx, yd + 0.025, wz, ry);
    k.geo(waffel, k.G.zyl(D ? 26 : 14), mx(wx, wy, wz, r, th, r, rx, ry, 0));
    {
      const L = rahmenP(wx, wy, wz, rx, ry), f = th + 0.004, vorn = L(0, th, 0);
      k.torus(F("#ffe08a"), r, 0.008 * s, vorn.x, vorn.y, vorn.z, -0.28, ry, 0, D ? 26 : 14);
      // Sahnehaube in der Mitte (wird mit der Stufe höher)
      const nS = Math.min(4, 1 + Math.ceil(lvl / 2));
      for (let i = 0; i < nS; i++) teilIn(k, L, MM.weiss(), k.G.kugel(D ? 12 : 8), 0, f + 0.012 + i * 0.016 * s, 0, (0.05 - i * 0.011) * s, 0.026 * s, (0.05 - i * 0.011) * s, rx, ry);
      // Erdbeeren rundherum (rot mit grünem Blatt)
      const nE = D ? 3 + Math.min(4, lvl) : 3;
      for (let i = 0; i < nE; i++) {
        const a = i / nE * TAU + 0.4, u = Math.cos(a) * r * 0.66, v = Math.sin(a) * r * 0.66;
        teilIn(k, L, FG(erdbeer), k.G.kugel(8), u, f + 0.008, v, 0.022 * s, 0.014 * s, 0.028 * s, rx, ry);
        if (D >= 1) teilIn(k, L, F("#5fd36b"), k.G.kegel(5), u, f + 0.012, v - 0.028 * s, 0.01 * s, 0.006, 0.01 * s, rx, ry);
      }
      if (D >= 2) for (let i = 0; i < 12; i++) { const a = i * 2.4, rr = r * (0.3 + (i % 4) * 0.15); teilIn(k, L, MM.weiss(), k.G.kugel(6), Math.cos(a) * rr, f, Math.sin(a) * rr, 0.004, 0.003, 0.004, rx, ry); }
      const top = L(0, th * 0.5, -r); k.funkel.push([top.x, top.y + 0.04, top.z]);
      if (lvl >= 5) krone(k, top.y + 0.01, 0.75);
    }
    // Tische mit Sonnenschirmen (mehr mit der Stufe)
    const tische = [[0.3, 0.32], [0.33, 0.05], [0.08, 0.38], [-0.36, 0.34]].slice(0, D ? Math.min(4, 1 + Math.floor(lvl / 2) + (lvl >= 5 ? 1 : 0)) : 1);
    tische.forEach(([tx, tz], i) => {
      k.zyl(MM.weiss(), 0.04, 0.005, tx, 0.1, tz, 10); k.zyl(MM.weiss(), 0.005, 0.06, tx, 0.04, tz, 6);
      sonnenschirm(k, tx, tz, 0.2, [pink, "#4fe0d8", gelb, "#b48cff"][i]);
      if (D >= 1) { for (const o of [-1, 1]) k.zyl(F(i % 2 ? rosa : mint), 0.016, 0.04, tx + o * 0.06, 0.04, tz, 8); k.zylE(F("#ffcf5a"), 0.016, 0.016, 0.005, tx + 0.012, 0.105, tz, 10); }
    });
    // Lichterkette an der Markise (ab Stufe 3)
    if (lvl >= 3) lichterkette(k, [6, 9, 12][D], [x0 - w / 2, yd - 0.01, zv + 0.15], [x0 + w / 2, yd - 0.01, zv + 0.15], 0.03);
    // Riesen-Erdbeere auf dem Dach (ab Stufe 4)
    if (lvl >= 4) { const ex = x0 + w / 2 - 0.06, ez = z0 - d / 2 + 0.07; k.kugel(FG(erdbeer), 0.05, ex, yd + 0.075, ez, 1.2); k.kegel(F("#5fd36b"), 0.035, 0.03, ex, yd + 0.13, ez, 6); if (D >= 1) for (let i = 0; i < 8; i++) { const a = i * 2.4, yy = yd + 0.04 + (i % 4) * 0.022; k.kugel(F("#fff3a0"), 0.004, ex + Math.cos(a) * 0.05, yy, ez + Math.sin(a) * 0.05, 1, 1, 6); } }
    if (D >= 1) k.kuebel(-0.38, 0.12, y0, "#ffd1e6", "#5fd36b");
    if (lvl >= 2) k.palme(-0.4, -0.4, 0.36, y0);
  }

  // =====================================================================
  // Jugendstilbad: runde Badehalle mit Bogenfenstern, goldenem Schmuck und türkiser Glaskuppel,
  // darunter das glitzernde Becken. Ab Stufe 2 Ecktürmchen, ab 3 Laterne, ab 4 Seitenflügel, Stufe 5 Krone
  // =====================================================================
  function jugendstilbad(k, def, lvl) {
    const D = k.D, y0 = 0.04, cx = -0.04, cz = -0.04, R = 0.3, Hw = 0.14 + 0.02 * (lvl - 1), mint = "#c8f5ec", nS = [16, 28, 40][D];
    const wand = mat("badWand", { color: "#fff4dc", roughness: 0.65, side: T3.DoubleSide });
    const kuppelGlas = mat("badKuppel", { color: "#4fe0d8", roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.2, depthWrite: false, emissive: "#bff6ff", emissiveIntensity: 0.04, nacht: 0.6, nachtBasis: 0.04, envMapIntensity: 0.6 });
    sockel(k, "#f4fbf8");
    k.box(F("#ffffff"), 0.12, 0.006, 0.34, 0.3, y0, 0.3, PI / 4);   // Weg zum Eingang
    // Boden innen, Becken mit Wasser und Mosaikrand
    k.zyl(F("#9ff0e6"), R - 0.004, 0.006, cx, y0, cz, nS);
    k.zyl(mat("badWasser", { color: "#12c2d4", roughness: 0.06, metalness: 0.1, emissive: "#46e3ea", emissiveIntensity: 0.12 }), R * 0.72, 0.03, cx, y0, cz, nS);
    k.torus(MM.weiss(), R * 0.72, 0.012, cx, y0 + 0.03, cz, PI / 2, 0, 0, nS);
    if (D >= 1) k.torus(MM.tuerkis(), R * 0.86, 0.008, cx, y0 + 0.006, cz, PI / 2, 0, 0, nS);
    // Brunnen in der Mitte und Schwimmringe
    k.zyl(MM.gold(), 0.03, 0.02, cx, y0 + 0.026, cz, 12); k.kegel(MM.gold(), 0.012, 0.05, cx, y0 + 0.044, cz, 8); k.kugel(MM.flach(), 0.016, cx, y0 + 0.1, cz);
    if (D >= 1) { k.torus(F("#ff7fb0"), 0.03, 0.01, cx + 0.12, y0 + 0.034, cz + 0.06, PI / 2, 0, 0, 12); k.torus(F("#ffd84a"), 0.026, 0.009, cx - 0.08, y0 + 0.034, cz + 0.12, PI / 2, 0, 0, 12); }
    if (D >= 2) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.zyl(F("#ffffff"), 0.016, 0.004, cx + Math.cos(a) * R * 0.8, y0 + 0.006, cz + Math.sin(a) * R * 0.8, 8); }
    // Runde Wand (doppelseitig, damit man durch die Kuppel hineinsieht)
    sektor(k, F("#ffffff"), R + 0.012, 0.035, cx, y0, cz, 0, TAU, true, nS);
    // hintere Hälfte massiv, vordere Hälfte große Bogenfenster aus Glas (man sieht das Becken)
    sektor(k, wand, R, Hw, cx, y0, cz, PI * 0.75, PI, true, nS);
    const glasWand = mat("badFenster", { color: "#bff6ff", roughness: 0.05, metalness: 0.2, envMapIntensity: 0.5, transparent: true, opacity: 0.16, depthWrite: false, emissive: "#ffe6a8", emissiveIntensity: 0, nacht: 0.5 });
    sektor(k, glasWand, R - 0.002, Hw - 0.08, cx, y0 + 0.035, cz, -PI / 4, PI, true, nS);
    sektor(k, F(mint), R + 0.005, 0.032, cx, y0 + Hw - 0.045, cz, 0, TAU, true, nS);
    k.torus(MM.gold(), R + 0.01, 0.011, cx, y0 + Hw, cz, PI / 2, 0, 0, nS);
    k.torus(MM.goldHell(), R + 0.008, 0.005, cx, y0 + Hw - 0.05, cz, PI / 2, 0, 0, nS);
    const nf = 8, dA = PI / nf, ra = R * Math.sin(dA / 2) * 0.92, yA = y0 + Hw - 0.045 - ra;
    for (let i = 0; i <= nf; i++) { const a = -PI / 4 + i * dA; k.box(MM.creme(), 0.022, Hw - 0.035, 0.024, cx + Math.sin(a) * R, y0 + 0.035, cz + Math.cos(a) * R, a); if (D >= 1) k.kugel(MM.gold(), 0.009, cx + Math.sin(a) * (R + 0.012), y0 + Hw - 0.058, cz + Math.cos(a) * (R + 0.012), 1, 1, 8); }
    for (let i = 0; i < nf; i++) {
      const a = -PI / 4 + (i + 0.5) * dA, rr = R * Math.cos(dA / 2) + 0.004, x = cx + Math.sin(a) * rr, z = cz + Math.cos(a) * rr;
      k.geo(MM.gold(), k.G.bogen(D ? 14 : 8, 0.12, PI), mx(x, yA, z, ra, ra, ra, 0, a));
      if (D >= 1) { k.box(MM.goldHell(), 0.006, yA - y0 - 0.035, 0.006, x, y0 + 0.035, z, a); k.box(MM.goldHell(), ra * 1.8, 0.005, 0.006, x, y0 + 0.035 + (yA - y0 - 0.035) * 0.5, z, a); }
    }
    // kleine Bogenfenster in der hinteren Wand (seitlich sichtbar)
    for (const a of [PI * 0.75 + 0.3, PI * 1.75 - 0.3]) bogenFenster(k, MM.fenster(), cx + Math.sin(a) * R, y0 + 0.045, cz + Math.cos(a) * R, 0.055, Hw * 0.42, a, MM.gold());
    // Türkise Glaskuppel mit goldenen Rippen
    const yK = y0 + Hw + 0.004, sy = 0.85 + 0.07 * lvl;
    k.halb(kuppelGlas, R + 0.01, cx, yK, cz, sy, D ? 28 : 16);
    const nr = [3, 6, 8][D];
    for (let i = 0; i < nr; i++) k.geo(MM.gold(), k.G.bogen(D ? 24 : 14, 0.018, PI), mx(cx, yK, cz, R + 0.012, (R + 0.012) * sy, R + 0.012, 0, i / nr * PI, 0));
    if (D >= 1) k.torus(MM.goldHell(), (R + 0.012) * 0.87, 0.005, cx, yK + (R + 0.01) * sy * 0.5, cz, PI / 2, 0, 0, nS);
    const yt = yK + (R + 0.01) * sy;
    let ySpitze;
    if (lvl >= 3) { k.zyl(MM.weiss(), 0.035, 0.04, cx, yt - 0.012, cz, 12); k.halb(MM.tuerkisHell(), 0.04, cx, yt + 0.028, cz, 1.1, 12); k.zyl(MM.gold(), 0.005, 0.05, cx, yt + 0.06, cz, 6); k.kugel(MM.gold(), 0.016, cx, yt + 0.115, cz); ySpitze = yt + 0.14; }
    else { k.zyl(MM.gold(), 0.006, 0.05, cx, yt - 0.01, cz, 6); k.kugel(MM.gold(), 0.016, cx, yt + 0.05, cz); ySpitze = yt + 0.07; }
    k.funkel.push([cx, ySpitze, cz]);
    // Eingangsportal (zur Kamera) mit Goldbogen, Säulen, Treppe und Namensschild
    {
      const a = PI / 4, s = Math.sin(a), c = Math.cos(a), ph = Hw + 0.04, pr = R + 0.03, px = cx + s * pr, pz = cz + c * pr, fr = pr + 0.05;
      k.box(MM.creme(), 0.18, ph, 0.1, px, y0, pz, a);
      k.box(MM.gold(), 0.19, 0.012, 0.11, px, y0 + ph, pz, a);
      k.geo(F(mint), k.G.zyl(D ? 16 : 10), mx(px, y0 + ph + 0.012, pz, 0.06, 0.06, 0.06, PI / 2, a));
      k.geo(MM.gold(), k.G.bogen(D ? 16 : 10, 0.1, PI), mx(cx + s * (pr + 0.03), y0 + ph + 0.012, cz + c * (pr + 0.03), 0.062, 0.062, 0.062, 0, a));
      bogenFenster(k, MM.fenster(), cx + s * fr, y0 + 0.012, cz + c * fr, 0.06, 0.055, a, MM.gold());
      for (const o of [-1, 1]) { const qx = cx + s * fr + c * o * 0.078, qz = cz + c * fr - s * o * 0.078; k.zyl(MM.weiss(), 0.012, ph - 0.01, qx, y0, qz, 10); k.kugel(MM.gold(), 0.014, qx, y0 + ph, qz, 1, 1, 8); }
      for (let i = 0; i < 2; i++) k.box(MM.weiss(), 0.17 - i * 0.03, 0.012, 0.035, cx + s * (fr + 0.035 - i * 0.02), y0 + i * 0.012, cz + c * (fr + 0.035 - i * 0.02), a);
      k.schild("Jugendstilbad", "#16b5b0", cx + s * (fr + 0.004), y0 + 0.105, cz + c * (fr + 0.004), 0.27, a, { verh: 0.2, pw: 640, ph: 128 });
    }
    // Ecktürmchen mit Mini-Kuppeln (ab Stufe 2)
    const tuerme = [[-0.36, 0.33], [0.33, -0.36]];
    if (lvl >= 2) tuerme.forEach(([x, z]) => {
      const th = Hw + 0.07;
      k.zyl(MM.creme(), 0.065, th, x, y0, z, D ? 16 : 10);
      k.torus(MM.gold(), 0.067, 0.007, x, y0 + th, z, PI / 2, 0, 0, D ? 16 : 10);
      bogenFenster(k, MM.fenster(), x + Math.sin(PI / 4) * 0.064, y0 + th * 0.45, z + Math.cos(PI / 4) * 0.064, 0.03, th * 0.25, PI / 4, MM.gold());
      k.halb(FG("#4fe0d8"), 0.068, x, y0 + th, z, 1.3, D ? 14 : 10);
      k.zyl(MM.gold(), 0.004, 0.05, x, y0 + th + 0.08, z, 6); k.kugel(MM.gold(), 0.012, x, y0 + th + 0.135, z, 1, 1, 8);
    });
    // Seitenflügel zu den Türmchen (ab Stufe 4)
    if (lvl >= 4) tuerme.forEach(([x, z]) => {
      const mx_ = (x + cx) / 2, mz = (z + cz) / 2, L = Math.hypot(x - cx, z - cz) - 0.06, ang = Math.atan2(x - cx, z - cz), hh = Hw * 0.72;
      k.box(MM.creme(), 0.11, hh, L, mx_, y0, mz, ang);
      k.box(MM.gold(), 0.12, 0.01, L, mx_, y0 + hh, mz, ang);
      k.box(F(mint), 0.112, 0.02, L, mx_, y0 + hh - 0.035, mz, ang);
    });
    // Lichterkette am Goldrand (ab Stufe 4)
    if (lvl >= 4 && D >= 1) { const n = D === 2 ? 22 : 14; for (let i = 0; i < n; i++) { const a = PI / 4 - 1.6 + (i + 0.5) / n * 3.2; k.kugel(MM.birne(), 0.007, cx + Math.sin(a) * (R + 0.022), y0 + Hw + 0.004, cz + Math.cos(a) * (R + 0.022), 1, 1, 6); } }
    // Garten
    if (D >= 1) { k.kuebel(0.38, 0.16, y0, "#ffffff", "#5fd36b"); k.kuebel(0.16, 0.38, y0, "#ffffff", "#5fd36b"); }
    if (lvl >= 3 && D >= 1) k.kuebel(0.42, 0.42, y0, "#ff9ec4", "#7be08a");
    k.palme(-0.41, -0.41, 0.4, y0);
    if (lvl >= 5) krone(k, ySpitze + 0.01, 0.85);
  }

  // =====================================================================
  // Restaurant Bonami: freundliches Restaurant mit Terrasse, Sonnenschirmen, Lichterketten
  // und einem großen Teller-Schild mit Messer und Gabel auf dem Dach
  // =====================================================================
  function restaurantBonamia(k, def, lvl) {
    const D = k.D, y0 = 0.04, w = 0.5, d = 0.42, x0 = -0.18, z0 = -0.2, H = 0.2 + 0.03 * (lvl - 1);
    const pfirsich = "#ffe6d6", koralle = "#ff8f7a", tuerkis = "#16b5b0";
    sockel(k, "#fff6ec");
    // Terrassenboden (helle Kacheln) vor und neben dem Haus
    k.box(F("#fff1dc"), 0.86, 0.008, 0.44, 0.0, y0, 0.24);
    k.box(F("#fff1dc"), 0.36, 0.008, 0.46, 0.25, y0, -0.2);
    if (D >= 1) for (let i = 0; i < 8; i++) k.box(F("#ffe3c4"), 0.006, 0.0085, 0.42, -0.4 + i * 0.12, y0, 0.24);
    // Haus
    k.box(F(pfirsich), w, H, d, x0, y0, z0);
    k.box(F(koralle), w + 0.016, 0.03, d + 0.016, x0, y0, z0);
    const zv = z0 + d / 2, xr = x0 + w / 2;
    k.box(MM.weiss(), w + 0.03, 0.022, d + 0.03, x0, y0 + H, z0);
    k.box(F(koralle), w + 0.034, 0.014, d + 0.034, x0, y0 + H + 0.022, z0);
    // Fenster mit Blumenkästen, Tür
    const fen = [[x0 - 0.15, zv, 0], [x0 + 0.15, zv, 0], [xr, z0 - 0.08, PI / 2], [xr, z0 + 0.1, PI / 2]];
    fen.forEach(([x, z, ry]) => {
      bogenFenster(k, MM.fenster(), x, y0 + 0.06, z, 0.07, H * 0.38, ry, MM.weiss());
      const s = Math.sin(ry), c = Math.cos(ry);
      k.box(F(tuerkis), 0.08, 0.018, 0.022, x + s * 0.012, y0 + 0.045, z + c * 0.012, ry);
      if (D >= 1) for (let i = 0; i < 4; i++) k.kugel(F(["#ff7fb0", "#ffd84a", "#ffffff", "#ff9ec4"][i]), 0.008, x + s * 0.014 + c * (-0.03 + i * 0.02), y0 + 0.068, z + c * 0.014 - s * (-0.03 + i * 0.02), 1, 1, 6);
    });
    k.box(F(tuerkis), 0.075, 0.13, 0.01, x0, y0, zv + 0.004);
    k.box(MM.fenster(), 0.05, 0.06, 0.006, x0, y0 + 0.06, zv + 0.01);
    k.kugel(MM.gold(), 0.006, x0 + 0.025, y0 + 0.06, zv + 0.012, 1, 1, 6);
    // Markise über Tür und Fenstern (türkis-weiß gestreift)
    const n = 8, sb = w / n;
    for (let i = 0; i < n; i++) k.box(FG(i % 2 ? "#ffffff" : "#4fe0d8"), sb, 0.01, 0.11, x0 - w / 2 + sb / 2 + i * sb, y0 + H * 0.72, zv + 0.05, 0, 0.4);
    if (D >= 1) for (let i = 0; i < n; i++) k.kugel(F(i % 2 ? "#4fe0d8" : "#ffffff"), 0.01, x0 - w / 2 + sb / 2 + i * sb, y0 + H * 0.72 - 0.038, zv + 0.1, 1, 1, 6);
    // Obergeschoss mit Balkon (ab Stufe 3)
    let yd = y0 + H + 0.036;
    if (lvl >= 3) {
      const w2 = w * 0.72, d2 = d * 0.7, h2 = 0.12 + 0.02 * (lvl - 3), x2 = x0 - 0.05, z2 = z0 - 0.04;
      k.box(F(pfirsich), w2, h2, d2, x2, yd, z2);
      for (const o of [-1, 1]) bogenFenster(k, MM.fenster(), x2 + o * 0.08, yd + 0.025, z2 + d2 / 2, 0.055, h2 * 0.45, 0, MM.weiss());
      bogenFenster(k, MM.fenster(), x2 + w2 / 2, yd + 0.025, z2, 0.055, h2 * 0.45, PI / 2, MM.weiss());
      k.box(MM.weiss(), w2 + 0.03, 0.02, d2 + 0.03, x2, yd + h2, z2);
      // Balkongeländer vorne
      k.box(MM.weiss(), w2 + 0.04, 0.008, 0.008, x2, yd + 0.05, zv - 0.01);
      if (D >= 1) for (let i = 0; i < 9; i++) k.box(MM.weiss(), 0.005, 0.05, 0.005, x2 - w2 / 2 - 0.015 + i * (w2 + 0.03) / 8, yd, zv - 0.01);
      yd += h2 + 0.02;
    }
    // Großes Teller-Schild mit Messer und Gabel auf dem Dach
    {
      const s = 0.9 + 0.05 * lvl, r = 0.085 * s, ry = PI / 4, rx = PI / 2 - 0.12, px = x0 - 0.02, pz = z0 - 0.02, py = yd + 0.02 + r;
      k.box(MM.goldHell(), 0.012, r + 0.02, 0.012, px, yd, pz);
      k.geo(MM.weiss(), k.G.zyl(D ? 28 : 16), mx(px, py, pz, r, 0.018, r, rx, ry, 0));
      const L = rahmenP(px, py, pz, rx, ry), vorn = L(0, 0.018, 0);
      k.torus(MM.gold(), r, 0.006, vorn.x, vorn.y, vorn.z, -0.12, ry, 0, D ? 28 : 16);
      teilIn(k, L, F("#e8fbff"), k.G.zyl(D ? 24 : 14), 0, 0.018, 0, r * 0.68, 0.003, r * 0.68, rx, ry);
      if (D >= 1) teilIn(k, L, F("#ffd1e6"), k.G.zyl(14), 0, 0.021, 0, r * 0.3, 0.002, r * 0.3, rx, ry);
      // Gabel links
      const g0 = -(r + 0.035), m = MM.goldHell();
      teilIn(k, L, m, k.G.box, g0, 0.01, 0.04 * s, 0.016, 0.01, 0.13 * s, rx, ry);
      teilIn(k, L, m, k.G.box, g0, 0.01, -0.035 * s, 0.04, 0.01, 0.018, rx, ry);
      for (let i = 0; i < 4; i++) teilIn(k, L, m, k.G.box, g0 - 0.015 + i * 0.01, 0.01, -0.07 * s, 0.005, 0.008, 0.06 * s, rx, ry);
      // Messer rechts
      const m0 = r + 0.035;
      teilIn(k, L, m, k.G.box, m0, 0.01, 0.05 * s, 0.018, 0.01, 0.11 * s, rx, ry);
      teilIn(k, L, FG("#f4fbff"), k.G.box, m0 + 0.003, 0.01, -0.05 * s, 0.024, 0.008, 0.12 * s, rx, ry);
      teilIn(k, L, FG("#f4fbff"), k.G.zyl(10), m0 + 0.003, 0.006, -0.11 * s, 0.012, 0.008, 0.012, rx, ry);
      const t = L(0, 0.02, -r - 0.04); k.funkel.push([t.x, t.y, t.z]);
      if (lvl >= 5) krone(k, t.y + 0.02, 0.75);
    }
    // Namensschild über der Markise
    k.schild("Bonami", koralle, x0 + 0.02, y0 + H * 0.78 + 0.035, zv + 0.03, 0.28, 0, { verh: 0.26 });
    // Terrasse: Tische mit Sonnenschirmen (mehr mit der Stufe)
    const tische = [[0.22, 0.3], [-0.1, 0.32], [0.27, -0.08], [0.27, -0.33], [-0.36, 0.32]].slice(0, D ? Math.min(5, 1 + lvl) : 2);
    const schirm = ["#ff7fb0", "#4fe0d8", "#ffd84a", "#b48cff", "#ff9f43"];
    tische.forEach(([tx, tz], i) => {
      k.zyl(MM.weiss(), 0.04, 0.005, tx, 0.1, tz, 12); k.zyl(MM.weiss(), 0.005, 0.06, tx, 0.04, tz, 6);
      if (D >= 1) { k.zylE(MM.weiss(), 0.014, 0.014, 0.004, tx + 0.015, 0.105, tz + 0.01, 10); k.kugel(F(i % 2 ? "#ffd84a" : "#ff8f7a"), 0.008, tx + 0.015, 0.112, tz + 0.01, 1, 1, 6); }
      for (const o of [-1, 1]) { k.zyl(F(i % 2 ? "#c8f5ec" : "#ffd1e6"), 0.016, 0.04, tx + o * 0.06, 0.04, tz, 8); if (D >= 1) k.box(F(i % 2 ? "#c8f5ec" : "#ffd1e6"), 0.006, 0.04, 0.03, tx + o * 0.076, 0.08, tz); }
      sonnenschirm(k, tx, tz, 0.2, schirm[i]);
    });
    // Lichterketten zwischen weißen Masten und dem Haus
    const hM = 0.3, masten = [[0.44, 0.44], [0.44, -0.12], [-0.44, 0.44]];
    masten.forEach(([x, z]) => { k.zyl(MM.weiss(), 0.006, hM, x, y0, z, 6); k.kugel(MM.gold(), 0.01, x, y0 + hM, z, 1, 1, 6); });
    const nL = [6, 10, 14][D], ecke = [xr, y0 + H - 0.01, zv];
    lichterkette(k, nL, [0.44, y0 + hM - 0.01, 0.44], [-0.44, y0 + hM - 0.01, 0.44], 0.05);
    lichterkette(k, nL, [0.44, y0 + hM - 0.01, 0.44], ecke, 0.04);
    if (lvl >= 2) lichterkette(k, nL, [0.44, y0 + hM - 0.01, -0.12], ecke, 0.03);
    if (lvl >= 4) lichterkette(k, nL, [0.44, y0 + hM - 0.01, 0.44], [0.44, y0 + hM - 0.01, -0.12], 0.05);
    // Pflanzkübel an der Terrasse, Palme hinten
    if (D >= 1) { k.kuebel(0.06, 0.06, y0, "#ffffff", "#5fd36b"); k.kuebel(0.44, 0.2, y0, "#ff9ec4", "#7be08a"); }
    if (lvl >= 2) k.palme(-0.42, -0.42, 0.36, y0);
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

  // =====================================================================
  // Kapitel 2 – Goldstrand-Insel: Eisdiele, Karussell, Aquarium, Wasserpark, Achterbahn, Raketen-Startplatz
  // und das Sonnen-Riesenrad (zielBauen). Hell, bunt, Türkis und Gold – kein Braun.
  // =====================================================================
  const REGENBOGEN = ["#ff5d8f", "#ff9f43", "#ffd84a", "#5fd36b", "#4fe0d8", "#7fb5ff", "#b48cff"];
  const kindKit = k => new Kit(["niedrig", "hoch", "ultra"][k.D]);
  // Röhre (Zylinder) von Punkt a nach Punkt b
  function rohr(k, m, ax, ay, az, bx, by, bz, r, seg) {
    const d = new T3.Vector3(bx - ax, by - ay, bz - az), L = d.length();
    if (L < 1e-5) return k;
    const q = new T3.Quaternion().setFromUnitVectors(new T3.Vector3(0, 1, 0), d.multiplyScalar(1 / L));
    return k.geo(m, k.G.zyl(seg || (k.D ? 8 : 6)), new T3.Matrix4().compose(new T3.Vector3(ax, ay, az), q, new T3.Vector3(r, L, r)));
  }
  // Fünfzackiger Stern (flach, steht senkrecht, Vorderseite +z)
  const sternG = () => gc("stern5", () => {
    const sh = new T3.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.42 : 1, a = PI / 2 + i * PI / 5; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const g = new T3.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 1 });
    g.translate(0, 0, -0.125); return g;
  });
  function sonnenschirm(k, x, z, h, farbe) {
    k.zyl(MM.weiss(), 0.005, h, x, 0.04, z, 6);
    k.kegel(F(farbe), 0.085, 0.035, x, 0.04 + h - 0.01, z, k.D ? 10 : 6);
    k.zyl(MM.weiss(), 0.04, 0.006, x, 0.06, z, 10);
  }

  // ---------- Regenbogen-Eisdiele: Kiosk mit Regenbogen-Markise und Riesen-Waffel auf dem Dach ----------
  function eisdiele(k, def, lvl) {
    const D = k.D, H = 0.2 + 0.025 * (lvl - 1), y0 = 0.04, w = 0.5, d = 0.4, x0 = -0.1, z0 = -0.12;
    sockel(k, "#fff0f7");
    for (let i = 0; i < 4; i++) k.box(F(i % 2 ? "#ffffff" : "#ffd1e6"), 0.1, 0.006, 0.1, 0.3 - (i % 2) * 0.1, 0.04, 0.28 + Math.floor(i / 2) * 0.1);   // Kachel-Terrasse
    k.box(MM.weiss(), w, H, d, x0, y0, z0);
    k.box(F("#ff9ec4"), w + 0.02, 0.035, d + 0.02, x0, y0, z0);
    k.box(MM.fenster(), w * 0.72, H * 0.42, 0.01, x0, y0 + H * 0.4, z0 + d / 2 + 0.002);
    k.box(F("#ffd84a"), w * 0.8, 0.02, 0.07, x0, y0 + H * 0.36, z0 + d / 2 + 0.03);
    k.box(MM.fenster(), 0.01, H * 0.42, d * 0.6, x0 + w / 2 + 0.002, y0 + H * 0.4, z0);
    // Regenbogen-Markise vorne (schräg)
    const n = 7, sb = w / n;
    for (let i = 0; i < n; i++) k.box(FG(REGENBOGEN[i]), sb, 0.012, 0.15, x0 - w / 2 + sb / 2 + i * sb, y0 + H - 0.03, z0 + d / 2 + 0.065, 0, 0.35);
    if (D >= 1) for (let i = 0; i < n; i++) k.kugel(F(REGENBOGEN[i]), 0.012, x0 - w / 2 + sb / 2 + i * sb, y0 + H - 0.075, z0 + d / 2 + 0.135, 1, 1, 6);
    // Dach mit Rand
    const yd = y0 + H;
    k.box(F("#ffd1e6"), w + 0.04, 0.025, d + 0.04, x0, yd, z0);
    k.box(MM.weiss(), w + 0.04, 0.03, 0.02, x0, yd + 0.025, z0 + d / 2 + 0.01);
    k.schild("Eis", "#ff7fb0", x0 + 0.12, yd + 0.03, z0 + d / 2 + 0.025, 0.16, 0);
    // Riesen-Waffel mit Kugeln (wächst mit der Stufe)
    const s = 0.8 + lvl * 0.1, wx = x0 - 0.08, wz = z0 - 0.04, hk = 0.22 * s, yk = yd + 0.025 + hk;
    k.kegel(F("#ffd27a"), 0.08 * s, hk, wx, yk, wz, D ? 14 : 8, PI);
    if (D >= 1) for (let i = 0; i < 3; i++) k.torus(F("#ffe7a3"), 0.075 * s * (1 - (i + 1) * 0.24), 0.006, wx, yk - hk * (i + 1) * 0.24, wz, PI / 2, 0, 0, 12);
    const sorten = ["#ff9ec4", "#8ff0c8", "#fff3a0", "#b48cff", "#7fd6ff"], nk = Math.min(5, 1 + Math.ceil(lvl / 2));
    let yy = yk + 0.04 * s;
    for (let i = 0; i < nk; i++) { const r = 0.075 * s * (1 - i * 0.08); k.kugel(F(sorten[i]), r, wx, yy, wz, 0.85); if (D >= 1) k.kugel(F(sorten[i]), r * 0.35, wx + r * 0.7, yy - r * 0.55, wz + r * 0.4, 1, 1, 8); yy += r * 1.35; }
    k.kugel(FG("#ff3b6b"), 0.022 * s, wx, yy - 0.01, wz);
    k.zyl(F("#5fd36b"), 0.003, 0.03, wx + 0.005, yy + 0.008, wz, 4);
    if (D >= 1) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.box(F(REGENBOGEN[i % 7]), 0.012, 0.004, 0.004, wx + Math.cos(a) * 0.05 * s, yy - 0.05 * s, wz + Math.sin(a) * 0.05 * s, a); }
    k.funkel.push([wx, yy + 0.03, wz]);
    // Tische mit Sonnenschirmen
    const tische = [[0.3, 0.3], [0.32, 0.05], [0.08, 0.36]].slice(0, D ? 1 + (lvl >= 3) + (lvl >= 5) : 1);
    tische.forEach(([tx, tz], i) => {
      k.zyl(MM.weiss(), 0.04, 0.005, tx, 0.1, tz, 10); k.zyl(MM.weiss(), 0.005, 0.06, tx, 0.04, tz, 6);
      sonnenschirm(k, tx, tz, 0.2, ["#ff7fb0", "#4fe0d8", "#ffd84a"][i]);
      if (D >= 1) for (const sx of [-1, 1]) k.zyl(F("#ffd1e6"), 0.016, 0.04, tx + sx * 0.06, 0.04, tz, 8);
    });
  }

  // ---------- Pferdchen-Karussell: drehendes Dach mit Pferdchen, Delfinen und einem Kamel ----------
  function karussell(k, def, lvl) {
    const D = k.D, R = 0.36 + 0.015 * lvl;
    sockel(k, "#e8fbff");
    k.zyl(MM.weiss(), R + 0.05, 0.05, 0, 0.04, 0, 28);
    k.zyl(MM.tuerkis(), R + 0.06, 0.016, 0, 0.065, 0, 28);
    k.box(F("#ffffff"), 0.14, 0.025, 0.08, 0, 0.04, R + 0.07, PI / 4 * 0);   // Stufe vorne
    const kd = kindKit(k), yP = 0.09, hS = 0.26 + 0.02 * lvl, yR = yP + hS;
    kd.zyl(F("#ff9ec4"), R, 0.02, 0, yP, 0, 28);
    kd.zyl(F("#ffffff"), R + 0.005, 0.008, 0, yP + 0.02, 0, 28);
    kd.zyl(MM.gold(), 0.035, hS, 0, yP, 0, 12);
    kd.zyl(F("#7fd6ff"), 0.1, hS * 0.55, 0, yP + hS * 0.3, 0, 12);
    if (D >= 1) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; kd.box(MM.fenster(), 0.04, hS * 0.4, 0.006, Math.cos(a) * 0.101, yP + hS * 0.35, Math.sin(a) * 0.101, -a + PI / 2); }
    // Dach: Kegel, Volant-Rand mit Bögen, goldene Spitze
    kd.zyl(F("#ffd84a"), R + 0.03, 0.045, 0, yR, 0, 28);
    kd.kegel(FG("#ff5d8f"), R + 0.05, 0.16 + 0.01 * lvl, 0, yR + 0.045, 0, D ? 20 : 10);
    const nv = [10, 16, 20][D];
    for (let i = 0; i < nv; i++) { const a = i / nv * TAU; kd.halb(F(i % 2 ? "#ffffff" : "#4fe0d8"), 0.04, Math.cos(a) * (R + 0.03), yR - 0.02, Math.sin(a) * (R + 0.03), 0.8, 8); }
    if (D >= 1) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; kd.box(F("#ffffff"), 0.015, 0.006, R * 0.95, Math.cos(a) * R * 0.47, yR + 0.045 + 0.08, Math.sin(a) * R * 0.47, -a, -0.42); }
    const ySp = yR + 0.045 + 0.16 + 0.01 * lvl;
    kd.zyl(MM.gold(), 0.006, 0.07, 0, ySp - 0.01, 0, 6); kd.kugel(MM.gold(), 0.022, 0, ySp + 0.06, 0);
    kd.box(F("#4fe0d8"), 0.06, 0.035, 0.004, 0.03, ySp + 0.02, 0);
    if (D >= 1) for (let i = 0; i < nv; i++) { const a = (i + 0.5) / nv * TAU; kd.kugel(MM.birne(), 0.008, Math.cos(a) * (R + 0.035), yR + 0.022, Math.sin(a) * (R + 0.035), 1, 1, 6); }
    // Figuren auf goldenen Stangen
    const nf = D ? Math.min(9, 4 + lvl) : 4, rf = R * 0.72;
    for (let i = 0; i < nf; i++) {
      const a = i / nf * TAU, x = Math.cos(a) * rf, z = Math.sin(a) * rf, ry = -a - PI / 2, tx = -Math.sin(a), tz = Math.cos(a);
      const y = yP + 0.1 + 0.03 * Math.sin(i * 2.1), art = i % 3;
      kd.zyl(MM.goldHell(), 0.005, hS, x, yP, z, 6);
      if (art === 0) {   // Pferdchen
        const c = ["#ffffff", "#ffd1e6", "#e6dcff"][i % 3];
        kd.ellip(F(c), 0.045, 0.024, 0.02, x, y, z, 0, ry, 0, 10);
        kd.ellip(F(c), 0.016, 0.03, 0.014, x + tx * 0.04, y + 0.03, z + tz * 0.04, 0, ry, -0.5, 8);
        kd.ellip(F(c), 0.02, 0.012, 0.011, x + tx * 0.058, y + 0.055, z + tz * 0.058, 0, ry, 0, 8);
        kd.ellip(F("#ff5d8f"), 0.012, 0.022, 0.006, x + tx * 0.03, y + 0.045, z + tz * 0.03, 0, ry, -0.3, 6);   // Mähne
        for (const s of [-1, 1]) kd.box(F(c), 0.008, 0.05, 0.008, x + tx * 0.028 * s, y - 0.035, z + tz * 0.028 * s, ry, 0, s * 0.3);
        kd.box(F("#ffd84a"), 0.03, 0.006, 0.024, x, y + 0.023, z, ry);   // Sattel
      } else if (art === 1) {   // Delfin
        kd.ellip(FG("#4fe0d8"), 0.05, 0.02, 0.02, x, y + 0.01, z, 0, ry, 0.25, 10);
        kd.kegel(FG("#4fe0d8"), 0.01, 0.03, x + tx * 0.05, y + 0.03, z + tz * 0.05, 6, 0, -PI / 2);
        kd.ellip(FG("#16b5b0"), 0.02, 0.006, 0.018, x - tx * 0.05, y - 0.005, z - tz * 0.05, 0, ry, 0, 6);
        kd.kegel(FG("#16b5b0"), 0.012, 0.022, x, y + 0.026, z, 5);
      } else {   // Kamel (goldgelb)
        kd.ellip(F("#ffd27a"), 0.045, 0.022, 0.02, x, y, z, 0, ry, 0, 10);
        kd.kugel(F("#ffe7a3"), 0.02, x + tx * 0.01, y + 0.025, z + tz * 0.01, 1, 1, 8);
        kd.ellip(F("#ffd27a"), 0.01, 0.03, 0.01, x + tx * 0.045, y + 0.03, z + tz * 0.045, 0, ry, -0.4, 6);
        kd.ellip(F("#ffd27a"), 0.016, 0.01, 0.01, x + tx * 0.06, y + 0.058, z + tz * 0.06, 0, ry, 0, 6);
        kd.box(F("#ff5d8f"), 0.026, 0.006, 0.026, x - tx * 0.012, y + 0.02, z - tz * 0.012, ry);
      }
    }
    const g = kd.bauen(); k.objekte.push(g); k.dreh.push({ obj: g, v: 0.55 });
    k.top = Math.max(k.top, ySp + 0.08);
    k.funkel.push([0, ySp + 0.08, 0]);
    // Kassenhäuschen und Fähnchen
    k.box(F("#ffffff"), 0.1, 0.12, 0.08, 0.36, 0.04, 0.36); k.dach(FG("#ffd84a"), 0.13, 0.06, 0.11, 0.36, 0.16, 0.36);
    if (D >= 1) for (const [fx, fz] of [[-0.42, 0.42], [0.42, -0.42]]) { k.zyl(MM.weiss(), 0.004, 0.3, fx, 0.04, fz, 6); k.box(F("#ff7fb0"), 0.06, 0.035, 0.003, fx + 0.03, 0.3, fz); }
  }

  // ---------- Glitzer-Aquarium: gläserne Kuppel voller Fische, Wal-Figur obendrauf ----------
  function fisch(k, x, y, z, ry, s, farbe) {
    k.ellip(FG(farbe), 0.03 * s, 0.018 * s, 0.01 * s, x, y, z, 0, ry, 0, 8);
    k.kegel(FG(farbe), 0.012 * s, 0.02 * s, x - Math.cos(ry) * 0.035 * s, y, z + Math.sin(ry) * 0.035 * s, 5, 0, PI / 2);
  }
  function aquarium(k, def, lvl) {
    const D = k.D, s = 0.85 + lvl * 0.06, R = 0.36 * s, yb = 0.12;
    sockel(k, "#e8fbff");
    k.zyl(MM.weiss(), R + 0.04, yb - 0.04, 0, 0.04, 0, 28);
    k.zyl(MM.tuerkis(), R + 0.05, 0.02, 0, yb - 0.01, 0, 28);
    k.zyl(F("#ffe2a3"), R * 0.96, 0.012, 0, yb, 0, 24);   // Sandboden innen
    k.halb(MM.flach(), R * 0.94, 0, yb + 0.01, 0, 0.9, D ? 22 : 12);
    // Fische, Korallen, Seegras
    const farben = ["#ff9f43", "#ff5d8f", "#ffd84a", "#7fb5ff", "#b48cff", "#5fd36b"], nf = [4, 8, 12][D];
    for (let i = 0; i < nf; i++) { const a = i * 2.4, r = R * (0.25 + (i % 3) * 0.2); fisch(k, Math.cos(a) * r, yb + 0.06 + (i % 4) * 0.05 * s, Math.sin(a) * r, a + PI / 2, s, farben[i % farben.length]); }
    if (D >= 1) for (let i = 0; i < 6; i++) { const a = i * 1.1 + 0.4, r = R * 0.6; k.kegel(F(i % 2 ? "#5fd36b" : "#8ff07a"), 0.012, 0.09 + (i % 3) * 0.03, Math.cos(a) * r, yb + 0.012, Math.sin(a) * r, 5); }
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + 1, r = R * 0.45; k.kugel(F(["#ff7fb0", "#ffb0d0", "#ff9f43", "#c98bff"][i]), 0.025, Math.cos(a) * r, yb + 0.02, Math.sin(a) * r, 0.8); }
    // Rochen
    k.ellip(FG("#7fd6ff"), 0.05 * s, 0.006, 0.035 * s, -R * 0.2, yb + 0.16 * s, R * 0.1, 0, 0.6, 0.15, 10);
    // Glaskuppel mit goldenen Bögen
    k.halb(MM.glas(), R, 0, yb, 0, 1, D ? 24 : 14);
    const nb = D ? 4 : 2;
    for (let i = 0; i < nb; i++) k.geo(MM.gold(), k.G.bogen(D ? 24 : 14, 0.02, PI), mx(0, yb, 0, R * 1.005, R * 1.005, R * 1.005, 0, i / nb * PI, 0));
    k.torus(MM.goldHell(), R, 0.008, 0, yb + 0.005, 0, PI / 2, 0, 0, 28);
    // Eingang vorne rechts (zur Kamera)
    const ea = PI / 4, ex = Math.sin(ea) * (R + 0.02), ez = Math.cos(ea) * (R + 0.02);
    k.box(MM.weiss(), 0.16, 0.14, 0.06, ex, 0.04, ez, ea);
    k.box(MM.fenster(), 0.08, 0.09, 0.008, ex + Math.sin(ea) * 0.031, 0.04, ez + Math.cos(ea) * 0.031, ea);
    k.geo(MM.tuerkis(), k.G.bogen(12, 0.15, PI), mx(ex + Math.sin(ea) * 0.03, 0.18, ez + Math.cos(ea) * 0.03, 0.08, 0.06, 0.08, 0, ea, 0));
    k.schild("Aquarium", "#16b5b0", ex + Math.sin(ea) * 0.035, 0.2, ez + Math.cos(ea) * 0.035, 0.26, ea);
    // Wal auf der Kuppel (ab Stufe 3), Wasserfontäne
    const yt = yb + R;
    if (lvl >= 3) {
      k.ellip(FG("#4fa8ff"), 0.1 * s, 0.05 * s, 0.055 * s, 0, yt + 0.035 * s, 0, 0, PI / 4, 0, 12);
      k.ellip(F("#ffffff"), 0.08 * s, 0.025 * s, 0.045 * s, 0.01, yt + 0.015 * s, 0.01, 0, PI / 4, 0, 10);
      k.ellip(FG("#4fa8ff"), 0.035 * s, 0.008, 0.02 * s, -Math.cos(PI / 4) * 0.11 * s, yt + 0.06 * s, Math.sin(PI / 4) * 0.11 * s, 0, PI / 4, 0.5, 8);
      for (const sx of [-1, 1]) k.kugel(F("#2b2550"), 0.008 * s, Math.cos(PI / 4) * 0.06 * s + sx * 0.03 * s * Math.sin(PI / 4), yt + 0.05 * s, -Math.sin(PI / 4) * 0.06 * s + sx * 0.03 * s * Math.cos(PI / 4), 1, 1, 6);
      k.kegel(F("#bff6ff"), 0.015, 0.09 * s, 0, yt + 0.08 * s, 0, 8);
      [0, 1, 2, 3].forEach(i => { const a = i * PI / 2; k.kugel(F("#bff6ff"), 0.012, Math.cos(a) * 0.03, yt + 0.16 * s, Math.sin(a) * 0.03, 1, 1, 6); });
      k.funkel.push([0, yt + 0.18 * s, 0]);
    } else { k.zyl(MM.gold(), 0.006, 0.06, 0, yt - 0.01, 0, 6); k.kugel(MM.gold(), 0.02, 0, yt + 0.06, 0); k.funkel.push([0, yt + 0.08, 0]); }
    // kleine zweite Kuppel hinten links (ab Stufe 4)
    if (lvl >= 4) { const bx = -0.32, bz = -0.32; k.zyl(MM.weiss(), 0.13, 0.05, bx, 0.04, bz, 16); k.halb(MM.flach(), 0.11, bx, 0.09, bz, 0.9, 12); fisch(k, bx, 0.13, bz, 0.5, 1, "#ff9f43"); k.halb(MM.glas(), 0.12, bx, 0.09, bz, 1, 14); }
    if (D >= 1) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.kugel(MM.birne(), 0.008, Math.cos(a) * (R + 0.05), yb + 0.01, Math.sin(a) * (R + 0.05), 1, 1, 6); }
  }

  // ---------- Rutschen-Wasserpark: Turm mit Spiral- und Wellenrutschen, Pool, Liegen, Palmen ----------
  function wasserpark(k, def, lvl) {
    const D = k.D, Ht = 0.26 + 0.04 * lvl, tx = -0.27, tz = -0.27;
    sockel(k, "#e8fbff");
    k.box(MM.weiss(), 0.92, 0.02, 0.92, 0, 0.04, 0);
    // Pool (geschwungen: zwei Becken)
    k.box(MM.tuerkis(), 0.56, 0.03, 0.42, 0.13, 0.05, 0.16); k.box(MM.wasser(), 0.52, 0.03, 0.38, 0.13, 0.052, 0.16);
    k.zyl(MM.tuerkis(), 0.15, 0.03, -0.2, 0.05, 0.22, 20); k.zyl(MM.wasser(), 0.13, 0.03, -0.2, 0.052, 0.22, 20);
    if (D >= 1) for (let i = 0; i < 4; i++) k.torus(F(REGENBOGEN[i * 2]), 0.03, 0.01, 0.05 + i * 0.09, 0.085, 0.12 + (i % 2) * 0.1, PI / 2, 0, 0, 10);   // Schwimmreifen
    // Rutschenturm
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.zyl(MM.gold(), 0.008, Ht, tx + sx * 0.07, 0.06, tz + sz * 0.07, 6);
    k.box(MM.tuerkis(), 0.18, 0.02, 0.18, tx, 0.06 + Ht, tz);
    for (let i = 1; i < 4; i++) k.box(MM.weiss(), 0.16, 0.006, 0.006, tx, 0.06 + Ht * i / 4, tz + 0.07);
    k.kegel(FG("#ff5d8f"), 0.14, 0.09, tx, 0.06 + Ht + 0.13, tz, D ? 12 : 6);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.zyl(MM.weiss(), 0.004, 0.11, tx + sx * 0.08, 0.06 + Ht + 0.02, tz + sz * 0.08, 4);
    k.kugel(MM.gold(), 0.018, tx, 0.06 + Ht + 0.24, tz);
    k.funkel.push([tx, 0.06 + Ht + 0.26, tz]);
    // Rutschen als Röhren-Ketten
    const yT = 0.06 + Ht + 0.02, rr = 0.025;
    const kette = (pkt, farbe) => { for (let i = 0; i < pkt.length - 1; i++) { rohr(k, FG(farbe), ...pkt[i], ...pkt[i + 1], rr); if (D >= 1) k.kugel(FG(farbe), rr, ...pkt[i + 1], 1, 1, 8); } k.kugel(F("#ffffff"), 0.035, ...pkt[pkt.length - 1], 0.5, 1, 8); };
    // 1) Spirale (immer)
    { const p = [], n = [8, 14, 18][D], cx = tx + 0.02, cz = tz + 0.24; for (let i = 0; i <= n; i++) { const t = i / n, a = -PI / 2 + t * TAU * 1.25; p.push([cx + Math.cos(a) * 0.12, yT - t * (yT - 0.09), cz + Math.sin(a) * 0.12]); } p.push([0.0, 0.075, 0.2]); kette(p, "#ffd84a"); }
    // 2) Wellenrutsche (ab Stufe 2)
    if (lvl >= 2) { const p = [], n = [6, 10, 14][D]; for (let i = 0; i <= n; i++) { const t = i / n; p.push([tx + 0.08 + t * 0.6, yT - 0.02 - t * (yT - 0.1) + Math.sin(t * PI * 2) * 0.03, tz + 0.02 + t * 0.2]); } kette(p, "#ff5d8f"); }
    // 3) Riesen-Röhre (ab Stufe 4)
    if (lvl >= 4) { const p = [], n = [6, 10, 14][D]; for (let i = 0; i <= n; i++) { const t = i / n, a = t * PI; p.push([tx - 0.05 + Math.sin(a) * 0.12 + t * 0.15, yT + 0.03 - t * (yT - 0.09), tz + 0.05 + t * 0.5 - Math.sin(a) * 0.12]); } kette(p, "#4fe0d8"); }
    // Liegen, Schirme, Palmen
    const liegen = D ? 2 + (lvl >= 3) : 1;
    for (let i = 0; i < liegen; i++) { const lx = 0.4, lz = -0.3 + i * 0.13; k.box(F("#ffffff"), 0.12, 0.015, 0.05, lx, 0.07, lz); k.box(F(REGENBOGEN[i * 2 + 1]), 0.11, 0.008, 0.045, lx, 0.086, lz); }
    sonnenschirm(k, 0.4, -0.38, 0.2, "#ff7fb0");
    if (D >= 1) { k.palme(0.42, 0.42, 1.1, 0.06); k.palme(-0.42, 0.42, 0.95, 0.06); }
    k.schild("Wasserpark", "#16b5b0", 0.13, 0.07, 0.4, 0.28, 0);
  }

  // ---------- Looping-Achterbahn: großer Looping in Pink, goldene Stützen, Zug in der Station ----------
  function achterbahn(k, def, lvl) {
    const D = k.D, ry = PI / 4, ex = Math.cos(ry), ez = -Math.sin(ry), nx = Math.sin(ry), nz = Math.cos(ry);
    const P = (u, w) => [u * ex + w * nx, u * ez + w * nz];   // u entlang der Bahn, w quer dazu (zur Kamera)
    sockel(k, "#fff0f7");
    const Rl = 0.2 + 0.025 * lvl, yl = 0.1 + Rl, seg = [16, 28, 40][D];
    // Gleise am Boden
    for (const w of [-0.03, 0.03]) { const [x, z] = P(0, w); k.box(F("#ff5d8f"), 0.95, 0.014, 0.012, x, 0.09, z, ry); }
    for (let u = -0.44; u <= 0.44; u += 0.08) { const [x, z] = P(u, 0); k.box(MM.weiss(), 0.012, 0.008, 0.09, x, 0.082, z, ry); }
    // Looping (zwei Schienen) + Speichen-Stützen
    for (const w of [-0.03, 0.03]) { const [x, z] = P(0.05, w); k.geo(FG("#ff5d8f"), k.G.torus(seg, 0.04), mx(x, yl, z, Rl, Rl, Rl, 0, ry, 0)); }
    for (const su of [-1, 1]) { const [x, z] = P(0.05 + su * (Rl + 0.02), 0); k.zyl(MM.gold(), 0.012, yl, x, 0.04, z, 8); }
    { const [x, z] = P(0.05, 0); k.zyl(MM.gold(), 0.014, yl + Rl + 0.02, x, 0.04, z, 8); }
    if (D >= 1) for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, [x, z] = P(0.05 + Math.cos(a) * Rl, 0.045); k.kugel(MM.birne(), 0.009, x, yl + Math.sin(a) * Rl, z, 1, 1, 6); }
    { const [fx, fz] = P(0.05, 0); k.funkel.push([fx, yl + Rl + 0.04, fz]); }
    // Hügel-Bogen hinten (ab Stufe 3)
    if (lvl >= 3) { const hb = 0.18 + 0.03 * lvl; for (const w of [-0.03, 0.03]) { const [x, z] = P(-0.28, w - 0.22); k.geo(FG("#ffd84a"), k.G.bogen(seg, 0.05, PI), mx(x, 0.06, z, 0.18, hb, 0.18, 0, ry, 0)); } const [x, z] = P(-0.28, -0.22); k.zyl(MM.gold(), 0.01, hb + 0.06, x, 0.04, z, 6); }
    // zweiter, kleiner Looping (ab Stufe 5)
    if (lvl >= 5) { const r2 = 0.12; for (const w of [-0.03, 0.03]) { const [x, z] = P(0.33, w - 0.2); k.geo(FG("#4fe0d8"), k.G.torus(seg, 0.05), mx(x, 0.06 + r2 + 0.04, z, r2, r2, r2, 0, ry, 0)); } }
    // Zug: drei Wagen
    const wagen = ["#ffd84a", "#4fe0d8", "#ff7fb0"];
    for (let i = 0; i < 3; i++) { const [x, z] = P(-0.36 + i * 0.1, 0); k.box(FG(wagen[i]), 0.085, 0.04, 0.07, x, 0.095, z, ry); k.box(MM.weiss(), 0.07, 0.012, 0.06, x, 0.135, z, ry); if (D >= 1) k.kugel(F("#ffd9b8"), 0.014, x, 0.15, z); }
    // Station
    { const [x, z] = P(-0.3, 0.27); k.box(MM.weiss(), 0.26, 0.12, 0.14, x, 0.04, z, ry); k.box(MM.fenster(), 0.2, 0.05, 0.008, x + nx * 0.072, 0.09, z + nz * 0.072, ry); k.dach(FG("#16b5b0"), 0.32, 0.07, 0.2, x, 0.16, z); }
    { const [x, z] = P(0.25, 0.3); k.schild("Looping", "#ff5d8f", x, 0.05, z, 0.24, ry); }
  }

  // ---------- Raketen-Startplatz: weiße Rakete mit Streifen, goldener Startturm, Startrampe ----------
  function raketenStartplatz(k, def, lvl) {
    const D = k.D, r = 0.085 + 0.006 * lvl, Hr = 0.9 + 0.15 * lvl, yb = 0.12, seg = D ? 18 : 10;
    sockel(k, "#eef6ff");
    k.zyl(MM.weiss(), 0.44, 0.06, 0, 0.04, 0, 28);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.box(F(i % 2 ? "#ffd84a" : "#ffffff"), 0.1, 0.004, 0.035, Math.cos(a) * 0.38, 0.1, Math.sin(a) * 0.38, -a); }
    k.zyl(MM.tuerkis(), 0.16, 0.02, 0, 0.1, 0, 20);
    // Rakete
    const yk = yb + 0.04, hk = Hr * 0.68;
    k.konus(MM.gold(), r * 0.6, 1.4, 0.05, 0, yb - 0.01, 0, 12);   // Düse
    k.zyl(MM.weiss(), r, hk, 0, yk, 0, seg);
    [[0.12, "#ff5d8f"], [0.5, "#4fe0d8"], [0.82, "#ff5d8f"]].forEach(([t, c]) => k.zyl(FG(c), r * 1.01, 0.045, 0, yk + hk * t, 0, seg));
    k.kegel(FG("#ff5d8f"), r, Hr * 0.24, 0, yk + hk, 0, seg);
    k.kugel(MM.gold(), 0.016, 0, yk + hk + Hr * 0.24, 0);
    for (let i = 0; i < (D ? 2 : 1); i++) { const y = yk + hk * (0.62 + i * 0.12), a = PI / 4; k.zylE(MM.goldHell(), 0.032, 0.032, 0.01, Math.sin(a) * (r - 0.002), y, Math.cos(a) * (r - 0.002), 12); k.kugel(MM.fenster(), 0.025, Math.sin(a) * (r + 0.002), y + 0.005, Math.cos(a) * (r + 0.002), 1, 0.4, 10); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + PI / 4; k.box(FG("#4fe0d8"), 0.012, 0.16, 0.1, Math.cos(a) * (r + 0.045), yk, Math.sin(a) * (r + 0.045), -a + PI / 2); }
    // Seiten-Booster (ab Stufe 3)
    if (lvl >= 3) for (const s of [-1, 1]) { const a = PI / 4 + s * PI / 2, bx = Math.sin(a) * (r + 0.05), bz = Math.cos(a) * (r + 0.05), hb = hk * 0.55; k.zyl(MM.weiss(), r * 0.45, hb, bx, yk, bz, seg); k.kegel(FG("#ffd84a"), r * 0.45, 0.1, bx, yk + hb, bz, seg); k.konus(MM.gold(), r * 0.3, 1.4, 0.04, bx, yk - 0.035, bz, 10); }
    k.funkel.push([0, yk + hk + Hr * 0.24 + 0.03, 0]);
    // Startturm (goldenes Gitter) hinten links mit Arm zur Rakete
    const gx = -0.3, gz = -0.3, gh = hk + 0.12;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box(MM.gold(), 0.014, gh, 0.014, gx + sx * 0.05, 0.1, gz + sz * 0.05);
    const nq = D ? Math.round(gh / 0.1) : Math.round(gh / 0.2);
    for (let i = 1; i <= nq; i++) { const y = 0.1 + gh * i / nq; k.box(MM.goldHell(), 0.11, 0.01, 0.01, gx, y, gz + 0.05); k.box(MM.goldHell(), 0.01, 0.01, 0.11, gx + 0.05, y, gz); if (D >= 1) { k.box(MM.goldHell(), 0.11, 0.01, 0.01, gx, y, gz - 0.05); k.box(MM.goldHell(), 0.01, 0.01, 0.11, gx - 0.05, y, gz); } }
    k.box(MM.weiss(), 0.13, 0.03, 0.13, gx, 0.1 + gh, gz);
    for (const t of [0.55, 0.9]) rohr(k, MM.weiss(), gx + 0.04, 0.1 + gh * t, gz + 0.04, -r * 0.7, 0.1 + gh * t, -r * 0.7, 0.012);
    if (D >= 1) { k.kugel(MM.birne(), 0.014, gx, 0.1 + gh + 0.05, gz); k.zyl(MM.weiss(), 0.004, 0.05, gx, 0.1 + gh + 0.03, gz, 4); }
    k.schild("Raketen", "#7fb5ff", 0.18, 0.1, 0.36, 0.22, PI / 8);
  }

  // =====================================================================
  // Sonnen-Riesenrad (Ziel von Kapitel 2): 10 Stufen, das Rad dreht sich, Gondeln bleiben aufrecht.
  //   zielBauen(stufe 0..10, { bau, detail, THREE }) -> { gruppe, top, spitze, nachtMats, mats, update(t) }
  //   bau = true: die nächste Stufe ist als leuchtender Geist zu sehen.
  // Ein Feld = 1 x 1; das Rad steht in einer Ebene, die zur Stadtkamera (+x/+z) schaut.
  // =====================================================================
  const RAD = { R: 2.3, HA: 2.85 }, RZ = 0.24;   // RZ: Abstand der zwei Radringe von der Mitte (Gondeln hängen dazwischen)
  class GeistKit extends Kit { geo(m, geo, matrix) { return super.geo(mat("geist", { color: "#ffe58a", transparent: true, opacity: 0.38, depthWrite: false, emissive: "#ffd36b", emissiveIntensity: 0.5, roughness: 0.4 }), geo, matrix); } }
  function zielBauen(stufe, opts) {
    opts = opts || {};
    T3 = opts.THREE || window.THREE;
    SRGB = opts.srgb !== false;
    if (!T3) return null;
    stufe = Math.max(0, Math.min(10, stufe | 0));
    const det = opts.detail || "hoch", { R, HA } = RAD;
    const geist = opts.bau && stufe < 10 ? stufe + 1 : -1;
    const ks = new Kit(det), kr = new Kit(det), gs = new GeistKit(det), gr = new GeistKit(det), D = ks.D;
    const hat = i => i <= stufe || i === geist, S_ = i => i === geist ? gs : ks, R_ = i => i === geist ? gr : kr;
    // Stufe 0: Bauplatz mit Schild
    if (stufe === 0) { ks.box(MM.sockel(), 0.95, 0.03, 0.95, 0, 0, 0); ks.schild("SONNEN-RIESENRAD", "#ffc531", 0, 0.03, 0.35, 0.8, 0, { verh: 0.2 }); }
    // 1 Fundament: runder Platz mit Goldrand, Kassenhäuschen, Treppe
    if (hat(1)) {
      const k = S_(1);
      k.zyl(MM.weiss(), 0.6, 0.06, 0, 0, 0, 32); k.zyl(MM.gold(), 0.62, 0.02, 0, 0.05, 0, 32);
      k.zyl(F("#fff0c8"), 0.5, 0.012, 0, 0.06, 0, 32);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.box(F(i % 2 ? "#4fe0d8" : "#ffd84a"), 0.06, 0.004, 0.14, Math.cos(a) * 0.36, 0.072, Math.sin(a) * 0.36, -a + PI / 2); }
      k.box(F("#ffffff"), 0.4, 0.1, 0.12, 0, 0, 0.42); k.box(F("#ffffff"), 0.34, 0.05, 0.08, 0, 0, 0.5);   // Einstiegs-Rampe vorne
      k.box(F("#ff9ec4"), 0.14, 0.14, 0.12, 0.42, 0.06, 0.12); k.dach(FG("#ffd84a"), 0.18, 0.08, 0.16, 0.42, 0.2, 0.12); k.box(MM.fenster(), 0.08, 0.05, 0.006, 0.42, 0.12, 0.182);
    }
    // 2 Beine: zwei A-Böcke (vorne und hinten) mit goldenen Streben
    if (hat(2)) {
      const k = S_(2), w = MM.weiss(), zb = 0.4, zt = 0.34;
      for (const z of [-1, 1]) {
        for (const x of [-1, 1]) { rohr(k, w, x * 0.42, 0.06, z * zb, x * 0.05, HA, z * zt, 0.045, 10); k.zyl(MM.gold(), 0.07, 0.04, x * 0.42, 0.05, z * zb, 12); }
        for (const t of [0.3, 0.62]) { const y = 0.06 + (HA - 0.06) * t, xx = 0.42 - 0.37 * t; rohr(k, MM.gold(), -xx, y, z * (zb - (zb - zt) * t), xx, y, z * (zb - (zb - zt) * t), 0.022, 8); }
      }
    }
    // 3 Achse + lachende Sonnen-Nabe (dreht sich mit)
    if (hat(3)) {
      rohr(S_(3), MM.gold(), 0, HA, -0.42, 0, HA, 0.42, 0.06, 12);
      const k = R_(3);
      for (const z of [-1, 1]) {
        k.geo(FG("#ffd84a"), k.G.zyl(D ? 24 : 12), mx(0, 0, z * 0.12, 0.24, 0.035, 0.24, PI / 2 * z, 0, 0));
        const nS = D ? 12 : 8;
        for (let i = 0; i < nS; i++) { const a = i / nS * TAU; k.geo(FG("#ffb431"), k.G.kegel(6), mx(Math.cos(a) * 0.24, Math.sin(a) * 0.24, z * 0.13, 0.05, 0.12, 0.012, 0, 0, a - PI / 2)); }
      }
      // Gesicht vorne
      for (const s of [-1, 1]) k.kugel(F("#2b2550"), 0.03, s * 0.08, 0.05, 0.16, 1.3, 0.5, 8);
      for (const s of [-1, 1]) k.kugel(F("#ff9ec4"), 0.035, s * 0.14, -0.04, 0.156, 0.7, 0.3, 8);
      k.geo(F("#ff5d8f"), k.G.bogen(12, 0.12, PI), mx(0, -0.02, 0.158, 0.1, 0.08, 0.1, 0, 0, PI));
    }
    // 4 Radring (zwei Ringe vorne/hinten) + innerer Zierring
    if (hat(4)) {
      const k = R_(4), seg = [32, 48, 64][D];
      for (const z of [-RZ, RZ]) { k.geo(MM.gold(), k.G.torus(seg, 0.018), mx(0, 0, z, R, R, R)); k.geo(MM.weiss(), k.G.torus(seg, 0.012), mx(0, 0, z, R * 0.82, R * 0.82, R * 0.82)); }
    }
    // 5 Speichen wie Sonnenstrahlen + Querstangen für die Gondeln
    if (hat(5)) {
      const k = R_(5), n = 16;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU, c = Math.cos(a), s = Math.sin(a);
        for (const z of [-RZ, RZ]) rohr(k, i % 2 ? MM.weiss() : F("#ffe58a"), c * 0.2, s * 0.2, z * 0.6, c * R, s * R, z, 0.016, 6);
        rohr(k, MM.goldHell(), c * R, s * R, -RZ - 0.03, c * R, s * R, RZ + 0.03, 0.018, 6);
        if (D >= 1) for (const z of [-RZ, RZ]) rohr(k, MM.weiss(), c * R, s * R, z, Math.cos(a + TAU / n) * R * 0.82, Math.sin(a + TAU / n) * R * 0.82, z, 0.008, 4);
      }
    }
    // 8 Lichterketten auf den Ringen (leuchten nachts)
    if (hat(8)) {
      const k = R_(8), n = [24, 40, 56][D];
      for (const z of [-RZ - 0.02, RZ + 0.02]) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; k.kugel(MM.birne(), 0.028, Math.cos(a) * R, Math.sin(a) * R, z, 1, 1, 6); }
      if (D >= 1) for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; k.kugel(MM.birne(), 0.022, Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82, RZ + 0.02, 1, 1, 6); }
    }
    // 9 Goldener Stern vor der Nabe
    if (hat(9)) { const k = R_(9); k.geo(MM.gold(), sternG(), mx(0, 0, 0.55, 0.36, 0.36, 0.3)); for (let i = 0; i < 5; i++) { const a = PI / 2 + i * TAU / 5; k.kugel(MM.birne(), 0.035, Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.6, 1, 1, 6); } }
    // 10 Finale: Fahnen, Girlanden, Torbogen
    if (hat(10)) {
      const k = S_(10);
      [[-0.55, 0.5], [0.55, 0.5], [-0.55, -0.5], [0.55, -0.5]].forEach(([x, z], i) => { k.zyl(MM.weiss(), 0.012, 0.9, x, 0.06, z, 6); k.kugel(MM.gold(), 0.03, x, 0.98, z); k.box(F(["#ff5d8f", "#4fe0d8", "#ffd84a", "#b48cff"][i]), 0.2, 0.12, 0.006, x + 0.1, 0.8, z); });
      k.geo(MM.gold(), k.G.bogen(D ? 24 : 12, 0.05, PI), mx(0, 0.1, 0.5, 0.34, 0.4, 0.34));
      if (D >= 1) for (let i = 0; i < 9; i++) { const a = i / 8 * PI; k.kugel(F(REGENBOGEN[i % 7]), 0.03, Math.cos(a) * 0.34, 0.1 + Math.sin(a) * 0.4, 0.5, 1, 1, 6); }
      k.schild("SONNENRAD", "#ff5d8f", 0, 0.52, 0.52, 0.44, 0);
    }
    // Gondeln (InstancedMesh, bleiben aufrecht): ab Stufe 6 acht, ab Stufe 7 sechzehn, Stufe 9 eine goldene
    const nG = stufe >= 7 ? 16 : stufe >= 6 ? 8 : 0;
    const rad = new T3.Group(); rad.position.y = HA;
    const rahmen = new T3.Group();
    let kabine = null, dachIM = null;
    if (nG) {
      const segG = D ? 12 : 8;
      kabine = new T3.InstancedMesh(gc("gondelK" + segG, () => { const g = new T3.CylinderGeometry(0.17, 0.14, 0.24, segG); g.translate(0, -0.3, 0); return g; }), mat("gondel", { color: "#ffffff", roughness: 0.4, metalness: 0.1 }), nG);
      dachIM = new T3.InstancedMesh(gc("gondelD" + segG, () => { const a = new T3.ConeGeometry(0.2, 0.1, segG); a.translate(0, -0.13, 0); return a; }), MM.gold(), nG);
      const farben = ["#ff7fb0", "#4fe0d8", "#ffd84a", "#b48cff", "#7fd6ff", "#5fd36b", "#ff9f43", "#ffffff"];
      for (let i = 0; i < nG; i++) kabine.setColorAt(i, farbeLin(stufe >= 9 && i === 0 ? "#ffe58a" : farben[i % farben.length]));
      kabine.instanceColor.needsUpdate = true;
      [kabine, dachIM].forEach(m => { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; rahmen.add(m); });
    }
    const innen = new T3.Group(); innen.rotation.y = PI / 4;
    [ks, gs].forEach(k => { const g = k.bauen(); innen.add(g); });
    [kr, gr].forEach(k => { const g = k.bauen(); rad.add(g); });
    innen.add(rad); innen.add(rahmen);
    const gruppe = new T3.Group(); gruppe.add(innen); gruppe.name = "Sonnen-Riesenrad";
    const spitze = hat(4) || stufe >= 4 ? HA + R + 0.05 : Math.max(ks.top, hat(3) ? HA + 0.3 : 0.2);
    const m4 = new T3.Matrix4(), dreht = stufe >= 5;
    let letztes = -1;
    function update(t) {
      const w = dreht ? t * 0.12 : 0;
      if (Math.abs(w - letztes) < 1e-4) return; letztes = w;
      rad.rotation.z = w;
      if (!nG) return;
      for (let i = 0; i < nG; i++) { const a = i / nG * TAU + w; m4.makeTranslation(Math.cos(a) * R, HA + Math.sin(a) * R, 0); kabine.setMatrixAt(i, m4); dachIM.setMatrixAt(i, m4); }
      kabine.instanceMatrix.needsUpdate = true; dachIM.instanceMatrix.needsUpdate = true;
    }
    update(0);
    const mats = [];
    gruppe.traverse(o => { if (o.material && !mats.includes(o.material)) mats.push(o.material); });
    return { gruppe, top: spitze, spitze, nachtMats: mats.filter(m => m.userData.nachtStark), mats, update };
  }

  // =====================================================================
  // Neue Wolkenkratzer für LeonCity, neues Segel-Hotel und drei Gebäude für die Palmen-Insel.
  // Hell und bunt: Glas in Türkis und Himmelblau, Weiß und Gold – kein Braun.
  // =====================================================================
  const glasT = () => mat("glasT", { color: "#1fc3d8", roughness: 0.12, metalness: 0.35, envMapIntensity: 1.4, emissive: "#ffd890", emissiveIntensity: 0, nacht: 1.0 });
  const glasH = () => mat("glasH", { color: "#4aa8ff", roughness: 0.12, metalness: 0.35, envMapIntensity: 1.4, emissive: "#ffd890", emissiveIntensity: 0, nacht: 1.0 });
  const glasGold = () => mat("glasGold", { color: "#ffd25e", roughness: 0.15, metalness: 0.7, envMapIntensity: 1.4, emissive: "#ffd890", emissiveIntensity: 0, nacht: 1.0 });
  const kristallM = () => mat("kristall", { color: "#5ab8ff", roughness: 0.14, metalness: 0.25, flatShading: true, envMapIntensity: 1.5, emissive: "#ffe6a8", emissiveIntensity: 0, nacht: 0.9 });
  const kristallT = () => mat("kristallT", { color: "#2fd6cc", roughness: 0.14, metalness: 0.25, flatShading: true, envMapIntensity: 1.5, emissive: "#ffe6a8", emissiveIntensity: 0, nacht: 0.9 });
  // Krone wie krone(), aber an beliebiger Stelle
  function kroneAn(k, x, y, z, s) {
    s = s || 1;
    k.zyl(MM.gold(), 0.07 * s, 0.03 * s, x, y, z, 12);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, cx = x + Math.cos(a) * 0.06 * s, cz = z + Math.sin(a) * 0.06 * s; k.kegel(MM.gold(), 0.018 * s, 0.05 * s, cx, y + 0.03 * s, cz, 6); k.kugel(F(["#ff5d8f", "#4fe0d8", "#b48cff", "#5fd36b", "#ffffff"][i]), 0.01 * s, cx, y + 0.085 * s, cz, 1, 1, 6); }
    k.funkel.push([x, y + 0.1 * s, z]);
  }
  // Gedrehter Rahmen: lokale Achsen u (quer), y (hoch), w (Tiefe); ry dreht um die Hochachse
  function rahmen(k, x, y, z, ry) {
    const M = mx(x, y, z, 1, 1, 1, 0, ry, 0);
    const teil = (m, geo, u, yy, w, sx, sy, sz, rx, ry2, rz) => k.geo(m, geo, M.clone().multiply(mx(u, yy, w, sx, sy, sz, rx, ry2, rz)));
    return {
      M, teil,
      box: (m, su, sh, sw, u, y0, w, ry2) => teil(m, k.G.box, u, y0 + sh / 2, w, su, sh, sw, 0, ry2 || 0),
      p: (u, yy, w) => new T3.Vector3(u, yy, w).applyMatrix4(M)
    };
  }
  // Platz unter den Wolkenkratzern: weißer Sockel, Weg, Blumen, Palmen, Schild
  function turmPlatz(k, name, grund) {
    sockel(k, "#f6f1e6");
    k.box(MM.weiss(), 0.9, 0.02, 0.9, 0, 0.04, 0);
    k.box(F("#bff6f2"), 0.16, 0.004, 0.3, 0.3, 0.06, 0.3, PI / 4);
    if (k.D >= 1) for (const [x, z] of [[0.4, 0.1], [0.1, 0.4]]) { k.box(MM.weiss(), 0.09, 0.03, 0.09, x, 0.06, z); k.kugel(F(x > 0.2 ? "#ff9ee6" : "#ffd84a"), 0.035, x, 0.1, z, 0.7); }
    k.palme(0.4, -0.38, 0.6, 0.06); k.palme(-0.38, 0.4, 0.6, 0.06);
    k.schild(name, grund || "#16b5b0", 0.3, 0.07, 0.3, 0.26, PI / 4, { verh: 0.24 });
  }
  // Etagen-Ringe an einem (verjüngten) Zylinder
  function ringe(k, m, r0, r1, h, x, y0, z, abst, seg) {
    for (let y = abst; y < h - 0.02; y += abst) { const r = r0 + (r1 - r0) * (y / h) + 0.005; k.zyl(m, r, 0.011, x, y0 + y, z, seg); }
  }

  // ---------- Spiral-Turm: Etagen drehen sich wie eine Wendeltreppe nach oben ----------
  function spiralTurm(k, def, lvl) {
    const D = k.D, y0 = 0.06, H = [1.15, 1.55, 1.95, 2.35, 2.75][lvl - 1], cx = -0.04, cz = -0.04;
    turmPlatz(k, "Spiral-Turm", "#16b5b0");
    // runde Glas-Lobby
    k.zyl(MM.weiss(), 0.33, 0.03, cx, y0, cz, 28);
    k.zyl(glasT(), 0.3, 0.1, cx, y0 + 0.03, cz, 28);
    k.zyl(MM.gold(), 0.32, 0.014, cx, y0 + 0.13, cz, 28);
    const yb = y0 + 0.144, n = Math.max(8, Math.round(H / [0.13, 0.075, 0.06][D])), h = H / n, dreh = PI * 0.62;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), b = 0.42 - 0.13 * t, a = t * dreh, y = yb + i * h;
      k.box(glasT(), b, h * 0.76, b, cx, y, cz, a);
      k.box(i % 4 === 3 && lvl >= 2 ? MM.goldHell() : MM.weiss(), b + 0.024, h * 0.24, b + 0.024, cx, y + h * 0.76, cz, a);
      if (lvl >= 3 && D >= 1) for (const [px, pz] of [[1, 1], [1, -1], [-1, 1]]) {
        const ux = px * b / 2, uz = pz * b / 2, c = Math.cos(a), s = Math.sin(a);
        k.box(MM.gold(), 0.016, h * 0.76, 0.016, cx + ux * c + uz * s, y, cz - ux * s + uz * c, a);
      }
    }
    // Spitze: goldene Laterne und Nadel
    const yt = yb + H, at = dreh;
    k.box(MM.gold(), 0.3, 0.03, 0.3, cx, yt, cz, at);
    k.konus(glasT(), 0.12, 0.55, 0.14, cx, yt + 0.03, cz, 12);
    k.zyl(MM.gold(), 0.075, 0.016, cx, yt + 0.17, cz, 12);
    k.kegel(MM.gold(), 0.028, 0.22 + 0.035 * lvl, cx, yt + 0.186, cz, 8);
    k.kugel(MM.goldHell(), 0.02, cx, yt + 0.24, cz, 1, 1, 10);
    k.funkel.push([cx, yt + 0.21 + 0.035 * lvl, cz]);
    if (lvl >= 4) for (let i = 0; i < [6, 10, 14][D]; i++) { const a = i / [6, 10, 14][D] * TAU; k.kugel(MM.birne(), 0.01, cx + Math.cos(a) * 0.125, yt + 0.04, cz + Math.sin(a) * 0.125, 1, 1, 6); }
    if (lvl >= 5) kroneAn(k, cx, yt + 0.17, cz, 1.2);
  }

  // ---------- Kristall-Turm: funkelnder, spitzer Kristall aus Glas mit Nachbar-Kristallen ----------
  function kristallTurm(k, def, lvl) {
    const D = k.D, y0 = 0.06, H = [1.2, 1.6, 2.0, 2.45, 2.9][lvl - 1], cx = -0.06, cz = -0.06;
    turmPlatz(k, "Kristall-Turm", "#7fb5ff");
    const KR = kristallM(), KT = kristallT();
    // Fuß: weißer Sechskant-Sockel mit Goldkante
    k.zyl(MM.weiss(), 0.33, 0.05, cx, y0, cz, 6);
    k.zyl(MM.gold(), 0.335, 0.012, cx, y0 + 0.05, cz, 6);
    const yb = y0 + 0.062, r0 = 0.27, rt = 0.6, hK = H * 0.76, hS = H - hK;
    k.konus(KR, r0, rt, hK, cx, yb, cz, 6);
    k.kegel(KR, r0 * rt, hS, cx, yb + hK, cz, 6);
    ringe(k, MM.weiss(), r0, r0 * rt, hK, cx, yb, cz, [0.2, 0.15, 0.12][D], 6);
    // goldene Kanten
    const kanten = D ? 6 : 3;
    for (let i = 0; i < kanten; i++) {
      const th = (i * (6 / kanten)) / 6 * TAU, s = Math.sin(th), c = Math.cos(th);
      rohr(k, MM.goldHell(), cx + r0 * s, yb, cz + r0 * c, cx + r0 * rt * s, yb + hK, cz + r0 * rt * c, 0.006, 4);
      rohr(k, MM.goldHell(), cx + r0 * rt * s, yb + hK, cz + r0 * rt * c, cx, yb + H, cz, 0.005, 4);
    }
    k.kegel(MM.gold(), 0.03, 0.14, cx, yb + H - 0.04, cz, 6);
    k.funkel.push([cx, yb + H + 0.1, cz]);
    // Nachbar-Kristalle (wachsen mit der Stufe)
    const neben = [[0.24, -0.2, 0.42, 0.11, KT], [-0.2, 0.24, 0.32, 0.1, KT], [0.26, 0.04, 0.2, 0.08, KR], [0.04, 0.27, 0.16, 0.07, KR]].slice(0, lvl >= 4 ? 4 : lvl >= 3 ? 3 : lvl >= 2 ? 2 : 1);
    neben.forEach(([x, z, f, r, m]) => {
      const hh = H * f, hk = hh * 0.72;
      k.konus(m, r, 0.62, hk, x, yb - 0.02, z, 6);
      k.kegel(m, r * 0.62, hh - hk, x, yb - 0.02 + hk, z, 6);
      k.zyl(MM.weiss(), r + 0.004, 0.01, x, yb + hk * 0.5, z, 6);
      k.kegel(MM.goldHell(), 0.012, 0.05, x, yb - 0.02 + hh - 0.02, z, 6);
    });
    if (lvl >= 4) for (let i = 0; i < 6; i++) { const th = i / 6 * TAU; k.kugel(MM.birne(), 0.011, cx + Math.sin(th) * r0 * rt, yb + hK + 0.01, cz + Math.cos(th) * r0 * rt, 1, 1, 6); }
    if (lvl >= 5) kroneAn(k, cx, yb + hK + 0.01, cz, 1.25);
  }

  // ---------- Zwillingstürme: zwei runde Glastürme mit goldener Himmelsbrücke ----------
  function zwillingstuerme(k, def, lvl) {
    const D = k.D, y0 = 0.06, H = [1.25, 1.7, 2.15, 2.6, 3.05][lvl - 1], seg = [12, 18, 24][D];
    turmPlatz(k, "Zwillingstürme", "#16b5b0");
    const T = [[0.16, -0.24], [-0.24, 0.16]], mxp = -0.04, mzp = -0.04;
    // gemeinsames Podest
    k.box(MM.weiss(), 0.78, 0.1, 0.3, mxp, y0, mzp, PI / 4);
    k.box(glasT(), 0.74, 0.06, 0.31, mxp, y0 + 0.02, mzp, PI / 4);
    k.box(MM.gold(), 0.8, 0.014, 0.32, mxp, y0 + 0.1, mzp, PI / 4);
    const yb = y0 + 0.114, teile = [[0.135, 0.58], [0.115, 0.24], [0.092, 0.12]];
    T.forEach(([x, z]) => {
      let y = yb;
      teile.forEach(([r, f], i) => {
        const h = H * f, r1 = i < 2 ? r * 0.97 : r * 0.85;
        k.konus(glasT(), r, r1 / r, h, x, y, z, seg);
        ringe(k, MM.weiss(), r, r1, h, x, y, z, [0.16, 0.1, 0.085][D], seg);
        if (D >= 1) for (let j = 0; j < 4; j++) { const a = PI / 4 + (j - 1.5) * 0.55; rohr(k, MM.goldHell(), x + Math.sin(a) * r, y, z + Math.cos(a) * r, x + Math.sin(a) * r1, y + h, z + Math.cos(a) * r1, 0.005, 4); }
        y += h;
        k.zyl(MM.gold(), r1 + 0.014, 0.02, x, y, z, seg);
        y += 0.02;
      });
      k.zyl(MM.goldHell(), 0.05, 0.05, x, y, z, 10);
      k.kegel(MM.gold(), 0.03, 0.24 + 0.03 * lvl, x, y + 0.05, z, 8);
      k.kugel(MM.goldHell(), 0.018, x, y + 0.09, z, 1, 1, 10);
      k.funkel.push([x, y + 0.29 + 0.03 * lvl, z]);
      if (lvl >= 5) kroneAn(k, x, y + 0.005, z, 0.9);
    });
    // Himmelsbrücke mit goldenen Stützbeinen
    const yB = yb + H * 0.46, L = Math.hypot(T[0][0] - T[1][0], T[0][1] - T[1][1]), bx = (T[0][0] + T[1][0]) / 2, bz = (T[0][1] + T[1][1]) / 2;
    k.box(glasH(), L - 0.18, 0.07, 0.075, bx, yB, bz, PI / 4);
    k.box(MM.gold(), L - 0.16, 0.014, 0.09, bx, yB - 0.014, bz, PI / 4);
    k.box(MM.gold(), L - 0.16, 0.014, 0.09, bx, yB + 0.07, bz, PI / 4);
    if (lvl >= 2) { const ux = Math.cos(PI / 4), uz = -Math.sin(PI / 4); for (const s of [-1, 1]) rohr(k, MM.gold(), bx + s * ux * 0.12, yB - 0.014, bz + s * uz * 0.12, bx + s * ux * 0.2, yB - 0.2, bz + s * uz * 0.2, 0.01, 6); }
    if (lvl >= 4) birnen(k, D ? 7 : 4, T[0][0] - 0.12 * 0.707, yB + 0.085, T[0][1] + 0.12 * 0.707, T[1][0] + 0.12 * 0.707, yB + 0.085, T[1][1] - 0.12 * 0.707, 0.009);
    if (lvl >= 3) { const y2 = yb + H * 0.72; k.box(glasH(), L - 0.2, 0.04, 0.05, bx, y2, bz, PI / 4); k.box(MM.goldHell(), L - 0.18, 0.01, 0.06, bx, y2 + 0.04, bz, PI / 4); }
  }

  // ---------- Gold-Nadel: sehr hoher, schlanker Turm mit goldener Spitze ----------
  function goldNadel(k, def, lvl) {
    const D = k.D, y0 = 0.06, H = [1.35, 1.9, 2.45, 3.0, 3.55][lvl - 1], cx = -0.03, cz = -0.03, seg = 8;
    turmPlatz(k, "Gold-Nadel", "#ffb020");
    // Stufen-Podest
    k.zyl(MM.weiss(), 0.34, 0.04, cx, y0, cz, seg);
    k.zyl(MM.gold(), 0.3, 0.03, cx, y0 + 0.04, cz, seg);
    k.zyl(MM.weiss(), 0.27, 0.03, cx, y0 + 0.07, cz, seg);
    const yb = y0 + 0.1, S = H * 0.74, ab = [[0.21, 0.36], [0.17, 0.28], [0.135, 0.2], [0.105, 0.16]];
    let y = yb;
    ab.forEach(([r, f], i) => {
      const h = S * f, r1 = (ab[i + 1] ? ab[i + 1][0] : 0.08) * 1.08;
      k.konus(i === 3 ? glasGold() : glasH(), r, r1 / r, h, cx, y, cz, seg);
      ringe(k, MM.weiss(), r, r1, h, cx, y, cz, [0.18, 0.12, 0.1][D], seg);
      for (let j = 0; j < 8; j += (D ? 1 : 2)) { const a = j / 8 * TAU; rohr(k, MM.gold(), cx + Math.sin(a) * r, y, cz + Math.cos(a) * r, cx + Math.sin(a) * r1, y + h, cz + Math.cos(a) * r1, 0.006, 4); }
      y += h;
      k.zyl(MM.gold(), r1 + 0.018, 0.022, cx, y, cz, seg);
      y += 0.022;
    });
    // Aussichts-Ring und goldene Nadel
    k.zyl(glasT(), 0.11, 0.05, cx, y, cz, 16);
    k.zyl(MM.goldHell(), 0.12, 0.012, cx, y + 0.05, cz, 16);
    k.konus(MM.gold(), 0.07, 0.4, 0.08, cx, y + 0.062, cz, seg);
    const hn = H - (y + 0.142 - yb);
    k.kegel(MM.gold(), 0.03, Math.max(0.25, hn), cx, y + 0.142, cz, 8);
    k.kugel(MM.goldHell(), 0.022, cx, y + 0.142 + Math.max(0.25, hn) * 0.3, cz, 1, 1, 10);
    k.funkel.push([cx, y + 0.142 + Math.max(0.25, hn), cz]);
    if (lvl >= 3) for (let i = 0; i < [6, 10, 12][D]; i++) { const a = i / [6, 10, 12][D] * TAU; k.kugel(MM.birne(), 0.01, cx + Math.cos(a) * 0.122, y + 0.025, cz + Math.sin(a) * 0.122, 1, 1, 6); }
    if (lvl >= 5) kroneAn(k, cx, y + 0.062, cz, 1.15);
  }

  // ---------- Segel-Hotel: elegantes Segel auf eigener Insel mit Brücke und Hubschrauber-Landeplatz ----------
  function segelHotel(k, def, lvl) {
    const D = k.D, H = [1.2, 1.55, 1.9, 2.25, 2.6][lvl - 1];
    // Meer mit weißem Rand
    k.box(MM.weiss(), 0.96, 0.02, 0.96, 0, 0, 0);
    k.box(MM.wasser(), 0.92, 0.024, 0.92, 0, 0, 0);
    const ix = -0.1, iz = -0.1, yI = 0.024;
    k.zyl(MM.flach(), 0.38, 0.003, ix, yI, iz, 28);
    k.zyl(MM.sand(), 0.3, 0.02, ix, yI, iz, 28);
    k.zyl(MM.weiss(), 0.25, 0.022, ix, yI + 0.02, iz, 28);
    k.zyl(MM.gold(), 0.255, 0.006, ix, yI + 0.04, iz, 28);
    const yS = yI + 0.042;
    // Brücke zum Ufer (nach vorne links) mit Laternen
    { const ax = ix + 0.05, az = iz + 0.26, bx = 0.1, bz = 0.47, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz), mxp = (ax + bx) / 2, mzp = (az + bz) / 2;
      k.box(MM.weiss(), 0.075, 0.014, L, mxp, 0.04, mzp, ry);
      k.box(F("#c9d3e8"), 0.05, 0.004, L, mxp, 0.054, mzp, ry);
      for (const s of [-1, 1]) k.box(MM.goldHell(), 0.006, 0.014, L, mxp + Math.cos(ry) * s * 0.036, 0.054, mzp - Math.sin(ry) * s * 0.036, ry);
      for (let i = 0; i < (D ? 3 : 2); i++) { const t = (i + 0.5) / (D ? 3 : 2); k.zyl(MM.weiss(), 0.012, 0.02, ax + dx * t, 0.022, az + dz * t, 8); }
      if (D >= 1 && lvl >= 2) for (let i = 0; i < 3; i++) { const t = 0.2 + i * 0.3, px = ax + dx * t + Math.cos(ry) * 0.036, pz = az + dz * t - Math.sin(ry) * 0.036; k.zyl(MM.goldHell(), 0.003, 0.05, px, 0.054, pz, 4); k.kugel(MM.birne(), 0.008, px, 0.106, pz, 1, 1, 6); } }
    // Das Segel (Profil u nach vorne, y hoch, Tiefe w)
    const ry = PI / 4 - 0.62, R = rahmen(k, ix + 0.02, yS, iz + 0.02, ry), wd = 0.24, uM = -0.25, uV = 0.24;
    const P0 = [uV, 0], P1 = [uV + 0.13, H * 0.55], P2 = [uM + 0.04, H];
    const kurve = t => [(1 - t) * (1 - t) * P0[0] + 2 * (1 - t) * t * P1[0] + t * t * P2[0], (1 - t) * (1 - t) * P0[1] + 2 * (1 - t) * t * P1[1] + t * t * P2[1]];
    const uBei = y => { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (kurve(m)[1] < y) lo = m; else hi = m; } return kurve((lo + hi) / 2)[0]; };
    const sh = new T3.Shape();
    sh.moveTo(uM, 0); sh.lineTo(uV, 0); sh.quadraticCurveTo(P1[0], P1[1], P2[0], P2[1]); sh.lineTo(uM, H); sh.lineTo(uM, 0);
    const kg = new T3.ExtrudeGeometry(sh, { depth: wd, bevelEnabled: false, curveSegments: [8, 14, 22][D] });
    kg.translate(0, 0, -wd / 2);
    R.teil(MM.weiss(), kg, 0, 0, 0, 1, 1, 1); kg.dispose();
    // Glasflächen an beiden Seiten (leicht türkis), mit weißen Etagenlinien
    const sg = mat("segelGlas", { color: "#3cc4f0", roughness: 0.1, metalness: 0.3, envMapIntensity: 1.3, side: T3.DoubleSide, emissive: "#ffd890", emissiveIntensity: 0, nacht: 1.0 });
    const ins = new T3.Shape(), e = 0.035;
    ins.moveTo(uM + e, 0.06); ins.lineTo(uBei(0.06) - e, 0.06);
    const nS = [6, 12, 18][D];
    for (let i = 1; i <= nS; i++) { const yy = 0.06 + (H - 0.06 - 0.09) * i / nS; ins.lineTo(uBei(yy) - e, yy); }
    ins.lineTo(uM + e, H - 0.09); ins.lineTo(uM + e, 0.06);
    const ig = new T3.ShapeGeometry(ins);
    for (const s of [-1, 1]) R.teil(sg, ig, 0, 0, s * (wd / 2 + 0.002), 1, 1, 1);
    ig.dispose();
    for (let yy = 0.14; yy < H - 0.1; yy += [0.16, 0.1, 0.08][D]) { const u1 = uBei(yy) - e, L = u1 - uM - e; if (L > 0.02) for (const s of [-1, 1]) R.box(MM.weiss(), L, 0.007, 0.006, uM + e + L / 2, yy, s * (wd / 2 + 0.004)); }
    // Segeltuch vorne: helle, leicht türkise Haut mit Rippen
    { const tuch = mat("segelTuch", { color: "#e6fdff", roughness: 0.35, metalness: 0.05, side: T3.DoubleSide, emissive: "#bff6ff", emissiveIntensity: 0.05, nacht: 0.5, nachtBasis: 0.05 });
      const n = [10, 18, 28][D], pos = [], o = 0.012, w2 = wd / 2 - 0.012;
      const pt = t => { const a = kurve(t), b = kurve(Math.min(1, t + 0.01)), c = kurve(Math.max(0, t - 0.01)), tx = b[0] - c[0], ty = b[1] - c[1], l = Math.hypot(tx, ty) || 1; return [a[0] + ty / l * o, a[1] - tx / l * o]; };
      for (let i = 0; i < n; i++) {
        const a = pt(i / n * 0.97), b = pt((i + 1) / n * 0.97);
        pos.push(a[0], a[1], -w2, b[0], b[1], -w2, a[0], a[1], w2, b[0], b[1], -w2, b[0], b[1], w2, a[0], a[1], w2);
      }
      const tg = new T3.BufferGeometry(); tg.setAttribute("position", new T3.Float32BufferAttribute(pos, 3)); tg.computeVertexNormals();
      R.teil(tuch, tg, 0, 0, 0, 1, 1, 1); tg.dispose();
      const nr = [4, 6, 8][D];
      for (let i = 1; i <= nr; i++) { const t = i / (nr + 1) * 0.95, p = pt(t), q = pt(t + 0.01), a = Math.atan2(q[1] - p[1], q[0] - p[0]); R.teil(lvl >= 3 ? MM.goldHell() : MM.weiss(), k.G.box, p[0], p[1], 0, 0.012, 0.012, wd + 0.012, 0, 0, a); }
    }
    // Mast hinten mit Spitze und Querstreben
    R.box(MM.weiss(), 0.05, H + 0.12, 0.07, uM - 0.02, 0, 0);
    R.teil(MM.weiss(), k.G.kegel(8), uM - 0.02, H + 0.12, 0, 0.035, 0.26 + 0.03 * lvl, 0.035);
    R.box(MM.gold(), 0.06, 0.016, 0.08, uM - 0.02, H + 0.1, 0);
    for (let i = 1; i <= (D ? 5 : 3); i++) { const yy = H * i / ((D ? 5 : 3) + 1); R.box(MM.goldHell(), 0.012, 0.012, wd + 0.02, uM - 0.004, yy, 0); }
    const spitze = R.p(uM - 0.02, H + 0.38 + 0.03 * lvl, 0);
    k.funkel.push([spitze.x, spitze.y, spitze.z]);
    // Hubschrauber-Landeplatz (ab Stufe 2): ragt hinten am Mast zur Kamera-Seite (+w) heraus
    if (lvl >= 2) {
      const hu = uM - 0.08, hy = H * 0.84, hw = wd / 2 + 0.08;
      R.teil(MM.weiss(), k.G.zyl(D ? 20 : 12), hu, hy, hw, 0.1, 0.014, 0.1);
      R.teil(MM.tuerkis(), k.G.zyl(D ? 20 : 12), hu, hy + 0.014, hw, 0.085, 0.002, 0.085);
      R.teil(MM.gold(), k.G.torus(D ? 24 : 14, 0.08), hu, hy + 0.016, hw, 0.088, 0.088, 0.088, PI / 2);
      R.box(MM.weiss(), 0.012, 0.003, 0.07, hu - 0.025, hy + 0.016, hw); R.box(MM.weiss(), 0.012, 0.003, 0.07, hu + 0.025, hy + 0.016, hw); R.box(MM.weiss(), 0.05, 0.003, 0.012, hu, hy + 0.016, hw);
      const a = R.p(hu + 0.04, hy, hw - 0.05), b = R.p(uM, hy - 0.14, wd / 2);
      rohr(k, MM.goldHell(), a.x, a.y, a.z, b.x, b.y, b.z, 0.008, 6);
      if (D >= 1) { const c = R.p(hu, hy + 0.02, hw); for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; k.kugel(MM.birne(), 0.006, c.x + Math.cos(t) * 0.094, c.y, c.z + Math.sin(t) * 0.094, 1, 1, 6); } }
    }
    // Lichter am Mast (ab Stufe 4)
    if (lvl >= 4) for (let i = 0; i < (D ? 5 : 3); i++) { const q = R.p(uM - 0.02, H + 0.14 + i * 0.045, 0.04); k.kugel(MM.birne(), 0.008, q.x, q.y, q.z, 1, 1, 6); }
    // Palmen, Boote, Schild
    k.palme(ix + 0.2, iz - 0.12, 0.42, yS); k.palme(ix - 0.13, iz + 0.19, 0.4, yS);
    if (D >= 1) k.palme(ix + 0.19, iz + 0.12, 0.36, yS);
    if (lvl >= 3 && D >= 1) boot(k, 0.34, 0.03, -0.32, 1.1, "#4fe0d8");
    if (lvl >= 4 && D >= 1) boot(k, -0.36, 0.03, 0.34, 0.3, "#ff7fb0");
    k.schild("Segel-Hotel", "#16b5b0", 0.26, 0.04, 0.2, 0.22, PI / 4, { verh: 0.24 });
    if (lvl >= 5) kroneAn(k, spitze.x, spitze.y - 0.04, spitze.z, 1.1);
  }

  // ---------- Palmen-Insel: Atlantis-Palast – zwei rosa Türme, riesiger Bogen, Pool davor ----------
  function atlantisPalast(k, def, lvl) {
    const D = k.D, y0 = 0.05, H = [0.66, 0.8, 0.94, 1.08, 1.22][lvl - 1];
    sockel(k, "#fff4e6");
    k.box(F("#fff0c8"), 0.92, 0.01, 0.92, 0, 0.04, 0);
    const R = rahmen(k, 0, 0, 0, PI / 4), wB = -0.13, dB = 0.2;
    const koral = FG("#ff8f80"), lachs = F("#ffbfae"), weiss = MM.weiss(), gold = MM.gold();
    // langes weißes Podest
    R.box(weiss, 0.92, 0.06, 0.3, 0, y0, wB);
    R.box(MM.fenster(), 0.86, 0.03, 0.005, 0, y0 + 0.015, wB + 0.152);
    R.box(gold, 0.94, 0.01, 0.31, 0, y0 + 0.06, wB);
    const yP = y0 + 0.07;
    // zwei Türme
    for (const s of [-1, 1]) {
      const uC = s * 0.32, bw = 0.2;
      R.box(koral, bw, H, dB, uC, yP, wB);
      R.box(weiss, 0.02, H, dB + 0.01, uC + s * (bw / 2 - 0.01), yP, wB);   // weiße Außenkante
      R.box(weiss, 0.02, H, dB + 0.01, uC - s * (bw / 2 - 0.01), yP, wB);
      const rows = Math.floor((H - 0.06) / [0.12, 0.075, 0.06][D]);
      for (let r = 0; r < rows; r++) {
        const yy = yP + 0.04 + r * (H - 0.08) / rows;
        R.box(weiss, bw - 0.03, 0.008, 0.012, uC, yy - 0.012, wB + dB / 2 + 0.004);
        for (const c of [-1, 0, 1]) R.box(MM.fenster(), 0.035, 0.03, 0.005, uC + c * 0.05, yy, wB + dB / 2 + 0.002);
      }
      // Stufenkrone oben
      const yt = yP + H;
      R.box(gold, bw + 0.014, 0.014, dB + 0.014, uC, yt, wB);
      R.box(lachs, bw * 0.72, 0.08, dB * 0.72, uC, yt + 0.014, wB);
      R.box(gold, bw * 0.76, 0.01, dB * 0.76, uC, yt + 0.094, wB);
      const kp = R.p(uC, yt + 0.104, wB);
      k.halb(MM.goldHell(), 0.05, kp.x, kp.y, kp.z, 1.2);
      k.zyl(gold, 0.004, 0.06, kp.x, kp.y + 0.05, kp.z, 5);
      k.funkel.push([kp.x, kp.y + 0.12, kp.z]);
      if (lvl >= 3) for (const c of [-1, 1]) R.box(gold, 0.008, H, 0.008, uC + c * (bw / 2), yP, wB + dB / 2 + 0.006);
    }
    // Mittelteil mit riesigem Bogen (Öffnung in der Mitte)
    const Ht = H * 0.9, rA = 0.13, yA = Ht - 0.15 - rA, ub = 0.22, dM = dB * 0.86;
    const sh = new T3.Shape();
    sh.moveTo(-ub, 0); sh.lineTo(-rA, 0); sh.lineTo(-rA, yA); sh.absarc(0, yA, rA, PI, 0, true); sh.lineTo(rA, 0); sh.lineTo(ub, 0); sh.lineTo(ub, Ht); sh.lineTo(-ub, Ht); sh.lineTo(-ub, 0);
    const bg = new T3.ExtrudeGeometry(sh, { depth: dM, bevelEnabled: false, curveSegments: [8, 14, 20][D] });
    bg.translate(0, 0, -dM / 2);
    R.teil(weiss, bg, 0, yP, wB, 1, 1, 1); bg.dispose();
    R.teil(gold, k.G.bogen(D ? 24 : 14, 0.07, PI), 0, yP + yA, wB + dM / 2 + 0.004, rA + 0.008, rA + 0.008, rA + 0.008);
    for (const s of [-1, 1]) R.box(gold, 0.012, yA, 0.012, s * (rA + 0.008), yP, wB + dM / 2 + 0.004);
    // Fensterreihen über dem Bogen
    for (let r = 0; r < 2; r++) for (let c = -3; c <= 3; c++) R.box(MM.fenster(), 0.03, 0.026, 0.005, c * 0.055, yP + Ht - 0.05 - r * 0.05, wB + dM / 2 + 0.002);
    R.box(gold, 2 * ub, 0.014, dM + 0.01, 0, yP + Ht, wB);
    R.box(lachs, 2 * ub - 0.04, 0.03, dM - 0.03, 0, yP + Ht + 0.014, wB);
    // Pool davor
    R.box(weiss, 0.64, 0.02, 0.24, 0, y0, 0.24);
    R.box(MM.wasser(), 0.6, 0.022, 0.2, 0, y0 + 0.001, 0.24);
    const pk = R.p(0, y0, 0.24);
    if (D >= 1) { k.zyl(weiss, 0.05, 0.03, pk.x, y0, pk.z, 14); k.zyl(MM.flach(), 0.04, 0.032, pk.x, y0, pk.z, 14); }
    if (lvl >= 4) { k.zyl(gold, 0.012, 0.06, pk.x, y0 + 0.02, pk.z, 8); k.kugel(MM.goldHell(), 0.018, pk.x, y0 + 0.09, pk.z); if (D >= 2) k.kegel(mat("fontaene", { color: "#e8ffff", transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false, emissive: "#bff7ff", emissiveIntensity: 0.2 }), 0.02, 0.07, pk.x, y0 + 0.1, pk.z, 8); }
    if (D >= 1) for (const s of [-1, 1]) { const q = R.p(s * 0.24, y0, 0.24); k.torus(F(s > 0 ? "#ff7fb0" : "#ffd84a"), 0.022, 0.008, q.x, y0 + 0.026, q.z, PI / 2, 0, 0, 10); }
    // Liegen und Palmen
    for (let i = 0; i < (D ? 4 : 2); i++) { const q = R.p(-0.27 + i * 0.18, y0, 0.4); k.box(F("#ffffff"), 0.05, 0.012, 0.09, q.x, y0, q.z, PI / 4); k.box(F(i % 2 ? "#4fe0d8" : "#ff9e8f"), 0.045, 0.006, 0.08, q.x, y0 + 0.012, q.z, PI / 4); }
    for (const s of [-1, 1]) { const q = R.p(s * 0.42, 0, 0.2); k.palme(q.x, q.z, 0.75, y0); }
    if (lvl >= 2 && D >= 1) for (const s of [-1, 1]) { const q = R.p(s * 0.46, 0, -0.02); k.palme(q.x, q.z, 0.6, y0); }
    k.schild("Atlantis-Palast", "#ff7f6e", 0.36, y0, 0.36, 0.26, PI / 4, { verh: 0.22 });
    if (lvl >= 5) { const c = R.p(0, yP + Ht + 0.044, wB); kroneAn(k, c.x, c.y, c.z, 1.2); }
  }

  // ---------- Palmen-Insel: Royal-Palast – weiße Bauklotz-Kästen, versetzt gestapelt, oben ein Himmels-Pool ----------
  function royalPalast(k, def, lvl) {
    const D = k.D, y0 = 0.05, n = [6, 7, 8, 9, 10][lvl - 1], hb = 0.075;
    sockel(k, "#f2fbff");
    k.box(F("#e6f8ff"), 0.92, 0.01, 0.92, 0, 0.04, 0);
    const R = rahmen(k, 0, 0, 0, PI / 4), wB = -0.12;
    const weiss = MM.weiss(), gold = MM.gold(), glas = FG("#7fd8f0"), gruen = F("#5fd36b"), creme = F("#fff6e0");
    R.box(weiss, 0.9, 0.05, 0.34, 0, y0, wB);
    R.box(gold, 0.92, 0.01, 0.35, 0, y0 + 0.05, wB);
    const yP = y0 + 0.06, versatz = [0, 0.05, -0.04, 0.06, -0.03, 0.04, -0.06, 0.03, -0.05, 0.02];
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const quer = (i + (s > 0 ? 1 : 0)) % 2 === 0, su = quer ? 0.3 : 0.2, sw = quer ? 0.2 : 0.3;
        const u = s * 0.25 + s * versatz[i], y = yP + i * hb;
        R.box(i % 3 === 1 ? creme : weiss, su, hb - 0.006, sw, u, y, wB);
        R.box(glas, su - 0.03, hb * 0.5, 0.006, u, y + hb * 0.2, wB + sw / 2 + 0.001);
        if (D >= 1) R.box(glas, 0.006, hb * 0.5, sw - 0.03, u + s * (su / 2 + 0.001), y + hb * 0.2, wB);
        R.box(gold, su + 0.004, 0.006, sw + 0.004, u, y + hb - 0.006, wB);
        if (D >= 1 && i % 2 === 1) R.box(gruen, su * 0.5, 0.012, 0.03, u, y + hb, wB + sw / 2 - 0.02);
      }
    }
    // Himmelsbrücke mit Pool ganz oben
    const yT = yP + n * hb;
    R.box(weiss, 0.86, 0.07, 0.24, 0, yT, wB);
    R.box(glas, 0.8, 0.03, 0.006, 0, yT + 0.02, wB + 0.121);
    R.box(gold, 0.88, 0.01, 0.25, 0, yT + 0.07, wB);
    R.box(MM.wasser(), 0.78, 0.014, 0.18, 0, yT + 0.072, wB);
    if (D >= 1) for (const s of [-1, 1]) { const q = R.p(s * 0.36, yT + 0.08, wB); k.palme(q.x, q.z, 0.35, q.y); }
    const kp = R.p(0, yT + 0.09, wB); k.funkel.push([kp.x, kp.y + 0.06, kp.z]);
    // kleine Brücke in der Mitte (ab Stufe 3)
    if (lvl >= 3) { const ym = yP + Math.floor(n / 2) * hb; R.box(weiss, 0.3, 0.05, 0.14, 0, ym, wB); R.box(glas, 0.26, 0.025, 0.006, 0, ym + 0.012, wB + 0.071); }
    // Pool und Liegen davor
    R.box(weiss, 0.64, 0.02, 0.22, 0, y0, 0.26);
    R.box(MM.wasser(), 0.6, 0.022, 0.18, 0, y0 + 0.001, 0.26);
    if (D >= 1) for (const s of [-1, 1]) { const q = R.p(s * 0.22, y0, 0.26); k.torus(F(s > 0 ? "#ff7fb0" : "#ffd84a"), 0.02, 0.007, q.x, y0 + 0.026, q.z, PI / 2, 0, 0, 10); }
    for (let i = 0; i < (D ? 4 : 2); i++) { const q = R.p(-0.27 + i * 0.18, y0, 0.41); k.box(F("#ffffff"), 0.05, 0.012, 0.09, q.x, y0, q.z, PI / 4); k.box(F(i % 2 ? "#4fe0d8" : "#7fb5ff"), 0.045, 0.006, 0.08, q.x, y0 + 0.012, q.z, PI / 4); }
    for (const s of [-1, 1]) { const q = R.p(s * 0.43, 0, 0.22); k.palme(q.x, q.z, 0.7, y0); }
    k.schild("Royal-Palast", "#16b5b0", 0.36, y0, 0.36, 0.26, PI / 4, { verh: 0.22 });
    if (lvl >= 5) kroneAn(k, kp.x, kp.y + 0.02, kp.z, 1.1);
  }

  // ---------- Palmen-Insel: Welt-Dorf – bunter Markt mit Pavillons aus vielen Ländern ----------
  function lampions(k, n, a, b, sag) {
    const p = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) { const q = p((i + 0.5) / n); k.kugel(F(["#ff5d8f", "#ffb020", "#ffd84a", "#ff7fb0"][i % 4]), 0.013, q[0], q[1] - 0.012, q[2], 1.25, 1, 8); if (k.D >= 1) k.zyl(MM.goldHell(), 0.007, 0.006, q[0], q[1] + 0.003, q[2], 6); }
    for (let i = 0; i < (k.D ? 4 : 2); i++) { const P = p(i / (k.D ? 4 : 2)), Q = p((i + 1) / (k.D ? 4 : 2)); rohr(k, MM.weiss(), P[0], P[1], P[2], Q[0], Q[1], Q[2], 0.0016, 4); }
  }
  function wimpel(k, n, a, b, sag) {
    const p = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    const ry = Math.atan2(b[0] - a[0], b[2] - a[2]) + PI / 2;
    for (let i = 0; i < n; i++) { const q = p((i + 0.5) / n); k.geo(F(REGENBOGEN[i % REGENBOGEN.length]), k.G.kegel(3), mx(q[0], q[1], q[2], 0.016, 0.035, 0.004, PI, ry, 0)); }
    for (let i = 0; i < (k.D ? 4 : 2); i++) { const P = p(i / (k.D ? 4 : 2)), Q = p((i + 1) / (k.D ? 4 : 2)); rohr(k, MM.weiss(), P[0], P[1], P[2], Q[0], Q[1], Q[2], 0.0016, 4); }
  }
  function marktstand(k, x, z, ry, f1, f2, y0) {
    const c = Math.cos(ry), s = Math.sin(ry), P = (u, w) => [x + u * c + w * s, z - u * s + w * c];
    k.box(MM.weiss(), 0.13, 0.05, 0.07, x, y0, z, ry);
    k.box(F(f2), 0.135, 0.012, 0.075, x, y0 + 0.05, z, ry);
    for (const [u, w] of [[-0.06, -0.03], [0.06, -0.03], [-0.06, 0.03], [0.06, 0.03]]) { const p = P(u, w); k.zyl(MM.weiss(), 0.004, 0.13, p[0], y0, p[1], 4); }
    for (let i = 0; i < 4; i++) { const u = -0.054 + i * 0.036, p = P(u, 0.005); k.box(F(i % 2 ? "#ffffff" : f1), 0.036, 0.005, 0.11, p[0], y0 + 0.13, p[1], ry, 0.25); }
    if (k.D >= 1) for (let i = 0; i < 4; i++) { const p = P(-0.045 + i * 0.03, 0.015); k.kugel(F(["#ff5d5d", "#ffd84a", "#5fd36b", "#ff9f43"][i]), 0.011, p[0], y0 + 0.072, p[1], 1, 1, 6); }
  }
  function weltDorf(k, def, lvl) {
    const D = k.D, y0 = 0.05;
    sockel(k, "#fff3d6");
    k.box(F("#ffeab8"), 0.92, 0.01, 0.92, 0, 0.04, 0);
    if (D >= 1) { k.zyl(F("#ffffff"), 0.16, 0.004, 0.04, y0, 0.04, 24); k.zyl(F("#bff6f2"), 0.12, 0.005, 0.04, y0, 0.04, 24); }
    // Pavillon mit Kuppel (hinten links)
    { const px = -0.24, pz = -0.24;
      k.zyl(MM.weiss(), 0.13, 0.17, px, y0, pz, 8);
      for (const ry of [PI / 4 - 0.4, PI / 4 + 0.4]) bogenFenster(k, FG("#16b5b0"), px + Math.sin(ry) * 0.123, y0, pz + Math.cos(ry) * 0.123, 0.05, 0.08, ry, MM.gold());
      k.zyl(MM.gold(), 0.135, 0.014, px, y0 + 0.17, pz, 8);
      k.zyl(MM.weiss(), 0.1, 0.03, px, y0 + 0.184, pz, 16);
      k.halb(MM.tuerkisHell(), 0.1, px, y0 + 0.214, pz, 1.15);
      k.zyl(MM.gold(), 0.005, 0.06, px, y0 + 0.32, pz, 5); k.kugel(MM.goldHell(), 0.014, px, y0 + 0.385, pz);
      k.funkel.push([px, y0 + 0.4, pz]); }
    // Pagode (ab Stufe 2, hinten rechts)
    if (lvl >= 2) { const px = 0.24, pz = -0.27; let y = y0;
      for (let i = 0; i < (lvl >= 4 ? 3 : 2); i++) {
        const b = 0.15 - i * 0.03;
        k.box(F(i ? "#ffffff" : "#ff5d5d"), b * 0.7, 0.07, b * 0.7, px, y, pz); y += 0.07;
        k.dach(FG("#ff5d8f"), b * 1.35, 0.05, b * 1.35, px, y, pz);
        k.box(MM.gold(), b * 1.0, 0.008, b * 1.0, px, y, pz); y += 0.035;
      }
      k.zyl(MM.gold(), 0.005, 0.07, px, y, pz, 5); k.kugel(MM.goldHell(), 0.012, px, y + 0.07, pz);
      if (D >= 1) for (const s of [-1, 1]) k.kugel(F("#ff5d5d"), 0.016, px + 0.065, y0 + 0.05, pz + s * 0.04, 1.3, 1, 8); }
    // Windmühle (ab Stufe 3, links vorne)
    if (lvl >= 3) { const px = -0.3, pz = 0.16, hm = 0.26;
      k.konus(MM.weiss(), 0.075, 0.65, hm, px, y0, pz, D ? 12 : 8);
      k.box(FG("#7fb5ff"), 0.03, 0.06, 0.005, px + 0.05, y0, pz + 0.05, PI / 4);
      k.kegel(FG("#7fb5ff"), 0.06, 0.08, px, y0 + hm, pz, D ? 12 : 8);
      const hx = px + 0.055, hz = pz + 0.055, hy = y0 + hm - 0.01;
      k.kugel(MM.gold(), 0.014, hx, hy, hz);
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * TAU + 0.35, ox = -Math.sin(a) * 0.062, oy = Math.cos(a) * 0.062;
        k.geo(MM.weiss(), k.G.box, mx(hx + 0.707 * ox + 0.004, hy + oy, hz - 0.707 * ox + 0.004, 0.032, 0.11, 0.004, 0, PI / 4, a));
        k.geo(F(i % 2 ? "#ff7fb0" : "#ffd84a"), k.G.box, mx(hx + 0.707 * ox + 0.008, hy + oy, hz - 0.707 * ox + 0.008, 0.022, 0.095, 0.003, 0, PI / 4, a));
      }
      if (D >= 1) for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; k.kugel(F(["#ff5d8f", "#ffd84a", "#b48cff", "#ff9f43"][i]), 0.014, px + Math.cos(a) * 0.1, y0 + 0.01, pz + Math.sin(a) * 0.1, 0.8); } }
    // Marktstände
    const staende = [[0.06, -0.1, 0, "#ff5d8f", "#ffd84a"], [0.34, 0.0, -PI / 2, "#4fe0d8", "#ff9f43"], [-0.08, 0.32, PI / 2 + PI / 2, "#b48cff", "#5fd36b"], [0.2, 0.18, PI / 4, "#ff9f43", "#7fb5ff"], [-0.1, 0.12, -PI / 4, "#5fd36b", "#ff7fb0"]];
    staende.slice(0, [2, 3, 3, 4, 5][lvl - 1]).forEach(([x, z, ry, a, b]) => marktstand(k, x, z, ry, a, b, y0));
    // Lampion- und Wimpelketten zwischen Masten
    const masten = [[-0.42, -0.02], [0.02, -0.42], [0.42, 0.06], [0.06, 0.42]];
    masten.forEach(([x, z]) => { k.zyl(MM.weiss(), 0.006, 0.3, x, y0, z, 6); k.kugel(MM.gold(), 0.012, x, y0 + 0.31, z); });
    const mh = y0 + 0.29;
    wimpel(k, D ? 10 : 6, [masten[0][0], mh, masten[0][1]], [masten[1][0], mh, masten[1][1]], 0.05);
    lampions(k, D ? 8 : 5, [masten[1][0], mh, masten[1][1]], [masten[2][0], mh, masten[2][1]], 0.06);
    if (lvl >= 4) { lampions(k, D ? 8 : 5, [masten[2][0], mh, masten[2][1]], [masten[3][0], mh, masten[3][1]], 0.06); wimpel(k, D ? 10 : 6, [masten[3][0], mh, masten[3][1]], [masten[0][0], mh, masten[0][1]], 0.05); }
    // Eingangstor mit Schild
    { const tx = 0.3, tz = 0.3, c = Math.cos(PI / 4), s = -Math.sin(PI / 4);
      for (const q of [-1, 1]) { const x = tx + q * c * 0.16, z = tz + q * s * 0.16; k.zyl(FG("#16b5b0"), 0.016, 0.2, x, y0, z, 10); k.kegel(MM.gold(), 0.022, 0.04, x, y0 + 0.2, z, 10); }
      k.box(MM.gold(), 0.34, 0.014, 0.02, tx, y0 + 0.2, tz, PI / 4);
      k.schild("Welt-Dorf", "#ff5d8f", tx + 0.004, y0 + 0.13, tz + 0.004, 0.26, PI / 4, { verh: 0.25 }); }
    // Riesen-Globus in der Mitte (ab Stufe 4)
    if (lvl >= 4) { const gx = 0.04, gz = 0.04;
      k.zyl(MM.weiss(), 0.05, 0.04, gx, y0, gz, 14); k.konus(MM.gold(), 0.03, 0.6, 0.08, gx, y0 + 0.04, gz, 10);
      k.kugel(MM.tuerkisHell(), 0.09, gx, y0 + 0.21, gz, 1, 1, D ? 20 : 12);
      if (D >= 1) [[0.6, 0.3], [2.2, -0.2], [3.6, 0.5], [5.0, -0.4], [1.2, -0.6]].forEach(([a, b]) => k.ellip(F("#5fd36b"), 0.035, 0.03, 0.022, gx + Math.cos(a) * Math.cos(b) * 0.085, y0 + 0.21 + Math.sin(b) * 0.085, gz + Math.sin(a) * Math.cos(b) * 0.085, 0, -a, b, 8));
      k.torus(MM.gold(), 0.11, 0.006, gx, y0 + 0.21, gz, PI / 2 - 0.4, PI / 4, 0, D ? 28 : 16);
      if (lvl >= 5) kroneAn(k, gx, y0 + 0.3, gz, 0.85); else k.funkel.push([gx, y0 + 0.32, gz]); }
    k.palme(0.42, -0.42, 0.7, y0);
    if (D >= 1) k.palme(-0.42, 0.42, 0.6, y0);
  }

  // ---------- Palmen-Insel: Lagunen-Wasserpark – hoher Rutschenturm, bunte Röhren, Wellenbecken ----------
  function lagunenWasserpark(k, def, lvl) {
    const D = k.D, y0 = 0.04, Ht = 0.5 + 0.09 * lvl, tx = -0.25, tz = -0.25;
    sockel(k, "#fff6dc");
    k.box(MM.sandHell(), 0.92, 0.01, 0.92, 0, y0, 0);
    // Wellenbecken (diagonal, zur Kamera hin)
    const lx = 0.13, lz = 0.13, rot = PI / 4;
    k.geo(MM.sand(), k.G.zyl(32), mx(lx, y0, lz, 0.42, 0.012, 0.3, 0, rot));
    k.geo(MM.weiss(), k.G.zyl(32), mx(lx, y0, lz, 0.38, 0.02, 0.26, 0, rot));
    k.geo(MM.flach(), k.G.zyl(32), mx(lx, y0, lz, 0.355, 0.022, 0.235, 0, rot));
    k.geo(MM.wasser(), k.G.zyl(32), mx(lx + 0.04, y0, lz + 0.04, 0.27, 0.024, 0.17, 0, rot));
    const wl = [4, 6, 7][D];
    for (let i = 0; i < wl; i++) { const t = (i + 0.5) / wl - 0.5, x = lx + t * 0.42, z = lz + t * 0.42; k.geo(F("#ffffff"), k.G.box, mx(x, y0 + 0.025, z, 0.008, 0.003, 0.3 - Math.abs(t) * 0.36, 0, rot)); }
    // Rutschenturm
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    legs.forEach(([sx, sz]) => k.zyl(MM.gold(), 0.009, Ht, tx + sx * 0.075, y0, tz + sz * 0.075, 6));
    const eb = [0.36, 0.7, 1].filter((f, i) => i < 2 || lvl >= 2);
    eb.forEach(f => { const y = y0 + Ht * f; k.box(MM.tuerkis(), 0.19, 0.02, 0.19, tx, y - 0.02, tz); k.box(MM.weiss(), 0.19, 0.03, 0.006, tx, y, tz + 0.093); k.box(MM.weiss(), 0.006, 0.03, 0.19, tx + 0.093, y, tz); });
    // Treppe im Zickzack
    if (D >= 1) for (let i = 0; i < 6; i++) { const t = i / 6, y = y0 + Ht * t; k.box(F("#ffd84a"), 0.07, 0.008, 0.03, tx - 0.11, y, tz - 0.05 + (i % 2) * 0.1, 0, (i % 2 ? -1 : 1) * 0.5); }
    // Dach: gestreiftes Zelt
    const yd = y0 + Ht;
    for (const [sx, sz] of legs) k.zyl(MM.weiss(), 0.004, 0.1, tx + sx * 0.085, yd, tz + sz * 0.085, 4);
    k.kegel(FG("#ff5d8f"), 0.15, 0.1, tx, yd + 0.1, tz, D ? 12 : 8);
    if (D >= 1) k.kegel(F("#ffffff"), 0.155, 0.02, tx, yd + 0.1, tz, D ? 12 : 8);
    k.zyl(MM.gold(), 0.004, 0.06, tx, yd + 0.2, tz, 5); k.kugel(MM.goldHell(), 0.016, tx, yd + 0.26, tz);
    k.funkel.push([tx, yd + 0.28, tz]);
    // Röhrenrutschen
    const rr = 0.024;
    const kette = (pkt, farbe) => { for (let i = 0; i < pkt.length - 1; i++) { rohr(k, FG(farbe), ...pkt[i], ...pkt[i + 1], rr); if (D >= 1) k.kugel(FG(farbe), rr, ...pkt[i + 1], 1, 1, 8); } k.kugel(F("#ffffff"), 0.03, ...pkt[pkt.length - 1], 0.4, 1, 8); };
    const nn = [8, 14, 20][D];
    // 1) gelbe Spirale um den Turm
    { const p = [], y1 = y0 + Ht * 0.7; for (let i = 0; i <= nn; i++) { const t = i / nn, a = PI * 0.25 + t * TAU * 1.5; p.push([tx + Math.cos(a) * 0.16, y1 - t * (y1 - y0 - 0.06), tz + Math.sin(a) * 0.16]); } p.push([tx + 0.25, y0 + 0.04, tz + 0.2]); kette(p, "#ffd84a"); }
    // 2) pinke Wellenrutsche vom Dach ins Becken (ab Stufe 1)
    { const p = [], y1 = yd - 0.01; for (let i = 0; i <= nn; i++) { const t = i / nn; const q = Math.sin(t * TAU) * 0.15; p.push([tx + 0.1 + t * 0.36 + q * 0.707, y1 - t * (y1 - y0 - 0.05), tz + 0.06 + t * 0.38 - q * 0.707]); } kette(p, "#ff5d8f"); }
    // 3) türkiser Trichter (ab Stufe 3)
    if (lvl >= 3) { const fx = 0.28, fz = -0.26, fy = y0 + 0.16;
      for (const [sx, sz] of [[-1, 0], [1, 0], [0, 1]]) k.zyl(MM.weiss(), 0.006, 0.16, fx + sx * 0.06, y0, fz + sz * 0.06, 4);
      k.konus(FG("#4fe0d8"), 0.04, 3.0, 0.08, fx, fy, fz, D ? 18 : 10);
      k.torus(MM.gold(), 0.12, 0.008, fx, fy + 0.08, fz, PI / 2, 0, 0, D ? 24 : 14);
      const p = [[tx + 0.09, y0 + Ht * 0.36 + 0.03, tz - 0.02], [0.02, fy + 0.12, -0.3], [fx - 0.1, fy + 0.1, fz]]; kette(p, "#4fe0d8");
      const q = [[fx, fy, fz], [fx + 0.02, y0 + 0.08, fz + 0.18], [0.3, y0 + 0.04, 0.0]]; kette(q, "#4fe0d8"); }
    // 4) lila Steil-Rutsche (ab Stufe 4)
    if (lvl >= 4) { const p = [], y1 = y0 + Ht - 0.01; for (let i = 0; i <= 6; i++) { const t = i / 6; const q = Math.sin(t * PI) * 0.1; p.push([tx - 0.06 + t * 0.26 - q, y1 - (y1 - y0 - 0.05) * Math.pow(t, 0.8), tz + 0.1 + t * 0.4 + q]); } kette(p, "#b48cff"); }
    // Schwimmreifen, Liegen, Schirme, Palmen
    if (D >= 1) for (let i = 0; i < 4; i++) k.torus(F(REGENBOGEN[i * 2]), 0.026, 0.009, lx - 0.08 + i * 0.07, y0 + 0.028, lz + 0.1 - i * 0.05, PI / 2, 0, 0, 10);
    for (let i = 0; i < (D ? 3 : 2); i++) { const x = 0.42, z = -0.06 + i * 0.12; k.box(F("#ffffff"), 0.05, 0.012, 0.1, x, y0, z); k.box(F(REGENBOGEN[i * 2 + 1]), 0.045, 0.006, 0.09, x, y0 + 0.012, z); }
    sonnenschirm(k, 0.4, 0.4, 0.18, "#ffd84a");
    if (lvl >= 2) sonnenschirm(k, -0.38, 0.38, 0.18, "#4fe0d8");
    k.palme(-0.42, 0.1, 0.7, y0); if (D >= 1) k.palme(0.1, -0.42, 0.7, y0);
    k.schild("Lagunen-Park", "#16b5b0", 0.1, y0, 0.42, 0.26, 0, { verh: 0.24 });
    if (lvl >= 5) kroneAn(k, tx, yd + 0.2, tz, 0.9);
  }

  // ---------- Verzeichnis ----------
  const MODELLE = {
    sushi_restaurant: sushiRestaurant,
    salmegg_restaurant: salmeggRestaurant,
    kino,
    tennisplatz, waffelhuette, jugendstilbad,
    restaurant_bonamia: restaurantBonamia,
    nana_princess: nanaPrincess,
    flughafen_terminal: flughafen,
    taj_hotel: tajHotel,
    eisdiele, karussell, aquarium, wasserpark, achterbahn,
    raketen_startplatz: raketenStartplatz,
    spiral_turm: spiralTurm, kristall_turm: kristallTurm, zwillingstuerme, gold_nadel: goldNadel,
    segel_hotel: segelHotel,
    atlantis_palast: atlantisPalast, royal_palast: royalPalast, welt_dorf: weltDorf, lagunen_wasserpark: lagunenWasserpark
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
    return { gruppe, top: Math.max(0.2, k.top), funkel: k.funkel, nachtMats: mats.filter(m => m.userData.nachtStark), mats, dreh: k.dreh };
  }
  function aufraeumen() {
    matCache.forEach(m => m.dispose && m.dispose()); matCache.clear();
    texCache.forEach(t => t.dispose()); texCache.clear();
    geoCache.forEach(g => g.dispose()); geoCache.clear();
    nachtListe.length = 0;
  }
  window.LC_WAHRZEICHEN3D = { hat, bauen, zielBauen, aufraeumen, ids: Object.keys(MODELLE) };
})();
