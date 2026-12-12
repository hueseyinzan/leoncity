/* LeonCity – Sound-Modul (nur WebAudio-Synthese, keine Audiodateien)
 * Globales API: window.LC_AUDIO (klassisches Script, kein Modul).
 * Robust: Ohne AudioContext oder vor init() werden alle Aufrufe still ignoriert.
 */
(function () {
  "use strict";

  var STUMM_KEY = "leoncity:stumm";
  var AC = window.AudioContext || window.webkitAudioContext || null;

  var ctx = null;          // AudioContext
  var master = null;       // Master-Gain (Stumm)
  var sfxBus = null;       // Gain für Effekte
  var musikBus = null;     // Gain für Musik
  var musikFilter = null;  // Tiefpass für Tag/Nacht
  var noiseBuf = null;     // Rausch-Puffer (einmalig)

  var stumm = false;
  var musikWunsch = false; // musik(true) wurde verlangt
  var musikLaeuft = false;
  var nacht = false;
  var timer = null;
  var versteckt = false;
  var letzterSfx = {};

  // gespeicherten Stumm-Zustand lesen
  try { stumm = window.localStorage.getItem(STUMM_KEY) === "1"; } catch (e) { stumm = false; }

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function makeNoise(c) {
    var len = Math.floor(c.sampleRate * 1.0);
    var b = c.createBuffer(1, len, c.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  /* ---------------- Grund-Bausteine ---------------- */

  // Ton mit Hüllkurve. o: {type, vol, attack, dur, slideTo, slideTime, pan, dest, detune, filter}
  function ton(c, dest, t, freq, o) {
    o = o || {};
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (o.detune) osc.detune.setValueAtTime(o.detune, t);
    if (o.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.slideTo), t + (o.slideTime || o.dur || 0.2));
    }
    var vol = o.vol == null ? 0.3 : o.vol;
    var att = o.attack || 0.005;
    var dur = o.dur || 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + att);
    if (o.hold) g.gain.setValueAtTime(Math.max(0.0002, vol), t + att + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + att + (o.hold || 0) + dur);
    var node = osc;
    if (o.filter) {
      var f = c.createBiquadFilter();
      f.type = o.filter.type || "lowpass";
      f.frequency.setValueAtTime(o.filter.freq || 2000, t);
      if (o.filter.to) f.frequency.exponentialRampToValueAtTime(o.filter.to, t + att + (o.hold || 0) + dur);
      f.Q.value = o.filter.q || 0.7;
      osc.connect(f); node = f;
    }
    node.connect(g);
    verbinde(c, g, dest, o.pan, t);
    osc.start(t);
    osc.stop(t + att + (o.hold || 0) + dur + 0.05);
    return osc;
  }

  // Rauschen mit Filter und Hüllkurve
  function rauschen(c, dest, t, o) {
    o = o || {};
    var src = c.createBufferSource();
    src.buffer = noiseBuf;
    var f = c.createBiquadFilter();
    f.type = o.ftype || "bandpass";
    f.frequency.setValueAtTime(o.freq || 2000, t);
    if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t + (o.dur || 0.1));
    f.Q.value = o.q || 1;
    var g = c.createGain();
    var vol = o.vol == null ? 0.2 : o.vol;
    var dur = o.dur || 0.1;
    var att = o.attack || 0.002;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + att + dur);
    src.connect(f); f.connect(g);
    verbinde(c, g, dest, o.pan, t);
    var off = Math.random() * 0.5;
    src.start(t, off);
    src.stop(t + att + dur + 0.05);
  }

  function verbinde(c, node, dest, pan, t) {
    if (pan && c.createStereoPanner) {
      var p = c.createStereoPanner();
      p.pan.setValueAtTime(clamp(pan, -1, 1), t);
      node.connect(p); p.connect(dest);
      return p;
    }
    node.connect(dest);
    return node;
  }

  // Glockiger Münz-Klang
  function muenzKlang(c, d, t, hoch, vol, pan) {
    var f1 = mtof(83 + hoch), f2 = mtof(88 + hoch);
    ton(c, d, t, f1, { type: "square", vol: vol * 0.18, dur: 0.07, filter: { freq: 5000 }, pan: pan });
    ton(c, d, t + 0.07, f2, { type: "square", vol: vol * 0.18, dur: 0.35, filter: { freq: 6000, to: 2500 }, pan: pan });
    ton(c, d, t + 0.07, f2 * 2, { type: "sine", vol: vol * 0.12, dur: 0.4, pan: pan });
    ton(c, d, t + 0.07, f2 * 3.01, { type: "sine", vol: vol * 0.05, dur: 0.25, pan: pan });
  }

  // Blechbläser-artiger Akkordton
  function blech(c, d, t, midi, dur, vol, pan) {
    var f = mtof(midi);
    ton(c, d, t, f, { type: "sawtooth", vol: vol, attack: 0.03, hold: dur * 0.6, dur: dur * 0.5,
      filter: { freq: 2200, to: 900, q: 0.8 }, pan: pan });
    ton(c, d, t, f, { type: "sawtooth", vol: vol * 0.6, detune: 7, attack: 0.04, hold: dur * 0.6, dur: dur * 0.5,
      filter: { freq: 1800, to: 800 }, pan: pan ? -pan : 0 });
  }

  function pauke(c, d, t, midi, vol) {
    var f = mtof(midi);
    ton(c, d, t, f * 1.4, { type: "sine", vol: vol, slideTo: f, slideTime: 0.08, dur: 0.6 });
    rauschen(c, d, t, { ftype: "lowpass", freq: 300, vol: vol * 0.4, dur: 0.15 });
  }

  /* ---------------- Soundeffekte ---------------- */

  var SFX = {
    tap: function (c, d, t) {
      ton(c, d, t, 1100, { type: "sine", vol: 0.25, dur: 0.05, slideTo: 1500, slideTime: 0.03 });
      rauschen(c, d, t, { freq: 4000, q: 2, vol: 0.05, dur: 0.02 });
    },
    oeffnen: function (c, d, t) {
      ton(c, d, t, mtof(72), { type: "triangle", vol: 0.3, dur: 0.1, slideTo: mtof(79), slideTime: 0.08 });
      ton(c, d, t + 0.07, mtof(84), { type: "sine", vol: 0.2, dur: 0.15 });
      rauschen(c, d, t, { ftype: "bandpass", freq: 1500, freqTo: 5000, q: 1.5, vol: 0.06, dur: 0.12 });
    },
    schliessen: function (c, d, t) {
      ton(c, d, t, mtof(79), { type: "triangle", vol: 0.28, dur: 0.12, slideTo: mtof(67), slideTime: 0.1 });
      rauschen(c, d, t, { ftype: "bandpass", freq: 4000, freqTo: 1200, q: 1.5, vol: 0.05, dur: 0.1 });
    },
    muenze: function (c, d, t) {
      muenzKlang(c, d, t, 0, 1, 0);
    },
    muenzen_viel: function (c, d, t) {
      var n = 7;
      for (var i = 0; i < n; i++) {
        var hoch = [0, 2, 4, 5, 7, 4, 9][i];
        muenzKlang(c, d, t + i * 0.065 + Math.random() * 0.02, hoch - 5, 0.75, (Math.random() - 0.5) * 0.8);
      }
      ton(c, d, t + n * 0.065, mtof(96), { type: "sine", vol: 0.08, dur: 0.6 });
    },
    bauen_start: function (c, d, t) {
      // drei Hammerschläge + Kran-Ratsche
      for (var i = 0; i < 3; i++) {
        var tt = t + i * 0.18;
        ton(c, d, tt, 180, { type: "sine", vol: 0.45, dur: 0.12, slideTo: 90, slideTime: 0.08 });
        rauschen(c, d, tt, { ftype: "bandpass", freq: 2500, q: 3, vol: 0.25, dur: 0.06 });
        ton(c, d, tt, 2300 + i * 150, { type: "sine", vol: 0.06, dur: 0.15 });
      }
      for (var k = 0; k < 8; k++) {
        rauschen(c, d, t + 0.6 + k * 0.045, { ftype: "highpass", freq: 3000, vol: 0.08, dur: 0.015 });
      }
      ton(c, d, t + 0.6, 220, { type: "triangle", vol: 0.08, dur: 0.35, slideTo: 330, slideTime: 0.35 });
    },
    bauen_fertig: function (c, d, t) {
      var n = [72, 76, 79];
      for (var i = 0; i < n.length; i++) {
        ton(c, d, t + i * 0.09, mtof(n[i]), { type: "square", vol: 0.12, dur: 0.12, filter: { freq: 3000 } });
      }
      var tc = t + 0.27;
      [72, 76, 79, 84].forEach(function (m) {
        ton(c, d, tc, mtof(m), { type: "square", vol: 0.07, hold: 0.15, dur: 0.35, filter: { freq: 3500, to: 1500 } });
      });
      ton(c, d, tc, mtof(96), { type: "sine", vol: 0.06, dur: 0.5 });
    },
    richtig: function (c, d, t) {
      ton(c, d, t, mtof(76), { type: "triangle", vol: 0.3, dur: 0.12 });
      ton(c, d, t + 0.1, mtof(84), { type: "triangle", vol: 0.3, dur: 0.3 });
      ton(c, d, t + 0.1, mtof(88), { type: "sine", vol: 0.12, dur: 0.35 });
      for (var i = 0; i < 4; i++) ton(c, d, t + 0.18 + i * 0.04, mtof(96 + i * 2), { type: "sine", vol: 0.05, dur: 0.12 });
    },
    falsch: function (c, d, t) {
      // sanftes „uh-oh“
      ton(c, d, t, mtof(67), { type: "sine", vol: 0.25, attack: 0.02, dur: 0.18 });
      ton(c, d, t + 0.18, mtof(63), { type: "sine", vol: 0.22, attack: 0.02, dur: 0.3, slideTo: mtof(62), slideTime: 0.3 });
      ton(c, d, t + 0.18, mtof(51), { type: "triangle", vol: 0.08, attack: 0.02, dur: 0.3 });
    },
    levelup: function (c, d, t) {
      var arp = [60, 64, 67, 72, 76, 79, 84];
      arp.forEach(function (m, i) {
        ton(c, d, t + i * 0.06, mtof(m), { type: "triangle", vol: 0.2, dur: 0.15 });
      });
      var tc = t + 0.45;
      [60, 64, 67, 72].forEach(function (m, i) { blech(c, d, tc, m, 0.35, 0.06, (i - 1.5) * 0.3); });
      [65, 69, 72, 77].forEach(function (m, i) { blech(c, d, tc + 0.3, m, 0.3, 0.06, (i - 1.5) * 0.3); });
      [67, 71, 74, 79].forEach(function (m, i) { blech(c, d, tc + 0.55, m, 0.3, 0.06, (i - 1.5) * 0.3); });
      [72, 76, 79, 84].forEach(function (m, i) { blech(c, d, tc + 0.85, m, 0.8, 0.07, (i - 1.5) * 0.3); });
      pauke(c, d, tc, 36, 0.4);
      pauke(c, d, tc + 0.85, 36, 0.45);
      for (var k = 0; k < 6; k++) ton(c, d, tc + 0.85 + k * 0.05, mtof(96 + (k % 3) * 3), { type: "sine", vol: 0.04, dur: 0.3 });
    },
    lambo: function (c, d, t) {
      // Motor brummt von links nach rechts vorbei (Doppler)
      var dauer = 1.8;
      var mitte = t + dauer * 0.5;
      var osc = c.createOscillator(), osc2 = c.createOscillator();
      osc.type = "sawtooth"; osc2.type = "square";
      osc.frequency.setValueAtTime(70, t);
      osc.frequency.linearRampToValueAtTime(110, mitte - 0.05);
      osc.frequency.linearRampToValueAtTime(78, mitte + 0.1);
      osc.frequency.linearRampToValueAtTime(70, t + dauer);
      osc2.frequency.setValueAtTime(35.5, t);
      osc2.frequency.linearRampToValueAtTime(55.5, mitte - 0.05);
      osc2.frequency.linearRampToValueAtTime(39, mitte + 0.1);
      osc2.frequency.linearRampToValueAtTime(35, t + dauer);
      var f = c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 4;
      f.frequency.setValueAtTime(400, t);
      f.frequency.linearRampToValueAtTime(1400, mitte);
      f.frequency.linearRampToValueAtTime(500, t + dauer);
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.32, mitte);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dauer);
      osc.connect(f); osc2.connect(f); f.connect(g);
      if (c.createStereoPanner) {
        var p = c.createStereoPanner();
        p.pan.setValueAtTime(-0.9, t);
        p.pan.linearRampToValueAtTime(0.9, t + dauer);
        g.connect(p); p.connect(d);
      } else { g.connect(d); }
      osc.start(t); osc2.start(t);
      osc.stop(t + dauer + 0.05); osc2.stop(t + dauer + 0.05);
      rauschen(c, d, mitte - 0.3, { ftype: "bandpass", freq: 800, freqTo: 400, q: 0.7, vol: 0.08, attack: 0.25, dur: 0.6 });
    },
    sprung2: function (c, d, t) {
      // Doppelsprung: kurzes helles Wusch nach oben
      ton(c, d, t, 520, { type: "sine", vol: 0.16, attack: 0.005, dur: 0.18, slideTo: 1240, slideTime: 0.16 });
      rauschen(c, d, t, { ftype: "bandpass", freq: 1800, freqTo: 4200, q: 1.2, vol: 0.06, attack: 0.01, dur: 0.16 });
    },
    dash: function (c, d, t) {
      // Sprint-Stoß: Luftzug
      rauschen(c, d, t, { ftype: "bandpass", freq: 600, freqTo: 2600, q: 0.9, vol: 0.14, attack: 0.02, dur: 0.3 });
      ton(c, d, t, 180, { type: "triangle", vol: 0.08, attack: 0.01, dur: 0.22, slideTo: 420, slideTime: 0.2 });
    },
    boing: function (c, d, t) {
      // Sprungpilz: federndes Boing
      ton(c, d, t, 160, { type: "sine", vol: 0.22, attack: 0.004, dur: 0.5, slideTo: 640, slideTime: 0.35 });
      ton(c, d, t + 0.02, 320, { type: "triangle", vol: 0.08, attack: 0.004, dur: 0.35, slideTo: 980, slideTime: 0.3 });
    },
    plumps: function (c, d, t) {
      // weiche Landung im Sand
      ton(c, d, t, 120, { type: "sine", vol: 0.2, attack: 0.002, dur: 0.18, slideTo: 55, slideTime: 0.12 });
      rauschen(c, d, t, { ftype: "lowpass", freq: 700, vol: 0.12, dur: 0.18 });
    },
    hupe: function (c, d, t) {
      // freundliches Doppel-Hupen (tüt-tüt)
      [0, 0.2].forEach(function (o) {
        ton(c, d, t + o, 415, { type: "square", vol: 0.1, attack: 0.01, hold: 0.09, dur: 0.06, filter: { freq: 1800 } });
        ton(c, d, t + o, 523, { type: "square", vol: 0.08, attack: 0.01, hold: 0.09, dur: 0.06, filter: { freq: 1800 } });
      });
    },
    turm: function (c, d, t) {
      // epische Fanfare mit Pauken
      for (var r = 0; r < 8; r++) pauke(c, d, t + r * 0.06, 38, 0.08 + r * 0.03);
      var tc = t + 0.5;
      var folge = [
        { at: 0.0, len: 0.35, ch: [55, 60, 64, 67] },
        { at: 0.4, len: 0.2, ch: [55, 60, 64, 67] },
        { at: 0.6, len: 0.5, ch: [57, 60, 65, 69] },
        { at: 1.15, len: 0.5, ch: [59, 62, 67, 71] },
        { at: 1.7, len: 1.3, ch: [60, 64, 67, 72, 76] }
      ];
      folge.forEach(function (s) {
        s.ch.forEach(function (m, i) { blech(c, d, tc + s.at, m, s.len, 0.05, (i - 2) * 0.25); });
        pauke(c, d, tc + s.at, 36, 0.4);
      });
      // Melodie oben drauf
      [[0, 79], [0.4, 79], [0.6, 81], [1.15, 83], [1.7, 84]].forEach(function (n) {
        ton(c, d, tc + n[0], mtof(n[1]), { type: "square", vol: 0.06, attack: 0.02, hold: 0.2, dur: 0.3, filter: { freq: 3000 } });
      });
      for (var k = 0; k < 10; k++) {
        ton(c, d, tc + 1.7 + k * 0.07, mtof(96 + [0, 4, 7, 12][k % 4]), { type: "sine", vol: 0.04, dur: 0.4, pan: (k % 2 ? 0.5 : -0.5) });
      }
      rauschen(c, d, tc + 1.7, { ftype: "highpass", freq: 6000, vol: 0.06, attack: 0.01, dur: 1.2 }); // Becken
    },
    konfetti: function (c, d, t) {
      ton(c, d, t, 700, { type: "sine", vol: 0.4, dur: 0.1, slideTo: 140, slideTime: 0.08 });
      rauschen(c, d, t, { ftype: "lowpass", freq: 1200, vol: 0.2, dur: 0.05 });
      for (var i = 0; i < 9; i++) {
        var tt = t + 0.06 + Math.random() * 0.35;
        rauschen(c, d, tt, { ftype: "bandpass", freq: 3000 + Math.random() * 5000, q: 4, vol: 0.06, dur: 0.02, pan: Math.random() * 1.6 - 0.8 });
      }
      ton(c, d, t + 0.1, mtof(91), { type: "sine", vol: 0.05, dur: 0.3 });
    },
    geheim: function (c, d, t) {
      var n = [74, 78, 81, 86, 90, 93, 98];
      for (var w = 0; w < 2; w++) {
        n.forEach(function (m, i) {
          ton(c, d, t + w * 0.35 + i * 0.07, mtof(m - 12 * w), { type: "sine", vol: 0.12 / (w + 1), attack: 0.01, dur: 0.5, pan: (i % 2 ? 0.6 : -0.6) });
        });
      }
      ton(c, d, t, mtof(62), { type: "triangle", vol: 0.1, attack: 0.3, dur: 1.2, detune: 0 });
      ton(c, d, t, mtof(69), { type: "sine", vol: 0.08, attack: 0.3, dur: 1.2, detune: 8 });
      rauschen(c, d, t, { ftype: "bandpass", freq: 800, freqTo: 8000, q: 2, vol: 0.06, attack: 0.3, dur: 0.8 });
    },
    fehler: function (c, d, t) {
      ton(c, d, t, 140, { type: "square", vol: 0.26, dur: 0.12, slideTo: 110, slideTime: 0.1, filter: { freq: 500 } });
      ton(c, d, t, 70, { type: "sine", vol: 0.35, dur: 0.12 });
    }
  };


  /* ================= Musik: mehrere Lieder, Mix, Verschnaufpausen ================= */

  var MUSIK_KEY = "leoncity:musik";
  var MIX_DAUER = 150;      // Sekunden pro Lied im Mix (danach Wechsel am nächsten Teil-Anfang)
  var PAUSE_NACH = 200;     // Sekunden dasselbe Lied, dann kurze Verschnaufpause
  var PAUSE_LAENGE = 15;    // Sekunden Stille in der Pause
  var XFADE = 4;            // Überblendung im Mix
  var VORLAUF = 0.25;       // Sekunden Vorausplanung
  var TICK_MS = 50;

  /* ---------- Noten- und Akkord-Parser ---------- */
  var PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function notenName(s) {
    var m = /^([A-G])(#|b)?(-?\d)$/.exec(s);
    if (!m) return null;
    return (parseInt(m[3], 10) + 1) * 12 + PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  }
  // Melodie-String -> Array (ein Eintrag pro Achtel): {m: midi, l: Länge in Achteln} | null
  function parseMelodie(str) {
    var tok = str.replace(/\|/g, " ").trim().split(/\s+/);
    var out = [], letzte = null;
    for (var i = 0; i < tok.length; i++) {
      var t = tok[i];
      if (t === "-") { out.push(null); if (letzte) letzte.l++; continue; }
      if (t === ".") { out.push(null); letzte = null; continue; }
      var m = notenName(t);
      letzte = m == null ? null : { m: m, l: 1 };
      out.push(letzte);
    }
    return out;
  }
  var QUAL = {
    "": [0, 4, 7], m: [0, 3, 7], "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
    sus4: [0, 5, 7], "6": [0, 4, 7, 9], add9: [0, 4, 7, 14]
  };
  // Akkordname -> {bass: midi (Oktave 2), tone: [midi…] (eng gesetzt um G3..G4), iv: Intervalle}
  function parseAkkord(name) {
    var m = /^([A-G])(#|b)?(.*)$/.exec(name);
    var pc = PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
    pc = (pc + 12) % 12;
    var iv = QUAL[m[3]] || QUAL[""];
    var bass = 36 + pc; if (bass > 45) bass -= 12;          // E1..A2 … tief, aber nicht dröhnend
    if (bass < 38) bass += 12;
    var tone = iv.map(function (x) { var n = 60 + ((pc + x) % 12); if (n > 67) n -= 12; return n; }).sort(function (a, b) { return a - b; });
    return { bass: bass, tone: tone, iv: iv, pc: pc };
  }

  /* ---------- Instrumente ---------- */
  function marimba(c, d, t, f, vol, pan) {
    ton(c, d, t, f, { type: "sine", vol: vol, attack: 0.004, dur: 0.45, pan: pan });
    ton(c, d, t, f * 3.93, { type: "sine", vol: vol * 0.22, attack: 0.002, dur: 0.06, pan: pan });
    ton(c, d, t, f * 2, { type: "triangle", vol: vol * 0.12, attack: 0.002, dur: 0.12, pan: pan });
  }
  function steel(c, d, t, f, vol, pan) {
    ton(c, d, t, f, { type: "sine", vol: vol, attack: 0.008, dur: 0.6, pan: pan });
    ton(c, d, t, f * 2.0, { type: "sine", vol: vol * 0.45, attack: 0.006, dur: 0.35, detune: 4, pan: pan });
    ton(c, d, t, f * 3.0, { type: "sine", vol: vol * 0.18, attack: 0.004, dur: 0.18, pan: pan });
    ton(c, d, t, f * 1.5, { type: "sine", vol: vol * 0.08, attack: 0.01, dur: 0.25, pan: pan });
  }
  var INSTR = {
    marimba: function (c, d, t, f, v, dauer, pan) { marimba(c, d, t, f, v, pan); },
    steel: function (c, d, t, f, v, dauer, pan) { steel(c, d, t, f, v, pan); },
    // Ukulele / Pizzicato: gezupft, schnell verklingend
    zupf: function (c, d, t, f, v, dauer, pan) {
      ton(c, d, t, f, { type: "triangle", vol: v, attack: 0.003, dur: 0.28, filter: { freq: 3200, to: 500, q: 1.2 }, pan: pan });
      ton(c, d, t, f * 2, { type: "sine", vol: v * 0.18, attack: 0.002, dur: 0.1, pan: pan });
    },
    harfe: function (c, d, t, f, v, dauer, pan) {
      ton(c, d, t, f, { type: "triangle", vol: v, attack: 0.004, dur: 0.9, filter: { freq: 2600, to: 900 }, pan: pan });
      ton(c, d, t, f * 2, { type: "sine", vol: v * 0.2, attack: 0.003, dur: 0.4, pan: pan });
    },
    // weiche Flöte mit leichtem Chorus
    floete: function (c, d, t, f, v, dauer, pan) {
      var h = Math.max(0.05, dauer * 0.75);
      ton(c, d, t, f, { type: "sine", vol: v, attack: 0.07, hold: h, dur: 0.35, pan: pan });
      ton(c, d, t, f, { type: "sine", vol: v * 0.35, attack: 0.09, hold: h, dur: 0.3, detune: 7, pan: pan });
      ton(c, d, t, f * 2, { type: "triangle", vol: v * 0.07, attack: 0.08, hold: h * 0.8, dur: 0.2, pan: pan });
      rauschen(c, d, t, { ftype: "bandpass", freq: f * 2, q: 6, vol: v * 0.08, attack: 0.03, dur: 0.08 });
    },
    // E-Piano: runder Ton mit kleinem „Tine“
    epiano: function (c, d, t, f, v, dauer, pan) {
      ton(c, d, t, f, { type: "sine", vol: v, attack: 0.008, hold: Math.min(dauer, 1.6) * 0.4, dur: Math.min(dauer, 1.6) + 0.5, pan: pan });
      ton(c, d, t, f * 2, { type: "sine", vol: v * 0.22, attack: 0.005, dur: 0.35, detune: 3, pan: pan });
      ton(c, d, t, f * 7.1, { type: "sine", vol: v * 0.05, attack: 0.002, dur: 0.06, pan: pan });
    },
    // Glockenspiel / Spieluhr
    glocke: function (c, d, t, f, v, dauer, pan) {
      ton(c, d, t, f, { type: "sine", vol: v, attack: 0.003, dur: 1.0, pan: pan });
      ton(c, d, t, f * 2.76, { type: "sine", vol: v * 0.22, attack: 0.002, dur: 0.25, pan: pan });
      ton(c, d, t, f * 5.4, { type: "sine", vol: v * 0.06, attack: 0.001, dur: 0.07, pan: pan });
    },
    // fröhliche Funk-Pfeife (Rechteck, gut gefiltert)
    pfeife: function (c, d, t, f, v, dauer, pan) {
      ton(c, d, t, f, { type: "square", vol: v * 0.55, attack: 0.01, hold: Math.max(0.03, dauer * 0.55), dur: 0.12, filter: { freq: 2000, to: 1200, q: 0.8 }, pan: pan });
      ton(c, d, t, f, { type: "sine", vol: v * 0.5, attack: 0.01, hold: Math.max(0.03, dauer * 0.55), dur: 0.15, pan: pan });
    },
    blech: function (c, d, t, f, v, dauer, pan) {
      var len = Math.max(0.12, dauer);
      ton(c, d, t, f, { type: "sawtooth", vol: v, attack: 0.025, hold: len * 0.5, dur: len * 0.5, filter: { freq: 1900, to: 800, q: 0.7 }, pan: pan });
      ton(c, d, t, f, { type: "sawtooth", vol: v * 0.55, detune: 8, attack: 0.03, hold: len * 0.5, dur: len * 0.5, filter: { freq: 1500, to: 700 }, pan: -(pan || 0) });
    },
    akkordeon: function (c, d, t, f, v, dauer, pan) {
      var h = Math.max(0.08, dauer * 0.8);
      ton(c, d, t, f, { type: "square", vol: v * 0.45, attack: 0.03, hold: h, dur: 0.15, filter: { freq: 1500, q: 0.6 }, pan: pan });
      ton(c, d, t, f, { type: "sawtooth", vol: v * 0.3, detune: 9, attack: 0.03, hold: h, dur: 0.15, filter: { freq: 1300 }, pan: pan });
      ton(c, d, t, f * 2, { type: "sine", vol: v * 0.15, attack: 0.03, hold: h, dur: 0.12, pan: pan });
    },
    clav: function (c, d, t, f, v, dauer, pan) {
      ton(c, d, t, f, { type: "square", vol: v, attack: 0.002, dur: 0.11, filter: { type: "bandpass", freq: 1400, to: 700, q: 1.4 }, pan: pan });
    },
    orgel: function (c, d, t, f, v, dauer, pan) {
      ton(c, d, t, f, { type: "triangle", vol: v, attack: 0.006, hold: 0.05, dur: 0.14, pan: pan });
      ton(c, d, t, f * 2, { type: "sine", vol: v * 0.4, attack: 0.006, hold: 0.04, dur: 0.1, pan: pan });
    },
    // Bässe
    bass: function (c, d, t, f, v, dauer) {
      ton(c, d, t, f, { type: "triangle", vol: v, attack: 0.01, hold: dauer * 0.3, dur: dauer, filter: { freq: 700 } });
      ton(c, d, t, f * 2, { type: "sine", vol: v * 0.3, attack: 0.01, dur: dauer * 0.6 });
    },
    subbass: function (c, d, t, f, v, dauer) {
      ton(c, d, t, f, { type: "sine", vol: v, attack: 0.03, hold: dauer * 0.5, dur: dauer * 0.6 });
      ton(c, d, t, f * 2, { type: "triangle", vol: v * 0.18, attack: 0.03, hold: dauer * 0.3, dur: dauer * 0.4, filter: { freq: 600 } });
    },
    synthbass: function (c, d, t, f, v, dauer) {
      ton(c, d, t, f, { type: "sawtooth", vol: v * 0.6, attack: 0.004, hold: Math.min(dauer, 0.3) * 0.4, dur: 0.16, filter: { freq: 1100, to: 260, q: 2.2 } });
      ton(c, d, t, f, { type: "sine", vol: v * 0.7, attack: 0.004, hold: Math.min(dauer, 0.3) * 0.4, dur: 0.18 });
    },
    zupfbass: function (c, d, t, f, v, dauer) {
      ton(c, d, t, f, { type: "sine", vol: v, attack: 0.004, dur: 0.32 });
      ton(c, d, t, f * 2, { type: "triangle", vol: v * 0.22, attack: 0.003, dur: 0.12, filter: { freq: 900 } });
    }
  };

  // Schlagzeug: (c, d, t, v) – v ist schon die Lautstärke
  var DRUM = {
    kick: function (c, d, t, v) { ton(c, d, t, 130, { type: "sine", vol: v, attack: 0.002, dur: 0.18, slideTo: 48, slideTime: 0.12 }); },
    snare: function (c, d, t, v) {
      rauschen(c, d, t, { ftype: "bandpass", freq: 1900, q: 0.8, vol: v, dur: 0.12 });
      ton(c, d, t, 200, { type: "triangle", vol: v * 0.8, attack: 0.002, dur: 0.08, slideTo: 150, slideTime: 0.06 });
    },
    clap: function (c, d, t, v) {
      for (var i = 0; i < 3; i++) rauschen(c, d, t + i * 0.011, { ftype: "bandpass", freq: 1500, q: 1.2, vol: v * 0.7, dur: 0.012 });
      rauschen(c, d, t + 0.033, { ftype: "bandpass", freq: 1400, q: 1, vol: v, dur: 0.14 });
    },
    hat: function (c, d, t, v) { rauschen(c, d, t, { ftype: "highpass", freq: 7500, vol: v, attack: 0.002, dur: 0.03, pan: 0.25 }); },
    ohat: function (c, d, t, v) { rauschen(c, d, t, { ftype: "highpass", freq: 7000, vol: v, attack: 0.004, dur: 0.18, pan: 0.25 }); },
    shaker: function (c, d, t, v) { rauschen(c, d, t, { ftype: "highpass", freq: 6500, vol: v, attack: 0.008, dur: 0.05, pan: 0.3 }); },
    clave: function (c, d, t, v) { ton(c, d, t, 2400, { type: "sine", vol: v, attack: 0.001, dur: 0.04, pan: -0.3 }); },
    bongoH: function (c, d, t, v) { ton(c, d, t, 430, { type: "sine", vol: v, attack: 0.002, dur: 0.12, slideTo: 340, slideTime: 0.05, pan: 0.35 }); },
    bongoT: function (c, d, t, v) { ton(c, d, t, 290, { type: "sine", vol: v, attack: 0.002, dur: 0.16, slideTo: 215, slideTime: 0.06, pan: -0.25 }); },
    tamb: function (c, d, t, v) {
      rauschen(c, d, t, { ftype: "highpass", freq: 6800, vol: v, attack: 0.002, dur: 0.07, pan: -0.35 });
      rauschen(c, d, t + 0.015, { ftype: "bandpass", freq: 9000, q: 4, vol: v * 0.6, dur: 0.06, pan: -0.35 });
    },
    block: function (c, d, t, v) {
      ton(c, d, t, 980, { type: "sine", vol: v, attack: 0.001, dur: 0.05, pan: 0.4 });
      ton(c, d, t, 1560, { type: "sine", vol: v * 0.4, attack: 0.001, dur: 0.03, pan: 0.4 });
    },
    tri: function (c, d, t, v) { ton(c, d, t, 2200, { type: "sine", vol: v, attack: 0.002, dur: 0.9, pan: 0.45 }); ton(c, d, t, 5600, { type: "sine", vol: v * 0.3, attack: 0.002, dur: 0.5, pan: 0.45 }); },
    tom: function (c, d, t, v) { ton(c, d, t, 170, { type: "sine", vol: v, attack: 0.003, dur: 0.28, slideTo: 110, slideTime: 0.2, pan: -0.15 }); }
  };
  var DRUM_VOL = { kick: 0.3, snare: 0.11, clap: 0.1, hat: 0.035, ohat: 0.028, shaker: 0.045, clave: 0.055, bongoH: 0.1, bongoT: 0.12, tamb: 0.03, block: 0.05, tri: 0.022, tom: 0.16 };

  /* ---------- Die Lieder ----------
   * Raster: Sechzehntel (taktSchritte = 16 im 4/4, 12 im 3/4). Melodien in Achteln.
   * Bass-Muster: R Grundton, 5 Quinte, 3 Terz, O Oktave, Kleinbuchstaben = leiser.
   * Begleit-Muster: c kurzer Akkord, C langer Akkord, a Arpeggio-Ton.
   * Schlagzeug: x laut, o leise. Muster dürfen mehrere Takte lang sein.
   */
  var LIEDER = [
    {
      id: "sonnenstrand", name: "Sonnenstrand", emoji: "🏖️", info: "Steel-Drums, Marimba und Meeresbrise",
      bpm: 106, takt: 16, swing8: 0.12, lead: ["marimba", "steel"], leadVol: 0.16,
      bass: { instr: "bass", vol: 0.22, muster: "R.....r.5...o..." },
      comp: { instr: "steel", vol: 0.05, muster: "....c.......c...", pan: -0.35 },
      drums: { kick: "x...............", shaker: "o.x.o.x.o.x.o.x.", clave: "......x.....x..................." },
      fill: { bongoH: "......x...x.x.x.", bongoT: "........x...x..." },
      teile: {
        A: { ak: ["C", "Am", "F", "G"], mel: "C5 . E5 . G5 E5 . D5 | C5 . A4 . C5 . E5 . | F5 . E5 D5 C5 . A4 . | B4 . D5 . G5 - - -" },
        B: { ak: ["F", "G", "Em", "Am"], mel: "A4 C5 . F5 . E5 . C5 | D5 . B4 . G4 . B4 D5 | E5 . G5 . E5 D5 . B4 | C5 - - A4 - - - -",
             drums: { kick: "x.......x.......", shaker: "o.x.o.x.o.x.o.x.", clave: "......x.....x...", bongoT: "..o.......o....." } },
        C: { ak: ["Dm", "G", "C", "G"], mel: "D5 F5 A5 . F5 . D5 . | G5 . F5 . D5 . B4 . | C5 E5 G5 C6 . G5 E5 . | D5 . B4 . G4 - - -",
             drums: { kick: "x.......x.......", shaker: "o.x.o.x.o.x.o.x.", clave: "......x.....x..................." } },
        D: { ak: ["Am", "F", "C", "G"], mel: "E5 . . D5 C5 . A4 . | F5 . . E5 D5 . C5 . | E5 . G5 . C6 . B5 A5 | G5 - - - D5 . . .",
             drums: { kick: "x...............", shaker: "..x...x...x...x.", bongoH: "..x...x...x.x.x.", bongoT: "x.......x......." } }
      },
      form: ["A", "B", "A", "C", "A", "B", "D", "A"]
    },
    {
      id: "baupower", name: "Bau-Power", emoji: "🏗️", info: "Funky Baustellen-Groove zum Mitwippen",
      bpm: 112, takt: 16, swing16: 0.1, lead: ["pfeife", "blech"], leadVol: 0.15,
      bass: { instr: "synthbass", vol: 0.24, muster: "R..r..O.R..5.o.R" },
      comp: { instr: "clav", vol: 0.045, muster: "..c..c....c..c.c", pan: 0.3 },
      drums: { kick: "x.....x...x.....", snare: "....x.......x...", hat: "x.o.x.o.x.o.x.oo" },
      fill: { snare: "....x...o.o.oxox", hat: "x.o.x.o........." },
      teile: {
        A: { ak: ["F", "Bb", "Gm7", "C7"], mel: "F5 . A5 C6 . A5 F5 . | D5 . F5 . G5 . F5 D5 | G5 . Bb5 . A5 G5 F5 . | E5 . G5 . C6 - . ." },
        B: { ak: ["Dm7", "Gm7", "Bb", "C"], mel: "A5 A5 . G5 F5 . D5 . | Bb5 Bb5 . A5 G5 . F5 . | D6 . C6 . Bb5 . A5 G5 | A5 - G5 - E5 . C5 .",
             bass: "R.R...O.R..r.5.O",
             drums: { kick: "x.....x...x.....", snare: "....x.......x...", clap: "....x.......x...", hat: "x.o.x.o.x.o.x.oo", tamb: "..x...x...x...x." } },
        C: { ak: ["Bb", "C", "Am7", "Dm7"], mel: "D5 F5 . D5 F5 . G5 . | E5 G5 . E5 G5 . A5 . | C6 . . A5 . . E5 . | F5 . D5 . A4 . . .", lead: "blech",
             bass: "R.......R..r....", comp: "c.....c.........",
             drums: { kick: "x.........x.....", snare: "............x...", hat: "..x...x...x...x.", clap: "............x..." } }
      },
      form: ["A", "A", "B", "A", "C", "B"]
    },
    {
      id: "abendgold", name: "Abendgold", emoji: "🌅", info: "Ganz ruhig – E-Piano, Flöte und Sonnenuntergang",
      bpm: 76, takt: 16, swing8: 0.1, lead: ["floete", "epiano"], leadVol: 0.13,
      bass: { instr: "subbass", vol: 0.26, muster: "R.......5......." },
      comp: { instr: "epiano", vol: 0.04, muster: "C...............", pan: -0.2 },
      comp2: { instr: "harfe", vol: 0.035, muster: "..a.a.a...a.a.a.", pan: 0.35 },
      drums: { kick: "x.......o.......", shaker: "..o...o...o...o.", block: "............o..." },
      teile: {
        A: { ak: ["Dmaj7", "Bm7", "Gmaj7", "A"], mel: "F#5 - - E5 D5 - A4 - | B4 - - C#5 D5 - F#5 - | G5 - - F#5 E5 - D5 - | E5 - - - - - . ." },
        B: { ak: ["Em7", "A7", "F#m7", "Bm7"], mel: "G5 - F#5 E5 B4 - - - | C#5 - E5 - A5 - - - | A5 - F#5 - E5 - C#5 - | D5 - - - F#5 - - -",
             bass: "R.....r.5......." },
        C: { ak: ["Gmaj7", "A", "F#m7", "Bm7", "Em7", "A", "Dmaj7", "Asus4"], mel: "B5 - A5 - F#5 - D5 - | C#5 - E5 - A5 - - - | F#5 - - E5 C#5 - A4 - | D5 - - - - - . . | E5 - G5 - B5 - - A5 | A5 - - - E5 - C#5 - | D5 - F#5 - A5 - - - | A5 - - - - - . .",
             comp2: "a.a.a.a.a.a.a.a.", drums: { kick: "x...............", shaker: "..o...o...o...o." } }
      },
      form: ["A", "B", "A", "C"]
    },
    {
      id: "monsterjagd", name: "Monster-Jagd", emoji: "👾", info: "Auf Zehenspitzen hinter dem Sandmonster her",
      bpm: 126, takt: 16, lead: ["zupf", "glocke"], leadVol: 0.17,
      bass: { instr: "zupfbass", vol: 0.26, muster: "R...5...R...5.r." },
      comp: { instr: "orgel", vol: 0.035, muster: "....c.......c...", pan: -0.3 },
      drums: { kick: "x.......x.......", snare: "....o.......o...", bongoT: "x...x...x...x...", bongoH: "..xx..x...xx..x.", tamb: "..x...x...x...x." },
      fill: { tom: "....x.x.x.x.xxxx", snare: "....o..........." },
      teile: {
        A: { ak: ["Am", "F", "G", "E7"], mel: "A4 . C5 . E5 . A5 . | F5 . E5 . C5 . A4 . | B4 . D5 . G5 . F5 E5 | G#4 . B4 . E5 - . ." },
        B: { ak: ["C", "G", "Am", "E7"], mel: "C5 C5 E5 . G5 . E5 . | D5 D5 G5 . B5 . G5 . | C6 . B5 A5 E5 . C5 . | B4 . D5 . G#5 - . .",
             bass: "R...3...5...O...",
             drums: { kick: "x.......x.......", snare: "....x.......x...", bongoT: "x...x...x...x...", bongoH: "..xx..x...xx..x.", tamb: "x.x.x.x.x.x.x.x." } },
        C: { ak: ["Dm", "Am", "Dm", "E7"], mel: "D4 . F4 . A4 . . . | C5 . A4 . E4 . . . | D4 . F4 . A4 . D5 . | E5 . . D5 . . B4 .",
             bass: "R.r.....R.r.....",
             drums: { kick: "x.......x.......", tom: "x..o..x...x..o..", block: "....o.......o..." } }
      },
      form: ["A", "A", "B", "C", "A", "B"]
    },
    {
      id: "turmparty", name: "Turm-Party", emoji: "🎉", info: "Feier-Beat mit Glocken und Fanfaren",
      bpm: 124, takt: 16, lead: ["glocke", "steel"], leadVol: 0.15,
      bass: { instr: "bass", vol: 0.2, muster: "R.O.r.O.R.O.r.O." },
      comp: { instr: "blech", vol: 0.026, muster: "..c...c...c...c.", pan: 0.3 },
      drums: { kick: "x...x...x...x...", clap: "....x.......x...", ohat: "..x...x...x...x.", hat: "o.o.o.o.o.o.o.o." },
      fill: { snare: "....x...x.x.xxxx", kick: "x...x...x......." },
      teile: {
        A: { ak: ["D", "A", "Bm", "G"], mel: "F#5 . A5 . D6 . A5 . | E5 . A5 . C#6 . A5 . | D5 . F#5 . B5 . A5 F#5 | G5 . B5 . D6 - - ." },
        B: { ak: ["G", "A", "F#m", "Bm"], mel: "B5 - A5 - G5 . F#5 . | A5 - G5 - F#5 . E5 . | F#5 - E5 - C#5 . A4 . | D5 . F#5 . B5 - . .",
             drums: { kick: "x...x...x...x...", clap: "....x.......x...", ohat: "..x...x...x...x.", tamb: "o.o.o.o.o.o.o.o." } },
        C: { ak: ["Em", "G", "A", "Asus4"], mel: "E5 . G5 . B5 . . . | D6 . B5 . G5 . . . | A5 A5 A5 . A5 A5 A5 . | C#6 - - - E6 - - -", lead: "blech",
             comp: "c.......c.......",
             drums: { kick: "x.......x.......", snare: "o...o...o...o...o...o...o...o...o.o.o.o.o.o.o.o.oooooooooooooooo" } }
      },
      form: ["A", "B", "A", "C", "A", "B"]
    },
    {
      id: "karussell", name: "Karussell", emoji: "🎠", info: "Walzer mit Spieluhr und Akkordeon",
      bpm: 150, takt: 12, lead: ["glocke", "akkordeon"], leadVol: 0.14,
      bass: { instr: "zupfbass", vol: 0.24, muster: "R...........5..........." },
      comp: { instr: "orgel", vol: 0.03, muster: "....c...c...", pan: 0.25 },
      drums: { kick: "o...........", block: "....o...o...", tri: "x" + Array(48).join(".") },
      teile: {
        A: { ak: ["F", "F", "C7", "C7", "C7", "C7", "F", "F"], mel: "A5 - - - C6 - | A5 - - - F5 - | G5 - - - Bb5 - | G5 - - - E5 - | C5 - E5 - G5 - | Bb5 - A5 - G5 - | A5 - - - - - | F5 - - - . ." },
        B: { ak: ["Bb", "Bb", "F", "F", "C7", "C7", "F", "F"], mel: "D6 - - - Bb5 - | F5 - - - D5 - | C6 - - - A5 - | F5 - - - C5 - | E5 - G5 - Bb5 - | C6 - Bb5 - G5 - | A5 - - - C6 - | F5 - - - - -" },
        C: { ak: ["Dm", "Dm", "Gm", "Gm", "C7", "C7", "F", "F"], mel: "D5 - F5 - A5 - | D6 - - - A5 - | G5 - Bb5 - D6 - | G5 - - - - - | E5 - G5 - C6 - | Bb5 - A5 - G5 - | F5 - A5 - C6 - | A5 - - - - -",
             drums: { kick: "o...........", block: "....o...o...", tamb: "....o...o..." } }
      },
      form: ["A", "B", "A", "C"]
    }
  ];

  // Lieder vorbereiten: Melodien/Akkorde parsen, Teil-Startpositionen berechnen
  LIEDER.forEach(function (L) {
    L.achtel = L.takt / 2;
    var pos = 0;
    L.start = [];
    Object.keys(L.teile).forEach(function (k) {
      var T = L.teile[k];
      T.akk = T.ak.map(parseAkkord);
      T.noten = parseMelodie(T.mel);
      T.schritte = T.ak.length * L.takt;
      if (T.noten.length !== T.ak.length * L.achtel) {
        try { console.warn("LeonCity-Musik: Melodie-Länge passt nicht", L.id, k, T.noten.length); } catch (e) {}
      }
    });
    L.form.forEach(function (k) { L.start.push(pos); pos += L.teile[k].schritte; });
    L.zyklus = pos;
  });
  function liedNachId(id) { for (var i = 0; i < LIEDER.length; i++) if (LIEDER[i].id === id) return i; return -1; }

  /* ---------- Planung eines Sechzehntel-Schritts ---------- */
  var protokoll = null; // für Tests: gespielte Noten mitschreiben

  function spielNote(instr, c, d, t, midi, vol, dauer, pan) {
    if (protokoll) protokoll.push({ t: +t.toFixed(3), i: instr, m: midi });
    INSTR[instr](c, d, t, mtof(midi), vol, dauer, pan || 0);
  }
  function spielDrum(name, c, d, t, v) {
    if (protokoll) protokoll.push({ t: +t.toFixed(3), i: name, m: 0 });
    DRUM[name](c, d, t, v);
  }
  function musterZeichen(m, s) { return m ? m.charAt(s % m.length) : "."; }
  function sechzehntel(L) { return 60 / L.bpm / 4; }
  function swingVersatz(L, s) {
    var b = s % L.takt, v = 0;
    if (L.swing8 && b % 4 === 2) v += L.swing8 * sechzehntel(L) * 2;
    if (L.swing16 && b % 2 === 1) v += L.swing16 * sechzehntel(L);
    return v;
  }
  // kleine, immer gleiche „Zufalls“-Schwankung für lebendige Lautstärken
  function hum(n) { var x = Math.sin(n * 12.9898) * 43758.5453; return 0.9 + (x - Math.floor(x)) * 0.2; }

  // Wo im Lied sind wir? schritt < 0 = Intro (2 Takte)
  function position(L, schritt) {
    if (schritt < 0) {
      var A = L.teile[L.form[0]], tInt = Math.floor((schritt + 2 * L.takt) / L.takt);
      var n = A.ak.length;
      return { intro: true, teil: A, name: L.form[0], formIdx: -1, zyklus: 0, s: schritt + 2 * L.takt, takt: n - 2 + tInt, letzterTakt: false };
    }
    var zyklus = Math.floor(schritt / L.zyklus), im = schritt % L.zyklus, fi = 0;
    while (fi + 1 < L.start.length && L.start[fi + 1] <= im) fi++;
    var name = L.form[fi], T = L.teile[name], s = im - L.start[fi];
    var takt = Math.floor(s / L.takt);
    return { intro: false, teil: T, name: name, formIdx: fi, zyklus: zyklus, s: s, takt: takt, letzterTakt: takt === T.ak.length - 1, teilAnfang: s === 0 };
  }

  function bassTon(ak, z) {
    switch (z.toUpperCase()) {
      case "R": return ak.bass;
      case "5": return ak.bass + 7;
      case "3": return ak.bass + ak.iv[1];
      case "O": return ak.bass + 12;
      default: return null;
    }
  }

  function planeSchritt(c, d, L, schritt, t, istNacht) {
    var P = position(L, schritt);
    var T = P.teil, b = P.s % L.takt, ak = T.akk[P.takt];
    var variante = P.zyklus % 2;
    var sd = sechzehntel(L);
    var nachtF = istNacht ? 0.7 : 1;

    // --- Melodie (nur auf Achteln, nicht im Intro)
    if (!P.intro && b % 2 === 0) {
      var ai = P.s / 2, n = T.noten[ai];
      var lead = T.lead || L.lead[variante % L.lead.length];
      if (n) {
        var dauer = n.l * sd * 2;
        var mv = L.leadVol * nachtF * hum(schritt);
        spielNote(lead, c, d, t, n.m, mv, dauer, 0.12);
        // Variation: zweite Runde mit Harmonie-Stimme (Akkordton darunter)
        if (variante === 1 && P.name !== "C" && !istNacht) {
          var h = null;
          for (var o = -24; o <= 0; o += 12) ak.tone.forEach(function (x) { var y = x + 12 + o; if (y <= n.m - 3 && y >= n.m - 9) h = y; });
          if (h != null) spielNote(lead, c, d, t + 0.01, h, mv * 0.42, dauer, -0.25);
        }
      } else if (variante === 1 && P.letzterTakt && b === L.takt - 2 && !istNacht) {
        // kleiner Glitzer-Fill am Teil-Ende
        spielNote("glocke", c, d, t, ak.tone[ak.tone.length - 1] + 24, 0.05, 0.3, 0.4);
      }
    }

    // --- Bass
    var bm = T.bass || L.bass.muster, bz = musterZeichen(bm, P.s);
    if (bz !== ".") {
      var bt = bassTon(ak, bz);
      if (bt != null && !(istNacht && bz === "O")) {
        var bl = 1; while (bl < 8 && musterZeichen(bm, P.s + bl) === ".") bl++;
        var bv = L.bass.vol * (bz === bz.toLowerCase() && bz !== "3" && bz !== "5" ? 0.7 : 1) * (istNacht ? 0.75 : 1);
        spielNote(L.bass.instr, c, d, t, bt, bv, Math.min(0.6, bl * sd), 0);
      }
    }

    // --- Begleitung
    [["comp", T.comp], ["comp2", T.comp2]].forEach(function (paar) {
      var K = L[paar[0]];
      if (!K) return;
      var m = paar[1] || K.muster, z = musterZeichen(m, P.s);
      if (z === ".") return;
      var cv = K.vol * (istNacht ? 0.75 : 1) * (P.intro ? 0.8 : 1);
      if (z === "a") {
        var idx = Math.floor(P.s / 2) % (ak.tone.length + 1);
        var tonA = idx < ak.tone.length ? ak.tone[idx] + 12 : ak.tone[0] + 24;
        spielNote(K.instr, c, d, t, tonA, cv * 1.6, sd * 3, K.pan);
      } else {
        var lang = z === "C" ? L.takt * sd : sd * 1.5;
        for (var i = 0; i < ak.tone.length; i++) spielNote(K.instr, c, d, t + i * 0.009, ak.tone[i], cv, lang, K.pan);
      }
    });

    // --- Schlagzeug
    var dr = T.drums || L.drums;
    var fill = L.fill && P.letzterTakt && (P.formIdx % 2 === 1 || variante === 1);
    var drumF = istNacht ? 0.55 : 1;
    if (P.intro) drumF *= 0.6;
    if (fill) {
      Object.keys(L.fill).forEach(function (k) {
        var z = musterZeichen(L.fill[k], b);
        if (z !== ".") spielDrum(k, c, d, t, DRUM_VOL[k] * (z === "x" ? 1 : 0.55) * drumF * hum(schritt + 7));
      });
    }
    Object.keys(dr).forEach(function (k) {
      if (fill && L.fill[k]) return;
      if (P.intro && (k === "kick" || k === "snare" || k === "clap")) return;
      // in der ersten Runde: B-Teil fängt mit einem Takt ohne Bassdrum an (kleine Atempause)
      if (k === "kick" && variante === 0 && P.name === "B" && P.takt === 0 && b > 0) return;
      var z = musterZeichen(dr[k], P.s);
      if (z === ".") return;
      spielDrum(k, c, d, t, DRUM_VOL[k] * (z === "x" ? 1 : 0.55) * drumF * hum(schritt + 3));
    });
  }

  /* ---------- Spieler (ein Lied mit eigener Lautstärke zum Überblenden) ---------- */
  var spieler = [];          // laufende Lieder (beim Überblenden zwei)
  var modus = "song";        // "song" | "mix" | "aus"
  var wahlIdx = 0;           // gewähltes Lied (Modus "song")
  var aktIdx = -1;           // Lied, das gerade läuft (oder nach der Pause kommt)
  var pauseBis = null;       // ctx-Zeit, bis zu der Verschnaufpause ist
  var mixWechsel = 0;

  var API_VOL_START = null;
  (function laden() {
    try {
      var j = JSON.parse(window.localStorage.getItem(MUSIK_KEY) || "null");
      if (j) {
        if (j.modus === "song" || j.modus === "mix" || j.modus === "aus") modus = j.modus;
        var i = liedNachId(j.song); if (i >= 0) wahlIdx = i;
        if (typeof j.vol === "number" && isFinite(j.vol)) API_VOL_START = clamp(j.vol, 0, 0.6);
      }
    } catch (e) {}
  })();
  function speichernWahl() {
    try { window.localStorage.setItem(MUSIK_KEY, JSON.stringify({ modus: modus, song: LIEDER[wahlIdx].id, vol: lautstaerkeMusik() })); } catch (e) {}
  }

  function melde(art, grund, verzoegerung) {
    var L = aktIdx >= 0 ? LIEDER[aktIdx] : null;
    var detail = { art: art, grund: grund, song: L ? { id: L.id, name: L.name, emoji: L.emoji } : null, modus: modus };
    var f = function () { try { window.dispatchEvent(new CustomEvent("lc-musik", { detail: detail })); } catch (e) {} };
    if (verzoegerung > 0.05) setTimeout(f, verzoegerung * 1000); else f();
  }

  function neuerSpieler(idx, t0, einblenden) {
    var L = LIEDER[idx];
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(1, t0 + Math.max(0.05, einblenden));
    g.connect(musikBus);
    var p = { idx: idx, L: L, gain: g, schritt: -2 * L.takt, zeit: t0, start: t0, ende: null };
    spieler.push(p);
    aktIdx = idx;
    pauseBis = null;
    return p;
  }
  function ausblenden(p, t, dauer) {
    if (p.ende != null) return;
    p.ende = t + dauer;
    try {
      p.gain.gain.cancelScheduledValues(t);
      p.gain.gain.setValueAtTime(Math.max(0.0001, p.gain.gain.value), t);
      p.gain.gain.linearRampToValueAtTime(0.0001, t + dauer);
    } catch (e) {}
  }
  function aktiverSpieler() {
    for (var i = spieler.length - 1; i >= 0; i--) if (spieler[i].ende == null) return spieler[i];
    return null;
  }

  // Am Anfang eines Teils entscheiden: Mix-Wechsel oder Verschnaufpause?
  function entscheide(p, t) {
    var lauf = t - p.start;
    if (modus === "mix" && lauf >= MIX_DAUER) {
      mixWechsel++;
      var naechster = (p.idx + 1) % LIEDER.length;
      if (mixWechsel % 3 === 0) {
        ausblenden(p, t, 3.5);
        aktIdx = naechster;
        pauseBis = t + 3.5 + PAUSE_LAENGE * 0.8;
        melde("pause", "mix", t - ctx.currentTime + 3.5);
      } else {
        ausblenden(p, t, XFADE);
        neuerSpieler(naechster, t, XFADE * 0.75);
        melde("song", "mix", t - ctx.currentTime);
      }
      return true;
    }
    if (modus === "song" && lauf >= PAUSE_NACH) {
      ausblenden(p, t, 3.5);
      pauseBis = t + 3.5 + PAUSE_LAENGE;
      melde("pause", "pause", t - ctx.currentTime + 3.5);
      return true;
    }
    return false;
  }

  function tick() {
    try {
      if (!ctx) return;
      if (ctx.state !== "running") return;
      var jetzt = ctx.currentTime;
      musikBus.gain.setTargetAtTime(lautstaerkeMusik(), jetzt, 0.1);
      // Pause vorbei? -> weiter (gleiches Lied von vorn bzw. nächstes im Mix)
      if (musikLaeuft && modus !== "aus" && !aktiverSpieler() && pauseBis != null && jetzt >= pauseBis) {
        neuerSpieler(aktIdx >= 0 ? aktIdx : wahlIdx, jetzt + 0.05, 2.5);
        melde("song", modus === "mix" ? "mix" : "pause-ende", 0);
      }
      for (var i = 0; i < spieler.length; i++) {
        var p = spieler[i];
        if (p.zeit < jetzt - 0.05) p.zeit = jetzt + 0.05; // nach Pause/verstecktem Tab nicht nachholen
        while (p.zeit < jetzt + VORLAUF && (p.ende == null || p.zeit < p.ende)) {
          var L = p.L;
          if (p.ende == null && p.schritt >= 0 && p.schritt % L.takt === 0) {
            var P = position(L, p.schritt);
            if (P.teilAnfang && entscheide(p, p.zeit)) { if (p.ende != null && p.zeit >= p.ende) break; }
          }
          if (!stumm) planeSchritt(ctx, p.gain, L, p.schritt, p.zeit + swingVersatz(L, p.schritt), nacht);
          p.zeit += sechzehntel(L);
          p.schritt++;
        }
      }
      // fertig ausgeblendete Spieler aufräumen
      for (var k = spieler.length - 1; k >= 0; k--) {
        var q = spieler[k];
        if (q.ende != null && jetzt > q.ende + 1.5) { try { q.gain.disconnect(); } catch (e) {} spieler.splice(k, 1); }
      }
      if (!musikLaeuft && !spieler.length && timer) { clearInterval(timer); timer = null; }
    } catch (e) { /* nie Fehler werfen */ }
  }

  function lautstaerkeMusik() {
    var v = Number(API.lautstaerke && API.lautstaerke.musik);
    return isFinite(v) ? clamp(v, 0, 1) : 0.25;
  }
  function lautstaerkeSfx() {
    var v = Number(API.lautstaerke && API.lautstaerke.sfx);
    return isFinite(v) ? clamp(v, 0, 1) : 0.6;
  }

  function timerAn() { if (!timer && !versteckt) timer = setInterval(tick, TICK_MS); }

  // Startet (falls gewünscht und erlaubt) das richtige Lied
  function musikStarten() {
    if (!ctx) return;
    musikLaeuft = true;
    if (modus !== "aus" && !aktiverSpieler() && pauseBis == null) {
      neuerSpieler(modus === "mix" ? (aktIdx >= 0 ? aktIdx : wahlIdx) : wahlIdx, ctx.currentTime + 0.1, 1.5);
      melde("song", "start", 0);
    }
    timerAn();
    tick();
  }

  function alleAusblenden(dauer) {
    if (!ctx) return;
    var t = ctx.currentTime;
    spieler.forEach(function (p) { ausblenden(p, t, dauer); });
    pauseBis = null;
  }

  function musikStoppen() {
    musikLaeuft = false;
    alleAusblenden(0.6);
  }

  function filterSetzen(sofort) {
    if (!ctx || !musikFilter) return;
    var ziel = nacht ? 1600 : 9000;
    if (sofort) musikFilter.frequency.setValueAtTime(ziel, ctx.currentTime);
    else musikFilter.frequency.setTargetAtTime(ziel, ctx.currentTime, 0.8);
  }

  // Auswahl ändern: modus "song" (mit id), "mix" oder "aus"
  function waehle(neuModus, id) {
    var i = id != null ? liedNachId(id) : -1;
    if (neuModus === "song" && i < 0) i = wahlIdx;
    if (i >= 0) wahlIdx = i;
    var alt = modus;
    modus = neuModus === "mix" || neuModus === "aus" ? neuModus : "song";
    speichernWahl();
    if (!ctx) { aktIdx = modus === "aus" ? aktIdx : wahlIdx; melde(modus === "aus" ? "aus" : "song", "wahl", 0); return; }
    var t = ctx.currentTime, p = aktiverSpieler();
    if (modus === "aus") { alleAusblenden(1.0); melde("aus", "wahl", 0); timerAn(); return; }
    if (!musikLaeuft) { aktIdx = modus === "song" ? wahlIdx : (aktIdx >= 0 ? aktIdx : wahlIdx); melde("song", "wahl", 0); return; }
    if (modus === "mix") {
      // Mix: das laufende Lied darf weiterlaufen, sonst mit dem gewählten anfangen
      if (p) { p.start = t; melde("song", "wahl", 0); }
      else { pauseBis = null; neuerSpieler(alt === "aus" || aktIdx < 0 ? wahlIdx : aktIdx, t + 0.1, 1.5); melde("song", "wahl", 0); }
      timerAn(); return;
    }
    // ein bestimmtes Lied: läuft es schon, nur den Pausen-Zähler zurücksetzen
    if (p && p.idx === wahlIdx) { p.start = t; melde("song", "wahl", 0); timerAn(); return; }
    spieler.forEach(function (q) { ausblenden(q, t + 0.05, 1.2); });
    neuerSpieler(wahlIdx, t + 0.15, 1.0);
    melde("song", "wahl", 0);
    timerAn();
  }

  /* ---------------- Graph & Lebenszyklus ---------------- */

  function baueGraph(c) {
    var comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.25;
    var m = c.createGain();
    m.gain.value = 0.9;
    var sb = c.createGain(); sb.gain.value = 0.6;
    var mb = c.createGain(); mb.gain.value = 0.25;
    var mf = c.createBiquadFilter(); mf.type = "lowpass"; mf.frequency.value = 9000; mf.Q.value = 0.5;
    sb.connect(comp);
    mb.connect(mf); mf.connect(comp);
    comp.connect(m); m.connect(c.destination);
    return { master: m, sfx: sb, musik: mb, filter: mf };
  }

  function init() {
    try {
      if (!AC) return false;
      if (!ctx) {
        ctx = new AC();
        noiseBuf = makeNoise(ctx);
        var g = baueGraph(ctx);
        master = g.master; sfxBus = g.sfx; musikBus = g.musik; musikFilter = g.filter;
        musikBus.gain.value = lautstaerkeMusik();
        master.gain.value = stumm ? 0 : 0.9;
        filterSetzen(true);
        // iOS: stillen Puffer abspielen, um Audio freizuschalten
        try {
          var b = ctx.createBuffer(1, 1, 22050);
          var s = ctx.createBufferSource();
          s.buffer = b; s.connect(ctx.destination); s.start(0);
        } catch (e) {}
        document.addEventListener("visibilitychange", sichtbarkeit, false);
        window.addEventListener("pagehide", function () { versteckt = true; try { ctx.suspend(); } catch (e) {} }, false);
        window.addEventListener("pageshow", function () { versteckt = false; fortsetzen(); }, false);
      }
      fortsetzen();
      if (musikWunsch && !musikLaeuft) musikStarten();
      return true;
    } catch (e) { return false; }
  }

  function fortsetzen() {
    try {
      if (ctx && ctx.state !== "running" && !document.hidden) {
        var p = ctx.resume();
        if (p && p.then) p.then(function () { tick(); }, function () {});
      }
    } catch (e) {}
  }

  function sichtbarkeit() {
    try {
      if (!ctx) return;
      if (document.hidden) {
        versteckt = true;
        if (timer) { clearInterval(timer); timer = null; }
        ctx.suspend();
      } else {
        versteckt = false;
        var p = ctx.resume();
        var weiter = function () {
          if ((musikLaeuft || spieler.length) && !timer) {
            spieler.forEach(function (q) { q.zeit = ctx.currentTime + 0.1; });
            timer = setInterval(tick, TICK_MS);
            tick();
          }
        };
        if (p && p.then) p.then(weiter, weiter); else weiter();
      }
    } catch (e) {}
  }

  /* ---------------- Öffentliches API ---------------- */

  var API = {
    lautstaerke: { sfx: 0.6, musik: API_VOL_START != null ? API_VOL_START : 0.25 },

    init: function () { return init(); },

    sfx: function (name) {
      try {
        if (!ctx || stumm || !SFX[name]) return;
        if (ctx.state !== "running") { fortsetzen(); if (ctx.state === "closed") return; }
        var jetzt = ctx.currentTime;
        if (letzterSfx[name] != null && jetzt - letzterSfx[name] < 0.035 && jetzt >= letzterSfx[name]) return;
        letzterSfx[name] = jetzt;
        sfxBus.gain.setValueAtTime(lautstaerkeSfx(), jetzt);
        SFX[name](ctx, sfxBus, jetzt + 0.01);
      } catch (e) {}
    },

    // musik(true): Spiel möchte Musik (respektiert die Auswahl, auch „Aus“). musik(false): ausblenden.
    // Nach musik(false) setzt musik(true) das gewählte Lied bzw. den Mix fort (z. B. nach einem Duell).
    musik: function (an) {
      try {
        musikWunsch = !!an;
        if (!ctx) return;
        if (musikWunsch) { fortsetzen(); musikStarten(); }
        else musikStoppen();
      } catch (e) {}
    },

    tag: function (istNacht) {
      try { nacht = !!istNacht; filterSetzen(false); } catch (e) {}
    },

    stumm: function (b) {
      try {
        stumm = !!b;
        try { window.localStorage.setItem(STUMM_KEY, stumm ? "1" : "0"); } catch (e) {}
        if (ctx && master) {
          var t = ctx.currentTime;
          master.gain.cancelScheduledValues(t);
          master.gain.setValueAtTime(master.gain.value, t);
          master.gain.linearRampToValueAtTime(stumm ? 0 : 0.9, t + 0.15);
        }
      } catch (e) {}
    },

    istStumm: function () { return stumm; },

    /* --- Musik-Auswahl --- */
    lieder: function () { return LIEDER.map(function (L) { return { id: L.id, name: L.name, emoji: L.emoji, info: L.info, bpm: L.bpm }; }); },
    // modus: "song" (id = Lied), "mix" oder "aus"
    musikWahl: function (m, id) { try { waehle(m, id); } catch (e) {} },
    musikStatus: function () {
      var p = ctx ? aktiverSpieler() : null;
      var idx = p ? p.idx : (aktIdx >= 0 ? aktIdx : wahlIdx);
      if (modus === "song" && !p) idx = wahlIdx;
      var L = LIEDER[idx];
      return {
        modus: modus, gewaehlt: LIEDER[wahlIdx].id,
        song: { id: L.id, name: L.name, emoji: L.emoji, info: L.info },
        spielt: !!(p && musikLaeuft && ctx && ctx.state === "running" && !stumm && modus !== "aus"),
        pause: !!(pauseBis != null && modus !== "aus" && !p),
        bereit: !!ctx, stumm: stumm, lautstaerke: lautstaerkeMusik()
      };
    },
    musikLautstaerke: function (v) {
      try { API.lautstaerke.musik = clamp(Number(v) || 0, 0, 0.6); speichernWahl(); if (ctx) musikBus.gain.setTargetAtTime(API.lautstaerke.musik, ctx.currentTime, 0.05); } catch (e) {}
    },

    // Für Tests: rendert die Musik offline. Liefert Promise<AudioBuffer> oder null.
    _probe: function (sekunden, istNacht, liedId) {
      try {
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OAC) return Promise.resolve(null);
        var L = LIEDER[Math.max(0, liedNachId(liedId))];
        var sr = 44100, dauer = sekunden || 10;
        var oc = new OAC(2, Math.ceil(sr * dauer), sr);
        var altNoise = noiseBuf;
        noiseBuf = makeNoise(oc);
        var g = baueGraph(oc);
        g.musik.gain.value = lautstaerkeMusik();
        g.filter.frequency.value = istNacht ? 1600 : 9000;
        var t = 0.05, s = -2 * L.takt;
        while (t < dauer - 0.5) {
          planeSchritt(oc, g.musik, L, s, t + swingVersatz(L, s), !!istNacht);
          t += sechzehntel(L); s++;
        }
        noiseBuf = altNoise;
        return oc.startRendering();
      } catch (e) { return Promise.resolve(null); }
    },
    // Für Tests: welche Noten plant ein Lied in den ersten n Sekunden? (ohne Klang)
    _plan: function (liedId, sekunden) {
      var L = LIEDER[liedNachId(liedId)];
      if (!L) return null;
      var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      var oc = new OAC(1, 4410, 44100), altNoise = noiseBuf;
      noiseBuf = makeNoise(oc);
      var ziel = oc.createGain();
      protokoll = [];
      var t = 0, s = -2 * L.takt;
      try {
        while (t < (sekunden || 30)) { planeSchritt(oc, ziel, L, s, t, false); t += sechzehntel(L); s++; }
      } finally { noiseBuf = altNoise; }
      var out = protokoll; protokoll = null;
      return out;
    },
    _intern: function () { return { spieler: spieler.map(function (p) { return { id: p.L.id, ende: p.ende, start: p.start, schritt: p.schritt }; }), pauseBis: pauseBis, jetzt: ctx && ctx.currentTime, modus: modus }; },
    _zeiten: function (o) { if (o.mix) MIX_DAUER = o.mix; if (o.pauseNach) PAUSE_NACH = o.pauseNach; if (o.pause) PAUSE_LAENGE = o.pause; },
    _sfxNamen: function () { return Object.keys(SFX); },
    _rendereSfx: function (name, sekunden) {
      try {
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OAC || !SFX[name]) return Promise.resolve(null);
        var oc = new OAC(2, Math.ceil(44100 * (sekunden || 4)), 44100);
        var altNoise = noiseBuf;
        noiseBuf = makeNoise(oc);
        var g = baueGraph(oc);
        g.sfx.gain.value = lautstaerkeSfx();
        SFX[name](oc, g.sfx, 0.01);
        noiseBuf = altNoise;
        return oc.startRendering();
      } catch (e) { return Promise.resolve(null); }
    }
  };

  window.LC_AUDIO = API;
})();
