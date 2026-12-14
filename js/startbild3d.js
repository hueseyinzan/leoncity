/* LeonCity – Startbild in 3D: lebendige Szene hinter dem Login (three.js r128, lokal).
 * window.LC_STARTBILD
 *   .start()   – baut die Szene in #login auf (eigene Leinwand, eigener Renderer). Mehrfach aufrufen schadet nicht.
 *   .stop()    – räumt ALLES ab: Bild-Schleife, Listener, Geometrien, Materialien, Texturen, Renderer, Leinwand.
 *   .info()    – { aktiv, drawCalls, dreiecke, pr, niedrig } zum Prüfen
 * Leon (LC_MODELLE.leon) steht auf der Promenade und winkt, jubelt und springt; daneben parkt Hüseyins Lambo
 * (LC_FAHRZEUG.lambo, genau wie im Spiel). Dahinter: goldener Himmel, türkises Meer mit Wellen, Mega-Turm,
 * Skyline, Riesenrad, Segelboote, Jetskis, Möwen, Konfetti und Glitzer. Langsame Kamerafahrt.
 * Je nach Szene: aufsteigende Goldfunken, Konfetti-Kanonen, Feuerwerk, Lichtshow und Scheinwerfer am Turm,
 * an besonderen Tagen ein kleines Flugzeug mit Banner (Text = Gruß).
 * Alles hier wird selbst gebaut und gehört nur dem Startbild – es teilt KEINE Materialien/Caches mit dem Spiel
 * (Leon und Lambo haben eigene Ressourcen und eigenes dispose()).
 * Ohne WebGL, bei „Grafik: einfach“ oder bei einem Fehler bleibt die CSS-Kulisse (Sonne, Wellen, Glitzer) sichtbar.
 * ?niedrig=1: weniger Pixel, kein Kantenglätten, einfacheres Auto, weniger Teilchen.
 *
 * Abwechslung: bei jedem Besuch eine andere Szene (nie zweimal dieselbe hintereinander, gemerkt in localStorage
 * "lc_startSzene"): 1 nachmittag · 2 morgen · 3 abend · 4 nacht (Party mit Feuerwerk) · 5 strand · 6 winter (nur im Dezember).
 * Besondere Tage: 13.12. geburtstag („Alles Gute, Leon!“), 23.12. allererster Start des Tages: spektakel,
 * 24.12. weihnacht, 31.12./1.1. silvester. Dazu wechseln Kamerafahrt, Leons Bewegungsfolge, Platz des Lambos,
 * Seite des Surfbretts und die Konfetti-Farben.
 * Test: ?szene=1..10 oder ?szene=nacht  (7 geburtstag, 8 weihnacht, 9 silvester, 10 spektakel), ?datum=12-23 (MM-TT)
 */
