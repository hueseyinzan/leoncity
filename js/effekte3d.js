/* LeonCity – Effekte (three.js r128): „Konsolen-Look“ für die 3D-Stadt.
 * Eigenständiges Modul, ändert keine anderen Dateien. window.LC_EFFEKTE
 *
 *   const fx = LC_EFFEKTE.init({ renderer, scene, camera, qualitaet: "auto" | "hoch" | "mittel" | "niedrig" });
 *   fx.render(dt)              – statt renderer.render(scene, camera): Bloom, Farbkorrektur, Vignette, FXAA/MSAA, Kamera-Juice
 *   fx.update(dt) -> dtSpiel   – Zeit, Partikel, Kamera-Juice, Material-Abgleich; liefert dt * Zeitlupen-Faktor
 *   fx.resize(w, h)            – optional (render() merkt Größenänderungen auch selbst)
 *   fx.himmel(opts)            – Shader-Himmel (Verlauf, Sonne, Strahlen, Wolken). Findet einen vorhandenen
 *                                Himmel mit uOben/uMitte/uHor/uSonne-Uniforms und wertet ihn auf (Tageszeit läuft weiter)
 *   fx.wasser(mesh, opts)      – animiertes Wasser (Wellen, Glanz, Glitzer, Schaum an der Küste, Türkis-Verlauf)
 *   fx.findeWasser(root)       – größte waagrechte Fläche unter y≈0 (z. B. das Meer in render3d.js)
 *   fx.aufwerten(root, opts)   – Glas, Gold, Fenster bei Nacht, Rim-Licht, Höhennebel. Klont Materialien vorher.
 *   fx.partikel(typ, pos, opts)– "funken" | "staub" | "glitzer" | "muenze" | "konfetti" (alte Form, geht weiter)
 *   Partikel-API (ab 1.3, gepoolt: alle Arten teilen sich zwei Punkte-Pools = 2 Draw Calls, egal wie viele):
 *     fx.partikel.staub(pos, { staerke 0..1, richtung })   – Staubwölkchen beim Laufen (z. B. pro Schritt)
 *     fx.partikel.landung(pos, staerke 0..1)               – flacher Staubring beim Landen
 *     fx.partikel.platsch(pos, { staerke })                – Wasserspritzer: Tropfen, Schaum, Glanzpunkte
 *     fx.partikel.funkeln(pos, { anzahl, radius })         – ruhiges Funkeln an Münzen (öfter aufrufen)
 *     fx.partikel.muenze(pos) / .konfetti(pos) / .glitzer(pos) / .funken(pos)
 *     fx.partikel.blaetter(pos, { art: "blueten"|"blaetter", anzahl, radius, hoehe }) – treiben im Wind
 *     fx.partikel.wind({ rate pro s, radius, hoehe, art, richtung: {x,z}, mitte: Vector3|() => Vector3 }) – dauernd; wind() = aus
 *     fx.partikel.hitze(pos, { radius, staerke, dauer }) -> { stop() } – Hitzeflimmern (Ultra: Bildverzerrung, max. 4 Zonen)
 *   fx.tempo(0..1)             – Tempo-Linien am Bildrand beim Sprinten (im Farbkorrektur-Pass, kostet keinen Draw Call)
 *   fx.shake(staerke, dauer), fx.fovKick(grad, dauer), fx.slowmo(faktor, dauer), fx.blitz(staerke, farbe)
 *   fx.tageszeit({ nacht, gold }), fx.qualitaet(stufe), fx.an(bool) (Vorher/Nachher), fx.info(), fx.dispose()
 *   Licht (ab Version 1.1, auf „niedrig“ vereinfacht/aus):
 *     – Kontakt-AO: Wände werden zum Boden hin sanft lavendel abgedunkelt (aufwerten({ boden: y, aoHoehe }))
 *     – weiche Kontaktschatten (ein InstancedMesh) unter Figuren, Fahrzeugen, Palmen, Laternen; fx.kontaktSchatten(obj, radius)
 *       meldet eigene Objekte an, userData.lcSchatten = false schließt eines aus
 *     – Sonnenglitzer-Pfad auf dem Wasser, goldene Stunde + Dämmerung (Himmel-Abendrot, Farbstimmung), Gold-Glühen im Bloom
 *   Ultra (ab Version 1.2, fx.qualitaet("ultra"), nur WebGL2 – sonst „hoch“): für starke Geräte (z. B. aktuelle iPhone Pro)
 *     – SSAO aus dem Tiefenpuffer (kein zweiter Szenen-Durchlauf, daher kaum Draw Calls), lavendel getönt, nie schwarz
 *     – Sonnenstrahlen (God Rays) aus dem Himmel, golden zur goldenen Stunde
 *     – Env-Map (PMREM) aus dem aktuellen Himmel, folgt Tageszeit; Glas/Gold spiegeln stärker
 *     – Wasser mit Bildschirm-Spiegelung (Häuser, Palmen, Turm spiegeln sich), Rest Himmel
 *     – Tiefenschärfe nur auf Wunsch: fx.tiefenschaerfe(staerke 0..1, fokusDistanz, bereich) – z. B. Intro/Zwischensequenz, 0 = aus
 *     – ACES hell und warm; fällt die Bildrate unter 45 fps, schaltet es selbst auf „hoch“ zurück (opts.fpsWache = false: aus)
 *     – Himmel (1.3): Wolken in zwei Schichten mit Licht-Probe (Silberränder), Sonnen-Blendung, Mond + farbige Sterne
 *       nachts, satteres Abendrot; Farbkorrektur mit Vibrance/Split-Toning, nachts weicher Bloom auf Lichtern
 *     LC_EFFEKTE.aktuelleStufe zeigt die gerade aktive Stufe (liest z. B. turm3d.js)
 * Alle Farben sind sRGB-Angaben und werden für einen Renderer mit outputEncoding = sRGBEncoding umgerechnet.
 * Bloom & Co. brauchen js/lib/postprocessing/*.js und js/lib/shaders/*.js (three r128 examples).
 * Fehlen sie, läuft alles ohne Nachbearbeitung weiter.
 */
