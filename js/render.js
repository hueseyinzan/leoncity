/* LeonCity – Zeichnen der Stadt in Schrägansicht (isometrisch). Alles aus Code, keine Bilddateien.
 *
 * Aufbau (wichtig für flüssiges Spielen auf älteren Handys):
 *  - Farben laufen über shade(): Licht/Schatten (Schatten gehen ins Lila statt ins Graue/Braune)
 *    plus Tageszeit-Tönung (Tag, goldene Stunde, Nacht). Ergebnis wird gecacht.
 *  - Jedes fertige Gebäude wird EINMAL in eine kleine Offscreen-Canvas ("Sprite") gemalt und danach
 *    nur noch kopiert. Bewegtes (Rauch, Glitzer, Bälle, Kräne, Funkeln) kommt live obendrauf.
 *  - Boden (Insel, Strand, Straßen, Zebrastreifen, Beete, Steg) liegt in einer eigenen Offscreen-Canvas.
 *  - Himmel, Meer, Wolken (als Sprites), Boote, Leute, Autos: jedes Bild neu, aber billig.
 *  - Kein shadowBlur in Schleifen (nur einmalig in Sprites für Leuchtschriften).
 * Später können hier Bild-Grafiken eingehängt werden: in gebaeudeRoh() pro "look" ein Bild zeichnen.
 */
