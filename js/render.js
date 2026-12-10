/* LeonCity – Zeichnen der Stadt in Schrägansicht (isometrisch). Alles aus Code, keine Bilddateien.
 * Später können hier Bild-Grafiken (z. B. Kenney-Pakete) eingehängt werden: in zeichneGebaeude()
 * einfach pro "look" ein Bild zeichnen statt der Formen.
 */
(function () {
  let ctx, W, H;
  const cam = { x: 0, y: 0, zoom: 1 };
  const TW = 64; // Kachelbreite bei Zoom 1
  const tw = () => TW * cam.zoom, th = () => TW * cam.zoom / 2;

  function init(canvas) { ctx = canvas.getContext("2d"); }
  function groesse(canvas) {
    const d = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  const iso = (x, y) => [W / 2 + cam.x + (x - y) * tw() / 2, H / 2 + cam.y + (x + y) * th() / 2];
  function feldAn(sx, sy) {
    const dx = (sx - W / 2 - cam.x) / (tw() / 2), dy = (sy - H / 2 - cam.y) / (th() / 2);
    return [Math.floor((dx + dy) / 2), Math.floor((dy - dx) / 2)];
  }
  function zentriere(n) {
    cam.zoom = Math.max(0.6, Math.min(2, Math.min(W * 1.45, (H - 120) * 2.1) / (n * TW)));
    cam.x = 0; cam.y = -n * th() / 2 + H * 0.06;
  }

  let nacht = 0; // 0 = Tag, 1 = Nacht
  const NACHT = [70, 84, 170];
  const tint = a => a.map((v, i) => Math.round(v + (NACHT[i] * 0.9 + v * 0.35 - v) * nacht * 0.7));
  const shade = (hex, f) => { const a = hex.replace("#", "").match(/\w\w/g).map(h => parseInt(h, 16)); return `rgb(${tint(a.map(v => Math.max(0, Math.min(255, v * f)))).join(",")})`; };
  const licht = (tag) => nacht > 0.45 ? "#ffd36b" : tag;
  function quad(p, fill) { ctx.fillStyle = fill; ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); }
  const lerp = (a, b, k) => a + (b - a) * k;

  // Quader auf Feldmitte (cx, cy), halbe Breite f (in Feldern), Höhe hp (Pixel)
  function box(cx, cy, f, hp, col, o = {}) {
    const A = iso(cx - f, cy - f), B = iso(cx + f, cy - f), C = iso(cx + f, cy + f), D = iso(cx - f, cy + f), up = p => [p[0], p[1] - hp - (o.z || 0)];
    const lo = p => [p[0], p[1] - (o.z || 0)];
    quad([lo(D), lo(C), up(C), up(D)], shade(col, 0.8));
    quad([lo(C), lo(B), up(B), up(C)], shade(col, 0.95));
    quad([up(A), up(B), up(C), up(D)], shade(col, 1.1));
    if (o.fenster) {
      const fen = licht(o.fenster);
      const rows = Math.max(1, Math.floor(hp / (th() * 0.42)));
      [[D, C], [C, B]].forEach(([P, Q]) => {
        for (let r = 0; r < rows; r++) for (let k = 0; k < 3; k++) {
          const s0 = 0.14 + k * 0.28, s1 = s0 + 0.16, z = (o.z || 0) + th() * 0.22 + r * th() * 0.42;
          const p = (s, zz) => [lerp(P[0], Q[0], s), lerp(P[1], Q[1], s) - zz];
          if (nacht > 0.45 && (r * 3 + k + Math.round(cx * 7 + cy * 3)) % 4 === 0) continue;
          quad([p(s0, z), p(s1, z), p(s1, z + th() * 0.2), p(s0, z + th() * 0.2)], fen);
        }
      });
    }
    return up(A)[1];
  }
  function dach(cx, cy, f, z, h, col) {
    const A = iso(cx - f, cy - f), B = iso(cx + f, cy - f), C = iso(cx + f, cy + f), D = iso(cx - f, cy + f), [px, py] = iso(cx, cy);
    const up = p => [p[0], p[1] - z], top = [px, py - z - h];
    quad([up(D), up(C), top], shade(col, 0.85)); quad([up(C), up(B), top], shade(col, 1));
  }
  function palme(cx, cy, s, t) {
    const [x, y] = iso(cx, cy), h = tw() * 0.55 * s;
    ctx.strokeStyle = shade("e0a84a", 1); ctx.lineWidth = tw() / 14 * s; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + tw() * 0.08 * s, y - h * 0.5, x + tw() * 0.03 * s, y - h); ctx.stroke();
    ctx.fillStyle = shade("3fae5a", 1);
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + Math.sin(t * 2 + cx) * 0.1; ctx.beginPath(); ctx.ellipse(x + tw() * 0.03 * s + Math.cos(a) * tw() * 0.14 * s, y - h + Math.sin(a) * tw() * 0.05 * s, tw() * 0.17 * s, tw() * 0.05 * s, a, 0, 7); ctx.fill(); }
  }

  // ---------- Gebäude ----------
  function zeichneGebaeude(g, def, x, y, t, fortschritt) {
    const cx = x + 0.5, cy = y + 0.5, lvl = g.lvl || 1, k = fortschritt; // k 0..1 beim Bauen
    const T = th();
    let top = iso(cx, cy)[1];
    switch (def.look) {
      case "haus": {
        const h = T * (0.7 + 0.25 * (lvl - 1)) * k;
        top = box(cx, cy, 0.3, h, def.farbe.slice(1), { fenster: "rgba(95,168,211,.75)" });
        if (k >= 1) { dach(cx, cy, 0.34, h, T * 0.55, def.dach.slice(1)); top -= T * 0.55; }
        break;
      }
      case "turm": {
        const h = T * (def.hoehe + 0.7 * (lvl - 1)) * k;
        top = box(cx, cy, 0.32, h, def.farbe.slice(1), { fenster: "rgba(255,255,255,.5)" });
        if (k >= 1 && lvl >= 2) { const [px, py] = iso(cx, cy); ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py - h); ctx.lineTo(px, py - h - T * 0.6); ctx.stroke(); top -= T * 0.6; }
        break;
      }
      case "laden": {
        const h = T * (0.8 + 0.2 * (lvl - 1)) * k;
        top = box(cx, cy, 0.36, h, def.farbe.slice(1), { fenster: "rgba(95,168,211,.6)" });
        if (k >= 1) {
          // Markise mit Streifen
          const P = iso(cx - 0.36, cy + 0.36), Q = iso(cx + 0.36, cy + 0.36), R = iso(cx + 0.36, cy - 0.36);
          const zz = h * 0.55, out = T * 0.18;
          for (let i = 0; i < 6; i++) {
            const a = i / 6, b = (i + 1) / 6, pa = [lerp(P[0], Q[0], a), lerp(P[1], Q[1], a) - zz], pb = [lerp(P[0], Q[0], b), lerp(P[1], Q[1], b) - zz];
            quad([pa, pb, [pb[0] - out * 0.5, pb[1] + out], [pa[0] - out * 0.5, pa[1] + out]], i % 2 ? "#ffffff" : def.markise);
          }
          for (let i = 0; i < 6; i++) {
            const a = i / 6, b = (i + 1) / 6, pa = [lerp(Q[0], R[0], a), lerp(Q[1], R[1], a) - zz], pb = [lerp(Q[0], R[0], b), lerp(Q[1], R[1], b) - zz];
            quad([pa, pb, [pb[0] + out * 0.5, pb[1] + out], [pa[0] + out * 0.5, pa[1] + out]], i % 2 ? "#ffffff" : shade(def.markise.slice(1), 0.9));
          }
          const [px, py] = iso(cx, cy); ctx.font = `${Math.round(T * 0.8)}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText(def.icon, px, py - h - T * 0.45); top -= T * 0.9;
        }
        break;
      }
      case "park": {
        quad([iso(x + 0.08, y + 0.08), iso(x + 0.92, y + 0.08), iso(x + 0.92, y + 0.92), iso(x + 0.08, y + 0.92)], "#7be08a");
        if (k >= 1) { palme(cx - 0.2, cy - 0.15, 0.8, t); palme(cx + 0.22, cy + 0.1, 0.65, t + 1); if (lvl >= 2) palme(cx - 0.1, cy + 0.25, 0.6, t + 2); const [px, py] = iso(cx + 0.15, cy - 0.2); ctx.fillStyle = "#8fe3dc"; ctx.beginPath(); ctx.ellipse(px, py, T * 0.3, T * 0.15, 0, 0, 7); ctx.fill(); }
        top -= T * 1.2; break;
      }
      case "sport": {
        quad([iso(x + 0.06, y + 0.06), iso(x + 0.94, y + 0.06), iso(x + 0.94, y + 0.94), iso(x + 0.06, y + 0.94)], def.farbe);
        ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 1.5;
        const l = (a, b) => { const p = iso(...a), q = iso(...b); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); };
        l([x + 0.2, y + 0.2], [x + 0.8, y + 0.2]); l([x + 0.8, y + 0.2], [x + 0.8, y + 0.8]); l([x + 0.8, y + 0.8], [x + 0.2, y + 0.8]); l([x + 0.2, y + 0.8], [x + 0.2, y + 0.2]); l([x + 0.5, y + 0.2], [x + 0.5, y + 0.8]);
        if (k >= 1 && def.id === "stadion") { box(cx - 0.42, cy, 0.06, T * 0.6, "ffffff"); box(cx, cy - 0.42, 0.06, T * 0.6, "16b5b0"); }
        top -= T * 0.8; break;
      }
      case "fabrik": {
        const h = T * (1 + 0.2 * (lvl - 1)) * k;
        top = box(cx, cy, 0.38, h, def.farbe.slice(1), { fenster: "rgba(255,255,255,.6)" });
        if (k >= 1) { box(cx + 0.2, cy - 0.2, 0.08, T * 0.9, "ffffff", { z: h }); const [px, py] = iso(cx + 0.2, cy - 0.2); for (let i = 0; i < 3; i++) { ctx.fillStyle = `rgba(255,255,255,${0.7 - i * 0.2})`; ctx.beginPath(); ctx.arc(px + i * 6 + Math.sin(t * 2 + i) * 3, py - h - T * 1.1 - i * 10 - (t * 12 % 10), 5 + i * 2, 0, 7); ctx.fill(); } top -= T * 1.4; }
        break;
      }
      case "segel": {
        const [px, py] = iso(cx, cy), h = T * (4 + 0.6 * (lvl - 1)) * k;
        ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.moveTo(px - T * 0.5, py); ctx.quadraticCurveTo(px + T * 1.1, py - h * 0.55, px, py - h); ctx.lineTo(px - T * 0.5, py); ctx.fill();
        ctx.fillStyle = "rgba(95,168,211,.35)"; ctx.beginPath(); ctx.moveTo(px - T * 0.35, py); ctx.quadraticCurveTo(px + T * 0.7, py - h * 0.5, px, py - h * 0.92); ctx.lineTo(px - T * 0.35, py); ctx.fill();
        ctx.strokeStyle = "#c8d4e6"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px - T * 0.5, py); ctx.lineTo(px - T * 0.5, py - h * 1.05); ctx.stroke();
        top = py - h * 1.05; break;
      }
      case "mall": {
        const h = T * (1.1 + 0.25 * (lvl - 1)) * k;
        top = box(cx, cy, 0.44, h, def.farbe.slice(1), { fenster: "rgba(255,255,255,.7)" });
        if (k >= 1) { box(cx, cy, 0.18, T * 0.4, "ffd166", { z: h }); top -= T * 0.4; }
        break;
      }
      case "palast": {
        const h = T * 1.1 * k;
        top = box(cx, cy, 0.4, h, "fff3d1", { fenster: "rgba(255,197,49,.8)" });
        if (k >= 1) {
          [[0, 0, 0.55], [-0.28, 0.28, 0.35], [0.28, -0.28, 0.35], [0.28, 0.28, 0.35], [-0.28, -0.28, 0.35]].forEach(([dx, dy, s]) => {
            const [px, py] = iso(cx + dx, cy + dy); ctx.fillStyle = "#ffc531"; ctx.beginPath(); ctx.ellipse(px, py - h, T * s, T * s * 1.1, 0, Math.PI, 0); ctx.fill();
            ctx.fillStyle = "#fff6c9"; ctx.beginPath(); ctx.ellipse(px - T * s * 0.3, py - h - T * s * 0.6, T * s * 0.2, T * s * 0.3, 0, 0, 7); ctx.fill();
          });
          top -= T * 0.9;
        }
        break;
      }
    }
    return top;
  }

  // Mega-Turm: gestapelte Etagen
  function zeichneTurm(stufe, x, y, t, fortschritt) {
    const cx = x + 0.5, cy = y + 0.5, T = th();
    const [px, py] = iso(cx, cy);
    if (stufe === 0 && fortschritt === null) {
      // Baustelle mit Absperrung
      quad([iso(x + 0.1, y + 0.1), iso(x + 0.9, y + 0.1), iso(x + 0.9, y + 0.9), iso(x + 0.1, y + 0.9)], "#ffe58a");
      ctx.strokeStyle = "#ff8a5c"; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); [iso(x + 0.1, y + 0.1), iso(x + 0.9, y + 0.1), iso(x + 0.9, y + 0.9), iso(x + 0.1, y + 0.9), iso(x + 0.1, y + 0.1)].forEach(([a, b], i) => i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = `${Math.round(T)}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("🏗️", px, py - T * 0.5);
      return py - T * 1.2;
    }
    let z = 0; const n = stufe + (fortschritt !== null ? fortschritt : 0);
    for (let i = 0; i < Math.ceil(n); i++) {
      const f = 0.42 - i * 0.028, part = Math.min(1, n - i), h = T * 0.9 * part;
      box(cx, cy, f, h, i % 2 ? "9fc4e0" : "bcd9ee", { z, fenster: "rgba(255,255,255,.55)" });
      z += h;
    }
    if (stufe >= 1 && fortschritt === null) { ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(px, py - z); ctx.lineTo(px, py - z - T * (0.6 + stufe * 0.12)); ctx.stroke(); ctx.fillStyle = "#ff5d8f"; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 5); ctx.beginPath(); ctx.arc(px, py - z - T * (0.6 + stufe * 0.12), 3, 0, 7); ctx.fill(); ctx.globalAlpha = 1; z += T * (0.6 + stufe * 0.12); }
    return py - z;
  }

  function kran(x, y, t, k) {
    const [px, py] = iso(x + 0.5, y + 0.5), T = th(), h = T * 2.6;
    ctx.strokeStyle = "#ffc531"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(px + T * 0.6, py); ctx.lineTo(px + T * 0.6, py - h); ctx.stroke();
    const a = Math.sin(t * 1.5) * 0.6, L = T * 1.6;
    ctx.beginPath(); ctx.moveTo(px + T * 0.6 - Math.cos(a) * L * 0.3, py - h); ctx.lineTo(px + T * 0.6 + Math.cos(a) * L, py - h + Math.sin(a) * L * 0.2); ctx.stroke();
    const hx = px + T * 0.6 + Math.cos(a) * L * 0.7, hy = py - h + Math.sin(a) * L * 0.14;
    ctx.lineWidth = 1; ctx.strokeStyle = "#063b3a"; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx, hy + T * 0.8); ctx.stroke();
    ctx.fillStyle = "#ff8a5c"; ctx.fillRect(hx - 4, hy + T * 0.8, 8, 6);
    // Fortschrittsbalken
    const bw = T * 1.6; ctx.fillStyle = "rgba(6,59,58,.55)"; ctx.beginPath(); ctx.roundRect(px - bw / 2, py + T * 0.35, bw, 7, 4); ctx.fill();
    ctx.fillStyle = "#ffd166"; ctx.beginPath(); ctx.roundRect(px - bw / 2 + 1, py + T * 0.35 + 1, (bw - 2) * k, 5, 3); ctx.fill();
  }

  function auto(x, y, farbe, lambo) {
    if (lambo) { box(x, y, 0.16, th() * 0.2, "26272b"); box(x, y, 0.09, th() * 0.12, "3b3d44", { z: th() * 0.2 }); const [px, py] = iso(x, y); ctx.fillStyle = "#ffd166"; ctx.beginPath(); ctx.arc(px, py - th() * 0.15, 2, 0, 7); ctx.fill(); if (nacht > 0.4) { ctx.fillStyle = "rgba(255,240,180,.6)"; ctx.beginPath(); ctx.arc(px, py - th() * 0.1, 6, 0, 7); ctx.fill(); } return; }
    box(x, y, 0.12, th() * 0.32, farbe); box(x, y, 0.08, th() * 0.18, "e5fbf9", { z: th() * 0.32 });
    if (nacht > 0.4) { const [px, py] = iso(x, y); ctx.fillStyle = "rgba(255,240,180,.55)"; ctx.beginPath(); ctx.arc(px, py - th() * 0.15, 5, 0, 7); ctx.fill(); }
  }

  // ---------- ganze Szene ----------
  const mix = (a, b, k) => { const x = a.match(/\w\w/g).map(h => parseInt(h, 16)), y = b.match(/\w\w/g).map(h => parseInt(h, 16)); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(",")})`; };
  function boot(x, y, s, t) {
    ctx.save(); ctx.translate(x, y + Math.sin(t * 2 + x) * 1.5); ctx.scale(s, s);
    ctx.fillStyle = nacht > 0.5 ? "#c8d0f0" : "#ffffff"; ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(14, 0); ctx.lineTo(9, 6); ctx.lineTo(-9, 6); ctx.fill();
    ctx.fillStyle = nacht > 0.5 ? "#ffd36b" : "#ff8a5c"; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(0, -20); ctx.lineTo(10, -3); ctx.fill();
    ctx.restore();
  }
  function szene(S, t, extras) {
    const n = S.insel;
    nacht = extras.nacht || 0;
    // Himmel und Meer
    const horizont = Math.max(70, iso(0, 0)[1] - th() * 3);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, mix("ffe58a", "26357e", nacht)); g.addColorStop(Math.min(0.5, horizont / H), mix("ffcf4a", "5a4aa8", nacht));
    g.addColorStop(Math.min(0.5, horizont / H) + 0.002, mix("2cc1cf", "1b5e8c", nacht)); g.addColorStop(1, mix("13a3b5", "164a78", nacht));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (nacht > 0.2) { ctx.fillStyle = "#fff"; for (let k = 0; k < 60; k++) { ctx.globalAlpha = (nacht - 0.2) * (0.5 + 0.5 * Math.sin(t * 2 + k)); ctx.fillRect((k * 137.5) % W, (k * 71) % Math.max(10, horizont), 2, 2); } ctx.globalAlpha = 1; }
    // Sonne / Mond
    const sx = W * 0.8, sy = horizont * 0.45;
    ctx.fillStyle = nacht > 0.5 ? "rgba(255,246,201,.95)" : "rgba(255,246,201,.9)"; ctx.beginPath(); ctx.arc(sx, sy, 28, 0, 7); ctx.fill();
    if (nacht > 0.5) { ctx.fillStyle = mix("ffe58a", "3a3d92", nacht); ctx.beginPath(); ctx.arc(sx + 11, sy - 6, 24, 0, 7); ctx.fill(); }
    // Wolken
    for (let k = 0; k < 5; k++) { const x = ((k * 260 + t * 8) % (W + 300)) - 150, y = horizont * (0.25 + (k % 3) * 0.2), s2 = 0.7 + (k % 3) * 0.25; ctx.fillStyle = nacht > 0.5 ? "rgba(140,150,210,.35)" : "rgba(255,255,255,.75)"; ctx.beginPath(); ctx.ellipse(x, y, 50 * s2, 14 * s2, 0, 0, 7); ctx.ellipse(x - 22 * s2, y - 9 * s2, 24 * s2, 17 * s2, 0, 0, 7); ctx.ellipse(x + 16 * s2, y - 11 * s2, 28 * s2, 20 * s2, 0, 0, 7); ctx.fill(); }
    // Vögel
    if (nacht < 0.5) { ctx.strokeStyle = "rgba(6,59,58,.5)"; ctx.lineWidth = 1.5; for (let k = 0; k < 3; k++) { const x = ((k * 140 + t * 25) % (W + 100)) - 50, y = horizont * 0.35 + k * 14 + Math.sin(t * 2 + k) * 5, f = Math.sin(t * 8 + k) * 4; ctx.beginPath(); ctx.moveTo(x - 7, y - f); ctx.quadraticCurveTo(x - 3, y - 4, x, y); ctx.quadraticCurveTo(x + 3, y - 4, x + 7, y - f); ctx.stroke(); } }
    // Wellen
    ctx.strokeStyle = `rgba(255,255,255,${0.35 - nacht * 0.2})`; ctx.lineWidth = 2;
    for (let k = 0; k < 22; k++) { const x = (k * 173 + t * 18) % (W + 80) - 40, y = horizont + 20 + ((k * 97) % Math.max(40, H - horizont)); ctx.beginPath(); ctx.arc(x, y, 12, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    // Boote
    for (let k = 0; k < 3; k++) { const [bx, by] = iso(-2.2 + ((t * 0.08 + k * 0.37) % 1) * (n + 5), n + 1.3 + k * 0.9); boot(bx, by, cam.zoom * 0.9, t + k); }
    { const [bx, by] = iso(n + 1.6, -2 + ((t * 0.06) % 1) * (n + 4)); boot(bx, by, cam.zoom * 0.8, t); }
    // Strand mit weicher Kante
    quad([iso(-0.6, -0.6), iso(n + 0.6, -0.6), iso(n + 0.6, n + 0.6), iso(-0.6, n + 0.6)], `rgba(255,255,255,${0.35 - nacht * 0.2})`);
    quad([iso(-0.4, -0.4), iso(n + 0.4, -0.4), iso(n + 0.4, n + 0.4), iso(-0.4, n + 0.4)], shade("fff3c4", 1));
    // Felder
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const strasse = S.strasse(i, j), gesperrt = S.gesperrt && S.gesperrt(i, j);
      quad([iso(i, j), iso(i + 1, j), iso(i + 1, j + 1), iso(i, j + 1)], strasse ? shade("a6abc0", 1) : gesperrt ? shade((i + j) % 2 ? "f5ecd0" : "efe4c2", 1) : shade((i + j) % 2 ? "f7e3a5" : "f2d98f", 1));
      if (strasse) {
        const h = S.strasse(i - 1, j) || S.strasse(i + 1, j), v = S.strasse(i, j - 1) || S.strasse(i, j + 1);
        ctx.strokeStyle = nacht > 0.5 ? "rgba(255,220,120,.7)" : "rgba(255,255,255,.8)"; ctx.lineWidth = Math.max(1, tw() / 40); ctx.setLineDash([tw() / 10, tw() / 10]); ctx.beginPath();
        if (h) { const a = iso(i, j + 0.5), b = iso(i + 1, j + 0.5); ctx.moveTo(...a); ctx.lineTo(...b); }
        if (v) { const a = iso(i + 0.5, j), b = iso(i + 0.5, j + 1); ctx.moveTo(...a); ctx.lineTo(...b); }
        ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // Zaun um gesperrte Gebiete
    if (S.gesperrt) {
      ctx.strokeStyle = shade("ff8a5c", 1); ctx.lineWidth = Math.max(1.5, tw() / 30); ctx.setLineDash([tw() / 8, tw() / 12]);
      const r = S.rand ? S.rand() : 0;
      if (r > 0) { ctx.beginPath(); [[r, r], [n - r, r], [n - r, n - r], [r, n - r], [r, r]].forEach(([a, b], k) => { const p = iso(a, b); k ? ctx.lineTo(...p) : ctx.moveTo(...p); }); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    if (extras.auswahl) { const [i, j] = extras.auswahl; ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 6); quad([iso(i, j), iso(i + 1, j), iso(i + 1, j + 1), iso(i, j + 1)], "#ffffff"); ctx.globalAlpha = 1; }
    if (extras.hinweisFeld) { const [i, j] = extras.hinweisFeld; ctx.globalAlpha = 0.45 + 0.35 * Math.sin(t * 5); quad([iso(i, j), iso(i + 1, j), iso(i + 1, j + 1), iso(i, j + 1)], "#7be08a"); ctx.globalAlpha = 1; }

    // Objekte nach Tiefe
    const objs = [];
    S.palmen.forEach(([i, j]) => objs.push({ d: i + j + 1, f: () => palme(i + 0.5, j + 0.5, 1, t) }));
    S.gebaeude().forEach(o => objs.push({ d: o.x + o.y + 1, f: () => {
      const [bx, by] = iso(o.x + 0.5, o.y + 0.5);
      ctx.fillStyle = `rgba(6,59,58,${0.12 - nacht * 0.05})`; ctx.beginPath(); ctx.ellipse(bx + tw() * 0.08, by + th() * 0.06, tw() * 0.42, th() * 0.42, 0, 0, 7); ctx.fill();
      const pop = o.pop !== undefined ? Math.max(0, Math.min(1, 1 - (t - o.pop) * 2.5)) : 0;
      if (pop > 0) { ctx.save(); ctx.translate(bx, by); ctx.scale(1 - 0.12 * Math.sin(pop * 9) * pop, 1 + 0.18 * Math.sin(pop * 9) * pop); ctx.translate(-bx, -by); }
      o.top = o.zeichne();
      if (pop > 0) ctx.restore();
    } }));
    (extras.autos || []).forEach(a => objs.push({ d: a.x + a.y, f: () => auto(a.x, a.y, a.farbe, a.lambo) }));
    (extras.leute || []).forEach(p => objs.push({ d: p.x + p.y, f: () => { const [px, py] = iso(p.x, p.y), z = Math.abs(Math.sin(t * 8 + p.x * 3)) * 1.5; ctx.fillStyle = shade(p.farbe, 1); ctx.beginPath(); ctx.ellipse(px, py - 5 - z, 2.6 * cam.zoom, 4 * cam.zoom, 0, 0, 7); ctx.fill(); ctx.fillStyle = shade("ffd9b0", 1); ctx.beginPath(); ctx.arc(px, py - 11 * cam.zoom - z, 2.4 * cam.zoom, 0, 7); ctx.fill(); } }));
    objs.sort((a, b) => a.d - b.d).forEach(o => o.f());
    // Straßenlaternen-Schein bei Nacht
    if (nacht > 0.4) { for (let k = 0; k <= n; k += 2) { [[k, 4.05], [4.05, k]].forEach(([a, b]) => { const [px, py] = iso(a, b); const gr = ctx.createRadialGradient(px, py, 0, px, py, tw() * 0.5); gr.addColorStop(0, `rgba(255,214,107,${0.35 * nacht})`); gr.addColorStop(1, "rgba(255,214,107,0)"); ctx.fillStyle = gr; ctx.fillRect(px - tw() * 0.5, py - tw() * 0.5, tw(), tw()); }); } }
  }

  window.LC_RENDER = { init, groesse, szene, iso, feldAn, zentriere, cam, zeichneGebaeude, zeichneTurm, kran, th, tw, get ctx() { return ctx; }, get W() { return W; }, get H() { return H; } };
})();