(function () {
  "use strict";
  const THREE = window.THREE;
  if (!THREE) { console.warn("LC_EFFEKTE: three.js fehlt"); return; }
  const TAU = Math.PI * 2;
  const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();

  // ----------------------------------------------------------------------
  // Qualitätsstufen
  // ----------------------------------------------------------------------
  const STUFEN = {
    hoch:    { bloom: true,  msaa: true,  fxaa: false, grade: true, wasser: "voll",    okt: 5, wolken: true, rim: 1,   partikel: 1600, uferAufl: 256, ao: 1,   goldGlow: 1,   blobs: 256, blobTakt: 1 },
    mittel:  { bloom: true,  msaa: false, fxaa: true,  grade: true, wasser: "voll",    okt: 3, wolken: true, rim: 1,   partikel: 900,  uferAufl: 192, ao: 1,   goldGlow: 0.8, blobs: 160, blobTakt: 2 },
    ultra:   { bloom: true,  msaa: false, fxaa: true,  grade: true, wasser: "voll",    okt: 6, wolken: true, rim: 1,   partikel: 2400, uferAufl: 384, ao: 1,   goldGlow: 1.15, blobs: 384, blobTakt: 1, ultra: true },
    niedrig: { bloom: false, msaa: false, fxaa: false, grade: false, wasser: "einfach", okt: 2, wolken: false, rim: 0.6, partikel: 350, uferAufl: 128, ao: 0,   goldGlow: 0,   blobs: 64,  blobTakt: 4 }
  };
  const REIHE = ["niedrig", "mittel", "hoch", "ultra"];

  // ----------------------------------------------------------------------
  // GLSL-Bausteine
  // ----------------------------------------------------------------------
  const GLSL_RAUSCH = [
    "float lcH21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }",
    "float lcRausch(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);",
    "  return mix(mix(lcH21(i), lcH21(i+vec2(1.0,0.0)), u.x), mix(lcH21(i+vec2(0.0,1.0)), lcH21(i+vec2(1.0,1.0)), u.x), u.y); }"
  ].join("\n");
  // Himmelsverlauf (für Wasser- und Glas-Spiegelung)
  const GLSL_HIMMEL = [
    "vec3 lcHimmel(vec3 d, vec3 o, vec3 m, vec3 h){ float y = d.y;",
    "  vec3 c = mix(h, m, smoothstep(0.0, 0.2, y)); c = mix(c, o, smoothstep(0.12, 0.6, y));",
    "  return mix(c, h, 1.0 - smoothstep(-0.1, 0.0, y)); }"
  ].join("\n");

  // ----------------------------------------------------------------------
  // Shader für die Nachbearbeitung: Farbkorrektur + Vignette + Blitz, gibt sRGB aus
  // ----------------------------------------------------------------------
  const GradeShader = {
    uniforms: {
      tDiffuse: { value: null }, uVignette: { value: 0.22 }, uSaett: { value: 1.14 }, uWaerme: { value: 0.6 },
      uKontrast: { value: 1.05 }, uHell: { value: 1.03 }, uBlitz: { value: 0 }, uBlitzF: { value: new THREE.Color(1, 1, 1) },
      uAufl: { value: new THREE.Vector2(1, 1) }, uSrgb: { value: 1 }, uTone: { value: 0 }, uBelicht: { value: 1 }, uGold: { value: 0 }, uDaemmer: { value: 0 },
      uUltra: { value: 0 }, uTempo: { value: 0 }, uZeit: { value: 0 }, uNachtG: { value: 0 }
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: [
      "uniform sampler2D tDiffuse; uniform float uVignette, uSaett, uWaerme, uKontrast, uHell, uBlitz, uSrgb, uTone, uBelicht, uGold, uDaemmer, uUltra, uTempo, uZeit, uNachtG; uniform vec3 uBlitzF; uniform vec2 uAufl;",
      "varying vec2 vUv;",
      // ACES wie in three r128 (tonemapping_pars_fragment)
      "vec3 lcRRT(vec3 v){ vec3 a = v*(v + 0.0245786) - 0.000090537; vec3 b = v*(0.983729*v + 0.4329510) + 0.238081; return a/b; }",
      "vec3 lcAces(vec3 c){ const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));",
      "  const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));",
      "  c *= uBelicht/0.6; c = I*c; c = lcRRT(c); c = O*c; return clamp(c, 0.0, 1.0); }",
      "vec3 lcSrgb(vec3 c){ return mix(pow(c, vec3(0.41666))*1.055 - vec3(0.055), c*12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }",
      "void main(){",
      "  vec3 c = texture2D(tDiffuse, vUv).rgb;",
      // Nacht hell und türkis statt violett (Blauüberschuss wandert ins Grün, warme Lichter bleiben warm), heller belichtet;
      // goldene Stunde warm gold-pfirsich statt lila (Violett-Anteil wird zu Pfirsich)
      "  float nN = uNachtG; c *= 1.0 + 0.32*nN;",
      "  float bu = max(c.b - c.g, 0.0)*smoothstep(0.0, 0.12, c.b - c.r); c.g += bu*0.5*nN;",
      "  float gW = uGold*(1.0 - nN); float vio = max(min(c.r, c.b) - c.g, 0.0);",
      "  c.g += vio*0.55*gW; c.b = max(c.b - vio*0.45*gW, 0.0); c *= mix(vec3(1.0), vec3(1.07, 1.0, 0.84), gW);",
      "  if (uTone > 0.5) c = lcAces(c);",
      "  c *= uHell;",
      "  c *= vec3(1.0 + uWaerme*0.07, 1.0 + uWaerme*0.015, 1.0 - uWaerme*0.06);",           // warm
      "  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, uSaett), 0.0);", // gesättigt
      // goldene Stunde: Lichter golden, Schatten leicht rosa; Dämmerung: Schatten lavendel aufgehellt, Lichter pfirsich
      "  float lg = clamp(l, 0.0, 1.0);",
      "  c *= mix(vec3(1.0), mix(vec3(1.04, 0.97, 0.93), vec3(1.1, 0.99, 0.84), lg), uGold*0.7);",
      "  c = mix(c, c*mix(vec3(1.02, 0.99, 0.97), vec3(1.07, 0.98, 0.9), lg) + vec3(0.02, 0.014, 0.008)*(1.0 - lg), uDaemmer*0.7);",
      // Ultra-„Konsolen-Look“: Vibrance (wenig gesättigte Farben stärker), Split-Toning Schatten türkis-lavendel / Lichter gold,
      // angehobene Tiefen (pastellig, nie schwarz oder matschig)
      "  if (uUltra > 0.0) {",
      "    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn)/max(mx, 1e-3);",
      "    float lu = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(lu), c, 1.0 + 0.32*(1.0 - sat)*uUltra), 0.0);",
      "    float lt = clamp(lu, 0.0, 1.0);",
      "    c *= mix(vec3(0.96, 1.02, 1.05), vec3(1.05, 1.0, 0.92), smoothstep(0.2, 0.8, lt))*uUltra + vec3(1.0 - uUltra);",
      "    c += vec3(0.035, 0.03, 0.05)*(1.0 - smoothstep(0.0, 0.35, lt))*uUltra;",
      "  }",
      "  if (uSrgb > 0.5) c = lcSrgb(clamp(c, 0.0, 1.0));",
      "  c = (c - 0.5)*uKontrast + 0.5;",
      "  vec2 d = (vUv - 0.5)*vec2(uAufl.x/uAufl.y, 1.0)*0.9; float v = smoothstep(0.95, 0.25, length(d));",
      "  c = mix(c, c*mix(vec3(0.72, 0.74, 0.95), vec3(1.0), v), uVignette*1.6);",          // Vignette leicht bläulich, nie schwarz
      "  c = mix(c, uBlitzF, clamp(uBlitz, 0.0, 1.0));",
      // Tempo-Linien beim Sprinten: feine, flackernde Strahlen am Bildrand (kein eigener Pass)
      "  if (uTempo > 0.01) { vec2 q = (vUv - 0.5)*vec2(uAufl.x/uAufl.y, 1.0); float wi = atan(q.y, q.x)*48.0, rr = length(q);",
      "    float zf = fract(sin(floor(wi)*12.9898 + floor(uZeit*14.0)*78.233)*43758.5453);",
      "    float lin = step(0.82, zf)*smoothstep(0.5, 0.0, abs(fract(wi) - 0.5))*smoothstep(0.38, 0.75, rr);",
      "    c = mix(c, vec3(1.0, 0.98, 0.93), lin*uTempo*0.45); }",
      "  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);",
      "}"].join("\n")
  };

  // ----------------------------------------------------------------------
  // Ultra: ein Vollbild-Pass für SSAO + Sonnenstrahlen + Tiefenschärfe (liest Farbe und Tiefe der Szene)
  // ----------------------------------------------------------------------
  const VOLLBILD_VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }";
  const TIEFE_GLSL = [
    "uniform sampler2D tTiefe; uniform float uNah; uniform float uFern; uniform vec2 uProj;",
    "float lcZ(vec2 uv){ float z = texture2D(tTiefe, uv).x*2.0 - 1.0; return 2.0*uNah*uFern/(uFern + uNah - z*(uFern - uNah)); }",
    "vec3 lcPos(vec2 uv, float z){ return vec3((uv*2.0 - 1.0)/uProj*z, -z); }"].join("\n");
  const ULTRA_FRAG = [
    "uniform sampler2D tDiffuse; uniform vec2 uAufl; uniform float uAo; uniform float uAoR; uniform vec3 uAoF;",
    "uniform vec3 uSonneUv; uniform vec3 uStrahlF; uniform float uStrahlen; uniform float uDof; uniform float uFokus; uniform float uDofB;",
    "uniform vec4 uHitze[4]; uniform float uZeitU;",
    TIEFE_GLSL,
    "varying vec2 vUv;",
    "void main(){",
    "  float d0 = texture2D(tTiefe, vUv).x; bool himmel = d0 > 0.99999; float z0 = lcZ(vUv);",
    "  float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)))*43758.5453);",
    // Hitzeflimmern: bis zu 4 Zonen verschieben die Bildkoordinate wellig (kein eigener Pass)
    "  vec2 off = vec2(0.0);",
    "  for (int i = 0; i < 4; i++) { vec4 hz = uHitze[i]; if (hz.w <= 0.0) continue;",
    "    vec2 dq = (vUv - hz.xy)*vec2(uAufl.x/uAufl.y, 1.0); float k = hz.w*(1.0 - smoothstep(0.0, hz.z, length(dq*vec2(1.0, 0.7))));",
    "    off += k*vec2(sin(vUv.y*140.0 - uZeitU*9.0), cos(vUv.x*95.0 + uZeitU*7.0))*0.0035; }",
    "  vec3 c = texture2D(tDiffuse, vUv + off).rgb;",
    // Tiefenschärfe (nur wenn eingeschaltet): Scheiben-Sammeln mit Goldener-Winkel-Spirale
    "  if (uDof > 0.001) {",
    "    float coc = himmel ? uDof : clamp(abs(z0 - uFokus)/uDofB - 0.12, 0.0, 1.0)*uDof;",
    "    if (coc > 0.02) { vec3 s = c; for (int i = 0; i < 16; i++) { float a = float(i)*2.39996 + h*6.2832; float r = sqrt(float(i) + 0.5)*0.25;",
    "      s += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a))*r*coc*10.0/uAufl).rgb; } c = s/17.0; }",
    "  }",
    // SSAO: Normale aus der Tiefe, 12 Proben in einer Spirale, Abfall mit Abstand; Tönung lavendel statt schwarz
    "  if (!himmel && uAo > 0.001 && z0 < 160.0) {",
    "    vec3 p = lcPos(vUv, z0); vec3 n = normalize(cross(dFdx(p), dFdy(p)));",
    "    float rUv = min(uAoR*uProj.y/z0*0.5, 0.12); float occ = 0.0;",
    "    for (int i = 0; i < 12; i++) { float fi = (float(i) + h)/12.0; float a = fi*18.85 + h*6.2832;",
    "      vec2 o = vec2(cos(a)*uAufl.y/uAufl.x, sin(a))*rUv*fi; vec2 uv2 = clamp(vUv + o, 0.001, 0.999);",
    "      vec3 q = lcPos(uv2, lcZ(uv2)) - p; float l = length(q) + 1e-4;",
    "      occ += max(dot(q, n)/l - 0.24, 0.0)*(1.0 - smoothstep(uAoR*0.6, uAoR*2.0, l)); }",
    "    float ao = clamp(1.0 - occ/12.0*2.4*uAo, 0.45, 1.0); ao = mix(ao, 1.0, smoothstep(90.0, 160.0, z0));",
    "    c *= mix(uAoF, vec3(1.0), ao);",
    "  }",
    // Sonnenstrahlen: entlang des Wegs zur Sonne zählen, wie viel Himmel frei ist
    "  if (uStrahlen > 0.001) {",
    "    vec2 st = (uSonneUv.xy - vUv)/24.0; vec2 u3 = vUv + st*h; float acc = 0.0, dec = 1.0;",
    "    for (int i = 0; i < 24; i++) { u3 += st; acc += step(0.99999, texture2D(tTiefe, clamp(u3, 0.001, 0.999)).x)*dec; dec *= 0.955; }",
    "    float nah = 1.0 - smoothstep(0.0, 1.25, length((vUv - uSonneUv.xy)*vec2(uAufl.x/uAufl.y, 1.0)));",
    "    float sa = acc/15.6; c += uStrahlF*sa*sa*nah*nah*nah*uStrahlen*(himmel ? 1.0 : 0.55);",
    "  }",
    "  gl_FragColor = vec4(c, 1.0);",
    "}"].join("\n");
  // Spiegel-Kopie für das Wasser: Farbe + lineare Tiefe (halbe Auflösung)
  const SPIEGEL_FRAG = ["uniform sampler2D tDiffuse;", TIEFE_GLSL, "varying vec2 vUv;",
    "void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb, lcZ(vUv)/uFern); }"].join("\n");

  // ----------------------------------------------------------------------
  // Himmel-Shader
  // ----------------------------------------------------------------------
  const HIMMEL_VERT = "varying vec3 vD; void main(){ vD = (modelMatrix*vec4(position,1.0)).xyz - cameraPosition; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }";
  const HIMMEL_FRAG = [
    "uniform vec3 uOben; uniform vec3 uMitte; uniform vec3 uHor; uniform vec3 uSonne; uniform vec3 uSonneF;",
    "uniform float uLcZeit; uniform float uLcNacht; uniform float uLcWolken; uniform float uLcStrahlen; uniform float uLcScheibe; uniform float uLcGold; uniform float uLcDaemmer;",
    "varying vec3 vD;",
    GLSL_RAUSCH,
    "float lcFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < OKT; i++){ s += a*lcRausch(p); p = p*2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }",
    "void main(){",
    "  vec3 d = normalize(vD); float h = d.y;",
    "  vec3 c = mix(uHor, uMitte, smoothstep(0.0, 0.2, h));",
    "  c = mix(c, uOben, smoothstep(0.12, 0.6, h));",
    "  c = mix(c, uHor, 1.0 - smoothstep(-0.1, 0.0, h));",
    "  vec3 sd = normalize(uSonne); float s = max(dot(d, sd), 0.0); float tag = 1.0 - uLcNacht;",
    "  vec3 sf = uSonneF + vec3(0.25, 0.18, 0.08)*tag;",
    // Glühen am Horizont in Sonnenrichtung (Gold)
    "  c += sf*exp(-abs(h)*6.0)*pow(s, 3.0)*0.3*tag;",
    // Abendrot: goldenes Band rund um den Horizont, in der Dämmerung rosa-violett darüber
    "  float lcBand = exp(-abs(h - 0.02)*9.0);",
    // goldene Stunde: breites Gold-Pfirsich-Band, darüber rosa Schleier, Sonne größer und goldener
    "#ifdef ULTRA",
    "  c += vec3(1.0, 0.66, 0.32)*lcBand*uLcGold*0.42*tag*(0.5 + 0.5*pow(s, 2.0));",
    "  c = mix(c, c*vec3(1.06, 0.97, 0.88) + vec3(0.16, 0.09, 0.03)*smoothstep(0.04, 0.35, h)*(1.0 - smoothstep(0.35, 0.8, h)), uLcGold*0.6*tag);",
    "  c += vec3(1.0, 0.72, 0.38)*pow(s, 5.0)*uLcGold*0.35*tag;",
    "  c = mix(c, c*vec3(1.06, 0.97, 0.94) + vec3(0.1, 0.07, 0.04)*smoothstep(0.05, 0.5, h), uLcDaemmer*0.5);",
    "  c += vec3(1.0, 0.64, 0.4)*lcBand*uLcDaemmer*0.22;",
    "#else",
    "  c += vec3(1.0, 0.62, 0.3)*lcBand*uLcGold*0.28*tag*(0.55 + 0.45*pow(s, 2.0));",
    "  c = mix(c, c*vec3(1.08, 0.9, 1.12) + vec3(0.1, 0.03, 0.12)*smoothstep(0.05, 0.5, h), uLcDaemmer*0.55);",
    "  c += vec3(1.0, 0.5, 0.45)*lcBand*uLcDaemmer*0.22;",
    "#endif",
    // Lichtstrahlen um die Sonne
    "  vec3 t1 = normalize(cross(sd, vec3(0.0, 1.0, 0.0)) + vec3(1e-4)); vec3 t2 = cross(t1, sd);",
    "  float ang = atan(dot(d, t2), dot(d, t1));",
    "  float st = lcRausch(vec2(ang*7.0, uLcZeit*0.06))*0.6 + lcRausch(vec2(ang*15.0 + 3.0, -uLcZeit*0.09))*0.4;",
    "  c += sf*smoothstep(0.45, 1.0, st)*pow(s, 10.0)*uLcStrahlen*0.55*tag;",
    // Glanz, Sonnenscheibe (zur goldenen Stunde größer) und Blendung: Halo-Ring + waagrechter Streifen
    "  c += sf*(pow(s, 8.0)*0.22 + pow(s, 80.0)*0.8);",
    "#ifdef ULTRA",
    "  float rS = mix(0.99935, 0.9986, uLcGold);",
    "  c += mix(vec3(1.0, 0.96, 0.82), vec3(1.0, 0.82, 0.5), uLcGold)*smoothstep(rS, rS + 0.0003, s)*9.0*uLcScheibe*tag;",
    "  float quer = abs(dot(d, t2)); float laeng = dot(d, sd);",
    "  c += vec3(1.0, 0.86, 0.6)*exp(-quer*160.0)*smoothstep(0.75, 1.0, laeng)*0.5*uLcScheibe*tag;",
    "#else",
    "  c += vec3(1.0, 0.96, 0.82)*smoothstep(0.99935, 0.9997, s)*9.0*uLcScheibe*tag;",
    "#endif",
    "#ifdef ULTRA",
    "  float ring = exp(-pow((s - 0.925)*90.0, 2.0)); c += mix(vec3(1.0, 0.7, 0.85), vec3(0.6, 1.0, 0.95), smoothstep(0.915, 0.935, s))*ring*0.07*uLcScheibe*tag;",
    "#endif",
    // Wolken. Ultra: zwei Schichten mit Licht-Probe Richtung Sonne (Silberränder, pastellige Unterseiten), sonst eine weiche Schicht
    "#ifdef WOLKEN",
    "  if (h > 0.0) {",
    "    vec2 uv = d.xz/(h + 0.12)*0.8 + vec2(uLcZeit*0.008, uLcZeit*0.003);",
    "    vec3 mondF = vec3(0.85, 0.82, 1.0);",
    "#ifdef ULTRA",
    "    vec2 wq = uv*1.1 + vec2(lcFbm(uv*0.6 + uLcZeit*0.004), lcFbm(uv*0.6 + 5.2))*0.7;",
    "    float n = lcFbm(wq);",
    "    float dichte = smoothstep(0.46, 0.74, n)*uLcWolken*smoothstep(0.0, 0.08, h)*(1.0 - 0.55*smoothstep(0.45, 0.95, h));",
    "    float nl = lcFbm(wq + sd.xz*0.22 + vec2(0.0, 0.05));",
    "    float licht = clamp((n - nl)*3.5 + 0.55, 0.0, 1.0);",
    "    float rand = smoothstep(0.46, 0.56, n)*(1.0 - smoothstep(0.56, 0.72, n));",
    "    vec3 unten = mix(uHor*0.55 + uMitte*0.35 + vec3(0.12, 0.1, 0.12), vec3(1.0, 0.8, 0.62), uLcGold*0.6);",
    "    vec3 oben = mix(vec3(1.0, 0.99, 0.97), vec3(1.0, 0.86, 0.62), uLcGold*0.8);",
    "    vec3 wf = mix(unten, oben, licht) + sf*(rand*1.2*pow(s, 2.0) + pow(s, 5.0)*1.1)*tag;",
    "    wf = mix(wf, mix(uOben*0.75 + vec3(0.14, 0.12, 0.28), mondF*0.95, licht*0.45), uLcNacht*0.8);",
    "    c = mix(c, wf, dichte*0.92);",
    // zweite, hohe Schicht: zarte Federwolken, ziehen langsamer
    "    vec2 uv2 = d.xz/(h + 0.05)*0.35 + vec2(uLcZeit*0.003, -uLcZeit*0.001);",
    "    float fed = smoothstep(0.55, 0.85, lcFbm(vec2(uv2.x*3.0, uv2.y*0.8)))*smoothstep(0.05, 0.3, h)*uLcWolken*0.45;",
    "    c = mix(c, mix(vec3(1.0, 0.96, 0.95), vec3(1.0, 0.75, 0.62), uLcGold)*(1.0 - uLcNacht*0.35), fed*(1.0 - dichte));",
    "#else",
    "    float n = lcFbm(uv*1.2);",
    "    float dichte = smoothstep(0.5, 0.78, n)*uLcWolken*smoothstep(0.0, 0.1, h)*(1.0 - 0.5*smoothstep(0.5, 0.95, h));",
    "    float schatt = lcFbm(uv*1.2 + sd.xz*0.08);",
    "    vec3 wf = mix(vec3(1.0, 0.985, 0.97), uHor*1.15, 0.22);",
    "    wf = mix(wf, wf*0.86 + uMitte*0.12, smoothstep(0.45, 0.85, schatt));",
    "    wf += sf*pow(s, 4.0)*1.3*tag;",
    "    wf = mix(wf, uOben*0.7 + vec3(0.12, 0.12, 0.25), uLcNacht*0.75);",
    "    c = mix(c, wf, dichte*0.9);",
    "#endif",
    "  }",
    "#endif",
    // Nacht: Sterne (Ultra: dichter, farbig, Milchstraßen-Schleier) und Mond mit Halo
    "  if (uLcNacht > 0.01 && h > 0.0) {",
    "    vec2 sp = vec2(atan(d.z, d.x)*120.0, h*160.0); float sh = lcH21(floor(sp));",
    "    float stern = step(0.985, sh)*smoothstep(0.5, 0.0, length(fract(sp) - 0.5))*(0.6 + 0.4*sin(uLcZeit*3.0 + sh*50.0));",
    "    c += vec3(1.0, 0.97, 0.9)*stern*uLcNacht*1.5;",
    "#ifdef ULTRA",
    "    vec2 sp2 = vec2(atan(d.z, d.x)*260.0, h*330.0); float sh2 = lcH21(floor(sp2) + 7.0);",
    "    float st2 = step(0.982, sh2)*smoothstep(0.45, 0.0, length(fract(sp2) - 0.5))*(0.5 + 0.5*sin(uLcZeit*(2.0 + sh2*4.0) + sh2*90.0));",
    "    c += mix(vec3(0.75, 0.95, 1.0), vec3(1.0, 0.82, 0.95), fract(sh2*31.0))*st2*uLcNacht*1.2;",
    "    float band = exp(-pow(dot(d, normalize(vec3(0.35, 0.55, 0.76)))*3.2, 2.0))*lcFbm(d.xz*6.0 + d.y*3.0);",
    "    c += vec3(0.55, 0.42, 0.75)*band*uLcNacht*0.35*smoothstep(0.05, 0.4, h);",
    "#endif",
    "  }",
    "#ifdef ULTRA",
    "  if (uLcNacht > 0.01) {",
    "    vec3 md = normalize(vec3(-sd.x, 0.42, -sd.z)); float m = dot(d, md);",
    "    float mr = 0.032; float rand1 = 1.0 - m;",
    "    c += vec3(0.75, 0.72, 1.0)*(exp(-rand1*900.0)*0.35 + exp(-rand1*90.0)*0.12)*uLcNacht;",   // Halo
    "    if (rand1 < mr*mr) {",
    "      vec3 m1 = normalize(cross(md, vec3(0.0, 1.0, 0.0))); vec3 m2 = cross(m1, md);",
    "      vec2 mp = vec2(dot(d, m1), dot(d, m2))/mr; float r2 = dot(mp, mp);",
    "      vec3 nrm = vec3(mp, sqrt(max(0.0, 1.0 - r2)));",
    "      float hell = smoothstep(-0.25, 0.35, dot(nrm, normalize(vec3(-0.55, 0.25, 0.8))));",
    "      float krater = 0.82 + 0.18*lcRausch(mp*3.0 + 4.0) - 0.12*smoothstep(0.55, 0.75, lcRausch(mp*6.0));",
    "      vec3 mondC = vec3(1.0, 0.96, 0.86)*1.45*krater;",
    "      c = mix(c, mondC, smoothstep(1.0, 0.86, r2)*mix(0.16, 1.0, hell)*uLcNacht);",
    "    }",
    "  }",
    "#endif",
    "  gl_FragColor = vec4(c, 1.0);",
    "#include <tonemapping_fragment>",
    "#include <encodings_fragment>",
    "}"].join("\n");

  // ----------------------------------------------------------------------
  // Wasser-Shader
  // ----------------------------------------------------------------------
  const WASSER_VERT = [
    "varying vec3 vW;",
    "#include <fog_pars_vertex>",
    "void main(){ vec4 w = modelMatrix*vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix*w; gl_Position = projectionMatrix*mvPosition;",
    "#include <fog_vertex>",
    "}"].join("\n");
  const WASSER_FRAG = [
    "uniform float uLcZeit; uniform float uLcNacht; uniform vec3 uLcOben; uniform vec3 uLcMitte; uniform vec3 uLcHor; uniform vec3 uLcSonne; uniform vec3 uLcSonneF; uniform float uLcGold; uniform float uLcGlitzer;",
    "uniform vec3 uTief; uniform vec3 uFlach; uniform vec3 uSchaum; uniform sampler2D uUfer; uniform vec4 uUferBox; uniform float uHatUfer; uniform float uUferMax;",
    "uniform float uWellen; uniform float uSkala; uniform float uSchaumB; uniform float uFlachB;",
    "#ifdef SPIEGEL",
    "uniform sampler2D uSpiegel; uniform mat4 uSpVP; uniform float uSpFern; uniform float uSpStaerke; uniform float uSpAn;",
    "#endif",
    "varying vec3 vW;",
    "#include <common>",
    "#include <fog_pars_fragment>",
    GLSL_RAUSCH,
    GLSL_HIMMEL,
    "vec2 lcWelle(vec2 p, vec2 dir, float k, float a, float w){ float ph = dot(dir, p)*k + uLcZeit*w; return dir*(a*k*cos(ph)); }",
    "void main(){",
    "  vec2 p = vW.xz/uSkala; float t = uLcZeit;",
    "  vec2 g = lcWelle(p, vec2(0.8, 0.6), 0.9, 0.05, 1.1) + lcWelle(p, vec2(-0.5, 0.86), 1.4, 0.035, 1.5);",
    "#ifndef EINFACH",
    "  g += lcWelle(p, vec2(0.95, -0.3), 2.3, 0.02, 2.1) + lcWelle(p, vec2(-0.2, -0.98), 3.7, 0.012, 2.8);",
    "  float e = 0.15; vec2 q = p*2.2 + vec2(t*0.25, t*0.18);",
    "  float n0 = lcRausch(q), nx = lcRausch(q + vec2(e, 0.0)), nz = lcRausch(q + vec2(0.0, e));",
    "  vec2 q2 = p*5.3 - vec2(t*0.35, -t*0.22); float m0 = lcRausch(q2), mx = lcRausch(q2 + vec2(e, 0.0)), mz = lcRausch(q2 + vec2(0.0, e));",
    "  g += vec2(nx - n0, nz - n0)/e*0.06 + vec2(mx - m0, mz - m0)/e*0.025;",
    "#endif",
    "  vec3 n = normalize(vec3(-g.x*uWellen, 1.0, -g.y*uWellen));",
    "  vec3 v = normalize(cameraPosition - vW);",
    "  float fres = 0.03 + 0.97*pow(1.0 - max(dot(n, v), 0.0), 5.0);",
    "  vec3 r = reflect(-v, n); r.y = abs(r.y);",
    "  vec3 himmel = lcHimmel(r, uLcOben, uLcMitte, uLcHor);",
    // Küstennähe aus der Uferkarte
    "  float d = uUferMax;",
    "  if (uHatUfer > 0.5) { vec2 uv = (vW.xz - uUferBox.xy)/uUferBox.z; if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) d = texture2D(uUfer, uv).r*uUferMax; }",
    "  float flach = 1.0 - smoothstep(0.0, uFlachB, d);",
    "  vec3 farbe = mix(uTief, uFlach, flach);",
    "#ifndef EINFACH",
    // Lichtnetz im flachen Wasser
    "  vec2 kp = p*1.6 + g*3.0; float k1 = abs(sin(kp.x*2.1 + t*0.9 + lcRausch(kp*1.3)*5.0)*sin(kp.y*2.3 - t*0.7 + lcRausch(kp*1.1 + 7.0)*5.0));",
    "  farbe += vec3(0.55, 0.95, 0.9)*pow(k1, 6.0)*flach*0.45*(1.0 - uLcNacht);",
    "#endif",
    "  vec3 c = mix(farbe, himmel, clamp(fres*0.8, 0.0, 0.7));",
    // Ultra: Bildschirm-Spiegelung (Strahl in Weltkoordinaten, gegen Farbe+Tiefe des letzten Bilds getestet)
    "#ifdef SPIEGEL",
    "  { vec3 rs = reflect(-v, normalize(vec3(n.x*0.4, 1.0, n.z*0.4))); vec3 hit = vec3(0.0); float tr = 0.0, tt = 0.5;",
    "    for (int i = 0; i < 22; i++) { vec3 qw = vW + rs*tt; vec4 cp = uSpVP*vec4(qw, 1.0); if (cp.w <= 0.0) break; vec2 su = cp.xy/cp.w*0.5 + 0.5;",
    "      if (su.x < 0.0 || su.y < 0.0 || su.x > 1.0 || su.y > 1.0) break;",
    "      vec4 sp = texture2D(uSpiegel, su); float sz = sp.a*uSpFern;",
    "      if (cp.w > sz + 0.03 && cp.w - sz < max(1.2, tt*0.3)) { hit = sp.rgb; vec2 rd = abs(su*2.0 - 1.0); tr = 1.0 - smoothstep(0.8, 1.0, max(rd.x, rd.y)); break; }",
    "      tt *= 1.27; }",
    "    c = mix(c, mix(farbe, hit, 0.88), tr*uSpStaerke*uSpAn*clamp(0.4 + fres*1.5, 0.0, 0.92)); }",
    "#endif",
    // Sonnenglanz + Glitzer (wird vom Bloom aufgegriffen)
    "  vec3 sd = normalize(uLcSonne); vec3 hv = normalize(sd + v); float nh = max(dot(n, hv), 0.0);",
    "  vec3 glanzF = uLcSonneF*2.0 + vec3(1.0, 0.9, 0.7)*0.7;",
    "  c += glanzF*(pow(nh, 260.0)*8.0 + pow(nh, 40.0)*0.25)*(1.0 + uLcGold*0.6)*(1.0 - uLcNacht*0.85);",
    "#ifndef EINFACH",
    "  float gl = step(0.975, lcRausch(p*16.0 + vec2(t*1.7, -t*1.3)))*pow(nh, 6.0);",
    "  c += vec3(1.0, 0.96, 0.85)*gl*6.0*(1.0 - uLcNacht);",
    // Glitzer-Pfad zur Sonne: viele kleine funkelnde Punkte, die mit den Wellen wandern (goldene Stunde: stärker, golden)
    "  { vec3 rr = reflect(-v, normalize(vec3(-g.x*uWellen*2.5, 1.0, -g.y*uWellen*2.5)));",
    "    float pfad = pow(max(dot(normalize(vec3(rr.x, abs(rr.y), rr.z)), sd), 0.0), mix(14.0, 7.0, uLcGold));",
    "    vec2 gp = vW.xz*(3.2/uSkala) + vec2(t*0.9, -t*0.7); float z1 = lcH21(floor(gp)); vec2 fz = fract(gp) - 0.5;",
    "    float fu = smoothstep(0.32, 0.0, length(fz))*step(0.82, z1)*(0.5 + 0.5*sin(t*(7.0 + z1*9.0) + z1*40.0));",
    "    c += mix(vec3(1.0, 0.98, 0.9), vec3(1.0, 0.8, 0.42), uLcGold)*fu*pfad*uLcGlitzer*(5.0 + uLcGold*6.0)*(1.0 - uLcNacht*0.8); }",
    "#endif",
    // Schaum an Küste und Ufer
    "  if (uHatUfer > 0.5) {",
    "    float ds = d/uSchaumB; float band = 1.0 - smoothstep(0.0, 1.0, ds);",
    "    float wl = sin(ds*7.0 - t*2.0 + lcRausch(p*1.4)*3.0)*0.5 + 0.5;",
    "    float schaum = band*smoothstep(0.45, 0.95, wl*0.7 + lcRausch(p*7.0/uSkala + t*0.4)*0.5);",
    "    schaum += (1.0 - smoothstep(0.0, 0.25, ds))*0.95;",
    "    c = mix(c, uSchaum, clamp(schaum, 0.0, 1.0)*0.88);",
    "  }",
    "  c = mix(c, c*vec3(0.42, 0.5, 0.95), uLcNacht*0.55);",
    "  gl_FragColor = vec4(c, 1.0);",
    "#include <tonemapping_fragment>",
    "#include <encodings_fragment>",
    "#include <fog_fragment>",
    "}"].join("\n");

  // ----------------------------------------------------------------------
  // Material-Aufwertung (wird per onBeforeCompile in Standard/Phong-Shader eingefügt)
  // ----------------------------------------------------------------------
  const MAT_PARS_FRAG = [
    "uniform float uLcZeit; uniform float uLcNacht; uniform float uLcRim; uniform vec3 uLcRimF;",
    "uniform vec3 uLcOben; uniform vec3 uLcMitte; uniform vec3 uLcHor;",
    "uniform float uLcNebel; uniform float uLcNebelH; uniform float uLcNebelAbfall; uniform float uLcNebelDichte;",
    "uniform float uLcAo; uniform float uLcBoden; uniform float uLcAoH; uniform float uLcGoldGlow; uniform float uLcDaemmer;",
    "varying vec3 vLcW; varying vec3 vLcN;",
    GLSL_RAUSCH,
    GLSL_HIMMEL,
    // Fensterraster über Weltkoordinaten: liefert Maske (0/1) und Zufallswert der Zelle
    "uniform vec2 uLcFD;",
    "float lcFenster(out float zufall){",
    "  vec3 an = abs(normalize(vLcN)); zufall = 0.0; if (an.y > 0.6) return 0.0;",
    "  float u = an.x > an.z ? vLcW.z : vLcW.x;",
    "  vec2 zell = vec2(u*uLcFD.x, vLcW.y*uLcFD.y); vec2 id = floor(zell); vec2 f = fract(zell);",
    "  zufall = lcH21(id + floor(vLcW.xz*0.13)*7.0);",
    "  float m = step(0.18, f.x)*step(f.x, 0.82)*step(0.22, f.y)*step(f.y, 0.8);",
    "  return m*step(0.6/uLcFD.y, vLcW.y);",
    "}"
  ].join("\n");

  function injizieren(sh, art, fenster) {
    sh.uniforms = sh.uniforms || {};
    Object.keys(U).forEach(k => { sh.uniforms[k] = U[k]; });
    // Vertex: Weltposition und Weltnormale (auch für InstancedMesh)
    sh.vertexShader = "varying vec3 vLcW; varying vec3 vLcN;\n" + sh.vertexShader.replace("#include <project_vertex>", [
      "#include <project_vertex>",
      "{ vec4 lcw = vec4(transformed, 1.0); vec3 lcn = objectNormal;",
      "#ifdef USE_INSTANCING",
      "  lcw = instanceMatrix*lcw; lcn = mat3(instanceMatrix)*lcn;",
      "#endif",
      "  vLcW = (modelMatrix*lcw).xyz; vLcN = normalize(mat3(modelMatrix)*lcn); }"].join("\n"));
    let fs = sh.fragmentShader;
    fs = "#define LC_FX 1\n" + fs.replace("#include <common>", "#include <common>\n" + MAT_PARS_FRAG);
    if (fenster) {
      fs = fs.replace("#include <color_fragment>", [
        "#include <color_fragment>",
        "float lcZf; float lcFm = lcFenster(lcZf);",
        "diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.42, 0.72, 0.95), vec3(0.75, 0.92, 1.0), lcZf), lcFm*0.75*(1.0 - uLcNacht));"].join("\n"));
      fs = fs.replace("#include <emissivemap_fragment>", [
        "#include <emissivemap_fragment>",
        "{ float an = step(0.42, lcZf); vec3 lf = mix(vec3(1.0, 0.78, 0.4), vec3(1.0, 0.93, 0.7), fract(lcZf*7.0));",
        "  totalEmissiveRadiance += lf*lcFm*an*uLcNacht*2.2; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.16, 0.4), lcFm*(1.0 - an)*uLcNacht*0.6); }"].join("\n"));
    }
    const extra = ["vec3 lcV = normalize(vViewPosition); float lcNv = clamp(dot(normal, lcV), 0.0, 1.0);",
      "float lcSenk = 1.0 - abs(normalize(vLcN).y); outgoingLight += uLcRimF*pow(1.0 - lcNv, 4.0)*lcSenk*lcSenk*uLcRim*RIM;",
      // Kontakt-AO: senkrechte Flächen werden zum Boden hin weich lavendel (nie schwarz) abgedunkelt
      "{ float lcA = uLcAo*(1.0 - smoothstep(0.0, uLcAoH, vLcW.y - uLcBoden))*smoothstep(0.2, 0.8, lcSenk)*step(uLcBoden - 0.05, vLcW.y);",
      "  outgoingLight *= mix(vec3(1.0), vec3(0.66, 0.64, 0.9), lcA); }"];
    if (art === "glas") extra.push(
      "{ vec3 lcRw = inverseTransformDirection(reflect(-lcV, normal), viewMatrix); vec3 lcHi = lcHimmel(lcRw, uLcOben, uLcMitte, uLcHor);",
      "  float lcF = 0.1 + 0.9*pow(1.0 - lcNv, 4.0);",
      "  outgoingLight = mix(outgoingLight, lcHi*1.05, lcF*0.35*(1.0 - uLcNacht*0.75));",
      // schmaler, wandernder Glanzstreifen (Cartoon-Spiegelung)
      "  float lcB = smoothstep(0.985, 1.0, sin(((vLcW.x + vLcW.z)*0.7 + vLcW.y*0.5)*uLcFD.y*0.4 - uLcZeit*0.5)*0.5 + 0.5);",
      "  outgoingLight += (lcHi*0.5 + vec3(0.2))*lcB*0.3*(1.0 - uLcNacht);",
      "#ifndef USE_MAP",
      // Sprossen/Geschossbänder für Glas ohne eigene Textur
      "  { vec3 an = abs(normalize(vLcN)); float u = an.x > an.z ? vLcW.z : vLcW.x;",
      "    float sp = max(step(0.93, fract(u*uLcFD.x*0.5)), step(0.9, fract(vLcW.y*uLcFD.y))) * step(an.y, 0.6);",
      "    outgoingLight = mix(outgoingLight, vec3(0.85, 0.92, 1.0)*(0.6 + 0.4*(1.0 - uLcNacht)), sp*0.55); }",
      "#endif",
      "}");
    if (art === "gold") extra.push(
      "{ vec2 lcG = floor(vec2(vLcW.x + vLcW.z, vLcW.y)*28.0); float lcR = lcH21(lcG);",
      "  float lcS = step(0.992, lcR)*max(0.0, sin(uLcZeit*4.0 + lcR*60.0));",
      "  outgoingLight += vec3(1.0, 0.9, 0.6)*lcS*6.0 + vec3(1.0, 0.75, 0.3)*pow(1.0 - lcNv, 2.5)*0.25;",
      // Gold-Glühen: nur echte Glanzlichter werden heller (der Bloom greift sie auf), in der Dämmerung etwas mehr
      "  float lcGl = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));",
      "  outgoingLight += outgoingLight*vec3(1.0, 0.85, 0.55)*smoothstep(0.75, 2.0, lcGl)*uLcGoldGlow*(1.0 + uLcDaemmer*0.5); }");
    fs = fs.replace("gl_FragColor = vec4( outgoingLight, diffuseColor.a );", extra.join("\n") + "\ngl_FragColor = vec4( outgoingLight, diffuseColor.a );");
    // Höhennebel: zusätzlicher Dunst knapp über dem Boden/Wasser, oben klar
    fs = fs.replace("#include <fog_fragment>", [
      "#include <fog_fragment>",
      "#ifdef USE_FOG",
      "#ifdef FOG_EXP2",
      "  float lcDn = 1.0 - exp(-fogDepth*uLcNebelDichte);",
      "#else",
      "  float lcDn = clamp((fogDepth - fogNear*0.4)/max(fogFar - fogNear*0.4, 1.0), 0.0, 1.0);",   // Nähe bleibt klar
      "#endif",
      "{ float lcHn = exp(-max(vLcW.y - uLcNebelH, 0.0)*uLcNebelAbfall);",
      "  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(lcHn*lcDn*uLcNebel, 0.0, 0.85)); }",
      "#endif"].join("\n"));
    sh.fragmentShader = "#define RIM 1.0\n" + fs;
  }

  // gemeinsame Uniforms (ein Objekt für alle aufgewerteten Materialien)
  const U = {
    uLcZeit: { value: 0 }, uLcNacht: { value: 0 }, uLcRim: { value: 0.3 }, uLcRimF: { value: lin("#fff0c8") },
    uLcOben: { value: lin("#3d9df0") }, uLcMitte: { value: lin("#a9dcf7") }, uLcHor: { value: lin("#ffd98a") },
    uLcSonne: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() }, uLcSonneF: { value: new THREE.Color(1, 0.75, 0.4).multiplyScalar(0.7) },
    uLcFD: { value: new THREE.Vector2(2.4, 2.6) }, uLcNebel: { value: 0.32 }, uLcNebelH: { value: 0 }, uLcNebelAbfall: { value: 0.45 }, uLcNebelDichte: { value: 0.012 },
    uLcAo: { value: 0.55 }, uLcBoden: { value: 0 }, uLcAoH: { value: 1.2 }, uLcGoldGlow: { value: 1.6 }, uLcGold: { value: 0 }, uLcDaemmer: { value: 0 }
  };

  // ----------------------------------------------------------------------
  // Partikel – zwei Punkte-Systeme (additiv: Funken/Glitzer/Münze; normal: Staub/Konfetti)
  // ----------------------------------------------------------------------
  const WIND = { x: 0.9, z: 0.35 };   // gemeinsamer Wind für Blüten/Blätter (fx.partikel.wind({ richtung }))
  function partikelSystem(max, additiv) {
    const pos = new Float32Array(max * 3), vel = new Float32Array(max * 3), col = new Float32Array(max * 3);
    const alp = new Float32Array(max), gr = new Float32Array(max), typ = new Float32Array(max), rot = new Float32Array(max);
    const leben = new Float32Array(max), leben0 = new Float32Array(max), schwer = new Float32Array(max), bremse = new Float32Array(max);
    const gr0 = new Float32Array(max), grEnde = new Float32Array(max), rotV = new Float32Array(max), alpha0 = new Float32Array(max);
    const windF = new Float32Array(max), schwank = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    const A = { position: [pos, 3], aColor: [col, 3], aAlpha: [alp, 1], aSize: [gr, 1], aTyp: [typ, 1], aRot: [rot, 1] };
    const attr = {};
    Object.keys(A).forEach(k => { const a = new THREE.BufferAttribute(A[k][0], A[k][1]); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, a); attr[k] = a; });
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additiv ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 400 }, uZeit: U.uLcZeit },
      vertexShader: [
        "uniform float uScale; attribute vec3 aColor; attribute float aAlpha; attribute float aSize; attribute float aTyp; attribute float aRot;",
        "varying vec3 vC; varying float vA; varying float vT; varying float vR;",
        "void main(){ vec4 mv = modelViewMatrix*vec4(position, 1.0); gl_Position = projectionMatrix*mv;",
        "  gl_PointSize = clamp(aSize*uScale/max(0.05, -mv.z), 1.0, 256.0); vC = aColor; vA = aAlpha; vT = aTyp; vR = aRot; }"].join("\n"),
      fragmentShader: [
        "varying vec3 vC; varying float vA; varying float vT; varying float vR;",
        "void main(){ if (vA <= 0.0) discard; vec2 p = gl_PointCoord*2.0 - 1.0;",
        "  float c = cos(vR), s = sin(vR); vec2 q = vec2(c*p.x - s*p.y, s*p.x + c*p.y); float a; vec3 f = vC;",
        "  if (vT < 0.5) { float d = length(p); a = 1.0 - smoothstep(0.35, 1.0, d); }",                                       // weicher Punkt
        "  else if (vT < 1.5) { float d = length(q); float kern = exp(-d*d*9.0);",                                            // Glitzerstern
        "    float kreuz = max(0.0, 1.0 - abs(q.x)*8.0)*max(0.0, 1.0 - abs(q.y)) + max(0.0, 1.0 - abs(q.y)*8.0)*max(0.0, 1.0 - abs(q.x));",
        "    a = clamp(kern + kreuz, 0.0, 1.0); f = mix(vC, vec3(1.0), kern*0.7); }",
        "  else if (vT < 2.5) { float d = length(p); a = exp(-d*d*5.0); f = mix(vC, vec3(1.0, 0.98, 0.9), exp(-d*d*16.0)); }", // Funke
        "  else if (vT < 3.5) { float k = abs(cos(vR*1.7)); if (abs(q.x) > 0.75 || abs(q.y) > 0.42*k + 0.06) discard; a = 1.0; f = vC*(0.75 + 0.35*k); }", // Konfetti
        "  else if (vT < 4.5) { float k = 0.35 + 0.65*abs(cos(vR*1.3)); vec2 b = vec2(q.x/k, q.y*1.6); float d = length(b) + 0.25*abs(b.x)*step(0.0, b.y);",  // Blüte/Blatt, taumelt
        "    a = 1.0 - smoothstep(0.72, 0.9, d); f = vC*(0.82 + 0.3*k) + vec3(0.08)*(1.0 - smoothstep(0.0, 0.08, abs(q.x))); }",
        "  else { float d = length(p); a = exp(-d*d*3.0)*(0.55 + 0.45*sin(q.y*9.0 + vR*6.0)); f = vC; }",            // Hitzeflimmern (zart)
        "  gl_FragColor = vec4(f, a*vA);", "#include <tonemapping_fragment>", "#include <encodings_fragment>", "}"].join("\n")
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5; pts.userData.lcFxSkip = true;
    let frei = 0, aktiv = 0;
    function emit(o) {
      const i = frei; frei = (frei + 1) % max; if (aktiv < max) aktiv++;
      pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
      vel[i * 3] = o.vx; vel[i * 3 + 1] = o.vy; vel[i * 3 + 2] = o.vz;
      col[i * 3] = o.c.r; col[i * 3 + 1] = o.c.g; col[i * 3 + 2] = o.c.b;
      leben[i] = leben0[i] = o.leben; gr0[i] = o.gr; grEnde[i] = o.grEnde !== undefined ? o.grEnde : o.gr; gr[i] = o.gr;
      typ[i] = o.typ; windF[i] = o.wind || 0; schwank[i] = o.schwank || 0; rot[i] = o.rot || 0; rotV[i] = o.rotV || 0; schwer[i] = o.schwer || 0; bremse[i] = o.bremse || 0; alpha0[i] = o.alpha !== undefined ? o.alpha : 1; alp[i] = alpha0[i];
    }
    function update(dt) {
      let hoechster = -1;
      for (let i = 0; i < max; i++) {
        if (leben[i] <= 0) { if (alp[i] !== 0) alp[i] = 0; continue; }
        leben[i] -= dt; if (leben[i] <= 0) { alp[i] = 0; continue; }
        hoechster = i;
        const k = 1 - leben[i] / leben0[i], b = Math.exp(-bremse[i] * dt);
        vel[i * 3] *= b; vel[i * 3 + 1] = vel[i * 3 + 1] * b + schwer[i] * dt; vel[i * 3 + 2] *= b;
        if (windF[i] > 0) { const wf = windF[i] * dt * 0.9; vel[i * 3] += (WIND.x * windF[i] - vel[i * 3]) * wf; vel[i * 3 + 2] += (WIND.z * windF[i] - vel[i * 3 + 2]) * wf; }
        if (schwank[i] > 0) { const ph = leben[i] * 2.6 + i; pos[i * 3] += Math.sin(ph) * schwank[i] * dt; pos[i * 3 + 2] += Math.cos(ph * 0.8) * schwank[i] * dt; }
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        rot[i] += rotV[i] * dt;
        gr[i] = gr0[i] + (grEnde[i] - gr0[i]) * k;
        const ein = Math.min(1, k * 12), aus = 1 - Math.pow(k, 2.2);
        alp[i] = alpha0[i] * ein * aus * (typ[i] === 1 ? 0.7 + 0.3 * Math.sin(rot[i] * 3 + i) : 1);
      }
      geo.setDrawRange(0, hoechster + 1);
      if (hoechster >= 0) Object.keys(attr).forEach(k => { attr[k].needsUpdate = true; });
      pts.visible = hoechster >= 0;
    }
    return { pts, emit, update, mat, geo, max };
  }

  const PALETTE = {
    funken: ["#fff3b0", "#ffd24f", "#ffb347", "#ffffff"],
    staub: ["#fff6e2", "#fff0d2", "#ffffff", "#f6f2ff"],
    glitzer: ["#ffffff", "#7ff6ff", "#ffe58a", "#ff9fd8", "#c8b6ff"],
    muenze: ["#ffe58a", "#ffd24f", "#fff6c9", "#ffffff"],
    konfetti: ["#ff5d8f", "#ffc531", "#16c8c0", "#3d8bff", "#7be05a", "#ff8a3d", "#a77bff", "#ffffff"],
    platsch: ["#ffffff", "#c9fbff", "#7ff0ea", "#e8fffd"],
    blueten: ["#ffb3d1", "#ffd1e3", "#ffffff", "#ffc6a8", "#ff9ec4"],
    blaetter: ["#7be05a", "#a6ef6b", "#4fd18b", "#ffd75e"],
    hitze: ["#fff4d6", "#ffffff"]
  };
  const PAL_LIN = {}; Object.keys(PALETTE).forEach(k => { PAL_LIN[k] = PALETTE[k].map(lin); });

  // ----------------------------------------------------------------------
  // Uferkarte: Draufsicht der Szene -> Land/Wasser-Maske -> Abstandsfeld (für Schaum & Flachwasser)
  // ----------------------------------------------------------------------
  function uferKarte(renderer, scene, wasserMesh, o) {
    const res = o.aufloesung || 256, groesse = o.groesse || 80, wy = wasserMesh.getWorldPosition(new THREE.Vector3()).y;
    const mitte = o.mitte || [wasserMesh.position.x, wasserMesh.position.z];
    const schwelle = wy + (o.schwelle !== undefined ? o.schwelle : 0.1), UMAX = o.uferMax || 6;
    const rt = new THREE.WebGLRenderTarget(res, res, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RGBAFormat });
    const cam = new THREE.OrthographicCamera(-groesse / 2, groesse / 2, groesse / 2, -groesse / 2, 1, 600);
    cam.position.set(mitte[0], wy + 300, mitte[1]); cam.up.set(0, 0, -1); cam.lookAt(mitte[0], wy, mitte[1]); cam.updateMatrixWorld();
    const ueber = new THREE.ShaderMaterial({
      uniforms: { uS: { value: schwelle } },
      vertexShader: "varying float vY;\n#include <common>\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\nvec4 w = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nw = instanceMatrix*w;\n#endif\nvY = (modelMatrix*w).y; }",
      fragmentShader: "uniform float uS; varying float vY; void main(){ gl_FragColor = vec4(vec3(vY > uS ? 1.0 : 0.0), 1.0); }",
      side: THREE.DoubleSide
    });
    const versteckt = [];
    scene.traverse(x => {
      if (!x.visible) return;
      const m = x.material, tr = m && (Array.isArray(m) ? m.some(q => q.transparent) : m.transparent);
      if (x === wasserMesh || x.isPoints || x.isSprite || x.isLine || tr || (x.isMesh && m && m.isShaderMaterial && m.side === THREE.BackSide)) { versteckt.push(x); x.visible = false; }
    });
    const alt = { ziel: renderer.getRenderTarget(), farbe: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), ov: scene.overrideMaterial, bg: scene.background, fog: scene.fog, schatten: renderer.shadowMap.autoUpdate };
    let daten = new Uint8Array(res * res * 4);
    try {
      scene.overrideMaterial = ueber; scene.background = null; scene.fog = null; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, res, res, daten);
    } finally {
      renderer.setRenderTarget(alt.ziel); renderer.setClearColor(alt.farbe, alt.a); scene.overrideMaterial = alt.ov; scene.background = alt.bg; scene.fog = alt.fog; renderer.shadowMap.autoUpdate = alt.schatten;
      versteckt.forEach(x => { x.visible = true; }); rt.dispose(); ueber.dispose();
    }
    // Abstandsfeld (Chamfer 3-4). Zeile j der Pixel (von unten) entspricht z = mitte + g/2 - (j+.5)*g/res
    const n = res, INF = 1e9, d = new Float32Array(n * n);
    let land = 0;
    for (let r = 0; r < n; r++) for (let x = 0; x < n; x++) { const j = n - 1 - r, ist = daten[(j * n + x) * 4] > 127; d[r * n + x] = ist ? 0 : INF; if (ist) land++; }
    const pass = (r0, r1, dr, x0, x1, dx) => {
      for (let r = r0; r !== r1; r += dr) for (let x = x0; x !== x1; x += dx) {
        const i = r * n + x; let v = d[i]; if (v === 0) continue;
        const xa = x - dx, ra = r - dr;
        if (xa >= 0 && xa < n) v = Math.min(v, d[r * n + xa] + 3);
        if (ra >= 0 && ra < n) { v = Math.min(v, d[ra * n + x] + 3); if (xa >= 0 && xa < n) v = Math.min(v, d[ra * n + xa] + 4); const xb = x + dx; if (xb >= 0 && xb < n) v = Math.min(v, d[ra * n + xb] + 4); }
        d[i] = v;
      }
    };
    pass(0, n, 1, 0, n, 1); pass(n - 1, -1, -1, n - 1, -1, -1);
    const zelle = groesse / res, out = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { const w = Math.min(UMAX, d[i] / 3 * zelle), b = Math.round(w / UMAX * 255); out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = b; out[i * 4 + 3] = 255; }
    const tex = new THREE.DataTexture(out, n, n, THREE.RGBAFormat); tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    return { tex, box: new THREE.Vector4(mitte[0] - groesse / 2, mitte[1] - groesse / 2, groesse, 0), uMax: UMAX, landAnteil: land / (n * n) };
  }

  // ----------------------------------------------------------------------
  // init
  // ----------------------------------------------------------------------
  function init(o) {
    o = o || {};
    const renderer = o.renderer, scene = o.scene;
    let camera = o.camera;
    if (!renderer || !scene || !camera) throw new Error("LC_EFFEKTE.init braucht renderer, scene, camera");
    const hatPost = !!(THREE.EffectComposer && THREE.RenderPass && THREE.ShaderPass && THREE.CopyShader);
    const hatBloom = hatPost && !!(THREE.UnrealBloomPass && THREE.LuminosityHighPassShader);
    const gl2 = !!renderer.capabilities.isWebGL2;
    const halbFloat = gl2 && !!(renderer.extensions.get("EXT_color_buffer_float") || renderer.extensions.get("EXT_color_buffer_half_float"));
    const toneMap0 = renderer.toneMapping;

    let auto = !o.qualitaet || o.qualitaet === "auto";
    let stufe = auto ? (o.start || (gl2 ? "hoch" : "mittel")) : o.qualitaet;
    if (!STUFEN[stufe]) stufe = "mittel";
    const ultraMoeglich = () => gl2 && halbFloat && hatPost && !!(THREE.Pass && THREE.FullScreenQuad && THREE.DepthTexture);
    if (stufe === "ultra" && !ultraMoeglich()) stufe = "hoch";
    let S = STUFEN[stufe];
    window.LC_EFFEKTE.aktuelleStufe = stufe;
    let aktivAn = true;
    const opt = Object.assign({ bloomStaerke: 0.45, bloomRadius: 0.35, bloomSchwelle: 4.0, bloomSchwelleNacht: 0.9, bloomSchwelleLdr: 0.9, hdr: true, vignette: 0.22, saettigung: 1.22, waerme: 0.55, kontrast: 1.08, helligkeit: 1.02, partikelSkala: 1 }, o);

    // ---------- Nachbearbeitung ----------
    let composer = null, renderPass = null, bloomPass = null, gradePass = null, fxaaPass = null;
    // HDR: Ist Nachbearbeitung aktiv und gibt es Float-Ziele, rendert die Szene ohne Tone-Mapping, ACES kommt erst im
    // Farbkorrektur-Pass. So leuchten nur wirklich helle Dinge (Lichter, Sonne, Glanz) – nicht jede weiße Wand.
    // r128 kompiliert Materialien bei geändertem renderer.toneMapping nicht selbst neu, daher needsUpdate für alle.
    const hdrMoeglich = () => halbFloat && opt.hdr !== false && toneMap0 !== THREE.NoToneMapping;
    function toneMappingSetzen(soll) {
      if (renderer.toneMapping === soll) return;
      renderer.toneMapping = soll;
      scene.traverse(x => { const m = x.material; if (!m) return; (Array.isArray(m) ? m : [m]).forEach(q => { q.needsUpdate = true; }); });
      paare.forEach(p => { p.c.needsUpdate = true; p.m.needsUpdate = true; });
    }
    const groesse = new THREE.Vector2(), letzteGr = new THREE.Vector3(-1, -1, -1);
    // Ultra-Zustand: Pässe, Spiegel-Ziel (Farbe + Tiefe des letzten Bilds), Tiefenschärfe-Ziele
    const UL = { ultraPass: null, spiegelPass: null, spRt: null, spiegelTex: { value: null }, spVP: { value: new THREE.Matrix4() }, spFern: { value: 2000 }, spAn: { value: 0 }, spBereit: false,
      dof: 0, dofSoll: 0, fokus: 20, fokusSoll: 20, dofB: 25, tiefen: [] };
    const sonneTmp = new THREE.Vector3(), blickTmp = new THREE.Vector3();
    function vollbildPass(frag, uniforms, swap, ziel) {
      const mat = new THREE.ShaderMaterial({ uniforms: Object.assign({ tDiffuse: { value: null }, tTiefe: { value: null }, uNah: { value: 0.1 }, uFern: { value: 2000 }, uProj: { value: new THREE.Vector2(1, 1) } }, uniforms),
        vertexShader: VOLLBILD_VERT, fragmentShader: frag, depthTest: false, depthWrite: false });
      const p = new THREE.Pass(), quad = new THREE.FullScreenQuad(mat);
      p.needsSwap = swap; p.material = mat;
      p.render = function (r, writeBuffer, readBuffer) {
        const u = mat.uniforms;
        u.tDiffuse.value = readBuffer.texture; u.tTiefe.value = readBuffer.depthTexture;
        u.uNah.value = camera.near; u.uFern.value = camera.far; u.uProj.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
        r.setRenderTarget(ziel ? ziel() : this.renderToScreen ? null : writeBuffer); quad.render(r);
      };
      p.dispose = () => { quad.dispose(); mat.dispose(); };
      return p;
    }
    function ultraPaesse() {
      // beide Ping-Pong-Ziele brauchen eine eigene Tiefentextur (clone() würde sie teilen -> Rückkopplung)
      [composer.renderTarget1, composer.renderTarget2].forEach(rt => { const t = new THREE.DepthTexture(); t.type = THREE.UnsignedIntType; rt.depthTexture = t; UL.tiefen.push(t); });
      UL.spRt = new THREE.WebGLRenderTarget(Math.max(1, groesse.x * renderer.getPixelRatio() / 2), Math.max(1, groesse.y * renderer.getPixelRatio() / 2),
        { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false });
      UL.spiegelTex.value = UL.spRt.texture; UL.spBereit = false; UL.spAn.value = 0;
      UL.spiegelPass = vollbildPass(SPIEGEL_FRAG, {}, false, () => UL.spRt);
      const spRender = UL.spiegelPass.render;
      UL.spiegelPass.render = function (r, w, rb) {   // Kamera dieses Bilds merken: das Wasser im nächsten Bild projiziert damit
        spRender.call(this, r, w, rb);
        UL.spVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); UL.spFern.value = camera.far; UL.spAn.value = UL.spBereit ? 1 : 0; UL.spBereit = true;
      };
      UL.ultraPass = vollbildPass(ULTRA_FRAG, { uAufl: { value: new THREE.Vector2(1, 1) }, uAo: { value: 1 }, uAoR: { value: 2.0 }, uAoF: { value: lin("#a69ee8") },
        uSonneUv: { value: new THREE.Vector3(0.5, 0.8, 0) }, uStrahlF: { value: new THREE.Color(1, 0.8, 0.45) }, uStrahlen: { value: 0 },
        uDof: { value: 0 }, uFokus: { value: 20 }, uDofB: { value: 25 },
        uHitze: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uZeitU: { value: 0 } }, true);
      composer.addPass(UL.spiegelPass); composer.addPass(UL.ultraPass);
    }
    function ultraWeg() {
      if (UL.ultraPass) { UL.ultraPass.dispose(); UL.spiegelPass.dispose(); }
      if (UL.spRt) UL.spRt.dispose();
      UL.tiefen.forEach(t => t.dispose()); UL.tiefen.length = 0;
      UL.ultraPass = UL.spiegelPass = UL.spRt = null; UL.spiegelTex.value = null; UL.spBereit = false; UL.spAn.value = 0;
    }
    function ultraUniforms() {
      const u = UL.ultraPass.material.uniforms;
      u.uAufl.value.set(groesse.x, groesse.y);
      // Sonne auf dem Bildschirm (Richtung weit weg projiziert); hinter der Kamera: keine Strahlen
      sonneTmp.copy(U.uLcSonne.value).normalize(); camera.getWorldDirection(blickTmp);
      const vorn = sonneTmp.dot(blickTmp);
      sonneTmp.multiplyScalar(camera.far * 0.5).add(camera.position).project(camera);
      const rand = Math.max(Math.abs(sonneTmp.x), Math.abs(sonneTmp.y));
      const sicht = vorn > 0 ? klemme((2.2 - rand) / 1.2, 0, 1) * klemme(vorn * 3, 0, 1) : 0;
      u.uSonneUv.value.set(sonneTmp.x * 0.5 + 0.5, sonneTmp.y * 0.5 + 0.5, sicht);
      const g = U.uLcGold.value;
      u.uStrahlen.value = sicht * (0.3 + g * 0.9) * (1 - nacht * 0.85);
      u.uStrahlF.value.setRGB(1, 0.86 - g * 0.12, 0.6 - g * 0.22).multiplyScalar(hdrMoeglich() ? 0.55 : 0.3);
      u.uAo.value = aktivAn ? 1 : 0;
      UL.dof += (UL.dofSoll - UL.dof) * 0.08; UL.fokus += (UL.fokusSoll - UL.fokus) * 0.15;
      hitzeUniforms(u.uHitze.value); u.uZeitU.value = J.t;
      u.uDof.value = UL.dof < 0.005 ? 0 : UL.dof; u.uFokus.value = UL.fokus; u.uDofB.value = UL.dofB;
    }
    function tiefenschaerfe(staerke, fokus, bereich) {
      UL.dofSoll = klemme(staerke || 0, 0, 1);
      if (fokus !== undefined) UL.fokusSoll = Math.max(0.5, fokus);
      if (bereich !== undefined) UL.dofB = Math.max(1, bereich);
      return S.ultra;
    }
    // Ultra-Env-Map: PMREM aus dem aktuellen Himmel, wird bei Tageszeit-Wechsel neu gebacken (höchstens alle 1,5 s)
    const UE = { rt: null, alt: undefined, pm: null, szene: null, mat: null, t: 0, sig: "" };
    function ultraUmgebung(an) {
      if (!an) {
        if (UE.rt) { if (scene.environment === UE.rt.texture) scene.environment = UE.alt || null; UE.rt.dispose(); UE.rt = null; }
        return;
      }
      const jetzt = performance.now(), sig = Math.round(nacht * 10) + "/" + Math.round(U.uLcGold.value * 10) + "/" + Math.round(U.uLcDaemmer.value * 10);
      if (UE.rt && (sig === UE.sig || jetzt - UE.t < 1500)) return;
      try {
        const q = H.quelle || himmelU;
        if (!UE.szene) {
          UE.szene = new THREE.Scene();
          UE.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, defines: { OKT: 2 }, uniforms: { uOben: { value: new THREE.Color() }, uMitte: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSonne: { value: new THREE.Vector3() }, uSonneF: { value: new THREE.Color() }, uLcZeit: { value: 0 }, uLcNacht: { value: 0 }, uLcGold: { value: 0 }, uLcDaemmer: { value: 0 }, uLcWolken: { value: 0 }, uLcStrahlen: { value: 0 }, uLcScheibe: { value: 1 } }, vertexShader: HIMMEL_VERT, fragmentShader: HIMMEL_FRAG });
          UE.szene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), UE.mat));
          const boden = new THREE.Mesh(new THREE.CircleGeometry(90, 24), new THREE.MeshBasicMaterial({ color: lin("#bff4ea") })); boden.rotation.x = -Math.PI / 2; boden.position.y = -6; UE.szene.add(boden);
          UE.pm = new THREE.PMREMGenerator(renderer);
        }
        const u = UE.mat.uniforms;
        u.uOben.value.copy(q.uOben.value); u.uMitte.value.copy(q.uMitte.value); u.uHor.value.copy(q.uHor.value); u.uSonne.value.copy(q.uSonne.value); u.uSonneF.value.copy(q.uSonneF.value);
        u.uLcNacht.value = nacht; u.uLcGold.value = U.uLcGold.value; u.uLcDaemmer.value = U.uLcDaemmer.value;
        const neu = UE.pm.fromScene(UE.szene, 0.02, 0.1, 300);
        if (!UE.rt) UE.alt = scene.environment; else UE.rt.dispose();
        UE.rt = neu; scene.environment = neu.texture; UE.sig = sig; UE.t = jetzt;
      } catch (e) { console.warn("LC_EFFEKTE: Ultra-Umgebung", e && e.message); UE.t = jetzt; }
    }
    function postBauen() {
      postWeg();
      if (!hatPost || !S.grade) return;
      renderer.getSize(groesse); const pr = renderer.getPixelRatio();
      const pars = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: halbFloat ? THREE.HalfFloatType : THREE.UnsignedByteType, stencilBuffer: false };
      let rt;
      if (S.msaa && gl2 && THREE.WebGLMultisampleRenderTarget) { rt = new THREE.WebGLMultisampleRenderTarget(groesse.x * pr, groesse.y * pr, pars); rt.samples = 4; }
      else rt = new THREE.WebGLRenderTarget(groesse.x * pr, groesse.y * pr, pars);
      composer = new THREE.EffectComposer(renderer, rt);
      composer.setPixelRatio(pr); composer.setSize(groesse.x, groesse.y);
      renderPass = new THREE.RenderPass(scene, camera); composer.addPass(renderPass);
      if (S.ultra) ultraPaesse();
      if (S.bloom && hatBloom) {
        bloomPass = new THREE.UnrealBloomPass(new THREE.Vector2(groesse.x, groesse.y), opt.bloomStaerke, opt.bloomRadius, hdrMoeglich() ? opt.bloomSchwelle : opt.bloomSchwelleLdr);
        composer.addPass(bloomPass);
      }
      gradePass = new THREE.ShaderPass(GradeShader);
      const gu = gradePass.uniforms;
      gu.uVignette.value = opt.vignette; gu.uSaett.value = opt.saettigung; gu.uWaerme.value = opt.waerme; gu.uKontrast.value = opt.kontrast; gu.uHell.value = opt.helligkeit;
      gu.uSrgb.value = renderer.outputEncoding === THREE.sRGBEncoding ? 1 : 0;
      gu.uTone.value = hdrMoeglich() ? 1 : 0;
      composer.addPass(gradePass);
      if (S.fxaa && THREE.FXAAShader) { fxaaPass = new THREE.ShaderPass(THREE.FXAAShader); composer.addPass(fxaaPass); }
      letzteGr.set(-1, -1, -1);
    }
    function postWeg() {
      if (!composer) return;
      [composer.renderTarget1, composer.renderTarget2].forEach(r => r && r.dispose());
      if (bloomPass && bloomPass.dispose) bloomPass.dispose();
      ultraWeg();
      composer = renderPass = bloomPass = gradePass = fxaaPass = null;
    }
    function groesseCheck() {
      renderer.getSize(groesse); const pr = renderer.getPixelRatio();
      if (groesse.x === letzteGr.x && groesse.y === letzteGr.y && pr === letzteGr.z) return;
      letzteGr.set(groesse.x, groesse.y, pr);
      if (composer) { composer.setPixelRatio(pr); composer.setSize(groesse.x, groesse.y); }
      if (UL.spRt) { UL.spRt.setSize(Math.max(1, groesse.x * pr / 2), Math.max(1, groesse.y * pr / 2)); UL.spBereit = false; UL.spAn.value = 0; }
      if (gradePass) gradePass.uniforms.uAufl.value.set(groesse.x, groesse.y);
      if (fxaaPass) fxaaPass.material.uniforms.resolution.value.set(1 / (groesse.x * pr), 1 / (groesse.y * pr));
    }

    // ---------- Himmel ----------
    const H = { mesh: null, eigen: false, mat: null, alt: null, quelle: null, hintergrund: undefined };
    const himmelU = {
      uOben: { value: lin("#58a8f2") }, uMitte: { value: lin("#b4e2f6") }, uHor: { value: lin("#ffd98a") },
      uSonne: { value: new THREE.Vector3(0.45, 0.3, -0.84).normalize() }, uSonneF: { value: new THREE.Color(1, 0.72, 0.38).multiplyScalar(0.8) }
    };
    function himmelMaterial(uniforms, vert) {
      return new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        defines: Object.assign({ OKT: S.okt, WOLKEN: S.wolken ? 1 : 0 }, S.ultra ? { ULTRA: 1 } : {}),
        uniforms: Object.assign({}, uniforms, { uLcZeit: U.uLcZeit, uLcNacht: U.uLcNacht, uLcGold: U.uLcGold, uLcDaemmer: U.uLcDaemmer, uLcWolken: { value: 1 }, uLcStrahlen: { value: 1 }, uLcScheibe: { value: 1 } }),
        vertexShader: vert || HIMMEL_VERT, fragmentShader: HIMMEL_FRAG
      });
    }
    function wolkenDefine(m) { if (!m) return; m.defines.OKT = S.okt; if (S.wolken) m.defines.WOLKEN = 1; else delete m.defines.WOLKEN; if (S.ultra) m.defines.ULTRA = 1; else delete m.defines.ULTRA; m.needsUpdate = true; }
    function himmel(ho) {
      ho = ho || {};
      if (H.mesh) return H;
      // vorhandenen Himmel suchen (z. B. aus render3d.js: ShaderMaterial mit uOben/uMitte/uHor/uSonne)
      let gefunden = ho.mesh || null;
      if (!gefunden && ho.suchen !== false) scene.traverse(x => { if (!gefunden && x.isMesh && x.material && x.material.isShaderMaterial && x.material.uniforms && x.material.uniforms.uOben && x.material.uniforms.uSonne) gefunden = x; });
      if (gefunden) {
        const alt = gefunden.material;
        H.mesh = gefunden; H.alt = alt; H.quelle = alt.uniforms; H.eigen = false;
        H.mat = himmelMaterial(alt.uniforms, alt.vertexShader);   // gleiche Uniform-Objekte: Tageszeit von außen wirkt weiter
        if (!S.wolken) delete H.mat.defines.WOLKEN;
        gefunden.material = H.mat;
      } else {
        if (ho.farben) ["oben", "mitte", "hor"].forEach(k => { if (ho.farben[k]) { himmelU["u" + k[0].toUpperCase() + k.slice(1)].value.copy(lin(ho.farben[k])); tagF[k].copy(lin(ho.farben[k])); } });
        if (ho.sonne) himmelU.uSonne.value.copy(ho.sonne).normalize();
        H.mat = himmelMaterial(himmelU); if (!S.wolken) delete H.mat.defines.WOLKEN;
        const m = new THREE.Mesh(new THREE.SphereGeometry(ho.radius || 900, 32, 16), H.mat);
        m.frustumCulled = false; m.renderOrder = -10; m.userData.lcFxSkip = true; m.name = "LC_Himmel";
        H.mesh = m; H.eigen = true; H.quelle = himmelU; scene.add(m);
        H.hintergrund = scene.background;
        if (!scene.fog && ho.nebel !== false) { scene.fog = new THREE.Fog(himmelU.uHor.value.clone(), ho.nebelNah || 30, ho.nebelFern || 240); H.eigenNebel = true; }
      }
      if (ho.nebelFarbe) H.nebelFarbe = true;
      if (ho.wolken !== undefined) H.mat.uniforms.uLcWolken.value = ho.wolken;
      if (ho.strahlen !== undefined) H.mat.uniforms.uLcStrahlen.value = ho.strahlen;
      return H;
    }

    // ---------- Umgebung (Env-Map aus dem Himmel) ----------
    let envRt = null, envEigen = false;
    function umgebung() {
      if (scene.environment) return scene.environment;
      envEigen = true;   // Szene hatte keine Env-Map: dann nur Glas/Gold/Metall voll spiegeln lassen, sonst wird alles blass
      try {
        const envS = new THREE.Scene();
        const q = H.quelle || himmelU;
        const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, defines: { OKT: 2 }, uniforms: { uOben: { value: q.uOben.value.clone() }, uMitte: { value: q.uMitte.value.clone() }, uHor: { value: q.uHor.value.clone() }, uSonne: { value: q.uSonne.value.clone() }, uSonneF: { value: q.uSonneF.value.clone() }, uLcZeit: { value: 0 }, uLcNacht: { value: 0 }, uLcGold: { value: 0 }, uLcDaemmer: { value: 0 }, uLcWolken: { value: 0 }, uLcStrahlen: { value: 0 }, uLcScheibe: { value: 1 } }, vertexShader: HIMMEL_VERT, fragmentShader: HIMMEL_FRAG });
        envS.add(new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), mat));
        const boden = new THREE.Mesh(new THREE.CircleGeometry(90, 24), new THREE.MeshBasicMaterial({ color: lin("#ffe2a0") })); boden.rotation.x = -Math.PI / 2; boden.position.y = -6; envS.add(boden);
        const pm = new THREE.PMREMGenerator(renderer); envRt = pm.fromScene(envS, 0.02, 0.1, 300); pm.dispose(); mat.dispose(); boden.material.dispose();
        scene.environment = envRt.texture; return scene.environment;
      } catch (e) { console.warn("LC_EFFEKTE: Umgebung", e && e.message); return null; }
    }

    function wasserDefines() {
      if (!Wa.mat) return;
      const d = Wa.mat.defines;
      if (S.wasser === "einfach") d.EINFACH = 1; else delete d.EINFACH;
      if (S.ultra && composer && UL.spRt) d.SPIEGEL = 1; else delete d.SPIEGEL;
      Wa.mat.needsUpdate = true;
    }

    // ---------- Wasser ----------
    const Wa = { mesh: null, alt: null, mat: null, ufer: null, opts: null };
    function wasserMaterial(wo) {
      const m = new THREE.ShaderMaterial({
        fog: true,
        defines: S.wasser === "einfach" ? { EINFACH: 1 } : S.ultra && composer && UL.spRt ? { SPIEGEL: 1 } : {},
        uniforms: Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
          uLcZeit: U.uLcZeit, uLcNacht: U.uLcNacht, uLcOben: U.uLcOben, uLcMitte: U.uLcMitte, uLcHor: U.uLcHor, uLcSonne: U.uLcSonne, uLcSonneF: U.uLcSonneF,
          uLcGold: U.uLcGold, uLcGlitzer: { value: wo.glitzer !== undefined ? wo.glitzer : 1 },
          uTief: { value: lin(wo.tief || "#0598c8") }, uFlach: { value: lin(wo.flach || "#3ff0da") }, uSchaum: { value: lin(wo.schaum || "#ffffff") },
          uUfer: { value: null }, uUferBox: { value: new THREE.Vector4(0, 0, 1, 0) }, uHatUfer: { value: 0 }, uUferMax: { value: 6 },
          uWellen: { value: wo.wellen !== undefined ? wo.wellen : 1 }, uSkala: { value: wo.skala || 1 },
          uSchaumB: { value: wo.schaumBreite || 1.0 }, uFlachB: { value: wo.flachBreite || 5 },
          uSpiegel: UL.spiegelTex, uSpVP: UL.spVP, uSpFern: UL.spFern, uSpAn: UL.spAn, uSpStaerke: { value: wo.spiegel !== undefined ? wo.spiegel : 1 }
        }),
        vertexShader: WASSER_VERT, fragmentShader: WASSER_FRAG
      });
      return m;
    }
    function findeWasser(root) {
      let best = null, bestA = 0; const box = new THREE.Box3(), gr = new THREE.Vector3();
      (root || scene).traverse(x => {
        if (!x.isMesh || !x.geometry || x.userData.lcFxSkip) return;
        if (x.material && x.material.isShaderMaterial) return;
        box.setFromObject(x); box.getSize(gr);
        if (gr.y > 0.05 || box.max.y > 0.05) return;
        const a = gr.x * gr.z; if (a > bestA) { bestA = a; best = x; }
      });
      return best;
    }
    function wasser(mesh, wo) {
      wo = wo || {};
      mesh = mesh || findeWasser();
      if (!mesh) return null;
      if (Wa.mesh && Wa.mesh !== mesh) wasserZurueck();
      Wa.mesh = mesh; Wa.alt = mesh.userData.lcFxWasserAlt || mesh.material; Wa.opts = wo;
      mesh.userData.lcFxWasserAlt = Wa.alt; mesh.userData.lcFxSkip = true;
      if (!Wa.mat) Wa.mat = wasserMaterial(wo);
      if (wo.ufer !== false) uferNeu(wo);
      if (aktivAn) mesh.material = Wa.mat;
      return Wa.mat;
    }
    function uferNeu(wo) {
      wo = wo || Wa.opts || {};
      if (!Wa.mesh || !Wa.mat) return null;
      try {
        if (Wa.ufer) Wa.ufer.tex.dispose();
        const vorher = Wa.mesh.material; Wa.mesh.material = Wa.alt;
        Wa.ufer = uferKarte(renderer, scene, Wa.mesh, Object.assign({ aufloesung: S.uferAufl }, wo.ufer || {}));
        Wa.mesh.material = vorher;
        const u = Wa.mat.uniforms; u.uUfer.value = Wa.ufer.tex; u.uUferBox.value.copy(Wa.ufer.box); u.uHatUfer.value = Wa.ufer.landAnteil > 0 ? 1 : 0; u.uUferMax.value = Wa.ufer.uMax;
        return Wa.ufer;
      } catch (e) { console.warn("LC_EFFEKTE: Uferkarte", e && e.message); return null; }
    }
    function wasserZurueck() { if (Wa.mesh && Wa.alt) Wa.mesh.material = Wa.alt; }

    // ---------- Material-Aufwertung ----------
    const klonCache = new Map();          // Original-Material.uuid + Art -> Klon
    const paare = [];                     // [orig, klon, art] zum Abgleich pro Bild
    const paarVon = new WeakMap();        // Klon -> Paar (nicht in userData: three.js kopiert userData per JSON)
    const aufgewertet = new Set();
    let autoScan = 0, autoRoot = null, autoOpts = null, aufrTakt = 0;
    const hsl = {};
    function artVon(m, obj) {
      if (obj.userData.lcArt) return obj.userData.lcArt;
      if (m.userData && m.userData.lcArt) return m.userData.lcArt;
      const name = (m.name || "") + " " + (obj.name || "");
      if (/gold/i.test(name)) return "gold";
      if (/glas|glass|scheibe/i.test(name)) return "glas";
      if (m.color) m.color.getHSL(hsl);
      const goldig = m.color && hsl.h > 0.08 && hsl.h < 0.17 && hsl.s > 0.5 && hsl.l > 0.25;
      if (goldig && (m.metalness || 0) >= 0.5) return "gold";
      if ((m.metalness || 0) >= 0.45 && m.roughness !== undefined && m.roughness <= 0.2) return "glas";
      if (m.transparent && m.opacity < 0.95 && m.roughness !== undefined && m.roughness <= 0.2) return "glas";
      return "normal";
    }
    function istFigur(obj) { for (let p = obj; p; p = p.parent) { if (typeof p.spiele === "function" || p.userData.lcFigur) return true; } return false; }
    function fensterHeuristik(obj) {
      const g = obj.geometry; if (!g || !g.parameters || g.type !== "BoxGeometry") return false;
      const s = obj.getWorldScale(new THREE.Vector3()), b = g.parameters;
      const h = b.height * s.y, w = Math.max(b.width * s.x, b.depth * s.z);
      return h > 1.2 && h > w * 0.8;
    }
    function klonFuer(m, obj, ao) {
      if (!m || !(m.isMeshStandardMaterial || m.isMeshPhongMaterial)) return m;
      if (m.userData && m.userData.lcFxSkip) return m;
      const art = artVon(m, obj);
      const fenster = !!(obj.userData.fenster || (ao.fensterAuto && !m.emissiveMap && fensterHeuristik(obj)));
      const key = m.uuid + "|" + art + (fenster ? "F" : "");
      let c = klonCache.get(key);
      if (c) return c;
      c = m.clone();                     // nie das (evtl. geteilte) Original verändern
      c.userData = Object.assign({}, m.userData, { lcFxKlon: true });
      if (art === "glas" && c.isMeshStandardMaterial) { c.roughness = Math.min(c.roughness, 0.08); c.metalness = Math.max(c.metalness, 0.6); }
      if (art === "gold" && c.isMeshStandardMaterial) {
        c.metalness = 1; c.roughness = Math.min(0.24, Math.max(0.12, c.roughness));
        if (!c.map && !c.vertexColors) { c.color.getHSL(hsl); c.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.08), hsl.l); }
      }
      const altCompile = m.onBeforeCompile, hatAlt = altCompile !== THREE.Material.prototype.onBeforeCompile;
      const altKey = hatAlt ? m.customProgramCacheKey.call(m) : "";
      c.onBeforeCompile = function (sh, r) { if (hatAlt) altCompile.call(m, sh, r); injizieren(sh, art, fenster); };
      c.customProgramCacheKey = () => altKey + "|lcfx2" + art + (fenster ? "F" : "");
      const envF = art === "glas" ? 1.5 : art === "gold" ? 1.35 : 1;
      const paar = { m, c, art, envF, key };
      paarVon.set(c, paar);
      paare.push(paar);
      klonCache.set(key, c);
      return c;
    }
    // Aufräumen: entfernte Objekte (z. B. alte Insel nach einer Reise) und ihre Material-Klone loslassen,
    // sonst halten Set/Liste sie samt Geometrie-Puffern für immer fest (Speicher wächst mit jeder Reise).
    function istInSzene(o) { while (o.parent) o = o.parent; return o === scene; }
    function aufgewertetAufraeumen() {
      const lebend = new Set();
      for (const obj of aufgewertet) {
        if (!istInSzene(obj)) { aufgewertet.delete(obj); continue; }
        const neu = obj.userData.lcFxNeu;
        (Array.isArray(neu) ? neu : [neu]).forEach(m => m && lebend.add(m));
      }
      for (let i = paare.length - 1; i >= 0; i--) {
        const p = paare[i];
        if (lebend.has(p.c)) continue;
        paare.splice(i, 1);
        if (klonCache.get(p.key) === p.c) klonCache.delete(p.key);
      }
    }
    function wiederAnmelden(obj) {
      // Objekt war aus der Szene genommen und ist wieder da: in Set und Abgleich zurückholen
      aufgewertet.add(obj);
      const neu = obj.userData.lcFxNeu;
      (Array.isArray(neu) ? neu : [neu]).forEach(c => {
        const p = c && paarVon.get(c);
        if (p && paare.indexOf(p) < 0) { paare.push(p); if (!klonCache.has(p.key)) klonCache.set(p.key, c); }
      });
    }
    function aufwerten(root, ao) {
      ao = Object.assign({ figuren: false, fensterAuto: false }, ao || {});
      if (ao.fensterDichte) U.uLcFD.value.set(ao.fensterDichte[0], ao.fensterDichte[1]);
      if (ao.boden !== undefined) U.uLcBoden.value = ao.boden;
      if (ao.aoHoehe !== undefined) U.uLcAoH.value = ao.aoHoehe;
      root = root || scene;
      if (!scene.environment && ao.umgebung !== false) umgebung();
      let n = 0;
      if (ao.kontakt !== false) kontaktSuchen(root);
      root.traverse(obj => {
        if (obj.isMesh && obj.userData.lcFx === true && !aufgewertet.has(obj)) { wiederAnmelden(obj); return; }
        if (!obj.isMesh || obj.userData.lcFx || obj.userData.lcFxSkip) return;
        if (obj === Wa.mesh || obj === H.mesh) return;
        if (!ao.figuren && istFigur(obj)) return;
        if (obj.userData.blendeOrig) return;     // gerade von render3d.js durchsichtig geschaltet
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        const neu = mats.map(m => klonFuer(m, obj, ao));
        if (neu.every((m, i) => m === mats[i])) { obj.userData.lcFx = "aus"; return; }
        obj.userData.lcFxOrig = obj.material;
        obj.userData.lcFxNeu = Array.isArray(obj.material) ? neu : neu[0];
        obj.userData.lcFx = true;
        if (aktivAn) obj.material = obj.userData.lcFxNeu;
        aufgewertet.add(obj); n++;
      });
      if (ao.auto) { autoRoot = root; autoOpts = Object.assign({}, ao, { auto: false }); }
      return n;
    }
    function abgleich() {
      for (let i = 0; i < paare.length; i++) {
        const p = paare[i], m = p.m, c = p.c;
        if (m.envMapIntensity !== undefined) c.envMapIntensity = m.envMapIntensity * (envEigen ? (p.art === "normal" ? 0.12 + (m.metalness || 0) * 0.8 : 1.1) : p.envF) * (S.ultra && p.art !== "normal" ? 1.35 : 1);
        if (m.emissive) { c.emissive.copy(m.emissive); c.emissiveIntensity = m.emissiveIntensity * (m.emissiveMap ? 1 + nacht * 1.5 : 1); }
        if (p.art === "normal" && m.color) c.color.copy(m.color);
        c.opacity = m.opacity; c.visible = m.visible;
      }
    }
    function materialienSchalten(an) {
      for (const obj of aufgewertet) {
        if (!obj.parent) { aufgewertet.delete(obj); continue; }
        if (obj.userData.blendeOrig) continue;
        obj.material = an ? obj.userData.lcFxNeu : obj.userData.lcFxOrig;
      }
    }

    // ---------- Weiche Kontaktschatten (ein InstancedMesh für alle) ----------
    // Figuren, Fahrzeuge und schlanke, stehende Dinge (Palmen, Laternen …) bekommen einen weichen, lavendelfarbenen Fleck
    // am Boden. Figuren/Fahrzeuge werden jedes Bild nachgeführt, der Rest im Takt der Stufe.
    const KS = { mesh: null, liste: [], schluessel: new Set(), max: 384, takt: 0 };
    const ksM = new THREE.Matrix4(), ksV = new THREE.Vector3(), ksV2 = new THREE.Vector3(), ksQ = new THREE.Quaternion(), ksS = new THREE.Vector3(), ksB = new THREE.Box3(), ksSz = new THREE.Vector3();
    function kontaktMesh() {
      if (KS.mesh) return KS.mesh;
      const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, "rgba(255,255,255,0.95)"); r.addColorStop(0.45, "rgba(255,255,255,0.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: lin("#6d5fc4"), transparent: true, opacity: 0.36, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, toneMapped: false });
      mat.userData.lcFxSkip = true;
      const m = new THREE.InstancedMesh(geo, mat, KS.max); m.count = 0; m.frustumCulled = false; m.renderOrder = 1;
      m.userData.lcFxSkip = true; m.castShadow = m.receiveShadow = false; m.name = "LC_Kontaktschatten";
      scene.add(m); KS.mesh = m; return m;
    }
    function inSzene(o) { while (o.parent) o = o.parent; return o === scene; }
    function sichtbar(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
    function istBeweglich(o) { return typeof o.spiele === "function" || !!o.userData.lcFigur || !!o.userData.fahrzeugArt; }
    function kontaktSchatten(obj, radius, opt2) {
      if (!obj || KS.liste.length >= KS.max) return false;
      const key = obj.uuid + (opt2 && opt2.index !== undefined ? ":" + opt2.index : "");
      if (KS.schluessel.has(key)) return false;
      obj.updateMatrixWorld(true);
      let r = radius, unten = 0;
      if (!r) { ksB.setFromObject(obj); ksB.getSize(ksSz); r = Math.max(0.12, Math.max(ksSz.x, ksSz.z) * 0.55); unten = ksB.min.y - obj.getWorldPosition(ksV).y; }
      KS.liste.push({ obj, key, r, unten, index: opt2 && opt2.index, lokal: opt2 && opt2.lokal, beweglich: istBeweglich(obj), y: Infinity });
      KS.schluessel.add(key); kontaktMesh(); return true;
    }
    function kontaktSuchen(root) {
      if (KS.liste.length >= KS.max) return;
      const bb = new THREE.Box3(), gr = new THREE.Vector3(), mi = new THREE.Matrix4(), mw = new THREE.Matrix4();
      root.traverse(o => {
        if (KS.liste.length >= KS.max || o.userData.lcSchatten === false || o === KS.mesh || o.userData.lcFxSkip && !istBeweglich(o)) return;
        if (o === Wa.mesh || o === H.mesh || !o.visible) return;
        if (istBeweglich(o)) { kontaktSchatten(o); return; }
        if (!o.isMesh || !o.geometry || (o.material && (o.material.transparent || o.material.isShaderMaterial))) return;
        for (let p = o.parent; p; p = p.parent) if (istBeweglich(p)) return;            // Teile einer Figur: hat schon einen
        const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
        const tests = o.isInstancedMesh ? Math.min(o.count, 400) : 1;
        for (let i = 0; i < tests; i++) {
          if (o.isInstancedMesh) { o.getMatrixAt(i, mi); mw.multiplyMatrices(o.matrixWorld, mi); } else mw.copy(o.matrixWorld);
          bb.copy(g.boundingBox).applyMatrix4(mw); bb.getSize(gr);
          const fuss = Math.max(gr.x, gr.z) * 0.5, h = gr.y;
          // schlank und stehend (Palme, Laterne, Pfosten), Unterkante nah am Boden
          if (h < 0.25 || fuss > h * 0.6 || bb.min.y > U.uLcBoden.value + 0.5 || bb.min.y < U.uLcBoden.value - 0.5) continue;
          const lokal = new THREE.Vector3((g.boundingBox.min.x + g.boundingBox.max.x) / 2, g.boundingBox.min.y, (g.boundingBox.min.z + g.boundingBox.max.z) / 2);
          kontaktSchatten(o, Math.max(fuss * 1.7, h * 0.16), { index: o.isInstancedMesh ? i : undefined, lokal });
        }
      });
    }
    function kontaktUpdate(dt) {
      if (!KS.mesh) return;
      const m = KS.mesh, an = aktivAn;
      KS.takt = (KS.takt + 1) % S.blobTakt;
      const max = Math.min(S.blobs, KS.max);
      let n = 0;
      for (let i = 0; i < KS.liste.length; i++) {
        const e = KS.liste[i];
        if (!inSzene(e.obj)) { KS.schluessel.delete(e.key); KS.liste.splice(i--, 1); continue; }
        if (n >= max) continue;
        if (!e.beweglich && KS.takt && e.m) { m.setMatrixAt(n++, e.m); continue; }
        if (!an || !sichtbar(e.obj)) continue;
        if (e.index !== undefined) { e.obj.getMatrixAt(e.index, ksM); ksM.premultiply(e.obj.matrixWorld); } else ksM.copy(e.obj.matrixWorld);
        if (e.lokal) ksV.copy(e.lokal).applyMatrix4(ksM); else { ksM.decompose(ksV, ksQ, ksS); ksV.y += e.unten; }
        // Boden merken: fällt sofort mit, steigt nur langsam (Sprung: Fleck bleibt unten und wird kleiner)
        if (ksV.y < e.y || !isFinite(e.y)) e.y = ksV.y; else e.y += Math.min(ksV.y - e.y, dt * 1.2);
        const hoch = Math.max(0, ksV.y - e.y), k = Math.max(0, 1 - hoch / (e.r * 3 + 0.5)), r = e.r * (0.55 + 0.45 * k) * 2;
        if (k <= 0.02) continue;
        ksV2.set(ksV.x, e.y + 0.012, ksV.z); ksS.set(r, 1, r);
        e.m = e.m || new THREE.Matrix4(); e.m.compose(ksV2, ksQ.set(0, 0, 0, 1), ksS);
        m.setMatrixAt(n++, e.m);
      }
      m.count = n; m.instanceMatrix.needsUpdate = true; m.visible = an && n > 0;
    }

    // ---------- Partikel ----------
    let P = null;
    function partikelBauen() {
      if (P) { scene.remove(P.add.pts); scene.remove(P.norm.pts); P.add.geo.dispose(); P.add.mat.dispose(); P.norm.geo.dispose(); P.norm.mat.dispose(); }
      const n = S.partikel;
      P = { add: partikelSystem(Math.round(n * 0.55), true), norm: partikelSystem(Math.round(n * 0.45), false) };
      scene.add(P.add.pts); scene.add(P.norm.pts);
    }
    const zz = (a, b) => a + Math.random() * (b - a);
    const zfarbe = arr => arr[(Math.random() * arr.length) | 0];
    function partikel(typ, pos, po) {
      if (typ === "platsch" || typ === "landung" || typ === "blaetter" || typ === "funkeln" || typ === "hitze") return partikel[typ](pos, po);
      po = po || {};
      if (!P) partikelBauen();
      const sk = (po.skala || 1) * opt.partikelSkala;
      const x = pos.x, y = pos.y, z = pos.z;
      const menge = po.menge !== undefined ? po.menge : 1;
      const eigenF = po.farbe ? [lin(po.farbe)] : null;
      const rich = po.richtung || null;   // optionale Grundrichtung {x,y,z}
      const anz = Math.max(1, Math.round((po.anzahl || ({ funken: 26, staub: 10, glitzer: 18, muenze: 16, konfetti: 70 }[typ] || 12)) * menge * (stufe === "niedrig" ? 0.5 : 1)));
      const ziel = (typ === "staub" || typ === "konfetti") ? P.norm : P.add;
      for (let i = 0; i < anz; i++) {
        const a = Math.random() * TAU, e = Math.random();
        const c = eigenF ? zfarbe(eigenF) : zfarbe(PAL_LIN[typ] || PAL_LIN.glitzer);
        let q;
        if (typ === "funken") {
          const v = zz(3, 7) * sk, el = zz(0.2, 1.2);
          q = { vx: Math.cos(a) * Math.cos(el) * v, vy: Math.sin(el) * v, vz: Math.sin(a) * Math.cos(el) * v, leben: zz(0.35, 0.8), gr: zz(0.07, 0.13) * sk, grEnde: 0.02 * sk, typ: 2, schwer: -9 * sk, bremse: 1.6 };
        } else if (typ === "staub") {
          const v = zz(0.4, 1.4) * sk;
          q = { vx: Math.cos(a) * v, vy: zz(0.2, 0.9) * sk, vz: Math.sin(a) * v, leben: zz(0.7, 1.5), gr: zz(0.22, 0.4) * sk, grEnde: zz(0.6, 1.0) * sk, typ: 0, schwer: 0.25 * sk, bremse: 2.2, alpha: 0.55 };
        } else if (typ === "glitzer") {
          const v = zz(0.4, 1.8) * sk;
          q = { vx: Math.cos(a) * v * e, vy: zz(0.3, 1.8) * sk, vz: Math.sin(a) * v * e, leben: zz(0.6, 1.4), gr: zz(0.1, 0.22) * sk, grEnde: 0.03 * sk, typ: 1, rot: zz(0, 3), rotV: zz(-3, 3), schwer: -0.8 * sk, bremse: 1.8 };
        } else if (typ === "muenze") {
          const v = zz(1.5, 3.2) * sk;
          q = { vx: Math.cos(a) * v, vy: zz(1.0, 3.0) * sk, vz: Math.sin(a) * v, leben: zz(0.45, 0.85), gr: zz(0.12, 0.2) * sk, grEnde: 0.03 * sk, typ: 1, rot: zz(0, 3), rotV: zz(-4, 4), schwer: -5 * sk, bremse: 2.5 };
        } else if (typ === "konfetti") {
          const v = zz(3, 7.5) * sk, el = zz(0.9, 1.45);
          q = { vx: Math.cos(a) * Math.cos(el) * v, vy: Math.sin(el) * v, vz: Math.sin(a) * Math.cos(el) * v, leben: zz(2.0, 3.6), gr: zz(0.11, 0.17) * sk, typ: 3, rot: zz(0, TAU), rotV: zz(-9, 9), schwer: -3.2 * sk, bremse: 1.4 };
        } else {
          const v = zz(0.5, 2) * sk;
          q = { vx: Math.cos(a) * v, vy: zz(0.5, 2) * sk, vz: Math.sin(a) * v, leben: zz(0.5, 1.2), gr: 0.15 * sk, typ: 0, schwer: -2 * sk, bremse: 1.5 };
        }
        if (rich) { q.vx += rich.x; q.vy += rich.y; q.vz += rich.z; }
        const st = (po.streuung || 0.05) * sk;
        q.x = x + zz(-st, st); q.y = y + zz(-st, st); q.z = z + zz(-st, st); q.c = c;
        if (po.leben) q.leben *= po.leben;
        ziel.emit(q);
      }
      if (typ === "muenze") P.add.emit({ x, y, z, vx: 0, vy: 0.6 * sk, vz: 0, c: lin("#fff6c9"), leben: 0.28, gr: 0.5 * sk, grEnde: 1.1 * sk, typ: 1, rot: 0.4, rotV: 2 });
      if (typ === "funken") P.add.emit({ x, y, z, vx: 0, vy: 0, vz: 0, c: lin("#ffe9a8"), leben: 0.15, gr: 0.6 * sk, grEnde: 0.9 * sk, typ: 2 });
    }

    // ---------- Partikel-API: fx.partikel.staub(pos) usw. (alles aus denselben zwei Pools, kein zusätzlicher Draw Call) ----------
    const PZ = { wind: null, windAcc: 0, hitze: [], tempo: 0, tempoSoll: 0 };
    const pV = new THREE.Vector3(), pV2 = new THREE.Vector3();
    function pAnz(n) { return Math.max(1, Math.round(n * (stufe === "niedrig" ? 0.5 : stufe === "ultra" ? 1.3 : 1))); }
    function pPool(normal) { if (!P) partikelBauen(); return normal ? P.norm : P.add; }
    const SAND = ["#fff1d6", "#ffe9c4", "#fff8ea", "#f9efff"].map(lin);
    function staub(pos, o) {     // Laufen: kleiner Wölkchen-Puff am Fuß
      o = o || {}; const st = klemme(o.staerke === undefined ? 0.5 : o.staerke, 0, 1), sk = opt.partikelSkala * (o.skala || 1), pool = pPool(true);
      const n = pAnz(3 + 7 * st), r = o.richtung;
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = zz(0.3, 1.0) * sk;
        pool.emit({ x: pos.x + zz(-0.1, 0.1), y: pos.y + 0.05, z: pos.z + zz(-0.1, 0.1), vx: Math.cos(a) * v + (r ? -r.x * 0.8 : 0), vy: zz(0.2, 0.7) * sk, vz: Math.sin(a) * v + (r ? -r.z * 0.8 : 0),
          c: o.farbe ? lin(o.farbe) : zfarbe(SAND), leben: zz(0.5, 1.0), gr: zz(0.14, 0.24) * sk * (0.7 + st * 0.6), grEnde: zz(0.45, 0.75) * sk * (0.7 + st * 0.6), typ: 0, schwer: 0.2, bremse: 2.6, alpha: 0.5 }); }
    }
    function landung(pos, staerke, o) {   // Landung: flacher Staubring nach außen
      o = o || {}; const st = klemme(staerke === undefined ? 0.7 : staerke, 0, 1), sk = opt.partikelSkala * (o.skala || 1), pool = pPool(true);
      const n = pAnz(10 + 14 * st);
      for (let i = 0; i < n; i++) { const a = i / n * TAU + zz(-0.15, 0.15), v = zz(1.6, 3.2) * (0.6 + st * 0.6) * sk;
        pool.emit({ x: pos.x + Math.cos(a) * 0.25, y: pos.y + 0.06, z: pos.z + Math.sin(a) * 0.25, vx: Math.cos(a) * v, vy: zz(0.1, 0.6) * sk, vz: Math.sin(a) * v,
          c: o.farbe ? lin(o.farbe) : zfarbe(SAND), leben: zz(0.6, 1.1), gr: zz(0.2, 0.32) * sk, grEnde: zz(0.6, 1.0) * sk, typ: 0, schwer: 0.15, bremse: 3.2, alpha: 0.55 }); }
    }
    function platsch(pos, o) {    // Wasserspritzer: Tropfen-Krone, Schaum-Puffs, ein paar Glanzpunkte
      o = o || {}; const st = klemme(o.staerke === undefined ? 0.7 : o.staerke, 0, 1), sk = opt.partikelSkala * (o.skala || 1), norm = pPool(true), add = pPool(false);
      const n = pAnz(14 + 18 * st);
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = zz(0.6, 2.0) * sk;
        norm.emit({ x: pos.x + Math.cos(a) * 0.15, y: pos.y + 0.05, z: pos.z + Math.sin(a) * 0.15, vx: Math.cos(a) * v, vy: zz(2.2, 4.8) * (0.6 + st * 0.5) * sk, vz: Math.sin(a) * v,
          c: zfarbe(PAL_LIN.platsch), leben: zz(0.5, 0.9), gr: zz(0.07, 0.13) * sk, grEnde: 0.04 * sk, typ: 0, schwer: -9.5 * sk, bremse: 0.4, alpha: 0.95 }); }
      for (let i = 0; i < pAnz(5); i++) { const a = Math.random() * TAU;
        norm.emit({ x: pos.x + Math.cos(a) * 0.3, y: pos.y + 0.08, z: pos.z + Math.sin(a) * 0.3, vx: Math.cos(a) * 0.6, vy: 0.25, vz: Math.sin(a) * 0.6,
          c: PAL_LIN.platsch[0], leben: zz(0.7, 1.1), gr: 0.3 * sk, grEnde: 0.9 * sk * (0.6 + st * 0.5), typ: 0, schwer: 0, bremse: 2.5, alpha: 0.6 }); }
      for (let i = 0; i < pAnz(4); i++) add.emit({ x: pos.x + zz(-0.3, 0.3), y: pos.y + zz(0.1, 0.6), z: pos.z + zz(-0.3, 0.3), vx: 0, vy: zz(0.5, 1.5), vz: 0, c: PAL_LIN.platsch[1], leben: zz(0.3, 0.6), gr: zz(0.12, 0.2) * sk, grEnde: 0.02, typ: 1, rot: zz(0, 3), rotV: zz(-3, 3), schwer: -4, bremse: 1 });
    }
    function funkeln(pos, o) {     // ruhiges Funkeln an Münzen (z. B. alle 0,3 s je sichtbarer Münze aufrufen)
      o = o || {}; const sk = opt.partikelSkala * (o.skala || 1), add = pPool(false), r = o.radius || 0.45;
      for (let i = 0; i < (o.anzahl || 2); i++) add.emit({ x: pos.x + zz(-r, r), y: pos.y + zz(-r, r), z: pos.z + zz(-r, r), vx: 0, vy: zz(0.1, 0.4), vz: 0,
        c: zfarbe(PAL_LIN.muenze), leben: zz(0.35, 0.7), gr: zz(0.1, 0.2) * sk, grEnde: 0.02 * sk, typ: 1, rot: zz(0, 3), rotV: zz(-2, 2), schwer: 0, bremse: 1 });
    }
    function blaetter(pos, o) {    // Blüten/Blätter, die im Wind treiben
      o = o || {}; const sk = opt.partikelSkala * (o.skala || 1), pool = pPool(true), r = o.radius !== undefined ? o.radius : 3;
      const pal = PAL_LIN[o.art === "blaetter" ? "blaetter" : "blueten"];
      for (let i = 0; i < pAnz(o.anzahl || 10); i++) pool.emit({ x: pos.x + zz(-r, r), y: pos.y + zz(0, o.hoehe || 2.5), z: pos.z + zz(-r, r), vx: WIND.x, vy: zz(-0.5, -0.2), vz: WIND.z,
        c: zfarbe(pal), leben: zz(4, 7), gr: zz(0.2, 0.32) * sk, typ: 4, rot: zz(0, TAU), rotV: zz(-3, 3), schwer: 0.05, bremse: 0.6, wind: zz(0.7, 1.3), schwank: zz(0.4, 0.9), alpha: 1 });
    }
    function wind(o) {             // dauerhaft treibende Blüten um einen Punkt (Standard: Bodenpunkt vor der Kamera). rate 0 = aus
      if (!o || !o.rate) { PZ.wind = null; return; }
      if (o.richtung) { WIND.x = o.richtung.x; WIND.z = o.richtung.z; }
      PZ.wind = Object.assign({ radius: 12, hoehe: 6, art: "blueten" }, o);
    }
    function hitze(pos, o) {       // Hitzeflimmern über heißen Flächen: Ultra verzerrt das Bild, sonst zarte aufsteigende Schlieren
      o = o || {};
      const z = { pos: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z), r: o.radius || 2, w: o.staerke !== undefined ? o.staerke : 1, bis: o.dauer ? J.t + o.dauer : Infinity, acc: 0 };
      PZ.hitze.push(z); if (PZ.hitze.length > 4) PZ.hitze.shift();
      return { stop() { const i = PZ.hitze.indexOf(z); if (i >= 0) PZ.hitze.splice(i, 1); } };
    }
    function tempo(staerke) { PZ.tempoSoll = klemme(staerke || 0, 0, 1); }
    function partikelUpdate(dt) {
      if (PZ.wind) {
        const w = PZ.wind; PZ.windAcc += dt * w.rate * (stufe === "niedrig" ? 0.4 : 1);
        if (PZ.windAcc >= 1) {
          let m = typeof w.mitte === "function" ? w.mitte() : w.mitte;
          if (!m) { camera.getWorldDirection(pV); m = pV2.copy(camera.position).addScaledVector(pV, 14); m.y = U.uLcBoden.value; }
          const n = Math.floor(PZ.windAcc); PZ.windAcc -= n;
          blaetter(m, { anzahl: n, radius: w.radius, hoehe: w.hoehe, art: w.art });
        }
      }
      for (let i = PZ.hitze.length - 1; i >= 0; i--) {
        const z = PZ.hitze[i]; if (J.t > z.bis) { PZ.hitze.splice(i, 1); continue; }
        z.acc += dt * (S.ultra ? 2 : 6) * z.w;
        while (z.acc >= 1) { z.acc -= 1; pPool(false).emit({ x: z.pos.x + zz(-z.r, z.r) * 0.7, y: z.pos.y + 0.1, z: z.pos.z + zz(-z.r, z.r) * 0.7, vx: 0, vy: zz(0.5, 1.0), vz: 0,
          c: zfarbe(PAL_LIN.hitze), leben: zz(1.2, 2.0), gr: zz(0.4, 0.7) * z.r * 0.5, grEnde: z.r * 0.6, typ: 5, rot: zz(0, 3), rotV: zz(-1, 1), alpha: 0.09, schwank: 0.3 }); }
      }
      PZ.tempo += (PZ.tempoSoll - PZ.tempo) * Math.min(1, dt * 6);
    }
    function hitzeUniforms(arr) {
      for (let i = 0; i < 4; i++) {
        const z = PZ.hitze[i], v = arr[i];
        if (!z) { v.set(0, 0, 0, 0); continue; }
        pV.copy(z.pos); pV.y += z.r * 0.7; pV2.copy(pV).addScaledVector(camera.up, z.r);
        pV.project(camera); pV2.project(camera);
        if (pV.z > 1 || Math.abs(pV.x) > 1.5 || Math.abs(pV.y) > 1.5) { v.set(0, 0, 0, 0); continue; }
        const rad = Math.abs(pV2.y - pV.y) * 0.5 * 1.2;
        const ein = J.t > z.bis - 1 ? klemme(z.bis - J.t, 0, 1) : 1;
        v.set(pV.x * 0.5 + 0.5, pV.y * 0.5 + 0.5, Math.max(0.01, rad), z.w * ein);
      }
    }
    Object.assign(partikel, {
      staub, landung, platsch, funkeln, blaetter, wind, hitze,
      muenze: (pos, o) => partikel("muenze", pos, o), konfetti: (pos, o) => partikel("konfetti", pos, o),
      glitzer: (pos, o) => partikel("glitzer", pos, o), funken: (pos, o) => partikel("funken", pos, o)
    });

    // ---------- Kamera-Juice ----------
    const J = { trauma: 0, shakeStaerke: 0, shakeDauer: 0.4, fov: 0, fovZiel: 0, fovT: 0, fovDauer: 0, zeitF: 1, slowT: 0, slowDauer: 0, slowF: 1, blitz: 0, t: 0 };
    function shake(staerke, dauer) { J.shakeStaerke = Math.max(J.trauma > 0.05 ? J.shakeStaerke : 0, staerke === undefined ? 0.25 : staerke); J.shakeDauer = dauer || 0.4; J.trauma = 1; }
    function fovKick(grad, dauer) { J.fovZiel = grad === undefined ? 8 : grad; J.fovDauer = dauer || 0.5; J.fovT = 0; }
    function slowmo(faktor, dauer) { J.slowF = klemme(faktor === undefined ? 0.3 : faktor, 0.02, 1); J.slowDauer = dauer || 1; J.slowT = 0; }
    function blitz(staerke, farbe) { J.blitz = staerke === undefined ? 0.6 : staerke; if (gradePass) gradePass.uniforms.uBlitzF.value.set(farbe || "#ffffff"); }
    function juiceUpdate(dtEcht) {
      if (J.trauma > 0) J.trauma = Math.max(0, J.trauma - dtEcht / J.shakeDauer);
      if (J.fovDauer > 0) { J.fovT += dtEcht; const k = J.fovT / J.fovDauer; J.fov = k >= 1 ? 0 : J.fovZiel * (k < 0.15 ? k / 0.15 : Math.pow(1 - (k - 0.15) / 0.85, 2)); if (k >= 1) J.fovDauer = 0; }
      if (J.slowDauer > 0) { J.slowT += dtEcht; const k = J.slowT / J.slowDauer; J.zeitF = k >= 1 ? 1 : k < 0.7 ? J.slowF : J.slowF + (1 - J.slowF) * (k - 0.7) / 0.3; if (k >= 1) J.slowDauer = 0; }
      J.blitz = Math.max(0, J.blitz - dtEcht * 3);
    }
    const shakeV = new THREE.Vector3(), shakeQ = new THREE.Quaternion(), shakeE = new THREE.Euler();
    function kameraVor() {
      const tr = J.trauma * J.trauma, s = J.shakeStaerke * tr;
      let gemacht = null;
      if (s > 1e-4) {
        const t = J.t * 38;
        shakeV.set(Math.sin(t * 1.13) + Math.sin(t * 2.7) * 0.5, Math.sin(t * 1.37 + 2) + Math.sin(t * 3.1) * 0.5, 0).multiplyScalar(s * 0.5).applyQuaternion(camera.quaternion);
        camera.position.add(shakeV);
        shakeE.set(0, 0, Math.sin(t * 0.9 + 4) * s * 0.06); shakeQ.setFromEuler(shakeE); camera.quaternion.multiply(shakeQ);
        camera.updateMatrixWorld(); gemacht = true;
      }
      let fovAlt = null;
      if (Math.abs(J.fov) > 0.01 && camera.isPerspectiveCamera) { fovAlt = camera.fov; camera.fov += J.fov; camera.updateProjectionMatrix(); }
      return { gemacht, fovAlt };
    }
    function kameraZurueck(z) {
      if (z.gemacht) { camera.position.sub(shakeV); shakeQ.invert(); camera.quaternion.multiply(shakeQ); camera.updateMatrixWorld(); }
      if (z.fovAlt !== null) { camera.fov = z.fovAlt; camera.updateProjectionMatrix(); }
    }

    // ---------- Tageszeit / Farben ----------
    let nacht = 0, gold = 0;
    const PAL = { nacht: { oben: lin("#1b2a80"), mitte: lin("#3b4cb3"), hor: lin("#8c6ad0") }, gold: { oben: lin("#4a62cf"), mitte: lin("#ff9cc6"), hor: lin("#ffc45c") } };
    const tagF = { oben: himmelU.uOben.value.clone(), mitte: himmelU.uMitte.value.clone(), hor: himmelU.uHor.value.clone(), sonneF: himmelU.uSonneF.value.clone() };
    // Goldene Stunde: von außen (t.gold) oder automatisch beim Übergang Tag → Nacht (Höhepunkt bei nacht ≈ 0.3)
    const goldEff = () => Math.max(gold, Math.sin(Math.PI * Math.min(nacht * 1.6, 1)) * 0.85);
    function tageszeit(t) {
      if (t.nacht !== undefined) nacht = klemme(t.nacht, 0, 1); if (t.gold !== undefined) gold = klemme(t.gold, 0, 1);
      if (H.eigen) {     // eigener Himmel: Farben selbst mischen (ein fremder Himmel wird von außen gesteuert)
        ["oben", "mitte", "hor"].forEach(k => { himmelU["u" + k[0].toUpperCase() + k.slice(1)].value.copy(tagF[k]).lerp(PAL.gold[k], goldEff() * 0.6).lerp(PAL.nacht[k], nacht); });
        himmelU.uSonneF.value.copy(tagF.sonneF).multiplyScalar(1 - nacht);
      }
    }
    const tmpC = new THREE.Color();
    function farbenAbgleich() {
      const q = H.quelle || himmelU;
      U.uLcOben.value.copy(q.uOben.value); U.uLcMitte.value.copy(q.uMitte.value); U.uLcHor.value.copy(q.uHor.value);
      U.uLcSonne.value.copy(q.uSonne.value); U.uLcSonneF.value.copy(q.uSonneF.value);
      U.uLcNacht.value = nacht;
      U.uLcGold.value = goldEff() * (1 - nacht * 0.7);
      U.uLcDaemmer.value = Math.max(Math.sin(Math.PI * nacht), 0.35 * nacht);
      U.uLcAo.value = 0.55 * S.ao * (aktivAn ? 1 : 0);
      U.uLcGoldGlow.value = (hdrMoeglich() && composer ? 1.6 : 0.4) * S.goldGlow;
      tmpC.copy(q.uHor.value).lerp(new THREE.Color(1, 1, 1), 0.35); U.uLcRimF.value.copy(tmpC).multiplyScalar(1 - nacht * 0.55);
      U.uLcRim.value = (opt.rim !== undefined ? opt.rim : 0.3) * S.rim * (aktivAn ? 1 : 0);
      if ((H.eigenNebel || H.nebelFarbe) && scene.fog) scene.fog.color.copy(q.uHor.value);
    }

    // ---------- Qualität ----------
    function qualitaet(neu) {
      if (neu === undefined) return stufe;
      if (neu === "auto") { auto = true; mess.fenster = 0; return stufe; }
      if (!STUFEN[neu]) return stufe;
      if (neu === "ultra" && !ultraMoeglich()) neu = "hoch";
      auto = false;
      if (neu === stufe && (composer || !S.grade)) return stufe;
      stufe = neu; S = STUFEN[neu]; window.LC_EFFEKTE.aktuelleStufe = stufe;
      postBauen();
      if (!S.ultra) ultraUmgebung(false);
      if (H.mat) wolkenDefine(H.mat);
      if (Wa.mat) wasserDefines();
      if (P) partikelBauen();
      if (S.ultra) mess.fenster = 0;     // nach dem Umschalten erst messen, dann ggf. zurück
      return stufe;
    }
    const mess = { t0: 0, n: 0, fps: 60, log: [], fenster: 0, flott: 0, hoch: 0, langsamN: 0 };
    function autoQualitaet(jetzt) {
      if (!mess.t0) { mess.t0 = jetzt; mess.n = 0; return; }
      mess.n++;
      if (jetzt - mess.t0 < 2500) return;
      mess.fps = mess.n * 1000 / (jetzt - mess.t0); mess.t0 = jetzt; mess.n = 0; mess.fenster++;
      mess.log.push(Math.round(mess.fps)); if (mess.log.length > 20) mess.log.shift();
      if (mess.fenster < 2 || document.hidden) return;
      // Hat die letzte Absenkung etwas gebracht? Wenn nicht (z. B. iPhone-Stromsparmodus deckelt auf 30 fps), die schöne Grafik zurück
      if (mess.probe) {
        const pr = mess.probe; mess.probe = null;
        if (mess.fps < pr.fps * 1.15 + 2) { qualitaet(pr.stufe); auto = true; mess.fenster = 0; mess.langsamN = 0; mess.deckel = true; return; }
      }
      const tief = grenze => !mess.deckel && mess.fps < grenze;   // nach einer nutzlosen Absenkung nicht mehr absenken (sonst Hin und Her)
      // Ultra wird immer bewacht (auch wenn von außen gesetzt): unter 45 fps (zwei Messungen lang) zurück auf „hoch“
      if (stufe === "ultra") {
        if (opt.fpsWache !== false && tief(45)) { if (++mess.langsamN >= 2) { mess.probe = { stufe: "ultra", fps: mess.fps }; qualitaet("hoch"); auto = true; mess.fenster = 0; mess.langsamN = 0; mess.runter = (mess.runter || 0) + 1; } }
        else mess.langsamN = 0;
        return;
      }
      if (!auto) return;
      const i = REIHE.indexOf(stufe);
      // läuft es wieder flüssig, eine Stufe zurück nach oben (höchstens zweimal, nie über „hoch“)
      if (mess.fps >= 55 && i < REIHE.indexOf("hoch") && (mess.hoch || 0) < 2) { if (++mess.flott >= 4) { mess.flott = 0; mess.hoch = (mess.hoch || 0) + 1; mess.probe = null; qualitaet(REIHE[i + 1]); auto = true; mess.fenster = 0; } return; }
      mess.flott = 0;
      if (tief(stufe === "hoch" ? 45 : 33) && i > 0) { if (++mess.langsamN >= 2) { mess.probe = { stufe, fps: mess.fps }; qualitaet(REIHE[i - 1]); auto = true; mess.fenster = 0; mess.langsamN = 0; } }
      else mess.langsamN = 0;
    }

    // ---------- Bildschleife ----------
    let tAlt = 0, updateGemacht = false;
    function update(dt) {
      const jetzt = performance.now();
      if (dt === undefined) dt = tAlt ? Math.min(0.1, (jetzt - tAlt) / 1000) : 1 / 60;
      tAlt = jetzt;
      dt = klemme(dt, 0, 0.1);
      juiceUpdate(dt);
      const dtS = dt * J.zeitF;
      J.t += dt; U.uLcZeit.value += dtS;
      if (P) { P.add.update(dtS); P.norm.update(dtS); const h = renderer.getSize(groesse).y * renderer.getPixelRatio(); const s = h / (2 * Math.tan((camera.fov || 50) * Math.PI / 360)); P.add.mat.uniforms.uScale.value = s; P.norm.mat.uniforms.uScale.value = s; }
      farbenAbgleich();
      abgleich();
      if (autoRoot && aktivAn) { autoScan -= dt; if (autoScan <= 0) { autoScan = 1; aufwerten(autoRoot, autoOpts); if (++aufrTakt >= 10) { aufrTakt = 0; aufgewertetAufraeumen(); } } }
      if (H.eigen && H.mesh) H.mesh.position.copy(camera.position);
      kontaktUpdate(dt);
      partikelUpdate(dt);
      updateGemacht = true;
      return dtS;
    }
    function render(dt) {
      if (!updateGemacht) update(dt);
      updateGemacht = false;
      autoQualitaet(performance.now());
      const z = kameraVor();
      const mitPost = aktivAn && !!composer;
      if (S.ultra && aktivAn) ultraUmgebung(true);
      toneMappingSetzen(mitPost && hdrMoeglich() ? THREE.NoToneMapping : toneMap0);
      renderer.info.autoReset = false; renderer.info.reset();
      try {
        if (mitPost) {
          groesseCheck();
          if (gradePass) { const gu = gradePass.uniforms; gu.uBlitz.value = J.blitz; gu.uBelicht.value = renderer.toneMappingExposure; gu.uWaerme.value = opt.waerme * (1 - nacht) + nacht * 0.05; gu.uNachtG.value = nacht; gu.uGold.value = U.uLcGold.value; gu.uDaemmer.value = U.uLcDaemmer.value;
            gu.uUltra.value = S.ultra ? 1 : 0; gu.uTempo.value = PZ.tempo; gu.uZeit.value = J.t; gu.uVignette.value = S.ultra ? opt.vignette * 0.8 : opt.vignette; }
          if (bloomPass) {
            const basis = hdrMoeglich() ? opt.bloomSchwelle + (opt.bloomSchwelleNacht - opt.bloomSchwelle) * nacht : opt.bloomSchwelleLdr;
            bloomPass.threshold = basis * (S.ultra ? 1 - nacht * 0.25 : 1); bloomPass.strength = opt.bloomStaerke * (1 + nacht * (S.ultra ? 0.9 : 0.4));
            if (S.ultra) bloomPass.radius = opt.bloomRadius + 0.12 * nacht;
          }
          if (UL.ultraPass) { ultraUniforms(); if (gradePass) { gradePass.uniforms.uBelicht.value *= 1.04; gradePass.uniforms.uWaerme.value += 0.12 * (1 - nacht); gradePass.uniforms.uSaett.value = opt.saettigung + 0.08; } }
          renderPass.camera = camera; renderPass.scene = scene;
          composer.render(dt);
        } else renderer.render(scene, camera);
      } finally { kameraZurueck(z); renderer.info.autoReset = true; }
    }
    function resize() { groesseCheck(); }

    // ---------- Vorher/Nachher ----------
    function an(wert) {
      if (wert === undefined) return aktivAn;
      wert = !!wert; if (wert === aktivAn) return aktivAn;
      aktivAn = wert;
      materialienSchalten(wert);
      if (Wa.mesh) Wa.mesh.material = wert ? Wa.mat : Wa.alt;
      if (H.mesh) {
        if (H.eigen) { H.mesh.visible = wert; scene.background = wert ? null : H.hintergrund; }
        else H.mesh.material = wert ? H.mat : H.alt;
      }
      U.uLcRim.value = wert ? U.uLcRim.value : 0;
      return aktivAn;
    }

    function info() {
      const r = renderer.info.render;
      return { qualitaet: stufe, auto, fps: Math.round(mess.fps), fpsLog: mess.log.slice(), drawCalls: r.calls, dreiecke: r.triangles, bloom: !!bloomPass, fxaa: !!fxaaPass, msaa: !!(composer && composer.renderTarget1.isWebGLMultisampleRenderTarget), halbFloat, materialKlone: paare.length, aufgewerteteMeshes: aufgewertet.size, wasser: !!Wa.mesh, ufer: Wa.ufer ? Math.round(Wa.ufer.landAnteil * 1000) / 10 + "% Land" : "-", zeitFaktor: J.zeitF, kontaktSchatten: KS.mesh ? KS.mesh.count : 0, gold: Math.round(U.uLcGold.value * 100) / 100, daemmer: Math.round(U.uLcDaemmer.value * 100) / 100,
        ultra: S.ultra ? { ssao: !!UL.ultraPass, strahlen: UL.ultraPass ? Math.round(UL.ultraPass.material.uniforms.uStrahlen.value * 100) / 100 : 0, spiegel: !!(Wa.mat && Wa.mat.defines.SPIEGEL), env: !!UE.rt, dof: Math.round(UL.dof * 100) / 100, zurueckGeschaltet: mess.runter || 0 } : null, zurueckGeschaltet: mess.runter || 0 };
    }
    function dispose() {
      an(false); postWeg(); toneMappingSetzen(toneMap0); ultraUmgebung(false);
      if (UE.pm) { UE.pm.dispose(); UE.mat.dispose(); UE.szene.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material && x.material !== UE.mat) x.material.dispose(); }); UE.pm = UE.szene = null; }
      if (P) { scene.remove(P.add.pts); scene.remove(P.norm.pts); P.add.geo.dispose(); P.add.mat.dispose(); P.norm.geo.dispose(); P.norm.mat.dispose(); P = null; }
      if (H.eigen && H.mesh) { scene.remove(H.mesh); H.mesh.geometry.dispose(); }
      if (H.mat) H.mat.dispose();
      if (Wa.mat) Wa.mat.dispose(); if (Wa.ufer) Wa.ufer.tex.dispose();
      paare.forEach(p => p.c.dispose()); paare.length = 0; klonCache.clear();
      if (envRt) { if (scene.environment === envRt.texture) scene.environment = null; envRt.dispose(); }
      if (KS.mesh) { scene.remove(KS.mesh); KS.mesh.geometry.dispose(); KS.mesh.material.map.dispose(); KS.mesh.material.dispose(); KS.mesh = null; KS.liste.length = 0; KS.schluessel.clear(); }
    }

    postBauen();
    const api = {
      render, update, resize, aufwerten, wasser, findeWasser, uferNeu, himmel, umgebung, partikel, shake, fovKick, slowmo, blitz,
      tageszeit, qualitaet, an, info, dispose, kontaktSchatten, tiefenschaerfe, tempo,
      setzeKamera(c) { camera = c; },
      get zeitFaktor() { return J.zeitF; },
      get kamera() { return camera; },
      uniforms: U, optionen: opt,
      get composer() { return composer; }, get bloom() { return bloomPass; }, get grade() { return gradePass; }
    };
    return api;
  }

  window.LC_EFFEKTE = { init, STUFEN, version: "1.3", aktuelleStufe: null };
})();