(function () {
  "use strict";
  // Ältere Handys (z. B. iOS < 16) kennen roundRect noch nicht
  if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      r = Math.max(0, Math.min(typeof r === "number" ? r : (r && r[0]) || 0, Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
    };
  }
  let ctx = null, mainCtx = null, W = 390, H = 844, DPR = 1;
  const cam = { x: 0, y: 0, zoom: 1 };
  const TW = 64; // Kachelbreite bei Zoom 1
  const tw = () => TW * cam.zoom, th = () => TW * cam.zoom / 2;
  let ovr = null;        // eigener Ursprung beim Malen in Offscreen-Canvas
  let frame = 0, minY = 0;
  const PI = Math.PI, TAU = Math.PI * 2;

  function init(canvas) { ctx = mainCtx = canvas.getContext("2d"); }
  function groesse(canvas) {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    if (!mainCtx) init(canvas);
    mainCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    leeren();
  }
  const iso = (x, y) => ovr
    ? [ovr[0] + (x - y) * tw() / 2, ovr[1] + (x + y) * th() / 2]
    : [W / 2 + cam.x + (x - y) * tw() / 2, H / 2 + cam.y + (x + y) * th() / 2];
  function feldAn(sx, sy) {
    const dx = (sx - W / 2 - cam.x) / (tw() / 2), dy = (sy - H / 2 - cam.y) / (th() / 2);
    return [Math.floor((dx + dy) / 2), Math.floor((dy - dx) / 2)];
  }
  function zentriere(n) {
    cam.zoom = Math.max(0.6, Math.min(2, Math.min(W * (W > 600 ? 0.98 : 1.45), (H - 120) * 2.1) / (n * TW))); // Tablet: ganze Insel sichtbar
    cam.x = 0; cam.y = -n * th() / 2 + H * 0.06;
  }

  // ---------- Farben & Tageszeit ----------
  const lerp = (a, b, k) => a + (b - a) * k;
  const glatt = k => k * k * (3 - 2 * k);
  const hexRGB = h => { h = String(h).replace("#", ""); if (h.length === 3) h = h.split("").map(c => c + c).join(""); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) || 0); };
  const mixA = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const rgbS = (a, al) => al === undefined ? `rgb(${a.map(Math.round)})` : `rgba(${a.map(Math.round)},${al})`;
  const SCHATTEN = [99, 90, 171], NACHT = [70, 84, 170];
  let nacht = 0, goldRoh = 0, gold = 0, nq = 0, gq = 0, tintKey = "0|0|1", schilderAn = 1;
  function tintRGB(c) {
    let [r, g, b] = c;
    if (gq > 0) { r += (Math.min(255, r + 16) - r) * gq; g += (g * 0.9 + 3 - g) * gq; b += (b * 0.82 + 14 - b) * gq; }
    if (nq > 0) { const warm = Math.max(0, (r - b) / 255) * (r > 150 ? 1 : 0.4), k = nq * 0.7 * (1 - 0.72 * warm); r += (NACHT[0] * 0.9 + r * 0.35 - r) * k; g += (NACHT[1] * 0.9 + g * 0.35 - g) * k; b += (NACHT[2] * 0.9 + b * 0.35 - b) * k; }
    return [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))));
  }
  const farbCache = new Map();
  function shade(hex, f = 1, al) {
    const key = hex + "|" + f + "|" + (al === undefined ? "" : al);
    let v = farbCache.get(key); if (v) return v;
    let c = hexRGB(hex);
    if (f < 1) c = c.map((x, i) => x * f + (1 - f) * SCHATTEN[i]);
    else if (f > 1) c = c.map(x => x + (255 - x) * Math.min(1, (f - 1) * 1.6));
    v = rgbS(tintRGB(c), al); farbCache.set(key, v); return v;
  }
  const dunkel = (hex, f) => rgbS(hexRGB(hex).map(v => v * f));
  const nachtAn = () => nq > 0.45;

  // ---------- Grund-Zeichenhilfen ----------
  const topNote = y => { if (y < minY) minY = y; };
  function pfad(p) { ctx.beginPath(); for (let i = 0; i < p.length; i++) { const q = p[i]; if (q[1] < minY) minY = q[1]; if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); } ctx.closePath(); }
  function quad(p, fill) { ctx.fillStyle = fill; pfad(p); ctx.fill(); }
  function linie(a, b, col, w) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); topNote(Math.min(a[1], b[1])); }
  function zug(pts, col, w) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((q, i) => { topNote(q[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.stroke(); }
  function ell(x, y, rx, ry, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); ctx.fill(); topNote(y - ry); }
  const fp = (P, Q, s, z) => [lerp(P[0], Q[0], s), lerp(P[1], Q[1], s) - z];
  const hoch = (p, z) => [p[0], p[1] - z];
  const ecken = (cx, cy, fx, fy) => [iso(cx - fx, cy - fy), iso(cx + fx, cy - fy), iso(cx + fx, cy + fy), iso(cx - fx, cy + fy)];
  const rechteck = (x0, y0, x1, y1) => [iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)];
  const qb = (a, c, b, u) => [(1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * c[0] + u * u * b[0], (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * c[1] + u * u * b[1]];

  // Quader: Grundriss cx±fx, cy±fy, Höhe hp ab z. Licht kommt von rechts oben.
  function quader(cx, cy, fx, fy, hp, col, o = {}) {
    const z = o.z || 0, [A, B, C, D] = ecken(cx, cy, fx, fy), z1 = z + hp;
    if (hp > 0.05) {
      quad([hoch(D, z), hoch(C, z), hoch(C, z1), hoch(D, z1)], o.links || shade(col, 0.82));
      quad([hoch(C, z), hoch(B, z), hoch(B, z1), hoch(C, z1)], o.rechts || shade(col, 0.96));
    }
    if (!o.offen) quad([hoch(A, z1), hoch(B, z1), hoch(C, z1), hoch(D, z1)], o.deckel || shade(col, 1.12));
    if (o.kante) {
      ctx.strokeStyle = o.kante; ctx.lineWidth = o.kw || Math.max(1, th() * 0.045); ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(...hoch(D, z1)); ctx.lineTo(...hoch(C, z1)); ctx.lineTo(...hoch(B, z1));
      if (hp > 0.05) { ctx.moveTo(...hoch(C, z)); ctx.lineTo(...hoch(C, z1)); }
      ctx.stroke();
    }
    return { A, B, C, D, z, z1 };
  }

  // Lochfenster auf einer Wand P→Q (Bodenpunkte) zwischen Höhe z0 und z1
  function fenster(P, Q, z0, z1, o = {}) {
    const E = o.E || th() * 0.42, rows = Math.max(1, Math.floor((z1 - z0) / E + 0.2)), cols = o.cols || 3;
    const ws = o.ws || 0.56, wh = o.wh || 0.55, seed = o.seed || 0, an = nachtAn();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (o.ohne && o.ohne(r, c)) continue;
      const s0 = (c + (1 - ws) / 2) / cols, s1 = s0 + ws / cols, za = z0 + r * E + E * (1 - wh) * 0.5, zb = za + E * wh;
      const hell = an && ((seed * 7 + r * 5 + c * 3) % 4 !== 0);
      quad([fp(P, Q, s0, za), fp(P, Q, s1, za), fp(P, Q, s1, zb), fp(P, Q, s0, zb)], hell ? ((r + c + seed) % 3 ? "#ffd977" : "#fff1b8") : shade(o.glas || "9fdcf5", o.licht || 1));
      if (!hell) quad([fp(P, Q, s0, zb), fp(P, Q, s0 + (s1 - s0) * 0.5, zb), fp(P, Q, s0, za + (zb - za) * 0.35)], "rgba(255,255,255,.5)");
      if (o.laeden) { const d = (s1 - s0) * 0.32; quad([fp(P, Q, s0 - d, za), fp(P, Q, s0, za), fp(P, Q, s0, zb), fp(P, Q, s0 - d, zb)], shade(o.laeden, 0.95)); quad([fp(P, Q, s1, za), fp(P, Q, s1 + d, za), fp(P, Q, s1 + d, zb), fp(P, Q, s1, zb)], shade(o.laeden, 0.95)); }
      if (o.kasten) { quad([fp(P, Q, s0, za - E * 0.1), fp(P, Q, s1, za - E * 0.1), fp(P, Q, s1, za), fp(P, Q, s0, za)], shade("ffffff", 0.95)); for (let b = 0; b < 3; b++) { const q = fp(P, Q, s0 + (s1 - s0) * (0.2 + b * 0.3), za + E * 0.02); ell(q[0], q[1], E * 0.07, E * 0.06, shade(b % 2 ? o.kasten : "ffd84a")); } }
    }
  }

  // Glasfassade mit Himmelsspiegelung, Pfosten, Geschosslinien und Glanzstreifen
  function glasWand(P, Q, z0, z1, o) {
    const a = fp(P, Q, 0, z0), b = fp(P, Q, 1, z0), c = fp(P, Q, 1, z1), d = fp(P, Q, 0, z1);
    const yt = Math.min(c[1], d[1]), yb = Math.max(a[1], b[1]);
    const g = ctx.createLinearGradient(0, yt, 0, yb);
    g.addColorStop(0, shade(o.hell, 1)); g.addColorStop(0.5, shade(o.basis, o.seite)); g.addColorStop(1, shade(o.basis, o.seite * 0.9));
    quad([a, b, c, d], g);
    const E = o.E || th() * 0.34, rows = Math.max(1, Math.round((z1 - z0) / E)), cols = o.cols || 4, seed = o.seed || 0;
    if (nq > 0.3) {
      ctx.fillStyle = `rgba(255,${o.warm ? 214 : 226},${o.warm ? 110 : 150},${Math.min(1, nq * 1.2)})`;
      for (let r = 0; r < rows; r++) for (let cc = 0; cc < cols; cc++) {
        if ((seed * 3 + r * 7 + cc * 5) % 3 === 0) continue;
        const za = z0 + (z1 - z0) * r / rows + E * 0.15, zb = z0 + (z1 - z0) * (r + 1) / rows - E * 0.15;
        pfad([fp(P, Q, (cc + 0.15) / cols, za), fp(P, Q, (cc + 0.85) / cols, za), fp(P, Q, (cc + 0.85) / cols, zb), fp(P, Q, (cc + 0.15) / cols, zb)]); ctx.fill();
      }
    }
    ctx.strokeStyle = shade(o.linie || "ffffff", 1, o.linieA || 0.42); ctx.lineWidth = Math.max(0.6, th() * 0.022); ctx.beginPath();
    for (let r = 1; r < rows; r++) { const z = z0 + (z1 - z0) * r / rows, p = fp(P, Q, 0, z), q = fp(P, Q, 1, z); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    for (let cc = 1; cc < cols; cc++) { const p = fp(P, Q, cc / cols, z0), q = fp(P, Q, cc / cols, z1); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    ctx.stroke();
    if (o.glanz !== false) {
      ctx.save(); pfad([a, b, c, d]); ctx.clip();
      const al = nachtAn() ? 0.1 : 1;
      [[0.12, 0.2, 0.34], [0.5, 0.08, 0.24], [0.68, 0.04, 0.2]].forEach(([s, w, A]) => {
        quad([fp(P, Q, s, z0 - 5), fp(P, Q, s + w, z0 - 5), fp(P, Q, s + w - 0.55, z1 + 5), fp(P, Q, s - 0.55, z1 + 5)], `rgba(255,255,255,${A * al})`);
      });
      ctx.restore();
    }
  }

  function walmdach(cx, cy, f, z, hr, col, o = {}) {
    const [A, B, C, D] = ecken(cx, cy, f, f), [px, py] = iso(cx, cy), S = [px, py - z - hr];
    quader(cx, cy, f, f, th() * 0.05, col, { z: z - th() * 0.05, deckel: shade(col, 0.9) });
    quad([hoch(D, z), hoch(C, z), S], shade(col, 0.86)); quad([hoch(C, z), hoch(B, z), S], shade(col, 1.04));
    ctx.strokeStyle = shade(col, 1.25); ctx.lineWidth = Math.max(0.7, th() * 0.03); ctx.beginPath();
    [0.33, 0.66].forEach(k => { const a = [lerp(D[0], S[0], k), lerp(D[1] - z, S[1], k)], b = [lerp(C[0], S[0], k), lerp(C[1] - z, S[1], k)], c = [lerp(B[0], S[0], k), lerp(B[1] - z, S[1], k)]; ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); });
    ctx.stroke();
    if (o.gold) linie(hoch(C, z), S, shade("ffd166", 1.1), Math.max(1, th() * 0.05));
    return S;
  }

  function zylinder(cx, cy, r, z, h, col, o = {}) {
    const [px, py] = iso(cx, cy), rx = r * tw() * 0.7071, ry = r * th() * 0.7071, yb = py - z, yt = yb - h;
    const g = ctx.createLinearGradient(px - rx, 0, px + rx, 0);
    g.addColorStop(0, shade(col, 0.78)); g.addColorStop(0.62, shade(col, 1.04)); g.addColorStop(1, shade(col, 0.9));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(px - rx, yt); ctx.lineTo(px - rx, yb); ctx.ellipse(px, yb, rx, ry, 0, PI, 0, true); ctx.lineTo(px + rx, yt); ctx.closePath(); ctx.fill();
    if (!o.offen) ell(px, yt, rx, ry, o.deckel || shade(col, 1.14));
    topNote(yt - ry);
    return { px, yt, yb, rx, ry };
  }

  function kuppel(px, yb, rw, hh, col, zwiebel) {
    const g = ctx.createLinearGradient(px - rw, 0, px + rw, 0);
    g.addColorStop(0, shade(col, 0.84)); g.addColorStop(0.32, shade(col, 1.3)); g.addColorStop(0.7, shade(col, 1)); g.addColorStop(1, shade(col, 0.88));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(px - rw, yb);
    if (zwiebel) { ctx.bezierCurveTo(px - rw * 1.4, yb - hh * 0.5, px - rw * 0.15, yb - hh * 0.72, px, yb - hh); ctx.bezierCurveTo(px + rw * 0.15, yb - hh * 0.72, px + rw * 1.4, yb - hh * 0.5, px + rw, yb); }
    else ctx.bezierCurveTo(px - rw, yb - hh * 1.33, px + rw, yb - hh * 1.33, px + rw, yb);
    ctx.closePath(); ctx.fill();
    ell(px - rw * 0.38, yb - hh * 0.5, rw * 0.14, hh * 0.2, "rgba(255,255,255,.6)");
    ctx.fillStyle = shade(col, 0.92); ctx.beginPath(); ctx.ellipse(px, yb, rw, rw * 0.2, 0, 0, PI); ctx.fill();
    topNote(yb - hh);
  }

  function krone(px, py, s) {
    const p = [[-0.5, 0], [0.5, 0], [0.56, -0.78], [0.27, -0.42], [0, -1], [-0.27, -0.42], [-0.56, -0.78]].map(([a, b]) => [px + a * s, py + b * s * 0.8]);
    const g = ctx.createLinearGradient(0, py - s * 0.8, 0, py);
    g.addColorStop(0, "#fff4b0"); g.addColorStop(0.5, "#ffd23f"); g.addColorStop(1, "#f7b21e");
    quad(p, g);
    ctx.strokeStyle = "#fff8d6"; ctx.lineWidth = Math.max(0.8, s * 0.06); ctx.lineJoin = "round"; pfad(p); ctx.stroke();
    ctx.fillStyle = "#fff8d6"; ctx.fillRect(px - s * 0.5, py - s * 0.2, s, s * 0.08);
    ell(px, py - s * 0.32, s * 0.09, s * 0.09, "#ff5d8f"); ell(px - s * 0.3, py - s * 0.28, s * 0.06, s * 0.06, "#16b5b0"); ell(px + s * 0.3, py - s * 0.28, s * 0.06, s * 0.06, "#16b5b0");
    [[0.56, -0.78], [0, -1], [-0.56, -0.78]].forEach(([a, b]) => ell(px + a * s, py + b * s * 0.8, s * 0.07, s * 0.07, "#ffffff"));
    topNote(py - s * 0.9);
  }

  function funkel(x, y, r, al) {
    ctx.fillStyle = `rgba(255,255,255,${al})`; ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, rr = i % 2 ? r * 0.22 : r; i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + rr, y); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,224,120,${al})`; ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, TAU); ctx.fill();
  }
  function glitzer(px, py, rad, t, seed, n = 4) {
    for (let i = 0; i < n; i++) {
      const k = Math.sin(t * 2.6 + seed + i * 1.9); if (k <= 0.15) continue;
      funkel(px + Math.sin(i * 2.4 + seed) * rad, py + Math.cos(i * 1.9 + seed * 0.7) * rad * 0.7, (2.5 + 3.5 * k) * cam.zoom, Math.min(1, k * 1.2));
    }
  }

  function palmeXY(x, y, s, t) {
    const T = tw() * s, h = T * 0.62, sw = Math.sin(t * 1.5 + x * 0.05) * T * 0.025;
    ell(x - T * 0.1, y + T * 0.015, T * 0.2, T * 0.06, "rgba(70,80,170,.16)");
    const tx = x + T * 0.08 + sw, ty = y - h, c = [x + T * 0.12, y - h * 0.5];
    for (let i = 0; i < 6; i++) {
      const p0 = qb([x, y], c, [tx, ty], i / 6), p1 = qb([x, y], c, [tx, ty], (i + 1) / 6), w0 = T * 0.045 * (1 - i / 6 * 0.4), w1 = T * 0.045 * (1 - (i + 1) / 6 * 0.4);
      quad([[p0[0] - w0, p0[1]], [p0[0] + w0, p0[1]], [p1[0] + w1, p1[1] + 0.8], [p1[0] - w1, p1[1] + 0.8]], shade(i % 2 ? "f3c95c" : "ffe08f"));
    }
    const bl = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.35 + Math.sin(t * 1.5 + i) * 0.06; bl.push([Math.cos(a), Math.sin(a) * 0.5, i]); }
    bl.sort((a, b) => a[1] - b[1]);
    for (const [dx, dy, i] of bl) {
      const L = T * (0.3 + (i % 2) * 0.06), ex = tx + dx * L, ey = ty + dy * L + L * 0.42, mx = tx + dx * L * 0.55, my = ty + dy * L * 0.5 - L * 0.2;
      const nl = Math.hypot(dx, dy) || 1, nx = -dy / nl * T * 0.065, ny = dx / nl * T * 0.065;
      ctx.fillStyle = shade(dy < -0.05 ? "2aa65a" : dy < 0.2 ? "3cbd62" : "58cf6c");
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(mx + nx, my + ny, ex, ey); ctx.quadraticCurveTo(mx - nx, my - ny, tx, ty); ctx.fill();
      ctx.strokeStyle = shade("9be88f", 1, 0.8); ctx.lineWidth = Math.max(0.5, T * 0.012); ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
      topNote(Math.min(my, ey) - T * 0.07);
    }
    ell(tx, ty, T * 0.04, T * 0.035, shade("ffd166"));
  }
  const palme = (cx, cy, s, t) => { const [x, y] = iso(cx, cy); palmeXY(x, y, s, t); };

  function busch(px, py, r, col) { ell(px, py - r * 0.6, r, r * 0.8, shade(col || "45bb5c")); ell(px - r * 0.3, py - r * 0.95, r * 0.55, r * 0.42, shade("8fe68a")); }

  // Leuchtschild (bildschirmparallel), unten-mittig bei (px, yb)
  function schild(px, yb, text, farbe, icon, gr = 1) {
    if (!schilderAn && text !== "Mega-Turm") return yb;
    const T = th(), fs = Math.max(7, Math.min(15, T * 0.3 * gr)), an = nachtAn();
    ctx.font = `700 ${fs}px Fredoka, Nunito, system-ui, sans-serif`;
    const tb = ctx.measureText(text).width, iw = icon ? fs * 1.3 : 0, w = tb + iw + fs * 1.1, h = fs * 1.6, x0 = px - w / 2, y0 = yb - h;
    linie([px - w * 0.3, yb + T * 0.2], [px - w * 0.3, yb - 1], shade("dfe6f0"), Math.max(1, fs * 0.14));
    linie([px + w * 0.3, yb + T * 0.2], [px + w * 0.3, yb - 1], shade("dfe6f0"), Math.max(1, fs * 0.14));
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, h * 0.4);
    ctx.fillStyle = an ? "#2c2f7c" : shade("ffffff"); ctx.fill();
    ctx.lineWidth = Math.max(1, fs * 0.17); ctx.strokeStyle = "#" + farbe.replace("#", "");
    if (an) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = fs * 0.9; }
    ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    if (icon) { ctx.shadowBlur = 0; ctx.font = `${fs * 1.05}px system-ui, sans-serif`; ctx.fillText(icon, x0 + fs * 0.55 + iw / 2, y0 + h / 2 + fs * 0.06); }
    ctx.font = `700 ${fs}px Fredoka, Nunito, system-ui, sans-serif`;
    ctx.fillStyle = an ? "#ffffff" : dunkel(farbe, 0.82);
    if (an) { ctx.shadowColor = "#" + farbe.replace("#", ""); ctx.shadowBlur = fs * 0.8; }
    ctx.fillText(text, x0 + fs * 0.55 + iw + tb / 2, y0 + h / 2 + fs * 0.06);
    ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
    topNote(y0);
    return y0;
  }

  function dachGarten(cx, cy, fx, fy, z) {
    const [A, B, C, D] = ecken(cx, cy, fx, fy);
    quad([A, B, C, D].map(p => hoch(p, z)), shade("8fdc7c"));
    const r = th() * 0.1;
    [[-0.65, -0.6], [0.6, -0.55], [-0.55, 0.55], [0.6, 0.6], [0, -0.75], [-0.75, 0]].forEach(([u, v], i) => { const [px, py] = iso(cx + u * fx, cy + v * fy); busch(px, py - z, r * (1 + (i % 2) * 0.35), i % 3 ? "45bb5c" : "3aae63"); if (i % 2) ell(px + r * 0.4, py - z - r * 1.2, r * 0.22, r * 0.22, shade(i % 4 === 1 ? "ff7fb0" : "ffd84a")); });
  }
  function dachPool(cx, cy, fx, fy, z) {
    const [A, B, C, D] = ecken(cx, cy, fx, fy);
    quad([A, B, C, D].map(p => hoch(p, z)), shade("f4f8fc", 1.05));
    const [a, b, c, d] = ecken(cx + fx * 0.1, cy - fy * 0.05, fx * 0.68, fy * 0.6).map(p => hoch(p, z));
    quad([a, b, c, d], shade("3fd3e0")); quad([a, b, [lerp(b[0], c[0], 0.5), lerp(b[1], c[1], 0.5)], [lerp(a[0], d[0], 0.5), lerp(a[1], d[1], 0.5)]], shade("7ff0f0"));
    linie([lerp(a[0], c[0], 0.3), lerp(a[1], c[1], 0.3)], [lerp(a[0], c[0], 0.45), lerp(a[1], c[1], 0.45)], "rgba(255,255,255,.85)", Math.max(0.8, th() * 0.03));
    for (let i = 0; i < 2; i++) { const [px, py] = iso(cx - fx * 0.75, cy + fy * (0.1 + i * 0.4)); quad([[px - th() * 0.12, py - z], [px + th() * 0.05, py - z - th() * 0.06], [px + th() * 0.12, py - z - th() * 0.02], [px - th() * 0.05, py - z + th() * 0.04]], shade("ffffff")); }
  }
  function heliPad(px, py, r) {
    ell(px, py, r, r * 0.5, shade("e9eef6", 0.9)); ell(px, py - r * 0.06, r, r * 0.5, shade("f4f7fb"));
    ctx.strokeStyle = shade("ffd166", 1.05); ctx.lineWidth = Math.max(1, r * 0.08); ctx.beginPath(); ctx.ellipse(px, py - r * 0.06, r * 0.75, r * 0.37, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = shade("16b5b0"); ctx.font = `800 ${Math.max(5, r * 0.55)}px Fredoka, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.save(); ctx.translate(px, py - r * 0.06); ctx.scale(1, 0.55); ctx.fillText("H", 0, 0); ctx.restore();
  }
  function fahne(px, py, h, col, t) {
    linie([px, py], [px, py - h], shade("f2f5fa"), Math.max(0.8, th() * 0.03));
    const w = Math.sin((t || 0) * 4 + px) * h * 0.04;
    quad([[px, py - h], [px + h * 0.42, py - h * 0.86 + w], [px, py - h * 0.7]], shade(col));
  }
  function gruendstueck(x, y, col, o = {}) {
    const GZ = th() * 0.05;
    quader(x + 0.5, y + 0.5, 0.47, 0.47, GZ, col, { deckel: shade(col, 1.02), links: shade(o.rand || "e7edf5", 0.85), rechts: shade(o.rand || "e7edf5", 0.98) });
    return GZ;
  }

  // ---------- Gebäude ----------
  function haus(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "a8ea92");
    const hx = cx - 0.07, hy = cy - 0.08, f = 0.25;
    quad([hoch(iso(hx - 0.06, hy + f), GZ), hoch(iso(hx + 0.06, hy + f), GZ), hoch(iso(hx + 0.06, cy + 0.46), GZ), hoch(iso(hx - 0.06, cy + 0.46), GZ)], shade("fff6dc"));
    if (k >= 1 && lvl >= 3) { const px = cx + 0.29, py = cy + 0.25; quader(px, py, 0.13, 0.15, T * 0.04, "ffffff", { z: GZ }); quad(ecken(px, py, 0.1, 0.12).map(p => hoch(p, GZ + T * 0.04)), shade("45d8e2")); quad(ecken(px + 0.03, py - 0.04, 0.05, 0.06).map(p => hoch(p, GZ + T * 0.04)), shade("8ff3f0")); }
    const h = T * (0.75 + 0.4 * (lvl - 1)) * k, hb = GZ + h;
    const q = quader(hx, hy, f, f, h, "fffaf0", { z: GZ });
    quad([hoch(q.D, GZ), hoch(q.C, GZ), hoch(q.C, GZ + T * 0.08), hoch(q.D, GZ + T * 0.08)], shade("8fe0dc", 0.9));
    quad([hoch(q.C, GZ), hoch(q.B, GZ), hoch(q.B, GZ + T * 0.08), hoch(q.C, GZ + T * 0.08)], shade("8fe0dc", 1));
    const E = T * 0.4;
    fenster(q.D, q.C, GZ + T * 0.1, hb - T * 0.04, { E, cols: 3, laeden: "16b5b0", kasten: "ff7fb0", seed: x + y, ohne: (r, c) => r === 0 && c === 1 });
    fenster(q.C, q.B, GZ + T * 0.1, hb - T * 0.04, { E, cols: 2, laeden: "16b5b0", seed: x * 3 + y });
    quad([fp(q.D, q.C, 0.4, GZ), fp(q.D, q.C, 0.6, GZ), fp(q.D, q.C, 0.6, GZ + T * 0.3), fp(q.D, q.C, 0.4, GZ + T * 0.3)], shade("16b5b0"));
    const kn = fp(q.D, q.C, 0.56, GZ + T * 0.14); ell(kn[0], kn[1], T * 0.025, T * 0.025, shade("ffd166"));
    if (k >= 1 && lvl >= 2) {
      const etagen = Math.floor((h - T * 0.1) / E);
      for (let r = 1; r < etagen; r++) {
        const z = GZ + T * 0.1 + r * E;
        quader(hx + f + 0.045, hy, 0.045, f * 0.72, T * 0.035, "ffffff", { z });
        const a = hoch(iso(hx + f + 0.09, hy - f * 0.72), z + T * 0.035), b = hoch(iso(hx + f + 0.09, hy + f * 0.72), z + T * 0.035);
        quad([a, b, hoch(b, T * 0.1), hoch(a, T * 0.1)], "rgba(200,242,255,.55)");
        linie(hoch(a, T * 0.1), hoch(b, T * 0.1), shade(lvl >= 4 ? "ffd166" : "ffffff"), Math.max(0.8, T * 0.025));
      }
    }
    let top = minY;
    if (k >= 1) {
      const S = walmdach(hx, hy, f + 0.045, hb, T * (0.42 + 0.03 * lvl), def.dach || "#ff8a5c", { gold: lvl >= 4 });
      if (lvl >= 4) ell(S[0], S[1], T * 0.05, T * 0.05, shade("ffd166", 1.1));
      if (lvl >= 5) krone(S[0], S[1] - T * 0.05, T * 0.42);
      [[-0.2, 0.33], [0.1, 0.34]].forEach(([u, v]) => { const [px, py] = iso(hx + u, hy + v); busch(px, py - GZ, T * 0.09, "4cc462"); ell(px + T * 0.04, py - GZ - T * 0.13, T * 0.03, T * 0.03, shade("ff7fb0")); });
      if (lvl >= 2) palme(cx + 0.31, cy - 0.3, 0.5, 0);
      top = minY;
    }
    return top;
  }

  function park(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "86e07e", { rand: "d9f3cf" });
    for (let i = 0; i < 4; i++) quad(rechteck(x + 0.05 + i * 0.225, y + 0.05, x + 0.16 + i * 0.225, y + 0.95).map(p => hoch(p, GZ)), shade("97e88c"));
    const weg = shade("fff4d6");
    quad(rechteck(cx - 0.06, y + 0.04, cx + 0.06, y + 0.96).map(p => hoch(p, GZ)), weg);
    quad(rechteck(x + 0.04, cy - 0.06, x + 0.96, cy + 0.06).map(p => hoch(p, GZ)), weg);
    if (k < 1) return minY;
    [[-0.3, 0.3, "ff7fb0"], [0.3, 0.32, "ffd84a"], [0.32, -0.3, "c98bff"]].forEach(([u, v, c], i) => {
      const [px, py] = iso(cx + u, cy + v); ell(px, py - GZ, T * 0.2, T * 0.1, shade("5cc96a")); for (let b = 0; b < 6; b++) ell(px + Math.cos(b * 1.1 + i) * T * 0.12, py - GZ - T * 0.03 + Math.sin(b * 1.1 + i) * T * 0.05, T * 0.035, T * 0.03, shade(b % 2 ? c : "ffffff"));
    });
    const palmen = [[-0.3, -0.3], [0.3, -0.26], [-0.3, 0.06], [0.08, 0.34], [-0.06, -0.38]].slice(0, Math.min(5, 1 + lvl));
    const zeichneP = vorne => palmen.forEach(([u, v], i) => { if ((u + v > 0) === vorne) palme(cx + u, cy + v, 0.62 + (i % 2) * 0.12, 0); });
    zeichneP(false);
    const [px, py] = iso(cx, cy), rx = 0.2 * tw() * 0.7071, ry = 0.2 * th() * 0.7071, yb = py - GZ;
    ell(px, yb + T * 0.03, rx * 1.05, ry * 1.05, shade(lvl >= 4 ? "ffd166" : "e9eef6", 0.85));
    ell(px, yb, rx * 1.05, ry * 1.05, shade(lvl >= 4 ? "ffd166" : "ffffff"));
    ell(px, yb + T * 0.01, rx * 0.82, ry * 0.82, shade("3fd3e0")); ell(px + rx * 0.2, yb - T * 0.01, rx * 0.4, ry * 0.3, shade("8ff3f0"));
    zylinder(cx, cy, 0.04, GZ, T * 0.2, lvl >= 4 ? "ffd166" : "ffffff");
    if (lvl >= 5) krone(px, py - GZ - T * 0.28, T * 0.32);
    if (lvl >= 3) [[0.3, 0.12], [0.12, 0.3]].forEach(([u, v]) => { const [bx, by] = iso(cx + u, cy + v); quad([[bx - T * 0.14, by - GZ - T * 0.08], [bx + T * 0.14, by - GZ - T * 0.08], [bx + T * 0.14, by - GZ - T * 0.03], [bx - T * 0.14, by - GZ - T * 0.03]], shade("ffffff", 0.95)); });
    zeichneP(true);
    return minY;
  }

  function laden(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "fff4dc"), f = 0.34, E = T * 0.42;
    const h = T * (0.85 + 0.38 * (lvl - 1)) * k, hb = GZ + h, farbe = def.farbe || "#ffd166", mk = (def.markise || "#ff5d5d").replace("#", "");
    const q = quader(cx, cy, f, f, h, farbe, { z: GZ });
    const zl = Math.min(hb - T * 0.04, GZ + E * 1.45);
    [[q.D, q.C, 0.86], [q.C, q.B, 1]].forEach(([P, Q, s]) => glasWand(P, Q, GZ + T * 0.06, zl - T * 0.06, { basis: "8fd8f0", hell: "e9fbff", seite: s, cols: 3, E: zl, glanz: true, warm: true }));
    quad([fp(q.D, q.C, 0.42, GZ), fp(q.D, q.C, 0.58, GZ), fp(q.D, q.C, 0.58, GZ + T * 0.36), fp(q.D, q.C, 0.42, GZ + T * 0.36)], shade("ffffff", 0.9));
    if (h > E * 1.9) {
      fenster(q.D, q.C, zl + T * 0.08, hb - T * 0.05, { E, cols: 3, seed: x + y * 2 });
      fenster(q.C, q.B, zl + T * 0.08, hb - T * 0.05, { E, cols: 3, seed: x * 2 + y });
      if (lvl >= 2 && k >= 1) {
        const n = Math.floor((hb - zl - T * 0.1) / E);
        for (let r = 0; r < n; r++) { const z = zl + T * 0.08 + r * E; quader(cx, cy + f + 0.04, f * 0.75, 0.04, T * 0.03, "ffffff", { z }); const a = hoch(iso(cx - f * 0.75, cy + f + 0.08), z + T * 0.03), b = hoch(iso(cx + f * 0.75, cy + f + 0.08), z + T * 0.03); quad([a, b, hoch(b, T * 0.09), hoch(a, T * 0.09)], "rgba(200,242,255,.55)"); linie(hoch(a, T * 0.09), hoch(b, T * 0.09), shade(lvl >= 4 ? "ffd166" : "ffffff"), Math.max(0.8, T * 0.025)); }
      }
    }
    if (k < 1) return minY;
    const out = T * 0.2, zz = zl;
    [[q.D, q.C, -1], [q.C, q.B, 1]].forEach(([P, Q, sg]) => {
      for (let i = 0; i < 6; i++) {
        const a = fp(P, Q, i / 6, zz), b = fp(P, Q, (i + 1) / 6, zz), c = [b[0] + sg * out * 0.5, b[1] + out], d = [a[0] + sg * out * 0.5, a[1] + out];
        quad([a, b, c, d], i % 2 ? shade("ffffff", sg < 0 ? 0.92 : 1) : shade(mk, sg < 0 ? 0.9 : 1));
        ctx.fillStyle = i % 2 ? shade("ffffff", 0.92) : shade(mk, 0.85); ctx.beginPath(); ctx.arc((c[0] + d[0]) / 2, (c[1] + d[1]) / 2, Math.hypot(c[0] - d[0], c[1] - d[1]) / 2, 0, PI); ctx.fill();
      }
    });
    quader(cx, cy, f + 0.02, f + 0.02, T * 0.06, "ffffff", { z: hb, offen: true, kante: lvl >= 4 ? shade("ffd166", 1.1) : undefined });
    if (lvl >= 3) { dachGarten(cx - 0.12, cy - 0.12, 0.16, 0.16, hb); const [ux, uy] = iso(cx + 0.18, cy - 0.15); schirmXY(ux, uy - hb, mk, 0.75); }
    const [px, py] = iso(cx, cy);
    const y0 = schild(px, py - hb - T * 0.1, def.name || "", mk, def.icon, 0.9);
    if (lvl >= 5) krone(px, y0 - T * 0.05, T * 0.42);
    return minY;
  }

  function hochhaus(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "f2f5fa"), wolke = def.id === "wolkenkratzer";
    [[-0.38, 0.38], [0.38, -0.38], [0.38, 0.38]].forEach(([u, v]) => { const [bx, by] = iso(cx + u, cy + v); quader(cx + u, cy + v, 0.06, 0.06, T * 0.07, "ffffff", { z: GZ }); busch(bx, by - GZ - T * 0.07, T * 0.08); });
    const Htot = T * ((def.hoehe || 2.4) + 0.75 * (lvl - 1)) * k, basis = (def.farbe || "#5fa8d3").replace("#", "");
    const stufen = k < 1 ? [[0.3, 1]] : lvl >= 2 ? [[0.3, 0.7], [0.24, 0.19], [0.18, 0.11]] : [[0.3, 0.8], [0.23, 0.2]];
    let z = GZ, f = 0.3;
    stufen.forEach(([ff, anteil], si) => {
      f = ff; const hh = Htot * anteil, [A, B, C, D] = ecken(cx, cy, f, f);
      glasWand(D, C, z, z + hh, { basis, hell: wolke ? "bfe0ff" : "d8f1ff", seite: 0.86, cols: 4, seed: x + si, E: T * 0.32 });
      glasWand(C, B, z, z + hh, { basis, hell: "ffe9a6", seite: 1, cols: 4, seed: y + si, E: T * 0.32, linie: wolke ? "ffd166" : "ffffff", linieA: wolke ? 0.6 : 0.42 });
      if (!wolke) for (let zz = z + T * 0.64; zz < z + hh - T * 0.1; zz += T * 0.64) { zug([fp(D, C, 0, zz), fp(D, C, 1, zz), fp(C, B, 1, zz)], shade("ffffff", 1, 0.9), Math.max(1, T * 0.05)); }
      if (si === 0) { glasWand(D, C, z, z + T * 0.4, { basis: "bdeeff", hell: "ffffff", seite: 0.9, cols: 3, glanz: false }); quader(cx, cy + f + 0.05, f * 0.5, 0.05, T * 0.03, "ffd166", { z: z + T * 0.4 }); }
      quad([A, B, C, D].map(p => hoch(p, z + hh)), shade("eef2f8", 1.05));
      quader(cx, cy, f + 0.012, f + 0.012, T * 0.06, lvl >= 4 || wolke ? "ffd166" : "ffffff", { z: z + hh - T * 0.03, offen: true, kante: lvl >= 3 ? shade("fff1b0") : undefined });
      zug([fp(C, C, 0, z), fp(C, C, 0, z + hh)], shade(lvl >= 3 || wolke ? "ffd166" : "ffffff", 1.05), Math.max(1, T * 0.04));
      z += hh;
    });
    if (k < 1) return minY;
    const [px, py] = iso(cx, cy);
    if (lvl >= 3) { if (wolke) heliPad(px, py - z, f * tw() * 0.62); else dachPool(cx, cy, f * 0.9, f * 0.9, z); }
    else quader(cx + 0.05, cy - 0.06, 0.07, 0.07, T * 0.14, "e3e9f2", { z });
    if (lvl >= 2) {
      const sh = T * (0.55 + 0.18 * lvl);
      quad([[px - T * 0.06, py - z], [px + T * 0.06, py - z], [px, py - z - sh]], shade("ffd166", 1.05));
      linie([px, py - z], [px, py - z - sh * 1.12], shade("fff1b0"), Math.max(0.8, T * 0.03));
    }
    if (lvl >= 5) krone(px - T * 0.32, py - z - T * 0.05, T * 0.36);
    return minY;
  }

  const fabrikGeo = (x, y, lvl, k = 1) => { const T = th(), h = T * (0.85 + 0.22 * (lvl - 1)) * k; return { h, GZ: T * 0.05, cx: x + 0.44, cy: y + 0.44, f: 0.32, kamine: [[x + 0.62, y + 0.24, T * (1.0 + 0.12 * lvl)], [x + 0.3, y + 0.22, T * (0.8 + 0.1 * lvl)]].slice(0, lvl >= 2 ? 2 : 1) }; };
  function fabrik(def, x, y, k, lvl) {
    const T = th(), G = fabrikGeo(x, y, lvl, k), GZ = gruendstueck(x, y, "fff0f6"), { cx, cy, f, h } = G, hb = GZ + h, pink = (def.farbe || "#ff9ec4").replace("#", "");
    const q = quader(cx, cy, f, f, h, pink, { z: GZ });
    quad([hoch(q.D, hb - T * 0.12), hoch(q.C, hb - T * 0.12), hoch(q.C, hb - T * 0.05), hoch(q.D, hb - T * 0.05)], shade("ffffff", 0.92));
    quad([hoch(q.C, hb - T * 0.12), hoch(q.B, hb - T * 0.12), hoch(q.B, hb - T * 0.05), hoch(q.C, hb - T * 0.05)], shade("ffffff"));
    fenster(q.D, q.C, GZ + T * 0.12, hb - T * 0.14, { E: T * 0.5, cols: 4, ws: 0.62, wh: 0.62, glas: "c9f1ff", seed: x, ohne: (r, c) => r === 0 && c === 1 });
    fenster(q.C, q.B, GZ + T * 0.12, hb - T * 0.14, { E: T * 0.5, cols: 4, ws: 0.62, wh: 0.62, glas: "c9f1ff", seed: y });
    quad([fp(q.D, q.C, 0.3, GZ), fp(q.D, q.C, 0.5, GZ), fp(q.D, q.C, 0.5, GZ + T * 0.38), fp(q.D, q.C, 0.3, GZ + T * 0.38)], shade("ffffff", 0.95));
    for (let i = 0; i < 3; i++) quad([fp(q.D, q.C, 0.3, GZ + T * (0.08 + i * 0.1)), fp(q.D, q.C, 0.5, GZ + T * (0.08 + i * 0.1)), fp(q.D, q.C, 0.5, GZ + T * (0.11 + i * 0.1)), fp(q.D, q.C, 0.3, GZ + T * (0.11 + i * 0.1))], shade("ff7fb0"));
    if (k < 1) return minY;
    G.kamine.forEach(([kx, ky, kh]) => { const seg = kh / 4; for (let j = 0; j < 4; j++) zylinder(kx, ky, 0.055, hb + j * seg, seg + 0.5, j % 2 ? "ffffff" : "ff6fa8", { offen: j < 3 }); const [kpx, kpy] = iso(kx, ky); ell(kpx, kpy - hb - kh, 0.055 * tw() * 0.75, 0.055 * th() * 0.75, shade("ffd166")); ell(kpx, kpy - hb - kh, 0.04 * tw() * 0.7, 0.04 * th() * 0.7, shade("b0447a", 1)); });
    const n = 3, w = 2 * f / n, zt = T * 0.32;
    for (let i = 0; i < n; i++) {
      const x0 = cx - f + i * w, x1 = x0 + w;
      quad([hoch(iso(x0, cy - f), hb), hoch(iso(x0, cy + f), hb), hoch(iso(x1, cy + f), hb + zt), hoch(iso(x1, cy - f), hb + zt)], shade("ffc1da", 1.06));
      quad([hoch(iso(x0, cy + f), hb), hoch(iso(x1, cy + f), hb), hoch(iso(x1, cy + f), hb + zt)], shade(pink, 0.84));
      quad([hoch(iso(x1, cy + f), hb), hoch(iso(x1, cy - f), hb), hoch(iso(x1, cy - f), hb + zt), hoch(iso(x1, cy + f), hb + zt)], nachtAn() ? "#ffd977" : shade("bfeeff", 1.02));
    }
    if (lvl >= 2) { const tx = cx + 0.4, ty = cy + 0.05; zylinder(tx, ty, 0.1, GZ, T * 0.75, "ffb3d4"); const [tpx, tpy] = iso(tx, ty); for (let d = 0; d < 5; d++) ell(tpx - T * 0.1 + (d % 3) * T * 0.1, tpy - GZ - T * (0.2 + d * 0.1), T * 0.03, T * 0.03, shade("ffffff")); kuppel(tpx, tpy - GZ - T * 0.75, 0.1 * tw() * 0.7071, T * 0.12, "ffd166"); }
    const [sx, sy] = fp(q.D, q.C, 0.55, hb - T * 0.18);
    schild(sx, sy, "Schoko-Fabrik", "ff4f9a", "🍬", 0.95);
    if (lvl >= 4) { const [lx, ly] = iso(cx - f * 0.7, cy + f * 0.5), lh = T * 1.0, ly2 = ly - hb - zt * 0.3; linie([lx, ly2], [lx, ly2 - lh], shade("ffffff"), Math.max(1, T * 0.06)); ell(lx, ly2 - lh, T * 0.26, T * 0.26, shade("ff5d9e")); ctx.strokeStyle = shade("ffffff"); ctx.lineWidth = Math.max(1, T * 0.05); ctx.beginPath(); for (let a = 0; a < 14; a += 0.3) { const r = a / 14 * T * 0.22; ctx.lineTo(lx + Math.cos(a) * r, ly2 - lh + Math.sin(a) * r); } ctx.stroke(); if (lvl >= 5) krone(lx, ly2 - lh - T * 0.24, T * 0.38); }
    return minY;
  }

  function segelHotel(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "ffffff");
    quad(rechteck(x + 0.1, y + 0.1, x + 0.9, y + 0.9).map(p => hoch(p, GZ)), shade("44d4e0"));
    quad(rechteck(x + 0.1, y + 0.1, x + 0.9, y + 0.3).map(p => hoch(p, GZ)), shade("7feaee"));
    const pd = zylinder(cx - 0.05, cy - 0.05, 0.3, GZ, T * 0.14, "fffaf0", { deckel: shade("fffdf6", 1.05) });
    ctx.strokeStyle = shade("ffd166", 1.05); ctx.lineWidth = Math.max(1, T * 0.04); ctx.beginPath(); ctx.ellipse(pd.px, pd.yt, pd.rx, pd.ry, 0, 0, PI); ctx.stroke();
    const px = pd.px, yb = pd.yt, h = T * (3.9 + 0.6 * (lvl - 1)) * k;
    const mB = [px - T * 0.45, yb], mT = [px - T * 0.33, yb - h];
    const spineB = [px - T * 0.95, yb - T * 0.02];
    const iB = [px - T * 0.2, yb + T * 0.02], iC = [px + T * 0.08, yb - h * 0.5], iT = [px - T * 0.3, yb - h * 0.96];
    const oB = [px + T * 0.42, yb + T * 0.06], oC = [px + T * 1.5, yb - h * 0.5];
    // Rückgrat (Außenskelett)
    const spC = [px - T * 0.95, yb - h * 0.55];
    ctx.lineCap = "round"; ctx.strokeStyle = shade("f4f7fc", 0.92); ctx.lineWidth = Math.max(1.5, T * 0.13);
    ctx.beginPath(); ctx.moveTo(...spineB); ctx.quadraticCurveTo(spC[0], spC[1], mT[0], mT[1]); ctx.stroke();
    ctx.lineWidth = Math.max(0.8, T * 0.045); ctx.beginPath();
    for (let i = 1; i < 7; i++) { const u = i / 7, a = qb(spineB, spC, mT, u), b = [lerp(mB[0], mT[0], u), lerp(mB[1], mT[1], u)], a2 = qb(spineB, spC, mT, Math.min(1, u + 1 / 7)); ctx.moveTo(...a); ctx.lineTo(...b); ctx.moveTo(...b); ctx.lineTo(...a2); }
    ctx.stroke(); topNote(mT[1]);
    // Zimmer-Band (Glas)
    ctx.beginPath(); ctx.moveTo(...mB); ctx.lineTo(...mT); for (let i = 20; i >= 0; i--) ctx.lineTo(...qb(iB, iC, iT, i / 20)); ctx.closePath();
    const gg = ctx.createLinearGradient(0, yb - h, 0, yb); gg.addColorStop(0, shade("ffe9a6")); gg.addColorStop(0.5, shade("7fc4ea", 0.95)); gg.addColorStop(1, shade("5fa8d3", 0.9));
    ctx.fillStyle = gg; ctx.fill();
    ctx.save(); ctx.clip(); ctx.strokeStyle = nachtAn() ? "rgba(255,217,119,.9)" : shade("ffffff", 1, 0.5); ctx.lineWidth = Math.max(0.6, T * 0.025); ctx.beginPath();
    for (let zz = T * 0.18; zz < h; zz += T * 0.2) { ctx.moveTo(px - T * 0.6, yb - zz); ctx.lineTo(px + T * 0.5, yb - zz); } ctx.stroke(); ctx.restore();
    // Segel
    ctx.beginPath(); for (let i = 0; i <= 20; i++) ctx.lineTo(...qb(iB, iC, iT, i / 20)); for (let i = 20; i >= 0; i--) ctx.lineTo(...qb(oB, oC, iT, i / 20)); ctx.closePath();
    const sg = ctx.createLinearGradient(px, 0, px + T * 1.2, 0);
    if (nachtAn()) { sg.addColorStop(0, "#c9b6ff"); sg.addColorStop(0.6, "#f0c4ff"); sg.addColorStop(1, "#ffd6f2"); }
    else { sg.addColorStop(0, shade("eaf2fb", 0.94)); sg.addColorStop(0.55, shade("ffffff")); sg.addColorStop(1, shade("ffffff", 1.1)); }
    ctx.fillStyle = sg; ctx.fill();
    ctx.save(); ctx.clip(); ctx.strokeStyle = nachtAn() ? "rgba(255,255,255,.4)" : shade("b9cbe3", 1, 0.55); ctx.lineWidth = Math.max(0.6, T * 0.022); ctx.beginPath();
    for (let i = 1; i < 9; i++) { const u = i / 9, a = qb(iB, iC, iT, u), b = qb(oB, oC, iT, u); ctx.moveTo(...a); ctx.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + T * 0.12, b[0], b[1]); }
    ctx.stroke(); ctx.restore();
    if (k < 1) return minY;
    zug(Array.from({ length: 21 }, (_, i) => qb(oB, oC, iT, i / 20)), lvl >= 4 ? shade("ffd166", 1.05) : shade("ffffff"), Math.max(1, T * (lvl >= 4 ? 0.06 : 0.04)));
    if (lvl >= 3) { const hy = yb - h * 0.84, hx = px - T * 0.85; linie([hx + T * 0.3, hy + T * 0.25], [mB[0] + (mT[0] - mB[0]) * 0.8, hy + T * 0.05], shade("e3eaf3"), Math.max(1, T * 0.06)); heliPad(hx, hy, T * 0.42); }
    let tipY = mT[1];
    if (lvl >= 2) { const sh = T * (0.5 + 0.14 * lvl); linie(mT, [mT[0] + T * 0.03, mT[1] - sh], shade("ffd166", 1.05), Math.max(1, T * 0.05)); tipY = mT[1] - sh; }
    if (lvl >= 5) krone(mT[0] + T * 0.35, mT[1] + T * 0.05, T * 0.4);
    topNote(tipY);
    return minY;
  }

  function mall(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "f2f6fb"), f = 0.42, E = T * 0.4;
    const h = T * (1.05 + 0.3 * (lvl - 1)) * k, hb = GZ + h, glas = (def.farbe || "#8fd0e0").replace("#", "");
    const q = quader(cx, cy, f, f, h, "f7fbff", { z: GZ });
    [[q.D, q.C, 0.86], [q.C, q.B, 1]].forEach(([P, Q, s]) => {
      glasWand(P, Q, GZ + T * 0.04, GZ + E * 1.15, { basis: glas, hell: "eafcff", seite: s, cols: 5, E: E * 1.2, warm: true });
      for (let zz = GZ + E * 1.5; zz < hb - E * 0.5; zz += E) quad([fp(P, Q, 0.04, zz), fp(P, Q, 0.96, zz), fp(P, Q, 0.96, zz + E * 0.45), fp(P, Q, 0.04, zz + E * 0.45)], nachtAn() ? "#ffe08a" : shade(glas, s * 1.02));
    });
    ["ff7fb0", "ffd166", "16b5b0", "ff8a5c"].forEach((c, i) => { const a = fp(q.D, q.C, 0.06 + i * 0.24, GZ + E * 1.17), b = fp(q.D, q.C, 0.2 + i * 0.24, GZ + E * 1.17); quad([a, b, [b[0] - T * 0.05, b[1] + T * 0.1], [a[0] - T * 0.05, a[1] + T * 0.1]], shade(c, 0.95)); });
    const e0 = fp(q.D, q.C, 0.4, GZ), e1 = fp(q.D, q.C, 0.6, GZ), e2 = fp(q.D, q.C, 0.6, GZ + E * 1.7), e3 = fp(q.D, q.C, 0.4, GZ + E * 1.7);
    ctx.beginPath(); ctx.moveTo(...e0); ctx.lineTo(...e1); ctx.lineTo(e2[0], e2[1] + T * 0.15); ctx.quadraticCurveTo((e2[0] + e3[0]) / 2, (e2[1] + e3[1]) / 2 - T * 0.2, e3[0], e3[1] + T * 0.15); ctx.closePath();
    ctx.fillStyle = nachtAn() ? "#ffe9a6" : shade("cff3ff"); ctx.fill(); ctx.strokeStyle = shade("ffd166", 1.05); ctx.lineWidth = Math.max(1, T * 0.05); ctx.stroke();
    if (k < 1) return minY;
    quader(cx, cy, f + 0.015, f + 0.015, T * 0.07, lvl >= 4 ? "ffd166" : "ffffff", { z: hb - T * 0.02, offen: true, kante: lvl >= 4 ? shade("fff1b0") : undefined });
    if (lvl >= 2) { quad(ecken(cx, cy, f * 0.92, f * 0.92).map(p => hoch(p, hb)), shade("8fdc7c")); [[-0.75, 0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, -0.75]].forEach(([u, v]) => { const [bx, by] = iso(cx + u * f, cy + v * f); busch(bx, by - hb, T * 0.1); }); }
    const [px, py] = iso(cx, cy), rw = 0.25 * tw() * 0.7071;
    zylinder(cx, cy, 0.25, hb, T * 0.12, "ffffff");
    kuppel(px, py - hb - T * 0.12, rw, T * (0.55 + 0.04 * lvl), "7fe0ea");
    ctx.strokeStyle = shade("ffd166", 1.05); ctx.lineWidth = Math.max(0.8, T * 0.03); ctx.beginPath();
    const db = py - hb - T * 0.12, dh = T * (0.55 + 0.04 * lvl);
    [-0.6, -0.2, 0.2, 0.6].forEach(u => { ctx.moveTo(px + rw * u, db + rw * 0.2 * Math.sqrt(1 - u * u)); ctx.quadraticCurveTo(px + rw * u * 1.1, db - dh * 0.9, px, db - dh); }); ctx.stroke();
    ell(px, db - dh, T * 0.05, T * 0.05, shade("ffd166", 1.1));
    if (lvl >= 3) [q.A, q.B, q.D].forEach((p, i) => fahne(p[0], p[1] - hb, T * 0.7, ["ff5d8f", "16b5b0", "ffd166"][i], 0));
    const [sx, sy] = fp(q.D, q.C, 0.5, hb - T * 0.05);
    schild(sx, sy + T * 0.12, "Leon-Mall", "16b5b0", def.icon || "🛍️");
    if (lvl >= 5) krone(px, db - dh - T * 0.06, T * 0.42);
    return minY;
  }

  function tennis(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "6fd07a", { rand: "d9f3cf" });
    quad(rechteck(x + 0.1, y + 0.14, x + 0.9, y + 0.86).map(p => hoch(p, GZ)), shade("2fb7c9"));
    quad(rechteck(x + 0.18, y + 0.22, x + 0.82, y + 0.78).map(p => hoch(p, GZ)), shade("3fc6d8"));
    ctx.strokeStyle = shade("ffffff", 1, 0.95); ctx.lineWidth = Math.max(1, tw() / 45); ctx.beginPath();
    const L = (a, b) => { const p = hoch(iso(...a), GZ), q = hoch(iso(...b), GZ); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
    L([x + 0.18, y + 0.22], [x + 0.82, y + 0.22]); L([x + 0.82, y + 0.22], [x + 0.82, y + 0.78]); L([x + 0.82, y + 0.78], [x + 0.18, y + 0.78]); L([x + 0.18, y + 0.78], [x + 0.18, y + 0.22]);
    L([x + 0.18, y + 0.3], [x + 0.82, y + 0.3]); L([x + 0.18, y + 0.7], [x + 0.82, y + 0.7]); L([x + 0.32, y + 0.5], [x + 0.68, y + 0.5]); L([x + 0.32, y + 0.3], [x + 0.32, y + 0.7]); L([x + 0.68, y + 0.3], [x + 0.68, y + 0.7]);
    ctx.stroke();
    if (k < 1) return minY;
    if (lvl >= 2) { const a = iso(x + 0.06, y + 0.06), b = iso(x + 0.94, y + 0.06), c = iso(x + 0.06, y + 0.94); quad([hoch(c, GZ), hoch(a, GZ), hoch(a, GZ + T * 0.35), hoch(c, GZ + T * 0.35)], "rgba(22,181,176,.22)"); quad([hoch(a, GZ), hoch(b, GZ), hoch(b, GZ + T * 0.35), hoch(a, GZ + T * 0.35)], "rgba(22,181,176,.22)"); zug([hoch(c, GZ + T * 0.35), hoch(a, GZ + T * 0.35), hoch(b, GZ + T * 0.35)], shade("ffffff"), Math.max(1, T * 0.04)); }
    if (lvl >= 3) quader(cx, y + 0.06, 0.3, 0.04, T * 0.18, "ffffff", { z: GZ, deckel: shade("ff7fb0") });
    const n0 = hoch(iso(cx, y + 0.16), GZ), n1 = hoch(iso(cx, y + 0.84), GZ);
    quad([n0, n1, hoch(n1, T * 0.16), hoch(n0, T * 0.16)], "rgba(255,255,255,.55)");
    linie(hoch(n0, T * 0.16), hoch(n1, T * 0.16), shade("ffffff"), Math.max(1, T * 0.04));
    linie(n0, hoch(n0, T * 0.18), shade("ffffff", 0.9), Math.max(1, T * 0.04)); linie(n1, hoch(n1, T * 0.18), shade("ffffff", 0.9), Math.max(1, T * 0.04));
    if (lvl >= 4) { const [ux, uy] = iso(x + 0.95, cy); linie([ux, uy - GZ], [ux, uy - GZ - T * 0.5], shade("ffffff"), Math.max(1, T * 0.05)); quader(x + 0.95, cy, 0.05, 0.05, T * 0.08, "ffd166", { z: GZ + T * 0.5 }); }
    if (lvl >= 5) { const [kx, ky] = iso(cx, cy); krone(kx, ky - GZ - T * 0.7, T * 0.42); }
    return minY;
  }

  const stadionGeo = (x, y, lvl, k = 1) => ({ r1: 0.5, hW: th() * (0.3 + 0.05 * (lvl - 1)) * k, mast: th() * (1.05 + 0.08 * lvl) });
  function stadion(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "8fe08a", { rand: "d9f3cf" }), G = stadionGeo(x, y, lvl, k);
    const [px, py0] = iso(cx, cy), py = py0 - GZ, rx = G.r1 * tw() * 0.7071, ry = G.r1 * th() * 0.7071, hW = G.hW;
    const masten = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => [cx + u * 0.43, cy + v * 0.43, u + v]);
    const mast = ([mx, my]) => { if (k < 1) return; const [a, b] = iso(mx, my), top = b - GZ - G.mast; linie([a, b - GZ], [a, top], shade("f2f5fa", 0.95), Math.max(1, T * 0.05)); quad([[a - T * 0.14, top - T * 0.1], [a + T * 0.14, top - T * 0.1], [a + T * 0.14, top + T * 0.06], [a - T * 0.14, top + T * 0.06]], shade("ffffff")); for (let i = 0; i < 3; i++) ell(a - T * 0.09 + i * T * 0.09, top - T * 0.02, T * 0.03, T * 0.03, nachtAn() ? "#fff6c9" : shade("ffe08a")); };
    masten.filter(m => m[2] < 0).forEach(mast);
    const g = ctx.createLinearGradient(px - rx, 0, px + rx, 0);
    g.addColorStop(0, shade("ffffff", 0.8)); g.addColorStop(0.65, shade("ffffff", 1.02)); g.addColorStop(1, shade("ffffff", 0.9));
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(px - rx, py - hW); ctx.lineTo(px - rx, py); ctx.ellipse(px, py, rx, ry, 0, PI, 0, true); ctx.lineTo(px + rx, py - hW); ctx.closePath(); ctx.fill();
    ctx.lineWidth = Math.max(1, T * 0.07);
    [["16b5b0", 0.3], ["ff7fb0", 0.55]].forEach(([c, f]) => { ctx.strokeStyle = shade(c); ctx.beginPath(); ctx.ellipse(px, py - hW * f, rx, ry, 0, 0, PI); ctx.stroke(); });
    ctx.strokeStyle = shade("dfe7f2", 0.95); ctx.lineWidth = Math.max(0.7, T * 0.03); ctx.beginPath();
    for (let a = 0.25; a < PI; a += 0.3) { const xx = px + Math.cos(a) * rx, yy = py + Math.sin(a) * ry; ctx.moveTo(xx, yy - hW * 0.62); ctx.lineTo(xx, yy - hW * 0.95); } ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.ellipse(px, py - hW, rx, ry, 0, 0, TAU); ctx.clip();
    const ringe = ["16b5b0", "ffffff", "ff9ec4", "ffffff", "16b5b0", "8fe0dc"];
    ringe.forEach((c, i) => { const u = i / ringe.length, r = lerp(G.r1, 0.33, u), z = lerp(hW, hW * 0.6, u); ell(px, py - z, r * tw() * 0.7071, r * th() * 0.7071, shade(c, 0.95)); });
    ell(px, py - hW * 0.55, 0.33 * tw() * 0.7071, 0.33 * th() * 0.7071, shade("4cc463"));
    const zf = GZ + hW * 0.55;
    for (let i = 0; i < 6; i++) quad(rechteck(cx - 0.22 + i * 0.44 / 6, cy - 0.14, cx - 0.22 + (i + 1) * 0.44 / 6, cy + 0.14).map(p => hoch(p, zf)), shade(i % 2 ? "5fd373" : "4cc463"));
    ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.lineWidth = Math.max(0.8, tw() / 60); ctx.beginPath();
    const L = (a, b) => { const p = hoch(iso(...a), zf), q = hoch(iso(...b), zf); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
    L([cx - 0.2, cy - 0.12], [cx + 0.2, cy - 0.12]); L([cx + 0.2, cy - 0.12], [cx + 0.2, cy + 0.12]); L([cx + 0.2, cy + 0.12], [cx - 0.2, cy + 0.12]); L([cx - 0.2, cy + 0.12], [cx - 0.2, cy - 0.12]); L([cx, cy - 0.12], [cx, cy + 0.12]);
    L([cx - 0.2, cy - 0.06], [cx - 0.14, cy - 0.06]); L([cx - 0.14, cy - 0.06], [cx - 0.14, cy + 0.06]); L([cx - 0.14, cy + 0.06], [cx - 0.2, cy + 0.06]);
    L([cx + 0.2, cy - 0.06], [cx + 0.14, cy - 0.06]); L([cx + 0.14, cy - 0.06], [cx + 0.14, cy + 0.06]); L([cx + 0.14, cy + 0.06], [cx + 0.2, cy + 0.06]);
    ctx.stroke(); const [mpx, mpy] = hoch(iso(cx, cy), zf); ctx.beginPath(); ctx.ellipse(mpx, mpy, 0.05 * tw() * 0.7071, 0.05 * th() * 0.7071, 0, 0, TAU); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = lvl >= 3 ? shade("ffffff", 1, 0.95) : shade("ffffff", 0.98); ctx.lineWidth = Math.max(1.2, T * (lvl >= 3 ? 0.14 : 0.06)); ctx.beginPath(); ctx.ellipse(px, py - hW, rx * 0.97, ry * 0.97, 0, 0, TAU); ctx.stroke();
    if (lvl >= 4) { ctx.strokeStyle = shade("ffd166", 1.05); ctx.lineWidth = Math.max(0.8, T * 0.035); ctx.beginPath(); ctx.ellipse(px, py - hW, rx * 0.9, ry * 0.9, 0, 0, TAU); ctx.stroke(); }
    topNote(py - hW - ry);
    if (k < 1) return minY;
    if (lvl >= 2) [0.6, 1.4, 2.2, 3.0, 3.8, 4.6, 5.4].forEach((a, i) => { const fx = px + Math.cos(a) * rx * 0.98, fy = py - hW + Math.sin(a) * ry * 0.98; if (Math.sin(a) < 0) fahne(fx, fy, T * 0.35, ["ff5d8f", "ffd166", "16b5b0"][i % 3], 0); });
    masten.filter(m => m[2] >= 0).forEach(mast);
    if (lvl >= 5) krone(px, py - hW - ry - T * 0.15, T * 0.45);
    return minY;
  }

  function palast(def, x, y, k, lvl) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "fff8ec", { rand: "ffe7a3" });
    quad(rechteck(cx - 0.12, cy + 0.34, cx + 0.12, cy + 0.47).map(p => hoch(p, GZ)), shade("45d8e2"));
    const bx = cx - 0.05, by = cy - 0.06, f = 0.3, hb = T * (0.95 + 0.2 * (lvl - 1)) * k, zt = GZ + hb;
    const turm = (u, v) => { const tx = bx + u * f, ty = by + v * f, th_ = hb * 1.35, z = zylinder(tx, ty, 0.075, GZ, th_, "fffaf0"); ctx.fillStyle = shade("ffd166"); ctx.fillRect(z.px - z.rx, z.yt + T * 0.08, z.rx * 2, T * 0.05); if (k >= 1) { kuppel(z.px, z.yt, z.rx * 1.15, T * 0.42, "ffc531", true); linie([z.px, z.yt - T * 0.42], [z.px, z.yt - T * 0.58], shade("ffd166"), Math.max(0.8, T * 0.03)); } };
    turm(-1, -1);
    const q = quader(bx, by, f, f, hb, "fffaf0", { z: GZ });
    const bogen = (P, Q, s0, s1, z0, z1, col) => { const a = fp(P, Q, s0, z0), b = fp(P, Q, s1, z0), c = fp(P, Q, s1, z1), d = fp(P, Q, s0, z1), m = fp(P, Q, (s0 + s1) / 2, z1 + (z1 - z0) * 0.35); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.quadraticCurveTo(m[0], m[1] - (z1 - z0) * 0.1, d[0], d[1]); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
    const fz = nachtAn() ? "#ffd977" : shade("ffe9a6");
    [[q.D, q.C], [q.C, q.B]].forEach(([P, Q]) => {
      const reihen = Math.max(1, Math.floor((hb - T * 0.3) / (T * 0.45)));
      for (let r = 0; r < reihen; r++) for (let c = 0; c < 4; c++) { if (P === q.D && r === 0 && (c === 1 || c === 2)) continue; bogen(P, Q, 0.08 + c * 0.235, 0.2 + c * 0.235, GZ + T * 0.1 + r * T * 0.45, GZ + T * 0.3 + r * T * 0.45, fz); }
      quad([fp(P, Q, 0, zt - T * 0.1), fp(P, Q, 1, zt - T * 0.1), fp(P, Q, 1, zt - T * 0.04), fp(P, Q, 0, zt - T * 0.04)], shade("ffd166", P === q.D ? 0.95 : 1.05));
    });
    bogen(q.D, q.C, 0.36, 0.64, GZ, GZ + T * 0.42, shade("ffd166", 0.95)); bogen(q.D, q.C, 0.4, 0.6, GZ, GZ + T * 0.36, nachtAn() ? "#fff1b8" : shade("bfeeff"));
    if (k >= 1) {
      quader(bx, by, f + 0.015, f + 0.015, T * 0.06, "ffd166", { z: zt, offen: true });
      [[-0.55, 0.55], [0.55, -0.55]].forEach(([u, v]) => { const [wx, wy] = iso(bx + u * f, by + v * f); kuppel(wx, wy - zt, 0.09 * tw() * 0.7071, T * 0.28, "ffffff"); linie([wx, wy - zt - T * 0.28], [wx, wy - zt - T * 0.4], shade("ffd166"), Math.max(0.8, T * 0.03)); });
      const d = zylinder(bx, by, 0.16, zt, T * (0.3 + 0.04 * lvl), "fffaf0");
      for (let i = 0; i < 4; i++) ell(d.px - d.rx * 0.6 + i * d.rx * 0.4, d.yt + T * 0.17, T * 0.03, T * 0.07, fz);
      const kh = T * (0.95 + 0.08 * lvl);
      kuppel(d.px, d.yt, d.rx * 1.12, kh, "ffc531", true);
      linie([d.px, d.yt - kh], [d.px, d.yt - kh - T * 0.3], shade("ffd166", 1.05), Math.max(1, T * 0.05));
      ell(d.px, d.yt - kh - T * 0.32, T * 0.06, T * 0.06, shade("ffd166", 1.15));
      if (lvl >= 5) krone(d.px, d.yt - kh - T * 0.4, T * 0.4);
    }
    turm(-1, 1); turm(1, -1); turm(1, 1);
    if (k >= 1) { palme(cx + 0.36, cy + 0.1, 0.55, 0); palme(cx - 0.3, cy + 0.38, 0.55, 0); }
    return minY;
  }

  function gebaeudeRoh(def, x, y, t, k, lvl) {
    minY = Infinity;
    switch (def.look) {
      case "haus": haus(def, x, y, k, lvl); break;
      case "park": park(def, x, y, k, lvl); break;
      case "laden": laden(def, x, y, k, lvl); break;
      case "turm": hochhaus(def, x, y, k, lvl); break;
      case "fabrik": fabrik(def, x, y, k, lvl); break;
      case "segel": segelHotel(def, x, y, k, lvl); break;
      case "mall": mall(def, x, y, k, lvl); break;
      case "sport": if (def.id === "stadion") stadion(def, x, y, k, lvl); else tennis(def, x, y, k, lvl); break;
      case "palast": palast(def, x, y, k, lvl); break;
      default: { const GZ = gruendstueck(x, y, "f2f5fa"); quader(x + 0.5, y + 0.5, 0.32, 0.32, th() * (1 + 0.3 * (lvl - 1)) * k, (def.farbe || "#8fd0e0").replace("#", ""), { z: GZ }); }
    }
    return minY === Infinity ? iso(x + 0.5, y + 0.5)[1] : minY;
  }

  // Bewegte Teile, die nicht ins Sprite gehören
  function gebaeudeLive(def, x, y, t, lvl, top) {
    const T = th(), [bx, by] = iso(x + 0.5, y + 0.5);
    if (def.look === "fabrik") {
      const G = fabrikGeo(x, y, lvl);
      G.kamine.forEach(([kx, ky, kh], ki) => {
        const [px, py] = iso(kx, ky), y0 = py - G.GZ - G.h - kh;
        for (let i = 0; i < 4; i++) {
          const u = ((t * 0.5 + i / 4 + ki * 0.13) % 1), r = (3 + u * 7) * cam.zoom;
          ctx.globalAlpha = (1 - u) * 0.85; ell(px + Math.sin(t * 2 + i) * 3 * cam.zoom + u * 10 * cam.zoom, y0 - u * T * 1.4, r, r * 0.85, i % 2 ? "#ffd1e6" : "#ffffff");
        }
        const u = (t * 0.35 + ki * 0.5) % 1; ctx.globalAlpha = Math.sin(u * PI); herz(px - 6 * cam.zoom, y0 - T * 0.4 - u * T * 1.6, 4 * cam.zoom); ctx.globalAlpha = 1;
      });
    } else if (def.look === "park") {
      const [px, py] = iso(x + 0.5, y + 0.5), y0 = py - T * 0.05 - T * 0.2;
      ctx.fillStyle = "rgba(255,255,255,.9)";
      for (let i = 0; i < 6; i++) { const u = ((t * 1.2 + i / 6) % 1), a = i / 6 * TAU; ctx.beginPath(); ctx.arc(px + Math.cos(a) * u * T * 0.25, y0 - Math.sin(u * PI) * T * 0.25 + u * T * 0.12, 1.2 * cam.zoom, 0, TAU); ctx.fill(); }
    } else if (def.look === "sport" && def.id !== "stadion") {
      const u = (Math.sin(t * 2.2) + 1) / 2, [p0, p1] = [iso(x + 0.25, y + 0.5), iso(x + 0.75, y + 0.5)], h = Math.abs(Math.sin(t * 4.4)) * T * 0.35;
      ell(lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u) - T * 0.05, 1.6 * cam.zoom, 0.7 * cam.zoom, "rgba(40,60,120,.25)");
      ell(lerp(p0[0], p1[0], u), lerp(p0[1], p1[1], u) - T * 0.08 - h, 2 * cam.zoom, 2 * cam.zoom, "#e8ff4a");
    } else if (def.id === "stadion" && nacht > 0.3) {
      const G = stadionGeo(x, y, lvl);
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = nacht * 0.45;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([u, v]) => { const [a, b] = iso(x + 0.5 + u * 0.43, y + 0.5 + v * 0.43); lichtFleck(a, b - T * 0.05 - G.mast, T * 0.42); });
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    } else if (def.look === "turm" && lvl >= 2 && nacht > 0.3) {
      if (Math.sin(t * 3 + x) > 0.2) { ctx.globalCompositeOperation = "lighter"; lichtFleck(bx, top + 2, T * 0.35, "pink"); ctx.globalCompositeOperation = "source-over"; ell(bx, top + 2, 1.6 * cam.zoom, 1.6 * cam.zoom, "#ff8fb8"); }
    }
    if (lvl >= 5 || def.look === "palast") glitzer(bx, top + T * 0.5, T * 0.55, t, x * 3 + y, lvl >= 5 ? 5 : 3);
  }
  function herz(x, y, s) { ctx.fillStyle = "#ff6fa8"; ctx.beginPath(); ctx.moveTo(x, y + s * 0.9); ctx.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.6, y - s, x, y - s * 0.3); ctx.bezierCurveTo(x + s * 0.6, y - s, x + s * 1.4, y - s * 0.1, x, y + s * 0.9); ctx.fill(); }

  // ---------- Sprite-Cache ----------
  const sprites = new Map();
  let regenBudget = 0, zoomStabil = true, letzteZoom = -1, zoomZeit = 0, scratch = null, scratchCtx = null;
  function spriteBauen(cx, cy, fn, alt) {
    const T = th(), SW = Math.ceil(tw() * 2.1), SH = Math.ceil(T * 18), nW = Math.ceil(SW * DPR), nH = Math.ceil(SH * DPR);
    if (!scratch) { scratch = document.createElement("canvas"); scratch.width = nW; scratch.height = nH; scratchCtx = scratch.getContext("2d"); }
    if (scratch.width < nW || scratch.height < nH) { scratch.width = Math.max(scratch.width, nW); scratch.height = Math.max(scratch.height, nH); }
    const sc = scratchCtx; sc.setTransform(1, 0, 0, 1, 0, 0); sc.clearRect(0, 0, nW + 2, nH + 2); sc.setTransform(DPR, 0, 0, DPR, 0, 0);
    sc.globalAlpha = 1; sc.globalCompositeOperation = "source-over"; sc.setLineDash([]); sc.lineCap = "butt"; sc.lineJoin = "miter";
    const ax = SW / 2, ay = SH - T * 1.4, altCtx = ctx, altOvr = ovr;
    ctx = sc; ovr = [ax - (cx - cy) * tw() / 2, ay - (cx + cy) * th() / 2];
    let top;
    try { top = fn(); } finally { ctx = altCtx; ovr = altOvr; }
    const y0d = Math.max(0, Math.floor((top - T * 0.25) * DPR)), hD = nH - y0d;
    const c = (alt && alt.c) || document.createElement("canvas");
    c.width = nW; c.height = Math.max(1, hD);
    c.getContext("2d").drawImage(scratch, 0, y0d, nW, hD, 0, 0, nW, hD);
    const y0 = y0d / DPR;
    return { c, w: nW / DPR, h: hD / DPR, ax, ay: ay - y0, topY: top - y0, zoom: cam.zoom, tint: tintKey, used: frame };
  }
  function sprite(key, cx, cy, fn) {
    const [bx, by] = iso(cx, cy);
    let e = sprites.get(key);
    if (!e || e.zoom !== cam.zoom || e.tint !== tintKey) {
      if (zoomStabil && (!e || regenBudget-- > 0)) { e = spriteBauen(cx, cy, fn, e); sprites.set(key, e); }
      else if (!e) return fn();
    }
    e.used = frame;
    const s = cam.zoom / e.zoom;
    let dx = bx - e.ax * s, dy = by - e.ay * s;
    if (s === 1) { dx = Math.round(dx * DPR) / DPR; dy = Math.round(dy * DPR) / DPR; }
    ctx.drawImage(e.c, dx, dy, e.w * s, e.h * s);
    return dy + e.topY * s;
  }
  function leeren() { sprites.clear(); boden = null; pboden = null; wolken.clear(); gradCache.clear(); farbCache.clear(); }

  function zeichneGebaeude(g, def, x, y, t, fortschritt) {
    const k = fortschritt == null ? 1 : Math.max(0.03, Math.min(1, fortschritt));
    const lvl = Math.max(1, Math.min(5, (g && g.lvl) || 1));
    let top;
    if (k >= 1 && ctx === mainCtx && !ovr) top = sprite("g|" + def.id + "|" + lvl + "|" + x + "," + y, x + 0.5, y + 0.5, () => gebaeudeRoh(def, x, y, 0, 1, lvl));
    else top = gebaeudeRoh(def, x, y, t, k, lvl);
    if (k >= 1) gebaeudeLive(def, x, y, t, lvl, top);
    else geruest(x, y, k);
    return top;
  }
  function geruest(x, y, k) {
    const T = th(), hz = T * (0.4 + 1.4 * k), [A, B, C, D] = ecken(x + 0.5, y + 0.5, 0.42, 0.42);
    ctx.strokeStyle = "rgba(255,179,71,.85)"; ctx.lineWidth = Math.max(1, T * 0.04); ctx.beginPath();
    [D, C, B].forEach(p => { ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], p[1] - hz); });
    for (let z = T * 0.35; z <= hz + 0.1; z += T * 0.35) { ctx.moveTo(D[0], D[1] - z); ctx.lineTo(C[0], C[1] - z); ctx.lineTo(B[0], B[1] - z); }
    ctx.stroke();
  }

  // ---------- Mega-Turm ----------
  // Vorbild: der höchste Turm der Welt. Y-förmiger Grundriss (drei Flügel um einen sechseckigen Kern),
  // die Flügel springen spiralförmig in vielen Stufen zurück und enden auf unterschiedlichen Höhen,
  // darüber verjüngt sich der Kern, ganz oben sitzt eine lange, sehr schlanke Nadelspitze.
  // Maße in Kachelhöhen th() bzw. im Grundriss in Feld-Einheiten (Mitte des Feldes = 0,0).
  const MT = { HB: 11.0, KRONE: 0.5, NADEL: 3.3, S: 0.17, L0: 0.33 };
  const FL_WINKEL = [60, 180, 300];   // Flügelrichtungen im Grundriss (Grad); 60° zeigt zum Betrachter
  const MT_PLAN = (() => {
    const N = 7, h0 = 0.09, h1 = 0.64, reihe = [1, 2, 0], fl = [[], [], []], stand = [0, 0, 0], hAlt = [0, 0, 0];
    const laenge = k => MT.L0 * Math.max(0, 1 - Math.pow(k / N, 1.35));
    for (let j = 0; j < 3 * N; j++) {           // 21 Rücksprünge, reihum an den drei Flügeln (Spirale)
      const w = reihe[j % 3], h = h0 + (h1 - h0) * j / (3 * N - 1);
      fl[w].push([hAlt[w], h, laenge(stand[w])]); hAlt[w] = h; stand[w]++;
    }
    const kern = [[0, 0.7, MT.S], [0.7, 0.77, 0.15], [0.77, 0.84, 0.13], [0.84, 0.9, 0.112], [0.9, 0.95, 0.094], [0.95, 1, 0.078]];
    return { fl, kern };
  })();
  const MT_GL = ["fff4c4", "ffe58a", "ffd75e", "ffc531"].map(hexRGB);   // Lichtseite (oben -> unten)
  const MT_GS = ["ffd9ae", "f5b48c", "eaa07a", "e0a325"].map(hexRGB);   // Schattenseite: warmes Gold / Rosé
  const MT_LICHT = [0.944, -0.33];
  const gradR = g => g * PI / 180;
  const hexP = (s, a) => [s * Math.cos(gradR(a)), s * Math.sin(gradR(a))];
  const rgbHex = c => c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
  const sichtbar = (P, Q) => (Q[1] - P[1]) - (Q[0] - P[0]) > 1e-6;   // Außennormale zeigt zum Betrachter (+x,+y)

  function mtCtx(cx, cy, z0) {
    const T = th(), [px, py] = iso(cx, cy);
    return { T, px, py, z0, H: T * MT.HB, S: (u, v, z) => { const p = iso(cx + u, cy + v); return [p[0], p[1] - z0 - z]; }, grad: new Map(), polys: [] };
  }
  function mtFarbe(C, k) {
    const kk = Math.round(k * 10) / 10;
    let g = C.grad.get(kk); if (g) return g;
    g = ctx.createLinearGradient(0, C.py - C.z0 - C.H, 0, C.py - C.z0);
    [0, 0.3, 0.72, 1].forEach((s, i) => g.addColorStop(s, shade(rgbHex(mixA(MT_GS[i], MT_GL[i], kk)))));
    C.grad.set(kk, g); return g;
  }
  // eine senkrechte Glaswand von P nach Q (Grundriss) zwischen z0 und z1
  function mtWand(C, P, Q, z0, z1) {
    if (!sichtbar(P, Q)) return;
    const nx = Q[1] - P[1], ny = P[0] - Q[0], nl = Math.hypot(nx, ny) || 1;
    const k = Math.max(0, Math.min(1, 0.5 + 0.5 * (nx * MT_LICHT[0] + ny * MT_LICHT[1]) / nl));
    const a = C.S(P[0], P[1], z0), b = C.S(Q[0], Q[1], z0), c = C.S(Q[0], Q[1], z1), d = C.S(P[0], P[1], z1), T = C.T;
    const poly = [a, b, c, d]; quad(poly, mtFarbe(C, k)); C.polys.push(poly);
    const at = (s, dz) => [lerp(a[0], b[0], s), lerp(a[1], b[1], s) - dz];
    if (nq > 0.3) {   // Fensterbänder leuchten warm
      const E = T * 0.2, seed = Math.round((P[0] + P[1]) * 97);
      ctx.fillStyle = `rgba(255,${Math.round(205 + 20 * k)},120,${Math.min(0.95, nq * 1.05)})`;
      for (let z = z0 + E * 0.3, r = 0; z + E * 0.5 < z1; z += E, r++) {
        if ((r * 5 + seed) % 7 === 0) continue;
        pfad([at(0.06, z - z0), at(0.94, z - z0), at(0.94, z - z0 + E * 0.42), at(0.06, z - z0 + E * 0.42)]); ctx.fill();
      }
    }
    // feine senkrechte Lisenen
    const n = Math.max(2, Math.min(12, Math.round(Math.abs(b[0] - a[0]) / 3.2))), hz = z1 - z0;
    ctx.lineWidth = Math.max(0.45, T * 0.016);
    ctx.strokeStyle = k > 0.5 ? "rgba(255,255,255,.5)" : "rgba(255,240,225,.42)"; ctx.beginPath();
    for (let i = 1; i < n; i++) { const p = at(i / n, 0), q = at(i / n, hz); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    ctx.stroke();
    ctx.strokeStyle = k > 0.5 ? "rgba(224,163,37,.2)" : "rgba(214,128,110,.18)"; ctx.beginPath();
    for (let i = 0; i < n; i++) { const p = at((i + 0.5) / n, 0), q = at((i + 0.5) / n, hz); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    ctx.stroke();
    const kb = Math.min(hz, T * 0.07);   // helle Kante am Rücksprung
    quad([at(0, hz - kb), at(1, hz - kb), at(1, hz), at(0, hz)], shade(k > 0.5 ? "fffaf0" : "ffe9d6"));
    if (k > 0.7) { ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(0.6, T * 0.03); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(d[0], d[1]); ctx.stroke(); }
  }
  function mtPrisma(C, pts, z0, z1, zLo, zHi) {
    const a = Math.max(z0, zLo), b = Math.min(z1, zHi); if (b - a < 0.05) return;
    const n = pts.length;
    for (let i = 0; i < n; i++) mtWand(C, pts[i], pts[(i + 1) % n], a, b);
    const p = pts.map(q => C.S(q[0], q[1], b));
    quad(p, shade("fff5d2")); C.polys.push(p);
    ctx.strokeStyle = shade("ffffff", 1, 0.95); ctx.lineWidth = Math.max(0.7, C.T * 0.035); ctx.lineJoin = "round"; ctx.beginPath();
    for (let i = 0; i < n; i++) if (sichtbar(pts[i], pts[(i + 1) % n])) { ctx.moveTo(p[i][0], p[i][1]); ctx.lineTo(p[(i + 1) % n][0], p[(i + 1) % n][1]); }
    ctx.stroke();
  }
  const mtHex = s => [0, 1, 2, 3, 4, 5].map(i => hexP(s, -30 + 60 * i));
  function mtFluegel(C, w, zLo, zHi) {
    const f = FL_WINKEL[w], b1 = hexP(MT.S, f - 30), b2 = hexP(MT.S, f + 30), dx = Math.cos(gradR(f)), dy = Math.sin(gradR(f));
    MT_PLAN.fl[w].forEach(([h0, h1, L]) => { if (L > 0.004) mtPrisma(C, [b1, [b1[0] + dx * L, b1[1] + dy * L], [b2[0] + dx * L, b2[1] + dy * L], b2], h0 * C.H, h1 * C.H, zLo, zHi); });
  }
  // Turmkörper zwischen zLo und zHi (Pixel über dem Grundstück). Reihenfolge: hintere Flügel, Kern, vorderer Flügel.
  function mtKoerper(C, zLo, zHi) {
    mtFluegel(C, 1, zLo, zHi); mtFluegel(C, 2, zLo, zHi);
    MT_PLAN.kern.forEach(([h0, h1, s]) => mtPrisma(C, mtHex(s), h0 * C.H, h1 * C.H, zLo, zHi));
    mtFluegel(C, 0, zLo, zHi);
  }
  // Glanzstreifen über alle Glasflächen (schräg, durchgehend)
  function mtGlanz(C) {
    if (!C.polys.length) return;
    ctx.save(); ctx.beginPath();
    C.polys.forEach(p => { p.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); });
    ctx.clip();
    const T = C.T, al = nachtAn() ? 0.12 : 1, x0 = C.px - T * 1.5, x1 = C.px + T * 1.5, yb = C.py - C.z0;
    [[0.1, 0.5, 0.32], [0.2, 0.16, 0.22], [0.38, 0.7, 0.26], [0.5, 0.22, 0.2], [0.66, 0.6, 0.28], [0.82, 0.3, 0.22]].forEach(([h, w, A]) => {
      const y = yb - C.H * h;
      quad([[x0, y], [x1, y - T * 1.1], [x1, y - T * 1.1 - T * w], [x0, y - T * w]], `rgba(255,255,255,${A * al})`);
    });
    // weicher Lichtschein entlang der hellen Kante
    const g = ctx.createLinearGradient(C.px - T * 0.2, 0, C.px + T * 0.5, 0);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.45, `rgba(255,255,250,${0.22 * al})`); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(C.px - T * 0.2, yb - C.H - T, T * 0.7, C.H + T * 2);
    ctx.restore();
  }
  // Krone und lange Nadelspitze
  function mtNadel(C) {
    const T = C.T, H = C.H;
    mtPrisma(C, mtHex(0.062), H, H + T * 0.26, -1, 1e9);
    mtPrisma(C, mtHex(0.047), H + T * 0.26, H + T * MT.KRONE, -1, 1e9);
    const [bx, by] = C.S(0, 0, H + T * MT.KRONE), w0 = Math.max(1.3, 0.047 * tw() * 0.78), sh = T * MT.NADEL, yt = by - sh;
    quad([[bx - w0, by], [bx, by + w0 * 0.35], [bx, yt]], shade("f7c27a"));
    quad([[bx, by + w0 * 0.35], [bx + w0, by], [bx, yt]], shade("fff1b8"));
    ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = Math.max(0.5, T * 0.02); ctx.beginPath();
    [0.08, 0.17, 0.27, 0.38, 0.5].forEach(u => { const w = w0 * (1 - u) * 1.05, y = by - sh * u; ctx.moveTo(bx - w, y); ctx.lineTo(bx + w, y); });
    ctx.moveTo(bx + w0 * 0.35, by); ctx.lineTo(bx, yt); ctx.stroke();
    topNote(yt);
  }
  // aktueller Grundriss-Umriss auf Höhe hf (Anteil der Körperhöhe)
  function mtUmriss(hf) {
    const kr = MT_PLAN.kern.find(r => hf < r[1]) || MT_PLAN.kern[MT_PLAN.kern.length - 1], s = kr[2], out = [];
    for (let e = 0; e < 6; e++) {
      const phi = e * 60, w = FL_WINKEL.indexOf(phi), v1 = hexP(s, phi - 30), v2 = hexP(s, phi + 30);
      let L = 0; if (w >= 0) { const t = MT_PLAN.fl[w].find(r => hf >= r[0] && hf < r[1]); if (t) L = t[2]; }
      if (L > 0.004) { const dx = Math.cos(gradR(phi)) * L, dy = Math.sin(gradR(phi)) * L; out.push(v1, [v1[0] + dx, v1[1] + dy], [v2[0] + dx, v2[1] + dy]); }
      else out.push(v1);
    }
    return out;
  }
  // Baugerüst um die oberste Bau-Etage
  function mtGeruest(C, zA, zB, hf) {
    const T = C.T, pts = mtUmriss(hf).map(([u, v]) => { const r = Math.hypot(u, v) || 1; return [u + u / r * 0.03, v + v / r * 0.03]; }), n = pts.length;
    ctx.strokeStyle = "rgba(255,150,40,.95)"; ctx.lineWidth = Math.max(0.8, T * 0.035); ctx.lineCap = "round"; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const P = pts[i], Q = pts[(i + 1) % n]; if (!sichtbar(P, Q)) continue;
      [P, Q].forEach(R => { const p = C.S(R[0], R[1], zA), q = C.S(R[0], R[1], zB); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); topNote(q[1]); });
      for (let z = zA; z <= zB + 0.1; z += T * 0.22) { const p = C.S(P[0], P[1], z), q = C.S(Q[0], Q[1], z); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
    }
    ctx.stroke(); ctx.lineCap = "butt";
  }
  function turmPlatz(x, y) {
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = gruendstueck(x, y, "fffaf0", { rand: "ffe7a3" }), [px, py] = iso(cx, cy);
    const r = 0.46 * tw() * 0.7071, ry = 0.46 * th() * 0.7071;
    ell(px, py - GZ, r, ry, shade("ffe7a3")); ell(px, py - GZ, r * 0.92, ry * 0.92, shade("3fd3e0")); ell(px + r * 0.2, py - GZ - ry * 0.2, r * 0.4, ry * 0.25, shade("8ff3f0")); ell(px, py - GZ, r * 0.76, ry * 0.76, shade("fffdf6"));
    [[0.44, 0], [0, 0.44], [0.33, 0.33]].forEach(([u, v]) => { const [a, b] = iso(cx + u, cy + v); busch(a, b - GZ, T * 0.08, "45bb5c"); });
    return GZ;
  }
  const mtHoehe = stufe => th() * MT.HB * Math.min(10, stufe) / 10;
  function turmKoerper(stufe, x, y) {
    minY = Infinity;
    const T = th(), cx = x + 0.5, cy = y + 0.5, GZ = turmPlatz(x, y), [px, py] = iso(cx, cy);
    if (stufe <= 0) {
      quad(rechteck(x + 0.22, y + 0.22, x + 0.78, y + 0.78).map(p => hoch(p, GZ)), shade("c9e3f0", 0.9));
      quad(rechteck(x + 0.28, y + 0.28, x + 0.72, y + 0.72).map(p => hoch(p, GZ - T * 0.02)), shade("a9cfe2", 0.85));
      for (let i = 0; i < 3; i++) quader(cx - 0.1 + i * 0.07, cy + 0.32, 0.025, 0.12, T * 0.05, "ffc531", { z: GZ + i * T * 0.05 });
      [[0.2, 0.42], [0.42, 0.2], [-0.1, 0.42]].forEach(([u, v]) => { const [a, b] = iso(cx + u, cy + v); quad([[a - T * 0.06, b - GZ], [a + T * 0.06, b - GZ], [a, b - GZ - T * 0.22]], shade("ff8a5c")); quad([[a - T * 0.035, b - GZ - T * 0.08], [a + T * 0.035, b - GZ - T * 0.08], [a + T * 0.02, b - GZ - T * 0.13], [a - T * 0.02, b - GZ - T * 0.13]], shade("ffffff")); });
      schild(px, py - GZ - T * 0.75, "Mega-Turm", "ffb020", "🏗️", 1.05);
      return minY;
    }
    const C = mtCtx(cx, cy, GZ), zCut = mtHoehe(stufe);
    mtKoerper(C, -1, zCut);
    mtGlanz(C);
    if (stufe >= 10) mtNadel(C);
    else mtGeruest(C, Math.max(0, zCut - T * 0.66), zCut + T * 0.22, zCut / C.H - 0.002);
    return minY;
  }
  // Kapitel 2: Sonnen-Riesenrad in 2D (einfach, aber bunt). Stufen wie in js/wahrzeichen3d.js
  function zeichneRad(stufe, x, y, t, fortschritt) {
    const T = th(), [px, py] = iso(x + 0.5, y + 0.5), s = T / 25;
    stufe = Math.max(0, Math.min(10, stufe | 0));
    const bau = fortschritt !== null && fortschritt !== undefined && stufe < 10, zeig = i => i <= stufe || (bau && i === stufe + 1);
    const HA = T * 5.2, R = T * 4.3, ax = px, ay = py - HA;
    minY = py - T;
    ell(px, py, tw() * 0.5, th() * 0.5, "rgba(70,80,170,.12)");
    if (stufe === 0 && !bau) { ell(px, py, tw() * 0.36, th() * 0.36, "#f3eee4"); ctx.fillStyle = "#ffc531"; ctx.font = `700 ${Math.max(8, 10 * s)}px Fredoka, system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("RIESENRAD", px, py - T * 0.4); topNote(py - T * 0.6); }
    const geist = i => bau && i === stufe + 1 ? 0.4 + 0.2 * Math.sin(t * 5) : 1;
    if (zeig(1)) { ctx.globalAlpha = geist(1); ell(px, py, tw() * 0.42, th() * 0.42, "#ffffff"); ell(px, py, tw() * 0.36, th() * 0.36, "#ffd166"); ctx.globalAlpha = 1; }
    if (zeig(2)) { ctx.globalAlpha = geist(2); ctx.lineCap = "round"; [[-1, "#ffffff"], [1, "#ffffff"]].forEach(([d, c]) => linie([px + d * T * 1.1, py], [ax, ay], c, Math.max(2, 4 * s))); linie([px - T * 0.6, py - HA * 0.45], [px + T * 0.6, py - HA * 0.45], "#ffc531", Math.max(1, 2 * s)); ctx.globalAlpha = 1; }
    const w = stufe >= 5 ? t * 0.12 : 0;
    if (zeig(4)) { ctx.globalAlpha = geist(4); ctx.strokeStyle = "#ffc531"; ctx.lineWidth = Math.max(2, 4 * s); ctx.beginPath(); ctx.arc(ax, ay, R, 0, TAU); ctx.stroke(); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = Math.max(1, 2 * s); ctx.beginPath(); ctx.arc(ax, ay, R * 0.82, 0, TAU); ctx.stroke(); topNote(ay - R); ctx.globalAlpha = 1; }
    if (zeig(5)) { ctx.globalAlpha = geist(5); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + w; linie([ax, ay], [ax + Math.cos(a) * R, ay + Math.sin(a) * R], i % 2 ? "#ffffff" : "#ffe58a", Math.max(1, 1.5 * s)); } ctx.globalAlpha = 1; }
    if (zeig(8) && stufe >= 8) for (let i = 0; i < 32; i++) { const a = (i + 0.5) / 32 * TAU + w; ell(ax + Math.cos(a) * R, ay + Math.sin(a) * R, 1.6 * s + 1, 1.6 * s + 1, nacht > 0.3 && (i + Math.floor(t * 3)) % 3 ? "#fff6c9" : "#ffe38a"); }
    const nG = stufe >= 7 ? 16 : stufe >= 6 ? 8 : 0, farben = ["#ff7fb0", "#4fe0d8", "#ffd84a", "#b48cff", "#7fd6ff", "#5fd36b", "#ff9f43", "#ffffff"];
    for (let i = 0; i < nG; i++) { const a = i / nG * TAU + w, gx = ax + Math.cos(a) * R, gy = ay + Math.sin(a) * R; linie([gx, gy], [gx, gy + T * 0.35], "#ffc531", Math.max(1, s)); ctx.fillStyle = stufe >= 9 && i === 0 ? "#ffe58a" : farben[i % 8]; ctx.beginPath(); ctx.roundRect(gx - T * 0.32, gy + T * 0.3, T * 0.64, T * 0.55, T * 0.12); ctx.fill(); ctx.fillStyle = "#ffc531"; ctx.fillRect(gx - T * 0.36, gy + T * 0.26, T * 0.72, T * 0.1); topNote(gy); }
    if (zeig(3)) { ctx.globalAlpha = geist(3); ell(ax, ay, T * 0.95, T * 0.95, "#ffd84a"); ell(ax - T * 0.3, ay - T * 0.15, T * 0.1, T * 0.14, "#2b2550"); ell(ax + T * 0.3, ay - T * 0.15, T * 0.1, T * 0.14, "#2b2550"); ctx.strokeStyle = "#ff5d8f"; ctx.lineWidth = Math.max(1, 2 * s); ctx.beginPath(); ctx.arc(ax, ay + T * 0.05, T * 0.38, 0.2, PI - 0.2); ctx.stroke(); ctx.globalAlpha = 1; }
    if (zeig(9) && stufe >= 9) { ctx.save(); ctx.translate(ax, ay); ctx.rotate(w); funkel(0, 0, T * 1.2, 1); ctx.restore(); }
    if (stufe >= 10) { glitzer(ax, ay, R * 0.9, t, 11, 6); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.5; lichtFleck(ax, ay - R, T * 1.2); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
    else { const [kx, ky] = iso(x + 0.15, y + 0.15); topNote(dachKran(kx, ky, t, 1.2)); }
    return minY;
  }
  function zeichneTurm(stufe, x, y, t, fortschritt, art) {
    if (art === "rad") return zeichneRad(stufe, x, y, t, fortschritt);
    if (art === "palme") return zeichnePalmBrunnen(x, y, t);
    const T = th(), cx = x + 0.5, cy = y + 0.5, [px, py] = iso(cx, cy), GZ = T * 0.05;
    stufe = Math.max(0, Math.min(10, stufe | 0));
    let top;
    if (ctx === mainCtx && !ovr) top = sprite("mturm|" + stufe + "|" + x + "," + y, cx, cy, () => turmKoerper(stufe, x, y));
    else top = turmKoerper(stufe, x, y);
    let zTop = stufe > 0 ? mtHoehe(stufe) : 0;
    if (fortschritt !== null && fortschritt !== undefined && stufe < 10) {
      // die nächste Etage wächst live (nicht im Sprite)
      const k = Math.max(0.03, Math.min(1, fortschritt)), C = mtCtx(cx, cy, GZ), zNeu = zTop + T * MT.HB / 10 * k;
      minY = Infinity;
      mtKoerper(C, zTop, zNeu); mtGlanz(C);
      mtGeruest(C, zTop, zTop + T * MT.HB / 10 + T * 0.15, zNeu / C.H - 0.002);
      zTop = zNeu; top = Math.min(top, minY, py - GZ - zNeu);
    }
    if (stufe < 10) {
      const baut = stufe > 0 || fortschritt != null, [kx, ky] = baut ? iso(cx + 0.03, cy - 0.07) : iso(cx + 0.165, cy - 0.165);
      const kt = dachKran(kx, ky - (baut ? GZ + zTop : 0), t, baut ? 1 : 0.8);
      top = Math.min(top, kt);
      if (nacht > 0.3 && Math.sin(t * 3) > 0) { ctx.globalCompositeOperation = "lighter"; lichtFleck(kx, kt, T * 0.35, "pink"); ctx.globalCompositeOperation = "source-over"; }
    } else {
      const sp = top, s = 1 + 0.25 * Math.sin(t * 3);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.09 + 0.04 * Math.sin(t * 1.3); lichtFleck(px, py - GZ - T * MT.HB * 0.8, T * 1.3);   // dezentes Leuchten
      ctx.globalAlpha = 0.75; lichtFleck(px, sp + 2, T * 0.7 * s);
      if (nacht > 0.3 && Math.sin(t * 4) > 0.1) { ctx.globalAlpha = Math.min(1, nacht * 1.3); lichtFleck(px, sp + 2, T * 0.6, "pink"); }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      if (nacht > 0.3 && Math.sin(t * 4) > 0.1) ell(px, sp + 2, 1.8 * cam.zoom, 1.8 * cam.zoom, "#ff6f8f");
      ctx.save(); ctx.translate(px, sp + 1); ctx.rotate(t * 0.6); funkel(0, 0, T * 0.42 * s, 1); ctx.restore();
      glitzer(px, sp + T * 3.6, T * 0.5, t, 7, 5);
    }
    return top;
  }
  function gitter(x0, y0, x1, y1, w, col) {
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.8, w * 0.18); ctx.beginPath();
    ctx.moveTo(x0 - w / 2, y0); ctx.lineTo(x1 - w / 2, y1); ctx.moveTo(x0 + w / 2, y0); ctx.lineTo(x1 + w / 2, y1);
    const n = Math.max(2, Math.round(Math.abs(y1 - y0) / (w * 1.3)));
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n; ctx.moveTo(lerp(x0, x1, a) - w / 2, lerp(y0, y1, a)); ctx.lineTo(lerp(x0, x1, b) + w / 2, lerp(y0, y1, b)); }
    ctx.stroke(); topNote(Math.min(y0, y1));
  }
  function dachKran(x, y, t, s) {
    const T = th() * s, h = T * 1.7, w = T * 0.14, top = y - h;
    gitter(x, y, x, top, w, "#ffc531");
    const a = Math.sin(t * 0.8) * 1.2, L = T * 1.5, ex = x + Math.cos(a) * L, ey = top + Math.sin(a) * L * 0.35, bx = x - Math.cos(a) * L * 0.4, byy = top - Math.sin(a) * L * 0.14;
    linie([bx, byy], [ex, ey], "#ffc531", Math.max(1, T * 0.07));
    linie([x, top - T * 0.35], [ex, ey], "rgba(255,197,49,.8)", Math.max(0.6, T * 0.02)); linie([x, top - T * 0.35], [bx, byy], "rgba(255,197,49,.8)", Math.max(0.6, T * 0.02));
    ctx.fillStyle = "#ff8a5c"; ctx.fillRect(bx - T * 0.1, byy - T * 0.02, T * 0.2, T * 0.14);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(x - T * 0.1, top - T * 0.05, T * 0.2, T * 0.16);
    const hx = lerp(x, ex, 0.7), hy = lerp(top, ey, 0.7), lh = T * (0.5 + 0.25 * Math.sin(t * 1.3));
    linie([hx, hy], [hx, hy + lh], "#4a5a9a", Math.max(0.6, T * 0.02));
    ctx.fillStyle = "#16b5b0"; ctx.fillRect(hx - T * 0.12, hy + lh, T * 0.24, T * 0.12);
    return top - T * 0.35;
  }

  function kran(x, y, t, k) {
    const T = th(), [px0, py0] = iso(x + 0.86, y + 0.14), h = T * 2.8, w = T * 0.16, top = py0 - h;
    gitter(px0, py0, px0, top, w, "#ffc531");
    const a = Math.sin(t * 1.2) * 0.9, L = T * 1.9, ex = px0 + Math.cos(a) * L, ey = top + Math.sin(a) * L * 0.3, bx = px0 - Math.cos(a) * L * 0.38, by = top - Math.sin(a) * L * 0.11;
    ctx.lineCap = "round"; linie([bx, by], [ex, ey], "#ffc531", Math.max(1.5, T * 0.09));
    linie([px0, top - T * 0.45], [ex, ey], "rgba(255,197,49,.85)", 1); linie([px0, top - T * 0.45], [bx, by], "rgba(255,197,49,.85)", 1); linie([px0, top], [px0, top - T * 0.45], "#ffc531", Math.max(1, T * 0.06));
    ctx.fillStyle = "#ff8a5c"; ctx.fillRect(bx - T * 0.13, by - T * 0.02, T * 0.26, T * 0.18);
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.roundRect(px0 - T * 0.13, top - T * 0.02, T * 0.26, T * 0.2, T * 0.04); ctx.fill(); ctx.fillStyle = "#7fd6ff"; ctx.fillRect(px0 - T * 0.09, top + T * 0.02, T * 0.18, T * 0.08);
    const hx = lerp(px0, ex, 0.72), hy = lerp(top, ey, 0.72), lh = T * (0.9 + 0.3 * Math.sin(t * 1.4));
    linie([hx, hy], [hx, hy + lh], "#4a5a9a", 1);
    ctx.fillStyle = "#ff5d8f"; ctx.beginPath(); ctx.roundRect(hx - T * 0.16, hy + lh, T * 0.32, T * 0.16, T * 0.03); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.fillRect(hx - T * 0.13, hy + lh + T * 0.03, T * 0.26, T * 0.03);
    const [px, py] = iso(x + 0.5, y + 0.5), bw = T * 1.7, bh = Math.max(7, T * 0.26), yy = py + T * 0.38;
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.roundRect(px - bw / 2 - 2, yy - 2, bw + 4, bh + 4, (bh + 4) / 2); ctx.fill();
    ctx.fillStyle = "#d9eef0"; ctx.beginPath(); ctx.roundRect(px - bw / 2, yy, bw, bh, bh / 2); ctx.fill();
    const kk = Math.max(0, Math.min(1, k));
    if (kk > 0) { ctx.fillStyle = "#ffc531"; ctx.beginPath(); ctx.roundRect(px - bw / 2, yy, Math.max(bh, bw * kk), bh, bh / 2); ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.roundRect(px - bw / 2 + 2, yy + 1.5, Math.max(1, bw * kk - 4), bh * 0.3, bh * 0.15); ctx.fill(); }
  }

  // ---------- Fahrzeuge, Boote, Leute, Strand ----------
  const autoAlt = new Map();
  function auto(a, idx) {
    const key = idx + "|" + a.farbe + (a.lambo ? "L" : ""), alt = autoAlt.get(key);
    let dir = alt ? alt.dir : "x", sg = alt ? alt.sg : 1;
    if (alt) { const dx = a.x - alt.x, dy = a.y - alt.y; if (Math.abs(dx) + Math.abs(dy) > 1e-4 && Math.abs(dx) + Math.abs(dy) < 2) { dir = Math.abs(dx) >= Math.abs(dy) ? "x" : "y"; sg = Math.sign(dir === "x" ? dx : dy) || 1; } }
    else if (Math.abs((a.x % 1) - 0.5) < 0.31 && Math.abs((a.y % 1) - 0.5) >= 0.1) dir = "y";
    autoAlt.set(key, { x: a.x, y: a.y, dir, sg });
    const T = th(), col = String(a.farbe || "ff5d5d").replace("#", ""), lx = dir === "x" ? 0.17 : 0.085, ly = dir === "x" ? 0.085 : 0.17, [px, py] = iso(a.x, a.y);
    ell(px, py + T * 0.03, T * 0.36, T * 0.13, "rgba(50,60,140,.18)");
    [[-1, 1], [1, 1], [1, -1]].forEach(([u, v]) => { const [wx, wy] = iso(a.x + u * (lx - 0.04), a.y + v * (ly - 0.02)); ell(wx, wy - T * 0.03, T * 0.05, T * 0.04, "#2c3158"); });
    if (a.lambo) {
      quader(a.x, a.y, lx * 1.1, ly * 1.05, T * 0.1, "2b2d36", { z: T * 0.03 });
      const [s0, s1] = dir === "x" ? [iso(a.x - lx, a.y), iso(a.x + lx, a.y)] : [iso(a.x, a.y - ly), iso(a.x, a.y + ly)];
      linie(hoch(s0, T * 0.13), hoch(s1, T * 0.13), "#ffd166", Math.max(1, T * 0.04));
      quader(a.x - (dir === "x" ? 0.02 * sg : 0), a.y - (dir === "y" ? 0.02 * sg : 0), dir === "x" ? 0.08 : 0.06, dir === "x" ? 0.06 : 0.08, T * 0.07, "3d4f88", { z: T * 0.13, deckel: "#2b2d36" });
    } else {
      quader(a.x, a.y, lx, ly, T * 0.12, col, { z: T * 0.04 });
      quader(a.x - (dir === "x" ? 0.015 * sg : 0), a.y - (dir === "y" ? 0.015 * sg : 0), dir === "x" ? 0.095 : 0.07, dir === "x" ? 0.07 : 0.095, T * 0.1, "c9efff", { z: T * 0.16, deckel: shade(col, 1.15) });
    }
    if (nacht > 0.35) { const [hx, hy] = iso(a.x + (dir === "x" ? sg * (lx + 0.12) : 0), a.y + (dir === "y" ? sg * (ly + 0.12) : 0)); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = nacht * 0.7; lichtFleck(hx, hy - T * 0.06, T * 0.3); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
  }

  const HAUT = ["ffdcb8", "f9cfa6", "ffe3c6", "f3c79e"], HAAR = ["2b2d55", "ffd36b", "ff8a5c", "2b2d55", "3b3f7a"];
  function person(p, i, t) {
    const [px, py] = iso(p.x, p.y), s = cam.zoom * 0.95, ph = t * 9 + i * 1.7, sw = Math.sin(ph), b = Math.abs(Math.cos(ph)) * 0.8 * s;
    ell(px, py, 3.4 * s, 1.3 * s, "rgba(50,60,140,.2)");
    ctx.lineCap = "round"; ctx.strokeStyle = shade(i % 3 ? "3b4f9a" : "ffffff", 0.95); ctx.lineWidth = 1.8 * s; ctx.beginPath();
    ctx.moveTo(px - 1.1 * s, py - 5 * s - b); ctx.lineTo(px - 1.1 * s + sw * 1.6 * s, py - 0.6 * s); ctx.moveTo(px + 1.1 * s, py - 5 * s - b); ctx.lineTo(px + 1.1 * s - sw * 1.6 * s, py - 0.6 * s); ctx.stroke();
    const farbe = String(p.farbe || "ff5d8f").replace("#", "");
    ctx.strokeStyle = shade(HAUT[i % 4]); ctx.lineWidth = 1.4 * s; ctx.beginPath(); ctx.moveTo(px - 2.6 * s, py - 9.5 * s - b); ctx.lineTo(px - 3.2 * s - sw * 0.8 * s, py - 6.2 * s - b); ctx.moveTo(px + 2.6 * s, py - 9.5 * s - b); ctx.lineTo(px + 3.2 * s + sw * 0.8 * s, py - 6.2 * s - b); ctx.stroke();
    ctx.fillStyle = shade(farbe); ctx.beginPath(); ctx.roundRect(px - 2.8 * s, py - 11 * s - b, 5.6 * s, 6.6 * s, 2.2 * s); ctx.fill();
    ctx.fillStyle = shade(farbe, 1.25); ctx.fillRect(px - 1.8 * s, py - 10.4 * s - b, 1.2 * s, 4.5 * s);
    ell(px, py - 13.6 * s - b, 2.7 * s, 2.8 * s, shade(HAUT[i % 4]));
    ctx.fillStyle = shade(HAAR[i % 5]); ctx.beginPath(); ctx.arc(px, py - 14.1 * s - b, 2.8 * s, PI * 1.05, PI * 1.95); ctx.fill();
    if (i % 4 === 1) { ell(px, py - 15.6 * s - b, 4.4 * s, 1.3 * s, shade("ffe08a")); ell(px, py - 16.4 * s - b, 2.4 * s, 1.5 * s, shade("ffe08a", 1.1)); }
    if (i % 5 === 3) { linie([px + 3.2 * s, py - 6 * s - b], [px + 4.5 * s, py - 20 * s - b], "rgba(255,255,255,.8)", 0.6); ell(px + 4.5 * s, py - 22.5 * s - b, 2.6 * s, 3.2 * s, shade(["ff5d8f", "16b5b0", "ffd166"][i % 3])); }
  }

  function schirmXY(px, py, col, sk = 1) {
    const s = cam.zoom * sk, h = 15 * s, r = 10 * s, ay = py - h - 4 * s;
    linie([px, py], [px, py - h], shade("ffffff", 0.95), Math.max(0.8, 1.3 * s));
    for (let i = 0; i < 8; i++) {
      const a0 = i / 8 * TAU, a1 = (i + 1) / 8 * TAU;
      quad([[px, ay], [px + Math.cos(a0) * r, py - h + 2 * s + Math.sin(a0) * r * 0.42], [px + Math.cos(a1) * r, py - h + 2 * s + Math.sin(a1) * r * 0.42]], i % 2 ? shade("ffffff", Math.sin((a0 + a1) / 2) > 0 ? 0.95 : 1.05) : shade(col, Math.sin((a0 + a1) / 2) > 0 ? 0.95 : 1.1));
    }
    ell(px, ay, 1.4 * s, 1.4 * s, shade("ffd166"));
  }

  function prisma(base, ua, va, umriss, z0, z1, farbe, deckel) {
    const P = (u, v, z) => [base[0] + ua[0] * u + va[0] * v, base[1] + ua[1] * u + va[1] * v - z];
    const n = umriss.length, flaechen = [];
    for (let i = 0; i < n; i++) { const a = umriss[i], b = umriss[(i + 1) % n], pa = P(a[0], a[1], z0), pb = P(b[0], b[1], z0); flaechen.push({ y: (pa[1] + pb[1]) / 2, pts: [pa, pb, P(b[0], b[1], z1), P(a[0], a[1], z1)], hell: pb[0] - pa[0] }); }
    flaechen.sort((a, b) => a.y - b.y).forEach(f => quad(f.pts, shade(farbe, f.hell > 0 ? 0.98 : 0.82)));
    quad(umriss.map(([u, v]) => P(u, v, z1)), deckel || shade(farbe, 1.1));
    return P;
  }
  // Jacht: (x, y) in Feldkoordinaten, richtung "x" oder "y", sg ±1
  function jacht(x, y, richtung, sg, t, seed, gr = 1, segel = false) {
    const T = th(), bob = Math.sin(t * 1.8 + seed) * T * 0.03, [bx, by0] = iso(x, y), by = by0 + bob;
    const ux = richtung === "x" ? [tw() / 2 * sg, th() / 2 * sg] : [-tw() / 2 * sg, th() / 2 * sg], vx = richtung === "x" ? [-tw() / 2, th() / 2] : [tw() / 2, th() / 2];
    const L = 0.42 * gr, B = 0.13 * gr;
    ctx.strokeStyle = "rgba(255,255,255,.55)"; ctx.lineWidth = Math.max(1, T * 0.05); ctx.beginPath();
    const st = [bx - ux[0] * L * 0.9, by - ux[1] * L * 0.9];
    ctx.moveTo(st[0] + vx[0] * B * 0.6, st[1] + vx[1] * B * 0.6); ctx.lineTo(st[0] - ux[0] * L * 1.2 + vx[0] * B * 2, st[1] - ux[1] * L * 1.2 + vx[1] * B * 2);
    ctx.moveTo(st[0] - vx[0] * B * 0.6, st[1] - vx[1] * B * 0.6); ctx.lineTo(st[0] - ux[0] * L * 1.2 - vx[0] * B * 2, st[1] - ux[1] * L * 1.2 - vx[1] * B * 2); ctx.stroke();
    ell(bx, by + T * 0.04, (Math.abs(ux[0]) * L + Math.abs(vx[0]) * B) * 1.05, (Math.abs(ux[1]) * L + B * th() / 2) * 0.9, "rgba(255,255,255,.35)");
    const rumpf = [[-L, -B], [L * 0.45, -B], [L, 0], [L * 0.45, B], [-L, B]];
    const P = prisma([bx, by], ux, vx, rumpf, 0, T * 0.14 * gr, "ffffff", shade("f2f6fb"));
    const sA = P(-L, B, T * 0.06 * gr), sB = P(L * 0.45, B, T * 0.06 * gr), sC = P(L, 0, T * 0.06 * gr);
    zug([sA, sB, sC], shade("16b5b0"), Math.max(1, T * 0.04 * gr));
    if (segel) {
      const m0 = P(-L * 0.1, 0, T * 0.14 * gr), mh = T * 1.1 * gr;
      linie(m0, [m0[0], m0[1] - mh], shade("ffffff", 0.9), Math.max(0.8, T * 0.03));
      quad([[m0[0], m0[1] - mh], [m0[0], m0[1] - T * 0.1], [m0[0] + ux[0] * L * 0.8, m0[1] + ux[1] * L * 0.8 - T * 0.1]], shade("ffffff", 1.05));
      quad([[m0[0], m0[1] - mh * 0.85], [m0[0], m0[1] - T * 0.12], [m0[0] - ux[0] * L * 0.7, m0[1] - ux[1] * L * 0.7 - T * 0.12]], shade(seed % 2 ? "ff8fb8" : "ffd166"));
    } else {
      const kab = [[-L * 0.55, -B * 0.65], [L * 0.2, -B * 0.65], [L * 0.38, 0], [L * 0.2, B * 0.65], [-L * 0.55, B * 0.65]];
      prisma([bx, by - T * 0.14 * gr], ux, vx, kab, 0, T * 0.13 * gr, "ffffff", shade("ffffff", 1.08));
      const Q = (u, v, z) => [bx + ux[0] * u + vx[0] * v, by - T * 0.14 * gr + ux[1] * u + vx[1] * v - z];
      zug([Q(-L * 0.5, B * 0.66, T * 0.07 * gr), Q(L * 0.18, B * 0.66, T * 0.07 * gr), Q(L * 0.34, 0.01, T * 0.07 * gr)], nachtAn() ? "#ffd977" : shade("2f4d8f"), Math.max(1.2, T * 0.06 * gr));
      if (gr > 0.9) { prisma([bx, by - T * 0.27 * gr], ux, vx, [[-L * 0.4, -B * 0.4], [0, -B * 0.4], [L * 0.1, 0], [0, B * 0.4], [-L * 0.4, B * 0.4]], 0, T * 0.08 * gr, "ffffff"); const m = Q(-L * 0.15, 0, T * 0.21 * gr); linie(m, [m[0], m[1] - T * 0.2], shade("ffffff", 0.9), 1); ell(m[0], m[1] - T * 0.2, 1.3, 1.3, shade("ff5d8f")); }
    }
  }

  // ---------- Himmel, Meer, Wolken ----------
  const gradCache = new Map();
  const ST_H = [0, 0.38, 0.66, 0.86, 1];
  const H_TAG = ["3d9df0", "7cc8f7", "c6ecf7", "fff0bd", "ffd96e"].map(hexRGB);
  const H_GOLD = ["4568cf", "9b82dd", "ff9cc6", "ffb070", "ffd45c"].map(hexRGB);
  const H_NACHT = ["22328a", "3a43a8", "5e4db4", "9466bf", "d88cc0"].map(hexRGB);
  const ST_M = [0, 0.07, 0.4, 1];
  const M_TAG = ["a6f0ee", "56d6dc", "22bccb", "13a2bd"].map(hexRGB);
  const M_GOLD = ["ffd3a8", "84d8da", "2db6c8", "1a98b8"].map(hexRGB);
  const M_NACHT = ["8c7ccc", "4c6cba", "325ca8", "2a4c98"].map(hexRGB);
  const H_DAEMMER = ["3a4fc0", "7a66d0", "d77ac8", "ff8fb0", "ffa98c"].map(hexRGB), M_DAEMMER = ["f0a0c8", "8f8fd8", "3f7fc0", "2c64a8"].map(hexRGB);
  const mix3 = (a, b, c, g, n) => mixA(mixA(a, b, g), c, n);
  function gradient(name, bau) { let g = gradCache.get(name); if (!g) { if (gradCache.size > 80) gradCache.clear(); g = bau(); gradCache.set(name, g); } return g; }
  function verlauf(stops, A, B, C) {
    const gg = Math.round(goldRoh * 32) / 32, nn = Math.round(nacht * 32) / 32;
    return gradient((stops === ST_H ? "h" : "m") + "|" + gg + "|" + nn, () => {
      const g = mainCtx.createLinearGradient(0, 0, 0, 1);
      const Z = stops === ST_H ? H_DAEMMER : M_DAEMMER, zw = 4 * nn * (1 - nn) * 0.65;
      stops.forEach((s, i) => g.addColorStop(s, rgbS(mixA(mix3(A[i], B[i], C[i], gg, nn), Z[i], zw))));
      return g;
    });
  }
  const radial = (name, stops) => gradient(name, () => { const g = mainCtx.createRadialGradient(0, 0, 0, 0, 0, 1); stops.forEach(([s, c]) => g.addColorStop(s, c)); return g; });
  function lichtFleck(x, y, r, art) {
    const g = art === "pink" ? radial("lpink", [[0, "rgba(255,140,190,.9)"], [1, "rgba(255,140,190,0)"]]) : radial("lgelb", [[0, "rgba(255,226,140,.85)"], [0.4, "rgba(255,214,107,.35)"], [1, "rgba(255,214,107,0)"]]);
    ctx.save(); ctx.translate(x, y); ctx.scale(r, r); ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
  }

  const wolken = new Map();
  const WOLKEN_FORM = [[[46, 62, 26], [78, 48, 30], [112, 44, 34], [146, 56, 26], [170, 66, 18], [100, 66, 38]], [[40, 64, 20], [66, 52, 24], [96, 56, 22], [120, 64, 18], [80, 68, 26]], [[52, 60, 22], [86, 44, 28], [122, 52, 26], [150, 62, 18], [90, 66, 30]]];
  function wolkeSprite(v) {
    const gg = Math.round(goldRoh * 8) / 8, nn = Math.round(nacht * 8) / 8, key = v + "|" + gg + "|" + nn;
    let c = wolken.get(key); if (c) return c;
    if (wolken.size > 40) wolken.clear();
    const w = 200, h = 90; c = document.createElement("canvas"); c.width = w * DPR; c.height = h * DPR;
    const g = c.getContext("2d"); g.scale(DPR, DPR);
    const oben = rgbS(mix3(hexRGB("ffffff"), hexRGB("fff3e8"), hexRGB("d6cff7"), gg, nn)), unten = rgbS(mix3(hexRGB("fff0c8"), hexRGB("ffaacb"), hexRGB("8c84d6"), gg, nn));
    const grd = g.createLinearGradient(0, 18, 0, 76); grd.addColorStop(0, oben); grd.addColorStop(1, unten);
    g.save(); g.beginPath(); g.rect(0, 0, w, 74); g.clip();
    g.fillStyle = grd; g.beginPath(); WOLKEN_FORM[v].forEach(([x, y, r]) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }); g.fill();
    g.fillStyle = `rgba(255,255,255,${0.55 - nn * 0.3})`; g.beginPath(); WOLKEN_FORM[v].forEach(([x, y, r]) => { g.moveTo(x - r * 0.15 + r * 0.6, y - r * 0.3); g.arc(x - r * 0.15, y - r * 0.3, r * 0.6, 0, TAU); }); g.fill();
    g.restore();
    wolken.set(key, c); return c;
  }

  function himmel(t, hz) {
    ctx.save(); ctx.translate(-20, -20); ctx.scale(W + 40, hz + 21); ctx.fillStyle = verlauf(ST_H, H_TAG, H_GOLD, H_NACHT); ctx.fillRect(0, 0, 1, 1); ctx.restore();
    if (nacht > 0.15) {
      ctx.fillStyle = "#ffffff";
      for (let k = 0; k < 70; k++) { const a = (nacht - 0.15) * (0.55 + 0.45 * Math.sin(t * 2 + k * 1.3)); if (a <= 0.02) continue; ctx.globalAlpha = Math.min(1, a); const sx = (k * 137.5) % W, sy = ((k * 71.3) % Math.max(10, hz * 0.85)); ctx.fillRect(sx, sy, 1.6, 1.6); }
      ctx.globalAlpha = 1;
      for (let k = 0; k < 6; k++) { const a = nacht * (0.5 + 0.5 * Math.sin(t * 1.5 + k * 2)); funkel((k * 211 + 40) % W, (k * 53 + 20) % Math.max(20, hz * 0.6), 4.5, a * 0.9); }
    }
    const tagA = 1 - nacht, sx = W * 0.76, sy = lerp(hz * 0.36, hz * 0.84, goldRoh);
    if (tagA > 0.02) {
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(t * 0.025); const R = Math.max(W, H) * 0.75; ctx.scale(R, R);
      ctx.fillStyle = radial("strahl", [[0, "rgba(255,248,210,.75)"], [0.35, "rgba(255,236,170,.25)"], [1, "rgba(255,230,160,0)"]]);
      ctx.globalAlpha = (0.32 + 0.25 * goldRoh) * tagA; ctx.beginPath();
      for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, w = k % 2 ? 0.035 : 0.065; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a - w), Math.sin(a - w)); ctx.lineTo(Math.cos(a + w), Math.sin(a + w)); ctx.closePath(); }
      ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(sx, sy); const Rg = 120 + 90 * goldRoh; ctx.scale(Rg, Rg);
      ctx.globalAlpha = tagA * (1 - goldRoh); ctx.fillStyle = radial("glutT", [[0, "rgba(255,252,230,.95)"], [0.18, "rgba(255,240,180,.55)"], [0.5, "rgba(255,226,140,.18)"], [1, "rgba(255,220,120,0)"]]); ctx.fillRect(-1, -1, 2, 2);
      ctx.globalAlpha = tagA * goldRoh; ctx.fillStyle = radial("glutG", [[0, "rgba(255,245,205,1)"], [0.14, "rgba(255,200,120,.75)"], [0.45, "rgba(255,150,160,.28)"], [1, "rgba(255,130,170,0)"]]); ctx.fillRect(-1, -1, 2, 2);
      ctx.restore(); ctx.globalAlpha = tagA;
      ell(sx, sy, 24 + 8 * goldRoh, 24 + 8 * goldRoh, rgbS(mixA(mixA(hexRGB("fffbe6"), hexRGB("ffe9a0"), goldRoh), hexRGB("ffa6c4"), Math.min(1, nacht * 1.6))));
      ctx.globalAlpha = 1;
    }
    if (nacht > 0.02) {
      const mx = W * 0.64, my = hz * 0.42;
      ctx.globalAlpha = nacht; ctx.save(); ctx.translate(mx, my); ctx.scale(70, 70); ctx.fillStyle = radial("mond", [[0, "rgba(255,246,210,.55)"], [0.3, "rgba(220,210,255,.18)"], [1, "rgba(200,190,255,0)"]]); ctx.fillRect(-1, -1, 2, 2); ctx.restore();
      ell(mx, my, 20, 20, "#fff6d8"); ell(mx - 6, my - 4, 4, 4, "#f2e8c4"); ell(mx + 5, my + 6, 3, 3, "#f2e8c4"); ell(mx + 7, my - 7, 2, 2, "#f2e8c4");
      ctx.globalAlpha = 1;
    }
    for (let k = 0; k < 6; k++) {
      const v = k % 3, s = 0.45 + ((k * 37) % 5) * 0.12, x = ((k * 233 + t * (5 + (k % 3) * 2.5)) % (W + 280)) - 220, y = hz * (0.1 + ((k * 0.23) % 0.62)) - 40 * s;
      ctx.globalAlpha = 0.95 - nacht * 0.25; ctx.drawImage(wolkeSprite(v), x, y, 200 * s, 90 * s);
    }
    ctx.globalAlpha = 1;
    if (nacht < 0.5) {
      ctx.strokeStyle = `rgba(255,255,255,${0.9 - nacht})`; ctx.lineWidth = 1.6; ctx.lineCap = "round";
      for (let k = 0; k < 4; k++) { const x = ((k * 140 + t * 22) % (W + 100)) - 50, y = hz * 0.32 + k * 13 + Math.sin(t * 2 + k) * 5, f = Math.sin(t * 8 + k) * 4; ctx.beginPath(); ctx.moveTo(x - 7, y - f); ctx.quadraticCurveTo(x - 3, y - 4, x, y); ctx.quadraticCurveTo(x + 3, y - 4, x + 7, y - f); ctx.stroke(); }
    }
  }

  function meer(t, hz) {
    ctx.save(); ctx.translate(-20, hz); ctx.scale(W + 40, H - hz + 30); ctx.fillStyle = verlauf(ST_M, M_TAG, M_GOLD, M_NACHT); ctx.fillRect(0, 0, 1, 1); ctx.restore();
    ctx.fillStyle = `rgba(255,255,255,${0.45 - nacht * 0.25})`; ctx.fillRect(0, hz - 0.5, W, 1.5);
    const mond = nacht > 0.5, rx = mond ? W * 0.64 : W * 0.76;
    ctx.fillStyle = mond ? "rgba(255,246,210,.6)" : goldRoh > 0.4 ? "rgba(255,226,150,.85)" : "rgba(255,255,240,.75)";
    for (let k = 0; k < 28; k++) {
      const u = k / 28, dy = u * u * (H - hz) * 0.7, w = (5 + u * 26) * (0.35 + 0.65 * Math.abs(Math.sin(t * 1.6 + k * 1.37)));
      const x = rx + Math.sin(k * 2.3 + t * 0.6) * (6 + u * 50);
      ctx.fillRect(x - w / 2, hz + 3 + dy, w, 1.2 + u * 1.5);
    }
    ctx.fillStyle = "#ffffff";
    for (let k = 0; k < 46; k++) {
      const a = Math.sin(t * 2.1 + k * 2.17); if (a < 0.55) continue;
      const x = ((k * 0.6180339) % 1) * W, y = hz + 12 + ((k * 0.4142) % 1) * (H - hz - 12), r = (a - 0.55) / 0.45 * 3.2;
      ctx.globalAlpha = 0.75 * (1 - nacht * 0.5); ctx.fillRect(x - r, y - 0.5, r * 2, 1); ctx.fillRect(x - 0.5, y - r, 1, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.3 - nacht * 0.15})`; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.beginPath();
    for (let k = 0; k < 18; k++) { const x = (k * 173 + t * 14) % (W + 80) - 40, y = hz + 22 + ((k * 97) % Math.max(40, H - hz)), r = 7 + (y - hz) / H * 10; ctx.moveTo(x - r * 0.95, y - r * 0.3); ctx.arc(x, y + r * 0.6, r, PI * 1.2, PI * 1.8); }
    ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${0.85 - nacht * 0.4})`;
    for (let k = 0; k < 3; k++) { const x = ((k * 160 + t * 3) % (W + 40)) - 20, y = hz + 4 + k * 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 7 - k); ctx.lineTo(x + 4 + k, y); ctx.fill(); ctx.fillRect(x - 3, y, 8 + k, 1.4); }
  }

  // ---------- Palmen-Insel: Form von oben (gemeinsam für 2D und 3D, Feld-Koordinaten x/z) ----------
  // Runde Krone um das Bau-Raster, ein breiter Stamm (Damm) zum Betrachter hin (+x/+z), 12 gebogene Wedel-Halbinseln
  // und außen ein halbrunder Ring (Wellenbrecher) mit zwei Durchfahrten. umriss = Krone + Wedel + Stamm als EIN Umriss.
  let palmeCache = null;
  function palmeForm(n) {
    n = n || 10;
    if (palmeCache && palmeCache.n === n) return palmeCache;
    const cx = n / 2, cz = n / 2, TT = -PI / 4, RC = 8.7, RB = RC - 0.7, RT = 14.2, HW = 0.78, NW = 12, M = 26;
    const RR = 16.9, RHW = 0.55, SL = 13.8, SHW = 1.8;   // Stamm zeigt im Bild nach rechts (Querformat)
    const P = (r, a) => [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
    const wink = (x, z) => Math.atan2(z - cz, x - cx);
    // Rand eines Wedels: Mittellinie + Normale (zeigt in Richtung wachsender Winkel)
    const kanten = sp => sp.map((p, i) => {
      const a = sp[Math.max(0, i - 1)], b = sp[Math.min(sp.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { p, t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n: [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] };
    });
    const arme = [];
    // Stamm: gerade, breit, rundes Ende mit kleinem Hafenplatz
    { const sp = []; for (let i = 0; i <= M; i++) sp.push(P(RB + (SL - RB) * i / M, TT)); arme.push({ stamm: true, a0: TT, sp, hw: SHW, k: kanten(sp) }); }
    for (let k = 0; k < NW; k++) {
      const a0 = TT + (38 + k * 284 / (NW - 1)) * PI / 180;
      const phi = Math.atan2(Math.sin(a0 - TT - PI), Math.cos(a0 - TT - PI));   // 0 = gegenüber vom Stamm
      const bieg = 0.3 * Math.sin(phi);                                          // Wedel biegen sich zum Stamm hin (wie hängende Palmblätter)
      const sp = []; for (let i = 0; i <= M; i++) { const s = i / M; sp.push(P(RB + (RT - RB) * s, a0 + bieg * s * s)); }
      arme.push({ a0, sp, hw: HW, k: kanten(sp), phi });
    }
    const i0 = Math.ceil((RC - RB) / (RT - RB) * M);
    const umriss = [];
    const bogen = (r, a, b) => { let e = b; while (e < a) e += TAU; const st = Math.max(2, Math.ceil((e - a) * r / 0.28)); for (let q = 1; q < st; q++) umriss.push(P(r, a + (e - a) * q / st)); };
    const kantenWinkel = [];
    arme.forEach(w => { const K = w.k; kantenWinkel.push([wink(K[i0].p[0] - K[i0].n[0] * w.hw, K[i0].p[1] - K[i0].n[1] * w.hw), wink(K[i0].p[0] + K[i0].n[0] * w.hw, K[i0].p[1] + K[i0].n[1] * w.hw)]); });
    arme.forEach((w, j) => {
      const K = w.k, hw = w.hw, ende = K[K.length - 1];
      bogen(RC, kantenWinkel[(j + arme.length - 1) % arme.length][1], kantenWinkel[j][0]);
      for (let i = i0; i < K.length; i++) umriss.push([K[i].p[0] - K[i].n[0] * hw, K[i].p[1] - K[i].n[1] * hw]);
      const b0 = Math.atan2(-ende.n[1], -ende.n[0]);
      for (let q = 1; q < 10; q++) { const a = b0 + q / 10 * PI; umriss.push([ende.p[0] + Math.cos(a) * hw, ende.p[1] + Math.sin(a) * hw]); }
      for (let i = K.length - 1; i >= i0; i--) umriss.push([K[i].p[0] + K[i].n[0] * hw, K[i].p[1] + K[i].n[1] * hw]);
    });
    // Wellenbrecher: drei Bogenstücke (Durchfahrten für Boote)
    const ring = [], leuchttuerme = [];
    [[-150, -66], [-58, 58], [66, 150]].forEach(([p0, p1]) => {
      const a0 = TT + PI + p0 * PI / 180, a1 = TT + PI + p1 * PI / 180, st = Math.ceil((a1 - a0) * RR / 0.3), poly = [];
      for (let q = 0; q <= st; q++) poly.push(P(RR + RHW, a0 + (a1 - a0) * q / st));
      const kappe = (a, von) => { const m = P(RR, a); for (let q = 1; q < 8; q++) { const b = von + q / 8 * PI; poly.push([m[0] + Math.cos(b) * RHW, m[1] + Math.sin(b) * RHW]); } };
      kappe(a1, a1);
      for (let q = st; q >= 0; q--) poly.push(P(RR - RHW, a0 + (a1 - a0) * q / st));
      kappe(a0, a0 + PI);
      ring.push(poly);
      leuchttuerme.push(P(RR, a0 + 0.012), P(RR, a1 - 0.012));
    });
    // Deko-Plätze: Villen (Mitte der Wedel, abwechselnd links/rechts), Palmen am Strand, Boote am Steg vor den Spitzen
    const villen = [], palmen = [], boote = [], wege = [];
    arme.forEach((w, j) => {
      const K = w.k;
      wege.push({ pts: K.slice(i0 - 1).map(e => e.p), b: w.stamm ? 0.62 : 0.12, stamm: !!w.stamm });
      if (w.stamm) {
        for (let i = i0 + 1; i < K.length - 1; i += 2) for (const s of [-1, 1]) palmen.push([K[i].p[0] + K[i].n[0] * s * 0.9, K[i].p[1] + K[i].n[1] * s * 0.9, 0.95], [K[i].p[0] + K[i].n[0] * s * 1.55, K[i].p[1] + K[i].n[1] * s * 1.55, 0.85]);
        for (let i = i0 + 2; i < K.length - 3; i += 4) for (const s of [-1, 1]) villen.push([K[i].p[0] + K[i].n[0] * s * 1.22, K[i].p[1] + K[i].n[1] * s * 1.22, Math.atan2(K[i].n[1] * s, K[i].n[0] * s), (i + j) % 3]);
        return;
      }
      for (let i = i0 + 2; i < K.length - 1; i++) { const s = i % 2 ? 1 : -1; villen.push([K[i].p[0] + K[i].n[0] * s * 0.4, K[i].p[1] + K[i].n[1] * s * 0.4, Math.atan2(K[i].n[1] * s, K[i].n[0] * s), (i + j) % 3]); }
      for (let i = i0 + 1; i < K.length; i += 3) { const s = i % 2 ? -1 : 1; palmen.push([K[i].p[0] + K[i].n[0] * s * 0.64, K[i].p[1] + K[i].n[1] * s * 0.64, 0.78 + (i % 3) * 0.08]); }
      const e = K[K.length - 1]; palmen.push([e.p[0] + e.t[0] * 0.3, e.p[1] + e.t[1] * 0.3, 1.0]);
      for (const s of [-1, 1]) { const q = K[K.length - 5 - (j % 3) * 3]; boote.push([q.p[0] + q.n[0] * s * (w.hw + 0.32), q.p[1] + q.n[1] * s * (w.hw + 0.32), Math.atan2(-q.t[1], q.t[0]), (j + (s > 0 ? 1 : 0)) % 2]); }
    });
    // Palmen auf dem Wellenbrecher und als Ring auf der Krone (nur dort, wo neben dem Bau-Raster Platz ist)
    ring.forEach((poly, ri) => { const [p0, p1] = [[-150, -66], [-58, 58], [66, 150]][ri]; for (let d = p0 + 4; d < p1 - 2; d += 7) palmen.push([...P(RR, TT + PI + d * PI / 180), 0.85]); });
    for (let q = 0; q < 64; q++) { const a = q / 64 * TAU, p = P(RC - 0.55, a); if (p[0] > -1.5 && p[0] < n + 1.5 && p[1] > -1.5 && p[1] < n + 1.5) continue; if (Math.abs(Math.atan2(Math.sin(a - TT), Math.cos(a - TT))) < 0.2) continue; palmen.push([p[0], p[1], 0.9 + (q % 3) * 0.08]); }
    palmeCache = { n, mitte: [cx, cz], stammWinkel: TT, krone: RC, ringR: RR, bahnR: (RT + HW + RR - RHW) / 2 + 0.05, aussen: RR + RHW, umriss, ring, arme, wege, villen, palmen, boote, leuchttuerme };
    return palmeCache;
  }
  // 2D: Palmen-Insel unter das Bau-Raster malen (eigene, gröbere Offscreen-Canvas; nur bei Zoom-/Tönungswechsel neu)
  let pboden = null;
  function palmeBodenMalen(n) {
    const F0 = palmeForm(n), T = th();
    const poly = (pts, dz) => { ctx.beginPath(); pts.forEach((q, i) => { const p = iso(q[0], q[1]); i ? ctx.lineTo(p[0], p[1] + (dz || 0)) : ctx.moveTo(p[0], p[1] + (dz || 0)); }); ctx.closePath(); };
    // Flachwasser (türkis) rund um alle Teile
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    [[1.9, "9ff0e8", 0.38], [1.0, "c6fbf1", 0.55]].forEach(([b, c, a]) => {
      ctx.strokeStyle = shade(c, 1, a); ctx.fillStyle = shade(c, 1, a); ctx.lineWidth = b * tw();
      poly(F0.umriss); ctx.fill(); ctx.stroke(); F0.ring.forEach(r => { poly(r); ctx.fill(); ctx.stroke(); });
    });
    // Sand: Kante (etwas tiefer), Fläche, heller Rand
    poly(F0.umriss, T * 0.22); ctx.fillStyle = shade("f2cf72", 0.95); ctx.fill();
    F0.ring.forEach(r => { poly(r, T * 0.22); ctx.fill(); });
    poly(F0.umriss); ctx.fillStyle = shade("f8de96"); ctx.fill();
    F0.ring.forEach(r => { poly(r); ctx.fillStyle = shade("fbe4a4"); ctx.fill(); });
    ctx.strokeStyle = shade("fff1c6", 1, 0.9); ctx.lineWidth = Math.max(1, tw() / 22); poly(F0.umriss); ctx.stroke();
    // Wege auf den Wedeln, Straße auf dem Stamm (mit goldener Mittellinie)
    F0.wege.forEach(w => {
      ctx.strokeStyle = shade(w.stamm ? "8e97b6" : "fffaf0"); ctx.lineWidth = Math.max(1, w.b * 2 * tw() * 0.7);
      ctx.beginPath(); w.pts.forEach((q, i) => { const p = iso(q[0], q[1]); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.stroke();
      if (w.stamm) { ctx.strokeStyle = shade("ffd166"); ctx.lineWidth = Math.max(1, tw() / 30); ctx.setLineDash([tw() / 5, tw() / 6]); ctx.stroke(); ctx.setLineDash([]); }
    });
    // Villen (kleine weiße Häuschen mit bunten Dächern und Pool) und Palmen, nach Tiefe sortiert
    const dinge = [];
    F0.villen.forEach(([x, z, , v]) => dinge.push([x + z, () => {
      const s = 0.15; quader(x, z, s, s, T * 0.32, "ffffff", { links: shade("e9eefb"), rechts: shade("f6f8ff") });
      const [px, py] = iso(x, z); ell(px, py - T * 0.34, tw() * 0.11, th() * 0.11, shade(["4fe0d8", "ffc531", "ff9ec4"][v]));
    }]));
    F0.palmen.forEach(([x, z, s]) => dinge.push([x + z + 0.01, () => palme(x, z, 0.62 * s, 0)]));
    F0.leuchttuerme.forEach(([x, z]) => dinge.push([x + z, () => {
      const [px, py] = iso(x, z); ctx.fillStyle = shade("ffffff"); ctx.fillRect(px - T * 0.09, py - T * 1.1, T * 0.18, T * 1.1);
      ctx.fillStyle = shade("ff7fb0"); ctx.fillRect(px - T * 0.09, py - T * 0.75, T * 0.18, T * 0.16); ctx.fillRect(px - T * 0.09, py - T * 0.38, T * 0.18, T * 0.16);
      ell(px, py - T * 1.18, T * 0.13, T * 0.11, shade("ffd166"));
    }]));
    dinge.sort((a, b) => a[0] - b[0]).forEach(d => d[1]());
  }
  function zeichnePalmeBoden(n) {
    const m = 14.2, wCss = (n + 2 * m) * tw(), hCss = (n + 2 * m) * th() + th();
    const key = tintKey + "|" + n + "|" + DPR;
    if (!pboden || ((pboden.key !== key || pboden.zoom !== cam.zoom) && zoomStabil)) {
      const sc = Math.min(DPR, 2048 / wCss, 1400 / hCss), c = (pboden && pboden.c) || document.createElement("canvas");
      c.width = Math.ceil(wCss * sc); c.height = Math.ceil(hCss * sc);
      const g = c.getContext("2d"); g.setTransform(sc, 0, 0, sc, 0, 0);
      const ox = wCss / 2, oy = m * th(), altC = ctx, altO = ovr;
      ctx = g; ovr = [ox, oy];
      try { palmeBodenMalen(n); } finally { ctx = altC; ovr = altO; }
      pboden = { c, key, zoom: cam.zoom, ox, oy, w: wCss, h: hCss };
    }
    const s = cam.zoom / pboden.zoom, [x0, y0] = iso(0, 0);
    ctx.drawImage(pboden.c, x0 - pboden.ox * s, y0 - pboden.oy * s, pboden.w * s, pboden.h * s);
  }
  // 2D: Mitte der Palmen-Insel – goldene Palme über einem türkisen Brunnen
  function zeichnePalmBrunnen(x, y, t) {
    const T = th(), [px, py] = iso(x + 0.5, y + 0.5);
    minY = py - T;
    ell(px, py, tw() * 0.44, th() * 0.44, shade("ffffff"));
    ell(px, py, tw() * 0.37, th() * 0.37, shade("4fe0d8"));
    ell(px, py - T * 0.06, tw() * 0.12, th() * 0.12, shade("ffe58a"));
    const h = T * 2.6, tx = px + T * 0.12, ty = py - h;
    ctx.lineCap = "round"; ctx.strokeStyle = shade("ffc531"); ctx.lineWidth = Math.max(2, T * 0.18);
    ctx.beginPath(); ctx.moveTo(px, py - T * 0.1); ctx.quadraticCurveTo(px + T * 0.25, py - h * 0.5, tx, ty); ctx.stroke(); topNote(ty);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + Math.sin(t * 1.2 + i) * 0.05, L = T * (1.0 + (i % 2) * 0.25), ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * 0.5 + L * 0.35;
      ctx.strokeStyle = shade(i % 2 ? "ffe58a" : "ffc531"); ctx.lineWidth = Math.max(1.5, T * 0.16);
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.quadraticCurveTo(tx + Math.cos(a) * L * 0.6, ty + Math.sin(a) * L * 0.3 - L * 0.25, ex, ey); ctx.stroke(); topNote(ty - L * 0.3);
    }
    glitzer(px, ty, T * 0.8, t, 3, 4);
    // Wasserstrahlen
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = Math.max(1, T * 0.06);
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + t * 0.4, ex = px + Math.cos(a) * tw() * 0.28, ey = py + Math.sin(a) * th() * 0.28; ctx.beginPath(); ctx.moveTo(px, py - T * 0.15); ctx.quadraticCurveTo((px + ex) / 2, py - T * (0.9 + 0.1 * Math.sin(t * 3 + i)), ex, ey); ctx.stroke(); }
    return minY;
  }

  // ---------- Boden-Cache ----------
  let boden = null;
  function rundPfad(a, b, r, dz = 0) {
    const c = [[a + r, a + r, PI], [b - r, a + r, PI * 1.5], [b - r, b - r, 0], [a + r, b - r, PI * 0.5]];
    ctx.beginPath();
    c.forEach(([x, y, w0], i) => { for (let s = 0; s <= 6; s++) { const w = w0 + s / 6 * PI / 2, p = iso(x + Math.cos(w) * r, y + Math.sin(w) * r); (i || s) ? ctx.lineTo(p[0], p[1] + dz) : ctx.moveTo(p[0], p[1] + dz); } });
    ctx.closePath();
  }
  function strandDinge(n) {
    return {
      schirme: [[1.3, n + 0.42, "ff5d8f"], [3.1, n + 0.45, "16b5b0"], [5.7, n + 0.42, "ffc531"], [8.2, n + 0.45, "ff8a5c"], [n + 0.45, 1.6, "16b5b0"], [n + 0.42, 4.6, "ff5d8f"], [n + 0.45, 9.0, "ffc531"]],
      palmen: [[-0.4, 2.6], [-0.45, 6.4], [2.3, -0.42], [6.6, -0.45], [n + 0.42, 2.9], [4.4, n + 0.45], [n + 0.4, n + 0.4], [-0.3, n + 0.3]]
    };
  }
  const STEG_Y = 7.1;
  function bodenMalen(S, n, maske) {
    const T = th(), sp = (i, j) => i >= 0 && j >= 0 && i < n && j < n && maske[i * n + j] === "s";
    const kreuz = (i, j) => sp(i, j) && (sp(i - 1, j) || sp(i + 1, j)) && (sp(i, j - 1) || sp(i, j + 1));
    const palmeHier = S.ort === "palme";
    if (!palmeHier) {
      rundPfad(-2.2, n + 2.2, 1.9); ctx.fillStyle = shade("9ff0e8", 1, 0.32); ctx.fill();
      rundPfad(-1.45, n + 1.45, 1.3); ctx.fillStyle = shade("c6fbf1", 1, 0.45); ctx.fill();
    }
    rundPfad(-0.8, n + 0.8, 0.75, T * 0.28); ctx.fillStyle = shade("f2cf72", 0.95); ctx.fill();
    rundPfad(-0.8, n + 0.8, 0.75); ctx.fillStyle = shade("f8de96"); ctx.fill();
    rundPfad(-0.62, n + 0.62, 0.6); ctx.fillStyle = shade("fff1c6"); ctx.fill();
    // Steg (Marina) – nicht auf der Palmen-Insel (dort liegen die Wedel)
    const sy = STEG_Y;
    if (!palmeHier) {
    quad(rechteck(n + 0.55, sy - 0.17, n + 2.25, sy + 0.17).map(p => [p[0], p[1] + T * 0.08]), shade("c7d8e6", 0.9));
    quad(rechteck(n + 2.0, sy - 0.85, n + 2.3, sy + 0.85).map(p => [p[0], p[1] + T * 0.08]), shade("c7d8e6", 0.9));
    quad(rechteck(n + 0.55, sy - 0.17, n + 2.25, sy + 0.17), shade("f4f8fb")); quad(rechteck(n + 2.0, sy - 0.85, n + 2.3, sy + 0.85), shade("f4f8fb"));
    ctx.strokeStyle = shade("d2dde8"); ctx.lineWidth = Math.max(0.6, T * 0.025); ctx.beginPath();
    for (let u = n + 0.7; u < n + 2.0; u += 0.12) { const a = iso(u, sy - 0.17), b = iso(u, sy + 0.17); ctx.moveTo(...a); ctx.lineTo(...b); }
    for (let v = sy - 0.8; v < sy + 0.85; v += 0.12) { const a = iso(n + 2.0, v), b = iso(n + 2.3, v); ctx.moveTo(...a); ctx.lineTo(...b); }
    ctx.stroke();
    [[n + 1.0, sy + 0.17], [n + 1.6, sy + 0.17], [n + 2.3, sy + 0.85], [n + 2.3, sy - 0.85], [n + 2.3, sy]].forEach(([u, v]) => { const [a, b] = iso(u, v); ctx.fillStyle = shade("9fd0dc", 0.9); ctx.fillRect(a - T * 0.03, b - T * 0.04, T * 0.06, T * 0.2); });
    { const [a, b] = iso(n + 2.15, sy + 0.5); ctx.strokeStyle = shade("ff5d8f"); ctx.lineWidth = Math.max(1, T * 0.06); ctx.beginPath(); ctx.ellipse(a, b - T * 0.05, T * 0.1, T * 0.05, 0, 0, TAU); ctx.stroke(); }
    }
    // Handtücher
    strandDinge(n).schirme.forEach(([x, y, c], i) => { const dx = x > n ? 0 : 0.28, dy = x > n ? 0.28 : 0; quad(rechteck(x + dx - 0.08, y + dy - 0.06, x + dx + 0.1, y + dy + 0.06).map(p => p), shade(i % 2 ? "ffffff" : c, 1.05)); quad(rechteck(x + dx - 0.08, y + dy - 0.015, x + dx + 0.1, y + dy + 0.015), shade(i % 2 ? c : "ffffff")); });
    // Felder
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const m = maske[i * n + j], fl = rechteck(i, j, i + 1, j + 1);
      if (m === "s") {
        const h = sp(i - 1, j) || sp(i + 1, j), v = sp(i, j - 1) || sp(i, j + 1), kr = h && v, a0 = 0.21, a1 = 0.79;
        quad(fl, shade("eef2f8"));
        const asph = shade("8e97b6");
        if (h || !v) quad(rechteck(i, j + a0, i + 1, j + a1), asph);
        if (v) quad(rechteck(i + a0, j, i + a1, j + 1), asph);
        if (kr) quad(rechteck(i + a0, j + a0, i + a1, j + a1), asph);
        ctx.lineWidth = Math.max(1, tw() / 48);
        if (!kr) {
          const L = (p, q) => { ctx.moveTo(...iso(...p)); ctx.lineTo(...iso(...q)); };
          ctx.strokeStyle = shade("ffffff", 1, 0.85); ctx.beginPath();
          if (h) { L([i, j + a0 + 0.04], [i + 1, j + a0 + 0.04]); L([i, j + a1 - 0.04], [i + 1, j + a1 - 0.04]); }
          else { L([i + a0 + 0.04, j], [i + a0 + 0.04, j + 1]); L([i + a1 - 0.04, j], [i + a1 - 0.04, j + 1]); }
          ctx.stroke();
          ctx.strokeStyle = shade("ffd166", 1.05); ctx.setLineDash([tw() / 9, tw() / 11]); ctx.beginPath();
          if (h) L([i, j + 0.5], [i + 1, j + 0.5]); else L([i + 0.5, j], [i + 0.5, j + 1]);
          ctx.stroke(); ctx.setLineDash([]);
          const zebra = (x0, x1) => { for (let s = 0; s < 5; s++) { const v0 = 0.25 + s * 0.1; quad(h ? rechteck(i + x0, j + v0, i + x1, j + v0 + 0.055) : rechteck(i + v0, j + x0, i + v0 + 0.055, j + x1), shade("ffffff", 1, 0.95)); } };
          if (h) { if (kreuz(i + 1, j)) zebra(0.7, 0.94); if (kreuz(i - 1, j)) zebra(0.06, 0.3); }
          else { if (kreuz(i, j + 1)) zebra(0.7, 0.94); if (kreuz(i, j - 1)) zebra(0.06, 0.3); }
          const beet = (x0, y0, x1, y1, seed) => {
            const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
            quader(cx, cy, (x1 - x0) / 2, (y1 - y0) / 2, T * 0.06, "5fcf6f", { links: shade("ffffff", 0.9), rechts: shade("ffffff", 0.98) });
            for (let b = 0; b < 6; b++) { const u = (b + 0.5) / 6, [fx, fy] = iso(h ? lerp(x0, x1, u) : cx + Math.sin(b * 2.1 + seed) * (x1 - x0) * 0.25, h ? cy + Math.sin(b * 2.1 + seed) * (y1 - y0) * 0.25 : lerp(y0, y1, u)); ell(fx, fy - T * 0.08, tw() * 0.016, tw() * 0.013, shade(["ff7fb0", "ffd84a", "ffffff", "ff9f6b", "c98bff", "ff5d8f"][(b + seed) % 6])); }
          };
          if (h) { beet(i + 0.12, j + 0.02, i + 0.88, j + 0.09, i); beet(i + 0.12, j + 0.91, i + 0.88, j + 0.98, i + 3); }
          else { beet(i + 0.02, j + 0.12, i + 0.09, j + 0.88, j); beet(i + 0.91, j + 0.12, i + 0.98, j + 0.88, j + 3); }
        } else {
          ctx.strokeStyle = shade("ffffff", 1, 0.6); ctx.beginPath(); const c = rechteck(i + 0.3, j + 0.3, i + 0.7, j + 0.7); c.forEach((p, k) => k ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath(); ctx.stroke();
        }
      } else if (m === "g") {
        quad(fl, shade((i + j) % 2 ? "fdeab8" : "fbe4ab"));
        ctx.strokeStyle = shade("fff6dc", 1, 0.9); ctx.lineWidth = Math.max(0.8, tw() / 50); ctx.beginPath();
        for (let r = 0; r < 2; r++) { const a = iso(i + 0.15, j + 0.3 + r * 0.38), b = iso(i + 0.85, j + 0.3 + r * 0.38), c = iso(i + 0.5, j + 0.18 + r * 0.38); ctx.moveTo(...a); ctx.quadraticCurveTo(c[0], c[1], b[0], b[1]); }
        ctx.stroke();
      } else {
        quad(fl, shade((i + j) % 2 ? "fbf1d2" : "f8ebc6"));
        ctx.strokeStyle = shade("ffffff", 1, 0.55); ctx.lineWidth = Math.max(0.6, tw() / 70); pfad(rechteck(i + 0.03, j + 0.03, i + 0.97, j + 0.97)); ctx.stroke();
      }
    }
    ctx.strokeStyle = shade("ffffff", 1, 0.75); ctx.lineWidth = Math.max(1, tw() / 30); pfad(rechteck(0, 0, n, n)); ctx.stroke();
    const r = S.rand ? S.rand() : 0;
    if (r > 0) {
      const pts = [[r, r], [n - r, r], [n - r, n - r], [r, n - r]].map(([a, b]) => iso(a, b));
      ctx.lineJoin = "round"; ctx.strokeStyle = shade("ffffff"); ctx.lineWidth = Math.max(2, tw() / 18); pfad(pts); ctx.stroke();
      ctx.strokeStyle = shade("ff8a5c"); ctx.setLineDash([tw() / 9, tw() / 9]); pfad(pts); ctx.stroke(); ctx.setLineDash([]);
      pts.forEach(p => { ctx.fillStyle = shade("ff8a5c"); ctx.fillRect(p[0] - 1.5, p[1] - T * 0.3, 3, T * 0.3); ell(p[0], p[1] - T * 0.3, 2.5, 2.5, shade("ffffff")); });
    }
  }
  function lampenListe(n, maske) {
    const sp = (i, j) => i >= 0 && j >= 0 && i < n && j < n && maske[i * n + j] === "s", out = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (!sp(i, j)) continue;
      const h = sp(i - 1, j) || sp(i + 1, j), v = sp(i, j - 1) || sp(i, j + 1);
      if (h && v) continue;
      if (h) out.push([i + 0.5, i % 2 ? j + 0.06 : j + 0.94]); else out.push([i % 2 ? i + 0.06 : i + 0.94, j + 0.5]);
    }
    return out;
  }
  function zeichneBoden(S, n) {
    let maske = "";
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) maske += S.strasse(i, j) ? "s" : (S.gesperrt && S.gesperrt(i, j)) ? "g" : ".";
    const key = tintKey + "|" + maske + "|" + n + "|" + (S.rand ? S.rand() : 0) + "|" + DPR + "|" + (S.ort || "");
    if (!boden || ((boden.key !== key || boden.zoom !== cam.zoom) && zoomStabil)) {
      const T = th(), m = 2.6, wCss = (n + 2 * m) * tw(), hCss = (n + 2 * m) * T + T, sc = Math.min(DPR, 3200 / wCss);
      const c = (boden && boden.c) || document.createElement("canvas");
      c.width = Math.ceil(wCss * sc); c.height = Math.ceil(hCss * sc);
      const g = c.getContext("2d"); g.setTransform(sc, 0, 0, sc, 0, 0);
      const ox = wCss / 2, oy = m * T, altC = ctx, altO = ovr;
      ctx = g; ovr = [ox, oy];
      try { bodenMalen(S, n, maske); } finally { ctx = altC; ovr = altO; }
      boden = { c, key, zoom: cam.zoom, ox, oy, w: wCss, h: hCss, lampen: boden && boden.maske === maske ? boden.lampen : lampenListe(n, maske), maske };
    }
    const s = cam.zoom / boden.zoom, [x0, y0] = iso(0, 0);
    ctx.drawImage(boden.c, x0 - boden.ox * s, y0 - boden.oy * s, boden.w * s, boden.h * s);
  }
  function schaum(n, t) {
    const T = th();
    const e1 = 0.84 + 0.05 * Math.sin(t * 1.3);
    rundPfad(-e1, n + e1, 0.75 + e1 - 0.8, T * 0.08); ctx.strokeStyle = `rgba(255,255,255,${0.85 - nacht * 0.35})`; ctx.lineWidth = Math.max(1.5, tw() / 20); ctx.lineJoin = "round"; ctx.stroke();
    const e2 = 1.08 + 0.08 * Math.sin(t * 1.3 + 1.4);
    rundPfad(-e2, n + e2, 0.75 + e2 - 0.8, T * 0.08); ctx.strokeStyle = `rgba(255,255,255,${0.5 - nacht * 0.25})`; ctx.lineWidth = Math.max(1, tw() / 34);
    ctx.setLineDash([tw() * 0.45, tw() * 0.25]); ctx.lineDashOffset = -t * 10; ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }
  function laterne(x, y) {
    const [px, py] = iso(x, y), s = cam.zoom, h = 22 * s;
    ell(px, py, 2.6 * s, 1.1 * s, "rgba(50,60,140,.2)");
    ctx.lineCap = "round"; linie([px, py], [px, py - h], shade("f4f7fb", 0.92), Math.max(1, 1.7 * s));
    linie([px, py - h], [px + 3 * s, py - h - 1 * s], shade("f4f7fb", 0.92), Math.max(0.8, 1.2 * s));
    ell(px + 3.4 * s, py - h + 0.6 * s, 2.4 * s, 1.6 * s, nacht > 0.35 ? "#fff6c9" : shade("ffd166"));
    if (nacht > 0.35) { ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = nacht * 0.55; lichtFleck(px + 3.4 * s, py - h + 1 * s, 8 * s); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
  }

  // ---------- ganze Szene ----------
  function szene(S, t, extras) {
    extras = extras || {};
    frame++; ctx = mainCtx; ovr = null;
    const n = S.insel;
    nacht = Math.max(0, Math.min(1, extras.nacht || 0));
    const ph = ((t % 330) + 330) % 330;
    goldRoh = extras.gold !== undefined ? extras.gold : (ph < 170 ? 0 : ph < 215 ? glatt((ph - 170) / 45) : ph < 315 ? 1 : 1 - glatt((ph - 315) / 15));
    gold = goldRoh * (1 - nacht);
    const nq2 = Math.round(nacht * 16) / 16, gq2 = Math.round(gold * 16) / 16;
    // Ladenschilder: in voller Stadt nur, wenn hineingezoomt (sonst überlappen sie sich)
    const gebListe = S.gebaeude(), sch2 = (gebListe.length <= 12 || cam.zoom >= 1.6) ? 1 : 0;
    if (sch2 !== schilderAn) { schilderAn = sch2; tintKey = nq + "|" + gq + "|" + schilderAn; }
    if (nq2 !== nq || gq2 !== gq) { nq = nq2; gq = gq2; tintKey = nq + "|" + gq + "|" + schilderAn; farbCache.clear(); }
    const jetzt = performance.now();
    if (cam.zoom !== letzteZoom) { letzteZoom = cam.zoom; zoomZeit = jetzt; }
    zoomStabil = jetzt - zoomZeit > 220 || frame < 3;
    regenBudget = 5;
    ctx.lineCap = "butt"; ctx.lineJoin = "miter"; ctx.globalAlpha = 1;

    const hz = Math.max(60, iso(0, 0)[1] - th() * 3.5);
    himmel(t, hz); meer(t, hz);
    const palmeHier = S.ort === "palme";
    if (palmeHier) zeichnePalmeBoden(n);   // Palmen-Insel: Krone, Wedel, Stamm und Wellenbrecher unter dem Bau-Raster
    zeichneBoden(S, n);
    if (!palmeHier) schaum(n, t);
    const lampen = boden.lampen || [];
    if (nacht > 0.35) { ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = nacht * 0.5; lampen.forEach(([x, y]) => { const [px, py] = iso(x, y); ctx.save(); ctx.translate(px, py); ctx.scale(tw() * 0.45, th() * 0.45); ctx.fillStyle = radial("boden", [[0, "rgba(255,214,107,.6)"], [1, "rgba(255,214,107,0)"]]); ctx.fillRect(-1, -1, 2, 2); ctx.restore(); }); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
    if (extras.hinweisFeld) { const [i, j] = extras.hinweisFeld; ctx.globalAlpha = 0.45 + 0.35 * Math.sin(t * 5); quad(rechteck(i, j, i + 1, j + 1), "#7be08a"); ctx.globalAlpha = 1; }
    if (extras.auswahl) { const [i, j] = extras.auswahl, p = rechteck(i, j, i + 1, j + 1); ctx.globalAlpha = 0.4 + 0.2 * Math.sin(t * 6); quad(p, "#ffffff"); ctx.globalAlpha = 1; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; pfad(p); ctx.stroke(); ctx.strokeStyle = "#ffc531"; ctx.lineWidth = 1.2; pfad(p); ctx.stroke(); }

    const objs = [], add = (d, f) => objs.push({ d, f });
    (S.palmen || []).forEach(([i, j]) => add(i + j + 1, () => palme(i + 0.5, j + 0.5, 1, t)));
    gebListe.forEach(o => add(o.x + o.y + 1, () => {
      const [bx, by] = iso(o.x + 0.5, o.y + 0.5);
      ell(bx - tw() * 0.12, by + th() * 0.08, tw() * 0.46, th() * 0.42, `rgba(70,80,170,${0.13 - nacht * 0.06})`);
      const pop = o.pop !== undefined ? Math.max(0, Math.min(1, 1 - (t - o.pop) * 2.5)) : 0;
      if (pop > 0) { ctx.save(); ctx.translate(bx, by); ctx.scale(1 - 0.12 * Math.sin(pop * 9) * pop, 1 + 0.18 * Math.sin(pop * 9) * pop); ctx.translate(-bx, -by); }
      o.top = o.zeichne();
      if (pop > 0) ctx.restore();
    }));
    (extras.autos || []).forEach((a, i) => add(a.x + a.y, () => auto(a, i)));
    (extras.leute || []).forEach((p, i) => add(p.x + p.y, () => person(p, i, t)));
    lampen.forEach(([x, y]) => add(x + y, () => laterne(x, y)));
    const st = strandDinge(n);
    st.schirme.forEach(([x, y, c]) => add(x + y, () => { const [px, py] = iso(x, y); schirmXY(px, py, c); }));
    st.palmen.forEach(([x, y]) => add(x + y, () => palme(x, y, 0.8, t)));
    if (!palmeHier) {
    add(n + 1.55 + STEG_Y - 0.5, () => jacht(n + 1.4, STEG_Y - 0.48, "x", 1, t, 1, 1));
    add(n + 1.45 + STEG_Y + 0.48, () => jacht(n + 1.3, STEG_Y + 0.5, "x", 1, t, 2, 0.85, true));
    add(n + 2.7 + STEG_Y, () => jacht(n + 2.75, STEG_Y + 0.3, "y", 1, t, 5, 0.7, true));
    for (let k = 0; k < 3; k++) { const u = ((t * 0.035 + k * 0.41) % 1), x = -3 + u * (n + 7), y = n + 2.0 + k * 1.15; add(x + y, () => jacht(x, y, "x", 1, t, k + 3, k === 1 ? 1.1 : 0.85, k === 2)); }
    { const u = ((t * 0.03 + 0.2) % 1), y = -2 + u * (n + 4), x = n + 3.4; if (Math.abs(y - STEG_Y) > 1.3) add(x + y, () => jacht(x, y, "y", 1, t, 9, 0.9)); }
    } else {
      // Palmen-Insel: zwei Boote kreisen zwischen Wedel-Spitzen und Wellenbrecher
      const F0 = palmeForm(n);
      for (let k = 0; k < 2; k++) { const a = F0.stammWinkel + PI + (k ? -1 : 1) * (0.9 + 0.7 * Math.sin(t * 0.05 + k * 2)), x = F0.mitte[0] + Math.cos(a) * F0.bahnR, y = F0.mitte[1] + Math.sin(a) * F0.bahnR; add(x + y, () => jacht(x, y, Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? "y" : "x", 1, t, k + 3, 0.9, k === 1)); }
    }
    objs.sort((a, b) => a.d - b.d);
    for (let i = 0; i < objs.length; i++) objs[i].f();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.lineCap = "butt"; ctx.setLineDash([]);
    if (frame % 600 === 0) { for (const [k, e] of sprites) if (frame - e.used > 900) sprites.delete(k); if (autoAlt.size > 40) autoAlt.clear(); }
  }

  window.LC_RENDER = Object.assign(window.LC_RENDER || {}, {
    init, groesse, szene, iso, feldAn, zentriere, cam, zeichneGebaeude, zeichneTurm, kran, th, tw,
    palme, krone, glitzer, cacheLeeren: leeren, palmeForm
  });
  Object.defineProperty(window.LC_RENDER, "ctx", { get() { return ctx; }, configurable: true });
  Object.defineProperty(window.LC_RENDER, "W", { get() { return W; }, configurable: true });
  Object.defineProperty(window.LC_RENDER, "H", { get() { return H; }, configurable: true });
})();
