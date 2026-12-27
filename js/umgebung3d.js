/* LeonCity – Umgebung 3D (three.js r128): Boden und Natur für die 3D-Stadt.  window.LC_UMGEBUNG
 * Eigenständiges Modul: ändert keine anderen Dateien, braucht nur window.THREE. Alle Texturen entstehen zur Laufzeit
 * (Canvas / DataTexture), keine Bilddateien. Maßstab wie render3d.js: 1 Feld = 1 Einheit = 12,5 m, METER = 0,08.
 * Jede Funktion nimmt opts.detail = "niedrig" | "hoch" | "ultra" (Standard "hoch").
 *
 * ---------- API ----------
 *   LC_UMGEBUNG.texturen(opts)            -> { pflaster, asphalt, sand, gras, holz, platten }: je { map, normalMap|null }
 *                                            (Canvas, kachelbar; 1 Kachel = 3,125 m; normalMap nur auf Ultra)
 *   LC_UMGEBUNG.material(art, opts)       -> MeshStandardMaterial mit dieser Textur (opts.kachel = Welt-Einheiten pro Kachel
 *                                            bei Geometrien mit Welt-UVs, z. B. ExtrudeGeometry; Standard 0.25)
 *   LC_UMGEBUNG.boden(opts{N, span})      -> { mesh, material, malen(welt, extra) }  Insel-Boden: Gehwegplatten, Asphalt mit
 *                                            Körnung, goldener Sand mit Rippeln, Rasen-Streifen, Holz-Promenade, Bauland-Platten.
 *                                            Eine Fläche, ein Shader mischt die Detail-Texturen über Masken (Ultra: + Normalen).
 *   LC_UMGEBUNG.palmen(pos, opts)         -> Group (InstancedMesh, 1 Draw Call; mit opts.nah 2 = Nah/Fern-LOD) mit
 *                                            update(t), setMatrixAt(i, m), count (get/set), instanceMatrix.needsUpdate,
 *                                            castShadow/receiveShadow (an alle Kinder). pos = [[x, z, s, y0?, ry?], ...]
 *                                            Palme: gebogener Ringstamm, 8/10/12 hängende Wedel mit Fiederblättern
 *                                            (alpha-getestete Atlas-Textur), Kokosnüsse, Wind im Vertex-Shader.
 *   LC_UMGEBUNG.palmeGeo(opts)            -> BufferGeometry mit Vertex-Farben (ohne Textur) für Kit/M.vc (Dachgärten)
 *   LC_UMGEBUNG.beetGeo(opts)             -> BufferGeometry: türkiser Pflanzkübel mit Bougainvillea, gelben/weißen Blüten
 *   LC_UMGEBUNG.pflanzen(liste, opts)     -> Group mit je einem InstancedMesh pro Art, update(t)
 *                                            liste = { beete:[[x,z,ry,s]], buesche:[[x,z,s]], hecken:[[x1,z1,x2,z2]],
 *                                                      grasbueschel:[[x,z,s]], blumen:[[x,z,s]] }
 *   LC_UMGEBUNG.bepflanzen(welt, opts)    -> liste (wie oben, ohne beete) automatisch aus der Welt: Bougainvillea-Büsche am
 *                                            Promenadenrand, Hecken am Inselrand, Strandgras, Blumen an den Gehwegstreifen.
 *                                            opts: { N, frei(x,z) -> bool, belegt: [[x,z,r]] }
 *   LC_UMGEBUNG.duenen(felder, opts)      -> Mesh (alle Felder in EINER Geometrie) mit neu(felder). felder:
 *                                            { x, z, r, h, y0 } runde Dünenfelder  |  { zellen: [[i,j]], h, y0 } Feld-Raster
 *   LC_UMGEBUNG.duenenZellen(welt, N)     -> [[i,j]] gesperrte Nicht-Straßen-Felder (für { zellen })
 *   LC_UMGEBUNG.strand(opts)              -> Mesh: animierte Schaumkante + Wasserfilm + nasser Sand (1 Draw Call)
 *                                            opts.formen = [{ typ:"rundrechteck", x0,z0,x1,z1,r } | { typ:"kreis", x,z,r }
 *                                                          | { typ:"pfad", punkte:[[x,z],...] } (geschlossen, Fase wie die Insel)]
 *   LC_UMGEBUNG.update(dt, t)             -> Wind und Schaum (einmal pro Bild)
 *   LC_UMGEBUNG.wind(staerke)             -> Windstärke 0..2 (Standard 1)
 *   LC_UMGEBUNG.tageszeit({ nacht, gold })-> Schaumfarbe passend zur Tageszeit
 *   LC_UMGEBUNG.info()                    -> { drawCalls, dreiecke, teile:[{name, drawCalls, dreiecke}] } (ohne Schatten-Pass)
 *
 * ---------- Einbau in js/render3d.js (genaue Stellen) ----------
 *   Allgemein (nach const FONT): const UG = window.LC_UMGEBUNG; let UB = null;
 *     const UGD0 = () => { try { return ultraFaehig() ? "ultra" : "hoch"; } catch (e) { return "hoch"; } };
 *     (beim Aufbau ist UQ.an noch false, daher ultraFaehig(); unten steht UGD0 kurz für UGD0(). Alle Aufrufe mit if (UG) absichern.)
 *   1) grundGeos(): statt der Kit-Palme  ->  G.palme = UG.palmeGeo({ detail: UGD0 });
 *      (k.palme(...) bleibt unverändert, nutzt G.palme mit M.vc; gleiche Größe: Höhe ≈ 0,62·s)
 *   2) palmenUndLampen(welt): statt  const pm = new THREE.InstancedMesh(G.palme, M.vc, palmenPos.length); pm.setMatrixAt(...)
 *        const pm = UG.palmen(palmenPos, { detail: UGD0, nah: { x: N / 2, z: N / 2, r: N * 0.9 } });
 *      Rest bleibt: pm.castShadow = true; scene.add(pm); palmenIM = pm;  (palmenAusweichen nutzt setMatrixAt /
 *      instanceMatrix.needsUpdate, dekoQualitaet nutzt count – beides unterstützt die Gruppe)
 *   3) inselBauen(): statt bodenCanvas/bodenTex/top:
 *        if (UG) { UB = UG.boden({ N, span: B_SPAN(), detail: UGD0 }); scene.add(UB.mesh); return; }
 *      (Sandsockel darunter bleibt einfarbig; UG.material("sand", ...) passt für waagrechte Flächen mit Welt-UVs, z. B. Sandscheiben)
 *   4) bodenMalen(welt): ganz am Anfang
 *        if (UB) { UB.malen(welt, { plaetze: [[4.5, N + 0.75, 0.62, "#ffd166"], [...BRUNNEN2(), 0.48, "#2fc4bc"]] }); return; }
 *   5) sperrDeko(welt): statt der Kit-Halbkugeln (duenenInsel = k.bauen(false))
 *        duenenInsel = UG.duenen([{ zellen: UG.duenenZellen(welt, N), h: 0.11 }], { detail: UGD0 }); scene.add(duenenInsel);
 *   6) duenenBauen(): statt feld(...)/k.bauen  ->  scene.add(UG.duenen([{ x: L[0], z: L[1], r: 3.6, h: 0.45, y0: -0.17 },
 *        { x: Rr[0], z: Rr[1], r: 3.6, h: 0.45, y0: -0.17 }, { x: fl1[0], z: fl1[1], r: 8, h: 0.7, y0: -0.03 },
 *        { x: fl2[0], z: fl2[1], r: 8, h: 0.7, y0: -0.03 }], { detail: UGD0 }));   (Sandscheiben + Palmen bleiben)
 *   7) meerBauen() (nach der Brandung) oder aufbauen() nach effekteBauen():
 *        scene.add(UG.strand({ N, detail: UGD0, formen: [{ typ: "rundrechteck", x0: -1.2, z0: -1.2, x1: N + 1.2, z1: N + 1.2, r: 1.1 },
 *          { typ: "kreis", x: -2.8, z: 17.5, r: 4.4 }, { typ: "kreis", x: 17.5, z: -2.8, r: 4.4 }] }));
 *   8) dekoBauen(welt): const beetG = UG.beetGeo({ detail: UGD0 });  (statt fk.nurGeo(); gleiche Grundfläche r ≈ 0,085)
 *      nach scene.add(fIM):
 *        const fr = (x, z) => !(Math.abs(x - 4.5) < 0.9 || Math.abs(z - 4.5) < 0.9) && ![[...LAMBO_P(), 0.9], [...FLAGGE_P(), 0.7],
 *          [...BRUNNEN2(), 0.75], [4.5, N + 0.75, 1.0]].some(([a, b, r]) => Math.hypot(x - a, z - b) < r);   (= Sperr-Prüfung aus ringPunkte)
 *        scene.add(UG.pflanzen(UG.bepflanzen(welt, { N, detail: UGD0, frei: fr,
 *          belegt: palmenPos.map(([x, z]) => [x, z, 0.1]).concat(beete.map(([x, z]) => [x, z, 0.1])) }), { detail: UGD0 }));
 *   9) szene(), direkt vor  ups.forEach(f => f(dt, t)):   UG.update(dt, t);
 *      tageszeit(), am Ende:                              UG.tageszeit({ nacht, gold });
 *   Detail-Stufe wechseln (Ultra an/aus) = neu bauen; alle Teile sind billig zu erzeugen (Texturen werden gecacht).
 *
 * ---------- Budget (alle Teile zusammen, ohne Schatten-Pass) ----------
 *   Ultra ≤ 40 Draw Calls / ≤ 250k Dreiecke; Hoch ≈ die Hälfte; Niedrig ≈ ein Viertel (LC_UMGEBUNG.info() misst).
 *   Draw Calls: Boden 1, Dünen 1–2, Strand 1, Palmen 1–2, Beete 1, Büsche 1, Hecken 1, Gras 1, Blumen 1  => 9–11.
 *   Gemessen (Insel N = 10, 130 Palmen inkl. Festland, alle Teile): Ultra 11 DC / ~199k Dreiecke, Hoch 11 DC / ~100k,
 *   Niedrig 9 DC / ~51k. Schatten-Pass zusätzlich: Palmen, Büsche, Hecken, Beete, Dünen (Hoch/Ultra) = +5–6 Draw Calls.
 * Farben: hell und bunt (goldener Sand, Türkis, Gold, Bougainvillea-Pink), keine dunklen oder schlammigen Töne.
 */
