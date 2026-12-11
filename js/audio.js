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

  /* ---------------- Musik ---------------- */

  // Akkorde: [Bass-Grundton, Akkordtöne]
  var AK = {
    C: [48, [60, 64, 67]], Am: [45, [57, 60, 64]], F: [41, [57, 60, 65]], G: [43, [55, 59, 62]],
    Em: [40, [55, 59, 64]], Dm: [50, [57, 62, 65]]
  };
  var _ = 0;
  var TEILE = {
    A: {
      ak: ["C", "Am", "F", "G"],
      mel: [72, _, 76, _, 79, 76, _, 74,
            72, _, 69, _, 72, _, 76, _,
            77, _, 76, 74, 72, _, 69, _,
            71, _, 74, _, 79, _, _, _]
    },
    B: {
      ak: ["F", "G", "Em", "Am"],
      mel: [69, 72, _, 77, _, 76, _, 72,
            74, _, 71, _, 67, _, 71, 74,
            76, _, 79, _, 76, 74, _, 71,
            72, _, _, 69, _, _, _, _]
    },
    C: {
      ak: ["Dm", "G", "C", "G"],
      mel: [74, 77, 81, _, 77, _, 74, _,
            79, _, 77, _, 74, _, 71, _,
            72, 76, 79, 84, _, 79, 76, _,
            74, _, 71, _, 67, _, _, _]
    }
  };
  var FORM = ["A", "B", "A", "C"];
  var SCHRITTE_TEIL = 32; // 4 Takte à 8 Achtel

  // Instrumente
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
  function bass(c, d, t, f, vol, dur) {
    ton(c, d, t, f, { type: "triangle", vol: vol, attack: 0.01, hold: dur * 0.3, dur: dur, filter: { freq: 700 } });
    ton(c, d, t, f * 2, { type: "sine", vol: vol * 0.3, attack: 0.01, dur: dur * 0.6 });
  }
  function kick(c, d, t, vol) {
    ton(c, d, t, 130, { type: "sine", vol: vol, attack: 0.002, dur: 0.18, slideTo: 48, slideTime: 0.12 });
  }
  function shaker(c, d, t, vol) {
    rauschen(c, d, t, { ftype: "highpass", freq: 6500, vol: vol, attack: 0.008, dur: 0.05, pan: 0.3 });
  }
  function clave(c, d, t, vol) {
    ton(c, d, t, 2400, { type: "sine", vol: vol, attack: 0.001, dur: 0.04, pan: -0.3 });
  }

  // Plant einen Achtel-Schritt (global fortlaufender Index) zur Zeit t
  function planeSchritt(c, d, schritt, t, istNacht) {
    var proZyklus = SCHRITTE_TEIL * FORM.length;
    var zyklus = Math.floor(schritt / proZyklus);
    var imZyklus = schritt % proZyklus;
    var teilIdx = Math.floor(imZyklus / SCHRITTE_TEIL);
    var name = FORM[teilIdx];
    var teil = TEILE[name];
    var s = imZyklus % SCHRITTE_TEIL;     // 0..31
    var takt = Math.floor(s / 8);
    var achtel = s % 8;
    var ak = AK[teil.ak[takt]];
    var variante = zyklus % 2;            // jede zweite Runde anders instrumentiert

    // Melodie
    var m = teil.mel[s];
    if (m) {
      var melVol = istNacht ? 0.11 : 0.16;
      // Variation: im zweiten Durchgang A teils eine Oktave höher, erste A-Wiederholung mit Steel-Drum
      if (!istNacht && variante === 1 && name === "A" && teilIdx === 2 && achtel % 4 === 0) m += 12;
      var steelDran = !istNacht && ((variante === 0 && teilIdx >= 2) || (variante === 1 && teilIdx < 2));
      if (steelDran) steel(c, d, t, mtof(m), melVol * 0.9, 0.15);
      else marimba(c, d, t, mtof(m), melVol, 0.15);
      // Echo-Antwort leise eine Oktave tiefer im Teil C
      if (name === "C" && !istNacht && achtel === 0) marimba(c, d, t + 0.02, mtof(m - 12), melVol * 0.35, -0.3);
    } else if (!istNacht && variante === 1 && name === "B" && achtel === 7 && takt === 3) {
      // kleiner Fill
      marimba(c, d, t, mtof(ak[1][2] + 12), 0.08, 0.4);
    }

    // Bass (Insel-Muster)
    var r = ak[0];
    var bVol = istNacht ? 0.16 : 0.22;
    if (achtel === 0) bass(c, d, t, mtof(r), bVol, 0.35);
    else if (achtel === 3) bass(c, d, t, mtof(r), bVol * 0.7, 0.2);
    else if (achtel === 4) bass(c, d, t, mtof(r + 7), bVol * 0.85, 0.3);
    else if (achtel === 6 && !istNacht) bass(c, d, t, mtof(r + 12), bVol * 0.6, 0.2);

    // Akkord-Stupser auf den Offbeats (2 und 6)
    if (achtel === 2 || achtel === 6) {
      var cv = istNacht ? 0.035 : 0.05;
      for (var i = 0; i < ak[1].length; i++) {
        if (istNacht) marimba(c, d, t + i * 0.012, mtof(ak[1][i]), cv, -0.35);
        else steel(c, d, t + i * 0.008, mtof(ak[1][i]), cv, -0.35);
      }
    }

    // Percussion
    if (!istNacht) {
      if (achtel === 0 || (achtel === 4 && name !== "A")) kick(c, d, t, 0.32);
      shaker(c, d, t, achtel % 2 ? 0.05 : 0.025);
      if (name !== "B" && (achtel === 3 || achtel === 6) && takt % 2 === 0) clave(c, d, t, 0.06);
      if (name === "B" && (achtel === 3 || achtel === 6)) clave(c, d, t, 0.05);
    } else {
      if (achtel === 0 && takt % 2 === 0) kick(c, d, t, 0.15);
      if (achtel % 2 === 1) shaker(c, d, t, 0.015);
    }
  }

  function achtelDauer(istNacht) { return 60 / (istNacht ? 94 : 106) / 2; }
  function swing(schritt, istNacht) { return (schritt % 2) ? achtelDauer(istNacht) * 0.12 : 0; }

  var naechsterSchritt = 0;
  var naechsteZeit = 0;
  var VORLAUF = 0.25;   // Sekunden Vorausplanung
  var TICK_MS = 50;

  function tick() {
    try {
      if (!ctx || !musikLaeuft) return;
      if (ctx.state !== "running") return;
      musikBus.gain.setTargetAtTime(lautstaerkeMusik(), ctx.currentTime, 0.1);
      var jetzt = ctx.currentTime;
      if (naechsteZeit < jetzt - 0.05) naechsteZeit = jetzt + 0.05; // nach Pause nicht nachholen
      while (naechsteZeit < jetzt + VORLAUF) {
        if (!stumm) planeSchritt(ctx, musikBus, naechsterSchritt, naechsteZeit + swing(naechsterSchritt, nacht), nacht);
        naechsteZeit += achtelDauer(nacht);
        naechsterSchritt++;
      }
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

  function musikStarten() {
    if (!ctx || musikLaeuft) return;
    musikLaeuft = true;
    naechsterSchritt = 0;
    naechsteZeit = ctx.currentTime + 0.1;
    musikBus.gain.cancelScheduledValues(ctx.currentTime);
    musikBus.gain.setValueAtTime(0.0001, ctx.currentTime);
    musikBus.gain.linearRampToValueAtTime(lautstaerkeMusik(), ctx.currentTime + 1.5);
    if (!timer) timer = setInterval(tick, TICK_MS);
    tick();
  }

  function musikStoppen() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!musikLaeuft) return;
    musikLaeuft = false;
    if (ctx && musikBus) {
      var t = ctx.currentTime;
      musikBus.gain.cancelScheduledValues(t);
      musikBus.gain.setValueAtTime(musikBus.gain.value, t);
      musikBus.gain.linearRampToValueAtTime(0, t + 0.4);
    }
  }

  function filterSetzen(sofort) {
    if (!ctx || !musikFilter) return;
    var ziel = nacht ? 1600 : 9000;
    if (sofort) musikFilter.frequency.setValueAtTime(ziel, ctx.currentTime);
    else musikFilter.frequency.setTargetAtTime(ziel, ctx.currentTime, 0.8);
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
        musikBus.gain.value = 0;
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
          if (musikLaeuft && !timer) {
            naechsteZeit = ctx.currentTime + 0.1;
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
    lautstaerke: { sfx: 0.6, musik: 0.25 },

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

    // Für Tests: rendert die Musik offline. Liefert Promise<AudioBuffer> oder null.
    _probe: function (sekunden, istNacht) {
      try {
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OAC) return Promise.resolve(null);
        var sr = 44100, dauer = sekunden || 10;
        var oc = new OAC(2, Math.ceil(sr * dauer), sr);
        var altNoise = noiseBuf;
        noiseBuf = makeNoise(oc);
        var g = baueGraph(oc);
        g.musik.gain.value = lautstaerkeMusik();
        g.filter.frequency.value = istNacht ? 1600 : 9000;
        var t = 0.05, s = 0;
        while (t < dauer - 0.5) {
          planeSchritt(oc, g.musik, s, t + swing(s, !!istNacht), !!istNacht);
          t += achtelDauer(!!istNacht); s++;
        }
        noiseBuf = altNoise;
        return oc.startRendering();
      } catch (e) { return Promise.resolve(null); }
    },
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