(function () {
  "use strict";
  const PI = Math.PI, TAU = PI * 2;
  const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
  const mix = (a, b, k) => a + (b - a) * k;
  const glatt = k => { k = klemme(k, 0, 1); return k * k * (3 - 2 * k); };
  let L = null;   // laufende Szene

  // ---------- Szenen ----------
  // Farben im Himmel/Meer-Shader als [r,g,b] (Bildschirmfarben), Lichter als Hex (werden linearisiert).
  const BASIS = {
    oben: [1.0, 0.66, 0.22], mitte: [1.0, 0.82, 0.38], hor: [1.0, 0.93, 0.70], unten: [0.55, 0.90, 0.86],
    sonne: [-0.62, 0.26, -1], sonneF: [1.0, 0.88, 0.6], sonneK: 1, strahl: 1, sterne: 0,
    nebel: "#ffe9b4", meerNah: [0.16, 0.86, 0.82], meerFern: [0.30, 0.80, 0.86], meerHor: [1.0, 0.93, 0.74], glanzF: [1.0, 0.95, 0.75],
    envOben: [0.75, 0.88, 1.0], envHor: [1.0, 0.95, 0.85],
    hemi: ["#fff6dc", "#9fe9e2", 0.62], licht: ["#fff3dc", 1.7], rand: ["#ffd27a", 1.0], belichtung: 1.0,
    wolken: ["#ffffff", 0.75], fenster: 0, goldGlut: 1, radLicht: 0, laternen: false, palmLichter: false,
    feuerwerk: 0, schnee: false, strand: false, konfetti: true, gruss: "", banner: "",
    funken: 0, konfettiStoss: false, jetskis: 2, turmShow: 0, strahler: false
  };
  const SZENEN = {
    nachmittag: {},
    morgen: {
      oben: [0.98, 0.64, 0.72], mitte: [1.0, 0.79, 0.66], hor: [1.0, 0.93, 0.80], unten: [0.62, 0.92, 0.90],
      sonne: [0.55, 0.07, -1], sonneF: [1.0, 0.84, 0.72], nebel: "#ffe4dc",
      meerNah: [0.30, 0.88, 0.86], meerFern: [0.55, 0.80, 0.90], meerHor: [1.0, 0.90, 0.84], glanzF: [1.0, 0.86, 0.80],
      envOben: [1.0, 0.85, 0.9], hemi: ["#ffeef2", "#a8ece6", 0.7], licht: ["#ffe2d6", 1.45], rand: ["#ff9fc0", 1.0],
      wolken: ["#fff0f4", 0.8], funken: 34, jetskis: 1
    },
    abend: {
      oben: [0.96, 0.50, 0.55], mitte: [1.0, 0.64, 0.40], hor: [1.0, 0.84, 0.56], unten: [0.50, 0.80, 0.84],
      sonne: [-0.25, 0.035, -1], sonneF: [1.0, 0.72, 0.42], nebel: "#ffc9a0",
      meerNah: [0.16, 0.76, 0.80], meerFern: [0.50, 0.62, 0.84], meerHor: [1.0, 0.80, 0.62], glanzF: [1.0, 0.78, 0.5],
      envOben: [1.0, 0.75, 0.75], envHor: [1.0, 0.85, 0.65],
      hemi: ["#ffd8c0", "#8fdcd6", 0.6], licht: ["#ffc89a", 1.5], rand: ["#ff7fb0", 1.2], belichtung: 1.02,
      wolken: ["#ffd0c8", 0.7], fenster: 0.9, goldGlut: 1.6, radLicht: 1, laternen: true, feuerwerk: 3, turmShow: 0.55, jetskis: 0
    },
    nacht: {
      oben: [0.30, 0.22, 0.62], mitte: [0.22, 0.42, 0.72], hor: [0.36, 0.82, 0.86], unten: [0.20, 0.55, 0.65],
      sonne: [0.45, 0.42, -1], sonneF: [0.85, 0.95, 1.0], sonneK: 0.3, strahl: 0, sterne: 1, nebel: "#5f88c0",
      meerNah: [0.10, 0.58, 0.66], meerFern: [0.22, 0.36, 0.66], meerHor: [0.40, 0.70, 0.86], glanzF: [0.85, 0.75, 1.0],
      envOben: [0.55, 0.5, 0.95], envHor: [0.6, 0.85, 0.95],
      hemi: ["#c8d0ff", "#4fd8cc", 0.95], licht: ["#efe6ff", 1.35], rand: ["#ff6fd0", 1.3], belichtung: 1.12,
      wolken: ["#b8a8ff", 0.3], fenster: 1.3, goldGlut: 2.4, radLicht: 1.3, laternen: true, feuerwerk: 6, turmShow: 1, strahler: true, jetskis: 0
    },
    strand: { strand: true, jetskis: 3, hemi: ["#fff6dc", "#a8f0e8", 0.7] },
    winter: {
      oben: [1.0, 0.72, 0.56], mitte: [1.0, 0.85, 0.72], hor: [1.0, 0.95, 0.88], sonneF: [1.0, 0.9, 0.8], nebel: "#ffeede",
      envOben: [0.85, 0.9, 1.0], wolken: ["#ffffff", 0.85], schnee: true, palmLichter: true, konfetti: false, radLicht: 0.6, jetskis: 1
    }
  };
  // Besondere Tage: bauen auf einer Grundszene auf
  SZENEN.geburtstag = Object.assign({}, SZENEN.nachmittag, { funken: 30, konfettiStoss: true, gruss: "🎂 Alles Gute, Leon! 🎉", banner: "Alles Gute, Leon!", konfettiFarben: ["#ff5d8f", "#ffd23f", "#4fc3ff", "#b48cff", "#ffffff", "#5fd36b"] });
  SZENEN.weihnacht = Object.assign({}, SZENEN.abend, { schnee: true, konfetti: false, palmLichter: true, gruss: "🎄 Frohe Weihnachten! 🎄", banner: "Frohe Weihnachten!", radLicht: 1.2, feuerwerk: 0 });
  SZENEN.silvester = Object.assign({}, SZENEN.nacht, { feuerwerk: 9, konfettiStoss: true, gruss: "🎆 Guten Rutsch! 🎆", banner: "Guten Rutsch!", konfettiFarben: ["#ffd23f", "#ffffff", "#ffc531", "#ff7fb0", "#7fe3ff"] });
  SZENEN.spektakel = Object.assign({}, SZENEN.nacht, { feuerwerk: 10, palmLichter: true, funken: 30, konfettiStoss: true, gruss: "✨ Willkommen in LeonCity! ✨", banner: "Willkommen in LeonCity!", konfettiFarben: ["#ffd23f", "#ffc531", "#ffffff", "#ff5d8f", "#4fe0d8"] });
  const NUMMERN = ["nachmittag", "morgen", "abend", "nacht", "strand", "winter", "geburtstag", "weihnacht", "silvester", "spektakel"];
  const KONFETTI_SAETZE = [
    ["#ff5d8f", "#ffd23f", "#16b5b0", "#ffffff", "#b48cff", "#ff9f43", "#5fd36b", "#4fc3ff"],
    ["#ffd23f", "#ffc531", "#ffffff", "#16b5b0", "#4fe0d8"],
    ["#ff7fb0", "#b48cff", "#7fd6ff", "#ffffff", "#ffd84a"],
    ["#5fd36b", "#ffd23f", "#ff9f43", "#4fc3ff", "#ff5d8f"]
  ];
  function lies(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function schreib(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function waehleSzene() {
    let q = null, datum = null;
    try { const u = new URLSearchParams(location.search); q = u.get("szene"); datum = u.get("datum"); } catch (e) { }
    let name = null;
    if (q) name = /^\d+$/.test(q) ? NUMMERN[(+q - 1)] : (SZENEN[q] ? q : null);
    const jetzt = new Date();
    let mon = jetzt.getMonth() + 1, tag = jetzt.getDate();
    if (datum && /^\d{1,2}-\d{1,2}$/.test(datum)) { const [a, b] = datum.split("-").map(Number); mon = a; tag = b; }
    if (!name) {
      if (mon === 12 && tag === 23) {
        const k = "lc_start2312_" + jetzt.getFullYear();
        if (!lies(k)) { schreib(k, "1"); name = "spektakel"; }   // der allererste Start am Übergabe-Tag
      }
      else if (mon === 12 && tag === 24) name = "weihnacht";
      else if ((mon === 12 && tag === 31) || (mon === 1 && tag === 1)) name = "silvester";
      else if (mon === 12 && tag === 13) name = "geburtstag";
    }
    if (!name) {
      let pool = ["nachmittag", "morgen", "abend", "nacht", "strand"];
      if (mon === 12) pool = pool.concat(["winter", "winter"]);
      const letzte = lies("lc_startSzene");
      const rest = pool.filter(n => n !== letzte);
      name = rest[Math.floor(Math.random() * rest.length)] || "nachmittag";
    }
    schreib("lc_startSzene", name);
    const sz = Object.assign({}, BASIS, SZENEN[name] || {}, { name });
    if (name === "silvester" && mon === 1) { sz.gruss = "🎆 Frohes neues Jahr! 🎆"; sz.banner = "Frohes neues Jahr!"; }
    return sz;
  }

  function niedrigUrl() { try { return new URLSearchParams(location.search).get("niedrig") === "1"; } catch (e) { return false; } }
  function glMoeglich() {
    const G = window.LC_GRAFIK;
    if (!window.THREE || !window.THREE.WebGLRenderer) return false;
    if (G && (G.wunsch === "einfach" || G.moeglich === false)) return false;
    return true;
  }

  function start() {
    const host = document.getElementById("login");
    if (!host) return;
    host.classList.remove("ohne3d");
    if (L) { L.layout(); return; }
    if (!glMoeglich()) { host.classList.add("ohne3d"); return; }
    try { L = baue(host); }
    catch (e) {
      try { console.info("LeonCity: Startbild ohne 3D (" + (e && e.message) + ")"); } catch (x) { }
      try { if (L) L.weg(); } catch (x) { }
      L = null; host.classList.add("ohne3d");
    }
  }
  function stop() {
    if (!L) return;
    const l = L; L = null;
    try { l.weg(); } catch (e) { }
  }

  function baue(host) {
    const THREE = window.THREE;
    const NIEDRIG = niedrigUrl();
    const weg = [];                                   // alles, was dispose() braucht
    const merk = x => { weg.push(x); return x; };
    const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
    const std = o => merk(new THREE.MeshStandardMaterial(o));
    const SZ = waehleSzene();
    const zz = Math.random;
    // Variation bei jedem Besuch: Kamera, Leons Bewegungen, Lambo-Platz, Surfbrett-Seite, Konfetti, Flugrichtung
    const LAMBO_PLAETZE = SZ.strand
      ? [{ x: 1.6, z: -3.6, r: 0.5 }, { x: -1.7, z: -3.5, r: -0.55 }]
      : [{ x: 1.25, z: -4.4, r: 0.42 }, { x: -1.35, z: -4.3, r: -0.45 }, { x: 1.55, z: -4.1, r: PI - 0.55 }, { x: 1.7, z: -4.6, r: 1.15 }];
    const LP = LAMBO_PLAETZE[Math.floor(zz() * LAMBO_PLAETZE.length)];
    const SEITE = LP.x > 0 ? 1 : -1;                  // Auto rechts -> Surfbrett links und umgekehrt
    const V = {
      richt: zz() < 0.5 ? 1 : -1, basis: (zz() - 0.5) * 0.18, tempo: 0.08 + zz() * 0.06, phase: zz() * TAU,
      hPhase: zz() * TAU, introSeite: zz() < 0.5 ? 1 : -1, introHoch: 1.4 + zz() * 1.8,
      konfetti: SZ.konfettiFarben || KONFETTI_SAETZE[Math.floor(zz() * KONFETTI_SAETZE.length)]
    };
    const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
    const listener = [];
    const an = (ziel, typ, fn, opt) => { ziel.addEventListener(typ, fn, opt); listener.push([ziel, typ, fn, opt]); };

    // ---------- Leinwand + Renderer ----------
    const cv = document.createElement("canvas");
    cv.className = "start3d"; cv.setAttribute("aria-hidden", "true");
    host.insertBefore(cv, host.firstChild);
    let renderer = null, ctxVerloren = false;
    const S = {
      host, cv, renderer: null, raf: 0, weg() {
        cancelAnimationFrame(S.raf); S.raf = 0;
        listener.forEach(([z, t, f, o]) => { try { z.removeEventListener(t, f, o); } catch (e) { } }); listener.length = 0;
        try { if (leon) leon.dispose(); } catch (e) { }
        try { if (lambo) lambo.dispose(); } catch (e) { }
        try { if (scene) scene.environment = null; } catch (e) { }
        weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) { } }); weg.length = 0;
        if (renderer) {
          try { renderer.renderLists && renderer.renderLists.dispose(); } catch (e) { }
          try { renderer.dispose(); } catch (e) { }
          try { renderer.forceContextLoss(); } catch (e) { }
        }
        renderer = null; S.renderer = null;
        if (cv.parentNode) cv.parentNode.removeChild(cv);
        if (gruss && gruss.parentNode) gruss.parentNode.removeChild(gruss);
        host.classList.remove("mit3d", "mit-gruss");
        host.removeAttribute("data-szene");
      }
    };
    let leon = null, lambo = null, scene = null, gruss = null;
    try { return aufbau(); } catch (e) { try { S.weg(); } catch (x) { } throw e; }
    function aufbau() {
    renderer = S.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: !NIEDRIG, alpha: false, powerPreference: "default" });
    if (!renderer.getContext()) throw new Error("kein WebGL");
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = SZ.belichtung;
    renderer.setClearColor(0xffe7a6, 1);
    const PR_MAX = NIEDRIG ? 1 : 1.5;
    let PR = Math.min(window.devicePixelRatio || 1, PR_MAX);
    an(cv, "webglcontextlost", e => { e.preventDefault(); ctxVerloren = true; host.classList.remove("mit3d"); });
    an(cv, "webglcontextrestored", () => { ctxVerloren = false; });

    scene = new THREE.Scene();
    host.setAttribute("data-szene", SZ.name);
    scene.fog = new THREE.Fog(lin(SZ.nebel), 160, 1200);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);

    // ---------- Himmel (Shader: Verlauf, Sonne, Strahlen) ----------
    const SONNE = v3(SZ.sonne).normalize();
    const himmelMat = merk(new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uT: { value: 0 }, uSonne: { value: SONNE }, uOben: { value: v3(SZ.oben) }, uMitte: { value: v3(SZ.mitte) }, uHor: { value: v3(SZ.hor) }, uUnten: { value: v3(SZ.unten) },
        uSonneF: { value: v3(SZ.sonneF) }, uSonneK: { value: SZ.sonneK }, uStrahl: { value: SZ.strahl }, uSterne: { value: SZ.sterne } },
      vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }",
      fragmentShader: [
        "uniform float uT; uniform vec3 uSonne; uniform vec3 uOben; uniform vec3 uMitte; uniform vec3 uHor; uniform vec3 uUnten; uniform vec3 uSonneF;",
        "uniform float uSonneK; uniform float uStrahl; uniform float uSterne; varying vec3 vD;",
        "float hash3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }",
        "void main(){",
        "  vec3 d = normalize(vD); float h = d.y;",
        "  vec3 oben = uOben, mitte = uMitte, hor = uHor, unten = uUnten;",
        "  vec3 c = h > 0.0 ? mix(mix(hor, mitte, smoothstep(0.0,0.07,h)), oben, smoothstep(0.07,0.45,h)) : mix(hor, unten, smoothstep(0.0,-0.2,h));",
        "  float s = max(dot(d, uSonne), 0.0);",
        "  float a = atan(d.x - uSonne.x, d.y - uSonne.y);",
        "  float strahl = 0.5 + 0.5 * sin(a * 14.0 + uT * 0.25);",
        "  c += uSonneF * pow(s, 10.0) * (0.16 + 0.14 * strahl * uStrahl) * uSonneK;",
        "  c += uSonneF * pow(s, 60.0) * 0.6 * uSonneK;",
        "  c = mix(c, vec3(1.0,0.99,0.93), smoothstep(0.9965,0.998,s) * step(0.01, uSonneK));",
        "  if (uSterne > 0.0) {",
        "    vec3 q = d * 160.0; vec3 id = floor(q); float hs = hash3(id);",
        "    float st = step(0.982, hs) * smoothstep(0.5, 0.1, length(fract(q) - 0.5)) * (0.55 + 0.45 * sin(uT * 2.2 + hs * 60.0));",
        "    c += mix(vec3(1.0,0.95,0.8), vec3(0.8,0.95,1.0), fract(hs * 7.0)) * st * uSterne * smoothstep(0.03, 0.3, h);",
        "  }",
        "  gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);",
        "}"].join("\n")
    }));
    const himmel = new THREE.Mesh(merk(new THREE.SphereGeometry(900, 32, 16)), himmelMat);
    himmel.frustumCulled = false; himmel.renderOrder = -10; scene.add(himmel);

    // Wolken: weiche Sprites (eine Textur, ein Material)
    const wolkeTex = merk(new THREE.CanvasTexture(leinwand(256, 128, (g, w, h) => {
      [[70, 80, 46], [120, 62, 58], [176, 78, 46], [128, 90, 52], [92, 92, 38], [160, 96, 36]].forEach(([x, y, r]) => {
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, "rgba(255,255,255,0.95)"); gr.addColorStop(0.6, "rgba(255,250,235,0.7)"); gr.addColorStop(1, "rgba(255,245,220,0)");
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      });
    })));
    wolkeTex.encoding = THREE.sRGBEncoding;
    const wolkeMat = merk(new THREE.SpriteMaterial({ map: wolkeTex, transparent: true, depthWrite: false, fog: false, opacity: SZ.wolken[1], color: lin(SZ.wolken[0]) }));
    const wolken = [[-260, 120, -640, 210], [120, 150, -700, 260], [330, 95, -600, 170], [-80, 200, -760, 200]].map(([x, y, z, s]) => {
      const sp = new THREE.Sprite(wolkeMat); sp.position.set(x, y, z); sp.scale.set(s, s * 0.45, 1); sp.userData.x0 = x; scene.add(sp); return sp;
    });

    // ---------- Licht ----------
    scene.add(new THREE.HemisphereLight(lin(SZ.hemi[0]), lin(SZ.hemi[1]), SZ.hemi[2] * (NIEDRIG ? 1.5 : 1)));
    const sonnenLicht = new THREE.DirectionalLight(lin(SZ.licht[0]), SZ.licht[1]); sonnenLicht.position.set(5 * V.richt, 9, 10); scene.add(sonnenLicht);
    const randLicht = new THREE.DirectionalLight(lin(SZ.rand[0]), SZ.rand[1]); randLicht.position.set(-6, 5, -9); scene.add(randLicht);

    // Umgebungs-Spiegelung (für Gold, Glas und den Lack des Lambos): kleine eigene Himmelskugel -> PMREM
    // (PMREM schreibt RGBE: darum linearToOutputTexel am Ende des Shaders, sonst wird alles schwarz)
    if (!NIEDRIG) try {
      const envS = new THREE.Scene();
      const envGeo = new THREE.SphereGeometry(50, 24, 12);
      const envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, uniforms: { uO: { value: v3(SZ.envOben) }, uH: { value: v3(SZ.envHor) } },
        vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: "uniform vec3 uO; uniform vec3 uH; varying vec3 vD; void main(){ float h = normalize(vD).y; vec3 c = h > 0.0 ? mix(uH, uO, h) : mix(vec3(0.95,0.95,0.9), vec3(0.2,0.7,0.7), min(1.0,-h*3.0)); c += vec3(1.0,0.95,0.8) * pow(max(dot(normalize(vD), normalize(vec3(0.3,0.5,0.8))),0.0), 30.0) * 2.0; gl_FragColor = linearToOutputTexel(vec4(c,1.0)); }"
      });
      envS.add(new THREE.Mesh(envGeo, envMat));
      const pm = new THREE.PMREMGenerator(renderer);
      const rt = merk(pm.fromScene(envS, 0.03, 0.1, 200));
      scene.environment = rt.texture;
      pm.dispose(); envGeo.dispose(); envMat.dispose();
    } catch (e) { }

    // ---------- Meer (Wellen im Vertex-Shader, Sonnenglitzer) ----------
    const meerGeo = merk(new THREE.PlaneGeometry(1400, 900, NIEDRIG ? 50 : 90, NIEDRIG ? 36 : 64));
    meerGeo.rotateX(-PI / 2); meerGeo.translate(0, 0, -430);
    const meerMat = merk(new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uSonne: { value: SONNE }, uCam: { value: new THREE.Vector3() }, uNah: { value: v3(SZ.meerNah) }, uFern: { value: v3(SZ.meerFern) }, uHor: { value: v3(SZ.meerHor) }, uGlanzF: { value: v3(SZ.glanzF) } },
      vertexShader: [
        "uniform float uT; varying vec3 vW; varying float vH;",
        "void main(){",
        "  vec3 p = position;",
        "  float d = clamp(length(p.xz) / 260.0, 0.0, 1.0);",
        "  float h = sin(p.x*0.11 + uT*1.1)*0.22 + sin(p.z*0.17 - uT*0.85)*0.18 + sin((p.x*0.7+p.z)*0.35 + uT*1.9)*0.07;",
        "  h *= mix(1.0, 2.5, d);",
        "  p.y += h; vH = h;",
        "  vec4 w = modelMatrix * vec4(p,1.0); vW = w.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * w;",
        "}"].join("\n"),
      fragmentShader: [
        "uniform float uT; uniform vec3 uSonne; uniform vec3 uCam; uniform vec3 uNah; uniform vec3 uFern; uniform vec3 uHor; uniform vec3 uGlanzF; varying vec3 vW; varying float vH;",
        "float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }",
        "void main(){",
        "  float dist = length(vW.xz - uCam.xz);",
        "  vec3 nah = uNah, fern = uFern, hor = uHor;",
        "  vec3 c = mix(nah, fern, smoothstep(10.0, 200.0, dist));",
        "  c += vec3(0.25,0.22,0.12) * smoothstep(0.08, 0.38, vH);",          // helle Wellenkämme
        "  vec3 v = normalize(vW - uCam);",
        "  vec2 sd = normalize(uSonne.xz);",
        "  float spur = pow(max(0.0, dot(normalize(v.xz), sd)), 30.0);",      // Sonnenpfad auf dem Wasser
        "  vec2 zelle = floor(vW.xz * vec2(0.9, 2.2) + vec2(uT*0.6, 0.0));",
        "  float fun = step(0.93, hash(zelle + floor(uT*3.0)));",
        "  c += uGlanzF * spur * (0.35 + fun * 1.4);",
        "  c += vec3(1.0) * fun * 0.25 * (1.0 - smoothstep(20.0, 120.0, dist));",
        "  c = mix(c, hor, smoothstep(140.0, 520.0, dist));",
        "  gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);",
        "}"].join("\n")
    }));
    const meer = new THREE.Mesh(meerGeo, meerMat); meer.position.y = SZ.strand ? -0.55 : -0.9; meer.frustumCulled = false; scene.add(meer);

    // ---------- Promenade ----------
    const plattenTex = merk(new THREE.CanvasTexture(SZ.strand ? leinwand(256, 256, (g, w, h) => {
      // goldener Sand mit Rippeln und ein paar bunten Muscheln
      g.fillStyle = "#ffdf8a"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(255,244,200,0.7)" : "rgba(255,200,90,0.35)"; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      g.strokeStyle = "rgba(255,240,190,0.9)"; g.lineWidth = 3;
      for (let y = 10; y < h; y += 26) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / 256 * TAU * 2) * 5); g.stroke(); }
      [["#ffb3cf", 60, 80], ["#ffffff", 190, 40], ["#9fe7ff", 150, 200]].forEach(([f, x, y]) => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, 6, 4, 0.5, 0, TAU); g.fill(); });
    }) : leinwand(256, 256, (g, w, h) => {
      g.fillStyle = "#fff7e6"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? "#c9f1ec" : "#fffaf0"; g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); }
      g.strokeStyle = "#f6dfa6"; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
      g.fillStyle = "#ffd75e"; g.beginPath(); g.arc(128, 128, 9, 0, TAU); g.fill();
    })));
    plattenTex.encoding = THREE.sRGBEncoding; plattenTex.wrapS = plattenTex.wrapT = THREE.RepeatWrapping; plattenTex.repeat.set(SZ.strand ? 32 : 53, SZ.strand ? 5 : 8);
    plattenTex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);
    const bodenGeo = merk(new THREE.PlaneGeometry(160, 24)); bodenGeo.rotateX(-PI / 2);
    const boden = new THREE.Mesh(bodenGeo, std({ map: plattenTex, roughness: 0.85, color: lin(SZ.strand ? "#ffe08a" : "#ffffff") }));
    boden.position.set(0, 0, 7.5); scene.add(boden);
    // Kante zum Meer: türkises Band + weiße Mauer, goldenes Geländer
    const kanteGeo = merk(mergeGeos([
      farbGeo(new THREE.BoxGeometry(160, 0.08, 0.5), 0, 0.0, -4.25, "#16b5b0"),
      farbGeo(new THREE.BoxGeometry(160, 1.2, 0.4), 0, -0.6, -4.6, "#ffffff"),
      farbGeo(new THREE.BoxGeometry(160, 0.06, 0.12), 0, 0.92, -4.4, "#ffc531"),
      farbGeo(new THREE.BoxGeometry(160, 0.04, 0.06), 0, 0.5, -4.4, "#ffe58a"),
      ...Array.from({ length: 41 }, (_, i) => farbGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.92, 6), -80 + i * 4, 0.46, -4.4, "#ffc531"))
    ]));
    const kanteMat = std({ vertexColors: true, roughness: 0.35, metalness: 0.35 });
    if (!SZ.strand) scene.add(new THREE.Mesh(kanteGeo, kanteMat));
    // Laternen an der Promenade (Pfosten im selben Material; das Leuchten machen die Lichtpunkte unten)
    const LATERNEN = [];
    if (SZ.laternen && !SZ.strand) {
      const t = [];
      for (let x = -36; x <= 36; x += 6) { t.push(farbGeo(new THREE.CylinderGeometry(0.05, 0.07, 2.6, 6), x + 1, 1.3, -4.15, "#ffffff")); t.push(farbGeo(new THREE.SphereGeometry(0.1, 10, 8), x + 1, 2.66, -4.15, "#ffe39a")); LATERNEN.push([x + 1, 2.68, -4.15]); }
      scene.add(new THREE.Mesh(merk(mergeGeos(t)), kanteMat));
    }
    // Strand: Sand fällt sanft ins Wasser, Schaumkante, Surfbrett und Sonnenschirm neben Leon
    let schaumMat = null;
    if (SZ.strand) {
      const hang = merk(new THREE.PlaneGeometry(160, 10, 1, 1)); hang.rotateX(-PI / 2);
      const pos = hang.attributes.position; for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); pos.setY(i, z < 0 ? -1.2 : 0); }
      hang.computeVertexNormals(); hang.translate(0, 0, -9.5);
      const sandMat = boden.material;
      scene.add(new THREE.Mesh(hang, sandMat));
      const schaumGeo = merk(new THREE.PlaneGeometry(160, 1.6, 1, 1)); schaumGeo.rotateX(-PI / 2);
      schaumMat = merk(new THREE.MeshBasicMaterial({ color: lin("#ffffff"), transparent: true, opacity: 0.6, depthWrite: false }));
      const schaum = new THREE.Mesh(schaumGeo, schaumMat); schaum.position.set(0, -0.5, -10.7); scene.add(schaum); schaum.userData.schaum = true; S.schaum = schaum;
      const brett = new THREE.Shape(); brett.moveTo(0, -0.95); brett.quadraticCurveTo(0.3, -0.7, 0.28, 0); brett.quadraticCurveTo(0.24, 0.8, 0, 1.0); brett.quadraticCurveTo(-0.24, 0.8, -0.28, 0); brett.quadraticCurveTo(-0.3, -0.7, 0, -0.95);
      const bg = new THREE.ExtrudeGeometry(brett, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 10 });
      const bpos = bg.attributes.position, bcol = new Float32Array(bpos.count * 3);
      const f1 = lin("#ff5d8f"), f2 = lin("#ffffff"), f3 = lin("#16b5b0");
      for (let i = 0; i < bpos.count; i++) { const y = bpos.getY(i), c = Math.abs(y - 0.1) < 0.12 ? f2 : y > 0.1 ? f1 : f3; bcol.set([c.r, c.g, c.b], i * 3); }
      bg.setAttribute("color", new THREE.BufferAttribute(bcol, 3));
      const surf = new THREE.Mesh(merk(bg), std({ vertexColors: true, roughness: 0.35, metalness: 0.05 }));
      surf.position.set(-0.8 * SEITE, 0.85, -1.5); surf.rotation.set(-0.12, 0.5 * SEITE, 0.18 * SEITE); scene.add(surf);
      const schirm = [];
      const dach = new THREE.ConeGeometry(1.5, 0.55, 12, 1, true); const dp = dach.attributes.position, dc = new Float32Array(dp.count * 3);
      const sf = ["#ff5d8f", "#ffffff", "#ffd23f", "#ffffff"].map(lin);
      for (let i = 0; i < dp.count; i++) { const a = Math.atan2(dp.getZ(i), dp.getX(i)); const c = sf[Math.floor(((a + PI) / TAU) * 12) % 4]; dc.set([c.r, c.g, c.b], i * 3); }
      dach.setAttribute("color", new THREE.BufferAttribute(dc, 3)); dach.translate(0, 2.25, 0); schirm.push(dach);
      schirm.push(farbGeo(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6), 0, 1.15, 0, "#ffffff"));
      const sm = new THREE.Mesh(merk(mergeGeos(schirm)), std({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }));
      sm.position.set(-1.6 * SEITE, 0, -3.6); sm.rotation.z = 0.08 * SEITE; scene.add(sm);
    }

    // Palmen (alle in einem InstancedMesh)
    const palmGeo = merk(palmeGeo());
    const palmMat = std({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
    const palmPos = [[-5.2, -3.4, 1.15, 0.3], [6.8, -3.5, 1.0, 2.1], [-12, -3.3, 1.2, 1.2], [14, -3.4, 1.1, 4], [-21, -3.4, 1.0, 2.6], [22, -3.4, 1.2, 0.9]];
    const palmen = new THREE.InstancedMesh(palmGeo, palmMat, palmPos.length);
    { const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
      palmPos.forEach(([x, z, sc, r], i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r); s.setScalar(sc); p.set(x, 0, z); m.compose(p, q, s); palmen.setMatrixAt(i, m); }); }
    scene.add(palmen);

    // ---------- Leon ----------
    const LEON_H = 1.4;
    const leonHalter = new THREE.Group(); scene.add(leonHalter);
    const LM = window.LC_MODELLE;
    if (LM && typeof LM.leon === "function") {
      leon = LM.leon({ srgb: true });
      const box = new THREE.Box3().setFromObject(leon), hh = box.max.y - box.min.y;
      if (hh > 0) leon.scale.multiplyScalar(LEON_H / hh);
      leonHalter.add(leon);
      leon.spiele("winken");   // erste Bewegung, danach PLAN
      try { leon.gesicht && leon.gesicht("lachen"); } catch (e) { }
    }
    leonHalter.position.set(0, 0, 0.4);

    // ---------- Hüseyins Lambo (genau wie im Spiel: LC_FAHRZEUG.lambo, flach auf 1,15 m) ----------
    const FZ = window.LC_FAHRZEUG;
    if (FZ && typeof FZ.lambo === "function") {
      try {
        lambo = FZ.lambo({ laenge: 4.5, detail: NIEDRIG ? "niedrig" : "hoch" });
        const bx = new THREE.Box3().setFromObject(lambo), hh = bx.max.y - Math.max(0, bx.min.y);
        if (hh > 1.2 && hh < 3) lambo.scale.y *= 1.15 / hh;
        lambo.licht(false);
        lambo.position.set(LP.x, 0, LP.z); lambo.rotation.y = LP.r;
        scene.add(lambo);
      } catch (e) { try { lambo && lambo.dispose(); } catch (x) { } lambo = null; }
    }

    // weiche Schatten unter Leon und dem Auto (türkis-getönt, nie schwarz)
    const schattenTex = merk(new THREE.CanvasTexture(leinwand(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 62); gr.addColorStop(0, "rgba(10,90,88,0.5)"); gr.addColorStop(0.55, "rgba(10,90,88,0.22)"); gr.addColorStop(1, "rgba(10,90,88,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    })));
    const schattenMat = merk(new THREE.MeshBasicMaterial({ map: schattenTex, transparent: true, depthWrite: false, fog: false }));
    const schGeo = merk(new THREE.PlaneGeometry(1, 1)); schGeo.rotateX(-PI / 2);
    const leonSchatten = new THREE.Mesh(schGeo, schattenMat); leonSchatten.scale.set(0.9, 1, 0.9); leonSchatten.position.set(0, 0.01, 0.4); scene.add(leonSchatten);
    if (lambo) { const s2 = new THREE.Mesh(schGeo, schattenMat); s2.scale.set(5.6, 1, 2.9); s2.rotation.y = lambo.rotation.y + PI / 2; s2.position.set(lambo.position.x, 0.012, lambo.position.z); scene.add(s2); }

    // ---------- Skyline über dem Wasser ----------
    const goldTex = merk(new THREE.CanvasTexture(leinwand(64, 256, (g, w, h) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) { g.fillStyle = "#fff9e8"; g.fillRect(0, y, w, 3); g.fillStyle = "#d8b25a"; g.fillRect(0, y + 6, w, 1); }
      for (let x = 0; x < w; x += 16) { g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(x, 0, 2, h); }
    })));
    goldTex.encoding = THREE.sRGBEncoding; goldTex.wrapS = goldTex.wrapT = THREE.RepeatWrapping;
    const goldMat = std({ color: lin("#ffbb22"), map: goldTex, metalness: NIEDRIG ? 0.2 : 0.55, roughness: 0.3, emissive: lin("#ffa000"), emissiveIntensity: 0.3 * SZ.goldGlut, fog: false, envMapIntensity: 1.2 });
    const goldGlanz = std({ color: lin("#ffd34d"), metalness: NIEDRIG ? 0.25 : 0.85, roughness: 0.2, emissive: lin("#ffbf2e"), emissiveIntensity: 0.35 * SZ.goldGlut, envMapIntensity: 1.5 });
    // Mega-Turm: drei Flügel (Y-Form) mit Rücksprüngen, Mittelkern und goldene Nadel
    const TURM = new THREE.Vector3(-34, -0.9, -330);
    let showMat = null;
    {
      const teile = [], spitzT = [];
      const H = 112;
      for (let f = 0; f < 3; f++) {
        const a = f * TAU / 3 + 0.3;
        [[0, 0.62, 13], [0.62, 0.8, 10], [0.8, 0.9, 7]].forEach(([y0, y1, len], k) => {
          const g = new THREE.BoxGeometry(9 - k * 1.6, (y1 - y0) * H, len);
          scaleUV(g, 1, (y1 - y0) * H / 12);
          g.translate(0, (y0 + y1) / 2 * H, len / 2 + 2); g.rotateY(a); teile.push(g);
        });
      }
      const kern = new THREE.CylinderGeometry(4.5, 6.5, H * 1.0, 12, 1); scaleUV(kern, 3, H / 12); kern.translate(0, H * 0.5, 0); teile.push(kern);
      const turmGeo = merk(mergeGeos(teile));
      const t1 = new THREE.Mesh(turmGeo, goldMat); t1.position.copy(TURM); scene.add(t1);
      spitzT.push(new THREE.CylinderGeometry(2.2, 4.6, 18, 12).translate(0, H + 9, 0));
      spitzT.push(new THREE.CylinderGeometry(0.35, 2.2, 34, 10).translate(0, H + 18 + 17, 0));
      spitzT.push(new THREE.SphereGeometry(1.4, 12, 8).translate(0, H + 53, 0));
      for (let i = 0; i < 3; i++) spitzT.push(new THREE.TorusGeometry(5.2 - i * 0.8, 0.5, 6, 24).rotateX(PI / 2).translate(0, H * (0.62 + i * 0.12) + 0.5, 0));
      const t2 = new THREE.Mesh(merk(mergeGeos(spitzT)), goldGlanz); t2.position.copy(TURM); scene.add(t2);
      if (SZ.turmShow > 0) {
        // Lichtshow: dieselbe Turm-Geometrie noch einmal, leicht größer, additiv: steigende Farbbänder,
        // kreisende Lichtstreifen und ein Farbpuls, die sich langsam abwechseln (ein Draw Call)
        showMat = merk(new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, fog: false,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
          uniforms: { uT: { value: 0 }, uK: { value: SZ.turmShow } },
          vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader: [
            "uniform float uT; uniform float uK; varying vec3 vP;",
            "void main(){",
            "  float y = vP.y / 112.0, w = atan(vP.z, vP.x);",
            "  vec3 farbe = 0.55 + 0.45 * cos(6.2832 * (y * 0.7 - uT * 0.09 + vec3(0.0, 0.33, 0.67)));",
            "  float baender = smoothstep(0.25, 0.5, fract(y * 7.0 - uT * 0.55)) * smoothstep(0.75, 0.5, fract(y * 7.0 - uT * 0.55));",
            "  float streifen = pow(0.5 + 0.5 * sin(w * 3.0 + uT * 1.4), 8.0);",
            "  float puls = 0.5 + 0.5 * sin(uT * 2.2 - y * 9.0);",
            "  float m = uT * 0.18; float k1 = 0.5 + 0.5 * sin(m), k2 = 0.5 + 0.5 * sin(m + 2.1), k3 = 0.5 + 0.5 * sin(m + 4.2);",
            "  float a = clamp((baender * k1 + streifen * k2 * 0.9 + puls * k3 * 0.4) * 0.7 + 0.1, 0.0, 0.85) * uK;",
            "  gl_FragColor = vec4(mix(farbe, vec3(1.0), 0.15), a);",
            "}"].join("\n")
        }));
        const show = new THREE.Mesh(turmGeo, showMat); show.position.copy(TURM); show.scale.setScalar(1.006); scene.add(show);
      }
    }
    // Scheinwerfer von der Turmspitze (Nacht/Party): kreisende Lichtkegel, ein InstancedMesh
    let strahler = null, strahlMat = null;
    if (SZ.strahler) {
      const g = merk(new THREE.CylinderGeometry(9, 0.4, 170, 16, 1, true).translate(0, 85, 0));
      strahlMat = merk(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        vertexShader: "varying float vV; void main(){ vV = uv.y; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }",
        fragmentShader: "varying float vV; void main(){ float a = pow(1.0 - vV, 1.3) * 0.24; gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a, a); }"
      }));
      strahler = new THREE.InstancedMesh(g, strahlMat, NIEDRIG ? 2 : 4); strahler.frustumCulled = false; scene.add(strahler);
    }
    // weitere Hochhäuser (zwei InstancedMeshes: eckig und rund, je ein Draw Call)
    const fensterTex = merk(new THREE.CanvasTexture(leinwand(32, 128, (g, w, h) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      for (let y = 4; y < h - 4; y += 8) { g.fillStyle = "rgba(60,150,190,0.28)"; g.fillRect(2, y, w - 4, 4); }
      g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(0, 0, w, 3);
    })));
    fensterTex.encoding = THREE.sRGBEncoding;
    const hausMat = std({ color: lin("#ffffff"), map: fensterTex, roughness: 0.5, metalness: 0.1, envMapIntensity: 0.6 });
    if (SZ.fenster > 0) {
      // erste Lichter in den Fenstern (warm, nie dunkel)
      const lichtTex = merk(new THREE.CanvasTexture(leinwand(32, 128, (g, w, h) => {
        g.fillStyle = "#000000"; g.fillRect(0, 0, w, h);
        for (let y = 4; y < h - 4; y += 8) for (let x = 2; x < w - 2; x += 6) { if (Math.random() < 0.55) { g.fillStyle = Math.random() < 0.7 ? "#ffd98a" : "#fff4d0"; g.fillRect(x, y, 4, 4); } }
      })));
      lichtTex.encoding = THREE.sRGBEncoding;
      hausMat.emissive = lin("#ffffff"); hausMat.emissiveMap = lichtTex; hausMat.emissiveIntensity = SZ.fenster;
    }
    const HAUS_F = ["#ffffff", "#5fd8d2", "#ffe08a", "#ffb3cf", "#9fe7ff", "#ffffff", "#7be0c8", "#ffc8a8"];
    const eckig = [], rund = [];
    { let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 26; i++) {
        const x = -230 + i * 18 + r() * 8, z = -300 - r() * 80;
        if (Math.abs(x - TURM.x) < 18) continue;
        const h = 16 + r() * 46 * (1 - Math.abs(x) / 320);
        (i % 3 === 1 ? rund : eckig).push([x, z, 7 + r() * 7, h, HAUS_F[i % HAUS_F.length], r() * PI]);
      } }
    function instanzen(geo, liste) {
      const im = new THREE.InstancedMesh(geo, hausMat, liste.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
      liste.forEach(([x, z, b, h, f, ry], i) => { q.setFromAxisAngle(Y, ry); sc.set(b, h, b); p.set(x, -0.9, z); m.compose(p, q, sc); im.setMatrixAt(i, m); im.setColorAt(i, lin(f)); });
      im.instanceColor.needsUpdate = true; scene.add(im); return im;
    }
    const boxG = merk(new THREE.BoxGeometry(1, 1, 1)); boxG.translate(0, 0.5, 0);
    const zylG = merk(new THREE.CylinderGeometry(0.5, 0.5, 1, 14)); zylG.translate(0, 0.5, 0);
    instanzen(boxG, eckig); instanzen(zylG, rund);
    // Segel-Hotel (weißes Segel, goldener Mast) – rechts vom Turm
    {
      const form = new THREE.Shape(); form.moveTo(0, 0); form.quadraticCurveTo(26, 40, 4, 95); form.lineTo(0, 95); form.lineTo(0, 0);
      const segel = new THREE.ExtrudeGeometry(form, { depth: 10, bevelEnabled: false, curveSegments: 10 }); segel.translate(0, 0, -5);
      const segelM = new THREE.Mesh(merk(segel), std({ color: lin("#ffffff"), roughness: 0.3, metalness: 0.1, emissive: lin("#fff3d0"), emissiveIntensity: 0.12 }));
      segelM.position.set(62, -0.9, -340); segelM.rotation.y = -0.9; scene.add(segelM);
    }

    // ---------- Riesenrad (dreht sich) ----------
    const RAD = { x: 34, y: 22, z: -170, r: 18 };
    const radGruppe = new THREE.Group(); radGruppe.position.set(RAD.x, RAD.y - 0.9, RAD.z); radGruppe.rotation.y = -0.35; scene.add(radGruppe);
    const radDreh = new THREE.Group(); radGruppe.add(radDreh);
    {
      const r = RAD.r, t = [];
      [-1.2, 1.2].forEach(z => { t.push(new THREE.TorusGeometry(r, 0.45, 6, 64).translate(0, 0, z)); t.push(new THREE.TorusGeometry(r * 0.55, 0.3, 6, 40).translate(0, 0, z)); });
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, g = new THREE.CylinderGeometry(0.16, 0.16, r, 4); g.translate(0, r / 2, 0); g.rotateZ(a); t.push(g.clone().translate(0, 0, 1.2)); t.push(g.translate(0, 0, -1.2)); }
      t.push(new THREE.CylinderGeometry(1.6, 1.6, 3.4, 16).rotateX(PI / 2));
      radDreh.add(new THREE.Mesh(merk(mergeGeos(t)), goldGlanz));
      const bein = [];
      [-1, 1].forEach(sx => [-1, 1].forEach(sz => { const g = new THREE.CylinderGeometry(0.5, 0.8, RAD.y + 2, 6); g.translate(0, -(RAD.y + 2) / 2, 0); g.rotateZ(sx * 0.42); g.rotateX(sz * 0.08); g.translate(0, 0, sz * 3); bein.push(g); }));
      bein.push(new THREE.CylinderGeometry(9, 10, 1.5, 20).translate(0, -RAD.y + 0.2, 0));
      radGruppe.add(new THREE.Mesh(merk(mergeGeos(bein)), std({ color: lin("#ffffff"), roughness: 0.4, metalness: 0.2 })));
    }
    const GONDELN = 16;
    const gondelGeo = merk(mergeGeos([farbGeo(new THREE.CylinderGeometry(1.5, 1.2, 2.2, 10), 0, -1.6, 0, "#ffffff"), farbGeo(new THREE.ConeGeometry(1.8, 0.9, 10), 0, -0.25, 0, "#ffd23f")]));
    const gondelMat = std({ vertexColors: true, roughness: 0.4, metalness: 0.1, emissive: lin("#ffffff"), emissiveIntensity: 0.06 + SZ.radLicht * 0.35 });
    const gondeln = new THREE.InstancedMesh(gondelGeo, gondelMat, GONDELN);
    const G_FARBEN = ["#ff7fb0", "#4fe0d8", "#ffd84a", "#b48cff", "#7fd6ff", "#5fd36b", "#ff9f43", "#ffffff"];
    for (let i = 0; i < GONDELN; i++) gondeln.setColorAt(i, lin(G_FARBEN[i % G_FARBEN.length]));
    gondeln.instanceColor.needsUpdate = true; gondeln.frustumCulled = false; radGruppe.add(gondeln);
    const m4 = new THREE.Matrix4();
    function radUpdate(t) {
      const w = t * 0.09; radDreh.rotation.z = w;
      for (let i = 0; i < GONDELN; i++) { const a = i / GONDELN * TAU + w; m4.makeTranslation(Math.cos(a) * RAD.r, Math.sin(a) * RAD.r, 0); gondeln.setMatrixAt(i, m4); }
      gondeln.instanceMatrix.needsUpdate = true;
    }

    // ---------- Segelboote und Jacht (ein InstancedMesh) ----------
    const bootGeo = merk(bootGeoBauen());
    const bootMat = std({ vertexColors: true, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide });
    const BOOTE = [{ x: -40, z: -60, v: 1.6, s: 1.5, f: "#ff5d8f" }, { x: 30, z: -95, v: -1.2, s: 2.2, f: "#16b5b0" }, { x: -110, z: -130, v: 1.0, s: 2.6, f: "#ffc531" }, { x: 120, z: -60, v: -1.4, s: 1.6, f: "#b48cff" }];
    if (SZ.strand) BOOTE.forEach((b, i) => { b.z = -24 - i * 9; b.s *= 0.8; });
    const boote = new THREE.InstancedMesh(bootGeo, bootMat, BOOTE.length);
    boote.frustumCulled = false; scene.add(boote);
    const bq = new THREE.Quaternion(), be = new THREE.Euler(), bs = new THREE.Vector3(), bp = new THREE.Vector3();
    function booteUpdate(t) {
      BOOTE.forEach((b, i) => {
        let x = b.x + b.v * t; x = ((x + 180) % 360 + 360) % 360 - 180;
        const wog = Math.sin(t * 1.3 + i * 2);
        be.set(wog * 0.04, b.v > 0 ? PI / 2 : -PI / 2, Math.sin(t * 1.1 + i) * 0.06); bq.setFromEuler(be);
        bp.set(x, meer.position.y + wog * 0.12, b.z); bs.setScalar(b.s); m4.compose(bp, bq, bs); boote.setMatrixAt(i, m4);
      });
      boote.instanceMatrix.needsUpdate = true;
    }

    // ---------- Möwen (Flügelschlag im Shader, ein Draw Call) ----------
    const MOEWEN = NIEDRIG ? 5 : 8;
    const moeweGeo = merk(moeweGeoBauen());
    const moeweMat = merk(new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { uT: { value: 0 } },
      vertexShader: [
        "uniform float uT; varying float vS;",
        "void main(){",
        "  vec3 p = position; float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.11;",
        "  float w = abs(p.x); p.y += w * w * 0.9 * sin(uT * 7.0 + ph) ; vS = w;",
        "  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);",
        "}"].join("\n"),
      fragmentShader: "varying float vS; void main(){ vec3 c = mix(vec3(1.0), vec3(0.62,0.74,0.78), smoothstep(0.9, 1.25, vS)); gl_FragColor = vec4(c, 1.0); }"
    }));
    const moewen = new THREE.InstancedMesh(moeweGeo, moeweMat, MOEWEN); moewen.frustumCulled = false; scene.add(moewen);
    const MW = Array.from({ length: MOEWEN }, (_, i) => ({ cx: -10 + (i % 4) * 9, cy: 6 + (i % 3) * 2.2, cz: -14 - (i % 5) * 5, r: 5 + (i % 3) * 3, v: 0.25 + (i % 4) * 0.06, ph: i * 1.7, s: 0.7 + (i % 3) * 0.15 }));
    function moewenUpdate(t) {
      MW.forEach((m, i) => {
        const a = m.ph + t * m.v * (i % 2 ? 1 : -1);
        bp.set(m.cx + Math.cos(a) * m.r, m.cy + Math.sin(t * 0.7 + i) * 0.6, m.cz + Math.sin(a) * m.r * 0.5);
        const dx = -Math.sin(a) * (i % 2 ? 1 : -1), dz = Math.cos(a) * 0.5 * (i % 2 ? 1 : -1);
        be.set(0, Math.atan2(dx, dz), Math.sin(t + i) * 0.15); bq.setFromEuler(be); bs.setScalar(m.s); m4.compose(bp, bq, bs); moewen.setMatrixAt(i, m4);
      });
      moewen.instanceMatrix.needsUpdate = true;
    }

    // ---------- Konfetti + Glitzer (Punkte, Bewegung komplett im Shader) ----------
    const KONF = SZ.schnee ? (NIEDRIG ? 90 : 220) : SZ.konfetti || SZ.konfettiFarben ? (NIEDRIG ? 70 : SZ.konfettiStoss ? 90 : 150) : 0;
    const konfGeo = merk(new THREE.BufferGeometry());
    {
      const p = new Float32Array(KONF * 3), c = new Float32Array(KONF * 3), r = new Float32Array(KONF * 2);
      const F = (SZ.schnee ? ["#ffffff", "#f4fbff", "#fffbe8"] : V.konfetti).map(h => new THREE.Color(h));
      for (let i = 0; i < KONF; i++) {
        p[i * 3] = (Math.random() - 0.5) * (SZ.schnee ? 22 : 16); p[i * 3 + 1] = Math.random() * 8; p[i * 3 + 2] = -4 + Math.random() * 9;
        const f = F[i % F.length]; c[i * 3] = f.r; c[i * 3 + 1] = f.g; c[i * 3 + 2] = f.b;
        r[i * 2] = Math.random(); r[i * 2 + 1] = 0.5 + Math.random();
      }
      konfGeo.setAttribute("position", new THREE.BufferAttribute(p, 3));
      konfGeo.setAttribute("farbe", new THREE.BufferAttribute(c, 3));
      konfGeo.setAttribute("zufall", new THREE.BufferAttribute(r, 2));
    }
    const konfMat = merk(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uPx: { value: 1 }, uSchnee: { value: SZ.schnee ? 1 : 0 } },
      vertexShader: [
        "uniform float uT; uniform float uPx; uniform float uSchnee; attribute vec3 farbe; attribute vec2 zufall; varying vec3 vC; varying float vR; varying float vA;",
        "void main(){",
        "  vec3 p = position; float sp = zufall.y * mix(1.0, 0.45, uSchnee);",
        "  p.y = 8.0 - mod(8.0 - p.y + uT * 0.55 * sp, 8.5);",
        "  p.x += sin(uT * 1.3 * sp + zufall.x * 30.0) * 0.5; p.z += cos(uT * 0.9 + zufall.x * 20.0) * 0.3;",
        "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
        "  gl_Position = projectionMatrix * mv;",
        "  gl_PointSize = min(uPx * 90.0 * (0.6 + 0.4 * zufall.y) * (1.0 + uSchnee * 0.5) / -mv.z, uPx * 20.0);",
        "  vC = farbe; vR = uT * 3.0 * sp + zufall.x * 6.28; vA = smoothstep(-0.3, 0.6, p.y) * smoothstep(8.0, 6.5, p.y);",
        "}"].join("\n"),
      fragmentShader: [
        "uniform float uSchnee; varying vec3 vC; varying float vR; varying float vA;",
        "void main(){",
        "  if (uSchnee > 0.5) { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(vC, vA * smoothstep(0.5, 0.15, r) * 0.95); return; }",
        "  vec2 q = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); q = vec2(c*q.x - s*q.y, s*q.x + c*q.y);",
        "  float flip = abs(sin(vR * 1.7)) * 0.75 + 0.25;",
        "  if (abs(q.x) > 0.42 || abs(q.y) > 0.2 * flip + 0.03) discard;",
        "  gl_FragColor = vec4(vC * (0.85 + 0.15 * flip), vA);",
        "}"].join("\n")
    }));
    const konfetti = new THREE.Points(konfGeo, konfMat); konfetti.frustumCulled = false; if (KONF) scene.add(konfetti);

    // ---------- Lichterketten: Riesenrad, Laternen, Palmen (ein Punkte-System, funkelt im Shader) ----------
    const LI = [];   // [x, y, z, farbe, groesse]
    if (SZ.radLicht > 0) {
      radGruppe.updateMatrixWorld(true);
      const n = NIEDRIG ? 28 : 48, vv = new THREE.Vector3(), farben = ["#fff3b0", "#ff9fd0", "#9ff3ff", "#ffe066"];
      for (let i = 0; i < n; i++) { const a = i / n * TAU; [-1.9, 1.9].forEach((z, k) => { if (k && NIEDRIG) return; vv.set(Math.cos(a) * (RAD.r + 0.5), Math.sin(a) * (RAD.r + 0.5), z).applyMatrix4(radGruppe.matrixWorld); LI.push([vv.x, vv.y, vv.z, farben[i % 4], 2.6 * SZ.radLicht]); }); }
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; vv.set(Math.cos(a) * RAD.r * 0.55, Math.sin(a) * RAD.r * 0.55, 1.9).applyMatrix4(radGruppe.matrixWorld); LI.push([vv.x, vv.y, vv.z, "#ffffff", 1.0]); }
    }
    LATERNEN.forEach(([x, y, z]) => LI.push([x, y, z, "#ffe7a0", 0.16]));
    if (SZ.palmLichter) {
      const farben = ["#ff5d5d", "#ffd23f", "#5fd36b", "#4fc3ff", "#ff7fb0", "#ffffff"];
      palmPos.forEach(([px, pz, sc, r]) => {
        const n = NIEDRIG ? 10 : 18, cr = Math.cos(r), sr = Math.sin(r);
        for (let k = 0; k < n; k++) {
          const f = k / n, a = f * TAU * 3.2, lx = Math.pow(f, 2) * 0.9 * sc + Math.cos(a) * 0.22 * sc, lz = Math.sin(a) * 0.22 * sc, y = f * 5.0 * sc;
          LI.push([px + lx * cr + lz * sr, y + 0.2, pz - lx * sr + lz * cr, farben[k % farben.length], 0.07]);
        }
      });
    }
    let lichterMat = null;
    if (LI.length) {
      const g = merk(new THREE.BufferGeometry()), p = new Float32Array(LI.length * 3), c = new Float32Array(LI.length * 3), z2 = new Float32Array(LI.length * 2);
      LI.forEach(([x, y, z, f, gr], i) => { p.set([x, y, z], i * 3); const cc = new THREE.Color(f); c.set([cc.r, cc.g, cc.b], i * 3); z2.set([zz() * 10, gr], i * 2); });
      g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("farbe", new THREE.BufferAttribute(c, 3)); g.setAttribute("zufall", new THREE.BufferAttribute(z2, 2));
      lichterMat = merk(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
        vertexShader: [
          "uniform float uT; uniform float uPx; attribute vec3 farbe; attribute vec2 zufall; varying vec3 vC; varying float vA;",
          "void main(){",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;",
          "  vA = 0.65 + 0.35 * sin(uT * 3.0 + zufall.x * 6.0); vC = farbe;",
          "  gl_PointSize = clamp(uPx * 900.0 * zufall.y / -mv.z, 2.0 * uPx, 34.0 * uPx);",
          "}"].join("\n"),
        fragmentShader: "varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = (smoothstep(1.0, 0.0, r) * 0.6 + smoothstep(0.35, 0.0, r)) * vA; if (a < 0.01) discard; gl_FragColor = vec4(mix(vC, vec3(1.0), smoothstep(0.3, 0.0, r)) * a, a); }"
      }));
      const lp = new THREE.Points(g, lichterMat); lp.frustumCulled = false; scene.add(lp);
    }

    // ---------- Feuerwerk über dem Turm (komplett im Shader: Aufstieg, Explosion, Schwerkraft, Verglühen) ----------
    let fwMat = null;
    if (SZ.feuerwerk > 0) {
      const NB = NIEDRIG ? Math.min(4, SZ.feuerwerk) : SZ.feuerwerk, PB = NIEDRIG ? 32 : 56, n = NB * PB;
      const g = merk(new THREE.BufferGeometry()), p = new Float32Array(n * 3), rd = new Float32Array(n * 3), inf = new Float32Array(n * 2);
      for (let b = 0; b < NB; b++) for (let k = 0; k < PB; k++) {
        const i = b * PB + k, u = zz() * 2 - 1, a = zz() * TAU, rr = Math.sqrt(1 - u * u), sc = 0.75 + zz() * 0.25;
        rd.set([rr * Math.cos(a) * sc, u * sc, rr * Math.sin(a) * sc], i * 3); inf.set([b, zz()], i * 2);
      }
      g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("richt", new THREE.BufferAttribute(rd, 3)); g.setAttribute("info", new THREE.BufferAttribute(inf, 2));
      fwMat = merk(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uT: { value: 0 }, uPx: { value: 1 }, uMitte: { value: new THREE.Vector3(TURM.x + 30, 58, TURM.z + 70) }, uNB: { value: NB } },
        vertexShader: [
          "uniform float uT; uniform float uPx; uniform vec3 uMitte; uniform float uNB; attribute vec3 richt; attribute vec2 info; varying vec3 vC; varying float vA;",
          "float h1(float x){ return fract(sin(x * 91.17) * 43758.5453); }",
          "void main(){",
          "  float per = 3.4, b = info.x; float t = uT + b * per / uNB * 1.13 + b * 0.37;",
          "  float cyc = floor(t / per), k = fract(t / per), sd = cyc * 7.31 + b * 3.17;",
          "  vec3 c = uMitte + vec3((h1(sd) - 0.5) * 150.0, h1(sd + 1.3) * 38.0, (h1(sd + 2.1) - 0.5) * 60.0);",
          "  vC = 0.55 + 0.45 * cos(6.2832 * (h1(sd + 4.2) + vec3(0.0, 0.33, 0.67))); vC = mix(vC, vec3(1.0), 0.25);",
          "  vec3 pos; float gr;",
          "  if (k < 0.22) { float e = k / 0.22; pos = c - vec3(0.0, (1.0 - e) * 55.0, 0.0); gr = 0.6; vA = info.y < 0.08 ? 1.0 : 0.0; vC = vec3(1.0, 0.9, 0.7); }",
          "  else { float e = (k - 0.22) / 0.78; float r = (1.0 - pow(1.0 - e, 3.0)) * 46.0 * (0.6 + 0.4 * h1(sd + 5.0)); pos = c + richt * r - vec3(0.0, e * e * 18.0, 0.0); gr = 1.0 + 0.5 * (1.0 - e); vA = (1.0 - e) * (0.75 + 0.25 * sin(uT * 30.0 + info.y * 50.0)); }",
          "  vec4 mv = modelViewMatrix * vec4(pos, 1.0); gl_Position = projectionMatrix * mv;",
          "  gl_PointSize = clamp(uPx * 4200.0 * gr / -mv.z, 2.0 * uPx, 30.0 * uPx);",
          "}"].join("\n"),
        fragmentShader: "varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = (smoothstep(1.0, 0.0, r) * 0.55 + smoothstep(0.3, 0.0, r)) * vA; if (a < 0.01) discard; gl_FragColor = vec4(mix(vC, vec3(1.0), smoothstep(0.25, 0.0, r)) * a, a); }"
      }));
      const fw = new THREE.Points(g, fwMat); fw.frustumCulled = false; scene.add(fw);
    }

    // ---------- Gruß über dem Logo (besondere Tage) ----------
    if (SZ.gruss) {
      const kopf = host.querySelector(".start-kopf");
      if (kopf) { gruss = document.createElement("p"); gruss.className = "start-gruss"; gruss.textContent = SZ.gruss; kopf.appendChild(gruss); host.classList.add("mit-gruss"); }
    }

    const GLZ = NIEDRIG ? 40 : 90;
    const glzGeo = merk(new THREE.BufferGeometry());
    {
      const p = new Float32Array(GLZ * 3), r = new Float32Array(GLZ * 2);
      for (let i = 0; i < GLZ; i++) {
        let x, y, z, gr;
        if (i < GLZ * 0.35) { const a = Math.random() * TAU, h = Math.random(); x = TURM.x + Math.cos(a) * 9; y = TURM.y + h * 210; z = TURM.z + Math.sin(a) * 9 + 10; gr = 2.2; }
        else if (i < GLZ * 0.6) { const a = Math.random() * TAU; x = RAD.x + Math.cos(a) * RAD.r; y = RAD.y + Math.sin(a) * RAD.r; z = RAD.z + 3; gr = 1.8; }
        else { x = (Math.random() - 0.5) * 9 + 0.8; y = 0.3 + Math.random() * 3.2; z = -2.5 + Math.random() * 4.5; gr = 0.09; }
        p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; r[i * 2] = Math.random() * 10; r[i * 2 + 1] = gr;
      }
      glzGeo.setAttribute("position", new THREE.BufferAttribute(p, 3));
      glzGeo.setAttribute("zufall", new THREE.BufferAttribute(r, 2));
    }
    const glzMat = merk(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
      vertexShader: [
        "uniform float uT; uniform float uPx; attribute vec2 zufall; varying float vA;",
        "void main(){",
        "  vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;",
        "  float k = 0.5 + 0.5 * sin(uT * (1.5 + fract(zufall.x) * 2.0) + zufall.x * 7.0); vA = k * k;",
        "  gl_PointSize = clamp(uPx * 300.0 * zufall.y * (0.5 + 0.5 * vA) / -mv.z, 0.0, 64.0 * uPx);",
        "}"].join("\n"),
      fragmentShader: [
        "varying float vA;",
        "void main(){",
        "  vec2 q = abs(gl_PointCoord - 0.5) * 2.0;",
        "  float stern = max(0.0, 1.0 - q.x * 6.0 - q.y * 0.9) + max(0.0, 1.0 - q.y * 6.0 - q.x * 0.9);",
        "  float kern = max(0.0, 1.0 - length(q) * 2.2);",
        "  float a = (stern * 0.9 + kern) * vA; if (a < 0.01) discard;",
        "  gl_FragColor = vec4(vec3(1.0, 0.95, 0.75) * a, a);",
        "}"].join("\n")
    }));
    const glitzer = new THREE.Points(glzGeo, glzMat); glitzer.frustumCulled = false; scene.add(glitzer);


    // ---------- Goldfunken: kleine Sterne steigen langsam hinter Leon auf (Morgen, Geburtstag, Spektakel) ----------
    let funkMat = null;
    if (SZ.funken > 0) {
      const n = NIEDRIG ? Math.ceil(SZ.funken / 2) : SZ.funken;
      const g = merk(new THREE.BufferGeometry()), p = new Float32Array(n * 3), r = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        p.set([(zz() - 0.5) * 18, zz() * 9, -3 - zz() * 11], i * 3);
        r.set([zz() * 10, 0.6 + zz() * 0.8], i * 2);
      }
      g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("zufall", new THREE.BufferAttribute(r, 2));
      funkMat = merk(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
        vertexShader: [
          "uniform float uT; uniform float uPx; attribute vec2 zufall; varying float vA;",
          "void main(){",
          "  vec3 p = position; p.y = mod(p.y + uT * 0.45 * zufall.y, 9.0) - 0.3;",
          "  p.x += sin(uT * 0.7 + zufall.x * 5.0) * 0.6;",
          "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
          "  float k = 0.55 + 0.45 * sin(uT * 3.0 + zufall.x * 9.0);",
          "  vA = k * smoothstep(-0.3, 1.2, p.y) * smoothstep(8.7, 6.5, p.y);",
          "  gl_PointSize = clamp(uPx * 420.0 * zufall.y / -mv.z, 3.0 * uPx, 34.0 * uPx);",
          "}"].join("\n"),
        fragmentShader: [
          "varying float vA;",
          "void main(){",
          "  vec2 q = abs(gl_PointCoord - 0.5) * 2.0;",
          "  float stern = max(0.0, 1.0 - q.x * 5.0 - q.y * 0.8) + max(0.0, 1.0 - q.y * 5.0 - q.x * 0.8);",
          "  float kern = max(0.0, 1.0 - length(q) * 1.8);",
          "  float a = (stern * 0.8 + kern * 1.2) * vA; if (a < 0.01) discard;",
          "  gl_FragColor = vec4(mix(vec3(1.0, 0.78, 0.25), vec3(1.0, 0.98, 0.85), kern) * a, a);",
          "}"].join("\n")
      }));
      const fp = new THREE.Points(g, funkMat); fp.frustumCulled = false; scene.add(fp);
    }

    // ---------- Konfetti-Kanonen: links und rechts von Leon, abwechselnd ein bunter Stoß (Feiertage) ----------
    let stossMat = null;
    if (SZ.konfettiStoss) {
      const proK = NIEDRIG ? 36 : 70, n = proK * 2, F = V.konfetti.map(h => new THREE.Color(h));
      const g = merk(new THREE.BufferGeometry()), p = new Float32Array(n * 3), v = new Float32Array(n * 3), c = new Float32Array(n * 3), r = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const seite = i < proK ? -1 : 1;
        p.set([seite * 2.4, 0.15, -1.6], i * 3);
        v.set([-seite * (0.6 + zz() * 1.6) + (zz() - 0.5) * 1.6, 6 + zz() * 4, (zz() - 0.5) * 2.2], i * 3);
        const f = F[i % F.length]; c.set([f.r, f.g, f.b], i * 3);
        r.set([zz(), seite < 0 ? 0 : 0.5], i * 2);
      }
      g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("vel", new THREE.BufferAttribute(v, 3));
      g.setAttribute("farbe", new THREE.BufferAttribute(c, 3)); g.setAttribute("zufall", new THREE.BufferAttribute(r, 2));
      stossMat = merk(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
        vertexShader: [
          "uniform float uT; uniform float uPx; attribute vec3 vel; attribute vec3 farbe; attribute vec2 zufall; varying vec3 vC; varying float vR; varying float vA;",
          "void main(){",
          "  float per = 5.0; float t = mod(uT - 1.2 + zufall.y * per, per);",
          "  vec3 p = position + vel * (1.0 - exp(-2.2 * t)) / 2.2 - vec3(0.0, 0.9 * t, 0.0);",
          "  p.x += sin(t * 4.0 + zufall.x * 30.0) * 0.12 * t; p.z += cos(t * 3.0 + zufall.x * 20.0) * 0.1 * t;",
          "  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;",
          "  gl_PointSize = min(uPx * 95.0 / -mv.z, uPx * 20.0);",
          "  vC = farbe; vR = t * 9.0 + zufall.x * 6.28; vA = smoothstep(0.0, 0.08, t) * smoothstep(4.6, 3.4, t);",
          "}"].join("\n"),
        fragmentShader: [
          "varying vec3 vC; varying float vR; varying float vA;",
          "void main(){",
          "  vec2 q = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); q = vec2(c*q.x - s*q.y, s*q.x + c*q.y);",
          "  float flip = abs(sin(vR * 1.7)) * 0.75 + 0.25;",
          "  if (vA < 0.01 || abs(q.x) > 0.42 || abs(q.y) > 0.2 * flip + 0.03) discard;",
          "  gl_FragColor = vec4(vC * (0.85 + 0.15 * flip), vA);",
          "}"].join("\n")
      }));
      const sp = new THREE.Points(g, stossMat); sp.frustumCulled = false; scene.add(sp);
    }

    // ---------- Jetskis: flitzen mit Gischt über das Wasser (ein InstancedMesh) ----------
    const JET = Array.from({ length: NIEDRIG ? Math.min(2, SZ.jetskis) : SZ.jetskis }, (_, i) => ({
      cx: (i % 2 ? 1 : -1) * (1.5 + zz() * 2) * SEITE, z: (SZ.strand ? -20 : -24) - i * 6 - zz() * 2,
      rx: 6 + zz() * 3, rz: 2.5 + zz(), w: (0.32 + zz() * 0.12) * (i % 2 ? -1 : 1) * V.richt, ph: zz() * TAU
    }));
    let jetskis = null;
    if (JET.length) {
      jetskis = new THREE.InstancedMesh(merk(jetskiGeoBauen()), std({ vertexColors: true, roughness: 0.35, metalness: 0.05 }), JET.length);
      jetskis.frustumCulled = false; scene.add(jetskis);
    }
    function jetskiUpdate(t) {
      if (!jetskis) return;
      JET.forEach((j, i) => {
        const a = j.ph + t * j.w, x = j.cx + Math.cos(a) * j.rx, z = j.z + Math.sin(a) * j.rz;
        const vx = -Math.sin(a) * j.rx * j.w, vz = Math.cos(a) * j.rz * j.w;
        be.set(Math.sin(t * 3 + j.ph) * 0.04, Math.atan2(-vz, vx), 0.18 * Math.sign(j.w));
        bq.setFromEuler(be); bp.set(x, meer.position.y + 0.05 + Math.sin(t * 4 + j.ph) * 0.05, z); bs.setScalar(1.5);
        m4.compose(bp, bq, bs); jetskis.setMatrixAt(i, m4);
      });
      jetskis.instanceMatrix.needsUpdate = true;
    }

    // ---------- Banner-Flugzeug (nur an besonderen Tagen): zieht den Gruß quer durch den Himmel ----------
    let flieger = null, bannerTex = null, bannerSeil = null, bannerFlug = null;
    const BANNER = { w: 8, h: 1.25, dist: 50, rich: V.richt };
    if (SZ.banner) {
      const bc = document.createElement("canvas"); bc.width = 1024; bc.height = 160;
      const malBanner = () => {
        const g = bc.getContext("2d"), w = bc.width, h = bc.height;
        g.clearRect(0, 0, w, h);
        const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, "#ffffff"); grad.addColorStop(1, "#fff6d6");
        g.fillStyle = grad; g.beginPath(); g.moveTo(10, 8); g.lineTo(w - 10, 8); g.lineTo(w - 10, h - 8); g.lineTo(10, h - 8); g.closePath(); g.fill();
        g.fillStyle = "#ffc531"; g.fillRect(10, 8, w - 20, 12); g.fillRect(10, h - 20, w - 20, 12);
        g.fillStyle = "#ff5d8f"; for (let x = 24; x < w - 20; x += 64) { g.beginPath(); g.arc(x, 14, 4, 0, TAU); g.fill(); g.beginPath(); g.arc(x + 32, h - 14, 4, 0, TAU); g.fill(); }
        let fs = 84; g.font = "700 " + fs + "px Fredoka, 'Trebuchet MS', sans-serif";
        while (g.measureText(SZ.banner).width > w - 150 && fs > 40) { fs -= 4; g.font = "700 " + fs + "px Fredoka, 'Trebuchet MS', sans-serif"; }
        g.textAlign = "center"; g.textBaseline = "middle";
        g.lineWidth = 10; g.strokeStyle = "#ffffff"; g.strokeText(SZ.banner, w / 2, h / 2 + 4);
        g.fillStyle = "#0f8f8a"; g.fillText(SZ.banner, w / 2, h / 2 + 4);
        const stern = (cx, cy, r, f) => { g.fillStyle = f; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -PI / 2 + k * PI / 5, rr = k % 2 ? r * 0.45 : r; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath(); g.fill(); };
        stern(52, h / 2, 26, "#ffc531"); stern(w - 52, h / 2, 26, "#ffc531");
        if (bannerTex) bannerTex.needsUpdate = true;
      };
      malBanner();
      bannerTex = merk(new THREE.CanvasTexture(bc)); bannerTex.anisotropy = 2;
      if (document.fonts && document.fonts.load) document.fonts.load("700 80px Fredoka").then(() => { if (L === S && bannerTex) malBanner(); }).catch(() => { });
      const bMat = merk(new THREE.ShaderMaterial({
        transparent: true, side: THREE.DoubleSide, fog: false, uniforms: { uT: { value: 0 }, uMap: { value: bannerTex }, uRich: { value: 1 } },
        vertexShader: [
          "uniform float uT; uniform float uRich; varying vec2 vU;",
          "void main(){ vU = uv; vec3 p = position; float hinten = uRich > 0.0 ? 1.0 - uv.x : uv.x;",
          "  p.z += sin(uT * 6.0 + uv.x * 9.0 * uRich) * 0.18 * hinten; p.y += sin(uT * 4.0 + uv.x * 6.0) * 0.06 * hinten;",
          "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }"].join("\n"),
        fragmentShader: "uniform sampler2D uMap; varying vec2 vU; void main(){ vec4 c = texture2D(uMap, vU); if (c.a < 0.02) discard; gl_FragColor = c; }"
      }));
      flieger = new THREE.Group(); scene.add(flieger);
      const banner = new THREE.Mesh(merk(new THREE.PlaneGeometry(BANNER.w, BANNER.h, 24, 1)), bMat); flieger.add(banner);
      const flugzeug = new THREE.Mesh(merk(fliegerGeoBauen()), std({ vertexColors: true, roughness: 0.4, metalness: 0.1, fog: false })); flieger.add(flugzeug);
      const sg = merk(new THREE.BufferGeometry()); sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
      bannerSeil = new THREE.LineSegments(sg, merk(new THREE.LineBasicMaterial({ color: lin("#ffffff"), fog: false }))); bannerSeil.frustumCulled = false; flieger.add(bannerSeil);
      bannerFlug = { banner, flugzeug, bMat, zyklus: 15, dauer: 12.5, rich: 1 };
    }
    const _v = new THREE.Vector3(), _r = new THREE.Vector3();
    function amHimmel(px, py, zEbene, aus) {
      // Bildschirm-Pixel -> Weltpunkt auf der Ebene z = zEbene
      _v.set(px / W * 2 - 1, -(py / H) * 2 + 1, 0.5).unproject(camera);
      _r.copy(_v).sub(camera.position).normalize();
      const k = (zEbene - camera.position.z) / (_r.z || -1e-3);
      return aus.copy(camera.position).addScaledVector(_r, k);
    }
    const _a = new THREE.Vector3(), _b = new THREE.Vector3();
    function fliegerUpdate(t) {
      if (!flieger) return;
      const F = bannerFlug, z = -BANNER.dist;
      camera.updateMatrixWorld();
      amHimmel(0, bannerZiel.y, z, _a); amHimmel(bannerZiel.x1, bannerZiel.y, z, _b);
      const breite = Math.abs(_b.x - _a.x), sk = klemme(breite / 15, 0.75, 2.2);
      const tt = t + 13.4, nr = Math.floor(tt / F.zyklus), k = (tt - nr * F.zyklus) / F.dauer;
      const rich = (nr % 2 ? -1 : 1) * BANNER.rich, lang = (BANNER.w + 3.6) * sk;
      if (k > 1) { flieger.visible = false; return; }
      flieger.visible = true;
      const xL = Math.min(_a.x, _b.x) - 1.6 * sk - (rich > 0 ? 0 : lang), xR = Math.max(_a.x, _b.x) + (rich > 0 ? lang : 1.6 * sk);
      const x = rich > 0 ? mix(xL, xR, k) : mix(xR, xL, k);
      flieger.position.set(x, _a.y + Math.sin(t * 0.9) * 0.25 * sk, z); flieger.scale.setScalar(sk);
      F.flugzeug.rotation.set(0, rich > 0 ? 0 : PI, Math.sin(t * 1.3) * 0.06);
      const bx = -rich * (1.8 + BANNER.w / 2);
      F.banner.position.set(bx, -0.1, 0); F.bMat.uniforms.uRich.value = rich; F.bMat.uniforms.uT.value = t;
      const sp = bannerSeil.geometry.attributes.position, ende = bx + rich * BANNER.w / 2, heck = -rich * 0.9;
      sp.setXYZ(0, heck, 0, 0); sp.setXYZ(1, ende, BANNER.h * 0.42, 0); sp.setXYZ(2, heck, 0, 0); sp.setXYZ(3, ende, -BANNER.h * 0.5, 0);
      sp.needsUpdate = true;
    }

    // ---------- Layout: freien Platz zwischen Logo und Karte finden, Leon dort hinsetzen ----------
    let W = 1, H = 1, frei = { cx: 0.5, cy: 0.4, h: 0.5, w: 1 }, hoch = true, bannerZiel = { y: 120, x1: 1 };
    function layout() {
      W = Math.max(1, window.innerWidth); H = Math.max(1, window.innerHeight);
      hoch = H > W * 1.05;
      const box = host.querySelector(".login-box"), kopf = host.querySelector(".start-kopf");
      // Layout-Maße ohne CSS-Transformationen (die Einblend-Animationen verschieben sonst die Messung)
      const hr = host.getBoundingClientRect();
      const mass = el => el && el.offsetParent ? { left: hr.left + el.offsetLeft, top: hr.top + el.offsetTop, width: el.offsetWidth, height: el.offsetHeight, bottom: hr.top + el.offsetTop + el.offsetHeight } : null;
      const rb = mass(box), rk = mass(kopf);
      if (!hoch && rb && rb.width && rb.left > W * 0.35) {
        // quer: Karte rechts -> Leon links
        const x1 = rb.left - 8;
        frei = { cx: x1 / 2, cy: H * 0.5, h: H * 0.62, w: x1 };
        bannerZiel = { y: H * 0.15, x1 };
      } else {
        const y0 = rk && rk.height ? rk.bottom : H * 0.2, y1 = rb && rb.height ? rb.top : H * 0.6;
        const hh = Math.max(H * 0.2, y1 - y0);
        frei = { cx: W / 2, cy: y0 + hh * 0.54, h: hh * 0.86, w: W };
        bannerZiel = { y: y0 + Math.max(26, hh * 0.09), x1: W };
      }
      camera.fov = hoch ? 42 : 30;
      camera.aspect = W / H;
      PR = Math.min(window.devicePixelRatio || 1, PR_MAX, prGrenze);
      renderer.setPixelRatio(PR); renderer.setSize(W, H, false);
      konfMat.uniforms.uPx.value = glzMat.uniforms.uPx.value = PR * H / 800;
      if (lichterMat) lichterMat.uniforms.uPx.value = PR * H / 800;
      if (fwMat) fwMat.uniforms.uPx.value = PR * H / 800;
      if (funkMat) funkMat.uniforms.uPx.value = PR * H / 800;
      if (stossMat) stossMat.uniforms.uPx.value = PR * H / 800;
      camera.setViewOffset(W, H, W / 2 - frei.cx, H / 2 - frei.cy, W, H);
      camera.updateProjectionMatrix();
    }
    let prGrenze = PR_MAX;

    // ---------- Kamera: langsame Kamerafahrt um Leon ----------
    const ziel = new THREE.Vector3();
    function kamera(t) {
      const tanH = Math.tan(camera.fov * PI / 360);
      // Leon soll etwa frei.h hoch sein (plus Platz für Sprünge), quer passt auch das Auto daneben
      const heroH = hoch ? 2.45 : 2.15;
      let d = heroH / (2 * tanH * klemme(frei.h / H, 0.18, 0.9));
      if (!hoch) d = Math.max(d, 3.0 / (2 * tanH * camera.aspect * klemme(frei.w / W, 0.3, 1)));
      d = klemme(d, 4.5, 20);
      const intro = 1 - glatt((performance.now() - startZeit) / 3200);   // Echtzeit: auch bei wenigen Bildern pro Sekunde nach 3 s fertig
      d *= 1 + intro * 0.9;
      const a = (hoch ? -0.05 : -0.02) * SEITE + V.basis + Math.sin(t * V.tempo * V.richt + V.phase) * (hoch ? 0.2 : 0.24) + intro * 0.5 * V.introSeite;
      const hgt = 1.05 + Math.sin(t * 0.17 + V.hPhase) * 0.18 + intro * V.introHoch;
      ziel.set((hoch ? 0.25 : 0.5) * SEITE, 0.88, hoch ? -0.6 : -1.2);
      camera.position.set(ziel.x + Math.sin(a) * d, hgt, ziel.z + Math.cos(a) * d);
      camera.lookAt(ziel.x, ziel.y + 0.15, ziel.z);
    }

    // ---------- Leon: winken, jubeln, springen im Wechsel ----------
    const PLAN_TEILE = [[["winken", 3.2]], [["jubeln", 2.8]], [["springen", 1.15], ["springen", 1.15]], [["winken", 2.6]], [["jubeln", 2.1]]];
    for (let i = PLAN_TEILE.length - 1; i > 0; i--) { const j = Math.floor(zz() * (i + 1)); const x = PLAN_TEILE[i]; PLAN_TEILE[i] = PLAN_TEILE[j]; PLAN_TEILE[j] = x; }
    const PLAN = [].concat(...PLAN_TEILE);
    let planI = 0, planT = 0;
    if (leon) leon.spiele(PLAN[0][0]);
    function leonUpdate(dt, t) {
      if (!leon) return;
      planT += dt;
      if (planT > PLAN[planI][1]) { planT = 0; planI = (planI + 1) % PLAN.length; leon.spiele(PLAN[planI][0], { neu: true }); }
      leon.update(dt);
      try { if (leon.blick) leon.blick(Math.sin(t * 0.4) * 0.3); } catch (e) { }
      leonHalter.rotation.y = Math.sin(t * 0.25) * 0.15 + 0.12 * SEITE;
    }

    // ---------- Bild-Schleife ----------
    let tAlt = 0, zeit = 0, ersterFrame = false, langsam = 0, fenster = 0, startZeit = performance.now();
    function bild(now) {
      S.raf = requestAnimationFrame(bild);
      if (document.hidden || ctxVerloren || !renderer) { tAlt = now; return; }
      const dt = Math.min(0.05, tAlt ? (now - tAlt) / 1000 : 0.016); tAlt = now; zeit += dt;
      // Leistungs-Wache: dauerhaft unter ~30 fps -> weniger Pixel
      fenster += dt; if (dt > 0.034) langsam += dt;
      if (fenster > 2.5) { if (langsam > 1.4 && prGrenze > 0.75) { prGrenze = Math.max(0.75, Math.min(PR, prGrenze) - 0.25); layout(); } fenster = 0; langsam = 0; }
      himmelMat.uniforms.uT.value = zeit; meerMat.uniforms.uT.value = zeit; moeweMat.uniforms.uT.value = zeit;
      konfMat.uniforms.uT.value = zeit; glzMat.uniforms.uT.value = zeit;
      if (lichterMat) lichterMat.uniforms.uT.value = zeit;
      if (fwMat) fwMat.uniforms.uT.value = zeit;
      if (funkMat) funkMat.uniforms.uT.value = zeit;
      if (stossMat) stossMat.uniforms.uT.value = zeit;
      if (showMat) showMat.uniforms.uT.value = zeit;
      if (schaumMat) { schaumMat.opacity = 0.35 + 0.3 * Math.sin(zeit * 1.1); S.schaum.position.z = -10.7 + Math.sin(zeit * 1.1) * 0.35; }
      wolken.forEach((w, i) => { w.position.x = w.userData.x0 + Math.sin(zeit * 0.02 + i) * 40; });
      leonUpdate(dt, zeit);
      if (lambo && lambo.update) lambo.update(dt);
      radUpdate(zeit); booteUpdate(zeit); moewenUpdate(zeit); jetskiUpdate(zeit);
      if (strahler) {
        for (let i = 0; i < strahler.count; i++) {
          const a = zeit * 0.35 + i * TAU / strahler.count;
          be.set(0.85 + Math.sin(zeit * 0.5 + i) * 0.2, a, 0, "YXZ"); bq.setFromEuler(be); bp.set(TURM.x, TURM.y + 112 + 14, TURM.z); bs.set(1, 1, 1);
          m4.compose(bp, bq, bs); strahler.setMatrixAt(i, m4);
        }
        strahler.instanceMatrix.needsUpdate = true; be.order = "XYZ";
      }
      kamera(zeit);
      fliegerUpdate(zeit);
      meerMat.uniforms.uCam.value.copy(camera.position);
      renderer.render(scene, camera);
      if (!ersterFrame) { ersterFrame = true; host.classList.add("mit3d"); }
    }
    layout();
    an(window, "resize", layout);
    an(window, "orientationchange", () => setTimeout(layout, 250));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (L === S) layout(); });
    // Layout-Änderungen der Karte (Weiterspielen <-> Code-Feld, Tastatur) nachführen
    let ro = null;
    if (window.ResizeObserver) { try { ro = new ResizeObserver(() => layout()); const b = host.querySelector(".login-box"); if (b) ro.observe(b); } catch (e) { ro = null; } }
    if (ro) weg.push({ dispose: () => ro.disconnect() });
    S.layout = layout;
    S.info = () => ({ aktiv: true, szene: SZ.name, drawCalls: renderer ? renderer.info.render.calls : 0, dreiecke: renderer ? renderer.info.render.triangles : 0, pr: PR, niedrig: NIEDRIG, geometrien: renderer ? renderer.info.memory.geometries : 0, texturen: renderer ? renderer.info.memory.textures : 0 });
    S.raf = requestAnimationFrame(bild);
    return S;
    }

    // ======================================================================
    // Hilfen
    // ======================================================================
    function leinwand(w, h, mal) { const c = document.createElement("canvas"); c.width = w; c.height = h; mal(c.getContext("2d"), w, h); return c; }
    function scaleUV(g, su, sv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }
    // Geometrie mit fester Vertex-Farbe an Position (x, y, z)
    function farbGeo(g, x, y, z, hex) {
      g.translate(x, y, z);
      const c = new THREE.Color(hex).convertSRGBToLinear(), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(a, 3));
      return g;
    }
    function kugelFarb(r, x, y, z, hex, sy) { const g = new THREE.SphereGeometry(r, 14, 10); g.scale(1, sy || 1, 1); return farbGeo(g, x, y, z, hex); }
    // fügt Geometrien zu EINER zusammen (position, normal, uv, color), gibt die Teile frei
    function mergeGeos(liste) {
      const teile = liste.map(g => { const q = g.index ? g.toNonIndexed() : g; if (q !== g) g.dispose(); return q; });
      const hatFarbe = teile.some(q => q.attributes.color);
      let n = 0; teile.forEach(q => { n += q.attributes.position.count; });
      const out = new THREE.BufferGeometry();
      [["position", 3], ["normal", 3], ["uv", 2]].concat(hatFarbe ? [["color", 3]] : []).forEach(([name, k]) => {
        const arr = new Float32Array(n * k); let o = 0;
        teile.forEach(q => {
          const at = q.attributes[name], cnt = q.attributes.position.count;
          if (at) arr.set(at.array.subarray(0, cnt * k), o * k);
          else if (name === "color") arr.fill(1, o * k, (o + cnt) * k);
          o += cnt;
        });
        out.setAttribute(name, new THREE.BufferAttribute(arr, k));
      });
      teile.forEach(q => q.dispose());
      out.computeBoundingSphere();
      return out;
    }
    function palmeGeo() {
      const t = [];
      const SEG = 6, HOCH = 5.2;
      let px = 0, py = 0;
      for (let i = 0; i < SEG; i++) {
        const k0 = i / SEG, k1 = (i + 1) / SEG, x0 = Math.pow(k0, 2) * 0.9, x1 = Math.pow(k1, 2) * 0.9;
        const g = new THREE.CylinderGeometry(0.17 - k1 * 0.06, 0.2 - k0 * 0.06, HOCH / SEG * 1.04, 7);
        const ang = Math.atan2(x1 - x0, HOCH / SEG);
        g.rotateZ(-ang); g.translate((x0 + x1) / 2, (k0 + k1) / 2 * HOCH, 0);
        t.push(farbGeo(g, 0, 0, 0, i % 2 ? "#f5c96e" : "#ffd98a"));
        px = x1; py = k1 * HOCH;
      }
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU + 0.2, len = 2.3 + (i % 2) * 0.4;
        const g = new THREE.PlaneGeometry(len, 0.55, 6, 1);
        const p = g.attributes.position;
        for (let j = 0; j < p.count; j++) { const x = p.getX(j) + len / 2, y = p.getY(j); const w = 1 - x / len; p.setXYZ(j, x, -Math.pow(x / len, 2) * 1.1, y * (0.25 + w * 0.9)); }
        g.computeVertexNormals(); g.rotateZ(0.35); g.rotateY(a); g.translate(px, py, 0);
        t.push(farbGeo(g, 0, 0, 0, i % 2 ? "#3fcf5c" : "#2fbf6a"));
      }
      t.push(kugelFarb(0.16, px + 0.12, py - 0.15, 0.05, "#ffc531"));
      t.push(kugelFarb(0.15, px - 0.1, py - 0.18, -0.1, "#ffb21a"));
      return mergeGeos(t);
    }
    function bootGeoBauen() {
      const t = [];
      const rumpf = new THREE.SphereGeometry(1, 14, 8, 0, TAU, PI / 2, PI / 2); rumpf.scale(1.1, 0.7, 4); t.push(farbGeo(rumpf, 0, 0.55, 0, "#ffffff"));
      t.push(farbGeo(new THREE.BoxGeometry(2.1, 0.12, 7.6), 0, 0.58, 0, "#ffe9b0"));
      t.push(farbGeo(new THREE.CylinderGeometry(0.07, 0.07, 7.5, 5), 0, 4.3, 0.4, "#ffc531"));
      const s1 = new THREE.BufferGeometry(); s1.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 1.0, 0.6, 0, 7.8, 0.5, 0, 1.0, -2.9]), 3)); s1.computeVertexNormals();
      s1.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2));
      const s2 = new THREE.BufferGeometry(); s2.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 1.2, 0.8, 0, 7.0, 0.6, 0, 1.2, 3.4]), 3)); s2.computeVertexNormals();
      s2.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2));
      t.push(farbGeo(s1, 0, 0, 0, "#ffffff")); t.push(farbGeo(s2, 0, 0, 0, "#ff7fb0"));
      t.push(farbGeo(new THREE.BoxGeometry(2.25, 0.18, 7.0), 0, 0.3, 0, "#16b5b0"));
      return mergeGeos(t);
    }
    function jetskiGeoBauen() {
      // Fahrtrichtung +x: Rumpf, Sitz, Lenker, Fahrer mit Helm, dahinter weiße Gischt
      const t = [];
      t.push(farbGeo(new THREE.BoxGeometry(1.6, 0.32, 0.62), 0, 0.12, 0, "#ff5d8f"));
      t.push(farbGeo(new THREE.ConeGeometry(0.31, 0.6, 4).rotateZ(-PI / 2).rotateX(PI / 4).scale(1, 0.55, 1), 1.08, 0.12, 0, "#ff5d8f"));
      t.push(farbGeo(new THREE.BoxGeometry(1.0, 0.12, 0.5), -0.1, 0.33, 0, "#ffffff"));
      t.push(farbGeo(new THREE.BoxGeometry(0.08, 0.3, 0.5), 0.45, 0.5, 0, "#2b2b3a"));
      t.push(farbGeo(new THREE.CylinderGeometry(0.17, 0.2, 0.62, 8), -0.05, 0.72, 0, "#16b5b0"));
      t.push(farbGeo(new THREE.SphereGeometry(0.16, 10, 8), 0.0, 1.13, 0, "#ffd23f"));
      t.push(farbGeo(new THREE.BoxGeometry(0.16, 0.42, 0.14), 0.12, 0.62, 0.22, "#16b5b0").rotateZ(0));
      t.push(farbGeo(new THREE.BoxGeometry(0.16, 0.42, 0.14), 0.12, 0.62, -0.22, "#16b5b0"));
      const gischt = new THREE.BufferGeometry();
      gischt.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-0.8, 0.02, 0.32, -4.2, 0.02, 1.3, -0.8, 0.02, -0.32, -0.8, 0.02, -0.32, -4.2, 0.02, 1.3, -4.2, 0.02, -1.3, -0.8, 0.02, 0.3, -2.4, 0.4, 0.0, -0.8, 0.02, -0.3]), 3));
      gischt.computeVertexNormals(); gischt.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(18), 2));
      t.push(farbGeo(gischt, 0, 0, 0, "#ffffff"));
      return mergeGeos(t);
    }
    function fliegerGeoBauen() {
      // kleines Propellerflugzeug, Nase in +x
      const t = [];
      t.push(farbGeo(new THREE.CylinderGeometry(0.28, 0.16, 2.0, 10).rotateZ(PI / 2), 0, 0, 0, "#ffffff"));
      t.push(farbGeo(new THREE.SphereGeometry(0.28, 10, 8), 1.0, 0, 0, "#ff5d8f"));
      t.push(farbGeo(new THREE.BoxGeometry(0.55, 0.06, 2.8), 0.15, 0.05, 0, "#16b5b0"));
      t.push(farbGeo(new THREE.BoxGeometry(0.35, 0.05, 1.0), -0.9, 0.05, 0, "#16b5b0"));
      t.push(farbGeo(new THREE.BoxGeometry(0.35, 0.55, 0.05), -0.9, 0.3, 0, "#ffc531"));
      t.push(farbGeo(new THREE.BoxGeometry(0.05, 0.9, 0.12), 1.3, 0, 0, "#ffe39a"));
      t.push(farbGeo(new THREE.BoxGeometry(0.3, 0.18, 0.3), 0.35, 0.28, 0, "#9fe9ff"));
      return mergeGeos(t);
    }
    function moeweGeoBauen() {
      const v = [
        -1.3, 0.1, 0.1, -0.15, 0, 0.25, -0.15, 0, -0.25,
        1.3, 0.1, 0.1, 0.15, 0, -0.25, 0.15, 0, 0.25,
        -0.15, 0, 0.5, 0.15, 0, 0.5, 0, 0, -0.55
      ];
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3)); return g;
    }
  }

  window.LC_STARTBILD = { start, stop, info: () => (L && L.info ? L.info() : { aktiv: false }), get aktiv() { return !!L; } };
})();