(function () {
  "use strict";
  const THREE = window.THREE;
  if (!THREE) { console.warn("LC_UMGEBUNG: three.js fehlt"); return; }
  const PI = Math.PI, TAU = PI * 2;
  const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, x) => { const t = klemme((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  const hex3 = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  function stufe(o) { const d = (o && o.detail) || "hoch"; return d === "ultra" ? 2 : d === "niedrig" ? 0 : 1; }
  const sel = (st, a) => a[st];
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  // ---------- Rauschen (kachelbar) ----------
  function hash2(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vn(x, y, px, py, s) {   // Value-Noise mit Periode px/py (Gitterpunkte)
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    const a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(u, v, p, okt, s) { let r = 0, a = 0.5, n = 0; for (let o = 0; o < okt; o++) { r += a * vn(u * p, v * p, p, p, s + o * 7); n += a; a *= 0.5; p *= 2; } return r / n; }
  const rausch = (x, z, s) => vn(x, z, 1 << 20, 1 << 20, s);   // nicht kachelbar, für Welt-Koordinaten

  // ---------- Muster: Höhe h (0..1) und Ton t pro Pixel; u, v in [0,1), 1 Kachel = 3,125 m ----------
  const GEN = {
    asphalt(u, v, S, o) {
      const n1 = fbm(u, v, 8, 3, 11), g = vn(u * S / 2, v * S / 2, S / 2, S / 2, 12), g2 = vn(u * S / 4, v * S / 4, S / 4, S / 4, 14);
      const st = sstep(0.74, 0.8, vn(u * 96, v * 96, 96, 96, 13));
      o[0] = 0.48 + 0.24 * (g - 0.5) + 0.16 * (g2 - 0.5) + 0.12 * (n1 - 0.5) + 0.28 * st * g2; o[1] = n1;
    },
    pflaster(u, v, S, o) {
      const R = 6, fy0 = v * R, row = Math.floor(fy0), fy = fy0 - row, xx = u * R + (row % 2) * 0.5, col = Math.floor(xx), fx = xx - col;
      const d = Math.min(fx, 1 - fx, fy, 1 - fy), r = hash2(((col % R) + R) % R, row, 21), gr = vn(u * S / 2, v * S / 2, S / 2, S / 2, 22);
      if (d < 0.024) { o[0] = 0.12 + 0.06 * gr; o[1] = -1; return; }
      o[0] = 0.32 + 0.46 * sstep(0.024, 0.085, d) + 0.1 * (r - 0.5) + 0.1 * (gr - 0.5); o[1] = r;
    },
    gras(u, v, S, o) {
      const c = fbm(u, v, 8, 3, 31), b1 = vn(u * S / 2, v * S / 8, S / 2, S / 8, 32), b2 = vn(u * S / 8, v * S / 2, S / 8, S / 2, 33), b3 = vn(u * S / 3, v * S / 3, S / 3, S / 3, 34);
      o[0] = 0.3 * c + 0.7 * Math.max(b1, b2, b3 * 0.92); o[1] = c;
    },
    sand(u, v, S, o) {
      const w = fbm(u, v, 4, 3, 41), rip = v * 10 + (w - 0.5) * 1.7 + 0.12 * Math.sin(TAU * u * 2), f = rip - Math.floor(rip);
      const a = f < 0.7 ? f / 0.7 : (1 - f) / 0.3, s = a * a * (3 - 2 * a), g = vn(u * S / 2, v * S / 2, S / 2, S / 2, 42);
      o[0] = 0.2 + 0.52 * s + 0.2 * (g - 0.5) + 0.08 * w;
      o[1] = hash2(Math.floor(u * S), Math.floor(v * S), 43) > 0.996 ? 2 : s;
    },
    holz(u, v, S, o) {
      const B = 16, bv = v * B, b = Math.floor(bv), fy = bv - b, x2 = u * 2 + hash2(b, 0, 51), seg = Math.floor(x2), fx = x2 - seg;
      if (fy < 0.08 || fx < 0.006 || fx > 0.994) { o[0] = 0.06; o[1] = -1; return; }
      const kante = Math.min(sstep(0.08, 0.17, fy), sstep(0.0, 0.08, 1 - fy));
      const grain = vn(u * 8, v * B * 8, 8, B * 8, 52) * 0.6 + vn(u * 24, v * B * 16, 24, B * 16, 53) * 0.4, r = hash2(b, ((seg % 2) + 2) % 2, 54);
      o[0] = 0.42 + 0.3 * kante + 0.22 * (grain - 0.5) + 0.08 * (r - 0.5); o[1] = r;
    },
    platten(u, v, S, o) {
      const R = 3, fx = (u * R) % 1, fy = (v * R) % 1, d = Math.min(fx, 1 - fx, fy, 1 - fy), r = hash2(Math.floor(u * R), Math.floor(v * R), 61);
      const sp = vn(u * S / 2, v * S / 2, S / 2, S / 2, 62);
      if (d < 0.012) { o[0] = 0.15; o[1] = -1; return; }
      o[0] = 0.5 + 0.28 * sstep(0.012, 0.045, d) + 0.08 * (r - 0.5) + 0.12 * (sp - 0.5); o[1] = r;
    },
    makro(u, v, S, o) { o[0] = fbm(u, v, 4, 3, 71); o[1] = 0; }
  };
  const PAL = {
    asphalt: (h, t) => { let c = mix3(hex3("#7f89ab"), hex3("#adb5ce"), h); if (h > 0.62) c = mix3(c, hex3("#dde1ee"), (h - 0.62) * 2); return c; },
    pflaster: (h, t) => t < 0 ? hex3("#dcd4c6") : mix3(hex3("#ebe2cf"), hex3("#fcf8f1"), t).map(x => x * (0.9 + 0.18 * h)),
    gras: (h, t) => mix3(mix3(hex3("#2c9c45"), hex3("#7fdd62"), h), hex3("#b0e86e"), klemme((t - 0.45) * 0.8, 0, 0.4)),
    sand: (h, t) => t === 2 ? hex3("#fffbe8") : mix3(hex3("#f0be5f"), hex3("#ffe4a4"), h),
    holz: (h, t) => t < 0 ? hex3("#dfa75c") : mix3(hex3("#ecb86c"), hex3("#fbdb9f"), klemme(0.3 + 0.7 * h + (t - 0.5) * 0.2, 0, 1)),
    platten: (h, t) => t < 0 ? hex3("#e6dabf") : mix3(hex3("#f4e7c9"), hex3("#fdf7e8"), t).map(x => x * (0.93 + 0.14 * h))
  };
  const NSTARK = { asphalt: 1.2, pflaster: 2.2, gras: 1.6, sand: 1.8, holz: 2.0, platten: 1.8 };

  const hCache = new Map();
  function hoehen(art, S) {
    const key = art + S; let r = hCache.get(key); if (r) return r;
    const h = new Float32Array(S * S), t = new Float32Array(S * S), o = [0, 0], f = GEN[art];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { f((x + 0.5) / S, (y + 0.5) / S, S, o); h[y * S + x] = klemme(o[0], 0, 1); t[y * S + x] = o[1]; }
    r = { h, t, S }; hCache.set(key, r); return r;
  }
  function leinwand(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h || w; return c; }
  function kachelTex(t, aniso, srgb) { if (srgb) t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; return t; }

  // ---------- 1) Texturen ----------
  const texCache = new Map();
  function texturen(opts) {
    const st = stufe(opts), key = "t" + st; let r = texCache.get(key); if (r) return r;
    const S = sel(st, [128, 256, 512]), aniso = (opts && opts.anisotropie) || sel(st, [1, 4, 8]);
    r = {};
    for (const art of ["pflaster", "asphalt", "sand", "gras", "holz", "platten"]) {
      const { h, t } = hoehen(art, S), cv = leinwand(S), g = cv.getContext("2d"), img = g.createImageData(S, S), d = img.data;
      for (let i = 0; i < S * S; i++) { const c = PAL[art](h[i], t[i]); d[i * 4] = c[0] * 255; d[i * 4 + 1] = c[1] * 255; d[i * 4 + 2] = c[2] * 255; d[i * 4 + 3] = 255; }
      g.putImageData(img, 0, 0);
      const map = kachelTex(new THREE.CanvasTexture(cv), aniso, true);
      let normalMap = null;
      if (st === 2) {
        const nc = leinwand(S), ng = nc.getContext("2d"), ni = ng.createImageData(S, S), nd = ni.data, k = NSTARK[art] * S / 256;
        const H = (x, y) => h[((y + S) % S) * S + ((x + S) % S)];
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const dx = (H(x + 1, y) - H(x - 1, y)) * 0.5 * k, dv = -(H(x, y + 1) - H(x, y - 1)) * 0.5 * k, l = Math.hypot(dx, dv, 1), i = (y * S + x) * 4;
          nd[i] = (-dx / l * 0.5 + 0.5) * 255; nd[i + 1] = (-dv / l * 0.5 + 0.5) * 255; nd[i + 2] = (1 / l * 0.5 + 0.5) * 255; nd[i + 3] = 255;
        }
        ng.putImageData(ni, 0, 0);
        normalMap = kachelTex(new THREE.CanvasTexture(nc), aniso, false);
      }
      r[art] = { map, normalMap };
    }
    texCache.set(key, r); return r;
  }
  const RAU = { pflaster: 0.72, asphalt: 0.85, sand: 0.95, gras: 0.95, holz: 0.75, platten: 0.75 };
  function material(art, opts) {
    opts = opts || {}; const T = texturen(opts)[art] || texturen(opts).sand, k = 1 / (opts.kachel || 0.25);
    const map = T.map.clone(); map.needsUpdate = true; map.repeat.set(k, k);
    const p = { map, roughness: RAU[art] || 0.9, metalness: 0, envMapIntensity: 0.3 };
    if (T.normalMap) { const n = T.normalMap.clone(); n.needsUpdate = true; n.repeat.set(k, k); p.normalMap = n; p.normalScale = new THREE.Vector2(0.8, 0.8); }
    const m = new THREE.MeshStandardMaterial(Object.assign(p, opts.params || {}));
    m.onBeforeCompile = sh => nachtEinbauen(sh, 1); m.customProgramCacheKey = () => "lcuNacht";
    return m;
  }
  // Höhen gepackt als DataTexture (für den Boden-Shader): D1 = asphalt, pflaster, gras, sand; D2 = holz, platten, makro
  const datCache = new Map();
  function paket(arten, S, aniso) {
    const key = arten.join() + S; let t = datCache.get(key); if (t) return t;
    const d = new Uint8Array(S * S * 4);
    arten.forEach((a, c) => { if (!a) { for (let i = 0; i < S * S; i++) d[i * 4 + c] = 255; return; } const { h } = hoehen(a, S); for (let i = 0; i < S * S; i++) d[i * 4 + c] = h[i] * 255; });
    t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
    datCache.set(key, t); return t;
  }

  // ---------- Verwaltung: Teile für info() ----------
  const TEILE = [];
  function melden(name, obj) {
    // Alte Teile gleichen Namens, die nicht mehr in der Szene sind, vergessen (sonst hält die Liste sie für immer fest)
    for (let i = TEILE.length - 1; i >= 0; i--) { const t = TEILE[i]; if (t.name === name && !t.obj.parent && !t.obj.userData.lcuOhneSzene) TEILE.splice(i, 1); }
    TEILE.push({ name, obj }); obj.userData.lcuTeil = name; return obj;
  }
  function info(mitMeshes) {
    const teile = [], detail = mitMeshes ? [] : null; let dc = 0, tri = 0;
    TEILE.forEach(({ name, obj }) => {
      if (!obj.parent && !obj.userData.lcuOhneSzene) return;
      let d = 0, t = 0;
      obj.traverse(m => {
        if (!m.isMesh || m.visible === false) return;
        const g = m.geometry, n = m.isInstancedMesh ? m.count : 1; if (!n) return;
        const tr = (g.index ? g.index.count : g.attributes.position.count) / 3;
        d++; t += tr * n; if (detail) detail.push([m.name || name, n, Math.round(tr), Math.round(tr * n)]);
      });
      teile.push({ name, drawCalls: d, dreiecke: Math.round(t) }); dc += d; tri += t;
    });
    return { drawCalls: dc, dreiecke: Math.round(tri), teile, meshes: detail || undefined };
  }

  // ---------- Wind und Nacht-Aufhellung (geteilte Uniforms) ----------
  const WIND = { zeit: { value: 0 }, staerke: { value: 1 } };
  const NACHT = { value: 0 };   // 0..1: hebt Boden und Pflanzen nachts sanft an (lavendel), nie dunkel oder schlammig
  const NACHT_CODE = "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLcuNachtHell * vec3(0.8, 0.82, 1.0);";
  function nachtEinbauen(sh, k) {
    sh.uniforms.uLcuNachtHell = NACHT;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uLcuNachtHell;").replace("#include <emissivemap_fragment>", NACHT_CODE.replace("uLcuNachtHell *", "uLcuNachtHell * " + k.toFixed(2) + " *"));
  }
  const WIND_PARS = "uniform float uLcuZeit; uniform float uLcuWind; attribute vec2 aWind;\n";
  function windCode(bieg, flatter) {
    return [
      "#include <begin_vertex>",
      "{ vec3 lcuIp = vec3(0.0);",
      "#ifdef USE_INSTANCING",
      "  lcuIp = instanceMatrix[3].xyz;",
      "#endif",
      "  float lcuPh = dot(lcuIp.xz, vec2(1.7, 2.3)); float lcuT = uLcuZeit;",
      "  float lcuB = (sin(lcuT * 0.9 + lcuPh) * 0.6 + sin(lcuT * 1.7 + lcuPh * 1.3) * 0.25 + 0.35) * uLcuWind;",
      "  transformed.x += aWind.x * lcuB * " + bieg.toFixed(4) + ";",
      "  transformed.z += aWind.x * sin(lcuT * 0.7 + lcuPh * 0.7) * 0.4 * uLcuWind * " + bieg.toFixed(4) + ";",
      "  float lcuF = aWind.y * uLcuWind * " + flatter.toFixed(4) + ";",
      "  transformed.y += lcuF * sin(lcuT * 3.1 + lcuPh + position.x * 40.0 + position.z * 40.0);",
      "  transformed.xz += lcuF * 0.5 * vec2(sin(lcuT * 2.3 + lcuPh + position.z * 30.0), cos(lcuT * 2.7 + lcuPh + position.x * 30.0)); }"
    ].join("\n");
  }
  function windEinbauen(m, bieg, flatter) {
    const key = "lcuWind" + bieg + "_" + flatter;
    m.onBeforeCompile = sh => {
      sh.uniforms.uLcuZeit = WIND.zeit; sh.uniforms.uLcuWind = WIND.staerke;
      sh.vertexShader = WIND_PARS + sh.vertexShader.replace("#include <begin_vertex>", windCode(bieg, flatter));
      if (m.isMeshStandardMaterial) nachtEinbauen(sh, 1);
    };
    m.customProgramCacheKey = () => key;
    return m;
  }
  function windMat(params, bieg, flatter) { return windEinbauen(new THREE.MeshStandardMaterial(params), bieg, flatter); }

  // ---------- Geometrie-Baukasten ----------
  class Bau {
    constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.w = []; this.i = []; }
    get anzahl() { return this.p.length / 3; }
    v(p, n, uv, c, w) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.uv.push(uv[0], uv[1]); this.c.push(c[0], c[1], c[2]); this.w.push(w ? w[0] : 0, w ? w[1] : 0); return this.anzahl - 1; }
    t(a, b, c) { this.i.push(a, b, c); }
    // fremde Geometrie einfügen: Matrix, Farbe (lineares [r,g,b]), uv-Funktion, Wind-Funktion(pos)->[a,b]
    geo(g, m, farbe, uvF, windF) {
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, nm = new THREE.Matrix3().getNormalMatrix(m), o = this.anzahl, v3 = new THREE.Vector3(), n3 = new THREE.Vector3();
      for (let i = 0; i < P.count; i++) {
        v3.fromBufferAttribute(P, i).applyMatrix4(m); n3.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        const p = [v3.x, v3.y, v3.z];
        this.v(p, [n3.x, n3.y, n3.z], uvF ? uvF(U ? U.getX(i) : 0, U ? U.getY(i) : 0) : [U ? U.getX(i) : 0, U ? U.getY(i) : 0], typeof farbe === "function" ? farbe(p) : farbe, windF ? windF(p) : null);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(o + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(o + i);
      return this;
    }
    fertig() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute("aWind", new THREE.Float32BufferAttribute(this.w, 2));
      g.setIndex(this.anzahl > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
      g.computeBoundingSphere();
      return g;
    }
  }
  const mxE = new THREE.Euler(), mxQ = new THREE.Quaternion();
  function mx(x, y, z, sx, sy, sz, rx, ry, rz) {
    mxE.set(rx || 0, ry || 0, rz || 0, "YXZ"); mxQ.setFromEuler(mxE);
    return new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), mxQ, new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? sx || 1 : sy, sz === undefined ? sx || 1 : sz));
  }
  const WEISS = [1, 1, 1];

  // ---------- 2) Palmen ----------
  // Atlas (DataTexture, v = 0 oben in der Leinwand): x 0..0.25 Stamm-Ringe, 0.25..0.3 weiß (Kokosnüsse/Krone), 0.3..1 Wedel (Alpha)
  const atlasCache = new Map();
  function palmenAtlas(st) {
    let t = atlasCache.get(st); if (t) return t;
    const A = sel(st, [256, 512, 1024]), cv = leinwand(A), g = cv.getContext("2d");
    // Stamm: ein Segment pro Kachelhöhe (unten schmal/schattig, oben heller Ring-Wulst)
    const sw = A * 0.25, lg = g.createLinearGradient(0, 0, 0, A);
    lg.addColorStop(0, "#dca24e"); lg.addColorStop(0.18, "#eab866"); lg.addColorStop(0.6, "#f4cd7e"); lg.addColorStop(0.82, "#fbe0a0"); lg.addColorStop(0.9, "#fff1c8"); lg.addColorStop(0.95, "#e8b35e"); lg.addColorStop(1, "#d99d4a");
    g.fillStyle = lg; g.fillRect(0, 0, sw, A);
    const r = rng(17);
    for (let i = 0; i < 70; i++) { const x = r() * sw, y = r() * A * 0.85; g.strokeStyle = r() < 0.5 ? "rgba(255,244,210,.45)" : "rgba(214,150,70,.35)"; g.lineWidth = 1 + r() * A / 300; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * A * 0.02, y + A * (0.05 + r() * 0.1)); g.stroke(); }
    for (let x = 0; x < sw; x += sw / 8) { g.fillStyle = "rgba(255,236,180,.5)"; g.beginPath(); g.moveTo(x, A * 0.86); g.lineTo(x + sw / 16, A * 0.97); g.lineTo(x + sw / 8, A * 0.86); g.fill(); }
    g.fillStyle = "#ffffff"; g.fillRect(sw, 0, A * 0.05, A);
    // Wedel: Mittelrippe in x = 0.65, Basis oben (v = 0), Spitze unten (v = 1); Fiederblätter schräg zur Spitze
    const x0 = A * 0.3, xc = A * 0.65, half = A * 0.35, nL = sel(st, [18, 26, 34]);
    g.save(); g.beginPath(); g.rect(x0, 0, A - x0, A); g.clip();
    for (let k = 0; k < nL; k++) {
      const s = 0.05 + (k + 0.5) / nL * 0.93, y = s * A, env = Math.pow(Math.sin(PI * Math.min(1, s * 1.08)), 0.55) * (1 - 0.18 * s);
      for (const side of [-1, 1]) {
        const len = half * 0.97 * env * (0.92 + r() * 0.1), ang = 0.62 + r() * 0.12, br = A * (0.016 + 0.01 * env);
        const ex = xc + side * Math.sin(ang) * len, ey = y + Math.cos(ang) * len * 0.75;
        const gr = g.createLinearGradient(xc, y, ex, ey); gr.addColorStop(0, "#169a4c"); gr.addColorStop(0.55, "#2fc25e"); gr.addColorStop(1, "#7ee06a");
        g.fillStyle = gr; g.beginPath(); g.moveTo(xc, y - br * 0.6);
        g.quadraticCurveTo(xc + side * len * 0.5, y + br * 0.2 - len * 0.05, ex, ey);
        g.quadraticCurveTo(xc + side * len * 0.45, y + br * 1.6, xc, y + br * 1.2); g.fill();
        g.strokeStyle = "rgba(220,255,170,.55)"; g.lineWidth = Math.max(1, A / 700); g.beginPath(); g.moveTo(xc, y + br * 0.3); g.quadraticCurveTo(xc + side * len * 0.48, y + br * 0.5, ex, ey); g.stroke();
      }
    }
    const rg = g.createLinearGradient(0, 0, 0, A); rg.addColorStop(0, "#e9f59a"); rg.addColorStop(1, "#bfe86e");
    g.strokeStyle = rg; g.lineCap = "round";
    for (let k = 0; k < 12; k++) { g.lineWidth = A * 0.022 * (1 - k / 12) + 1; g.beginPath(); g.moveTo(xc, k / 12 * A); g.lineTo(xc, (k + 1) / 12 * A); g.stroke(); }
    g.restore();
    // in DataTexture umkopieren, transparente Pixel bekommen Blattgrün (keine dunklen Ränder in den Mipmaps)
    const d = g.getImageData(0, 0, A, A).data, out = new Uint8Array(d.length);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) { out[i] = 60; out[i + 1] = 190; out[i + 2] = 92; out[i + 3] = 0; }
      else { out[i] = d[i]; out[i + 1] = d[i + 1]; out[i + 2] = d[i + 2]; out[i + 3] = d[i + 3]; }
    }
    t = new THREE.DataTexture(out, A, A, THREE.RGBAFormat);
    t.encoding = THREE.sRGBEncoding; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = sel(st, [1, 4, 8]); t.needsUpdate = true;
    atlasCache.set(st, t); return t;
  }
  // gemeinsame Palmen-Form; mitTextur = Atlas-UVs + Wedel als Flächen, sonst Fiederblätter als Dreiecke mit Farben
  const PALME_H = 0.6;
  function palmeBauen(st, mitTextur, seed) {
    const b = new Bau(), r = rng(seed || 3), H = PALME_H, lean = 0.075;
    const C = t => [lean * t * t, H * t, 0], T = t => { const x = 2 * lean * t, l = Math.hypot(x, H); return [x / l, H / l, 0]; };
    // Stamm: Segmente mit Ring-Wulst
    const nSeg = sel(st, [4, 7, 9]), sub = sel(st, [1, 1, 2]), rad = sel(st, [5, 6, 8]);
    const fStamm = (vs) => mitTextur ? WEISS : (() => { const c = lin(vs > 0.7 ? "#f9dfa0" : vs > 0.3 ? "#efc271" : "#e2a852"); return [c.r, c.g, c.b]; })();
    for (let k = 0; k < nSeg; k++) {
      const rows = [];
      for (let j = 0; j <= sub; j++) {
        const vs = j / sub, t = (k + vs) / nSeg, c = C(t), tg = T(t), nx = [tg[1], -tg[0], 0];
        const rr = (0.03 - 0.011 * t) * (1 + 0.55 * Math.exp(-t * 14)) * (1 + 0.13 * vs * vs), row = [];
        for (let a = 0; a <= rad; a++) {
          const w = a / rad * TAU, cw = Math.cos(w), sw = Math.sin(w), n = [nx[0] * cw, nx[1] * cw, sw];
          row.push(b.v([c[0] + n[0] * rr, c[1] + n[1] * rr, c[2] + n[2] * rr], n, mitTextur ? [a / rad * 0.25, vs * 0.98 + 0.01] : [0, 0], fStamm(vs), [t * t, 0]));
        }
        rows.push(row);
      }
      for (let j = 0; j < sub; j++) for (let a = 0; a < rad; a++) { const p = rows[j][a], q = rows[j][a + 1], s = rows[j + 1][a], u = rows[j + 1][a + 1]; b.t(p, s, q); b.t(q, s, u); }
    }
    const top = C(1);
    // Krone (Blattansatz) und Kokosnüsse
    const krone = new THREE.ConeGeometry(0.036, 0.06, sel(st, [5, 6, 8]), 1, true); krone.rotateX(PI);
    const weissUV = () => [0.275, 0.5];
    b.geo(krone, mx(top[0], top[1] - 0.012, top[2]), (() => { const c = lin("#a8d85a"); return [c.r, c.g, c.b]; })(), mitTextur ? weissUV : null, () => [1, 0]);
    const nussG = st === 2 ? new THREE.SphereGeometry(1, 7, 5) : st === 1 ? new THREE.IcosahedronGeometry(1, 0) : new THREE.OctahedronGeometry(1, 0);
    const nK = sel(st, [2, 3, 4]), nf = ["#ffb03a", "#9fd04a", "#ffc65a", "#ffa62e"].map(h => { const c = lin(h); return [c.r, c.g, c.b]; });
    for (let i = 0; i < nK; i++) { const a = i / nK * TAU + 0.4; b.geo(nussG, mx(top[0] + Math.cos(a) * 0.022, top[1] - 0.03 - (i % 2) * 0.008, top[2] + Math.sin(a) * 0.022, 0.0165), nf[i % 4], mitTextur ? weissUV : null, () => [1, 0]); }
    // Wedel
    const nF = sel(st, [8, 10, 12]), L = sel(st, [3, 6, 8]);
    for (let f = 0; f < nF; f++) {
      const jung = st === 2 && f >= nF - 2, a = f / nF * TAU + (f % 2) * 0.3 + (r() - 0.5) * 0.25;
      const e0 = jung ? 1.15 + r() * 0.15 : 0.45 + r() * 0.35, droop = jung ? 0.9 : 1.5 + r() * 0.6, len = (jung ? 0.24 : 0.3) + r() * 0.06;
      const d = [Math.cos(a), 0, Math.sin(a)], sd = [-Math.sin(a), 0, Math.cos(a)];
      const tint = mitTextur ? (() => { const c = lin(f % 4 === 1 ? "#fff3b8" : f % 3 === 0 ? "#e6ffd8" : "#ffffff"); return [c.r, c.g, c.b]; })() : null;
      let p = [top[0] + d[0] * 0.012, top[1] + 0.008, top[2] + d[2] * 0.012]; const rowsL = [];
      for (let k = 0; k <= L; k++) {
        const s = k / L, ang = e0 - droop * Math.pow(s, 1.4), dir = [d[0] * Math.cos(ang), Math.sin(ang), d[2] * Math.cos(ang)];
        const w = 0.095 * Math.pow(Math.sin(PI * Math.min(1, 0.06 + s * 1.02)), 0.6) * (1 - 0.15 * s), fold = 0.45 + 0.4 * s, roll = (r() - 0.5) * 0.1;
        const cf = Math.cos(fold), sf = Math.sin(fold);
        const Lp = [p[0] - sd[0] * w * cf, p[1] - w * sf + roll * w, p[2] - sd[2] * w * cf], Rp = [p[0] + sd[0] * w * cf, p[1] - w * sf - roll * w, p[2] + sd[2] * w * cf];
        const nL = [-sd[0] * sf, cf, -sd[2] * sf], nR = [sd[0] * sf, cf, sd[2] * sf];
        rowsL.push({ p: p.slice(), Lp, Rp, nL, nR, s, w, dir });
        const stp = len / L; p = [p[0] + dir[0] * stp, p[1] + dir[1] * stp, p[2] + dir[2] * stp];
      }
      if (mitTextur) {
        const idx = rowsL.map(q => {
          const vv = q.s * 0.97 + 0.015, wn = [1, q.s * 1.4 + 0.2];
          const nm = [(q.nL[0] + q.nR[0]) * 0.5, (q.nL[1] + q.nR[1]) * 0.5, (q.nL[2] + q.nR[2]) * 0.5];
          return [b.v(q.Lp, q.nL, [0.302, vv], tint, wn), b.v(q.p, nm, [0.65, vv], tint, wn), b.v(q.Rp, q.nR, [0.998, vv], tint, wn)];
        });
        for (let k = 0; k < L; k++) { const [l0, c0, r0] = idx[k], [l1, c1, r1] = idx[k + 1]; b.t(l0, c0, l1); b.t(c0, c1, l1); b.t(c0, r0, c1); b.t(r0, r1, c1); }
      } else {
        // ohne Textur: Mittelrippe + Fiederblatt-Dreiecke (beidseitig)
        const gruen = ["#1fae55", "#3fcf6c", "#68dc70"].map(h => { const c = lin(h); return [c.r, c.g, c.b]; });
        for (let k = 0; k < L; k++) {
          const q0 = rowsL[k], q1 = rowsL[k + 1], wn = [1, q1.s];
          for (const side of [0, 1]) {
            const e = side ? q1.Rp : q1.Lp, m = [(q0.p[0] + q1.p[0]) / 2, (q0.p[1] + q1.p[1]) / 2, (q0.p[2] + q1.p[2]) / 2];
            const n = side ? q1.nR : q1.nL, c = gruen[(k + side + f) % 3];
            const i0 = b.v(q0.p, n, [0, 0], c, wn), i1 = b.v(q1.p, n, [0, 0], c, wn), i2 = b.v(e, n, [0, 0], gruen[2], wn), i3 = b.v(m, n, [0, 0], c, wn);
            b.t(i0, i2, i1); b.t(i0, i1, i2); b.t(i3, i2, i1); void i3;
          }
        }
      }
    }
    return b.fertig();
  }
  const palmGeoCache = new Map();
  function palmeGeo(opts) {
    const st = stufe(opts), key = "vc" + st; let g = palmGeoCache.get(key);
    if (!g) { g = palmeBauen(Math.min(st, 1), false, 5); palmGeoCache.set(key, g); }
    return g;
  }
  function palmenMaterial(st) {
    const map = palmenAtlas(st);
    const m = windMat({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, envMapIntensity: 0.35 }, 0.022, 0.012);
    m.name = "LC_Palme";
    const dm = windEinbauen(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42 }), 0.022, 0.012);
    return { m, dm };
  }
  function palmen(positionen, opts) {
    opts = opts || {}; const st = stufe(opts), grp = new THREE.Group(); grp.name = "LC_Palmen";
    const { m, dm } = palmenMaterial(st);
    const nah = opts.nah, istNah = p => !nah || Math.hypot(p[0] - nah.x, p[1] - nah.z) <= nah.r;
    const lodSt = opts.lod === false ? st : Math.max(0, st - 1);
    const gruppen = [{ st, liste: [] }]; if (nah && lodSt !== st) gruppen.push({ st: lodSt, liste: [] });
    const ort = [];   // Index -> [Gruppe, Platz]
    positionen.forEach((p, i) => { const gi = istNah(p) || gruppen.length === 1 ? 0 : 1; ort[i] = [gi, gruppen[gi].liste.length]; gruppen[gi].liste.push(i); });
    const meshes = gruppen.map((gp, gi) => {
      const geo = palmeBauen(gp.st, true, 3), im = new THREE.InstancedMesh(geo, m, Math.max(1, gp.liste.length));
      im.count = gp.liste.length; im.customDepthMaterial = dm; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true;
      im.name = gi ? "LC_PalmenFern" : "LC_Palmen"; im.userData.lcuQuelle = gp.liste;
      gp.liste.forEach((idx, j) => { const [x, z, s, y0, ry] = positionen[idx]; im.setMatrixAt(j, mx(x, y0 || 0, z, s || 1, s || 1, s || 1, 0, ry !== undefined ? ry : (x * 3.7 + z * 1.3) % TAU)); });
      grp.add(im); return im;
    });
    let anzahl = positionen.length;
    grp.setMatrixAt = (i, mat) => { const o = ort[i]; if (o) meshes[o[0]].setMatrixAt(o[1], mat); };
    grp.getMatrixAt = (i, mat) => { const o = ort[i]; if (o) meshes[o[0]].getMatrixAt(o[1], mat); return mat; };
    grp.instanceMatrix = { set needsUpdate(v) { if (v) meshes.forEach(q => { q.instanceMatrix.needsUpdate = true; }); }, get needsUpdate() { return false; } };
    Object.defineProperty(grp, "count", { get: () => anzahl, set: n => { anzahl = n; meshes.forEach((q, gi) => { q.count = gruppen[gi].liste.filter(idx => idx < n).length; }); } });
    let cs = true, rs = true;
    Object.defineProperty(grp, "castShadow", { get: () => cs, set: v => { cs = v; if (meshes) meshes.forEach(q => { q.castShadow = v; }); } });
    Object.defineProperty(grp, "receiveShadow", { get: () => rs, set: v => { rs = v; if (meshes) meshes.forEach(q => { q.receiveShadow = v; }); } });
    grp.meshes = meshes; grp.material = m;
    grp.update = t => { WIND.zeit.value = t; };
    return melden("palmen", grp);
  }

  // ---------- 3) Pflanzen ----------
  const F = h => { const c = lin(h); return [c.r, c.g, c.b]; };
  function blob(st, fein) { return fein && st === 2 ? new THREE.IcosahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, 0); }
  const geoCache = new Map();
  function beetGeo(opts) {
    const st = stufe(opts), key = "beet" + st; let g = geoCache.get(key); if (g) return g;
    const b = new Bau(), r = rng(11), seg = sel(st, [8, 10, 14]);
    b.geo(new THREE.CylinderGeometry(0.086, 0.078, 0.04, seg, 1, true), mx(0, 0.02, 0), F("#2fd9d2"));
    b.geo(new THREE.CylinderGeometry(0.09, 0.09, 0.008, seg, 1, false), mx(0, 0.042, 0), F("#ffffff"));
    b.geo(new THREE.SphereGeometry(0.075, seg, sel(st, [3, 4, 5]), 0, TAU, 0, PI / 2), mx(0, 0.044, 0, 1, 0.5, 1), F("#3cc457"), null, p => [0, (p[1] - 0.04) * 8]);
    // Bougainvillea: viele kleine, flache Blütenbüschel auf der Kuppel (wirken weich statt wie Edelsteine)
    const nB = sel(st, [6, 11, 17]), pink = ["#ff3f9a", "#ff6fb8", "#ff8fcb", "#f24ba8", "#ffffff"], rB = sel(st, [0.019, 0.016, 0.0135]);
    for (let i = 0; i < nB; i++) {
      const a = i * 2.39996 + r() * 0.3, d = 0.012 + Math.sqrt((i + 0.5) / nB) * 0.056, y = 0.044 + 0.0375 * Math.sqrt(Math.max(0, 1 - (d / 0.075) ** 2)) + 0.002;
      const s = rB * (0.8 + r() * 0.45);
      b.geo(new THREE.IcosahedronGeometry(1, 0), mx(Math.cos(a) * d, y, Math.sin(a) * d, s, s * 0.62, s, r() * 0.6, r() * 3), F(pink[i % 5 === 4 && st > 0 ? 4 : i % 4]), null, () => [0, 1]);
    }
    const nS = sel(st, [3, 6, 9]), bunt = ["#ffd84a", "#ffffff", "#ffe066", "#fff6c8"];
    for (let i = 0; i < nS; i++) { const a = i / nS * TAU + 0.3, d = 0.055 + r() * 0.012; b.geo(new THREE.OctahedronGeometry(1, 0), mx(Math.cos(a) * d, 0.058, Math.sin(a) * d, 0.011), F(bunt[i % 4]), null, () => [0, 1]); }
    g = b.fertig(); geoCache.set(key, g); return g;
  }
  function buschGeo(st) {
    const key = "busch" + st; let g = geoCache.get(key); if (g) return g;
    const b = new Bau(), r = rng(23), gr = ["#2fb552", "#45c95e", "#29a84b"];
    const kl = [[0, 0.05, 0, 0.06], [0.035, 0.04, 0.02, 0.045], [-0.03, 0.038, -0.02, 0.045]].slice(0, sel(st, [2, 3, 3]));
    kl.forEach(([x, y, z, s], i) => b.geo(blob(st, true), mx(x, y, z, s, s * 0.85, s), F(gr[i % 3]), null, p => [0, p[1] * 7]));
    const nB = sel(st, [5, 8, 10]), pink = ["#ff3f9a", "#ff70b9", "#ff9ad0", "#f04fa6", "#ffffff"];
    for (let i = 0; i < nB; i++) { const a = r() * TAU, e = 0.2 + r() * 1.0, k = kl[i % kl.length]; const x = k[0] + Math.cos(a) * Math.cos(e) * k[3] * 0.95, y = k[1] + Math.sin(e) * k[3] * 0.82, z = k[2] + Math.sin(a) * Math.cos(e) * k[3] * 0.95; b.geo(new THREE.IcosahedronGeometry(1, 0), mx(x, y, z, 0.016 + r() * 0.008), F(pink[i % 5]), null, () => [0, 1]); }
    g = b.fertig(); geoCache.set(key, g); return g;
  }
  function heckeGeo(st) {   // Segment 0,12 lang (1,5 m), 0,07 hoch, entlang x
    const key = "hecke" + st; let g = geoCache.get(key); if (g) return g;
    const b = new Bau(), r = rng(29);
    b.geo(new THREE.BoxGeometry(0.12, 0.05, 0.05), mx(0, 0.025, 0), F("#36bd56"));
    const nb = sel(st, [2, 3, 3]);
    for (let i = 0; i < nb; i++) { const x = -0.06 + (i + 0.5) / nb * 0.12; b.geo(blob(st, false), mx(x, 0.05, 0, 0.12 / nb * 0.62, 0.024, 0.03), F(i % 2 ? "#3fc65c" : "#35bb55"), null, () => [0, 0.6]); }
    const np = sel(st, [1, 2, 3]);
    for (let i = 0; i < np; i++) b.geo(new THREE.IcosahedronGeometry(1, 0), mx(-0.05 + r() * 0.1, 0.066, (r() - 0.5) * 0.03, 0.013), F(i % 2 ? "#ff5fae" : "#ff3f9a"), null, () => [0, 1]);
    g = b.fertig(); geoCache.set(key, g); return g;
  }
  function grasGeo(st) {
    const key = "gras" + st; let g = geoCache.get(key); if (g) return g;
    const b = new Bau(), r = rng(37), n = sel(st, [4, 6, 9]), fu = F("#2da84a"), fs = F("#b4ea6e"), fm = F("#6fd25e");
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + r() * 0.6, h = 0.03 + r() * 0.022, lean = 0.25 + r() * 0.45, w = 0.0045, d = [Math.cos(a), Math.sin(a)], sd = [-d[1], d[0]];
      const tip = [d[0] * h * lean, h, d[1] * h * lean], mid = [d[0] * h * lean * 0.35, h * 0.55, d[1] * h * lean * 0.35], n0 = [d[0], 0.5, d[1]];
      if (st === 2) {
        const i0 = b.v([-sd[0] * w, 0, -sd[1] * w], n0, [0, 0], fu, [0, 0]), i1 = b.v([sd[0] * w, 0, sd[1] * w], n0, [0, 0], fu, [0, 0]);
        const i2 = b.v([mid[0] - sd[0] * w * 0.6, mid[1], mid[2] - sd[1] * w * 0.6], n0, [0, 0], fm, [0, 0.5]), i3 = b.v([mid[0] + sd[0] * w * 0.6, mid[1], mid[2] + sd[1] * w * 0.6], n0, [0, 0], fm, [0, 0.5]);
        const i4 = b.v(tip, n0, [0, 0], fs, [0, 1]);
        b.t(i0, i1, i2); b.t(i1, i3, i2); b.t(i2, i3, i4);
      } else {
        const i0 = b.v([-sd[0] * w, 0, -sd[1] * w], n0, [0, 0], fu, [0, 0]), i1 = b.v([sd[0] * w, 0, sd[1] * w], n0, [0, 0], fu, [0, 0]), i2 = b.v(tip, n0, [0, 0], fs, [0, 1]);
        b.t(i0, i1, i2);
      }
    }
    g = b.fertig(); geoCache.set(key, g); return g;
  }
  function blumenGeo(st) {
    const key = "blumen" + st; let g = geoCache.get(key); if (g) return g;
    const b = new Bau(), r = rng(41), n = sel(st, [3, 4, 5]), farben = ["#ffffff", "#ffd84a", "#ff6fb8", "#ffffff", "#ffe066", "#ff9ad0"];
    b.geo(new THREE.IcosahedronGeometry(1, 0), mx(0, 0.006, 0, 0.022, 0.01, 0.022), F("#3cc457"));
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + r() * 0.5, d = 0.004 + r() * 0.012, h = 0.014 + r() * 0.012, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (st === 2 && i % 2 === 0) b.geo(new THREE.CylinderGeometry(0.0012, 0.0016, h, 3, 1, true), mx(x, h / 2, z), F("#3fbf55"), null, () => [0, 0.5]);
      b.geo(new THREE.OctahedronGeometry(1, 0), mx(x, h + 0.003, z, 0.0065, 0.004, 0.0065), F(farben[i % 6]), null, () => [0, 1]);
      if (st === 2 && i < 2) b.geo(new THREE.OctahedronGeometry(1, 0), mx(x, h + 0.0055, z, 0.0022), F("#ffb020"), null, () => [0, 1]);
    }
    g = b.fertig(); geoCache.set(key, g); return g;
  }
  function pflanzen(liste, opts) {
    opts = opts || {}; const st = stufe(opts), grp = new THREE.Group(); grp.name = "LC_Pflanzen";
    const r = rng(opts.seed || 99), schatten = st > 0, tc = new THREE.Color();
    const mache = (name, geo, eintraege, matrix, bieg, flatter, schattenWerfen, tints) => {
      if (!eintraege || !eintraege.length) return null;
      const m = windMat({ vertexColors: true, roughness: 0.72, metalness: 0, envMapIntensity: 0.3, side: name === "gras" ? THREE.DoubleSide : THREE.FrontSide }, bieg, flatter);
      m.name = "LC_" + name;
      const im = new THREE.InstancedMesh(geo, m, eintraege.length);
      eintraege.forEach((e, i) => { im.setMatrixAt(i, matrix(e)); if (tints) im.setColorAt(i, tc.copy(lin(tints[Math.floor(r() * tints.length)]))); });
      im.castShadow = schatten && schattenWerfen; im.receiveShadow = true; im.frustumCulled = false; im.name = "LC_" + name;
      grp.add(im); return im;
    };
    mache("beete", beetGeo(opts), liste.beete, ([x, z, ry, s]) => mx(x, 0, z, s || 1, s || 1, s || 1, 0, ry !== undefined ? ry : (x * 5 + z * 3) % TAU), 0, 0.004, true);
    mache("buesche", buschGeo(st), liste.buesche, ([x, z, s]) => mx(x, 0, z, s || 1, s || 1, s || 1, 0, (x * 7 + z * 11) % TAU), 0.004, 0.004, true, ["#ffffff", "#fff4f8", "#f4fff0", "#fff8e6"]);
    const segs = [];
    (liste.hecken || []).forEach(([x1, z1, x2, z2]) => {
      const sg = sel(st, [0.27, 0.16, 0.12]), L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(L / sg)), ry = -Math.atan2(z2 - z1, x2 - x1), sl = L / n / 0.12;
      for (let i = 0; i < n; i++) { const k = (i + 0.5) / n; segs.push([x1 + (x2 - x1) * k, z1 + (z2 - z1) * k, ry, sl]); }
    });
    mache("hecken", heckeGeo(st), segs, ([x, z, ry, sl]) => mx(x, 0, z, sl, 1, 1, 0, ry), 0, 0.003, true);
    mache("gras", grasGeo(st), liste.grasbueschel, ([x, z, s]) => mx(x, 0, z, s || 1, s || 1, s || 1, 0, (x * 13 + z * 7) % TAU), 0, 0.009, false, ["#ffffff", "#f2ffd8", "#fff6c8"]);
    mache("blumen", blumenGeo(st), liste.blumen, ([x, z, s]) => mx(x, 0, z, s || 1, s || 1, s || 1, 0, (x * 17 + z * 5) % TAU), 0, 0.004, false);
    grp.update = t => { WIND.zeit.value = t; };
    return melden("pflanzen", grp);
  }
  // automatische Bepflanzung aus der Welt (Insel 0..N)
  function bepflanzen(welt, opts) {
    opts = opts || {}; const st = stufe(opts), N = opts.N || welt.insel || 10, r = rng(opts.seed || 1234);
    const frei = opts.frei || (() => true), belegt = opts.belegt || [];
    const sp = (i, j) => i >= 0 && j >= 0 && i < N && j < N && welt.strasse(i, j);
    const gs = (i, j) => !!(welt.gesperrt && welt.gesperrt(i, j));
    const ok = (x, z, rr) => frei(x, z) && !belegt.some(q => Math.hypot(x - q[0], z - q[1]) < (q[2] || 0.12) + rr);
    // Straßen-Stummel am Rand frei lassen (Brücken / Plätze)
    const amStummel = (x, z) => (z < 0 && sp(Math.floor(x), 0)) || (z > N && sp(Math.floor(x), N - 1)) || (x < 0 && sp(0, Math.floor(z))) || (x > N && sp(N - 1, Math.floor(z)));
    const nahStummel = (x, z, d) => amStummel(x, z) || amStummel(x - d, z - d) || amStummel(x + d, z + d) || amStummel(x - d, z + d) || amStummel(x + d, z - d);
    const out = { buesche: [], hecken: [], grasbueschel: [], blumen: [] };
    const umfang = (aus, schritt, f) => { for (let s = schritt / 2; s < N; s += schritt) for (const [x, z] of [[s, -aus], [s, N + aus], [-aus, s], [N + aus, s]]) f(x, z); };
    // Bougainvillea-Büsche am äußeren Promenadenrand
    umfang(0.44, sel(st, [1.3, 0.95, 0.72]), (x, z) => { x += (r() - 0.5) * 0.1; z += (r() - 0.5) * 0.1; if (!nahStummel(x, z, 0.3) && ok(x, z, 0.08)) { out.buesche.push([x, z, 0.75 + r() * 0.45]); if (st > 0) for (let q = 0; q < st; q++) { const bx = x + (r() - 0.5) * 0.2, bz = z + (r() - 0.5) * 0.2; if (ok(bx, bz, 0.03)) out.blumen.push([bx, bz, 0.8 + r() * 0.5]); } } });
    // Hecken am Inselrand neben Bauland/Dünen (nicht an Straßen)
    for (let i = 0; i < N; i++) {
      const seiten = [[i, 0, i + 0.1, -0.03, i + 0.9, -0.03], [i, N - 1, i + 0.1, N + 0.03, i + 0.9, N + 0.03], [0, i, -0.03, i + 0.1, -0.03, i + 0.9], [N - 1, i, N + 0.03, i + 0.1, N + 0.03, i + 0.9]];
      for (const [a, b, x1, z1, x2, z2] of seiten) { if (sp(a, b)) continue; if (!ok((x1 + x2) / 2, (z1 + z2) / 2, 0.05) || !ok(x1, z1, 0.02) || !ok(x2, z2, 0.02)) continue; out.hecken.push([x1, z1, x2, z2]); }
    }
    // Strandgras zwischen Promenade und Wasser + Dünengras auf gesperrten Feldern
    const nG = sel(st, [110, 240, 480]);
    for (let n = 0, v = 0; n < nG && v < nG * 6; v++) {
      const s = r() * (N + 2), aus = 0.5 + r() * 0.62, seite = Math.floor(r() * 4), t0 = s - 1;
      const [x, z] = seite === 0 ? [t0, -aus] : seite === 1 ? [t0, N + aus] : seite === 2 ? [-aus, t0] : [N + aus, t0];
      if (Math.max(Math.abs(x - N / 2), Math.abs(z - N / 2)) > N / 2 + 1.12) continue;
      if (nahStummel(x, z, 0.35) || !ok(x, z, 0.04)) continue;
      const k = 1 + Math.floor(r() * 3); for (let q = 0; q < k; q++) out.grasbueschel.push([x + (r() - 0.5) * 0.06, z + (r() - 0.5) * 0.06, 0.7 + r() * 0.6]); n += k;
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (gs(i, j) && !sp(i, j)) { const k = sel(st, [1, 3, 5]); for (let q = 0; q < k; q++) { const x = i + 0.1 + r() * 0.8, z = j + 0.1 + r() * 0.8; if (ok(x, z, 0.03)) out.grasbueschel.push([x, z, 0.8 + r() * 0.7]); } }
    // Blumen auf den grünen Gehweg-Streifen
    const schritt = sel(st, [0.3, 0.2, 0.13]);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (!sp(i, j)) continue;
      const h = sp(i - 1, j) || sp(i + 1, j), v = sp(i, j - 1) || sp(i, j + 1); if (h && v) continue;
      for (let s = 0.16; s < 0.85; s += schritt) {
        if (Math.abs(s - 0.5) < 0.13) continue;
        const pkt = h ? [[i + s, j + 0.065], [i + s, j + 0.935]] : [[i + 0.065, j + s], [i + 0.935, j + s]];
        pkt.forEach(([x, z]) => { if (ok(x, z, 0.01)) out.blumen.push([x + (r() - 0.5) * 0.02, z + (r() - 0.5) * 0.01, 0.8 + r() * 0.4]); });
      }
    }
    return out;
  }

  // ---------- 4) Dünen ----------
  function duenenForm(x, z) {   // 0..1: flache Luvseite, steilere Leeseite, Kämme quer zum Wind
    const q = x * 0.8 + z * 0.6, w = rausch(x * 0.45 + 100, z * 0.45, 81) * 1.6, ph = q * 0.95 + w, f = ph - Math.floor(ph);
    const prof = f < 0.7 ? sstep(0, 1, f / 0.7) : sstep(0, 1, (1 - f) / 0.3);
    return { h: 0.6 * prof + 0.4 * rausch(x * 1.1, z * 1.1, 82), kamm: prof };
  }
  function duenenZellen(welt, N) {
    N = N || welt.insel || 10; const z = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (welt.gesperrt && welt.gesperrt(i, j) && !welt.strasse(i, j)) z.push([i, j]);
    return z;
  }
  // Ein Dünenfeld: Rechteck (x0..x1, z0..z1), Netz-Auflösung nx/nz und Höhenfunktion hoehe(x, z) -> { y, m, k }
  function duenenFeld(fd, st) {
    const h = fd.h || 0.4;
    if (fd.zellen) {
      if (!fd.zellen.length) return null;
      const set = new Set(fd.zellen.map(([i, j]) => i + "," + j)), y0 = fd.y0 !== undefined ? fd.y0 : -0.012;
      let i0 = 1e9, j0 = 1e9, i1 = -1e9, j1 = -1e9; fd.zellen.forEach(([i, j]) => { i0 = Math.min(i0, i); j0 = Math.min(j0, j); i1 = Math.max(i1, i); j1 = Math.max(j1, j); });
      const zelle = (i, j) => set.has(i + "," + j) ? 1 : 0;
      const maske = (x, z) => { const u = x - 0.5, v = z - 0.5, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j; return (zelle(i, j) * (1 - fx) + zelle(i + 1, j) * fx) * (1 - fz) + (zelle(i, j + 1) * (1 - fx) + zelle(i + 1, j + 1) * fx) * fz; };
      const res = sel(st, [5, 8, 11]);
      return { x0: i0, z0: j0, x1: i1 + 1, z1: j1 + 1, nx: (i1 + 1 - i0) * res, nz: (j1 + 1 - j0) * res, hoehe: (x, z) => {
        let m = sstep(0.32, 0.92, maske(x, z));
        const rr = Math.min(x - i0, z - j0, i1 + 1 - x, j1 + 1 - z); m *= sstep(0, 0.12, rr);
        if (m <= 0) return { y: y0, m: 0, k: 0.75 };   // keine Düne hier (gleiches Ergebnis, nur schneller)
        const df = duenenForm(x, z);
        return { y: y0 + h * m * (0.3 + 0.7 * df.h), m, k: 0.35 + 0.65 * df.kamm * m + (1 - m) * 0.4 };
      } };
    }
    const R = fd.r || 3, y0 = fd.y0 !== undefined ? fd.y0 : -0.15, nn = sel(st, [24, 36, 48]);
    return { x0: fd.x - R, z0: fd.z - R, x1: fd.x + R, z1: fd.z + R, nx: nn, nz: nn, hoehe: (x, z) => {
      const d = Math.hypot(x - fd.x, z - fd.z) / R, m = 1 - sstep(0.5, 1, d);
      if (m <= 0) return { y: y0 - 0.05, m: 0, k: 0.75 };   // außerhalb (gleiches Ergebnis, nur schneller)
      const df = duenenForm(x, z);
      return { y: y0 + h * m * (0.25 + 0.75 * df.h) - (1 - m) * 0.05, m, k: 0.35 + 0.65 * df.kamm * m + (1 - m) * 0.4 };
    } };
  }
  // Höhe der Dünen-Oberfläche an (x, z) (höchstes Feld; -1e9 außerhalb aller Felder). Zum Vorab-Abtasten, nicht pro Bild gedacht.
  function duenenHoehe(felder, opts) {
    const st = stufe(opts || {}), qs = felder.map(fd => duenenFeld(fd, st)).filter(Boolean);
    return (x, z) => { let y = -1e9; for (const q of qs) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) y = Math.max(y, q.hoehe(x, z).y); return y; };
  }
  function duenenGeo(felder, st) {
    const P = [], C = [], U = [], I = []; let n = 0;
    const cHell = F("#ffffff"), cTief = F("#f7e2b8");
    const netz = (x0, z0, x1, z1, nx, nz, hoehe) => {
      const o = n, ys = [];
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz, hh = hoehe(x, z);
        ys.push(hh.m); P.push(x, hh.y, z); U.push(x * 4, z * 4); const c = mix3(cTief, cHell, hh.k); C.push(c[0], c[1], c[2]); n++;
      }
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = o + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1, ia = a - o, ib = b - o, ic = c - o, id = d - o;
        if (ys[ia] <= 0.01 && ys[ib] <= 0.01 && ys[ic] <= 0.01 && ys[id] <= 0.01) continue;
        I.push(a, c, b, b, c, d);
      }
    };
    felder.forEach(fd => { const q = duenenFeld(fd, st); if (q) netz(q.x0, q.z0, q.x1, q.z1, q.nx, q.nz, q.hoehe); });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
  function duenen(felder, opts) {
    opts = opts || {}; const st = stufe(opts), T = texturen(opts).sand;
    const p = { map: T.map, vertexColors: true, roughness: 0.95, metalness: 0, envMapIntensity: 0.3 };
    if (T.normalMap) { p.normalMap = T.normalMap; p.normalScale = new THREE.Vector2(0.9, 0.9); }
    const dm = new THREE.MeshStandardMaterial(p); dm.onBeforeCompile = sh => nachtEinbauen(sh, 1); dm.customProgramCacheKey = () => "lcuNacht";
    const mesh = new THREE.Mesh(duenenGeo(felder, st), dm);
    mesh.name = "LC_Duenen"; mesh.receiveShadow = true; mesh.castShadow = st > 0;
    mesh.neu = f => { mesh.geometry.dispose(); mesh.geometry = duenenGeo(f, st); mesh.hoehe = duenenHoehe(f, opts); };
    mesh.hoehe = duenenHoehe(felder, opts);   // (x, z) -> Höhe der Oberfläche (für Fahrzeuge und Leon)
    return melden("duenen", mesh);
  }

  // ---------- 5) Strand: Schaumkante ----------
  const STRAND = { zeit: { value: 0 }, nacht: { value: 0 }, gold: { value: 0 } };
  function uferPunkte(f, schritt) {   // [x, z, nx, nz, s]
    const pk = []; let s = 0;
    const add = (x, z, nx, nz) => { if (pk.length) { const q = pk[pk.length - 1]; s += Math.hypot(x - q[0], z - q[1]); } pk.push([x, z, nx, nz, s]); };
    if (f.typ === "kreis") {
      const n = Math.max(24, Math.ceil(TAU * f.r / schritt));
      for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.cos(a), sn = Math.sin(a); add(f.x + c * f.r, f.z + sn * f.r, c, sn); }
    } else if (f.typ === "pfad") {   // geschlossener Umriss [[x, z], ...] (z. B. die Palmen-Insel); Normale zeigt nach außen
      const p = f.punkte, n = p.length; let fl = 0;
      for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; fl += a[0] * b[1] - b[0] * a[1]; }
      const sg = fl > 0 ? 1 : -1;
      for (let i = 0; i <= n; i++) {
        const a = p[(i - 1 + n) % n], c = p[i % n], b = p[(i + 1) % n];
        let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        add(c[0], c[1], tz * sg, -tx * sg);
      }
    } else {
      const { x0, z0, x1, z1 } = f, r = f.r || 0;
      const kante = (ax, az, bx, bz, nx, nz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / schritt)); for (let i = 0; i < n; i++) add(ax + (bx - ax) * i / n, az + (bz - az) * i / n, nx, nz); };
      const bogen = (cx, cz, a0) => { const n = Math.max(3, Math.ceil(PI / 2 * r / schritt)); for (let i = 0; i < n; i++) { const a = a0 + i / n * PI / 2, c = Math.cos(a), sn = Math.sin(a); add(cx + c * r, cz + sn * r, c, sn); } };
      kante(x0 + r, z0, x1 - r, z0, 0, -1); bogen(x1 - r, z0 + r, -PI / 2);
      kante(x1, z0 + r, x1, z1 - r, 1, 0); bogen(x1 - r, z1 - r, 0);
      kante(x1 - r, z1, x0 + r, z1, 0, 1); bogen(x0 + r, z1 - r, PI / 2);
      kante(x0, z1 - r, x0, z0 + r, -1, 0); bogen(x0 + r, z0 + r, PI);
      add(x0 + r, z0, 0, -1);
    }
    return pk;
  }
  // Profil der Insel-Fase (ExtrudeGeometry, bevel 0,25 / 0,15 / 2 Segmente): Wasserlinie bei d ≈ 0,236 außerhalb der Form
  function faseY(d) { if (d <= 0) return 0.004; if (d < 0.177) return -0.03 - 0.044 * d / 0.177 + 0.006; return Math.max(-0.145, -0.074 - 0.106 * (d - 0.177) / 0.073 + 0.006); }
  const STRAND_VERT = [
    "attribute vec2 aSD; varying vec2 vSD;",
    "#include <fog_pars_vertex>",
    "void main(){ vSD = aSD; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;",
    "#include <fog_vertex>",
    "}"].join("\n");
  const STRAND_FRAG = [
    "uniform float uZeit; uniform float uNacht; uniform float uGold; uniform vec3 uSchaum; uniform vec3 uFilm; uniform vec3 uNass; varying vec2 vSD;",
    "#include <fog_pars_fragment>",
    "float lcH(float x){ return fract(sin(x * 127.1) * 43758.5453); }",
    "float lcN(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(lcH(i), lcH(i + 1.0), f); }",
    "void main(){",
    "  float s = vSD.x, d = vSD.y, t = uZeit;",                                 // d: Abstand zur Wasserlinie (Welt), < 0 = Strand
    "  float sw = (sin(t * 0.75 + s * 0.32) * 0.5 + 0.5) * 0.075 + 0.025 * lcN(s * 2.7 + t * 0.4);",
    "  float kante = -sw;",
    "  float film = smoothstep(kante - 0.003, kante + 0.012, d) * (1.0 - smoothstep(0.04, 0.42, d));",
    "  float spitze = (1.0 - smoothstep(0.0, 0.02 + 0.016 * lcN(s * 9.0 + t), abs(d - kante))) * (0.6 + 0.4 * lcN(s * 14.0 - t * 0.6));",
    "  float glanz = exp(-abs(d - kante - 0.03) * 14.0) * 0.45;",
    "  float wel = 0.0;",
    "  for (int k = 0; k < 3; k++) { float fk = float(k); float ph = fract(t * 0.1 + fk / 3.0 + 0.08 * lcN(s * 0.6 + fk * 5.0));",
    "    float pos = mix(0.34, kante + 0.01, ph) + 0.03 * sin(s * 1.3 + fk * 2.0); float br = 0.014 + 0.026 * ph;",
    "    float ln = 1.0 - smoothstep(0.0, br, abs(d - pos)); float brk = smoothstep(0.4, 0.75, lcN(s * 3.0 + fk * 13.0 + t * 0.25)) * (0.6 + 0.4 * lcN(s * 17.0 + fk));",
    "    wel += ln * brk * sin(ph * 3.14159); }",
    "  float nass = (1.0 - smoothstep(-0.16, -0.12, d)) * 0.0 + smoothstep(-0.17, -0.1, d) * (1.0 - smoothstep(kante - 0.01, kante + 0.004, d));",
    "  float schaum = clamp(max(max(spitze, wel * 0.9), glanz), 0.0, 1.0) * (1.0 - smoothstep(0.42, 0.6, d));",
    "  vec3 col = uNass; float a = nass * 0.2;",
    "  col = mix(col, uFilm, film); a = max(a, film * 0.38);",
    "  col = mix(col, uSchaum, schaum); a = max(a, schaum * 0.95);",
    "  col *= mix(vec3(1.0), vec3(0.72, 0.76, 1.0), uNacht); col = mix(col, col * vec3(1.05, 0.95, 0.85), uGold * 0.4);",
    "  gl_FragColor = vec4(col, a);",
    "#include <tonemapping_fragment>",
    "#include <encodings_fragment>",
    "#include <fog_fragment>",
    "}"].join("\n");
  function strand(opts) {
    opts = opts || {}; const st = stufe(opts), N = opts.N || 10;
    const formen = opts.formen || [{ typ: "rundrechteck", x0: -1.2, z0: -1.2, x1: N + 1.2, z1: N + 1.2, r: 1.1 }];
    const schritt = sel(st, [0.3, 0.2, 0.14]);
    const P = [], A = [], I = []; let n = 0;
    formen.forEach(f => {
      const pk = uferPunkte(f, schritt), kreis = f.typ === "kreis";
      // Reihen: Abstand d0 zur Form-Kante, y; Wasserlinie bei wl
      const wl = kreis ? 0 : 0.236;
      const reihen = kreis ? [[-0.42, -0.142], [-0.2, -0.142], [-0.06, -0.142], [0.06, -0.142], [0.22, -0.142], [0.45, -0.142], [0.75, -0.142]]
        : [[-0.2, 0.004], [-0.06, 0.004], [0.0, faseY(0.0)], [0.09, faseY(0.09)], [0.177, faseY(0.177)], [0.215, faseY(0.215)], [0.26, faseY(0.26)], [0.4, -0.145], [0.62, -0.145], [0.95, -0.145]];
      const o = n, R = reihen.length;
      pk.forEach(([x, z, nx, nz, s]) => { reihen.forEach(([d0, y]) => { P.push(x + nx * d0, y + (opts.hoehe || 0), z + nz * d0); A.push(s, d0 - wl); n++; }); });
      for (let i = 0; i < pk.length - 1; i++) for (let j = 0; j < R - 1; j++) { const a = o + i * R + j, b = a + 1, c = a + R, d = c + 1; I.push(a, c, b, b, c, d); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("aSD", new THREE.Float32BufferAttribute(A, 2));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)); g.computeBoundingSphere();
    const m = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uSchaum: { value: lin("#ffffff") }, uFilm: { value: lin("#8ff3ea") }, uNass: { value: lin("#f3c062") } }]),
      vertexShader: STRAND_VERT, fragmentShader: STRAND_FRAG, transparent: true, depthWrite: false, fog: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    });
    m.uniforms.uZeit = STRAND.zeit; m.uniforms.uNacht = STRAND.nacht; m.uniforms.uGold = STRAND.gold;
    const mesh = new THREE.Mesh(g, m); mesh.name = "LC_Strand"; mesh.renderOrder = 2; mesh.userData.lcFxSkip = true; mesh.frustumCulled = false;
    return melden("strand", mesh);
  }

  // ---------- 1b) Insel-Boden ----------
  const BODEN_PARS = [
    "uniform sampler2D tLcuMA; uniform sampler2D tLcuMB; uniform sampler2D tLcuD1; uniform sampler2D tLcuD2;",
    "uniform float uLcuKachel; uniform float uLcuTexel; uniform float uLcuNorm; uniform float uLcuDetail;"].join("\n");
  const BODEN_MAP = [
    "#include <map_fragment>",
    "vec4 lcuA = texture2D(tLcuMA, vUv); vec4 lcuB = texture2D(tLcuMB, vUv);",
    "vec2 lcuP = vUv * uLcuKachel; float lcuSw = step(0.5, lcuB.g); vec2 lcuPH = mix(lcuP, lcuP.yx, lcuSw);",
    "vec4 lcuH1 = texture2D(tLcuD1, lcuP); vec4 lcuH2 = texture2D(tLcuD2, lcuP); float lcuHolz = texture2D(tLcuD2, lcuPH).r;",
    "float lcuWA = lcuA.r, lcuWP = lcuA.g, lcuWG = lcuA.b, lcuWH = lcuB.r, lcuWT = lcuB.b;",
    "float lcuWS = clamp(1.0 - lcuWA - lcuWP - lcuWG - lcuWH - lcuWT, 0.0, 1.0);",
    "float lcuMak = texture2D(tLcuD2, vUv * uLcuKachel * 0.0917 + vec2(0.31, 0.17)).b;",
    "float lcuMod = lcuWA * (0.8 + 0.42 * lcuH1.r) + lcuWP * (0.8 + 0.3 * lcuH1.g) + lcuWG * (0.66 + 0.62 * lcuH1.b) + lcuWS * (0.86 + 0.26 * lcuH1.a) + lcuWH * (0.74 + 0.38 * lcuHolz) + lcuWT * (0.86 + 0.22 * lcuH2.g);",
    "lcuMod = mix(1.0, lcuMod, uLcuDetail) * (0.95 + 0.1 * lcuMak);",
    "diffuseColor.rgb *= lcuMod;",
    "diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.1, 0.78), lcuWG * smoothstep(0.55, 0.9, lcuH1.b) * 0.6 * uLcuDetail);"].join("\n");
  const BODEN_NORM = [
    "#include <normal_fragment_maps>",
    "#ifdef LCU_NORMAL",
    "{ vec2 e = vec2(uLcuTexel, 0.0);",
    "  vec4 a1 = texture2D(tLcuD1, lcuP + e.xy) - lcuH1; vec4 b1 = texture2D(tLcuD1, lcuP + e.yx) - lcuH1;",
    "  float a2 = texture2D(tLcuD2, lcuP + e.xy).g - lcuH2.g; float b2 = texture2D(tLcuD2, lcuP + e.yx).g - lcuH2.g;",
    "  float ha = texture2D(tLcuD2, lcuPH + e.xy).r - lcuHolz; float hb = texture2D(tLcuD2, lcuPH + e.yx).r - lcuHolz;",
    "  vec2 gh = mix(vec2(ha, hb), vec2(hb, ha), lcuSw);",
    "  vec4 w1 = vec4(lcuWA * 0.8, lcuWP * 1.6, lcuWG * 1.1, lcuWS * 1.1);",
    "  vec2 g = vec2(dot(a1, w1), dot(b1, w1)) + vec2(a2, b2) * lcuWT * 1.3 + gh * lcuWH * 1.5;",
    "  vec3 nW = normalize(vec3(-g.x * uLcuNorm, 1.0, g.y * uLcuNorm));",
    "  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz); }",
    "#endif"].join("\n");
  const BODEN_RAU = [
    "#include <roughnessmap_fragment>",
    "roughnessFactor = lcuWA * 0.82 + lcuWP * 0.7 + lcuWG * 0.95 + lcuWS * 0.93 + lcuWH * 0.66 + lcuWT * 0.72;"].join("\n");
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  // Klassen -> Masken-Farben (A: r Asphalt, g Pflaster, b Gras | B: r Holz, g Holz quer, b Platten); Sand = schwarz
  const KL = { S: ["#000", "#000"], A: ["#f00", "#000"], P: ["#0f0", "#000"], G: ["#00f", "#000"], Hx: ["#000", "#f00"], Hz: ["#000", "#ff0"], T: ["#000", "#00f"] };
  function boden(opts) {
    opts = opts || {}; const st = stufe(opts), N = opts.N || 10, span = opts.span || N + 3.2, O = (span - N) / 2;
    const S = sel(st, [1024, 2048, 2048]), MS = sel(st, [512, 1024, 1024]), DS = sel(st, [128, 256, 512]), aniso = opts.anisotropie || sel(st, [2, 4, 8]);
    const cb = leinwand(S), ca = leinwand(MS), cm = leinwand(MS), cal = leinwand(256);
    const map = new THREE.CanvasTexture(cb); map.encoding = THREE.sRGBEncoding; map.anisotropy = aniso;
    const tA = new THREE.CanvasTexture(ca), tB = new THREE.CanvasTexture(cm), tAl = new THREE.CanvasTexture(cal);
    const D1 = paket(["asphalt", "pflaster", "gras", "sand"], DS, aniso), D2 = paket(["holz", "platten", "makro", null], DS, aniso);
    const U = {
      tLcuMA: { value: tA }, tLcuMB: { value: tB }, tLcuD1: { value: D1 }, tLcuD2: { value: D2 },
      uLcuKachel: { value: span / 0.25 }, uLcuTexel: { value: 1 / DS }, uLcuNorm: { value: 2.2 * DS / 256 }, uLcuDetail: { value: sel(st, [0.7, 1, 1]) }
    };
    const mat = new THREE.MeshStandardMaterial({ map, alphaMap: tAl, alphaTest: 0.5, roughness: 0.9, metalness: 0, envMapIntensity: 0.25 });
    mat.name = "LC_Boden";
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      let fs = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + (st === 2 ? "#define LCU_NORMAL 1\n" : "") + BODEN_PARS);
      fs = fs.replace("#include <map_fragment>", BODEN_MAP).replace("#include <normal_fragment_maps>", BODEN_NORM).replace("#include <roughnessmap_fragment>", BODEN_RAU);
      sh.fragmentShader = fs; nachtEinbauen(sh, 1);
    };
    mat.customProgramCacheKey = () => "lcuBoden" + st;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(span, span), mat);
    mesh.rotation.x = -PI / 2; mesh.position.set(N / 2, 0, N / 2); mesh.receiveShadow = true; mesh.name = "LC_Boden";
    const P = S / span, X = u => (u + O) * P;
    const gb = cb.getContext("2d"), ga = ca.getContext("2d"), gm = cm.getContext("2d"), gl = cal.getContext("2d");
    function malen(welt, ex) {
      ex = ex || {};
      const gold = ex.thema === "gold" || ex.thema === "palme";   // Goldstrand- und Palmen-Insel: türkise Bauplätze, goldene Promenade
      const sp = (i, j) => i >= 0 && j >= 0 && i < N && j < N && welt.strasse(i, j);
      const gs = (i, j) => !!(welt.gesperrt && welt.gesperrt(i, j));
      gb.setTransform(1, 0, 0, 1, 0, 0); ga.setTransform(MS / S, 0, 0, MS / S, 0, 0); gm.setTransform(MS / S, 0, 0, MS / S, 0, 0); gl.setTransform(256 / S, 0, 0, 256 / S, 0, 0);
      // Fläche in Basis + Masken
      const fl = (pfad, farbe, kl) => { const k = KL[kl]; [[gb, farbe], [ga, k[0]], [gm, k[1]]].forEach(([g, c]) => { if (!c) return; g.fillStyle = c; g.beginPath(); pfad(g); g.fill(); }); };
      const rect = (x, z, w, h) => g => g.rect(X(x), X(z), w * P, h * P);
      const rund = (x, z, w, h, r) => g => rr(g, X(x), X(z), w * P, h * P, r * P);
      const kreis = (x, z, r) => g => g.arc(X(x), X(z), r * P, 0, TAU);
      // Grund: goldener Sand überall (opak), Alpha-Maske = gerundeter Strand
      const sl = gb.createLinearGradient(0, 0, S, S); sl.addColorStop(0, "#fcdb8c"); sl.addColorStop(0.5, "#fad482"); sl.addColorStop(1, "#f8cd76");
      gb.fillStyle = sl; gb.fillRect(0, 0, S, S);
      ga.fillStyle = "#000"; ga.fillRect(0, 0, S, S); gm.fillStyle = "#000"; gm.fillRect(0, 0, S, S);
      gl.fillStyle = "#000"; gl.fillRect(0, 0, S, S); gl.fillStyle = "#fff"; rr(gl, X(-1.2), X(-1.2), (N + 2.4) * P, (N + 2.4) * P, 1.1 * P); gl.fill();
      // große, weiche Sand-Wolken (heller / goldener) gegen Gleichförmigkeit
      const rz = rng(5);
      for (let i = 0; i < 40; i++) { const x = X(-1.4 + rz() * (N + 2.8)), y = X(-1.4 + rz() * (N + 2.8)), r = (0.3 + rz() * 0.6) * P, g = gb.createRadialGradient(x, y, 0, x, y, r); const c = rz() < 0.5 ? "255,236,170" : "246,196,96"; g.addColorStop(0, `rgba(${c},.35)`); g.addColorStop(1, `rgba(${c},0)`); gb.fillStyle = g; gb.fillRect(x - r, y - r, 2 * r, 2 * r); }
      // Wasserseitiger Strandrand etwas satter golden (nasser Sand), Glitzerpunkte
      gb.strokeStyle = "rgba(240,184,86,.55)"; gb.lineWidth = 0.14 * P; rr(gb, X(-1.13), X(-1.13), (N + 2.26) * P, (N + 2.26) * P, 1.03 * P); gb.stroke();
      gb.fillStyle = "rgba(255,255,255,.55)"; for (let i = 0; i < 300; i++) { const u = rz() * (N + 2.2) - 1.1, v = rz() * (N + 2.2) - 1.1; if (u > -0.4 && u < N + 0.4 && v > -0.4 && v < N + 0.4) continue; gb.beginPath(); gb.arc(X(u), X(v), 1.6, 0, TAU); gb.fill(); }
      // Holz-Promenade rund um die Insel (Bretter quer zur Laufrichtung)
      const holzF = gold ? "#ffe08a" : "#f2bd7c";
      fl(rund(-0.36, -0.36, N + 0.72, N + 0.72, 0.48), holzF, "Hz");
      fl(rect(-0.36, 0, 0.36, N), holzF, "Hx"); fl(rect(N, 0, 0.36, N), holzF, "Hx");
      // Brett-Fugen auch in der Grundfarbe (aus der Ferne sichtbar): quer zur Laufrichtung, 0,2 m Bretter
      gb.save(); rr(gb, X(-0.36), X(-0.36), (N + 0.72) * P, (N + 0.72) * P, 0.48 * P); gb.clip();
      gb.strokeStyle = gold ? "rgba(255,197,49,.8)" : "rgba(214,146,74,.75)"; gb.lineWidth = Math.max(1.5, 0.005 * P); gb.beginPath();
      for (let u = -0.36; u < N + 0.36; u += 0.028) { if (u > 0 && u < N) { gb.moveTo(X(u), X(-0.36)); gb.lineTo(X(u), X(0)); gb.moveTo(X(u), X(N)); gb.lineTo(X(u), X(N + 0.36)); } }
      for (let v = 0; v < N; v += 0.028) { gb.moveTo(X(-0.36), X(v)); gb.lineTo(X(0), X(v)); gb.moveTo(X(N), X(v)); gb.lineTo(X(N + 0.36), X(v)); }
      gb.stroke(); gb.restore();
      gb.strokeStyle = "#ffffff"; gb.lineWidth = 0.028 * P; rr(gb, X(-0.36), X(-0.36), (N + 0.72) * P, (N + 0.72) * P, 0.48 * P); gb.stroke();
      gb.strokeStyle = "rgba(47,196,188,.85)"; gb.lineWidth = 0.012 * P; rr(gb, X(-0.33), X(-0.33), (N + 0.66) * P, (N + 0.66) * P, 0.45 * P); gb.stroke();
      // Pflaster-Saum an den Feldern
      fl(rund(-0.08, -0.08, N + 0.16, N + 0.16, 0.12), "#f8f2e6", "P");
      // Straßen-Stummel zu Brücken / Platz
      const asph = "#8f99b9";
      (ex.stummel || [[4, -1.25, 1, 1.25], [-1.25, 4, 1.25, 1], [4, N, 1, 0.7]]).forEach(([x, z, w, h]) => {
        fl(rect(x, z, w, h), "#f4eee2", "P");
        if (w <= h) fl(rect(x + 0.21, z, 0.58, h), asph, "A"); else fl(rect(x, z + 0.21, w, 0.58), asph, "A");
      });
      // Plätze (Brunnen)
      (ex.plaetze || [[4.5, N + 0.75, 0.62, "#ffd166"]]).forEach(([x, z, r, rand]) => {
        fl(kreis(x, z, r), "#fbf5e9", "P");
        gb.strokeStyle = rand; gb.lineWidth = 0.035 * P; gb.beginPath(); gb.arc(X(x), X(z), r * P - gb.lineWidth / 2, 0, TAU); gb.stroke();
        gb.strokeStyle = "rgba(255,209,102,.6)"; gb.lineWidth = 0.012 * P; gb.beginPath(); gb.arc(X(x), X(z), r * 0.72 * P, 0, TAU); gb.stroke();
        for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; gb.beginPath(); gb.moveTo(X(x) + Math.cos(a) * r * 0.72 * P, X(z) + Math.sin(a) * r * 0.72 * P); gb.lineTo(X(x) + Math.cos(a) * r * 0.9 * P, X(z) + Math.sin(a) * r * 0.9 * P); gb.stroke(); }
      });
      // Felder
      const fl2 = ["#ff4fa3", "#ffd84a", "#ffffff", "#ff8fcb"];
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const x0 = X(i), y0 = X(j), w = P;
        if (sp(i, j)) {
          const h = sp(i - 1, j) || sp(i + 1, j), v = sp(i, j - 1) || sp(i, j + 1), kr = h && v, a0 = 0.21, a1 = 0.58;
          fl(rect(i, j, 1, 1), "#f4eee2", "P");
          if (h || !v) fl(rect(i, j + a0, 1, a1), asph, "A");
          if (v) fl(rect(i + a0, j, a1, 1), asph, "A");
          if (!kr) {
            gb.strokeStyle = "rgba(255,255,255,.9)"; gb.lineWidth = 0.02 * P; gb.beginPath();
            const e = 0.04 * P;
            if (h) { gb.moveTo(x0, y0 + a0 * P + e); gb.lineTo(x0 + w, y0 + a0 * P + e); gb.moveTo(x0, y0 + (a0 + a1) * P - e); gb.lineTo(x0 + w, y0 + (a0 + a1) * P - e); }
            else { gb.moveTo(x0 + a0 * P + e, y0); gb.lineTo(x0 + a0 * P + e, y0 + w); gb.moveTo(x0 + (a0 + a1) * P - e, y0); gb.lineTo(x0 + (a0 + a1) * P - e, y0 + w); }
            gb.stroke();
            gb.strokeStyle = "#ffd166"; gb.lineWidth = 0.026 * P; gb.setLineDash([P / 9, P / 11]); gb.beginPath();
            if (h) { gb.moveTo(x0, y0 + w / 2); gb.lineTo(x0 + w, y0 + w / 2); } else { gb.moveTo(x0 + w / 2, y0); gb.lineTo(x0 + w / 2, y0 + w); }
            gb.stroke(); gb.setLineDash([]);
            gb.fillStyle = "rgba(255,255,255,.95)";
            const krz = (a, b) => sp(a, b) && (sp(a - 1, b) || sp(a + 1, b)) && (sp(a, b - 1) || sp(a, b + 1));
            const zebra = vorne => { for (let s = 0; s < 5; s++) { const q = 0.25 + s * 0.1; if (h) gb.fillRect(x0 + (vorne ? 0.72 : 0.06) * P, y0 + q * P, 0.22 * P, 0.055 * P); else gb.fillRect(x0 + q * P, y0 + (vorne ? 0.72 : 0.06) * P, 0.055 * P, 0.22 * P); } };
            if (h) { if (krz(i + 1, j)) zebra(true); if (krz(i - 1, j)) zebra(false); } else { if (krz(i, j + 1)) zebra(true); if (krz(i, j - 1)) zebra(false); }
            // Grünstreifen am Gehweg mit Blüten
            const beet = (bx, bz, bw, bh) => { fl(rund(bx, bz, bw, bh, 0.025), "#53c95f", "G"); gb.strokeStyle = "#ffffff"; gb.lineWidth = 0.008 * P; rr(gb, X(bx), X(bz), bw * P, bh * P, 0.025 * P); gb.stroke(); for (let q = 0; q < 10; q++) { gb.fillStyle = fl2[(q + i + j) % 4]; gb.beginPath(); gb.arc(X(bx + (bw > bh ? (q + 0.5) / 10 * bw : bw / 2)), X(bz + (bw > bh ? bh / 2 : (q + 0.5) / 10 * bh)), 0.012 * P, 0, TAU); gb.fill(); } };
            if (h) { beet(i + 0.1, j + 0.03, 0.8, 0.07); beet(i + 0.1, j + 0.9, 0.8, 0.07); } else { beet(i + 0.03, j + 0.1, 0.07, 0.8); beet(i + 0.9, j + 0.1, 0.07, 0.8); }
          } else { gb.strokeStyle = "rgba(255,255,255,.7)"; gb.lineWidth = 0.02 * P; gb.strokeRect(x0 + 0.3 * P, y0 + 0.3 * P, 0.4 * P, 0.4 * P); }
        } else if (gs(i, j)) {
          fl(rect(i, j, 1, 1), (i + j) % 2 ? "#fbd98e" : "#fad588", "S");
        } else {
          fl(rect(i, j, 1, 1), "#f8f1e2", "P");
          fl(rund(i + 0.07, j + 0.07, 0.86, 0.86, 0.1), gold ? ((i + j) % 2 ? "#c9f6f1" : "#b9f0ea") : ((i + j) % 2 ? "#fde8b8" : "#fce3ac"), "T");
          gb.strokeStyle = gold ? "#ffc531" : "#2fc4bc"; gb.lineWidth = 0.022 * P; gb.setLineDash([P / 12, P / 14]); rr(gb, X(i + 0.09), X(j + 0.09), 0.82 * P, 0.82 * P, 0.1 * P); gb.stroke(); gb.setLineDash([]);
          gb.fillStyle = gold ? "#ffc531" : "#2fc4bc"; for (const [cx, cy] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) { gb.beginPath(); gb.arc(x0 + cx * P, y0 + cy * P, 0.03 * P, 0, TAU); gb.fill(); }
        }
      }
      const r = welt.rand ? welt.rand() : 0;
      if (r > 0) { gb.strokeStyle = "#ffffff"; gb.lineWidth = 0.05 * P; gb.strokeRect(X(r), X(r), (N - 2 * r) * P, (N - 2 * r) * P); gb.strokeStyle = "#ff8a5c"; gb.setLineDash([P / 9, P / 9]); gb.lineWidth = 0.034 * P; gb.strokeRect(X(r), X(r), (N - 2 * r) * P, (N - 2 * r) * P); gb.setLineDash([]); }
      map.needsUpdate = tA.needsUpdate = tB.needsUpdate = tAl.needsUpdate = true;
    }
    return melden("boden", { mesh, material: mat, malen, canvas: cb, isObject3D: false, get parent() { return mesh.parent; }, userData: {}, traverse: f => mesh.traverse(f) });
  }

  // ---------- Zeit ----------
  function update(dt, t) { WIND.zeit.value = t; STRAND.zeit.value = t; }
  function tageszeit(o) {
    o = o || {}; const n = klemme(o.nacht || 0, 0, 1);
    STRAND.nacht.value = n; STRAND.gold.value = klemme(o.gold || 0, 0, 1);
    NACHT.value = n * (o.nachtHell !== undefined ? o.nachtHell : 0.32);
  }
  function wind(s) { WIND.staerke.value = klemme(+s || 0, 0, 2); return WIND.staerke.value; }

  window.LC_UMGEBUNG = {
    version: "1.0", METER: 0.08,
    texturen, material, boden, palmen, palmeGeo, beetGeo, pflanzen, bepflanzen, duenen, duenenZellen, duenenHoehe, strand,
    update, tageszeit, wind, info,
    BUDGET: { ultra: { drawCalls: 40, dreiecke: 250000 }, hoch: { drawCalls: 20, dreiecke: 125000 }, niedrig: { drawCalls: 10, dreiecke: 62000 } }
  };
})();
