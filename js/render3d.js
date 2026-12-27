/* LeonCity – Hauptansicht in echtem 3D (three.js r128, lokal in js/lib/three.min.js).
 *
 * Stellt dieselbe Schnittstelle bereit wie render.js (window.LC_RENDER): iso, feldAn, szene, zeichneGebaeude,
 * zeichneTurm, kran, th, tw, cam, zentriere, ctx, W, H. Dadurch laufen spiel.js und monster.js unverändert weiter.
 *
 * Aufbau:
 *  - Eine WebGL-Leinwand (#welt3d) liegt UNTER der 2D-Leinwand #welt. #welt ist durchsichtig und trägt nur noch
 *    Overlays (Münzblasen, Pfeile, Partikel, Popups, Sandmonster).
 *  - Welt: Insel (Spielfeld), Lagune, Meer, zwei Bogenbrücken zum Festland mit dichter Gold-/Glas-Skyline,
 *    Marinas mit Jachten, Promenade, Dünen (dort wohnen die Sandmonster), Möwen, Boote mit Kielwasser.
 *  - Gebäude sind echte 3D-Modelle je "look" mit 5 Ausbaustufen. Jedes Modell wird pro Material zu EINER Geometrie
 *    zusammengefügt (wenige Draw-Calls). Fassaden bekommen ihre Fenster über Welt-Koordinaten (kein UV-Strecken).
 *  - Leistung: InstancedMesh für Palmen, Skyline, Jachten, Laternen, Autos am Festland; Schatten werden nur neu
 *    berechnet, wenn sich etwas ändert; Pixeldichte regelt sich bei Ruckeln selbst herunter.
 *  - Ohne WebGL oder mit "Grafik: einfach" bleibt alles beim bewährten 2D (render.js).
 */
(function () {
  "use strict";
  const R = window.LC_RENDER;
  if (!R) return;
  const KEY = "lc_grafik";
  let wunsch = "3d";
  try { wunsch = localStorage.getItem(KEY) || "3d"; } catch (e) {}
  function glDa() {
    try {
      const c = document.createElement("canvas"), g = c.getContext("webgl") || c.getContext("experimental-webgl");
      if (!g) return false;
      const l = g.getExtension("WEBGL_lose_context"); if (l) l.loseContext();
      return true;
    } catch (e) { return false; }
  }
  const GR = window.LC_GRAFIK = {
    wunsch, aktiv: "2d", moeglich: !!(window.THREE && window.THREE.WebGLRenderer) && glDa(),
    setze(m) { try { localStorage.setItem(KEY, m); } catch (e) {} location.reload(); }
  };
  if (wunsch === "einfach" || !GR.moeglich) return;

  const THREE = window.THREE;
  const alt = Object.assign({}, R);                       // 2D-Funktionen (Rückfall, falls WebGL beim Start scheitert)
  const altGetter = ["ctx", "W", "H"].map(k => [k, Object.getOwnPropertyDescriptor(R, k)]);

  const PI = Math.PI, TAU = PI * 2, WURZEL2 = Math.SQRT2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, k) => a + (b - a) * k, glatt = k => k * k * (3 - 2 * k);
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  function leinwand(w, h, mal) { const c = document.createElement("canvas"); c.width = w; c.height = h; mal(c.getContext("2d"), w, h); return c; }
  let ANISO = 1;
  function tex(c, wdh, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = ANISO; if (wdh) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  const FONT = "Fredoka, Nunito, system-ui, sans-serif";
  // Boden und Natur aus js/umgebung3d.js (falls geladen; sonst der alte Weg). Beim Aufbau ist UQ.an noch aus -> ultraFaehig()
  const UG = window.LC_UMGEBUNG; let UB = null;
  const UGD0 = () => { try { return ultraFaehig() ? "ultra" : "hoch"; } catch (e) { return "hoch"; } };

  // ---------- Zustand ----------
  let renderer = null, scene = null, camera = null, cv3 = null, cv2 = null, ctx2 = null;
  let fx = null, lagunenMesh = null, schaumMesh = null;   // fx: LC_EFFEKTE (Bloom, Himmel, Wasser, Partikel …), falls geladen
  let W = innerWidth, H = innerHeight, DPR = 1, PR = null, prFest = false;
  // ---------- MASSSTAB ----------
  // 1 Welt-Einheit = 1 Feld = 12,5 m, also METER = 0,08 Einheiten. Daran hängt alles, was platziert oder skaliert wird:
  //   Autos 4,5 m lang / 1,5 m hoch (0,36 / 0,12), Lambo 4,5 m lang / 1,15 m hoch, Etage 3 m (0,24), Tür 2,1 m (0,17),
  //   Leon (10 Jahre) 1,40 m, Erwachsene 1,75 m, Kinder 1,25 m, Sandmonster 1,65 m, Hoverboard 1,1 m.
  // FS: Faktor für alles, was früher an der alten (zu großen) 0,72-Leon-Figur hing; VS: Lauftempo-Faktor.
  const METER = 0.08, LEON_H = 1.40 * METER, FS = LEON_H / 0.72, VS = 0.3;
  let N = 10, frame = 0, tJetzt = 0, tAlt = 0, dtF = 0.016;
  let nacht = 0, gold = 0, licht = null, hemi = null;
  let schattenNeu = true, letzterSchatten = 0;
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
  const ebene0 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // ---------- Kamera ----------
  let camX = 0, camY = 0, zoom = 1;
  // Palmen-Insel (Zustand; Aufbau weiter unten bei palmeBauen)
  const PALME = { an: false, soll: false, gruppe: null, strand: null, kulisse: [], kulPalmen: 0, kulLampen: 0, lampSich: null, glowSich: null, bahnen: null, segel: null, form: null, zoom: 0.3 };   // zoom: Start der Übersicht (Krone mit den Gebäuden groß, Wedel drumherum; weiter raus bis 0,17 mit zwei Fingern)
  const ziel = new THREE.Vector3(5, 0, 5), blick = new THREE.Vector3(5, 0, 5);
  let distIst = 18, tempo = new THREE.Vector2(), letztesSchieben = 0, gleiten = false, flug = null;
  const cam = {
    get x() { return camX; }, set x(v) { const d = v - camX; camX = v; if (d) schiebe(d, 0); },
    get y() { return camY; }, set y(v) { const d = v - camY; camY = v; if (d) schiebe(0, d); },
    get zoom() { return zoom; }, set zoom(v) { zoom = clamp(+v || 1, PALME.an ? 0.17 : 0.45, 2.6); }
  };
  let hfov = 0.6;
  function sichtBreite() { return (W / H > 0.6 ? 9.2 : 6.6); }
  const distSoll = () => sichtBreite() / zoom / (2 * Math.tan(hfov / 2));
  // Palmen-Insel: in der weiten Übersicht steiler von oben, damit die Palmenform gut zu erkennen ist
  const neigung = d => lerp(0.36, 0.98, clamp((d - 5) / 30, 0, 1)) + (PALME.an ? 0.22 * clamp((d - 40) / 30, 0, 1) : 0);
  const kipp = d => lerp(0.2, 0.0, clamp((d - 8) / 26, 0, 1));   // Blick leicht anheben: oben Horizont + goldener Himmel
  function kameraSetzen() {
    const el = neigung(distIst), hz = Math.cos(el) * distIst;
    camera.position.set(blick.x + hz / WURZEL2, Math.sin(el) * distIst, blick.z + hz / WURZEL2);
    camera.lookAt(blick.x, 0, blick.z);
    camera.rotateX(kipp(distIst));
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }
  function begrenze(p) { if (!isFinite(p.x) || !isFinite(p.z)) p.set(N / 2, 0, N / 2); if (!isFinite(distIst)) distIst = 18; const r = 0.4 + Math.max(0, distIst - 14) * 0.06; p.x = clamp(p.x, -r, N + r); p.z = clamp(p.z, -r, N + r); }   // Blickpunkt bleibt auf der Insel: sie ist immer im Bild
  function bodenPunkt(sx, sy, out) {
    ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(ebene0, out);
  }
  function schiebe(dx, dy) {
    if (!camera) return;
    pv.set(blick.x, 0, blick.z).project(camera);   // Anker: Blickpunkt am Boden (durch das Kippen unterhalb der Bildmitte)
    const ax = W / 2, ay = clamp((1 - pv.y) / 2 * H, H * 0.3, H * 0.85);
    const a = bodenPunkt(ax, ay, tmpV), b = a && bodenPunkt(ax - dx, ay - dy, tmpV2);
    if (!a || !b) return;
    const ddx = b.x - a.x, ddz = b.z - a.z, jetzt = performance.now(), dt = Math.max(8, jetzt - letztesSchieben) / 1000;
    ziel.x += ddx; ziel.z += ddz; begrenze(ziel); blick.copy(ziel);
    if (jetzt - letztesSchieben < 120) tempo.set(lerp(tempo.x, ddx / dt, 0.5), lerp(tempo.y, ddz / dt, 0.5)); else tempo.set(ddx / dt * 0.5, ddz / dt * 0.5);
    letztesSchieben = jetzt; gleiten = false; flug = null;
    kameraSetzen();
  }
  function panEnde() {
    if (performance.now() - letztesSchieben < 90 && tempo.length() > 0.6) { gleiten = true; const v = tempo.length(); if (v > 30) tempo.multiplyScalar(30 / v); }
    else tempo.set(0, 0);
  }
  function flugZu(x, z, zm) { flug = { x, z, zm: zm || null }; gleiten = false; }
  function kameraUpdate(dt) {
    if (flug) {
      const k = Math.min(1, dt * 3);
      ziel.x += (flug.x - ziel.x) * k; ziel.z += (flug.z - ziel.z) * k;
      if (flug.zm) zoom += (flug.zm - zoom) * k;
      if (Math.abs(flug.x - ziel.x) + Math.abs(flug.z - ziel.z) < 0.02) flug = null;
    }
    if (gleiten) {
      ziel.x += tempo.x * dt; ziel.z += tempo.y * dt; tempo.multiplyScalar(Math.pow(0.03, dt));
      if (tempo.length() < 0.08) gleiten = false;
    }
    begrenze(ziel);
    blick.x += (ziel.x - blick.x) * Math.min(1, dt * 16); blick.z += (ziel.z - blick.z) * Math.min(1, dt * 16);
    distIst += (distSoll() - distIst) * Math.min(1, dt * 9);
    kameraSetzen();
  }

  // ---------- Projektion (Schnittstelle) ----------
  const pv = new THREE.Vector3();
  function iso(x, y, h) {
    if (!camera) return alt.iso(x, y);
    pv.set(x, h || 0, y).project(camera);
    if (pv.z > 1) return [-9999, -9999];
    return [(pv.x + 1) / 2 * W, (1 - pv.y) / 2 * H];
  }
  let twW = 50;
  const tw = () => twW, th = () => twW / 2;
  function massNeu() { const a = iso(blick.x - 0.5, blick.z + 0.5), b = iso(blick.x + 0.5, blick.z - 0.5); twW = Math.max(8, Math.hypot(a[0] - b[0], a[1] - b[1])); }
  function feldAn(sx, sy) {
    if (!camera) return alt.feldAn(sx, sy);
    const p = bodenPunkt(sx, sy, tmpV);
    if (!p) return [-99, -99];
    const f = [Math.floor(p.x), Math.floor(p.z)];
    if (f[0] >= 0 && f[1] >= 0 && f[0] < N && f[1] < N) leonZiel(f[0], f[1]);
    return f;
  }
  function zentriere(n) {
    N = n || N;
    zoom = 1; ziel.set(N / 2 - 0.4, 0, N / 2 + 1.5);   // Turm (Mitte) steht damit eher hinten im Bild blick.copy(ziel); camX = 0; camY = 0; flug = null; gleiten = false;
    if (camera) { distIst = distSoll(); kameraSetzen(); }
  }
  const pickListe = [];
  function pick(sx, sy) {
    if (!camera) return null;
    ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickListe, true);
    for (const h of hits) {
      let o = h.object;
      while (o && !o.userData.feld) o = o.parent;
      if (o && o.visible !== false) {
        const f = o.userData.feld;
        if (f.turm && turmAlpha < 0.7 && hits.some(h2 => { let q = h2.object; while (q && !q.userData.feld) q = q.parent; return q && !q.userData.feld.turm; })) continue;
        leonZiel(f.x, f.y); return f;
      }
    }
    return null;
  }

  // ---------- Materialien ----------
  const alleMats = [], nachtMats = [];
  function std(o, envBasis) {
    const m = new THREE.MeshStandardMaterial(o);
    m.userData.env = (envBasis !== undefined ? envBasis : (o.envMapIntensity !== undefined ? o.envMapIntensity : 1)) * (o.metalness > 0.4 ? 0.9 : 0.45);
    m.envMapIntensity = m.userData.env;
    alleMats.push(m); return m;
  }
  const farbMats = new Map();
  function farbe(hex, o) {
    const k = hex + (o ? JSON.stringify(o) : "");
    let m = farbMats.get(k);
    if (!m) { m = std(Object.assign({ color: lin(hex), roughness: 0.55, metalness: 0.05 }, o || {})); if (!o || Object.keys(o).every(q => q === "roughness")) m.userData.vc = hex; farbMats.set(k, m); }
    return m;
  }
  // Fassaden-Fenster über Welt-Koordinaten: Fenster haben überall dieselbe Größe, egal wie hoch das Haus ist.
  function fassade(m, du, dv) {
    m.onBeforeCompile = sh => {
      sh.uniforms.uDichte = { value: new THREE.Vector2(du, dv) };
      sh.vertexShader = "uniform vec2 uDichte;\n" + sh.vertexShader.replace("#include <uv_vertex>", [
        "#include <uv_vertex>",
        "#ifdef USE_UV",
        "{ vec4 lcP = vec4(position, 1.0); vec3 lcN = normal;",
        "#ifdef USE_INSTANCING",
        "  lcP = instanceMatrix * lcP; lcN = mat3(instanceMatrix) * lcN;",
        "#endif",
        "  lcP = modelMatrix * lcP; lcN = abs(normalize(mat3(modelMatrix) * lcN));",
        "  if (lcN.y > 0.72) vUv = vec2(0.03, 0.03);",
        "  else if (lcN.x > lcN.z) vUv = vec2(lcP.z, lcP.y) * uDichte;",
        "  else vUv = vec2(lcP.x, lcP.y) * uDichte; }",
        "#endif"].join("\n"));
    };
    m.customProgramCacheKey = () => "lcfass" + du + "_" + dv;
    m.userData.fass = [du, dv];   // für die Ultra-Fassadentiefe (Lisenen und Gesimse auf den Zellgrenzen)
    nachtMats.push(m);
    return m;
  }
  const M = {}, T = {};
  const glasCache = new Map(), wandCache = new Map();
  function glas(hex, gross) {
    if (!gross && hex && hex.length === 7) { const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * 1.2 + 0.1), Math.max(0.42, hsl.l)); hex = "#" + c.getHexString(); }
    const k = hex + (gross ? "g" : "");
    let m = glasCache.get(k);
    if (!m) {
      m = fassade(std({ map: T.glas, color: lin(hex), metalness: 0.55, roughness: 0.12, envMapIntensity: 1.35, emissiveMap: T.licht, emissive: lin("#ffd27a"), emissiveIntensity: 0 }), gross ? 0.9 : 1.04, gross ? 1.1 : 1.04);   // 1,04 -> eine Fensterreihe = 0,24 = 3-m-Etage
      m.userData.nachtStark = 1.15; m.userData.glas = true; glasCache.set(k, m);
    }
    return m;
  }
  function wand(hex, gross) {
    const k = hex + (gross ? "g" : "");
    let m = wandCache.get(k);
    if (!m) {
      m = fassade(std({ map: T.wohn, color: lin(hex), roughness: 0.6, metalness: 0.02, envMapIntensity: 0.6, emissiveMap: T.licht, emissive: lin("#ffc964"), emissiveIntensity: 0 }), gross ? 0.9 : 1.04, gross ? 1.1 : 1.04);
      m.userData.nachtStark = 1.25; wandCache.set(k, m);
    }
    return m;
  }

  function texturen() {
    // Wohnfassade: weiße Wand, hellblaue Fenster mit Rahmen (4x4 Zellen)
    T.wohn = tex(leinwand(256, 256, (g) => {
      g.fillStyle = "#fbf8f1"; g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const px = x * 64, py = y * 64;
        g.fillStyle = "#efe9dc"; g.fillRect(px, py + 58, 64, 6);
        const lg = g.createLinearGradient(0, py + 12, 0, py + 48); lg.addColorStop(0, "#c9ecfa"); lg.addColorStop(0.5, "#7cc6ea"); lg.addColorStop(1, "#4fa6d8");
        g.fillStyle = "#ffffff"; g.fillRect(px + 12, py + 9, 40, 42);
        g.fillStyle = lg; g.fillRect(px + 15, py + 12, 34, 36);
        g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(px + 31, py + 12, 2, 36);
        g.fillStyle = "rgba(255,255,255,.35)"; g.beginPath(); g.moveTo(px + 15, py + 30); g.lineTo(px + 26, py + 12); g.lineTo(px + 31, py + 12); g.lineTo(px + 15, py + 38); g.fill();
      }
    }), true);
    // Glasfassade: Glasbänder, feine Sprossen, helle Brüstung
    T.glas = tex(leinwand(256, 256, (g) => {
      for (let y = 0; y < 4; y++) {
        const py = y * 64, lg = g.createLinearGradient(0, py, 0, py + 64);
        lg.addColorStop(0, "#ffffff"); lg.addColorStop(0.2, "#dfe8f0"); lg.addColorStop(0.7, "#9fb2c4"); lg.addColorStop(0.84, "#c4d2de"); lg.addColorStop(0.86, "#ffffff"); lg.addColorStop(1, "#f6f8fa");
        g.fillStyle = lg; g.fillRect(0, py, 256, 64);
      }
      g.fillStyle = "#f4f9ff"; for (let x = 0; x < 256; x += 32) g.fillRect(x, 0, 3, 256);
      g.fillStyle = "#f4f9ff"; g.fillRect(0, 0, 10, 10); g.fillRect(0, 246, 10, 10);
    }), true);
    // Nachtlichter: warme Fenster, zufällig an
    const rz = rng(77);
    T.licht = tex(leinwand(256, 256, (g) => {
      g.fillStyle = "#000"; g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
        const r = rz(); if (r < 0.28) continue;
        g.fillStyle = r < 0.6 ? "#ffcf5c" : r < 0.85 ? "#ffe9a8" : "#ffb648";
        g.fillRect(x * 32 + 5, y * 64 + 12, 24, 36);
      }
    }), true);
    // Gold-Fassade für den Mega-Turm (wie in der Turm-Feier)
    T.goldFass = tex(leinwand(128, 128, (g, w, h) => {
      for (let fy = 0; fy < h; fy += 32) {
        const lg = g.createLinearGradient(0, fy, 0, fy + 32);
        lg.addColorStop(0, "#ffe9a0"); lg.addColorStop(0.4, "#ffd24f"); lg.addColorStop(0.6, "#efaa22"); lg.addColorStop(0.78, "#ffc531"); lg.addColorStop(1, "#ffe08a");
        g.fillStyle = lg; g.fillRect(0, fy, w, 32);
      }
      for (let fx = 0; fx < w; fx += 32) { g.fillStyle = "#fff6d2"; g.fillRect(fx, 0, 4, h); g.fillStyle = "rgba(230,160,40,.45)"; g.fillRect(fx + 4, 0, 2, h); }
    }), true);
    T.goldFass.repeat.set(0.5, 1.0);
    T.gitter = tex(leinwand(64, 64, g => {
      g.strokeStyle = "#ffc531"; g.lineWidth = 6; g.strokeRect(3, 3, 58, 58);
      g.lineWidth = 4; g.beginPath(); g.moveTo(3, 61); g.lineTo(61, 3); g.stroke();
    }), true);
    T.geruest = tex(leinwand(64, 64, g => {
      g.strokeStyle = "#ffffff"; g.lineWidth = 5; g.strokeRect(2, 2, 60, 60);
      g.strokeStyle = "#ff9f43"; g.lineWidth = 3; g.beginPath(); g.moveTo(2, 62); g.lineTo(62, 2); g.stroke();
    }), true);
    T.streifen = tex(leinwand(32, 64, g => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? "#ffffff" : "#ff7fb0"; g.fillRect(0, i * 16, 32, 16); } }), true);
    T.leucht = tex(leinwand(128, 128, g => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    }), false);
    T.funkel = tex(leinwand(64, 64, g => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.2, "rgba(255,240,170,.9)"); r.addColorStop(1, "rgba(255,200,80,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(255,255,255,.95)"; g.fillRect(31, 2, 2, 60); g.fillRect(2, 31, 60, 2);
    }), false);
  }
  function materialien() {
    M.vc = std({ vertexColors: true, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.7 });
    M.vcGlanz = std({ vertexColors: true, roughness: 0.22, metalness: 0.35, envMapIntensity: 1.1 });
    M.vcMatt = std({ vertexColors: true, roughness: 0.82, metalness: 0.25, envMapIntensity: 0.4 });
    M.wand = wand("#ffffff");
    M.gold = std({ color: lin("#ffc531"), metalness: 0.95, roughness: 0.22, envMapIntensity: 1.4 });
    M.goldHell = std({ color: lin("#ffe58a"), metalness: 0.85, roughness: 0.25, envMapIntensity: 1.3 });
    M.weiss = std({ color: lin("#ffffff"), roughness: 0.45, metalness: 0.02, envMapIntensity: 0.7 });
    M.sockel = std({ color: lin("#f3eee4"), roughness: 0.75, envMapIntensity: 0.5 });
    M.rasen = std({ color: lin("#7bd86a"), roughness: 0.95, envMapIntensity: 0.3 });
    M.weg = std({ color: lin("#fff1c6"), roughness: 0.9, envMapIntensity: 0.3 });
    M.wasser = std({ color: lin("#46e3ea"), roughness: 0.05, metalness: 0.1, envMapIntensity: 1.2 });
    M.tuerkis = std({ color: lin("#16b5b0"), roughness: 0.35, metalness: 0.2 });
    [[M.weiss, "#ffffff"], [M.sockel, "#f3eee4"], [M.rasen, "#7bd86a"], [M.weg, "#fff1c6"], [M.tuerkis, "#16b5b0"]].forEach(([m, h]) => m.userData.vc = h);
    M.schaufenster = std({ color: lin("#3b6fb8"), roughness: 0.08, metalness: 0.7, envMapIntensity: 1.4, emissive: lin("#ffd890"), emissiveIntensity: 0 });
    M.schaufenster.userData.nachtStark = 1.2; nachtMats.push(M.schaufenster);
    M.lampe = std({ color: lin("#fff6c9"), roughness: 0.3, emissive: lin("#ffd36b"), emissiveIntensity: 0 });
    M.lampe.userData.nachtStark = 2.2; nachtMats.push(M.lampe);
    M.gitter = std({ map: T.gitter, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4, color: lin("#ffffff") });
    M.geruest = std({ map: T.geruest, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, color: lin("#ffffff") });
    M.streifen = std({ map: T.streifen, roughness: 0.5 });
    M.goldFass = std({ map: T.goldFass, color: lin("#ffffff"), vertexColors: true, metalness: 0.85, roughness: 0.25, envMapIntensity: 1.2, emissive: lin("#ffb020"), emissiveIntensity: 0 });
    M.goldDeck = std({ color: lin("#ffe58a"), vertexColors: true, metalness: 0.8, roughness: 0.3, envMapIntensity: 1.2 });
    M.goldNeu = std({ map: T.goldFass, color: lin("#ffffff"), vertexColors: true, metalness: 0.85, roughness: 0.2, envMapIntensity: 1.4, emissive: lin("#ffb020"), emissiveIntensity: 0.3 });
    M.kuppel = std({ color: lin("#bfe9ff"), metalness: 0.6, roughness: 0.06, envMapIntensity: 1.6, transparent: true, opacity: 0.82 });
  }

  // ---------- Geometrie-Baukasten: viele Teile -> eine Geometrie pro Material ----------
  const G = {}, geoCache = new Map();
  function gc(key, f) { let g = geoCache.get(key); if (!g) { g = f(); geoCache.set(key, g); } return g; }
  const zylG = (seg, rt = 1, offen = false) => gc("z" + seg + "_" + rt + offen, () => new THREE.CylinderGeometry(rt, 1, 1, seg, 1, offen));
  const kegelG = seg => gc("k" + seg, () => new THREE.ConeGeometry(1, 1, seg));
  const mxE = new THREE.Euler(), mxQ = new THREE.Quaternion(), mxS = new THREE.Vector3(), mxP = new THREE.Vector3();
  function mx(x, y, z, sx, sy, sz, rx, ry, rz, ord) {
    mxE.set(rx || 0, ry || 0, rz || 0, ord || "XYZ"); mxQ.setFromEuler(mxE);
    mxP.set(x || 0, y || 0, z || 0); mxS.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz);
    return new THREE.Matrix4().compose(mxP, mxQ, mxS);
  }
  const vcCache = new Map();
  const vcFarbe = hex => { let c = vcCache.get(hex); if (!c) vcCache.set(hex, c = lin(hex)); return c; };
  class Kit {
    constructor() { this.slots = new Map(); this.top = 0; this.funkel = []; this.rauch = []; }
    geo(mat, geo, m, hex) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (m) g.applyMatrix4(m);
      const c = hex ? lin(hex) : null;
      if (Array.isArray(mat)) g.groups.forEach(gr => this._push(mat[gr.materialIndex], g, gr.start, gr.count, c));
      else this._push(mat, g, 0, g.attributes.position.count, c);
      return this;
    }
    _push(mat, g, start, count, c) {
      if (!mat) return;
      if (mat.userData.vc && !c && !g.attributes.color) { c = vcFarbe(mat.userData.vc); mat = M.vc; }   // schlichte Farben -> ein Material
      let s = this.slots.get(mat); if (!s) this.slots.set(mat, s = []); s.push({ g, start, count, c }); }
    box(mat, w, h, d, x, y0, z, ry, hex) {
      this.top = Math.max(this.top, y0 + h);
      this.geo(mat, G.box, mx(x, y0 + h / 2, z, w, h, d, 0, ry || 0), hex);
      if (this.ultra && !ry && mat.userData.fass && h > 0.12 && w > 0.15 && d > 0.15) tiefe(this, mat, w, h, d, x, y0, z);
      return this;
    }
    zyl(mat, r, h, x, y0, z, seg, rt, hex, offen) { this.top = Math.max(this.top, y0 + h); return this.geo(mat, zylG(seg || 12, rt === undefined ? 1 : rt, offen), mx(x, y0 + h / 2, z, r, h, r), hex); }
    kegel(mat, r, h, x, y0, z, seg, ry, hex) { this.top = Math.max(this.top, y0 + h); return this.geo(mat, kegelG(seg || 8), mx(x, y0 + h / 2, z, r, h, r, 0, ry || 0), hex); }
    kugel(mat, r, x, y, z, sy, hex) { this.top = Math.max(this.top, y + r * (sy || 1)); return this.geo(mat, G.kugel, mx(x, y, z, r, r * (sy || 1), r), hex); }
    halb(mat, r, x, y0, z, sy, hex) { this.top = Math.max(this.top, y0 + r * (sy || 1)); return this.geo(mat, G.halb, mx(x, y0, z, r, r * (sy || 1), r), hex); }
    palme(x, z, s, y0) {
      y0 = y0 || 0; this.top = Math.max(this.top, y0 + 0.62 * s);
      return this.geo(M.vc, G.palme, mx(x, y0, z, s, s, s, 0, (x * 7.3 + z * 3.1) % TAU));
    }
    bauen(schatten = true) {
      const grp = new THREE.Group();
      for (const [mat, teile] of this.slots) {
        let n = 0, mitFarbe = false;
        teile.forEach(t => { n += t.count; if (t.c || t.g.attributes.color) mitFarbe = true; });
        const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = mitFarbe ? new Float32Array(n * 3) : null;
        let o = 0;
        teile.forEach(t => {
          const P = t.g.attributes.position, Nn = t.g.attributes.normal, U = t.g.attributes.uv, C = t.g.attributes.color;
          for (let i = 0; i < t.count; i++) {
            const s = t.start + i, d = o + i;
            pos[d * 3] = P.getX(s); pos[d * 3 + 1] = P.getY(s); pos[d * 3 + 2] = P.getZ(s);
            if (Nn) { nor[d * 3] = Nn.getX(s); nor[d * 3 + 1] = Nn.getY(s); nor[d * 3 + 2] = Nn.getZ(s); }
            if (U) { uv[d * 2] = U.getX(s); uv[d * 2 + 1] = U.getY(s); }
            if (col) {
              if (t.c) { col[d * 3] = t.c.r; col[d * 3 + 1] = t.c.g; col[d * 3 + 2] = t.c.b; }
              else if (C) { col[d * 3] = C.getX(s); col[d * 3 + 1] = C.getY(s); col[d * 3 + 2] = C.getZ(s); }
              else { col[d * 3] = col[d * 3 + 1] = col[d * 3 + 2] = 1; }
            }
          }
          o += t.count;
        });
        teile.forEach(t => t.g.dispose && t.g.dispose());
        const bg = new THREE.BufferGeometry();
        bg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        bg.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
        bg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        if (col) bg.setAttribute("color", new THREE.BufferAttribute(col, 3));
        bg.computeBoundingSphere();
        const mesh = new THREE.Mesh(bg, mat);
        mesh.castShadow = schatten && !mat.transparent && !mat.alphaTest; mesh.receiveShadow = true;
        grp.add(mesh);
      }
      this.slots.clear();
      return grp;
    }
    // nur Geometrie (für InstancedMesh): alles in EIN Material
    nurGeo() { const g = this.bauen(false); const m = g.children[0]; return m ? m.geometry : new THREE.BufferGeometry(); }
  }
  function grundGeos() {
    G.box = new THREE.BoxGeometry(1, 1, 1);
    G.kugel = new THREE.SphereGeometry(1, 12, 8);
    G.kugelK = new THREE.SphereGeometry(1, 6, 4);
    G.halb = new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, PI / 2);
    G.ebene = new THREE.PlaneGeometry(1, 1);
    // Palme (eine Geometrie mit Farben): leicht gebogener Stamm, 8 Wedel, Kokosnüsse
    const k = new Kit();
    for (let i = 0; i < 5; i++) {
      const y = i * 0.1, b = Math.pow(i / 5, 1.6) * 0.09;
      k.geo(M.vc, zylG(6, 0.82), mx(b, y + 0.06, 0, 0.032 - i * 0.003, 0.12, 0.032 - i * 0.003), i % 2 ? "#f0c15c" : "#e2ad48");
    }
    const blatt = new THREE.ConeGeometry(0.075, 0.42, 4); blatt.translate(0, 0.21, 0); blatt.scale(1, 1, 0.28);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + (i % 2) * 0.2;
      k.geo(M.vc, blatt, mx(0.1, 0.52, 0, 1, 1, 1, 1.05 + (i % 2) * 0.35, a, 0, "YXZ"), i % 2 ? "#14b65c" : "#36cf6e");
    }
    for (let i = 0; i < 3; i++) k.geo(M.vc, G.kugelK, mx(0.1 + Math.cos(i * 2.1) * 0.03, 0.5, Math.sin(i * 2.1) * 0.03, 0.022, 0.022, 0.022), "#ffb347");
    G.palme = UG ? UG.palmeGeo({ detail: UGD0() }) : k.nurGeo();
    blatt.dispose();
  }

  // ---------- Schilder (Canvas-Texturen, keine echten Logos) ----------
  const schildCache = new Map();
  function schildMat(text, grund, schrift) {
    const k = text + grund;
    let m = schildCache.get(k);
    if (m) return m;
    const c = leinwand(512, 128, g => {
      const r = 26;
      g.fillStyle = "#ffffff"; g.beginPath(); g.roundRect ? g.roundRect(4, 4, 504, 120, r) : g.rect(4, 4, 504, 120); g.fill();
      g.fillStyle = grund; g.beginPath(); g.roundRect ? g.roundRect(12, 12, 488, 104, r - 6) : g.rect(12, 12, 488, 104); g.fill();
      g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(24, 18, 464, 22);
      let fs = 64; g.font = `700 ${fs}px ${FONT}`;
      while (g.measureText(text).width > 450 && fs > 30) { fs -= 2; g.font = `700 ${fs}px ${FONT}`; }
      g.textAlign = "center"; g.textBaseline = "middle";
      g.lineWidth = 10; g.strokeStyle = "rgba(6,59,58,.35)"; g.strokeText(text, 256, 68);
      g.fillStyle = schrift || "#ffffff"; g.fillText(text, 256, 66);
    });
    const tx = tex(c);
    m = std({ map: tx, roughness: 0.4, emissive: lin("#ffffff"), emissiveMap: tx, emissiveIntensity: 0.15 });
    m.userData.nachtStark = 0.9; m.userData.nachtBasis = 0.15; nachtMats.push(m);
    schildCache.set(k, m);
    return m;
  }
  function schild(kit, text, grund, x, y, z, b, ry) {
    const h = b * 0.25;
    // Gebäude-Schilder landen in einer gemeinsamen Leuchtschild-Ebene (ein Atlas mit Goldrahmen, ein Draw Call für alle)
    if (kit.schilder && atlasSlot(text, grund)) { kit.schilder.push({ text, grund, x: x + Math.sin(ry) * 0.004, y: y + h / 2, z: z + Math.cos(ry) * 0.004, b: b + 0.03, h: h + 0.03, ry }); return; }
    kit.box(M.goldHell, b + 0.03, h + 0.03, 0.02, x, y - 0.015, z, ry);
    kit.geo(schildMat(text, grund), G.ebene, mx(x + Math.sin(ry) * 0.012, y + h / 2, z + Math.cos(ry) * 0.012, b, h, 1, 0, ry));
  }
  // ---------- Leuchtschild-Atlas: alle Gebäudenamen in einer Textur (16 Plätze à 512x128) ----------
  const AT = { c: null, tex: null, mat: null, slots: new Map(), mesh: null, neu: false };
  function atlasSlot(text, grund) {
    const k = text + "|" + grund;
    if (AT.slots.has(k)) return AT.slots.get(k);
    if (AT.slots.size >= 16) return null;
    if (!AT.c) {
      AT.c = document.createElement("canvas"); AT.c.width = 1024; AT.c.height = 1024;
      AT.tex = tex(AT.c);
      AT.mat = std({ map: AT.tex, roughness: 0.4, emissive: lin("#ffffff"), emissiveMap: AT.tex, emissiveIntensity: 0.18 });
      AT.mat.userData.nachtStark = 1.25; AT.mat.userData.nachtBasis = 0.18; nachtMats.push(AT.mat);
    }
    const i = AT.slots.size, sx = (i % 2) * 512, sy = Math.floor(i / 2) * 128, g = AT.c.getContext("2d");
    g.save(); g.translate(sx, sy);
    const r = 26, rr = (x, y, w, h, q) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, q) : g.rect(x, y, w, h); g.fill(); };
    const gl = g.createLinearGradient(0, 0, 0, 128); gl.addColorStop(0, "#fff1a8"); gl.addColorStop(0.5, "#ffc531"); gl.addColorStop(1, "#ffdf6e");
    g.fillStyle = gl; rr(0, 0, 512, 128, r + 4);
    g.fillStyle = "#ffffff"; rr(10, 10, 492, 108, r);
    g.fillStyle = grund; rr(17, 17, 478, 94, r - 6);
    g.fillStyle = "rgba(255,255,255,.25)"; g.fillRect(28, 22, 456, 20);
    let fs = 64; g.font = `700 ${fs}px ${FONT}`;
    while (g.measureText(text).width > 450 && fs > 30) { fs -= 2; g.font = `700 ${fs}px ${FONT}`; }
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 10; g.strokeStyle = "rgba(6,59,58,.35)"; g.strokeText(text, 256, 68);
    g.fillStyle = "#ffffff"; g.fillText(text, 256, 66);
    g.restore();
    AT.tex.needsUpdate = true;
    const uv = [sx / 1024, 1 - (sy + 128) / 1024, (sx + 512) / 1024, 1 - sy / 1024];
    AT.slots.set(k, uv); return uv;
  }
  // baut die gemeinsame Schild-Ebene aus allen fertigen Gebäuden neu (nur wenn sich etwas geändert hat)
  function schilderBauen() {
    AT.neu = false;
    if (!AT.mat) return;
    const liste = [];
    for (const rec of geb.values()) if (!rec.bau && rec.schilder) rec.schilder.forEach(s => liste.push([rec.halter.position, s]));
    if (AT.mesh) { stadtGruppe.remove(AT.mesh); AT.mesh.geometry.dispose(); AT.mesh = null; }
    if (!liste.length) return;
    const pos = new Float32Array(liste.length * 18), nor = new Float32Array(liste.length * 18), uv = new Float32Array(liste.length * 12);
    const ecken = [[-0.5, -0.5, 0, 1], [0.5, -0.5, 2, 1], [0.5, 0.5, 2, 3], [-0.5, -0.5, 0, 1], [0.5, 0.5, 2, 3], [-0.5, 0.5, 0, 3]];
    liste.forEach(([hp, s], n) => {
      const q = atlasSlot(s.text, s.grund) || [0, 0, 1, 1], c = Math.cos(s.ry), si = Math.sin(s.ry);
      ecken.forEach(([ex, ey, ui, vi], e) => {
        const lx = ex * s.b, ly = ey * s.h, o = (n * 6 + e);
        pos[o * 3] = hp.x + s.x + lx * c; pos[o * 3 + 1] = hp.y + s.y + ly; pos[o * 3 + 2] = hp.z + s.z - lx * si;
        nor[o * 3] = si; nor[o * 3 + 1] = 0; nor[o * 3 + 2] = c;
        uv[o * 2] = q[ui]; uv[o * 2 + 1] = q[vi];
      });
    });
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); bg.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); bg.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    bg.computeBoundingSphere();
    AT.mesh = new THREE.Mesh(bg, AT.mat); AT.mesh.castShadow = false; AT.mesh.receiveShadow = false;
    stadtGruppe.add(AT.mesh);
  }
  function streifenMarkise(hex) {
    return gc("markise" + hex, () => std({ map: tex(leinwand(64, 16, g => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#ffffff" : hex; g.fillRect(i * 8, 0, 8, 16); } }), true), roughness: 0.6 }));
  }
  function krone(kit, y, s) {
    kit.zyl(M.gold, 0.1 * s, 0.05 * s, 0, y, 0, 12);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; kit.kegel(M.gold, 0.035 * s, 0.09 * s, Math.cos(a) * 0.085 * s, y + 0.045 * s, Math.sin(a) * 0.085 * s, 4); kit.kugel(M.goldHell, 0.018 * s, Math.cos(a) * 0.085 * s, y + 0.14 * s, Math.sin(a) * 0.085 * s); }
    kit.kugel(farbe("#ff5d8f", { roughness: 0.15, metalness: 0.3 }), 0.025 * s, 0, y + 0.04 * s, 0.1 * s);
    kit.funkel.push([0, y + 0.12 * s, 0]);
    kit.top = Math.max(kit.top, y + 0.16 * s);
  }

  // ---------- Gebäude je "look" ----------
  // Lokale Koordinaten: Mitte des Feldes = (0,0), Grundfläche etwa -0.45..0.45. Sichtbare Seiten: +x und +z.
  function sockel(k, f, h) { k.box(M.sockel, f * 2, h || 0.04, f * 2, 0, 0, 0); }
  // Fassaden-Details (alles in vorhandenen Materialien -> keine zusätzlichen Draw Calls je Gebäude)
  // Balkonreihen auf den sichtbaren Seiten (+x, +z): Platte + Brüstung
  function balkone(k, cx, cz, w, y0, y1, dy, farbeR, proSeite) {
    const n = proSeite || 2;
    for (let y = y0; y <= y1 + 1e-6; y += dy) for (let q = 0; q < n; q++) {
      const off = (n === 1 ? 0 : (q / (n - 1) - 0.5) * w * 0.55), bw = w * (n === 1 ? 0.5 : 0.3);
      k.box(M.weiss, bw, 0.014, 0.07, cx + off, y, cz + w / 2 + 0.035);
      k.box(M.weiss, 0.07, 0.014, bw, cx + w / 2 + 0.035, y, cz + off);
      if (k.ultra) {   // Ultra: echtes Geländer aus Handlauf und Stäben statt einer vollen Brüstung
        const n2 = Math.max(3, Math.round(bw / 0.028));
        k.box(farbeR, bw, 0.008, 0.012, cx + off, y + 0.078, cz + w / 2 + 0.067);
        k.box(farbeR, 0.012, 0.008, bw, cx + w / 2 + 0.067, y + 0.078, cz + off);
        for (let i = 0; i <= n2; i++) {
          const o = (i / n2 - 0.5) * (bw - 0.008);
          k.box(farbeR, 0.005, 0.066, 0.005, cx + off + o, y + 0.014, cz + w / 2 + 0.067);
          k.box(farbeR, 0.005, 0.066, 0.005, cx + w / 2 + 0.067, y + 0.014, cz + off + o);
        }
      } else {
        k.box(farbeR, bw, 0.072, 0.01, cx + off, y + 0.014, cz + w / 2 + 0.067);   // Brüstung ca. 1 m
        k.box(farbeR, 0.01, 0.072, bw, cx + w / 2 + 0.067, y + 0.014, cz + off);
      }
    }
  }
  // gestreifte Markise (Farben als Vertex-Farben im Sammelmaterial)
  function markise(k, x, y, z, b, t, ry, f1, f2) {
    const n = 6, c = Math.cos(ry), sn = Math.sin(ry);
    for (let i = 0; i < n; i++) {
      const o = (i + 0.5) / n * b - b / 2;
      k.geo(M.vc, G.box, mx(x + o * c + sn * t * 0.45, y - t * 0.18, z - o * sn + c * t * 0.45, b / n + 0.002, 0.012, t, 0.38, ry, 0, "YXZ"), i % 2 ? f2 : f1);
    }
    for (let i = 0; i < n; i++) { const o = (i + 0.5) / n * b - b / 2; k.geo(M.vc, G.box, mx(x + o * c + sn * t * 0.9, y - t * 0.38, z - o * sn + c * t * 0.9, b / n + 0.002, 0.03, 0.008, 0, ry), i % 2 ? f2 : f1); }
  }
  // Hauseingang (lokal: Wand bei z=0, außen +z): Stufe, Rahmen, Glas-Doppeltür, Vordach mit Goldkante, Pflanzkübel, Wandleuchten
  function eingang(k, x, y0, z, ry, b, glasM, o) {
    o = o || {};
    const B = mx(x, y0, z, 1, 1, 1, 0, ry || 0), T = (mat, geo, mm, hex) => k.geo(mat, geo, B.clone().multiply(mm), hex);
    T(M.vc, G.box, mx(0, 0.004, 0.016, b + 0.06, 0.008, 0.032), "#ffffff");
    T(M.vc, G.box, mx(0, 0.1, 0.003, b + 0.026, 0.2, 0.008), "#ffffff");
    if (glasM) T(glasM, G.box, mx(0, 0.096, 0.0075, b, 0.176, 0.004)); else T(M.vc, G.box, mx(0, 0.096, 0.0075, b, 0.176, 0.004), "#a9e2f5");
    T(M.vc, G.box, mx(0, 0.096, 0.01, 0.004, 0.176, 0.004), "#ffffff");
    for (const s of [-1, 1]) T(M.vc, G.box, mx(s * 0.01, 0.09, 0.0125, 0.003, 0.04, 0.003), "#ffc531");
    if (o.dach !== false) {
      T(M.vc, G.box, mx(0, 0.212, 0.04, b + 0.09, 0.01, 0.08), "#ffffff");
      T(M.vc, G.box, mx(0, 0.212, 0.081, b + 0.09, 0.016, 0.005), o.kante || "#ffc531");
      if (o.saeulen) for (const s of [-1, 1]) T(M.gold, zylG(10), mx(s * (b / 2 + 0.035), 0.105, 0.072, 0.006, 0.21, 0.006));
      for (const s of [-1, 1]) T(M.vc, G.box, mx(s * (b / 2 + 0.024), 0.16, 0.008, 0.012, 0.022, 0.012), "#fff3c4");
    }
    if (o.teppich) T(M.vc, G.box, mx(0, 0.0015, 0.08, b * 0.7, 0.003, 0.09), o.teppich);
    if (o.kuebel !== false) for (const s of [-1, 1]) {
      T(M.vc, zylG(10, 1.25), mx(s * (b / 2 + 0.045), 0.014, 0.025, 0.012, 0.028, 0.012), "#ffffff");
      T(M.vc, G.kugelK, mx(s * (b / 2 + 0.045), 0.045, 0.025, 0.017, 0.022, 0.017), "#4fd16a");
      T(M.vc, G.kugelK, mx(s * (b / 2 + 0.045) + 0.006, 0.06, 0.03, 0.006, 0.006, 0.006), s > 0 ? "#ff7fb0" : "#ffd84a");
    }
  }
  // ---------- Ultra: Fassaden mit echter Tiefe ----------
  // Lisenen (senkrecht) und Gesimse (waagerecht) genau auf den Zellgrenzen der Fenster-Textur (die ist an Welt-Koordinaten
  // ausgerichtet) -> die Fenster wirken eingelassen. Alles im Sammelmaterial (Vertex-Farben), also ohne zusätzliche Draw Calls.
  function tiefe(k, mat, w, h, d, x, y0, z) {
    const du = mat.userData.fass[0], dv = mat.userData.fass[1], cw = 1 / (du * 4), rh = 1 / (dv * 4);
    const wx = k.welt[0], wz = k.welt[1], gl = !!mat.userData.glas;
    const fin = gl ? "#ffe9a8" : "#ffffff", ges = gl ? "#ffffff" : "#fff6e6", tf = gl ? 0.016 : 0.02, bf = Math.min(gl ? 0.01 : 0.016, cw * 0.16);
    // Lisenen auf allen vier Seiten
    for (let ax = 0; ax < 2; ax++) {
      const lo = ax ? z - d / 2 : x - w / 2, hi = ax ? z + d / 2 : x + w / 2, off = ax ? wz : wx;
      for (let n = Math.ceil((lo + off) / cw + 0.2); n * cw - off < hi - cw * 0.2; n++) {
        const p = n * cw - off;
        for (let s = -1; s <= 1; s += 2) {
          if (ax) k.geo(M.vc, G.box, mx(x + s * (w / 2 + tf / 2), y0 + h / 2, p, tf, h, bf), fin);
          else k.geo(M.vc, G.box, mx(p, y0 + h / 2, z + s * (d / 2 + tf / 2), bf, h, tf), fin);
        }
      }
    }
    // Gesimse: ein umlaufender Rahmen je Fensterreihe
    for (let n = Math.ceil(y0 / rh + 0.3); n * rh < y0 + h - rh * 0.3; n++) k.geo(M.vc, G.box, mx(x, n * rh, z, w + tf * 1.6, 0.009, d + tf * 1.6), ges);
  }
  // Ultra: Dachgarten mit Hecken-Rand, Pool, Liegen, Sonnenschirm und kleiner Palme
  function dachgarten(k, cx, cz, bw, bd, y, o) {
    o = o || {};
    const hk = "#4fd16a", rand = 0.022;
    // Hecken an den Rändern (o.hinten: nur hinten, damit vorne das Leuchtschild frei bleibt)
    if (!o.hinten) {
      k.geo(M.vc, G.box, mx(cx, y + 0.016, cz + bd / 2 - rand, bw - 0.02, 0.032, 0.024), hk);
      k.geo(M.vc, G.box, mx(cx + bw / 2 - rand, y + 0.016, cz, 0.024, 0.032, bd - 0.02), hk);
    }
    k.geo(M.vc, G.box, mx(cx, y + 0.016, cz - bd / 2 + rand, bw - 0.02, 0.032, 0.024), hk);
    k.geo(M.vc, G.box, mx(cx - bw / 2 + rand, y + 0.016, cz, 0.024, 0.032, bd - 0.02), hk);
    const bl = ["#ff7fb0", "#ffd84a", "#ffffff", "#c98bff"], bz = o.hinten ? cz - bd / 2 + rand : cz + bd / 2 - rand;
    for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6 - 0.5; k.geo(M.vc, G.kugelK, mx(cx + t * (bw - 0.06), y + 0.036, bz, 0.012, 0.01, 0.012), bl[i % 4]); }
    if (o.pool) { const [px, pz, pb, pt] = o.pool; k.box(M.weiss, pb + 0.03, 0.022, pt + 0.03, px, y, pz); k.box(M.wasser, pb, 0.024, pt, px, y + 0.001, pz); }
    (o.liegen || []).forEach(([lx, lz, r]) => { k.geo(M.vc, G.box, mx(lx, y + 0.012, lz, 0.035, 0.01, 0.08, 0, r || 0), "#ffffff"); k.geo(M.vc, G.box, mx(lx - Math.sin(r || 0) * 0.04, y + 0.024, lz - Math.cos(r || 0) * 0.04, 0.035, 0.01, 0.03, 0.7, r || 0, 0, "YXZ"), "#16b5b0"); });
    if (o.schirm) { const [sx, sz, f] = o.schirm; k.geo(M.vc, zylG(5), mx(sx, y + 0.05, sz, 0.004, 0.1, 0.004), "#ffffff"); k.geo(M.vc, kegelG(8), mx(sx, y + 0.12, sz, 0.07, 0.035, 0.07), f || "#ff5d8f"); }
    (o.palmen || []).forEach(([px, pz, s]) => { k.geo(M.vc, G.box, mx(px, y + 0.02, pz, 0.06, 0.04, 0.06), "#ffffff"); k.palme(px, pz, s, y + 0.04); });
    k.top = Math.max(k.top, y + 0.14);
  }
  const B = {};
  B.haus = (k, def, lvl) => {
    const dach = farbe(def.dach || "#ff8a5c", { roughness: 0.5 });
    sockel(k, 0.45); k.box(M.rasen, 0.86, 0.012, 0.86, 0, 0.04, 0);
    if (lvl <= 2) {
      const hh = lvl === 1 ? 0.3 : 0.52, w = lvl === 1 ? 0.48 : 0.52;
      k.box(M.wand, w, hh, w, -0.08, 0.05, -0.08);
      k.box(M.weiss, w + 0.04, 0.03, w + 0.04, -0.08, 0.05 + hh, -0.08);
      k.geo(dach, kegelG(4), mx(-0.08, 0.08 + hh + 0.11, -0.08, w * 0.82, 0.22, w * 0.82, 0, PI / 4));
      k.top = Math.max(k.top, 0.08 + hh + 0.22);
      k.box(M.tuerkis, 0.11, 0.17, 0.02, -0.08, 0.05, -0.08 + w / 2 + 0.005);
      markise(k, -0.08, 0.255, -0.08 + w / 2 + 0.01, 0.2, 0.1, 0, "#ff7fb0", "#ffffff");
      k.box(farbe("#ffd84a"), 0.03, 0.03, 0.03, -0.08 + w / 2 + 0.02, 0.05 + hh * 0.55, -0.08 + w / 2 + 0.02);
      if (lvl === 2) { k.box(M.weiss, 0.27, 0.035, 0.22, 0.26, 0.04, 0.27); k.box(M.wasser, 0.23, 0.04, 0.18, 0.26, 0.042, 0.27); k.box(M.weiss, w + 0.06, 0.02, 0.16, -0.08, 0.31, -0.08 + w / 2 + 0.08); }
      k.palme(0.3, -0.3, 0.55, 0.05); if (lvl === 2) k.palme(-0.33, 0.3, 0.5, 0.05);
      return;
    }
    const hh = [0, 0, 0.85, 1.3, 1.8][lvl - 1], w = 0.6, x0 = -0.04;
    k.box(M.wand, w, hh, w, x0, 0.05, x0);
    for (let y = 0.43; y < hh - 0.05; y += 0.24) k.box(M.weiss, w + 0.05, 0.022, w + 0.05, x0, 0.05 + y, x0);   // Geschoss-Bänder auf 0,48 / 0,72 / … (3-m-Etagen)
    k.box(dach, w + 0.06, 0.05, w + 0.06, x0, 0.05 + hh, x0);
    let top = 0.1 + hh;
    if (lvl >= 4) { k.box(M.wand, w * 0.62, 0.3, w * 0.62, x0 - 0.05, top, x0 - 0.05); k.box(dach, w * 0.66, 0.04, w * 0.66, x0 - 0.05, top + 0.3, x0 - 0.05); }
    k.box(M.weiss, 0.2, 0.03, 0.16, x0 + 0.16, top, x0 + 0.16); k.box(M.wasser, 0.17, 0.032, 0.13, x0 + 0.16, top + 0.001, x0 + 0.16);
    k.zyl(M.weiss, 0.006, 0.12, x0 + 0.2, top, x0 - 0.18, 5); k.kegel(farbe("#ff5d8f"), 0.09, 0.05, x0 + 0.2, top + 0.12, x0 - 0.18, 8);
    if (k.ultra) dachgarten(k, x0, x0, w + 0.06, w + 0.06, top - 0.0, { liegen: [[x0 + 0.165, x0 - 0.03, 0], [x0 + 0.245, x0 - 0.03, 0]], palmen: [[x0 - 0.24, x0 + 0.22, 0.3]], schirm: lvl === 3 ? [x0 - 0.2, x0 - 0.2, "#16b5b0"] : null });
    eingang(k, x0, 0.05, x0 + w / 2, 0, 0.13, null, { kante: lvl === 5 ? "#ffc531" : "#16b5b0" });
    k.box(M.vc, w + 0.014, 0.03, w + 0.014, x0, 0.05, x0, 0, "#ffe3b3");   // Sockelleiste
    if (!k.ultra) for (const [bx, bz, bw, bd] of [[0, (w + 0.06) / 2 - 0.006, w + 0.06, 0.012], [0, -(w + 0.06) / 2 + 0.006, w + 0.06, 0.012], [(w + 0.06) / 2 - 0.006, 0, 0.012, w + 0.06], [-(w + 0.06) / 2 + 0.006, 0, 0.012, w + 0.06]]) k.box(M.vc, bw, 0.022, bd, x0 + bx, 0.1 + hh, x0 + bz, 0, "#ffffff");   // Attika
    balkone(k, x0, x0, w, 0.48 + 0.022, hh - 0.12, 0.24, farbe(lvl === 5 ? "#ffc531" : "#16b5b0"), 2);
    if (def.name) schild(k, def.name, def.dach || "#ff8a5c", x0 + w / 2 + 0.035, 0.05 + hh - 0.02, x0 + w / 2 + 0.035, 0.36, PI / 4);
    if (lvl === 5) { [0.25, hh * 0.6, hh].forEach(y => k.box(M.gold, w + 0.07, 0.025, w + 0.07, x0, 0.05 + y, x0)); krone(k, top + 0.34, 1.2); }
    k.palme(0.36, 0.36, 0.5, 0.05);
  };
  B.park = (k, def, lvl) => {
    k.box(M.rasen, 0.92, 0.05, 0.92, 0, 0, 0);
    k.box(M.weg, 0.92, 0.054, 0.13, 0, 0, 0); k.box(M.weg, 0.13, 0.054, 0.92, 0, 0, 0);
    k.zyl(M.weiss, 0.17, 0.08, 0, 0.04, 0, 16); k.zyl(M.wasser, 0.14, 0.082, 0, 0.04, 0, 16);
    k.zyl(M.weiss, 0.035, 0.16, 0, 0.1, 0, 8); k.zyl(M.weiss, 0.07, 0.025, 0, 0.2, 0, 10);
    const ecken = [[-0.3, -0.3], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3]];
    ecken.slice(0, Math.min(4, lvl + 1)).forEach(([x, z], i) => k.palme(x, z, 0.62 + (i % 2) * 0.12, 0.05));
    const blumen = ["#ff7fb0", "#ffd84a", "#ffffff", "#c98bff", "#ff9f6b"];
    for (let i = 0; i < 4 + lvl * 2; i++) { const a = i * 2.4, r = 0.2 + (i % 3) * 0.06; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) < 0.08 || Math.abs(z) < 0.08) continue; k.kugel(farbe(blumen[i % 5], { roughness: 0.6 }), 0.025, x, 0.065, z, 0.8); }
    if (lvl >= 2) for (const [x, z] of [[0.18, 0.4], [0.4, 0.18]]) { k.box(farbe("#ff8a5c"), x > z ? 0.05 : 0.14, 0.02, x > z ? 0.14 : 0.05, x, 0.08, z); k.box(M.weiss, x > z ? 0.05 : 0.14, 0.025, x > z ? 0.14 : 0.05, x, 0.055, z); }
    if (lvl >= 3) { k.box(M.weiss, 0.24, 0.03, 0.18, -0.26, 0.04, 0.27); k.box(M.wasser, 0.2, 0.032, 0.14, -0.26, 0.042, 0.27); }
    if (lvl >= 4) { k.box(farbe("#ffd166"), 0.05, 0.16, 0.05, 0.27, 0.05, -0.27); k.geo(farbe("#ff5d8f"), G.box, mx(0.27, 0.14, -0.16, 0.06, 0.02, 0.24, -0.6, 0)); k.box(farbe("#16b5b0"), 0.1, 0.02, 0.1, 0.27, 0.2, -0.27); }
    if (lvl >= 5) { k.zyl(M.gold, 0.03, 0.1, 0, 0.22, 0, 8); k.kugel(M.gold, 0.05, 0, 0.36, 0); krone(k, 0.4, 0.9); }
    if (def.name) { k.zyl(M.weiss, 0.012, 0.2, 0.43, 0.04, 0.27, 6); k.zyl(M.weiss, 0.012, 0.2, 0.27, 0.04, 0.43, 6); schild(k, def.name, "#3cb371", 0.36, 0.17, 0.36, 0.3, PI / 4); }
    k.funkel.push([0, 0.26, 0]);
  };
  function dachDing(k, def, y) {
    if (def.id === "stempel_burger") {
      k.zyl(farbe("#ffb84d", { roughness: 0.5 }), 0.13, 0.05, 0, y, 0, 14);
      k.zyl(farbe("#5fcf6f"), 0.14, 0.015, 0, y + 0.05, 0, 14);
      k.zyl(farbe("#ff5d5d"), 0.125, 0.025, 0, y + 0.065, 0, 14);
      k.zyl(farbe("#ffd84a"), 0.135, 0.012, 0, y + 0.09, 0, 4);
      k.halb(farbe("#ffb84d", { roughness: 0.5 }), 0.13, 0, y + 0.1, 0, 0.65);
      for (let i = 0; i < 5; i++) k.kugel(M.weiss, 0.008, Math.cos(i * 1.3) * 0.07, y + 0.16 + (i % 2) * 0.02, Math.sin(i * 1.3) * 0.07);
    } else if (def.id === "pizza_leonardo") {
      k.geo(farbe("#ffcf5a", { roughness: 0.6 }), zylG(18), mx(0, y + 0.14, 0, 0.16, 0.02, 0.16, 1.2, PI / 4, 0, "YXZ"));
      k.geo(farbe("#ff9f43", { roughness: 0.6 }), zylG(18, 1, false), mx(0, y + 0.14, 0, 0.17, 0.016, 0.17, 1.2, PI / 4, 0, "YXZ"));
      for (let i = 0; i < 6; i++) { const a = i * 1.05; k.geo(farbe("#ff4d6d"), zylG(8), mx(Math.cos(a) * 0.07 * 0.7, y + 0.14 + Math.sin(a) * 0.07 * 0.93, Math.cos(a) * 0.07 * 0.7 + 0.012, 0.025, 0.012, 0.025, 1.2, PI / 4, 0, "YXZ")); }
      k.box(M.weiss, 0.03, 0.08, 0.03, 0, y, 0); k.top = Math.max(k.top, y + 0.3);
    } else if (def.id === "fischer_fritz") {
      k.kugel(farbe("#3fd9e0", { roughness: 0.3, metalness: 0.2 }), 0.12, 0, y + 0.12, 0, 0.55);
      k.geo(farbe("#3fd9e0", { roughness: 0.3, metalness: 0.2 }), kegelG(4), mx(-0.15, y + 0.12, 0.15 * 0, 0.06, 0.1, 0.02, 0, -PI / 4, PI / 2, "YXZ"));
      k.kugel(M.weiss, 0.022, 0.08, y + 0.15, 0.05); k.kugel(farbe("#2b2550"), 0.012, 0.09, y + 0.155, 0.065);
      k.box(M.weiss, 0.03, 0.06, 0.03, 0, y, 0);
    }
  }
  B.laden = (k, def, lvl) => {
    const wm = wand(def.farbe || "#ffffff"), hoch = 0.2 + (lvl - 1) * 0.15, w = 0.68, d = 0.62, x0 = -0.03, z0 = -0.05;
    sockel(k, 0.46);
    k.box(wm, w, hoch, d, x0, 0.04, z0);
    k.box(M.schaufenster, w - 0.08, 0.13, 0.012, x0, 0.06, z0 + d / 2 + 0.004);
    k.box(M.schaufenster, 0.012, 0.13, d - 0.08, x0 + w / 2 + 0.004, 0.06, z0);
    eingang(k, x0 + 0.14, 0.04, z0 + d / 2 + 0.008, 0, 0.1, M.schaufenster, { dach: false, kuebel: lvl >= 2 });
    k.box(M.vc, w + 0.012, 0.022, d + 0.012, x0, 0.04, z0, 0, "#ffe3b3");   // Sockelleiste
    const mk = streifenMarkise(def.markise || "#ff5d5d");
    k.geo(mk, G.box, mx(x0, 0.22, z0 + d / 2 + 0.06, w, 0.015, 0.13, 0.42, 0));
    k.geo(mk, G.box, mx(x0 + w / 2 + 0.06, 0.22, z0, 0.13, 0.015, d, 0, 0, -0.42));
    k.box(M.weiss, w + 0.04, 0.03, d + 0.04, x0, 0.04 + hoch, z0);
    if (lvl >= 3) { k.box(M.weiss, w + 0.02, 0.02, d + 0.02, x0, 0.04 + hoch * 0.55, z0); for (const q of [-0.18, 0.18]) { k.box(M.weiss, 0.16, 0.012, 0.06, x0 + q, 0.04 + hoch * 0.62, z0 + d / 2 + 0.03); k.box(farbe(def.markise || "#ff5d5d"), 0.16, 0.04, 0.008, x0 + q, 0.052 + hoch * 0.62, z0 + d / 2 + 0.058); } }
    // Café-Tische mit Sonnenschirm vor dem Laden
    for (const [tx, tz] of [[0.3, 0.38], [-0.2, 0.4]]) { k.zyl(M.weiss, 0.035, 0.008, tx, 0.07, tz, 8); k.zyl(M.weiss, 0.006, 0.03, tx, 0.04, tz, 4); k.zyl(M.weiss, 0.004, 0.08, tx, 0.04, tz, 4); k.kegel(farbe(def.markise || "#ff5d5d"), 0.06, 0.025, tx, 0.12, tz, 8); }
    const top = 0.07 + hoch;
    schild(k, def.name, def.markise || "#ff5d5d", x0 + 0.26, top + 0.01, z0 + 0.26, 0.5, PI / 4);
    dachDing(k, def, top);
    if (k.ultra) dachgarten(k, x0, z0, w + 0.04, d + 0.04, top, { hinten: true, pool: [x0 + 0.2, z0 - 0.17, 0.16, 0.11], liegen: [[x0 - 0.04, z0 - 0.21, PI / 2]] });
    if (lvl >= 3) { k.zyl(M.weiss, 0.005, 0.1, x0 - 0.22, top, z0 - 0.2, 5); k.kegel(farbe(def.markise || "#ff5d5d"), 0.08, 0.04, x0 - 0.22, top + 0.1, z0 - 0.2, 8); }
    if (lvl >= 4) { k.box(M.sockel, 0.12, 0.06, 0.1, x0 - 0.2, top, z0 + 0.15); k.palme(0.38, -0.34, 0.45, 0.04); }
    if (lvl >= 5) { k.box(M.gold, w + 0.06, 0.025, d + 0.06, x0, 0.04 + hoch - 0.01, z0); krone(k, k.top + 0.02, 1); }
    k.palme(-0.38, 0.36, 0.45, 0.04);
  };
  B.turm = (k, def, lvl) => {
    const H = (def.hoehe || 2.4) * [0.42, 0.55, 0.68, 0.84, 1.0][lvl - 1] * 0.95, gm = glas(def.farbe || "#5fa8d3"), x0 = -0.02;
    k.box(M.weiss, 0.84, 0.1, 0.84, 0, 0, 0);
    k.box(M.schaufenster, 0.74, 0.08, 0.74, 0, 0.1, 0);
    eingang(k, -0.12, 0, 0.42, 0, 0.16, M.schaufenster, { saeulen: true, teppich: "#16b5b0" });
    if (def.name) schild(k, def.name, (def.hoehe || 2.4) > 3 ? "#3f6fb0" : "#16b5b0", 0.31, 0.19, 0.31, 0.4, PI / 4);
    if ((def.hoehe || 2.4) > 3) {
      const teile = [[0.62, 0.5], [0.5, 0.3], [0.36, 0.14]];
      let y = 0.18;
      teile.forEach(([b, f], i) => {
        k.box(gm, b, H * f, b, x0, y, x0); y += H * f; k.box(i === 2 || lvl < 3 ? M.weiss : M.goldHell, b + 0.03, 0.03, b + 0.03, x0, y, x0); y += 0.03;
        if (k.ultra && i < 2) {   // Ultra: grüne Terrassen-Gärten auf den Rücksprüngen
          const b2 = teile[i + 1][0], tw = (b - b2) / 2, m = (b + b2) / 4;
          for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.geo(M.vc, G.box, mx(x0 + sx * m, y + 0.015, x0 + sz * m, sx ? tw - 0.014 : b - 0.02, 0.03, sz ? tw - 0.014 : b - 0.02), "#4fd16a");
          k.palme(x0 + m, x0 + m, 0.2, y + 0.03); k.palme(x0 - m, x0 + m, 0.18, y + 0.03); k.palme(x0 + m, x0 - m, 0.18, y + 0.03);
        }
      });
      k.zyl(M.goldHell, 0.03, 0.08, x0, y, x0, 8, 0.6); k.kegel(M.gold, 0.02, 0.3 + lvl * 0.04, x0, y + 0.08, x0, 6);
      k.funkel.push([x0, y + 0.4 + lvl * 0.04, x0]);
      if (lvl >= 5) krone(k, y - 0.03, 1.4);
    } else {
      k.box(gm, 0.6, H, 0.6, x0, 0.18, x0);
      for (const [x, z] of [[0.3, 0.3], [0.3, -0.3], [-0.3, 0.3]]) k.box(M.goldHell, 0.035, H, 0.035, x0 + x, 0.18, x0 + z);
      // Glas-Balkone mit goldenen Brüstungen (jede zweite Etage)
      balkone(k, x0, x0, 0.6, 0.72, 0.18 + H - 0.2, 0.48, M.goldHell, 1);   // jede zweite Etage (Raster 0,24)
      const y = 0.18 + H;
      k.box(M.weiss, 0.64, 0.04, 0.64, x0, y, x0);
      k.box(gm, 0.4, 0.16, 0.4, x0 - 0.04, y + 0.04, x0 - 0.04);
      if (lvl >= 3) { k.zyl(M.weiss, 0.12, 0.02, x0 + 0.14, y + 0.04, x0 + 0.14, 16); k.zyl(farbe("#ffd166"), 0.08, 0.022, x0 + 0.14, y + 0.04, x0 + 0.14, 16); }
      k.zyl(M.weiss, 0.008, 0.25, x0 - 0.1, y + 0.2, x0 - 0.1, 5);
      if (k.ultra) dachgarten(k, x0 - 0.04, x0 - 0.04, 0.4, 0.4, y + 0.2, { pool: [x0 + 0.03, x0 - 0.13, 0.12, 0.1], liegen: [[x0 + 0.06, x0 + 0.06, 0]], palmen: [[x0 - 0.16, x0 + 0.06, 0.26]] });
      if (lvl >= 5) krone(k, y + 0.2, 1.3);
    }
  };
  function tennisMat() {
    return gc("tennis", () => std({ map: tex(leinwand(256, 256, g => {
      g.fillStyle = "#5fcf6f"; g.fillRect(0, 0, 256, 256);
      g.fillStyle = "#16b5b0"; g.fillRect(40, 20, 176, 216);
      g.strokeStyle = "#ffffff"; g.lineWidth = 5; g.strokeRect(48, 28, 160, 200); g.strokeRect(70, 28, 116, 200);
      g.beginPath(); g.moveTo(70, 78); g.lineTo(186, 78); g.moveTo(70, 178); g.lineTo(186, 178); g.moveTo(128, 78); g.lineTo(128, 178); g.stroke();
    })), roughness: 0.85 }));
  }
  function rasenMat() {
    return gc("rasenStr", () => std({ map: tex(leinwand(128, 128, g => {
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#5fd36b" : "#4cc25c"; g.fillRect(0, i * 16, 128, 16); }
      g.strokeStyle = "#ffffff"; g.lineWidth = 3; g.strokeRect(8, 8, 112, 112); g.beginPath(); g.moveTo(8, 64); g.lineTo(120, 64); g.stroke(); g.beginPath(); g.arc(64, 64, 14, 0, TAU); g.stroke();
    })), roughness: 0.9 }));
  }
  B.sport = (k, def, lvl) => {
    if (def.id === "stadion") {
      const r = 0.45, h = 0.16 + lvl * 0.05;
      const beid = { side: THREE.DoubleSide };
      k.zyl(farbe("#ffffff", beid), r, h, 0, 0, 0, 28, 1, null, true);
      const sitz = farbe("#16b5b0", beid), sitz2 = farbe("#ff5d8f", beid);
      for (let i = 0; i < 3; i++) k.geo(i % 2 ? sitz2 : sitz, zylG(28, 0.75, true), mx(0, 0.06 + i * h * 0.27, 0, r - 0.04 - i * 0.025, h * 0.3, r - 0.04 - i * 0.025, PI, 0));
      k.geo(rasenMat(), zylG(24), mx(0, 0.03, 0, 0.27, 0.02, 0.27));
      k.box(M.weiss, 0.9, 0.03, 0.9, 0, 0, 0);
      if (lvl >= 3) k.geo(lvl >= 5 ? M.gold : M.weiss, gc("stadTorus", () => new THREE.TorusGeometry(1, 0.05, 6, 28)), mx(0, h + 0.01, 0, r, r, 1.4, PI / 2, 0));
      for (const [x, z] of [[0.42, 0.42], [-0.42, 0.42], [0.42, -0.42], [-0.42, -0.42]].slice(0, lvl >= 2 ? 4 : 2)) { k.zyl(M.weiss, 0.012, h + 0.25, x, 0, z, 5); k.box(M.lampe, 0.08, 0.05, 0.02, x, h + 0.25, z, Math.atan2(x, z)); }
      if (def.name) schild(k, def.name, "#2f9e57", 0.33, h * 0.45, 0.33, 0.4, PI / 4);
      if (lvl >= 5) krone(k, h + 0.08, 1.1);
      return;
    }
    k.box(M.weiss, 0.92, 0.04, 0.92, 0, 0, 0);
    k.geo(tennisMat(), G.ebene, mx(0, 0.042, 0, 0.88, 0.88, 1, -PI / 2, 0));
    k.box(M.weiss, 0.6, 0.05, 0.012, 0, 0.04, 0);
    const z = farbe("#2fae5a");
    for (const [x, zz] of [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]]) k.zyl(z, 0.01, 0.16, x, 0.04, zz, 5);
    k.box(z, 0.9, 0.012, 0.012, 0, 0.19, -0.44); k.box(z, 0.012, 0.012, 0.9, -0.44, 0.19, 0);
    if (lvl >= 2) for (let i = 0; i < 3; i++) k.box(i % 2 ? farbe("#ffd166") : farbe("#16b5b0"), 0.08, 0.04 + i * 0.04, 0.7, 0.4 + i * 0.0, 0.04, 0);
    if (lvl >= 3) for (const [x, zz] of [[-0.44, 0.44], [0.44, -0.44]]) { k.zyl(M.weiss, 0.012, 0.42, x, 0.04, zz, 5); k.box(M.lampe, 0.07, 0.04, 0.03, x, 0.46, zz); }
    if (lvl >= 4) k.box(farbe("#ff8a5c"), 0.6, 0.12, 0.1, 0, 0.04, -0.36);
    if (def.name) schild(k, def.name, "#16b5b0", 0.12, 0.2, 0.452, 0.34, 0);
    if (lvl >= 5) { k.zyl(M.gold, 0.04, 0.15, -0.3, 0.04, 0.3, 8); krone(k, 0.2, 0.9); }
  };
  B.fabrik = (k, def, lvl) => {
    const rosa = wand("#ff9ec4"), hoch = 0.3 + lvl * 0.06;
    sockel(k, 0.46);
    k.box(rosa, 0.72, hoch, 0.52, -0.04, 0.04, 0.06);
    for (let i = 0; i < 3; i++) k.geo(farbe("#ffd3e6", { roughness: 0.4 }), zylG(3), mx(-0.04 - 0.24 + i * 0.24, 0.04 + hoch + 0.05, 0.06, 0.13, 0.5, 0.13, PI / 2, 0, PI / 2, "XYZ"));
    k.top = 0.04 + hoch + 0.12;
    const kam = lvl >= 2 ? [[0.22, -0.3], [-0.12, -0.32]] : [[0.22, -0.3]];
    kam.forEach(([x, z]) => { k.geo(M.streifen, zylG(10, 0.8), mx(x, 0.04 + (hoch + 0.3) / 2, z, 0.06, hoch + 0.3, 0.06)); k.rauch.push([x, 0.04 + hoch + 0.32, z]); k.top = Math.max(k.top, 0.34 + hoch); });
    schild(k, def.name, "#ff5d8f", 0.12, 0.04 + hoch + 0.02, 0.3, 0.46, PI / 4);
    k.box(M.schaufenster, 0.62, 0.1, 0.012, -0.04, 0.06, 0.06 + 0.26 + 0.004);
    eingang(k, 0.2, 0.04, 0.33, 0, 0.1, M.schaufenster, { kante: "#ff7fb0" });
    if (lvl >= 2) { k.zyl(M.weiss, 0.008, 0.16, -0.32, 0.04 + hoch, 0.0, 5); k.geo(M.streifen, zylG(16), mx(-0.32, 0.04 + hoch + 0.2, 0.0, 0.08, 0.02, 0.08, PI / 2, PI / 4, 0, "YXZ")); }
    if (lvl >= 3) for (let i = 0; i < 2; i++) { k.zyl(M.weiss, 0.07, 0.3 + lvl * 0.04, 0.32, 0.04, -0.05 + i * 0.17, 12); k.kegel(farbe("#ff7fb0"), 0.075, 0.06, 0.32, 0.34 + lvl * 0.04 + 0.04, -0.05 + i * 0.17, 12); }
    if (lvl >= 5) krone(k, k.top + 0.02, 1.1);
  };
  B.segel = (k, def, lvl) => {
    const H = [1.1, 1.5, 1.9, 2.3, 2.7][lvl - 1];
    k.zyl(M.weiss, 0.42, 0.05, 0, 0, 0, 20); k.zyl(M.wasser, 0.38, 0.052, 0.1, 0, 0.1, 20);
    k.zyl(M.sockel, 0.3, 0.08, -0.05, 0.05, -0.05, 18);
    const s = new THREE.Shape();
    s.moveTo(-0.26, 0); s.lineTo(0.3, 0); s.quadraticCurveTo(0.34, H * 0.62, -0.24, H); s.lineTo(-0.26, H); s.lineTo(-0.26, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 16 });
    geo.translate(0, 0, -0.15);
    k.geo([M.weiss, glas("#cfe9f7")], geo, mx(-0.05, 0.12, -0.05, 1, 1, 1, 0, -PI / 4));
    geo.dispose();
    k.top = Math.max(k.top, 0.12 + H);
    k.geo(M.goldHell, zylG(8), mx(-0.05 - 0.26 * 0.707, 0.12 + (H + 0.3) / 2, -0.05 + 0.26 * 0.707 * -1 + 0.0, 0.02, H + 0.3, 0.02));
    for (let i = 1; i < 5; i++) k.box(M.goldHell, 0.02, 0.02, 0.3, -0.05 - 0.26 * 0.707, 0.12 + H * i / 5, -0.05 - 0.26 * 0.707, PI / 4);
    if (lvl >= 3) { k.zyl(M.weiss, 0.12, 0.02, 0.06, 0.12 + H * 0.82, 0.06, 16); k.zyl(farbe("#ffd166"), 0.08, 0.022, 0.06, 0.12 + H * 0.82, 0.06, 16); }
    k.funkel.push([-0.23, 0.12 + H + 0.3, -0.23]);
    if (lvl >= 5) krone(k, 0.12 + H + 0.3, 1.2);
    if (def.name) schild(k, def.name, "#16b5b0", 0.3, 0.14, 0.12, 0.36, PI / 3);
    k.palme(0.33, 0.26, 0.45, 0.05); k.palme(0.26, 0.34, 0.4, 0.05);
  };
  B.mall = (k, def, lvl) => {
    const gm = glas(def.farbe || "#8fd0e0"), hoch = 0.22 + 0.07 * (lvl - 1);
    k.box(M.sockel, 0.94, 0.03, 0.94, 0, 0, 0);
    k.box(gm, 0.86, hoch, 0.78, -0.02, 0.03, -0.04);
    k.box(M.weiss, 0.9, 0.035, 0.82, -0.02, 0.03 + hoch, -0.04);
    k.box(M.weiss, 0.9, 0.03, 0.82, -0.02, 0.03 + hoch * 0.5, -0.04);
    let y = 0.065 + hoch;
    if (lvl >= 3) { k.box(gm, 0.6, 0.14, 0.52, -0.1, y, -0.12); k.box(M.weiss, 0.64, 0.03, 0.56, -0.1, y + 0.14, -0.12); y += 0.17; }
    k.halb(lvl >= 5 ? M.gold : M.kuppel, 0.2, -0.1, y, -0.12, 0.8); k.zyl(M.goldHell, 0.21, 0.025, -0.1, y - 0.01, -0.12, 20);
    if (lvl >= 4) { k.halb(M.kuppel, 0.11, 0.24, 0.065 + hoch, 0.2, 0.8); k.zyl(M.goldHell, 0.115, 0.02, 0.24, 0.06 + hoch, 0.2, 16); }
    k.box(M.goldHell, 0.3, 0.02, 0.12, 0.1, 0.2, 0.39);
    eingang(k, 0.1, 0.03, 0.35, 0, 0.16, M.schaufenster, { dach: false, teppich: "#ff7fb0" });
    markise(k, -0.25, 0.17, 0.36, 0.22, 0.1, 0, "#ff7fb0", "#ffffff"); markise(k, 0.41, 0.17, -0.2, 0.22, 0.1, PI / 2, "#ffd166", "#ffffff");
    schild(k, def.name, "#16b5b0", 0.26, 0.065 + hoch, 0.26, 0.46, PI / 4);
    if (k.ultra) dachgarten(k, -0.02, -0.04, 0.9, 0.82, 0.065 + hoch, { hinten: true, pool: [0.3, -0.22, 0.13, 0.24], liegen: [[0.29, 0.0, 0], [0.35, 0.0, 0]], palmen: [[-0.33, 0.27, 0.3]], schirm: [0.02, 0.25, "#ffd166"] });
    k.palme(-0.4, 0.4, 0.42, 0.03); k.palme(0.4, -0.42, 0.42, 0.03);
    if (lvl >= 5) krone(k, y + 0.17, 1.1);
  };
  const zwiebelG = () => gc("zwiebel", () => new THREE.LatheGeometry([[0, 1], [0.06, 0.92], [0.2, 0.72], [0.48, 0.42], [0.5, 0.25], [0.38, 0.06], [0.3, 0]].map(p => new THREE.Vector2(p[0], p[1])).reverse(), 14));
  B.palast = (k, def, lvl) => {
    const hoch = 0.26 + lvl * 0.04;
    k.box(M.sockel, 0.94, 0.04, 0.94, 0, 0, 0);
    k.box(M.wand, 0.62, hoch, 0.5, -0.03, 0.04, -0.06);
    k.box(M.weiss, 0.66, 0.03, 0.54, -0.03, 0.04 + hoch, -0.06);
    for (let i = 0; i < 4; i++) { k.box(M.tuerkis, 0.08, 0.14, 0.01, -0.25 + i * 0.15, 0.06, 0.2); k.halb(M.tuerkis, 0.04, -0.25 + i * 0.15, 0.2, 0.2, 1); }
    const y = 0.07 + hoch;
    k.zyl(M.weiss, 0.12, 0.08, -0.03, y, -0.06, 14);
    k.geo(M.gold, zwiebelG(), mx(-0.03, y + 0.08, -0.06, 0.28, 0.32, 0.28)); k.top = Math.max(k.top, y + 0.4);
    k.zyl(M.gold, 0.008, 0.1, -0.03, y + 0.38, -0.06, 5);
    for (const [x, z] of [[0.3, 0.22], [-0.36, 0.22], [0.3, -0.36], [-0.36, -0.36]].slice(0, lvl >= 3 ? 4 : 2)) {
      k.zyl(M.weiss, 0.06, hoch + 0.18, x, 0.04, z, 10);
      k.geo(M.gold, zwiebelG(), mx(x, 0.22 + hoch, z, 0.14, 0.17, 0.14));
    }
    if (def.name) schild(k, def.name, "#ffc531", -0.03, 0.04 + hoch - 0.085, 0.2, 0.36, 0);
    k.palme(0.4, -0.05, 0.5, 0.04); k.palme(-0.1, 0.4, 0.5, 0.04);
    k.funkel.push([-0.03, y + 0.45, -0.06]);
    if (lvl >= 5) krone(k, y + 0.5, 1.2);
  };

  // ---------- Kran (für Baustellen) ----------
  function kranBauen(hoehe) {
    const k = new Kit(), m = M.gitter;
    k.box(m, 0.06, hoehe, 0.06, 0, 0, 0);
    const kopf = new Kit();
    kopf.box(m, 1.0, 0.05, 0.05, 0.32, 0, 0);
    kopf.box(M.weiss, 0.16, 0.08, 0.1, -0.24, -0.02, 0);
    kopf.box(M.tuerkis, 0.08, 0.07, 0.08, 0.06, -0.07, 0);
    kopf.kegel(farbe("#ffc531", { metalness: 0.5, roughness: 0.4 }), 0.04, 0.16, 0, 0.05, 0, 4);
    kopf.box(M.weiss, 0.006, 0.4, 0.006, 0.7, -0.4, 0);
    kopf.box(farbe("#ff9f43"), 0.05, 0.04, 0.05, 0.7, -0.44, 0);
    const g = k.bauen(false), kg = kopf.bauen(false);
    kg.position.y = hoehe; g.add(kg); g.userData.kopf = kg;
    return g;
  }

  // ---------- Gebäude verwalten ----------
  const geb = new Map();   // "x,y" -> Datensatz
  let stadtGruppe = null, funkelPunkte = [], rauchPunkte = [];
  function modellBauen(def, lvl, fx0, fy0) {
    // Wahrzeichen aus js/wahrzeichen3d.js (Gebäude mit "modell3d" in data.js)
    const W3 = window.LC_WAHRZEICHEN3D;
    if (W3 && def.modell3d && W3.hat(def.modell3d)) {
      try {
        let q = "hoch"; try { if (fx && fx.qualitaet) q = fx.qualitaet(); } catch (e) { }
        const r = W3.bauen(def, Math.max(1, Math.min(5, lvl)), { detail: UQ.an ? "ultra" : q === "niedrig" ? "niedrig" : "hoch", THREE });
        if (r) {
          r.nachtMats.forEach(m => { if (!nachtMats.includes(m)) nachtMats.push(m); });
          r.mats.forEach(m => { if (!alleMats.includes(m)) { m.userData.env = m.envMapIntensity; alleMats.push(m); } });
          letzteNacht = -1;
          return { g: r.gruppe, top: r.top, funkel: r.funkel || [], rauch: [], schilder: [], dreh: r.dreh || [] };
        }
      } catch (e) { console.warn("LeonCity 3D Wahrzeichen:", def.modell3d, e); }
    }
    const k = new Kit(), f = B[def.look] || B.haus;
    k.schilder = []; k.ultra = UQ.an; k.welt = [(fx0 || 0) + 0.5, (fy0 || 0) + 0.5];
    try { f(k, def, Math.max(1, Math.min(5, lvl))); } catch (e) { console.warn("LeonCity 3D:", def.look, e); }
    const g = k.bauen(true);
    return { g, top: Math.max(0.2, k.top), funkel: k.funkel, rauch: k.rauch, schilder: k.schilder };
  }
  function gebaeudeNeu(def, lvl, bau, x, y) {
    const halter = new THREE.Group();
    halter.position.set(x + 0.5, 0, y + 0.5);
    halter.userData.feld = { x, y };
    const m = modellBauen(def, lvl, x, y);
    halter.add(m.g);
    const rec = { halter, modell: m.g, top: m.top, funkel: m.funkel, rauch: m.rauch, schilder: m.schilder, dreh: m.dreh && m.dreh.length ? m.dreh : null, bau, lvl, start: 0.05, pop: undefined, defId: def.id };
    AT.neu = true;
    if (bau) {
      if (lvl > 1) { const vorher = modellBauen(def, lvl - 1); rec.start = clamp(vorher.top / m.top, 0.05, 0.95); vorher.g.traverse(o => o.geometry && o.geometry.dispose()); }
      const ger = new THREE.Mesh(G.box, M.geruest); ger.castShadow = false;
      ger.scale.set(0.9, 1, 0.9); halter.add(ger); rec.geruest = ger;
      const kr = kranBauen(m.top + 0.45); kr.position.set(0.42, 0, -0.42); halter.add(kr); rec.kran = kr;
    }
    stadtGruppe.add(halter); pickListe.push(halter);
    return rec;
  }
  function entsorgen(rec) {
    stadtGruppe.remove(rec.halter); AT.neu = true;
    const i = pickListe.indexOf(rec.halter); if (i >= 0) pickListe.splice(i, 1);
    rec.halter.traverse(o => { if (o.geometry && o.geometry !== G.box) o.geometry.dispose(); });
  }
  let neuesteBaustelle = null;
  function zeichneGebaeude(g, def, x, y, t, fortschritt) {
    if (!scene) return alt.zeichneGebaeude(g, def, x, y, t, fortschritt);
    const k = fortschritt == null ? 1 : fortschritt, bau = k < 1, lvl = (g && g.lvl) || 1;
    const id = x + "," + y, sig = def.id + "|" + lvl + "|" + (bau ? "b" : "f") + (UQ.an ? "u" : "");
    let rec = geb.get(id);
    if (!rec || rec.sig !== sig) {
      if (rec) entsorgen(rec);
      rec = gebaeudeNeu(def, lvl, bau, x, y); rec.sig = sig; geb.set(id, rec); schattenNeu = true;
      if (bau && frame > 2) { neuesteBaustelle = [x, y]; leonZiel(x, y); }
    }
    rec.used = frame;
    let hy = 1;
    if (bau) {
      hy = lerp(rec.start, 1, glatt(k));
      rec.modell.scale.y = hy;
      rec.geruest.scale.y = rec.top * hy + 0.06; rec.geruest.position.y = rec.geruest.scale.y / 2;
      if (rec.kran) rec.kran.userData.kopf.rotation.y = Math.sin(tJetzt * 0.7 + x) * 1.3 + 0.4;
      if (Math.abs(k - (rec.letzK || 0)) > 0.04) { rec.letzK = k; schattenNeu = true; }
    } else rec.modell.scale.y = 1;
    if (rec.dreh && !bau) for (const d of rec.dreh) d.obj.rotation.y = tJetzt * d.v;   // z. B. Karussell (Kapitel 2)
    return iso(x + 0.5, y + 0.5, rec.top * hy + 0.02)[1];
  }

  // ---------- Mega-Turm (Y-Grundriss, Rücksprünge, Nadel – wie in der Turm-Feier) ----------
  const TB = { BASIS: 1.9, FL_ENDE: 72, KOERPER: 96, NADEL: 24, W0: 2.3, L0: 8.8, SXZ: 0.05, SY: 0.098 };
  const S60 = Math.sin(PI / 3), DRITTEL = TAU / 3;
  const T_WINKEL = [PI / 2, PI / 2 + DRITTEL, PI / 2 + 2 * DRITTEL];
  function yForm(L, w) {
    const Rr = 1.35 * w, tt = w / (Rr * S60), s = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
      const a = T_WINKEL[i], dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
      const cl = Math.max(L[i], 1.85 * w) - w, cx = dx * cl, cy = dy * cl, b = a - PI / 3, b2 = a + PI / 3;
      const px = Rr * dx + tt * (Rr * Math.cos(b) - Rr * dx), py = Rr * dy + tt * (Rr * Math.sin(b) - Rr * dy);
      if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
      s.lineTo(cx - nx * w, cy - ny * w);
      s.absarc(cx, cy, w, a - PI / 2, a + PI / 2, false);
      s.lineTo(Rr * dx + tt * (Rr * Math.cos(b2) - Rr * dx), Rr * dy + tt * (Rr * Math.sin(b2) - Rr * dy));
      s.lineTo(Rr * Math.cos(b2), Rr * Math.sin(b2));
    }
    return s;
  }
  const T_ABSCHNITTE = (() => {
    const { BASIS, FL_ENDE, W0, L0 } = TB, LMIN = 1.85 * W0, DL = (L0 - LMIN) / 9, REIHE = [0, 2, 1], ab = [], Lj = [L0, L0, L0], hj = [];
    for (let j = 1; j <= 27; j++) hj.push(BASIS + 13 + (FL_ENDE - 1.6 - BASIS - 13) * Math.pow((j - 1) / 26, 0.92));
    ab.push({ a: BASIS, b: hj[0], L: Lj.slice(), w: W0 });
    for (let j = 0; j < 27; j++) { Lj[REIHE[j % 3]] -= DL; const wj = W0 * (1 - 0.32 * (j + 1) / 27); ab.push({ a: hj[j], b: j < 26 ? hj[j + 1] : FL_ENDE, L: Lj.map(l => Math.max(l * (1 - 0.18 * (j + 1) / 27), 1.85 * wj)), w: wj }); }   // deutlich verjüngt
    for (let j = 0; j < 8; j++) ab.push({ a: FL_ENDE + j * 3, b: FL_ENDE + (j + 1) * 3, L: [0, 0, 0], w: W0 * 0.64 * (1 - j / 8 * 0.58) });
    return ab;
  })();
  function tPrisma(k, L, w, y0, h, mats) {
    const geo = new THREE.ExtrudeGeometry(yForm(L, w), { depth: h, bevelEnabled: false, curveSegments: 4 });
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const r = Math.hypot(pos.getX(v), pos.getY(v)), kk = clamp((r - 1.2 * w) / (2.2 * w), 0, 1), f = 0.5 + 0.5 * kk * kk * (3 - 2 * kk);
      col[v * 3] = f; col[v * 3 + 1] = f * 0.97; col[v * 3 + 2] = f * 0.92;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    k.geo(mats, geo, mx(0, y0, 0, 1, 1, 1, -PI / 2, 0));
    geo.dispose();
  }
  let turmRec = null;
  // Kapitel 2: Sonnen-Riesenrad (Modell aus js/wahrzeichen3d.js) – gleiche Datensatz-Form wie der Mega-Turm
  function radBauen(stufe, bau) {
    const W3 = window.LC_WAHRZEICHEN3D, halter = new THREE.Group();
    let r = null;
    if (W3 && W3.zielBauen) {
      try {
        let q = "hoch"; try { if (fx && fx.qualitaet) q = fx.qualitaet(); } catch (e) { }
        r = W3.zielBauen(stufe, { bau, detail: UQ.an ? "ultra" : q === "niedrig" ? "niedrig" : "hoch", THREE });
      } catch (e) { console.warn("LeonCity 3D Riesenrad:", e); r = null; }
    }
    const blendMats = [];
    if (r) {
      halter.add(r.gruppe);
      // eigene Material-Kopien: nah herangezoomt wird das Rad durchsichtig (wie der Mega-Turm), ohne andere Gebäude zu ändern
      const kopie = new Map();
      r.gruppe.traverse(o => {
        if (!o.material || o.material.transparent) return;
        let m = kopie.get(o.material);
        if (!m) { m = o.material.clone(); m.userData = Object.assign({}, o.material.userData); kopie.set(o.material, m); blendMats.push(m); }
        o.material = m;
      });
      const mats = []; r.gruppe.traverse(o => { if (o.material && !mats.includes(o.material)) mats.push(o.material); });
      mats.forEach(m => { if (m.userData.nachtStark && !nachtMats.includes(m)) nachtMats.push(m); if (!alleMats.includes(m)) { m.userData.env = m.envMapIntensity; alleMats.push(m); } });
      letzteNacht = -1;
    }
    const finale = stufe >= 10, spitze = r ? r.spitze : 0.3;
    let kran = null;
    if (!finale) { kran = kranBauen(clamp(spitze * 0.7 + 0.6, 1.4, 3.4)); kran.position.set(-0.42, 0, -0.42); halter.add(kran); }
    halter.position.set(TURM_F[0] + 0.5, 0, TURM_F[1] + 0.5);
    halter.userData.feld = { x: TURM_F[0], y: TURM_F[1], turm: true };
    return { halter, neuG: null, kran, geruest: null, top: Math.max(0.6, spitze), kranTop: spitze, spitze, finale, update: r ? r.update : null, blendMats, alt: [] };
  }
  function turmBauen(stufe, bau, art) {
    if (art === "rad") return radBauen(stufe, bau);
    if (art === "palme") return palmBrunnenBauen();
    const { BASIS, KOERPER, NADEL, W0, L0, SXZ, SY } = TB;
    const halter = new THREE.Group(), inner = new THREE.Group();
    inner.scale.set(SXZ, SY, SXZ); inner.rotation.y = -PI / 12;
    halter.add(inner);
    const k = new Kit(), kNeu = new Kit();
    const finale = stufe >= 10;
    const schnitt = finale ? Infinity : BASIS + (KOERPER - BASIS) * Math.min(9, stufe) / 9;
    const neuAb = stufe >= 1 ? BASIS + (KOERPER - BASIS) * (Math.min(10, stufe) - 1) / 9 : Infinity;
    const alt2 = [M.goldDeck, M.goldFass];
    let oben = null;
    if (stufe > 0) T_ABSCHNITTE.forEach(s => {
      [[s.a, Math.min(s.b, neuAb), k], [Math.max(s.a, neuAb), s.b, kNeu]].forEach(([lo, hi0, kk]) => {
        const hi = Math.min(hi0, schnitt);
        if (hi - lo < 0.04) return;
        tPrisma(kk, s.L, s.w, lo, hi - lo, kk === k ? alt2 : [M.goldDeck, M.goldNeu]);
        if (hi >= schnitt - 0.01) oben = s;
      });
    });
    tPrisma(k, [L0 + 1.5, L0 + 1.5, L0 + 1.5], W0 + 0.9, 0.0, 1.0, [M.weiss, M.weiss]);
    tPrisma(k, [L0 + 0.7, L0 + 0.7, L0 + 0.7], W0 + 0.45, 1.0, 0.9, [M.goldHell, M.goldHell]);
    inner.add(k.bauen(true)); const neuG = kNeu.bauen(true); inner.add(neuG);
    let spitze;
    const aussen = new Kit();
    if (finale) {
      const teile = [[KOERPER, 10, 0.95, 0.62], [KOERPER + 10, 8, 0.5, 0.3], [KOERPER + 18, NADEL - 18, 0.24, 0.05]];
      teile.forEach(([y0, h, rb, rt], i) => { aussen.geo(i ? M.goldHell : M.gold, zylG(10, rt / rb), mx(0, (y0 + h / 2) * SY, 0, rb * SXZ * 1.4, h * SY, rb * SXZ * 1.4)); aussen.geo(M.goldHell, zylG(10), mx(0, y0 * SY + 0.02, 0, rb * SXZ * 1.8, 0.04, rb * SXZ * 1.8)); });
      spitze = (KOERPER + NADEL) * SY;
    } else {
      spitze = (stufe > 0 ? schnitt : 1.9) * SY;
      if (stufe === 0) {
        schild(aussen, "MEGA-TURM", "#ffc531", 0.0, 0.34, 0.62, 0.7, PI / 4);
        aussen.box(M.sockel, 0.95, 0.03, 0.95, 0, 0, 0);
      }
    }
    const g2 = aussen.bauen(true); halter.add(g2);
    let kran = null, geruest = null;
    if (!finale) {
      if (bau && oben) {
        const gk = new Kit();
        tPrisma(gk, oben.L.map(l => Math.max(l, 1.85 * oben.w) + 0.6), oben.w + 0.5, 0, 1, [null, M.geruest]);
        geruest = gk.bauen(false); geruest.scale.set(SXZ, SY * 3.2, SXZ); geruest.rotation.y = inner.rotation.y; geruest.position.y = spitze - 0.2; halter.add(geruest);
      }
      kran = kranBauen(1.4); kran.scale.set(1.6, 1.6, 1.6); kran.position.set(0.05, spitze, -0.05); halter.add(kran);
    }
    halter.position.set(TURM_F[0] + 0.5, 0, TURM_F[1] + 0.5);
    halter.userData.feld = { x: TURM_F[0], y: TURM_F[1], turm: true };
    const top = finale ? spitze : spitze + (kran ? 2.4 : 0.3);
    return { halter, neuG, kran, geruest, top: Math.max(0.6, finale ? spitze : spitze + 0.1), kranTop: top, spitze, finale };
  }
  let TURM_F = [5, 5];
  function zeichneTurm(stufe, x, y, t, fortschritt, art) {
    if (!scene) return alt.zeichneTurm(stufe, x, y, t, fortschritt, art);
    TURM_F = [x, y];
    const bau = fortschritt != null, sig = stufe + "|" + (bau ? "b" : "f") + "|" + (art || "turm");
    if (!turmRec || turmRec.sig !== sig) {
      if (turmRec) { stadtGruppe.remove(turmRec.halter); const i = pickListe.indexOf(turmRec.halter); if (i >= 0) pickListe.splice(i, 1); turmRec.halter.traverse(o => { if (o.geometry && o.geometry !== G.box) o.geometry.dispose(); }); if (turmRec.blendMats) turmRec.blendMats.forEach(m => { const a = alleMats.indexOf(m); if (a >= 0) alleMats.splice(a, 1); const b = nachtMats.indexOf(m); if (b >= 0) nachtMats.splice(b, 1); }); }
      turmRec = turmBauen(stufe, bau, art); turmRec.sig = sig; stadtGruppe.add(turmRec.halter); pickListe.push(turmRec.halter); schattenNeu = true;
      if (bau && frame > 2) leonZiel(x, y);
    }
    turmRec.used = frame;
    if (turmRec.update) turmRec.update(tJetzt);
    if (turmRec.kran) turmRec.kran.userData.kopf.rotation.y = tJetzt * (bau ? 0.6 : 0.15);
    M.goldNeu.emissiveIntensity = bau ? 0.25 + 0.25 * Math.sin(tJetzt * 5) : 0.06 + nacht * 0.25;
    if (turmRec.geruest) turmRec.geruest.position.y = turmRec.spitze - 0.25 + (bau ? (fortschritt || 0) * 0.1 : 0);
    return iso(x + 0.5, y + 0.5, turmRec.top)[1];
  }
  const kran = () => {};   // Kräne sind in 3D Teil der Baustellen

  // Nah herangezoomt wird der Turm durchsichtig, damit die Stadt dahinter sichtbar und antippbar bleibt
  let turmAlpha = 1;
  function turmBlende(dt) {
    if (!turmRec) return;
    let soll = 1;
    if (zoom > 1.35 && turmRec.spitze > 2.2) {
      for (const h of turmRec.blendMats ? [0.5, turmRec.spitze * 0.55] : [0.5]) {   // Riesenrad: auch die Radmitte prüfen (das Rad ist breit)
        const [tx, ty] = iso(TURM_F[0] + 0.5, TURM_F[1] + 0.5, h);
        if (tx > -W * 0.1 && tx < W * 1.1 && ty > 0 && ty < H * 1.15) soll = 0.38;
      }
    }
    let neu = turmAlpha + (soll - turmAlpha) * Math.min(1, dt * 6);
    if (Math.abs(neu - soll) < 0.01) neu = soll;
    if (neu === turmAlpha && turmRec.alphaAn === turmAlpha) return;
    turmAlpha = neu; turmRec.alphaAn = neu;
    (turmRec.blendMats || [M.goldFass, M.goldDeck, M.goldNeu]).forEach(m => {
      const tr = turmAlpha < 1;
      if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
      m.opacity = turmAlpha;
    });
  }

  // Neues Sandmonster außerhalb des Bildes: Kamera fliegt sanft hin, sonst Pfeil am Rand
  const monsterGesehen = new WeakSet();
  function monsterHinweis(t) {
    const L = window.LC_MONSTER && LC_MONSTER.debug && LC_MONSTER.debug.liste;
    if (!L || !L.length) return;
    for (const m of L) {
      if (!m || typeof m.x !== "number") continue;
      const [sx, sy] = iso(m.x + 0.5, m.y + 0.5, 0.2);
      const drin = sx > 30 && sx < W - 30 && sy > H * 0.14 && sy < H * 0.86;
      if (!monsterGesehen.has(m)) {
        monsterGesehen.add(m);
        if (!drin && frame > 30 && performance.now() - letztesSchieben > 1500 && !flug && !freiAktiv()) flugZu(m.x + 0.5, m.y + 0.5);
        continue;
      }
      if (drin) continue;
      // Pfeil am Bildrand
      const cx = W / 2, cy = H / 2, dx = sx - cx, dy = sy - cy, a = Math.atan2(dy, dx);
      const k = Math.min((W / 2 - 34) / Math.max(1, Math.abs(dx)), (H * 0.36) / Math.max(1, Math.abs(dy)));
      const px = cx + dx * k, py = cy + dy * k, puls = 1 + Math.sin(t * 6) * 0.12;
      ctx2.save(); ctx2.translate(px, py); ctx2.rotate(a); ctx2.scale(puls, puls);
      ctx2.fillStyle = "#ffc531"; ctx2.strokeStyle = "#ffffff"; ctx2.lineWidth = 4;
      ctx2.beginPath(); ctx2.moveTo(18, 0); ctx2.lineTo(-10, -14); ctx2.lineTo(-4, 0); ctx2.lineTo(-10, 14); ctx2.closePath(); ctx2.stroke(); ctx2.fill();
      ctx2.restore();
    }
  }

  // ---------- Leon ----------
  const leon = { obj: null, teile: null, pos: new THREE.Vector2(4.5, 7.45), weg: [], blick: PI / 4, winken: 2, ruhe: 0, heim: [4.5, 7.45], ziel: null };
  function baueLeonSelbst() {
    const g = new THREE.Group(), fig = new THREE.Group(); g.add(fig);
    const haut = farbe("#f2c49b", { roughness: 0.7 }), haar = farbe("#23264a", { roughness: 0.8 }), hoodie = farbe("#1f2b63", { roughness: 0.75 }), hoodieD = farbe("#18204b", { roughness: 0.8 }), jeans = farbe("#3f6fb8", { roughness: 0.8 }), weiss = farbe("#ffffff", { roughness: 0.5 });
    const mesh = (geo, mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); m.castShadow = true; return m; };
    const zyl = zylG(10), kugel = G.kugel;
    const beine = [-1, 1].map(s => {
      const p = new THREE.Group(); p.position.set(0.07 * s, 0.42, 0); fig.add(p);
      p.add(mesh(zyl, jeans, 0, -0.17, 0, 0.058, 0.34, 0.058));
      p.add(mesh(G.box, weiss, 0, -0.375, 0.03, 0.09, 0.07, 0.16));
      p.add(mesh(G.box, farbe("#b9e6ff"), 0, -0.405, 0.03, 0.092, 0.015, 0.162));
      return p;
    });
    const torso = new THREE.Group(); torso.position.y = 0.42; fig.add(torso);
    torso.add(mesh(zylG(12, 0.86), hoodie, 0, 0.16, 0, 0.15, 0.32, 0.12));
    torso.add(mesh(kugel, hoodie, 0, 0.31, 0, 0.15, 0.07, 0.12));
    torso.add(mesh(G.box, hoodieD, 0, 0.05, 0.105, 0.17, 0.07, 0.03));
    torso.add(mesh(kugel, hoodieD, 0, 0.34, -0.08, 0.1, 0.07, 0.06));
    [-1, 1].forEach(s => torso.add(mesh(zylG(4), weiss, 0.03 * s, 0.25, 0.115, 0.005, 0.08, 0.005)));
    // goldene Krone auf der Brust
    const kr = new THREE.Shape(); kr.moveTo(-0.05, 0); kr.lineTo(0.05, 0); kr.lineTo(0.06, 0.05); kr.lineTo(0.03, 0.025); kr.lineTo(0, 0.06); kr.lineTo(-0.03, 0.025); kr.lineTo(-0.06, 0.05); kr.lineTo(-0.05, 0);
    const krG = gc("leonKrone", () => new THREE.ExtrudeGeometry(kr, { depth: 0.012, bevelEnabled: false }));
    const krM = new THREE.Mesh(krG, M.gold); krM.position.set(0, 0.17, 0.118); krM.scale.set(1.3, 1.3, 1); torso.add(krM);
    const arme = [-1, 1].map(s => {
      const p = new THREE.Group(); p.position.set(0.17 * s, 0.3, 0); torso.add(p);
      p.add(mesh(zyl, hoodie, 0, -0.13, 0, 0.045, 0.27, 0.045));
      p.add(mesh(kugel, haut, 0, -0.29, 0, 0.042));
      return p;
    });
    const kopf = new THREE.Group(); kopf.position.y = 0.82; fig.add(kopf);
    kopf.add(mesh(zylG(8), haut, 0, -0.06, 0, 0.045, 0.06, 0.045));
    kopf.add(mesh(kugel, haut, 0, 0.06, 0, 0.13, 0.14, 0.125));
    const haarG = gc("leonHaar", () => new THREE.SphereGeometry(1, 16, 10, 0, TAU, 0, 1.25));
    const h1 = mesh(haarG, haar, 0, 0.075, -0.008, 0.138, 0.15, 0.134); h1.rotation.x = -0.25; kopf.add(h1);
    [-1, 1].forEach(s => kopf.add(mesh(kugel, haut, 0.128 * s, 0.05, 0, 0.025, 0.035, 0.02)));
    [-1, 1].forEach(s => { kopf.add(mesh(kugel, weiss, 0.045 * s, 0.07, 0.11, 0.024, 0.028, 0.015)); kopf.add(mesh(kugel, farbe("#23264a"), 0.047 * s, 0.068, 0.122, 0.013, 0.016, 0.008)); kopf.add(mesh(G.box, haar, 0.047 * s, 0.112, 0.112, 0.045, 0.01, 0.01)); });
    const mund = new THREE.Mesh(gc("mund", () => new THREE.TorusGeometry(0.035, 0.007, 4, 10, PI)), farbe("#d9506f")); mund.position.set(0, 0.025, 0.118); mund.rotation.z = PI; kopf.add(mund);
    [-1, 1].forEach(s => { const b = mesh(kugel, farbe("#ffa3a3", { roughness: 0.9 }), 0.075 * s, 0.03, 0.1, 0.022, 0.014, 0.006); kopf.add(b); });
    fig.scale.setScalar(0.72);
    // leuchtender Ring
    const ring = new THREE.Group(); g.add(ring);
    const rm = new THREE.MeshBasicMaterial({ color: lin("#3fd6ff"), transparent: true, opacity: 0.95, depthWrite: false });
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.022, 6, 40), rm); r1.rotation.x = PI / 2; r1.position.y = 0.025; ring.add(r1);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32), new THREE.MeshBasicMaterial({ map: T.leucht, color: lin("#2fb8ff"), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -PI / 2; glow.position.y = 0.02; ring.add(glow);
    const puls = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.32, 40), new THREE.MeshBasicMaterial({ color: lin("#9ff0ff"), transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    puls.rotation.x = -PI / 2; puls.position.y = 0.03; ring.add(puls);
    return { g, fig, beine, arme, kopf, torso, puls, glow };
  }
  function leonBauen() {
    let f = null;
    try {
      const LM = window.LC_MODELLE;
      if (LM && typeof LM.leon === "function") {
        const r = LM.leon({ srgb: true });
        const obj = r && (r.isObject3D ? r : r.obj || r.gruppe || r.group);
        if (obj && obj.isObject3D) {
          f = baueLeonSelbst(); f.fig.visible = false; f.fremd = r; f.g.add(obj);
          const box = new THREE.Box3().setFromObject(obj), hh = box.max.y - box.min.y;
          if (hh > 0) obj.scale.multiplyScalar(0.72 / hh);
          f.fremdObj = obj;
        }
      }
    } catch (e) { f = null; }
    if (!f) f = baueLeonSelbst();
    f.g.scale.setScalar(FS);   // Figur ist intern 0,72 hoch -> 1,40 m
    f.g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    leon.teile = f; leon.obj = f.g; scene.add(f.g);
  }
  function aufStrasse(p) { return Math.abs(p[0] - 4.5) < Math.abs(p[1] - 4.5) ? [4.5, p[1]] : [p[0], 4.5]; }
  function leonZiel(i, j) {
    if (!leon.obj || freiAktiv()) return;   // im Lauf-Modus steuert der Spieler selbst
    let stop = [i + 1.08, j + 1.08];
    if (i === 4 || j === 4) stop = [i + 0.5, j + 0.5];
    if (leon.ziel && leon.ziel[0] === stop[0] && leon.ziel[1] === stop[1]) return;
    leonWeg(stop);
  }
  function leonWeg(stop) {
    const cur = [leon.pos.x, leon.pos.y], a = aufStrasse(cur), b = aufStrasse(stop), w = [];
    if (Math.hypot(a[0] - cur[0], a[1] - cur[1]) > 0.05) w.push(a);
    const gleicheLinie = (a[0] === 4.5 && b[0] === 4.5) || (a[1] === 4.5 && b[1] === 4.5);
    if (!gleicheLinie) w.push([4.5, 4.5]);
    w.push(b); w.push(stop);
    leon.weg = w; leon.ziel = stop; leon.ruhe = 0;
  }
  function leonUpdate(dt, t) {
    if (freiAktiv()) { freiLeon(dt, t); return; }
    const L = leon.teile; if (!L) return;
    let laeuft = false;
    if (leon.weg.length) {
      const z = leon.weg[0], dx = z[0] - leon.pos.x, dz = z[1] - leon.pos.y, d = Math.hypot(dx, dz), v = 1.7 * dt;
      if (d <= v) { leon.pos.set(z[0], z[1]); leon.weg.shift(); if (!leon.weg.length) leon.winken = 2.6; }
      else { leon.pos.x += dx / d * v; leon.pos.y += dz / d * v; laeuft = true; const soll = Math.atan2(dx, dz); let dd = soll - leon.blick; while (dd > PI) dd -= TAU; while (dd < -PI) dd += TAU; leon.blick += dd * Math.min(1, dt * 12); }
    } else {
      leon.ruhe += dt;
      let dd = PI / 4 - leon.blick; while (dd > PI) dd -= TAU; while (dd < -PI) dd += TAU; leon.blick += dd * Math.min(1, dt * 5);
      if (leon.ruhe > 18 && leon.ziel && (leon.ziel[0] !== leon.heim[0] || leon.ziel[1] !== leon.heim[1])) leonWeg(leon.heim.slice());
      if (leon.ruhe % 7 < dt) leon.winken = 2.2;
    }
    leon.obj.position.set(leon.pos.x, 0, leon.pos.y);
    const fig = L.fremdObj || L.fig; fig.rotation.y = leon.blick;
    if (L.fremd) {
      if (!laeuft && leon.winken > 0) leon.winken -= dt;
      const zustand = laeuft ? "laufen" : leon.winken > 0 ? "winken" : "stehen";
      try { if (L.zustand !== zustand && typeof L.fremd.spiele === "function") { L.fremd.spiele(zustand); L.zustand = zustand; } if (typeof L.fremd.update === "function") L.fremd.update(dt); } catch (e) {}
    }
    if (!L.fremdObj) {
      const ph = t * 9;
      if (laeuft) {
        L.beine[0].rotation.x = Math.sin(ph) * 0.7; L.beine[1].rotation.x = -Math.sin(ph) * 0.7;
        L.arme[0].rotation.x = -Math.sin(ph) * 0.6; L.arme[1].rotation.x = Math.sin(ph) * 0.6; L.arme[0].rotation.z = 0; L.arme[1].rotation.z = 0;
        L.fig.position.y = Math.abs(Math.sin(ph)) * 0.025;
      } else {
        L.beine[0].rotation.x *= 0.8; L.beine[1].rotation.x *= 0.8; L.arme[1].rotation.x *= 0.8; L.fig.position.y = Math.sin(t * 2) * 0.004;
        if (leon.winken > 0) { leon.winken -= dt; L.arme[0].rotation.x = 0; L.arme[0].rotation.z = lerp(L.arme[0].rotation.z, -2.6 + Math.sin(t * 12) * 0.35, Math.min(1, dt * 10)); }
        else { L.arme[0].rotation.x *= 0.8; L.arme[0].rotation.z *= 0.85; }
        L.arme[1].rotation.z = 0.12; L.kopf.rotation.z = Math.sin(t * 1.3) * 0.06;
      }
    }
    const p = 0.5 + 0.5 * Math.sin(t * 3);
    L.puls.scale.setScalar(1 + ((t * 0.8) % 1) * 0.8); L.puls.material.opacity = 0.6 * (1 - ((t * 0.8) % 1));
    L.glow.material.opacity = 0.6 + 0.3 * p;
  }

  // ---------- Welt-Kulisse ----------
  const ups = [];   // Dinge mit eigener Animation: f(dt, t)
  const extraIM = [];   // [InstancedMesh, volle Anzahl, feste Basis] – Extras, die bei niedriger Qualität halbiert werden
  let himmelMat = null, sonneSprite = null, mondSprite = null, sterne = null, meerMat = null, lampGlow = null, wolken = [];
  const sonnenRicht = new THREE.Vector3(0.6, 0.8, -0.2).normalize();
  const FARBE = {
    tag: { oben: lin("#3d9df0"), mitte: lin("#a9dcf7"), hor: lin("#ffe9b0") },
    gold: { oben: lin("#4a62cf"), mitte: lin("#ff9cc6"), hor: lin("#ffc45c") },
    nacht: { oben: lin("#17246e"), mitte: lin("#3a43a8"), hor: lin("#8a63bf") }
  };
  // Koordinaten am Festland: u entlang der Küste (Bildschirm rechts), w landeinwärts (vom Betrachter weg)
  const KUESTE = -16, BR_Z = KUESTE - 4.5, BRU = (4.5 - BR_Z) / WURZEL2;
  const EU = [1 / WURZEL2, -1 / WURZEL2], EW = [-1 / WURZEL2, -1 / WURZEL2], K0 = [KUESTE / 2, KUESTE / 2];
  const uw = (u, w) => [K0[0] + u * EU[0] + w * EW[0], K0[1] + u * EU[1] + w * EW[1]];
  const BLOCK = BRU / 4;

  function himmelBauen() {
    himmelMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uOben: { value: FARBE.tag.oben.clone() }, uMitte: { value: FARBE.tag.mitte.clone() }, uHor: { value: FARBE.tag.hor.clone() }, uSonne: { value: sonnenRicht.clone() }, uSonneF: { value: new THREE.Color(1, 0.8, 0.45) } },
      vertexShader: "varying vec3 vD; void main(){ vD = (modelMatrix*vec4(position,1.0)).xyz - cameraPosition; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }",
      fragmentShader: [
        "uniform vec3 uOben; uniform vec3 uMitte; uniform vec3 uHor; uniform vec3 uSonne; uniform vec3 uSonneF; varying vec3 vD;",
        "void main(){ vec3 d = normalize(vD); float h = d.y;",
        " vec3 c = mix(uHor, uMitte, smoothstep(0.0, 0.2, h));",
        " c = mix(c, uOben, smoothstep(0.18, 0.75, h));",
        " c = mix(c, uHor, 1.0 - smoothstep(-0.1, 0.0, h));",
        " float s = max(dot(d, uSonne), 0.0);",
        " c += uSonneF * (pow(s, 6.0) * 0.35 + pow(s, 90.0) * 0.8);",
        " gl_FragColor = vec4(c, 1.0);",
        "#include <tonemapping_fragment>",
        "#include <encodings_fragment>",
        "}"].join("\n")
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), himmelMat);
    dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);
    ups.push(() => dome.position.copy(camera.position));
    // Sonne & Mond
    sonneSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.leucht, color: lin("#fff2c0"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    sonneSprite.scale.set(90, 90, 1); scene.add(sonneSprite);
    mondSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(leinwand(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,255,240,1)"); r.addColorStop(0.32, "rgba(255,250,225,1)"); r.addColorStop(0.36, "rgba(210,220,255,.5)"); r.addColorStop(1, "rgba(180,190,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); g.fillStyle = "rgba(220,215,200,.5)"; g.beginPath(); g.arc(54, 58, 6, 0, TAU); g.arc(72, 72, 4, 0, TAU); g.fill(); })), transparent: true, depthWrite: false, fog: false }));
    mondSprite.scale.set(70, 70, 1); scene.add(mondSprite);
    // Sterne
    const sg = new THREE.BufferGeometry(), sp = [], r = rng(5);
    for (let i = 0; i < 500; i++) { const a = r() * TAU, e = 0.08 + r() * 1.4, d = 700; sp.push(Math.cos(a) * Math.cos(e) * d, Math.sin(e) * d, Math.sin(a) * Math.cos(e) * d); }
    sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    sterne = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    sterne.frustumCulled = false; scene.add(sterne);
    ups.push(() => { sterne.position.copy(camera.position); sonneSprite.position.copy(camera.position).addScaledVector(sonnenRicht, 700); });
    // Wolken
    const wt = tex(leinwand(256, 128, g => { [[60, 80, 46], [110, 60, 56], [160, 72, 48], [200, 86, 34], [120, 90, 50]].forEach(b => { const rr = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]); rr.addColorStop(0, "rgba(255,255,255,.95)"); rr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = rr; g.fillRect(0, 0, 256, 128); }); }));
    for (let i = 0; i < 9; i++) {
      const m = new THREE.SpriteMaterial({ map: wt, transparent: true, depthWrite: false, opacity: 0.85, fog: false, color: i % 2 ? 0xffffff : 0xffe3ee });
      const s = new THREE.Sprite(m), a = -0.4 + (i / 9) * 2.4 + PI * 1.1, d = 260 + (i % 3) * 60;
      s.position.set(5 + Math.cos(a) * d, 40 + (i * 23 % 50), 5 + Math.sin(a) * d); const sc = 120 + (i * 37 % 80); s.scale.set(sc, sc / 2, 1);
      scene.add(s); wolken.push(s);
    }
  }
  function wasserNormalen() {
    const n = 256, c = leinwand(n, n, (g) => {
      const img = g.createImageData(n, n), W8 = [[3, 1, 1, 0], [1, 4, 0.8, 1], [5, -2, 0.5, 2], [-2, 3, 0.6, 0.5], [7, 5, 0.25, 1.3], [9, -7, 0.18, 2.2], [-11, 4, 0.12, 0.7]];
      const hgt = (x, y) => W8.reduce((s, [kx, ky, a, p]) => s + a * Math.sin(TAU * (kx * x + ky * y) / n + p), 0);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1), nx = -dx * 2.2, ny = -dy * 2.2, l = Math.hypot(nx, ny, 1), i = (y * n + x) * 4;
        img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    });
    const t = tex(c, true, false); return t;
  }
  function rundRechteck(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function meerBauen() {
    const nt = wasserNormalen(); nt.repeat.set(90, 90);
    meerMat = std({ color: lin("#13b3c9"), roughness: 0.16, metalness: 0.05, envMapIntensity: 0.85, normalMap: nt, normalScale: new THREE.Vector2(0.45, 0.45) });
    const meer = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), meerMat); meer.rotation.x = -PI / 2; meer.position.set(5, -0.16, 5); meer.receiveShadow = true; scene.add(meer);
    ups.push((dt, t) => { nt.offset.set(t * 0.012, t * 0.007); });
    // Lagune (helles Flachwasser) rund um die Insel
    const sp = N + 10, lag = tex(leinwand(512, 512, (g, w) => {
      const p = w / sp;
      for (let i = 0; i < 14; i++) { const e = 4.6 - i * 0.28; g.fillStyle = `rgba(150,248,236,${0.08 + i * 0.012})`; rundRechteck(g, (5 - e) * p, (5 - e) * p, (N + 2 * e) * p, (N + 2 * e) * p, (e + 1.2) * p); g.fill(); }
    }), false);
    const lagM = new THREE.Mesh(new THREE.PlaneGeometry(sp, sp), new THREE.MeshBasicMaterial({ map: lag, transparent: true, depthWrite: false, color: lin("#bffaf2") }));
    lagM.rotation.x = -PI / 2; lagM.position.set(N / 2, -0.12, N / 2); scene.add(lagM); lagunenMesh = lagM;
    // Brandung
    const schaumM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false });
    const s = new THREE.Shape(); const e1 = 1.32, e2 = 1.5;
    const rr = (sh, e, r, gegen) => { const a = -N / 2 - e, b = N / 2 + e; if (!gegen) { sh.moveTo(a + r, a); sh.lineTo(b - r, a); sh.absarc(b - r, a + r, r, -PI / 2, 0); sh.lineTo(b, b - r); sh.absarc(b - r, b - r, r, 0, PI / 2); sh.lineTo(a + r, b); sh.absarc(a + r, b - r, r, PI / 2, PI); sh.lineTo(a, a + r); sh.absarc(a + r, a + r, r, PI, PI * 1.5); } else { sh.moveTo(a + r, a); sh.absarc(a + r, a + r, r, PI * 1.5, PI, true); sh.lineTo(a, b - r); sh.absarc(a + r, b - r, r, PI, PI / 2, true); sh.lineTo(b - r, b); sh.absarc(b - r, b - r, r, PI / 2, 0, true); sh.lineTo(b, a + r); sh.absarc(b - r, a + r, r, 0, -PI / 2, true); } };
    rr(s, e2, 1.3); const loch = new THREE.Path(); rr(loch, e1, 1.15, true); s.holes.push(loch);
    const schaum = new THREE.Mesh(new THREE.ShapeGeometry(s, 8), schaumM); schaum.rotation.x = -PI / 2; schaum.position.set(N / 2, -0.1, N / 2); scene.add(schaum); schaumMesh = schaum;
    ups.push((dt, t) => { const k = 1 + 0.012 * Math.sin(t * 1.3); schaum.scale.set(k, k, 1); schaumM.opacity = (0.55 + 0.25 * Math.sin(t * 1.3 + 1)) * (1 - nacht * 0.4); });
  }
  // Insel: Sandsockel + Boden-Textur (Straßen, Bauland, abgesperrte Dünen)
  let bodenTex = null, bodenKey = "", bodenCanvas = null;
  const B_SPAN = () => N + 3.2;
  function inselBauen() {
    const s = new THREE.Shape(), a = -N / 2 - 1.2, b = N / 2 + 1.2, r = 1.1;
    s.moveTo(a + r, a); s.lineTo(b - r, a); s.absarc(b - r, a + r, r, -PI / 2, 0); s.lineTo(b, b - r); s.absarc(b - r, b - r, r, 0, PI / 2); s.lineTo(a + r, b); s.absarc(a + r, b - r, r, PI / 2, PI); s.lineTo(a, a + r); s.absarc(a + r, a + r, r, PI, PI * 1.5);
    const sg = new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.25, bevelSegments: 2, curveSegments: 10 });
    const sm = new THREE.Mesh(sg, std({ color: lin("#f6d58a"), roughness: 0.95, envMapIntensity: 0.3 }));
    sm.rotation.x = -PI / 2; sm.position.set(N / 2, -0.88, N / 2); sm.receiveShadow = true; scene.add(sm);
    if (UG) { UB = UG.boden({ N, span: B_SPAN(), detail: UGD0() }); scene.add(UB.mesh); return; }   // Boden aus js/umgebung3d.js
    bodenCanvas = document.createElement("canvas"); bodenCanvas.width = bodenCanvas.height = 2048;
    bodenTex = tex(bodenCanvas, false);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(B_SPAN(), B_SPAN()), std({ map: bodenTex, roughness: 0.92, envMapIntensity: 0.25, alphaTest: 0.5, transparent: false }));
    top.rotation.x = -PI / 2; top.position.set(N / 2, 0.0, N / 2); top.receiveShadow = true; scene.add(top);
  }
  function bodenMalen(welt) {
    if (UB) { UB.malen(welt, { plaetze: [[4.5, N + 0.75, 0.62, "#ffd166"], [...BRUNNEN2(), 0.48, "#2fc4bc"]], thema: welt.ort }); return; }
    const g = bodenCanvas.getContext("2d"), S = 2048, P = S / B_SPAN(), O = 1.6, X = u => (u + O) * P;
    const sp = (i, j) => i >= 0 && j >= 0 && i < N && j < N && welt.strasse(i, j);
    const gs = (i, j) => welt.gesperrt && welt.gesperrt(i, j);
    g.clearRect(0, 0, S, S);
    // Strand
    const sl = g.createLinearGradient(0, 0, S, S); sl.addColorStop(0, "#fad88a"); sl.addColorStop(1, "#f7cf78");
    g.fillStyle = sl; rundRechteck(g, X(-1.2), X(-1.2), (N + 2.4) * P, (N + 2.4) * P, 1.1 * P); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; for (let i = 0; i < 260; i++) { const u = ((i * 97) % 1000) / 1000 * (N + 2.2) - 1.1, v = ((i * 61) % 1000) / 1000 * (N + 2.2) - 1.1; if (u > -0.3 && u < N + 0.3 && v > -0.3 && v < N + 0.3) continue; g.beginPath(); g.arc(X(u), X(v), 2.5, 0, TAU); g.fill(); }
    // Promenade
    g.fillStyle = "#fffaf0"; rundRechteck(g, X(-0.32), X(-0.32), (N + 0.64) * P, (N + 0.64) * P, 0.45 * P); g.fill();
    g.strokeStyle = "#f0e6d0"; g.lineWidth = 3; rundRechteck(g, X(-0.2), X(-0.2), (N + 0.4) * P, (N + 0.4) * P, 0.35 * P); g.stroke();
    // Straßen auf dem Strand bis zu den Brücken / Plätzen
    const asph = "#8e97b6";
    g.fillStyle = "#eef2f8"; g.fillRect(X(4), X(-1.25), P, 1.25 * P); g.fillRect(X(-1.25), X(4), 1.25 * P, P); g.fillRect(X(4), X(N), P, 0.7 * P);
    g.fillStyle = asph; g.fillRect(X(4.21), X(-1.25), 0.58 * P, 1.25 * P); g.fillRect(X(-1.25), X(4.21), 1.25 * P, 0.58 * P); g.fillRect(X(4.21), X(N), 0.58 * P, 0.7 * P);
    // Platz mit Brunnen vorne
    g.fillStyle = "#fffaf0"; g.beginPath(); g.arc(X(4.5), X(N + 0.75), 0.62 * P, 0, TAU); g.fill(); g.strokeStyle = "#ffd166"; g.lineWidth = 5; g.stroke();
    { const [bx, bz] = BRUNNEN2(); g.fillStyle = "#fffaf0"; g.beginPath(); g.arc(X(bx), X(bz), 0.48 * P, 0, TAU); g.fill(); g.strokeStyle = "#2fc4bc"; g.lineWidth = 5; g.stroke(); }
    // Felder
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x0 = X(i), y0 = X(j), w = P;
      if (sp(i, j)) {
        const h = sp(i - 1, j) || sp(i + 1, j), v = sp(i, j - 1) || sp(i, j + 1), kr = h && v, a0 = 0.21 * P, a1 = 0.58 * P;
        g.fillStyle = "#eef2f8"; g.fillRect(x0, y0, w, w);
        g.fillStyle = asph;
        if (h || !v) g.fillRect(x0, y0 + a0, w, a1);
        if (v) g.fillRect(x0 + a0, y0, a1, w);
        if (!kr) {
          g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 3; g.beginPath();
          if (h) { g.moveTo(x0, y0 + a0 + 6); g.lineTo(x0 + w, y0 + a0 + 6); g.moveTo(x0, y0 + a0 + a1 - 6); g.lineTo(x0 + w, y0 + a0 + a1 - 6); } else { g.moveTo(x0 + a0 + 6, y0); g.lineTo(x0 + a0 + 6, y0 + w); g.moveTo(x0 + a0 + a1 - 6, y0); g.lineTo(x0 + a0 + a1 - 6, y0 + w); }
          g.stroke();
          g.strokeStyle = "#ffd166"; g.lineWidth = 4; g.setLineDash([P / 9, P / 11]); g.beginPath();
          if (h) { g.moveTo(x0, y0 + w / 2); g.lineTo(x0 + w, y0 + w / 2); } else { g.moveTo(x0 + w / 2, y0); g.lineTo(x0 + w / 2, y0 + w); }
          g.stroke(); g.setLineDash([]);
          g.fillStyle = "rgba(255,255,255,.95)";
          const zebra = (vorne) => { for (let s = 0; s < 6; s++) { const q = 0.232 + s * 0.093; if (h) g.fillRect(x0 + (vorne ? 0.72 : 0.06) * P, y0 + q * P, 0.22 * P, 0.05 * P); else g.fillRect(x0 + q * P, y0 + (vorne ? 0.72 : 0.06) * P, 0.05 * P, 0.22 * P); }
            const hl = vorne ? 0.66 : 0.3;   // Haltelinie vor dem Zebrastreifen
            if (h) g.fillRect(x0 + hl * P, y0 + (vorne ? 0.5 : 0.21) * P, 0.025 * P, 0.29 * P); else g.fillRect(x0 + (vorne ? 0.21 : 0.5) * P, y0 + hl * P, 0.29 * P, 0.025 * P); };
          const krz = (a, b) => sp(a, b) && (sp(a - 1, b) || sp(a + 1, b)) && (sp(a, b - 1) || sp(a, b + 1));
          if (h) { if (krz(i + 1, j)) zebra(true); if (krz(i - 1, j)) zebra(false); } else { if (krz(i, j + 1)) zebra(true); if (krz(i, j - 1)) zebra(false); }
          // Blumenbeete am Gehweg
          const beet = (bx, by, bw, bh) => { g.fillStyle = "#5fcf6f"; g.fillRect(bx, by, bw, bh); const fl = ["#ff7fb0", "#ffd84a", "#ffffff", "#c98bff"]; for (let q = 0; q < 6; q++) { g.fillStyle = fl[(q + i + j) % 4]; g.beginPath(); g.arc(bx + (bw > bh ? (q + 0.5) / 6 * bw : bw / 2), by + (bw > bh ? bh / 2 : (q + 0.5) / 6 * bh), 4, 0, TAU); g.fill(); } };
          if (h) { beet(x0 + 0.12 * P, y0 + 0.03 * P, 0.76 * P, 0.07 * P); beet(x0 + 0.12 * P, y0 + 0.9 * P, 0.76 * P, 0.07 * P); }
          else { beet(x0 + 0.03 * P, y0 + 0.12 * P, 0.07 * P, 0.76 * P); beet(x0 + 0.9 * P, y0 + 0.12 * P, 0.07 * P, 0.76 * P); }
        } else { g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 3; g.strokeRect(x0 + 0.3 * P, y0 + 0.3 * P, 0.4 * P, 0.4 * P); }
      } else if (gs(i, j)) {
        g.fillStyle = (i + j) % 2 ? "#fbd88e" : "#f9d384"; g.fillRect(x0, y0, w, w);
        g.strokeStyle = "rgba(255,246,220,.9)"; g.lineWidth = 4; g.beginPath();
        for (let r2 = 0; r2 < 3; r2++) { const yy = y0 + (0.22 + r2 * 0.28) * P; g.moveTo(x0 + 0.1 * P, yy); g.quadraticCurveTo(x0 + 0.5 * P, yy - 0.12 * P, x0 + 0.9 * P, yy); }
        g.stroke();
      } else {
        g.fillStyle = "#f9f1dc"; g.fillRect(x0, y0, w, w);
        g.fillStyle = (i + j) % 2 ? "#fde7b0" : "#fbe2a6"; rundRechteck(g, x0 + 0.07 * P, y0 + 0.07 * P, 0.86 * P, 0.86 * P, 0.1 * P); g.fill();
        g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 3; g.beginPath(); const yy = y0 + 0.55 * P; g.moveTo(x0 + 0.2 * P, yy); g.quadraticCurveTo(x0 + 0.5 * P, yy - 0.1 * P, x0 + 0.8 * P, yy); g.stroke();
        g.strokeStyle = "#2fc4bc"; g.lineWidth = 4; g.setLineDash([P / 12, P / 14]); rundRechteck(g, x0 + 0.09 * P, y0 + 0.09 * P, 0.82 * P, 0.82 * P, 0.1 * P); g.stroke(); g.setLineDash([]);
        g.fillStyle = "#2fc4bc"; for (const [cx, cy] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) { g.beginPath(); g.arc(x0 + cx * P, y0 + cy * P, 0.035 * P, 0, TAU); g.fill(); }
      }
    }
    const r = welt.rand ? welt.rand() : 0;
    if (r > 0) { g.strokeStyle = "#ffffff"; g.lineWidth = 9; g.strokeRect(X(r), X(r), (N - 2 * r) * P, (N - 2 * r) * P); g.strokeStyle = "#ff8a5c"; g.setLineDash([P / 9, P / 9]); g.lineWidth = 6; g.strokeRect(X(r), X(r), (N - 2 * r) * P, (N - 2 * r) * P); g.setLineDash([]); }
    bodenTex.needsUpdate = true;
  }
  // ---------- Gelände: Höhe des Sandbodens (Dünen auf den gesperrten Feldern) ----------
  // Einmal pro Änderung als Raster abgetastet (1/16 Feld), pro Abfrage nur bilinear gelesen: billig, keine Speicher-Anlagen.
  const GEL = { h: null, x0: -1.3, s: 1 / 16, n: 0 };
  function gelaendeAbtasten(fn) {
    const n = Math.ceil((N + 2.6) / GEL.s) + 1, h = new Float32Array(n * n);
    let max = 0;
    // feines Raster (1/16 Feld, das Dünen-Netz hat 1/8): bilinear gelesen liegt es höchstens Bruchteile eines Millimeters daneben, dazu 4 mm Luft
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const y = fn(GEL.x0 + i * GEL.s, GEL.x0 + j * GEL.s); h[j * n + i] = y > 0.002 ? y + 0.004 : 0; if (y > max) max = y; }
    GEL.h = max > 0.002 ? h : null; GEL.n = n;
  }
  function gelaende(x, z) {
    const h = GEL.h; if (!h) return 0;
    const u = (x - GEL.x0) / GEL.s, v = (z - GEL.x0) / GEL.s, i = Math.floor(u), j = Math.floor(v), n = GEL.n;
    if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return 0;
    const fx = u - i, fz = v - j, o = j * n + i;
    return (h[o] * (1 - fx) + h[o + 1] * fx) * (1 - fz) + (h[o + n] * (1 - fx) + h[o + n + 1] * fx) * fz;
  }
  // Zaun-Pfosten und Dünenhügel im abgesperrten Gebiet
  let zaun = null, duenenInsel = null;
  function sperrDeko(welt) {
    const r = welt.rand ? welt.rand() : 0;
    if (zaun) { scene.remove(zaun); zaun.geometry.dispose(); zaun = null; }
    if (duenenInsel) {
      scene.remove(duenenInsel);
      // Dünen aus umgebung3d.js haben eigene Geometrie + Material: freigeben, sonst bleibt bei jeder Reise eins im Speicher
      if (duenenInsel.userData.lcuTeil === "duenen") { duenenInsel.geometry.dispose(); duenenInsel.material.dispose(); }
      duenenInsel = null;
    }
    GEL.h = null;   // Gelände wieder flach (wird unten neu abgetastet, falls es Dünen gibt)
    if (r <= 0) return;
    const pf = []; const a = r, b = N - r;
    for (let s = a; s <= b + 1e-6; s += 0.5) pf.push([s, a], [s, b], [a, s], [b, s]);
    zaun = new THREE.InstancedMesh(zylG(6), farbe("#ff8a5c"), pf.length);
    pf.forEach(([x, z], i) => zaun.setMatrixAt(i, mx(x, 0.045, z, 0.014, 0.09, 0.014)));   // Absperr-Poller ca. 1,1 m
    zaun.castShadow = true; scene.add(zaun);
    const k = new Kit(), rz = rng(31);
    const hk = [];   // Halbkugel-Dünen (Rückfall ohne umgebung3d.js): [x, z, sx, sy, sz, drehung]
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (welt.gesperrt(i, j) && !welt.strasse(i, j)) for (let q = 0; q < 2; q++) if (rz() < 0.6) {
      const d = [i + 0.25 + rz() * 0.5, j + 0.25 + rz() * 0.5, 0.35 + rz() * 0.2, 0.07 + rz() * 0.06, 0.18 + rz() * 0.1, rz() * 3]; hk.push(d);
      k.geo(M.vc, G.halb, mx(d[0], -0.01, d[1], d[2], d[3], d[4], 0, d[5]), q ? "#ffdb8a" : "#ffd27a");
    }
    duenenInsel = UG ? UG.duenen([{ zellen: UG.duenenZellen(welt, N), h: 0.11 }], { detail: UGD0() }) : k.bauen(false); scene.add(duenenInsel);
    // Gelände-Höhe einmal abtasten (Fahrzeuge und Leon stehen auf den Dünen statt darin zu versinken)
    try {
      gelaendeAbtasten(duenenInsel.hoehe || ((x, z) => {
        let y = 0;
        for (const [hx, hz, sx, sy, sz, a] of hk) {
          const wx = x - hx, wz = z - hz, lx = Math.cos(a) * wx - Math.sin(a) * wz, lz = Math.sin(a) * wx + Math.cos(a) * wz, q = 1 - (lx / sx) * (lx / sx) - (lz / sz) * (lz / sz);
          if (q > 0) y = Math.max(y, -0.01 + sy * Math.sqrt(q));
        }
        return y;
      }));
    } catch (e) { GEL.h = null; }
  }

  function festlandBauen() {
    // Boden: Stadtblöcke (Textur in u/w-Richtung)
    const bt = tex(leinwand(512, 512, g => {
      g.fillStyle = "#f7ecd3"; g.fillRect(0, 0, 512, 512);
      const blk = [[0, 0], [256, 0], [0, 256], [256, 256]];
      blk.forEach(([x, y], i) => { g.fillStyle = i === 1 ? "#9ddc84" : "#fbf3e2"; g.fillRect(x + 34, y + 34, 188, 188); if (i === 1) { g.fillStyle = "#7fd06a"; for (let q = 0; q < 6; q++) { g.beginPath(); g.arc(x + 60 + (q % 3) * 60, y + 80 + Math.floor(q / 3) * 80, 18, 0, TAU); g.fill(); } } });
      g.fillStyle = "#8e97b6"; g.fillRect(0, 0, 512, 22); g.fillRect(0, 0, 22, 512); g.fillRect(0, 245, 512, 22); g.fillRect(245, 0, 22, 512); g.fillRect(0, 490, 512, 22); g.fillRect(490, 0, 22, 512);
      g.fillStyle = "#ffffff"; [[0, 22], [0, 238], [0, 267], [0, 483]].forEach(([x, y]) => g.fillRect(x, y, 512, 6)); [[22, 0], [238, 0], [267, 0], [483, 0]].forEach(([x, y]) => g.fillRect(x, y, 6, 512));
    }), true);
    const BW = 240, BH = 140;
    bt.repeat.set(BW / (2 * BLOCK), BH / (2 * BLOCK)); bt.offset.set((0.5 - ((BW / 2 / (2 * BLOCK)) % 0.5)) % 0.5, 0);
    const land = new THREE.Mesh(new THREE.PlaneGeometry(BW, BH), std({ map: bt, roughness: 0.9, envMapIntensity: 0.25 }));
    land.rotation.order = "YXZ"; land.rotation.y = PI / 4; land.rotation.x = -PI / 2;
    const c = uw(0, BH / 2); land.position.set(c[0], 0, c[1]); land.receiveShadow = true; scene.add(land);
    // Kaimauer, Promenade, Strand
    const k = new Kit();
    const kai = (u0, u1, w0, w1, y0, h, mat, hex) => { const cu = (u0 + u1) / 2, cw = (w0 + w1) / 2, p = uw(cu, cw); k.geo(mat, G.box, mx(p[0], y0 + h / 2, p[1], u1 - u0, h, w1 - w0, 0, PI / 4), hex); };
    kai(-120, 120, -0.2, 0.0, -0.6, 0.62, M.vc, "#ffffff");
    kai(-120, 120, 0.0, 1.3, 0.0, 0.025, M.vc, "#fffaf0");
    kai(-120, 120, 1.3, 1.45, 0.0, 0.035, M.vc, "#ffd166");
    // Stege der Marina
    for (let u = -9.5; u <= 9.6; u += 2.4) kai(u - 0.12, u + 0.12, -2.4, 0, 0.0, 0.05, M.vc, "#f4f8fb");
    kai(-10, 10, -2.55, -2.35, 0.0, 0.05, M.vc, "#f4f8fb");
    scene.add(k.bauen(true));
    // Palmen und Laternen an der Promenade
    for (let u = -60; u < 60; u += 1.6) { if (Math.abs(Math.abs(u) - BRU) < 1.2) continue; palmenPos.push([...uw(u, 0.7), 0.85 + (Math.abs(u * 7) % 3) * 0.12]); }
    for (let u = -58; u < 58; u += 3.2) if (Math.abs(Math.abs(u) - BRU) > 1.2) lampenPos.push([...uw(u + 0.8, 0.15), 0.025]);
  }
  // Skyline: dichte Stadt aus Glas- und Goldtürmen (nur Deko)
  function skylineBauen() {
    const rz = rng(2024), teile = { glas: [], gold: [], weiss: [], rund: [], rundGold: [], spitze: [], krone: [] };
    for (let ku = -15; ku <= 15; ku++) for (let kw = 0; kw <= 10; kw++) {
      const u = (ku + 0.5) * BLOCK, w = (kw + 0.5) * BLOCK;
      if (Math.abs(u) > 62) continue;
      if (rz() < 0.18 && kw > 0) continue;
      const nahe = Math.exp(-Math.pow(u / 30, 2)), tiefe = clamp((w - 3) / 14, 0, 1);
      const seite = 1 - 0.55 * Math.exp(-Math.pow(u / 16, 2));   // in Blickrichtung niedriger: Himmel bleibt sichtbar
      let h = (0.8 + rz() * 1.4 + (2 + rz() * 6) * nahe * tiefe * tiefe + rz() * 2.4 * tiefe) * seite;
      if (kw === 0) h = 0.6 + rz() * 1.0; else if (kw === 1) h = Math.min(h, 1.2 + rz() * 2.2);
      const f = 1.3 + rz() * 1.3, typ = rz(), anzahl = kw === 0 ? 2 : (rz() < 0.35 ? 2 : 1);
      for (let q = 0; q < anzahl; q++) {
        const du = anzahl === 2 ? (q ? 0.85 : -0.85) : (rz() - 0.5) * 0.6, dw = anzahl === 2 ? (rz() - 0.5) * 0.8 : (rz() - 0.5) * 0.6;
        const p = uw(u + du, w + dw), ff = anzahl === 2 ? f * 0.62 : f, hh = anzahl === 2 ? h * (0.6 + rz() * 0.4) : h;
        const farbV = rz() < 0.55 ? new THREE.Color().setHSL(0.09 + rz() * 0.05, 0.75, 0.78 + rz() * 0.12) : new THREE.Color().setHSL(0.53 + rz() * 0.06, 0.45, 0.7 + rz() * 0.2);
        if (typ < 0.36) {
          teile.glas.push({ p, s: [ff, hh, ff * (0.8 + rz() * 0.4)], c: farbV });
          if (hh > 5 && rz() < 0.7) { teile.glas.push({ p, y: hh, s: [ff * 0.7, hh * 0.18, ff * 0.7], c: farbV }); if (rz() < 0.6) teile.spitze.push({ p, y: hh * 1.18, s: [0.12, 1.2 + rz() * 2, 0.12] }); }
        } else if (typ < 0.66) {
          teile.gold.push({ p, s: [ff, hh, ff], c: new THREE.Color(1, 0.92 + rz() * 0.08, 0.8 + rz() * 0.2) });
          if (hh > 4) { teile.gold.push({ p, y: hh, s: [ff * 0.66, hh * 0.15, ff * 0.66], c: new THREE.Color(1, 1, 1) }); teile.krone.push({ p, y: hh * 1.15, s: [ff * 0.35, 0.5 + rz(), ff * 0.35] }); }
        } else if (typ < 0.8) {
          teile.rund.push({ p, s: [ff * 0.55, hh, ff * 0.55], c: farbV });
          if (hh > 5) teile.spitze.push({ p, y: hh, s: [0.15, 1.5 + rz() * 2.5, 0.15] });
        } else if (typ < 0.88 && hh > 3) {
          teile.rundGold.push({ p, s: [ff * 0.5, hh, ff * 0.5], c: new THREE.Color(1, 1, 1) });
          teile.krone.push({ p, y: hh, s: [ff * 0.3, 0.8, ff * 0.3] });
        } else {
          teile.weiss.push({ p, s: [ff, Math.min(hh, 4 + rz() * 2), ff], c: new THREE.Color(1, 0.97 + rz() * 0.03, 0.92 + rz() * 0.08) });
        }
      }
    }
    // Wahrzeichen: Nadel-Turm, Zwillingstürme in Gold
    const nad = uw(-7.5, 9);
    [[2.4, 6], [1.9, 4.2], [1.4, 3], [1.0, 2], [0.6, 1.4]].reduce((y, [f, h]) => { teile.glas.push({ p: nad, y, s: [f, h, f], c: new THREE.Color(0.85, 0.95, 1) }); return y + h; }, 0);
    teile.spitze.push({ p: nad, y: 16.6, s: [0.18, 4, 0.18] });
    [[9, 7], [11.6, 7]].forEach(([u, w]) => { const p = uw(u, w); teile.gold.push({ p, s: [1.6, 10, 1.6], c: new THREE.Color(1, 1, 1) }); teile.gold.push({ p, y: 10, s: [1.1, 1.6, 1.1], c: new THREE.Color(1, 1, 1) }); teile.krone.push({ p, y: 11.6, s: [0.5, 1.4, 0.5] }); });
    const inst = (geo, mat, liste, rotiert) => {
      if (!liste.length) return;
      const im = new THREE.InstancedMesh(geo, mat, liste.length);
      liste.forEach((e, i) => { im.setMatrixAt(i, mx(e.p[0], (e.y || 0) + e.s[1] / 2, e.p[1], e.s[0], e.s[1], e.s[2], 0, rotiert ? PI / 4 : 0)); if (e.c) im.setColorAt(i, e.c); });
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.receiveShadow = false; im.castShadow = false; scene.add(im); return im;
    };
    inst(G.box, glas("#ffffff", true), teile.glas, true);
    const goldGlas = fassade(std({ map: T.glas, color: lin("#ffcf5a"), metalness: 0.85, roughness: 0.18, envMapIntensity: 1.5, emissiveMap: T.licht, emissive: lin("#ffd890"), emissiveIntensity: 0 }), 0.9, 1.1);
    goldGlas.userData.nachtStark = 0.9;
    inst(G.box, goldGlas, teile.gold, true);
    inst(G.box, wand("#ffffff", true), teile.weiss, true);
    inst(zylG(16), glas("#ffffff", true), teile.rund, false);
    inst(zylG(16), goldGlas, teile.rundGold, false);
    inst(kegelG(8), M.goldHell, teile.spitze, false);
    inst(kegelG(4), M.gold, teile.krone, true);
    // Baukräne in der Skyline
    [[-3, 5.5, 7], [16, 6, 6], [-18, 9, 8]].forEach(([u, w, h]) => { const kr = kranBauen(h); kr.scale.setScalar(1.6); const p = uw(u, w); kr.position.set(p[0], 0, p[1]); kr.userData.kopf.rotation.y = u; scene.add(kr); ups.push((dt, t) => { kr.userData.kopf.rotation.y = u + Math.sin(t * 0.2 + u) * 0.8; }); });
    // Segel-Hotel auf eigener Insel links
    const sk = new Kit(); B.segel(sk, {}, 5);
    const sg = sk.bauen(false); const sp = uw(-19, -4.5); sg.position.set(sp[0], 0, sp[1]); sg.scale.setScalar(3.2); scene.add(sg);
    const si = new THREE.Mesh(zylG(20), std({ color: lin("#f6d58a"), roughness: 0.95 })); si.position.set(sp[0], -0.3, sp[1]); si.scale.set(2.2, 0.6, 2.2); scene.add(si);
  }
  // Brücken mit goldenen Bögen
  function brueckenBauen() {
    const k = new Kit(), bogenG = new THREE.TorusGeometry(1, 0.016, 6, 40, PI);
    const strTex = tex(leinwand(64, 256, g => { g.fillStyle = "#8e97b6"; g.fillRect(0, 0, 64, 256); g.fillStyle = "#ffffff"; g.fillRect(4, 0, 3, 256); g.fillRect(57, 0, 3, 256); g.fillStyle = "#ffd166"; g.fillRect(30, 0, 4, 110); }), true);
    strTex.repeat.set(1, 12);
    const strMat = std({ map: strTex, roughness: 0.8 });
    const bruecke = (horiz) => {
      // horiz=false: entlang -z bei x=4.5; horiz=true: entlang -x bei z=4.5
      const L = -1.1 - BR_Z + 0.2, mitte = -1.1 - L / 2, BR = 7.2, BY = -2.6;
      const P = (a, s) => horiz ? [a, s] : [s, a];
      const pm = P(mitte, 4.5);
      k.geo(M.vc, G.box, mx(pm[0], 0.06, pm[1], horiz ? L : 1.0, 0.14, horiz ? 1.0 : L), "#ffffff");
      const deck = new THREE.Mesh(G.ebene, strMat); deck.rotation.x = -PI / 2; deck.rotation.z = horiz ? PI / 2 : 0; deck.position.set(pm[0], 0.135, pm[1]); deck.scale.set(0.62, L, 1); deck.receiveShadow = true; scene.add(deck);
      for (const s of [-0.47, 0.47]) {
        const q = P(mitte, 4.5 + s);
        // Geländer: Handlauf mit goldener Kappe, untere Leiste und Pfosten (statt einer vollen Wand); erhöhter Gehweg mit Bordstein
        k.geo(M.vc, G.box, mx(q[0], 0.252, q[1], horiz ? L : 0.014, 0.012, horiz ? 0.014 : L), "#ffffff");
        k.geo(M.vc, G.box, mx(q[0], 0.26, q[1], horiz ? L : 0.008, 0.004, horiz ? 0.008 : L), "#ffc531");
        k.geo(M.vc, G.box, mx(q[0], 0.152, q[1], horiz ? L : 0.03, 0.016, horiz ? 0.03 : L), "#ffffff");
        for (let d = -L / 2 + 0.06; d < L / 2; d += 0.12) { const r = P(mitte + d, 4.5 + s); k.geo(M.vc, G.box, mx(r[0], 0.2, r[1], 0.006, 0.1, 0.006), "#ffffff"); }
        const gw = P(mitte, 4.5 + s * 0.81);
        k.geo(M.vc, G.box, mx(gw[0], 0.138, gw[1], horiz ? L : 0.16, 0.012, horiz ? 0.16 : L), "#fff6e6");
        const bs = P(mitte, 4.5 + s * 0.655);
        k.geo(M.vc, G.box, mx(bs[0], 0.139, bs[1], horiz ? L : 0.014, 0.014, horiz ? 0.014 : L), "#ffffff");
        k.geo(M.gold, bogenG, mx(q[0], BY, q[1], BR, BR, BR, 0, horiz ? 0 : PI / 2));
        for (let d = -6.6; d <= 6.6; d += 0.6) { const yy = Math.sqrt(Math.max(0, BR * BR - d * d)) + BY; if (yy < 0.3) continue; const r = P(mitte + d, 4.5 + s); k.geo(M.vc, zylG(4), mx(r[0], 0.13 + (yy - 0.13) / 2, r[1], 0.008, yy - 0.13, 0.008), "#ffffff"); }
      }
      for (let d = -8; d <= 8; d += 2.7) { const r = P(mitte + d, 4.5); k.geo(M.vc, zylG(10), mx(r[0], -0.4, r[1], 0.16, 0.9, 0.16), "#ffffff"); }
      for (let d = -9; d <= 9; d += 1.8) { lampenPos.push([...P(mitte + d, 4.5 + 0.44), 0.144, horiz ? PI / 2 : PI]); lampenPos.push([...P(mitte + d + 0.9, 4.5 - 0.44), 0.144, horiz ? -PI / 2 : 0]); }
    };
    bruecke(false); bruecke(true);
    scene.add(k.bauen(true));
  }
  // Marinas mit Jachten, Boote mit Kielwasser
  let jachtGeo = null;
  function jachtGeometrie() {
    const k = new Kit(), s = new THREE.Shape();
    s.moveTo(-0.45, -0.13); s.lineTo(0.25, -0.13); s.quadraticCurveTo(0.5, -0.06, 0.55, 0); s.quadraticCurveTo(0.5, 0.06, 0.25, 0.13); s.lineTo(-0.45, 0.13); s.lineTo(-0.45, -0.13);
    const rumpf = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
    k.geo(M.vc, rumpf, mx(0, -0.04, 0, 1, 1, 1, -PI / 2, 0), "#ffffff");
    k.geo(M.vc, rumpf, mx(0, -0.045, 0, 1.01, 0.2, 1.01, -PI / 2, 0), "#1f3f86");
    k.geo(M.vc, G.box, mx(-0.08, 0.13, 0, 0.5, 0.06, 0.2), "#24407c");
    k.geo(M.vc, G.box, mx(-0.08, 0.17, 0, 0.52, 0.025, 0.22), "#ffffff");
    k.geo(M.vc, G.box, mx(-0.13, 0.21, 0, 0.32, 0.05, 0.16), "#24407c");
    k.geo(M.vc, G.box, mx(-0.13, 0.245, 0, 0.34, 0.02, 0.18), "#ffffff");
    k.geo(M.vc, G.box, mx(-0.38, 0.1, 0, 0.1, 0.02, 0.24), "#ffd166");
    k.geo(M.vc, zylG(5), mx(-0.18, 0.3, 0, 0.008, 0.1, 0.008), "#ffffff");
    rumpf.dispose();
    return k.nurGeo();
  }
  const palmenPos = [], lampenPos = [];
  // ---------- Feste Hindernisse (Palmen, Laternen, Bänke, Beete, Brunnen, Ampeln, Wartehäuschen, Cafés, Fahnen, Grüppchen) ----------
  // Einmal beim Aufbau gesammelt, in ein Raster (1 Feld) einsortiert; pro Abfrage nur die Einträge eines Feldes. Kreise oder Rechtecke.
  // PROPS: [typ (0 Kreis, 1 Rechteck), x, z, r bzw. halbe Breite, - bzw. halbe Tiefe, Höhe]
  const PROPS = [], PG = { x0: -2, n: N + 4, start: null, idx: null, neu: true };
  function propKreis(x, z, r, h, im, i) { PROPS.push([0, x, z, r, r, h, im || null, i || 0]); PG.neu = true; }   // im/i: nur solange Instanz i gezeigt wird
  function propBox(x, z, hx, hz, h) { PROPS.push([1, x, z, hx, hz, h, null, 0]); PG.neu = true; }
  function propGitter() {
    PG.neu = false;
    const n = PG.n, zaehl = new Int32Array(n * n + 1), R0 = 0.06;   // R0: größter Fahrzeug-Rand, der bei der Abfrage dazukommt
    const zellen = (q, f) => { const i0 = Math.max(0, Math.floor(q[1] - q[3] - R0 - PG.x0)), i1 = Math.min(n - 1, Math.floor(q[1] + q[3] + R0 - PG.x0)), j0 = Math.max(0, Math.floor(q[2] - q[4] - R0 - PG.x0)), j1 = Math.min(n - 1, Math.floor(q[2] + q[4] + R0 - PG.x0)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * n + i); };
    PROPS.forEach(q => zellen(q, c => zaehl[c + 1]++));
    for (let c = 0; c < n * n; c++) zaehl[c + 1] += zaehl[c];
    const idx = new Int32Array(zaehl[n * n]), pos = zaehl.slice();
    PROPS.forEach((q, k) => zellen(q, c => { idx[pos[c]++] = k; }));
    PG.start = zaehl; PG.idx = idx;
  }
  // Punkt (x, z) mit Rand m in einem Hindernis? (für die Fahrzeuge)
  function propTreffer(x, z, m) {
    if (PG.neu) propGitter();
    const i = Math.floor(x - PG.x0), j = Math.floor(z - PG.x0), n = PG.n; if (i < 0 || j < 0 || i >= n || j >= n) return false;
    const c = j * n + i;
    for (let a = PG.start[c], b = PG.start[c + 1]; a < b; a++) {
      const q = PROPS[PG.idx[a]], dx = x - q[1], dz = z - q[2];
      if (q[6] && q[7] >= q[6].count) continue;   // bei niedriger Qualität ausgeblendet
      if (q[0] === 0 ? dx * dx + dz * dz < (q[3] + m) * (q[3] + m) : Math.abs(dx) < q[3] + m && Math.abs(dz) < q[4] + m) return true;
    }
    return false;
  }
  // Leon (Kreis, Radius rad) aus den Hindernissen schieben, außer er ist drüber (Sprung)
  function propSchieben(p, rad, hh) {
    if (PG.neu) propGitter();
    const i = Math.floor(p.x - PG.x0), j = Math.floor(p.y - PG.x0), n = PG.n; if (i < 0 || j < 0 || i >= n || j >= n) return;
    const c = j * n + i;
    for (let a = PG.start[c], b = PG.start[c + 1]; a < b; a++) {
      const q = PROPS[PG.idx[a]]; if (hh >= q[5] - 0.02 || (q[6] && q[7] >= q[6].count)) continue;
      if (q[0] === 0) {
        const dx = p.x - q[1], dz = p.y - q[2], d2 = dx * dx + dz * dz, rr = q[3] + rad;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2); if (d > 1e-6) { p.x = q[1] + dx / d * rr; p.y = q[2] + dz / d * rr; } else p.x = q[1] + rr;
      } else {
        const cx = clamp(p.x, q[1] - q[3], q[1] + q[3]), cz = clamp(p.y, q[2] - q[4], q[2] + q[4]), dx = p.x - cx, dz = p.y - cz, d2 = dx * dx + dz * dz;
        if (d2 >= rad * rad) continue;
        if (d2 > 1e-9) { const d = Math.sqrt(d2), k = (rad - d) / d; p.x += dx * k; p.y += dz * k; }
        else { const l = p.x - (q[1] - q[3]), r = q[1] + q[3] - p.x, o = p.y - (q[2] - q[4]), u = q[2] + q[4] - p.y, mn = Math.min(l, r, o, u); if (mn === l) p.x -= l + rad; else if (mn === r) p.x += r + rad; else if (mn === o) p.y -= o + rad; else p.y += u + rad; }
      }
    }
  }
  let palmenIM = null, palmenK = [], palmenExtraAb = 0, lampenExtraAb = 0, lampenIM = null, lichtPfuetzen = null;
  // Punkte auf einem Ring rund um die Insel (Abstand "aus" außerhalb des Insel-Rands), freigehalten: Straßen/Brücken, Platz, Lambo, Fahne, Stege, Brunnen
  function ringPunkte(aus, schritt, versatz) {
    const pkt = [], frei = (x, z) => {
      if (Math.abs(x - 4.5) < 0.9 || Math.abs(z - 4.5) < 0.9) return false;
      const sperr = [[...LAMBO_P(), 0.9], [...FLAGGE_P(), 0.7], [...BRUNNEN2(), 0.75], [4.5, N + 0.75, 1.0]];
      if (sperr.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)) return false;
      if (z > N && (Math.abs(x - 1.5) < 0.5 || Math.abs(x - 7.5) < 0.5)) return false;
      if (x > N && (Math.abs(z - 6.5) < 0.5 || Math.abs(z - 8.5) < 0.5)) return false;
      return true;
    };
    for (let s0 = versatz; s0 < N; s0 += schritt) {
      for (const [x, z] of [[s0, -aus], [s0, N + aus], [-aus, s0], [N + aus, s0]]) if (frei(x, z)) pkt.push([x, z]);
    }
    return pkt;
  }
  // Palmen zwischen Kamera und Leon (oder Fahrzeug) klappen sanft klein, damit sie nicht die Sicht versperren
  function palmenAusweichen(dt) {
    if (!palmenIM || !camera) return;
    const fo = FR.folgeObj, an = FR.an && FR.modus === "folgen";
    const zx = fo ? fo.position.x : leon.pos.x, zz = fo ? fo.position.z : leon.pos.y;
    const cx = camera.position.x, cz = camera.position.z, vx = zx - cx, vz = zz - cz, l2 = vx * vx + vz * vz || 1;
    let neu = false;
    for (let i = PALME.an ? PALME.kulPalmen : 0; i < palmenPos.length; i++) {   // Palmen-Insel: Festland-Palmen bleiben versteckt
      const [x, z, s] = palmenPos[i];
      let ziel = 1;
      if (an && Math.abs(x - cx) < 4 && Math.abs(z - cz) < 4) {
        const u = Math.max(0, Math.min(1, ((x - cx) * vx + (z - cz) * vz) / l2));
        const d = Math.hypot(cx + vx * u - x, cz + vz * u - z);
        if (d < 0.42 * s && u < 0.85) ziel = 0.18;
      }
      const k = palmenK[i];
      if (k === ziel) continue;
      let k2 = k + (ziel - k) * Math.min(1, dt * 7); if (Math.abs(ziel - k2) < 0.01) k2 = ziel;
      palmenK[i] = k2; neu = true;
      palmenIM.setMatrixAt(i, mx(x, 0, z, s * (0.5 + 0.5 * k2), s * k2, s * (0.5 + 0.5 * k2), 0, (x * 3.7 + z * 1.3) % TAU));
    }
    if (neu) palmenIM.instanceMatrix.needsUpdate = true;
  }
  function marinaBauen() {
    jachtGeo = jachtGeometrie();
    const parken = [], rz = rng(9);
    for (let u = -9.5; u <= 9.6; u += 2.4) for (let s = -1; s <= 1; s += 2) for (let w = -0.6; w > -2.3; w -= 0.75) { if (rz() < 0.25) continue; const p = uw(u + s * 0.42, w); parken.push({ p, r: PI / 4 + PI / 2 + (s > 0 ? 0 : PI), s: 0.9 + rz() * 0.7 }); }
    // Insel-Marina rechts und links
    for (const z of [6.5, 8.5]) { stegPos.push([N + 1.0, z]); for (let x = N + 1.6; x < N + 3.6; x += 0.8) for (const s of [-1, 1]) if (rz() < 0.8) parken.push({ p: [x, z + s * 0.38], r: rz() < 0.5 ? 0 : PI, s: 0.8 + rz() * 0.5 }); }
    for (const x of [1.5, 7.5]) { stegPos.push([x, N + 1.0, true]); for (let z = N + 1.6; z < N + 3.6; z += 0.8) for (const s of [-1, 1]) if (rz() < 0.8) parken.push({ p: [x + s * 0.38, z], r: rz() < 0.5 ? PI / 2 : -PI / 2, s: 0.8 + rz() * 0.5 }); }
    const im = new THREE.InstancedMesh(jachtGeo, M.vcGlanz, parken.length);
    parken.forEach((e, i) => im.setMatrixAt(i, mx(e.p[0], -0.1, e.p[1], e.s, e.s, e.s, 0, e.r)));
    im.castShadow = false; im.userData.lcKulisse = true; scene.add(im);
    ups.push((dt, t) => { im.position.y = Math.sin(t * 1.5) * 0.012; });
    const k = new Kit();
    const stegK = k;
    stegPos.forEach(([x, z, q]) => { if (!q) { k.geo(M.vc, G.box, mx(x + 1.4, 0.0, z, 2.8, 0.05, 0.22), "#f4f8fb"); for (let d = 0.3; d < 2.8; d += 0.7) k.geo(M.vc, zylG(6), mx(x + d, -0.1, z + 0.12, 0.03, 0.3, 0.03), "#9fd0dc"); } else { k.geo(M.vc, G.box, mx(x, 0.0, z + 1.4, 0.22, 0.05, 2.8), "#f4f8fb"); } });
    { const g = stegK.bauen(true); g.userData.lcKulisse = true; scene.add(g); }
    // fahrende Boote mit Kielwasser
    const wake = tex(leinwand(64, 256, g => { const lg = g.createLinearGradient(0, 0, 0, 256); lg.addColorStop(0, "rgba(255,255,255,.95)"); lg.addColorStop(1, "rgba(255,255,255,0)"); g.strokeStyle = lg; g.lineWidth = 8; g.beginPath(); g.moveTo(32, 0); g.lineTo(4, 256); g.moveTo(32, 0); g.lineTo(60, 256); g.stroke(); g.fillStyle = lg; g.fillRect(24, 0, 16, 200); }), false);
    const wm = new THREE.MeshBasicMaterial({ map: wake, transparent: true, depthWrite: false, opacity: 0.8 });
    const bahnen = [
      t => { const a = t * 0.03; return [N / 2 + Math.cos(a) * 12, N / 2 + Math.sin(a) * 12, a + PI / 2]; },
      t => { const a = -t * 0.025 + 2; return [N / 2 + Math.cos(a) * 14, N / 2 + Math.sin(a) * 13, a - PI / 2]; },
      t => { const u = ((t * 0.6) % 70) - 35; const p = uw(u, -4.8); return [p[0], p[1], -PI / 4]; },
      t => { const u = 35 - ((t * 0.45 + 20) % 70); const p = uw(u, -7.2); return [p[0], p[1], PI - PI / 4]; },
      t => { const a = t * 0.04 + 4; return [N + 7 + Math.cos(a) * 4, N / 2 + Math.sin(a) * 7, a + PI / 2]; }
    ];
    // Segelboote (Extra) kreuzen rund um die Insel
    const segelBahnen = [];
    for (let i = 0; i < 6; i++) { const r = 9.6 + (i % 3) * 1.4, v = (0.035 + (i % 2) * 0.012) * (i % 2 ? -1 : 1), a0 = i * 1.05; segelBahnen.push(t => { const a = a0 + t * v; return [N / 2 + Math.cos(a) * r, N / 2 + Math.sin(a) * r * 0.92]; }); }
    // alle fahrenden Jachten, Segelboote und Kielwasser instanziert (3 Draw Calls statt 10+)
    const jIM = new THREE.InstancedMesh(jachtGeo, M.vcGlanz, bahnen.length); jIM.castShadow = false; jIM.frustumCulled = false; scene.add(jIM);
    const sIM = new THREE.InstancedMesh(segelbootGeometrie(), M.vc, segelBahnen.length); sIM.castShadow = false; sIM.frustumCulled = false; scene.add(sIM);
    const wIM = new THREE.InstancedMesh(G.ebene, wm, bahnen.length + segelBahnen.length); wIM.castShadow = false; wIM.frustumCulled = false; scene.add(wIM);
    extraIM.push([sIM, segelBahnen.length]);
    const weg = mx(0, -50, 0, 0.0001, 0.0001, 0.0001);
    const setze = (im, i, f, t, sc, wi, seg) => {
      const v = f(t + 0.05), [x, z] = f(t), r = Math.atan2(-(v[1] - z), v[0] - x);
      const sichtbar = Math.hypot(x - N / 2, z - N / 2) >= N / 2 + 1.8 && (!seg || i < sIM.count);
      if (!sichtbar) { im.setMatrixAt(i, weg); wIM.setMatrixAt(wi, weg); return; }
      const y = -0.1 + Math.sin(t * 2 + i + (seg ? 3 : 0)) * 0.015;
      im.setMatrixAt(i, mx(x, y, z, sc, sc, sc, seg ? Math.sin(t * 1.3 + i) * 0.06 : 0, r, 0, "YXZ"));
      const c = Math.cos(r), sn = Math.sin(r), L = (seg ? 1.2 : 1.9) * sc;
      wIM.setMatrixAt(wi, mx(x - c * L, -0.23 + 0.1, z + sn * L, (seg ? 0.6 : 0.9) * sc, (seg ? 2.2 : 3.2) * sc, 1, -PI / 2, r, -PI / 2, "YXZ"));
    };
    ups.push((dt, t) => {
      const pb = PALME.an && PALME.bahnen, ps = PALME.an && PALME.segel;   // Palmen-Insel: eigene Runden um die Wedel
      bahnen.forEach((f, i) => setze(jIM, i, pb ? pb[i % pb.length] : f, t, i === 1 ? 1.7 : 1.1 + (i % 2) * 0.3, i, false));
      segelBahnen.forEach((f, i) => setze(sIM, i, ps ? ps[i % ps.length] : f, t, 1.0 + (i % 3) * 0.2, bahnen.length + i, true));
      jIM.instanceMatrix.needsUpdate = true; sIM.instanceMatrix.needsUpdate = true; wIM.instanceMatrix.needsUpdate = true;
    });
  }
  // Segelboot: weißer Rumpf, bunte Segel (eine Geometrie mit Vertex-Farben)
  function segelbootGeometrie() {
    const k = new Kit(), s = new THREE.Shape();
    s.moveTo(-0.3, -0.09); s.lineTo(0.18, -0.09); s.quadraticCurveTo(0.34, -0.03, 0.36, 0); s.quadraticCurveTo(0.34, 0.03, 0.18, 0.09); s.lineTo(-0.3, 0.09); s.lineTo(-0.3, -0.09);
    const rumpf = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
    k.geo(M.vc, rumpf, mx(0, -0.02, 0, 1, 1, 1, -PI / 2, 0), "#ffffff");
    k.geo(M.vc, G.box, mx(-0.02, 0.065, 0, 0.5, 0.012, 0.17), "#16b5b0");
    k.geo(M.vc, zylG(5), mx(0.02, 0.36, 0, 0.008, 0.6, 0.008), "#ffffff");
    const segel = (pts, hex) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); g.computeVertexNormals(); k.geo(M.vc, g, null, hex); g.dispose(); };
    segel([0.03, 0.1, 0.004, 0.03, 0.64, 0.004, -0.26, 0.1, 0.004, 0.03, 0.1, -0.004, -0.26, 0.1, -0.004, 0.03, 0.64, -0.004], "#ff7fb0");
    segel([0.05, 0.12, 0.004, 0.27, 0.1, 0.004, 0.04, 0.55, 0.004, 0.05, 0.12, -0.004, 0.04, 0.55, -0.004, 0.27, 0.1, -0.004], "#ffd166");
    rumpf.dispose();
    return k.nurGeo();
  }
  const stegPos = [];
  function duenenBauen() {
    const k = new Kit(), rz = rng(4);
    const feld = (cx, cz, r, n) => { for (let i = 0; i < n; i++) { const a = rz() * TAU, d = Math.sqrt(rz()) * r; k.geo(M.vc, G.halb, mx(cx + Math.cos(a) * d, -0.2, cz + Math.sin(a) * d, 1.2 + rz() * 1.6, 0.4 + rz() * 0.7, 1.0 + rz() * 1.4, 0, rz() * 3), rz() < 0.5 ? "#ffd27a" : "#ffdc94"); } };
    const L = [-2.8, 17.5], Rr = [17.5, -2.8];
    feld(L[0], L[1], 3.2, 16); feld(Rr[0], Rr[1], 3.2, 16);
    const fl1 = uw(-48, 2), fl2 = uw(48, 2);
    feld(fl1[0], fl1[1], 8, 22); feld(fl2[0], fl2[1], 8, 22);
    if (UG) scene.add(UG.duenen([{ x: L[0], z: L[1], r: 3.6, h: 0.45, y0: -0.17 }, { x: Rr[0], z: Rr[1], r: 3.6, h: 0.45, y0: -0.17 }, { x: fl1[0], z: fl1[1], r: 8, h: 0.7, y0: -0.03 }, { x: fl2[0], z: fl2[1], r: 8, h: 0.7, y0: -0.03 }], { detail: UGD0() }));
    else { const g = k.bauen(true); scene.add(g); }
    [L, Rr].forEach(([x, z]) => { const s = new THREE.Mesh(zylG(24), std({ color: lin("#f6d58a"), roughness: 0.95 })); s.position.set(x, -0.4, z); s.scale.set(4.4, 0.5, 4.4); s.receiveShadow = true; scene.add(s); for (let i = 0; i < 5; i++) palmenPos.push([x + Math.cos(i * 1.3) * 3.3, z + Math.sin(i * 1.3) * 3.3, 1.1]); });
  }
  // Brunnen auf dem Platz vorne
  const BRUNNEN2 = () => [N + 0.72, 2.0];
  function brunnenBauen() {
    // zwei Brunnen: der große auf dem Platz vorne, ein kleiner an der Ost-Promenade; alle Fontänen in EINEM InstancedMesh
    const k = new Kit(), orte = [[4.5, N + 0.75, 1], [...BRUNNEN2(), 0.72]];
    orte.forEach(([x, z, s]) => propKreis(x, z, 0.42 * s, 0.25));
    orte.forEach(([x, z, s]) => {
      k.zyl(M.weiss, 0.42 * s, 0.1, x, 0, z, 24); k.zyl(M.wasser, 0.37 * s, 0.102, x, 0, z, 24); k.zyl(M.weiss, 0.12 * s, 0.2, x, 0.05, z, 12); k.zyl(M.goldHell, 0.16 * s, 0.03, x, 0.25, z, 16);
      if (s < 1) { k.zyl(M.weiss, 0.05, 0.12, x, 0.28, z, 10); k.kugel(M.goldHell, 0.045, x, 0.44, z); }
    });
    scene.add(k.bauen(true));
    // Wasser: gebogene Wasserbögen (Röhren entlang einer Parabel), deren Streifen-Textur fließt; dazu Tropfen und Ringwellen
    const fliess = tex(leinwand(64, 16, g => {
      g.fillStyle = "rgba(225,252,255,0.55)"; g.fillRect(0, 0, 64, 16);
      for (let i = 0; i < 9; i++) { g.fillStyle = "rgba(255,255,255," + (0.55 + (i % 3) * 0.15) + ")"; g.fillRect((i * 23) % 64, (i * 5) % 16, 10 + (i % 4) * 4, 2 + (i % 2)); }
    }), true);
    fliess.wrapS = fliess.wrapT = THREE.RepeatWrapping; fliess.repeat.set(3, 1);
    const sm = new THREE.MeshStandardMaterial({ map: fliess, color: lin("#f2feff"), transparent: true, opacity: 0.85, roughness: 0.05, metalness: 0.1, depthWrite: false, emissive: lin("#bff6ff"), emissiveIntensity: 0.05, side: THREE.DoubleSide });
    sm.userData.nachtStark = 0.7; sm.userData.nachtBasis = 0.05; nachtMats.push(sm);
    const bogen = (x0, y0, x1, y1, hoch, r) => {   // Röhre in der x/y-Ebene (lokal), von (x0,y0) nach (x1,y1), Scheitel "hoch" über dem Start
      const pts = []; for (let i = 0; i <= 14; i++) { const u = i / 14; pts.push(new THREE.Vector3(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + 4 * hoch * u * (1 - u), 0)); }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, r, 5, false);
    };
    const gInnen = bogen(0.16, 0.28, 0.33, 0.1, 0.13, 0.0065), gAussen = bogen(0.37, 0.11, 0.22, 0.1, 0.12, 0.005), gMitte = bogen(0, 0.27, 0, 0.66, 0.0, 0.011);
    const strahlen = [];
    orte.forEach(([x, z, s], o) => {
      for (let i = 0; i < 8; i++) strahlen.push({ g: 0, x, z, s, a: i / 8 * TAU + o });
      for (let i = 0; i < 8; i++) strahlen.push({ g: 1, x, z, s, a: (i + 0.5) / 8 * TAU + o });
      strahlen.push({ g: 2, x, z, s: s < 1 ? 0.7 : 1, sy: s < 1 ? 0.6 : 1, a: 0, y: s < 1 ? 0.33 : 0 });
    });
    [gInnen, gAussen, gMitte].forEach((geo, gi) => {
      const liste = strahlen.filter(q => q.g === gi);
      const im = new THREE.InstancedMesh(geo, sm, liste.length); im.castShadow = false; im.frustumCulled = false; im.renderOrder = 2;
      liste.forEach((q, i) => im.setMatrixAt(i, mx(q.x, q.y || 0, q.z, q.s, q.sy || 1, q.s, 0, q.a)));
      scene.add(im);
    });
    // Tropfen (Punkte), Gischt-Krone in der Mitte und Ringwellen auf dem Wasser
    const TR = 120, tp = new Float32Array(TR * 3), tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.BufferAttribute(tp, 3));
    const tropfen = new THREE.Points(tg, new THREE.PointsMaterial({ map: T.leucht, color: lin("#f4ffff"), size: 0.022, transparent: true, opacity: 0.9, depthWrite: false }));
    tropfen.frustumCulled = false; scene.add(tropfen);
    const ringG = gc("wellenRing", () => { const g0 = new THREE.RingGeometry(0.9, 1, 40); g0.rotateX(-PI / 2); return g0; });
    const wellen = new THREE.InstancedMesh(ringG, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), orte.length * 3);
    wellen.frustumCulled = false; scene.add(wellen);
    const wc = new THREE.Color();
    ups.push((dt, t) => {
      sm.map.offset.x = -(t * 1.6 % 1);
      for (let i = 0; i < TR; i++) {
        const q = strahlen[(i * 7) % strahlen.length], ph = ((t * 0.9 + i * 0.137) % 1);
        if (q.g === 2) { const a = i * 2.4, rr = ph * 0.09 * q.s; tp[i * 3] = q.x + Math.cos(a) * rr; tp[i * 3 + 1] = (q.y || 0) + q.sy * (0.66 + 0.25 * ph - 0.6 * ph * ph); tp[i * 3 + 2] = q.z + Math.sin(a) * rr; }
        else { const r0 = q.g ? 0.22 : 0.33, a = q.a + (i % 3 - 1) * 0.08; tp[i * 3] = q.x + Math.cos(a) * r0 * q.s * (1 + ph * 0.25); tp[i * 3 + 1] = 0.1 + Math.sin(ph * PI) * 0.035; tp[i * 3 + 2] = q.z - Math.sin(a) * r0 * q.s * (1 + ph * 0.25); }
      }
      tg.attributes.position.needsUpdate = true;
      orte.forEach(([x, z, s], o) => {
        for (let w = 0; w < 3; w++) {
          const ph = (t * 0.45 + w / 3 + o * 0.2) % 1, rr = (0.08 + ph * 0.27) * s, n = o * 3 + w;
          wellen.setMatrixAt(n, mx(x, 0.104, z, rr, 1, rr)); wellen.setColorAt(n, wc.setScalar((1 - ph) * 0.5));
        }
      });
      wellen.instanceMatrix.needsUpdate = true; if (wellen.instanceColor) wellen.instanceColor.needsUpdate = true;
    });
  }
  // Palmen (instanziert) und Laternen
  function palmenUndLampen(welt) {
    (welt.palmen || []).forEach(([i, j]) => palmenPos.push([i + 0.5, j + 0.5, 1.15]));
    const n = N;
    [[-0.4, 2.6], [-0.45, 6.4], [2.3, -0.42], [6.6, -0.45], [n + 0.42, 2.9], [2.4, n + 0.45], [6.2, n + 0.5], [n + 0.4, n + 0.4], [-0.3, n + 0.3], [n + 0.45, 5.6], [-0.7, -0.7], [n + 0.6, -0.6]].forEach(([x, z]) => palmenPos.push([x, z, 1.0]));
    [[3.7, n + 0.7], [5.3, n + 0.7]].forEach(([x, z]) => palmenPos.push([x, z, 0.8]));
    // Extra: Palmenreihe am Strand rund um die Insel (wird bei niedriger Qualität zur Hälfte ausgeblendet)
    palmenExtraAb = palmenPos.length;
    ringPunkte(0.9, 1.25, 0.25).forEach(([x, z], i) => palmenPos.push([x, z, 0.78 + (i % 3) * 0.1]));
    const pm = UG ? UG.palmen(palmenPos, { detail: UGD0(), nah: { x: N / 2, z: N / 2, r: N * 0.9 } }) : new THREE.InstancedMesh(G.palme, M.vc, palmenPos.length);
    if (!UG) palmenPos.forEach(([x, z, s], i) => pm.setMatrixAt(i, mx(x, 0, z, s, s, s, 0, (x * 3.7 + z * 1.3) % TAU)));
    pm.castShadow = true; pm.receiveShadow = true; scene.add(pm);
    palmenIM = pm; palmenK = palmenPos.map(() => 1);
    palmenPos.forEach(([x, z, s], i) => propKreis(x, z, 0.03 * s, 0.6, pm.count !== undefined ? pm : null, i));
    // Laternen entlang der Straßen auf der Insel
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (!welt.strasse(i, j)) continue;
      const h = welt.strasse(i - 1, j) || welt.strasse(i + 1, j), v = welt.strasse(i, j - 1) || welt.strasse(i, j + 1);
      if (h && v) continue;
      if (h) lampenPos.push([i + 0.5, i % 2 ? j + 0.1 : j + 0.9, 0, i % 2 ? -PI / 2 : PI / 2]); else lampenPos.push([i % 2 ? i + 0.1 : i + 0.9, j + 0.5, 0, i % 2 ? 0 : PI]);   // Arm zeigt über die Straße
    }
    // Extra: Laternen an der Insel-Promenade
    lampenExtraAb = lampenPos.length;
    ringPunkte(0.24, 1.6, 0.9).forEach(p => lampenPos.push(p));
    // Laterne (ca. 4 m): Sockel, schlanker Mast mit goldenen Ringen, geschwungener Arm, hängende Laterne mit goldener Haube
    const lk = new Kit(), W = "#f7f9fd";
    lk.zyl(M.vc, 0.013, 0.024, 0, 0, 0, 10, 0.8, W); lk.zyl(M.vc, 0.0105, 0.006, 0, 0.024, 0, 10, 1, "#ffc531");
    lk.zyl(M.vc, 0.0072, 0.29, 0, 0.03, 0, 8, 0.7, W);
    lk.zyl(M.vc, 0.0085, 0.006, 0, 0.2, 0, 8, 1, "#ffc531");
    lk.geo(M.vc, G.box, mx(0.032, 0.318, 0, 0.066, 0.0055, 0.0055), W);
    lk.geo(M.vc, G.box, mx(0.018, 0.302, 0, 0.042, 0.0045, 0.0045, 0, 0, 0.75), W);
    lk.geo(M.vc, G.kugelK, mx(0, 0.322, 0, 0.007, 0.007, 0.007), "#ffc531");
    lk.geo(M.vc, kegelG(8), mx(0.062, 0.307, 0, 0.019, 0.013, 0.019), "#ffc531");
    lk.geo(M.vc, zylG(6), mx(0.062, 0.315, 0, 0.0025, 0.006, 0.0025), "#ffc531");
    lk.geo(M.vc, G.kugelK, mx(0.062, 0.274, 0, 0.005, 0.005, 0.005), "#ffc531");
    const stange = new THREE.InstancedMesh(lk.nurGeo(), M.vc, lampenPos.length);
    const kopf = new THREE.InstancedMesh(zylG(8, 1.3), M.lampe, lampenPos.length);
    // Lichtkegel am Boden (nachts): weiche, warme Lichtinseln unter jeder Laterne
    const pfG = gc("pfuetze", () => { const g0 = new THREE.PlaneGeometry(1, 1); g0.rotateX(-PI / 2); return g0; });
    lichtPfuetzen = new THREE.InstancedMesh(pfG, new THREE.MeshBasicMaterial({ map: T.leucht, color: lin("#ffbe5c").multiplyScalar(1.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }), lampenPos.length);
    lichtPfuetzen.frustumCulled = false; lichtPfuetzen.visible = false; lichtPfuetzen.renderOrder = 1;
    const glowPos = [];
    lampenPos.forEach(([x, z, y0, ry0], i) => {
      y0 = y0 || 0; const ry = ry0 !== undefined ? ry0 : Math.atan2(-(N / 2 - z), N / 2 - x), c = Math.cos(ry), sn = Math.sin(ry), hx = x + 0.062 * c, hz = z - 0.062 * sn;
      stange.setMatrixAt(i, mx(x, y0, z, 1, 1, 1, 0, ry)); kopf.setMatrixAt(i, mx(hx, y0 + 0.278, hz, 0.012, 0.026, 0.012));
      lichtPfuetzen.setMatrixAt(i, mx(hx, y0 + 0.003, hz, 0.55, 1, 0.55));
      glowPos.push(hx, y0 + 0.29, hz);
    });
    stange.castShadow = true;
    scene.add(stange); scene.add(kopf); scene.add(lichtPfuetzen); lampenIM = [stange, kopf, lichtPfuetzen];
    lampenPos.forEach(([x, z, y0], i) => { if (!y0) propKreis(x, z, 0.016, 0.35, stange, i); });
    const gg = new THREE.BufferGeometry(); gg.setAttribute("position", new THREE.Float32BufferAttribute(glowPos, 3));
    lampGlow = new THREE.Points(gg, new THREE.PointsMaterial({ map: T.leucht, color: lin("#ffcf6b"), size: 0.9, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(lampGlow);
  }
  // Bänke und Blumenbeete (je ein InstancedMesh)
  function dekoBauen(welt) {
    const bk = new Kit();
    for (const x of [-0.085, 0.085]) bk.geo(M.vc, G.box, mx(x, 0.026, 0, 0.014, 0.052, 0.065), "#ffffff");
    bk.geo(M.vc, G.box, mx(0, 0.058, 0, 0.23, 0.014, 0.075), "#ffd166");
    bk.geo(M.vc, G.box, mx(0, 0.096, -0.036, 0.23, 0.045, 0.012, -0.18, 0), "#16b5b0");
    for (const x of [-0.085, 0.085]) bk.geo(M.vc, G.box, mx(x, 0.08, -0.034, 0.014, 0.05, 0.012), "#ffffff");
    const bankG = bk.nurGeo();
    const baenke = [];
    const richtung = (x, z) => z < 0 ? PI : z > N ? 0 : x < 0 ? -PI / 2 : PI / 2;
    ringPunkte(0.3, 1.6, 0.1).forEach(([x, z]) => baenke.push([x, z, richtung(x, z)]));
    { const [bx, bz] = BRUNNEN2(); baenke.push([bx - 0.05, bz - 0.5, 0], [bx - 0.05, bz + 0.5, PI]); }
    baenke.push([4.5 - 0.75, N + 0.75, PI / 2], [4.5 + 0.75, N + 0.75, -PI / 2]);
    baenke.forEach(b => baenkeListe.push(b));
    const bIM = new THREE.InstancedMesh(bankG, M.vc, baenke.length);
    baenke.forEach(([x, z, r], i) => { bIM.setMatrixAt(i, mx(x, 0, z, 0.65, 0.65, 0.65, 0, r)); propKreis(x, z, 0.07, 0.1, bIM, i); });   // Sitzhöhe ca. 0,45 m
    bIM.castShadow = false; bIM.receiveShadow = true; scene.add(bIM);
    extraIM.push([bIM, baenke.length]);
    // Blumenbeet: weißer Rand, grüne Erde, bunte Blüten
    const fk = new Kit();
    fk.geo(M.vc, zylG(10), mx(0, 0.02, 0, 0.085, 0.04, 0.085), "#ffffff");
    fk.geo(M.vc, zylG(10), mx(0, 0.045, 0, 0.074, 0.012, 0.074), "#5fcf6f");
    ["#ff7fb0", "#ffd84a", "#ffffff", "#c98bff", "#ff9f6b"].forEach((h, i) => { const a = i / 5 * TAU; fk.geo(M.vc, G.kugelK, mx(Math.cos(a) * 0.042, 0.058, Math.sin(a) * 0.042, 0.022, 0.018, 0.022), h); });
    fk.geo(M.vc, G.kugelK, mx(0, 0.064, 0, 0.026, 0.022, 0.026), "#ff5d8f");
    const beetG = UG ? UG.beetGeo({ detail: UGD0() }) : fk.nurGeo();
    const beete = [];
    ringPunkte(0.58, 1.6, 0.9).forEach(p => beete.push(p));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (!welt.strasse(i, j)) continue;
      const h = welt.strasse(i - 1, j) || welt.strasse(i + 1, j), v = welt.strasse(i, j - 1) || welt.strasse(i, j + 1);
      if (h && v) continue;
      if (h) beete.push([i + 0.5, j + 0.065], [i + 0.5, j + 0.935]); else beete.push([i + 0.065, j + 0.5], [i + 0.935, j + 0.5]);
    }
    const fIM = new THREE.InstancedMesh(beetG, M.vc, beete.length);
    beete.forEach(([x, z], i) => propKreis(x, z, 0.085, 0.06, fIM, i));
    beete.forEach(([x, z], i) => fIM.setMatrixAt(i, mx(x, 0, z, 1, 1, 1, 0, (x * 5 + z * 3) % TAU)));
    fIM.castShadow = false; fIM.receiveShadow = true; scene.add(fIM);
    if (UG) {   // Büsche, Hecken, Strandgras und Blumen aus js/umgebung3d.js
      const fr = (x, z) => !(Math.abs(x - 4.5) < 0.9 || Math.abs(z - 4.5) < 0.9) && ![[...LAMBO_P(), 0.9], [...FLAGGE_P(), 0.7], [...BRUNNEN2(), 0.75], [4.5, N + 0.75, 1.0]].some(([a, b, r]) => Math.hypot(x - a, z - b) < r);
      try {
        const liste = UG.bepflanzen(welt, { N, detail: UGD0(), frei: fr, belegt: palmenPos.map(([x, z]) => [x, z, 0.1]).concat(beete.map(([x, z]) => [x, z, 0.1])) });
        scene.add(UG.pflanzen(liste, { detail: UGD0() }));
        // Büsche und Hecken sind fest (Gras und Blumen nicht): Hecke 5 cm dick, Busch ca. 7 cm Radius
        (liste.buesche || []).forEach(([x, z, sk]) => propKreis(x, z, 0.07 * (sk || 1), 0.08));
        (liste.hecken || []).forEach(([x1, z1, x2, z2]) => propBox((x1 + x2) / 2, (z1 + z2) / 2, Math.abs(x2 - x1) / 2 + 0.02, Math.abs(z2 - z1) / 2 + 0.02, 0.075));
      } catch (e) { console.warn("LeonCity 3D Pflanzen:", e && e.message); }
    }
    extraIM.push([fIM, beete.length]);
  }
  // ---------- Palmen-Insel (dritte Insel): von oben eine Palme ----------
  // Die Form kommt aus render.js (LC_RENDER.palmeForm, gleich für 2D und 3D). Gebaut wird erst beim ersten Besuch.
  // Das Bau-Raster ist die Mitte der Krone. Auf der Palmen-Insel sind Festland, Skyline, Brücken und Marinas aus:
  // rundherum ist offenes, türkises Meer (die Uferkarte von LC_EFFEKTE malt Flachwasser und Schaum um alle Wedel).
  // Draw Calls: Sand 1, Wege/Leuchttürme 1, Villen 3, Palmen 1–2, Boote 1, Schaumkante 1.
  // Ausblenden einzelner Instanzen: winzig und tief unter dem Meer (nicht Maßstab 0 – sonst landen ihre Kontaktschatten im Ursprung)
  const wegMatrix = (a, o) => { for (let q = 0; q < 12; q++) a[o + q] *= 0.001; a[o + 13] = -60; };
  function neueKinder(fn) { const vor = new Set(scene.children); fn(); return scene.children.filter(c => !vor.has(c)); }
  // flaches Band entlang einer Linie (Wege, Straße) – Welt-Koordinaten, Oberseite nach oben
  function bandGeo(pts, hw, y) {
    const P = [], I = [];
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
      P.push(p[0] + nx * hw, y, p[1] + nz * hw, p[0] - nx * hw, y, p[1] - nz * hw);
      if (i) { const o = (i - 1) * 2; I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    const n = g.attributes.normal.array; for (let i = 0; i < n.length; i += 3) { n[i] = 0; n[i + 1] = 1; n[i + 2] = 0; }
    return g;
  }
  function villaGeo(dach) {
    const k = new Kit();
    k.geo(M.vc, G.box, mx(0, 0.075, -0.02, 0.3, 0.15, 0.22), "#ffffff");
    k.geo(M.vc, G.box, mx(-0.05, 0.19, -0.04, 0.18, 0.08, 0.16), "#fdfbf4");
    k.geo(M.vc, G.box, mx(0, 0.155, -0.02, 0.33, 0.014, 0.25), dach);
    k.geo(M.vc, G.box, mx(-0.05, 0.235, -0.04, 0.2, 0.012, 0.18), dach);
    k.geo(M.vc, G.box, mx(0.02, 0.06, 0.092, 0.2, 0.08, 0.006), "#7fe6ff");   // große Glasfront zum Meer
    k.geo(M.vc, G.box, mx(0, 0.004, 0.16, 0.26, 0.008, 0.11), "#ffffff");      // Terrasse
    k.geo(M.vc, G.box, mx(0.03, 0.009, 0.165, 0.17, 0.006, 0.07), "#3fd8e6");  // Pool
    return k.nurGeo();
  }
  function palmeBauen() {
    const F0 = (alt.palmeForm || R.palmeForm) ? (alt.palmeForm || R.palmeForm)(N) : null;
    if (!F0) return null;
    PALME.form = F0;
    const grp = new THREE.Group(); grp.name = "LC_PalmenInsel";
    // Oberkante etwas unter der Bau-Insel (-0,03) und dem Boden-Raster (0): sonst flimmern die großen, fast gleich hohen
    // Flächen in der weiten Übersicht gegeneinander (Streifen). Die Bau-Insel steht dadurch als flaches Plateau in der Krone.
    const Y0 = -0.11;
    // Sand: Krone + Wedel + Stamm (ein Umriss) und der Wellenbrecher – eine Geometrie mit derselben Fase wie die Bau-Insel
    const form = pts => { const s = new THREE.Shape(); pts.forEach(([x, z], i) => i ? s.lineTo(x, -z) : s.moveTo(x, -z)); s.closePath(); return s; };
    const sg = new THREE.ExtrudeGeometry([form(F0.umriss), ...F0.ring.map(form)], { depth: 0.7, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.25, bevelSegments: 2, curveSegments: 4 });
    const sandM = std({ color: lin("#f5c968"), roughness: 0.95, envMapIntensity: 0.3 });   // goldener Sand (etwas kräftiger als die Bau-Insel, wirkt in der weiten Übersicht sonst blass)
    const sand = new THREE.Mesh(sg, sandM); sand.rotation.x = -PI / 2; sand.position.y = Y0 - 0.85; sand.receiveShadow = true; sand.name = "LC_PalmeSand"; grp.add(sand);
    // Wege: cremefarbene Promenade auf jedem Wedel, Ringweg auf der Krone, breite Straße auf dem Stamm (goldene Mittellinie)
    const k = new Kit(), yw = Y0 + 0.004;
    F0.wege.forEach(w => {
      if (w.stamm) {
        k.geo(M.vc, bandGeo(w.pts, w.b + 0.1, yw), null, "#ffffff");
        k.geo(M.vc, bandGeo(w.pts, w.b, yw + 0.002), null, "#8e97b6");
        for (let i = 1; i < w.pts.length - 1; i += 2) { const a = w.pts[i], b = w.pts[i + 1]; k.geo(M.vc, G.box, mx((a[0] + b[0]) / 2, yw + 0.004, (a[1] + b[1]) / 2, 0.16, 0.002, 0.03, 0, -F0.stammWinkel), "#ffd166"); }
      } else k.geo(M.vc, bandGeo(w.pts, w.b, yw), null, "#fffaf0");
    });
    { const r = F0.krone - 0.35, pts = []; for (let q = 0; q <= 96; q++) { const a = q / 96 * TAU; pts.push([F0.mitte[0] + Math.cos(a) * r, F0.mitte[1] + Math.sin(a) * r]); } k.geo(M.vc, bandGeo(pts, 0.16, yw), null, "#fffaf0"); }
    // runder Hafenplatz am Ende des Stamms
    { const e = F0.arme[0].sp[F0.arme[0].sp.length - 1]; k.geo(M.vc, zylG(28), mx(e[0], yw - 0.002, e[1], 1.05, 0.006, 1.05), "#fffaf0"); k.geo(M.vc, zylG(28), mx(e[0], yw, e[1], 0.5, 0.008, 0.5), "#4fe0d8"); k.geo(M.vc, zylG(16), mx(e[0], yw, e[1], 0.12, 0.12, 0.12), "#ffc531"); }
    // Leuchttürme an den Durchfahrten im Wellenbrecher (weiß mit rosa Streifen, goldene Laterne)
    F0.leuchttuerme.forEach(([x, z]) => {
      k.geo(M.vc, zylG(12, 0.8), mx(x, Y0 + 0.3, z, 0.1, 0.6, 0.1), "#ffffff");
      [0.18, 0.4].forEach(h => k.geo(M.vc, zylG(12, 0.9), mx(x, Y0 + h, z, 0.093, 0.08, 0.093), "#ff7fb0"));
      k.geo(M.vc, zylG(10), mx(x, Y0 + 0.64, z, 0.07, 0.08, 0.07), "#ffe58a");
      k.geo(M.vc, kegelG(10), mx(x, Y0 + 0.73, z, 0.09, 0.1, 0.09), "#ff7fb0");
    });
    const deko = k.bauen(false); deko.children.forEach(m => { m.castShadow = false; m.receiveShadow = true; }); grp.add(deko);
    // Villen: drei Dachfarben, je ein InstancedMesh
    ["#4fe0d8", "#ffc531", "#ff9ec4"].forEach((dach, v) => {
      const liste = F0.villen.filter(q => q[3] === v);
      if (!liste.length) return;
      const im = new THREE.InstancedMesh(villaGeo(dach), M.vc, liste.length);
      liste.forEach(([x, z, a], i) => { const s = 0.9 + ((i * 7) % 5) * 0.06; im.setMatrixAt(i, mx(x, Y0, z, s, s * (0.9 + (i % 3) * 0.12), s, 0, Math.atan2(Math.cos(a), Math.sin(a)))); });
      im.castShadow = false; im.receiveShadow = true; grp.add(im);
    });
    // Palmen am Strand der Wedel, auf dem Wellenbrecher, entlang des Stamms und als Ring auf der Krone
    const ppos = F0.palmen.map(([x, z, s]) => [x, z, s, Y0]);
    const pm = UG ? UG.palmen(ppos, { detail: "niedrig" }) : new THREE.InstancedMesh(G.palme, M.vc, ppos.length);
    if (!UG) ppos.forEach(([x, z, s], i) => pm.setMatrixAt(i, mx(x, Y0, z, s, s, s, 0, (x * 3.7 + z * 1.3) % TAU)));
    pm.castShadow = false; pm.receiveShadow = false; grp.add(pm); PALME.palmenIM = pm;
    // Boote am Steg vor den Wedel-Spitzen
    if (jachtGeo && F0.boote.length) {
      const bm = new THREE.InstancedMesh(jachtGeo, M.vcGlanz, F0.boote.length);
      F0.boote.forEach(([x, z, r, v], i) => bm.setMatrixAt(i, mx(x, -0.1, z, 0.75 + v * 0.2, 0.75 + v * 0.2, 0.75 + v * 0.2, 0, r)));
      bm.castShadow = false; grp.add(bm);
      ups.push((dt, t) => { if (PALME.an) bm.position.y = Math.sin(t * 1.4 + 1) * 0.01; });
    }
    // Fahrende Boote: Jachten kreisen zwischen Wedel-Spitzen und Wellenbrecher, Segelboote draußen vor dem Ring
    const [cx, cz] = F0.mitte;
    PALME.bahnen = [0, 1, 2, 3, 4].map(i => { const v = (0.018 + i * 0.004) * (i % 2 ? -1 : 1), a0 = i * 1.3; return t => { const a = a0 + t * v; return [cx + Math.cos(a) * F0.bahnR, cz + Math.sin(a) * F0.bahnR, 0]; }; });
    PALME.segel = [0, 1, 2, 3, 4, 5].map(i => { const r = F0.aussen + 2.2 + (i % 3) * 1.6, v = (0.012 + (i % 2) * 0.006) * (i % 2 ? -1 : 1), a0 = i * 1.05; return t => { const a = a0 + t * v; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; }; });
    // Schaumkante und nasser Sand rund um alle Teile
    if (UG && UG.strand) {
      try { PALME.strand = UG.strand({ N, detail: UGD0(), formen: [{ typ: "pfad", punkte: F0.umriss }, ...F0.ring.map(r => ({ typ: "pfad", punkte: r }))] }); scene.add(PALME.strand); }
      catch (e) { console.warn("LeonCity 3D Palmen-Strand:", e && e.message); PALME.strand = null; }
    }
    grp.visible = false; scene.add(grp);
    return grp;
  }
  // Palmen und Laternen am Festland und auf den Brücken stecken in gemeinsamen InstancedMeshes: einzeln aus-/einblenden
  function kulisseInstanzen(sichtbar) {
    if (palmenIM && PALME.kulPalmen) {
      for (let i = 0; i < PALME.kulPalmen && i < palmenPos.length; i++) { const [x, z, s] = palmenPos[i]; palmenIM.setMatrixAt(i, sichtbar ? mx(x, 0, z, s, s, s, 0, (x * 3.7 + z * 1.3) % TAU) : mx(x, -60, z, 0.001, 0.001, 0.001)); }
      palmenIM.instanceMatrix.needsUpdate = true;
    }
    const n = PALME.kulLampen;
    if (lampenIM && n) {
      if (!PALME.lampSich) PALME.lampSich = lampenIM.map(m => m.instanceMatrix.array.slice(0, n * 16));
      lampenIM.forEach((m, j) => { const a = m.instanceMatrix.array; a.set(PALME.lampSich[j]); if (!sichtbar) for (let i = 0; i < n; i++) wegMatrix(a, i * 16); m.instanceMatrix.needsUpdate = true; });
      if (lampGlow) {
        const pa = lampGlow.geometry.attributes.position;
        if (!PALME.glowSich) PALME.glowSich = pa.array.slice(0, n * 3);
        if (sichtbar) pa.array.set(PALME.glowSich); else for (let i = 0; i < n; i++) pa.array[i * 3 + 1] = -99;
        pa.needsUpdate = true;
      }
    }
  }
  function palmeSetzen(an) {
    if (an && !PALME.gruppe) { try { PALME.gruppe = palmeBauen(); } catch (e) { console.warn("LeonCity 3D Palmen-Insel:", e && e.message); PALME.gruppe = null; } }
    PALME.an = !!an && !!PALME.gruppe;
    if (!PALME.an && zoom < 0.45) zoom = 0.45;   // zurück in LeonCity/Goldstrand: nicht weiter hinaus als dort erlaubt
    if (PALME.gruppe) PALME.gruppe.visible = PALME.an;
    if (PALME.strand) PALME.strand.visible = PALME.an;
    PALME.kulisse.forEach(o => { o.visible = !PALME.an; });
    if (!fx) { if (lagunenMesh) lagunenMesh.visible = !PALME.an; if (schaumMesh) schaumMesh.visible = !PALME.an; }
    try { kulisseInstanzen(!PALME.an); } catch (e) { }
    if (fx && fx.uferNeu) { try { fx.uferNeu(); } catch (e) { } }
    schattenNeu = true;
  }
  // Mitte der Palmen-Insel: goldene Palme über einem türkisen Brunnen (statt Mega-Turm / Riesenrad)
  function palmBrunnenBauen() {
    const halter = new THREE.Group(), k = new Kit();
    k.zyl(M.weiss, 0.45, 0.08, 0, 0, 0, 32);
    k.zyl(M.wasser, 0.4, 0.084, 0, 0, 0, 32);
    k.zyl(M.weiss, 0.16, 0.16, 0, 0, 0, 16);
    k.zyl(M.goldHell, 0.19, 0.03, 0, 0.16, 0, 20);
    // goldener Stamm (leicht gebogen) und acht goldene Wedel
    for (let i = 0; i < 7; i++) { const y = 0.18 + i * 0.13, b = Math.pow(i / 7, 1.6) * 0.12; k.geo(i % 2 ? M.goldHell : M.gold, zylG(8, 0.85), mx(b, y + 0.07, 0, 0.055 - i * 0.004, 0.14, 0.055 - i * 0.004)); }
    const top = [0.13, 1.12, 0];
    const blatt = new THREE.ConeGeometry(0.075, 0.42, 4); blatt.translate(0, 0.21, 0); blatt.scale(1, 1, 0.28);
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; k.geo(i % 2 ? M.goldHell : M.gold, blatt, mx(top[0], top[1], top[2], 2.1, 2.1, 2.1, 1.0 + (i % 2) * 0.35, a, 0, "YXZ")); }
    for (let i = 0; i < 3; i++) k.kugel(M.goldHell, 0.04, top[0] + Math.cos(i * 2.1) * 0.05, top[1] - 0.03, Math.sin(i * 2.1) * 0.05);
    // Wasserstrahlen in alle vier Richtungen
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + PI / 4; k.geo(M.weiss, zylG(6), mx(Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2, 0.012, 0.16, 0.012, Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7)); }
    blatt.dispose();
    halter.add(k.bauen(true));
    halter.position.set(TURM_F[0] + 0.5, 0, TURM_F[1] + 0.5);
    halter.userData.feld = { x: TURM_F[0], y: TURM_F[1], turm: true };
    return { halter, neuG: null, kran: null, geruest: null, top: 1.35, kranTop: 1.35, spitze: 1.35, finale: true };
  }
  // ---------- Stadtmöbel (MAXIMUM): Bordsteine, Ampeln, Bushaltestellen, Strand-Cafés, sitzende und stehende Leute, Fahnen ----------
  // Alles Statische in EINER Geometrie (Sammelmaterial M.vc); nur Leuchtendes und Bewegtes extra (Ampel-Lichter, Fahnen).
  const baenkeListe = [];
  function personTeile(k, basis, sitzt, farben, kind) {
    const m = METER * (kind ? 0.8 : 1), [hemd, hose, haut, haar] = farben;
    const T = (geo, mm, hex) => k.geo(M.vc, geo, basis.clone().multiply(mm), hex);
    if (sitzt) {
      const sh = 0.5 * METER;   // Sitzhöhe (Bank/Stuhl) bleibt, das Kind ist nur kleiner
      for (const s of [-1, 1]) {
        T(G.box, mx(s * 0.1 * m, 0.04 * m, 0.44 * m, 0.1 * m, 0.08 * m, 0.24 * m), "#ffffff");
        T(zylG(6), mx(s * 0.1 * m, (sh + 0.06 * m) / 2, 0.42 * m, 0.06 * m, sh - 0.06 * m, 0.06 * m), hose);
        T(G.box, mx(s * 0.1 * m, sh + 0.065 * m, 0.2 * m, 0.13 * m, 0.13 * m, 0.46 * m), hose);
        T(G.box, mx(s * 0.24 * m, sh + 0.33 * m, 0.1 * m, 0.08 * m, 0.42 * m, 0.08 * m, -0.55, 0, 0), hemd);
      }
      T(zylG(8, 0.8), mx(0, sh + 0.36 * m, 0.0, 0.19 * m, 0.56 * m, 0.13 * m), hemd);
      T(G.kugel, mx(0, sh + 0.76 * m, 0.01 * m, 0.11 * m, 0.12 * m, 0.11 * m), haut);
      T(G.halb, mx(0, sh + 0.78 * m, -0.005 * m, 0.118 * m, 0.11 * m, 0.118 * m), haar);
    } else {
      for (const s of [-1, 1]) {
        T(G.box, mx(s * 0.1 * m, 0.04 * m, 0.04 * m, 0.1 * m, 0.08 * m, 0.24 * m), "#ffffff");
        T(zylG(6), mx(s * 0.1 * m, 0.47 * m, 0, 0.075 * m, 0.8 * m, 0.075 * m), hose);
        T(G.box, mx(s * 0.25 * m, 1.12 * m, 0.02 * m, 0.08 * m, 0.58 * m, 0.08 * m, 0, 0, s * 0.12), hemd);
      }
      T(zylG(8, 0.8), mx(0, 1.14 * m, 0, 0.2 * m, 0.6 * m, 0.13 * m), hemd);
      T(G.kugel, mx(0, 1.56 * m, 0.01 * m, 0.11 * m, 0.12 * m, 0.11 * m), haut);
      T(G.halb, mx(0, 1.58 * m, -0.005 * m, 0.118 * m, 0.11 * m, 0.118 * m), haar);
    }
  }
  const HEMDEN = ["#ff7fb0", "#16b5b0", "#ffd166", "#5fa8d3", "#ff8a5c", "#ffffff", "#7be08a", "#c98bff"];
  const HOSEN = ["#3b4f8f", "#ffffff", "#5fa8d3", "#2b2d55", "#16b5b0", "#ffe3b3"];
  const HAUT = ["#f6d0aa", "#f1c27d", "#e8b48a", "#ffdcc0"], HAARE = ["#2b2d55", "#ffd36b", "#ff8a5c", "#3a3f7a", "#fff1c6"];
  function person(k, x, z, ry, sitzt, r, y, kind) {
    const f = [HEMDEN[Math.floor(r() * HEMDEN.length)], HOSEN[Math.floor(r() * HOSEN.length)], HAUT[Math.floor(r() * HAUT.length)], HAARE[Math.floor(r() * HAARE.length)]];
    personTeile(k, mx(x, y || 0, z, 1, 1, 1, 0, ry), sitzt, f, kind);
  }
  let ampelLichter = null;
  function stadtMoebelBauen(welt) {
    const k = new Kit(), r = rng(77), m = METER;
    const sp = (i, j) => i >= 0 && j >= 0 && i < N && j < N && welt.strasse(i, j);
    const krz = (a, b) => sp(a, b) && (sp(a - 1, b) || sp(a + 1, b)) && (sp(a, b - 1) || sp(a, b + 1));
    const KB = 0.022, KH = 0.012, A0 = 0.21, A1 = 0.79;
    // --- Bordsteine mit echter Höhe (15 cm), abgesenkt an den Zebrastreifen ---
    const kante = (x1, z1, x2, z2, nx, nz) => {
      const L = Math.hypot(x2 - x1, z2 - z1); if (L < 0.012) return;
      const lx = Math.abs(x2 - x1) > Math.abs(z2 - z1), cx = (x1 + x2) / 2 + nx * KB / 2, cz = (z1 + z2) / 2 + nz * KB / 2;
      k.geo(M.vc, G.box, mx(cx, KH / 2, cz, lx ? L : KB, KH, lx ? KB : L), "#fbfcff");
      k.geo(M.vc, G.box, mx(cx - nx * KB * 0.75, 0.0012, cz - nz * KB * 0.75, lx ? L : KB * 0.5, 0.0024, lx ? KB * 0.5 : L), "#dfe4f2");   // Rinne
    };
    const ohne = (a, b, lu) => { let rr = [[a, b]]; lu.forEach(([p, q]) => { const n = []; rr.forEach(([u, v]) => { if (q <= u || p >= v) { n.push([u, v]); return; } if (p > u) n.push([u, p]); if (q < v) n.push([q, v]); }); rr = n; }); return rr; };
    const ampeln = [], gerade = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (!sp(i, j)) continue;
      const h = sp(i - 1, j) || sp(i + 1, j), v = sp(i, j - 1) || sp(i, j + 1), kr = h && v, hb = h || !v, vb = v;
      if (hb) {
        const lu = []; if (vb) lu.push([i + A0, i + A1]);
        if (!kr) { if (krz(i + 1, j)) lu.push([i + 0.7, i + 0.96]); if (krz(i - 1, j)) lu.push([i + 0.04, i + 0.3]); }
        ohne(i, i + 1, lu).forEach(([a, b]) => { kante(a, j + A0, b, j + A0, 0, -1); kante(a, j + A1, b, j + A1, 0, 1); });
        if (!sp(i - 1, j) && i > 0) kante(i, j + A0, i, j + A1, -1, 0);
        if (!sp(i + 1, j) && i + 1 < N) kante(i + 1, j + A0, i + 1, j + A1, 1, 0);
      }
      if (vb) {
        const lu = []; if (hb) lu.push([j + A0, j + A1]);
        if (!kr) { if (krz(i, j + 1)) lu.push([j + 0.7, j + 0.96]); if (krz(i, j - 1)) lu.push([j + 0.04, j + 0.3]); }
        ohne(j, j + 1, lu).forEach(([a, b]) => { kante(i + A0, a, i + A0, b, -1, 0); kante(i + A1, a, i + A1, b, 1, 0); });
        if (!sp(i, j - 1) && j > 0) kante(i + A0, j, i + A1, j, 0, -1);
        if (!sp(i, j + 1) && j + 1 < N) kante(i + A0, j + 1, i + A1, j + 1, 0, 1);
      }
      if (kr) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        // Ampel an jeder Ecke; Kopf schaut entlang der Straße nach außen (x-Gruppe oder z-Gruppe)
        const px = i + 0.5 + sx * 0.4, pz = j + 0.5 + sz * 0.4, zg = sx * sz > 0, nx = zg ? 0 : sx, nz = zg ? sz : 0;
        ampeln.push({ px, pz, nx, nz, zg });
      } else if (!(krz(i - 1, j) || krz(i + 1, j) || krz(i, j - 1) || krz(i, j + 1))) gerade.push([i, j, h]);
    }
    // --- Ampeln: weißer Mast, türkises Gehäuse, Taster für Fußgänger; das leuchtende Licht wandert (eigenes InstancedMesh) ---
    const lichtPos = [];
    ampeln.forEach(a => {
      propKreis(a.px, a.pz, 0.015, 0.3);
      const ry = Math.atan2(a.nx, a.nz), B = mx(a.px, 0, a.pz, 1, 1, 1, 0, ry), T = (geo, mm, hex) => k.geo(M.vc, geo, B.clone().multiply(mm), hex);
      T(zylG(8), mx(0, 0.01, 0, 0.012, 0.02, 0.012), "#ffffff");
      T(zylG(6), mx(0, 0.14, 0, 0.0055, 0.26, 0.0055), "#ffffff");
      T(G.box, mx(0, 0.235, 0.012, 0.028, 0.082, 0.02), "#16b5b0");
      T(G.box, mx(0, 0.235, 0.0015, 0.036, 0.09, 0.004), "#ffffff");
      [["#ffd0d6", 0.26], ["#fff3c4", 0.235], ["#d4ffe4", 0.21]].forEach(([c, y]) => { T(zylG(10), mx(0, y, 0.0225, 0.0085, 0.002, 0.0085, PI / 2), c); T(G.box, mx(0, y + 0.01, 0.027, 0.02, 0.002, 0.01), "#16b5b0"); });
      T(G.box, mx(0, 0.085, 0.006, 0.012, 0.018, 0.008), "#ffd166");
      T(zylG(10), mx(0, 0.276, 0.012, 0.012, 0.004, 0.012), "#ffc531");
      lichtPos.push(a);
    });
    if (lichtPos.length) {
      const lm = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
      const im = new THREE.InstancedMesh(zylG(10), lm, lichtPos.length); im.frustumCulled = false; scene.add(im);
      const ROT = lin("#ff3d6e").multiplyScalar(1.6), GELB = lin("#ffc531").multiplyScalar(1.6), GRUEN = lin("#2fe08a").multiplyScalar(1.6);
      lichtPos.forEach((a, n) => im.setColorAt(n, ROT));
      let zustand = "";
      ups.push((dt, t) => {
        const ph = t % 12, xg = ph < 5 ? 2 : ph < 6 ? 1 : 0, zg = ph >= 6 && ph < 11 ? 2 : ph >= 11 ? 1 : 0, key = xg + "" + zg;   // 0 rot, 1 gelb, 2 grün
        if (key === zustand) return; zustand = key;
        lichtPos.forEach((a, n) => {
          const st = a.zg ? zg : xg, y = st === 2 ? 0.21 : st === 1 ? 0.235 : 0.26, ry = Math.atan2(a.nx, a.nz);
          im.setMatrixAt(n, mx(a.px + Math.sin(ry) * 0.024, y, a.pz + Math.cos(ry) * 0.024, 0.0075, 0.003, 0.0075, PI / 2, ry, 0, "YXZ"));
          im.setColorAt(n, st === 2 ? GRUEN : st === 1 ? GELB : ROT);
        });
        im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
      });
      ampelLichter = im;
    }
    // --- Bushaltestellen: Glasdach, Bank, Haltestellen-Schild, Werbetafel; dazu Wartende ---
    const busse = [], gw = gerade.filter(([i, j]) => i !== 4 && j !== 4).length >= 2 ? gerade.filter(([i, j]) => i !== 4 && j !== 4) : gerade;
    gerade.length = 0; gw.forEach(g0 => gerade.push(g0));
    for (let q = 0; q < gerade.length && busse.length < 3; q += Math.max(1, Math.floor(gerade.length / 3))) busse.push(gerade[q]);
    busse.forEach(([i, j, h], n) => {
      // Seite gegenüber der Laterne (die steht bei i%2 bzw. j%2 auf der anderen Seite)
      const oben = h ? !(i % 2) : !(j % 2);
      let x, z, ry;
      if (h) { x = i + 0.25; z = oben ? j + 0.035 : j + 0.965; ry = oben ? 0 : PI; } else { z = j + 0.25; x = oben ? i + 0.035 : i + 0.965; ry = oben ? PI / 2 : -PI / 2; }
      { const cx = x + Math.sin(ry) * 0.065, cz = z + Math.cos(ry) * 0.065, quer = Math.abs(Math.sin(ry)) > 0.5; propBox(cx, cz, quer ? 0.08 : 0.155, quer ? 0.155 : 0.08, 0.21); }   // Wartehäuschen
      const B = mx(x, 0, z, 1, 1, 1, 0, ry), T = (geo, mm, hex) => k.geo(M.vc, geo, B.clone().multiply(mm), hex);
      for (const s of [-1, 1]) T(G.box, mx(s * 0.13, 0.1, 0.11, 0.008, 0.2, 0.008), "#ffffff");
      T(G.box, mx(0, 0.1, 0.006, 0.27, 0.17, 0.005), "#cfeff6");
      T(G.box, mx(0, 0.186, 0.006, 0.27, 0.01, 0.008), "#ffffff"); T(G.box, mx(0, 0.018, 0.006, 0.27, 0.01, 0.008), "#ffffff");
      T(G.box, mx(0.133, 0.11, 0.06, 0.006, 0.15, 0.1), "#ff7fb0"); T(G.box, mx(0.137, 0.11, 0.06, 0.002, 0.12, 0.08), "#fff1c6");
      T(G.box, mx(0, 0.205, 0.065, 0.3, 0.012, 0.15), "#ffffff"); T(G.box, mx(0, 0.205, 0.141, 0.3, 0.016, 0.004), "#16b5b0");
      T(G.box, mx(0, 0.036, 0.035, 0.2, 0.007, 0.035), "#ffd166"); for (const s of [-1, 1]) T(G.box, mx(s * 0.085, 0.017, 0.035, 0.008, 0.034, 0.025), "#ffffff");
      T(zylG(6), mx(-0.17, 0.12, 0.13, 0.004, 0.24, 0.004), "#ffffff");
      T(zylG(16), mx(-0.17, 0.235, 0.13, 0.024, 0.004, 0.024, PI / 2), "#ffc531"); T(zylG(16), mx(-0.17, 0.235, 0.1325, 0.016, 0.002, 0.016, PI / 2), "#16b5b0");
      T(G.box, mx(-0.17, 0.165, 0.13, 0.04, 0.05, 0.004), "#ffffff");
      personTeile(k, B.clone().multiply(mx(-0.04, 0, 0.012, 1, 1, 1, 0, 0)), true, [HEMDEN[n * 3 % 8], HOSEN[n % 6], HAUT[n % 4], HAARE[n % 5]]);
      if (n !== 1) personTeile(k, B.clone().multiply(mx(0.06, 0, 0.1, 1, 1, 1, 0, -0.5)), false, [HEMDEN[(n * 3 + 2) % 8], HOSEN[(n + 2) % 6], HAUT[(n + 1) % 4], HAARE[(n + 2) % 5]]);
    });
    // --- Leute auf den Bänken (etwa jede zweite Bank, manchmal zu zweit) ---
    baenkeListe.forEach(([x, z, ry], n) => {
      if (r() > 0.55) return;
      const c = Math.cos(ry), s = Math.sin(ry), zwei = r() < 0.4;
      for (const dx of zwei ? [-0.045, 0.045] : [(r() - 0.5) * 0.06]) person(k, x + dx * c, z - dx * s, ry, true, r, 0, r() < 0.2);
    });
    // --- Strand-Cafés zwischen Promenade und Palmen: Tisch, Stühle, gestreifter Sonnenschirm, Gäste ---
    const SCHIRM = ["#ff7fb0", "#16b5b0", "#ffc531", "#ff8a5c", "#5fa8d3"];
    ringPunkte(0.6, 3.2, 1.7).forEach(([x, z], n) => {
      propKreis(x, z, 0.1, 0.2);   // Café-Tisch mit Stühlen und Schirm
      const sc = SCHIRM[n % SCHIRM.length];
      k.geo(M.vc, zylG(12), mx(x, 0.058, z, 0.034, 0.004, 0.034), "#ffffff");
      k.geo(M.vc, zylG(6), mx(x, 0.029, z, 0.004, 0.058, 0.004), "#ffffff"); k.geo(M.vc, zylG(10), mx(x, 0.002, z, 0.018, 0.004, 0.018), "#ffffff");
      k.geo(M.vc, zylG(6), mx(x, 0.12, z, 0.0025, 0.2, 0.0025), "#ffffff");
      for (let q = 0; q < 8; q++) k.geo(M.vc, gc("schirmKeil", () => new THREE.ConeGeometry(1, 1, 8, 1, true, 0, TAU / 8)), mx(x, 0.2, z, 0.13, 0.04, 0.13, 0, q / 8 * TAU), q % 2 ? "#ffffff" : sc);
      k.geo(M.vc, G.kugelK, mx(x, 0.222, z, 0.006, 0.006, 0.006), "#ffc531");
      k.geo(M.vc, zylG(8), mx(x, 0.064, z, 0.008, 0.012, 0.008), "#ff7fb0");   // Saftglas
      const gaeste = 1 + Math.floor(r() * 2.2);
      for (let q = 0; q < 2; q++) {
        const a = (n * 1.3 + q * PI), cx = x + Math.sin(a) * 0.065, cz = z + Math.cos(a) * 0.065, ry = a + PI;
        const B = mx(cx, 0, cz, 1, 1, 1, 0, ry), T = (geo, mm, hex) => k.geo(M.vc, geo, B.clone().multiply(mm), hex);
        T(G.box, mx(0, 0.037, 0, 0.038, 0.004, 0.036), sc); T(G.box, mx(0, 0.06, -0.018, 0.038, 0.045, 0.004), sc);
        for (const [lx, lz] of [[-0.016, -0.015], [0.016, -0.015], [-0.016, 0.015], [0.016, 0.015]]) T(G.box, mx(lx, 0.018, lz, 0.003, 0.036, 0.003), "#ffffff");
        if (q < gaeste) personTeile(k, B.clone().multiply(mx(0, -0.003, 0.003)), true, [HEMDEN[(n + q * 3) % 8], HOSEN[(n + q) % 6], HAUT[(n + q) % 4], HAARE[(n * 2 + q) % 5]], q === 1 && n % 2 === 0);
      }
    });
    // --- Stehende Grüppchen am Brunnen-Platz und an der Promenade (unterhalten sich) ---
    const gruppen = [[4.5 - 0.42, N + 1.15, 2], [4.5 + 0.5, N + 1.1, 3], [...BRUNNEN2().map((v, i) => v + (i ? 0.42 : 0.45)), 2], [1.0, -0.55, 2], [-0.55, 8.2, 2], [N + 0.55, 3.2, 2]];
    gruppen.forEach(([gx, gz, n]) => {
      propKreis(gx, gz, 0.07, 0.14);
      for (let q = 0; q < n; q++) {
        const a = q / n * TAU + gx, px = gx + Math.sin(a) * 0.045, pz = gz + Math.cos(a) * 0.045;
        person(k, px, pz, Math.atan2(gx - px, gz - pz), false, r, 0, q === 2);
      }
    });
    const moebel = k.bauen(true);
    moebel.children.forEach(c => { c.receiveShadow = true; });
    scene.add(moebel);
    fahnenBauen();
  }
  // Wehende Fahnen: alle Tücher in einer Geometrie, die Welle macht der Vertex-Shader (kein Rechnen auf der CPU)
  let fahnenMat = null;
  function fahnenBauen() {
    const atlas = tex(leinwand(128, 256, g => {
      const R = [["#16b5b0", "#ffffff"], ["#ffc531", "#ffffff"], ["#ff7fb0", "#ffffff"], ["#5fa8d3", "#ffd166"]];
      R.forEach(([a, b], i) => {
        const y = i * 64; g.fillStyle = a; g.fillRect(0, y, 128, 64);
        g.fillStyle = b;
        if (i === 0) { g.fillRect(0, y + 24, 128, 16); }
        else if (i === 1) { g.beginPath(); g.moveTo(0, y); g.lineTo(60, y + 32); g.lineTo(0, y + 64); g.fill(); }
        else if (i === 2) { for (let q = 0; q < 3; q++) { g.beginPath(); g.arc(30 + q * 34, y + 32, 9, 0, TAU); g.fill(); } }
        else { g.beginPath(); for (let q = 0; q < 10; q++) { const aa = q / 10 * TAU - PI / 2, rr = q % 2 ? 9 : 22; g.lineTo(64 + Math.cos(aa) * rr, y + 32 + Math.sin(aa) * rr); } g.fill(); }
      });
    }), false);
    atlas.encoding = THREE.sRGBEncoding;
    const orte = [];
    for (let q = 0; q < 5; q++) { const a = PI * (0.18 + q * 0.16); orte.push([4.5 + Math.cos(a) * 0.68, N + 0.75 + Math.sin(a) * 0.68]); }
    { const [bx, bz] = BRUNNEN2(); orte.push([bx + 0.3, bz - 0.5], [bx + 0.3, bz + 0.5]); }
    orte.push([4.5 - 0.62, -1.0], [4.5 + 0.62, -1.0], [-1.0, 4.5 - 0.62], [-1.0, 4.5 + 0.62]);
    const k = new Kit(), pos = [], uv = [], idx = [];
    orte.forEach(([x, z], n) => {
      propKreis(x, z, 0.012, 0.5);
      k.geo(M.vc, zylG(8), mx(x, 0.01, z, 0.012, 0.02, 0.012), "#ffffff");
      k.geo(M.vc, zylG(6, 0.6), mx(x, 0.26, z, 0.0045, 0.5, 0.0045), "#ffffff");
      k.geo(M.vc, G.kugelK, mx(x, 0.515, z, 0.009, 0.009, 0.009), "#ffc531");
      // Tuch 1,8 x 1,1 m an der Mast-Spitze, weht in +x
      const W = 0.15, Hh = 0.092, y0 = 0.5 - Hh, row = n % 4, base = pos.length / 3, SX = 10, SY = 3;
      for (let b = 0; b <= SY; b++) for (let a = 0; a <= SX; a++) {
        pos.push(x + a / SX * W, y0 + b / SY * Hh, z); uv.push(a / SX, (3 - row + b / SY) / 4);
      }
      for (let b = 0; b < SY; b++) for (let a = 0; a < SX; a++) { const p = base + b * (SX + 1) + a; idx.push(p, p + 1, p + SX + 1, p + 1, p + SX + 2, p + SX + 1); }
    });
    const mast = k.bauen(true); scene.add(mast);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((v, i) => i % 3 === 2 ? 1 : 0), 3));
    g.setIndex(idx); g.computeBoundingSphere();
    fahnenMat = new THREE.MeshStandardMaterial({ map: atlas, side: THREE.DoubleSide, roughness: 0.7, envMapIntensity: 0.4 });
    const uZeit = { value: 0 };
    fahnenMat.onBeforeCompile = sh => {
      sh.uniforms.uZeit = uZeit;
      sh.vertexShader = "uniform float uZeit;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        float fw = uv.x;
        float ph = position.x * 7.0 + position.z * 5.0;
        transformed.z += sin(uZeit * 5.5 - fw * 7.0 + ph) * 0.016 * fw + sin(uZeit * 9.0 - fw * 13.0 + ph) * 0.004 * fw;
        transformed.y -= fw * fw * 0.012 * (0.6 + 0.4 * sin(uZeit * 2.0 + ph));
        transformed.x -= fw * 0.012 * (1.0 - cos(uZeit * 5.5 - fw * 7.0 + ph)) * 0.5;`);
    };
    const tuch = new THREE.Mesh(g, fahnenMat); tuch.castShadow = false; tuch.receiveShadow = false; scene.add(tuch);
    alleMats.push(fahnenMat); fahnenMat.userData.env = 0.4;
    ups.push((dt, t) => { uZeit.value = t; });
  }
  // Extras bei niedriger Qualität auf ein Drittel kürzen (Palmen, Laternen, Bänke, Beete, Segelboote, Möwen)
  let dekoQ = "", dekoQT = -9;
  function dekoQualitaet() {
    if (tJetzt - dekoQT < 2) return; dekoQT = tJetzt;
    let q = "hoch"; try { if (fx && fx.qualitaet) q = fx.qualitaet(); } catch (e) { }
    if (q === dekoQ) return; dekoQ = q;
    if (VK.v) { stadtAutosBauen(); VK.v.anzahl(VK.inselN + VK.bruecke); }
    const halb = q === "niedrig", n = (voll, basis) => halb ? basis + Math.ceil((voll - basis) / 3) : voll;   // niedrig: nur ein Drittel der Extras
    extraIM.forEach(([im, voll, basis]) => { im.count = n(voll, basis || 0); });
    if (palmenIM) palmenIM.count = n(palmenPos.length, palmenExtraAb);
    if (lampenIM) { const c = n(lampenPos.length, lampenExtraAb); lampenIM.forEach(m => m.count = c); if (lampGlow) lampGlow.geometry.setDrawRange(0, c); }
    schattenNeu = true;
  }
  // Verkehr am Festland und auf den Brücken (instanziert)
  const autoGeoCache = new Map();
  function autoGeo(hex, lambo) {
    const k0 = hex + (lambo ? "L" : "");
    let g = autoGeoCache.get(k0); if (g) return g;
    const k = new Kit();
    if (lambo) {
      const s = new THREE.Shape(); s.moveTo(-0.2, 0); s.lineTo(0.21, 0); s.lineTo(0.21, 0.035); s.lineTo(0.05, 0.085); s.lineTo(-0.1, 0.085); s.lineTo(-0.2, 0.05); s.lineTo(-0.2, 0);
      const kg = new THREE.ExtrudeGeometry(s, { depth: 0.17, bevelEnabled: false }); kg.translate(0, 0, -0.085);
      k.geo(M.vc, kg, mx(0, 0.025, 0), "#2a2b30"); kg.dispose();
      k.geo(M.vc, G.box, mx(-0.02, 0.07, 0, 0.12, 0.03, 0.15), "#3a5a9a");
      k.geo(M.vc, G.box, mx(0.0, 0.032, 0, 0.42, 0.012, 0.175), "#ffc531");
      k.geo(M.vc, G.box, mx(0.205, 0.03, 0.06, 0.01, 0.015, 0.03), "#fff6c9"); k.geo(M.vc, G.box, mx(0.205, 0.03, -0.06, 0.01, 0.015, 0.03), "#fff6c9");
      for (const [x, z] of [[0.12, 0.085], [0.12, -0.085], [-0.12, 0.085], [-0.12, -0.085]]) { k.geo(M.vc, zylG(10), mx(x, 0.03, z, 0.032, 0.025, 0.032, PI / 2), "#26272b"); k.geo(M.vc, zylG(8), mx(x, 0.03, z * 1.08, 0.018, 0.01, 0.018, PI / 2), "#ffc531"); }
    } else {
      k.geo(M.vc, G.box, mx(0, 0.045, 0, 0.36, 0.06, 0.17), hex);
      k.geo(M.vc, G.box, mx(-0.03, 0.095, 0, 0.19, 0.05, 0.15), "#2c4f8f");
      k.geo(M.vc, G.box, mx(-0.03, 0.123, 0, 0.17, 0.008, 0.13), hex);
      k.geo(M.vc, G.box, mx(0.181, 0.05, 0.05, 0.004, 0.015, 0.03), "#fff6c9"); k.geo(M.vc, G.box, mx(0.181, 0.05, -0.05, 0.004, 0.015, 0.03), "#fff6c9");
      for (const [x, z] of [[0.11, 0.085], [0.11, -0.085], [-0.11, 0.085], [-0.11, -0.085]]) k.geo(M.vc, zylG(10), mx(x, 0.028, z, 0.03, 0.022, 0.03, PI / 2), "#2b2d55");
    }
    g = k.nurGeo(); autoGeoCache.set(k0, g); return g;
  }
  let verkehrIM = null;
  // Stadtautos aus js/fahrzeug3d.js (9 Typen, instanziert: 9 x 4 Draw Calls). Plätze 0..7: Autos auf der Insel (aus extras), ab 8: Brücken-Verkehr.
  const VK = { v: null, detail: "", inselN: 8, bruecke: 18, inselFarbe: [] };
  const INSEL_ARTEN = ["kompakt", "familie", "taxi", "cabrio", "kompakt", "familie", "taxi", "cabrio"];
  // Halbmaße (Länge, Breite inkl. Spiegel) der Insel-Autos in Feld-Einheiten, mit kleinem Sicherheitsrand; [-1] = vorbeifahrender Lambo
  const AUTO_MASSE = INSEL_ARTEN.map(() => [0.186, 0.089]), LAMBO_MASSE = [0.191, 0.081];
  function autoMasseNeu() {
    const T = window.LC_FAHRZEUG && LC_FAHRZEUG.stadtAutoTypen;
    INSEL_ARTEN.forEach((art, i) => {
      const sp = VK.v && T && T[art];
      if (sp) { AUTO_MASSE[i][0] = sp.L * METER / 2 + 0.006; AUTO_MASSE[i][1] = (sp.B + 0.2) * METER / 2 + 0.004; }
      else { AUTO_MASSE[i][0] = 0.186; AUTO_MASSE[i][1] = 0.089; }   // Rückfall: Kisten-Auto (0,36 x 0,17)
    });
  }
  const autoMasse = i => i < 0 ? LAMBO_MASSE : AUTO_MASSE[Math.min(i, AUTO_MASSE.length - 1)];
  const BRUECKE_ARTEN = ["kompakt", "taxi", "bus", "familie", "eiswagen", "cabrio", "lieferwagen"];   // 7 Typen gesamt = 28 Draw Calls (Budget Lauf-Modus)
  function verkehrDetail() { let q = "hoch"; try { if (fx && fx.qualitaet) q = fx.qualitaet(); } catch (e) { } return UQ.an || q === "ultra" ? "ultra" : q === "niedrig" ? "niedrig" : "hoch"; }
  function stadtAutosBauen() {
    if (!window.LC_FAHRZEUG || !LC_FAHRZEUG.stadtAutoInstanzen) return false;
    const d = verkehrDetail(); if (VK.v && VK.detail === d) return true;
    try {
      const arten = BRUECKE_ARTEN.filter(x => LC_FAHRZEUG.stadtAutoArten.includes(x)), liste = INSEL_ARTEN.slice();
      for (let i = 0; i < 36; i++) liste.push(arten[i % arten.length]);
      const v = LC_FAHRZEUG.stadtAutoInstanzen(liste, { meter: METER, detail: d });
      if (VK.v) VK.v.dispose();
      VK.v = v; VK.detail = d; VK.inselFarbe = []; autoMasseNeu();
      scene.add(v.gruppe);
      v.nachtMats.forEach(m => { if (!nachtMats.includes(m)) nachtMats.push(m); });
      v.mats.forEach(m => { if (!alleMats.includes(m)) { m.userData.env = m.envMapIntensity; alleMats.push(m); } });
      v.gruppe.traverse(o => { if (o.isMesh && o.castShadow) o.castShadow = UQ.an; });
      v.anzahl(VK.inselN + VK.bruecke);
      letzteNacht = -1;
      if (verkehrIM) verkehrIM.visible = false;
      return true;
    } catch (e) { console.warn("LeonCity 3D Stadtautos:", e && e.message); VK.v = null; autoMasseNeu(); return false; }
  }
  function verkehrBauen() {
    const farben = ["#ff5d5d", "#ffffff", "#ffd166", "#5fa8d3", "#16b5b0", "#ff9ec4", "#ffffff", "#7be08a"];
    const autos = [], L = -1.1 - BR_Z;
    // 18 Autos auf den Brücken, auf Ultra 36 (die zweite Hälfte fährt versetzt dazwischen)
    // Jede Spur fährt in einem Tempo und hat 9 feste Plätze (P / 9 = 2,3 Felder auseinander, länger als jeder Bus): so überholt
    // nie ein Auto ein anderes und keins fährt in das vordere hinein. Die ersten 18 Autos nehmen jeden zweiten Platz, Ultra füllt auf.
    const P = L + 1.5, rang = [0, 0, 0, 0], rang2 = [0, 0, 0, 0];
    for (let i = 0; i < 36; i++) {
      const b = i % 4, platz = i < 18 ? 2 * rang[b]++ : 2 * rang2[b]++ + 1;
      autos.push({ bahn: b, v: 0.72 + b * 0.09, o: platz * P / 9 + b * 0.53, c: new THREE.Color(farben[(i + (i >= 18 ? 3 : 0)) % farben.length]).convertSRGBToLinear() });
    }
    // Rückfall ohne fahrzeug3d.js: einfache Kisten-Autos
    const im = new THREE.InstancedMesh(autoGeo("#ffffff"), std({ vertexColors: true, roughness: 0.22, metalness: 0.35, envMapIntensity: 1.1 }), autos.length);   // eigenes Material: instanceColor
    autos.forEach((a, i) => im.setColorAt(i, a.c)); im.instanceColor.needsUpdate = true;
    im.count = 18; verkehrIM = im;
    scene.add(im);
    stadtAutosBauen();
    const m4 = new THREE.Matrix4();
    ups.push((dt, t) => {
      const v = VK.v;
      autos.forEach((a, i) => {
        if (i >= VK.bruecke) return;
        // d = Abstand vom Inselende der Brücke (z bzw. x = -1,25). Die Autos bleiben auf der Brücke (Leon kommt nie dorthin)
        // und werden an beiden Enden klein, statt auf der Insel aus dem Nichts aufzutauchen.
        const P = L + 1.5, s = (t * a.v + a.o) % P, rueck = a.bahn % 2, d = rueck ? P - s : s, sk = PALME.an ? 0 : clamp(Math.min(d, P - d) / 0.45, 0, 1);
        let x, z, r;
        if (a.bahn < 2) { x = 4.5 + (rueck ? 0.17 : -0.17); z = -1.25 - d; r = rueck ? -PI / 2 : PI / 2; }
        else { z = 4.5 + (rueck ? -0.17 : 0.17); x = -1.25 - d; r = rueck ? 0 : PI; }
        if (v) v.setze(VK.inselN + i, x, 0.136, z, r + PI / 2, sk);   // Front der neuen Autos zeigt nach +z
        else { m4.copy(mx(x, 0.14, z, sk, sk, sk, 0, r)); im.setMatrixAt(i, m4); }
      });
      if (v) v.fertig(); else im.instanceMatrix.needsUpdate = true;
    });
    // Möwen
    const mk = new Kit(); const fl = new THREE.BufferGeometry();
    fl.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, -0.05, 0.02, 0.16, 0.05, 0, 0, 0, 0, 0, 0.05, 0, 0, -0.05, 0.02, -0.16], 3)); fl.computeVertexNormals();
    mk.geo(M.vc, fl, null, "#ffffff"); fl.dispose();
    const mg = mk.nurGeo(); mg.attributes.normal.array.fill(0); for (let i = 1; i < mg.attributes.normal.array.length; i += 3) mg.attributes.normal.array[i] = 1;
    // 10 Möwen hoch über der Stadt + 8 Extra-Möwen, die tief über Strand und Promenade segeln
    const MW = 18;
    const moewen = new THREE.InstancedMesh(mg, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), MW);
    moewen.frustumCulled = false; scene.add(moewen);
    extraIM.push([moewen, MW, 10]);
    ups.push((dt, t) => {
      for (let i = 0; i < moewen.count; i++) {
        let x, y, z, a, sc = 1.6;
        if (i < 10) { a = t * (0.18 + i * 0.015) + i * 0.7; const r = 5 + (i % 4) * 2.5; x = N / 2 + Math.cos(a) * r + (i > 5 ? -6 : 0); z = N / 2 + Math.sin(a) * r * 0.8 + (i > 5 ? -6 : 0); y = 2.4 + (i % 3) * 0.7 + Math.sin(t + i) * 0.2; }
        else { const q = i - 10; a = t * (0.26 + q * 0.02) * (q % 2 ? -1 : 1) + q * 0.8; const r = 6.4 + (q % 3) * 0.7; x = N / 2 + Math.cos(a) * r; z = N / 2 + Math.sin(a) * r; y = 0.9 + (q % 3) * 0.3 + Math.sin(t * 0.8 + q) * 0.15; sc = 1.0; if (q % 2) a += PI; }
        const fl2 = Math.sin(t * 9 + i * 1.7);
        moewen.setMatrixAt(i, mx(x, y, z, sc, sc * fl2, sc, 0, -a));
      }
      moewen.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- Autos & Leute auf der Insel (aus extras) ----------
  const autoPool = [], leutePool = [], leuteGeoCache = new Map();
  function leuteGeo(hex, i) {
    const k0 = hex + (i % 3);
    let g = leuteGeoCache.get(k0); if (g) return g;
    const k = new Kit(), haar = ["#2b2d55", "#ffd36b", "#ff8a5c"][i % 3];
    k.geo(M.vc, zylG(6), mx(-0.018, 0.04, 0, 0.016, 0.08, 0.016), "#3b4f8f"); k.geo(M.vc, zylG(6), mx(0.018, 0.04, 0, 0.016, 0.08, 0.016), "#3b4f8f");
    k.geo(M.vc, zylG(8, 0.8), mx(0, 0.12, 0, 0.042, 0.09, 0.032), "#" + hex);
    k.geo(M.vc, G.kugel, mx(0, 0.2, 0, 0.034, 0.036, 0.034), "#f6d0aa");
    k.geo(M.vc, G.halb, mx(0, 0.205, -0.004, 0.036, 0.034, 0.036), haar);
    g = k.nurGeo(); leuteGeoCache.set(k0, g); return g;
  }
  let lamboRing = null;
  function inselLeben(extras, dt, t) {
    const autos = extras.autos || [];
    while (autoPool.length < autos.length) { const m = new THREE.Mesh(autoGeo("#ffffff"), M.vcGlanz); m.castShadow = UQ.an; scene.add(m); ks(m, 0.2); autoPool.push({ m, key: "", x: 0, z: 0, r: 0, an: false, wobT: 0 }); }
    const vk = VK.v; let vkN = 0;
    autoPool.forEach((p, i) => {
      const a = autos[i];
      if (!a) { p.m.visible = false; p.an = false; return; }
      const key = a.lambo ? "lambo" : a.farbe;
      if (p.key !== key) { p.m.geometry = autoGeo("#" + (a.farbe || "ffffff"), a.lambo); p.m.material = a.lambo ? M.vcMatt : M.vcGlanz; p.key = key; p.x = a.x; p.z = a.y; }
      const dx = a.x - p.x, dz = a.y - p.z;
      if (a.r !== undefined) p.r = a.r;   // Richtung kommt aus der Verkehrs-Logik (spiel.js)
      else if (Math.abs(dx) + Math.abs(dz) > 0.0005) p.r = Math.atan2(-dz, dx);
      p.x = a.x; p.z = a.y;
      const raus = Math.max(0, -0.6 - Math.min(a.x, a.y), Math.max(a.x, a.y) - N - 0.6);
      p.m.visible = raus < 0.5; const s = a.lambo ? 0.88 : 1;   // Lambo 4,5 m lang wie die anderen Autos, aber flacher
      // für die Kollision mit Leon / seinem Fahrzeug: echte Maße des Autotyps, am Inselrand mitgeschrumpft
      const mm = a.lambo ? LAMBO_MASSE : AUTO_MASSE[Math.min(i, AUTO_MASSE.length - 1)], sk = Math.max(0, 1 - raus * 2);
      p.hl = (a.hl || mm[0]) * sk; p.hw = (a.hw || mm[1]) * sk;
      p.an = raus < 0.45;
      // nach einem Stoß wackelt das Auto kurz (Gieren + kleiner Hüpfer), harmlos und lustig
      let wr = 0, wy = 0; if (p.wobT > 0) { p.wobT = Math.max(0, p.wobT - dt); const q = p.wobT / 0.7; wr = Math.sin(p.wobT * 30) * 0.12 * q; wy = Math.abs(Math.sin(p.wobT * 15)) * 0.012 * q; }
      p.m.position.set(a.x, 0.005 + wy, a.y); p.m.rotation.y = p.r + wr; p.m.scale.setScalar(s * (1 - raus * 2));
      if (vk && !a.lambo && vkN < VK.inselN) {   // detailliertes Stadtauto (fahrzeug3d.js) statt Kiste; Front nach +z -> yaw + PI/2
        const n = vkN++, hex = "#" + (a.farbe || "ffffff");
        if (VK.inselFarbe[n] !== hex) { VK.inselFarbe[n] = hex; vk.farbe(n, hex); }
        vk.setze(n, a.x, wy, a.y, p.r + wr + PI / 2, p.m.visible ? Math.max(0, 1 - raus * 2) : 0);
        p.m.visible = false;
      }
      if (a.lambo) { if (!lamboRing) { lamboRing = new THREE.Mesh(new THREE.CircleGeometry(0.26, 28), new THREE.MeshBasicMaterial({ map: T.leucht, color: lin("#ffc531"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); lamboRing.rotation.x = -PI / 2; scene.add(lamboRing); } lamboRing.visible = p.m.visible; lamboRing.position.set(a.x, 0.02, a.y); lamboRing.material.opacity = 0.6 + 0.4 * Math.sin(t * 6); }
    });
    if (lamboRing && !autos.some(a => a.lambo)) lamboRing.visible = false;
    if (vk) { for (let n = vkN; n < VK.inselN; n++) vk.setze(n, 0, -999, 0, 0, 0); vk.fertig(); }
    volkUpdate(dt, t);
    monsterUpdate(dt, t);
    try { familieUpdate(dt, t); } catch (e) { if (!FAM.fehler) { FAM.fehler = true; console.warn("Familie 3D:", e && e.message); } }
  }

  // ---------- Leons Familie (js/familie3d.js): Hüseyin am Lambo, Mama Yagmur spaziert auf der Promenade ----------
  // echter Maßstab: Hüseyin 1,80 m, Yagmur 1,68 m (aufGroesse(METER)), Leon 1,40 m
  const FAM = { hue: null, mama: null, fehler: false, winkT: 6, winkBis: 0, mamaX: 6.2, mamaDir: 1, mamaPause: 0, mamaWink: 0, mamaZust: "" };
  const MAMA_Z = () => N + 0.3, MAMA_X = [5.5, 8.6];
  function familieUpdate(dt, t) {
    if (FAM.fehler || !window.LC_FAMILIE) return;
    const [lx, lz] = LAMBO_P(), nahLeon = (x, z) => Math.hypot(leon.pos.x - x, leon.pos.y - z);
    if (!FAM.hue && LC_FAMILIE.hueseyin) {
      FAM.hue = LC_FAMILIE.hueseyin({ srgb: true }).aufGroesse(METER);
      FAM.hue.position.set(lx - 0.03, 0, lz - 0.15);   // auf der Stadtseite neben der Fahrertür
      propKreis(lx - 0.03, lz - 0.15, 0.025, 0.15);
      FAM.hue.rotation.y = 0.5;
      FAM.hue.traverse(o => { if (o.isMesh) o.castShadow = true; });
      scene.add(FAM.hue); ks(FAM.hue, 0.045);
    }
    if (!FAM.mama && LC_FAMILIE.yagmur) {
      FAM.mama = LC_FAMILIE.yagmur({ srgb: true, kleid: "tuerkis" }).aufGroesse(METER);
      FAM.mama.position.set(FAM.mamaX, 0, MAMA_Z());
      FAM.mama.traverse(o => { if (o.isMesh) o.castShadow = UQ.an; });
      scene.add(FAM.mama); ks(FAM.mama, 0.04);
    }
    const h = FAM.hue;
    if (h) {
      // Hüseyin: steht locker am Lambo, schaut zu Leon, wenn er nah ist, und winkt ab und zu
      const d = nahLeon(h.position.x, h.position.z);
      let soll = 0.5;
      if (d < 1.2) soll = Math.atan2(leon.pos.x - h.position.x, leon.pos.y - h.position.z);
      let dr = soll - h.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); h.rotation.y += dr * Math.min(1, dt * 3);
      FAM.winkT -= dt;
      if (t > FAM.winkBis && (FAM.winkT <= 0 || (d < 0.45 && FAM.winkT < 4))) { h.spiele("winken"); FAM.winkBis = t + 2.2; FAM.winkT = 9 + Math.random() * 6; }
      else if (FAM.winkBis && t > FAM.winkBis) { h.spiele("stehen"); FAM.winkBis = 0; }
      h.update(dt);
      // nur sichtbar, solange der Lambo auf seinem Platz steht oder Leon nicht damit fährt
      h.visible = true;
    }
    const m = FAM.mama;
    if (m) {
      // Mama: spaziert langsam hin und her, bleibt stehen und winkt, wenn Leon vorbeikommt
      const d = nahLeon(m.position.x, m.position.z);
      let zust = "gehen";
      if (d < 0.3 && t > FAM.mamaWink - 6) { if (t > FAM.mamaWink) FAM.mamaWink = t + 2.4; }
      if (t < FAM.mamaWink) zust = "winken";
      else if (FAM.mamaPause > 0) { FAM.mamaPause -= dt; zust = "stehen"; }
      let soll = FAM.mamaDir > 0 ? PI / 2 : -PI / 2;
      if (zust === "winken") soll = Math.atan2(leon.pos.x - m.position.x, leon.pos.y - m.position.z);
      if (zust === "gehen") {
        const v = ((m.geschwindigkeit && m.geschwindigkeit.gehen) || 1.1) * m.scale.x * 0.75;
        FAM.mamaX += FAM.mamaDir * v * dt;
        if (FAM.mamaX > MAMA_X[1] || FAM.mamaX < MAMA_X[0]) { FAM.mamaX = clamp(FAM.mamaX, MAMA_X[0], MAMA_X[1]); FAM.mamaDir = -FAM.mamaDir; FAM.mamaPause = 2.5; }
      }
      if (zust !== FAM.mamaZust) { FAM.mamaZust = zust; try { m.spiele(zust === "gehen" ? "laufen" : zust); } catch (e) { } }
      m.position.set(FAM.mamaX, 0, MAMA_Z());
      let dr = soll - m.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); m.rotation.y += dr * Math.min(1, dt * 4);
      m.update(dt, zust);
    }
  }

  // ---------- Menschen: bummeln, stehen vor Läden, spielen, joggen, bauen, winken Leon zu ----------
  // Nutzt LC_MODELLE.person(opts) (falls vorhanden), sonst eigene einfache Figuren. Höchstens VOLK_MAX Personen.
  // Qualitätsstufe nach Pixeldichte (die sinkt automatisch bei wenig fps): hoch 14, mittel 9, niedrig 5
  const volkMax = () => UQ.an ? 16 : (PR || 1) >= Math.min(2, DPR) - 0.05 ? 14 : PR >= 1.45 ? 9 : 5;
  const volk = [], volkSlots = new Map();
  const frust = new THREE.Frustum(), frustM = new THREE.Matrix4(), kugelTmp = new THREE.Sphere(new THREE.Vector3(), 0.4);
  let volkPersonOk = null; const volkSicht = [];
  const HOEHE = { kind: 1.25 * METER, erwachsener: 1.75 * METER, tourist: 1.72 * METER, einkaeufer: 1.72 * METER, koch: 1.78 * METER, bauarbeiter: 1.8 * METER, jogger: 1.76 * METER };   // echte Größen
  const T_FARBEN = ["ff5d8f", "16b5b0", "ffd166", "5fa8d3", "7be08a", "ff8a5c", "c98bff"];
  // Einfache, aber bunte Figur (4 Teile: Körper, 2 Beine, Winke-Arm) – für alle nicht ganz nahen Personen
  const F_SHIRT = ["#ff5d8f", "#16b5b0", "#ffd166", "#3d7bff", "#3ccf91", "#ff8a3d", "#c98bff", "#18c6e0", "#ff6fb5"];
  const F_HOSE = ["#3b4f8f", "#f4f2fb", "#9fe3ff", "#2fa3a0", "#5a6b8c", "#ffe08a"];
  const F_HAUT = ["#ffe0c4", "#f6d0aa", "#e9b98f", "#c98f68", "#f3c9a4"];
  const F_HAAR = ["#2b2d55", "#ffd36b", "#ff8a5c", "#3a2e4f", "#1d1f3a", "#f2c14e"];
  const figGeoCache = new Map();
  function eigeneFigur(typ, i) {
    const rz = rng(97 + i * 31), w = a => a[Math.floor(rz() * a.length)];
    const kind = typ === "kind";
    const shirt = typ === "koch" ? "#ffffff" : typ === "bauarbeiter" ? "#ff9f1c" : w(F_SHIRT), hose = typ === "koch" ? "#3b4f8f" : w(F_HOSE);
    const haut = w(F_HAUT), haar = w(F_HAAR), lang = rz() < 0.45;
    const key = [typ, shirt, hose, haut, haar, lang].join("|");
    let geo = figGeoCache.get(key);
    if (!geo) {
      const k = new Kit(), kb = new Kit(), ka = new Kit();
      // Körper (Höhe 1 = ganze Figur), großer Kopf wie bei den Spielfiguren
      k.geo(M.vc, zylG(8, 0.82), mx(0, 0.58, 0, 0.17, 0.32, 0.12), shirt);
      k.geo(M.vc, zylG(8), mx(0, 0.43, 0, 0.165, 0.06, 0.115), hose);
      k.geo(M.vc, zylG(6), mx(-0.17, 0.56, 0, 0.045, 0.26, 0.045, 0, 0, 0.12), shirt);   // linker Arm
      k.geo(M.vc, G.kugelK, mx(-0.2, 0.43, 0, 0.045, 0.045, 0.045), haut);
      k.geo(M.vc, G.kugel, mx(0, 0.86, 0, 0.15, 0.16, 0.15), haut);
      k.geo(M.vc, G.halb, mx(0, 0.88, -0.01, 0.16, 0.13, 0.16), haar);
      if (lang && typ !== "bauarbeiter") k.geo(M.vc, G.box, mx(0, 0.8, -0.1, 0.22, 0.16, 0.05), haar);
      k.geo(M.vc, G.kugelK, mx(-0.05, 0.87, 0.14, 0.022, 0.03, 0.015), "#2b2550"); k.geo(M.vc, G.kugelK, mx(0.05, 0.87, 0.14, 0.022, 0.03, 0.015), "#2b2550");
      if (typ === "koch") k.geo(M.vc, zylG(10, 1.15), mx(0, 1.06, 0, 0.13, 0.16, 0.13), "#ffffff");
      if (typ === "bauarbeiter") k.geo(M.vc, G.halb, mx(0, 0.92, 0, 0.17, 0.12, 0.17), "#ffc531");
      if (typ === "tourist") { k.geo(M.vc, zylG(12), mx(0, 0.97, 0, 0.27, 0.02, 0.27), "#ffe7a0"); k.geo(M.vc, zylG(10), mx(0, 1.0, 0, 0.14, 0.06, 0.14), "#ffe7a0"); }
      if (typ === "einkaeufer") { k.geo(M.vc, G.box, mx(-0.23, 0.38, 0.02, 0.06, 0.13, 0.12), w(["#ff5d73", "#ffc531", "#18b6c9", "#8f5cff"])); }
      if (typ === "jogger") k.geo(M.vc, zylG(10), mx(0, 0.95, 0, 0.16, 0.03, 0.16), "#ffffff");
      if (kind && rz() < 0.5) k.geo(M.vc, G.halb, mx(0, 0.93, 0.02, 0.15, 0.07, 0.15), w(F_SHIRT));
      // Bein (hängt am Hüftpunkt)
      kb.geo(M.vc, zylG(6), mx(0, -0.17, 0, 0.06, 0.34, 0.06), hose); kb.geo(M.vc, G.box, mx(0, -0.38, 0.02, 0.08, 0.06, 0.13), "#ffffff");
      // Winke-Arm (hängt an der Schulter)
      ka.geo(M.vc, zylG(6), mx(0, -0.13, 0, 0.045, 0.26, 0.045), shirt); ka.geo(M.vc, G.kugelK, mx(0, -0.27, 0, 0.045, 0.045, 0.045), haut);
      geo = { koerper: k.nurGeo(), bein: kb.nurGeo(), arm: ka.nurGeo() };
      figGeoCache.set(key, geo);
    }
    const g = new THREE.Group(), innen = new THREE.Group(); g.add(innen);
    const koerper = new THREE.Mesh(geo.koerper, M.vc), b1 = new THREE.Mesh(geo.bein, M.vc), b2 = new THREE.Mesh(geo.bein, M.vc), arm = new THREE.Mesh(geo.arm, M.vc);
    b1.position.set(-0.07, 0.41, 0); b2.position.set(0.07, 0.41, 0); arm.position.set(0.17, 0.7, 0);
    innen.add(koerper, b1, b2, arm);
    const h = HOEHE[typ] / (typ === "koch" ? 1.14 : 1.03); innen.scale.set(h, h, h);   // Figur-Geometrie ist ca. 1,03 hoch (Koch mit Mütze 1,14)
    let t = rz() * 5;
    const tempo = typ === "jogger" ? 15 : kind ? 11 : 8;
    g.update = (dt, modus) => {
      t += dt;
      const geh = modus === "gehen", win = modus === "winken", sw = geh ? Math.sin(t * tempo) * (typ === "jogger" ? 0.8 : 0.5) : 0;
      b1.rotation.x = sw; b2.rotation.x = -sw;
      arm.rotation.x = geh ? -sw * 0.8 : 0;
      arm.rotation.z = win ? 2.6 + Math.sin(t * 10) * 0.35 : 0.12;
      innen.position.y = geh ? Math.abs(Math.cos(t * tempo)) * 0.012 : win ? Math.abs(Math.sin(t * 5)) * 0.01 : 0;
    };
    return g;
  }
  function detailNeu(typ, i) {   // volle Figur aus LC_MODELLE (nur nahe Personen), sonst null
    if (volkPersonOk !== false && window.LC_MODELLE && typeof LC_MODELLE.person === "function") {
      try {
        const o = LC_MODELLE.person({ typ, seed: 7 + i * 131, einfach: true, srgb: true });
        if (o && o.isObject3D) {
          const box = new THREE.Box3().setFromObject(o), h = box.max.y - box.min.y;
          const halter = new THREE.Group(); halter.add(o);
          if (h > 0.001 && isFinite(h)) { o.scale.multiplyScalar(HOEHE[typ] / h); o.position.y -= box.min.y * HOEHE[typ] / h; }
          o.traverse(q => { if (q.isMesh) { q.castShadow = false; q.receiveShadow = false; } });   // viele Teile: nur Kontaktschatten
          halter.update = (dt, modus) => { if (o.update) o.update(dt, modus); };
          halter.entsorgen = () => { if (o.dispose) o.dispose(); };
          volkPersonOk = true; return halter;
        }
      } catch (e) { volkPersonOk = false; console.warn("Personen-Modell:", e && e.message); }
    }
    return null;
  }
  // Wege (Weltkoordinaten x/z)
  function promenadePunkt(s, off) {   // Umlauf um die Insel, s in [0,1)
    const a = -off, b = N + off, L = b - a, u = ((s % 1) + 1) % 1 * 4 * L;
    if (u < L) return [a + u, a]; if (u < 2 * L) return [b, a + u - L]; if (u < 3 * L) return [b - (u - 2 * L), b]; return [a, b - (u - 3 * L)];
  }
  function volkAufbau() {
    const plan = [];
    const gw = (i, typ) => ({ rolle: "gehweg", typ, quer: i % 2 === 0, seite: i % 4 < 2 ? 0.12 : 0.88, s: (i * 1.37 + 0.6) % N, v: (0.2 + (i % 3) * 0.05) * (i % 3 ? 1 : -1) });
    const pr = (i, typ) => ({ rolle: "promenade", typ, s: i / 6 + 0.05 + (i >= 5 ? 0.09 : 0), v: (0.006 + (i % 3) * 0.002) * (i % 2 ? 1 : -1), off: 0.2 + (i % 2) * 0.07 });
    plan.push(gw(0, "kind"), gw(1, "erwachsener"), pr(0, "tourist"), gw(2, "einkaeufer"), pr(1, "kind"),
      { rolle: "jogger", typ: "jogger", s: 0.1, v: 0.02, off: 0.8 }, gw(3, "erwachsener"), pr(2, "erwachsener"), gw(4, "kind"), pr(3, "tourist"),
      { rolle: "jogger", typ: "jogger", s: 0.6, v: -0.022, off: 0.9 }, gw(5, "tourist"), pr(4, "einkaeufer"), gw(6, "erwachsener"),
      // ab hier nur auf Ultra
      pr(5, "tourist"), gw(7, "kind"), pr(6, "erwachsener"), gw(8, "einkaeufer"), pr(7, "kind"), gw(9, "tourist"),
      { rolle: "jogger", typ: "jogger", s: 0.35, v: 0.018, off: 0.85 }, pr(8, "einkaeufer"), gw(10, "erwachsener"), pr(9, "tourist"), gw(11, "kind"), pr(10, "erwachsener"));
    plan.forEach((p, i) => { p.id = "w" + i; });
    return plan;
  }
  let volkPlan = null;
  function slotsFuerStadt() {
    const s = [];
    for (const [id, rec] of geb) {
      const [x, y] = id.split(",").map(Number), d = rec.defId, vorne = [x + 0.5 + 0.5, y + 0.5 + 0.5];
      if (rec.bau) { s.push({ id: "b" + id, rolle: "bau", typ: "bauarbeiter", x: x + 0.92, z: y + 0.2, r: -PI / 2 }); continue; }
      if (d === "pizza_leonardo" || d === "stempel_burger" || d === "fischer_fritz") s.push({ id: "k" + id, rolle: "laden", typ: "koch", x: x + 0.62, z: y + 0.97, r: 0 });
      if (d === "leon_mall") { s.push({ id: "m1" + id, rolle: "bummel", typ: "einkaeufer", x: x + 0.3, z: y + 0.98, bx: x + 0.1, bb: 0.8 }); s.push({ id: "m2" + id, rolle: "bummel", typ: "einkaeufer", x: x + 0.97, z: y + 0.5, bz: y + 0.1, bb: 0.8 }); }
      if (d === "palmenpark") { s.push({ id: "p1" + id, rolle: "spiel", typ: "kind", cx: x + 0.5, cz: y + 0.5, ph: 0 }); s.push({ id: "p2" + id, rolle: "spiel", typ: "kind", cx: x + 0.5, cz: y + 0.5, ph: PI }); }
      if (d === "tennisplatz" || d === "stadion") s.push({ id: "t" + id, rolle: "spiel", typ: "jogger", cx: x + 0.5, cz: y + 0.5, ph: 1, r0: 0.5 });
      void vorne;
    }
    if (turmRec && !turmRec.finale && turmRec.geruest) s.push({ id: "turmbau", rolle: "bau", typ: "bauarbeiter", x: TURM_F[0] + 1.05, z: TURM_F[1] + 0.6, r: PI });
    return s;
  }
  function volkUpdate(dt, t, welt) {
    if (!volkPlan) volkPlan = volkAufbau();
    // gewünschte Personen: feste Slots (Läden, Park, Baustellen) zuerst, dann Spaziergänger
    const max = volkMax(), feste = slotsFuerStadt();
    const soll = UQ.an ? feste.slice(0, 10).concat(volkPlan).slice(0, 36) : feste.slice(0, 8).concat(volkPlan.slice(0, 14)).slice(0, 22);   // Ultra: mehr Leute   // einfache Figuren sind billig; volle Figuren nur für die nächsten `max`
    const ids = new Set(soll.map(p => p.id));
    for (const [id, v] of volkSlots) if (!ids.has(id)) { scene.remove(v.obj); if (v.detail && v.detail.entsorgen) v.detail.entsorgen(); volkSlots.delete(id); }
    frustM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frust.setFromProjectionMatrix(frustM);
    const camPos = camera.position;
    soll.forEach((p, i) => {
      let v = volkSlots.get(p.id);
      if (!v) { v = { obj: new THREE.Group(), einfach: eigeneFigur(p.typ, i), detail: null, nr: i, p, winkBis: 0, winkPause: 0, rich: 0 }; v.obj.add(v.einfach); scene.add(v.obj); volkSlots.set(p.id, v); ks(v.obj, p.typ === "kind" ? 0.03 : 0.035); }
      v.p = p;
      let x, z, modus = "stehen", rich = v.rich;
      if (p.rolle === "promenade" || p.rolle === "jogger") {
        p.s += p.v * dt * (p.rolle === "jogger" ? 1 : 1);
        const a = promenadePunkt(p.s, p.off), b = promenadePunkt(p.s + Math.sign(p.v) * 0.002, p.off);
        x = a[0]; z = a[1]; rich = Math.atan2(b[0] - a[0], b[1] - a[1]); modus = "gehen";
      } else if (p.rolle === "gehweg") {
        p.s += p.v * dt; if (p.s > N + 0.3) p.s = -0.3; if (p.s < -0.3) p.s = N + 0.3;
        if (p.quer) { x = p.s; z = 4 + p.seite; rich = p.v > 0 ? PI / 2 : -PI / 2; } else { x = 4 + p.seite; z = p.s; rich = p.v > 0 ? 0 : PI; }
        modus = "gehen";
      } else if (p.rolle === "spiel") {
        const r0 = p.r0 || 0.28, w = t * (p.typ === "kind" ? 1.3 : 0.9) + p.ph;
        x = p.cx + Math.cos(w) * r0; z = p.cz + Math.sin(w) * r0 * 0.8; rich = Math.atan2(-Math.sin(w), Math.cos(w) * 0.8); modus = "gehen";
      } else if (p.rolle === "bummel") {
        const k = (Math.sin(t * 0.35 + (p.bx || p.bz)) + 1) / 2;
        if (p.bx !== undefined) { x = p.bx + k * p.bb; z = p.z; rich = Math.cos(t * 0.35 + p.bx) > 0 ? PI / 2 : -PI / 2; } else { x = p.x; z = p.bz + k * p.bb; rich = Math.cos(t * 0.35 + p.bz) > 0 ? 0 : PI; }
        modus = Math.abs(Math.cos(t * 0.35 + (p.bx || p.bz))) > 0.25 ? "gehen" : "stehen";
      } else { x = p.x; z = p.z; rich = p.r; modus = p.rolle === "bau" ? (Math.sin(t * 0.8 + x) > 0.3 ? "winken" : "stehen") : "stehen"; }
      // Leon kommt vorbei: kurz stehen bleiben und winken
      const ld = Math.hypot(leon.pos.x - x, leon.pos.y - z);
      if (ld < 0.35 && t > v.winkPause) { v.winkBis = t + 1.8; v.winkPause = t + 9; }
      if (t < v.winkBis) {
        modus = "winken"; rich = Math.atan2(leon.pos.x - x, leon.pos.y - z);
        if (p.rolle === "promenade" || p.rolle === "jogger" || p.rolle === "gehweg") p.s -= p.v * dt;   // stehen bleiben
        if (p.rolle === "promenade" || p.rolle === "jogger") { const a = promenadePunkt(p.s, p.off); x = a[0]; z = a[1]; }
      }
      if (freiAktiv()) { const ax = x - leon.pos.x, az = z - leon.pos.y, ad = Math.hypot(ax, az); if (ad < 0.07 && ad > 1e-4) { const k = (0.07 - ad) / ad; x += ax * k; z += az * k; } }   // Leon ausweichen
      v.rich = rich;
      const o = v.obj;
      o.position.set(x, 0, z);
      let dr = rich - o.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); o.rotation.y += dr * Math.min(1, dt * 8);
      // nur sichtbare und nicht zu weit entfernte Personen zeigen und animieren
      kugelTmp.center.set(x, 0.2, z);
      const weit = camPos.distanceTo(kugelTmp.center);
      const sicht = weit < 26 && frust.intersectsSphere(kugelTmp);
      o.visible = sicht;
      if (sicht) volkSicht.push({ v, weit, modus });
    });
    // die nächsten `max` sichtbaren Personen als volle Figur, alle anderen einfach
    volkSicht.sort((a, b) => a.weit - b.weit);
    volkSicht.forEach((e, k) => {
      const v = e.v, voll = k < max && e.weit < (freiAktiv() ? 3.6 : 9) && volkPersonOk !== false;   // Lauf-Modus: volle Figuren nur bis ca. 45 m (Draw-Call-Budget)
      if (voll && !v.detail) { v.detail = detailNeu(v.p.typ, v.nr); if (v.detail) v.obj.add(v.detail); }
      const d = voll && v.detail;
      if (v.detail) v.detail.visible = !!d;
      v.einfach.visible = !d;
      const f = d ? v.detail : v.einfach;
      f.update(e.weit > 9 ? dt * 0.6 : dt, e.modus);
    });
    volkSicht.length = 0;
  }

  // ---------- Auswahl / Hinweis ----------
  let auswahlM = null, hinweisM = null;
  function markierungen(extras, t) {
    if (!auswahlM) {
      const tx = tex(leinwand(128, 128, g => { g.fillStyle = "rgba(255,255,255,.55)"; rundRechteck(g, 8, 8, 112, 112, 18); g.fill(); g.lineWidth = 8; g.strokeStyle = "#ffc531"; rundRechteck(g, 8, 8, 112, 112, 18); g.stroke(); }));
      auswahlM = new THREE.Mesh(G.ebene, new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); auswahlM.rotation.x = -PI / 2; scene.add(auswahlM);
      hinweisM = new THREE.Mesh(G.ebene, new THREE.MeshBasicMaterial({ color: lin("#7be08a"), transparent: true, depthWrite: false })); hinweisM.rotation.x = -PI / 2; scene.add(hinweisM);
    }
    const a = extras.auswahl, h = extras.hinweisFeld;
    auswahlM.visible = !!a; if (a) { auswahlM.position.set(a[0] + 0.5, 0.03, a[1] + 0.5); const s = 0.95 + 0.04 * Math.sin(t * 6); auswahlM.scale.set(s, s, 1); }
    hinweisM.visible = !!h; if (h) { hinweisM.position.set(h[0] + 0.5, 0.025, h[1] + 0.5); hinweisM.scale.set(0.92, 0.92, 1); hinweisM.material.opacity = 0.45 + 0.35 * Math.sin(t * 5); }
    if (a && (!leon.ziel || leon.weg.length === 0) && leonAuswahl !== a[0] + "," + a[1]) { leonAuswahl = a[0] + "," + a[1]; leonZiel(a[0], a[1]); }
    if (!a) leonAuswahl = "";
  }
  let leonAuswahl = "";

  // ---------- Funkeln & Rauch ----------
  let funkelObj = null, rauchObj = null;
  function effekteBauen() {
    funkelObj = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: T.funkel, size: 0.5, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: lin("#fff3c0") }));
    funkelObj.geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(3 * 80), 3)); funkelObj.frustumCulled = false; scene.add(funkelObj);
    rauchObj = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: T.leucht, size: 0.32, transparent: true, depthWrite: false, opacity: 0.8, color: lin("#ffffff") }));
    rauchObj.geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(3 * 60), 3)); rauchObj.frustumCulled = false; scene.add(rauchObj);
  }
  function effekteUpdate(t) {
    const fp = funkelObj.geometry.attributes.position, rp = rauchObj.geometry.attributes.position;
    let n = 0, m = 0;
    for (const [id, rec] of geb) {
      if (rec.bau) continue;
      const [x, y] = id.split(",").map(Number);
      if (rec.lvl >= 5 || rec.funkel.length) for (const f of rec.funkel) { if (n >= 80) break; if (rec.lvl < 4 && f !== rec.funkel[rec.funkel.length - 1]) continue; const ph = (t * 0.9 + x * 0.37 + y * 0.53 + n * 0.21) % 1; if (rec.lvl < 3 && ph > 0.3) continue; fp.setXYZ(n++, x + 0.5 + f[0], f[1] + 0.05 * Math.sin(t * 3 + n), y + 0.5 + f[2]); }
      for (const r of rec.rauch) for (let q = 0; q < 6 && m < 60; q++) { const k = (t * 0.35 + q / 6 + x * 0.1) % 1; rp.setXYZ(m++, x + 0.5 + r[0] + k * 0.2, r[1] + k * 0.7, y + 0.5 + r[2] - k * 0.1); }
    }
    if (turmRec && turmRec.finale && n < 80) fp.setXYZ(n++, TURM_F[0] + 0.5, turmRec.spitze + 0.1, TURM_F[1] + 0.5);
    fp.needsUpdate = true; rp.needsUpdate = true;
    funkelObj.geometry.setDrawRange(0, n); rauchObj.geometry.setDrawRange(0, m);
    funkelObj.material.size = 0.35 + 0.25 * Math.abs(Math.sin(t * 2.3));
    rauchObj.material.opacity = 0.55;
  }

  // ---------- Tageszeit ----------
  let envDa = false, letzteNacht = -1, letzteGold = -1;
  const sonneTag = new THREE.Vector3(0.62, 0.74, -0.26).normalize(), sonneGold = new THREE.Vector3(0.28, 0.2, -0.94).normalize(), mondR = new THREE.Vector3(-0.35, 0.75, -0.55).normalize();
  const cO = new THREE.Color(), cM = new THREE.Color(), cH = new THREE.Color();
  function tageszeit(t, extras) {
    nacht = clamp(extras.nacht || 0, 0, 1);
    const ph = ((t % 330) + 330) % 330;
    let g = extras.gold !== undefined ? extras.gold : (ph < 170 ? 0 : ph < 215 ? glatt((ph - 170) / 45) : ph < 315 ? 1 : 1 - glatt((ph - 315) / 15));
    if (R.debugZeit) { g = R.debugZeit.gold; nacht = R.debugZeit.nacht; }
    gold = g * (1 - nacht);
    const g0 = gold * 0.65 + 0.35 * (1 - nacht);   // auch am Tag ein Hauch goldene Stunde (wie auf der Box)
    cO.copy(FARBE.tag.oben).lerp(FARBE.gold.oben, g0).lerp(FARBE.nacht.oben, nacht);
    cM.copy(FARBE.tag.mitte).lerp(FARBE.gold.mitte, g0).lerp(FARBE.nacht.mitte, nacht);
    cH.copy(FARBE.tag.hor).lerp(FARBE.gold.hor, g0).lerp(FARBE.nacht.hor, nacht);
    himmelMat.uniforms.uOben.value.copy(cO); himmelMat.uniforms.uMitte.value.copy(cM); himmelMat.uniforms.uHor.value.copy(cH);
    scene.fog.color.copy(cH);
    sonnenRicht.copy(sonneTag).lerp(sonneGold, gold).normalize();
    himmelMat.uniforms.uSonne.value.copy(sonnenRicht);
    himmelMat.uniforms.uSonneF.value.setRGB(1, 0.75, 0.4).multiplyScalar((0.35 + gold * 0.9) * (1 - nacht));
    sonneSprite.material.opacity = (0.4 + gold * 0.6) * (1 - nacht);
    if (fx) { try { fx.tageszeit({ nacht, gold }); } catch (e) { } }
    const lr = nacht > 0.5 ? mondR : sonnenRicht;
    const tag = 1 - nacht;
    licht.color.set(0xffffff).lerp(new THREE.Color(1, 0.8, 0.52), 0.45).lerp(new THREE.Color(1, 0.55, 0.42), gold).lerp(new THREE.Color(0.62, 0.68, 1), nacht);
    licht.intensity = nacht > 0.5 ? 0.45 * (nacht - 0.5) * 2 : (1.75 - gold * 0.35) * (1 - nacht * 2);
    hemi.color.setRGB(0.78, 0.82, 1).lerp(new THREE.Color(1, 0.55, 0.85), gold).lerp(new THREE.Color(0.35, 0.38, 0.85), nacht);
    hemi.groundColor.setRGB(1, 0.86, 0.68).lerp(new THREE.Color(0.52, 0.48, 0.82), nacht);   // Nacht bleibt hell-lila statt grau
    hemi.intensity = 0.42 + gold * 0.16 - nacht * 0.02;
    const neuR = tmpV.copy(lr).multiplyScalar(30);
    // Ultra im Lauf-Modus: Schatten-Ausschnitt folgt Leon (schärfer); sonst die ganze Insel
    const sMitte = UQ.an && freiAktiv(), scx = sMitte ? Math.round(leon.pos.x * 8) / 8 : N / 2, scz = sMitte ? Math.round(leon.pos.y * 8) / 8 : N / 2;
    schattenBox(sMitte ? 4.5 : 11);   // Ultra im Lauf-Modus: kleiner Ausschnitt um Leon = schärfer und weniger Schattenwerfer
    if (licht.position.distanceToSquared(tmpV2.set(scx, 0, scz).add(neuR)) > 0.01) { licht.position.copy(tmpV2); if (tJetzt - letzterSchatten > 0.5) schattenNeu = true; }
    licht.target.position.set(scx, 0, scz);
    if (Math.abs(nacht - letzteNacht) > 0.01) {
      letzteNacht = nacht;
      nachtMats.forEach(m => { m.emissiveIntensity = (m.userData.nachtBasis || 0) + nacht * (m.userData.nachtStark || 1); });
      alleMats.forEach(m => { m.envMapIntensity = m.userData.env * (1 - nacht * 0.7); });
      sterne.material.opacity = clamp((nacht - 0.3) / 0.6, 0, 1);
      lampGlow.material.opacity = clamp((nacht - 0.25) / 0.5, 0, 1) * 0.9;
      if (lichtPfuetzen) { const o = clamp((nacht - 0.2) / 0.5, 0, 1); lichtPfuetzen.material.opacity = o * (UQ.an ? 1 : 0.8); lichtPfuetzen.visible = o > 0.01; }
      mondSprite.material.opacity = clamp((nacht - 0.3) / 0.6, 0, 1);
      wolken.forEach(w => w.material.color.setRGB(1, 1 - nacht * 0.3, 1 - nacht * 0.1));
      renderer.toneMappingExposure = 1.0 + nacht * 0.1;
    }
    mondSprite.position.copy(camera.position).addScaledVector(mondR, 650);
    if (UG) UG.tageszeit({ nacht, gold });
    meerMat.color.copy(lin("#13b3c9")).lerp(lin("#7a8ee0"), gold * 0.35).lerp(lin("#2a4a9a"), nacht * 0.7);
  }

  // ---------- Aufbau ----------
  let aufgebaut = false;
  function init(canvas) {
    cv2 = canvas; ctx2 = canvas.getContext("2d");
    try { alt.init(canvas); } catch (e) {}
    try {
      cv3 = document.createElement("canvas"); cv3.id = "welt3d"; cv3.setAttribute("aria-hidden", "true");
      canvas.parentNode.insertBefore(cv3, canvas);
      renderer = new THREE.WebGLRenderer({ canvas: cv3, antialias: true, alpha: false, powerPreference: "high-performance" });
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
      ANISO = Math.min(4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);
      scene = new THREE.Scene();
      scene.fog = new THREE.Fog(lin("#ffe9b0"), 28, 170);
      camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 2000);
      cv3.addEventListener("webglcontextlost", e => { e.preventDefault(); verlorenKontext = true; }, false);
      cv3.addEventListener("webglcontextrestored", () => { verlorenKontext = false; schattenNeu = true; }, false);
      GR.aktiv = "3d";
      document.documentElement.classList.add("lc3d");
      freiEingabe(canvas);
    } catch (e) {
      console.warn("LeonCity: 3D nicht möglich, nutze 2D", e);
      rueckfall(canvas); return;
    }
  }
  let verlorenKontext = false;
  function rueckfall(canvas) {
    try { if (cv3 && cv3.parentNode) cv3.parentNode.removeChild(cv3); } catch (e) {}
    renderer = null; scene = null; camera = null;
    Object.assign(R, alt);
    altGetter.forEach(([k, d]) => { if (d) Object.defineProperty(R, k, d); });
    GR.aktiv = "2d"; document.documentElement.classList.remove("lc3d");
    alt.init(canvas); alt.groesse(canvas);
  }
  // weicher Kontaktschatten aus LC_EFFEKTE (Radius in Welt-Einheiten, Maßstab siehe oben)
  // Partikel-API aus js/effekte3d.js (v1.3): nutzt die vorhandenen Pools, kein zusätzlicher Draw Call
  function fxP(art, ...a) { if (fx && fx.partikel && typeof fx.partikel[art] === "function") { try { return fx.partikel[art](...a); } catch (e) { } } return null; }
  function ks(obj, r) { if (fx && fx.kontaktSchatten && obj) { try { fx.kontaktSchatten(obj, r); } catch (e) { } } }
  function aufbauen(welt) {
    N = welt.insel || 10;
    texturen(); materialien(); grundGeos();
    hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.9); scene.add(hemi);
    licht = new THREE.DirectionalLight(0xffffff, 2); licht.castShadow = true;
    const sz = (PR || 1) > 1.4 ? 2048 : 1024;
    licht.shadow.mapSize.set(sz, sz);
    const sc = licht.shadow.camera; sc.left = -11; sc.right = 11; sc.top = 11; sc.bottom = -11; sc.near = 5; sc.far = 70;
    licht.shadow.bias = -0.0006; licht.shadow.normalBias = 0.02;
    scene.add(licht); scene.add(licht.target);
    himmelBauen();
    // Umgebungs-Spiegelung aus dem Himmel (einmalig)
    try {
      const envS = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), himmelMat.clone());
      const u = dome.material.uniforms;
      u.uOben.value = lin("#bcd8ff"); u.uMitte.value = lin("#ffe0c0"); u.uHor.value = lin("#fff1cc");
      u.uSonne.value = sonneTag.clone(); u.uSonneF.value = new THREE.Color(1, 0.8, 0.5);
      envS.add(dome);
      const boden = new THREE.Mesh(new THREE.CircleGeometry(90, 24), new THREE.MeshBasicMaterial({ color: lin("#ffc964") })); boden.rotation.x = -PI / 2; boden.position.y = -4; envS.add(boden);
      const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromScene(envS, 0.02, 0.1, 300); scene.environment = rt.texture; pm.dispose(); envDa = true;
    } catch (e) { envDa = false; }
    meerBauen(); inselBauen();
    // Festland, Skyline, Brücken, Marinas und Seiten-Dünen: auf der Palmen-Insel ausgeblendet (PALME.kulisse)
    PALME.kulisse = neueKinder(() => { festlandBauen(); skylineBauen(); brueckenBauen(); });
    PALME.kulisse.push(...neueKinder(marinaBauen).filter(o => o.userData.lcKulisse), ...neueKinder(duenenBauen));
    brunnenBauen();
    PALME.kulPalmen = palmenPos.length; PALME.kulLampen = lampenPos.length;   // bis hier: Palmen/Laternen am Festland und auf den Brücken
    palmenUndLampen(welt); dekoBauen(welt); try { stadtMoebelBauen(welt); } catch (e) { console.warn("LeonCity 3D Stadtmöbel:", e); } verkehrBauen(); effekteBauen();
    if (UG) { try { PALME.kulisse.push(...neueKinder(() => scene.add(UG.strand({ N, detail: UGD0(), formen: [{ typ: "rundrechteck", x0: -1.2, z0: -1.2, x1: N + 1.2, z1: N + 1.2, r: 1.1 }, { typ: "kreis", x: -2.8, z: 17.5, r: 4.4 }, { typ: "kreis", x: 17.5, z: -2.8, r: 4.4 }] })))); } catch (e) { console.warn("LeonCity 3D Strand:", e && e.message); } }
    stadtGruppe = new THREE.Group(); scene.add(stadtGruppe);
    leonBauen();
    // Konsolen-Look aus js/effekte3d.js: Bloom, Shader-Himmel, animiertes Wasser, Material-Aufwertung, Partikel
    if (window.LC_EFFEKTE) {
      try {
        fx = LC_EFFEKTE.init({ renderer, scene, camera, qualitaet: NIEDRIG_URL ? "niedrig" : "auto", partikelSkala: 0.3 });
        fx.himmel();
        ks(leon.obj, 0.045);   // Kontaktschatten im echten Maßstab (vor aufwerten, das sonst mindestens 0,12 nimmt)
        fx.wasser(fx.findeWasser(), { ufer: { groesse: 80, mitte: [N / 2, N / 2] } });
        fx.aufwerten(scene, { auto: true });
        // das neue Wasser bringt Flachwasser und Brandung selbst mit
        if (lagunenMesh) lagunenMesh.visible = false; if (schaumMesh) schaumMesh.visible = false;
        fxP("wind", { rate: 4, radius: 14 });   // Blüten treiben im Wind
        fxP("hitze", new THREE.Vector3(N / 2 - 2.5, 0.02, N + 1.3), { radius: 2 });   // Hitzeflimmern über dem Strand vorne
      } catch (e) { fx = null; }
    }
    aufgebaut = true;
    try { if (ultraFaehig()) ultraSetzen(true); } catch (e) { console.warn("LeonCity Ultra:", e && e.message); }
  }

  function groesse(canvas) {
    W = innerWidth; H = innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    if (PR === null) PR = DPR; else if (!prFest) PR = Math.min(PR, DPR);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    if (!ctx2) ctx2 = canvas.getContext("2d");
    ctx2.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (!renderer) return;
    renderer.setPixelRatio(PR); renderer.setSize(W, H, false);
    const a = W / H;
    hfov = a < 1 ? 2 * Math.atan(Math.tan(31 * PI / 180) * a) : 52 * PI / 180;
    camera.fov = fovBasis = 2 * Math.atan(Math.tan(hfov / 2) / a) * 180 / PI; if (FR.fovIst && freiAktiv()) camera.fov += FR.fovIst;
    camera.aspect = a; camera.updateProjectionMatrix();
    if (fx) { try { fx.resize(); } catch (e) { } }
    if (aufgebaut) kameraSetzen();
  }
  let prStart = true;
  function setzePR(v, fest) { PR = clamp(v, 0.75, 2); prFest = !!fest; if (renderer) { renderer.setPixelRatio(PR); renderer.setSize(W, H, false); } }

  // ---------- Ultra-Stufe (z. B. iPhone 15 Pro / 17 Pro, starke Desktop-Grafik) ----------
  // Automatisch an bei WebGL2 + starker GPU / iOS mit hoher Pixeldichte / Desktop-Browser. Niedrig/Mittel/Hoch bleiben wie sie sind.
  // Ultra: Fassaden mit Tiefe (Lisenen, Gesimse, Geländer), Dachgärten mit Pools, goldene Env-Map, weiche Sonnen-Schatten
  // (2048, PCFSoft, jedes Bild neu, auch für Figuren und Autos), mehr Verkehr und Leute, Pixeldichte bis 2.
  // Fällt die Bildrate unter 45 fps, geht es von selbst eine Stufe zurück. Effekte laufen über die LC_EFFEKTE-Qualitäts-API.
  // Test/Notfall: ?niedrig=1 startet fest auf der niedrigen Qualitätsstufe (kein Ultra)
  const NIEDRIG_URL = (() => { try { return new URLSearchParams(location.search).get("niedrig") === "1"; } catch (e) { return false; } })();
  const UQ = { an: false, init: false, faehig: null, fest: false, langsam: 0, fenster: 0, fxUltra: false, envNormal: null, envGold: null, gpu: "", grund: "", zurueck: 0 };
  function ultraFaehig() {
    if (UQ.faehig !== null) return UQ.faehig;
    let f = false;
    try {
      if (NIEDRIG_URL) { UQ.grund = "url niedrig"; return UQ.faehig = false; }
      const q = new URLSearchParams(location.search).get("ultra");
      if (q === "1" || q === "0") { UQ.grund = "url"; return UQ.faehig = q === "1"; }
      if (!renderer || !renderer.capabilities.isWebGL2) { UQ.grund = "kein WebGL2"; return UQ.faehig = false; }
      const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
      UQ.gpu = String((ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || "");
      if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(UQ.gpu)) { UQ.grund = "Software-GPU"; return UQ.faehig = false; }
      const ua = navigator.userAgent || "", dpr = window.devicePixelRatio || 1;
      const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      const mobil = ios || /Android|Mobile/i.test(ua);
      const stark = /Apple (M\d|GPU)|RTX|GeForce|Radeon|Intel.*Arc|Adreno[^0-9]*(7[3-9]\d|[89]\d\d)|Mali-G(7[1-9]|[89]\d)|Immortalis/i.test(UQ.gpu);
      const desktop = !mobil && (!window.matchMedia || matchMedia("(pointer: fine)").matches);
      // Handys und Tablets bleiben auf „hoch“: Ultra (SSAO, Lichtstrahlen) wirkte auf dem iPhone milchig, krümelig und machte das Bild unscharf
      f = !mobil && (stark || desktop);
      UQ.grund = f ? (stark ? "starke GPU" : "Desktop") : mobil ? "Handy: hoch" : "zu schwach";
    } catch (e) { f = false; UQ.grund = "Fehler"; }
    return UQ.faehig = f;
  }
  function schattenBox(h) {
    const sc = licht.shadow.camera;
    if (sc.right === h) return;
    sc.left = -h; sc.right = h; sc.top = h; sc.bottom = -h; sc.updateProjectionMatrix(); schattenNeu = true;
  }
  function envGoldBauen() {   // goldener Himmel über türkisem Meer: Glas-Türme spiegeln Gold und Türkis
    try {
      const envS = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), himmelMat.clone());
      const u = dome.material.uniforms;
      u.uOben.value = lin("#ffd38a"); u.uMitte.value = lin("#ffbf7a"); u.uHor.value = lin("#fff0c2");
      u.uSonne.value = sonneGold.clone(); u.uSonneF.value = new THREE.Color(1.4, 1.0, 0.55);
      envS.add(dome);
      const boden = new THREE.Mesh(new THREE.CircleGeometry(90, 32), new THREE.MeshBasicMaterial({ color: lin("#3fd9e0") })); boden.rotation.x = -PI / 2; boden.position.y = -4; envS.add(boden);
      const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(envS, 0.01, 0.1, 300); pm.dispose();
      dome.geometry.dispose(); dome.material.dispose(); boden.geometry.dispose(); boden.material.dispose();
      return rt.texture;
    } catch (e) { return null; }
  }
  const istSpiegel = m => m.userData.glas || m.metalness >= 0.5;
  function ultraSetzen(an, fest) {
    an = !!an; if (fest !== undefined) UQ.fest = !!fest;
    if (!renderer || !aufgebaut) { UQ.an = an; return an; }
    if (UQ.init && an === UQ.an) return an;
    UQ.an = an; UQ.init = true; UQ.langsam = 0; UQ.fenster = 0;
    // Effekte (SSAO, Sonnenstrahlen, Wasser-Spiegelung, Env-Map) über die Qualitäts-API
    UQ.fxUltra = false;
    if (fx && fx.qualitaet) {
      try {
        if (an) { UQ.fxUltra = fx.qualitaet("ultra") === "ultra"; }
        else if (fx.qualitaet() === "ultra") fx.qualitaet("hoch");
        if (!UQ.fest) fx.qualitaet("auto");
      } catch (e) { UQ.fxUltra = false; }
    }
    // Pixeldichte bis 2
    if (an && !prFest) setzePR(Math.min(2, DPR));
    // Schatten: 2048, PCFSoft, jedes dritte Bild neu (Leon, Familie und Autos werfen echte Schatten, Passanten Kontaktschatten)
    const sz = an || (PR || 1) > 1.4 ? 2048 : 1024;
    if (licht.shadow.mapSize.x !== sz) { licht.shadow.mapSize.set(sz, sz); if (licht.shadow.map) { licht.shadow.map.dispose(); licht.shadow.map = null; } }
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false; schattenNeu = true;   // Ultra: Schatten jedes 2. Bild neu (siehe szene)
    licht.shadow.radius = an ? 2 : 1;
    autoPool.forEach(p => { p.m.castShadow = an; });
    if (FAM.mama) FAM.mama.traverse(q => { if (q.isMesh) q.castShadow = an; });
    // Env-Map: macht LC_EFFEKTE auf Ultra selbst (folgt dem Himmel); sonst eine eigene goldene
    if (envDa) {
      if (!UQ.envNormal) UQ.envNormal = scene.environment;
      if (an && !UQ.fxUltra) { if (!UQ.envGold) UQ.envGold = envGoldBauen(); if (UQ.envGold) scene.environment = UQ.envGold; }
      else if (!an && UQ.envGold && scene.environment === UQ.envGold) scene.environment = UQ.envNormal;
    }
    // Glas und Gold spiegeln stärker (LC_EFFEKTE verstärkt auf Ultra selbst schon)
    alleMats.forEach(m => {
      if (m.userData.envU0 === undefined) m.userData.envU0 = m.userData.env;
      m.userData.env = m.userData.envU0 * (an && istSpiegel(m) ? (UQ.fxUltra ? 1.15 : 1.5) : 1);
    });
    letzteNacht = -1;
    // mehr Verkehr; Häuser bauen sich mit Fassadentiefe und Dachgärten neu (Signatur enthält "u")
    VK.bruecke = an ? 36 : 18;
    if (verkehrIM) verkehrIM.count = VK.bruecke;
    if (VK.v) { stadtAutosBauen(); VK.v.anzahl(VK.inselN + VK.bruecke); VK.v.gruppe.traverse(o => { if (o.isMesh && /-(lack|deko)$/.test(o.name)) o.castShadow = an; }); }
    return an;
  }
  function ultraWache(fps) {   // aus leistung(): unter 45 fps zwei Messfenster lang -> zurück auf die normale Stufe
    if (!UQ.an) return;
    UQ.fenster++;
    if (UQ.fest) return;   // von Hand fest eingestellt: keine Automatik
    // LC_EFFEKTE hat eine eigene 45-fps-Wache: der folgen wir nur (LC_EFFEKTE.aktuelleStufe), keine zweite, konkurrierende
    if (UQ.fxUltra) { const st = (window.LC_EFFEKTE && LC_EFFEKTE.aktuelleStufe) || (fx && fx.qualitaet && fx.qualitaet()); if (st && st !== "ultra") { UQ.zurueck++; ultraSetzen(false); } return; }
    if (UQ.fenster < 2) return;   // ohne Effekt-Modul (oder ohne dessen Ultra): eigene Wache
    if (fps < 45) { if (++UQ.langsam >= 2) { UQ.zurueck++; ultraSetzen(false); } } else UQ.langsam = 0;
  }

  // Leistungs-Messung: bei Ruckeln Pixeldichte senken
  const PRP = { probe: null, langsam: 0, deckel: false, flott: 0, hoch: 0 };
  const prMin = () => DPR >= 2 ? 1.5 : 1;   // auf Handys mit scharfem Bildschirm nie ganz unscharf
  const fpsLog = []; let messStart = 0, messFrames = 0, fpsJetzt = 60, renderZaehler = 0;
  function leistung(jetzt) {
    if (!messStart) { messStart = jetzt; messFrames = 0; return; }
    messFrames++;
    if (jetzt - messStart > 2000) {
      fpsJetzt = messFrames * 1000 / (jetzt - messStart); fpsLog.push(Math.round(fpsJetzt)); if (fpsLog.length > 30) fpsLog.shift();
      messStart = jetzt; messFrames = 0;
      if (UQ.an) { ultraWache(fpsJetzt); return; }
      if (UQ.zurueck && UQ.faehig && !UQ.fest && window.LC_EFFEKTE && LC_EFFEKTE.aktuelleStufe === "ultra") { ultraSetzen(true); return; }   // Absenkung hat nichts gebracht: Ultra zurück
      // Schärfe senken nur, wenn es zwei Messungen lang ruckelt – und zurück, wenn es nichts gebracht hat (z. B. Stromsparmodus mit 30 fps)
      if (PRP.probe) { const p = PRP.probe; if (++p.n >= 2) { PRP.probe = null; if (fpsJetzt < p.fps * 1.15 + 2) { setzePR(p.pr); PRP.deckel = true; } } }
      else if (!prFest && !PRP.deckel && fpsJetzt < 32 && PR > prMin()) { PRP.flott = 0; if (++PRP.langsam >= 2) { PRP.probe = { pr: PR, fps: fpsJetzt, n: 0 }; PRP.langsam = 0; setzePR(Math.max(prMin(), PR > 1.5 ? 1.5 : 1)); } }
      else {
        PRP.langsam = 0;
        // läuft es wieder flüssig (z. B. Handy abgekühlt), wird das Bild wieder scharf
        if (!prFest && fpsJetzt >= 50 && PR < Math.min(2, DPR) && PRP.hoch < 3) { if (++PRP.flott >= 4) { PRP.flott = 0; PRP.hoch++; setzePR(Math.min(2, DPR, PR + 0.5)); } } else PRP.flott = 0;
      }
    }
  }

  // ---------- Freies Laufen: Joystick, Sprung, Kamera hinter Leon ----------
  // Modus "folgen": Leon wird mit dem Daumen-Joystick (links) gesteuert, die Kamera folgt schräg hinter ihm.
  // Modus "stadt": die bisherige Übersicht von oben (Tippen zum Bauen wie gehabt).
  // spiel.js gibt über R.frei.setzeApi({...}) die Spiel-Logik herein (Bauen, Einsammeln, Monster, Tippen).
  const FR = {
    an: false, modus: "folgen", api: null, ein: { x: 0, y: 0 }, rein: { x: 0, y: 0 }, tasten: {}, vel: new THREE.Vector2(),
    yaw: PI / 4, pitch: 0.38, distSoll: 0.85, distIst: 0.85, letzteDreh: -9, sprungT: -1,
    camPos: new THREE.Vector3(), camZiel: new THREE.Vector3(), camNeu: true, ray: new THREE.Raycaster(), ray2: new THREE.Raycaster(),
    aktion: null, aktionKey: "", aktionT: 0, dom: null, items: [], spawnT: 0, start: false, weg: 0, gelernt: false,
    pinch: null, staub: null, marker: null, sichtbar: null, welt: null,
    // Sprung-Physik: Höhe, Fallgeschwindigkeit, am Boden?, Sprünge seit dem Abheben (Doppelsprung), Drehung beim Doppelsprung
    h: 0, vy: 0, boden: true, unten: 0, luftT: 0, sprungZahl: 0, dreh: -1, padT: 0, padCd: 0,
    // Sprint-Stoß, Kamera-Saft
    dashT: 0, dashCd: 0, dashDir: new THREE.Vector2(0, 1), fovIst: 0, bob: 0, vorX: 0, vorZ: 0, shake: 0, roll: 0, hKam: 0, staubT: 0,
    // Kombo, Fußspuren, Sprungpilze, Dach-Sterne, Münz-Rennen
    kombo: 0, komboT: -9, spur: null, spurWeg: 0, spurSeite: 1, pads: [], padSig: "", padT2: 0, dach: new Map(), dachT: 0,
    flagge: null, rennen: null, fremd: null, folgeObj: null
  };
  // Lauf-Modus im echten Maßstab (siehe MASSSTAB oben): Kamera, Sprung, Tempo und Kollision passen zu einem 1,40-m-Leon
  const DMIN = 0.3, DMAX = 3.5, L_R = 0.035, RAND = 1.0;
  // Sprung: gleiche Flugzeit wie früher, Höhe ca. 0,7 m (die Sprung-Animation hebt den Körper zusätzlich an).
  // Sprungpilze nutzen die alte Wurfparabel (PAD_G), damit Leon weiterhin aufs Dach fliegt.
  const GRAV = 13 * FS, SPRUNG_V = 3.0 * FS, DOPPEL_V = 2.9 * FS, PAD_V = 7.6, PAD_G = 13, DASH_V = 5.4 * VS;
  const FLAGGE_P = () => [N / 2 + 1.6, N + 0.5];
  const TASTEN = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
  const freiAktiv = () => FR.an && FR.modus === "folgen" && !!camera && !!leon.obj;
  const apiOffen = () => !FR.api || !FR.api.offen || FR.api.offen();
  const SVG_KARTE = '<svg viewBox="0 0 48 48"><path d="M8 13l10-4 12 4 10-4v26l-10 4-12-4-10 4z" fill="#ffe58a" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/><path d="M18 9v26M30 13v26" stroke="#f2a412" stroke-width="2"/><circle cx="24" cy="22" r="4.5" fill="#ff5d8f" stroke="#fff" stroke-width="2"/><path d="M24 26.5l-3-4h6z" fill="#ff5d8f"/></svg>';
  const SVG_LEON = '<svg viewBox="0 0 48 48"><circle cx="24" cy="17" r="8" fill="#f6d0aa" stroke="#fff" stroke-width="2"/><path d="M16 15c0-6 16-7 16 0-3-2-13-2-16 0z" fill="#23264a"/><path d="M11 41c0-9 6-14 13-14s13 5 13 14z" fill="#1f2b63" stroke="#fff" stroke-width="2"/><path d="M20 33l2 2 2-3 2 3 2-2-1 4h-6z" fill="#ffc531"/></svg>';
  const SVG_SPRUNG = '<svg viewBox="0 0 48 48"><path d="M24 8l12 14h-7v9h-10v-9h-7z" fill="#fff" stroke="#e08a00" stroke-width="2.5" stroke-linejoin="round"/><ellipse cx="24" cy="39" rx="12" ry="3.5" fill="rgba(255,255,255,.75)"/></svg>';
  const SVG_DASH = '<svg viewBox="0 0 48 48"><path d="M27 6L12 27h10l-3 15 17-23H26z" fill="#fff" stroke="#0b7a76" stroke-width="2.5" stroke-linejoin="round"/><path d="M6 18h7M4 25h6M7 32h6" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>';

  function freiDom() {
    if (FR.dom) return FR.dom;
    const el = (tag, id, html) => { const e = document.createElement(tag); e.id = id; e.innerHTML = html || ""; document.body.appendChild(e); return e; };
    const stick = el("div", "stick", '<i class="stick-knauf"></i>');
    const stick2 = el("div", "stick2", '<i class="stick-knauf"></i>');
    const sprung = el("button", "sprung", SVG_SPRUNG); sprung.setAttribute("aria-label", "Springen");
    const dash = el("button", "dash", SVG_DASH); dash.setAttribute("aria-label", "Sprint");
    const aktion = el("button", "aktion", '<span class="a-icon"></span><b></b>');
    const hinweis = el("div", "lauf-hinweis", '<span class="hand">👆</span><span>Zieh links, um zu laufen!</span>');
    const speed = el("div", "speedlines");
    const kombo = el("div", "kombo");
    const rennen = el("div", "rennen-hud", '<b class="r-zeit"></b><span class="r-info"></span>');
    const gross = el("div", "gross-text");
    const stadt = document.createElement("button"); stadt.id = "ic-stadt"; stadt.setAttribute("aria-label", "Stadt-Übersicht"); stadt.innerHTML = SVG_KARTE;
    const sl = document.querySelector("#seite-l"); if (sl) sl.appendChild(stadt);
    [stick, stick2, sprung, dash, aktion, hinweis, kombo, rennen, gross].forEach(e => { e.hidden = true; });
    const knopf = (b, f) => b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); b.classList.add("druck"); f(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(n => { sprung.addEventListener(n, () => sprung.classList.remove("druck")); dash.addEventListener(n, () => dash.classList.remove("druck")); });
    knopf(sprung, () => { if (FR.fremd) { if (FR.fremd.knopf) FR.fremd.knopf("springen"); } else springen(); });
    knopf(dash, () => { if (FR.fremd) { if (FR.fremd.knopf) FR.fremd.knopf("sprint"); } else sprintStoss(); });
    aktion.addEventListener("click", e => { e.stopPropagation(); aktionAusfuehren(); });
    stadt.addEventListener("click", e => { e.stopPropagation(); umschalten(); });
    FR.dom = { stick, knauf: stick.firstChild, stick2, knauf2: stick2.firstChild, sprung, dash, aktion, hinweis, stadt, speed, kombo, rennen, gross };
    return FR.dom;
  }
  // Zwei Sticks: "stick" (links, laufen) und "rstick" (rechts, umsehen)
  const stickEl = art => { const d = freiDom(); return art === "rstick" ? [d.stick2, d.knauf2] : [d.stick, d.knauf]; };
  function stickZeigen(art, x, y) { const [s, k] = stickEl(art); s.classList.add("aktiv"); s.style.left = x + "px"; s.style.top = y + "px"; k.style.transform = ""; }
  function stickRuhe(art) {
    (art ? [art] : ["stick", "rstick"]).forEach(a => { const [s, k] = stickEl(a); s.classList.remove("aktiv"); s.style.left = ""; s.style.top = ""; k.style.transform = ""; });
  }
  function stickSetzen(p) {
    const RMAX = 50;
    let dx = p.x - p.x0, dy = p.y - p.y0, l = Math.hypot(dx, dy);
    if (l > RMAX * 1.25) { const k = (l - RMAX * 1.25) / l; p.x0 += dx * k; p.y0 += dy * k; dx = p.x - p.x0; dy = p.y - p.y0; l = Math.hypot(dx, dy); stickZeigen(p.art, p.x0, p.y0); }   // Stick wandert mit dem Daumen
    const s = Math.min(1, l / RMAX), nx = l ? dx / l : 0, ny = l ? dy / l : 0;
    const ziel = p.art === "rstick" ? FR.rein : FR.ein;
    ziel.x = nx * s; ziel.y = ny * s;
    stickEl(p.art)[1].style.transform = `translate(${nx * Math.min(l, RMAX)}px, ${ny * Math.min(l, RMAX)}px)`;
  }

  const fz = new Map();   // aktive Finger im Lauf-Modus
  function freiEingabe(cv) {
    const nimm = () => freiAktiv() && apiOffen() && !INTRO.aktiv;
    const camFinger = () => [...fz.values()].filter(p => p.art === "cam");
    cv.addEventListener("pointerdown", e => {
      if (!nimm()) return;
      e.stopImmediatePropagation(); e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (er) {}
      const frei = a => ![...fz.values()].some(p => p.art === a);
      const links = e.clientX < W * 0.45;
      const art = links && frei("stick") && e.clientY > H * 0.22 ? "stick" : "cam";   // rechts: einfach wischen zum Umsehen (kein zweiter Stick, kinderleicht)
      const p = { art, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), bewegt: false };
      fz.set(e.pointerId, p);
      if (art === "stick") { stickZeigen(art, e.clientX, e.clientY); FR.ein.x = 0; FR.ein.y = 0; }
      if (art === "rstick") { stickZeigen(art, e.clientX, e.clientY); FR.rein.x = 0; FR.rein.y = 0; }
      const c = camFinger();
      if (c.length === 2) FR.pinch = { d: Math.max(20, Math.hypot(c[0].x - c[1].x, c[0].y - c[1].y)), dist: FR.distSoll };
    }, true);
    cv.addEventListener("pointermove", e => {
      const p = fz.get(e.pointerId); if (!p) return;
      e.stopImmediatePropagation();
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(p.x - p.x0, p.y - p.y0) > 8) p.bewegt = true;
      if (p.art === "stick" || p.art === "rstick") { stickSetzen(p); return; }
      const c = camFinger();
      if (c.length >= 2 && FR.pinch) { const d = Math.max(20, Math.hypot(c[0].x - c[1].x, c[0].y - c[1].y)); FR.distSoll = clamp(FR.pinch.dist * FR.pinch.d / d, DMIN, DMAX); return; }
      FR.yaw -= dx * 0.009; FR.pitch = clamp(FR.pitch + dy * 0.004, 0.12, 1.1); FR.letzteDreh = tJetzt;
    }, true);
    const ende = e => {
      const p = fz.get(e.pointerId); if (!p) return;
      e.stopImmediatePropagation(); fz.delete(e.pointerId);
      if (p.art === "stick") { FR.ein.x = 0; FR.ein.y = 0; stickRuhe("stick"); return; }
      if (p.art === "rstick") { FR.rein.x = 0; FR.rein.y = 0; stickRuhe("rstick"); }
      if (camFinger().length < 2) FR.pinch = null;
      if (!p.bewegt && e.type === "pointerup" && performance.now() - p.t0 < 450 && FR.api && FR.api.tippen) FR.api.tippen(e.clientX, e.clientY);
    };
    cv.addEventListener("pointerup", ende, true); cv.addEventListener("pointercancel", ende, true);
    cv.addEventListener("wheel", e => { if (!freiAktiv()) return; e.stopImmediatePropagation(); e.preventDefault(); FR.distSoll = clamp(FR.distSoll * (e.deltaY < 0 ? 0.9 : 1.1), DMIN, DMAX); }, { capture: true, passive: false });
    addEventListener("keydown", e => {
      const k = (e.key || "").toLowerCase();
      if (k === "shift") { FR.tasten.shift = true; return; }
      if (/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) return;
      if (INTRO.aktiv) { if (k === " " || k === "enter" || k === "escape" || TASTEN[k] !== undefined) { e.preventDefault(); introEnde(); } return; }
      if (TASTEN[k] === undefined && k !== " " && k !== "e" && k !== "q" && k !== "f") return;
      if (!freiAktiv() || !apiOffen()) return;
      e.preventDefault();
      // Leertaste darf keinen gerade fokussierten Knopf mit auslösen
      const fo = document.activeElement; if (fo && fo !== document.body && fo.tagName === "BUTTON") fo.blur();
      if (k === " ") { if (!e.repeat) { if (FR.fremd) { if (FR.fremd.knopf) FR.fremd.knopf("springen"); } else springen(); } }
      else if (k === "e") { if (!e.repeat) { if (FR.fremd) { if (FR.fremd.knopf) FR.fremd.knopf("sprint"); } else sprintStoss(); } }
      else if (k === "f") { if (!e.repeat) aktionAusfuehren(); }
      else FR.tasten[k] = true;
    });
    addEventListener("keyup", e => { const k = (e.key || "").toLowerCase(); if (k === " " && freiAktiv() && apiOffen() && !/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")) e.preventDefault(); if (k === "shift") FR.tasten.shift = false; else delete FR.tasten[k]; });
    addEventListener("blur", () => { FR.tasten = {}; });
  }

  // ---------- Gebäude: Hindernis oder Dach zum Draufspringen ----------
  const RUNTER = new THREE.Vector3(0, -1, 0), strahlPunkt = new THREE.Vector3();
  // Höhe der obersten Fläche eines Gebäudes an (x, z), höchstens bis "bis" (Strahl von oben nach unten)
  function flaecheBei(rec, x, z, bis) {
    FR.ray2.camera = camera;
    strahlPunkt.set(x, bis, z); FR.ray2.set(strahlPunkt, RUNTER); FR.ray2.near = 0; FR.ray2.far = bis + 0.05;
    const hits = FR.ray2.intersectObject(rec.halter, true);
    for (const h of hits) if (h.object.isMesh && h.object.visible !== false && !h.object.isInstancedMesh) return Math.max(0, bis - h.distance);
    return 0;
  }
  function dachH(rec) {   // Höhe der Dachmitte, alle 3 s neu gemessen (Gebäude wachsen, werden ausgebaut)
    if (rec.dachH === undefined || tJetzt - rec.dachT > 3) {
      const id = [...geb.entries()].find(e => e[1] === rec); let h = 0.6;
      if (id) { const [x, y] = id[0].split(",").map(Number); try { h = flaecheBei(rec, x + 0.5, y + 0.5, 12); } catch (e) { h = 0.6; } }
      rec.dachH = h; rec.dachT = tJetzt;
    }
    return rec.dachH;
  }
  // Hindernisse: Gebäude (Feld etwas eingerückt, mit Dachhöhe) und der Mega-Turm (immer zu hoch)
  function hindernisse(ohneFahrzeug) {
    const h = [];
    if (!ohneFahrzeug && FA.lamboF && !(FA.aktiv && FA.aktiv.art === "lambo")) {   // geparkter Lambo (man kann draufspringen)
      const p = FA.lamboF.position, y = FA.lamboF.yaw, ax = Math.abs(Math.sin(y)) * 0.18 + Math.abs(Math.cos(y)) * 0.08, az = Math.abs(Math.cos(y)) * 0.18 + Math.abs(Math.sin(y)) * 0.08;
      h.push([p.x - ax, p.z - az, p.x + ax, p.z + az, 0.095 + gelaende(p.x, p.z)]);
    }
    for (const [id, rec] of geb) { const [x, y] = id.split(",").map(Number); h.push([x + 0.06, y + 0.06, x + 0.94, y + 0.94, dachH(rec)]); }
    if (turmRec) h.push([TURM_F[0] + 0.08, TURM_F[1] + 0.08, TURM_F[0] + 0.92, TURM_F[1] + 0.92, 99]);
    return h;
  }
  function kollision(p, hoehe) {
    const hs = hindernisse(), hh = hoehe === undefined ? FR.h : hoehe;
    for (let it = 0; it < 3; it++) for (const b of hs) {
      if (hh >= b[4] - 0.03) continue;   // drüber: auf dem Dach ist kein Hindernis
      const cx = clamp(p.x, b[0], b[2]), cz = clamp(p.y, b[1], b[3]);
      const dx = p.x - cx, dz = p.y - cz, d2 = dx * dx + dz * dz;
      if (d2 >= L_R * L_R) continue;
      if (d2 > 1e-9) { const d = Math.sqrt(d2), s = (L_R - d) / d; p.x += dx * s; p.y += dz * s; }
      else {   // Mittelpunkt in der Box: zur nächsten Seite hinaus
        const l = p.x - b[0], r = b[2] - p.x, o = p.y - b[1], u = b[3] - p.y, mn = Math.min(l, r, o, u);
        if (mn === l) p.x = b[0] - L_R; else if (mn === r) p.x = b[2] + L_R; else if (mn === o) p.y = b[1] - L_R; else p.y = b[3] + L_R;
      }
    }
    propSchieben(p, L_R, hh);   // Palmen, Bänke, Laternen, Beete, Brunnen ...
    // Inselrand: Leon bleibt auf dem Strand, nie im Wasser
    if (p.x < -RAND || p.x > N + RAND || p.y < -RAND || p.y > N + RAND) FR.amWasser = [clamp(p.x, -RAND - 0.08, N + RAND + 0.08), clamp(p.y, -RAND - 0.08, N + RAND + 0.08)];   // Wasserkante berührt
    p.x = clamp(p.x, -RAND, N + RAND); p.y = clamp(p.y, -RAND, N + RAND);
    // Am Brückenanfang (Brücken bei x = 4,5 nach -z und bei z = 4,5 nach -x): Spiel bekommt Bescheid, damit Mama Yagmur es erklärt
    if ((Math.abs(p.x - 4.5) < 0.8 && p.y < -RAND + 0.3) || (Math.abs(p.y - 4.5) < 0.8 && p.x < -RAND + 0.3)) { const jetzt = performance.now(); if (!(FR.brueckeT > jetzt)) { FR.brueckeT = jetzt + 3000; try { window.dispatchEvent(new CustomEvent("lc-bruecke")); } catch (e) {} } }
    const ex = Math.max(0, -p.x - (RAND - 0.6), p.x - N - (RAND - 0.6)), ez = Math.max(0, -p.y - (RAND - 0.6), p.y - N - (RAND - 0.6));
    if (ex > 0 && ez > 0) { const d = Math.hypot(ex, ez); if (d > 0.6) { const k = (d - 0.6) / d; p.x -= Math.sign(p.x - N / 2) * ex * k; p.y -= Math.sign(p.y - N / 2) * ez * k; } }   // runde Ecken
  }
  // Boden unter Leon: Straße/Sand = 0, auf einem Dach dessen Höhe (nur Flächen unterhalb von "von")
  function bodenUnter(x, z, von) {
    const i = Math.floor(x), j = Math.floor(z), rec = geb.get(i + "," + j), g = gelaende(x, z);   // g: Sand/Dünen
    if (!rec || x < i + 0.04 || x > i + 0.96 || z < j + 0.04 || z > j + 0.96) return g;
    if (von < 0.02) return g;
    try { return Math.max(g, flaecheBei(rec, x, z, von + 0.08)); } catch (e) { return g; }
  }

  // ---------- Springen, Doppelsprung, Sprint-Stoß ----------
  function sfx(n) { if (FR.api && FR.api.sfx) FR.api.sfx(n); }
  function springen() {
    if (!freiAktiv() || FR.fremd || (FR.rennen && FR.rennen.phase === "count")) return;
    if (FR.boden || (FR.luftT < 0.12 && FR.sprungZahl === 0)) {
      FR.vy = SPRUNG_V; FR.boden = false; FR.luftT = 0; FR.sprungZahl = 1; FR.sprungT = 0; staubWolke(8); sfx("tap");
      if (leon.teile) leon.teile.zustand = null;
    } else if (FR.sprungZahl < 2) {   // Doppelsprung mit kleiner Drehung
      FR.vy = DOPPEL_V; FR.sprungZahl = 2; FR.dreh = 0; FR.sprungT = 0; funkenRing(leon.pos.x, FR.h + 0.1, leon.pos.y, ["#ffffff", "#7ff3ff", "#ffd84a"]); sfx("sprung2");
      if (leon.teile) leon.teile.zustand = null;
    }
  }
  function sprintStoss() {
    if (!freiAktiv() || FR.fremd || FR.dashCd > 0 || (FR.rennen && FR.rennen.phase === "count")) return;
    const ix = FR.ein.x, iy = FR.ein.y;
    if (Math.hypot(ix, iy) > 0.2) { const sy = Math.sin(FR.yaw), cy = Math.cos(FR.yaw), wx = cy * ix - sy * -iy, wz = -sy * ix - cy * -iy, l = Math.hypot(wx, wz) || 1; FR.dashDir.set(wx / l, wz / l); }
    else FR.dashDir.set(Math.sin(leon.blick), Math.cos(leon.blick));
    FR.dashT = 0.36; FR.dashCd = 1.0; staubWolke(10); sfx("dash");
    if (fx) { try { fx.fovKick(11, 0.55); } catch (e) { } }
  }
  function staubQuelle() {
    if (!FR.staub) {
      if (window.LC_MODELLE && LC_MODELLE.partikel) { try { FR.staub = LC_MODELLE.partikel({ max: 220 }); scene.add(FR.staub); } catch (e) { FR.staub = null; } }
    }
    return FR.staub;
  }
  function staubWolke(n, y) {
    const s = staubQuelle(); if (!s) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = 0.5 + Math.random() * 0.6;
      const q = FS * 1.6;
      s.emit({ x: leon.pos.x + Math.cos(a) * 0.12 * q, y: (y === undefined ? FR.unten : y) + 0.05 * q, z: leon.pos.y + Math.sin(a) * 0.12 * q, vx: Math.cos(a) * v * q, vy: (0.25 + Math.random() * 0.3) * q, vz: Math.sin(a) * v * q, farbe: i % 2 ? "#fff3d1" : "#ffe1a1", leben: 0.55 + Math.random() * 0.3, groesse: (0.12 + Math.random() * 0.08) * q });
    }
  }
  function funkenRing(x, y, z, farben, n) {
    const s = staubQuelle(); if (!s) return;
    n = n || 12;
    const k = FS * 2;
    for (let q = 0; q < n; q++) { const a = q / n * TAU; s.emit({ x, y, z, vx: Math.cos(a) * 1.1 * k, vy: (0.3 + Math.random() * 0.6) * k, vz: Math.sin(a) * 1.1 * k, farbe: farben[q % farben.length], leben: 0.5, groesse: 0.08 * k, typ: 1 }); }
  }
  function landen(b, vyVorher) {
    if (FR.padFlug) { FR.padFlug = false; vyVorher = Math.min(vyVorher, -7); } else vyVorher /= FS;   // Schwelle wie früher (in alter Größe gerechnet)
    FR.h = b; FR.boden = true; FR.vy = 0; FR.sprungZahl = 0; FR.sprungT = -1; FR.dreh = -1; FR.unten = b;
    if (leon.teile) leon.teile.zustand = null;
    if (vyVorher < -6.5) {
      const st = Math.min(1, 0.35 + (-vyVorher - 6.5) / 5);
      if (fx) { try { fx.shake(0.12 + st * 0.25, 0.45); if (fx.partikel && fx.partikel.landung) fx.partikel.landung(new THREE.Vector3(leon.pos.x, b, leon.pos.y), st); else fx.partikel("staub", new THREE.Vector3(leon.pos.x, b + 0.05, leon.pos.y), { menge: 0.6 }); } catch (e) { } } else FR.shake = st;
      staubWolke(16, b); sfx("plumps");
    }
    else staubWolke(6, b);
  }

  // ---- Bewegung + Kamera (jedes Bild) ----
  function freiSchritt(dt, t, welt) {
    FR.welt = welt;
    if (FR.camNeu) {   // Übergang aus der Übersicht: dort weiterfliegen, wo die Kamera gerade ist
      FR.camPos.copy(camera.position); FR.camZiel.set(blick.x, LEON_H * 0.8, blick.z); FR.camNeu = false; FR.hKam = FR.h;
    }
    // Rechter Stick: umsehen
    const rx = FR.rein.x, ry = FR.rein.y;
    if (Math.abs(rx) > 0.08 || Math.abs(ry) > 0.08) {
      FR.yaw -= Math.sign(rx) * rx * rx * 2.8 * dt; FR.pitch = clamp(FR.pitch + Math.sign(ry) * ry * ry * 1.4 * dt, 0.12, 1.1); FR.letzteDreh = tJetzt;
    }
    if (FA.aktiv) { fahrtSchritt(dt, t, welt); aktionUpdate(dt, t); return; }
    if (FR.fremd) {   // ein Fahrzeug hat die Steuerung: nur noch Kamera
      folgeKamera(dt, 0);
      ziel.set(clamp(leon.pos.x, -0.4, N + 0.4), 0, clamp(leon.pos.y, -0.4, N + 0.4)); blick.copy(ziel);
      return;
    }
    // Eingabe
    let ix = FR.ein.x, iy = FR.ein.y, kx = 0, ky = 0;
    for (const k in FR.tasten) { const v = TASTEN[k]; if (v && FR.tasten[k]) { kx += v[0]; ky += v[1]; } }
    if (kx || ky) { const l = Math.hypot(kx, ky), m0 = FR.tasten.shift ? 0.5 : 1; ix = kx / l * m0; iy = ky / l * m0; }
    if (!apiOffen() || (FR.rennen && FR.rennen.phase === "count")) { ix = 0; iy = 0; }
    let m = Math.hypot(ix, iy);
    if (m < 0.12) { ix = 0; iy = 0; m = 0; } else if (m > 1) { ix /= m; iy /= m; m = 1; }
    const sy = Math.sin(FR.yaw), cy = Math.cos(FR.yaw);
    const wx = cy * ix - sy * -iy, wz = -sy * ix - cy * -iy;   // rechts = (cos, -sin), vorwärts (von der Kamera weg) = (-sin, -cos)
    const tempo = VS * (m === 0 ? 0 : m < 0.7 ? lerp(0.65, 1.55, (m - 0.12) / 0.58) : lerp(1.6, 2.6, (m - 0.7) / 0.3));
    const wl = Math.hypot(wx, wz) || 1;
    let k = 1 - Math.exp(-dt * (m ? 6 : 8));   // weich anlaufen und ausrollen
    FR.dashCd = Math.max(0, FR.dashCd - dt); FR.padT = Math.max(0, FR.padT - dt); FR.padCd = Math.max(0, FR.padCd - dt);
    if (!FR.boden) k *= FR.padT > 0 ? 0.08 : 0.35;   // in der Luft lenkt man nur ein bisschen
    if (FR.dashT > 0) {
      FR.dashT -= dt;
      FR.vel.x += (FR.dashDir.x * DASH_V - FR.vel.x) * (1 - Math.exp(-dt * 20)); FR.vel.y += (FR.dashDir.y * DASH_V - FR.vel.y) * (1 - Math.exp(-dt * 20));
    } else if (m || FR.boden) {
      FR.vel.x += (wx / wl * tempo - FR.vel.x) * k; FR.vel.y += (wz / wl * tempo - FR.vel.y) * k;
    }
    if (!m && FR.boden && FR.dashT <= 0 && FR.vel.lengthSq() < 0.003 * VS * VS) FR.vel.set(0, 0);
    const vorher = tmpV2.set(leon.pos.x, 0, leon.pos.y);
    leon.pos.x += FR.vel.x * dt; leon.pos.y += FR.vel.y * dt;
    kollision(leon.pos, FR.h);
    const schritt = Math.hypot(leon.pos.x - vorher.x, leon.pos.y - vorher.z);
    if (dt > 0 && FR.dashT <= 0 && FR.padT <= 0) FR.vel.set((leon.pos.x - vorher.x) / dt * 0.5 + FR.vel.x * 0.5, (leon.pos.y - vorher.z) / dt * 0.5 + FR.vel.y * 0.5);   // an Wänden entlang gleiten
    if (schritt > 0) { FR.weg += schritt; if (!FR.gelernt && FR.weg > 1.0) { FR.gelernt = true; if (FR.api && FR.api.gelernt) FR.api.gelernt(); } }
    // Höhe: Schwerkraft, Dächer, Landung
    const b = bodenUnter(leon.pos.x, leon.pos.y, FR.h);
    if (FR.boden) {
      if (FR.h - b > 0.03) { FR.boden = false; FR.vy = 0; FR.luftT = 0; }   // über die Dachkante gelaufen
      else { FR.h = b > FR.h ? b : FR.h + (b - FR.h) * Math.min(1, dt * 18); FR.unten = b; }   // bergauf (Düne) sofort mit, nie im Sand
    }
    if (!FR.boden) {
      FR.luftT += dt; if (FR.sprungT >= 0) FR.sprungT += dt;
      const vy0 = FR.vy; FR.vy -= (FR.padFlug ? PAD_G : GRAV) * dt; FR.h += FR.vy * dt; FR.unten = b;
      if (FR.vy <= 0 && FR.h <= b) landen(b, vy0);
      else if (FR.h < -0.5) landen(0, vy0);
    }
    if (FR.dreh >= 0) { FR.dreh += dt; if (FR.dreh > 0.5) FR.dreh = -1; }
    // Kamera dreht sich sanft hinter Leon, wenn er nach vorne läuft
    const sp = FR.vel.length();
    // weich wie eine Kamerafahrt: die Drehgeschwindigkeit selbst wird geglättet (kein Ruckeln beim Nachdrehen)
    let zielV = 0;
    if (sp > 0.3 * VS && iy < 0.3 && tJetzt - FR.letzteDreh > 0.5) {
      const hinten = Math.atan2(-FR.vel.x, -FR.vel.y);
      let d = hinten - FR.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      zielV = clamp(d * (1.4 * Math.max(0, -iy) + 0.15 * Math.abs(ix)) * Math.min(1, sp / VS), -1.5, 1.5);   // vorwärts zügig hinterher, seitwärts nur ganz sanft
    }
    if (tJetzt - FR.letzteDreh <= 0.5) FR.yawV = 0;   // Finger wischt: Kamera gehört dem Finger
    FR.yawV = (FR.yawV || 0) + (zielV - (FR.yawV || 0)) * (1 - Math.exp(-dt * 3));
    FR.yaw += FR.yawV * dt;
    folgeKamera(dt, sp);
    // Übersicht folgt Leon still mit, damit der Wechsel zur Stadt passt
    ziel.set(clamp(leon.pos.x, -0.4, N + 0.4), 0, clamp(leon.pos.y, -0.4, N + 0.4)); blick.copy(ziel);
    laufStaub(dt, sp);
    spurUpdate(dt, schritt, welt);
    padsUpdate(dt, t, welt);
    muenzenUpdate(dt, t, welt);
    dachSterneUpdate(dt, t);
    muschelnUpdate(dt, t);
    rennenUpdate(dt, t, welt);
    aktionUpdate(dt, t);
    effekteDom(dt, sp);
  }
  const kamTmp = new THREE.Vector3(), kamDir = new THREE.Vector3();
  let fovBasis = 60;
  function folgeKamera(dt, sp) {
    FR.distIst += (FR.distSoll - FR.distIst) * (1 - Math.exp(-dt * 6));
    // Ziel ist Leon (oder das Fahrzeug, das gerade gesteuert wird)
    const fo = FR.folgeObj;
    const zx = fo ? fo.position.x : leon.pos.x, zz = fo ? fo.position.z : leon.pos.y, zh = fo ? fo.position.y : FR.h;
    FR.hKam += (zh - FR.hKam) * (1 - Math.exp(-dt * (FR.boden ? 6 : 2.5)));
    // Kino-Kamera: leichter Blick voraus in Laufrichtung (geglättet), weiches Nachziehen, kein Kopfwippen
    const vx = fo ? 0 : FR.vel.x, vz = fo ? 0 : FR.vel.y, vl = Math.hypot(vx, vz), vk = vl > 1e-4 ? Math.min(0.1, vl * 0.22) / vl : 0;
    FR.vorX += (vx * vk - FR.vorX) * (1 - Math.exp(-dt * 2.2)); FR.vorZ += (vz * vk - FR.vorZ) * (1 - Math.exp(-dt * 2.2));
    kamTmp.set(zx + FR.vorX, LEON_H * 0.8 + FR.hKam, zz + FR.vorZ);
    FR.camZiel.lerp(kamTmp, 1 - Math.exp(-dt * 9));
    const cp = Math.cos(FR.pitch);
    kamDir.set(cp * Math.sin(FR.yaw), Math.sin(FR.pitch), cp * Math.cos(FR.yaw));
    let d = FR.distIst;
    const unterRec = FR.h > 0.04 ? geb.get(Math.floor(leon.pos.x) + "," + Math.floor(leon.pos.y)) : null, unterLeon = unterRec ? unterRec.halter : null;
    // nicht in Häuser eintauchen: Kamera rückt vor das Hindernis
    FR.ray.set(FR.camZiel, kamDir); FR.ray.near = 0.01; FR.ray.far = d + 0.08; FR.ray.camera = camera;
    const hits = pickListe.length ? FR.ray.intersectObjects(pickListe, true) : [];
    let eng = false;
    for (const h of hits) {
      if (h.object.visible === false) continue;
      // Häuser werden durchsichtig: dort rückt die Kamera nur bis auf 1,8 heran, Turm und Gerüst bleiben fest (voll heranrücken)
      let o = h.object; while (o && pickListe.indexOf(o) < 0) o = o.parent;
      if (o && o === unterLeon) continue;   // das Haus, auf dessen Dach Leon steht, versperrt nichts
      const haus = !!o && !(turmRec && o === turmRec.halter);
      d = Math.max(haus ? Math.min(d, 0.45) : 0.12, h.distance - 0.06); eng = true; break;
    }
    // zusätzlich: Häuser auf der Sichtlinie (bis zur Wunsch-Entfernung) halbdurchsichtig
    blendeUpdate(dt, hits.filter(h => h.object.visible !== false && h.distance < FR.distIst + 0.05), unterLeon);
    kamTmp.copy(FR.camZiel).addScaledVector(kamDir, d);
    if (kamTmp.y < 0.04) kamTmp.y = 0.04;
    const kk = eng && FR.camPos.distanceTo(FR.camZiel) > d ? 1 - Math.exp(-dt * 25) : 1 - Math.exp(-dt * 6);
    FR.camPos.lerp(kamTmp, kk);
    camera.position.copy(FR.camPos);
    // Wackeln nur bei harter Landung (kein Kopfwippen beim Rennen: ruhige Kino-Kamera)
    if (FR.shake > 0.01) { FR.shake *= Math.exp(-dt * 7); const s = FR.shake * 0.09 * FS * 1.6; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s; }
    camera.lookAt(FR.camZiel.x, FR.camZiel.y + 0.02, FR.camZiel.z);
    // sanftes Nachschwingen: Kamera neigt sich leicht in die Kurve
    const lat = FR.vel.x * Math.cos(FR.yaw) - FR.vel.y * Math.sin(FR.yaw);
    FR.roll += (clamp(-lat / VS * 0.016, -0.045, 0.045) - FR.roll) * Math.min(1, dt * 3);
    camera.rotateZ(FR.roll);
    // Blickwinkel wird beim Rennen und beim Sprint-Stoß weiter
    const fovSoll = FR.dashT > 0 && !fx ? 15 : sp > 1.75 * VS ? clamp((sp / VS - 1.75) / 1.25, 0, 1) * 6 : 0;
    FR.fovIst += (fovSoll - FR.fovIst) * Math.min(1, dt * (fovSoll > FR.fovIst ? 5 : 3));   // weich auf- und abblenden
    fovSetzen(FR.fovIst);
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }
  function fovSetzen(plus) {
    const f = fovBasis + plus;
    if (Math.abs(camera.fov - f) > 0.02) { camera.fov = f; camera.updateProjectionMatrix(); }
  }
  function laufStaub(dt, sp) {
    // effekte3d: Staub-Puff am Fuß etwa alle 0,28 s, Spritzer an der Wasserkante, Tempo-Linien beim Sprinten
    if (fx) {
      FR.fxStaubT = (FR.fxStaubT || 0) - dt; FR.platschT = (FR.platschT || 0) - dt;
      if (false && FR.boden && sp > 0.5 * VS && FR.fxStaubT <= 0) { // Lauf-Staub aus (Wunsch: kein Sand hinter Leon)
        FR.fxStaubT = 0.28;
        fxP("staub", new THREE.Vector3(leon.pos.x - FR.vel.x / sp * 0.02, FR.unten, leon.pos.y - FR.vel.y / sp * 0.02), { staerke: clamp(sp / (2.5 * VS), 0, 1), richtung: { x: FR.vel.x / sp * 0.3, z: FR.vel.y / sp * 0.3 } });
      }
      if (FR.amWasser && sp > 0.3 * VS && FR.platschT <= 0 && FR.h < 0.05) { FR.platschT = 0.45; fxP("platsch", new THREE.Vector3(FR.amWasser[0], 0.01, FR.amWasser[1]), { staerke: clamp(sp / (2.5 * VS), 0.3, 1) }); }
      FR.amWasser = null;
      try { fx.tempo && fx.tempo(FR.boden && (sp > 1.75 * VS || FR.dashT > 0) ? 1 : 0); } catch (e) { }
    }
    return; // Lauf-Staubspur aus (Wunsch: kein Sand hinter Leon beim Rennen)
    FR.staubT -= dt;
    if (!FR.boden || sp < 1.7 * VS || FR.staubT > 0) return;
    FR.staubT = FR.dashT > 0 ? 0.03 : 0.08;
    const s = staubQuelle(); if (!s) return;
    const nx = FR.vel.x / sp, nz = FR.vel.y / sp;
    for (let i = 0; i < (FR.dashT > 0 ? 3 : 1); i++) s.emit({ x: leon.pos.x - nx * 0.02 + (Math.random() - 0.5) * 0.015, y: FR.unten + 0.008, z: leon.pos.y - nz * 0.02 + (Math.random() - 0.5) * 0.015, vx: -nx * 0.07 + (Math.random() - 0.5) * 0.05, vy: 0.035 + Math.random() * 0.04, vz: -nz * 0.07 + (Math.random() - 0.5) * 0.05, farbe: Math.random() < 0.5 ? "#fff3d1" : "#ffe1a1", leben: 0.45 + Math.random() * 0.2, groesse: 0.016 + Math.random() * 0.012 });
  }
  function effekteDom(dt, sp) {
    const d = freiDom();
    const an = FR.dashT > 0 || sp > 3.2 * VS;
    if (d.speed.classList.contains("an") !== an) d.speed.classList.toggle("an", an);
    d.dash.classList.toggle("laedt", FR.dashCd > 0);
  }

  // ---- Fußstapfen im Sand (verblassen langsam) ----
  const SPUR_MAX = 44;
  function spurUpdate(dt, schritt, welt) {
    if (!FR.spur) {
      const tx = tex(leinwand(64, 96, g => {
        g.fillStyle = "#fff"; g.beginPath(); g.ellipse(32, 58, 17, 30, 0, 0, TAU); g.fill();
        [[18, 20], [27, 14], [37, 14], [46, 20]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); });
      }));
      const mat = new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const im = new THREE.InstancedMesh(G.ebene, mat, SPUR_MAX);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.frustumCulled = false; im.renderOrder = 1;
      scene.add(im);
      FR.spur = { im, liste: [], m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), s: new THREE.Vector3(), p: new THREE.Vector3(), farbe: new THREE.Color() };
      im.setColorAt(0, FR.spur.farbe.set(lin("#e9a93c")));
    }
    const S = FR.spur;
    if (FR.boden && FR.h < gelaende(leon.pos.x, leon.pos.y) + 0.005 && schritt > 0) {
      const i = Math.floor(leon.pos.x), j = Math.floor(leon.pos.y);
      const sand = !(welt && welt.strasse && i >= 0 && j >= 0 && i < N && j < N && welt.strasse(i, j));
      FR.spurWeg += schritt;
      if (sand && FR.spurWeg > 0.055) {
        FR.spurWeg = 0; FR.spurSeite = -FR.spurSeite;
        const a = Math.atan2(FR.vel.x, FR.vel.y), ox = Math.cos(a) * 0.009 * FR.spurSeite, oz = -Math.sin(a) * 0.009 * FR.spurSeite;
        if (S.liste.length >= SPUR_MAX) S.liste.shift();
        S.liste.push({ x: leon.pos.x + ox, z: leon.pos.y + oz, y: FR.unten, a, t: 0 });
      }
    }
    let n = 0;
    for (let q = S.liste.length - 1; q >= 0; q--) { S.liste[q].t += dt; if (S.liste[q].t > 6) S.liste.splice(q, 1); }
    for (const f of S.liste) {
      const k = f.t / 6, sk = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      S.e.set(-PI / 2, f.a + PI, 0, "YXZ"); S.q.setFromEuler(S.e);
      S.p.set(f.x, 0.006 + (f.y || 0), f.z); S.s.set(0.014 * sk, 0.022 * sk, 1);
      S.m.compose(S.p, S.q, S.s); S.im.setMatrixAt(n, S.m);
      S.farbe.set(lin("#e9a93c")).lerp(lin("#fff0c8"), k); S.im.setColorAt(n, S.farbe);
      n++;
    }
    S.im.count = n; S.im.instanceMatrix.needsUpdate = true; if (S.im.instanceColor) S.im.instanceColor.needsUpdate = true;
  }

  // ---- Sprungpilze: an 3–4 Stellen neben Häusern, katapultieren Leon aufs Dach ----
  let padM = null;
  function padModell() {
    if (!padM) padM = { fuss: std({ color: lin("#16b5b0"), roughness: 0.5 }), hut: std({ color: lin("#ff5d8f"), roughness: 0.4, emissive: lin("#ff2d6f"), emissiveIntensity: 0.15 }), punkt: std({ color: lin("#ffffff"), roughness: 0.5 }),
      pfeil: new THREE.MeshBasicMaterial({ color: lin("#ffc531"), transparent: true, opacity: 0.9, depthWrite: false }) };
    const g = new THREE.Group();
    const fuss = new THREE.Mesh(zylG(16), padM.fuss); fuss.scale.set(0.2, 0.08, 0.2); fuss.position.y = 0.04; g.add(fuss);
    const kopf = new THREE.Group(); kopf.position.y = 0.08; g.add(kopf);
    const hut = new THREE.Mesh(G.halb, padM.hut); hut.scale.set(0.25, 0.13, 0.25); kopf.add(hut);
    const punktM = padM.punkt;
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, p = new THREE.Mesh(G.kugelK, punktM); p.scale.set(0.035, 0.018, 0.035); p.position.set(Math.cos(a) * 0.15, 0.085, Math.sin(a) * 0.15); kopf.add(p); }
    const p0 = new THREE.Mesh(G.kugelK, punktM); p0.scale.set(0.04, 0.02, 0.04); p0.position.y = 0.13; kopf.add(p0);
    const pfeil = new THREE.Mesh(kegelG(3), padM.pfeil); pfeil.scale.set(0.09, 0.16, 0.02); pfeil.rotation.x = PI / 2; pfeil.position.set(0, 0.015, 0.34); g.add(pfeil);
    const glow = new THREE.Mesh(G.ebene, new THREE.MeshBasicMaterial({ map: T.leucht, color: lin("#ff9ec4"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.rotation.x = -PI / 2; glow.position.y = 0.02; glow.scale.setScalar(0.9); g.add(glow);
    g.userData = { kopf, glow, pfeil };   // (glow hat eigenes Material, weil die Helligkeit pro Pilz pulsiert)
    return g;
  }
  function padsUpdate(dt, t, welt) {
    FR.padT2 -= dt;
    if (FR.padT2 <= 0) {
      FR.padT2 = 2;
      const sig = [...geb.keys()].sort().join(";") + "|" + (FR.hinweisFeld || "");
      if (sig !== FR.padSig) { FR.padSig = sig; padsPlanen(welt); }
    }
    for (const p of FR.pads) {
      const u = p.obj.userData;
      p.squash = Math.max(0, p.squash - dt * 3);
      const w = p.squash > 0 ? Math.sin(p.squash * PI * 3) * p.squash : 0;
      u.kopf.scale.set(1 + w * 0.3, 1 - w * 0.5 + 0.04 * Math.sin(t * 4 + p.x), 1 + w * 0.3);
      u.glow.material.opacity = 0.5 + 0.3 * Math.sin(t * 3 + p.z);
      u.pfeil.position.z = 0.34 + 0.04 * Math.sin(t * 5);
      // auslösen: Leon steht drauf (oder landet drauf)
      if (FR.padCd <= 0 && FR.h < 0.05 && FR.vy <= 0.1 && !FR.fremd && Math.hypot(leon.pos.x - p.x, leon.pos.y - p.z) < 0.12) {
        FR.vy = PAD_V; FR.padFlug = true; FR.boden = false; FR.luftT = 0.2; FR.sprungZahl = 1; FR.sprungT = 0; FR.padT = 0.55; FR.padCd = 0.8; FR.dashT = 0;
        FR.vel.set(p.dx * 1.0, p.dz * 1.0); leon.blick = Math.atan2(p.dx, p.dz); p.squash = 1;
        if (leon.teile) leon.teile.zustand = null;
        funkenRing(p.x, 0.04, p.z, ["#ff9ec4", "#ffffff", "#ffd84a"], 16); sfx("boing");
      }
    }
  }
  function padsPlanen(welt) {
    FR.pads.forEach(p => { scene.remove(p.obj); p.obj.userData.glow.material.dispose(); }); FR.pads = [];
    if (!welt) return;
    const kand = [];
    const ML = (window.LC_MONSTER && LC_MONSTER.debug && LC_MONSTER.debug.liste) || [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const k = i + "," + j;
      if (geb.has(k) || (i === TURM_F[0] && j === TURM_F[1]) || welt.strasse(i, j) || k === FR.hinweisFeld) continue;
      if (welt.gesperrt && welt.gesperrt(i, j)) continue;
      if (ML.some(m => m && m.x === i && m.y === j)) continue;
      let best = null;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const rec = geb.get((i + di) + "," + (j + dj)); if (!rec) continue;
        const h = dachH(rec); if (h < 0.3 || h > 2.0) continue;
        if (!best || h > best.h) best = { h, di, dj };
      }
      if (best) kand.push({ i, j, ...best });
    }
    kand.sort((a, b) => b.h - a.h);
    for (const c of kand) {
      if (FR.pads.length >= 4) break;
      if (FR.pads.some(p => Math.abs(p.i - c.i) + Math.abs(p.j - c.j) < 3)) continue;
      const obj = padModell(), x = c.i + 0.5 + c.di * 0.12, z = c.j + 0.5 + c.dj * 0.12;
      obj.position.set(x, 0, z); obj.rotation.y = Math.atan2(c.di, c.dj); obj.scale.setScalar(0.4); scene.add(obj);   // Pilz ca. 2,5 m breit
      FR.pads.push({ i: c.i, j: c.j, x, z, dx: c.di, dz: c.dj, obj, squash: 0 });
    }
  }

  // ---- Leon-Animation im Lauf-Modus ----
  function freiLeon(dt, t) {
    const L = leon.teile; if (!L) return;
    if (FA.aktiv) { leon.obj.visible = false; leon.obj.position.set(leon.pos.x, 0, leon.pos.y); if (FR.staub) FR.staub.update(dt); return; }
    const sp = FR.vel.length();
    if (sp > 0.08 * VS && FR.padT <= 0) { const soll = Math.atan2(FR.vel.x, FR.vel.y); let dd = soll - leon.blick; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); leon.blick += dd * Math.min(1, dt * 8); }   // sanft umdrehen
    const fig = L.fremdObj || L.fig;
    fig.rotation.y = leon.blick + (FR.dreh >= 0 ? glatt(clamp(FR.dreh / 0.45, 0, 1)) * TAU : 0);
    const luft = !FR.boden;
    let y = 0;
    if (L.fremd) {
      const zust = luft ? "springen" : FR.dashT > 0 || sp > 1.75 * VS ? "rennen" : sp > 0.1 * VS ? "laufen" : leon.winken > 0 ? "winken" : "stehen";
      if (!(sp > 0.1 * VS) && leon.winken > 0) leon.winken -= dt;
      try {
        if (L.zustand !== zust && typeof L.fremd.spiele === "function") { L.fremd.spiele(zust, { neu: zust === "springen" }); L.zustand = zust; }
        const a = L.fremd.anim, gs = L.fremd.geschwindigkeit, sk = ((L.fremdObj && L.fremdObj.scale.x) || 1) * FS;
        if (a) a.tempo = zust === "springen" ? 1.4 : zust === "laufen" && gs && gs.laufen ? clamp(sp / (gs.laufen * sk), 0.6, 1.9) : zust === "rennen" && gs && gs.rennen ? clamp(sp / (gs.rennen * sk), 0.7, 1.9) : 1;
        if (typeof L.fremd.update === "function") L.fremd.update(dt);
      } catch (e) {}
    } else {
      const ph = t * (sp > 1.75 * VS ? 14 : 9), lauf = sp > 0.1 * VS && !luft;
      L.beine[0].rotation.x = lauf ? Math.sin(ph) * 0.7 : L.beine[0].rotation.x * 0.8; L.beine[1].rotation.x = lauf ? -Math.sin(ph) * 0.7 : L.beine[1].rotation.x * 0.8;
      L.arme[0].rotation.x = lauf ? -Math.sin(ph) * 0.6 : luft ? -2.4 : L.arme[0].rotation.x * 0.8; L.arme[1].rotation.x = lauf ? Math.sin(ph) * 0.6 : luft ? -2.4 : L.arme[1].rotation.x * 0.8;
      L.fig.position.y = lauf ? Math.abs(Math.sin(ph)) * 0.025 : 0;
    }
    y = FR.h;
    leon.obj.visible = !(FR.fremd && FR.fremd.leonWeg);
    leon.obj.position.set(leon.pos.x, y, leon.pos.y);
    // Leuchtring bleibt am Boden (auch auf dem Dach)
    const ring = L.puls.parent; if (ring) ring.position.y = -(y - FR.unten) / FS;
    L.puls.scale.setScalar(1 + ((t * 0.8) % 1) * 0.8); L.puls.material.opacity = 0.6 * (1 - ((t * 0.8) % 1));
    L.glow.material.opacity = 0.6 + 0.3 * (0.5 + 0.5 * Math.sin(t * 3));
    if (FR.staub) FR.staub.update(dt);
  }

  // ---- Münzen und Goldsterne: einzeln und als Münz-Spuren, drehen sich, glitzern, fliegen mit Magnet zu Leon ----
  let muenzGeo = null, sternGeo = null, muenzMat = null;
  function muenzenUpdate(dt, t, welt) {
    if (!muenzGeo) {
      muenzGeo = zylG(20); muenzMat = std({ color: lin("#ffc531"), metalness: 0.75, roughness: 0.28, emissive: lin("#ffb020"), emissiveIntensity: 0.35, envMapIntensity: 1.4 });
      const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.45 : 1, a = PI / 2 + i * PI / 5; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      sternGeo = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 1 }); sternGeo.center();
    }
    if (!FR.start) { FR.start = true; muenzReihe(welt); for (let i = 0; i < 4; i++) muenzeNeu(welt, i === 3); FR.spawnT = 16; }
    FR.spawnT -= dt;
    if (FR.spawnT <= 0) { FR.spawnT = 16; if (FR.items.length < 13) { if (Math.random() < 0.5) muenzReihe(welt); else muenzeNeu(welt, Math.random() < 0.3); } }
    const lx = leon.pos.x, lz = leon.pos.y, ly = FR.h + LEON_H * 0.5;
    for (let i = FR.items.length - 1; i >= 0; i--) {
      const it = FR.items[i], o = it.obj;
      const dx = lx - it.x, dz = lz - it.z, dy = ly - it.y, d = Math.hypot(dx, dz);
      if (!it.zieht && d < 0.35 && Math.abs(dy) < 0.3 && !FR.fremd) it.zieht = true;   // Magnet
      if (it.zieht) { const k = Math.min(1, dt * (6 + it.zt * 14)); it.zt += dt; it.x += dx * k; it.z += dz * k; it.y += dy * k; }
      o.rotation.y = t * (it.zieht ? 9 : 2.6) + i;
      o.position.set(it.x, it.y + (it.zieht ? 0 : Math.sin(t * 3 + i) * 0.012), it.z);
      it.neu = Math.min(1, it.neu + dt * 2.5); o.scale.setScalar(glatt(Math.max(0, it.neu)) * (it.zieht ? Math.max(0.5, 1 - it.zt) : 1));
      it.fT = (it.fT === undefined ? Math.random() * 0.4 : it.fT) - dt;
      if (it.fT <= 0 && fx) { it.fT = 0.4; if (o.visible !== false) fxP("funkeln", o.position); }
      if (!fx && Math.random() < dt * 1.2 && FR.staub) FR.staub.emit({ x: it.x + (Math.random() - 0.5) * 0.05, y: it.y + 0.03, z: it.z + (Math.random() - 0.5) * 0.05, vx: 0, vy: 0.08, vz: 0, farbe: "#ffffff", leben: 0.5, groesse: 0.025, typ: 1 });
      if (Math.hypot(dx, dz) < 0.07 && Math.abs(dy) < 0.12) { FR.items.splice(i, 1); scene.remove(o); einsammeln(it.stern ? "stern" : "muenze", it.x, it.y, it.z); }
    }
  }
  function einsammeln(art, x, y, z) {
    const [sx, sy] = iso(x, z, y + 0.1);
    FR.kombo = tJetzt - FR.komboT < 1.6 ? FR.kombo + 1 : 1; FR.komboT = tJetzt;
    if (fx) { try { fx.partikel("muenze", new THREE.Vector3(x, y, z)); } catch (e) { } }
    else funkenRing(x, y, z, art === "stern" ? ["#fff4a8", "#ffd84a", "#ffffff"] : ["#ffd84a", "#ffffff"], 10);
    if (FR.kombo >= 2) komboZeigen(FR.kombo);
    if (FR.api && FR.api.sammeln) FR.api.sammeln(art, sx, sy, FR.kombo);
  }
  function komboZeigen(n) {
    const d = freiDom().kombo;
    d.textContent = "x" + n + "!"; d.hidden = false;
    d.classList.remove("pop"); void d.offsetWidth; d.classList.add("pop");
    clearTimeout(komboZeigen.tm); komboZeigen.tm = setTimeout(() => { d.hidden = true; }, 1100);
  }
  function itemNeu(x, z, y, stern, extra) {
    const o = new THREE.Mesh(stern ? sternGeo : muenzGeo, muenzMat), g = new THREE.Group();
    // Münzen/Sterne: etwa 0,5 m groß (gut sichtbar neben dem 1,40-m-Leon)
    if (stern) o.scale.setScalar(0.04); else { o.scale.set(0.035, 0.01, 0.035); o.rotation.x = PI / 2; }
    g.add(o); g.position.set(x, y, z); scene.add(g);
    const it = Object.assign({ obj: g, x, z, y, stern, neu: 0, zieht: false, zt: 0 }, extra || {});
    FR.items.push(it); return it;
  }
  function muenzeNeu(welt, stern) {
    const kand = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (welt.strasse(i, j)) kand.push([i + 0.25 + Math.random() * 0.5, j + 0.25 + Math.random() * 0.5]);
    for (let q = 0; q < 16; q++) kand.push(promenadePunkt(Math.random(), 0.2));
    for (let versuch = 0; versuch < 20 && kand.length; versuch++) {
      const [x, z] = kand[Math.floor(Math.random() * kand.length)];
      if (Math.hypot(x - leon.pos.x, z - leon.pos.y) < 1.5) continue;
      if (FR.items.some(it => Math.hypot(it.x - x, it.z - z) < 1.2)) continue;
      itemNeu(x, z, 0.065, stern); return;
    }
  }
  // Münz-Spur: 5 Münzen hintereinander auf einer Straße (für Kombos)
  function muenzReihe(welt) {
    const kand = [];
    for (let i = 0; i < N - 2; i++) for (let j = 0; j < N; j++) if (welt.strasse(i, j) && welt.strasse(i + 1, j) && welt.strasse(i + 2, j)) kand.push([i + 0.3, j + 0.5, 1, 0]);
    for (let i = 0; i < N; i++) for (let j = 0; j < N - 2; j++) if (welt.strasse(i, j) && welt.strasse(i, j + 1) && welt.strasse(i, j + 2)) kand.push([i + 0.5, j + 0.3, 0, 1]);
    for (let versuch = 0; versuch < 12 && kand.length; versuch++) {
      const [x0, z0, ux, uz] = kand[Math.floor(Math.random() * kand.length)];
      const pts = [0, 1, 2, 3, 4].map(q => [x0 + ux * q * 0.5, z0 + uz * q * 0.5]);
      if (pts.some(([x, z]) => Math.hypot(x - leon.pos.x, z - leon.pos.y) < 1.2 || FR.items.some(it => Math.hypot(it.x - x, it.z - z) < 0.4))) continue;
      pts.forEach(([x, z], q) => { const it = itemNeu(x, z, 0.065, false); it.neu = -q * 0.12; });
      return;
    }
  }
  // Goldene Sterne auf den Dächern (Parkour-Spaß): höchstens 5, nach dem Einsammeln kommt nach 90 s ein neuer
  function dachSterneUpdate(dt, t) {
    if (!sternGeo) return;
    FR.dachT -= dt;
    if (FR.dachT <= 0) {
      FR.dachT = 1.5;
      for (const [id, s] of FR.dach) if (!geb.has(id) && s.obj) { scene.remove(s.obj); FR.dach.delete(id); }
      let n = [...FR.dach.values()].filter(s => s.obj).length;
      for (const [id, rec] of geb) {
        const s = FR.dach.get(id);
        if (s && s.obj) { const h = dachH(rec); s.y = h + 0.08; continue; }
        if (s && s.wieder > t) continue;
        if (n >= 5) break;
        const h = dachH(rec); if (h < 0.3) continue;
        const [x, y] = id.split(",").map(Number);
        const o = new THREE.Mesh(sternGeo, muenzMat), g = new THREE.Group(); o.scale.setScalar(0.055); g.add(o); g.position.set(x + 0.5, h + 0.08, y + 0.5); scene.add(g);
        FR.dach.set(id, { obj: g, x: x + 0.5, z: y + 0.5, y: h + 0.08, wieder: 0 }); n++;
      }
    }
    for (const [id, s] of FR.dach) {
      if (!s.obj) continue;
      s.obj.rotation.y = t * 2 + s.x; s.obj.position.y = s.y + Math.sin(t * 2.5 + s.z) * 0.015;
      if (Math.random() < dt * 2 && FR.staub) FR.staub.emit({ x: s.x + (Math.random() - 0.5) * 0.1, y: s.y + 0.03, z: s.z + (Math.random() - 0.5) * 0.1, vx: 0, vy: 0.1, vz: 0, farbe: "#fff4a8", leben: 0.6, groesse: 0.03, typ: 1 });
      if (!FR.fremd && Math.hypot(leon.pos.x - s.x, leon.pos.y - s.z) < 0.14 && Math.abs(FR.h + LEON_H * 0.5 - s.y) < 0.12) {
        scene.remove(s.obj); s.obj = null; s.wieder = t + 90;
        einsammeln("stern", s.x, s.y, s.z);
      }
    }
  }

  // ---- Goldene Muscheln: jeden Tag ein paar versteckte Muscheln (Plätze kommen aus spiel.js: FR.api.muscheln()) ----
  const MU = { key: "", liste: [], t: 0, geo: null, mat: null };
  function muschelGeo() {
    const s = new THREE.Shape(); s.moveTo(0, -0.55);
    for (let i = 0; i <= 8; i++) { const a = PI * 0.92 - i * PI * 0.84 / 8, r = 1; s.quadraticCurveTo(Math.cos(a + 0.09) * r * 1.12, Math.sin(a + 0.09) * r * 1.12 - 0.1, Math.cos(a) * r, Math.sin(a) * r - 0.1); }
    s.lineTo(0, -0.55);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.08, bevelSegments: 2 }); g.center(); return g;
  }
  function muschelnUpdate(dt, t) {
    MU.t -= dt;
    if (MU.t <= 0) {
      MU.t = 1;
      let neu = null; try { neu = FR.api && FR.api.muscheln ? FR.api.muscheln() : null; } catch (e) { neu = null; }
      const key = neu ? neu.key + "|" + neu.liste.map(m => m.id).join(",") : "";
      if (key !== MU.key) {
        MU.key = key; MU.liste.forEach(m => scene.remove(m.obj)); MU.liste = [];
        if (neu && neu.liste.length) {
          if (!MU.geo) { MU.geo = muschelGeo(); MU.mat = std({ color: lin("#ffd86b"), metalness: 0.7, roughness: 0.25, emissive: lin("#ffb84a"), emissiveIntensity: 0.45, envMapIntensity: 1.4 }); }
          neu.liste.forEach(m => {
            const [x, z] = m.art === "promenade" ? promenadePunkt(m.u, m.off || 0.25) : [m.i + 0.5, m.j + 0.5];
            const o = new THREE.Mesh(MU.geo, MU.mat), g = new THREE.Group(); o.scale.setScalar(0.045); g.add(o); g.position.set(x, 0.09, z); scene.add(g);
            MU.liste.push({ id: m.id, obj: g, x, z, y: 0.09 });
          });
        }
      }
      // steht dort inzwischen ein Gebäude: die Muschel liegt auf dem Dach
      MU.liste.forEach(m => { const rec = geb.get(Math.floor(m.x) + "," + Math.floor(m.z)); m.y = rec ? dachH(rec) + 0.09 : 0.09; });
    }
    for (let i = MU.liste.length - 1; i >= 0; i--) {
      const m = MU.liste[i];
      m.obj.position.set(m.x, m.y + Math.sin(t * 2.2 + m.x) * 0.02, m.z); m.obj.rotation.y = t * 1.6 + m.z;
      if (Math.random() < dt * 3 && FR.staub) FR.staub.emit({ x: m.x + (Math.random() - 0.5) * 0.12, y: m.y + 0.04, z: m.z + (Math.random() - 0.5) * 0.12, vx: 0, vy: 0.12, vz: 0, farbe: "#fff4a8", leben: 0.7, groesse: 0.035, typ: 1 });
      if (!FR.fremd && Math.hypot(leon.pos.x - m.x, leon.pos.y - m.z) < 0.2 && Math.abs(FR.h + LEON_H * 0.5 - m.y) < 0.3) {
        scene.remove(m.obj); MU.liste.splice(i, 1);
        const [sx, sy] = iso(m.x, m.z, m.y + 0.1);
        if (fx) { try { fx.partikel("muenze", new THREE.Vector3(m.x, m.y, m.z)); } catch (e) { } } else funkenRing(m.x, m.y, m.z, ["#fff4a8", "#ffd84a", "#ff9ec4", "#ffffff"], 14);
        if (FR.api && FR.api.sammeln) FR.api.sammeln("muschel", sx, sy, 0, m.id);
      }
    }
  }

  // ---- Münz-Rennen: Ringe durch die Stadt in 60 s, Start an der Fahne ----
  function flaggeModell() {
    const g = new THREE.Group();
    const stange = new THREE.Mesh(zylG(10), std({ color: lin("#ffffff"), roughness: 0.4 })); stange.scale.set(0.025, 1.1, 0.025); stange.position.y = 0.55; g.add(stange);
    const knauf = new THREE.Mesh(G.kugel, std({ color: lin("#ffc531"), metalness: 0.6, roughness: 0.3 })); knauf.scale.setScalar(0.05); knauf.position.y = 1.12; g.add(knauf);
    const tx = tex(leinwand(128, 96, g2 => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { g2.fillStyle = (x + y) % 2 ? "#16b5b0" : "#ffffff"; g2.fillRect(x * 21.3, y * 24, 21.4, 24); }
      g2.fillStyle = "#ffc531"; g2.font = "bold 44px sans-serif"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.strokeStyle = "#fff"; g2.lineWidth = 6; g2.strokeText("★", 64, 50); g2.fillText("★", 64, 50);
    }));
    const tuch = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36, 8, 1), new THREE.MeshStandardMaterial({ map: tx, side: THREE.DoubleSide, roughness: 0.6 }));
    tuch.position.set(0.27, 0.9, 0); g.add(tuch);
    const glow = new THREE.Mesh(G.ebene, new THREE.MeshBasicMaterial({ map: T.leucht, color: lin("#7ff3ff"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.rotation.x = -PI / 2; glow.position.y = 0.02; glow.scale.setScalar(1.1); g.add(glow);
    g.userData = { tuch, glow, basis: tuch.geometry.attributes.position.array.slice() };
    return g;
  }
  let ringM = null, ringGeo = null;
  function ringModell(hoch) {
    if (!ringM) { ringGeo = new THREE.TorusGeometry(0.3, 0.045, 8, 28); ringM = [std({ color: lin("#ffc531"), metalness: 0.55, roughness: 0.3, emissive: lin("#ffb020"), emissiveIntensity: 0.4 }), std({ color: lin("#ff6fb5"), metalness: 0.55, roughness: 0.3, emissive: lin("#ff2d8f"), emissiveIntensity: 0.4 })]; }
    const g = new THREE.Group();
    const r = new THREE.Mesh(ringGeo, ringM[hoch ? 1 : 0]);
    g.add(r);
    const glow = new THREE.Mesh(G.ebene, new THREE.MeshBasicMaterial({ map: T.leucht, color: lin("#fff4a8"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); glow.scale.setScalar(0.9); g.add(glow);
    g.userData = { r, glow };
    return g;
  }
  function rennRoute(welt) {
    const zellen = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (welt.strasse(i, j)) zellen.push([i + 0.5, j + 0.5]);
    const [fx, fz] = FLAGGE_P();
    const route = []; let p = [fx, fz - 1.4], richt = null;
    const rest = zellen.slice();
    while (rest.length && route.length < 24) {
      let bi = -1, bd = 1e9;
      rest.forEach((c, i) => { let d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (richt) { const vx = c[0] - p[0], vz = c[1] - p[1], l = Math.hypot(vx, vz) || 1; d -= 0.4 * (vx * richt[0] + vz * richt[1]) / l; } if (d < bd) { bd = d; bi = i; } });
      const c = rest.splice(bi, 1)[0];
      if (route.length && Math.hypot(c[0] - p[0], c[1] - p[1]) > 3) continue;
      richt = [c[0] - p[0], c[1] - p[1]]; const l = Math.hypot(richt[0], richt[1]) || 1; richt = [richt[0] / l, richt[1] / l];
      route.push(c); p = c;
    }
    let ringe = route.filter((c, i) => i % 2 === 1).slice(0, 10);
    // zu wenige Straßen: über die Promenade ergänzen
    for (let q = 0; ringe.length < 8; q++) ringe.push(promenadePunkt(0.08 * q + 0.03, 0.3));
    return ringe.map((c, i) => ({ x: c[0], z: c[1], y: i % 3 === 2 ? 0.14 : 0.075, hoch: i % 3 === 2 }));
  }
  function rennenUpdate(dt, t, welt) {
    // Startfahne
    if (!FR.flagge) { FR.flagge = flaggeModell(); const [fx, fz] = FLAGGE_P(); FR.flagge.position.set(fx, 0, fz); FR.flagge.rotation.y = -0.4; FR.flagge.scale.setScalar(0.3); scene.add(FR.flagge); }
    const fu = FR.flagge.userData, pa = fu.tuch.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) { const bx = fu.basis[i * 3]; pa.array[i * 3 + 2] = Math.sin(t * 6 - bx * 9) * 0.05 * (bx + 0.25) * 2; }
    pa.needsUpdate = true; fu.glow.material.opacity = 0.5 + 0.3 * Math.sin(t * 3);
    const R0 = FR.rennen; if (!R0) return;
    const d = freiDom();
    if (!apiOffen()) return;   // Menü offen: Rennen pausiert
    if (R0.phase === "count") {
      const vor = Math.ceil(R0.t); R0.t -= dt; const nach = Math.ceil(R0.t);
      if (nach !== vor || !R0.gezeigt) { R0.gezeigt = true; grossText(nach > 0 ? String(nach) : "Los!"); sfx(nach > 0 ? "tap" : "richtig"); }
      if (R0.t <= 0) { R0.phase = "lauf"; R0.zeit = 0; }
    } else if (R0.phase === "lauf") {
      R0.zeit += dt;
      const r = R0.ringe[R0.idx];
      if (r) {
        const dd = Math.hypot(leon.pos.x - r.x, leon.pos.y - r.z, (FR.h + LEON_H * 0.55) - r.y);
        if (dd < 0.13) {
          r.obj.visible = false; funkenRing(r.x, r.y, r.z, ["#ffd84a", "#ffffff", "#7ff3ff"], 18); sfx("muenze");
          R0.idx++;
          if (R0.idx >= R0.ringe.length) return rennenEnde(true);
        }
      }
      if (R0.zeit >= 60) return rennenEnde(false);
    }
    R0.ringe.forEach((r, i) => {
      if (!r.obj.visible) return;
      const aktiv = i === R0.idx, naechst = i === R0.idx + 1;
      r.obj.position.set(r.x, r.y + (aktiv ? Math.sin(t * 4) * 0.008 : 0), r.z);
      const s = (aktiv ? 1 + 0.08 * Math.sin(t * 8) : naechst ? 0.8 : 0.6) * 0.3; r.obj.scale.setScalar(s);   // Ring ca. 2 m Durchmesser
      r.obj.userData.glow.visible = aktiv;
      r.obj.userData.glow.quaternion.copy(camera.quaternion);
    });
    d.rennen.hidden = false;
    d.rennen.querySelector(".r-zeit").textContent = "⏱ " + (R0.phase === "count" ? "60,0" : Math.max(0, 60 - R0.zeit).toFixed(1).replace(".", ",")) + " s";
    d.rennen.querySelector(".r-info").textContent = "Ring " + Math.min(R0.idx + 1, R0.ringe.length) + "/" + R0.ringe.length + (R0.best ? " · Bestzeit " + R0.best.toFixed(1).replace(".", ",") + " s" : "");
  }
  function grossText(txt, ms) {
    const g = freiDom().gross; g.textContent = txt; g.hidden = false;
    g.classList.remove("pop"); void g.offsetWidth; g.classList.add("pop");
    clearTimeout(grossText.tm); grossText.tm = setTimeout(() => { g.hidden = true; }, ms || 900);
  }
  function rennenStart() {
    if (FR.rennen || !FR.welt) return;
    const ringe = rennRoute(FR.welt);
    ringe.forEach((r, i) => {
      r.obj = ringModell(r.hoch); scene.add(r.obj);
      const n = ringe[i + 1] || ringe[i - 1] || r; r.obj.rotation.y = Math.atan2(n.x - r.x, n.z - r.z);
      r.obj.position.set(r.x, r.y, r.z);
    });
    FR.rennen = { phase: "count", t: 3, ringe, idx: 0, zeit: 0, best: FR.api && FR.api.rennenBest ? FR.api.rennenBest() : null };
    FR.vel.set(0, 0);
    const [fx, fz] = FLAGGE_P(); leon.blick = Math.atan2(ringe[0].x - fx, ringe[0].z - fz);
    FR.yaw = Math.atan2(-(ringe[0].x - leon.pos.x), -(ringe[0].z - leon.pos.y)); FR.letzteDreh = tJetzt;
  }
  function rennenAufraeumen() {
    const R0 = FR.rennen; if (!R0) return;
    R0.ringe.forEach(r => { if (r.obj) { scene.remove(r.obj); r.obj.userData.glow.material.dispose(); } });
    FR.rennen = null; const d = freiDom(); d.rennen.hidden = true;
  }
  function rennenEnde(geschafft) {
    const R0 = FR.rennen; if (!R0) return;
    const erg = { geschafft, zeit: Math.round(R0.zeit * 10) / 10, ringe: R0.idx, gesamt: R0.ringe.length };
    rennenAufraeumen();
    let antw = null; try { antw = FR.api && FR.api.rennenEnde ? FR.api.rennenEnde(erg) : null; } catch (e) { }
    grossText(geschafft ? (antw && antw.neu ? "Bestzeit! " : "Geschafft! ") + erg.zeit.toFixed(1).replace(".", ",") + " s" : "Zeit um!", 2200);
    if (geschafft) { funkenRing(leon.pos.x, FR.h + LEON_H, leon.pos.y, ["#ff5d8f", "#ffd84a", "#7ff3ff", "#ffffff"], 30); feiern(); }
  }

  // ---- Aktionsknopf: was ist in Leons Nähe? ----
  function aktionSuchen() {
    const A = FR.api; if (!A || !A.ziel) return null;
    const p = leon.pos;
    if (FR.h > 0.08) return null;   // auf dem Dach: nichts zu bauen
    const [fx, fz] = FLAGGE_P();
    if (!FR.rennen && Math.hypot(p.x - fx, p.y - fz) < 0.45) return { art: "rennen", i: 0, j: 0, label: "Münz-Rennen", icon: "🏁" };
    if (FR.rennen) return null;
    if (FA.lamboF && Math.hypot(p.x - FA.lamboF.position.x, p.y - FA.lamboF.position.z) < 0.4) return { art: "lambo", i: 0, j: 0, label: "Einsteigen", icon: "🚗" };
    const ML = window.LC_MONSTER && LC_MONSTER.debug && LC_MONSTER.debug.liste;
    if (ML) for (const m of ML) if (m && typeof m.x === "number" && Math.hypot(m.x + 0.5 - p.x, m.y + 0.5 - p.y) < 1.15) { const z = A.ziel("monster", m.x, m.y, m); if (z) return Object.assign({ art: "monster", i: m.x, j: m.y, m }, z); }
    let best = null, bd = 0.42;
    const fi = Math.floor(p.x), fj = Math.floor(p.y);
    for (let i = fi - 1; i <= fi + 1; i++) for (let j = fj - 1; j <= fj + 1; j++) {
      const turm = !!turmRec && i === TURM_F[0] && j === TURM_F[1];
      if (!turm && !geb.has(i + "," + j)) continue;
      const cx = clamp(p.x, i, i + 1), cz = clamp(p.y, j, j + 1);
      const vx = i + 0.5 - p.x, vz = j + 0.5 - p.y, vl = Math.hypot(vx, vz) || 1;
      const d = Math.hypot(p.x - cx, p.y - cz) - 0.12 * (Math.sin(leon.blick) * vx / vl + Math.cos(leon.blick) * vz / vl);
      if (d < bd) { bd = d; best = [i, j, turm]; }
    }
    if (best) { const art = best[2] ? "turm" : "gebaeude", z = A.ziel(art, best[0], best[1]); if (z) return Object.assign({ art, i: best[0], j: best[1] }, z); }
    if (fi >= 0 && fj >= 0 && fi < N && fj < N) { const z = A.ziel("frei", fi, fj); if (z) return Object.assign({ art: "frei", i: fi, j: fj }, z); }
    return null;
  }
  function aktionUpdate(dt, t) {
    FR.aktionT -= dt;
    if (FR.aktionT <= 0) {
      FR.aktionT = 0.12;
      const a = apiOffen() && !FR.fremd && !FA.aktiv ? aktionSuchen() : null;
      const key = a ? [a.art, a.i, a.j, a.label].join("|") : "";
      if (key !== FR.aktionKey) {
        FR.aktionKey = key; FR.aktion = a;
        const d = freiDom();
        if (a) { { const ai = d.aktion.querySelector(".a-icon"); if (a.icon === "🪙") ai.innerHTML = '<i class="mz"></i>'; else ai.textContent = a.icon || "✨"; } d.aktion.querySelector("b").textContent = a.label; d.aktion.className = "art-" + a.art; d.aktion.classList.remove("rein"); void d.aktion.offsetWidth; d.aktion.classList.add("rein"); }
      }
    }
    // Markierung am Ziel
    if (!FR.marker) {
      const tx = tex(leinwand(128, 128, g => { g.lineWidth = 10; g.strokeStyle = "#ffffff"; rundRechteck(g, 9, 9, 110, 110, 20); g.stroke(); g.lineWidth = 6; g.strokeStyle = "#ffc531"; rundRechteck(g, 9, 9, 110, 110, 20); g.stroke(); }));
      FR.marker = new THREE.Mesh(G.ebene, new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); FR.marker.rotation.x = -PI / 2; scene.add(FR.marker);
    }
    const a = FR.aktion;
    FR.marker.visible = !!a && freiAktiv() && a.art !== "rennen" && a.art !== "lambo";
    if (FR.marker.visible) {
      const s = (a.art === "monster" ? 0.8 : 1.04) + 0.05 * Math.sin(t * 6);
      FR.marker.position.set(a.art === "monster" ? a.m.x + 0.5 : a.i + 0.5, 0.035, a.art === "monster" ? a.m.y + 0.5 : a.j + 0.5); FR.marker.scale.set(s, s, 1);
    }
  }
  function aktionAusfuehren() {
    const a = FR.aktion; if (!a || !FR.api || !FR.api.aktion || FR.fremd) return;
    FR.vel.set(0, 0); FR.ein.x = FR.ein.y = 0;
    if (a.art === "rennen") { FR.aktionKey = "neu"; FR.aktionT = 0; rennenStart(); return; }
    if (a.art === "lambo") { FR.aktionKey = "neu"; FR.aktionT = 0; einsteigen("lambo"); return; }
    // Leon schaut zum Ziel
    const zx = (a.art === "monster" ? a.m.x : a.i) + 0.5, zz = (a.art === "monster" ? a.m.y : a.j) + 0.5;
    if (Math.hypot(zx - leon.pos.x, zz - leon.pos.y) > 0.2) leon.blick = Math.atan2(zx - leon.pos.x, zz - leon.pos.y);
    FR.aktionKey = "neu"; FR.aktionT = 0;
    FR.api.aktion(a.art, a.i, a.j, a.m);
  }

  // ---- Umschalten Lauf-Modus / Stadt-Übersicht ----
  function umschalten(m) {
    const neu = m || (FR.modus === "folgen" ? "stadt" : "folgen");
    if (neu === FR.modus) return;
    if (FA.aktiv) aussteigen();
    FR.modus = neu;
    fz.clear(); FR.ein.x = FR.ein.y = 0; FR.rein.x = FR.rein.y = 0; FR.tasten = {}; FR.vel.set(0, 0); stickRuhe(); FR.dashT = 0;
    if (fx && fx.tempo) { try { fx.tempo(0); } catch (e) { } }
    FR.vorX = FR.vorZ = 0;
    if (neu === "stadt") {
      rennenAufraeumen();
      FR.fovIst = 0; fovSetzen(0);
      // aus der Nähe herausfliegen
      distIst = Math.max(4, camera.position.distanceTo(FR.camZiel)); zoom = PALME.an ? PALME.zoom : 1; flug = null; gleiten = false;
      ziel.set(clamp(leon.pos.x, -0.4, N + 0.4), 0, clamp(leon.pos.y, -0.4, N + 0.4)); blick.copy(ziel);
      if (PALME.an) { ziel.set(N / 2 + 1.2, 0, N / 2 - 1.2); blick.copy(ziel); }   // Palmen-Insel: Übersicht zeigt die ganze Palme samt Stamm
    } else { FR.camNeu = true; leon.weg = []; leon.ziel = null; }
    freiZeigen(true);
    sfx("tap");
  }
  function freiZeigen(sofort) {
    const d = freiDom(), verdeckt = !!document.querySelector("#lcd3:not(.weg), #lc3d:not(.weg)");
    const lauf = freiAktiv() && apiOffen() && !verdeckt;
    const fa = FA.aktiv ? FA.aktiv.art : "", boardOk = !!(FR.api && FR.api.stufe && FR.api.stufe() >= 3) && fahrzeugeOk();
    const key = [FR.an, FR.modus, lauf, !!FR.aktion, FR.gelernt, !!FR.fremd, fa, boardOk].join("|");
    if (!sofort && key === FR.sichtbar) return;
    FR.sichtbar = key;
    const fd = fahrtDom();
    d.stick.hidden = !lauf; d.stick2.hidden = true; d.sprung.hidden = !lauf || !!fa; d.dash.hidden = !lauf || !!fa;
    d.aktion.hidden = !lauf || !FR.aktion || !!FR.fremd || !!fa;
    d.hinweis.hidden = !lauf || FR.gelernt || !!fa;
    fd.gas.hidden = fd.boost.hidden = fd.raus.hidden = !lauf || !fa;
    fd.board.hidden = !lauf || !!fa || !boardOk || !!FR.fremd;
    document.documentElement.classList.toggle("faehrt", !!fa);
    d.stadt.hidden = !FR.an;
    d.stadt.innerHTML = FR.modus === "folgen" ? SVG_KARTE : SVG_LEON;
    d.stadt.setAttribute("aria-label", FR.modus === "folgen" ? "Stadt-Übersicht" : "Zurück zu Leon");
    if (!lauf) { d.speed.classList.remove("an"); d.kombo.hidden = true; }
    if (!FR.rennen) d.rennen.hidden = true;
    document.documentElement.classList.toggle("lauf", FR.an && FR.modus === "folgen");
    if (!lauf) { fz.clear(); FR.ein.x = FR.ein.y = 0; FR.rein.x = FR.rein.y = 0; stickRuhe(); }
  }

  const frei = {
    setzeApi(a) { FR.api = a; FR.gelernt = !!(a && a.istGelernt && a.istGelernt()); },
    an(v) { if (!renderer) { FR.an = false; return; } if (!v && FA.aktiv) aussteigen(); FR.an = !!v; if (FR.an) { freiDom(); FR.camNeu = true; FR.modus = "folgen"; FR.gelernt = !!(FR.api && FR.api.istGelernt && FR.api.istGelernt()); } else rennenAufraeumen(); freiZeigen(true); },
    get bereit() { return !!renderer; },
    get aktiv() { return freiAktiv(); },
    get modus() { return FR.modus; },
    umschalten, springen, sprint: sprintStoss, rennenStart,
    pos: () => ({ x: leon.pos.x, y: leon.pos.y, h: FR.h }),
    setzePos(x, y, h) { leon.pos.set(x, y); FR.h = h || gelaende(x, y); FR.vy = 0; FR.boden = true; FR.unten = FR.h; FR.hKam = FR.h; kollision(leon.pos, FR.h); },
    // Einhängepunkt für Fahrzeuge (z. B. js/fahrzeug3d.js): Steuerung übernehmen und wieder abgeben
    steuerungAus(o) { o = o || {}; FR.fremd = { knopf: o.knopf || null, leonWeg: !!o.leonWeg }; FR.folgeObj = o.folge || null; FR.vel.set(0, 0); FR.dashT = 0; rennenAufraeumen(); freiZeigen(true); },
    steuerungAn() { FR.fremd = null; FR.folgeObj = null; if (leon.obj) leon.obj.visible = true; freiZeigen(true); },
    get steuerungFremd() { return !!FR.fremd; },
    eingabe() {   // Sticks (-1..1, y nach unten positiv), Tasten eingerechnet, Kamera-Drehung
      let x = FR.ein.x, y = FR.ein.y; for (const k in FR.tasten) { const v = TASTEN[k]; if (v && FR.tasten[k]) { x += v[0]; y += v[1]; } }
      return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), rx: FR.rein.x, ry: FR.rein.y, yaw: FR.yaw, pitch: FR.pitch };
    },
    folge(obj) { FR.folgeObj = obj || null; },
    // Fahrzeuge: einsteigen("lambo" | "board"), aussteigen(), fahrt → { art, tempo } oder null
    einsteigen, aussteigen,
    get fahrt() { return FA.aktiv ? { art: FA.aktiv.art, tempo: FA.aktiv.f.tempo, boost: FA.aktiv.f.boost } : null; },
    get lambo() { return FA.lamboF ? { x: FA.lamboF.position.x, z: FA.lamboF.position.z, yaw: FA.lamboF.yaw } : null; },
    _FR: FR, get _FA() { return FA; },
    // Für die Verkehrs-Logik (spiel.js): 0 = Leon bzw. sein Fahrzeug, 1 = geparkter Lambo, als gedrehtes Rechteck (wiederverwendetes Objekt)
    koerper(i) {
      const k = KOERPER[i]; if (!k) return null;
      if (i === 0) {
        const A0 = FA.aktiv;
        if (A0) { const f = A0.f, lam = A0.art === "lambo"; k.x = f.position.x; k.z = f.position.z; k.ux = Math.sin(f.yaw); k.uz = Math.cos(f.yaw); k.hl = lam ? LAMBO_L * 0.5 : BOARD_L * 0.5; k.hw = lam ? 0.077 : 0.03; return k; }
        k.x = leon.pos.x; k.z = leon.pos.y; k.ux = 1; k.uz = 0; k.hl = k.hw = L_R + 0.004; return k;
      }
      const L0 = FA.lamboF; if (!L0 || (FA.aktiv && FA.aktiv.art === "lambo")) return null;
      k.x = L0.position.x; k.z = L0.position.z; k.ux = Math.sin(L0.yaw); k.uz = Math.cos(L0.yaw); k.hl = LAMBO_L * 0.5; k.hw = 0.077; return k;
    },
    // Test-Hilfe: feste Hindernisse und Gelände-Höhe
    get _props() { return PROPS; }, _gelaende: (x, z) => gelaende(x, z),
    // Test-Hilfe: andere Autotypen auf die Insel-Spuren setzen (baut die instanzierten Stadtautos neu)
    _inselArten(liste) { if (liste) liste.forEach((a, i) => { if (i < INSEL_ARTEN.length) INSEL_ARTEN[i] = a; }); VK.detail = ""; if (scene) { stadtAutosBauen(); if (VK.v) VK.v.anzahl(VK.inselN + VK.bruecke); } VK.inselFarbe = []; return INSEL_ARTEN.slice(0, 4); },
    // Test-Hilfe: Abstände zum Verkehr (abst < 0 = Überlappung), Zahl der Stöße
    get _verkehr() { return { minAbst: VKOL.minAbst, bonks: VKOL.bonks, ueberlapp: VKOL.ueberlapp, autos: autoPool.filter(p => p.an).map(p => ({ x: p.x, z: p.z, r: p.r, hl: p.hl, hw: p.hw })), reset() { VKOL.minAbst = 9; VKOL.bonks = 0; VKOL.ueberlapp = 0; } }; }
  };

  // ---------- Fahrzeuge (js/fahrzeug3d.js): Hüseyins Lambo parkt an der Promenade, Leons Hoverboard ab Stufe 3 ----------
  const LAMBO_P = () => [N / 2 - 2.3, N + 0.55];
  const LAMBO_L = 4.5 * METER, BOARD_L = 1.1 * METER;   // Lambo 4,5 m, Hoverboard 1,1 m
  let LAMBO_HY = 1;   // Höhen-Korrektur, falls das Modell höher als 1,15 m ist (wird beim Anlegen gemessen)
  const FA = { lambo: null, lamboF: null, schild: null, board: null, boardF: null, aktiv: null, gas: false, boost: false, weg: 0, dom: null, fig: null, hind: null, fehler: false };
  const fahrzeugeOk = () => !!window.LC_FAHRZEUG && !FA.fehler && !!scene;
  // Fahrgefühl: kräftiger Anfahr-Schub (kick), starke Bremse, flinke Lenkung, leichtes Heck-Ausbrechen ab ca. halbem Tempo,
  // gefederte Karosserie (Neigen in Kurven, Eintauchen beim Bremsen), kurzer Turbo-Tritt beim Boost. Einheiten: Felder (12,5 m) pro Sekunde.
  const PHYSIK_LAMBO = { vMax: 1.7, vBoost: 2.7, beschl: 2.3, kick: 1.3, bremse: 5.5, vRueck: 0.5, lenk: 2.0, lenkRate: 6, angRate: 6, griff: 10, griffDrift: 4,
    driftAb: 0.85, driftSchwung: 0.5, rollWid: 0.4, rollK: 0.035, rollMax: 0.05, nickK: 0.012, nickMax: 0.045, feder: 90, daempf: 16, boostKick: 0.55, boostFov: 13, boostShake: 0.07,
    tankAb: 2.0, tankAuf: 3.2, prall: 0.45, radLenk: 0.6 };
  const PHYSIK_BOARD = { vMax: 0.95, vBoost: 1.5, beschl: 1.9, kick: 1.0, bremse: 3.6, vRueck: 0.35, lenkRate: 14, angRate: 10, feder: 110, daempf: 11, boostKick: 0.3,
    boostShake: 0.05, tankAb: 2.0, tankAuf: 3.0, prall: 0.45 };
  // Fahrzeug stößt an Häuser, Turm und den Inselrand (Wasser)
  function kollisionFahrzeug(x, z) {
    const r = RAND - 0.12;
    if (x < -r || z < -r || x > N + r || z > N + r) return true;
    const ex = Math.max(0, -x - (RAND - 0.6), x - N - (RAND - 0.6)), ez = Math.max(0, -z - (RAND - 0.6), z - N - (RAND - 0.6));
    if (ex > 0 && ez > 0 && Math.hypot(ex, ez) > 0.5) return true;
    for (const b of FA.hind || hindernisse(true)) if (x > b[0] - 0.06 && x < b[2] + 0.06 && z > b[1] - 0.06 && z < b[3] + 0.06) return true;
    return propTreffer(x, z, 0.03);   // Palmen, Laternen, Bänke, Beete, Brunnen, Ampeln, Wartehäuschen, Cafés ...
  }
  function schildModell(txt) {
    const g = new THREE.Group();
    const pfosten = new THREE.Mesh(zylG(8), std({ color: lin("#ffffff"), roughness: 0.5 })); pfosten.scale.set(0.02, 0.5, 0.02); pfosten.position.y = 0.25; g.add(pfosten);
    const tx = tex(leinwand(256, 96, (c, w, h) => {
      c.fillStyle = "#ffffff"; rundRechteck(c, 4, 4, w - 8, h - 8, 22); c.fill();
      c.lineWidth = 7; c.strokeStyle = "#ffc531"; rundRechteck(c, 6, 6, w - 12, h - 12, 20); c.stroke();
      c.fillStyle = "#0b7a76"; c.font = "700 34px Fredoka, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(txt, w / 2, h / 2 + 2);
    }));
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true })); sp.scale.set(0.62, 0.23, 1); sp.position.y = 0.6; g.add(sp);
    return g;
  }
  function fahrzeugeAnlegen() {
    if (FA.lambo || !fahrzeugeOk()) return;
    try {
      const [lx, lz] = LAMBO_P();
      FA.lambo = LC_FAHRZEUG.lambo({ laenge: LAMBO_L }); scene.add(FA.lambo);
      // flach halten: höchstens 1,15 m hoch (gemessen, nur die Höhe wird angepasst)
      { const bx = new THREE.Box3().setFromObject(FA.lambo), hh = bx.max.y - Math.max(0, bx.min.y); if (hh > 1.2 * METER && hh < 1) { LAMBO_HY = 1.15 * METER / hh; FA.lambo.scale.y *= LAMBO_HY; } }
      FA.lamboF = LC_FAHRZEUG.fahrer({ fahrzeug: FA.lambo, effekte: fx, boden: gelaende, kollisionTest: kollisionFahrzeug, scene, physik: PHYSIK_LAMBO });
      FA.lamboF.on("crash", e => bonk(e.x, e.z, 0.06, e.wucht, false));
      FA.lamboF.setze(lx, lz, PI / 2); FA.lambo.licht(false); ks(FA.lambo, 0.2);
      FA.schild = schildModell("Hüseyins Lambo"); FA.schild.position.set(lx - 0.05, 0, lz + 0.2); FA.schild.scale.setScalar(0.4); scene.add(FA.schild);
    } catch (e) { FA.fehler = true; FA.lambo = null; }
  }
  function fahrtDom() {
    if (FA.dom) return FA.dom;
    const el = (tag, id, html) => { const e = document.createElement(tag); e.id = id; e.innerHTML = html || ""; e.hidden = true; document.body.appendChild(e); return e; };
    const gas = el("button", "gas", "<b>Gas</b>"), boost = el("button", "boost", "<b>Boost</b>"), raus = el("button", "aussteigen", '<span class="a-icon">🚶</span><b>Aussteigen</b>');
    const board = el("button", "board-knopf", '<span>🛹</span><b>Board</b>');
    const halten = (b, an) => {
      b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); b.classList.add("druck"); an(true); });
      ["pointerup", "pointercancel", "pointerleave"].forEach(n => b.addEventListener(n, () => { b.classList.remove("druck"); an(false); }));
    };
    halten(gas, v => { FA.gas = v; }); halten(boost, v => { FA.boost = v; if (v) FA.turboT = 0.9; });
    raus.addEventListener("click", e => { e.stopPropagation(); aussteigen(); });
    board.addEventListener("click", e => { e.stopPropagation(); einsteigen("board"); });
    FA.dom = { gas, boost, raus, board };
    return FA.dom;
  }
  function einsteigen(art) {
    if (FA.aktiv || !freiAktiv() || !fahrzeugeOk()) return;
    rennenAufraeumen();
    if (fx && fx.tempo) { try { fx.tempo(0); } catch (e) { } }
    try {
      if (art === "lambo") {
        if (!FA.lambo) return;
        FA.aktiv = { art, fz: FA.lambo, f: FA.lamboF };
        FA.lambo.tueren(1); setTimeout(() => FA.lambo && FA.lambo.tueren(0), 700); FA.lambo.licht(true);
        sfx("lambo");
      } else {
        if (!FA.board) {
          FA.board = LC_FAHRZEUG.hoverboard({ laenge: BOARD_L }); scene.add(FA.board);
          FA.boardF = LC_FAHRZEUG.fahrer({ fahrzeug: FA.board, effekte: fx, boden: gelaende, kollisionTest: kollisionFahrzeug, scene, physik: PHYSIK_BOARD });
          FA.boardF.on("crash", e => bonk(e.x, e.z, 0.05, e.wucht * 0.8, true));
        }
        FA.board.visible = true; FA.boardF.setze(leon.pos.x, leon.pos.y, leon.blick); ks(FA.board, 0.06);
        // Leon steigt aufs Board (die Figur wandert kurz in das Board und kommt beim Absteigen zurück)
        const fig = leon.teile && (leon.teile.fremdObj || leon.teile.fig);
        if (fig) { FA.fig = { fig, parent: fig.parent, pos: fig.position.clone(), rot: fig.rotation.clone(), scale: fig.scale.clone() }; fig.scale.multiplyScalar(FS); FA.board.aufsteigen(fig); }
        if (leon.teile && leon.teile.fremd && leon.teile.fremd.spiele) { leon.teile.fremd.spiele("stehen"); leon.teile.zustand = "stehen"; }
        FA.aktiv = { art, fz: FA.board, f: FA.boardF };
        sfx("sprung2");
      }
    } catch (e) { FA.aktiv = null; return; }
    FA.weg = 0; FA.gemeldet = false; FA.gas = false; FA.boost = false;
    FR.vel.set(0, 0); FR.dashT = 0; FR.h = 0; FR.boden = true;
    FR.aktion = null; FR.aktionKey = "";
    freiZeigen(true);
  }
  function aussteigen() {
    const A0 = FA.aktiv; if (!A0) return;
    const f = A0.f, yaw = f.yaw;
    try { f.kameraZuruecksetzen(camera); } catch (e) { }
    if (A0.art === "lambo") {
      FA.lambo.licht(false); FA.lambo.tueren(1); setTimeout(() => FA.lambo && FA.lambo.tueren(0), 700);
      // Leon steigt seitlich aus (wo Platz ist)
      const lx = Math.cos(yaw), lz = -Math.sin(yaw);
      let gesetzt = false;
      for (const s of [0.16, -0.16, 0.24, -0.24]) { const x = f.position.x + lx * s, z = f.position.z + lz * s; if (!kollisionFahrzeug(x, z)) { leon.pos.set(x, z); gesetzt = true; break; } }
      if (!gesetzt) leon.pos.set(f.position.x, f.position.z);
    } else {
      if (FA.fig) { const q = FA.fig; FA.board.aufsteigen(null); q.parent.add(q.fig); q.fig.position.copy(q.pos); q.fig.rotation.copy(q.rot); q.fig.scale.copy(q.scale); FA.fig = null; }
      FA.board.visible = false;
      leon.pos.set(f.position.x, f.position.z);
    }
    kollision(leon.pos, 0);
    motor(false);
    FA.aktiv = null; FA.gas = FA.boost = false;
    FR.h = gelaende(leon.pos.x, leon.pos.y); FR.boden = true; FR.vy = 0; FR.unten = FR.h; FR.hKam = FR.h; leon.blick = yaw;
    FR.yaw = yaw + PI; FR.letzteDreh = tJetzt; FR.camPos.copy(camera.position); FR.camZiel.set(leon.pos.x, LEON_H * 0.8, leon.pos.y);
    FR.fovIst = 0; fovSetzen(0);
    if (leon.obj) leon.obj.visible = true;
    if (leon.teile) leon.teile.zustand = null;
    freiZeigen(true); sfx("tap");
  }
  // Motor-Klang (LC_AUDIO.motor): jedes Bild beim Fahren, sonst genau einmal aus (Wächter in audio.js stoppt zusätzlich nach 0,5 s)
  let motorAn = false, motorTick = false;
  function motor(an, t01, boost, art) {
    const M = window.LC_AUDIO && window.LC_AUDIO.motor; if (typeof M !== "function") return;
    if (!an) { if (motorAn) { motorAn = false; try { M(false); } catch (e) { } } return; }
    motorAn = true; motorTick = true;
    try { if (art === "board") M(true, t01, boost, "board"); else M(true, t01, boost); } catch (e) { }
  }
  document.addEventListener("visibilitychange", () => { if (document.hidden) motor(false); });
  window.addEventListener("pagehide", () => motor(false));
  // pro Bild, während Leon fährt: Linker Stick lenkt (vor = Gas, zurück = Bremse), Gas-/Boost-Knopf, Tasten W/A/S/D + Umschalt
  function fahrtSchritt(dt, t, welt) {
    const A0 = FA.aktiv, f = A0.f;
    // Stick sanfter: kleine Bewegungen in der Mitte zählen nicht, kleine Ausschläge lenken nur wenig (ruhiger geradeaus)
    const sxRoh = FR.ein.x, sxB = Math.max(0, (Math.abs(sxRoh) - 0.12) / 0.88);
    let sx = Math.sign(sxRoh) * Math.pow(Math.min(1, sxB), 1.6), sy = 0;
    for (const k in FR.tasten) { const v = TASTEN[k]; if (v && FR.tasten[k]) { sx += v[0]; if (v[1] < 0) sy = 1; if (v[1] > 0) sy = -1; } }
    if (FR.ein.y < -0.3) sy = Math.max(sy, Math.min(1, -FR.ein.y * 1.2));
    if (FR.ein.y > 0.35) sy = -FR.ein.y;
    if (FA.gas) sy = 1;
    if (!apiOffen()) { sx = 0; sy = 0; }
    FA.hind = hindernisse(A0.art === "lambo");   // auf dem Board ist der geparkte Lambo ein Hindernis
    FA.turboT = Math.max(0, (FA.turboT || 0) - dt);
    const boostVor = f.boost;
    f.update(dt, clamp(sx, -1, 1), sy, (FA.boost || FA.turboT > 0 || FR.tasten.shift) && apiOffen());
    FA.hind = null;
    if (f.boost > 0.05 && boostVor <= 0.05) sfx("dash");
    leon.pos.set(f.position.x, f.position.z); FR.h = FR.unten = gelaende(f.position.x, f.position.z);
    FA.weg += f.tempo * dt;
    if (A0.art === "lambo" && !FA.gemeldet && FA.weg > 4) { FA.gemeldet = true; if (FR.api && FR.api.fahrt) FR.api.fahrt("lambo"); }
    f.kamera(camera, dt, A0.art === "board" ? { abstand: 8, hoehe: 2.8 } : {});
    if (FR.shake > 0.01) { FR.shake *= Math.exp(-dt * 8); const s = FR.shake * 0.02; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s; }   // nur ohne LC_EFFEKTE
    camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    ziel.set(clamp(leon.pos.x, -0.4, N + 0.4), 0, clamp(leon.pos.y, -0.4, N + 0.4)); blick.copy(ziel);
    blendeUpdate(dt, [], null);
    muenzenUpdate(dt, t, welt);
    const d = freiDom(), slAn = f.boost > 0.4;   // Tempo-Linien am Bildrand nur beim Boost
    if (d.speed.classList.contains("an") !== slAn) d.speed.classList.toggle("an", slAn);
    const leer = f.boostTank < 0.12;   // Boost-Knopf wird blass, solange der Tank nachlädt
    if (FA.leer !== leer) { FA.leer = leer; const b = fahrtDom().boost; b.style.opacity = leer ? "0.55" : ""; b.style.filter = leer ? "saturate(.35)" : ""; }
    // Leon auf dem Board: Figur weiter animieren
    if (A0.art === "board" && leon.teile && leon.teile.fremd && leon.teile.fremd.update) { try { leon.teile.fremd.update(dt); } catch (e) { } }
    // Motor nur, solange wirklich gefahren wird (nicht bei Fenstern, Rechenaufgaben, Duellen, Feiern, Reisen)
    if (apiOffen() && !INTRO.aktiv && !document.hidden) motor(true, clamp(f.tempo / (A0.art === "board" ? PHYSIK_BOARD : PHYSIK_LAMBO).vMax, 0, 1), f.boost > 0.05, A0.art);
  }
  // ---------- Verkehr: Leon (zu Fuß oder im Fahrzeug) und Stadtautos fahren nicht durcheinander durch ----------
  // Stadtautos (autoPool) als gedrehte Rechtecke; Leon als Kreis, Lambo/Board als gedrehtes Rechteck (Trennachsen-Test).
  // Der Spieler wird hinausgeschoben (die Stadtautos fahren auf Schienen), bei Schwung gibt es ein harmloses "BONK!".
  // Maße je Auto: p.hl / p.hw (echter Autotyp aus js/fahrzeug3d.js, siehe AUTO_MASSE)
  const VKOL = { cd: 0, hupT: 0, minAbst: 9, bonks: 0, ueberlapp: 0 };
  const KOERPER = [{ x: 0, z: 0, ux: 1, uz: 0, hl: 0, hw: 0 }, { x: 0, z: 0, ux: 1, uz: 0, hl: 0, hw: 0 }];
  const VK_ERG = { tiefe: 0, nx: 0, nz: 0, abst: 0 };
  // Rechteck A (Mitte ax/az, Längsachse ux/uz, Halbmaße ahl/ahw) gegen Stadtauto p. Schreibt nach VK_ERG: tiefe > 0 = Überlappung, n zeigt von p zu A.
  function vkSat(ax, az, ux, uz, ahl, ahw, p) {
    const bx = Math.cos(p.r), bz = -Math.sin(p.r), dx = ax - p.x, dz = az - p.z;
    let best = 1e9, bnx = 0, bnz = 0, abst = -1e9;
    for (let i = 0; i < 4; i++) {
      const nx = i === 0 ? ux : i === 1 ? -uz : i === 2 ? bx : -bz, nz = i === 0 ? uz : i === 1 ? ux : i === 2 ? bz : bx;
      const rA = ahl * Math.abs(ux * nx + uz * nz) + ahw * Math.abs(-uz * nx + ux * nz);
      const rB = p.hl * Math.abs(bx * nx + bz * nz) + p.hw * Math.abs(-bz * nx + bx * nz);
      const dn = dx * nx + dz * nz, ov = rA + rB - Math.abs(dn);
      if (-ov > abst) abst = -ov;
      if (ov < best) { best = ov; const sg = dn < 0 ? -1 : 1; bnx = nx * sg; bnz = nz * sg; }
    }
    VK_ERG.tiefe = best; VK_ERG.nx = bnx; VK_ERG.nz = bnz; VK_ERG.abst = abst;
  }
  // Kreis (Leon) gegen Stadtauto p
  function vkKreis(cx, cz, rad, p) {
    const bx = Math.cos(p.r), bz = -Math.sin(p.r), dx = cx - p.x, dz = cz - p.z;
    const lu = dx * bx + dz * bz, lv = -dx * bz + dz * bx;
    const qu = clamp(lu, -p.hl, p.hl), qv = clamp(lv, -p.hw, p.hw), eu = lu - qu, ev = lv - qv, d = Math.hypot(eu, ev);
    if (d > 1e-6) { VK_ERG.abst = d - rad; VK_ERG.tiefe = rad - d; const nu = eu / d, nv = ev / d; VK_ERG.nx = nu * bx - nv * bz; VK_ERG.nz = nu * bz + nv * bx; return; }
    const pu = p.hl - Math.abs(lu), pv = p.hw - Math.abs(lv);   // Mitte im Auto: zur nächsten Seite hinaus
    if (pu < pv) { const sg = lu < 0 ? -1 : 1; VK_ERG.tiefe = pu + rad; VK_ERG.nx = bx * sg; VK_ERG.nz = bz * sg; }
    else { const sg = lv < 0 ? -1 : 1; VK_ERG.tiefe = pv + rad; VK_ERG.nx = -bz * sg; VK_ERG.nz = bx * sg; }
    VK_ERG.abst = -VK_ERG.tiefe;
  }
  function verkehrKollision(dt) {
    VKOL.cd -= dt; VKOL.hupT -= dt;
    const A0 = FA.aktiv;
    if (!A0 && (FR.fremd || FR.h - gelaende(leon.pos.x, leon.pos.y) > 0.1)) return;   // über dem Autodach (Sprung) oder fremd gesteuert: keine Kollision
    for (let it = 0; it < 2 * autoPool.length; it++) {   // zweiter Durchgang: zwischen zwei Autos (oder Auto und Haus) sauber heraus
      const i = it % autoPool.length, p = autoPool[i]; if (!p.an || p.hl < 0.01) continue;
      const zaehlen = it >= autoPool.length;
      if (A0) {
        const f = A0.f, lam = A0.art === "lambo", hl = lam ? LAMBO_L * 0.5 : BOARD_L * 0.5, hw = lam ? 0.077 : 0.03;
        const ux = Math.sin(f.yaw), uz = Math.cos(f.yaw);
        if (Math.abs(f.position.x - p.x) > 0.6 || Math.abs(f.position.z - p.z) > 0.6) continue;
        vkSat(f.position.x, f.position.z, ux, uz, hl, hw, p);
        if (VK_ERG.tiefe > 0) {
          const nx = VK_ERG.nx, nz = VK_ERG.nz, schieb = VK_ERG.tiefe + 0.002;
          f.position.x += nx * schieb; f.position.z += nz * schieb; A0.fz.position.x = f.position.x; A0.fz.position.z = f.position.z;
          leon.pos.set(f.position.x, f.position.z);
          const vorn = (nx * ux + nz * uz) < 0;   // Stoß von vorn?
          const w = f.stoss(nx, nz, { prall: 0.55, min: 0.18, vorn, dreh: (Math.random() - 0.5) * 1.2 });
          if (w > 0.25 && VKOL.cd <= 0) {
            const k = clamp(w / 1.7, 0.2, 1);
            p.wobT = 0.7; VKOL.cd = 0.45; VKOL.bonks++;
            bonk(f.position.x - nx * hl * 0.8, f.position.z - nz * hl * 0.8, 0.06, k, !lam);
            if (VKOL.hupT <= 0) { VKOL.hupT = 1.6; setTimeout(() => sfx("hupe"), 180); }
          }
          vkSat(f.position.x, f.position.z, ux, uz, hl, hw, p);
        }
        if (zaehlen && VK_ERG.abst < VKOL.minAbst) VKOL.minAbst = VK_ERG.abst;
        if (zaehlen && VK_ERG.abst < -0.01) VKOL.ueberlapp++;
      } else {
        if (Math.abs(leon.pos.x - p.x) > 0.45 || Math.abs(leon.pos.y - p.z) > 0.45) continue;
        vkKreis(leon.pos.x, leon.pos.y, L_R, p);
        if (VK_ERG.tiefe > 0) {
          const nx = VK_ERG.nx, nz = VK_ERG.nz, schieb = VK_ERG.tiefe + 0.001;
          leon.pos.x += nx * schieb; leon.pos.y += nz * schieb;
          kollision(leon.pos, FR.h);   // nicht in ein Haus geschoben werden
          const vn = FR.vel.x * nx + FR.vel.y * nz;
          if (vn < 0) {
            const w = -vn;
            FR.vel.x -= vn * 1.5 * nx; FR.vel.y -= vn * 1.5 * nz;   // kleiner Rückprall
            if (w > 1.2 * VS && VKOL.cd <= 0) {
              FR.dashT = 0; p.wobT = 0.5; VKOL.cd = 0.6; VKOL.bonks++;
              bonk(leon.pos.x - nx * L_R, leon.pos.y - nz * L_R, LEON_H * 0.9, clamp(w / (3 * VS), 0.2, 0.7), true);
              if (VKOL.hupT <= 0) { VKOL.hupT = 1.6; setTimeout(() => sfx("hupe"), 180); }
            }
          }
          vkKreis(leon.pos.x, leon.pos.y, L_R, p);
        }
        if (zaehlen && VK_ERG.abst < VKOL.minAbst) VKOL.minAbst = VK_ERG.abst;
        if (zaehlen && VK_ERG.abst < -0.01) VKOL.ueberlapp++;
      }
    }
  }
  // "BONK!": Comic-Schriftzug (ein wiederverwendetes Sprite), Sternchen, leichtes Wackeln, Boing. Kein Schaden, nichts geht kaputt.
  const BONK = { sp: null, t: 9, x: 0, y: 0, z: 0, gr: 0.3, cd: 0 }, bonkV = new THREE.Vector3();
  function bonk(x, z, y, k, klein) {
    if (!scene || BONK.cd > 0) return;
    BONK.cd = 0.3;
    if (!BONK.sp) {
      const tx = tex(leinwand(256, 128, (c, w, h) => {
        c.font = "900 76px Fredoka, 'Arial Rounded MT Bold', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
        c.lineWidth = 20; c.strokeStyle = "#ffffff"; c.strokeText("BONK!", w / 2, h / 2 + 4);
        c.lineWidth = 9; c.strokeStyle = "#ff5d8f"; c.strokeText("BONK!", w / 2, h / 2 + 4);
        c.fillStyle = "#ffd84a"; c.fillText("BONK!", w / 2, h / 2 + 4);
      }));
      BONK.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false, depthWrite: false }));
      BONK.sp.renderOrder = 30; BONK.sp.visible = false; BONK.sp.frustumCulled = false; scene.add(BONK.sp);
    }
    k = clamp(k || 0.5, 0, 1);
    BONK.t = 0; BONK.x = x; BONK.z = z; BONK.y = y + (klein ? 0.06 : 0.12); BONK.gr = klein ? 0.15 : 0.3;
    bonkV.set(x, y + 0.04, z);
    if (fx) {
      try {
        fx.shake(0.03 + k * 0.07, 0.3);
        fx.partikel("glitzer", bonkV, { menge: 0.6 + k * 0.5, skala: klein ? 0.5 : 0.9, farbe: "#ffd84a" });
        fx.partikel("glitzer", bonkV, { menge: 0.3, skala: klein ? 0.5 : 0.9, farbe: "#ffffff" });
        fxP("staub", bonkV, { staerke: 0.4 + k * 0.4, skala: klein ? 0.4 : 0.8 });
      } catch (e) { }
    } else { FR.shake = Math.max(FR.shake, 0.4 + k * 0.6); funkenRing(x, y + 0.04, z, ["#ffd84a", "#ffffff", "#ff9ec4"], 12); }
    sfx("boing");
  }
  function bonkUpdate(dt) {
    BONK.cd -= dt;
    const sp = BONK.sp; if (!sp) return;
    if (BONK.t > 0.85) { if (sp.visible) sp.visible = false; return; }
    BONK.t += dt;
    const t = BONK.t, pop = t < 0.12 ? 0.4 + 0.9 * t / 0.12 : 1.3 - 0.3 * Math.min(1, (t - 0.12) / 0.15), g = BONK.gr * pop;
    sp.visible = true; sp.position.set(BONK.x, BONK.y + t * 0.08 * (BONK.gr / 0.3), BONK.z); sp.scale.set(g, g * 0.5, 1);
    sp.material.rotation = Math.sin(t * 18) * 0.12 * (1 - t / 0.85);
    sp.material.opacity = t > 0.55 ? Math.max(0, 1 - (t - 0.55) / 0.3) : 1;
  }
  function fahrzeugeUpdate(dt) {
    if (!FA.lambo) fahrzeugeAnlegen();
    if (FA.lambo && !(FA.aktiv && FA.aktiv.art === "lambo")) { try { FA.lambo.update(dt); } catch (e) { } }
    if (FA.schild && FA.lamboF) {   // Schild nur, solange der Lambo auf seinem Platz steht
      const [lx, lz] = LAMBO_P(); FA.schild.visible = Math.hypot(FA.lamboF.position.x - lx, FA.lamboF.position.z - lz) < 0.6;
    }
  }

  // ---------- Sandmonster und Sandfreunde als echte 3D-Figuren (LC_MODELLE.monster) ----------
  // Es gibt höchstens so viele Figuren, wie es gerade Monster gibt (Sandfreunde: die nächsten MON_FREUNDE_MAX).
  const MON_HOEHE = 1.65 * METER, MON_FREUNDE_MAX = 6;   // Sandmonster: etwas größer als Leon
  const monRecs = new Map();   // Monster- oder Freund-Objekt -> { obj, s, x, z, zeit, ... }
  let monHoeheEinheit = 0, monFehler = false;
  const monsterModelleOk = () => !!(window.LC_MODELLE && LC_MODELLE.monster) && !monFehler;
  const monHoehen = {};   // Modellhöhe je Monster-Art (Sand-, Spinatmonster …)
  function monNeu(freund, acc, art) {
    const obj = LC_MODELLE.monster({ verzaubert: !freund, acc: acc || "", huegel: !freund, srgb: true, art });
    const ak = art || "sand";
    if (!monHoehen[ak]) { obj.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(obj); monHoehen[ak] = Math.max(0.3, b.max.y - Math.max(0, b.min.y)) || 1.2; if (!monHoeheEinheit) monHoeheEinheit = monHoehen[ak]; }
    const s = MON_HOEHE / monHoehen[ak] * (freund ? 0.75 : 1);
    obj.scale.setScalar(s);
    obj.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    if (obj.huegel) obj.huegel(!freund);
    if (freund && obj.verzaubert) obj.verzaubert(false);
    scene.add(obj);
    return { obj, s, freund, x: 0, z: 0, blick: 0, idleT: 2 + Math.random() * 3, weg: -1 };
  }
  function monWeg(rec) { scene.remove(rec.obj); try { rec.obj.dispose && rec.obj.dispose(); } catch (e) { } }
  function monsterUpdate(dt, t) {
    if (!monsterModelleOk()) return;
    const LM = window.LC_MONSTER, D = LM && LM.debug;
    const liste = (D && D.liste) || [], walker = (D && D.walker) || [];
    const lebend = new Set();
    try {
      // Sandfreunde: nur die nächsten paar zur Kamera-Mitte
      const mx = FR.an && freiAktiv() ? leon.pos.x : ziel.x, mz = FR.an && freiAktiv() ? leon.pos.y : ziel.z;
      const freunde = walker.filter(w => w && typeof w.x === "number")
        .sort((a, b) => Math.hypot(a.x - mx, a.y - mz) - Math.hypot(b.x - mx, b.y - mz)).slice(0, MON_FREUNDE_MAX);
      const figuren = liste.filter(m => m && typeof m.x === "number").map(m => ({ m, freund: false, x: m.x + 0.5, z: m.y + 0.5 }))
        .concat(freunde.map(w => ({ m: w, freund: true, x: w.x, z: w.y })));
      for (const f of figuren) {
        lebend.add(f.m);
        let rec = monRecs.get(f.m);
        if (!rec) {
          rec = monNeu(f.freund, f.m.acc, f.m.art); monRecs.set(f.m, rec);
          rec.x = f.x; rec.z = f.z; rec.feld = f.m.x + "," + f.m.y;
          if (!f.freund) rec.obj.spiele("auftauchen", { neu: true });
        }
        const o = rec.obj;
        if (!f.freund) {
          // umgezogen: wieder aus dem Sand buddeln
          const feld = f.m.x + "," + f.m.y;
          if (feld !== rec.feld) { rec.feld = feld; rec.x = f.x; rec.z = f.z; o.spiele("auftauchen", { neu: true }); }
          const a = o.anim;
          if (a.name === "auftauchen" && a.t > 1.7) o.spiele("sitzen");
          // leichte Idle-Bewegung: ab und zu wackeln oder kichern
          if (a.name === "sitzen") { rec.idleT -= dt; if (rec.idleT <= 0) { rec.idleT = 3 + Math.random() * 4; o.spiele(Math.random() < 0.6 ? "wackeln" : "kichern", { neu: true }); } }
          else if ((a.name === "wackeln" && a.t > 1.2) || (a.name === "kichern" && a.t > 1.0)) { o.spiele("sitzen"); o.gesicht && o.gesicht(); }
        } else {
          // Sandfreund läuft: hüpfen, steht er (winkt): jubeln
          const dx = f.x - rec.x, dz = f.z - rec.z, v = Math.hypot(dx, dz) / Math.max(dt, 1e-3);
          if (Math.hypot(dx, dz) > 1e-4) rec.blick = Math.atan2(dx, dz);
          o.spiele(f.m.winken > 0 ? "jubeln" : v > 0.05 ? "huepfen" : "sitzen", { tempo: 0.9 });
          rec.x = f.x; rec.z = f.z;
        }
        // Blickrichtung: zu Leon, wenn er nah ist, sonst Richtung Kamera
        let soll;
        const lx = leon.pos.x - f.x, lz = leon.pos.y - f.z;
        if (Math.hypot(lx, lz) < 2.2) soll = Math.atan2(lx, lz);
        else if (f.freund) soll = rec.blick;
        else soll = Math.atan2(camera.position.x - f.x, camera.position.z - f.z);
        let dd = soll - o.rotation.y; dd = Math.atan2(Math.sin(dd), Math.cos(dd));
        o.rotation.y += dd * Math.min(1, dt * 4);
        o.position.set(f.x, 0.01, f.z);
        o.visible = true;
        o.update(dt);
      }
      // Verschwundene Monster: kurz entzaubern (Glitzer), dann weg. Verschwundene Freunde sofort weg.
      for (const [m, rec] of monRecs) {
        if (lebend.has(m)) continue;
        if (rec.freund) { monWeg(rec); monRecs.delete(m); continue; }
        if (rec.weg < 0) { rec.weg = 0; rec.obj.spiele("entzaubern", { neu: true }); }
        rec.weg += dt; rec.obj.update(dt);
        if (rec.weg > 2.4) { monWeg(rec); monRecs.delete(m); }
      }
    } catch (e) { monFehler = true; console.warn("3D-Monster:", e && e.message); for (const [m, rec] of monRecs) monWeg(rec); monRecs.clear(); }
  }

  // ---------- Häuser zwischen Kamera und Leon durchsichtig machen ----------
  // Materialien werden pro Mesh geklont (geteilte Materialien dürfen nicht verändert werden) und danach zurückgesetzt.
  const blendeRecs = new Map();   // halter -> { k, soll }
  const BLENDE_MIN = 0.35;
  function blendeSetzen(halter, k) {
    halter.traverse(o => {
      if (!o.isMesh && !o.isInstancedMesh) return;
      const ud = o.userData;
      if (k >= 0.999) {
        if (ud.blendeOrig) { const kl = o.material; o.material = ud.blendeOrig; ud.blendeOrig = null; (Array.isArray(kl) ? kl : [kl]).forEach(m => m && m.dispose()); }
        return;
      }
      if (!ud.blendeOrig) {
        ud.blendeOrig = o.material;
        const kl = m => { const c = m.clone(); c.transparent = true; c.depthWrite = false; return c; };
        o.material = Array.isArray(o.material) ? o.material.map(kl) : kl(o.material);
      }
      const orig = ud.blendeOrig;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m, i) => { const om = Array.isArray(orig) ? orig[i] : orig; m.opacity = (om && om.transparent ? om.opacity : 1) * k; });
    });
  }
  function blendeUpdate(dt, treffer, ohne) {
    const soll = new Set();
    for (const h of treffer) {
      let o = h.object; while (o && pickListe.indexOf(o) < 0) o = o.parent;
      if (!o || o === ohne || (turmRec && o === turmRec.halter)) continue;
      soll.add(o);
    }
    soll.forEach(h => { if (!blendeRecs.has(h)) blendeRecs.set(h, { k: 1 }); });
    for (const [h, r] of blendeRecs) {
      const weg = pickListe.indexOf(h) < 0;
      const ziel = soll.has(h) && !weg ? BLENDE_MIN : 1;
      r.k += (ziel - r.k) * Math.min(1, dt * 8); if (Math.abs(ziel - r.k) < 0.02) r.k = ziel;
      blendeSetzen(h, r.k);
      if (r.k >= 0.999) blendeRecs.delete(h);
    }
  }
  function blendeAlleZurueck() { for (const [h] of blendeRecs) blendeSetzen(h, 1); blendeRecs.clear(); }

  // ---------- Einhängepunkte für andere Module (Effekte, Fahrzeuge) ----------
  // R.three.renderer/scene/camera; R.haken.render(fn) ersetzt renderer.render (z. B. EffectComposer), R.haken.jedesBild(fn) läuft pro Bild.
  const haken = { render: null, update: new Set() };
  const hakenApi = {
    render(fn) { haken.render = typeof fn === "function" ? fn : null; },
    jedesBild(fn) { if (typeof fn === "function") haken.update.add(fn); return () => haken.update.delete(fn); }
  };
  // ---------- Kino-Intro: Kameraflug über die Stadt zu Leon (einmal pro Sitzung, Tippen überspringt) ----------
  const INTRO = { aktiv: false, gespielt: false, t0: -1, dauer: 3.6, dom: null, a0: 0, aEnd: 0 };
  const iPos = new THREE.Vector3(), iBlick = new THREE.Vector3(), iTurm = new THREE.Vector3();
  function introPruefen(t) {
    if (INTRO.gespielt || !leon.obj || !apiOffen()) return;
    INTRO.gespielt = true;
    try { if (sessionStorage.getItem("lcIntro")) return; sessionStorage.setItem("lcIntro", "1"); } catch (e) { }
    INTRO.aktiv = true; INTRO.t0 = jetztS(); INTRO.zeit = 0; INTRO.letzt = INTRO.t0; FR.ein.x = 0; FR.ein.y = 0; FR.rein.x = 0; FR.rein.y = 0;
    try {
      if (!document.getElementById("lc-intro-stil")) {
        const st = document.createElement("style"); st.id = "lc-intro-stil";
        st.textContent = "#lc-intro{position:fixed;inset:0;z-index:60;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent}" +
          "#lc-intro .ib{position:absolute;left:0;right:0;height:9vh;max-height:56px;background:linear-gradient(90deg,rgba(255,236,170,.92),rgba(160,240,236,.92));transition:transform .5s ease}" +
          "#lc-intro .ib.o{top:0;transform:translateY(-100%)}#lc-intro .ib.u{bottom:0;transform:translateY(100%)}#lc-intro.an .ib{transform:none}" +
          "#lc-intro .it{position:absolute;left:calc(16px + env(safe-area-inset-left));bottom:calc(9vh + 10px);font:700 clamp(22px,5vw,40px)/1 Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 3px 0 #f2a412,0 6px 18px rgba(242,164,18,.55);opacity:0;transform:translateY(10px);transition:opacity .6s ease .3s,transform .6s ease .3s}" +
          "#lc-intro.an .it{opacity:1;transform:none}" +
          "#lc-intro .is{position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:calc(min(9vh,56px) / 2 - 10px);font:700 14px/20px Fredoka,system-ui,sans-serif;color:#0b7a76}" +
          "#lc-intro.weg{opacity:0;transition:opacity .35s ease}";
        document.head.appendChild(st);
      }
      const d = document.createElement("div"); d.id = "lc-intro"; d.setAttribute("role", "button"); d.setAttribute("aria-label", "Intro überspringen");
      d.innerHTML = '<div class="ib o"></div><div class="ib u"><span class="is">Tippen zum Überspringen ▸</span></div><div class="it">LeonCity ✨</div>';
      const weg = e => { e.preventDefault(); e.stopPropagation(); introEnde(); };
      d.addEventListener("pointerdown", weg); d.addEventListener("click", weg);
      document.body.appendChild(d); INTRO.dom = d;
      requestAnimationFrame(() => d.classList.add("an"));
    } catch (e) { }
    // Flug endet in der Blickrichtung der Folge-Kamera
    const C = turmMitte(); const cp = Math.cos(FR.pitch);
    const ex = leon.pos.x + cp * Math.sin(FR.yaw) * FR.distSoll, ez = leon.pos.y + cp * Math.cos(FR.yaw) * FR.distSoll;
    INTRO.aEnd = Math.atan2(ex - C.x, ez - C.z); INTRO.a0 = INTRO.aEnd - 2.3;
  }
  function turmMitte() { return iTurm.set(TURM_F[0] + 0.5, 1.4, TURM_F[1] + 0.5); }
  // Intro läuft in echter Zeit (die Spielzeit wird bei Rucklern gebremst)
  const jetztS = () => (window.performance ? performance.now() : Date.now()) / 1000;
  function introKamera() {
    // echte Zeit (nicht die gebremste Spielzeit), aber höchstens 0,25 s pro Bild: auch bei ruckeligem Start sieht man den Flug
    const jetzt = jetztS(); INTRO.zeit += Math.min(0.25, Math.max(0, jetzt - INTRO.letzt)); INTRO.letzt = jetzt;
    const k = clamp(INTRO.zeit / INTRO.dauer, 0, 1);
    if (k >= 1) { introEnde(); return; }
    const e = k * k * (3 - 2 * k), C = turmMitte();
    const a = INTRO.a0 + (INTRO.aEnd - INTRO.a0) * e, r = lerp(14, 6, e), y = lerp(9.5, 3.2, e);
    iPos.set(C.x + Math.sin(a) * r, y, C.z + Math.cos(a) * r);
    const w = glatt(clamp((k - 0.55) / 0.45, 0, 1));
    iPos.lerp(FR.camPos, w);
    iBlick.copy(C).lerp(tmpV.set(FR.camZiel.x, FR.camZiel.y + 0.1, FR.camZiel.z), glatt(clamp((k - 0.4) / 0.6, 0, 1)));
    camera.position.copy(iPos); camera.up.set(0, 1, 0); camera.lookAt(iBlick);
    camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    // Ultra: leichte Tiefenschärfe auf Leon während des Flugs (LC_EFFEKTE macht das nur auf Ultra)
    if (fx && fx.tiefenschaerfe) { try { fx.tiefenschaerfe(0.8 * (1 - w), iPos.distanceTo(tmpV.set(leon.pos.x, LEON_H * 0.6, leon.pos.y)), 20); } catch (e) { } }
  }
  function introEnde() {
    if (!INTRO.aktiv) return;
    INTRO.aktiv = false; FR.ein.x = 0; FR.ein.y = 0; FR.rein.x = 0; FR.rein.y = 0;
    if (fx && fx.tiefenschaerfe) { try { fx.tiefenschaerfe(0); } catch (e) { } }
    const d = INTRO.dom; INTRO.dom = null;
    if (d) { d.classList.add("weg"); d.style.pointerEvents = "none"; setTimeout(() => { try { d.remove(); } catch (e) { } }, 400); }
  }
  // ---------- Szene pro Bild ----------
  function szene(welt, t, extras) {
    if (!renderer) return alt.szene(welt, t, extras);
    extras = extras || {};
    frame++;
    let dt = Math.min(0.05, Math.max(0, t - tAlt)); tAlt = t; tJetzt = t;
    if (fx) { try { dt = fx.update(dt); } catch (e) { } }   // Zeitlupe der Effekte wirkt auf die 3D-Welt
    dtF = dt;
    if (!aufgebaut) { aufbauen(welt); groesse(cv2); }
    // Overlay leeren
    ctx2.save(); ctx2.setTransform(1, 0, 0, 1, 0, 0); ctx2.clearRect(0, 0, cv2.width, cv2.height); ctx2.restore();
    FR.hinweisFeld = extras.hinweisFeld ? extras.hinweisFeld.join(",") : "";
    // Palmen-Insel-Übersicht (bis ca. 75 weit weg): Nahebene mitwachsen lassen, sonst reicht die Tiefen-Genauigkeit
    // nicht und Boden-Raster und Sand flimmern als Streifen. In LeonCity und auf Goldstrand bleibt alles wie bisher.
    { const ns = freiAktiv() ? 0.02 : PALME.an ? clamp(Math.round(distIst * 0.4) / 10, 0.1, 3) : 0.1; if (camera.near !== ns) { camera.near = ns; camera.updateProjectionMatrix(); } }   // Lauf-Modus: Kamera ganz nah an Leon
    if (freiAktiv()) { introPruefen(t); freiSchritt(dt, t, welt); if (INTRO.aktiv) introKamera(t); } else { FR.camNeu = true; if (blendeRecs.size) blendeAlleZurueck(); if (FR.fovIst) { FR.fovIst = 0; fovSetzen(0); } kameraUpdate(dt); }
    if (motorAn && !motorTick) motor(false); motorTick = false;   // Motor aus, sobald in diesem Bild nicht gefahren wurde
    massNeu();
    { const pz = welt.ort === "palme"; if (pz !== PALME.soll) { PALME.soll = pz; palmeSetzen(pz); } }
    if (scene.fog) { const weit = PALME.an && !freiAktiv(), nah = weit ? 110 : 28; if (scene.fog.near !== nah) { scene.fog.near = nah; scene.fog.far = weit ? 330 : 170; } }
    // Boden (nur bei Änderung neu malen)
    let maske = "";
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) maske += welt.strasse(i, j) ? "s" : welt.gesperrt && welt.gesperrt(i, j) ? "g" : ".";
    const key = maske + (welt.rand ? welt.rand() : 0) + (welt.ort || "");
    if (key !== bodenKey) { bodenKey = key; bodenMalen(welt); sperrDeko(welt); schattenNeu = true; }
    tageszeit(t, extras);
    // Gebäude & Turm
    const liste = welt.gebaeude();
    liste.forEach(o => {
      o.top = o.zeichne();
      const rec = o.turm ? turmRec : geb.get(o.x + "," + o.y);
      if (rec && o.pop !== undefined && rec.popAn !== o.pop) { rec.popAn = o.pop; rec.popStart = t; }
      if (rec && rec.popStart !== undefined) {
        const k = (t - rec.popStart) / 0.7, obj = o.turm ? rec.halter : rec.modell;
        if (k < 1 && k >= 0) { const w = Math.sin(k * PI * 3) * (1 - k) * 0.22; obj.scale.set(1 - w * 0.5, 1 + w, 1 - w * 0.5); if (k < 0.1) schattenNeu = true; }
        else { obj.scale.set(1, 1, 1); rec.popStart = undefined; schattenNeu = true; }
      }
    });
    for (const [id, rec] of geb) if (rec.used !== frame) { entsorgen(rec); geb.delete(id); schattenNeu = true; }
    if (turmRec && turmRec.halter.visible !== (turmRec.used === frame)) { turmRec.halter.visible = turmRec.used === frame; schattenNeu = true; }
    if (AT.neu) schilderBauen();
    inselLeben(extras, dt, t);
    if (FR.an) fahrzeugeUpdate(dt);
    if (freiAktiv()) verkehrKollision(dt);
    bonkUpdate(dt);
    markierungen(extras, t);
    leonUpdate(dt, t);
    if (FR.an) freiZeigen(false);
    turmBlende(dt);
    try { palmenAusweichen(dt); } catch (e) { }
    dekoQualitaet();
    try { monsterHinweis(t); } catch (e) { }
    ups.forEach(f => f(dt, t));
    if (UG) UG.update(dt, t);
    effekteUpdate(t);
    if (UQ.an && frame % 3 === 0) schattenNeu = true;   // Ultra: bewegte Schatten (Leon, Autos, Mama) jedes dritte Bild (20/s)
    if (schattenNeu) { renderer.shadowMap.needsUpdate = true; schattenNeu = false; letzterSchatten = t; }
    // Solange das 3D-Duell oder die Turm-Feier den ganzen Bildschirm bedeckt, wird die Stadt nicht gezeichnet
    // (spart die Hälfte der Grafikarbeit; die Bildraten-Messung pausiert, damit die Stadt danach nicht unscharf bleibt).
    const verdeckt = !!document.querySelector("#lcd3:not(.weg), #lc3d:not(.weg)");
    // Einhängepunkt: Update pro Bild (z. B. Effekte, Fahrzeuge)
    for (const f of haken.update) { try { f(dt, t); } catch (e) { if (!f.fehler) { f.fehler = true; console.warn("3D-Haken:", e && e.message); } } }
    if (!document.hidden && !verlorenKontext && !verdeckt) {
      try { if (haken.render) haken.render(renderer, scene, camera, dt); else if (fx) fx.render(dt); else renderer.render(scene, camera); renderZaehler++; }
      catch (e) { if (!szene.fehler) { szene.fehler = true; console.warn("3D-Zeichnen:", e && e.message); } }   // Spielschleife darf nie sterben
    }
    if (verdeckt) messStart = 0; else leistung(performance.now());
  }

  // ---------- Schnittstelle ----------
  Object.assign(R, {
    init, groesse, szene, autoMasse, iso, feldAn, zentriere, cam, zeichneGebaeude, zeichneTurm, kran, th, tw,
    pick, pan: (dx, dy) => schiebe(dx, dy), panEnde, flugZu: (x, y, z) => { if (freiAktiv()) umschalten("stadt"); flugZu(x + 0.5, y + 0.5, z); }, ist3d: true, frei,
    setzePR, info: () => ({ ultra: { an: UQ.an, faehig: UQ.faehig, grund: UQ.grund, gpu: UQ.gpu, fest: UQ.fest, fxUltra: UQ.fxUltra, zurueck: UQ.zurueck }, fps: Math.round(fpsJetzt), fpsLog: fpsLog.slice(), pr: PR, drawCalls: renderer ? renderer.info.render.calls : 0, dreiecke: renderer ? renderer.info.render.triangles : 0, geometrien: renderer ? renderer.info.memory.geometries : 0, texturen: renderer ? renderer.info.memory.textures : 0, effekte: fx ? (() => { try { return fx.info(); } catch (e) { return null; } })() : null, deko: { q: dekoQ, palmen: palmenIM ? palmenIM.count + "/" + palmenPos.length : 0, extras: extraIM.map(([m, v]) => m.count + "/" + v).join(" "), schilder: AT.slots.size } }),
    debugZeit: null, leon, _szene: () => scene, _renderZaehler: () => renderZaehler
  });
  // Sandmonster zeichnet die 3D-Szene selbst (dann malt monster.js keine 2D-Bilder darüber)
  // Feiern: Konfetti und kurze Zeitlupe (nur mit Effekt-Modul)
  function feiern() {
    if (!fx || !renderer) return;
    try { const kp = new THREE.Vector3(leon.pos.x, FR.h + 1.2, leon.pos.y); if (fx.partikel.konfetti) fx.partikel.konfetti(kp); else fx.partikel("konfetti", kp, { menge: 1 }); fx.slowmo(0.35, 1.4); } catch (e) { }
  }
  R.feiern = feiern;
  // Feuerwerk (Silvester/Neujahr): bunte Funkenkugeln hoch über Leon
  function feuerwerk(n) {
    if (!renderer) return;
    const FA = [["#ff5d8f", "#ffd84a"], ["#7ff3ff", "#ffffff"], ["#ffc531", "#ff8a3d"], ["#a77bff", "#ff5d8f"], ["#7be05a", "#ffd84a"]];
    for (let i = 0; i < (n || 8); i++) setTimeout(() => {
      const s = staubQuelle(); if (!s) return;
      const a = Math.random() * TAU, r = 1.5 + Math.random() * 3, x = leon.pos.x + Math.cos(a) * r, z = leon.pos.y + Math.sin(a) * r, y = FR.h + 3.2 + Math.random() * 2.2, f = FA[(Math.random() * FA.length) | 0], k = FS * 2;
      for (let q = 0; q < 40; q++) { const u = Math.random() * TAU, v = Math.acos(2 * Math.random() - 1), sp = (1.4 + Math.random() * 0.6) * k; s.emit({ x, y, z, vx: Math.sin(v) * Math.cos(u) * sp, vy: Math.cos(v) * sp, vz: Math.sin(v) * Math.sin(u) * sp, farbe: f[q % 2], leben: 0.9, groesse: 0.1 * k, typ: 1 }); }
    }, i * 420);
  }
  R.feuerwerk = feuerwerk;
  Object.defineProperty(R, "fx", { get() { return fx; }, configurable: true });
  R.three = { get renderer() { return renderer; }, get scene() { return scene; }, get camera() { return camera; }, get leon() { return leon.obj; }, get THREE() { return window.THREE; } };
  R.haken = hakenApi;
  // Maßstab-Prüfung (nur zum Testen): stellt eine Person und ein normales Auto neben den geparkten Lambo, Leon davor
  R.debugAufstellung = () => {
    if (!scene || !FA.lamboF) return null;
    const p = FA.lamboF.position, g = new THREE.Group(); g.name = "LC_Aufstellung";
    const auto = new THREE.Mesh(autoGeo("#16b5b0"), M.vcGlanz); auto.position.set(p.x + 0.62, 0.005, p.z); auto.rotation.y = -PI / 2; g.add(auto);
    const pers = detailNeu("erwachsener", 3) || eigeneFigur("erwachsener", 3); pers.position.set(p.x + 0.36, 0, p.z + 0.02); g.add(pers);
    scene.add(g); FA.lamboF.setze(p.x, p.z, PI / 2);
    leon.pos.set(p.x + 0.26, p.z + 0.02); FR.h = 0; leon.blick = PI;
    const box = o => { const b = new THREE.Box3().setFromObject(o); return { lang: +((Math.max(b.max.x - b.min.x, b.max.z - b.min.z)) / METER).toFixed(2), hoch: +((b.max.y - Math.max(0, b.min.y)) / METER).toFixed(2) }; };
    return { meterProEinheit: 1 / METER, leon: box(leon.teile.fremdObj || leon.teile.fig), person: box(pers), auto: box(auto), lambo: box(FA.lambo) };
  };
  R._test = { fx: () => fx, setzePR: v => setzePR(v), get pr() { return PR; } };   // nur für Tests
  R.ultra = { get an() { return UQ.an; }, faehig: () => ultraFaehig(), setzen: (an, fest) => ultraSetzen(an, fest === undefined ? true : fest), auto() { UQ.fest = false; UQ.faehig = null; return ultraSetzen(ultraFaehig(), false); } };
  R.intro = { get aktiv() { return INTRO.aktiv; }, ende: introEnde, neu() { INTRO.gespielt = false; try { sessionStorage.removeItem("lcIntro"); } catch (e) { } } };
  Object.defineProperty(R, "monster3d", { get() { return !!renderer && !!scene && monsterModelleOk(); }, configurable: true });
  Object.defineProperty(R, "ctx", { get() { return ctx2 || (alt.ctx); }, configurable: true });
  Object.defineProperty(R, "zoomMin", { get() { return PALME.an ? 0.17 : 0.5; }, configurable: true });
  R.palme = { get an() { return PALME.an; }, form: () => PALME.form };   // nur für Tests
  Object.defineProperty(R, "W", { get() { return W; }, configurable: true });
  Object.defineProperty(R, "H", { get() { return H; }, configurable: true });
})();
