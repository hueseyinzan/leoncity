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
    cam.zoom = Math.max(0.6, Math.min(1.6, Math.min(W * 0.92, (H - 150) * 1.6) / (n * TW)));
    cam.x = 0; cam.y = -n * th() / 2 + 20;
  }

  const shade = (hex, f) => { const a = hex.match(/\w\w/g).map(h => parseInt(h, 16)); return `rgb(${a.map(v => Math.round(Math.max(0, Math.min(255, v * f)))).join(",")})`; };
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
      const rows = Math.max(1, Math.floor(hp / (th() * 0.42)));
      [[D, C], [C, B]].forEach(([P, Q]) => {
        for (let r = 0; r < rows; r++) for (let k = 0; k < 3; k++) {
          const s0 = 0.14 + k * 0.28, s1 = s0 + 0.16, z = (o.z || 0) + th() * 0.22 + r * th() * 0.42;
          const p = (s, zz) => [lerp(P[0], Q[0], s), lerp(P[1], Q[1], s) - zz];
          quad([p(s0, z), p(s1, z), p(s1, z + th() * 0.2), p(s0, z + th() * 0.2)], o.fenster);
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
    ctx.strokeStyle = "#e0a84a"; ctx.lineWidth = tw() / 14 * s; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + tw() * 0.08 * s, y - h * 0.5, x + tw() * 0.03 * s, y - h); ctx.stroke();
    ctx.fillStyle = "#3fae5a";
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

  function auto(x, y, farbe) { box(x, y, 0.12, th() * 0.32, farbe); box(x, y, 0.08, th() * 0.18, "e5fbf9", { z: th() * 0.32 }); }

  // ---------- ganze Szene ----------
  function szene(S, t, extras) {
    const n = S.insel;
    // Himmel und Meer
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#ffe58a"); g.addColorStop(0.22, "#ffd04a"); g.addColorStop(0.23, "#2cc1cf"); g.addColorStop(1, "#16a0b8");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 2;
    for (let k = 0; k < 18; k++) { const x = (k * 173 + t * 18) % (W + 80) - 40, y = H * 0.25 + ((k * 97) % (H * 0.75)); ctx.beginPath(); ctx.arc(x, y, 12, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    // Strand
    quad([iso(-0.4, -0.4), iso(n + 0.4, -0.4), iso(n + 0.4, n + 0.4), iso(-0.4, n + 0.4)], "#fff3c4");
    // Felder
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const strasse = S.strasse(i, j);
      quad([iso(i, j), iso(i + 1, j), iso(i + 1, j + 1), iso(i, j + 1)], strasse ? "#a6abc0" : ((i + j) % 2 ? "#f7e3a5" : "#f2d98f"));
      if (strasse) {
        const h = S.strasse(i - 1, j) || S.strasse(i + 1, j), v = S.strasse(i, j - 1) || S.strasse(i, j + 1);
        ctx.strokeStyle = "rgba(255,255,255,.8)"; ctx.lineWidth = Math.max(1, tw() / 40); ctx.setLineDash([tw() / 10, tw() / 10]); ctx.beginPath();
        if (h) { const a = iso(i, j + 0.5), b = iso(i + 1, j + 0.5); ctx.moveTo(...a); ctx.lineTo(...b); }
        if (v) { const a = iso(i + 0.5, j), b = iso(i + 0.5, j + 1); ctx.moveTo(...a); ctx.lineTo(...b); }
        ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (extras.auswahl) { const [i, j] = extras.auswahl; ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 6); quad([iso(i, j), iso(i + 1, j), iso(i + 1, j + 1), iso(i, j + 1)], "#ffffff"); ctx.globalAlpha = 1; }

    // Objekte nach Tiefe
    const objs = [];
    S.palmen.forEach(([i, j]) => objs.push({ d: i + j + 1, f: () => palme(i + 0.5, j + 0.5, 1, t) }));
    S.gebaeude().forEach(o => objs.push({ d: o.x + o.y + 1, f: () => { o.top = o.zeichne(); } }));
    (extras.autos || []).forEach(a => objs.push({ d: a.x + a.y, f: () => auto(a.x, a.y, a.farbe) }));
    objs.sort((a, b) => a.d - b.d).forEach(o => o.f());
  }

  window.LC_RENDER = { init, groesse, szene, iso, feldAn, zentriere, cam, zeichneGebaeude, zeichneTurm, kran, th, tw, get ctx() { return ctx; }, get W() { return W; }, get H() { return H; } };
})();
