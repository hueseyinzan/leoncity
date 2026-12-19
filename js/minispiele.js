/* LeonCity – Minispiele: fünf kurze Spiele in Leons Lieblingsorten (je 40–60 Sekunden, ein Daumen reicht).
 *   kino               → „Popcorn-Fangen“   (Kino Cinemix Darmstadt)
 *   tennisplatz        → „Ballwechsel“
 *   waffelhuette       → „Waffeln backen“
 *   jugendstilbad      → „Bahnen schwimmen“
 *   restaurant_bonamia → „Kellner-Profi“    (Restaurant Bonami)
 * Eigenes Vollbild-Fenster (#mspiel) mit 2D-Canvas (bzw. DOM beim Kellner). Kein Netz, keine Bilder von außen.
 * Schnittstelle: window.LC_MINISPIELE = { init(api), start(id), hat(id), aktiv(), schliessen(), knopfHtml(id), binde(id), sticker(getS), liste() }
 * Regeln: hell und bunt, kein Braun, nichts Gruseliges, nie Frust – wer mitspielt, bekommt immer etwas.
 */
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, k) => a + (b - a) * k;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = n => Math.floor(Math.random() * n);
  const rund = n => n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : Math.max(5, Math.round(n / 5) * 5);
  const fmt = n => Math.floor(n).toLocaleString("de-DE");

  let api = null;
  const SP = {}, REIHE = [];
  function spiel(def) { SP[def.id] = def; REIHE.push(def); }

  // ---------- Fenster, Zustand ----------
  let ov = null, cv = null, ctx = null, domEbene = null, hudPkt = null, hudZeit = null, hudSek = null, hudExtra = null, karte = null, karteBox = null, ansageEl = null, probe = null;
  let W = 0, H = 0, DPR = 1, E = 1;
  const SAFE = { t: 0, r: 0, b: 0, l: 0 };
  let akt = null, zustand = "aus", raf = 0, last = 0, rest = 0, gespielt = 0, punkte = 0, bereitT = 0, zeitT = 0;
  let pktAnz = -1, zeitAnz = -1, sekAnz = -1, extraAnz = "", letztesErgebnis = null;

  const FONTS = {};
  const font = (px, w) => { px = Math.max(8, Math.round(px)); const k = (w || 700) + "_" + px; return FONTS[k] || (FONTS[k] = (w || 700) + " " + px + "px Fredoka, Nunito, system-ui, sans-serif"); };

  function rr(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
  function herz(c, x, y, s) {   // Spitze nach unten, Breite ≈ 2,6 s
    c.moveTo(x, y + s * 0.9);
    c.bezierCurveTo(x - s * 1.5, y + s * 0.05, x - s * 0.85, y - s * 1.05, x, y - s * 0.38);
    c.bezierCurveTo(x + s * 0.85, y - s * 1.05, x + s * 1.5, y + s * 0.05, x, y + s * 0.9);
  }
  // Offscreen-Canvas in CSS-Pixeln (mit Pixeldichte)
  function off(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w * DPR)); c.height = Math.max(1, Math.ceil(h * DPR)); const x = c.getContext("2d"); x.scale(DPR, DPR); return [c, x]; }

  // ---------- Partikel und Punkte-Pops (feste Pools, keine Zuteilung pro Bild) ----------
  const TEILE = []; for (let i = 0; i < 200; i++) TEILE.push({ l: 0, x: 0, y: 0, vx: 0, vy: 0, r: 3, c: "#fff", g: 0, d: 1, art: 0 });
  let teilI = 0;
  const teil = () => { const p = TEILE[teilI]; teilI = (teilI + 1) % TEILE.length; return p; };
  const BUNT = ["#ff5d8f", "#ffc531", "#16b5b0", "#7be08a", "#ffffff", "#b69cff"];
  function funken(x, y, n, farben, kraft) {
    farben = farben || BUNT;
    for (let i = 0; i < n; i++) {
      const p = teil(), a = Math.random() * TAU, v = rnd(0.35, 1) * (kraft || 170) * E;
      p.l = 1; p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v - 70 * E; p.r = rnd(2.2, 4.6) * E; p.c = farben[i % farben.length]; p.g = 420 * E; p.d = rnd(0.9, 1.5); p.art = 0;
    }
  }
  function herzen(x, y, n) {
    for (let i = 0; i < n; i++) {
      const p = teil(); p.l = 1; p.x = x + rnd(-24, 24) * E; p.y = y; p.vx = rnd(-40, 40) * E; p.vy = -rnd(70, 150) * E; p.r = rnd(5, 8) * E;
      p.c = i % 3 === 0 ? "#ff5d8f" : i % 3 === 1 ? "#ff8fbf" : "#ffc531"; p.g = 30 * E; p.d = rnd(0.7, 1.1); p.art = 1;
    }
  }
  function blase(x, y, r) { const p = teil(); p.l = 1; p.x = x; p.y = y; p.vx = rnd(-14, 14) * E; p.vy = rnd(10, 40) * E; p.r = (r || rnd(2.5, 5)) * E; p.c = "#ffffff"; p.g = 0; p.d = rnd(1.3, 2); p.art = 2; }
  function dampf(x, y) { const p = teil(); p.l = 1; p.x = x; p.y = y; p.vx = rnd(-12, 12) * E; p.vy = -rnd(30, 60) * E; p.r = rnd(6, 11) * E; p.c = "#ffffff"; p.g = -10 * E; p.d = rnd(0.9, 1.3); p.art = 3; }
  function konfettiRegen() { for (let i = 0; i < 70; i++) { const p = teil(); p.l = 1; p.x = rnd(0, W); p.y = rnd(-H * 0.3, 0); p.vx = rnd(-30, 30) * E; p.vy = rnd(60, 160) * E; p.r = rnd(3, 6) * E; p.c = BUNT[i % BUNT.length]; p.g = 60 * E; p.d = rnd(0.35, 0.55); p.art = 4; } }
  function teileUpdate(dt) {
    for (let i = 0; i < TEILE.length; i++) {
      const p = TEILE[i]; if (p.l <= 0) continue;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.l -= dt * p.d;
    }
  }
  function teileZeichnen(c) {
    for (let i = 0; i < TEILE.length; i++) {
      const p = TEILE[i]; if (p.l <= 0) continue;
      c.globalAlpha = Math.min(1, p.l * 1.6);
      if (p.art === 1) { c.fillStyle = p.c; c.beginPath(); herz(c, p.x, p.y, p.r); c.fill(); }
      else if (p.art === 2) { c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = 1.6 * E; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.stroke(); }
      else if (p.art === 3) { c.globalAlpha = Math.min(0.55, p.l * 0.6); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(p.x, p.y, p.r * (1.6 - p.l * 0.6), 0, TAU); c.fill(); }
      else if (p.art === 4) { c.fillStyle = p.c; c.fillRect(p.x - p.r, p.y - p.r * 0.5, p.r * 2, p.r); }
      else { c.fillStyle = p.c; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); }
    }
    c.globalAlpha = 1;
  }
  const POPS = []; for (let i = 0; i < 20; i++) POPS.push({ l: 0, x: 0, y: 0, txt: "", c: "#ffc531", s: 1 });
  let popI = 0;
  function pop(x, y, txt, c, s) { const p = POPS[popI]; popI = (popI + 1) % POPS.length; p.l = 1; p.x = x; p.y = y; p.txt = txt; p.c = c || "#ffc531"; p.s = s || 1; }
  function popsZeichnen(c, dt) {
    c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round";
    for (let i = 0; i < POPS.length; i++) {
      const p = POPS[i]; if (p.l <= 0) continue;
      p.l -= dt * 0.9; p.y -= 42 * E * dt;
      const k = p.l > 0.85 ? 1 + (p.l - 0.85) * 2 : 1;
      c.globalAlpha = clamp(p.l * 2, 0, 1);
      c.font = font(21 * E * p.s * k);
      c.lineWidth = 5 * E; c.strokeStyle = "#ffffff"; c.strokeText(p.txt, p.x, p.y);
      c.fillStyle = p.c; c.fillText(p.txt, p.x, p.y);
    }
    c.globalAlpha = 1;
  }

  // ---------- Werkzeugkasten für die Spiele ----------
  const G = {
    get W() { return W; }, get H() { return H; }, get E() { return E; }, S: SAFE,
    get oben() { return SAFE.t + 62; },
    get prog() { return akt ? clamp(1 - rest / akt.dauer, 0, 1) : 0; },
    get t() { return zeitT; },
    get rest() { return rest; },
    laeuft: () => zustand === "lauf" && bereitT <= 0,
    punkte(n, x, y, txt, farbe, s) { punkte += n; if (x !== undefined) pop(x, y, txt || "+" + n, farbe, s); },
    pop, funken, herzen, blase, dampf, rr, herz, off, font,
    ansage(txt, art) { if (!ansageEl) return; ansageEl.textContent = txt; ansageEl.className = ""; void ansageEl.offsetWidth; ansageEl.className = "an" + (art ? " " + art : ""); },
    extra(txt) { if (!hudExtra || txt === extraAnz) return; extraAnz = txt; hudExtra.textContent = txt; hudExtra.hidden = !txt; },
    sfx(n) { try { if (api && api.sfx) api.sfx(n); else if (window.LC_AUDIO) window.LC_AUDIO.sfx(n); } catch (e) { } }
  };

  // ======================================================================
  // 1) Kino Cinemix: Popcorn-Fangen
  // ======================================================================
  spiel((function () {
    const items = []; for (let i = 0; i < 48; i++) items.push({ an: false, x: 0, y: 0, vx: 0, vy: 0, art: 0, rot: 0, vr: 0, k: 0 });
    const eimer = { x: 0, zx: 0, w: 0, h: 0, y: 0, wackel: 0 };
    const L = { lx: 0, ly: 0, lw: 0, lh: 0 };
    const HAUFEN = [[0, -0.05], [-0.28, 0.06], [0.28, 0.06], [-0.14, -0.2], [0.14, -0.2], [0, -0.36], [-0.38, -0.08], [0.38, -0.08], [-0.22, -0.42], [0.22, -0.42], [0, -0.55]];
    let bg = null, sPop = null, sRegen = null, sTicket = null, sEimer = null, rP = 12;
    let spawnT = 0, combo = 0, doppel = 0, voll = 0, gefangen = 0;

    function popcornSpr(r, bunt) {
      const s = r * 2.8, [cn, c] = off(s, s), m = s / 2;
      const B = [[0, 0.08, 0.6], [-0.44, -0.12, 0.47], [0.44, -0.14, 0.49], [-0.3, 0.42, 0.44], [0.34, 0.4, 0.44], [0, -0.5, 0.44]];
      const BF = ["#ff9ec4", "#ffe58a", "#9ff0b0", "#9ff3ff", "#d2c2ff", "#ffffff"];
      c.lineWidth = 2.4 * E; c.strokeStyle = bunt ? "#ffffff" : "#ffcf5a";
      B.forEach(b => { c.beginPath(); c.arc(m + b[0] * r, m + b[1] * r, b[2] * r, 0, TAU); c.stroke(); });
      B.forEach((b, i) => { c.fillStyle = bunt ? BF[i] : "#ffffff"; c.beginPath(); c.arc(m + b[0] * r, m + b[1] * r, b[2] * r, 0, TAU); c.fill(); });
      c.fillStyle = bunt ? "rgba(255,255,255,.7)" : "#fff1a8";
      [[-0.3, 0.5, 0.2], [0.36, 0.5, 0.18], [0.05, 0.2, 0.16]].forEach(b => { c.beginPath(); c.arc(m + b[0] * r, m + b[1] * r, b[2] * r, 0, TAU); c.fill(); });
      return cn;
    }
    function ticketSpr(r) {
      const w = r * 2.9, h = r * 1.8, [cn, c] = off(w + 6, h + 6);
      c.translate(3, 3);
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#fff2a8"); g.addColorStop(1, "#ffc531");
      c.fillStyle = g; c.beginPath(); rr(c, 0, 0, w, h, h * 0.2); c.fill();
      c.globalCompositeOperation = "destination-out"; c.beginPath(); c.arc(0, h / 2, h * 0.2, 0, TAU); c.arc(w, h / 2, h * 0.2, 0, TAU); c.fill();
      c.globalCompositeOperation = "source-over";
      c.strokeStyle = "#ffffff"; c.lineWidth = 2 * E; c.setLineDash([3 * E, 3 * E]); c.beginPath(); rr(c, h * 0.28, h * 0.18, w - h * 0.56, h * 0.64, 4 * E); c.stroke(); c.setLineDash([]);
      c.fillStyle = "#ff5d8f"; c.font = font(h * 0.55); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("★", w / 2, h / 2 + 1);
      return cn;
    }
    function eimerSpr(w, h) {
      const [cn, c] = off(w + 8, h + 8); c.translate(4, 4);
      c.save(); c.beginPath(); c.moveTo(0, h * 0.14); c.lineTo(w, h * 0.14); c.lineTo(w * 0.85, h); c.lineTo(w * 0.15, h); c.closePath(); c.clip();
      for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? "#ffffff" : "#ff4f7b"; c.fillRect(i * w / 12, 0, w / 12 + 0.5, h); }
      c.restore();
      c.strokeStyle = "#ffffff"; c.lineWidth = 3 * E; c.beginPath(); c.moveTo(0, h * 0.14); c.lineTo(w, h * 0.14); c.lineTo(w * 0.85, h); c.lineTo(w * 0.15, h); c.closePath(); c.stroke();
      const g = c.createLinearGradient(0, 0, 0, h * 0.24); g.addColorStop(0, "#fff2a8"); g.addColorStop(1, "#ffc531");
      c.fillStyle = g; c.beginPath(); rr(c, -3, h * 0.04, w + 6, h * 0.2, 6 * E); c.fill(); c.stroke();
      c.fillStyle = "#ffc531"; c.beginPath(); c.arc(w / 2, h * 0.6, h * 0.19, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = "#ffffff"; c.font = font(h * 0.24); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("★", w / 2, h * 0.61);
      return cn;
    }
    function hintergrund() {
      const [cn, c] = off(W, H);
      let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#ffe3f1"); g.addColorStop(1, "#ece2ff"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      // kleine Wandlampen
      for (let x = 30 * E; x < W; x += 70 * E) { c.fillStyle = "rgba(255,197,49,.35)"; c.beginPath(); c.arc(x, L.ly + L.lh * 0.5, 9 * E, 0, TAU); c.fill(); c.fillStyle = "#fff2a8"; c.beginPath(); c.arc(x, L.ly + L.lh * 0.5, 3.5 * E, 0, TAU); c.fill(); }
      // Leinwand mit Goldrahmen und Leuchten
      c.save(); c.shadowColor = "rgba(127,243,255,.9)"; c.shadowBlur = 30 * E; c.fillStyle = "#ffc531"; c.beginPath(); rr(c, L.lx - 8 * E, L.ly - 8 * E, L.lw + 16 * E, L.lh + 16 * E, 16 * E); c.fill(); c.restore();
      g = c.createLinearGradient(0, L.ly, 0, L.ly + L.lh); g.addColorStop(0, "#e9fbff"); g.addColorStop(1, "#bff3ee");
      c.fillStyle = g; c.beginPath(); rr(c, L.lx, L.ly, L.lw, L.lh, 10 * E); c.fill();
      // Vorhänge links und rechts
      const vw = Math.max(26 * E, Math.min(W * 0.2, L.lx - 4 * E)), vh = H * 0.72, falte = 16 * E;
      [0, 1].forEach(seite => {
        for (let i = 0; i * falte < vw; i++) {
          const x = seite ? W - (i + 1) * falte : i * falte;
          c.fillStyle = i % 2 ? "#ff86b3" : "#ff5d8f"; c.beginPath(); rr(c, x, -10, falte + 1, vh + 10 - Math.abs(Math.sin(i * 1.3)) * 14 * E, falte / 2); c.fill();
        }
        c.fillStyle = "#ffc531"; c.beginPath(); rr(c, seite ? W - vw - 2 * E : vw - 8 * E, vh * 0.55, 10 * E, 26 * E, 5 * E); c.fill();
      });
      // Volant oben
      c.fillStyle = "#ff5d8f"; c.fillRect(0, 0, W, Math.max(SAFE.t + 30, 30));
      for (let x = 0; x < W + 30 * E; x += 30 * E) { c.beginPath(); c.arc(x, Math.max(SAFE.t + 30, 30), 15 * E, 0, Math.PI); c.fill(); }
      c.fillStyle = "#ffc531"; c.fillRect(0, Math.max(SAFE.t + 30, 30) - 4 * E, W, 4 * E);
      // Sitzreihen unten (pink, mit Goldlehnen)
      const sy = H - SAFE.b - 26 * E;
      const reihe = (y, sw, sh) => {
        for (let x = -sw * 0.3; x < W; x += sw * 1.12) {
          c.fillStyle = "#ff6f9f"; c.beginPath(); rr(c, x, y - sh, sw, sh, sw * 0.28); c.fill();
          c.fillStyle = "#ff9ec4"; c.beginPath(); rr(c, x + sw * 0.12, y - sh + 4 * E, sw * 0.76, sh * 0.35, sw * 0.2); c.fill();
          c.fillStyle = "#ffc531"; c.fillRect(x - sw * 0.06, y - sh * 0.45, sw * 0.12, sh * 0.45);
        }
      };
      c.fillStyle = "#ffd3e7"; c.fillRect(0, sy - 80 * E, W, H);
      reihe(sy - 44 * E, 42 * E, 34 * E); reihe(sy + 6 * E, 52 * E, 40 * E);
      return cn;
    }
    function layout() {
      const breit = W > H * 1.15, frei = H - G.oben;
      L.lw = breit ? Math.min(W * 0.6, frei * 1.3) : W * 0.8;
      L.lh = Math.min(L.lw * 0.5, frei * (breit ? 0.4 : 0.28));
      L.lx = (W - L.lw) / 2; L.ly = G.oben + 4 * E;
      rP = 13 * E;
      eimer.w = 96 * E; eimer.h = 80 * E; eimer.y = H - SAFE.b - eimer.h * 0.5 - 10 * E;
      if (!eimer.x) eimer.x = eimer.zx = W / 2;
      eimer.x = clamp(eimer.x, SAFE.l + eimer.w / 2, W - SAFE.r - eimer.w / 2); eimer.zx = eimer.x;
      bg = hintergrund(); sPop = popcornSpr(rP, false); sRegen = popcornSpr(rP, true); sTicket = ticketSpr(rP); sEimer = eimerSpr(eimer.w, eimer.h);
    }
    function neu() {
      let it = null; for (let i = 0; i < items.length; i++) if (!items[i].an) { it = items[i]; break; }
      if (!it) return;
      const r = Math.random();
      it.art = r < 0.05 ? 2 : r < 0.15 ? 1 : 0;
      it.x = rnd(L.lx + 20 * E, L.lx + L.lw - 20 * E); it.y = L.ly + L.lh * rnd(0.35, 0.75);
      it.vx = rnd(-0.05, 0.05) * W; it.vy = -rnd(0.12, 0.22) * H; it.rot = rnd(0, TAU); it.vr = rnd(-3, 3); it.k = 0; it.an = true;
    }
    function fang(it, rand) {
      it.an = false; eimer.wackel = 1;
      if (it.art === 0) {
        combo++; gefangen++; voll++;
        let n = combo >= 10 ? 2 : 1; if (doppel > 0) n *= 2;
        G.punkte(n, it.x, rand - 18 * E, "+" + n, doppel > 0 ? "#ff5d8f" : "#ffc531");
        G.sfx("tap"); funken(it.x, rand, 4, ["#ffffff", "#fff1a8"], 90);
        if (combo === 10) G.ansage("Super-Serie! Doppelte Punkte 🍿");
        else if (combo === 30) G.ansage("Popcorn-Meister! 🌟");
      } else if (it.art === 1) {
        G.punkte(5, it.x, rand - 18 * E, "+5 Ticket!", "#ff5d8f"); G.sfx("muenze"); funken(it.x, rand, 14, ["#ffc531", "#fff2a8", "#ffffff"], 160);
      } else {
        doppel = 6; G.punkte(3, it.x, rand - 18 * E, "+3", "#b69cff"); G.sfx("geheim"); funken(it.x, rand, 18, BUNT, 200);
        G.ansage("Regenbogen-Popcorn! Alles doppelt! 🌈");
      }
      G.extra(combo >= 5 ? "🔥 Serie " + combo : "");
    }
    return {
      id: "kino", titel: "Popcorn-Fangen", ort: "Kino Cinemix Darmstadt", icon: "🍿", dauer: 40, sterne: [35, 70],
      intro: "Im Cinemix fliegt das Popcorn aus der Leinwand! Fang es mit dem Eimer – goldene Tickets geben extra Punkte.",
      wie: "👆 Finger nach links und rechts ziehen",
      layout,
      start() { for (let i = 0; i < items.length; i++) items[i].an = false; spawnT = 0.3; combo = 0; doppel = 0; voll = 0; gefangen = 0; eimer.x = eimer.zx = W / 2; },
      stats: () => ({ popcorn: gefangen }),
      update(dt) {
        const pr = G.prog;
        spawnT -= dt; if (spawnT <= 0) { spawnT = lerp(0.72, 0.42, pr) * rnd(0.8, 1.2); neu(); }
        eimer.x += (eimer.zx - eimer.x) * Math.min(1, dt * 18);
        eimer.wackel = Math.max(0, eimer.wackel - dt * 5); doppel = Math.max(0, doppel - dt);
        const grav = H * lerp(0.6, 0.95, pr), rand = eimer.y - eimer.h * 0.42;
        for (let i = 0; i < items.length; i++) {
          const it = items[i]; if (!it.an) continue;
          it.k = Math.min(1, it.k + dt * 5);
          it.vy += grav * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.rot += it.vr * dt;
          if (it.x < SAFE.l + rP) { it.x = SAFE.l + rP; it.vx = Math.abs(it.vx); } else if (it.x > W - SAFE.r - rP) { it.x = W - SAFE.r - rP; it.vx = -Math.abs(it.vx); }
          if (it.vy > 0 && it.y >= rand - rP * 0.4 && it.y <= rand + 20 * E && Math.abs(it.x - eimer.x) < eimer.w * 0.52) { fang(it, rand); continue; }
          if (it.y > H + 30 * E) { it.an = false; if (it.art === 0) { combo = 0; G.extra(""); } }
        }
      },
      draw(c, t) {
        c.drawImage(bg, 0, 0, W, H);
        // Film auf der Leinwand: Wolken und ein Flugzeug (Leons Lieblingsfilm spielt am Flughafen)
        c.save(); c.beginPath(); rr(c, L.lx, L.ly, L.lw, L.lh, 10 * E); c.clip();
        c.fillStyle = "#ffffff";
        for (let k = 0; k < 3; k++) {
          const x = L.lx + ((t * 18 * E + k * L.lw * 0.42) % (L.lw + 90 * E)) - 45 * E, y = L.ly + L.lh * (0.22 + 0.25 * k), r = 11 * E;
          c.beginPath(); c.arc(x, y, r, 0, TAU); c.arc(x + r, y - r * 0.5, r * 1.1, 0, TAU); c.arc(x + r * 2.1, y, r * 0.9, 0, TAU); c.fill();
        }
        const px = L.lx + ((t * 60 * E) % (L.lw + 140 * E)) - 70 * E, py = L.ly + L.lh * 0.52 + Math.sin(t * 2) * 5 * E, s = 1.15 * E;
        c.fillStyle = "#16b5b0"; c.beginPath(); c.moveTo(px - 4 * s, py); c.lineTo(px - 14 * s, py + 18 * s); c.lineTo(px - 6 * s, py + 18 * s); c.lineTo(px + 8 * s, py); c.fill();
        c.fillStyle = "#ffffff"; c.beginPath(); c.ellipse(px, py, 30 * s, 7 * s, 0, 0, TAU); c.fill();
        c.fillStyle = "#ff5d8f"; c.beginPath(); c.moveTo(px - 26 * s, py - 2 * s); c.lineTo(px - 34 * s, py - 15 * s); c.lineTo(px - 22 * s, py - 4 * s); c.fill();
        c.fillStyle = "#16b5b0"; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(px - 12 * s + i * 7 * s, py - 1.5 * s, 1.6 * s, 0, TAU); c.fill(); }
        c.restore();
        // Popcorn, Tickets, Regenbogen
        const d = rP * 2.8;
        for (let i = 0; i < items.length; i++) {
          const it = items[i]; if (!it.an) continue;
          const sk = 0.4 + 0.6 * it.k;
          c.save(); c.translate(it.x, it.y); c.rotate(it.art === 1 ? Math.sin(it.rot) * 0.4 : it.rot); c.scale(sk, sk);
          if (it.art === 1) { c.drawImage(sTicket, -rP * 1.45 - 3, -rP * 0.9 - 3, rP * 2.9 + 6, rP * 1.8 + 6); }
          else c.drawImage(it.art === 2 ? sRegen : sPop, -d / 2, -d / 2, d, d);
          c.restore();
        }
        // Eimer mit Popcorn-Berg
        c.save(); c.translate(eimer.x, eimer.y); c.scale(1 + eimer.wackel * 0.06, 1 - eimer.wackel * 0.05);
        if (doppel > 0) { c.globalAlpha = 0.5 + 0.3 * Math.sin(t * 10); for (let k = 0; k < 4; k++) { c.strokeStyle = BUNT[k]; c.lineWidth = 4 * E; c.beginPath(); c.arc(0, 0, eimer.w * 0.62 + k * 5 * E, 0, TAU); c.stroke(); } c.globalAlpha = 1; }
        const n = Math.min(HAUFEN.length, 2 + Math.floor(voll / 3));
        for (let i = 0; i < n; i++) c.drawImage(sPop, HAUFEN[i][0] * eimer.w - d / 2, -eimer.h * 0.38 + HAUFEN[i][1] * eimer.h * 0.5 - d / 2, d, d);
        c.drawImage(sEimer, -eimer.w / 2 - 4, -eimer.h / 2 - 4, eimer.w + 8, eimer.h + 8);
        c.restore();
      },
      down(x) { eimer.zx = clamp(x, SAFE.l + eimer.w / 2, W - SAFE.r - eimer.w / 2); },
      move(x) { eimer.zx = clamp(x, SAFE.l + eimer.w / 2, W - SAFE.r - eimer.w / 2); },
      taste(k) { if (k === "arrowleft") eimer.zx = clamp(eimer.zx - 70 * E, eimer.w / 2, W - eimer.w / 2); if (k === "arrowright") eimer.zx = clamp(eimer.zx + 70 * E, eimer.w / 2, W - eimer.w / 2); },
      debug: () => ({ eimer, items, combo })
    };
  })());

  // ======================================================================
  // 2) Tennisplatz: Ballwechsel
  // ======================================================================
  spiel((function () {
    const C = { cx: 0, yf: 0, yn: 0, hf: 0, hn: 0 };
    const ball = { phase: "warte", p: 0, T: 1.35, Tz: 1, u0: 0, u1: 0, uz: 0, uHit: 0, pHit: 0.95, warte: 0.8 };
    const T0 = 1.35, PB = 0.66, PH = 0.95, NETZ = 0.5;
    let bg = null, netz = null, rally = 0, best = 0, swing = 0, cool = 0, racketU = 0, robotU = 0, fehlerN = 0, perfektN = 0;
    let PX = 0, PY = 0;
    const FEHLER = ["Hoppla! Neuer Ball 🎾", "Fast! Weiter geht's!", "Kein Problem – nächster Ball!", "Knapp! Du schaffst das!"];
    function proj(u, v) { PX = C.cx + u * (C.hf + (C.hn - C.hf) * v); PY = C.yf + (C.yn - C.yf) * v; }
    const sk = v => (0.5 + 0.62 * v) * E;

    function linie(c, u1, v1, u2, v2) { proj(u1, v1); c.moveTo(PX, PY); proj(u2, v2); c.lineTo(PX, PY); }
    function hintergrund() {
      const [cn, c] = off(W, H);
      let g = c.createLinearGradient(0, 0, 0, C.yf); g.addColorStop(0, "#bdefff"); g.addColorStop(1, "#eafcff"); c.fillStyle = g; c.fillRect(0, 0, W, H);
      // Sonne und Wolken
      c.fillStyle = "#fff2a8"; c.beginPath(); c.arc(W * 0.85, G.oben + 26 * E, 22 * E, 0, TAU); c.fill();
      c.fillStyle = "#ffffff"; [[0.18, 0.3], [0.55, 0.15]].forEach(([fx, fy]) => { const x = W * fx, y = G.oben + (C.yf - G.oben) * fy + 10 * E, r = 12 * E; c.beginPath(); c.arc(x, y, r, 0, TAU); c.arc(x + r, y - r * 0.6, r * 1.2, 0, TAU); c.arc(x + r * 2.2, y, r, 0, TAU); c.fill(); });
      // Tribüne mit bunten Zuschauer-Punkten
      const ty = C.yf - 58 * E;
      c.fillStyle = "#16b5b0"; c.fillRect(0, ty, W, 58 * E);
      const F = ["#ff5d8f", "#ffc531", "#ffffff", "#7be08a", "#b69cff", "#7ff3ff", "#ff9a3c"];
      for (let r = 0; r < 2; r++) for (let x = 8 * E + r * 7 * E; x < W; x += 15 * E) { c.fillStyle = F[(Math.floor(x / 15) + r * 3) % F.length]; c.beginPath(); c.arc(x, ty + 10 * E + r * 13 * E, 5 * E, 0, TAU); c.fill(); }
      c.fillStyle = "#ffc531"; c.beginPath(); rr(c, W / 2 - 92 * E, ty + 30 * E, 184 * E, 24 * E, 12 * E); c.fill();
      c.fillStyle = "#0b7a76"; c.font = font(15 * E); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("LeonCity Open", W / 2, ty + 42.5 * E);
      // Rasen und Platz
      c.fillStyle = "#8fe3b0"; c.fillRect(0, C.yf - 6 * E, W, H);
      c.fillStyle = "#45b8f0"; c.beginPath(); proj(-1.12, -0.04); c.moveTo(PX, PY); proj(1.12, -0.04); c.lineTo(PX, PY); proj(1.12, 1.06); c.lineTo(PX, PY); proj(-1.12, 1.06); c.lineTo(PX, PY); c.closePath(); c.fill();
      c.strokeStyle = "#ffffff"; c.lineWidth = 3 * E; c.lineCap = "round"; c.beginPath();
      linie(c, -1, 0, 1, 0); linie(c, -1, 1, 1, 1); linie(c, -1, 0, -1, 1); linie(c, 1, 0, 1, 1); linie(c, -0.78, 0, -0.78, 1); linie(c, 0.78, 0, 0.78, 1);
      linie(c, -0.78, 0.25, 0.78, 0.25); linie(c, -0.78, 0.75, 0.78, 0.75); linie(c, 0, 0.25, 0, 0.75); linie(c, 0, 0, 0, 0.03); linie(c, 0, 0.97, 0, 1);
      c.stroke();
      return cn;
    }
    function netzSpr() {
      const [cn, c] = off(W, H);
      proj(-1.1, NETZ); const x1 = PX, y = PY; proj(1.1, NETZ); const x2 = PX, h = 30 * sk(NETZ);
      c.fillStyle = "rgba(255,255,255,.32)"; c.fillRect(x1, y - h, x2 - x1, h);
      c.strokeStyle = "rgba(255,255,255,.65)"; c.lineWidth = 1; c.beginPath();
      for (let x = x1; x < x2; x += 6 * E) { c.moveTo(x, y - h); c.lineTo(x, y); }
      for (let k = 1; k < 4; k++) { c.moveTo(x1, y - h * k / 4); c.lineTo(x2, y - h * k / 4); }
      c.stroke();
      c.fillStyle = "#ffffff"; c.fillRect(x1, y - h - 3 * E, x2 - x1, 5 * E);
      c.fillStyle = "#ffc531"; c.fillRect(x1 - 4 * E, y - h - 6 * E, 6 * E, h + 6 * E); c.fillRect(x2 - 2 * E, y - h - 6 * E, 6 * E, h + 6 * E);
      return cn;
    }
    function layout() {
      const top = G.oben + 70 * E, bot = H - SAFE.b - 26 * E;
      C.hn = Math.min(W * 0.46 - Math.max(SAFE.l, SAFE.r), (bot - top) * 1.05);
      const span = Math.min(bot - top, C.hn * 3);
      C.yn = bot; C.yf = bot - span; C.hf = C.hn * 0.56; C.cx = W / 2;
      bg = hintergrund(); netz = netzSpr();
    }
    function hoehe() {
      const p = ball.p;
      if (ball.phase === "hin") {
        if (p < PB) { const q = p / PB; return 0.9 * (1 - q) + 4.4 * q * (1 - q); }
        const q = (p - PB) / (PH - PB); return Math.max(0, 1.8 * q - 0.9 * q * q);
      }
      if (ball.phase === "zurueck") {
        const q = clamp((ball.pHit - p) / ball.pHit, 0, 1);
        if (q < 0.75) { const k = q / 0.75; return 0.9 * (1 - k) + 5 * k * (1 - k); }
        const k = (q - 0.75) / 0.25; return 1.6 * k - 0.7 * k * k;
      }
      return 0.9;
    }
    function ballU() {
      if (ball.phase === "hin") return lerp(ball.u0, ball.u1, ball.p / PH);
      if (ball.phase === "zurueck") return lerp(ball.uHit, ball.uz, clamp((ball.pHit - ball.p) / ball.pHit, 0, 1));
      return robotU;
    }
    function aufschlag() { ball.phase = "hin"; ball.p = 0; ball.u0 = robotU; ball.u1 = rnd(-0.6, 0.6); G.sfx("tap"); }
    function fehler() {
      ball.phase = "warte"; ball.warte = 1.0; rally = 0; G.extra("");
      ball.T = Math.min(T0, ball.T * 1.12);
      G.ansage(FEHLER[fehlerN++ % FEHLER.length]); G.sfx("plumps");
    }
    function schlag(x) {
      if (cool > 0) return; cool = 0.22; swing = 1;
      if (ball.phase !== "hin" || ball.p < 0.78) return;
      const perfekt = Math.abs(ball.p - PH) < 0.065, u = ballU();
      rally++; if (rally > best) best = rally; if (perfekt) perfektN++;
      proj(u, ball.p); const by = PY - hoehe() * 40 * sk(ball.p);
      G.punkte(perfekt ? 2 : 1, PX, by - 30 * E, perfekt ? "Perfekt! +2" : "+1", perfekt ? "#ff5d8f" : "#ffc531");
      G.sfx(perfekt ? "muenze" : "tap"); funken(PX, by, perfekt ? 14 : 6, perfekt ? ["#ffc531", "#ffffff", "#e6ff5a"] : ["#ffffff", "#e6ff5a"], perfekt ? 200 : 120);
      if (rally % 5 === 0) { G.punkte(3); G.ansage(rally + "er-Ballwechsel! +3 🎾"); G.sfx("geheim"); }
      ball.uHit = u; ball.pHit = ball.p; ball.phase = "zurueck"; ball.Tz = ball.T * 0.85 * ball.pHit;
      ball.uz = x < W / 2 ? rnd(-0.8, -0.15) : rnd(0.15, 0.8);
      G.extra("🎾 Ballwechsel " + rally);
    }
    function roboter(c, t) {
      proj(robotU, -0.02); const s = sk(0) * 1.15, x = PX, y = PY;
      c.fillStyle = "rgba(6,59,58,.15)"; c.beginPath(); c.ellipse(x, y, 26 * s, 6 * s, 0, 0, TAU); c.fill();
      c.fillStyle = "#16b5b0"; c.beginPath(); c.arc(x - 14 * s, y - 2 * s, 6 * s, 0, TAU); c.arc(x + 14 * s, y - 2 * s, 6 * s, 0, TAU); c.fill();
      c.fillStyle = "#ff7fb0"; c.beginPath(); rr(c, x - 22 * s, y - 50 * s, 44 * s, 46 * s, 14 * s); c.fill();
      c.strokeStyle = "#ffffff"; c.lineWidth = 3 * s; c.stroke();
      c.fillStyle = "#ffffff"; c.beginPath(); rr(c, x - 16 * s, y - 44 * s, 32 * s, 22 * s, 8 * s); c.fill();
      c.fillStyle = "#0b7a76"; const bl = Math.sin(t * 3) > 0.95 ? 0.2 : 1;
      c.beginPath(); c.ellipse(x - 7 * s, y - 35 * s, 3 * s, 4 * s * bl, 0, 0, TAU); c.ellipse(x + 7 * s, y - 35 * s, 3 * s, 4 * s * bl, 0, 0, TAU); c.fill();
      c.strokeStyle = "#0b7a76"; c.lineWidth = 2 * s; c.beginPath(); c.arc(x, y - 30 * s, 5 * s, 0.2, Math.PI - 0.2); c.stroke();
      c.strokeStyle = "#ffffff"; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(x, y - 50 * s); c.lineTo(x, y - 60 * s); c.stroke();
      c.fillStyle = "#ffc531"; c.beginPath(); c.arc(x, y - 62 * s, 4 * s, 0, TAU); c.fill();
      c.fillStyle = "#ffc531"; c.beginPath(); c.ellipse(x + 30 * s, y - 32 * s, 9 * s, 11 * s, 0.4, 0, TAU); c.fill();
    }
    function zeichneBall(c) {
      if (ball.phase === "warte") return;
      const u = ballU(), v = ball.p, h = hoehe(), s = sk(v);
      proj(u, v); const gx = PX, gy = PY, by = gy - h * 40 * s;
      c.fillStyle = "rgba(6,59,58,.18)"; c.beginPath(); c.ellipse(gx, gy, 9 * s, 3.5 * s, 0, 0, TAU); c.fill();
      c.fillStyle = "#e6ff5a"; c.beginPath(); c.arc(PX, by, 10 * s, 0, TAU); c.fill();
      c.strokeStyle = "#ffffff"; c.lineWidth = 2 * s; c.beginPath(); c.arc(PX - 9 * s, by, 8 * s, -0.9, 0.9); c.stroke(); c.beginPath(); c.arc(PX + 9 * s, by, 8 * s, Math.PI - 0.9, Math.PI + 0.9); c.stroke();
    }
    return {
      id: "tennisplatz", titel: "Ballwechsel", ort: "Tennisplatz", icon: "🎾", dauer: 45, sterne: [12, 26],
      intro: "Roboter Bello spielt dir den Ball zu. Tipp, wenn der Ball im grünen Kreis ist – so schlägst du ihn zurück!",
      wie: "👆 Tippen, wenn der Kreis grün leuchtet",
      layout,
      start() { ball.phase = "warte"; ball.warte = 0.6; ball.T = T0; ball.p = 0; rally = 0; best = 0; swing = 0; cool = 0; racketU = 0; robotU = 0; fehlerN = 0; perfektN = 0; },
      stats: () => ({ rally: best, perfekt: perfektN }),
      update(dt) {
        cool -= dt; swing = Math.max(0, swing - dt * 4);
        if (ball.phase === "warte") { ball.warte -= dt; if (ball.warte <= 0) aufschlag(); }
        else if (ball.phase === "hin") { ball.p += dt / ball.T; if (ball.p > 1.14) fehler(); }
        else if (ball.phase === "zurueck") {
          ball.p -= dt / ball.Tz;
          if (ball.p <= 0) { ball.phase = "hin"; ball.p = 0; ball.u0 = ball.uz; ball.u1 = rnd(-0.75, 0.75); ball.T = Math.max(0.78, ball.T * 0.955); G.sfx("tap"); }
        }
        const rz = ball.phase === "zurueck" ? ball.uz : ball.phase === "hin" ? ball.u0 : robotU;
        robotU += (rz - robotU) * Math.min(1, dt * 4);
        racketU += ((ball.phase === "hin" ? ball.u1 : 0) - racketU) * Math.min(1, dt * 8);
      },
      draw(c, t) {
        c.drawImage(bg, 0, 0, W, H);
        roboter(c, t);
        if (ball.p < NETZ) zeichneBall(c);
        c.drawImage(netz, 0, 0, W, H);
        if (ball.p >= NETZ) zeichneBall(c);
        // Treffer-Kreis
        if (ball.phase === "hin" && ball.p > 0.45) {
          proj(ball.u1, PH); const s = sk(PH), jetzt = ball.p >= 0.78 && ball.p <= 1.1;
          c.lineWidth = (jetzt ? 6 : 3) * E; c.strokeStyle = jetzt ? "#2fe07a" : "rgba(255,255,255,.75)";
          c.beginPath(); c.ellipse(PX, PY, 34 * s * (jetzt ? 1 + 0.06 * Math.sin(t * 20) : 1), 12 * s, 0, 0, TAU); c.stroke();
          if (jetzt) { c.font = font(22 * E); c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 5 * E; c.strokeStyle = "#ffffff"; c.strokeText("Jetzt!", PX, PY + 24 * s); c.fillStyle = "#2fae5a"; c.fillText("Jetzt!", PX, PY + 24 * s); }
        }
        // Schläger
        proj(racketU, 0.98); const s = sk(0.98), rx = PX + 18 * s, ry = PY - 40 * s;
        c.save(); c.translate(rx + 10 * s, ry + 34 * s); c.rotate(-0.35 - swing * 1.1);
        c.fillStyle = "#16b5b0"; c.beginPath(); rr(c, -4 * s, -6 * s, 8 * s, 34 * s, 4 * s); c.fill();
        c.fillStyle = "#ffffff"; c.fillRect(-4 * s, 12 * s, 8 * s, 3 * s); c.fillRect(-4 * s, 19 * s, 8 * s, 3 * s);
        c.fillStyle = "rgba(255,255,255,.45)"; c.beginPath(); c.ellipse(0, -30 * s, 18 * s, 24 * s, 0, 0, TAU); c.fill();
        c.save(); c.beginPath(); c.ellipse(0, -30 * s, 18 * s, 24 * s, 0, 0, TAU); c.clip();
        c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = 1.2 * E; c.beginPath();
        for (let k = -16; k <= 16; k += 5) { c.moveTo(k * s, -56 * s); c.lineTo(k * s, -4 * s); c.moveTo(-20 * s, -30 * s + k * 1.3 * s); c.lineTo(20 * s, -30 * s + k * 1.3 * s); }
        c.stroke(); c.restore();
        c.strokeStyle = "#ffc531"; c.lineWidth = 5 * s; c.beginPath(); c.ellipse(0, -30 * s, 18 * s, 24 * s, 0, 0, TAU); c.stroke();
        c.restore();
      },
      down(x) { schlag(x); },
      taste(k) { if (k === " " || k === "enter") schlag(W * 0.6); },
      debug: () => ({ ball, rally, best })
    };
  })());

  // ======================================================================
  // 3) Waffel-Hütte: Waffeln backen
  // ======================================================================
  spiel((function () {
    const TOPS = [{ id: "erdbeere", n: "Erdbeeren" }, { id: "zucker", n: "Zucker" }, { id: "sahne", n: "Sahne" }, { id: "rosa", n: "Rosa Soße" }, { id: "weiss", n: "Weiße Soße" }];
    const KUNDEN = [{ n: "Katze Mia", f: "#ffc2dc", o: "katze" }, { n: "Hase Hoppel", f: "#ffffff", o: "hase" }, { n: "Frosch Fritz", f: "#a6eb94", o: "frosch" }, { n: "Einhorn Luna", f: "#eadfff", o: "einhorn" }, { n: "Küken Kiki", f: "#fff09a", o: "rund" }, { n: "Panda Pino", f: "#ffffff", o: "panda" }];
    // Farbe der Waffel: blass → golden → knusprig-orange (nie dunkel)
    const STOPS = [[0, 255, 244, 196], [0.5, 255, 225, 122], [0.62, 255, 197, 49], [0.8, 255, 173, 51], [1, 255, 148, 66]];
    const FARBEN = []; for (let i = 0; i <= 20; i++) { const b = i / 20; let k = 1; while (k < STOPS.length - 1 && STOPS[k][0] < b) k++; const a = STOPS[k - 1], z = STOPS[k], q = (b - a[0]) / (z[0] - a[0] || 1); FARBEN.push("rgb(" + Math.round(lerp(a[1], z[1], q)) + "," + Math.round(lerp(a[2], z[2], q)) + "," + Math.round(lerp(a[3], z[3], q)) + ")"); }
    const ZUCKER = []; for (let i = 0; i < 40; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 0.78; ZUCKER.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const ERDB = [0, 1, 2, 3, 4].map(i => [Math.cos(i * TAU / 5 - 1.2) * 0.5, Math.sin(i * TAU / 5 - 1.2) * 0.5, i * 1.3]);
    const SAHNE = [[-0.1, -0.05], [0.18, 0.12], [-0.05, 0.25]];
    const ZICK = [], ZACK = []; for (let i = 0; i <= 8; i++) { ZICK.push([-0.62 + i * 0.155, (i % 2 ? 0.18 : -0.18) - 0.2 + i * 0.05]); ZACK.push([-0.55 + i * 0.14, (i % 2 ? -0.16 : 0.16) + 0.25 - i * 0.04]); }
    const L = {};
    let bg = null, phase = "kommt", pt = 0, b = 0, dauerB = 4.2, n = 0, kunde = KUNDEN[0], kStart = 0, bestellung = [], drauf = [], knoepfe = [], hinweisT = 0, wackelI = -1, wackelT = 0, perfektN = 0, dampfT = 0, letzteB = 0;

    function layout() {
      const breit = W > H * 1.15, top = G.oben + 2 * E, bot = H - SAFE.b - 10 * E, li = SAFE.l + 12 * E, re = W - SAFE.r - 12 * E;
      L.breit = breit;
      if (breit) {
        const mid = li + (re - li) * 0.46;
        L.R = Math.min((mid - li) * 0.4, (bot - top) / 2.9);
        L.cx = (li + mid) / 2; L.cy = top + 1.5 * L.R + ((bot - top) - 2.7 * L.R) / 2;
        L.kx = mid + 8 * E; L.kw = re - L.kx; L.ky = top; L.kh = Math.min(96 * E, (bot - top) * 0.34);
        L.bh = Math.min(72 * E, (bot - top) * 0.26); L.by = bot - L.bh; L.bx = L.kx; L.bw = L.kw;
        L.gx = L.kx + 6 * E; L.gw = L.kw - 12 * E; L.gy = L.ky + L.kh + ((L.by - (L.ky + L.kh)) / 2) - 16 * E;
      } else {
        L.kx = li; L.kw = re - li; L.ky = top; L.kh = Math.min(112 * E, (bot - top) * 0.19);
        L.bh = 76 * E; L.by = bot - L.bh; L.bx = li; L.bw = re - li;
        L.gx = li + 10 * E; L.gw = re - li - 20 * E; L.gy = L.by - 62 * E;
        const it = L.ky + L.kh + 8 * E, ib = L.gy - 14 * E;
        L.R = Math.min((re - li) * 0.36, (ib - it) / 2.6);
        L.cx = W / 2; L.cy = it + 1.45 * L.R + ((ib - it) - 2.6 * L.R) / 2;
      }
      bg = hintergrund(); knoepfeBauen();
    }
    function hintergrund() {
      const [cn, c] = off(W, H);
      for (let x = 0, i = 0; x < W; x += 26 * E, i++) { c.fillStyle = i % 2 ? "#ffffff" : "#ffe6f1"; c.fillRect(x, 0, 26 * E + 1, H); }
      // Wimpelkette
      const y0 = Math.max(SAFE.t + 52, 52), F = ["#ff5d8f", "#ffc531", "#16b5b0", "#7be08a", "#b69cff"];
      c.strokeStyle = "#ffffff"; c.lineWidth = 2 * E; c.beginPath(); c.moveTo(0, y0); c.quadraticCurveTo(W / 2, y0 + 16 * E, W, y0); c.stroke();
      for (let x = 10 * E, i = 0; x < W; x += 28 * E, i++) { const k = x / W, y = y0 + 4 * k * (1 - k) * 8 * E; c.fillStyle = F[i % F.length]; c.beginPath(); c.moveTo(x - 9 * E, y); c.lineTo(x + 9 * E, y); c.lineTo(x, y + 16 * E); c.fill(); }
      // Theke
      const ty = L.cy + L.R * 0.95;
      c.fillStyle = "#bff0ee"; c.fillRect(0, ty, W, H - ty); c.fillStyle = "#ffffff"; c.fillRect(0, ty, W, 6 * E);
      c.fillStyle = "#7fe0da"; for (let x = 0; x < W; x += 40 * E) c.fillRect(x, ty + 18 * E, 20 * E, 4 * E);
      return cn;
    }
    function knoepfeBauen() {
      knoepfe.length = 0;
      const { bx, by, bw, bh } = L;
      if (phase === "teig") knoepfe.push({ x: bx, y: by, w: bw, h: bh, txt: "Teig rein!", f: "#ffc531", s: "#d99a12", tf: "#063b3a", art: "teig" });
      else if (phase === "zu") knoepfe.push({ x: bx, y: by, w: bw, h: bh, txt: "Zuklappen!", f: "#16b5b0", s: "#0b7a76", tf: "#ffffff", art: "zu" });
      else if (phase === "backen") knoepfe.push({ x: bx, y: by, w: bw, h: bh, txt: "Rausholen!", f: "#ff5d8f", s: "#d63f72", tf: "#ffffff", art: "raus" });
      else if (phase === "deko") { const g = 6 * E, w = (bw - g * 4) / 5; TOPS.forEach((tp, i) => knoepfe.push({ x: bx + i * (w + g), y: by, w, h: bh, txt: tp.n, f: "#ffffff", s: "rgba(11,122,118,.25)", tf: "#0b7a76", art: "top", top: tp.id, i })); }
    }
    function setPhase(p) { phase = p; pt = 0; knoepfeBauen(); }
    function neuerKunde() {
      kunde = KUNDEN[(kStart + n) % KUNDEN.length];
      const anz = n < 2 ? 1 : n < 5 ? 2 : 2 + rint(2), pool = TOPS.map(tp => tp.id);
      bestellung = []; while (bestellung.length < anz) { const id = pool.splice(rint(pool.length), 1)[0]; bestellung.push(id); }
      drauf = []; b = 0; dauerB = Math.max(2.6, 4.2 * Math.pow(0.93, n)); setPhase("kommt");
    }
    function raus() {
      if (b < 0.8) { perfektN++; G.punkte(3, L.cx, L.cy - L.R * 1.1, "Perfekt golden! +3", "#ff5d8f"); G.ansage("Perfekt golden! ✨"); G.sfx("richtig"); funken(L.cx, L.cy, 22, ["#ffc531", "#fff2a8", "#ffffff"], 220); }
      else { G.punkte(1, L.cx, L.cy - L.R * 1.1, "Knusprig! +1", "#ff9a3c"); G.ansage("Schön knusprig – auch lecker! 😋"); G.sfx("tap"); }
      letzteB = b; setPhase("oeffnen");
    }
    function druck(k) {
      if (k.art === "teig") { setPhase("giessen"); G.sfx("plumps"); }
      else if (k.art === "zu") { setPhase("klappen"); G.sfx("tap"); }
      else if (k.art === "raus") { if (b < 0.55) { if (hinweisT <= 0) { G.ansage("Noch zu hell – warte kurz! 🙂"); hinweisT = 1.2; } G.sfx("tap"); } else raus(); }
      else if (k.art === "top") {
        if (bestellung.indexOf(k.top) >= 0 && drauf.indexOf(k.top) < 0) {
          drauf.push(k.top); G.punkte(1, k.x + k.w / 2, k.y - 10 * E, "+1"); G.sfx("tap"); funken(L.cx, L.cy, 8, ["#ffffff", "#ff7fb0", "#ffc531"], 140);
          if (drauf.length === bestellung.length) { G.punkte(2, L.kx + 40 * E, L.ky + L.kh * 0.5, "Danke! +2", "#ff5d8f"); herzen(L.kx + 40 * E, L.ky + L.kh * 0.5, 7); G.sfx("richtig"); setPhase("fertig"); }
        } else { wackelI = k.i; wackelT = 0.4; if (hinweisT <= 0) { G.ansage(drauf.indexOf(k.top) >= 0 ? "Ist schon drauf! 😊" : kunde.n.split(" ")[1] + " möchte etwas anderes 🙂"); hinweisT = 1.4; } }
      }
    }
    function toppingIcon(c, id, x, y, s) {
      if (id === "erdbeere") { c.fillStyle = "#ff4f6d"; c.beginPath(); herz(c, x, y + s * 0.1, s * 0.62); c.fill(); c.fillStyle = "#5fd36b"; c.beginPath(); c.ellipse(x - s * 0.2, y - s * 0.45, s * 0.25, s * 0.12, -0.5, 0, TAU); c.ellipse(x + s * 0.2, y - s * 0.45, s * 0.25, s * 0.12, 0.5, 0, TAU); c.fill(); c.fillStyle = "#fff2a8"; c.fillRect(x - s * 0.2, y, s * 0.08, s * 0.08); c.fillRect(x + s * 0.15, y + s * 0.15, s * 0.08, s * 0.08); }
      else if (id === "zucker") { c.fillStyle = "#e9fbff"; c.beginPath(); c.moveTo(x - s * 0.7, y + s * 0.5); c.quadraticCurveTo(x, y - s * 0.9, x + s * 0.7, y + s * 0.5); c.closePath(); c.fill(); c.strokeStyle = "#9cd9e6"; c.lineWidth = 1.5 * E; c.stroke(); c.fillStyle = "#ffffff"; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(x - s * 0.4 + i * s * 0.2, y - s * 0.6 - (i % 2) * s * 0.2, s * 0.08, 0, TAU); c.fill(); } }
      else if (id === "sahne") { c.fillStyle = "#ffffff"; c.strokeStyle = "#ffd6e7"; c.lineWidth = 1.5 * E; [[0, 0.35, 0.55], [0, 0, 0.42], [0, -0.32, 0.28]].forEach(p => { c.beginPath(); c.arc(x + p[0] * s, y + p[1] * s, p[2] * s, 0, TAU); c.fill(); c.stroke(); }); }
      else { c.fillStyle = id === "rosa" ? "#ff7fb0" : "#fffaf0"; c.beginPath(); c.moveTo(x, y - s * 0.75); c.quadraticCurveTo(x + s * 0.6, y, x + s * 0.5, y + s * 0.3); c.arc(x, y + s * 0.3, s * 0.5, 0, Math.PI); c.quadraticCurveTo(x - s * 0.6, y, x, y - s * 0.75); c.fill(); c.strokeStyle = id === "rosa" ? "#ff5d8f" : "#ffd166"; c.lineWidth = 2 * E; c.stroke(); }
    }
    function waffel(c, x, y, R, farbe) {
      c.save(); c.fillStyle = farbe; c.beginPath();
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5, hx = x + Math.cos(a) * R * 0.5, hy = y + Math.sin(a) * R * 0.5, ca = Math.cos(a + Math.PI / 2), sa = Math.sin(a + Math.PI / 2), s = R * 0.6;
        // Herz gedreht, Spitze zur Mitte
        const P = (px, py) => [hx + px * ca - py * sa, hy + px * sa + py * ca];
        let p = P(0, s * 0.9); c.moveTo(p[0], p[1]);
        let a1 = P(-s * 1.5, s * 0.05), a2 = P(-s * 0.85, -s * 1.05), a3 = P(0, -s * 0.38); c.bezierCurveTo(a1[0], a1[1], a2[0], a2[1], a3[0], a3[1]);
        a1 = P(s * 0.85, -s * 1.05); a2 = P(s * 1.5, s * 0.05); a3 = P(0, s * 0.9); c.bezierCurveTo(a1[0], a1[1], a2[0], a2[1], a3[0], a3[1]); c.closePath();
      }
      c.moveTo(x + R * 0.4, y); c.arc(x, y, R * 0.4, 0, TAU);
      c.fill(); c.clip();
      c.strokeStyle = "rgba(242,154,18,.35)"; c.lineWidth = 3 * E; c.beginPath();
      for (let k = -R; k <= R; k += R * 0.17) { c.moveTo(x + k - R, y - R); c.lineTo(x + k + R, y + R); c.moveTo(x + k + R, y - R); c.lineTo(x + k - R, y + R); }
      c.stroke(); c.restore();
    }
    function belag(c, x, y, R) {
      const zick = (P, farbe, rand) => { c.lineCap = "round"; c.lineJoin = "round"; c.beginPath(); P.forEach((p, i) => i ? c.lineTo(x + p[0] * R, y + p[1] * R) : c.moveTo(x + p[0] * R, y + p[1] * R)); if (rand) { c.strokeStyle = rand; c.lineWidth = 8 * E; c.stroke(); } c.strokeStyle = farbe; c.lineWidth = 5.5 * E; c.stroke(); };
      if (drauf.indexOf("rosa") >= 0) zick(ZICK, "#ff7fb0", "#ffb3d1");
      if (drauf.indexOf("weiss") >= 0) zick(ZACK, "#fffdf5", "#ffe58a");
      if (drauf.indexOf("sahne") >= 0) SAHNE.forEach(p => toppingIcon(c, "sahne", x + p[0] * R, y + p[1] * R, R * 0.3));
      if (drauf.indexOf("erdbeere") >= 0) ERDB.forEach(p => toppingIcon(c, "erdbeere", x + p[0] * R, y + p[1] * R, R * 0.2));
      if (drauf.indexOf("zucker") >= 0) { c.fillStyle = "#ffffff"; ZUCKER.forEach(p => { c.beginPath(); c.arc(x + p[0] * R, y + p[1] * R, 1.8 * E, 0, TAU); c.fill(); }); }
    }
    function kopf(c, k, x, y, r, froh) {
      c.fillStyle = k.f; c.strokeStyle = "#ffffff"; c.lineWidth = 3 * E;
      if (k.o === "katze") { c.beginPath(); c.moveTo(x - r * 0.9, y - r * 0.3); c.lineTo(x - r * 0.65, y - r * 1.15); c.lineTo(x - r * 0.15, y - r * 0.8); c.moveTo(x + r * 0.9, y - r * 0.3); c.lineTo(x + r * 0.65, y - r * 1.15); c.lineTo(x + r * 0.15, y - r * 0.8); c.fill(); }
      if (k.o === "hase") { c.beginPath(); c.ellipse(x - r * 0.4, y - r * 1.15, r * 0.22, r * 0.6, -0.15, 0, TAU); c.ellipse(x + r * 0.4, y - r * 1.15, r * 0.22, r * 0.6, 0.15, 0, TAU); c.fill(); c.fillStyle = "#ffb3d1"; c.beginPath(); c.ellipse(x - r * 0.4, y - r * 1.15, r * 0.1, r * 0.42, -0.15, 0, TAU); c.ellipse(x + r * 0.4, y - r * 1.15, r * 0.1, r * 0.42, 0.15, 0, TAU); c.fill(); c.fillStyle = k.f; }
      if (k.o === "einhorn") { c.fillStyle = "#ffc531"; c.beginPath(); c.moveTo(x - r * 0.18, y - r * 0.85); c.lineTo(x, y - r * 1.6); c.lineTo(x + r * 0.18, y - r * 0.85); c.fill(); c.fillStyle = "#ff9ec4"; c.beginPath(); c.arc(x - r * 0.75, y - r * 0.7, r * 0.3, 0, TAU); c.fill(); c.fillStyle = "#b69cff"; c.beginPath(); c.arc(x + r * 0.75, y - r * 0.7, r * 0.3, 0, TAU); c.fill(); c.fillStyle = k.f; }
      if (k.o === "panda") { c.fillStyle = "#3d6f6c"; c.beginPath(); c.arc(x - r * 0.72, y - r * 0.72, r * 0.3, 0, TAU); c.arc(x + r * 0.72, y - r * 0.72, r * 0.3, 0, TAU); c.fill(); c.fillStyle = k.f; }
      if (k.o === "frosch") { c.beginPath(); c.arc(x - r * 0.48, y - r * 0.78, r * 0.34, 0, TAU); c.arc(x + r * 0.48, y - r * 0.78, r * 0.34, 0, TAU); c.fill(); }
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.stroke();
      if (k.o === "rund") { c.fillStyle = "#ff9a3c"; c.beginPath(); c.moveTo(x - r * 0.18, y + r * 0.05); c.lineTo(x + r * 0.18, y + r * 0.05); c.lineTo(x, y + r * 0.3); c.fill(); }
      const ey = k.o === "frosch" ? y - r * 0.78 : y - r * 0.2, ex = k.o === "frosch" ? r * 0.48 : r * 0.36;
      if (k.o === "panda") { c.fillStyle = "#3d6f6c"; c.beginPath(); c.ellipse(x - ex, ey, r * 0.2, r * 0.25, 0.3, 0, TAU); c.ellipse(x + ex, ey, r * 0.2, r * 0.25, -0.3, 0, TAU); c.fill(); }
      c.fillStyle = k.o === "panda" ? "#ffffff" : "#063b3a";
      if (froh) { c.strokeStyle = c.fillStyle; c.lineWidth = 2.5 * E; c.beginPath(); c.arc(x - ex, ey + r * 0.06, r * 0.12, Math.PI, 0); c.moveTo(x + ex + r * 0.12, ey + r * 0.06); c.arc(x + ex, ey + r * 0.06, r * 0.12, 0, Math.PI, true); c.stroke(); }
      else { c.beginPath(); c.arc(x - ex, ey, r * 0.1, 0, TAU); c.arc(x + ex, ey, r * 0.1, 0, TAU); c.fill(); }
      c.fillStyle = "rgba(255,93,143,.35)"; c.beginPath(); c.arc(x - r * 0.6, y + r * 0.2, r * 0.16, 0, TAU); c.arc(x + r * 0.6, y + r * 0.2, r * 0.16, 0, TAU); c.fill();
      c.strokeStyle = "#063b3a"; c.lineWidth = 2.5 * E; c.beginPath();
      if (froh) { c.fillStyle = "#ff5d8f"; c.arc(x, y + r * 0.32, r * 0.28, 0, Math.PI); c.closePath(); c.fill(); c.stroke(); }
      else { c.arc(x, y + r * 0.3, r * 0.2, 0.3, Math.PI - 0.3); c.stroke(); }
    }
    return {
      id: "waffelhuette", titel: "Waffeln backen", ort: "Waffel-Hütte", icon: "🧇", dauer: 60, sterne: [20, 40],
      intro: "Back Herzwaffeln für deine Gäste! Hol sie raus, wenn sie perfekt golden sind, und leg drauf, was bestellt wurde.",
      wie: "👆 Teig rein · zuklappen · bei Gold rausholen · verzieren",
      layout,
      start() { n = 0; perfektN = 0; kStart = rint(KUNDEN.length); hinweisT = 0; wackelI = -1; neuerKunde(); },
      stats: () => ({ perfekt: perfektN, waffeln: n }),
      update(dt) {
        pt += dt; hinweisT -= dt; wackelT -= dt;
        if (phase === "kommt" && pt > 0.55) setPhase("teig");
        else if (phase === "giessen" && pt > 0.5) setPhase("zu");
        else if (phase === "klappen" && pt > 0.25) setPhase("backen");
        else if (phase === "backen") {
          b += dt / dauerB; dampfT -= dt;
          if (dampfT <= 0) { dampfT = 0.12; dampf(L.cx + rnd(-0.6, 0.6) * L.R, L.cy - L.R * 0.6); }
          if (b >= 1) { b = 1; raus(); }
        }
        else if (phase === "oeffnen" && pt > 0.3) setPhase("deko");
        else if (phase === "fertig" && pt > 1.1) { n++; neuerKunde(); }
      },
      draw(c, t) {
        c.drawImage(bg, 0, 0, W, H);
        const { cx, cy, R } = L;
        // Kunde mit Sprechblase
        const ein = phase === "kommt" ? 1 - Math.min(1, pt / 0.55) : 0, aus = phase === "fertig" ? Math.max(0, (pt - 0.7) / 0.4) : 0;
        const hr = Math.min(L.kh * 0.36, 40 * E), hx = L.kx + hr + 8 * E + (ein + aus) * W * 0.6, hy = L.ky + L.kh * 0.56;
        kopf(c, kunde, hx, hy + Math.sin(t * 3) * 2 * E, hr, phase === "fertig");
        const bx = hx + hr + 14 * E, bw = Math.max(80 * E, L.kx + L.kw - bx), bh = Math.min(L.kh * 0.86, hr * 2.1), byy = hy - bh / 2;
        c.fillStyle = "#ffffff"; c.beginPath(); rr(c, bx, byy, bw, bh, 16 * E); c.moveTo(bx + 2, hy - 8 * E); c.lineTo(bx - 12 * E, hy + 2 * E); c.lineTo(bx + 2, hy + 8 * E); c.fill();
        c.fillStyle = "#0b7a76"; c.font = font(Math.min(15 * E, bh * 0.22), 600); c.textAlign = "left"; c.textBaseline = "top";
        c.fillText(phase === "fertig" ? "Mmmh, danke!" : "Ich möchte:", bx + 12 * E, byy + 7 * E);
        const is = Math.min(bh * 0.28, (bw - 20 * E) / 7);
        for (let i = 0; i < bestellung.length; i++) {
          const ix = bx + 14 * E + is + i * is * 2.5, iy = byy + bh * 0.64;
          toppingIcon(c, bestellung[i], ix, iy, is);
          if (drauf.indexOf(bestellung[i]) >= 0) { c.fillStyle = "#2fae5a"; c.beginPath(); c.arc(ix + is * 0.8, iy + is * 0.5, is * 0.42, 0, TAU); c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 2.5 * E; c.beginPath(); c.moveTo(ix + is * 0.6, iy + is * 0.5); c.lineTo(ix + is * 0.75, iy + is * 0.68); c.lineTo(ix + is * 1.02, iy + is * 0.32); c.stroke(); }
        }
        // Waffeleisen
        let deckel = 0; if (phase === "klappen") deckel = pt / 0.25; else if (phase === "backen") deckel = 1; else if (phase === "oeffnen") deckel = 1 - pt / 0.3;
        deckel = clamp(deckel, 0, 1);
        const zeichneDeckel = () => {
          const dy = lerp(cy - R * 1.22, cy - R * 0.04, deckel), ry = lerp(R * 0.3, R * 1.04, deckel);
          c.fillStyle = "#ffc531"; c.beginPath(); rr(c, cx + R * 1.0, dy - 8 * E, R * 0.55, 16 * E, 8 * E); c.fill();
          c.fillStyle = "#ff5d8f"; c.beginPath(); c.ellipse(cx, dy, R * 1.14, ry * 1.1, 0, 0, TAU); c.fill();
          c.fillStyle = "#ff8fbf"; c.beginPath(); c.ellipse(cx, dy, R * 0.98, ry * 0.94, 0, 0, TAU); c.fill();
          c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = 4 * E; c.beginPath(); c.ellipse(cx, dy, R * 0.75, ry * 0.7, 0, Math.PI * 1.1, Math.PI * 1.5); c.stroke();
          if (deckel > 0.95) { c.fillStyle = "#ffffff"; c.font = font(R * 0.34); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("♥", cx, dy); }
        };
        if (deckel < 0.5) zeichneDeckel();
        c.fillStyle = "rgba(6,59,58,.12)"; c.beginPath(); c.ellipse(cx, cy + R * 1.0, R * 1.15, R * 0.2, 0, 0, TAU); c.fill();
        c.fillStyle = "#16b5b0"; c.beginPath(); c.arc(cx, cy, R * 1.14, 0, TAU); c.fill();
        c.fillStyle = "#c9f6f2"; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fill();
        if (phase === "giessen") { c.fillStyle = FARBEN[0]; c.beginPath(); c.arc(cx, cy, R * 0.9 * Math.min(1, pt / 0.45), 0, TAU); c.fill(); }
        else if (phase !== "kommt" && phase !== "teig") {
          const farbe = FARBEN[Math.round((phase === "zu" ? 0 : b) * 20)];
          if (phase === "fertig" && aus > 0) { c.save(); c.translate(cx, cy); c.scale(1 - aus * 0.6, 1 - aus * 0.6); c.translate(-cx, -cy); }
          waffel(c, cx, cy, R * 0.95, farbe);
          if (phase === "deko" || phase === "fertig") belag(c, cx, cy, R * 0.95);
          if (phase === "fertig" && aus > 0) c.restore();
        }
        if (deckel >= 0.5) zeichneDeckel();
        // Back-Anzeige
        const gx = L.gx, gy = L.gy, gw = L.gw, gh = 22 * E;
        let gr = c.createLinearGradient(gx, 0, gx + gw * 0.55, 0); gr.addColorStop(0, "#fff4c4"); gr.addColorStop(1, "#ffe17a");
        c.fillStyle = "#ffffff"; c.beginPath(); rr(c, gx - 4 * E, gy - 4 * E, gw + 8 * E, gh + 8 * E, gh); c.fill();
        c.save(); c.beginPath(); rr(c, gx, gy, gw, gh, gh / 2); c.clip();
        c.fillStyle = gr; c.fillRect(gx, gy, gw * 0.55, gh);
        const inZone = phase === "backen" && b >= 0.55 && b < 0.8;
        c.fillStyle = inZone ? (Math.sin(t * 16) > 0 ? "#ffd75e" : "#ffc531") : "#ffc531"; c.fillRect(gx + gw * 0.55, gy, gw * 0.25, gh);
        c.fillStyle = "#ff9a3c"; c.fillRect(gx + gw * 0.8, gy, gw * 0.2, gh);
        c.fillStyle = "#ffffff"; c.font = font(gh * 0.7); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("★ ★", gx + gw * 0.675, gy + gh / 2 + 1);
        c.restore();
        const nb = phase === "backen" ? b : phase === "deko" || phase === "oeffnen" || phase === "fertig" ? letzteB : 0, nx = gx + gw * nb;
        c.fillStyle = "#0b7a76"; c.beginPath(); c.moveTo(nx - 9 * E, gy - 12 * E); c.lineTo(nx + 9 * E, gy - 12 * E); c.lineTo(nx, gy + 2 * E); c.fill();
        c.fillStyle = "#ffffff"; c.fillRect(nx - 2 * E, gy, 4 * E, gh);
        c.fillStyle = "#3d6f6c"; c.font = font(13 * E, 600); c.textBaseline = "top";
        c.fillText("zu hell", gx + gw * 0.27, gy + gh + 6 * E); c.fillStyle = "#e0a325"; c.fillText("perfekt!", gx + gw * 0.675, gy + gh + 6 * E); c.fillStyle = "#ff7a2a"; c.fillText("knusprig", gx + gw * 0.9, gy + gh + 6 * E);
        // Knöpfe
        for (let i = 0; i < knoepfe.length; i++) {
          const k = knoepfe[i], wx = (k.art === "top" && k.i === wackelI && wackelT > 0) ? Math.sin(wackelT * 40) * 5 * E : 0;
          const erledigt = k.art === "top" && drauf.indexOf(k.top) >= 0;
          c.fillStyle = k.s; c.beginPath(); rr(c, k.x + wx, k.y + 4 * E, k.w, k.h, 16 * E); c.fill();
          c.fillStyle = erledigt ? "#e6faf3" : k.f; c.beginPath(); rr(c, k.x + wx, k.y, k.w, k.h, 16 * E); c.fill();
          c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = k.tf;
          if (k.art === "top") {
            toppingIcon(c, k.top, k.x + wx + k.w / 2, k.y + k.h * 0.38, Math.min(k.w, k.h) * 0.24);
            c.font = font(Math.min(12.5 * E, k.w * 0.17), 600); c.fillText(k.txt, k.x + wx + k.w / 2, k.y + k.h * 0.82);
          } else { c.font = font(Math.min(26 * E, k.h * 0.4)); c.fillText(k.txt, k.x + k.w / 2, k.y + k.h / 2 + 1); }
        }
      },
      down(x, y) { for (let i = 0; i < knoepfe.length; i++) { const k = knoepfe[i]; if (x >= k.x && x <= k.x + k.w && y >= k.y - 6 * E && y <= k.y + k.h + 8 * E) { druck(k); return; } } },
      taste(k) { if ((k === " " || k === "enter") && knoepfe.length === 1) druck(knoepfe[0]); if (k >= "1" && k <= "5" && phase === "deko") druck(knoepfe[+k - 1]); },
      debug: () => ({ phase, b, bestellung, drauf, knoepfe, perfektN })
    };
  })());

  // ======================================================================
  // 4) Jugendstilbad: Bahnen schwimmen
  // ======================================================================
  spiel((function () {
    const objs = []; for (let i = 0; i < 48; i++) objs.push({ an: false, lane: 0, y: 0, art: 0, f: 0, ph: 0 });
    const NUDEL = ["#ff7fb0", "#7be08a", "#ffd166", "#b69cff"];
    const L = { x0: 0, x1: 0, lw: 0, sy: 0, P: 40 };
    let bg = null, wasser = null, lane = 1, sx = 0, scroll = 0, dist = 0, langsam = 0, blink = 0, combo = 0, bahn = 1, bahnT = 0, kette = 0, ketteLane = 0, blaseT = 0, ringe = 0, getroffen = false;
    const laneX = l => L.x0 + L.lw * (l + 0.5);
    function layout() {
      const breit = W > H * 1.15, pw = breit ? Math.min(W * 0.52, H * 1.3) : W * 0.86;
      L.x0 = Math.round((W - pw) / 2); L.x1 = L.x0 + pw; L.lw = pw / 3; L.sy = H - SAFE.b - Math.max(84 * E, H * 0.17); L.P = Math.round(44 * E);
      sx = laneX(lane);
      bg = hintergrund(); wasser = wasserSpr();
    }
    function hintergrund() {
      const [cn, c] = off(W, H);
      c.fillStyle = "#fff6dc"; c.fillRect(0, 0, W, H);
      const seiten = [[0, L.x0 - 10 * E], [L.x1 + 10 * E, W]];
      seiten.forEach(([a, z]) => {
        const w = z - a; if (w < 6) return;
        if (w < 60 * E) { // schmale Mosaik-Bordüre
          for (let y = 0, i = 0; y < H; y += 12 * E, i++) for (let x = a, j = 0; x < z; x += 12 * E, j++) { c.fillStyle = (i + j) % 3 === 0 ? "#16b5b0" : (i + j) % 3 === 1 ? "#ffc531" : "#ffffff"; c.fillRect(x + 1, y + 1, 10 * E, 10 * E); }
          return;
        }
        // Jugendstil: Bögen, Blumen und geschwungene Goldlinien
        const mx = (a + z) / 2, bw = Math.min(w * 0.7, 120 * E);
        for (let y = G.oben + 20 * E, i = 0; y < H + 60 * E; y += bw * 1.35, i++) {
          c.fillStyle = "#c9f6f2"; c.beginPath(); c.moveTo(mx - bw / 2, y + bw); c.lineTo(mx - bw / 2, y + bw * 0.5); c.arc(mx, y + bw * 0.5, bw / 2, Math.PI, 0); c.lineTo(mx + bw / 2, y + bw); c.closePath(); c.fill();
          c.strokeStyle = "#16b5b0"; c.lineWidth = 4 * E; c.stroke();
          c.strokeStyle = "#ffc531"; c.lineWidth = 3 * E; c.beginPath(); c.moveTo(mx, y + bw); c.bezierCurveTo(mx - bw * 0.3, y + bw * 0.75, mx + bw * 0.3, y + bw * 0.55, mx, y + bw * 0.32); c.stroke();
          for (let k = 0; k < 6; k++) { const an = k * TAU / 6; c.fillStyle = k % 2 ? "#ff9ec4" : "#ffc531"; c.beginPath(); c.ellipse(mx + Math.cos(an) * 7 * E, y + bw * 0.3 + Math.sin(an) * 7 * E, 6 * E, 3.5 * E, an, 0, TAU); c.fill(); }
          c.fillStyle = "#ffffff"; c.beginPath(); c.arc(mx, y + bw * 0.3, 4 * E, 0, TAU); c.fill();
          c.fillStyle = "#16b5b0"; c.beginPath(); c.ellipse(a + 8 * E, y + bw * 1.15, 4 * E, 7 * E, 0, 0, TAU); c.ellipse(z - 8 * E, y + bw * 1.15, 4 * E, 7 * E, 0, 0, TAU); c.fill();
        }
        c.fillStyle = "#ffc531"; c.fillRect(a < 1 ? z - 5 * E : a, 0, 5 * E, H);
      });
      // Beckenrand
      c.fillStyle = "#ffffff"; c.fillRect(L.x0 - 10 * E, 0, 10 * E, H); c.fillRect(L.x1, 0, 10 * E, H);
      c.fillStyle = "#ffc531"; c.fillRect(L.x0 - 3 * E, 0, 3 * E, H); c.fillRect(L.x1, 0, 3 * E, H);
      return cn;
    }
    function wasserSpr() {
      const w = L.x1 - L.x0, P = L.P, h = H + P, [cn, c] = off(w, h);
      c.fillStyle = "#3fd4dc"; c.fillRect(0, 0, w, h);
      c.fillStyle = "#33c3cf"; for (let l = 0; l < 3; l++) c.fillRect(L.lw * (l + 0.5) - 5 * E, 0, 10 * E, h);
      c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = 2 * E;
      for (let y = 0; y < h; y += P) { c.beginPath(); c.moveTo(0, y + P * 0.3); c.bezierCurveTo(w * 0.25, y, w * 0.5, y + P * 0.6, w * 0.75, y + P * 0.2); c.lineTo(w, y + P * 0.4); c.stroke(); }
      const F = ["#ffc531", "#ffffff", "#ff7fb0", "#ffffff"];
      for (let l = 1; l < 3; l++) for (let y = 0, i = 0; y < h; y += P / 4, i++) { c.fillStyle = F[i % 4]; c.beginPath(); c.arc(L.lw * l, y + P / 8, 4.2 * E, 0, TAU); c.fill(); }
      return cn;
    }
    function dazu(l, art) {
      for (let i = 0; i < objs.length; i++) { const o = objs[i]; if (o.an) continue; o.an = true; o.lane = l; o.y = -30 * E; o.art = art; o.f = rint(NUDEL.length); o.ph = Math.random() * TAU; return; }
    }
    function reihe() {
      const pr = G.prog;
      if (kette > 0) { dazu(ketteLane, Math.random() < 0.07 ? 3 : 0); kette--; return; }
      const r = Math.random();
      if (r < 0.32) { ketteLane = rint(3); kette = 2 + rint(2); dazu(ketteLane, 0); }
      else if (r < 0.64) { const nl = rint(3); dazu(nl, 2); dazu((nl + 1 + rint(2)) % 3, Math.random() < 0.6 ? 0 : 1); }
      else if (r < 0.8 && pr > 0.25) { const frei = rint(3); for (let l = 0; l < 3; l++) if (l !== frei) dazu(l, 2); dazu(frei, Math.random() < 0.2 ? 3 : 0); }
      else { const a = rint(3); dazu(a, 1); if (Math.random() < 0.5) dazu((a + 1 + rint(2)) % 3, 1); }
    }
    function schwimmer(c, t) {
      const s = E * 1.05, x = sx, y = L.sy, st = t * 6;
      if (blink > 0 && Math.floor(blink * 10) % 2) c.globalAlpha = 0.45;
      c.fillStyle = "#f6d0aa";
      c.beginPath(); c.ellipse(x - 6 * s + Math.sin(st * 2.3) * 3 * s, y + 30 * s, 4 * s, 9 * s, 0, 0, TAU); c.ellipse(x + 6 * s - Math.sin(st * 2.3) * 3 * s, y + 30 * s, 4 * s, 9 * s, 0, 0, TAU); c.fill();
      c.fillStyle = "#ff5d8f"; c.beginPath(); c.ellipse(x, y + 4 * s, 13 * s, 23 * s, 0, 0, TAU); c.fill();
      c.fillStyle = "#ffffff"; c.fillRect(x - 13 * s, y + 6 * s, 26 * s, 3 * s);
      c.strokeStyle = "#f6d0aa"; c.lineWidth = 7 * s; c.lineCap = "round";
      const a1 = Math.sin(st), a2 = Math.sin(st + Math.PI);
      c.beginPath(); c.moveTo(x - 11 * s, y - 10 * s); c.lineTo(x - 15 * s - a1 * 4 * s, y - 10 * s - a1 * 24 * s); c.moveTo(x + 11 * s, y - 10 * s); c.lineTo(x + 15 * s + a2 * 4 * s, y - 10 * s - a2 * 24 * s); c.stroke();
      c.fillStyle = "#ffc531"; c.beginPath(); c.arc(x, y - 22 * s, 11 * s, 0, TAU); c.fill();
      c.strokeStyle = "#16b5b0"; c.lineWidth = 3 * s; c.beginPath(); c.arc(x, y - 22 * s, 10 * s, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      c.fillStyle = "#ffffff"; c.beginPath(); c.arc(x - 4 * s, y - 26 * s, 3 * s, 0, TAU); c.fill();
      c.globalAlpha = 1;
    }
    return {
      id: "jugendstilbad", titel: "Bahnen schwimmen", ort: "Jugendstilbad", icon: "🏊", dauer: 45, sterne: [28, 56],
      intro: "Schwimm deine Bahnen im Jugendstilbad! Sammle goldene Ringe und weiche den bunten Schwimmnudeln aus.",
      wie: "👆 Links oder rechts tippen zum Bahn wechseln",
      layout,
      start() { for (let i = 0; i < objs.length; i++) objs[i].an = false; lane = 1; sx = laneX(1); scroll = 0; dist = 0; langsam = 0; blink = 0; combo = 0; bahn = 1; bahnT = 0; kette = 0; ringe = 0; getroffen = false; G.extra("🏊 Bahn 1 von 4"); },
      stats: () => ({ ringe }),
      update(dt) {
        const v = H * (0.34 + 0.26 * G.prog) * (langsam > 0 ? 0.55 : 1), gap = Math.max(105 * E, H * 0.22);
        langsam -= dt; blink -= dt; scroll += v * dt; dist += v * dt;
        if (dist >= gap) { dist -= gap; reihe(); }
        sx += (laneX(lane) - sx) * Math.min(1, dt * 14);
        blaseT -= dt; if (blaseT <= 0) { blaseT = 0.07; blase(sx + rnd(-10, 10) * E, L.sy + 34 * E); }
        bahnT += dt;
        if (bahnT >= 11.25 && bahn < 4) { bahnT = 0; bahn++; G.punkte(3, W / 2, H * 0.4, "Wende! +3", "#16b5b0"); G.ansage("Wende! Bahn " + bahn + " 🏊"); G.sfx("glocke"); G.extra("🏊 Bahn " + bahn + " von 4"); }
        const meineL = clamp(Math.round((sx - L.x0 - L.lw / 2) / L.lw), 0, 2);
        for (let i = 0; i < objs.length; i++) {
          const o = objs[i]; if (!o.an) continue;
          o.y += v * dt;
          if (o.y > H + 40 * E) { o.an = false; continue; }
          if (o.lane !== meineL) continue;
          const dy = Math.abs(o.y - L.sy + 6 * E), ox = laneX(o.lane);
          if (o.art === 2) {
            if (dy < 20 * E && blink <= 0) { blink = 1.2; langsam = 0.9; combo = 0; G.sfx("boing"); G.ansage(getroffen ? "Boing! 🙂" : "Boing! Weich den Nudeln aus 🙂"); getroffen = true; funken(ox, o.y, 8, [NUDEL[o.f], "#ffffff"], 120); }
          } else if (dy < 30 * E) {
            o.an = false; combo++;
            if (o.art === 3) { G.punkte(5, ox, o.y - 20 * E, "+5 Quietsche-Ente!", "#ff9a3c"); G.sfx("quak"); funken(ox, o.y, 14, ["#ffd84d", "#ffffff", "#ff9a3c"], 180); }
            else { if (o.art === 0) ringe++; G.punkte(1, ox, o.y - 20 * E, "+1"); G.sfx(o.art === 0 ? "muenze" : "plumps"); funken(ox, o.y, 5, o.art === 0 ? ["#ffc531", "#fff2a8"] : ["#ffffff", "#bff6ff"], 110); }
            if (combo > 0 && combo % 10 === 0) { G.punkte(3, ox, o.y - 46 * E, "Super-Schwimmer! +3", "#ff5d8f"); G.sfx("geheim"); }
          }
        }
      },
      draw(c, t) {
        c.drawImage(bg, 0, 0, W, H);
        const w = L.x1 - L.x0, oy = L.P - (scroll % L.P);
        c.drawImage(wasser, 0, Math.floor(oy * DPR), Math.ceil(w * DPR), Math.floor(H * DPR), L.x0, 0, w, H);
        for (let i = 0; i < objs.length; i++) {
          const o = objs[i]; if (!o.an) continue;
          const x = laneX(o.lane), y = o.y, b = Math.sin(t * 4 + o.ph);
          if (o.art === 0) { c.strokeStyle = "#ffc531"; c.lineWidth = 7 * E; c.beginPath(); c.ellipse(x, y, 14 * E, 12 * E + b * 1.5 * E, 0, 0, TAU); c.stroke(); c.strokeStyle = "#fff2a8"; c.lineWidth = 2 * E; c.beginPath(); c.ellipse(x, y, 14 * E, 12 * E + b * 1.5 * E, 0, Math.PI * 1.1, Math.PI * 1.6); c.stroke(); }
          else if (o.art === 1) { c.fillStyle = "rgba(255,255,255,.35)"; c.strokeStyle = "#ffffff"; c.lineWidth = 2.5 * E; c.beginPath(); c.arc(x, y, 12 * E + b * E, 0, TAU); c.fill(); c.stroke(); c.fillStyle = "#ffffff"; c.beginPath(); c.arc(x - 4 * E, y - 4 * E, 3 * E, 0, TAU); c.fill(); }
          else if (o.art === 3) { c.fillStyle = "#ffd84d"; c.beginPath(); c.ellipse(x, y + 4 * E, 15 * E, 11 * E, 0, 0, TAU); c.arc(x + 6 * E, y - 7 * E, 8 * E, 0, TAU); c.fill(); c.fillStyle = "#ff9a3c"; c.beginPath(); c.ellipse(x + 15 * E, y - 6 * E, 5 * E, 2.6 * E, 0, 0, TAU); c.fill(); c.fillStyle = "#063b3a"; c.beginPath(); c.arc(x + 8 * E, y - 9 * E, 1.7 * E, 0, TAU); c.fill(); }
          else { const nw = L.lw * 0.82, nh = 18 * E; c.save(); c.translate(x, y); c.rotate(b * 0.05); c.fillStyle = NUDEL[o.f]; c.beginPath(); rr(c, -nw / 2, -nh / 2, nw, nh, nh / 2); c.fill(); c.fillStyle = "rgba(255,255,255,.45)"; c.beginPath(); rr(c, -nw / 2 + 6 * E, -nh / 2 + 3 * E, nw - 12 * E, nh * 0.28, nh * 0.14); c.fill(); c.fillStyle = "rgba(255,255,255,.6)"; c.beginPath(); c.arc(-nw / 2 + nh / 2, 0, nh * 0.2, 0, TAU); c.arc(nw / 2 - nh / 2, 0, nh * 0.2, 0, TAU); c.fill(); c.restore(); }
        }
        schwimmer(c, t);
      },
      down(x) { const alt = lane; lane = clamp(lane + (x < W / 2 ? -1 : 1), 0, 2); if (lane !== alt) G.sfx("tap"); },
      taste(k) { if (k === "arrowleft") lane = Math.max(0, lane - 1); if (k === "arrowright") lane = Math.min(2, lane + 1); },
      debug: () => ({ lane, objs, L, sx })
    };
  })());

  // ======================================================================
  // 5) Restaurant Bonami: Kellner-Profi (DOM)
  // ======================================================================
  spiel((function () {
    const GERICHTE = [{ id: "pizza", e: "🍕", n: "Pizza" }, { id: "nudeln", e: "🍝", n: "Nudeln" }, { id: "salat", e: "🥗", n: "Salat" }, { id: "eis", e: "🍨", n: "Eisbecher" }, { id: "saft", e: "🧃", n: "Saft" }, { id: "kuchen", e: "🍰", n: "Kuchen" }];
    const GAESTE = [{ e: "🐱", n: "Katze Mia" }, { e: "🐰", n: "Hase Hoppel" }, { e: "🐸", n: "Frosch Fritz" }, { e: "🦄", n: "Einhorn Luna" }, { e: "🐼", n: "Panda Pino" }, { e: "🐧", n: "Pinguin Paul" }, { e: "🐨", n: "Koala Kim" }, { e: "🐯", n: "Tiger Toni" }];
    const tische = [];
    let wahl = -1, gastNr = 0, serviert = 0, hinweisT = 0, el = null, tablettEl = null;
    const gEmoji = id => { for (let i = 0; i < GERICHTE.length; i++) if (GERICHTE[i].id === id) return GERICHTE[i].e; return ""; };

    function bauen() {
      const d = domEbene;
      d.innerHTML = `<div class="kl"><div class="kl-tische">${[0, 1, 2].map(i => `<button class="kl-tisch" data-i="${i}" aria-label="Tisch ${i + 1}"><span class="kl-gast"></span><span class="kl-blase"></span><span class="kl-geduld"><i></i></span><span class="kl-herzen"></span></button>`).join("")}</div>
        <div class="kl-tablett"><b>Tablett</b><span class="kl-auf"></span></div>
        <div class="kl-menue">${GERICHTE.map(g => `<button class="kl-gericht" data-g="${g.id}"><i>${g.e}</i><small>${g.n}</small></button>`).join("")}</div></div>`;
      el = d.querySelector(".kl"); tablettEl = d.querySelector(".kl-auf");
      tische.length = 0;
      d.querySelectorAll(".kl-tisch").forEach((b, i) => {
        tische.push({ b, gast: b.querySelector(".kl-gast"), blase: b.querySelector(".kl-blase"), bar: b.querySelector(".kl-geduld i"), herzEl: b.querySelector(".kl-herzen"), g: null, leer: 0.3 + i * 1.4, zust: "leer", zt: 0, barW: -1, herzN: -1 });
        b.addEventListener("pointerdown", e => { e.preventDefault(); if (!G.laeuft()) return; if (tische[i].g && tische[i].zust === "wartet") { wahl = i; G.sfx("tap"); anzeigen(); } });
      });
      d.querySelectorAll(".kl-gericht").forEach(b => b.addEventListener("pointerdown", e => { e.preventDefault(); if (G.laeuft()) gericht(b.dataset.g, b); }));
    }
    function neuerGast(t) {
      const pr = G.prog, anz = pr < 0.25 ? 1 + rint(2) : pr < 0.6 ? 2 : 2 + rint(2);
      const best = []; for (let i = 0; i < anz; i++) best.push(GERICHTE[rint(GERICHTE.length)].id);
      t.g = { wer: GAESTE[(gastNr++) % GAESTE.length], best, ok: best.map(() => false), geduld: 1, P: lerp(18, 12, pr) };
      t.zust = "wartet"; t.zt = 0; t.barW = -1; t.herzN = -1;
      t.gast.textContent = t.g.wer.e; t.b.classList.remove("froh", "geht"); t.b.classList.add("da");
      G.sfx("tap");
      if (wahl < 0 || !tische[wahl].g || tische[wahl].zust !== "wartet") waehle();
      anzeigen();
    }
    function waehle() {
      wahl = -1; let min = 9;
      for (let i = 0; i < tische.length; i++) { const t = tische[i]; if (t.g && t.zust === "wartet" && t.g.geduld < min) { min = t.g.geduld; wahl = i; } }
    }
    function blaseHtml(t) {
      if (!t.g) return "";
      if (t.zust === "froh") return "<em>Danke! 💖</em>";
      if (t.zust === "geht") return "<em>Ich komme später wieder 🙂</em>";
      return t.g.best.map((id, k) => `<i class="${t.g.ok[k] ? "ok" : ""}">${gEmoji(id)}</i>`).join("");
    }
    function anzeigen() {
      for (let i = 0; i < tische.length; i++) { const t = tische[i]; t.blase.innerHTML = blaseHtml(t); t.b.classList.toggle("wahl", i === wahl); }
      const t = wahl >= 0 ? tische[wahl] : null;
      tablettEl.innerHTML = t && t.g ? t.g.best.map((id, k) => t.g.ok[k] ? `<i>${gEmoji(id)}</i>` : "").join("") || `<small>Tipp die Gerichte für ${t.g.wer.n.split(" ")[1]} an!</small>` : "<small>Gleich kommen Gäste …</small>";
    }
    function gericht(id, knopf) {
      const t = wahl >= 0 ? tische[wahl] : null;
      let k = -1;
      if (t && t.g && t.zust === "wartet") for (let j = 0; j < t.g.best.length; j++) if (t.g.best[j] === id && !t.g.ok[j]) { k = j; break; }
      if (k < 0) {
        knopf.classList.remove("wackel"); void knopf.offsetWidth; knopf.classList.add("wackel");
        if (hinweisT <= 0) { G.ansage(t && t.g ? t.g.wer.n.split(" ")[1] + " möchte etwas anderes 🙂" : "Warte kurz auf Gäste 🙂"); hinweisT = 1.5; }
        return;
      }
      t.g.ok[k] = true; G.sfx("tap");
      const r = knopf.getBoundingClientRect(), o = ov.getBoundingClientRect();
      funken(r.left - o.left + r.width / 2, r.top - o.top, 5, ["#ffc531", "#ffffff"], 90);
      if (t.g.ok.every(Boolean)) servieren(t); else anzeigen();
    }
    function servieren(t) {
      const h = Math.max(1, Math.ceil(t.g.geduld * 3)), n = 2 * t.g.best.length + h;
      const r = t.b.getBoundingClientRect(), o = ov.getBoundingClientRect(), x = r.left - o.left + r.width / 2, y = r.top - o.top + r.height * 0.4;
      G.punkte(n, x, y, "+" + n + " 💖", "#ff5d8f"); herzen(x, y, 6 + h * 2); G.sfx("richtig");
      serviert++; if (serviert % 5 === 0) G.ansage(serviert + " Gäste glücklich! 🌟");
      G.extra("🍽️ " + serviert + " serviert");
      t.zust = "froh"; t.zt = 0; t.b.classList.add("froh"); t.gast.textContent = "😍";
      waehle(); anzeigen();
    }
    return {
      id: "restaurant_bonamia", titel: "Kellner-Profi", ort: "Restaurant Bonami", icon: "🍽️", dauer: 50, sterne: [40, 85], dom: true,
      intro: "Im Restaurant Bonami warten hungrige Gäste! Tipp die richtigen Gerichte an – das Tablett wird automatisch serviert.",
      wie: "👆 Gast antippen · passende Gerichte antippen",
      start() { bauen(); wahl = -1; gastNr = rint(GAESTE.length); serviert = 0; hinweisT = 0; anzeigen(); G.extra(""); },
      stats: () => ({ gaeste: serviert }),
      update(dt) {
        hinweisT -= dt; let neuWahl = false;
        for (let i = 0; i < tische.length; i++) {
          const t = tische[i];
          if (t.zust === "leer") { t.leer -= dt; if (t.leer <= 0) neuerGast(t); continue; }
          t.zt += dt;
          if (t.zust === "wartet") {
            t.g.geduld -= dt / t.g.P;
            const bw = Math.round(clamp(t.g.geduld, 0, 1) * 100);
            if (bw !== t.barW) { t.barW = bw; t.bar.style.transform = "scaleX(" + (bw / 100) + ")"; t.bar.style.background = bw > 55 ? "#7be08a" : bw > 25 ? "#ffc531" : "#ff8fbf"; }
            const hn = Math.max(0, Math.ceil(t.g.geduld * 3));
            if (hn !== t.herzN) { t.herzN = hn; t.herzEl.textContent = "💖".repeat(hn) + "🤍".repeat(3 - hn); }
            if (t.g.geduld <= 0) { t.zust = "geht"; t.zt = 0; t.b.classList.add("geht"); t.gast.textContent = "🙂"; if (wahl === i) neuWahl = true; t.blase.innerHTML = blaseHtml(t); }
          } else if ((t.zust === "froh" && t.zt > 1.0) || (t.zust === "geht" && t.zt > 1.4)) {
            t.zust = "leer"; t.g = null; t.leer = 0.8; t.b.classList.remove("da", "froh", "geht", "wahl"); t.gast.textContent = ""; t.blase.innerHTML = ""; t.herzEl.textContent = ""; t.bar.style.transform = "scaleX(0)";
          }
        }
        if (neuWahl) { waehle(); anzeigen(); }
      },
      debug: () => ({ tische, wahl, serviert })
    };
  })());

  // ======================================================================
  // Rahmen: Fenster, Schleife, Karten
  // ======================================================================
  function baue() {
    if (ov) return;
    ov = document.createElement("div"); ov.id = "mspiel"; ov.hidden = true;
    ov.innerHTML = `<div id="ms-dom"></div><canvas id="ms-cv"></canvas>
      <div id="ms-hud"><button id="ms-pause" aria-label="Pause">⏸</button><div id="ms-zeit"><i></i><b id="ms-sek">40</b></div><span id="ms-extra" hidden></span><b id="ms-pkt">★ 0</b></div>
      <div id="ms-ansage"></div><div id="ms-karte" hidden><div class="ms-box"></div></div>`;
    document.body.appendChild(ov);
    probe = document.createElement("div");
    probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.appendChild(probe);
    cv = ov.querySelector("#ms-cv"); ctx = cv.getContext("2d"); domEbene = ov.querySelector("#ms-dom");
    hudPkt = ov.querySelector("#ms-pkt"); hudZeit = ov.querySelector("#ms-zeit i"); hudSek = ov.querySelector("#ms-sek"); hudExtra = ov.querySelector("#ms-extra");
    karte = ov.querySelector("#ms-karte"); karteBox = karte.querySelector(".ms-box"); ansageEl = ov.querySelector("#ms-ansage");
    ov.querySelector("#ms-pause").addEventListener("click", () => pause());
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener("pointerdown", e => { e.preventDefault(); if (!G.laeuft() || !akt || akt.dom) return; try { cv.setPointerCapture(e.pointerId); } catch (x) { } const [x, y] = pos(e); akt.down && akt.down(x, y); });
    cv.addEventListener("pointermove", e => { if (!G.laeuft() || !akt || akt.dom || !akt.move || !(e.buttons || e.pointerType === "touch")) return; const [x, y] = pos(e); akt.move(x, y); });
    ov.addEventListener("contextmenu", e => e.preventDefault());
    addEventListener("resize", () => { if (zustand !== "aus") groesse(); });
    addEventListener("keydown", e => {
      if (zustand === "aus") return;
      const k = (e.key || "").toLowerCase();
      if (k === "escape" || k === "p") { if (zustand === "lauf") { e.preventDefault(); pause(); } return; }
      if (zustand === "lauf" && G.laeuft() && akt.taste) { e.preventDefault(); akt.taste(k); }
    });
    document.addEventListener("visibilitychange", () => {
      if (zustand === "aus") return;
      if (document.hidden) { if (zustand === "lauf") pause(); }
      else if (zustand !== "pause") schleife();
    });
  }
  function groesse() {
    W = ov.clientWidth || innerWidth; H = ov.clientHeight || innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    if (W * H * DPR * DPR > 2.4e6) DPR = Math.max(1, Math.sqrt(2.4e6 / (W * H)));
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    E = clamp(Math.min(W, H) / 400, 0.72, 1.6);
    try { const cs = getComputedStyle(probe); SAFE.t = parseFloat(cs.paddingTop) || 0; SAFE.r = parseFloat(cs.paddingRight) || 0; SAFE.b = parseFloat(cs.paddingBottom) || 0; SAFE.l = parseFloat(cs.paddingLeft) || 0; } catch (e) { }
    if (akt && akt.layout) akt.layout();
  }
  function schleife() { if (!raf && zustand !== "aus" && zustand !== "pause" && !document.hidden) { last = 0; raf = requestAnimationFrame(schritt); } }
  function schritt(now) {
    raf = 0;
    if (zustand === "aus" || zustand === "pause" || document.hidden) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; zeitT += dt;
    if (zustand === "lauf") {
      if (bereitT > 0) bereitT -= dt;
      else { rest -= dt; gespielt += dt; akt.update(dt); if (rest <= 0) { rest = 0; ende(true); } }
    }
    teileUpdate(dt);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (akt.dom) ctx.clearRect(0, 0, W, H); else akt.draw(ctx, zeitT);
    teileZeichnen(ctx); popsZeichnen(ctx, dt);
    hudUpdate();
    raf = requestAnimationFrame(schritt);
  }
  function hudUpdate() {
    if (punkte !== pktAnz) { pktAnz = punkte; hudPkt.textContent = "★ " + punkte; }
    const zr = Math.round(clamp(rest / akt.dauer, 0, 1) * 300);
    if (zr !== zeitAnz) { zeitAnz = zr; hudZeit.style.transform = "scaleX(" + (zr / 300) + ")"; }
    const sk = Math.ceil(rest);
    if (sk !== sekAnz) { sekAnz = sk; hudSek.textContent = sk; ov.classList.toggle("knapp", zustand === "lauf" && sk <= 5 && sk > 0); }
  }
  function karteZeigen(html) { karteBox.innerHTML = html; karte.hidden = false; karteBox.scrollTop = 0; }
  const karteZu = () => { karte.hidden = true; };
  const ortName = def => def.ort;
  function stand() {
    const S = api && api.S; if (!S) return null;
    if (!S.minispiele || typeof S.minispiele !== "object") S.minispiele = {};
    const M = S.minispiele; ["best", "sterne", "runden"].forEach(k => { if (!M[k] || typeof M[k] !== "object") M[k] = {}; });
    return M;
  }
  const sterneHtml = (n, gross) => `<span class="ms-st${gross ? " gross" : ""}">${[1, 2, 3].map(i => `<i class="${i <= n ? "an" : ""}" style="animation-delay:${0.15 + i * 0.22}s">★</i>`).join("")}</span>`;

  function intro() {
    zustand = "intro"; const M = stand(), def = akt;
    const best = M ? M.best[def.id] || 0 : 0, st = M ? M.sterne[def.id] || 0 : 0;
    karteZeigen(`<div class="ms-icon">${def.icon}</div><h2>${def.titel}</h2><p class="leise ms-ort">${ortName(def)}</p>
      <p>${def.intro}</p><p class="ms-wie">${def.wie}</p>
      ${best ? `<p class="leise">Dein Rekord: <b>${best}</b> Punkte ${sterneHtml(st)}</p>` : `<p class="leise">${def.dauer} Sekunden · ★★ ab ${def.sterne[0]} · ★★★ ab ${def.sterne[1]} Punkten</p>`}
      <div class="ms-knoepfe"><button class="knopf gold gross" id="ms-los">Los geht's! ▶</button><button class="knopf hell" id="ms-zurueck">Zurück</button></div>`);
    karteBox.querySelector("#ms-los").onclick = los;
    karteBox.querySelector("#ms-zurueck").onclick = schliessen;
  }
  function los() {
    karteZu(); punkte = 0; pktAnz = -1; rest = akt.dauer; gespielt = 0; letztesErgebnis = null; G.extra("");
    akt.start(); zustand = "lauf"; bereitT = 0.9; G.ansage("Fertig … los! 🏁"); G.sfx("pfeife"); schleife();
  }
  function pause() {
    if (zustand !== "lauf") return;
    zustand = "pause"; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    karteZeigen(`<div class="ms-icon">⏸</div><h2>Pause</h2><p>Kurz verschnaufen! Es geht weiter, wenn du bereit bist.</p>
      <div class="ms-knoepfe"><button class="knopf gold gross" id="ms-weiter">Weiter ▶</button><button class="knopf hell" id="ms-aufhoeren">Aufhören</button></div>`);
    karteBox.querySelector("#ms-weiter").onclick = () => { karteZu(); zustand = "lauf"; bereitT = 0.5; schleife(); };
    karteBox.querySelector("#ms-aufhoeren").onclick = () => { karteZu(); zustand = "lauf"; ende(false); schleife(); };
  }
  function belohnung(sterne, anteil) {
    if (!api || !api.S || sterne <= 0) return 0;
    const S = api.S, e = api.einkommen ? api.einkommen() : 0, st = S.stufe || 1;
    return rund(Math.max(sterne * (10 + st * 2), e * (0.8 + 0.6 * sterne)) * anteil);
  }
  // Aufträge („Challenges“) melden – gibt zurück, ob dadurch ein Auftrag fertig wurde
  const AUFTRAG = { tennisplatz: ["ms_tennis", "rally", true], waffelhuette: ["ms_waffel", "perfekt"], jugendstilbad: ["ms_schwimm", "ringe"], restaurant_bonamia: ["ms_kellner", "gaeste"], kino: ["ms_popcorn", "popcorn"] };
  function auftragMelden(st) {
    const a = AUFTRAG[akt.id]; if (!a || !api || !api.S || !api.ereignis || !Array.isArray(api.S.auftraege)) return null;
    const wert = st[a[1]] || 0; if (!wert) return null;
    const vorher = api.S.auftraege.filter(x => x.typ === a[0] && x.stand < x.ziel);
    try { api.ereignis(a[0], wert, !!a[2]); } catch (e) { return null; }
    return vorher.find(x => x.stand >= x.ziel) || null;
  }
  function ende(voll) {
    zustand = "ende";
    const def = akt, s = punkte <= 0 ? 0 : 1 + (punkte >= def.sterne[0] ? 1 : 0) + (punkte >= def.sterne[1] ? 1 : 0);
    const anteil = voll ? 1 : clamp(gespielt / def.dauer, 0, 1), lohn = belohnung(s, anteil), M = stand();
    const alt = M ? M.best[def.id] || 0 : 0, rekord = punkte > alt && alt > 0;
    if (M) { M.best[def.id] = Math.max(alt, punkte); M.sterne[def.id] = Math.max(M.sterne[def.id] || 0, s); M.runden[def.id] = (M.runden[def.id] || 0) + 1; }
    const st = def.stats ? def.stats() : {};
    let fertigAuftrag = null;
    if (api) {
      try { if (lohn > 0) api.plusMuenzen(lohn); if (s > 0 && api.plusXP) api.plusXP(1 + s); if (api.dirty) api.dirty(); } catch (e) { }
      fertigAuftrag = voll || gespielt > 5 ? auftragMelden(st) : null;
    }
    letztesErgebnis = { id: def.id, punkte, sterne: s, lohn, rekord, stats: st, auftrag: !!fertigAuftrag };
    G.sfx(s >= 3 ? "levelup" : s > 0 ? "richtig" : "tap");
    if (s >= 3 || fertigAuftrag) konfettiRegen(); else if (s > 0) funken(W / 2, H * 0.35, 30, BUNT, 260);
    const LOB = ["Fast geschafft!", "Gut gemacht!", "Super gemacht!", "Wahnsinn, Leon! 🌟"];
    const tipp = s < 3 && s > 0 ? `Für ${s < 2 ? "★★" : "★★★"} brauchst du ${s < 2 ? def.sterne[0] : def.sterne[1]} Punkte.` : s === 0 ? "Tipp schnell los – du schaffst das!" : "Alle drei Sterne – du bist ein echter Profi!";
    karteZeigen(`${sterneHtml(s, true)}<h2>${LOB[s]}</h2>
      <p class="ms-gross">${punkte} Punkte${rekord ? ` <span class="ms-rekord">Neuer Rekord!</span>` : ""}</p>
      ${lohn > 0 ? `<p class="ms-lohn"><i class="mz"></i> +${fmt(lohn)} Münzen</p>` : ""}
      ${fertigAuftrag ? `<p class="ms-auftrag">📋 Challenge geschafft! Hol dir die Belohnung bei den Aufträgen ab.</p>` : ""}
      <p class="leise">${tipp}</p>
      <div class="ms-knoepfe"><button class="knopf gold gross" id="ms-nochmal">Nochmal ↻</button><button class="knopf" id="ms-fertig">Fertig ✓</button></div>`);
    karteBox.querySelector("#ms-nochmal").onclick = los;
    karteBox.querySelector("#ms-fertig").onclick = schliessen;
  }
  function start(id) {
    const def = SP[id]; if (!def) return false;
    baue();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    akt = def; ov.dataset.ms = id; ov.classList.toggle("dom", !!def.dom); ov.classList.remove("knapp");
    domEbene.innerHTML = ""; ov.hidden = false; document.documentElement.classList.add("ms-offen");
    for (let i = 0; i < TEILE.length; i++) TEILE[i].l = 0;
    for (let i = 0; i < POPS.length; i++) POPS[i].l = 0;
    groesse(); punkte = 0; pktAnz = -1; zeitAnz = -1; sekAnz = -1; rest = def.dauer; extraAnz = "~"; G.extra("");
    def.start();
    intro(); schleife();
    G.sfx("oeffnen");
    return true;
  }
  function schliessen() {
    if (!ov || zustand === "aus") return;
    const feiern = letztesErgebnis && (letztesErgebnis.sterne >= 3 || letztesErgebnis.auftrag);
    zustand = "aus"; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    ov.hidden = true; karteZu(); domEbene.innerHTML = ""; document.documentElement.classList.remove("ms-offen");
    G.sfx("schliessen");
    if (api) { try { if (api.hud) api.hud(); if (feiern && api.konfetti) setTimeout(() => api.konfetti(), 150); } catch (e) { } }
  }

  window.LC_MINISPIELE = {
    init(a) { api = a; },
    start, schliessen,
    hat: id => !!SP[id],
    aktiv: () => zustand !== "aus",
    liste: () => REIHE.map(d => ({ id: d.id, titel: d.titel, ort: d.ort, icon: d.icon, dauer: d.dauer })),
    titel: id => SP[id] ? SP[id].titel : "",
    get ergebnis() { return letztesErgebnis; },
    // Knopf für das Gebäude-Blatt in spiel.js
    knopfHtml(id) {
      const d = SP[id]; if (!d) return "";
      const M = stand(), st = M ? M.sterne[id] || 0 : 0;
      return `<button class="knopf gold ms-spielen" id="ms-spielen">🎮 Spielen: ${d.titel}${st ? ` <small>${"★".repeat(st)}${"☆".repeat(3 - st)}</small>` : ""}</button>`;
    },
    binde(id) { const b = document.getElementById("ms-spielen"); if (!b || !SP[id]) return; b.onclick = () => { try { api && api.zu && api.zu(); } catch (e) { } start(id); }; },
    // Ein Sticker pro Spiel (3 Sterne) – für das Sticker-Album in spiel.js
    sticker(getS) {
      const hat3 = id => { const S = getS(); return !!(S && S.minispiele && S.minispiele.sterne && S.minispiele.sterne[id] >= 3); };
      return [
        { id: "ms_kino", icon: "🍿", name: "Popcorn-Profi", tipp: "3 Sterne beim Popcorn-Fangen im Cinemix", ok: () => hat3("kino") },
        { id: "ms_tennis", icon: "🎾", name: "Tennis-Ass", tipp: "3 Sterne beim Ballwechsel", ok: () => hat3("tennisplatz") },
        { id: "ms_waffel", icon: "🧇", name: "Waffel-Meister", tipp: "3 Sterne beim Waffeln backen", ok: () => hat3("waffelhuette") },
        { id: "ms_schwimm", icon: "🏊", name: "Schwimm-Star", tipp: "3 Sterne beim Bahnen schwimmen", ok: () => hat3("jugendstilbad") },
        { id: "ms_kellner", icon: "🍽️", name: "Kellner-Profi", tipp: "3 Sterne als Kellner im Bonami", ok: () => hat3("restaurant_bonamia") }
      ];
    },
    // nur für Tests
    _debug: () => ({ zustand, rest, punkte, spiel: akt && akt.debug ? akt.debug() : null }),
    _rest(s) { rest = Math.min(rest, s); }
  };
})();
