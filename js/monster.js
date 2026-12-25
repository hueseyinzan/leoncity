/* LeonCity – Verzauberte Sandmonster.
 * Sie buddeln sich aus dem Sand (gerne in den abgesperrten Randgebieten), naschen an Münzlagern
 * und werden mit 2–3 Rechenrätseln entzaubert. Danach wohnen sie als Sandfreunde in der Stadt.
 * Schnittstelle: LC_MONSTER.init(api), update(dt), zeichne(ctx), tippe(sx, sy) -> bool, menuHtml(), svg(opts).
 * Ab und zu taucht statt eines Sandmonsters ein grünes Spinatmonster auf (m.art = "spinat"): gleiches Rechen-Duell,
 * eigene Angriffe (Spinatkleckse), danach wird es ein Spinatfreund (eigene Namensliste FREUNDE_SPINAT).
 * Gespeichert wird in S.monster = { liste, freunde, timer, gesehen, entzaubert, spinatGesehen } und S.bausteine.
 */
(function () {
  const R = () => window.LC_RENDER;
  let api = null, T = 0, letztesS = null;
  let aktiv = null;           // Monster, dessen Rätsel gerade gelöst werden
  let walker = [];            // Sandfreunde, die herumlaufen (nur zur Laufzeit)
  let krumen = [];            // Sand- und Münzkrümel (Bildschirm-Partikel)
  const rt = new WeakMap();   // Laufzeit-Daten pro Monster (Animation)
  const GROSS = 0.8, KLEIN = 0.6; // Körperradius in Kachelhöhen: verzaubertes Monster / Sandfreund

  // Gold / Sandorange – kein Braun
  const C = { hell: "#ffcf6b", mitte: "#f5b942", schatten: "#e09a2b", glanz: "#ffe7a3", auge: "#2b2550", backe: "#ff9ec4", lila: "#b48cff", tuerkis: "#4fe0d8" };
  const FREUNDE = [
    { name: "Krümel", acc: "schleife" }, { name: "Sandy", acc: "blume" }, { name: "Buddel", acc: "kappe" },
    { name: "Dünchen", acc: "spross" }, { name: "Rieselkopf", acc: "krone" }, { name: "Goldi", acc: "stern" },
    { name: "Wuschel", acc: "" }, { name: "Kiesel", acc: "muetze" }, { name: "Knubbel", acc: "schleife2" },
    { name: "Brösel", acc: "blume2" }, { name: "Pünktchen", acc: "punkte" }, { name: "Muschelchen", acc: "muschel" }
  ];
  const FREUNDE_SPINAT = [
    { name: "Spinatino", acc: "krone" }, { name: "Blattine", acc: "blume" }, { name: "Grünchen", acc: "" }, { name: "Knackblatt", acc: "kappe" },
    { name: "Spinni", acc: "schleife" }, { name: "Kleeblatt", acc: "stern" }, { name: "Brokkolina", acc: "blume2" }, { name: "Minzi", acc: "muetze" }
  ];
  // Spinatmonster: frisches, helles Blattgrün (kein Oliv, nichts Dunkles)
  const C_SPINAT = Object.assign({}, C, { hell: "#8ff07a", mitte: "#4fd365", schatten: "#2fae52", glanz: "#d4ffb8" });
  const pal = art => art === "spinat" ? C_SPINAT : C;
  const ALLE_FREUNDE = FREUNDE.concat(FREUNDE_SPINAT);
  const accVon = name => (ALLE_FREUNDE.find(f => f.name === name) || {}).acc || "";
  const artVon = name => FREUNDE_SPINAT.some(f => f.name === name) ? "spinat" : "";
  const titelVon = art => art === "spinat" ? "Spinatmonster" : "Sandmonster";
  const SPRUECHE_SPINAT = ["Hallo Leon! 🥬", "Spinat macht stark – und Lernen macht schlau!", "Ich bin knackig frisch!", "Magst du auch Sushi? Ich mag Blätter!", "Blätter-Highfive! 🙌"];
  const SPRUECHE = ["Hallo Leon! 👋", "Deine Stadt ist sooo schön!", "Ich hab Sand in den Ohren. Hihi!", "Wollen wir zusammen eine Sandburg bauen?", "Ich passe auf deine Häuser auf!", "Lernen macht mich ganz glitzerig!", "Der Mega-Turm wird riesig!"];

  // ---------- Zustand ----------
  function Z() {
    const S = api && api.S; if (!S) return null;
    if (S !== letztesS) { letztesS = S; walker = []; aktiv = null; krumen = []; }
    if (!S.monster) S.monster = { liste: [], freunde: [], timer: 45 + Math.random() * 20, gesehen: false, entzaubert: 0 };
    if (typeof S.bausteine !== "number") S.bausteine = 0;
    return S.monster;
  }
  function lauf(m) {
    let r = rt.get(m);
    if (!r) { r = { auf: 0, warte: Math.random() * 0.6, phase: Math.random() * 10, blinz: 1 + Math.random() * 3, zu: 0, kichern: 0, ent: null, nasch: null, naschT: Math.random() }; rt.set(m, r); }
    return r;
  }
  const key = (i, j) => i + "," + j;
  const istPalme = (i, j) => api.welt.palmen.some(([a, b]) => a === i && b === j);
  const istTurm = (i, j) => i === api.TURM[0] && j === api.TURM[1];
  const imLand = (i, j) => i >= 0 && j >= 0 && i < api.N && j < api.N;
  const belegtVonMonster = (i, j, ohne) => Z().liste.some(m => m !== ohne && m.x === i && m.y === j);
  // Platz für ein Monster: freies Sandfeld oder abgesperrtes Randgebiet (keine Straße, kein Gebäude, keine Palme)
  function platzOk(i, j, ohne) {
    if (!imLand(i, j) || api.welt.strasse(i, j) || istTurm(i, j) || istPalme(i, j) || api.felder()[key(i, j)]) return false;
    return !belegtVonMonster(i, j, ohne);
  }
  // Freunde laufen auf freiem Land und Straßen
  const laufbar = (i, j) => imLand(i, j) && !api.welt.gesperrt(i, j) && !istTurm(i, j) && !istPalme(i, j) && !api.felder()[key(i, j)];

  function nachbarGebaeude(m) {
    const out = [];
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const k = key(m.x + di, m.y + dj), g = api.felder()[k];
      if (g && !(g.bauEnde && g.bauEnde > Date.now())) out.push(k);
    }
    return out;
  }

  function spawnFeld() {
    const N = api.N, gesp = [], frei = [], nah = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (!platzOk(i, j) || Math.abs(i - j) > 6) continue; // ganz links/rechts liegt außerhalb des Handy-Bildschirms
      if (api.welt.gesperrt(i, j)) gesp.push([i, j]);
      else if (api.frei(i, j)) { frei.push([i, j]); if (nachbarGebaeude({ x: i, y: j }).length) nah.push([i, j]); }
    }
    const w = a => a[Math.floor(Math.random() * a.length)];
    const r = Math.random();
    if (gesp.length && (r < 0.6 || !frei.length)) return w(gesp);
    if (nah.length && r < 0.85) return w(nah);
    return frei.length ? w(frei) : gesp.length ? w(gesp) : null;
  }
  function spawn(art) {
    const f = spawnFeld(); if (!f) return null;
    const z = Z(), m = { x: f[0], y: f[1], seit: Date.now() };
    // ab dem ersten Freund kommt ab und zu ein Spinatmonster (etwa jedes dritte)
    if (art === "spinat" || (art === undefined && (z.entzaubert || 0) >= 1 && Math.random() < 0.35)) m.art = "spinat";
    z.liste.push(m); api.dirty();
    return m;
  }

  // ---------- Update ----------
  function update(dt) {
    const z = Z(); if (!z) return;
    const S = api.S;
    T += dt;
    if (S.tut >= 4) {
      z.timer -= dt;
      if (z.timer <= 0) {
        const max = S.stufe < 3 ? 2 : 3;
        if (z.liste.length < max && !aktiv) spawn();
        z.timer = 120 + Math.random() * 120; // alle 2–4 Minuten
      }
    }
    z.liste.forEach(m => {
      const r = lauf(m);
      if (m !== aktiv && !platzOk(m.x, m.y, m)) { // hier wurde gebaut → ein Feld weiterhüpfen
        let ziel = null;
        for (let d = 1; d < 4 && !ziel; d++) for (let di = -d; di <= d && !ziel; di++) for (let dj = -d; dj <= d && !ziel; dj++) if (platzOk(m.x + di, m.y + dj, m)) ziel = [m.x + di, m.y + dj];
        if (!ziel) ziel = spawnFeld();
        if (ziel) { m.x = ziel[0]; m.y = ziel[1]; r.auf = 0; r.warte = 0.2; api.dirty(); }
      }
      if (r.warte > 0) r.warte -= dt;
      else if (r.auf < 1) {
        r.auf = Math.min(1, r.auf + dt / 1.6);
        if (Math.random() < dt * 30) { const [px, py] = R().iso(m.x + 0.5, m.y + 0.5); krumen.push({ typ: "sand", art: m.art, x: px + (Math.random() - 0.5) * 16, y: py - 4, vx: (Math.random() - 0.5) * 120, vy: -60 - Math.random() * 110, l: 0.8 }); }
        if (r.auf >= 1 && !z.gesehen) r.hinweis = true;
      }
      r.blinz -= dt; if (r.blinz < 0) { r.zu = 0.14; r.blinz = 1.5 + Math.random() * 3.5; }
      if (r.zu > 0) r.zu -= dt;
      if (r.kichern > 0) r.kichern -= dt;
      // Naschen: verzaubertes Monster neben einem Gebäude knabbert am Münzlager (ca. ein Drittel langsamer)
      r.nasch = null;
      if (r.auf >= 1 && m !== aktiv && r.ent === null) {
        const nb = nachbarGebaeude(m);
        if (nb.length) {
          r.nasch = nb[0];
          nb.forEach(k => { const g = api.felder()[k]; g.lager = Math.max(0, (g.lager || 0) - api.ertragProMin(g) * dt / 60 * 0.35 / nb.length * Math.min(nb.length, 2)); });
          r.naschT -= dt;
          if (r.naschT <= 0) { r.naschT = 1.4 + Math.random(); naschKrume(m, r.nasch); }
        }
      }
    });
    // Erster Monster-Hinweis von Mama Yagmur
    if (!z.gesehen && api.offen() && z.liste.some(m => lauf(m).hinweis)) {
      z.gesehen = true; api.dirty();
      api.sprich("yagmur", "Oh! Ein verzaubertes Sandmonster! Löse seine Rätsel, dann wird es dein Freund.", 7500);
    }
    if (!z.spinatGesehen && z.gesehen && api.offen() && z.liste.some(m => m.art === "spinat" && lauf(m).auf >= 1)) {
      z.spinatGesehen = true; api.dirty();
      api.sprich("yagmur", "Huch, ein Spinatmonster! Es wirft mit Spinatklecksen – aber mit klugen Antworten wird es dein Freund.", 7500);
    }
    freundeUpdate(dt);
    krumen = krumen.filter(k => {
      k.l -= dt;
      if (k.typ === "sand") { k.x += k.vx * dt; k.y += k.vy * dt; k.vy += 380 * dt; }
      else if (k.typ === "muenze") { k.k = Math.min(1, k.k + dt * 1.3); }
      else { k.y -= 18 * dt; }
      return k.l > 0;
    });
  }
  function naschKrume(m, k) {
    const [bx, by] = k.split(",").map(Number), Rr = R();
    const [px, py] = Rr.iso(bx + 0.5, by + 0.5), top = (api.lastTops[k] ?? py - Rr.th() * 2);
    const [mx, my] = Rr.iso(m.x + 0.5, m.y + 0.5), r = Rr.th() * GROSS;
    krumen.push({ typ: "muenze", x0: px, y0: (top + py) / 2, x1: mx, y1: my - r * 0.55, k: 0, l: 0.8 });
    krumen.push({ typ: "text", txt: "nom!", x: mx + r * 0.9, y: my - r * 1.9, l: 0.9 });
  }

  // ---------- Sandfreunde ----------
  function freundeUpdate(dt) {
    const z = Z(), N = api.N;
    // Laufzeit-Liste mit gespeicherten Namen abgleichen
    z.freunde.forEach(name => {
      if (walker.some(w => w.name === name)) return;
      const felder = [];
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (laufbar(i, j)) felder.push([i, j]);
      const f = felder[Math.floor(Math.random() * felder.length)] || [4, 4];
      walker.push(neuerWalker(name, f[0], f[1]));
    });
    walker.forEach(w => {
      w.phase += dt;
      if (w.geschenk > 0) w.geschenk -= dt;
      if (w.winken > 0) { w.winken -= dt; return; }
      const dx = w.zx + 0.5 - w.x, dy = w.zy + 0.5 - w.y, d = Math.hypot(dx, dy);
      if (d < 0.03) {
        w.i = w.zx; w.j = w.zy; w.x = w.i + 0.5; w.y = w.j + 0.5;
        if (Math.random() < 0.18) { w.winken = 1.8; return; }
        const opt = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [w.i + a, w.j + b]).filter(([a, b]) => laufbar(a, b));
        const vor = opt.filter(([a, b]) => !(a === w.vi && b === w.vj));
        const wahl = (vor.length ? vor : opt)[Math.floor(Math.random() * (vor.length || opt.length))];
        if (!wahl) { w.winken = 1.5; if (!laufbar(w.i, w.j)) { /* zugebaut: woanders hinhüpfen */ for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (laufbar(i, j)) { w.i = w.zx = i; w.j = w.zy = j; w.x = i + 0.5; w.y = j + 0.5; return; } } return; }
        w.vi = w.i; w.vj = w.j; w.zx = wahl[0]; w.zy = wahl[1];
        return;
      }
      const v = Math.min(d, 0.75 * dt);
      w.x += dx / d * v; w.y += dy / d * v; w.blick = dx - dy > 0 ? 1 : -1;
    });
  }
  function neuerWalker(name, i, j) { return { name, acc: accVon(name), art: artVon(name), i, j, zx: i, zy: j, x: i + 0.5, y: j + 0.5, vi: -1, vj: -1, phase: Math.random() * 10, winken: 0, blick: 1, geschenk: 60 + Math.random() * 90 }; }

  // ---------- Zeichnen ----------
  function stern(ctx, x, y, s, farbe) {
    ctx.fillStyle = farbe; ctx.beginPath();
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, rr = k % 2 ? s * 0.32 : s; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  }
  function ell(ctx, x, y, rx, ry, fill, a0 = 0, a1 = Math.PI * 2) { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, a0, a1); ctx.fill(); }

  // Ein Sandmonster. (px, py) = Bodenpunkt, r = Körperradius.
  // o: { verzaubert, huegel, auf (0..1), zu (blinzeln), blick (-1..1), winken, acc, kichern, glanz (Entzauberung 0..1), dreh }
  function monster(ctx, px, py, r, o) {
    const C = pal(o.art);
    const t = T + (o.phase || 0);
    const auf = o.auf ?? 1;
    const hopp = o.hopp || 0;
    // Schatten / Sandhügel
    if (o.huegel) {
      ell(ctx, px, py + r * 0.12, r * 1.45, r * 0.5, "rgba(224,154,43,.55)");
      ell(ctx, px, py, r * 1.3, r * 0.42, C.mitte);
      ell(ctx, px - r * 0.25, py - r * 0.1, r * 0.7, r * 0.18, C.hell);
    } else ell(ctx, px, py + r * 0.06, r * 0.85 * (1 - hopp * 0.012), r * 0.28, "rgba(6,59,58,.16)");

    const wob = Math.sin(t * 3.2) * 0.05 + (o.kichern > 0 ? Math.sin(t * 30) * 0.06 : 0);
    const cx = px, cy = py - r * 0.82 + (1 - auf) * r * 2.1 - hopp;

    // Glitzer-Wolke hinten
    if (o.verzaubert) {
      const g = 1 + (o.glanz || 0) * 1.6, al = 1 - (o.glanz || 0);
      for (let k = 0; k < 7; k++) {
        const a = t * 0.9 + k * Math.PI * 2 / 7, rr = r * (0.42 + 0.1 * Math.sin(t * 2 + k)) * g;
        ctx.fillStyle = k % 2 ? `rgba(79,224,216,${0.4 * al * auf})` : `rgba(180,140,255,${0.45 * al * auf})`;
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r * 1.25 * g, cy - r * 0.1 + Math.sin(a) * r * 0.75 * g, rr, 0, 7); ctx.fill();
      }
    }

    ctx.save();
    if (o.huegel && auf < 1) { ctx.beginPath(); ctx.rect(px - r * 3, py - r * 6, r * 6, r * 6 - r * 0.05); ctx.clip(); }
    ctx.translate(cx, cy);
    if (o.dreh) ctx.rotate(o.dreh);
    ctx.scale(1 + wob, 1 - wob);

    // Händchen (hinter dem Körper)
    const hand = (x, y) => { ctx.fillStyle = C.hell; ctx.strokeStyle = C.schatten; ctx.lineWidth = Math.max(1, r * 0.07); ctx.beginPath(); ctx.arc(x, y, r * 0.21, 0, 7); ctx.fill(); ctx.stroke(); };
    const hw = Math.sin(t * 5) * r * 0.06;
    if (o.winken) hand(r * 1.0 + Math.sin(t * 14) * r * 0.12, -r * 0.55);
    else if (o.verzaubert) hand(r * 0.98, r * 0.18 - hw * 1.6);
    else hand(r * 0.98, r * 0.3 + hw);
    hand(-r * 0.98, (o.verzaubert ? r * 0.18 + hw * 1.6 : r * 0.3 - hw));

    // Körper: runder Sandklumpen mit Klümpchen oben
    const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.45, r * 0.1, 0, 0, r * 1.25);
    grad.addColorStop(0, C.glanz); grad.addColorStop(0.35, C.hell); grad.addColorStop(0.78, C.mitte); grad.addColorStop(1, C.schatten);
    ctx.fillStyle = grad; ctx.strokeStyle = C.schatten; ctx.lineWidth = Math.max(1.2, r * 0.08);
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.95, 0, 0, 7); ctx.fill(); ctx.stroke();
    [[-0.36, -0.8, 0.27], [0.04, -0.93, 0.3], [0.42, -0.76, 0.25]].forEach(([a, b, c]) => { ctx.beginPath(); ctx.arc(a * r, b * r, c * r, 0, 7); ctx.fill(); ctx.stroke(); });
    ctx.beginPath(); ctx.ellipse(0, -r * 0.66, r * 0.64, r * 0.26, 0, 0, 7); ctx.fill(); // Nähte zu den Klümpchen verdecken
    // Sandpünktchen und Glanz
    ctx.fillStyle = "rgba(224,154,43,.55)";
    [[-0.55, 0.45], [0.6, 0.5], [-0.15, 0.7], [0.3, 0.72], [0.72, -0.2], [-0.75, -0.1]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a * r, b * r, r * 0.05, 0, 7); ctx.fill(); });
    ell(ctx, -r * 0.45, -r * 0.5, r * 0.18, r * 0.1, "rgba(255,255,255,.65)");

    // Riesige Kulleraugen
    const ey = -r * 0.1, ex = r * 0.38, erx = r * 0.34, ery = r * 0.41;
    const offen = o.zu > 0 ? 0.12 : 1;
    const blick = (o.blick || 0) * r * 0.1;
    [-1, 1].forEach(s => {
      const x = s * ex;
      ctx.save(); ctx.translate(x, ey); ctx.scale(1, offen);
      ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(43,37,80,.35)"; ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.beginPath(); ctx.ellipse(0, 0, erx, ery, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, erx, ery, 0, 0, 7); ctx.clip();
      const pr = r * (o.verzaubert ? 0.17 : 0.2);
      const pxo = blick + (o.verzaubert ? r * (0.07 + 0.05 * Math.sin(t * 0.7)) : 0), pyo = r * 0.05;
      ell(ctx, pxo, pyo, pr, pr * 1.08, C.auge);
      ell(ctx, pxo - pr * 0.35, pyo - pr * 0.4, pr * 0.38, pr * 0.38, "#fff");
      ell(ctx, pxo + pr * 0.4, pyo + pr * 0.35, pr * 0.16, pr * 0.16, "#fff");
      if (o.verzaubert) {
        // schelmischer Blick: linkes Auge halb zu (Lid leicht schräg)
        if (s < 0) {
          ctx.fillStyle = C.mitte; ctx.beginPath();
          ctx.moveTo(-erx * 1.2, -ery * 1.2); ctx.lineTo(erx * 1.2, -ery * 1.2); ctx.lineTo(erx * 1.2, -ery * 0.12); ctx.lineTo(-erx * 1.2, -ery * 0.3); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = C.schatten; ctx.lineWidth = Math.max(1.2, r * 0.07); ctx.beginPath(); ctx.moveTo(-erx * 1.2, -ery * 0.3); ctx.lineTo(erx * 1.2, -ery * 0.12); ctx.stroke();
        }
      }
      ctx.restore(); ctx.restore();
      if (o.verzaubert && s > 0 && offen > 0.5) { // hochgezogene Augenbraue
        ctx.strokeStyle = C.schatten; ctx.lineWidth = Math.max(1.3, r * 0.08); ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x - erx * 0.7, ey - ery * 1.2); ctx.quadraticCurveTo(x, ey - ery * 1.6 - Math.abs(Math.sin(t * 1.5)) * r * 0.06, x + erx * 0.8, ey - ery * 1.25); ctx.stroke();
      }
    });

    // Mund
    ctx.lineCap = "round";
    if (o.verzaubert) {
      // verschmitztes Grinsen
      ctx.strokeStyle = C.auge; ctx.lineWidth = Math.max(1.4, r * 0.075);
      ell(ctx, r * 0.12, r * 0.47, r * 0.09, r * 0.11, "#ff7aa8"); // Zunge raus – frech!
      ctx.beginPath(); ctx.moveTo(-r * 0.22, r * 0.4); ctx.quadraticCurveTo(r * 0.02, r * 0.5, r * 0.28, r * 0.3); ctx.stroke();
      if (o.kichern > 0) { ell(ctx, r * 0.02, r * 0.5, r * 0.13, r * 0.09, "#ff7aa8"); }
    } else {
      ell(ctx, -r * 0.64, r * 0.3, r * 0.17, r * 0.1, "rgba(255,158,196,.85)");
      ell(ctx, r * 0.64, r * 0.3, r * 0.17, r * 0.1, "rgba(255,158,196,.85)");
      ctx.fillStyle = C.auge; ctx.beginPath(); ctx.moveTo(-r * 0.22, r * 0.34); ctx.quadraticCurveTo(0, r * 0.72, r * 0.22, r * 0.34); ctx.closePath(); ctx.fill();
      ell(ctx, 0, r * 0.5, r * 0.1, r * 0.06, "#ff7aa8");
    }
    if (o.art === "spinat") blaetter2d(ctx, r, t);
    if (o.acc) zubehoer(ctx, r, o.acc);
    ctx.restore();

    // vorderer Rand des Sandhügels: das Monster lugt heraus
    if (o.huegel) {
      ctx.fillStyle = C.mitte; ctx.beginPath(); ctx.ellipse(px, py - r * 0.06, r * 1.2, r * 0.3, 0, 0, Math.PI); ctx.fill();
      ctx.fillStyle = C.hell; ctx.beginPath(); ctx.ellipse(px - r * 0.3, py + r * 0.06, r * 0.45, r * 0.09, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(224,154,43,.6)"; [[-0.8, 0.08], [0.6, 0.12], [0.1, 0.18]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(px + a * r, py + b * r, r * 0.06, 0, 7); ctx.fill(); });
    }

    // Glitzer vorne
    if (o.verzaubert && auf > 0.3) {
      const al = 1 - (o.glanz || 0);
      for (let k = 0; k < 5; k++) {
        const a = -t * 1.3 + k * 1.26, tw = 0.5 + 0.5 * Math.sin(t * 6 + k * 2);
        ctx.globalAlpha = tw * al;
        stern(ctx, cx + Math.cos(a) * r * 1.3, cy - r * 0.2 + Math.sin(a) * r * 0.9, r * (0.16 + 0.08 * tw), ["#c9a6ff", "#7ff3ff", "#ffffff", "#ff9ee6", "#7ff3ff"][k]);
      }
      ctx.globalAlpha = 1;
    }
    return cy;
  }

  // Spinatblätter-Schopf und Blätterkrause (2D)
  function blaetter2d(ctx, r, t) {
    const blatt = (x, y, l, b, a, f) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(b, -l * 0.5, 0, -l); ctx.quadraticCurveTo(-b, -l * 0.5, 0, 0); ctx.fill();
      ctx.strokeStyle = "#d4ffb8"; ctx.lineWidth = Math.max(1, r * 0.035); ctx.beginPath(); ctx.moveTo(0, -l * 0.1); ctx.lineTo(0, -l * 0.8); ctx.stroke();
      ctx.restore();
    };
    [[-0.32, -0.82, -0.55], [-0.1, -0.92, -0.18], [0.14, -0.92, 0.2], [0.36, -0.8, 0.55]].forEach(([x, y, a], i) =>
      blatt(x * r, y * r, r * (0.5 + (i % 2) * 0.12), r * 0.2, a + Math.sin(t * 3 + i * 1.7) * 0.08, i % 2 ? "#4fd365" : "#8ff07a"));
    [[-0.95, 0.15, -1.9], [0.95, 0.15, 1.9], [-0.7, 0.72, -2.5], [0.7, 0.72, 2.5]].forEach(([x, y, a], i) => blatt(x * r, y * r, r * 0.32, r * 0.13, a, i % 2 ? "#8ff07a" : "#4fd365"));
  }
  function zubehoer(ctx, r, acc) {
    const y = -r * 0.95;
    if (acc === "schleife" || acc === "schleife2") {
      const f = acc === "schleife" ? "#ff5d8f" : "#16b5b0", x = r * 0.45;
      ctx.fillStyle = f; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - r * 0.32, y - r * 0.2); ctx.lineTo(x - r * 0.32, y + r * 0.2); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r * 0.32, y - r * 0.2); ctx.lineTo(x + r * 0.32, y + r * 0.2); ctx.closePath(); ctx.fill();
      ell(ctx, x, y, r * 0.09, r * 0.09, "#fff");
    } else if (acc === "blume" || acc === "blume2") {
      const x = -r * 0.42, f = acc === "blume" ? "#ff9ec4" : "#7ff3ff";
      for (let k = 0; k < 5; k++) { const a = k * 1.2566; ell(ctx, x + Math.cos(a) * r * 0.15, y + Math.sin(a) * r * 0.15, r * 0.12, r * 0.12, f); }
      ell(ctx, x, y, r * 0.09, r * 0.09, "#fff");
    } else if (acc === "kappe") {
      ctx.fillStyle = "#16b5b0"; ctx.beginPath(); ctx.ellipse(0, -r * 0.78, r * 0.62, r * 0.45, 0, Math.PI, 0); ctx.fill();
      ell(ctx, r * 0.35, -r * 0.78, r * 0.5, r * 0.11, "#0b7a76"); ell(ctx, 0, -r * 1.2, r * 0.09, r * 0.09, "#ffffff");
    } else if (acc === "muetze") {
      ctx.fillStyle = "#ff5d8f"; ctx.beginPath(); ctx.ellipse(0, -r * 0.8, r * 0.6, r * 0.5, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.fillRect(-r * 0.62, -r * 0.86, r * 1.24, r * 0.16); ell(ctx, 0, -r * 1.32, r * 0.15, r * 0.15, "#fff");
    } else if (acc === "spross") {
      ctx.strokeStyle = "#3fae5a"; ctx.lineWidth = Math.max(1, r * 0.07); ctx.beginPath(); ctx.moveTo(0, -r * 1.1); ctx.lineTo(0, -r * 1.4); ctx.stroke();
      ctx.fillStyle = "#7be08a"; ctx.beginPath(); ctx.ellipse(-r * 0.14, -r * 1.42, r * 0.17, r * 0.08, -0.5, 0, 7); ctx.ellipse(r * 0.14, -r * 1.42, r * 0.17, r * 0.08, 0.5, 0, 7); ctx.fill();
    } else if (acc === "krone") {
      ctx.fillStyle = "#fff6c9"; ctx.strokeStyle = "#ff8a5c"; ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 1.02); ctx.lineTo(-r * 0.32, -r * 1.36); ctx.lineTo(-r * 0.12, -r * 1.18); ctx.lineTo(0, -r * 1.42); ctx.lineTo(r * 0.12, -r * 1.18); ctx.lineTo(r * 0.32, -r * 1.36); ctx.lineTo(r * 0.3, -r * 1.02); ctx.closePath(); ctx.fill(); ctx.stroke();
      ell(ctx, 0, -r * 1.12, r * 0.06, r * 0.06, "#ff5d8f");
    } else if (acc === "stern") {
      stern(ctx, r * 0.46, -r * 0.92, r * 0.26, "#16b5b0"); ell(ctx, r * 0.46, -r * 0.92, r * 0.06, r * 0.06, "#fff");
    } else if (acc === "punkte") {
      [[-0.6, 0.05], [0.66, 0.0], [-0.35, 0.62], [0.45, 0.62]].forEach(([a, b], k) => ell(ctx, a * r, b * r, r * 0.08, r * 0.08, k % 2 ? "#ff9ec4" : "#7ff3ff"));
    } else if (acc === "muschel") {
      const x = -r * 0.4; ctx.fillStyle = "#ffd9e8"; ctx.strokeStyle = "#ff9ec4"; ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.beginPath(); ctx.moveTo(x, y + r * 0.12); ctx.arc(x, y + r * 0.12, r * 0.24, Math.PI * 1.1, Math.PI * 1.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  function muenze(ctx, x, y, s) {
    ell(ctx, x, y, 10 * s, 10 * s, "#ffffff"); ell(ctx, x, y, 7.5 * s, 7.5 * s, "#ffc531");
    ctx.fillStyle = "#e0a325"; ctx.font = `700 ${Math.round(10 * s)}px Fredoka, system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("★", x, y + 0.5);
  }

  function zeichne(ctx) {
    const z = Z(); if (!z) return;
    const Rr = R(), T0 = Rr.th();
    const liste = [];
    z.liste.forEach(m => {
      const r = lauf(m);
      if (r.warte > 0 && r.auf === 0) { liste.push({ d: m.x + m.y + 1, f: () => { const [px, py] = Rr.iso(m.x + 0.5, m.y + 0.5); const rr = T0 * GROSS; ell(ctx, px, py, rr * 0.9, rr * 0.3, C.mitte); } }); return; }
      liste.push({ d: m.x + m.y + 1, f: () => {
        const [px, py] = Rr.iso(m.x + 0.5, m.y + 0.5), rr = T0 * GROSS;
        let blick = 0;
        if (r.nasch) { const [bx, by] = r.nasch.split(",").map(Number); blick = Math.sign((bx - by) - (m.x - m.y)) || 0; }
        const glanz = r.ent !== null ? Math.min(1, r.ent / 1.2) : 0;
        const hopp = r.kichern > 0 ? Math.abs(Math.sin(T * 12)) * rr * 0.3 : r.ent !== null ? Math.abs(Math.sin(r.ent * 9)) * rr * 0.6 : 0;
        const cy = monster(ctx, px, py, rr, { verzaubert: glanz < 0.55, huegel: true, art: m.art, auf: r.auf, zu: r.zu, blick, kichern: r.kichern, glanz, phase: r.phase, hopp, dreh: r.ent !== null ? Math.sin(r.ent * 12) * 0.25 : 0 });
        // Pfeil-Hinweis, bis das erste Monster entzaubert ist
        if (z.entzaubert === 0 && r.auf >= 1 && m !== aktiv && r.ent === null && z.liste[0] === m) pfeil(ctx, px, cy - rr * 1.9);
      } });
    });
    walker.forEach(w => liste.push({ d: w.x + w.y, f: () => {
      const [px, py] = Rr.iso(w.x, w.y), rr = T0 * KLEIN;
      const laeuft = w.winken <= 0;
      const hopp = laeuft ? Math.abs(Math.sin(w.phase * 7)) * rr * 0.35 : 0;
      const cy = monster(ctx, px, py, rr, { verzaubert: false, auf: 1, zu: (w.phase % 3.3) < 0.13 ? 1 : 0, blick: w.blick * 0.6, winken: !laeuft, acc: w.acc, art: w.art, phase: w.phase, hopp });
      if (!laeuft) {
        ctx.font = "700 12px Fredoka, system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.strokeText(w.name, px, cy - rr * 1.75); ctx.fillStyle = "#0b7a76"; ctx.fillText(w.name, px, cy - rr * 1.75);
      }
      if (w.geschenk <= 0) muenze(ctx, px, cy - rr * (laeuft ? 1.9 : 2.7) + Math.sin(T * 4 + w.phase) * 3, 1);
    } }));
    liste.sort((a, b) => a.d - b.d).forEach(o => o.f());
    // Krümel
    krumen.forEach(k => {
      ctx.globalAlpha = Math.max(0, Math.min(1, k.l * 2));
      if (k.typ === "sand") ell(ctx, k.x, k.y, 2.6, 2.6, k.l > 0.4 ? pal(k.art).hell : pal(k.art).mitte);
      else if (k.typ === "muenze") { const e = k.k, x = k.x0 + (k.x1 - k.x0) * e, y = k.y0 + (k.y1 - k.y0) * e - Math.sin(e * Math.PI) * 26; ell(ctx, x, y, 4.5, 4.5, "#ffc531"); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke(); }
      else { ctx.font = "700 13px Fredoka, system-ui"; ctx.textAlign = "center"; ctx.lineWidth = 3; ctx.strokeStyle = "#fff"; ctx.strokeText(k.txt, k.x, k.y); ctx.fillStyle = "#9b6bff"; ctx.fillText(k.txt, k.x, k.y); }
      ctx.globalAlpha = 1;
    });
  }
  function pfeil(ctx, x, y) {
    const by = y - Math.abs(Math.sin(T * 5)) * 10;
    ctx.fillStyle = "#b48cff"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(x, by + 18); ctx.lineTo(x - 11, by + 5); ctx.lineTo(x - 4, by + 5); ctx.lineTo(x - 4, by - 9); ctx.lineTo(x + 4, by - 9); ctx.lineTo(x + 4, by + 5); ctx.lineTo(x + 11, by + 5); ctx.closePath(); ctx.stroke(); ctx.fill();
  }

  // ---------- Antippen ----------
  function tippe(sx, sy) {
    const z = Z(); if (!z) return false;
    const Rr = R(), T0 = Rr.th();
    // vorne liegende zuerst
    const ms = z.liste.slice().sort((a, b) => (b.x + b.y) - (a.x + a.y));
    for (const m of ms) {
      const r = lauf(m); if (r.auf < 0.3) continue;
      const [px, py] = Rr.iso(m.x + 0.5, m.y + 0.5), rr = T0 * GROSS;
      if (Math.hypot(sx - px, sy - (py - rr * 0.85)) < Math.max(26, rr * 1.5)) {
        if (aktiv || r.ent !== null) return true;
        api.sfx("tap"); raetsel(m); return true;
      }
    }
    for (const w of walker.slice().sort((a, b) => (b.x + b.y) - (a.x + a.y))) {
      const [px, py] = Rr.iso(w.x, w.y), rr = T0 * KLEIN;
      if (Math.hypot(sx - px, sy - (py - rr * 0.9)) < Math.max(22, rr * 1.6)) {
        if (w.geschenk <= 0) {
          const n = Math.max(8 + api.S.stufe * 4, api.einkommen ? Math.round(api.einkommen() * 1.5) : 0);   // wächst mit der Stadt mit
          w.geschenk = 150 + Math.random() * 120;
          api.plusMuenzen(n, px, py - rr * 2.4); api.burst(px, py - rr * 2, 10, ["#ffd166", "#ffffff", "#ff9ec4"]);
          sag(w.name, w.acc, w.art === "spinat" ? `Für dich, Leon! ${n} knackige Münzen aus meinem Beet. 💚` : `Für dich, Leon! ${n} Münzen aus meiner Sandkiste. 💛`, false, w.art);
        } else { api.sfx("tap"); const sp = w.art === "spinat" ? SPRUECHE_SPINAT : SPRUECHE; sag(w.name, w.acc, sp[Math.floor(Math.random() * sp.length)], false, w.art); }
        if (api.ereignis && !(w.besuchT > Date.now() - 15000)) { w.besuchT = Date.now(); api.ereignis("freund", 1); }   // Auftrag „Sandfreund besuchen“
        w.winken = 2;
        return true;
      }
    }
    return false;
  }
  // Alle Sandfreunde jubeln (z. B. bei einer neuen Turm-Etage oder Riesenrad-Stufe)
  const JUBEL = ["Hurra, Leon! Das ist der Wahnsinn! 🎉", "Juhuu! So hoch war es noch nie!", "Bravo, Bürgermeister! 👏", "Wir sind so stolz auf dich, Leon!", "Yippie! Weiter so! ⭐"];
  function jubeln() {
    if (!api || !api.S || !walker.length) return;
    walker.forEach(w => { w.winken = 2.5 + Math.random() * 0.8; });
    const w = walker[Math.floor(Math.random() * walker.length)];
    setTimeout(() => sag(w.name, w.acc, JUBEL[Math.floor(Math.random() * JUBEL.length)], false, w.art), 1800);
  }
  function sag(name, acc, txt, verzaubert, art) {
    api.sprich(null, `<span class="mon-sag"><span class="t-bild">${svg({ verzaubert, acc, art })}</span><span><b>${name}</b>${txt}</span></span>`, 4000);
  }

  // ---------- Rätsel & Entzauberung ----------
  // Mit WebGL: Zauber-Duell in 3D (js/szene3d.js). Ohne WebGL oder wenn 3D nicht startet: die 2D-Rätselkarte.
  function raetsel(m) {
    aktiv = m;
    const S3 = window.LC_SZENE3D;
    if (!S3 || !S3.verfuegbar || !S3.verfuegbar()) { raetsel2d(m); return; }
    const S = api.S, z = Z(), neu = freundWahl(z, m.art);
    S3.duell({
      S, runden: S.stufe < 3 ? 2 : 3, bonus: 5, name: neu ? neu.name : null, acc: neu ? neu.acc : "", art: m.art === "spinat" ? "spinat" : undefined,
      belohnung: b => lohn(b), dirty: api.dirty,
      beiRichtig: erster => { api.plusXP(5); if (erster) api.ereignis("rechnen", 1); api.hud(); }
    }).then(r => {
      if (!r || r.fallback) { raetsel2d(m); return; }
      if (r.geschafft) entzaubern(m, r.bonus || 0, { neu, still: true });
      else if (r.abgebrochen) aktiv = null;
      else fehlschlag(m);
    }, () => raetsel2d(m));
  }
  // Wer als nächstes Freund wird: höchstens ein neuer Sandfreund pro Tag (am ersten Tag zwei),
  // damit die Sammlung mehrere Wochen spannend bleibt
  function freundWahl(z, art) {
    const frei = (art === "spinat" ? FREUNDE_SPINAT : FREUNDE).filter(f => !z.freunde.includes(f.name));
    const d = new Date(), tagHeute = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    if (z.freundTag !== tagHeute) { z.freundTag = tagHeute; z.freundeHeute = 0; }
    const darf = z.freundeHeute < (z.freunde.length < 2 ? 2 : 1);
    return frei.length && darf ? frei[Math.floor(Math.random() * frei.length)] : null;
  }
  function lohn(bonusSumme) {
    const S = api.S;
    return { muenzen: Math.max(30 + S.stufe * 15, api.einkommen ? Math.round(api.einkommen() * 3) : 0) + (bonusSumme || 0), steine: 2 + (S.stufe >= 6 ? 1 : 0), xp: 20 + S.stufe * 5 };
  }
  function raetsel2d(m) {
    aktiv = m;
    const S = api.S, n = S.stufe < 3 ? 2 : 3, bild = svg({ verzaubert: true, art: m.art });
    let nr = 0, bonusSumme = 0;
    const naechste = () => {
      api.frage({ titel: `✨ ${titelVon(m.art)}-Rätsel ${nr + 1} von ${n}`, unter: "Löse alle Rätsel, dann ist es entzaubert!", kontext: {}, bonus: 5 }, (bonus, ok) => {
        if (ok === false) { fehlschlag(m); return; }
        bonusSumme += bonus || 0; nr++;
        if (nr < n) setTimeout(naechste, 150); else entzaubern(m, bonusSumme);
      });
      const av = document.querySelector("#mathe .m-avatar"); if (av) { av.innerHTML = bild; av.classList.add("mon-avatar"); }
    };
    naechste();
  }
  function fehlschlag(m) {
    aktiv = null; lauf(m).kichern = 2.2;
    sag(titelVon(m.art), "", "Hihi! Diesmal nicht! Tipp mich nochmal an – du schaffst das!", true, m.art);
  }
  // vorgabe (aus dem 3D-Duell): { neu: schon gewählter Freund oder null, still: Feier wurde schon in 3D gezeigt }
  function entzaubern(m, bonusSumme, vorgabe) {
    const r = lauf(m), Rr = R(), S = api.S, z = Z();
    r.ent = 0; api.sfx("geheim");
    const pos = () => { const [px, py] = Rr.iso(m.x + 0.5, m.y + 0.5); return [px, py - Rr.th() * 0.55]; };
    const farben = ["#b48cff", "#4fe0d8", "#ffd166", "#ffffff", "#ff9ee6"];
    [0, 180, 380, 620].forEach((ms, i) => setTimeout(() => { const [x, y] = pos(); api.burst(x + (Math.random() - 0.5) * 30 * i, y - i * 6, 30, farben); }, ms));
    const start = performance.now();
    const tick = () => {
      r.ent = (performance.now() - start) / 1000;
      if (r.ent < 1.5) { requestAnimationFrame(tick); return; }
      // Monster wird Freund
      const [x, y] = pos();
      z.liste = z.liste.filter(q => q !== m); aktiv = null; z.entzaubert = (z.entzaubert || 0) + 1;
      const neu = vorgabe && (vorgabe.neu === null || (vorgabe.neu && !z.freunde.includes(vorgabe.neu.name))) ? vorgabe.neu : freundWahl(z, m.art);
      if (neu) { freundWahl(z, m.art); z.freundeHeute++; }
      if (neu) { z.freunde.push(neu.name); walker.push(neuerWalker(neu.name, m.x, m.y)); walker[walker.length - 1].winken = 2.5; }
      const { muenzen, steine, xp } = lohn(bonusSumme);
      S.bausteine = (S.bausteine || 0) + steine;
      api.plusMuenzen(muenzen, x, y); api.plusXP(xp); api.ereignis("monster", 1); api.hud(); api.dirty();
      const ersteSteine = z.entzaubert === 1;
      if (vorgabe && vorgabe.still) {
        r.ent = null;
        if (neu) sag(neu.name, neu.acc, ersteSteine ? "Ich wohne jetzt bei dir! 🧱 Bausteine brauchst du für den Mega-Turm ab Etage 3." : "Ich wohne jetzt in deiner Stadt! 💛", false, m.art);
        else if (ersteSteine) api.toast("🧱 Bausteine brauchst du für den Mega-Turm ab Etage 3.", 5000);
        return;
      }
      if (!api.offen()) return;
      api.blatt(`<div class="feier mon-feier"><span class="mon-portrait">${svg({ acc: neu ? neu.acc : "", art: m.art })}</span>
        <h2>${neu ? (m.art === "spinat" ? "Neuer Spinatfreund!" : "Neuer Sandfreund!") : "Entzaubert!"}</h2>
        <p>${neu ? `Das ist <b>${neu.name}</b>! ${neu.name} ist jetzt dein Freund und wohnt in deiner Stadt.` : (m.art === "spinat" ? "Das Spinatmonster ist wieder fröhlich und hüpft zurück in sein Beet." : "Das Sandmonster ist wieder fröhlich und hüpft zurück in die Dünen.")}</p>
        <div class="mon-lohn"><span><i class="mz"></i> +${api.fmt(muenzen)}</span><span>🧱 +${steine}</span><span>⭐ +${xp} XP</span></div>
        ${ersteSteine ? `<p class="leise">🧱 Bausteine brauchst du für den Mega-Turm ab Etage 3.</p>` : ""}
        ${!neu && z.freunde.length < FREUNDE.length + FREUNDE_SPINAT.length ? `<p class="leise">Morgen zieht vielleicht ein neuer Freund in deine Stadt! 🏡</p>` : ""}
        <p class="leise">${m.art === "spinat" ? `Meine Spinatfreunde: ${FREUNDE_SPINAT.filter(f => z.freunde.includes(f.name)).length}/${FREUNDE_SPINAT.length}` : `Meine Sandfreunde: ${FREUNDE.filter(f => z.freunde.includes(f.name)).length}/${FREUNDE.length}`}</p>
        <button class="knopf gold" id="mon-ok">${neu ? `Hallo ${neu.name}! 👋` : "Super!"}</button></div>`);
      const b = document.querySelector("#mon-ok"); if (b) b.onclick = api.zu;
      r.ent = null;
    };
    requestAnimationFrame(tick);
  }

  // ---------- SVG-Porträt (Menü, Rechenkarte, Sprechblase) ----------
  let svgNr = 0;
  function svg(o = {}) {
    const id = "mg" + (svgNr++), v = !!o.verzaubert, C = pal(o.art);
    const augen = [38, 62].map((x, i) => {
      const lid = v && !i ? `<path d="M${x - 13} 36 L${x + 13} 36 L${x + 13} 50.5 L${x - 13} 48 Z" fill="${C.mitte}" clip-path="url(#${id}e${i})"/><path d="M${x - 12} 48 L${x + 12} 50.5" stroke="${C.schatten}" stroke-width="2.4" stroke-linecap="round"/>`
        : v ? `<path d="M${x - 8} 36 Q${x} 30 ${x + 9} 35" fill="none" stroke="${C.schatten}" stroke-width="2.6" stroke-linecap="round"/>` : "";
      const px = x + (v ? 3 : 0);
      return `<clipPath id="${id}e${i}"><ellipse cx="${x}" cy="52" rx="11" ry="13"/></clipPath>
        <ellipse cx="${x}" cy="52" rx="11" ry="13" fill="#fff" stroke="rgba(43,37,80,.3)" stroke-width="1.5"/>
        <circle cx="${px}" cy="54" r="${v ? 5.5 : 6.5}" fill="${C.auge}"/><circle cx="${px - 2.2}" cy="51.5" r="2.4" fill="#fff"/><circle cx="${px + 2.4}" cy="56.5" r="1" fill="#fff"/>${lid}`;
    }).join("");
    const mund = v ? `<ellipse cx="54" cy="71" rx="3.2" ry="4" fill="#ff7aa8"/><path d="M42 69 Q51 73 59 64" fill="none" stroke="${C.auge}" stroke-width="2.6" stroke-linecap="round"/>`
      : `<ellipse cx="27" cy="64" rx="5.5" ry="3.4" fill="${C.backe}" opacity=".9"/><ellipse cx="73" cy="64" rx="5.5" ry="3.4" fill="${C.backe}" opacity=".9"/><path d="M43 65 Q50 78 57 65 Z" fill="${C.auge}"/><ellipse cx="50" cy="70.5" rx="3.4" ry="2" fill="#ff7aa8"/>`;
    const wolke = v ? `<circle cx="18" cy="40" r="11" fill="${C.lila}" opacity=".35"/><circle cx="84" cy="36" r="12" fill="${C.tuerkis}" opacity=".35"/><circle cx="82" cy="74" r="9" fill="${C.lila}" opacity=".3"/><circle cx="16" cy="76" r="9" fill="${C.tuerkis}" opacity=".3"/>
      <path d="M86 18l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#c9a6ff"/><path d="M14 20l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#7ff3ff"/><path d="M90 56l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" fill="#fff"/>` : "";
    const acc = {
      schleife: `<path d="M64 26 L54 20 L54 32Z M64 26 L74 20 L74 32Z" fill="#ff5d8f"/><circle cx="64" cy="26" r="3" fill="#fff"/>`,
      schleife2: `<path d="M64 26 L54 20 L54 32Z M64 26 L74 20 L74 32Z" fill="#16b5b0"/><circle cx="64" cy="26" r="3" fill="#fff"/>`,
      blume: `<g fill="#ff9ec4"><circle cx="31" cy="22" r="4"/><circle cx="39" cy="24" r="4"/><circle cx="37" cy="32" r="4"/><circle cx="28" cy="31" r="4"/><circle cx="34" cy="27" r="3" fill="#fff"/></g>`,
      blume2: `<g fill="#7ff3ff"><circle cx="31" cy="22" r="4"/><circle cx="39" cy="24" r="4"/><circle cx="37" cy="32" r="4"/><circle cx="28" cy="31" r="4"/><circle cx="34" cy="27" r="3" fill="#fff"/></g>`,
      kappe: `<path d="M30 32 Q50 6 70 32Z" fill="#16b5b0"/><ellipse cx="62" cy="32" rx="15" ry="3.5" fill="#0b7a76"/><circle cx="50" cy="18" r="2.6" fill="#fff"/>`,
      muetze: `<path d="M31 32 Q50 4 69 32Z" fill="#ff5d8f"/><rect x="30" y="29" width="40" height="5" fill="#fff"/><circle cx="50" cy="13" r="4.5" fill="#fff"/>`,
      spross: `<path d="M50 22 V12" stroke="#3fae5a" stroke-width="2.2"/><ellipse cx="45" cy="11" rx="5" ry="2.4" fill="#7be08a" transform="rotate(-25 45 11)"/><ellipse cx="55" cy="11" rx="5" ry="2.4" fill="#7be08a" transform="rotate(25 55 11)"/>`,
      krone: `<path d="M40 24 L39 12 L45 18 L50 9 L55 18 L61 12 L60 24Z" fill="#fff6c9" stroke="#ff8a5c" stroke-width="1.5"/><circle cx="50" cy="20" r="2" fill="#ff5d8f"/>`,
      stern: `<path d="M65 16l2.8 6 6.4.8-4.7 4.4 1.2 6.4-5.7-3.1-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="#16b5b0"/>`,
      punkte: `<circle cx="28" cy="58" r="2.5" fill="#7ff3ff"/><circle cx="72" cy="56" r="2.5" fill="#ff9ec4"/><circle cx="36" cy="78" r="2.5" fill="#ff9ec4"/><circle cx="64" cy="78" r="2.5" fill="#7ff3ff"/>`,
      muschel: `<path d="M28 30 A9 9 0 0 1 44 30 Z" fill="#ffd9e8" stroke="#ff9ec4" stroke-width="1.3"/>`
    }[o.acc || ""] || "";
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="40" cy="38" r="52"><stop offset="0" stop-color="${C.glanz}"/><stop offset=".35" stop-color="${C.hell}"/><stop offset=".8" stop-color="${C.mitte}"/><stop offset="1" stop-color="${C.schatten}"/></radialGradient></defs>
      <circle cx="50" cy="50" r="50" fill="${v ? "#efe6ff" : o.art === "spinat" ? "#e6ffd9" : "#fff6c9"}"/>${wolke}
      <ellipse cx="50" cy="92" rx="42" ry="12" fill="${C.mitte}"/>
      <circle cx="17" cy="66" r="7" fill="${C.hell}" stroke="${C.schatten}" stroke-width="2"/><circle cx="83" cy="${v ? 62 : 58}" r="7" fill="${C.hell}" stroke="${C.schatten}" stroke-width="2"/>
      <g fill="url(#${id})" stroke="${C.schatten}" stroke-width="2"><ellipse cx="50" cy="58" rx="33" ry="31"/><circle cx="37" cy="30" r="9"/><circle cx="51" cy="26" r="10"/><circle cx="64" cy="31" r="8.5"/></g>
      <ellipse cx="50" cy="40" rx="22" ry="10" fill="url(#${id})"/><ellipse cx="35" cy="40" rx="6" ry="3.4" fill="#fff" opacity=".6"/>
      ${o.art === "spinat" ? `<g stroke="#d4ffb8" stroke-width="1.4"><path d="M33 34 Q22 18 30 8 Q40 20 33 34Z" fill="#8ff07a"/><path d="M47 28 Q42 10 52 2 Q58 16 47 28Z" fill="#4fd365"/><path d="M62 31 Q66 14 78 10 Q76 26 62 31Z" fill="#8ff07a"/></g>` : ""}
      ${augen}${mund}${acc}
      <path d="M6 96 Q50 74 94 96Z" fill="${C.mitte}"/><ellipse cx="38" cy="90" rx="12" ry="2.4" fill="${C.hell}"/></svg>`;
  }

  // ---------- Menü ----------
  function menuHtml() {
    const z = Z(); if (!z) return "";
    const sp = FREUNDE_SPINAT.filter(f => z.freunde.includes(f.name)).length;
    return `<h3>🐾 Meine Sandfreunde: ${FREUNDE.filter(f => z.freunde.includes(f.name)).length}/${FREUNDE.length}</h3>
      <div class="sandfreunde">${FREUNDE.map(f => z.freunde.includes(f.name)
        ? `<div class="sf"><span class="sf-bild">${svg({ acc: f.acc })}</span><b>${f.name}</b></div>`
        : `<div class="sf leer"><span class="sf-bild">?</span><b>???</b></div>`).join("")}</div>
      <h3>🥬 Meine Spinatfreunde: ${sp}/${FREUNDE_SPINAT.length}</h3>
      <div class="sandfreunde">${FREUNDE_SPINAT.map(f => z.freunde.includes(f.name)
        ? `<div class="sf"><span class="sf-bild">${svg({ acc: f.acc, art: "spinat" })}</span><b>${f.name}</b></div>`
        : `<div class="sf leer"><span class="sf-bild">?</span><b>???</b></div>`).join("")}</div>
      <p class="leise">Entzaubere Sand- und Spinatmonster, dann werden sie deine Freunde. Du hast 🧱 ${api.fmt(api.S.bausteine || 0)} Bausteine.</p>`;
  }

  function init(a) { api = a; }
  // Zum Testen: LC_MONSTER.debug.spawn()
  const debug = { spawn: art => { Z(); return spawn(art); }, get liste() { return Z() && Z().liste; }, get walker() { return walker; }, entzaubern: m => entzaubern(m || Z().liste[0], 0) };

  window.LC_MONSTER = { init, update, zeichne, tippe, jubeln, menuHtml, svg, debug, FREUNDE, FREUNDE_SPINAT };
})();
