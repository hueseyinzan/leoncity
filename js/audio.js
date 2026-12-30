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
    },
    // Fußball-Turnier (js/fussball.js): Schiri-Pfiff, Schuss, Jubel der Fans
    pfiff: function (c, d, t) {
      for (var i = 0; i < 9; i++) ton(c, d, t + i * 0.035, i % 2 ? 2850 : 3150, { type: "sine", vol: 0.11, attack: 0.003, dur: 0.04 });
      rauschen(c, d, t, { ftype: "bandpass", freq: 3000, q: 5, vol: 0.05, dur: 0.32 });
    },
    kick: function (c, d, t) {
      ton(c, d, t, 170, { type: "sine", vol: 0.42, dur: 0.09, slideTo: 60, slideTime: 0.08 });
      rauschen(c, d, t, { ftype: "lowpass", freq: 1100, vol: 0.16, dur: 0.04 });
    },
    jubel: function (c, d, t) {
      for (var i = 0; i < 4; i++) rauschen(c, d, t + i * 0.3, { ftype: "bandpass", freq: 1100 + i * 120, q: 0.6, vol: 0.12 + i * 0.03, attack: 0.12, dur: 0.4, pan: i % 2 ? 0.4 : -0.4 });
      [72, 76, 79, 84].forEach(function (m, i) { ton(c, d, t + 0.08 + i * 0.11, mtof(m), { type: "square", vol: 0.07, dur: 0.22, filter: { freq: 2600 } }); });
      ton(c, d, t + 0.52, mtof(84), { type: "triangle", vol: 0.13, hold: 0.3, dur: 0.5 });
      ton(c, d, t + 0.52, mtof(88), { type: "sine", vol: 0.06, hold: 0.3, dur: 0.5 });
    },
    // Grätsche: Rutschen über den Rasen
    rutsch: function (c, d, t) {
      rauschen(c, d, t, { ftype: "bandpass", freq: 1800, freqTo: 700, q: 1.2, vol: 0.2, attack: 0.02, dur: 0.38 });
      ton(c, d, t, 260, { type: "triangle", vol: 0.08, dur: 0.2, slideTo: 140, slideTime: 0.2 });
    },
    // Superschuss: Fauchen, Aufsteigen und ein heller Glanz
    superschuss: function (c, d, t) {
      ton(c, d, t, 120, { type: "sine", vol: 0.5, dur: 0.16, slideTo: 50, slideTime: 0.14 });
      rauschen(c, d, t, { ftype: "bandpass", freq: 500, freqTo: 4200, q: 1.4, vol: 0.22, attack: 0.03, dur: 0.75 });
      [67, 74, 79, 86, 91].forEach(function (m, i) { ton(c, d, t + 0.05 + i * 0.06, mtof(m), { type: "sine", vol: 0.08, attack: 0.01, dur: 0.35, pan: i % 2 ? 0.5 : -0.5 }); });
      ton(c, d, t + 0.05, mtof(55), { type: "sawtooth", vol: 0.07, dur: 0.6, slideTo: mtof(79), slideTime: 0.5, filter: { freq: 1800 } });
    }
  };



  /* ================= Musik: Lieder, Mix, Verschnaufpausen =================
   * Alles WebAudio-Synthese. Pro laufendem Lied gibt es ein kleines Mischpult
   * (Kanäle mit Panorama, Hall- und Echo-Weg, „Pumpen“ der Flächen auf der Bassdrum).
   * Jede Note räumt ihre Knoten nach dem Ausklingen selbst wieder ab.
   */

  var MUSIK_KEY = "leoncity:musik";
  var MIX_DAUER = 150;      // Sekunden pro Lied im Mix (danach Wechsel am nächsten Abschnitt)
  var PAUSE_NACH = 200;     // Sekunden dasselbe Lied, dann kurze Verschnaufpause
  var PAUSE_LAENGE = 15;    // Sekunden Stille in der Pause
  var XFADE = 4;            // Überblendung im Mix
  var VORLAUF = 0.25;       // Sekunden Vorausplanung
  var TICK_MS = 50;
  var MUSIK_PEGEL = 0.75;    // Ausgang des Musik-Begrenzers
  var HALL_PEGEL = 0.5;     // Rückweg des gemeinsamen Halls
  var hallIn = null;        // Eingang des Halls (live)

  /* ---------- Noten- und Akkord-Parser ---------- */
  var PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function notenName(s) {
    var m = /^([A-G])(#|b)?(-?\d)$/.exec(s);
    if (!m) return null;
    return (parseInt(m[3], 10) + 1) * 12 + PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  }
  // Melodie-String -> Array (ein Eintrag pro Achtel): {m: midi, l: Länge in Achteln} | null
  // "-" verlängert die letzte Note, "." ist Pause.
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
    sus4: [0, 5, 7], sus2: [0, 2, 7], "6": [0, 4, 7, 9], add9: [0, 4, 7, 14]
  };
  // Akkordname -> {bass: midi (Oktave 2), tone: [midi…] (eng gesetzt um G3..G4), iv: Intervalle}
  function parseAkkord(name) {
    var m = /^([A-G])(#|b)?(.*)$/.exec(name);
    var pc = PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
    pc = (pc + 12) % 12;
    var iv = QUAL[m[3]] || QUAL[""];
    var bass = 36 + pc; if (bass > 45) bass -= 12;
    if (bass < 38) bass += 12;
    var tone = iv.map(function (x) { var n = 60 + ((pc + x) % 12); if (n > 67) n -= 12; return n; }).sort(function (a, b) { return a - b; });
    return { bass: bass, tone: tone, iv: iv, pc: pc };
  }

  /* ---------- Klang-Bausteine ---------- */
  var zaehl = { noten: 0, aktiv: 0, knoten: 0 }; // für Tests: erzeugte/aktive Stimmen

  function weg(liste) { for (var i = 0; i < liste.length; i++) { try { liste[i].disconnect(); } catch (e) {} } }

  // Pulswelle (25 %) – klingt nach Spielkonsole; einmal pro AudioContext
  function pulsWelle(c) {
    if (c.__lcPuls === undefined) {
      try {
        var n = 24, re = new Float32Array(n), im = new Float32Array(n);
        for (var k = 1; k < n; k++) re[k] = 2 / (k * Math.PI) * Math.sin(k * Math.PI * 0.25);
        c.__lcPuls = c.createPeriodicWave(re, im);
      } catch (e) { c.__lcPuls = null; }
    }
    return c.__lcPuls;
  }

  /* Eine Synth-Stimme: mehrere Oszillatoren -> (Filter) -> Hüllkurve -> dest.
   * o.wellen: [[typ, frequenzFaktor, cent, lautstärke]]; o.vol, a (Anschlag), h (Halten), d/s (Abfall auf Sustain), r (Ausklang)
   * o.flt: {typ, f, zu, q, zeit}; o.gleit: Startfrequenz (Portamento); o.tonh: {von: Faktor, zeit}; o.vib: {rate, tiefe in Cent}
   */
  function stimme(c, dest, t, f, o) {
    var a = o.a || 0.005, h = o.h || 0, r = o.r || 0.2, vol = Math.max(0.0003, o.vol), s = o.s == null ? 1 : o.s;
    var ende = t + a + h + r, liste = [];
    var g = c.createGain(); liste.push(g);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    if (h > 0) {
      if (s !== 1) g.gain.linearRampToValueAtTime(vol * s, t + a + Math.min(h, o.d || h));
      g.gain.setValueAtTime(vol * s, t + a + h);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, ende);
    var ziel = g;
    if (o.flt) {
      var fl = c.createBiquadFilter(); liste.push(fl);
      fl.type = o.flt.typ || "lowpass";
      fl.frequency.setValueAtTime(o.flt.f, t);
      if (o.flt.zu) fl.frequency.exponentialRampToValueAtTime(o.flt.zu, t + (o.flt.zeit || (a + h + r)));
      fl.Q.value = o.flt.q || 0.7;
      fl.connect(g); ziel = fl;
    }
    var vib = null;
    if (o.vib) {
      var lfo = c.createOscillator(), lg = c.createGain(); liste.push(lfo, lg);
      lfo.frequency.value = o.vib.rate;
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(o.vib.tiefe, t + a + Math.min(0.3, h * 0.6));
      lfo.connect(lg); vib = lg;
      lfo.start(t); lfo.stop(ende + 0.02);
    }
    var erste = null;
    for (var i = 0; i < o.wellen.length; i++) {
      var w = o.wellen[i], osc = c.createOscillator(), fak = w[1] || 1, fw = f * fak;
      if (w[0] === "puls") { var pw = pulsWelle(c); if (pw) osc.setPeriodicWave(pw); else osc.type = "square"; }
      else osc.type = w[0];
      if (o.gleit) { osc.frequency.setValueAtTime(o.gleit * fak, t); osc.frequency.exponentialRampToValueAtTime(fw, t + (o.gz || 0.05)); }
      else if (o.tonh) { osc.frequency.setValueAtTime(fw * o.tonh.von, t); osc.frequency.exponentialRampToValueAtTime(fw, t + o.tonh.zeit); }
      else osc.frequency.setValueAtTime(fw, t);
      if (w[2]) osc.detune.setValueAtTime(w[2], t);
      if (vib) vib.connect(osc.detune);
      if (w[3] != null && w[3] !== 1) { var wg = c.createGain(); wg.gain.value = w[3]; osc.connect(wg); wg.connect(ziel); liste.push(wg); }
      else osc.connect(ziel);
      liste.push(osc);
      osc.start(t); osc.stop(ende + 0.02);
      if (!erste) erste = osc;
    }
    g.connect(dest);
    zaehl.noten++; zaehl.aktiv++; zaehl.knoten += liste.length;
    erste.onended = function () { zaehl.aktiv--; weg(liste); };
    return ende;
  }

  // Rausch-Stimme (Schlagzeug, Riser). o: vol, a, r, flt, klatsch (Händeklatschen), anstieg (exponentiell lauter werden)
  function rausch(c, dest, t, o) {
    var a = o.a || 0.001, r = o.r || 0.1, vol = Math.max(0.0003, o.vol), ende = t + a + r, liste = [];
    var src = c.createBufferSource(); src.buffer = noiseBuf;
    var lang = a + r > 0.5; if (lang) src.loop = true;
    var g = c.createGain(); liste.push(src, g);
    g.gain.setValueAtTime(0.0001, t);
    if (o.klatsch) {
      g.gain.linearRampToValueAtTime(vol, t + 0.001);
      g.gain.exponentialRampToValueAtTime(vol * 0.12, t + 0.01);
      g.gain.linearRampToValueAtTime(vol * 0.9, t + 0.012);
      g.gain.exponentialRampToValueAtTime(vol * 0.12, t + 0.021);
      g.gain.linearRampToValueAtTime(vol, t + 0.023);
      a = 0.023;
    } else if (o.anstieg) g.gain.exponentialRampToValueAtTime(vol, t + a);
    else g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, ende);
    var x = src;
    if (o.flt) {
      var fl = c.createBiquadFilter(); liste.push(fl);
      fl.type = o.flt.typ || "bandpass";
      fl.frequency.setValueAtTime(o.flt.f, t);
      if (o.flt.zu) fl.frequency.exponentialRampToValueAtTime(o.flt.zu, t + (o.flt.zeit || a + r));
      fl.Q.value = o.flt.q || 0.8;
      src.connect(fl); x = fl;
    }
    x.connect(g); g.connect(dest);
    src.start(t, lang ? 0 : Math.random() * 0.4);
    src.stop(ende + 0.02);
    zaehl.noten++; zaehl.aktiv++; zaehl.knoten += liste.length;
    src.onended = function () { zaehl.aktiv--; weg(liste); };
  }

  // Hall-Impuls (einmal erzeugt): abklingendes, nach hinten dunkler werdendes Rauschen
  function hallImpuls(c, sek) {
    var sr = c.sampleRate, len = Math.floor(sr * sek), b = c.createBuffer(2, len, sr), vor = Math.floor(sr * 0.012);
    for (var ch = 0; ch < 2; ch++) {
      var d = b.getChannelData(ch), y = 0;
      for (var i = 0; i < len; i++) {
        var x = i / len, k = 0.6 - 0.5 * x;
        y += k * ((Math.random() * 2 - 1) - y);
        d[i] = i < vor ? 0 : y * Math.pow(1 - x, 2.4);
      }
    }
    return b;
  }

  /* ---------- Instrumente: (c, kanal, t, freq, lautstärke, dauer, gleitVon) ---------- */
  var GLEIT = { saege: 1, pfeife: 1, chip: 1, floete: 1, quak: 1 };
  function halten(dauer, minus) { return Math.max(0.025, dauer - (minus || 0.04)); }
  var INSTR = {
    // --- Melodie-Stimmen
    saege: function (c, d, t, f, v, dauer, gl) { // dicker Synth-Lead (zwei verstimmte Sägezähne + Sub)
      stimme(c, d, t, f, { wellen: [["sawtooth", 1, -12], ["sawtooth", 1, 12], ["square", 0.5, 0, 0.45]], vol: v * 0.75, a: 0.006,
        h: halten(dauer, 0.05), d: 0.2, s: 0.72, r: 0.16, flt: { typ: "lowpass", f: Math.min(9000, 2600 + f * 3), zu: Math.min(4800, 1000 + f * 1.8), q: 2.2, zeit: 0.25 },
        gleit: gl, gz: 0.05, vib: dauer > 0.34 ? { rate: 5.5, tiefe: 14 } : null });
    },
    pfeife: function (c, d, t, f, v, dauer, gl) { // Strand-Pfeife / Panflöte
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["triangle", 2, 0, 0.14]], vol: v, a: 0.016, h: halten(dauer, 0.03), r: 0.1,
        gleit: gl, gz: 0.06, vib: dauer > 0.3 ? { rate: 6, tiefe: 22 } : null });
    },
    chip: function (c, d, t, f, v, dauer, gl) { // Spielkonsolen-Puls
      stimme(c, d, t, f, { wellen: [["puls", 1, 0]], vol: v * 1.0, a: 0.003, h: halten(dauer), d: 0.1, s: 0.8, r: 0.07,
        flt: { typ: "lowpass", f: 5200 }, gleit: gl, gz: 0.04, vib: dauer > 0.3 ? { rate: 6, tiefe: 18 } : null });
    },
    quak: function (c, d, t, f, v, dauer, gl) { // lustiger „Wah“-Synth für die Monster-Jagd
      stimme(c, d, t, f, { wellen: [["sawtooth", 1, 0], ["square", 1, 7, 0.5]], vol: v * 1.9, a: 0.01, h: halten(dauer, 0.05), r: 0.08,
        flt: { typ: "bandpass", f: f * 1.3, zu: f * 5, zeit: Math.min(0.22, dauer), q: 3.5 }, gleit: gl, gz: 0.05 });
    },
    steel: function (c, d, t, f, v) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["sine", 2, 4, 0.5], ["sine", 3, 0, 0.15]], vol: v * 0.75, a: 0.005, r: 0.6 });
    },
    marimba: function (c, d, t, f, v) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["sine", 4, 0, 0.1]], vol: v, a: 0.003, r: 0.42 });
    },
    glocke: function (c, d, t, f, v) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["sine", 2.76, 0, 0.22], ["sine", 5.4, 0, 0.06]], vol: v * 1.1, a: 0.002, r: 1.0 });
    },
    blech: function (c, d, t, f, v, dauer) { // Bläser mit „Aufblühen“
      stimme(c, d, t, f, { wellen: [["sawtooth", 1, -8], ["sawtooth", 1, 8]], vol: v * 0.6, a: 0.03, h: halten(dauer, 0.06), d: 0.15, s: 0.8, r: 0.12,
        flt: { typ: "lowpass", f: 500, zu: 1500 + f, zeit: 0.07, q: 1.2 } });
    },
    akkordeon: function (c, d, t, f, v, dauer) {
      stimme(c, d, t, f, { wellen: [["square", 1, 0, 0.6], ["sawtooth", 1, 10]], vol: v * 0.5, a: 0.025, h: halten(dauer * 0.9, 0.03), r: 0.08,
        flt: { typ: "lowpass", f: 1900 } });
    },
    epiano: function (c, d, t, f, v, dauer) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["triangle", 2, 3, 0.12]], vol: v, a: 0.006, h: 0.02, r: Math.min(dauer, 1.6) + 0.35 });
    },
    floete: function (c, d, t, f, v, dauer, gl) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["triangle", 2, 0, 0.08]], vol: v, a: 0.06, h: halten(dauer, 0.08), r: 0.25,
        gleit: gl, gz: 0.08, vib: dauer > 0.4 ? { rate: 5, tiefe: 16 } : null });
    },
    zupf: function (c, d, t, f, v) { // Ukulele / Pizzicato
      stimme(c, d, t, f, { wellen: [["triangle", 1, 0]], vol: v, a: 0.002, r: 0.3, flt: { typ: "lowpass", f: 3500, zu: 500, q: 1.3 } });
    },
    harfe: function (c, d, t, f, v) {
      stimme(c, d, t, f, { wellen: [["triangle", 1, 0]], vol: v, a: 0.003, r: 0.8, flt: { typ: "lowpass", f: 2600, zu: 900 } });
    },
    // --- Akkord-Stimmen
    pluck: function (c, d, t, f, v) { // Tropical-House-Pluck
      stimme(c, d, t, f, { wellen: [["sawtooth", 1, -6], ["sawtooth", 1, 6]], vol: v * 1.0, a: 0.002, r: 0.32,
        flt: { typ: "lowpass", f: 3200, zu: 380, q: 3, zeit: 0.2 } });
    },
    klavier: function (c, d, t, f, v, dauer) { // House-Piano
      stimme(c, d, t, f, { wellen: [["triangle", 1, 0], ["sawtooth", 1, 3, 0.4]], vol: v * 0.75, a: 0.002, r: Math.min(0.9, dauer + 0.25),
        flt: { typ: "lowpass", f: 3000, zu: 900, zeit: 0.3 } });
    },
    clav: function (c, d, t, f, v) {
      stimme(c, d, t, f, { wellen: [["square", 1, 0]], vol: v * 3.0, a: 0.002, r: 0.11, flt: { typ: "bandpass", f: 1400, zu: 700, q: 1.4 } });
    },
    orgel: function (c, d, t, f, v, dauer) {
      stimme(c, d, t, f, { wellen: [["triangle", 1, 0], ["sine", 2, 0, 0.4]], vol: v, a: 0.006, h: Math.min(0.05, dauer), r: 0.14 });
    },
    arp: function (c, d, t, f, v) {
      stimme(c, d, t, f, { wellen: [["puls", 1, 0]], vol: v * 1.2, a: 0.002, r: 0.14, flt: { typ: "lowpass", f: 4500, zu: 1500, zeit: 0.1 } });
    },
    // --- Bässe
    tropbass: function (c, d, t, f, v, dauer) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["sawtooth", 1, 0, 0.6]], vol: v * 0.85, a: 0.004, h: Math.max(0.02, dauer * 0.5), d: 0.1, s: 0.75, r: 0.12,
        flt: { typ: "lowpass", f: 1000, zu: 300, zeit: 0.18 } });
    },
    funkbass: function (c, d, t, f, v, dauer) {
      stimme(c, d, t, f, { wellen: [["sawtooth", 1, 0], ["square", 1, -7, 0.5]], vol: v * 0.6, a: 0.003, h: Math.max(0.02, dauer * 0.45), d: 0.1, s: 0.8, r: 0.09,
        flt: { typ: "lowpass", f: 1900, zu: 280, zeit: 0.13, q: 6 } });
    },
    rollbass: function (c, d, t, f, v, dauer) {
      stimme(c, d, t, f, { wellen: [["sawtooth", 1, 0], ["sine", 1, 0, 0.8]], vol: v * 0.6, a: 0.002, h: Math.max(0.02, dauer * 0.4), r: 0.07,
        flt: { typ: "lowpass", f: 1300, zu: 300, zeit: 0.09, q: 4 } });
    },
    subbass: function (c, d, t, f, v, dauer) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["triangle", 2, 0, 0.18]], vol: v, a: 0.03, h: dauer * 0.6, r: Math.min(0.6, dauer * 0.5) + 0.05 });
    },
    zupfbass: function (c, d, t, f, v) {
      stimme(c, d, t, f, { wellen: [["sine", 1, 0], ["triangle", 2, 0, 0.45]], vol: v, a: 0.003, r: 0.3 });
    }
  };

  /* ---------- Schlagzeug: (c, mixer, t, lautstärke) ---------- */
  function pumpen(M, t) {
    if (!M.pumpT) return;
    var g = M.duck.gain;
    g.setTargetAtTime(1 - M.pumpT, t, 0.006);
    g.setTargetAtTime(1, t + 0.05, 0.1);
  }
  function tom(c, M, t, v, f) { stimme(c, M.kan.perc, t, f, { wellen: [["sine", 1, 0]], vol: v, a: 0.002, r: 0.26, tonh: { von: 1.6, zeit: 0.08 } }); }
  var DRUM = {
    kick: function (c, M, t, v) {
      stimme(c, M.kan.tief, t, 48, { wellen: [["sine", 1, 0]], vol: v, a: 0.002, r: 0.4, tonh: { von: 7, zeit: 0.11 } });
      // Punch-Anteil, damit man die Bassdrum auch auf Tablet-Lautsprechern hört
      stimme(c, M.kan.tief, t, 95, { wellen: [["triangle", 1, 0]], vol: v * 0.45, a: 0.001, r: 0.12, tonh: { von: 2.2, zeit: 0.05 } });
      pumpen(M, t);
    },
    snare: function (c, M, t, v) {
      rausch(c, M.kan.snare, t, { vol: v, r: 0.17 });
      stimme(c, M.kan.tief, t, 185, { wellen: [["triangle", 1, 0]], vol: v * 0.7, a: 0.001, r: 0.09, tonh: { von: 1.35, zeit: 0.04 } });
    },
    clap: function (c, M, t, v) { rausch(c, M.kan.clap, t, { vol: v, r: 0.16, klatsch: true }); },
    hat: function (c, M, t, v) { rausch(c, M.kan.hat, t, { vol: v, r: 0.045 }); },
    ohat: function (c, M, t, v) { rausch(c, M.kan.hat, t, { vol: v, a: 0.003, r: 0.22 }); },
    shaker: function (c, M, t, v) { rausch(c, M.kan.shaker, t, { vol: v, a: 0.012, r: 0.055 }); },
    tamb: function (c, M, t, v) { rausch(c, M.kan.shaker, t, { vol: v, a: 0.002, r: 0.11, flt: { typ: "highpass", f: 7500 } }); },
    rim: function (c, M, t, v) { stimme(c, M.kan.perc, t, 820, { wellen: [["triangle", 1, 0], ["sine", 2.3, 0, 0.5]], vol: v, a: 0.001, r: 0.045 }); },
    clave: function (c, M, t, v) { stimme(c, M.kan.perc, t, 2400, { wellen: [["sine", 1, 0]], vol: v, a: 0.001, r: 0.04 }); },
    block: function (c, M, t, v) { stimme(c, M.kan.perc, t, 980, { wellen: [["sine", 1, 0], ["sine", 1.6, 0, 0.4]], vol: v, a: 0.001, r: 0.05 }); },
    bongoH: function (c, M, t, v) { stimme(c, M.kan.perc, t, 340, { wellen: [["sine", 1, 0]], vol: v, a: 0.002, r: 0.12, tonh: { von: 1.27, zeit: 0.05 } }); },
    bongoT: function (c, M, t, v) { stimme(c, M.kan.perc, t, 215, { wellen: [["sine", 1, 0]], vol: v, a: 0.002, r: 0.16, tonh: { von: 1.35, zeit: 0.06 } }); },
    kuh: function (c, M, t, v) { stimme(c, M.kan.perc, t, 560, { wellen: [["square", 1, 0], ["square", 1.48, 0]], vol: v * 0.5, a: 0.001, r: 0.18, flt: { typ: "bandpass", f: 900, q: 2 } }); },
    tri: function (c, M, t, v) { stimme(c, M.kan.perc, t, 2200, { wellen: [["sine", 1, 0], ["sine", 2.55, 0, 0.3]], vol: v, a: 0.002, r: 0.9 }); },
    tomH: function (c, M, t, v) { tom(c, M, t, v, 210); },
    tomM: function (c, M, t, v) { tom(c, M, t, v, 160); },
    tomL: function (c, M, t, v) { tom(c, M, t, v, 118); },
    crash: function (c, M, t, v) { rausch(c, M.kan.fx, t, { vol: v, a: 0.002, r: 1.7, flt: { typ: "highpass", f: 4500, q: 0.5 } }); }
  };
  var DRUM_VOL = { kick: 0.62, snare: 0.26, clap: 0.3, hat: 0.1, ohat: 0.075, shaker: 0.09, tamb: 0.07, rim: 0.09, clave: 0.06,
    block: 0.07, bongoH: 0.14, bongoT: 0.16, kuh: 0.09, tri: 0.025, tomH: 0.25, tomM: 0.25, tomL: 0.27, crash: 0.11 };

  // Effekte für Übergänge
  function riser(c, M, t, dauer, v) {
    rausch(c, M.kan.fx, t, { vol: v, a: dauer, r: 0.05, anstieg: true, flt: { typ: "bandpass", f: 350, zu: 7500, zeit: dauer, q: 1.6 } });
  }
  function runter(c, M, t, dauer, v) {
    rausch(c, M.kan.fx, t, { vol: v, a: 0.02, r: dauer, flt: { typ: "bandpass", f: 6500, zu: 300, zeit: dauer, q: 1.2 } });
  }
  function motor(c, M, t, dauer, v) { // „Wrrroooom“ vor dem Drop (Lambo-Turbo)
    stimme(c, M.kan.fx, t, 150, { wellen: [["sawtooth", 1, 0], ["square", 0.5, 0, 0.7]], vol: v, a: 0.05, h: dauer * 0.75, r: 0.18,
      gleit: 48, gz: dauer, flt: { typ: "lowpass", f: 300, zu: 2600, zeit: dauer, q: 3 } });
  }
  function boing(c, M, t, v) {
    stimme(c, M.kan.fx, t, 640, { wellen: [["sine", 1, 0], ["triangle", 1.5, 0, 0.3]], vol: v, a: 0.004, r: 0.45, tonh: { von: 0.25, zeit: 0.3 } });
  }

  /* ---------- Mischpult pro Lied ---------- */
  var KANAELE = {
    tief:   { pan: 0 },
    snare:  { pan: 0, hall: 0.14, flt: ["highpass", 900] },
    clap:   { pan: 0.04, hall: 0.22, flt: ["bandpass", 1300, 0.8] },
    hat:    { pan: 0.22, hall: 0.04, flt: ["highpass", 7000] },
    shaker: { pan: -0.3, hall: 0.06, flt: ["highpass", 5200] },
    perc:   { pan: -0.18, hall: 0.12 },
    fx:     { pan: 0, hall: 0.35 },
    bass:   { pan: 0 },
    pluck:  { pan: -0.22, duck: 1, hall: 0.16, echo: 0.16 },
    arp:    { pan: 0.32, duck: 1, hall: 0.12, echo: 0.22, flt: ["lowpass", 4200] },
    padL:   { pan: -0.65, duck: 1, hall: 0.3, flt: ["lowpass", 2200] },
    padR:   { pan: 0.65, duck: 1, hall: 0.3, flt: ["lowpass", 2200] },
    keys:   { pan: 0.12, duck: 1, hall: 0.22, echo: 0.08 },
    lead:   { pan: 0, hall: 0.16, echo: 0.2 },
    lead2:  { pan: 0.08, hall: 0.2, echo: 0.18 },
    antw:   { pan: -0.3, hall: 0.22, echo: 0.22 },
    harm:   { pan: 0.28, hall: 0.2, echo: 0.1 }
  };
  var KANAL_VON = { doppel: "harm" };

  function neuerMixer(c, ausgang, hallIn, L) {
    var alle = [];
    function k(x) { alle.push(x); return x; }
    function gain(v) { var g = k(c.createGain()); g.gain.value = v; return g; }
    function panner(p) {
      if (c.createStereoPanner) { var n = k(c.createStereoPanner()); n.pan.value = p; return n; }
      return gain(1);
    }
    var M = { alle: alle, kan: {}, letzt: {}, pump: L.pump == null ? 0.5 : L.pump, pumpT: 0 };
    M.fade = gain(1); M.fade.connect(ausgang);
    M.dry = gain(1); M.dry.connect(M.fade);
    M.duck = gain(1); M.duck.connect(M.fade);
    M.hallFade = gain(1); if (hallIn) M.hallFade.connect(hallIn);
    // Ping-Pong-Echo im Takt (punktierte Achtel)
    var dt = 60 / L.bpm * 0.75;
    M.echoIn = gain(1);
    var lp = k(c.createBiquadFilter()); lp.type = "lowpass"; lp.frequency.value = 2800;
    var dA = k(c.createDelay(2)), dB = k(c.createDelay(2));
    dA.delayTime.value = dt; dB.delayTime.value = dt;
    var fa = gain(0.5), fb = gain(0.5), pA = panner(-0.7), pB = panner(0.7);
    M.echoIn.connect(lp); lp.connect(dA);
    dA.connect(pA); pA.connect(M.fade); dA.connect(fa); fa.connect(dB);
    dB.connect(pB); pB.connect(M.fade); dB.connect(fb); fb.connect(dA);
    Object.keys(KANAELE).forEach(function (name) {
      var K = KANAELE[name], ein = gain(1), x = ein;
      if (K.flt) { var fl = k(c.createBiquadFilter()); fl.type = K.flt[0]; fl.frequency.value = K.flt[1]; fl.Q.value = K.flt[2] || 0.7; x.connect(fl); x = fl; }
      var pn = panner(K.pan || 0); x.connect(pn); pn.connect(K.duck ? M.duck : M.dry);
      if (K.hall && hallIn) { var hs = gain(K.hall); x.connect(hs); hs.connect(M.hallFade); }
      if (K.echo) { var es = gain(K.echo); x.connect(es); es.connect(M.echoIn); }
      M.kan[name] = ein;
    });
    return M;
  }

  /* ---------- Die Lieder ----------
   * Raster: Sechzehntel (takt = 16 im 4/4, 12 im 3/4). Melodien in Achteln ("-" hält, "." Pause).
   * Teile (teile): Akkorde (ak), Melodie (mel), optional Antwort-Melodie (antw, Frage-Antwort zur Hauptmelodie).
   * Form: "Teil:Art[/Takte][^Halbtöne]" – Art bestimmt die Besetzung:
   *   intro (ohne Melodie, Beat kommt nach der Hälfte), vers (zweite Melodie-Stimme), bau (Aufbau mit
   *   Trommelwirbel und Rauschen, kurze Stille am Ende), drop (alles + Hook + Antwort), drop2 (+ zweite Stimme),
   *   pause (Breakdown: Flächen und E-Piano, kaum Schlagzeug).
   * Bass-Muster: R Grundton, 5 Quinte, 3 Terz, 7 Septime, O Oktave, Kleinbuchstaben = leiser.
   * Akkord-Muster (pluckM): c kurzer Akkord, C langer Akkord. Arp-Muster: x laut, o leise.
   * Schlagzeug: x laut, o leise. Muster dürfen mehrere Takte lang sein.
   * In der zweiten Runde (zyklus 1) wechseln Klangfarben (klang.*b), Arpeggio/Antwort/zweite Stimme kommen dazu.
   */
  var STD_FORM = ["H:intro/4", "V:vers", "P:bau", "H:drop", "H:pause", "P:bau", "H:drop2"];
  var ARTEN = {
    intro: { pad: 0.7, pluck: 0.8, arp: 0.6, bass: 0.75, drums: "intro", halbKick: 1 },
    vers:  { pad: 0.4, pluck: 1, arpV: 0.6, bass: 1, mel: "lead2", drums: "vers", crash: 0.5 },
    bau:   { pad: 0.8, pluck: 0.9, arp: 0.8, bass: 1, mel: "lead2", drums: "bau", riser: 1, luecke: 1 },
    drop:  { pad: 0.6, pluck: 1, arp: 1, bass: 1, mel: "lead", antw: 1, doppel: 1, harmV: 1, drums: "drop", crash: 1 },
    drop2: { pad: 0.7, pluck: 1, arp: 1, bass: 1, mel: "lead", antw: 1, doppel: 1, harm: 1, arpHoch: 1, drums: "drop", drums2: "drop2", crash: 1 },
    pause: { pad: 1, keys: 1, arp: 0.45, bass: 0.6, mel: "lead2", antwV: 0.6, drums: "pause", runter: 1 }
  };
  var STD_DRUMS = {
    intro: { kick: "x...x...x...x...", hat: "..x...x...x...x.", shaker: "o.o.o.o.o.o.o.o." },
    vers:  { kick: "x...x...x...x...", clap: "....x.......x...", hat: "x.x.x.x.x.x.x.x." },
    drop:  { kick: "x...x...x...x...", clap: "....x.......x...", ohat: "..x...x...x...x.", hat: ".o.o.o.o.o.o.o.o" },
    pause: { shaker: "..o...o...o...o." }
  };
  var STD_FILLS = ["s.s.sSsS", "S.h.m.l.", "s.hhmmll"];
  var VOL_STD = { lead: 0.2, lead2: 0.17, antw: 0.13, harm: 0.07, doppel: 0.07, bass: 0.24, pluck: 0.085, arp: 0.08, pad: 0.03, keys: 0.07 };
  var OKT_STD = { lead: 0, lead2: 0, antw: 0, harm: 0, doppel: 0, pluck: 12, arp: 0, pad: 0, keys: 0 };

  var LIEDER = [
    {
      id: "lamboturbo", name: "Lambo-Turbo", emoji: "🏎️", info: "Vollgas-Beat mit Synthie-Melodie und Turbo-Sound",
      bpm: 128, takt: 16, trans: 2, motor: 1, pump: 0.55,
      klang: { lead: "saege", doppel: "chip", lead2: "chip", lead2b: "saege", antw: "chip", harm: "saege", pluck: "pluck", arp: "arp", bass: "rollbass", keys: "klavier" },
      okt: { lead: -12, doppel: 0, lead2b: -12, harm: -12 },
      vol: { doppel: 0.05, lead2: 0.15 },
      bassM: { muster: "R.R.R.R.R.R.R.O.", intro: "R...R...R...R...", drop: "RrOrRrOrRrOrRrOr" },
      pluckM: { muster: "..c...c...c...c." },
      arpM: { muster: "xoxoxoxoxoxoxoxo", art: "auf" },
      drums: {
        vers: { kick: "x...x...x...x...", clap: "....x.......x...", hat: "x.x.x.x.x.x.x.x.", shaker: "..o...o...o...o." },
        drop: { kick: "x...x...x...x...", clap: "....x.......x...", ohat: "..x...x...x...x.", hat: ".o.o.o.o.o.o.o.o", tamb: "....x.......x..." },
        drop2: { kick: "x...x...x...x...", clap: "....x.......x..o", ohat: "..x...x...x...x.", hat: ".o.o.o.o.o.o.o.o", tamb: "x.x.x.x.x.x.x.x." }
      },
      teile: {
        V: { ak: ["D", "A", "Bm", "G", "D", "A", "G", "A"],
             mel: "D5 . F#5 A5 . F#5 A5 . | E5 . C#5 . E5 . A5 . | F#5 . D5 . B4 . D5 . | G5 - - . . . . . | D5 . F#5 A5 . D6 . A5 | C#6 . A5 . E5 . C#6 . | B5 . G5 . D5 . G5 . | A5 - - - . . . ." },
        P: { ak: ["G", "A", "Bm", "A"],
             mel: "G5 . G5 . G5 . G5 G5 | A5 . A5 . A5 . A5 A5 | B5 . B5 . B5 . B5 B5 | C#6 . E6 . . . . ." },
        H: { ak: ["Bm", "G", "D", "A", "Bm", "G", "D", "A"],
             mel:  "F#5 . B5 . F#5 . B5 A5 | - . G5 . D6 . B5 . | A5 - - . . . . . | . . . . . . . . | F#5 . B5 . F#5 . B5 C#6 | D6 . . B5 . . G5 . | A5 . D6 . F#6 . E6 D6 | E6 - - - . . . .",
             antw: ". . . . . . . . | . . . . . . . . | . . . . F#6 . E6 D6 | C#6 . A5 . E5 . A5 . | . . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . C#6 . E6 ." }
      },
      form: ["H:intro/4", "V:vers", "P:bau", "H:drop", "H:pause", "P:bau", "H:drop2^1"]
    },
    {
      id: "sonnenstrand", name: "Sonnenstrand", emoji: "🏖️", info: "Tropical-Beat mit Steel-Drums und Strand-Pfeife",
      bpm: 110, takt: 16, swing16: 0.07,
      klang: { lead: "pfeife", doppel: "marimba", lead2: "marimba", lead2b: "steel", antw: "steel", harm: "pfeife", pluck: "pluck", arp: "marimba", bass: "tropbass", keys: "epiano" },
      okt: { doppel: -12, arp: 12 },
      vol: { lead: 0.17, doppel: 0.09, lead2: 0.2, arp: 0.07, antw: 0.15 },
      bassM: { muster: "R.....R...R.....", drop: "R..R..R...R..r..", intro: "R.......R......." },
      pluckM: { muster: "..c...c...c...c." },
      arpM: { muster: "x.o.x.o.x.o.x.o.", art: "pendel" },
      drums: {
        intro: { kick: "x.......x.......", shaker: "o.x.o.x.o.x.o.x.", bongoH: "..o...o...o.o.o." },
        vers: { kick: "x.......x.......", clap: "....o.......o...", shaker: "o.x.o.x.o.x.o.x.", clave: "......x.....x...................", bongoH: "..o...o...o.o.o." },
        drop: { kick: "x...x...x...x...", clap: "....x.......x...", shaker: "o.x.o.x.o.x.o.x.", ohat: "..o...o...o...o.", bongoH: "......x...x.x...", bongoT: "x.......x......." },
        pause: { shaker: "..o...o...o...o.", clave: "......o.....o..." }
      },
      teile: {
        V: { ak: ["Am", "F", "C", "G", "Am", "F", "C", "G"],
             mel: "C5 . E5 . A5 . G5 A5 | - . . . F5 . E5 C5 | - . . . E5 . G5 . | D5 - - . . . . . | C5 . E5 . A5 . B5 C6 | - . A5 . F5 . A5 . | G5 . E5 . C5 . E5 . | D5 - - - . . . ." },
        P: { ak: ["F", "G", "Am", "G"],
             mel: "A4 C5 F5 . A4 C5 F5 . | B4 D5 G5 . B4 D5 G5 . | C5 E5 A5 . C5 E5 A5 . | B5 . D6 . . . . ." },
        H: { ak: ["F", "G", "Em", "Am", "F", "G", "C", "C"],
             mel:  "A5 . C6 . A5 C6 . D6 | - . B5 . G5 . . . | . . . . . . . . | . . . . E5 G5 A5 C6 | - . A5 . C6 . A5 D6 | - . D6 . B5 . G5 . | C6 - - . . . . . | . . . . . . . .",
             antw: ". . . . . . . . | . . . . . . . . | B5 . G5 . E5 G5 . B5 | - . A5 . . . . . | . . . . . . . . | . . . . . . . . | . . . G5 . A5 . C6 | - . E6 . D6 . C6 ." }
      },
      form: STD_FORM
    },
    {
      id: "riesenrad", name: "Riesenrad-Party", emoji: "🎡", info: "Hüpf-Pop mit Klatschen und Glitzer-Glocken",
      bpm: 122, takt: 16, swing16: 0.04,
      klang: { lead: "chip", doppel: "glocke", lead2: "marimba", lead2b: "chip", antw: "glocke", harm: "chip", pluck: "zupf", arp: "arp", bass: "tropbass", keys: "klavier" },
      okt: { pluck: 0, doppel: 12 },
      vol: { pluck: 0.11, doppel: 0.04, antw: 0.1, lead2: 0.2 },
      bassM: { muster: "R...R.5.R...R.5.", drop: "R..RR.5.R..RO.5.", intro: "R.......R......." },
      pluckM: { muster: "c..c..c.c..c..c.", pause: "C..............." },
      arpM: { muster: "x.x.x.x.x.x.x.x.", art: "zick" },
      drums: {
        drop: { kick: "x...x...x...x...", clap: "....x..o....x...", ohat: "..x...x...x...x.", tamb: "x.x.x.x.x.x.x.x." },
        drop2: { kick: "x...x...x...x...", clap: "....x..o....x.o.", ohat: "..x...x...x...x.", tamb: "x.x.x.x.x.x.x.x.", hat: ".o.o.o.o.o.o.o.o" },
        pause: { clap: "....o.......o...", shaker: "..o...o...o...o." }
      },
      fills: ["c.c.cccc", "S.h.m.l.", "s.s.sSsS"],
      teile: {
        V: { ak: ["Em", "C", "G", "D", "Em", "C", "G", "D"],
             mel: "B4 . E5 . G5 . E5 . | G5 . E5 . C5 . . . | D5 . G5 . B5 . A5 G5 | A5 - - . . . . . | B4 . E5 . G5 . B5 . | C6 . B5 . G5 . E5 . | D5 . G5 . B5 . D6 . | C6 - B5 - A5 - - -" },
        P: { ak: ["C", "D", "Em", "D"],
             mel: "E5 . E5 . G5 . G5 . | F#5 . F#5 . A5 . A5 . | G5 . G5 . B5 . B5 . | A5 . D6 . . . . ." },
        H: { ak: ["G", "D", "Em", "C", "G", "D", "C", "D"],
             mel:  "D5 . G5 . G5 A5 B5 . | A5 . F#5 . D5 . . . | E5 . G5 . B5 . A5 G5 | - . E5 . G5 . . . | D5 . G5 . G5 A5 B5 D6 | - . C6 . B5 . A5 . | G5 . E5 . G5 . C6 . | A5 - - - F#5 . . .",
             antw: ". . . . . . . . | . . . . . D6 E6 F#6 | . . . . . . . . | . . . . . G6 E6 C6 | . . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . . D6 F#6 A6" }
      },
      form: STD_FORM
    },
    {
      id: "turmparty", name: "Turm-Party", emoji: "🎉", info: "Party-Beat mit Fanfaren und Glocken",
      bpm: 126, takt: 16,
      klang: { lead: "glocke", doppel: "saege", lead2: "steel", lead2b: "glocke", antw: "blech", harm: "blech", pluck: "klavier", arp: "arp", bass: "tropbass", keys: "klavier" },
      okt: { doppel: -12, pluck: 0, harm: -12 },
      vol: { lead: 0.22, doppel: 0.08, pluck: 0.1, antw: 0.16 },
      bassM: { muster: "R...R...R...R...", intro: "..o...o...o...o.", drop: "..O...O...O...O." },
      pluckM: { muster: "..c...c...c...c.", drop: "c..c..c.c..c..c." },
      arpM: { muster: "x.x.x.x.x.x.x.x.", art: "auf" },
      drums: {
        drop: { kick: "x...x...x...x...", clap: "....x.......x...", ohat: "..x...x...x...x.", hat: ".o.o.o.o.o.o.o.o", tamb: "....x.......x..." },
        drop2: { kick: "x...x...x...x...", clap: "....x.......x...", ohat: "..x...x...x...x.", hat: "oooooooooooooooo", tamb: "x.x.x.x.x.x.x.x." }
      },
      teile: {
        V: { ak: ["G", "A", "F#m", "Bm"],
             mel: "B5 - A5 - G5 . F#5 . | A5 - G5 - F#5 . E5 . | F#5 - E5 - C#5 . A4 . | D5 . F#5 . B5 - . ." },
        P: { ak: ["Em", "G", "Asus4", "A"], lead: "blech",
             mel: "E5 . G5 . B5 . . . | D6 . B5 . G5 . . . | A5 A5 A5 . A5 A5 A5 . | C#6 - - - E6 - - -" },
        H: { ak: ["D", "A", "Bm", "G", "D", "A", "G", "A"],
             mel:  "F#5 . A5 . D6 . A5 . | E5 . A5 . C#6 . A5 . | D5 . F#5 . B5 . A5 F#5 | G5 . B5 . D6 - - . | F#5 . A5 . D6 . E6 F#6 | E6 . C#6 . A5 . C#6 . | D6 . B5 . G5 . B5 . | A5 - - - C#6 - E6 -",
             antw: ". . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . . D5 E5 F#5 | . . . . . . . . | . . . . . . . . | . . . . . . . . | E5 - - - A5 - C#6 -" }
      },
      form: ["H:intro/4", "V:vers/8", "P:bau", "H:drop", "H:pause", "P:bau", "H:drop2"]
    },
    {
      id: "baupower", name: "Bau-Power", emoji: "🏗️", info: "Funky Baustellen-Groove zum Mitwippen",
      bpm: 116, takt: 16, swing16: 0.12, pump: 0.35,
      klang: { lead: "blech", doppel: "pfeife", lead2: "pfeife", lead2b: "blech", antw: "orgel", harm: "pfeife", pluck: "clav", bass: "funkbass", keys: "epiano" },
      okt: { lead: -12, doppel: 0, lead2b: -12, pluck: 0 },
      vol: { lead: 0.22, doppel: 0.05, antw: 0.12, pluck: 0.07, bass: 0.26 },
      bassM: { muster: "R..r..O.R..5.o.R", drop: "R.R...O.R..r.5.O", intro: "R.......R..r...." },
      pluckM: { muster: "..c..c....c..c.c" },
      drums: {
        intro: { kick: "x.....x...x.....", hat: "x.o.x.o.x.o.x.oo" },
        vers: { kick: "x.....x...x.....", snare: "....x.......x...", hat: "x.o.x.o.x.o.x.oo" },
        drop: { kick: "x.....x...x.....", snare: "....x..o.o..x..o", clap: "....x.......x...", hat: "x.o.x.o.x.o.x.oo", tamb: "..x...x...x...x.", kuh: "x...........x..." },
        pause: { hat: "..o...o...o...o." }
      },
      teile: {
        V: { ak: ["F", "Bb", "Gm7", "C7"],
             mel: "F5 . A5 C6 . A5 F5 . | D5 . F5 . G5 . F5 D5 | G5 . Bb5 . A5 G5 F5 . | E5 . G5 . C6 - . ." },
        P: { ak: ["Bb", "C", "Bb", "C"], lead: "blech",
             mel: "D5 F5 . D5 F5 . G5 . | E5 G5 . E5 G5 . A5 . | D5 F5 . D5 F5 . Bb5 . | C6 . E6 . . . . ." },
        H: { ak: ["Dm7", "Gm7", "Bb", "C", "Dm7", "Gm7", "Bb", "C"],
             mel:  "A5 A5 . G5 F5 . D5 . | Bb5 Bb5 . A5 G5 . F5 . | D6 . C6 . Bb5 . A5 G5 | A5 - G5 - E5 . C5 . | A5 A5 . G5 F5 . D5 . | Bb5 Bb5 . A5 G5 . F5 . | D6 . F6 . D6 . C6 Bb5 | C6 - - - . . . .",
             antw: ". . . . . . . F5 | . . . . . . . D5 | . . . . . . . . | . . . . . . . . | . . . . . . . F5 | . . . . . . . D5 | . . . . . . . . | . . . . E5 G5 Bb5 C6" }
      },
      form: ["H:intro/4", "V:vers/8", "P:bau", "H:drop", "H:pause", "P:bau", "H:drop2"]
    },
    {
      id: "monsterjagd", name: "Monster-Jagd", emoji: "👾", info: "Auf Zehenspitzen hinter dem Sandmonster her",
      bpm: 122, takt: 16, swing16: 0.1, boing: 1, pump: 0.3,
      klang: { lead: "quak", doppel: "zupf", lead2: "zupf", lead2b: "glocke", antw: "glocke", harm: "zupf", pluck: "orgel", arp: "zupf", bass: "zupfbass", keys: "epiano" },
      okt: { pluck: 0, arp: 12 },
      vol: { lead: 0.22, lead2: 0.22, doppel: 0.08, pluck: 0.05, arp: 0.08, antw: 0.1, bass: 0.36 },
      bassM: { muster: "R...5...R...5.r.", drop: "R...3...5...O...", pause: "R.......R......." },
      pluckM: { muster: "....c.......c..." },
      arpM: { muster: "x.o.x.o.x.o.x.o.", art: "pendel" },
      drums: {
        intro: { bongoT: "x...x...x...x...", block: "..o...o...o...o." },
        vers: { kick: "x.......x.......", snare: "....o.......o...", bongoT: "x...x...x...x...", bongoH: "..xx..x...xx..x." },
        drop: { kick: "x...x...x...x...", clap: "....x.......x...", bongoH: "..xx..x...xx..x.", tamb: "x.x.x.x.x.x.x.x." },
        pause: { block: "..o...o...o...o.", bongoT: "x.......x......." }
      },
      fills: ["S.h.m.l.", "h.hhm.l.", "s.s.sSsS"],
      teile: {
        V: { ak: ["Am", "F", "G", "E7"],
             mel: "A4 . C5 . E5 . A5 . | F5 . E5 . C5 . A4 . | B4 . D5 . G5 . F5 E5 | G#4 . B4 . E5 - . ." },
        P: { ak: ["Dm", "Am", "Dm", "E7"],
             mel: "D4 . F4 . A4 . . . | C5 . A4 . E4 . . . | D4 . F4 . A4 . D5 . | E5 . D5 . B4 . . ." },
        H: { ak: ["C", "G", "Am", "E7", "C", "G", "Am", "E7"],
             mel:  "C5 C5 E5 . G5 . E5 . | D5 D5 G5 . B5 . G5 . | C6 . B5 A5 E5 . C5 . | B4 . D5 . G#5 - . . | C5 C5 E5 . G5 . C6 . | B5 . G5 . D5 . G5 . | A5 . E5 . C5 . E5 . | G#5 . B5 . E6 - . .",
             antw: ". . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . . . E6 B5 | . . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . . . E6 G#6" }
      },
      form: ["H:intro/4", "V:vers/8", "P:bau", "H:drop", "V:pause/4", "P:bau", "H:drop2"]
    },
    {
      id: "karussell", name: "Karussell", emoji: "🎠", info: "Jahrmarkt-Walzer mit Spieluhr und Akkordeon",
      bpm: 156, takt: 12, pump: 0.25,
      klang: { lead: "akkordeon", doppel: "glocke", lead2: "glocke", lead2b: "akkordeon", antw: "glocke", harm: "akkordeon", pluck: "orgel", bass: "zupfbass", keys: "epiano" },
      okt: { pluck: 0, doppel: 12 },
      vol: { lead: 0.22, lead2: 0.17, doppel: 0.04, antw: 0.1, pluck: 0.06, harm: 0.08, bass: 0.42 },
      bassM: { muster: "R...........5...........", bau: "R...R...R...", pause: "R..........." },
      pluckM: { muster: "....c...c..." },
      drums: {
        intro: { block: "....o...o...", tri: "x" + Array(48).join(".") },
        vers: { kick: "x...........", block: "....o...o...", tri: "x" + Array(48).join(".") },
        drop: { kick: "x...........", clap: "....x...x...", tamb: "..x...x...x.", tri: "x" + Array(24).join(".") },
        pause: { tri: "x" + Array(24).join("."), block: "....o...o..." }
      },
      fills: ["s.s.sS", "S.h.ml", "c.c.cc"],
      teile: {
        A: { ak: ["F", "F", "C7", "C7", "C7", "C7", "F", "F"],
             mel: "A5 - - - C6 - | A5 - - - F5 - | G5 - - - Bb5 - | G5 - - - E5 - | C5 - E5 - G5 - | Bb5 - A5 - G5 - | A5 - - - - - | F5 - - - . ." },
        P: { ak: ["Gm", "Gm", "C7", "C7"],
             mel: "G5 - - - G5 - | Bb5 - - - Bb5 - | C6 - - - C6 - | E6 - G6 - . ." },
        B: { ak: ["Bb", "Bb", "F", "F", "C7", "C7", "F", "F"],
             mel:  "D6 - - - Bb5 - | F5 - - - D5 - | C6 - - - A5 - | F5 - - - C5 - | E5 - G5 - Bb5 - | C6 - Bb5 - G5 - | A5 - - - C6 - | F5 - - - - -",
             antw: ". . F6 . . . | . . D6 . . . | . . F6 . . . | . . A5 . . . | . . . . . . | . . . . . . | . . C6 . . . | . . A5 C6 F6 ." }
      },
      form: ["B:intro/4", "A:vers/16", "P:bau", "B:drop/16", "A:pause", "P:bau", "B:drop2/16"]
    },
    {
      id: "abendgold", name: "Abendgold", emoji: "🌅", info: "Ganz ruhig – E-Piano, Flöte und Sonnenuntergang",
      bpm: 80, takt: 16, swing8: 0.1, ruhig: 1, pump: 0.12,
      klang: { lead: "floete", lead2: "floete", lead2b: "epiano", harm: "floete", pluck: "epiano", arp: "harfe", bass: "subbass", keys: "epiano", pad: "triangle" },
      okt: { pluck: 0, arp: 0 },
      vol: { lead: 0.1, lead2: 0.095, harm: 0.045, pluck: 0.04, arp: 0.05, pad: 0.03, bass: 0.2 },
      arten: { vers: { arp: 0.8, pad: 0.6 }, intro: { mel: null, arp: 0.8 } },
      bassM: { muster: "R.......5.......", pause: "R..............." },
      pluckM: { muster: "C..............." },
      arpM: { muster: "..x.x.x...x.x.x.", art: "auf" },
      drums: {
        intro: { shaker: "..o...o...o...o." },
        vers: { kick: "x.......o.......", rim: "....o.......o...", shaker: "..o...o...o...o." },
        drop: { kick: "x.......o.......", rim: "....o.......o...", shaker: "..o...o...o...o.", block: "............o..." },
        pause: { shaker: "..o...o...o...o." }
      },
      fills: ["......o.", "....o.o."],
      teile: {
        A: { ak: ["Dmaj7", "Bm7", "Gmaj7", "A"], mel: "F#5 - - E5 D5 - A4 - | B4 - - C#5 D5 - F#5 - | G5 - - F#5 E5 - D5 - | E5 - - - - - . ." },
        B: { ak: ["Em7", "A7", "F#m7", "Bm7"], mel: "G5 - F#5 E5 B4 - - - | C#5 - E5 - A5 - - - | A5 - F#5 - E5 - C#5 - | D5 - - - F#5 - - -" },
        C: { ak: ["Gmaj7", "A", "F#m7", "Bm7", "Em7", "A", "Dmaj7", "Asus4"], mel: "B5 - A5 - F#5 - D5 - | C#5 - E5 - A5 - - - | F#5 - - E5 C#5 - A4 - | D5 - - - - - . . | E5 - G5 - B5 - - A5 | A5 - - - E5 - C#5 - | D5 - F#5 - A5 - - - | A5 - - - - - . ." }
      },
      form: ["A:intro/4", "A:vers", "B:vers", "C:drop", "A:pause", "B:vers", "C:drop2"]
    }
  ];
  // alte/abweichende Namen -> Lied (gespeicherte Auswahl bleibt gültig)
  var ALIAS = { lambo: "lamboturbo", turbo: "lamboturbo", riesenradparty: "riesenrad" };

  function mische(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; if (b) for (k in b) o[k] = b[k]; return o; }

  // Lieder vorbereiten: Melodien/Akkorde parsen, Abschnitte und Startpositionen berechnen
  LIEDER.forEach(function (L) {
    L.achtel = L.takt / 2;
    L.vorTakte = L.vorTakte || 1;
    L.vol = mische(VOL_STD, L.vol);
    L.okt = mische(OKT_STD, L.okt);
    L.A = {};
    Object.keys(ARTEN).forEach(function (a) { L.A[a] = mische(ARTEN[a], L.arten && L.arten[a]); });
    L.fillListe = L.fills || STD_FILLS;
    Object.keys(L.teile).forEach(function (k) {
      var T = L.teile[k];
      T.akk = T.ak.map(parseAkkord);
      T.noten = parseMelodie(T.mel);
      if (T.noten.length !== T.ak.length * L.achtel) {
        try { console.warn("LeonCity-Musik: Melodie-Länge passt nicht", L.id, k, T.noten.length); } catch (e) {}
      }
      if (T.antw) {
        T.antwN = parseMelodie(T.antw);
        if (T.antwN.length !== T.ak.length * L.achtel) {
          try { console.warn("LeonCity-Musik: Melodie-Länge passt nicht", L.id, k + "/antw", T.antwN.length); } catch (e) {}
        }
      }
    });
    L.sek = L.form.map(function (tok) {
      var m = /^(\w+):(\w+)(?:\/(\d+))?(?:\^(-?\d+))?$/.exec(tok);
      var T = m && L.teile[m[1]];
      if (!T || !L.A[m[2]]) { try { console.warn("LeonCity-Musik: Abschnitt unbekannt", L.id, tok); } catch (e) {} T = T || L.teile[Object.keys(L.teile)[0]]; }
      var takte = m && m[3] ? parseInt(m[3], 10) : T.ak.length;
      return { teil: m ? m[1] : "?", T: T, art: m && L.A[m[2]] ? m[2] : "vers", takte: takte, trans: m && m[4] ? parseInt(m[4], 10) : 0, schritte: takte * L.takt };
    });
    var pos = 0;
    L.start = [];
    L.sek.forEach(function (S) { L.start.push(pos); pos += S.schritte; });
    L.zyklus = pos;
  });
  function liedNachId(id) {
    for (var i = 0; i < LIEDER.length; i++) if (LIEDER[i].id === id) return i;
    if (id && ALIAS[id]) return liedNachId(ALIAS[id]);
    return -1;
  }

  /* ---------- Planung eines Sechzehntel-Schritts ---------- */
  var protokoll = null; // für Tests: gespielte Noten mitschreiben
  var solo = null;      // für Tests: nur diese Rollen spielen

  function rolleAn(r) { return !solo || solo.indexOf(r) >= 0; }
  function instrFuer(L, T, rolle, v1) {
    if (rolle === "lead2" && T.lead) return T.lead;
    if (v1 && L.klang[rolle + "b"]) return L.klang[rolle + "b"];
    return L.klang[rolle];
  }
  function oktFuer(L, rolle, v1) {
    if (v1 && L.klang[rolle + "b"] && L.okt[rolle + "b"] != null) return L.okt[rolle + "b"];
    return L.okt[rolle] || 0;
  }
  function spielNote(rolle, instr, c, M, t, midi, vol, dauer) {
    if (protokoll) protokoll.push({ t: +t.toFixed(3), i: instr, m: midi, r: rolle });
    if (!INSTR[instr]) return;
    var gl = null;
    if (GLEIT[instr]) {
      var lz = M.letzt[rolle];
      if (lz && Math.abs(lz.ende - t) < 0.03 && lz.m !== midi && Math.abs(lz.m - midi) <= 7) gl = mtof(lz.m);
      M.letzt[rolle] = { m: midi, ende: t + dauer };
    }
    INSTR[instr](c, M.kan[KANAL_VON[rolle] || rolle], t, mtof(midi), vol, dauer, gl);
  }
  function spielDrum(name, c, M, t, v) {
    if (!DRUM[name] || !rolleAn("drums")) return;
    if (protokoll) protokoll.push({ t: +t.toFixed(3), i: name, m: 0, r: "drums" });
    DRUM[name](c, M, t, v);
  }
  function spielPad(c, M, t, toene, vol, dauer, welle, a) {
    if (protokoll) protokoll.push({ t: +t.toFixed(3), i: "pad", m: toene[0], r: "pad" });
    for (var i = 0; i < toene.length; i++) {
      var f = mtof(toene[i]);
      stimme(c, M.kan.padL, t, f, { wellen: [[welle, 1, -9]], vol: vol, a: a, h: dauer, r: 0.5 });
      stimme(c, M.kan.padR, t, f, { wellen: [[welle, 1, 9]], vol: vol, a: a, h: dauer, r: 0.5 });
    }
  }
  function musterZeichen(m, s) { return m ? m.charAt(s % m.length) : "."; }
  function sechzehntel(L) { return 60 / L.bpm / 4; }
  function swingVersatz(L, s) {
    var b = ((s % L.takt) + L.takt) % L.takt, v = 0;
    if (L.swing8 && b % 4 === 2) v += L.swing8 * sechzehntel(L) * 2;
    if (L.swing16 && b % 2 === 1) v += L.swing16 * sechzehntel(L);
    return v;
  }
  // kleine, immer gleiche „Zufalls“-Schwankung für lebendige Lautstärken
  function hum(n) { var x = Math.sin(n * 12.9898) * 43758.5453; return 0.9 + (x - Math.floor(x)) * 0.2; }

  // Wo im Lied sind wir? schritt < 0 = Anlauf (1 Takt vor dem ersten Abschnitt)
  function position(L, schritt) {
    if (schritt < 0) {
      var S0 = L.sek[0];
      return { intro: true, sek: S0, teil: S0.T, name: S0.teil, formIdx: -1, zyklus: 0, s: schritt + L.vorTakte * L.takt, takt: 0,
        letzterTakt: false, teilAnfang: false, naechste: S0 };
    }
    var zyklus = Math.floor(schritt / L.zyklus), im = schritt % L.zyklus, fi = 0;
    while (fi + 1 < L.start.length && L.start[fi + 1] <= im) fi++;
    var S = L.sek[fi], s = im - L.start[fi];
    var takt = Math.floor(s / L.takt);
    return { intro: false, sek: S, teil: S.T, name: S.teil, formIdx: fi, zyklus: zyklus, s: s, takt: takt,
      letzterTakt: takt === S.takte - 1, teilAnfang: s === 0, naechste: L.sek[(fi + 1) % L.sek.length] };
  }

  function bassTon(ak, z) {
    switch (z.toUpperCase()) {
      case "R": return ak.bass;
      case "5": return ak.bass + 7;
      case "3": return ak.bass + ak.iv[1];
      case "7": return ak.bass + (ak.iv[3] || 10);
      case "O": return ak.bass + 12;
      default: return null;
    }
  }

  var FILL_DRUM = { s: "snare", S: "snare", h: "tomH", m: "tomM", l: "tomL", k: "kick", c: "clap", o: "tomM" };

  function planeSchritt(c, M, L, schritt, t, istNacht) {
    var P = position(L, schritt), S = P.sek, T = S.T, art = S.art, A = L.A[art];
    var takt = L.takt, b = P.s % takt, kb = P.takt % T.ak.length, ak = T.akk[kb];
    var tr = (S.trans || 0) + (L.trans || 0);
    var sd = sechzehntel(L), v1 = P.zyklus % 2 === 1;
    var nf = istNacht ? 0.7 : 1, V = L.vol, ruhig = !!L.ruhig;
    M.pumpT = M.pump * (istNacht ? 0.6 : 1);

    // ---------- Anlauf (ein Takt vor dem Lied): Fläche, Rauschen, Hi-Hats werden lauter
    if (P.intro) {
      if (b === 0) {
        if (rolleAn("pad")) spielPad(c, M, t, ak.tone.map(function (x) { return x + tr + L.okt.pad; }), V.pad * 0.6 * nf, takt * sd, L.klang.pad || "sawtooth", 0.4);
        if (!ruhig && rolleAn("fx")) riser(c, M, t, takt * sd, 0.03 * nf);
      }
      var anst = (b + 4) / (takt + 4) * (istNacht ? 0.55 : 1);
      if (ruhig) { if (b % 4 === 2) spielDrum("shaker", c, M, t, DRUM_VOL.shaker * 0.5 * anst); }
      else {
        if (b % 2 === 0) spielDrum("hat", c, M, t, DRUM_VOL.hat * anst);
        if (b >= takt - 4) spielDrum("snare", c, M, t, DRUM_VOL.snare * 0.5 * anst);
      }
      return;
    }

    // ---------- Übergangs-Effekte am Abschnittsanfang
    if (P.s === 0 && !ruhig && rolleAn("fx")) {
      if (A.riser) riser(c, M, t, S.takte * takt * sd - 4 * sd, 0.05 * nf);
      if (A.crash) DRUM.crash(c, M, t, DRUM_VOL.crash * A.crash * nf);
      if (A.runter) runter(c, M, t, takt * sd * 2, 0.04 * nf);
      if (L.boing && (art === "drop" || art === "drop2")) boing(c, M, t + 0.02, 0.09 * nf);
    }
    if (L.motor && art === "bau" && P.letzterTakt && b === takt - 4 && rolleAn("fx")) motor(c, M, t, sd * 4, 0.12 * nf);
    // kurze Stille vor dem Drop (nur Rauschen/Motor klingen)
    if (A.luecke && P.letzterTakt && b >= takt - 4 && !ruhig) return;

    // ---------- Melodie und Antwort (auf Achteln)
    if (b % 2 === 0) {
      var ai = kb * L.achtel + b / 2;
      if (A.mel) {
        var n = T.noten[ai];
        if (n) {
          var rolle = A.mel, ins = instrFuer(L, T, rolle, v1);
          var dauer = n.l * sd * 2, mv = V[rolle] * nf * hum(schritt);
          var m = n.m + tr + oktFuer(L, rolle, v1);
          if (rolleAn(rolle)) spielNote(rolle, ins, c, M, t, m, mv, dauer);
          if (rolle === "lead" && A.doppel && L.klang.doppel && !istNacht && rolleAn("doppel")) {
            spielNote("doppel", L.klang.doppel, c, M, t + 0.004, n.m + tr + L.okt.doppel, V.doppel * nf, dauer);
          }
          if ((A.harm || (v1 && A.harmV)) && !istNacht && rolleAn("harm")) {
            // zweite Stimme: Akkordton eine Terz bis Sexte unter der Melodie
            var h = null, mh = n.m + tr + (L.okt.harm || 0);
            for (var o = -12; o <= 36; o += 12) ak.tone.forEach(function (x) { var y = x + tr + o; if (y <= mh - 3 && y >= mh - 9) h = y; });
            if (h != null) spielNote("harm", L.klang.harm || ins, c, M, t + 0.008, h, V.harm * nf, dauer);
          }
        }
      }
      var antwF = A.antw || (v1 ? A.antwV : 0);
      if (antwF && T.antwN && rolleAn("antw")) {
        var na = T.antwN[ai];
        if (na) spielNote("antw", instrFuer(L, T, "antw", v1), c, M, t, na.m + tr + (L.okt.antw || 0), V.antw * antwF * nf * hum(schritt + 5), na.l * sd * 2);
      }
    }

    // ---------- Bass
    if (A.bass && rolleAn("bass")) {
      var bM = L.bassM || {};
      var bm = bM[art] || (art === "bau" ? "R.R.R.R.R.R.R.R." : art === "pause" ? "R..............." : art === "drop2" ? (bM.drop || bM.muster) : bM.muster);
      var bz = musterZeichen(bm, P.s);
      if (bz !== ".") {
        var bt = bassTon(ak, bz);
        if (bt != null && !(istNacht && bz === "O")) {
          var bl = 1; while (bl < takt && musterZeichen(bm, P.s + bl) === ".") bl++;
          var bv = V.bass * A.bass * (bz === bz.toLowerCase() && bz !== "3" && bz !== "5" && bz !== "7" ? 0.7 : 1) * (istNacht ? 0.8 : 1);
          spielNote("bass", L.klang.bass, c, M, t, bt + tr, bv, Math.min(art === "pause" ? 2.5 : 0.6, bl * sd));
        }
      }
    }

    // ---------- Akkorde (Pluck / Klavier / Ukulele)
    if (A.pluck && L.pluckM && rolleAn("pluck")) {
      var pm = L.pluckM[art] || (art === "drop2" && L.pluckM.drop) || L.pluckM.muster, pz = musterZeichen(pm, P.s);
      if (pz !== ".") {
        var pins = L.klang.pluck, pv = V.pluck * A.pluck * nf * hum(schritt + 11);
        var lang = pz === "C" ? takt * sd : sd * 1.6, strum = pins === "zupf" ? 0.012 : 0.004;
        for (var i = 0; i < ak.tone.length; i++) spielNote("pluck", pins, c, M, t + i * strum, ak.tone[i] + tr + L.okt.pluck, pv, lang);
      }
    }

    // ---------- Arpeggio
    var arF = A.arp || (v1 ? A.arpV : 0);
    if (arF && L.arpM && L.klang.arp && rolleAn("arp")) {
      var az = musterZeichen(L.arpM.muster, b);
      if (az !== ".") {
        var basis = ak.tone.map(function (x) { return x + tr + 12 + L.okt.arp + (A.arpHoch ? 12 : 0); });
        basis.push(basis[0] + 12);
        var nseq = basis.length, idx;
        if (L.arpM.art === "pendel") { var per = 2 * nseq - 2, kk = b % per; idx = kk < nseq ? kk : per - kk; }
        else if (L.arpM.art === "zick") idx = [0, 2, 1, 3, 2, 4, 1, 3][b % 8] % nseq;
        else idx = b % nseq;
        var am = basis[idx]; while (am > 93) am -= 12;
        spielNote("arp", L.klang.arp, c, M, t, am, V.arp * arF * nf * (az === "x" ? 1 : 0.6) * hum(schritt + 13), sd * 1.5);
      }
    }

    // ---------- Fläche (Pad): ein Ton pro Akkordwechsel, über gleiche Akkorde hinweg gehalten
    if (A.pad && b === 0 && rolleAn("pad")) {
      if (P.takt === 0 || T.ak[(P.takt - 1) % T.ak.length] !== T.ak[kb]) {
        var lauf = 1; while (P.takt + lauf < S.takte && T.ak[(P.takt + lauf) % T.ak.length] === T.ak[kb]) lauf++;
        var pDauer = lauf * takt * sd - (A.luecke && P.takt + lauf >= S.takte ? 4 * sd : 0);
        spielPad(c, M, t, ak.tone.map(function (x) { return x + tr + L.okt.pad; }), V.pad * A.pad * nf, pDauer, L.klang.pad || "sawtooth",
          art === "pause" || art === "intro" ? 0.5 : 0.12);
      }
    }

    // ---------- E-Piano im Breakdown
    if (A.keys && L.klang.keys && rolleAn("keys")) {
      var kz = musterZeichen(L.keysM || "C.........c.....", b);
      if (kz !== ".") {
        for (var j = 0; j < ak.tone.length; j++) {
          spielNote("keys", L.klang.keys, c, M, t + j * 0.012, ak.tone[j] + tr + L.okt.keys, V.keys * A.keys * nf * (kz === "C" ? 1 : 0.7), kz === "C" ? takt * sd * 0.6 : sd * 4);
        }
      }
    }

    // ---------- Schlagzeug
    var dF = istNacht ? 0.55 : 1;
    if (art === "bau" && !ruhig) {
      // Aufbau: Bassdrum auf den Vierteln, Trommelwirbel wird dichter und lauter
      var frac = (P.takt * takt + b) / (S.takte * takt), rel = P.takt / S.takte;
      if (!P.letzterTakt && b % 4 === 0) spielDrum("kick", c, M, t, DRUM_VOL.kick * 0.85 * dF);
      var dicht = rel < 0.25 ? 4 : rel < 0.5 ? 2 : 1;
      if (b % dicht === 0) spielDrum("snare", c, M, t, DRUM_VOL.snare * (0.3 + 0.7 * frac) * dF);
      if (b % 4 === 2) spielDrum("ohat", c, M, t, DRUM_VOL.ohat * 0.8 * dF);
      return;
    }
    var drName = (A.drums2 && L.drums && L.drums[A.drums2]) ? A.drums2 : A.drums;
    var dr = (L.drums && L.drums[drName]) || (L.drums && L.drums[A.drums]) || STD_DRUMS[A.drums] || {};
    // Fill am Abschnittsende (und in der zweiten Runde ein kleiner in der Mitte)
    var halb = takt / 2, fillAb = -1;
    if (P.letzterTakt && P.naechste.art !== "bau" && art !== "pause" && art !== "intro") fillAb = halb;
    else if (v1 && (art === "drop" || art === "drop2") && P.takt === 3 && S.takte > 4) fillAb = takt - 4;
    var fill = fillAb >= 0 && b >= fillAb;
    if (fill) {
      var fm = L.fillListe[(P.formIdx + P.zyklus) % L.fillListe.length], fz = fm.charAt((b - fillAb) % fm.length);
      if (fz !== "." && FILL_DRUM[fz]) {
        var fn = FILL_DRUM[fz], fv = DRUM_VOL[fn] * (fz === "S" || fz === "k" ? 1 : 0.7) * (ruhig ? 0.5 : 1);
        spielDrum(fn, c, M, t, fv * dF * hum(schritt + 7));
      }
    }
    var halbweg = A.halbKick && P.takt < S.takte / 2;
    Object.keys(dr).forEach(function (k) {
      if (fill && !(k === "hat" || k === "shaker" || k === "ohat" || k === "tamb" || k === "tri")) return;
      if (halbweg && (k === "kick" || k === "clap" || k === "snare")) return;
      var z = musterZeichen(dr[k], P.s);
      if (z === ".") return;
      spielDrum(k, c, M, t, DRUM_VOL[k] * (z === "x" ? 1 : 0.55) * dF * hum(schritt + 3));
    });
  }
  /* ---------- Spieler (ein Lied mit eigener Lautstärke zum Überblenden) ---------- */
  var spieler = [];          // laufende Lieder (beim Überblenden zwei)
  var modus = "mix";         // "song" | "mix" | "aus" – ohne gespeicherte Wahl startet der Mix (abwechslungsreicher)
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
    var M = neuerMixer(ctx, musikBus, hallIn, L);
    [M.fade.gain, M.hallFade.gain].forEach(function (gp) {
      gp.setValueAtTime(0.0001, ctx.currentTime);
      gp.setValueAtTime(0.0001, t0);
      gp.linearRampToValueAtTime(1, t0 + Math.max(0.05, einblenden));
    });
    var p = { idx: idx, L: L, M: M, gain: M.fade, schritt: -L.vorTakte * L.takt, zeit: t0, start: t0, ende: null };
    spieler.push(p);
    aktIdx = idx;
    pauseBis = null;
    return p;
  }
  function ausblenden(p, t, dauer) {
    if (p.ende != null) return;
    p.ende = t + dauer;
    [p.M.fade.gain, p.M.hallFade.gain].forEach(function (gp) {
      try {
        gp.cancelScheduledValues(t);
        gp.setValueAtTime(Math.max(0.0001, gp.value), t);
        gp.linearRampToValueAtTime(0.0001, t + dauer);
      } catch (e) {}
    });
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
          if (!stumm) planeSchritt(ctx, p.M, L, p.schritt, p.zeit + swingVersatz(L, p.schritt), nacht);
          p.zeit += sechzehntel(L);
          p.schritt++;
        }
      }
      // fertig ausgeblendete Spieler aufräumen
      for (var k = spieler.length - 1; k >= 0; k--) {
        var q = spieler[k];
        if (q.ende != null && jetzt > q.ende + 1.5) { weg(q.M.alle); spieler.splice(k, 1); }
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
    // Begrenzer nur für die Musik: hält die vollen Arrangements sauber unter der Übersteuerung
    var lim = c.createDynamicsCompressor();
    lim.threshold.value = -12; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.002; lim.release.value = 0.18;
    var mk = c.createGain(); mk.gain.value = MUSIK_PEGEL;
    sb.connect(comp);
    mb.connect(mf); mf.connect(lim); lim.connect(mk); mk.connect(comp);
    comp.connect(m); m.connect(c.destination);
    // gemeinsamer Hall für alle Lieder (ein Faltungshall mit selbst erzeugter Impulsantwort)
    var hall = null;
    try {
      var conv = c.createConvolver(); conv.buffer = hallImpuls(c, 1.6);
      var hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 280;
      var hr = c.createGain(); hr.gain.value = HALL_PEGEL;
      hall = c.createGain(); hall.connect(hp); hp.connect(conv); conv.connect(hr); hr.connect(mb);
    } catch (e) { hall = null; }
    return { master: m, sfx: sb, musik: mb, filter: mf, hall: hall };
  }

  function init() {
    try {
      if (!AC) return false;
      if (!ctx) {
        ctx = new AC();
        noiseBuf = makeNoise(ctx);
        var g = baueGraph(ctx);
        master = g.master; sfxBus = g.sfx; musikBus = g.musik; musikFilter = g.filter; hallIn = g.hall;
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
        motorAus(true);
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

  /* ---------------- Motor-Geräusch (Fahren / Hoverboard) ----------------
   * Ein Satz Dauer-Knoten pro Fahrt: wird beim ersten motor(true) gebaut, beim Ausblenden
   * (an=false, Wächter nach 0,5 s ohne Aufruf, Stumm, verstecktes Tab) in 0,25 s leise gemacht und ganz gestoppt.
   */
  var motorStimme = null;     // laufende Motor-Stimme
  var motorWaechter = null;   // setInterval-Wächter
  var motorLetzt = 0;         // performance-Zeit des letzten motor()-Aufrufs
  var motorZaehl = { gebaut: 0, aktiv: 0 };

  function jetztMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function baueMotor(c, dest, art, t) {
    var board = art === "board", liste = [];
    function k(x) { liste.push(x); return x; }
    var V = { art: art, liste: liste, aus: false, tempo: -1, boost: null };
    V.out = k(c.createGain()); V.out.gain.setValueAtTime(0.0001, t);
    V.amp = k(c.createGain()); V.amp.gain.value = 1;              // wird vom „Schnurren“ moduliert
    V.flt = k(c.createBiquadFilter()); V.flt.type = "lowpass"; V.flt.Q.value = board ? 0.7 : 1.4;
    V.o1 = k(c.createOscillator()); V.o1.type = board ? "sine" : "sawtooth";
    V.o2 = k(c.createOscillator()); V.o2.type = board ? "triangle" : "sawtooth";
    var g2 = k(c.createGain()); g2.gain.value = board ? 0.18 : 0.6;
    V.o2.detune.value = board ? 4 : -9;
    V.o1.connect(V.flt); V.o2.connect(g2); g2.connect(V.flt);
    V.flt.connect(V.amp); V.amp.connect(V.out);
    // Schnurren (Auto: Zündrhythmus) / leichtes Flimmern (Board)
    V.lfo = k(c.createOscillator()); V.lfo.type = "sine";
    V.lfoG = k(c.createGain()); V.lfoG.gain.value = board ? 0.08 : 0.3;
    V.lfo.connect(V.lfoG); V.lfoG.connect(V.amp.gain);
    // Turbo-Rauschen (Wusch)
    V.rs = k(c.createBufferSource()); V.rs.buffer = noiseBuf; V.rs.loop = true;
    V.rf = k(c.createBiquadFilter()); V.rf.type = "bandpass"; V.rf.Q.value = 0.9;
    V.rg = k(c.createGain()); V.rg.gain.setValueAtTime(0.0001, t);
    V.rs.connect(V.rf); V.rf.connect(V.rg); V.rg.connect(V.out);
    V.out.connect(dest);
    V.quellen = [V.o1, V.o2, V.lfo, V.rs];
    V.quellen.forEach(function (q) { q.start(t); });
    motorZaehl.gebaut++; motorZaehl.aktiv++;
    V.o1.onended = function () { motorZaehl.aktiv--; weg(liste); };
    return V;
  }

  // Klang an Tempo (0..1) und Turbo anpassen – weich mit Zeitkonstanten
  function setzeMotor(V, tempo, boost, t, weich) {
    var tc = weich == null ? 0.09 : weich, board = V.art === "board", b = boost ? 1 : 0;
    var f = board ? 170 + 380 * tempo + 60 * b : 52 + 88 * tempo + 14 * b;
    V.o1.frequency.setTargetAtTime(f, t, tc);
    V.o2.frequency.setTargetAtTime(board ? f * 2 : f * 0.5, t, tc);
    V.flt.frequency.setTargetAtTime(board ? 900 + 1600 * tempo + 500 * b : 260 + 1100 * tempo + 700 * b, t, tc);
    V.lfo.frequency.setTargetAtTime(board ? 5 + 3 * tempo : f / 3.2, t, tc);
    V.out.gain.setTargetAtTime(board ? 0.018 + 0.02 * tempo : 0.028 + 0.032 * tempo + 0.008 * b, t, tc);
    V.rf.frequency.setTargetAtTime(board ? 2500 + 2500 * tempo : 900 + 1800 * tempo, t, tc);
    V.rg.gain.setTargetAtTime(b ? (board ? 0.5 : 0.7) * (0.5 + 0.5 * tempo) : 0.0001, t, b ? 0.06 : 0.15);
  }

  function motorAus(sofort) {
    var V = motorStimme;
    motorStimme = null;
    if (motorWaechter) { clearInterval(motorWaechter); motorWaechter = null; }
    if (!V || !ctx) return;
    try {
      var t = ctx.currentTime, d = sofort ? 0.02 : 0.06;
      [V.out.gain, V.rg.gain].forEach(function (p) {
        p.cancelScheduledValues(t);
        p.setValueAtTime(Math.max(0.0001, p.value), t);
        p.setTargetAtTime(0.0001, t, d);
      });
      V.quellen.forEach(function (q) { try { q.stop(t + d * 5 + 0.02); } catch (e) {} });
    } catch (e) { weg(V.liste); }
  }

  function motorAufruf(an, tempo01, boost, art) {
    if (!ctx || !sfxBus) return;
    art = art === "board" ? "board" : "auto";
    var tempo = clamp(Number(tempo01) || 0, 0, 1);
    if (!an || stumm || versteckt || document.hidden || ctx.state !== "running") { motorAus(false); return; }
    motorLetzt = jetztMs();
    var t = ctx.currentTime;
    if (motorStimme && motorStimme.art !== art) motorAus(false);
    if (!motorStimme) {
      motorStimme = baueMotor(ctx, sfxBus, art, t);
      setzeMotor(motorStimme, tempo, !!boost, t, 0.01);   // Tonhöhe sofort richtig
      motorStimme.out.gain.cancelScheduledValues(t);
      motorStimme.out.gain.setValueAtTime(0.0001, t);
      motorStimme.tempo = tempo; motorStimme.boost = !!boost; motorStimme.zuletzt = t;
      setzeMotor(motorStimme, tempo, !!boost, t + 0.01, 0.07); // weich einblenden
    }
    if (!motorWaechter) motorWaechter = setInterval(function () {
      if (!motorStimme || jetztMs() - motorLetzt > 500 || stumm || document.hidden) motorAus(false);
    }, 100);
    var V = motorStimme;
    // nicht bei jedem Frame neue Automations-Ereignisse: nur bei Änderung oder alle 60 ms
    if (Math.abs(V.tempo - tempo) > 0.01 || V.boost !== !!boost || t - V.zuletzt > 0.06) {
      sfxBus.gain.setTargetAtTime(lautstaerkeSfx(), t, 0.05);
      setzeMotor(V, tempo, !!boost, t);
      V.tempo = tempo; V.boost = !!boost; V.zuletzt = t;
    }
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
        if (stumm) motorAus(false);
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

    // Motor-Geräusch beim Fahren: oft (z. B. jedes Frame) aufrufen. an: bool, tempo01: 0..1, boost: bool,
    // art: "auto" (Standard, sportliches Brummen) oder "board" (Hoverboard, leises Surren).
    // Blendet bei an=false oder 0,5 s ohne Aufruf in ~0,3 s aus; beachtet Stumm, SFX-Lautstärke und verstecktes Tab.
    motor: function (an, tempo01, boost, art) { try { motorAufruf(an, tempo01, boost, art); } catch (e) {} },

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
    // opt (nur Tests): { abTakt: ab welchem Takt (ohne Anlauf), solo: ["lead", "drums", …], vol: Musik-Lautstärke }
    _probe: function (sekunden, istNacht, liedId, opt) {
      try {
        opt = opt || {};
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OAC) return Promise.resolve(null);
        var L = LIEDER[Math.max(0, liedNachId(liedId))];
        var sr = 44100, dauer = sekunden || 10;
        var oc = new OAC(2, Math.ceil(sr * dauer), sr);
        var altNoise = noiseBuf;
        noiseBuf = makeNoise(oc);
        var g = baueGraph(oc);
        g.musik.gain.value = opt.vol != null ? opt.vol : lautstaerkeMusik();
        g.filter.frequency.value = istNacht ? 1600 : 9000;
        var M = neuerMixer(oc, g.musik, g.hall, L);
        var t = 0.05, s = opt.abTakt ? opt.abTakt * L.takt : -L.vorTakte * L.takt;
        solo = opt.solo || null;
        try {
          while (t < dauer - 0.5) {
            planeSchritt(oc, M, L, s, t + swingVersatz(L, s), !!istNacht);
            t += sechzehntel(L); s++;
          }
        } finally { solo = null; noiseBuf = altNoise; }
        return oc.startRendering();
      } catch (e) { solo = null; return Promise.resolve(null); }
    },
    // Für Tests: welche Noten plant ein Lied in den ersten n Sekunden? (ohne Klang)
    _plan: function (liedId, sekunden) {
      var L = LIEDER[liedNachId(liedId)];
      if (!L) return null;
      var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      var oc = new OAC(1, 4410, 44100), altNoise = noiseBuf;
      noiseBuf = makeNoise(oc);
      var M = neuerMixer(oc, oc.createGain(), null, L);
      protokoll = [];
      var t = 0, s = -L.vorTakte * L.takt;
      try {
        while (t < (sekunden || 30)) { planeSchritt(oc, M, L, s, t, false); t += sechzehntel(L); s++; }
      } finally { noiseBuf = altNoise; protokoll = protokoll || []; }
      var out = protokoll; protokoll = null;
      return out;
    },
    _intern: function () { return { spieler: spieler.map(function (p) { return { id: p.L.id, ende: p.ende, start: p.start, schritt: p.schritt, knoten: p.M.alle.length }; }), pauseBis: pauseBis, jetzt: ctx && ctx.currentTime, modus: modus, stimmen: { erzeugt: zaehl.noten, aktiv: zaehl.aktiv, knoten: zaehl.knoten } }; },
    // Für Tests: Abschnitte eines Liedes (Art, Takte, Sekunden)
    _form: function (liedId) { var L = LIEDER[liedNachId(liedId)]; if (!L) return null; var sd = sechzehntel(L); return L.sek.map(function (S, i) { return { teil: S.teil, art: S.art, takte: S.takte, ab: +(L.start[i] * sd).toFixed(2) }; }); },
    _zeiten: function (o) { if (o.mix) MIX_DAUER = o.mix; if (o.pauseNach) PAUSE_NACH = o.pauseNach; if (o.pause) PAUSE_LAENGE = o.pause; },
    _sfxNamen: function () { return Object.keys(SFX); },
    _motorIntern: function () { return { laeuft: !!motorStimme, art: motorStimme && motorStimme.art, gebaut: motorZaehl.gebaut, aktiv: motorZaehl.aktiv, waechter: !!motorWaechter }; },
    // Für Tests: Motor offline rendern – Tempo-Rampe 0→1, Turbo zwischen boostVon und boostBis (Sekunden)
    _rendereMotor: function (sekunden, art, boostVon, boostBis) {
      try {
        var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        if (!OAC) return Promise.resolve(null);
        var dauer = sekunden || 10, oc = new OAC(2, Math.ceil(44100 * dauer), 44100), altNoise = noiseBuf;
        noiseBuf = makeNoise(oc);
        var g = baueGraph(oc); g.sfx.gain.value = lautstaerkeSfx();
        var V = baueMotor(oc, g.sfx, art === "board" ? "board" : "auto", 0);
        setzeMotor(V, 0, false, 0, 0.01); V.out.gain.setValueAtTime(0.0001, 0);
        for (var t = 0.02; t < dauer - 0.6; t += 0.05) {
          var b = boostVon != null && t >= boostVon && t < boostBis;
          setzeMotor(V, Math.min(1, t / (dauer * 0.75)), b, t);
        }
        var te = dauer - 0.6;
        [V.out.gain, V.rg.gain].forEach(function (p) { p.setTargetAtTime(0.0001, te, 0.06); });
        V.quellen.forEach(function (q) { q.stop(te + 0.35); });
        noiseBuf = altNoise;
        return oc.startRendering();
      } catch (e) { return Promise.resolve(null); }
    },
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
