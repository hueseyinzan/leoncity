/* LeonCity – Turm-Feier in 3D (nur in besonderen Momenten).
 * window.LC_TURM3D.zeige(stufe, titel, { nacht: 0..1, qualitaet: "ultra" }) -> Promise (löst nach dem Schließen auf, nie reject).
 * Ultra (opts.qualitaet, sonst LC_TURM3D.qualitaet oder LC_EFFEKTE.aktuelleStufe === "ultra"): schärferes Bild, Glas mit Klarlack-
 * Spiegelung der Env-Map, feine Geschosskanten und Glas-Pfosten an allen Flügeln, mehr Lichter und mehr Glitzer.
 *   nacht fehlt: window.LC_TURM3D.nacht (0..1, kann das Spiel setzen), sonst Tag. Nachts: Abenddämmerung mit Fensterlichtern.
 * three.js r128 wird erst beim ersten Aufruf geladen. Ohne Netz / ohne WebGL: Promise löst sofort auf,
 * das Spiel zeigt dann einfach die bekannte 2D-Feier. */
(function () {
  "use strict";
  var THREE_URL = "js/lib/three.min.js"; // lokal mitgeliefert (r128), kein Internet-CDN nötig
  var LADE_TIMEOUT = 5000;
  var ladeVersprechen = null, laeuft = null;

  function ladeThree() {
    if (window.THREE && window.THREE.WebGLRenderer) return Promise.resolve(window.THREE);
    if (ladeVersprechen) return ladeVersprechen;
    ladeVersprechen = new Promise(function (ok, fehl) {
      var s = document.createElement("script");
      s.src = THREE_URL; s.async = true;
      s.onload = function () { window.THREE ? ok(window.THREE) : fehl(new Error("kein THREE")); };
      s.onerror = function () { s.remove(); ladeVersprechen = null; fehl(new Error("laden fehlgeschlagen")); };
      document.head.appendChild(s);
    });
    return ladeVersprechen;
  }
  function mitTimeout(p, ms) {
    return new Promise(function (ok, fehl) {
      var id = setTimeout(function () { fehl(new Error("timeout")); }, ms);
      p.then(function (v) { clearTimeout(id); ok(v); }, function (e) { clearTimeout(id); fehl(e); });
    });
  }
  function sfx(n) { try { window.LC_AUDIO && window.LC_AUDIO.sfx(n); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  var CSS = "" +
    "#lc3d{position:fixed;inset:0;z-index:2147483000;background:#ffcf6b;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;animation:lc3dEin .35s ease-out}" +
    "#lc3d canvas{position:absolute;inset:0;width:100%;height:100%;display:block}" +
    "#lc3d .t3-oben{position:absolute;left:0;right:0;top:calc(30px + env(safe-area-inset-top));text-align:center;padding:0 16px;pointer-events:none;opacity:0}" +
    "#lc3d.text .t3-oben{opacity:1}" +
    "#lc3d .t3-gross{font:700 46px/1.02 Fredoka,system-ui,sans-serif;color:#fff;letter-spacing:.5px;text-shadow:0 3px 0 #0b7a76,0 0 2px #0b7a76,0 6px 18px rgba(11,122,118,.55)}" +
    "#lc3d.text .t3-gross{animation:lc3dPop .6s cubic-bezier(.2,1.6,.4,1) both}" +
    "#lc3d .t3-titel{display:inline-block;margin-top:12px;background:linear-gradient(180deg,#ffe58a,#ffc531);color:#063b3a;border:3px solid #fff;border-radius:99px;padding:7px 18px;font:700 21px Fredoka,system-ui,sans-serif;box-shadow:0 4px 0 rgba(217,154,18,.9),0 8px 22px rgba(255,93,143,.35)}" +
    "#lc3d.text .t3-titel{animation:lc3dPop .6s .25s cubic-bezier(.2,1.6,.4,1) both}" +
    "#lc3d .t3-meter{margin-top:12px;font:600 19px Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 2px 0 #0b7a76,0 0 10px rgba(11,122,118,.6)}" +
    "#lc3d .t3-meter b{color:#ffe58a;font-size:24px}" +
    "#lc3d.text .t3-meter{animation:lc3dPop .6s .5s cubic-bezier(.2,1.6,.4,1) both}" +
    "#lc3d .t3-unten{position:absolute;left:0;right:0;bottom:calc(28px + env(safe-area-inset-bottom));display:flex;justify-content:center;padding:0 16px;opacity:0;pointer-events:none;transition:opacity .3s}" +
    "#lc3d.knopf-da .t3-unten{opacity:1;pointer-events:auto}" +
    "#lc3d .t3-knopf{border:3px solid #fff;border-radius:20px;padding:15px 34px;background:linear-gradient(180deg,#ffd75e,#ffc531);color:#063b3a;font:700 22px Fredoka,system-ui,sans-serif;box-shadow:0 5px 0 #d99a12,0 10px 24px rgba(11,122,118,.35);animation:lc3dWipp 1.2s ease-in-out infinite}" +
    "#lc3d .t3-knopf:active{transform:translateY(3px);box-shadow:0 2px 0 #d99a12}" +
    "#lc3d .t3-tipp{position:absolute;right:14px;bottom:calc(12px + env(safe-area-inset-bottom));font:600 13px Fredoka,system-ui,sans-serif;color:rgba(255,255,255,.9);text-shadow:0 1px 2px rgba(11,122,118,.8);pointer-events:none;transition:opacity .3s}" +
    "#lc3d.knopf-da .t3-tipp{opacity:0}" +
    "#lc3d.weg{animation:lc3dAus .35s ease-in forwards}" +
    "@keyframes lc3dEin{from{opacity:0}}@keyframes lc3dAus{to{opacity:0}}" +
    "@keyframes lc3dPop{from{opacity:0;transform:scale(.4)}}" +
    "@keyframes lc3dWipp{50%{transform:scale(1.06)}}";

  function cssEinmal() {
    if (document.getElementById("lc3d-css")) return;
    var st = document.createElement("style"); st.id = "lc3d-css"; st.textContent = CSS; document.head.appendChild(st);
  }

  function leinwand(w, h, mal) { var c = document.createElement("canvas"); c.width = w; c.height = h; mal(c.getContext("2d"), w, h); return c; }

  var glCache = null;
  function webglDa() {
    if (glCache === null) { try { var c = document.createElement("canvas"); var gl = c.getContext("webgl") || c.getContext("experimental-webgl"); glCache = !!gl; if (gl && gl.getExtension("WEBGL_lose_context")) gl.getExtension("WEBGL_lose_context").loseContext(); } catch (e) { glCache = false; } }
    return glCache;
  }
  function zeige(stufe, titel, opts) {
    if (laeuft) return laeuft;
    opts = opts || {};
    var nacht = +(opts.nacht !== undefined ? opts.nacht : (window.LC_TURM3D && window.LC_TURM3D.nacht) || 0);
    nacht = nacht > 0 ? Math.min(1, nacht) : 0;
    stufe = Math.max(1, Math.min(10, stufe | 0 || 1));
    var q = opts.qualitaet || (window.LC_TURM3D && window.LC_TURM3D.qualitaet) || (window.LC_EFFEKTE && window.LC_EFFEKTE.aktuelleStufe);
    var ultra = q === "ultra";
    if (!webglDa()) return Promise.resolve(false); // ohne WebGL gleich die 2D-Feier (keine Fehlermeldungen in der Konsole)
    laeuft = mitTimeout(ladeThree(), LADE_TIMEOUT)
      .then(function (THREE) { return spiele(THREE, stufe, titel, nacht, ultra); })
      .catch(function (e) { try { console.info("LeonCity: 3D-Feier übersprungen (" + (e && e.message) + ")"); } catch (x) {} return false; })
      .then(function (r) { laeuft = null; return r; });
    return laeuft;
  }

  function spiele(THREE, stufe, titel, NK, ULTRA) {
    NK = NK || 0; ULTRA = !!ULTRA;
    return new Promise(function (fertig) {
      cssEinmal();
      var finale = stufe >= 10;
      var meter = stufe * 85;

      // ---------- DOM ----------
      var ov = document.createElement("div"); ov.id = "lc3d";
      ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Turm-Feier");
      ov.innerHTML =
        '<div class="t3-oben"><div class="t3-gross">' + (finale ? "Höher als jeder<br>Turm der Welt!" : "Etage " + stufe + " fertig!") + "</div>" +
        '<div class="t3-titel">' + (finale ? "Etage 10 fertig! 🏆" : esc(titel)) + "</div>" +
        '<div class="t3-meter">Dein Turm ist jetzt <b>' + meter + " Meter</b> hoch</div></div>" +
        '<div class="t3-unten"><button class="t3-knopf" type="button">Weiter bauen!</button></div>' +
        '<div class="t3-tipp">Tippen zum Überspringen</div>';
      var cv = document.createElement("canvas");
      ov.insertBefore(cv, ov.firstChild);

      var renderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance" });
      } catch (e) { fertig(false); return; }
      document.body.appendChild(ov);

      var W = innerWidth, H = innerHeight;
      renderer.setPixelRatio(Math.min(ULTRA ? 3 : 2, window.devicePixelRatio || 1));
      renderer.setSize(W, H, false);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      var weg = [];   // alles, was am Ende dispose() braucht
      function merk(x) { weg.push(x); return x; }
      function farbe(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
      function std(o) { return merk(new THREE.MeshStandardMaterial(o)); }
      // Ultra-Glas: Klarlack spiegelt die Himmels-Env-Map scharf über dem goldenen Glas
      function glas(o) { return ULTRA ? merk(new THREE.MeshPhysicalMaterial(Object.assign(o, { color: farbe("#ffeab0"), clearcoat: 0.55, clearcoatRoughness: 0.06, roughness: 0.16, envMapIntensity: 1.35 }, o.emissiveMap && NK > 0 ? { emissiveIntensity: (o.emissiveIntensity || 1) * 1.25 } : {}))) : std(o); }
      // Geometrien (schon in Weltlage) zu einer zusammenfassen: position, normal, uv
      function mergeGeos(liste) {
        var teile = liste.map(function (g) { var q = g.index ? g.toNonIndexed() : g; if (q !== g) g.dispose(); return q; }), n = 0;
        teile.forEach(function (q) { n += q.attributes.position.count; });
        var out = new THREE.BufferGeometry();
        [["position", 3], ["normal", 3], ["uv", 2]].forEach(function (a) {
          var arr = new Float32Array(n * a[1]), o = 0;
          teile.forEach(function (q) { var at = q.attributes[a[0]]; if (at) arr.set(at.array, o); o += q.attributes.position.count * a[1]; });
          out.setAttribute(a[0], new THREE.BufferAttribute(arr, a[1]));
        });
        teile.forEach(function (q) { q.dispose(); });
        out.computeBoundingSphere();
        return out;
      }

      var scene = new THREE.Scene();
      var camera = new THREE.PerspectiveCamera(52, W / H, 0.5, 2500);
      scene.fog = new THREE.Fog(farbe("#ffd9b0").lerp(farbe("#d9a3e6"), NK), 420, 1500);

      // ---------- Himmel: Blau -> Rosa -> Gold, mit Sonnenglanz ----------
      var sonnenRicht = new THREE.Vector3(-0.55, 0.11, -0.83).normalize();
      function himmelMat(linear) {
        return merk(new THREE.ShaderMaterial({
          side: THREE.BackSide, depthWrite: false, fog: false,
          uniforms: { uSonne: { value: sonnenRicht }, uWarm: { value: linear ? 1 : 0 }, uNacht: { value: NK } },
          vertexShader: "varying vec3 vP; void main(){ vP = normalize((modelMatrix*vec4(position,1.0)).xyz - cameraPosition); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
          fragmentShader: [
            "uniform vec3 uSonne; uniform float uWarm; uniform float uNacht; varying vec3 vP;",
            "void main(){",
            " vec3 d = normalize(vP); float h = d.y;",
            " vec3 gold = mix(vec3(1.0,0.80,0.40), vec3(1.0,0.62,0.36), uNacht); vec3 rosa = mix(vec3(1.0,0.62,0.76), vec3(0.86,0.46,0.86), uNacht);",
            " vec3 blau = mix(vec3(0.26,0.58,0.93), vec3(0.27,0.33,0.82), uNacht); vec3 hell = mix(vec3(1.0,0.93,0.70), vec3(1.0,0.78,0.6), uNacht);",
            " vec3 c = mix(gold, rosa, smoothstep(0.0, 0.16, h));",
            " c = mix(c, mix(blau, vec3(1.0,0.86,0.62), uWarm), smoothstep(0.14, 0.62, h));",
            " c = mix(c, hell, 1.0 - smoothstep(-0.06, 0.02, h));",
            " float s = max(dot(d, uSonne), 0.0);",
            " c += vec3(1.0,0.75,0.35) * pow(s, 10.0) * 0.45 + vec3(1.0,0.95,0.8) * pow(s, 120.0) * 0.6;",
            " vec2 sp = vec2(atan(d.z, d.x)*320.0, d.y*320.0); float st = fract(sin(dot(floor(sp), vec2(12.9898, 78.233)))*43758.5453);",
            " c += vec3(1.0, 0.97, 0.9)*step(0.9975, st)*smoothstep(0.18, 0.5, h)*uNacht*(1.0 - uWarm);",   // Sterne
            " c = min(c, vec3(1.0));",
            " gl_FragColor = linearToOutputTexel(vec4(pow(c, vec3(2.2)), 1.0));",
            "}"].join("\n")
        }));
      }
      var himmelGeo = merk(new THREE.SphereGeometry(1500, 24, 16));
      scene.add(new THREE.Mesh(himmelGeo, himmelMat(false)));

      // Umgebungs-Reflexion (damit das Gold glänzt)
      try {
        var envScene = new THREE.Scene();
        envScene.add(new THREE.Mesh(himmelGeo, himmelMat(true)));
        var pmrem = new THREE.PMREMGenerator(renderer);
        var envRT = merk(pmrem.fromScene(envScene, 0, 1, 2000));
        scene.environment = envRT.texture;
        pmrem.dispose();
      } catch (e) {}

      // Sonne
      var sonneTex = merk(new THREE.CanvasTexture(leinwand(128, 128, function (g, w) {
        var r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        r.addColorStop(0, "rgba(255,255,245,1)"); r.addColorStop(0.22, "rgba(255,246,200,1)"); r.addColorStop(0.32, "rgba(255,214,110,.75)"); r.addColorStop(1, "rgba(255,190,120,0)");
        g.fillStyle = r; g.fillRect(0, 0, w, w);
      })));
      var sonne = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: sonneTex, fog: false, depthWrite: false, transparent: true })));
      sonne.position.copy(sonnenRicht).multiplyScalar(1200); sonne.scale.set(260, 260, 1); scene.add(sonne);
      if (NK > 0) { sonne.material.color = farbe("#ffc08a"); sonne.material.opacity = 1 - NK * 0.35; }

      // Wölkchen
      var wolkeTex = merk(new THREE.CanvasTexture(leinwand(128, 64, function (g) {
        [[34, 40, 22], [60, 30, 26], [88, 38, 22], [64, 44, 20]].forEach(function (b) {
          var r = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]);
          r.addColorStop(0, "rgba(255,255,255,.95)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 64);
        });
      })));
      for (var w = 0; w < 9; w++) {
        var wm = merk(new THREE.SpriteMaterial({ map: wolkeTex, fog: false, depthWrite: false, transparent: true, opacity: 0.85, color: w % 2 ? 0xffffff : 0xffe1ec }));
        var wo = new THREE.Sprite(wm); var wa = w / 9 * Math.PI * 2 + 0.3;
        wo.position.set(Math.cos(wa) * 700, 70 + (w * 37 % 160), Math.sin(wa) * 700);
        var ws = 160 + (w * 53 % 120); wo.scale.set(ws, ws / 2, 1); scene.add(wo);
      }

      // ---------- Licht ----------
      scene.add(new THREE.HemisphereLight(farbe("#cfe8ff").lerp(farbe("#a99cff"), NK), farbe("#ffe6a8").lerp(farbe("#ffb3c8"), NK), 0.75 - NK * 0.2));
      var sonnenLicht = new THREE.DirectionalLight(farbe("#ffe2a8").lerp(farbe("#ff9e6e"), NK), 2.1 - NK * 0.9);
      sonnenLicht.position.copy(sonnenRicht).multiplyScalar(100).add(new THREE.Vector3(0, 60, 0));
      scene.add(sonnenLicht);
      var fuell = new THREE.DirectionalLight(farbe("#ffd0e6").lerp(farbe("#7fe6ff"), NK), 0.6 + NK * 0.4); fuell.position.set(60, 40, 70); scene.add(fuell);

      // ---------- Meer, Lagune, Insel ----------
      var meer = new THREE.Mesh(merk(new THREE.CircleGeometry(1400, 48)), std({ color: farbe("#00b2cc").lerp(farbe("#1a8fd0"), NK), roughness: 0.32, metalness: 0.0, envMapIntensity: 0.3 }));
      meer.rotation.x = -Math.PI / 2; meer.position.y = -0.6; scene.add(meer);
      var lagune = new THREE.Mesh(merk(new THREE.CircleGeometry(52, 40)), std({ color: farbe("#3fe6d6"), roughness: 0.3, metalness: 0.0, envMapIntensity: 0.5 }));
      lagune.rotation.x = -Math.PI / 2; lagune.position.y = -0.45; scene.add(lagune);
      var insel = new THREE.Mesh(merk(new THREE.CylinderGeometry(38, 42, 1.2, 40)), std({ color: farbe("#ffd98a"), roughness: 0.95, envMapIntensity: 0.6 }));
      insel.position.y = -0.4; scene.add(insel);
      var platz = new THREE.Mesh(merk(new THREE.CylinderGeometry(14, 14.5, 0.4, 40)), std({ color: farbe("#ffffff"), roughness: 0.6 }));
      platz.position.y = 0.3; scene.add(platz);
      var becken = new THREE.Mesh(merk(new THREE.RingGeometry(11.6, 13.2, 40)), std({ color: farbe("#3fe0e6"), roughness: 0.1, metalness: 0.2 }));
      becken.rotation.x = -Math.PI / 2; becken.position.y = 0.52; scene.add(becken);

      // ---------- Kleine weiße Hochhäuser ----------
      var fensterTex = merk(new THREE.CanvasTexture(leinwand(64, 64, function (g) {
        g.fillStyle = "#ffffff"; g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#8fe3ea";
        for (var y = 6; y < 64; y += 16) for (var x = 5; x < 64; x += 16) g.fillRect(x, y, 9, 8);
      })));
      fensterTex.wrapS = fensterTex.wrapT = THREE.RepeatWrapping; fensterTex.encoding = THREE.sRGBEncoding;
      var fensterNacht = NK > 0 ? merk(new THREE.CanvasTexture(leinwand(64, 64, function (g) {
        g.fillStyle = "#000000"; g.fillRect(0, 0, 64, 64);
        for (var y = 6, k = 0; y < 64; y += 16) for (var x = 5; x < 64; x += 16, k++) { if (k % 3 !== 1) { g.fillStyle = k % 2 ? "#ffe6a0" : "#fff3d6"; g.fillRect(x, y, 9, 8); } }
      }))) : null;
      if (fensterNacht) { fensterNacht.wrapS = fensterNacht.wrapT = THREE.RepeatWrapping; fensterNacht.encoding = THREE.sRGBEncoding; }
      var hausGeo = merk(new THREE.BoxGeometry(1, 1, 1));
      var dachGold = std({ color: farbe("#ffc531"), metalness: 0.85, roughness: 0.3 });
      var dachTurk = std({ color: farbe("#16b5b0"), metalness: 0.2, roughness: 0.4 });
      var hausMats = {};
      function hausMat(rx, ry) {
        var k = rx + "x" + ry; if (hausMats[k]) return hausMats[k];
        var t = merk(fensterTex.clone()); t.needsUpdate = true; t.repeat.set(rx, ry);
        var o = { map: t, roughness: 0.45, metalness: 0.05 };
        if (fensterNacht) { var e = merk(fensterNacht.clone()); e.needsUpdate = true; e.repeat.set(rx, ry); o.emissive = farbe("#ffffff"); o.emissiveMap = e; o.emissiveIntensity = 1.3 * NK; }
        return (hausMats[k] = std(o));
      }
      var hausOrte = [];
      var haeuser = [[16, 0.4, 3.2, 9], [18, 1.3, 2.6, 6], [21, 2.2, 3.6, 13], [17, 3.0, 2.8, 7], [24, 3.7, 3.4, 11], [19, 4.4, 2.6, 5.5], [22, 5.1, 3.8, 15], [17, 5.8, 3, 8], [26, 0.9, 2.8, 7], [27, 4.9, 3, 9.5]];
      haeuser.forEach(function (h, i) {
        var bx = h[2], hh = h[3], hr = h[0] * 0.7 + 9; // etwas Abstand zum breiteren Turmsockel
        var m = new THREE.Mesh(hausGeo, hausMat(Math.max(1, Math.round(bx / 1.6)), Math.max(1, Math.round(hh / 1.6))));
        m.scale.set(bx, hh, bx); m.position.set(Math.cos(h[1]) * hr, hh / 2 + 0.2, Math.sin(h[1]) * hr); m.rotation.y = h[1]; scene.add(m);
        hausOrte.push([m.position.x, m.position.z, bx * 1.25]);
        var d = new THREE.Mesh(hausGeo, i % 2 ? dachGold : dachTurk);
        d.scale.set(bx * 0.6, 0.6, bx * 0.6); d.position.set(m.position.x, hh + 0.5, m.position.z); d.rotation.y = h[1]; scene.add(d);
      });

      // ---------- Palmen ----------
      var stammGeo = merk(new THREE.CylinderGeometry(0.22, 0.34, 1, 6)); stammGeo.translate(0, 0.5, 0);
      var stammMat = std({ color: farbe("#f0c878"), roughness: 0.9 });
      var blattGeo = merk(new THREE.ConeGeometry(0.75, 3.6, 4)); blattGeo.translate(0, 1.8, 0); blattGeo.scale(1, 1, 0.25);
      var blattMat = std({ color: farbe("#2fd27a"), roughness: 0.6, flatShading: true });
      var palmTeile = [[], []], schattenOrte = [];   // Palmen werden zu zwei Meshes zusammengefasst; weiche Kontaktschatten
      for (var p = 0; p < 16; p++) {
        var pa = p / 16 * Math.PI * 2 + (p % 3) * 0.17, pr = 31 + (p % 4) * 1.6, ph = 4.2 + (p % 3) * 0.9;
        var palme = new THREE.Group();
        var stamm = new THREE.Mesh(stammGeo, stammMat); stamm.scale.set(1, ph, 1); stamm.rotation.z = 0.12 * (p % 2 ? 1 : -1); palme.add(stamm);
        var krone = new THREE.Group(); krone.position.set(-Math.sin(stamm.rotation.z) * ph, ph, 0);
        for (var b = 0; b < 6; b++) {
          var bl = new THREE.Mesh(blattGeo, blattMat); bl.rotation.order = "YXZ"; bl.rotation.y = b / 6 * Math.PI * 2; bl.rotation.x = 1.15 + (b % 2) * 0.25; krone.add(bl);
        }
        palme.add(krone);
        palme.position.set(Math.cos(pa) * pr, 0.1, Math.sin(pa) * pr); palme.rotation.y = -pa;
        palme.updateMatrixWorld(true);
        palme.traverse(function (o) { if (o.isMesh) palmTeile[o.material === stammMat ? 0 : 1].push(o.geometry.clone().applyMatrix4(o.matrixWorld)); });
        schattenOrte.push([palme.position.x, palme.position.z, 2.2]);
      }
      scene.add(new THREE.Mesh(merk(mergeGeos(palmTeile[0])), stammMat));
      scene.add(new THREE.Mesh(merk(mergeGeos(palmTeile[1])), blattMat));

      // ---------- Der goldene Mega-Turm ----------
      // Y-Grundriss: drei Flügel mit runden Enden um einen sechseckigen Kern. Die Flügel springen
      // nacheinander (spiralförmig im Uhrzeigersinn) zurück, darüber ein schlanker Schaft und die lange Nadel.
      // Alle Abschnitte werden zu wenigen Meshes zusammengefasst (wenige Draw Calls), dafür mehr Details:
      // Glasfassade mit feinen Streifen, Lisenen an den Flügelspitzen, helle Etagenbänder, Lichter an der Spitze.
      var turm = new THREE.Group(); scene.add(turm);
      var maxAniso = Math.min(ULTRA ? 8 : 4, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);
      // Fassade: goldenes Glas, 8 Geschosse pro Kachel, feine Pfosten alle 8 px, kräftige Lisenen alle 32 px
      var FT = ULTRA ? 512 : 256;   // Ultra: doppelt so feines Raster (gleiche Kachel, doppelt so viele Pfosten und Geschosse)
      var fassTex = merk(new THREE.CanvasTexture(leinwand(FT, FT, function (g, w, h) {
        for (var fy = 0; fy < h; fy += 32) {
          var lg = g.createLinearGradient(0, fy, 0, fy + 32);
          lg.addColorStop(0, "#fff1bf"); lg.addColorStop(0.35, "#ffd767"); lg.addColorStop(0.7, "#f4b43c"); lg.addColorStop(1, "#ffe39a");
          g.fillStyle = lg; g.fillRect(0, fy, w, 32);
        }
        var sp = g.createLinearGradient(0, 0, w, h);      // Himmelsspiegelung (türkis) schräg übers Glas
        sp.addColorStop(0, "rgba(120,235,240,0)"); sp.addColorStop(0.45, "rgba(120,235,240,.22)"); sp.addColorStop(0.55, "rgba(255,255,255,.18)"); sp.addColorStop(1, "rgba(120,235,240,0)");
        g.fillStyle = sp; g.fillRect(0, 0, w, h);
        for (var fx = 0; fx < w; fx += 8) { g.fillStyle = fx % 32 ? "rgba(255,250,228,.55)" : "#fffbea"; g.fillRect(fx, 0, fx % 32 ? 1 : 3, h); if (!(fx % 32)) { g.fillStyle = "rgba(214,150,40,.45)"; g.fillRect(fx + 3, 0, 1, h); } }
        for (fy = 0; fy < h; fy += 32) { g.fillStyle = "#fff6d8"; g.fillRect(0, fy, w, 2); g.fillStyle = "rgba(226,160,48,.7)"; g.fillRect(0, fy + 2, w, 3); }
      })));
      fassTex.wrapS = fassTex.wrapT = THREE.RepeatWrapping; fassTex.encoding = THREE.sRGBEncoding; fassTex.anisotropy = maxAniso;
      fassTex.repeat.set(1 / 9.6, 1 / 4.8);
      var fassNacht = null;
      if (NK > 0) {   // Nachtfenster: zufällig warm leuchtende Fenster, passend zum Raster der Fassade
        fassNacht = merk(new THREE.CanvasTexture(leinwand(FT, FT, function (g, w, h) {
          g.fillStyle = "#000000"; g.fillRect(0, 0, w, h);
          var farben = ["#ffe6a0", "#fff6dc", "#ffd27a", "#bff6ff"];
          for (var y = 0; y < h; y += 32) for (var x = 0; x < w; x += 8) {
            var z = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
            if (z < 0.42) { g.fillStyle = farben[(z * 97 | 0) % 4]; g.fillRect(x + 2, y + 8, 5, 18); }
          }
        })));
        fassNacht.wrapS = fassNacht.wrapT = THREE.RepeatWrapping; fassNacht.encoding = THREE.sRGBEncoding; fassNacht.repeat.copy(fassTex.repeat);
      }
      var nachtFenster = fassNacht ? { emissive: farbe("#ffffff"), emissiveMap: fassNacht, emissiveIntensity: 1.5 * NK } : {};
      var goldFass = glas(Object.assign({ map: fassTex, color: farbe("#ffffff"), vertexColors: true, metalness: 0.78, roughness: 0.2, envMapIntensity: 1.2 }, nachtFenster));
      var goldDeck = std({ color: farbe("#ffe58a"), vertexColors: true, metalness: 0.8, roughness: 0.3, envMapIntensity: 1.1 });
      var neuMat = glas(Object.assign({ map: fassTex, color: farbe("#ffffff"), vertexColors: true, metalness: 0.8, roughness: 0.18, envMapIntensity: 1.35, emissive: farbe("#ffb020"), emissiveIntensity: 0 }, fassNacht ? { emissiveMap: fassNacht } : {}));
      var neuDeck = std({ color: farbe("#ffe58a"), vertexColors: true, metalness: 0.8, roughness: 0.3, emissive: farbe("#ffb020"), emissiveIntensity: 0 });
      var goldHell = std({ color: farbe("#ffe58a"), metalness: 0.8, roughness: 0.28, envMapIntensity: 1.2 });
      var neuNadel = std({ color: farbe("#ffd75e"), metalness: 0.85, roughness: 0.22, envMapIntensity: 1.3, emissive: farbe("#ffb020"), emissiveIntensity: 0 });
      var bandMat = std({ color: farbe("#fff3cf"), metalness: 0.55, roughness: 0.3, envMapIntensity: 1.2, emissive: farbe("#ffe2a0"), emissiveIntensity: 0.9 * NK });
      var finMat = std({ color: farbe("#fff0c0"), metalness: 0.85, roughness: 0.22, envMapIntensity: 1.3 });

      var S60 = Math.sin(Math.PI / 3), DRITTEL = Math.PI * 2 / 3;
      var WINKEL = [Math.PI / 2, Math.PI / 2 + DRITTEL, Math.PI / 2 + 2 * DRITTEL];
      // L: Flügellänge (Mitte bis Flügelende) je Flügel, w: halbe Flügelbreite
      function yForm(L, w) {
        var R = 1.35 * w, tt = w / (R * S60), s = new THREE.Shape();
        for (var i = 0; i < 3; i++) {
          var a = WINKEL[i], dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
          var cl = Math.max(L[i], 1.85 * w) - w, cx = dx * cl, cy = dy * cl;
          var b = a - Math.PI / 3, b2 = a + Math.PI / 3;
          var px = R * dx + tt * (R * Math.cos(b) - R * dx), py = R * dy + tt * (R * Math.sin(b) - R * dy);
          if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
          s.lineTo(cx - nx * w, cy - ny * w);
          s.absarc(cx, cy, w, a - Math.PI / 2, a + Math.PI / 2, false);
          s.lineTo(R * dx + tt * (R * Math.cos(b2) - R * dx), R * dy + tt * (R * Math.sin(b2) - R * dy));
          s.lineTo(R * Math.cos(b2), R * Math.sin(b2)); // Kern-Sechseck schaut in der Kerbe heraus
        }
        return s;
      }
      // ein Abschnitt als Geometrie in Weltlage (y0 .. y0 + hoehe); v der Textur = Welthöhe (Etagen laufen durch)
      function prismaGeo(L, w, y0, hoehe, schatten) {
        var geo = new THREE.ExtrudeGeometry(yForm(L, w), { depth: hoehe, bevelEnabled: false, curveSegments: 4 });
        var pos = geo.attributes.position, uv = geo.attributes.uv, col = new Float32Array(pos.count * 3);
        for (var v = 0; v < pos.count; v++) {
          // etwas Schatten in den Kerben zwischen den Flügeln, damit die Y-Form gut lesbar ist
          var r = Math.sqrt(pos.getX(v) * pos.getX(v) + pos.getY(v) * pos.getY(v));
          var k = Math.min(1, Math.max(0, (r - 1.2 * w) / (2.2 * w))), f = schatten === false ? 1 : 0.55 + 0.45 * k * k * (3 - 2 * k);
          col[v * 3] = f; col[v * 3 + 1] = f * 0.97; col[v * 3 + 2] = f * 0.92;
          uv.setY(v, y0 + pos.getZ(v));
        }
        geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
        geo.rotateX(-Math.PI / 2); geo.translate(0, y0, 0);
        return geo;
      }
      function prisma(L, w, y0, hoehe, mats) {
        var m = new THREE.Mesh(merk(prismaGeo(L, w, y0, hoehe)), mats); turm.add(m); return m;
      }
      // Sammler: Deckel (Gruppe 0) und Wände (Gruppe 1) vieler Abschnitte -> eine Geometrie mit zwei Gruppen
      function sammler() { return { teile: [[], []] }; }
      function einsortieren(geo, ziel) {
        var g = geo.index ? geo.toNonIndexed() : geo, gruppen = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 1 }];
        gruppen.forEach(function (gr) { ziel.teile[Math.min(1, gr.materialIndex)].push({ g: g, a: gr.start, n: gr.count }); });
      }
      function bauen(ziel, mats) {
        var n = 0, attr = ["position", "normal", "uv", "color"], gr = [0, 0];
        ziel.teile.forEach(function (l, i) { l.forEach(function (t) { n += t.n; gr[i] += t.n; }); });
        if (!n) return null;
        var geo = merk(new THREE.BufferGeometry());
        attr.forEach(function (a) {
          var k = a === "uv" ? 2 : 3, arr = new Float32Array(n * k), o = 0;
          ziel.teile.forEach(function (l) { l.forEach(function (t) { var q = t.g.attributes[a]; if (q) arr.set(q.array.subarray(t.a * k, (t.a + t.n) * k), o * k); else if (a === "color") arr.fill(1, o * k, (o + t.n) * k); o += t.n; }); });
          geo.setAttribute(a, new THREE.BufferAttribute(arr, k));
        });
        geo.addGroup(0, gr[0], 0); geo.addGroup(gr[0], gr[1], 1);
        geo.computeBoundingSphere();
        var m = new THREE.Mesh(geo, mats); turm.add(m); return m;
      }
      function boxGeo(sx, sy, sz, x, y, z, ry) {
        var g = new THREE.BoxGeometry(sx, sy, sz); if (ry) g.rotateY(ry); g.translate(x, y, z); return g;
      }

      // Maße (Einheiten): Sockel bis 1.9, Flügel bis 72, Schaft bis 96, Nadel bis 120 (= 1/5 der Höhe)
      var BASIS = 1.9, FL_ENDE = 72, KOERPER = 96, NADEL = 24, W0 = 2.3, L0 = 8.8;
      var LMIN = 1.85 * W0, DL = (L0 - LMIN) / 9, REIHE = [0, 2, 1];
      var abschnitte = [], Lj = [L0, L0, L0], hj = [];
      for (var j = 1; j <= 27; j++) hj.push(BASIS + 13 + (FL_ENDE - 1.6 - BASIS - 13) * Math.pow((j - 1) / 26, 0.92));
      abschnitte.push({ a: BASIS, b: hj[0], L: Lj.slice(), w: W0 });
      for (j = 0; j < 27; j++) {
        Lj[REIHE[j % 3]] -= DL;
        abschnitte.push({ a: hj[j], b: j < 26 ? hj[j + 1] : FL_ENDE, L: Lj.slice(), w: W0 });
      }
      for (j = 0; j < 8; j++) { // schlanker Schaft, wird stufenweise dünner
        var ws = W0 * 0.9 * (1 - j / 8 * 0.58);
        abschnitte.push({ a: FL_ENDE + j * 3, b: FL_ENDE + (j + 1) * 3, L: [0, 0, 0], w: ws });
      }
      var schnitt = finale ? Infinity : BASIS + (KOERPER - BASIS) * stufe / 9;
      var neuAb = BASIS + (KOERPER - BASIS) * (stufe - 1) / 9;
      var oben = null, altS = sammler(), neuS = sammler(), bandS = sammler(), fins = [], kanteS = sammler(), pfosten = [];
      abschnitte.forEach(function (s, si) {
        [[s.a, Math.min(s.b, neuAb), altS], [Math.max(s.a, neuAb), s.b, neuS]].forEach(function (p) {
          var lo = p[0], hi = Math.min(p[1], schnitt);
          if (hi - lo < 0.04) return;
          einsortieren(prismaGeo(s.L, s.w, lo, hi - lo), p[2]);
          if (hi >= schnitt - 0.01) oben = s;
          if (ULTRA) {
            // feine Geschosskanten (alle 1,2 Einheiten) und schlanke Glas-Pfosten an beiden Seiten jedes Flügels
            for (var ky = Math.ceil(lo / 1.2) * 1.2; ky < hi - 0.1; ky += 1.2) {
              if (ky < BASIS + 0.5) continue;
              einsortieren(prismaGeo(s.L.map(function (l) { return l > 1 ? Math.max(l, 1.85 * s.w) + 0.05 : 0; }), s.w + 0.05, ky, 0.07, false), kanteS);
            }
            for (var fi = 0; fi < 3; fi++) {
              if (s.L[fi] < 1) continue;
              var fa = WINKEL[fi], cl = Math.max(s.L[fi], 1.85 * s.w) - s.w, nx = -Math.sin(fa), nz = -Math.cos(fa);
              for (var dd = 1.35 * s.w + 0.35; dd < cl - 0.1; dd += 0.55) for (var sg = -1; sg <= 1; sg += 2) {
                var ox = Math.cos(fa) * dd + nx * sg * (s.w + 0.05), oz = -Math.sin(fa) * dd + nz * sg * (s.w + 0.05);
                pfosten.push(boxGeo(0.06, hi - lo, 0.12, ox, lo + (hi - lo) / 2, oz, fa));
              }
            }
          }
          // Lisenen an den Flügelspitzen (typische Rippen wie bei sehr hohen Türmen)
          for (var i = 0; i < 3; i++) {
            var spitze = Math.max(s.L[i], 1.85 * s.w); if (s.L[i] < 1) continue;
            var a = WINKEL[i];
            fins.push(boxGeo(0.62, hi - lo, 0.34, Math.cos(a) * (spitze - 0.12), lo + (hi - lo) / 2, -Math.sin(a) * (spitze - 0.12), a));
          }
        });
        // helles Band an jedem Rücksprung (am Tag feine Streifen, nachts Lichtbänder)
        var yb = s.b; if (si % 2 === 0 && yb < Math.min(schnitt, KOERPER) - 0.3 && yb > BASIS + 2) {
          einsortieren(prismaGeo(s.L.map(function (l) { return l > 1 ? Math.max(l, 1.85 * s.w) + 0.12 : 0; }), s.w + 0.12, yb - 0.14, 0.28, false), bandS);
        }
      });
      bauen(altS, [goldDeck, goldFass]);
      bauen(neuS, [neuDeck, neuMat]);
      bauen(bandS, [bandMat, bandMat]);
      if (fins.length) { var finG = merk(mergeGeos(fins)); turm.add(new THREE.Mesh(finG, finMat)); }
      if (ULTRA) {
        bauen(kanteS, [finMat, finMat]);
        if (pfosten.length) turm.add(new THREE.Mesh(merk(mergeGeos(pfosten)), finMat));
      }
      [altS, neuS, bandS, kanteS].forEach(function (z) { z.teile.forEach(function (l) { l.forEach(function (t) { t.g.dispose(); }); }); });

      // Sockel (weiß, etwas größer, gleicher Grundriss) mit goldener Kante
      prisma([L0 + 1.5, L0 + 1.5, L0 + 1.5], W0 + 0.9, 0.5, 0.8, std({ color: farbe("#ffffff"), roughness: 0.45, vertexColors: true }));
      prisma([L0 + 0.7, L0 + 0.7, L0 + 0.7], W0 + 0.45, 1.3, 0.6, [goldHell, goldHell]);

      // Positionslichter (blinkend, ein Draw Call für alle Lichter)
      var lichter = [];   // [x, y, z, groesse, farbe, phase]
      var spitzeY, glanzGr, kran = null;
      if (finale) {
        // Nadel: Krone mit Rippen, dann sechseckige Teleskop-Stücke mit vielen feinen Ringen
        var nadel = [], nadelNeu = [];
        var nadelTeile = [[KOERPER, 10, 0.95, 0.62], [KOERPER + 10, 8, 0.5, 0.3], [KOERPER + 18, NADEL - 18, 0.24, 0.05]];
        nadelTeile.forEach(function (n, k) {
          var c = new THREE.CylinderGeometry(n[3], n[2], n[1], 6); c.translate(0, n[0] + n[1] / 2, 0); (k === 0 ? nadelNeu : nadel).push(c);
          for (var y = 0.6; y < n[1] - 0.3; y += k === 2 ? 1.2 : 1.6) {
            var rr = n[2] + (n[3] - n[2]) * (y / n[1]);
            var ring = new THREE.CylinderGeometry(rr * 1.18, rr * 1.18, 0.16, 6); ring.translate(0, n[0] + y, 0); nadel.push(ring);
          }
        });
        for (var rb = 0; rb < 6; rb++) {   // Rippen der Krone
          var ra = rb / 6 * Math.PI * 2 + Math.PI / 6, rip = new THREE.BoxGeometry(0.16, 9, 0.16);
          rip.rotateZ(0.045); rip.rotateY(-ra); rip.translate(Math.cos(ra) * 1.0, KOERPER + 4.4, Math.sin(ra) * 1.0); nadel.push(rip);
        }
        var spK = new THREE.SphereGeometry(0.22, 8, 6); spK.translate(0, KOERPER + NADEL, 0); nadel.push(spK);
        turm.add(new THREE.Mesh(merk(mergeGeos(nadel)), goldHell));
        turm.add(new THREE.Mesh(merk(mergeGeos(nadelNeu)), neuNadel));
        spitzeY = KOERPER + NADEL; glanzGr = 10;
        lichter.push([0, spitzeY + 0.2, 0, 3.2, "#ff5d8f", 0]);
        for (var q = 0; q < 3; q++) { var qa = WINKEL[q]; lichter.push([Math.cos(qa) * 1.25, KOERPER + 9.6, -Math.sin(qa) * 1.25, 1.8, "#ffffff", q * 0.7]); }
        lichter.push([0, KOERPER + 18, 0, 1.6, "#ffe08a", 1.1]);
      } else {
        // Baustelle: Gerüst um die oberste Etage + Turmdrehkran
        var gerTex = merk(new THREE.CanvasTexture(leinwand(64, 64, function (g) {
          g.strokeStyle = "#ffffff"; g.lineWidth = 5; g.strokeRect(2, 2, 60, 60);
          g.lineWidth = 3; g.beginPath(); g.moveTo(2, 62); g.lineTo(62, 2); g.stroke();
        })));
        gerTex.wrapS = gerTex.wrapT = THREE.RepeatWrapping; gerTex.repeat.set(0.8, 0.8);
        var gerMat = std({ map: gerTex, alphaTest: 0.5, transparent: true, side: THREE.DoubleSide, roughness: 0.6, color: farbe("#fff6e0") });
        var unsichtbar = merk(new THREE.MeshBasicMaterial({ visible: false }));
        var gH = 3.2, ow = oben.w + 0.45;
        var gerG = merk(prismaGeo(oben.L.map(function (l) { return Math.max(l, 1.85 * oben.w) + 0.5; }), ow, schnitt - gH + 0.6, gH, false));
        turm.add(new THREE.Mesh(gerG, [unsichtbar, gerMat]));

        var gitter = function (rx, ry) {
          var t = merk(new THREE.CanvasTexture(leinwand(32, 32, function (g) {
            g.strokeStyle = "#ff8a3d"; g.lineWidth = 4; g.strokeRect(2, 2, 28, 28);
            g.lineWidth = 2.5; g.beginPath(); g.moveTo(2, 30); g.lineTo(30, 2); g.stroke();
          })));
          t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
          return std({ map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.2 });
        };
        kran = new THREE.Group(); kran.position.y = schnitt; turm.add(kran);
        var mastH = 10;
        var mast = new THREE.Mesh(hausGeo, gitter(1, mastH / 0.7)); mast.scale.set(0.7, mastH, 0.7); mast.position.y = mastH / 2; kran.add(mast);
        var arm = new THREE.Mesh(hausGeo, gitter(15 / 0.6, 1)); arm.scale.set(15, 0.6, 0.6); arm.position.set(5.2, mastH + 0.3, 0); kran.add(arm);
        var kranVoll = std({ color: farbe("#ff8a3d"), roughness: 0.5, metalness: 0.2 });
        var weiss = std({ color: farbe("#ffffff"), roughness: 0.5 });
        var kabine = new THREE.Mesh(hausGeo, std({ color: farbe("#16b5b0"), roughness: 0.3, metalness: 0.3 })); kabine.scale.set(1.1, 1, 1.1); kabine.position.set(0.9, mastH - 0.6, 0); kran.add(kabine);
        var gewicht = new THREE.Mesh(hausGeo, weiss); gewicht.scale.set(1.6, 1.2, 1.1); gewicht.position.set(-1.6, mastH - 0.3, 0); kran.add(gewicht);
        var kopf = new THREE.Mesh(merk(new THREE.ConeGeometry(0.55, 2.6, 4)), kranVoll); kopf.position.y = mastH + 1.9; kran.add(kopf);
        var seil = new THREE.Mesh(hausGeo, weiss); seil.scale.set(0.07, 5.5, 0.07); seil.position.set(10, mastH - 2.75, 0); kran.add(seil);
        var haken = new THREE.Mesh(hausGeo, kranVoll); haken.scale.set(0.6, 0.5, 0.6); haken.position.set(10, mastH - 5.6, 0); kran.add(haken);
        var traeger = new THREE.Mesh(hausGeo, goldHell); traeger.scale.set(3.6, 0.4, 0.5); traeger.position.set(10, mastH - 6.1, 0); kran.add(traeger);
        spitzeY = schnitt + mastH + 3.3; glanzGr = 6;
        lichter.push([0, spitzeY - 0.1, 0, 2.2, "#ff5d8f", 0]);                       // Kranspitze
        for (q = 0; q < 3; q++) { if (oben.L[q] < 1) continue; var oa = WINKEL[q], orr = Math.max(oben.L[q], 1.85 * oben.w) + 0.3; lichter.push([Math.cos(oa) * orr, schnitt + 0.3, -Math.sin(oa) * orr, 1.5, "#ffffff", q * 0.8]); }
      }
      if (ULTRA) abschnitte.forEach(function (s, si) {
        if (si % 3 !== 1 || s.b > Math.min(schnitt, KOERPER) - 0.5) return;
        for (var i = 0; i < 3; i++) { if (s.L[i] < 1) continue; var a = WINKEL[i], r = Math.max(s.L[i], 1.85 * s.w) + 0.15; lichter.push([Math.cos(a) * r, s.b - 0.1, -Math.sin(a) * r, 0.9, si % 2 ? "#fff3c4" : "#bff6ff", si * 0.37 + i]); }
      });
      var lichtPunkte = null;
      if (lichter.length) {
        var lg2 = merk(new THREE.BufferGeometry()), lp = [], lc = [], lgr = [], lph = [];
        lichter.forEach(function (l) { lp.push(l[0], l[1], l[2]); var c = farbe(l[4]); lc.push(c.r, c.g, c.b); lgr.push(l[3]); lph.push(l[5]); });
        lg2.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)); lg2.setAttribute("aColor", new THREE.Float32BufferAttribute(lc, 3));
        lg2.setAttribute("aSize", new THREE.Float32BufferAttribute(lgr, 1)); lg2.setAttribute("aPhase", new THREE.Float32BufferAttribute(lph, 1));
        var lichtMat = merk(new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
          uniforms: { uZeit: { value: 0 }, uScale: { value: 1 }, uNacht: { value: NK } },
          vertexShader: "uniform float uZeit, uScale, uNacht; attribute vec3 aColor; attribute float aSize; attribute float aPhase; varying vec3 vC; varying float vA;" +
            "void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; float b = 0.35 + 0.65*pow(max(0.0, sin(uZeit*2.4 + aPhase*2.0)), 3.0);" +
            " gl_PointSize = max(2.0, aSize*(1.0 + uNacht*0.8)*uScale/-mv.z); vC = aColor; vA = b*(0.55 + 0.45*uNacht); }",
          fragmentShader: "varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; float k = exp(-d*d*28.0) + 0.35*exp(-d*d*6.0); gl_FragColor = vec4(mix(vC, vec3(1.0), exp(-d*d*80.0))*k*vA, 1.0); }"
        }));
        lichtPunkte = new THREE.Points(lg2, lichtMat); lichtPunkte.frustumCulled = false; lichtPunkte.renderOrder = 4; turm.add(lichtPunkte);
      }
      // ---------- Weiche Kontaktschatten (ein Mesh): unter Palmen, Häusern und dem Turm ----------
      var blobTex = merk(new THREE.CanvasTexture(leinwand(64, 64, function (g) {
        var r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.5, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      })));
      var blobs = [];
      schattenOrte.concat(hausOrte).forEach(function (o) { var g = new THREE.PlaneGeometry(o[2] * 2, o[2] * 2); g.rotateX(-Math.PI / 2); g.translate(o[0], 0.23, o[1]); blobs.push(g); });
      var tb = new THREE.PlaneGeometry(26, 26); tb.rotateX(-Math.PI / 2); tb.translate(0, 0.505, 0); blobs.push(tb);
      var blobMesh = new THREE.Mesh(merk(mergeGeos(blobs)), merk(new THREE.MeshBasicMaterial({ map: blobTex, color: farbe("#7a68c8"), transparent: true, opacity: 0.32 + NK * 0.08, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
      blobMesh.renderOrder = 1; scene.add(blobMesh);

      var glanzTex = merk(new THREE.CanvasTexture(leinwand(128, 128, function (g) {
        var r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.18, "rgba(255,240,170,.95)"); r.addColorStop(0.45, "rgba(255,200,80,.35)"); r.addColorStop(1, "rgba(255,180,60,0)");
        g.fillStyle = r; g.fillRect(0, 0, 128, 128);
        g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(62, 4, 4, 120); g.fillRect(4, 62, 120, 4);
      })));
      var glanz = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: glanzTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));
      glanz.position.y = spitzeY; glanz.scale.set(glanzGr, glanzGr, 1); turm.add(glanz);
      var spitzLicht = new THREE.PointLight(farbe("#ffe08a"), 2.2, 40, 2); spitzLicht.position.y = spitzeY - 1; turm.add(spitzLicht);
      var turmH = spitzeY;

      // Leon ganz oben (nur Finale)
      var leon = null;
      if (finale && window.LC_FIGUREN && window.LC_FIGUREN.leon) {
        var lc = document.createElement("canvas"); lc.width = lc.height = 256;
        var leonTex = merk(new THREE.CanvasTexture(lc)); leonTex.encoding = THREE.sRGBEncoding;
        var img = new Image();
        img.onload = function () {
          var g = lc.getContext("2d");
          g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fillStyle = "#ffffff"; g.fill();
          g.save(); g.beginPath(); g.arc(128, 128, 114, 0, 7); g.clip(); g.drawImage(img, 14, 14, 228, 228); g.restore();
          g.lineWidth = 10; g.strokeStyle = "#ffc531"; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.stroke();
          leonTex.needsUpdate = true; if (leon) leon.visible = true;
        };
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(window.LC_FIGUREN.leon.svg.replace("<svg ", '<svg width="256" height="256" '));
        leon = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: leonTex, depthWrite: false, transparent: true, fog: false })));
        leon.visible = false; leon.scale.set(13, 13, 1); leon.position.y = spitzeY + 9; turm.add(leon);
        turmH = spitzeY + 16;
      }

      // ---------- Feuerwerk ----------
      var MAXP = (finale ? 3200 : 1800) * (ULTRA ? 1.5 : 1);
      var fPos = new Float32Array(MAXP * 3), fVel = new Float32Array(MAXP * 3), fCol = new Float32Array(MAXP * 3);
      var fA = new Float32Array(MAXP), fS = new Float32Array(MAXP), fL = new Float32Array(MAXP), fL0 = new Float32Array(MAXP), fTyp = new Uint8Array(MAXP);
      var naechstFrei = 0;
      var fGeo = merk(new THREE.BufferGeometry());
      var aPos = new THREE.BufferAttribute(fPos, 3), aCol = new THREE.BufferAttribute(fCol, 3), aA = new THREE.BufferAttribute(fA, 1), aS = new THREE.BufferAttribute(fS, 1);
      [aPos, aCol, aA, aS].forEach(function (a) { a.setUsage(THREE.DynamicDrawUsage); });
      fGeo.setAttribute("position", aPos); fGeo.setAttribute("aColor", aCol); fGeo.setAttribute("aAlpha", aA); fGeo.setAttribute("aSize", aS);
      var fMat = merk(new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { uScale: { value: 1 } },
        vertexShader: "uniform float uScale; attribute vec3 aColor; attribute float aAlpha; attribute float aSize; varying vec3 vC; varying float vA;" +
          "void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = max(1.0, aSize*uScale/-mv.z); vC = aColor; vA = aAlpha; }",
        fragmentShader: "varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if (d > 0.5 || vA <= 0.0) discard;" +
          " float a = 1.0 - smoothstep(0.32, 0.5, d); vec3 c = mix(vC, vec3(1.0), (1.0 - smoothstep(0.0, 0.2, d))*0.65); gl_FragColor = vec4(c, a*vA); }"
      }));
      var funken = new THREE.Points(fGeo, fMat); funken.frustumCulled = false; scene.add(funken);
      var PALETTE = ["#ff5d8f", "#ffd166", "#3fe8ff", "#ffffff", "#7dff8a", "#c79bff", "#ff9a3c"].map(function (h) { var c = new THREE.Color(h); return [c.r, c.g, c.b]; });
      function neuerFunke(x, y, z, vx, vy, vz, c, life, size, typ) {
        var i = naechstFrei; naechstFrei = (naechstFrei + 1) % MAXP;
        fPos[i * 3] = x; fPos[i * 3 + 1] = y; fPos[i * 3 + 2] = z;
        fVel[i * 3] = vx; fVel[i * 3 + 1] = vy; fVel[i * 3 + 2] = vz;
        fCol[i * 3] = c[0]; fCol[i * 3 + 1] = c[1]; fCol[i * 3 + 2] = c[2];
        fL[i] = fL0[i] = life; fS[i] = size; fA[i] = 1; fTyp[i] = typ || 0;
        return i;
      }
      var raketen = [], glitzerRest = 0, glitzerBurst = false;
      var GLITZ = [[1, 0.92, 0.55], [1, 1, 1], [1, 0.82, 0.35], [0.6, 1, 0.98]];
      function glitzer() {
        var y0 = finale ? KOERPER : neuAb, y1 = finale ? KOERPER + NADEL * 0.6 : Math.min(schnitt, KOERPER);
        var y = y0 + Math.random() * Math.max(0.5, y1 - y0), a = Math.random() * Math.PI * 2;
        var rmax = finale ? 1.4 : (y > FL_ENDE ? 2.4 : 2.2 + Math.max(oben ? Math.max(oben.L[0], oben.L[1], oben.L[2]) : 4, 4) * 0.85);
        var r = rmax * (0.55 + Math.random() * 0.5), sz = (0.35 + Math.random() * 0.4) * Math.max(1, DEND / 70);
        neuerFunke(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a) * 0.8, 0.2 + Math.random() * 0.8, Math.sin(a) * 0.8, GLITZ[(Math.random() * 4) | 0], 0.9 + Math.random() * 0.9, sz, 3);
      }
      function rakete(groesse) {
        // im Bild verteilen: seitlich vom Turm, leicht zur Kamera hin
        var rechts = new THREE.Vector3().subVectors(camera.position, blick).setY(0).normalize();
        var vor = rechts.clone(); rechts.set(-vor.z, 0, vor.x);
        var abst = camera.position.distanceTo(blick), halbB = abst * Math.tan(vfov / 2) * aspekt;
        var seite = (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.55) * halbB, tiefe = (Math.random() * 2 - 1) * 0.15 * abst;
        var zx = rechts.x * seite + vor.x * tiefe, zz = rechts.z * seite + vor.z * tiefe;
        var zy = turmH * (0.5 + Math.random() * 0.5);
        raketen.push({ x: zx * 0.7, y: 0.5, z: zz * 0.7, zx: zx, zy: zy, zz: zz, t: 0, dauer: 0.75 + Math.random() * 0.3, g: groesse || 1 });
      }
      function knall(x, y, z, g) {
        var c1 = PALETTE[(Math.random() * PALETTE.length) | 0], c2 = PALETTE[(Math.random() * PALETTE.length) | 0];
        var n = Math.round((finale ? 150 : 120) * g), sp = (6.5 + Math.random() * 3) * Math.sqrt(g) * Math.max(1, DEND / 60);
        var ring = Math.random() < 0.3;
        for (var k = 0; k < n; k++) {
          var u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
          var dx = s * Math.cos(th), dy = u, dz = s * Math.sin(th), v = ring ? sp : sp * (0.55 + Math.random() * 0.45);
          if (ring) { dx = Math.cos(k / n * Math.PI * 2); dy = Math.sin(k / n * Math.PI * 2); dz = 0.2 * (Math.random() - 0.5); }
          neuerFunke(x, y, z, dx * v, dy * v, dz * v, k % 3 ? c1 : c2, 1.5 + Math.random() * 0.8, (0.55 + Math.random() * 0.35) * Math.max(1, DEND / 70), 1);
        }
        neuerFunke(x, y, z, 0, 0, 0, [1, 1, 0.9], 0.3, 9 * g * Math.max(1, DEND / 70), 2); // Blitz
      }

      // ---------- Kamera-Flug ----------
      var FLUG = finale ? 6.6 : 5.4, TEXT_AB = FLUG - 0.5, KNOPF_AB = FLUG + 0.5;
      var aspekt = W / H, vfov = camera.fov * Math.PI / 180;
      function endAbstand() {
        var hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspekt);
        var brauchV = (turmH * 1.12) / (2 * Math.tan(vfov / 2));
        var brauchH = 30 / (2 * Math.tan(hfov / 2));
        return Math.max(40, brauchV * (finale ? 1.1 : 1.08), brauchH * 0.9);
      }
      var DEND = endAbstand(), A0 = -0.05; // Start in der Lücke zwischen den kleinen Hochhäusern
      function glatt(k) { return k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k); }
      function sanft(k) { return k < 0 ? 0 : k > 1 ? 1 : 1 - Math.pow(1 - k, 3); }
      var blick = new THREE.Vector3();
      function setzeKamera(t) {
        var p = Math.min(1, t / FLUG), k = glatt(p);
        var a = A0 + k * Math.PI * 2.1 + Math.max(0, t - FLUG) * 0.07;
        var r = 17.5 + (DEND - 17.5) * Math.pow(k, 1.6);
        var hoch = 1.6 + (turmH * 0.78 + 6 - 1.6) * glatt(Math.min(1, p * 1.08));
        hoch = hoch - Math.max(0, k - 0.75) * 4 * (turmH * 0.12);
        camera.position.set(Math.cos(a) * r, hoch, Math.sin(a) * r);
        var zielY = 5 + (turmH * 0.72 - 5) * glatt(Math.min(1, p * 1.25));
        blick.set(0, zielY, 0);
        camera.lookAt(blick);
      }

      // ---------- Schleife ----------
      var letzte = 0, raf = 0, T = 0, textDa = false, knopfDa = false, zu = false;
      var naechsteRakete = FLUG - 1.0, raketenAus = FLUG + (finale ? 60 : 40);
      function groesse() {
        W = innerWidth; H = innerHeight; renderer.setSize(W, H, false);
        camera.aspect = W / H; aspekt = camera.aspect; camera.updateProjectionMatrix(); DEND = endAbstand();
        fMat.uniforms.uScale.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(vfov / 2));
        if (lichtPunkte) lichtPunkte.material.uniforms.uScale.value = fMat.uniforms.uScale.value;
      }
      groesse();
      addEventListener("resize", groesse);

      function bild(jetzt) {
        if (zu) return;
        raf = requestAnimationFrame(bild);
        var roh = letzte ? (jetzt - letzte) / 1000 : 0; letzte = jetzt;
        var dt = Math.min(0.1, roh); T += dt; var t = T; ov.dataset.t = t.toFixed(2);
        setzeKamera(t);

        if (!textDa && t >= TEXT_AB) { textDa = true; ov.classList.add("text"); sfx(finale ? "levelup" : "konfetti"); }
        if (!knopfDa && t >= KNOPF_AB) { knopfDa = true; ov.classList.add("knopf-da"); }

        // neue Etage pulsiert
        neuMat.emissiveIntensity = neuDeck.emissiveIntensity = neuNadel.emissiveIntensity = 0.22 + 0.22 * Math.sin(t * 5);
        if (lichtPunkte) lichtPunkte.material.uniforms.uZeit.value = t;
        // Glitzer an der neuen Etage: ständig ein paar Funkelpunkte, beim Text ein großer Schwall
        glitzerRest += dt * (t < TEXT_AB ? 26 : 12) * (ULTRA ? 1.6 : 1);
        if (!glitzerBurst && t >= TEXT_AB - 0.2) { glitzerBurst = true; glitzerRest += (finale ? 220 : 160) * (ULTRA ? 1.6 : 1); }
        while (glitzerRest >= 1) { glitzerRest -= 1; glitzer(); }
        if (kran) kran.rotation.y = Math.sin(t * 0.5) * 0.9;
        glanz.material.rotation = t * 0.6; var gs = glanzGr * (1 + Math.sin(t * 4) * 0.15); glanz.scale.set(gs, gs, 1);
        if (leon) leon.position.y = spitzeY + 9 + Math.sin(t * 3) * 0.6;

        // Raketen starten
        if (t >= naechsteRakete && t < raketenAus) {
          var serie = finale ? 3 : 2;
          for (var s = 0; s < serie; s++) rakete(finale && Math.random() < 0.35 ? 1.6 : 1);
          naechsteRakete = t + (finale ? 0.45 : 0.75) + Math.random() * 0.4;
          if (Math.random() < 0.5) sfx("konfetti");
        }
        raketen = raketen.filter(function (r) {
          r.t += dt; var k = Math.min(1, r.t / r.dauer), e = 1 - (1 - k) * (1 - k);
          var px = r.x + (r.zx - r.x) * e, py = r.y + (r.zy - r.y) * e, pz = r.z + (r.zz - r.z) * e;
          neuerFunke(px, py, pz, (Math.random() - 0.5) * 1.5, -2, (Math.random() - 0.5) * 1.5, [1, 0.85, 0.45], 0.45, 0.7 * Math.max(1, DEND / 70), 0);
          if (k >= 1) { knall(r.zx, r.zy, r.zz, r.g); return false; }
          return true;
        });
        // Funken bewegen
        for (var i = 0; i < MAXP; i++) {
          if (fA[i] <= 0) continue;
          fL[i] -= dt;
          if (fL[i] <= 0) { fA[i] = 0; continue; }
          var j = i * 3, typ = fTyp[i];
          if (typ === 1) { var drag = Math.pow(0.35, dt); fVel[j] *= drag; fVel[j + 1] = fVel[j + 1] * drag - 5.5 * dt; fVel[j + 2] *= drag; }
          else if (typ === 3) { var dr3 = Math.pow(0.5, dt); fVel[j] *= dr3; fVel[j + 1] = fVel[j + 1] * dr3 + 0.6 * dt; fVel[j + 2] *= dr3; }
          fPos[j] += fVel[j] * dt; fPos[j + 1] += fVel[j + 1] * dt; fPos[j + 2] += fVel[j + 2] * dt;
          var rest = fL[i] / fL0[i];
          fA[i] = typ === 3 ? Math.min(1, rest * 2.5) * (0.35 + 0.65 * Math.pow(Math.abs(Math.sin(i * 1.7 + t * 9)), 4)) : typ === 2 ? rest * 0.9 : typ === 1 ? Math.min(1, rest * 1.6) * (0.75 + 0.25 * Math.sin(i + t * 30)) : rest;
        }
        aPos.needsUpdate = aCol.needsUpdate = aA.needsUpdate = aS.needsUpdate = true;

        renderer.render(scene, camera);
      }
      // Shader vorab bauen, damit der Flug nicht ruckelt; die Uhr startet erst mit dem ersten echten Bild
      setzeKamera(0);
      try { renderer.compile(scene, camera); renderer.render(scene, camera); } catch (e) {}
      raf = requestAnimationFrame(bild);

      // ---------- Bedienung ----------
      function schliessen() {
        if (zu) return; zu = true;
        cancelAnimationFrame(raf);
        removeEventListener("resize", groesse);
        ov.removeEventListener("pointerdown", tipp);
        sfx("tap");
        ov.classList.add("weg");
        setTimeout(aufraeumen, 360);
      }
      function aufraeumen() {
        try {
          scene.traverse(function (o) { if (o.isLight && o.dispose) o.dispose(); });
          weg.forEach(function (x) { try { x.dispose && x.dispose(); } catch (e) {} });
          // Sprites teilen sich eine Geometrie: dispose() löst sie von diesem Renderer (sonst Speicherleck pro Feier)
          scene.traverse(function (o) { if (o.isSprite && o.geometry) o.geometry.dispose(); });
          scene.clear && scene.clear();
          renderer.renderLists && renderer.renderLists.dispose();
          renderer.dispose();
          renderer.forceContextLoss && renderer.forceContextLoss();
        } catch (e) {}
        weg.length = 0; hausMats = null;
        ov.remove();
        fertig(true);
      }
      function tipp(e) {
        if (e.target && e.target.closest && e.target.closest(".t3-knopf")) return;
        var t = T;
        if (t < TEXT_AB) { T = TEXT_AB + 0.05; naechsteRakete = Math.min(naechsteRakete, TEXT_AB); sfx("tap"); }
        else if (knopfDa) schliessen();
        else { T = KNOPF_AB; }
      }
      ov.addEventListener("pointerdown", tipp);
      ov.querySelector(".t3-knopf").addEventListener("click", function (e) { e.stopPropagation(); schliessen(); });
      cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); if (!zu) schliessen(); }, { once: true });
    });
  }

  window.LC_TURM3D = { zeige: zeige, nacht: 0, qualitaet: null };
})();
