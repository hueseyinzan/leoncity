/* LeonCity – Spiellogik: Stadt bauen, Münzen verdienen, Aufträge, Tagesbonus, Rechenaufgaben ab und zu. */
(function () {
  const D = window.LC_DATA, M = window.LC_MATHE, SP = window.LC_SPEICHER, R = window.LC_RENDER, FIG = window.LC_FIGUREN;
  const A = { sfx: n => { try { window.LC_AUDIO && window.LC_AUDIO.sfx(n); } catch (e) {} }, call: (f, ...a) => { try { window.LC_AUDIO && window.LC_AUDIO[f] && window.LC_AUDIO[f](...a); } catch (e) {} } };
  const $ = s => document.querySelector(s);
  // Minispiele (js/minispiele.js): solange eins offen ist, steht die Stadt still und Leon kann nicht laufen
  const MS = () => window.LC_MINISPIELE || null, msAn = () => !!(MS() && MS().aktiv()) || rsAn() || fbAn(), msHat = id => !!(MS() && MS().hat(id));
  // Restaurant-Besuch (js/restaurant.js): zählt wie ein Minispiel (Stadt steht still)
  const RS = () => window.LC_RESTAURANT || null, rsAn = () => !!(RS() && RS().aktiv()), rsHat = id => !!(RS() && RS().hat(id));
  // Fußball-Turnier im Stadion (js/fussball.js): zählt wie ein Minispiel (Stadt steht still)
  const FB = () => window.LC_FUSSBALL || null, fbAn = () => !!(FB() && FB().aktiv()), fbHat = id => !!(FB() && FB().hat(id));
  const fmt = n => Math.floor(n).toLocaleString("de-DE");
  const defs = Object.fromEntries(D.gebaeude.map(g => [g.id, g]));
  const GEHEIM_HASH = "9806d112c6628c2c96c488430b804eb54ff0439b3530ab24bb26b144c7d5446d";
  const MAX_LVL = 5, N = D.start.insel, TURM = D.turm.feld;
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const gestern = () => { const d = new Date(Date.now() - 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  let code = null, S = null, dirty = false, t = 0, last = 0, nacht = 0, letzteSicherung = 0;
  const lastTops = {}, popAt = {};
  let auswahl = null, fx = [], pops = [], coinsAnStellen = [], lambo = null, naechsterLambo = 25, naechsterTipp = 90;
  let autoSpuren = null;
  const AUTO_SPUREN = [
    { quer: true, lage: 4.3, dir: 1, v: 0.5, ab: 0, farbe: "ff5d5d" },
    { quer: false, lage: 4.7, dir: 1, v: 0.4, ab: 5, farbe: "ffffff" },
    { quer: true, lage: 4.7, dir: -1, v: 0.45, ab: 3, farbe: "ffd166" },
    { quer: false, lage: 4.3, dir: -1, v: 0.35, ab: 1, farbe: "5fa8d3" }
  ];
  const leute = Array.from({ length: 12 }, (_, i) => ({ quer: i % 2 === 0, s: (i * 0.83) % N, v: (0.25 + (i % 4) * 0.07) * (i % 3 ? 1 : -1), spur: i % 2 ? 4.2 : 4.8, farbe: ["ff5d8f", "16b5b0", "ffd166", "5fa8d3", "7be08a", "ff8a5c"][i % 6] }));

  // ---------- Verkehr auf der Insel (2D und 3D) ----------
  // Jedes Fahrzeug ist ein gedrehtes Rechteck (Mitte x/z, Längsachse ux/uz, Halbmaße hl/hw) in Feld-Einheiten, mit den echten Maßen
  // des Autotyps (R.autoMasse, aus js/fahrzeug3d.js). Leon (zu Fuß, im Lambo, auf dem Board) und der geparkte Lambo kommen dazu.
  // Ein Auto schaut in seinen "Fahrschlauch" (eigene Breite + Breite des anderen), bremst weich davor und hält einen sicheren Abstand;
  // eine harte Grenze pro Bild verhindert jede Überlappung, egal wie groß dt ist. An der Kreuzung fährt immer nur eine Richtung
  // (quer oder längs). Wartet ein Auto lange vor Leon, fährt es vorsichtig über die Gegenspur herum – nur wenn dort Platz ist.
  // Keine Speicher-Anlagen pro Bild: Körper und Ausgabe-Objekte werden wiederverwendet.
  const VK_K = Array.from({ length: 12 }, () => ({ x: 0, z: 0, ux: 1, uz: 0, hl: 0.1, hw: 0.1, art: 0, a: null, quer: false }));   // art: 0 Stadtauto, 1 Leon/sein Fahrzeug, 2 geparkter Lambo
  let vkN = 0;
  const VK_AUS = [], VK_L = { x: 0, y: 0, r: 0, farbe: "26272b", lambo: true }, VKS = { art: -1, k: null };
  const VK_MASSE_2D = [0.17, 0.085], VK_LAMBO_2D = [0.19, 0.09];
  const KR0 = 3.97, KR1 = 5.03, STR0 = 4.16, STR1 = 4.84;   // Kreuzung (Feld 4,4 mit Rand), erlaubter Bereich für die Autokanten beim Ausweichen
  const vkProj = (k, nx, nz) => k.hl * Math.abs(k.ux * nx + k.uz * nz) + k.hw * Math.abs(k.uz * nx - k.ux * nz);
  function vkKoerper(x, z, ux, uz, hl, hw, art, a, quer) { const k = VK_K[vkN++]; k.x = x; k.z = z; k.ux = ux; k.uz = uz; k.hl = hl; k.hw = hw; k.art = art; k.a = a; k.quer = quer; return k; }
  // kleinster Abstand nach vorn (Richtung d, Seitenachse n) zu einem Körper im Fahrschlauch; VKS.art/k = wer im Weg ist
  function vkVorn(a, cx, cz, dx, dz, nx, nz, ahl, ahw, ohne) {
    let best = 9; VKS.art = -1; VKS.k = null;
    for (let i = 0; i < vkN; i++) {
      const k = VK_K[i]; if (k.a === a || k === ohne) continue;
      const rx = k.x - cx, rz = k.z - cz, u = rx * dx + rz * dz; if (u <= 0) continue;
      if (Math.abs(rx * nx + rz * nz) >= ahw + vkProj(k, nx, nz) + 0.012) continue;
      const g = u - ahl - vkProj(k, dx, dz);
      if (g < best) { best = g; VKS.art = k.art; VKS.k = k; }
    }
    return best;
  }
  // ist der Bereich u in [u0, u1] (entlang d), Seite +-ahw um (cx, cz) frei? (m = Sicherheitsrand)
  function vkFrei(a, cx, cz, dx, dz, nx, nz, u0, u1, ahw, m, ohne) {
    for (let i = 0; i < vkN; i++) {
      const k = VK_K[i]; if (k.a === a || k === ohne) continue;
      const rx = k.x - cx, rz = k.z - cz, u = rx * dx + rz * dz, eU = vkProj(k, dx, dz);
      if (u + eU < u0 - m || u - eU > u1 + m) continue;
      if (Math.abs(rx * nx + rz * nz) < ahw + vkProj(k, nx, nz) + m) return false;
    }
    return true;
  }
  // Kreuzung von einem Fahrzeug der anderen Richtung belegt?
  function vkKreuzungBelegt(quer, a) {
    for (let i = 0; i < vkN; i++) {
      const k = VK_K[i]; if (k.art !== 0 || k.a === a || k.quer === quer) continue;
      const ex = vkProj(k, 1, 0), ez = vkProj(k, 0, 1);
      if (k.x + ex > KR0 && k.x - ex < KR1 && k.z + ez > KR0 && k.z - ez < KR1) return true;
    }
    return false;
  }
  // ein Fahrzeug einen Schritt fahren lassen (Spur-Auto oder der vorbeifahrende Lambo). Gibt die zurückgelegte Strecke zurück.
  function vkFahren(a, k, dt, vMax, darfAusweichen) {
    const dx = a.quer ? a.dir : 0, dz = a.quer ? 0 : a.dir, nx = a.quer ? 0 : 1, nz = a.quer ? 1 : 0;
    const ahl = vkProj(k, dx, dz), ahw = vkProj(k, nx, nz);
    // 1) seitlich: ausweichen / zurück in die Spur, nur wenn der neue Platz frei ist
    if (darfAusweichen) {
      const dA = (a.ausZiel || 0) - (a.aus || 0);
      if (Math.abs(dA) > 1e-4) {
        const d = Math.sign(dA) * Math.min(Math.abs(dA), dt * 0.35);
        if (vkFrei(a, k.x + nx * d, k.z + nz * d, dx, dz, nx, nz, -ahl, ahl, ahw, 0.012, null)) { a.aus = (a.aus || 0) + d; k.x += nx * d; k.z += nz * d; a.latV = d / dt; }
        else a.latV = 0;
      } else a.latV = 0;
    }
    // 2) nach vorn: weich bremsen vor dem, was im Fahrschlauch ist; an der Kreuzung Vorfahrt für die, die schon drin sind
    let g = vkVorn(a, k.x, k.z, dx, dz, nx, nz, ahl, ahw, null), art = VKS.art; const wer = VKS.k;
    const p = a.quer ? k.x : k.z, rein = a.dir > 0 ? KR0 : KR1, gk = (rein - p) * a.dir - ahl;
    if (gk > -0.002 && gk < g && vkKreuzungBelegt(a.quer, a)) { g = gk; art = 0; }
    const spieler = art >= 1;
    const halt = spieler ? 0.07 + 0.45 * ahl + (art === 1 && VKF.fahrt ? 0.05 : 0) : 0.05, weg = 0.35 + 1.2 * ahl;
    const kZ = Math.max(0, Math.min(1, (g - halt) / weg));
    a.k += (kZ - a.k) * (1 - Math.exp(-dt * (kZ < a.k ? 7 : 1.5)));
    let schritt = dt * vMax * a.k * (Math.abs(a.aus || 0) > 0.02 ? 0.6 : 1);   // beim Umfahren vorsichtig
    schritt = Math.min(schritt, Math.max(0, g - (spieler ? 0.03 : 0.02)));   // harte Grenze: nie hinein, auch nicht bei großem dt
    a.blockiert = art; a.wer = wer; a.kZ = kZ;
    a.hupe -= dt; if (spieler && kZ < 0.6 && a.hupe <= 0) { a.hupe = 4; A.sfx("hupe"); }
    k.x += dx * schritt; k.z += dz * schritt;
    return schritt;
  }
  const VKF = { fahrt: null };
  const vkSpurPos = a => a.dir > 0 ? a.s - 1 : N + 1 - a.s;
  function vkKopf(a, m, p, l) {   // Rechteck eines Autos (mit leichter Gier beim Ausweichen)
    const c = Math.cos(a.gier || 0), s = Math.sin(a.gier || 0), dx = a.quer ? a.dir : 0, dz = a.quer ? 0 : a.dir, nx = a.quer ? 0 : 1, nz = a.quer ? 1 : 0;
    return vkKoerper(a.quer ? p : l, a.quer ? l : p, dx * c + nx * s, dz * c + nz * s, m[0], m[1], 0, a, a.quer);
  }
  function vkMasse(i) { const m = R.autoMasse && R.autoMasse(i); return m || (i < 0 ? VK_LAMBO_2D : VK_MASSE_2D); }
  function verkehrSchritt(dt) {
    if (!autoSpuren) autoSpuren = AUTO_SPUREN.map(a => Object.assign({ s: (t * a.v + a.ab) % (N + 2), k: 1, hupe: 0, aus: 0, ausZiel: 0, warte: 0, gier: 0, latV: 0 }, a));
    const lang = N + 2;
    // Körper sammeln: Spieler (und geparkter Lambo) aus der 3D-Welt, dann die Autos
    vkN = 0; VKF.fahrt = R.frei && R.frei.aktiv ? R.frei.fahrt : null;
    if (R.frei && R.frei.aktiv && R.frei.koerper) for (let i = 0; i < 2; i++) { const q = R.frei.koerper(i); if (q) vkKoerper(q.x, q.z, q.ux, q.uz, q.hl, q.hw, i === 0 ? 1 : 2, null, false); }
    for (let i = 0; i < autoSpuren.length; i++) { const a = autoSpuren[i]; a.m = vkMasse(i); a.kp = vkKopf(a, a.m, vkSpurPos(a), a.lage + a.aus); }
    if (lambo) { if (lambo.k == null) { lambo.k = 1; lambo.hupe = 0; lambo.dir = 1; lambo.lage = 4.5; lambo.aus = 0; lambo.gier = 0; } lambo.m = vkMasse(-1); lambo.kp = vkKopf(lambo, lambo.m, lambo.s, 4.5); }
    // Spur-Autos
    for (let ai = 0; ai < autoSpuren.length; ai++) {
      const a = autoSpuren[ai], k = a.kp, warteVorher = a.warte;
      // Ausweichen planen: nur vor Leon / dem geparkten Lambo, nach ca. 2,5 s Warten, wenn auf der Gegenspur genug Platz ist
      if (a.warte > 2.5 && a.wer && a.wer.art >= 1 && Math.abs(a.ausZiel) < 1e-3) {
        const w = a.wer, nx = a.quer ? 0 : 1, nz = a.quer ? 1 : 0, dx = a.quer ? a.dir : 0, dz = a.quer ? 0 : a.dir;
        const pl = w.x * nx + w.z * nz, eL = vkProj(w, nx, nz), ahw = vkProj(k, nx, nz), ahl = vkProj(k, dx, dz), need = ahw + eL + 0.05;
        let sd = Math.abs(a.lage - pl) < 0.01 ? (a.lage < 4.5 ? 1 : -1) : (a.lage > pl ? 1 : -1);
        for (let v = 0; v < 2; v++, sd = -sd) {
          const ziel = pl + sd * need;
          if (ziel - ahw < STR0 || ziel + ahw > STR1) continue;
          const wu = (w.x - k.x) * dx + (w.z - k.z) * dz, cx = a.quer ? k.x : ziel, cz = a.quer ? ziel : k.z;
          if (!vkFrei(a, cx, cz, dx, dz, nx, nz, -ahl, wu + vkProj(w, dx, dz) + 2 * ahl + 2.2, ahw, 0.03, w)) continue;
          a.ausZiel = ziel - a.lage; a.vorbei = (a.quer ? w.x : w.z) + a.dir * (vkProj(w, dx, dz) + ahl + 0.06); a.ausT = 0; break;
        }
      }
      // zurück in die Spur: an Leon vorbei, Leon ist weg, oder es klemmt zu lange (Gegenverkehr)
      if (Math.abs(a.ausZiel) > 1e-3) {
        a.ausT = (a.ausT || 0) + dt;
        const p = a.quer ? k.x : k.z, dx = a.quer ? a.dir : 0, dz = a.quer ? 0 : a.dir, nx = a.quer ? 0 : 1, nz = a.quer ? 1 : 0;
        const cx = a.quer ? k.x : a.lage, cz = a.quer ? a.lage : k.z, ahl = vkProj(k, dx, dz);
        const vorbei = (p - a.vorbei) * a.dir > 0, leer = vkFrei(a, cx, cz, dx, dz, nx, nz, -ahl, ahl + 1.2, vkProj(k, nx, nz), 0.02, null);
        if (vorbei || leer || (a.k < 0.05 && a.blockiert === 0 && a.ausT > 4)) a.ausZiel = 0;
      }
      const schritt = vkFahren(a, k, dt, a.v, true);
      a.s += schritt;
      // Gier beim seitlichen Fahren (sieht aus wie Lenken), höchstens ca. 17 Grad
      const gz = Math.max(-0.3, Math.min(0.3, 0.8 * Math.atan2(a.latV, Math.max(0.12, schritt / Math.max(dt, 1e-4)))));
      a.gier += ((Math.abs(a.latV) > 1e-3 ? gz : 0) - a.gier) * (1 - Math.exp(-dt * 6));
      // warten (nur vor Leon / dem geparkten Lambo zählt das zum Ausweichen)
      a.warte = a.kZ < 0.15 && a.blockiert >= 1 ? warteVorher + dt : Math.max(0, warteVorher - dt * 0.5);
      // am Ende der Runde von vorn beginnen, aber nur wenn der Startplatz frei ist
      if (a.s >= lang) {
        const p0 = a.dir > 0 ? -1 : N + 1, cx = a.quer ? p0 : a.lage, cz = a.quer ? a.lage : p0, dx = a.quer ? a.dir : 0, dz = a.quer ? 0 : a.dir, nx = a.quer ? 0 : 1, nz = a.quer ? 1 : 0;
        if (vkFrei(a, cx, cz, dx, dz, nx, nz, -a.m[0], a.m[0], a.m[1], 0.06, null)) { a.s -= lang; a.aus = a.ausZiel = 0; a.gier = 0; a.warte = 0; const pp = vkSpurPos(a); k.x = a.quer ? pp : a.lage; k.z = a.quer ? a.lage : pp; }
        else a.s = lang;
      }
    }
    // der vorbeifahrende Lambo (Hüseyins Bote): fährt auf der Mittellinie, wartet vor Leon
    if (lambo) {
      const k = lambo.kp;
      if (lambo.s <= -1 && !vkFrei(lambo, k.x, k.z, lambo.quer ? 1 : 0, lambo.quer ? 0 : 1, lambo.quer ? 0 : 1, lambo.quer ? 1 : 0, -lambo.m[0], lambo.m[0], lambo.m[1], 0.06, null)) { /* Startplatz belegt: kurz warten */ }
      else lambo.s += vkFahren(lambo, k, dt, 1.4, false);
      if (lambo.quer) { lambo.x = lambo.s; lambo.y = 4.5; } else { lambo.x = 4.5; lambo.y = lambo.s; }
      if (lambo.s > N + 1) lambo = null;
    }
    // Ausgabe (wiederverwendete Objekte)
    let n = 0;
    for (; n < autoSpuren.length; n++) {
      const a = autoSpuren[n], o = VK_AUS[n] || (VK_AUS[n] = { x: 0, y: 0, r: 0, farbe: a.farbe, hl: 0, hw: 0 });
      o.x = a.kp.x; o.y = a.kp.z; o.r = Math.atan2(-a.kp.uz, a.kp.ux); o.farbe = a.farbe; o.hl = a.m[0]; o.hw = a.m[1];
    }
    VK_AUS.length = n;
    if (lambo) { VK_L.x = lambo.x; VK_L.y = lambo.y; VK_L.r = Math.atan2(-lambo.kp.uz, lambo.kp.ux); VK_L.hl = lambo.m[0]; VK_L.hw = lambo.m[1]; VK_AUS.push(VK_L); }
    return VK_AUS;
  }
  // ---------- Kapitel 2: zwei Inseln ----------
  // S.felder = LeonCity (wie immer), S.gold = { felder, rad: { stufe }, ... } = Goldstrand-Insel, S.ort = "stadt" | "gold".
  // F() = Felder der Insel, auf der Leon gerade ist. Münzen verdienen beide Inseln immer.
  // Palmen-Insel (dritte Insel, ab Spieler-Stufe 8): S.palme = { felder, angekuendigt, begruesst }, S.ort = "palme".
  const amGold = () => !!(S && S.gold && S.ort === "gold");
  const amPalme = () => !!(S && S.palme && S.ort === "palme");
  const PALME_AB = 8;
  const PALME_MITTE = { stufe: 0 };                                   // Mitte der Palmen-Insel: goldene Palme (nichts zu bauen)
  const F = () => amGold() ? S.gold.felder : amPalme() ? S.palme.felder : S.felder;
  const ZIEL = () => amGold() ? S.gold.rad : amPalme() ? PALME_MITTE : S.turm;   // Mega-Turm, Sonnen-Riesenrad oder Palmen-Brunnen
  const ZIEL_D = () => amGold() ? D.riesenrad : D.turm;
  const radStufe = () => (S && S.gold && S.gold.rad.stufe) || 0;
  const turmFertig = () => !!S && S.turm.stufe >= D.turm.stufen.length;
  const alleFelder = () => { const l = [S.felder]; if (S.gold) l.push(S.gold.felder); if (S.palme) l.push(S.palme.felder); return l; };
  const aufGold = g => g.insel === "gold";
  const aufPalme = g => g.insel === "palme";
  const randPalme = () => S.stufe < 10 ? 1 : 0;                       // Palmen-Insel: ab Stufe 10 wird der Rand zu Bauland
  // ---------- Welt ----------
  const rand = () => S ? (amGold() ? (radStufe() < 2 ? 2 : radStufe() < 4 ? 1 : 0) : amPalme() ? randPalme() : (S.stufe < 3 ? 2 : S.stufe < 5 ? 1 : 0)) : 2;
  const welt = {
    insel: N,
    strasse: (i, j) => i >= 0 && j >= 0 && i < N && j < N && (i === 4 || j === 4) && !(i === TURM[0] && j === TURM[1]),
    gesperrt: (i, j) => { const r = rand(); return i < r || j < r || i >= N - r || j >= N - r; },
    rand,
    get ort() { return amGold() ? "gold" : amPalme() ? "palme" : "stadt"; },
    palmen: [[0, 0], [9, 0], [0, 9], [9, 9], [2, 0], [0, 6], [9, 3], [7, 9]],
    gebaeude: () => {
      const list = Object.entries(F()).map(([k, g]) => {
        const [x, y] = k.split(",").map(Number), def = defs[g.id];
        return { x, y, g, pop: popAt[k], zeichne: () => (lastTops[k] = R.zeichneGebaeude(g, def, x, y, t, fortschritt(g) ?? 1)) };
      });
      const tk = TURM[0] + "," + TURM[1];
      const z = ZIEL(), art = amGold() ? "rad" : amPalme() ? "palme" : undefined;
      list.push({ x: TURM[0], y: TURM[1], turm: true, pop: popAt[tk], zeichne: () => (lastTops[tk] = R.zeichneTurm(z.stufe, TURM[0], TURM[1], t, z.bauEnde ? fortschritt(z) : null, art)) });
      return list;
    }
  };
  const frei = (i, j) => i >= 0 && j >= 0 && i < N && j < N && !welt.strasse(i, j) && !welt.gesperrt(i, j) && !F()[i + "," + j] && !(i === TURM[0] && j === TURM[1]) && !welt.palmen.some(([a, b]) => a === i && b === j);
  function fortschritt(g) { if (!g || !g.bauEnde) return null; const k = 1 - (g.bauEnde - Date.now()) / (g.bauDauer * 1000); return k >= 1 ? null : Math.max(0.05, k); }
  const ertragProMin = g => defs[g.id].ertrag * (1 + 0.6 * ((g.lvl || 1) - 1));
  const lagerMax = g => ertragProMin(g) * defs[g.id].lager;
  // Jedes weitere gleiche Gebäude kostet 20 % mehr (Balancing für mehrere Wochen Spielzeit)
  const kostenFuer = id => { const d = defs[id]; if (!d.kosten) return 0; const n = alleFelder().reduce((s, fe) => s + Object.values(fe).filter(f => f.id === id).length, 0); return Math.round(d.kosten * Math.pow(1.2, n) / 10) * 10; };
  const ausbauKosten = g => Math.round(defs[g.id].kosten * 3 * (g.lvl || 1) / 10) * 10 || 100; // Balancing: Ausbauen lohnt sich, dauert aber
  // Einkommen pro Minute (beide Inseln): Belohnungen wachsen damit mit, damit sie auch in Kapitel 2 etwas wert sind
  const einkommen = () => S ? alleFelder().reduce((s, fe) => s + Object.values(fe).reduce((a, g) => a + (defs[g.id] ? ertragProMin(g) : 0), 0), 0) : 0;
  const rund = n => n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : Math.round(n / 5) * 5;
  // Freie Bauplätze einer Insel (unabhängig davon, wo Leon gerade ist)
  // gold: true/"gold" = Goldstrand, "palme" = Palmen-Insel, sonst LeonCity
  const randFuer = gold => gold === "palme" ? randPalme() : gold ? (radStufe() < 2 ? 2 : radStufe() < 4 ? 1 : 0) : (S.stufe < 3 ? 2 : S.stufe < 5 ? 1 : 0);
  const freiePlaetze = gold => {
    if (gold === "palme" && !S.palme) return 0;
    const fe = gold === "palme" ? S.palme.felder : gold ? S.gold.felder : S.felder, r = randFuer(gold); let n = 0;
    for (let i = r; i < N - r; i++) for (let j = r; j < N - r; j++) if (i !== 4 && j !== 4 && !(i === TURM[0] && j === TURM[1]) && !fe[i + "," + j] && !welt.palmen.some(([a, b]) => a === i && b === j)) n++;
    return n;
  };

  function neuerStand() {
    return { v: 2, muenzen: D.start.muenzen, xp: 0, stufe: 1, felder: { "2,2": { id: "sandhaus", lvl: 1, lager: 20 }, "6,2": { id: "palmenpark", lvl: 1, lager: 0 } }, turm: { stufe: 0 }, mathe: {}, statistik: { richtig: 0, falsch: 0 }, geheim: [], zuletzt: Date.now(), gebaut: 0, tut: 0, auftraege: [], tag: null, serie: 0 };
  }

  // ---------- Figuren sprechen ----------
  let toastTimer;
  // Leon läuft gegen eine Brücke: kurz erklären, warum es dort nicht weitergeht (höchstens alle 45 Sekunden)
  let brueckeZuletzt = 0;
  window.addEventListener("lc-bruecke", () => {
    if (!S || amPalme() || Date.now() - brueckeZuletzt < 45000) return;
    brueckeZuletzt = Date.now();
    sprich("yagmur", "Die Brücke ist nur für Autos – deine Insel wartet auf dich! 🏝️", 5000);
  });
  function sprich(figur, txt, ms = 4500) {
    const el = $("#toast"), f = FIG[figur];
    el.innerHTML = f ? `<span class="t-bild">${f.svg}</span><span><b>${f.name}</b>${txt}</span>` : `<span>${txt}</span>`;
    el.hidden = false; el.classList.remove("rein"); void el.offsetWidth; el.classList.add("rein");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, ms);
  }
  const toast = (txt, ms) => sprich(null, txt, ms);

  // ---------- Vollbild (ohne Browser-Leiste) ----------
  // iPad-Safari ab 16.4 und Android-Chrome können Vollbild; iPhone-Safari nicht (dort hilft nur „Zum Home-Bildschirm“).
  const VB = {
    get app() { try { return !!(navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches)); } catch (e) { return false; } },
    get geht() {
      try {
        const e = document.documentElement, ua = navigator.userAgent || "";
        if (/iPhone|iPod/.test(ua)) return false;
        return !!(e.requestFullscreen || e.webkitRequestFullscreen) && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
      } catch (e) { return false; }
    },
    get aktiv() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
    an() {
      if (!VB.geht || VB.app || VB.aktiv) return;
      try { const e = document.documentElement, f = e.requestFullscreen || e.webkitRequestFullscreen, r = f.call(e, { navigationUI: "hide" }); if (r && r.catch) r.catch(() => { }); } catch (e) { }
    },
    aus() {
      try { const f = document.exitFullscreen || document.webkitExitFullscreen, r = f && f.call(document); if (r && r.catch) r.catch(() => { }); } catch (e) { }
    }
  };
  function homeTipp() {
    const el = $("#home-tipp"); if (!el) return;
    let weg = false; try { weg = localStorage.getItem("lc_homeTippWeg") === "1"; } catch (e) { }
    el.hidden = weg || VB.app || VB.geht;
    $("#home-tipp-zu").onclick = () => { el.hidden = true; try { localStorage.setItem("lc_homeTippWeg", "1"); } catch (e) { } };
  }
  // Tastatur (iOS): Login-Fläche auf den sichtbaren Bereich über der Tastatur begrenzen, damit das Code-Feld sichtbar bleibt
  function startTastatur() {
    const login = $("#login"), inp = $("#code"), vv = window.visualViewport;
    const setze = () => {
      if (login.hidden || !login.classList.contains("tippt") || !vv) { login.style.removeProperty("--vv-h"); login.style.removeProperty("--vv-top"); return; }
      login.style.setProperty("--vv-h", Math.round(vv.height) + "px"); login.style.setProperty("--vv-top", Math.round(vv.offsetTop) + "px");
    };
    inp.addEventListener("focus", () => { login.classList.add("tippt"); setze(); setTimeout(setze, 350); });
    inp.addEventListener("blur", () => { setTimeout(() => { if (document.activeElement !== inp) { login.classList.remove("tippt"); setze(); } }, 120); });
    if (vv) { vv.addEventListener("resize", setze); vv.addEventListener("scroll", setze); }
  }

  // ---------- Startbildschirm ----------
  function zeigeStart(fehler) {
    $("#login").hidden = false;
    try { window.LC_STARTBILD && window.LC_STARTBILD.start(); } catch (e) { $("#login").classList.add("ohne3d"); }
    homeTipp();
    const c = SP.letzterCode();
    $("#weiter-box").hidden = !c; $("#login-form").hidden = !!c;
    if (c) $("#weiter-code").textContent = c.slice(0, 3) + "••••-••••";
    $("#login-fehler").textContent = fehler || "";
    $("#weiter").onclick = () => { A.sfx("tap"); VB.an(); starte(c); };
    $("#anderer").onclick = () => { $("#weiter-box").hidden = true; $("#login-form").hidden = false; };
    const inp = $("#code");
    inp.value = "";
    inp.oninput = () => {
      let v = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      // Spielcode als Datum (TT.MM.JJJJ): nur Ziffern -> Punkte automatisch setzen
      if (/^[0-9]/.test(v)) {
        v = v.slice(0, 8);
        inp.value = v.slice(0, 2) + (v.length > 2 ? "." + v.slice(2, 4) : "") + (v.length > 4 ? "." + v.slice(4) : "");
        return;
      }
      // "L" oder "LC" gerade getippt: so stehen lassen, sonst würde "LC-LC…" entstehen
      if (v.length <= 2 && "LC".startsWith(v)) { inp.value = v; return; }
      if (v.startsWith("LC")) v = v.slice(2);
      v = v.slice(0, 8);
      inp.value = "LC-" + v.slice(0, 4) + (v.length > 4 ? "-" + v.slice(4) : "");
    };
    $("#login-form").onsubmit = async e => {
      e.preventDefault();
      let c2 = inp.value.trim();
      // Datum TT.MM.JJJJ -> interner Code LC-TTMM-JJJJ
      const dm = c2.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
      if (dm) c2 = "LC-" + dm[1] + dm[2] + "-" + dm[3];
      if (!/^LC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c2)) { A.sfx("fehler"); $("#login-fehler").textContent = "Tipp deinen Spielcode genau so ein, wie er hinten auf deinem Ausweis steht."; return; }
      A.sfx("tap"); VB.an(); SP.merkeCode(c2); await starte(c2);
    };
  }

  async function starte(c) {
    try { window.LC_STARTBILD && window.LC_STARTBILD.stop(); } catch (e) { }   // Startbild ganz abbauen (Renderer, Speicher)
    $("#login").classList.remove("tippt");
    code = c; $("#login").hidden = true; $("#laden").hidden = false;
    S = (await SP.laden(c)) || neuerStand();
    S.auftraege = S.auftraege || []; S.tut = S.tut ?? 4; S.geheim = S.geheim || [];
    standPruefen();
    $("#laden").hidden = true; $("#hud").hidden = false; $("#dock").hidden = false; seiten(true);
    const verdient = offlineErtrag();
    hud(); inselKnoepfe(); R.zentriere(N); R.cam.y += 120; flugZiel = { y: R.cam.y - 120 };
    auftraegeAuffuellen();
    if (R.frei) { R.frei.an(true); if (S.leonPos) R.frei.setzePos(S.leonPos[0], S.leonPos[1]); }
    const lauf3d = !!(R.frei && R.ist3d);
    if (turmFertig() && !S.gold.angekuendigt) { setTimeout(kapitel2Feier, 1200); if (S.palme && !S.palme.angekuendigt) setTimeout(palmeFeier, 4000); }
    else if (S.palme && !S.palme.angekuendigt) setTimeout(palmeFeier, 1200);
    else if (S.tut === 0) setTimeout(() => sprich("yagmur", lauf3d && !S.lauf ? "Willkommen, Bürgermeister Leon! Zieh links unten mit dem Daumen – dann läuft Leon los!" : lauf3d ? "Willkommen, Bürgermeister Leon! Lauf zum leuchtenden Feld und bau dort dein erstes Haus!" : "Willkommen, Bürgermeister Leon! Das ist dein Bauland. Tippe auf das grüne Feld und bau dein erstes Haus!", 8000), 900);
    else if (feiertagOffen()) setTimeout(feiertagBlatt, 900);
    else if (S.tag !== heute()) setTimeout(tagesbonus, 900);
    else if (verdient >= 5) setTimeout(() => sprich("yagmur", `Willkommen zurück! Deine Gebäude haben ${fmt(verdient)} Münzen gesammelt. Tipp auf die Münzen!`), 900);
    nachrichtenStart();
    speichern();
  }
  let flugZiel = null;
  // Alte Spielstände: fehlende Felder sauber vorbelegen (nichts geht verloren)
  function standPruefen() {
    if (!S.felder || typeof S.felder !== "object") S.felder = {};
    if (!S.turm || typeof S.turm.stufe !== "number") S.turm = Object.assign({}, S.turm, { stufe: (S.turm && +S.turm.stufe) || 0 });
    if (typeof S.xp !== "number") S.xp = 0;
    if (typeof S.stufe !== "number") S.stufe = 1;
    // Stufe passend zur Erfahrung (z. B. nach neuen Stufen in data.js) – nie zurückstufen
    while (D.stufenXP[S.stufe] !== undefined && S.xp >= D.stufenXP[S.stufe]) S.stufe++;
    if (S.gold && typeof S.gold === "object") {
      S.gold.felder = S.gold.felder && typeof S.gold.felder === "object" ? S.gold.felder : {};
      S.gold.rad = S.gold.rad && typeof S.gold.rad.stufe === "number" ? S.gold.rad : { stufe: 0 };
    } else S.gold = null;
    if (!S.gold && turmFertig()) S.gold = { felder: {}, rad: { stufe: 0 }, angekuendigt: false };
    // Palmen-Insel: nur anlegen, nie alte Felder umdeuten
    if (S.palme && typeof S.palme === "object") { if (!S.palme.felder || typeof S.palme.felder !== "object") S.palme.felder = {}; }
    else S.palme = null;
    if (!S.palme && S.stufe >= PALME_AB) S.palme = { felder: {}, angekuendigt: false };
    if (!((S.ort === "gold" && S.gold) || (S.ort === "palme" && S.palme))) S.ort = "stadt";
    if (typeof S.serie !== "number" || !(S.serie >= 0)) S.serie = 0;
    if (!Array.isArray(S.feiertage)) S.feiertage = [];
    muschelStand();
    if (!Array.isArray(S.sticker)) sticker(true);   // alte Spielstände: schon verdiente Sticker still nachtragen
  }
  // Was die Gebäude verdient haben, während das Spiel zu oder im Hintergrund war
  function offlineErtrag() {
    const weg = Math.max(0, Math.min((Date.now() - (S.zuletzt || Date.now())) / 60000, 24 * 60));
    let verdient = 0;
    alleFelder().forEach(fe => Object.values(fe).forEach(g => { if (!g.bauEnde || g.bauEnde < Date.now()) { const vorher = g.lager || 0; g.lager = Math.min(lagerMax(g), vorher + ertragProMin(g) * weg); verdient += g.lager - vorher; } }));
    S.zuletzt = Date.now();
    return verdient;
  }

  function speichern() { sticker(); S.zuletzt = Date.now(); if (R.frei && R.frei.aktiv) { const p = R.frei.pos(); S.leonPos = [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]; } SP.speichern(code, S); dirty = false; letzteSicherung = t; }

  // ---------- HUD ----------
  function hud() {
    $("#m-wert").textContent = S.muenzen >= 1e6 ? (Math.floor(S.muenzen / 1e5) / 10).toLocaleString("de-DE") + " Mio." : fmt(S.muenzen); // HUD bleibt schmal
    if ($("#b-wert")) $("#b-wert").textContent = fmt(S.bausteine || 0); // Sandmonster-Bausteine
    $("#stufe").textContent = S.stufe;
    const a = D.stufenXP[S.stufe - 1] || 0, b = D.stufenXP[S.stufe] || a + 2000;
    $("#xp-balken").style.width = Math.min(100, (S.xp - a) / (b - a) * 100) + "%";
    const fertig = S.auftraege.filter(x => x.stand >= x.ziel).length;
    $("#badge").textContent = fertig; $("#badge").hidden = !fertig;
    const ib = $("#ic-auftraege-badge"); if (ib) { ib.textContent = fertig; ib.hidden = !fertig; }
    const gp = $("#ic-geschenk-punkt"); if (gp) gp.hidden = S.tag === heute();
  }
  function plusMuenzen(n, x, y) {
    S.muenzen += n; dirty = true;
    if (x !== undefined) {
      const ziel = $("#m-icon").getBoundingClientRect();
      for (let i = 0; i < Math.min(10, 2 + n / 15); i++) fx.push({ typ: "fliegen", x: x + (Math.random() - 0.5) * 20, y, tx: ziel.left + ziel.width / 2, ty: ziel.top + ziel.height / 2, k: -i * 0.05 });
      pops.push({ x, y: y - 10, txt: "+" + fmt(n), l: 1 });
      A.sfx(n >= 100 ? "muenzen_viel" : "muenze");
    }
    hud(); $("#muenzen").classList.remove("puls"); void $("#muenzen").offsetWidth; $("#muenzen").classList.add("puls");
  }
  function plusXP(n) {
    S.xp += n;
    while (D.stufenXP[S.stufe] !== undefined && S.xp >= D.stufenXP[S.stufe]) {
      const randVorher = rand();
      S.stufe++;
      const neu = D.gebaeude.filter(g => g.ab === S.stufe && !aufGold(g) && !g.geheim).map(g => g.icon + " " + g.name + (aufPalme(g) ? " (Palmen-Insel)" : ""));
      // Geschenk vom Bauleiter zu jeder neuen Stufe (gleich gutgeschrieben, damit nichts verloren geht)
      const geschenk = { steine: Math.min(20, 2 * S.stufe), muenzen: Math.max(50, rund(einkommen() * 10)) };
      S.bausteine = (S.bausteine || 0) + geschenk.steine; S.muenzen += geschenk.muenzen;
      konfetti(); A.sfx("levelup");
      stufeWartet++;
      setTimeout(() => stufenFenster(S.stufe, neu, rand() < randVorher, geschenk), 600);
      // Palmen-Insel frei: anlegen und nach dem Stufen-Fenster groß ankündigen
      if (S.stufe >= PALME_AB && !S.palme) { S.palme = { felder: {}, angekuendigt: false }; setTimeout(palmeFeier, 2500); }
    }
    hud(); dirty = true;
  }
  let stufeWartet = 0;   // Stufen-Fenster, die noch kommen (die Palmen-Insel-Feier wartet darauf)
  function stufenFenster(st, neu, land, geschenk) {
    // Während einer Rechenaufgabe warten: sonst schließt das Bauen danach das Stufen-Fenster gleich wieder
    if (!$("#mathe").hidden) { setTimeout(() => stufenFenster(st, neu, land, geschenk), 700); return; }
    stufeWartet = Math.max(0, stufeWartet - 1);
    blatt(`<div class="feier"><div class="feier-stern">⭐</div><h2>Stufe ${st}!</h2>
      ${neu.length ? `<p>Neu freigeschaltet:</p><div class="neu-liste">${neu.map(n => `<span>${n}</span>`).join("")}</div>` : ""}
      ${land ? `<p class="ok">🏝️ Neues Bauland! Deine Insel ist größer geworden.</p>` : ""}
      ${geschenk ? `<p>🎁 Geschenk vom Bauleiter:</p><div class="mon-lohn"><span><i class="mz"></i> +${fmt(geschenk.muenzen)}</span><span>🧱 +${geschenk.steine}</span></div>` : ""}
      <button class="knopf" id="weiter-ok">Super!</button></div>`);
    $("#weiter-ok").onclick = zu;
  }

  // ---------- Effekte ----------
  function burst(x, y, n, farben) { for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = 60 + Math.random() * 160; fx.push({ typ: "punkt", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, l: 1, c: farben[i % farben.length], r: 2.5 + Math.random() * 3 }); } }
  function konfetti() { if (R.feiern) R.feiern(); A.sfx("konfetti"); for (let i = 0; i < 6; i++) setTimeout(() => burst(R.W * (0.15 + 0.7 * Math.random()), R.H * 0.3, 30, ["#ff5d8f", "#ffd166", "#16b5b0", "#7be08a", "#ffffff"]), i * 150); }
  let wackeln = 0;

  // ---------- Blätter ----------
  function blatt(html) { $("#blatt-inhalt").innerHTML = html; $("#blatt").hidden = false; A.sfx("oeffnen"); }
  // ---------- Nachricht an Leon (nachricht.json im Spielordner, wird jede Minute kurz geprüft) ----------
  // Format: { "id": "eindeutig", "von": "Hüseyin", "titel": "…", "text": "…" } – jede neue id wird genau einmal groß gezeigt.
  let nachrichtTimer = null;
  function nachrichtenStart() {
    if (nachrichtTimer) return;
    const pruefen = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("nachricht.json?t=" + Date.now(), { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        if ($("#nachricht")) return;
        // Eine Nachricht oder eine Liste. "ab": erst ab diesem Zeitpunkt zeigen. Älter als 1 Tag: nicht mehr zeigen.
        let gesehen = []; try { const a = localStorage.getItem("lc_nachrichten"); gesehen = a ? JSON.parse(a) : []; const alt = localStorage.getItem("lc_nachricht"); if (alt) gesehen.push(alt); } catch (e) {}
        if (!Array.isArray(gesehen)) gesehen = [];
        const jetzt = Date.now();
        const n = (Array.isArray(j) ? j : [j]).find(m => m && m.id && m.text && !gesehen.includes(String(m.id))
          && !(m.ab && jetzt < Date.parse(m.ab)) && !(Date.parse(m.ab || m.zeit) && jetzt - Date.parse(m.ab || m.zeit) > 86400000));
        if (n) nachrichtZeigen(n);
      } catch (e) { /* offline oder file:// – egal */ }
    };
    setTimeout(pruefen, 4000);
    nachrichtTimer = setInterval(pruefen, 60000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) pruefen(); });
  }
  function nachrichtZeigen(n) {
    const esc = t => String(t).replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
    const el = document.createElement("div"); el.id = "nachricht";
    el.innerHTML = `<div class="nachricht-karte"><div class="nachricht-kopf">💌 Neue Nachricht${n.von ? ` von <b>${esc(n.von)}</b>` : ""}</div>
      ${n.titel ? `<h2>${esc(n.titel)}</h2>` : ""}<p>${esc(n.text).replace(/\n/g, "<br>")}</p><button class="knopf gold gross" id="nachricht-ok">${esc(n.knopf || "Danke! ❤️")}</button></div>`;
    document.body.appendChild(el);
    try { konfetti(); } catch (e) {}
    el.querySelector("#nachricht-ok").onclick = () => { try { let g = []; try { g = JSON.parse(localStorage.getItem("lc_nachrichten") || "[]"); } catch (e) {} if (!Array.isArray(g)) g = []; g.push(String(n.id)); localStorage.setItem("lc_nachrichten", JSON.stringify(g.slice(-30))); localStorage.setItem("lc_nachricht", String(n.id)); } catch (e) {} A.sfx("tap"); el.remove(); };
  }
  function zu() { if (!$("#blatt").hidden) A.sfx("schliessen"); $("#blatt").hidden = true; auswahl = null; }

  function bauMenue(i, j) {
    auswahl = [i, j];
    // Goldstrand-Insel: nur die neuen Gebäude (+ Palmenpark). LeonCity: alles wie bisher.
    // Palmen-Insel: nur ihre Gebäude (+ Palmenpark).
    const liste = amGold() ? D.gebaeude.filter(g => aufGold(g) || g.id === "palmenpark")
      : amPalme() ? D.gebaeude.filter(g => aufPalme(g) || g.id === "palmenpark")
      : D.gebaeude.filter(g => !aufGold(g) && !aufPalme(g)).filter(g => !g.geheim || S.geheim.includes(g.id)).filter(g => !(g.geheim && alleFelder().some(fe => Object.values(fe).some(f => f.id === g.id))));
    blatt(`<h2>${amGold() ? "Was baust du auf der Goldstrand-Insel?" : amPalme() ? "Was baust du auf der Palmen-Insel?" : "Was möchtest du bauen?"}</h2><div class="karten">${liste.map(g => {
      const gesp = aufGold(g) ? (g.abRad || 0) > radStufe() : !g.geheim && S.stufe < g.ab, teuer = S.muenzen < kostenFuer(g.id);
      return `<button class="karte${gesp ? " zu" : teuer ? " teuer" : ""}${g.geheim ? " geheim" : ""}${aufGold(g) || aufPalme(g) ? " goldk" : ""}" data-bau="${g.id}" ${gesp ? "disabled" : ""}>
        <span class="k-icon">${gesp ? "🔒" : g.icon}</span><b>${g.name}</b>
        <span class="k-info">${gesp ? (aufGold(g) ? "ab Riesenrad-Stufe " + g.abRad : "ab Stufe " + g.ab) : g.kosten ? `<i class="mz"></i> ${fmt(kostenFuer(g.id))} · +${g.ertrag}/Min.` : "Geschenk! 🎁"}</span></button>`;
    }).join("")}</div>`);
    document.querySelectorAll("[data-bau]").forEach(b => b.onclick = () => waehleBau(b.dataset.bau));
  }

  function waehleBau(id) {
    const def = defs[id], [i, j] = auswahl, preis = kostenFuer(id);
    if (S.muenzen < preis) { A.sfx("fehler"); sprich("yagmur", `Dir fehlen noch ${fmt(preis - S.muenzen)} Münzen. Sammle Münzen von deinen Gebäuden ein oder erfülle Aufträge!`); return; }
    const bauen = bonus => {
      S.muenzen -= preis; if (bonus) plusMuenzen(bonus, R.W / 2, R.H * 0.5);
      F()[i + "," + j] = { id, lvl: 1, lager: 0, bauEnde: Date.now() + def.bauzeit * 1000, bauDauer: def.bauzeit };
      S.gebaut = (S.gebaut || 0) + 1; plusXP(Math.max(10, Math.round(preis / 5))); ereignis("bauen", 1); if (id === "tennisplatz") ereignis("tennis_bau", 1); hud(); dirty = true; zu();
      const [px, py] = R.iso(i + 0.5, j + 0.5); burst(px, py, 16, ["#ffd166", "#ffffff"]); A.sfx("bauen_start"); wackeln = 0.15;
      if (S.tut === 0) { S.tut = 1; setTimeout(() => sprich("bauleiter", R.frei && R.frei.bereit ? "Der Kran legt los! Wenn du ungeduldig bist: Lauf zur Baustelle und drück auf ⚡ Turbo – mit einer richtigen Antwort geht's sofort." : "Der Kran legt los! Wenn du ungeduldig bist: Tipp die Baustelle an – mit einer richtigen Antwort geht's im Turbo.", 7000), 400); }
    };
    if (def.geheim) { bauen(0); return; }
    if (true) {
      zu(); auswahl = [i, j];
      frage({ titel: `${def.icon} ${def.name} bauen`, unter: `Kosten: ${fmt(preis)} Münzen · Du hast: ${fmt(S.muenzen)}`, kontext: { kosten: preis, hast: S.muenzen, name: def.name, thema: Math.random() < 0.6 ? "plusminus" : undefined }, bonus: Math.max(10, Math.round(preis * 0.15 / 5) * 5) }, bauen);
    } else bauen(0);
  }

  function infoBlatt(k) {
    const g = F()[k], def = defs[g.id];
    const kosten = ausbauKosten(g), max = (g.lvl || 1) >= MAX_LVL;
    const sterne = "★".repeat(g.lvl || 1) + "☆".repeat(MAX_LVL - (g.lvl || 1));
    blatt(`<div class="info-kopf"><span class="k-icon gross">${def.icon}</span><div><h2>${def.name}</h2><p class="leise"><span class="sterne">${sterne}</span> · +${fmt(ertragProMin(g))} Münzen pro Minute</p></div></div>
      <p>${def.text}</p>
      ${msHat(g.id) ? MS().knopfHtml(g.id) : ""}
      ${rsHat(g.id) ? RS().knopfHtml(g.id) : ""}
      ${fbHat(g.id) ? FB().knopfHtml(g.id) : ""}
      ${max ? `<p class="ok">Voll ausgebaut! ⭐</p>` : `<button class="knopf" id="ausbau" ${S.muenzen < kosten ? "disabled" : ""}>Ausbauen auf ${(g.lvl || 1) + 1} Sterne · <i class="mz"></i> ${fmt(kosten)}</button>`}
      ${S.muenzen < kosten && !max ? `<p class="leise">Dir fehlen noch ${fmt(kosten - S.muenzen)} Münzen.</p>` : ""}`);
    if (msHat(g.id)) MS().binde(g.id);
    if (rsHat(g.id)) RS().binde(g.id);
    if (fbHat(g.id)) FB().binde(g.id);
    const b = $("#ausbau");
    if (b) b.onclick = () => {
      const los = bonus => { S.muenzen -= kosten; if (bonus) plusMuenzen(bonus, R.W / 2, R.H * 0.5); g.lvl = (g.lvl || 1) + 1; g.bauEnde = Date.now() + def.bauzeit * 800 * g.lvl; g.bauDauer = def.bauzeit * 0.8 * g.lvl; plusXP(Math.round(kosten / 5)); ereignis("ausbauen", 1); hud(); dirty = true; zu(); A.sfx("bauen_start"); };
      if (true) { zu(); frage({ titel: `${def.icon} ${def.name} ausbauen`, unter: `Kosten: ${fmt(kosten)} · Du hast: ${fmt(S.muenzen)}`, kontext: { kosten, hast: S.muenzen, name: def.name }, bonus: Math.max(10, Math.round(kosten * 0.15 / 5) * 5) }, los); }
      else los(0);
    };
  }

  // Fehlende Bausteine beim Bauleiter kaufen (nur die fehlenden, nur wenn die Münzen danach noch für den Bau reichen)
  const steinPreis = next => Math.max(150, Math.round(next.kosten / 25 / 10) * 10);
  function steineKaufHtml(next, fehlen) {
    if (!fehlen) return "";
    const p = steinPreis(next), ges = p * fehlen, reicht = S.muenzen >= ges + next.kosten;
    return `<button class="knopf hell" id="steine-kauf" ${reicht ? "" : "disabled"}>🧱 ${fehlen} ${fehlen === 1 ? "Baustein" : "Bausteine"} kaufen · <i class="mz"></i> ${fmt(ges)}</button>${reicht ? "" : `<p class="leise">Zum Kaufen brauchst du ${fmt(ges + next.kosten)} Münzen (Bausteine + Bau).</p>`}`;
  }
  function steineKaufKnopf(next, fehlen, neu) {
    const k = $("#steine-kauf"); if (!k) return;
    k.onclick = () => {
      const ges = steinPreis(next) * fehlen; if (S.muenzen < ges + next.kosten) return;
      S.muenzen -= ges; S.bausteine = (S.bausteine || 0) + fehlen; hud(); dirty = true; A.sfx("muenze");
      sprich("bauleiter", `Hier sind deine ${fehlen} Bausteine. Jetzt kann gebaut werden!`, 3500); neu();
    };
  }
  function turmBlatt() {
    if (amGold()) return radBlatt();
    if (amPalme()) return palmeBlatt();
    const st = S.turm.stufe, next = D.turm.stufen[st];
    const steine = (next && next.bausteine) || 0, fehlenSteine = Math.max(0, steine - (S.bausteine || 0)); // Bausteine ab Etage 3
    if (S.turm.bauEnde) { sprich("bauleiter", "Am Mega-Turm wird gerade gebaut. Gleich ist die neue Etage fertig!"); return; }
    blatt(`<div class="info-kopf"><span class="k-icon gross">🗼</span><div><h2>Mega-Turm</h2><p class="leise">Etage ${st} von ${D.turm.stufen.length} · Ziel: höher als jeder Turm der Welt</p></div></div>
      <div class="turm-leiter">${D.turm.stufen.map((s, i) => `<span class="${i < st ? "fertig" : i === st ? "jetzt" : ""}"></span>`).join("")}</div>
      ${next ? `<p>Nächste Etage: <b>${next.titel}</b></p><button class="knopf gold" id="turm-bau" ${S.muenzen < next.kosten || fehlenSteine ? "disabled" : ""}>Etage ${st + 1} bauen · <i class="mz"></i> ${fmt(next.kosten)}${steine ? ` + 🧱 ${steine}` : ""}</button>
      ${S.muenzen < next.kosten ? `<p class="leise">Dir fehlen noch ${fmt(next.kosten - S.muenzen)} Münzen.</p>` : ""}
      ${fehlenSteine ? `<p class="leise">Dir fehlen noch ${fehlenSteine} 🧱 ${fehlenSteine === 1 ? "Baustein" : "Bausteine"}. Die bekommst du, wenn du Sandmonster entzauberst oder Aufträge erfüllst – oder du kaufst sie beim Bauleiter.</p>${steineKaufHtml(next, fehlenSteine)}` : steine ? `<p class="leise">Ab Etage 3 braucht der Turm auch 🧱 Bausteine. Du hast ${fmt(S.bausteine || 0)}.</p>` : ""}` : `<p class="ok">Dein Turm ist höher als jeder Turm der Welt! 🏆</p>${S.gold ? `<button class="knopf gold" id="zur-gold">⛵ Zur Goldstrand-Insel</button>` : ""}`}
      ${S.palme ? `<button class="knopf hell" id="zur-palme">🌴 Zur Palmen-Insel</button>` : ""}`);
    if ($("#zur-gold")) $("#zur-gold").onclick = () => { zu(); reise("gold"); };
    if ($("#zur-palme")) $("#zur-palme").onclick = () => { zu(); reise("palme"); };
    if (next) steineKaufKnopf(next, fehlenSteine, turmBlatt);
    const b = $("#turm-bau");
    if (b) b.onclick = () => {
      zu();
      frage({ titel: `🗼 Etage ${st + 1}: ${next.titel}`, unter: `Der Bauleiter hat eine Frage an dich!`, kontext: {}, bonus: Math.round(next.kosten * 0.2 / 10) * 10 }, bonus => {
        S.muenzen -= next.kosten; S.bausteine = Math.max(0, (S.bausteine || 0) - steine); if (bonus) plusMuenzen(bonus, R.W / 2, R.H * 0.5);
        S.turm.bauEnde = Date.now() + (12 + st * 3) * 1000; S.turm.bauDauer = 12 + st * 3; plusXP(Math.round(next.kosten / 10)); hud(); dirty = true; A.sfx("bauen_start");
      });
    };
  }

  // ---------- Kapitel 2: Sonnen-Riesenrad ----------
  function radBlatt() {
    const z = S.gold.rad, st = z.stufe, alle = D.riesenrad.stufen, next = alle[st];
    const steine = (next && next.bausteine) || 0, fehlenSteine = Math.max(0, steine - (S.bausteine || 0));
    if (z.bauEnde) { sprich("bauleiter", "Am Riesenrad wird gerade gebaut. Gleich ist die nächste Stufe fertig!"); return; }
    const neuGeb = next ? D.gebaeude.filter(g => aufGold(g) && g.abRad === st + 1) : [];
    blatt(`<div class="info-kopf"><span class="k-icon gross">🎡</span><div><h2>Sonnen-Riesenrad</h2><p class="leise">Stufe ${st} von ${alle.length} · Ziel: das größte Riesenrad der Welt</p></div></div>
      <div class="turm-leiter rad">${alle.map((s, i) => `<span class="${i < st ? "fertig" : i === st ? "jetzt" : ""}"></span>`).join("")}</div>
      ${next ? `<p>Nächste Stufe: <b>${next.titel}</b></p>${neuGeb.length ? `<p class="leise">Danach neu: ${neuGeb.map(g => g.icon + " " + g.name).join(", ")}</p>` : ""}
      <button class="knopf gold" id="rad-bau" ${S.muenzen < next.kosten || fehlenSteine ? "disabled" : ""}>Stufe ${st + 1} bauen · <i class="mz"></i> ${fmt(next.kosten)}${steine ? ` + 🧱 ${steine}` : ""}</button>
      ${S.muenzen < next.kosten ? `<p class="leise">Dir fehlen noch ${fmt(next.kosten - S.muenzen)} Münzen.</p>` : ""}
      ${fehlenSteine ? `<p class="leise">Dir fehlen noch ${fehlenSteine} 🧱 ${fehlenSteine === 1 ? "Baustein" : "Bausteine"}. Die bekommst du, wenn du Sandmonster entzauberst oder Aufträge erfüllst – oder du kaufst sie beim Bauleiter.</p>${steineKaufHtml(next, fehlenSteine)}` : `<p class="leise">Du hast ${fmt(S.bausteine || 0)} 🧱 Bausteine.</p>`}` : `<p class="ok">Dein Sonnen-Riesenrad ist das größte der Welt! 🏆</p>`}
      <button class="knopf hell" id="zur-stadt">🏙️ Zurück nach LeonCity</button>${S.palme ? `<button class="knopf hell" id="zur-palme">🌴 Zur Palmen-Insel</button>` : ""}`);
    $("#zur-stadt").onclick = () => { zu(); reise("stadt"); };
    if ($("#zur-palme")) $("#zur-palme").onclick = () => { zu(); reise("palme"); };
    if (next) steineKaufKnopf(next, fehlenSteine, radBlatt);
    const b = $("#rad-bau");
    if (b) b.onclick = () => {
      zu();
      frage({ titel: `🎡 Stufe ${st + 1}: ${next.titel}`, unter: `Der Bauleiter hat eine Frage an dich!`, kontext: {}, bonus: Math.round(next.kosten * 0.2 / 10) * 10 }, bonus => {
        if (S.muenzen < next.kosten || (S.bausteine || 0) < steine || z.bauEnde) return;   // sicher ist sicher
        S.muenzen -= next.kosten; S.bausteine = Math.max(0, (S.bausteine || 0) - steine); if (bonus) plusMuenzen(bonus, R.W / 2, R.H * 0.5);
        z.bauDauer = 20 + st * 4; z.bauEnde = Date.now() + z.bauDauer * 1000; plusXP(Math.round(next.kosten / 10)); hud(); dirty = true; A.sfx("bauen_start");
      });
    };
  }
  function stufenRad() {
    if (!$("#mathe").hidden) { setTimeout(stufenRad, 700); return; }   // erst nach der Rechenaufgabe, sonst schließt sie das Fenster gleich wieder
    if (window.LC_MONSTER && window.LC_MONSTER.jubeln) window.LC_MONSTER.jubeln();   // die Sandfreunde jubeln mit
    const st = S.gold.rad.stufe, s = D.riesenrad.stufen[st - 1], ende = st >= D.riesenrad.stufen.length;
    const neuGeb = D.gebaeude.filter(g => aufGold(g) && g.abRad === st).map(g => g.icon + " " + g.name);
    const land = st === 2 || st === 4;
    blatt(`<div class="feier${ende ? " gross-feier" : ""}"><div class="feier-stern">${ende ? "🏆" : "🎡"}</div><h2>${ende ? "Geschafft!" : `Stufe ${st} fertig!`}</h2><p><b>${s.titel}</b></p>
      ${ende ? `<p>Dein Sonnen-Riesenrad ist das größte Riesenrad der Welt! Mama Yagmur und Hüseyin fahren die erste Runde mit dir.</p>` : `<p>Dein Sonnen-Riesenrad wächst – noch ${D.riesenrad.stufen.length - st} ${D.riesenrad.stufen.length - st === 1 ? "Stufe" : "Stufen"} bis ganz oben!</p>`}
      ${neuGeb.length ? `<p>Neu freigeschaltet:</p><div class="neu-liste">${neuGeb.map(n => `<span>${n}</span>`).join("")}</div>` : ""}
      ${land ? `<p class="ok">🏝️ Neues Bauland! Die Goldstrand-Insel ist größer geworden.</p>` : ""}
      <button class="knopf gold" id="weiter-ok">${ende ? "Juhu!" : "Weiter bauen!"}</button></div>`);
    $("#weiter-ok").onclick = () => {
      zu();
      if (ende) setTimeout(() => sprich("yagmur", "Mein Schatz, ich bin sooo stolz auf dich! Erst der Mega-Turm, jetzt das größte Riesenrad der Welt. Du bist der beste Bürgermeister! 💛", 9000), 400);
      else if (neuGeb.length) setTimeout(() => sprich("bauleiter", "Neue Gebäude für die Goldstrand-Insel! Tipp auf ein freies Feld und schau sie dir an.", 6000), 400);
    };
    if (ende) for (let i = 0; i < 3; i++) setTimeout(konfetti, 700 + i * 900);
  }

  // ---------- Kapitel 2: Ankündigung und Reise ----------
  function kapitel2Feier() {
    if (!S || !turmFertig()) return;
    if (!S.gold) S.gold = { felder: {}, rad: { stufe: 0 } };
    if (!$("#blatt").hidden || !$("#mathe").hidden) { setTimeout(kapitel2Feier, 1500); return; }   // erst, wenn nichts anderes offen ist
    S.gold.angekuendigt = true; dirty = true; inselKnoepfe();
    konfetti(); setTimeout(konfetti, 900); A.sfx("geheim");
    const erste = D.gebaeude.filter(g => aufGold(g) && !g.abRad).map(g => `<span>${g.icon} ${g.name}</span>`).join("");
    blatt(`<div class="feier kapitel2"><span class="t-bild gross">${FIG.yagmur.svg}</span><div class="kap-schild">Kapitel 2</div><h2>Die Goldstrand-Insel!</h2>
      <p><b>Mama Yagmur:</b> „Leon, dein Mega-Turm ist der höchste der Welt! Und von ganz oben haben wir etwas entdeckt: eine Insel aus goldenem Sand, gleich nebenan!“</p>
      <p>Dort baust du Eisdiele, Karussell, Aquarium, Wasserpark, Achterbahn und sogar einen Raketen-Startplatz. Dein neues großes Ziel: das <b>Sonnen-Riesenrad</b> – das größte Riesenrad der Welt!</p>
      <div class="neu-liste">${erste}</div>
      <p class="leise">LeonCity bleibt dir: Deine Gebäude dort verdienen weiter Münzen.</p>
      <button class="knopf gold gross" id="kap2-los">⛵ Ab zur Goldstrand-Insel!</button><button class="knopf hell" id="kap2-spaeter">Später</button></div>`);
    $("#kap2-los").onclick = () => { zu(); reise("gold"); };
    $("#kap2-spaeter").onclick = () => { zu(); sprich("yagmur", "Kein Problem! Tipp einfach auf den Mega-Turm-Knopf 🗼 – von dort fährt das Boot jederzeit zur Goldstrand-Insel.", 7000); };
  }
  // ---------- Palmen-Insel: Ankündigung (wartet, bis kein anderes Fenster mehr offen ist), Insel-Blatt, Boots-Auswahl ----------
  function palmeFeier() {
    if (!S || !S.palme || S.palme.angekuendigt) return;
    const wartet = !$("#blatt").hidden || !$("#mathe").hidden || reiseLaeuft || stufeWartet > 0 || msAn() || !!$("#nachricht")
      || (turmFertig() && S.gold && !S.gold.angekuendigt);
    if (wartet) { setTimeout(palmeFeier, 1500); return; }
    S.palme.angekuendigt = true; dirty = true; inselKnoepfe();
    konfetti(); setTimeout(konfetti, 900); A.sfx("geheim");
    const erste = D.gebaeude.filter(aufPalme).map(g => `<span>${g.icon} ${g.name}</span>`).join("");
    blatt(`<div class="feier kapitel2 palmefeier"><span class="t-bild gross">${FIG.yagmur.svg}</span><div class="kap-schild">Neue Insel</div><h2>Die Palmen-Insel ist da!</h2>
      <p><b>Mama Yagmur:</b> „Leon, du bist schon auf Stufe ${S.stufe}! Schau mal aufs Meer: Dort ist eine neue Insel aufgetaucht – sie sieht von oben aus wie eine riesige Palme!“</p>
      <p>Auf der Krone in der Mitte baust du ganz neue Gebäude. Rundherum liegen Palmwedel mit Stränden, Villen und Booten.</p>
      ${erste ? `<div class="neu-liste">${erste}</div>` : ""}
      <p class="leise">LeonCity bleibt dir: Deine Gebäude dort verdienen weiter Münzen.</p>
      <button class="knopf gold gross" id="palme-los">🌴 Ab zur Palmen-Insel!</button><button class="knopf hell" id="palme-spaeter">Später</button></div>`);
    $("#palme-los").onclick = () => { zu(); reise("palme"); };
    $("#palme-spaeter").onclick = () => { zu(); sprich("yagmur", ist3d() ? "Kein Problem! Tipp einfach auf den Mega-Turm-Knopf 🗼 – von dort fährt das Boot jederzeit zur Palmen-Insel." : "Kein Problem! Tipp einfach unten auf den Boot-Knopf – dann fährst du zur Palmen-Insel.", 7000); };
  }
  function palmeBlatt() {
    const hier = Object.keys(S.palme.felder).length, geb = D.gebaeude.filter(aufPalme);
    blatt(`<div class="info-kopf"><span class="k-icon gross">🌴</span><div><h2>Palmen-Insel</h2><p class="leise">${hier === 1 ? "1 Gebäude" : hier + " Gebäude"} auf der Insel · goldene Palme in der Mitte</p></div></div>
      <p>Tipp auf ein freies Feld und bau etwas Neues! ${geb.length ? "Hier gibt es: " + geb.map(g => g.icon + " " + g.name + (S.stufe < g.ab ? " (ab Stufe " + g.ab + ")" : "")).join(", ") + "." : ""}</p>
      ${randPalme() ? `<p class="leise">Ab Stufe 10 wird der Rand der Insel zu neuem Bauland.</p>` : ""}
      <button class="knopf hell" id="zur-stadt">🏙️ Zurück nach LeonCity</button>${S.gold ? `<button class="knopf hell" id="zur-gold">☀️ Zur Goldstrand-Insel</button>` : ""}`);
    $("#zur-stadt").onclick = () => { zu(); reise("stadt"); };
    if ($("#zur-gold")) $("#zur-gold").onclick = () => { zu(); reise("gold"); };
  }
  // Alle freigeschalteten Inseln (für Boot-Knopf und Auswahl)
  const INSELN = [{ id: "stadt", icon: "🏙️", name: "LeonCity" }, { id: "gold", icon: "☀️", name: "Goldstrand" }, { id: "palme", icon: "🌴", name: "Palmen-Insel" }];
  const inselnFrei = () => INSELN.filter(z => z.id === "stadt" || (z.id === "gold" && S && S.gold) || (z.id === "palme" && S && S.palme));
  const ortJetzt = () => amGold() ? "gold" : amPalme() ? "palme" : "stadt";
  function reiseWahl() {
    const andere = inselnFrei().filter(z => z.id !== ortJetzt());
    if (andere.length <= 1) { if (andere[0]) reise(andere[0].id); return; }
    blatt(`<h2>⛵ Wohin fährt das Boot?</h2><div class="insel-wahl">${inselnFrei().map(z => z.id === ortJetzt()
      ? `<button class="knopf hell gross" disabled>${z.icon} ${z.name}<small>Hier bist du</small></button>`
      : `<button class="knopf gold gross" data-insel="${z.id}">${z.icon} ${z.name}</button>`).join("")}</div>`);
    document.querySelectorAll("[data-insel]").forEach(b => b.onclick = () => { A.sfx("tap"); zu(); reise(b.dataset.insel); });
  }
  // Fahrt zwischen den Inseln: kurze Boots-Überblendung, dann ist die andere Insel da
  let reiseLaeuft = false;
  const REISE_TEXT = { gold: "Ab zur Goldstrand-Insel!", palme: "Ab zur Palmen-Insel!", stadt: "Zurück nach LeonCity!" };
  function reise(ziel) {
    if (!S || !(S.gold || S.palme) || reiseLaeuft) return;
    ziel = ziel === "gold" && S.gold ? "gold" : ziel === "palme" && S.palme ? "palme" : "stadt";
    if (S.ort === ziel) { if (R.flugZu) R.flugZu(TURM[0], TURM[1]); return; }
    reiseLaeuft = true; zu(); $("#mathe").hidden = true; auswahl = null;
    if (R.frei && R.frei.fahrt && R.frei.aussteigen) { try { R.frei.aussteigen(); } catch (e) { } }
    speichern();
    let el = $("#reise");
    if (!el) { el = document.createElement("div"); el.id = "reise"; document.body.appendChild(el); }
    el.innerHTML = `<div class="reise-meer"><span class="reise-boot">⛵</span><b>${REISE_TEXT[ziel]}</b></div>`;
    el.hidden = false; el.classList.remove("an"); void el.offsetWidth; el.classList.add("an");
    A.sfx("oeffnen");
    setTimeout(() => {
      S.ort = ziel; dirty = true;
      Object.keys(popAt).forEach(k => delete popAt[k]); Object.keys(lastTops).forEach(k => delete lastTops[k]);
      R.zentriere(N);
      if (R.frei && R.frei.aktiv && R.frei.setzePos) { try { R.frei.setzePos(4.5, 7.45); } catch (e) { } }   // Leons Startplatz auf der Straße
      hud(); inselKnoepfe(); speichern();
    }, 900);
    setTimeout(() => {
      el.classList.remove("an"); setTimeout(() => { el.hidden = true; reiseLaeuft = false; }, 450);
      if (ziel === "gold" && !S.gold.begruesst) { S.gold.begruesst = true; dirty = true; setTimeout(() => sprich("yagmur", "Willkommen auf der Goldstrand-Insel! Tipp auf ein Feld und bau deine erste Eisdiele. In der Mitte wartet das Sonnen-Riesenrad auf dich! 🎡", 9000), 300); }
      else if (ziel === "palme" && !S.palme.begruesst) { S.palme.begruesst = true; dirty = true; sticker(); setTimeout(() => sprich("yagmur", ist3d() ? "Willkommen auf der Palmen-Insel! 🌴 Tipp oben auf die Karte – dann siehst du die ganze Palme von oben. Bau hier deine ersten neuen Gebäude!" : "Willkommen auf der Palmen-Insel! 🌴 Tipp auf ein freies Feld und bau dein erstes neues Gebäude!", 9000), 300); }
      else if (ziel === "palme") sprich("hueseyin", "Willkommen zurück auf der Palmen-Insel, Chef! 🌴", 3500);
      else sprich(ziel === "gold" ? "hueseyin" : "yagmur", ziel === "gold" ? "Willkommen zurück am Goldstrand, Chef! ☀️" : "Willkommen zurück in LeonCity!", 3500);
    }, 1700);
  }
  // Knöpfe passend zur Insel: Boot-Knopf (sobald Kapitel 2 frei ist) und Ziel-Knopf (Turm oder Riesenrad)
  function inselKnoepfe() {
    const b = $("#dock-reise"), t = $("#dock-turm");
    if (b && !(S && S.palme)) { b.hidden = !(S && S.gold); b.innerHTML = amGold() ? `🏙️<span>LeonCity</span>` : `⛵<span>Goldstrand</span>`; b.setAttribute("aria-label", amGold() ? "Zurück nach LeonCity" : "Zur Goldstrand-Insel"); }
    else if (b) {   // mit Palmen-Insel: bei nur einem anderen Ziel direkt dorthin, sonst Auswahl
      const andere = inselnFrei().filter(z => z.id !== ortJetzt()), z = andere.length === 1 ? andere[0] : null;
      b.hidden = false; b.innerHTML = z ? `${z.id === "stadt" ? "🏙️" : z.id === "palme" ? "🌴" : "⛵"}<span>${z.name}</span>` : `⛵<span>Inseln</span>`;
      b.setAttribute("aria-label", z ? (z.id === "stadt" ? "Zurück nach LeonCity" : "Zur " + (z.id === "palme" ? "Palmen-Insel" : "Goldstrand-Insel")) : "Mit dem Boot zu einer anderen Insel");
    }
    if (t) { t.innerHTML = amGold() ? `🎡<span>Riesenrad</span>` : amPalme() ? `🌴<span>Insel</span>` : `🗼<span>Mega-Turm</span>`; t.setAttribute("aria-label", amGold() ? "Sonnen-Riesenrad" : amPalme() ? "Palmen-Insel" : "Mega-Turm"); }
    document.documentElement.classList.toggle("goldstrand", amGold());
    document.documentElement.classList.toggle("palmeninsel", amPalme());
  }

  // ---------- Aufträge ----------
  const ist3d = () => !!(R.frei && R.frei.bereit);
  const VORLAGEN = [
    { typ: "bauen", von: "yagmur", ziele: [1, 2, 3], text: n => n === 1 ? "Bau ein neues Gebäude." : `Bau ${n} neue Gebäude.`,
      machbar: n => freiePlaetze(false) + (S.gold ? freiePlaetze(true) : 0) + (S.palme ? freiePlaetze("palme") : 0) >= n },
    { typ: "sammeln", von: "hueseyin", ziele: [80, 150, 300, 600], text: n => `Sammle ${fmt(n)} Münzen von deinen Gebäuden ein.`,
      ziel: z => Math.max(z, rund(einkommen() * (z <= 80 ? 3 : z <= 150 ? 5 : z <= 300 ? 8 : 12))) },
    { typ: "rechnen", von: "bauleiter", ziele: [1, 2, 3], text: n => n === 1 ? "Beantworte eine Bauleiter-Frage richtig." : `Beantworte ${n} Bauleiter-Fragen richtig.` },
    { typ: "ausbauen", von: "bauleiter", ziele: [1, 2], text: n => n === 1 ? "Bau ein Gebäude aus." : `Bau ${n} Gebäude aus.`, ab: 2,
      machbar: n => alleFelder().reduce((s, fe) => s + Object.values(fe).filter(g => (g.lvl || 1) < MAX_LVL).length, 0) >= n },
    { typ: "lambo", von: "hueseyin", ziele: [1], text: () => ist3d() ? "Mein Lambo parkt an der Promenade – steig ein und fahr eine Runde!" : "Finde meinen Lambo und tipp ihn an, wenn er vorbeifährt!" },
    { typ: "monster", von: "yagmur", ziele: [1, 2], text: n => n === 1 ? "Entzaubere ein Sandmonster." : `Entzaubere ${n} Sandmonster.`, ab: 2, bausteine: n => 2 + n, machbar: () => S.tut >= 4 },
    { typ: "turbo", von: "bauleiter", ziele: [1], text: () => "Mach einen Turbo-Bau: Tipp eine Baustelle an und löse die Aufgabe.", ab: 2, bausteine: () => 1 },
    { typ: "freund", von: "yagmur", ziele: [1, 2], text: n => n === 1 ? "Besuch einen Sandfreund und tipp ihn an – er freut sich!" : `Besuch ${n} Sandfreunde und tipp sie an.`,
      machbar: n => !!(S.monster && S.monster.freunde && S.monster.freunde.length >= 1) && n <= Math.max(1, S.monster.freunde.length) },
    { typ: "rennen", von: "hueseyin", ziele: [1], text: () => "Lauf zur Zielflagge 🏁 und schaff das Münz-Rennen!", ab: 2, bausteine: () => 2, machbar: () => ist3d() },
    { typ: "sterne", von: "hueseyin", ziele: [3, 5], text: n => `Sammle ${n} Sterne ⭐ beim Laufen durch die Stadt.`, ab: 2, machbar: () => ist3d() },
    { typ: "muschel", von: "yagmur", ziele: [1, 2], text: n => n === 1 ? "Finde eine goldene Muschel 🐚 in der Stadt!" : `Finde ${n} goldene Muscheln 🐚 in der Stadt!`, ab: 2, bausteine: n => n,
      machbar: n => ist3d() && muschelnRest() >= n },
    // Minispiel-Challenges: nur, wenn das Gebäude steht (spiel = Minispiel, das der „Los geht's“-Knopf startet). prio = kommt bevorzugt.
    { typ: "tennis_bau", von: "hueseyin", ziele: [1], prio: true, text: () => "Bau den Tennisplatz 🎾 – dann wartet eine Tennis-Challenge auf dich!", bausteine: () => 1,
      machbar: () => !!defs.tennisplatz && defs.tennisplatz.ab <= S.stufe && !steht("tennisplatz") && freiePlaetze(false) >= 1 },
    { typ: "ms_tennis", von: "hueseyin", ziele: [5, 10, 15], prio: true, spiel: "tennisplatz", text: n => `🎾 Tennis-Challenge: Schaffe ${n} Ballwechsel am Stück!`, bausteine: n => n >= 10 ? 2 : 1, machbar: () => steht("tennisplatz") && msHat("tennisplatz") },
    { typ: "ms_waffel", von: "yagmur", ziele: [2, 3, 5], spiel: "waffelhuette", text: n => `🧇 Back ${n} perfekt goldene Waffeln in der Waffel-Hütte!`, bausteine: () => 1, machbar: () => steht("waffelhuette") && msHat("waffelhuette") },
    { typ: "ms_schwimm", von: "yagmur", ziele: [15, 20, 30], spiel: "jugendstilbad", text: n => `🏊 Sammle ${n} goldene Ringe beim Bahnen-Schwimmen im Jugendstilbad!`, bausteine: () => 1, machbar: () => steht("jugendstilbad") && msHat("jugendstilbad") },
    { typ: "ms_kellner", von: "bauleiter", ziele: [5, 8, 10], spiel: "restaurant_bonamia", text: n => `🍽️ Serviere ${n} Gästen ihr Essen im Restaurant Bonami!`, bausteine: () => 1, machbar: () => steht("restaurant_bonamia") && msHat("restaurant_bonamia") },
    { typ: "ms_popcorn", von: "hueseyin", ziele: [30, 50, 80], spiel: "kino", text: n => `🍿 Fang ${n} Popcorn im Kino Cinemix!`, bausteine: () => 1, machbar: () => steht("kino") && msHat("kino") }
  ];
  // Steht dieses Gebäude schon (oder wird gerade gebaut) – auf einer der Inseln?
  const steht = id => alleFelder().some(fe => Object.values(fe).some(g => g && g.id === id));
  const vorlage = typ => VORLAGEN.find(v => v.typ === typ);
  const machbar = (typ, n) => { const v = vorlage(typ); return !v || !v.machbar || !!v.machbar(n); };
  function auftraegeAuffuellen() {
    // Aufträge, die gerade nicht (mehr) gehen, werden ersetzt – z. B. „Bau ein Gebäude“, wenn die Insel voll ist (gilt auch für alte Spielstände)
    S.auftraege = S.auftraege.filter(a => a && a.ziel && (a.stand >= a.ziel || machbar(a.typ, a.ziel - (a.stand || 0))));
    let schutz = 0;
    while (S.auftraege.length < 3 && schutz++ < 30) {
      const moeglich = VORLAGEN.filter(v => (v.ab || 1) <= S.stufe && !S.auftraege.some(a => a.typ === v.typ) && (!v.machbar || v.machbar(v.ziele[0])));
      const vorne = moeglich.filter(v => v.prio);   // Tennis-Challenge kommt früh und oft
      const v = (vorne.length && Math.random() < 0.7 ? vorne[Math.floor(Math.random() * vorne.length)] : moeglich[Math.floor(Math.random() * moeglich.length)]) || VORLAGEN[2];
      let z = v.ziele[Math.min(v.ziele.length - 1, Math.floor(Math.random() * Math.min(v.ziele.length, 1 + Math.floor(S.stufe / 2))))];
      if (v.machbar && !v.machbar(z)) z = v.ziele[0];
      const zBasis = z; if (v.ziel) z = v.ziel(z);
      const alt = Math.round((40 + zBasis * (v.typ === "sammeln" ? 0.4 : 30)) * (1 + S.stufe * 0.35) / 5) * 5;
      const muenzen = Math.max(alt, rund(einkommen() * (v.typ !== "sammeln" && zBasis > 1 ? 5 : 3)));   // wächst mit dem Einkommen mit
      S.auftraege.push({ typ: v.typ, von: v.von, ziel: z, stand: 0, text: v.text(z), muenzen, xp: 15 + S.stufe * 5, bausteine: v.bausteine ? v.bausteine(z) : v.typ === "rechnen" ? z : 0 });
    }
    hud();
  }
  // rekord = true: zählt den besten Wert einer Runde (z. B. Ballwechsel am Stück) statt aufzuaddieren
  function ereignis(typ, menge, rekord) {
    let neuFertig = false;
    S.auftraege.forEach(a => { if (a.typ === typ && a.stand < a.ziel) { a.stand = Math.min(a.ziel, rekord ? Math.max(a.stand, menge) : a.stand + menge); if (a.stand >= a.ziel) neuFertig = true; } });
    if (neuFertig) { A.sfx("richtig"); $("#dock-auftraege").classList.add("wackel"); setTimeout(() => $("#dock-auftraege").classList.remove("wackel"), 1200); toast("📋 Auftrag erfüllt! Hol dir deine Belohnung ab."); }
    hud(); dirty = true;
  }
  function auftraegeBlatt() {
    blatt(`<h2>Aufträge</h2><div class="auftraege">${S.auftraege.map((a, i) => {
      const f = FIG[a.von], fertig = a.stand >= a.ziel;
      return `<div class="auftrag${fertig ? " fertig" : ""}"><span class="a-bild">${f.svg}</span><div class="a-text"><b>${f.name}</b><p>${a.text}</p>
        <div class="a-balken"><i style="width:${Math.min(100, a.stand / a.ziel * 100)}%"></i></div><span class="leise">${fmt(a.stand)} / ${fmt(a.ziel)} · Belohnung <i class="mz"></i> ${fmt(a.muenzen)}${a.bausteine ? ` + 🧱 ${a.bausteine}` : ""} + ${a.xp} XP</span></div>
        ${fertig ? `<button class="knopf klein gold" data-hol="${i}">Abholen</button>` : (vorlage(a.typ) || {}).spiel && msHat(vorlage(a.typ).spiel) ? `<button class="knopf klein" data-spiel="${vorlage(a.typ).spiel}">Los geht's! ▶</button>` : ""}</div>`;
    }).join("")}</div><p class="leise">Erledigte Aufträge werden sofort durch neue ersetzt.</p>`);
    document.querySelectorAll("#blatt [data-spiel]").forEach(b => b.onclick = () => { zu(); MS().start(b.dataset.spiel); });
    document.querySelectorAll("[data-hol]").forEach(b => b.onclick = () => {
      const a = S.auftraege[+b.dataset.hol], r = b.getBoundingClientRect();
      S.auftraege.splice(+b.dataset.hol, 1); if (a.bausteine) S.bausteine = (S.bausteine || 0) + a.bausteine; plusMuenzen(a.muenzen, r.left + r.width / 2, r.top); plusXP(a.xp); burst(r.left + r.width / 2, r.top, 20, ["#ffd166", "#7be08a", "#fff"]);
      auftraegeAuffuellen(); auftraegeBlatt();
    });
    if (S.tut === 2) { S.tut = 3; setTimeout(() => { zu(); sprich("yagmur", "Und jetzt das Wichtigste: Siehst du die Baustelle in der Mitte? Dort baust du deinen Mega-Turm. Tipp ihn an!", 8000); }, 2500); }
  }

  // ---------- Tagesbonus (Woche für Woche, Tag 7 = echte Überraschung) ----------
  const BONUS_TAG = [0, 50, 80, 120, 160, 220, 300, 500], BONUS_MAL = [0, 2, 3, 4, 5, 6, 8, 12];
  const UEBERRASCHUNG = [
    { wer: "hueseyin", txt: "Hüseyin bringt dir eine Kiste voller Bausteine!", steine: 10, mal: 1 },
    { wer: "yagmur", txt: "Mama Yagmur hat eine Schatzkiste versteckt – doppelte Münzen!", steine: 6, mal: 2 },
    { wer: "bauleiter", txt: "Der Bauleiter schenkt dir seinen goldenen Werkzeugkoffer!", steine: 8, mal: 1.5 }
  ];
  const serieTag = n => ((Math.max(1, n) - 1) % 7) + 1, serieWoche = n => Math.ceil(Math.max(1, n) / 7);
  const serieText = n => n <= 1 ? "Heute startet deine Serie!" : `Schon <b>${n}</b> Tage hintereinander da!`;
  function tageLeiste(serie, abgeholt) {
    const tg = serieTag(serie);
    return `<div class="tage">${[1, 2, 3, 4, 5, 6, 7].map(d => `<span class="${d < tg || (abgeholt && d === tg) ? "alt" : d === tg ? "heute" : ""}">${d === 7 ? "🎁" : '<i class="mz"></i>'}<small>Tag ${d}</small></span>`).join("")}</div>`;
  }
  function tagesbonus() {
    const serie = S.tag === gestern() ? (S.serie || 0) + 1 : 1, tg = serieTag(serie), woche = serieWoche(serie);
    const bonus = Math.max(BONUS_TAG[tg], rund(einkommen() * BONUS_MAL[tg]));
    const ue = tg === 7 ? UEBERRASCHUNG[(woche - 1) % UEBERRASCHUNG.length] : null;
    blatt(`<div class="feier"><span class="t-bild gross">${FIG.yagmur.svg}</span><h2>Tagesbonus!${woche > 1 ? ` <small class="leise">Woche ${woche}</small>` : ""}</h2><p>Schön, dass du da bist! ${serieText(serie)}</p>
      ${tageLeiste(serie, false)}
      <button class="knopf gold" id="bonus-hol">${ue ? "🎁 Überraschung öffnen" : `<i class="mz"></i> ${fmt(bonus)} Münzen abholen`}</button><p class="leise">${tg === 6 ? "Morgen wartet eine große Überraschung auf dich! 🎁" : "Komm morgen wieder – dann gibt es mehr!"}</p></div>`);
    // Erst beim Abholen zählt der Tag – wer das Fenster nur schließt, bekommt den Bonus beim nächsten Start.
    $("#bonus-hol").onclick = e => {
      if (S.tag === heute()) return; S.serie = serie; S.tag = heute(); dirty = true;
      const r = e.target.getBoundingClientRect();
      if (!ue) { plusMuenzen(bonus, r.left + r.width / 2, r.top); zu(); sticker(); return; }
      const m = rund(bonus * ue.mal); plusMuenzen(m, r.left + r.width / 2, r.top); S.bausteine = (S.bausteine || 0) + ue.steine; hud(); konfetti(); sticker();
      blatt(`<div class="feier"><span class="t-bild gross">${(FIG[ue.wer] || FIG.yagmur).svg}</span><h2>🎁 Überraschung!</h2><p>${ue.txt}</p>
        <div class="mon-lohn"><span><i class="mz"></i> ${fmt(m)}</span><span>🧱 ${ue.steine}</span></div>
        <button class="knopf gold" id="bonus-ok">Danke! 😊</button><p class="leise">Morgen beginnt Woche ${woche + 1} – die Serie geht weiter!</p></div>`);
      $("#bonus-ok").onclick = zu;
    };
  }

  // ---------- Besondere Tage ----------
  const FEIERTAGE = {
    "12-24": { icon: "🎄", titel: "Frohe Weihnachten!", wer: "yagmur", txt: "Heute ist Heiligabend! Mama Yagmur und Hüseyin wünschen dir frohe Weihnachten, Leon! Unter dem Baum liegt ein Geschenk für deine Stadt.", steine: 15, mal: 20 },
    "12-31": { icon: "🎆", titel: "Silvester in LeonCity!", wer: "hueseyin", txt: "Heute ist Silvester! Wenn es dunkel wird, gibt es über LeonCity ein großes Feuerwerk. Hier ist schon mal ein Geschenk!", steine: 10, mal: 15, feuerwerk: true },
    "01-01": { icon: "🥳", titel: "Frohes neues Jahr!", wer: "hueseyin", txt: "Frohes neues Jahr, Chef! Ein ganzes Jahr voller Bauprojekte wartet auf dich. Hüseyin und Mama Yagmur haben ein Geschenk für dich.", steine: 10, mal: 15, feuerwerk: true }
  };
  const tagKey = () => heute().slice(5);
  const feiertagOffen = () => !!FEIERTAGE[tagKey()] && S.feiertag !== heute();
  function feuerwerk(n) {
    n = n || 8; A.sfx("konfetti");
    if (R.feuerwerk) R.feuerwerk(n);
    for (let i = 0; i < n; i++) setTimeout(() => burst(R.W * (0.12 + 0.76 * Math.random()), R.H * (0.1 + 0.25 * Math.random()), 36, [["#ff5d8f", "#ffd166"], ["#7ff3ff", "#ffffff"], ["#ffc531", "#ff8a3d"], ["#a77bff", "#7be08a"]][i % 4]), i * 380);
  }
  function feiertagBlatt() {
    const k = tagKey(), fe = FEIERTAGE[k]; if (!fe || S.feiertag === heute()) return;
    const m = Math.max(300, rund(einkommen() * fe.mal));
    blatt(`<div class="feier"><span class="k-icon gross">${fe.icon}</span><h2>${fe.titel}</h2><span class="t-bild gross">${(FIG[fe.wer] || FIG.yagmur).svg}</span><p>${fe.txt}</p>
      <div class="mon-lohn"><span><i class="mz"></i> ${fmt(m)}</span><span>🧱 ${fe.steine}</span></div>
      <button class="knopf gold" id="fest-hol">🎁 Geschenk auspacken</button></div>`);
    $("#fest-hol").onclick = e => {
      if (S.feiertag === heute()) return;
      S.feiertag = heute(); S.feiertage = (S.feiertage || []).concat(S.feiertage && S.feiertage.includes(k) ? [] : [k]);
      const r = e.target.getBoundingClientRect(); plusMuenzen(m, r.left + r.width / 2, r.top); S.bausteine = (S.bausteine || 0) + fe.steine; hud(); dirty = true;
      zu(); konfetti(); if (fe.feuerwerk) setTimeout(() => feuerwerk(10), 600); sticker();
      if (S.tag !== heute()) setTimeout(tagesbonus, 1600);
    };
  }
  // Silvesterabend und Neujahrsnacht: immer wieder ein kleines Feuerwerk
  setInterval(() => {
    if (!S || document.hidden) return;
    const d = new Date(), k = tagKey(), h = d.getHours();
    if ((k === "12-31" && h >= 17) || (k === "01-01" && h < 2)) feuerwerk(5);
  }, 35000);

  // ---------- Sticker-Album ----------
  const STICKER = [
    { id: "haus", icon: "🏠", name: "Erstes Haus", tipp: "Bau dein erstes Gebäude", ok: () => (S.gebaut || 0) >= 1 },
    { id: "baumeister", icon: "🏘️", name: "Baumeister", tipp: "Bau 15 Gebäude", ok: () => (S.gebaut || 0) >= 15 },
    { id: "grossstadt", icon: "🌆", name: "Großstadt", tipp: "Bau 40 Gebäude", ok: () => (S.gebaut || 0) >= 40 },
    { id: "sterne", icon: "⭐", name: "Fünf Sterne", tipp: "Bau ein Gebäude auf 5 Sterne aus", ok: () => alleFelder().some(fe => Object.values(fe).some(g => (g.lvl || 1) >= MAX_LVL)) },
    { id: "turm1", icon: "🗼", name: "Turm-Start", tipp: "Bau die erste Etage am Mega-Turm", ok: () => S.turm.stufe >= 1 },
    { id: "turm2", icon: "🏗️", name: "Halber Turm", tipp: "Bau den Mega-Turm halb hoch", ok: () => S.turm.stufe >= Math.ceil(D.turm.stufen.length / 2) },
    { id: "turm3", icon: "🏆", name: "Höchster Turm", tipp: "Bau den Mega-Turm fertig", ok: () => turmFertig() },
    { id: "insel", icon: "⛵", name: "Goldstrand", tipp: "Entdecke die Goldstrand-Insel", ok: () => !!S.gold },
    { id: "rad1", icon: "🎡", name: "Riesenrad", tipp: "Bau die erste Stufe am Riesenrad", ok: () => !!S.gold && S.gold.rad.stufe >= 1 },
    { id: "rad2", icon: "🌞", name: "Größtes Riesenrad", tipp: "Bau das Riesenrad fertig", ok: () => !!S.gold && S.gold.rad.stufe >= D.riesenrad.stufen.length },
    { id: "palme", icon: "🌴", name: "Palmen-Insel", tipp: "Fahr mit dem Boot zur Palmen-Insel", ok: () => !!(S.palme && S.palme.begruesst) },
    { id: "palme5", icon: "🏝️", name: "Palmen-Baumeister", tipp: "Bau 5 Gebäude auf der Palmen-Insel", ok: () => !!S.palme && Object.keys(S.palme.felder).length >= 5 },
    { id: "rechnen1", icon: "🧮", name: "Schlaukopf", tipp: "Löse 25 Aufgaben richtig", ok: () => ((S.statistik || {}).richtig || 0) >= 25 },
    { id: "rechnen2", icon: "🧠", name: "Wissens-Ass", tipp: "Löse 150 Aufgaben richtig", ok: () => ((S.statistik || {}).richtig || 0) >= 150 },
    { id: "rechnen3", icon: "🚀", name: "Wissens-Rakete", tipp: "Löse 500 Aufgaben richtig", ok: () => ((S.statistik || {}).richtig || 0) >= 500 },
    { id: "stufe5", icon: "📈", name: "Stufe 5", tipp: "Erreiche Stufe 5", ok: () => S.stufe >= 5 },
    { id: "stufe10", icon: "💎", name: "Stufe 10", tipp: "Erreiche Stufe 10", ok: () => S.stufe >= 10 },
    { id: "serie3", icon: "🔥", name: "Drei Tage", tipp: "Komm 3 Tage hintereinander", ok: () => (S.serie || 0) >= 3 },
    { id: "serie7", icon: "📅", name: "Eine Woche", tipp: "Komm 7 Tage hintereinander", ok: () => (S.serie || 0) >= 7 },
    { id: "monster", icon: "🏖️", name: "Entzaubert", tipp: "Entzaubere ein Sandmonster", ok: () => ((S.monster || {}).entzaubert || 0) >= 1 },
    { id: "freunde", icon: "🤝", name: "Fünf Freunde", tipp: "Finde 5 Sandfreunde", ok: () => (((S.monster || {}).freunde) || []).length >= 5 },
    { id: "lambo", icon: "🏎️", name: "Lambo-Fahrer", tipp: "Fahr Hüseyins Lambo (3D)", ok: () => !!S.lamboGefahren },
    { id: "rennen", icon: "🏁", name: "Rennfahrer", tipp: "Schaff ein Münz-Rennen (3D)", ok: () => !!S.rennenBest },
    { id: "muschel1", icon: "🐚", name: "Goldmuschel", tipp: "Finde eine goldene Muschel (3D)", ok: () => ((S.muscheln || {}).gesamt || 0) >= 1 },
    { id: "muschel5", icon: "🦪", name: "Muschel-Jäger", tipp: "Finde an einem Tag alle 5 Muscheln (3D)", ok: () => ((S.muscheln || {}).alleTage || 0) >= 1 },
    { id: "reich", icon: "💰", name: "Münzberg", tipp: "Hab 100.000 Münzen auf einmal", ok: () => S.muenzen >= 100000 },
    { id: "weihnacht", icon: "🎄", name: "Weihnachten", tipp: "Spiel an Heiligabend", ok: () => (S.feiertage || []).includes("12-24") },
    { id: "silvester", icon: "🎆", name: "Silvester", tipp: "Spiel an Silvester", ok: () => (S.feiertage || []).includes("12-31") },
    { id: "neujahr", icon: "🥳", name: "Neujahr", tipp: "Spiel an Neujahr", ok: () => (S.feiertage || []).includes("01-01") },
    ...(window.LC_MINISPIELE ? window.LC_MINISPIELE.sticker(() => S) : []),   // ein Sticker pro Minispiel (3 Sterne)
    ...(window.LC_RESTAURANT ? window.LC_RESTAURANT.sticker(() => S) : []),   // Feinschmecker (5 Restaurant-Besuche)
    ...(window.LC_FUSSBALL ? window.LC_FUSSBALL.sticker(() => S) : [])   // Pokalsieger (Fußball-Turnier gewonnen)
  ];
  // Prüft alle Sticker; neue gibt es mit 🧱 2 Bausteinen. still = beim ersten Mal (alte Spielstände) nur nachtragen.
  function sticker(still) {
    if (!S) return;
    if (!Array.isArray(S.sticker)) S.sticker = [];
    const neu = [];
    STICKER.forEach(st => { if (S.sticker.includes(st.id)) return; let ok = false; try { ok = st.ok(); } catch (e) { } if (ok) { S.sticker.push(st.id); neu.push(st); } });
    if (!neu.length || still) return;
    S.bausteine = (S.bausteine || 0) + 2 * neu.length; hud(); dirty = true; A.sfx("geheim");
    toast(`📒 Neuer Sticker: ${neu.map(st => st.icon + " " + st.name).join(", ")} · 🧱 +${2 * neu.length}`, 4500);
  }
  function albumHtml() {
    const hab = S.sticker || [];
    return `<h3>📒 Sticker-Album <small class="leise">${hab.length} / ${STICKER.length}</small></h3>
      <div class="album">${STICKER.map(st => hab.includes(st.id) ? `<span class="st da"><i>${st.icon}</i><small>${st.name}</small></span>` : `<span class="st"><i>${st.icon}</i><small>${st.tipp}</small></span>`).join("")}</div>`;
  }

  // ---------- Joker: Mama Yagmur und Hüseyin helfen (je 3x pro Tag) ----------
  function jokerRest(wer) {
    if (!S.joker || S.joker.tag !== heute()) S.joker = { tag: heute(), rest: { yagmur: 3, hueseyin: 3 } };
    return S.joker.rest[wer] || 0;
  }

  // ---------- Aufgaben-Karte (Mathe, Deutsch, Sachunterricht, Englisch, Musik und Kunst) ----------
  function fachMarke(a) { const f = a && a.fach && M.faecher && M.faecher[a.fach]; return f ? `<span class="m-fach">${f.icon} ${f.name}</span>` : ""; }
  function frage(o, weiter) {
    $("#toast").hidden = true; clearTimeout(toastTimer);   // keine Sprechblase über der Rechenkarte
    const a = M.neu(S, o.kontext);
    let versuche = 0;
    const el = $("#mathe");
    el.innerHTML = `<div class="m-karte"><div class="m-kopf"><span class="m-avatar">${FIG.bauleiter.svg}</span><div><b>${o.titel}</b><span>${o.unter}</span></div></div>
      <p class="m-frage">${fachMarke(a)}${a.frage}</p><div class="m-opts">${a.anzeige.map((x, i) => `<button data-i="${i}">${x}</button>`).join("")}</div>
      <p class="m-info">${o.bonus ? `Richtig = <b>+${fmt(o.bonus)} Bonus-Münzen</b>` : (o.turbo ? "Mit der Lösung geht's im Turbo!" : "Gut aufpassen – du schaffst das!")}</p>
      <div class="m-joker"><button class="joker" data-joker="yagmur">${FIG.yagmur.svg}<span>Mama fragen<small>2 falsche weg · ${jokerRest("yagmur")}×</small></span></button><button class="joker" data-joker="hueseyin">${FIG.hueseyin.svg}<span>Hüseyin anrufen<small>Tipp · ${jokerRest("hueseyin")}×</small></span></button></div></div>`;
    el.hidden = false; A.sfx("oeffnen");
    let jokerBenutzt = false;
    el.querySelectorAll("[data-joker]").forEach(j => { if (!jokerRest(j.dataset.joker)) j.disabled = true; j.onclick = () => {
      const wer = j.dataset.joker; if (!jokerRest(wer)) return;
      S.joker.rest[wer]--; jokerBenutzt = true; dirty = true; A.sfx("tap"); const sm = j.querySelector("small"); if (sm) sm.textContent = sm.textContent.replace(/\d+×/, S.joker.rest[wer] + "×");
      el.querySelectorAll("[data-joker]").forEach(x => x.disabled = true);
      if (wer === "yagmur") {
        const falsche = a.anzeige.map((_, i) => i).filter(i => i !== a.richtigIndex).sort(() => Math.random() - 0.5).slice(0, 2);
        falsche.forEach(i => { const b = el.querySelector(`[data-i="${i}"]`); b.disabled = true; b.classList.add("weg"); });
        el.querySelector(".m-info").innerHTML = `<b>Mama Yagmur:</b> „Zwei Antworten kannst du streichen. Du schaffst das, mein Schatz!“`;
      } else el.querySelector(".m-info").innerHTML = `<b>Hüseyin:</b> „Pass auf, Chef: ${a.tipp}“`;
    }; });
    el.querySelectorAll("[data-i]").forEach(b => b.onclick = () => {
      const i = +b.dataset.i, richtig = i === a.richtigIndex;
      if (richtig) {
        b.classList.add("richtig"); b.textContent += " ✓"; if (versuche === 0) M.werte(S, a, true); plusXP(5); A.sfx("richtig");
        if (versuche === 0) ereignis("rechnen", 1);
        el.querySelector(".m-info").innerHTML = versuche === 0 ? `<b class="ok">Richtig! ${o.bonus ? `+${fmt(o.bonus)} Bonus-Münzen` : "Turbo an!"}</b>` : `<b class="ok">Jetzt stimmt's! Weiter geht's …</b>`;
        el.querySelectorAll("button").forEach(x => x.disabled = true);
        const r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top, 22, ["#ffd166", "#7be08a", "#ffffff"]);
        setTimeout(() => { el.hidden = true; weiter(versuche === 0 ? (jokerBenutzt ? Math.round(o.bonus / 2) : o.bonus) : 0, true); }, 1100);
      } else {
        versuche++; b.classList.add("falsch"); b.disabled = true; A.sfx("falsch");
        if (versuche === 1) { M.werte(S, a, false); el.querySelector(".m-info").innerHTML = `Fast! Tipp: ${a.tipp}`; }
        else {
          const rb = el.querySelector(`[data-i="${a.richtigIndex}"]`); rb.classList.add("richtig");
          el.querySelector(".m-info").innerHTML = `Die Lösung ist <b>${a.anzeige[a.richtigIndex]}</b>. Beim nächsten Mal klappt's! Weiter geht's …`;
          el.querySelectorAll("button").forEach(x => x.disabled = true);
          setTimeout(() => { el.hidden = true; weiter(0, false); }, 2600);
        }
      }
    });
  }

  // Ersatz, falls crypto.subtle fehlt (z. B. Seite über http statt https): kleine SHA-256 in reinem JS
  function sha256(txt) {
    const K = [], H = [], r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let n = 2, c = 0; c < 64; n++) { let p = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { if (c < 8) H[c] = (Math.pow(n, 1 / 2) * 2 ** 32) | 0; K[c++] = (Math.pow(n, 1 / 3) * 2 ** 32) | 0; } }
    const b = Array.from(unescape(encodeURIComponent(txt)), ch => ch.charCodeAt(0)), l = b.length * 8;
    b.push(0x80); while (b.length % 64 !== 56) b.push(0);
    for (let i = 7; i >= 0; i--) b.push(i > 3 ? 0 : (l >>> (i * 8)) & 255);
    for (let o = 0; o < b.length; o += 64) {
      const w = []; for (let i = 0; i < 16; i++) w[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
      for (let i = 16; i < 64; i++) { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
      let [a, bb, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) { const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0; h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0; }
      [a, bb, c, d, e, f, g, h].forEach((v, i) => H[i] = (H[i] + v) | 0);
    }
    return H.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("");
  }

  // ---------- Rand-Icons: Pokal, Geschenk, Helm ----------
  function seiten(an) { document.querySelectorAll(".seite").forEach(el => el.hidden = !an); }
  function erfolgeBlatt() {
    const st = S.statistik || { richtig: 0, falsch: 0 }, alle = alleFelder().flatMap(fe => Object.values(fe)), anzahl = alle.length, voll = alle.filter(g => (g.lvl || 1) >= MAX_LVL).length;
    blatt(`<h2>🏆 Deine Erfolge</h2>
      <div class="erfolge"><span><b>${anzahl}</b>Gebäude</span><span><b>${voll}</b>mit 5 Sternen</span><span><b>${S.turm.stufe} / ${D.turm.stufen.length}</b>Mega-Turm-Etagen</span>${S.gold ? `<span><b>${radStufe()} / ${D.riesenrad.stufen.length}</b>Riesenrad-Stufen</span>` : ""}${S.palme ? `<span><b>${Object.keys(S.palme.felder).length}</b>🌴 Gebäude auf der Palmen-Insel</span>` : ""}<span><b>${fmt(st.richtig)}</b>Aufgaben richtig</span><span><b>${S.stufe}</b>Stufe</span><span><b>${fmt(S.bausteine || 0)}</b>🧱 Bausteine</span>${S.muscheln && (ist3d() || S.muscheln.gesamt) ? `<span><b>${S.muscheln.gefunden.length} / ${MUSCHELN_PRO_TAG}</b>🐚 Muscheln heute (${fmt(S.muscheln.gesamt || 0)} insgesamt)</span>` : ""}</div>
      ${albumHtml()}
      ${window.LC_MONSTER ? window.LC_MONSTER.menuHtml() : ""}`);
  }
  function tagesInfo() {
    const serie = S.serie || 1, woche = serieWoche(serie), tg = serieTag(serie);
    blatt(`<div class="feier"><span class="t-bild gross">${FIG.yagmur.svg}</span><h2>Tagesbonus abgeholt!${woche > 1 ? ` <small class="leise">Woche ${woche}</small>` : ""}</h2><p>${serie <= 1 ? "Deine Serie hat heute angefangen. Super!" : `Du warst schon <b>${serie}</b> Tage hintereinander da. Super!`}</p>
      ${tageLeiste(serie, true)}
      <p class="leise">${tg === 6 ? "Morgen wartet eine große Überraschung auf dich! 🎁" : "Komm morgen wieder – dann gibt es noch mehr Münzen!"}</p></div>`);
  }
  function helmAktion() {
    // Freies Feld nahe der Mitte suchen, Kamera hinfliegen und Bau-Menü öffnen – sonst zum Mega-Turm
    let best = null, bd = 1e9;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (frei(i, j)) { const d = Math.hypot(i - 5.5, j - 5.5); if (d < bd) { bd = d; best = [i, j]; } }
    if (best) { if (R.flugZu) R.flugZu(best[0], best[1]); A.sfx("tap"); setTimeout(() => bauMenue(best[0], best[1]), R.flugZu ? 450 : 0); return; }
    if (R.flugZu) R.flugZu(TURM[0], TURM[1]);
    turmBlatt();
  }

  // ---------- Menü ----------
  function menue() {
    const st = S.statistik || { richtig: 0, falsch: 0 };
    const themen = { einmaleins: "Einmaleins", plusminus: "Plus & Minus", malgeteilt: "Mal & Geteilt", flaeche: "Fläche & Umfang", uhrzeit: "Uhrzeit", geld: "Geld", brueche: "Brüche" };
    blatt(`<h2>Menü</h2>
      ${VB.geht && !VB.app ? `<h3>📺 Vollbild</h3><button class="knopf klein ${VB.aktiv ? "hell" : "gold"}" id="vollbild">${VB.aktiv ? "Vollbild aus" : "⛶ Vollbild an"}</button><p class="leise">Ohne Browser-Leiste spielen.</p>` : ""}
      <h3>🔐 Geheimcode</h3>
      <form id="geheim-form" class="zeile"><input id="geheim" placeholder="Code eingeben" autocomplete="off" autocapitalize="characters"><button class="knopf klein">Einlösen</button></form>
      <p class="leise" id="geheim-msg">Den Geheimcode findest du unter dem Rubbelfeld der Geheimcode-Karte.</p>
      <h3>🧠 Schlaukopf</h3><p class="leise">${st.richtig} richtig · ${st.falsch} falsch</p>
      <div class="themen">${Object.entries(S.mathe || {}).map(([k, v]) => `<span>${(M.namen && M.namen[k]) || themen[k] || k}: <span class="sterne">${"★".repeat(Math.min(3, v.lvl))}${"☆".repeat(3 - Math.min(3, v.lvl))}</span></span>`).join("") || `<span class="leise">Noch keine Aufgaben gelöst.</span>`}</div>
      ${window.LC_GRAFIK ? `<h3>🎨 Grafik</h3><div class="grafik-wahl"><button class="knopf klein ${window.LC_GRAFIK.aktiv === "3d" ? "gold" : "hell"}" data-grafik="3d" ${window.LC_GRAFIK.moeglich ? "" : "disabled"}>3D</button><button class="knopf klein ${window.LC_GRAFIK.aktiv === "3d" ? "hell" : "gold"}" data-grafik="einfach">einfach</button></div><p class="leise">${window.LC_GRAFIK.moeglich ? "„einfach“ ist schneller auf alten Handys." : "3D geht auf diesem Gerät leider nicht."}</p>` : ""}
      <h3>💾 Spielstand</h3><p class="leise">${SP.online() ? "Wird online gespeichert – auf jedem Handy gleich." : "Wird auf diesem Gerät gespeichert."}</p>
      <button class="knopf hell" id="abmelden">Anderen Spielcode eingeben</button>`);
    $("#geheim-form").onsubmit = async e => {
      e.preventDefault();
      let v = $("#geheim").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (v.length === 12) v = v.slice(0, 4) + "-" + v.slice(4, 8) + "-" + v.slice(8); // auch ohne Bindestriche gültig
      let h = "";
      try { h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))).map(b => b.toString(16).padStart(2, "0")).join(""); } catch (err) { h = sha256(v); }
      if (h === GEHEIM_HASH) {
        if (!S.geheim.includes("palmen_palast")) { S.geheim.push("palmen_palast"); dirty = true; konfetti(); A.sfx("geheim"); zu(); sprich("hueseyin", "WOW! Der Geheimcode stimmt! Der Palmen-Palast gehört dir – tipp auf ein freies Feld und bau ihn gratis!", 8000); }
        else $("#geheim-msg").textContent = "Diesen Code hast du schon eingelöst. 😉";
      } else { A.sfx("fehler"); $("#geheim-msg").textContent = "Hmm, dieser Code stimmt nicht. Schau nochmal genau hin!"; }
    };
    if ($("#vollbild")) $("#vollbild").onclick = () => { if (VB.aktiv) VB.aus(); else VB.an(); setTimeout(() => { const b = $("#vollbild"); if (b) { b.textContent = VB.aktiv ? "Vollbild aus" : "⛶ Vollbild an"; b.className = "knopf klein " + (VB.aktiv ? "hell" : "gold"); } }, 400); };
    document.querySelectorAll("[data-grafik]").forEach(b => b.onclick = () => { const m = b.dataset.grafik; if ((m === "3d") === (window.LC_GRAFIK.aktiv === "3d")) return; speichern(); window.LC_GRAFIK.setze(m); });
    $("#abmelden").onclick = () => { speichern(); SP.vergissCode(); zu(); S = null; inselKnoepfe(); $("#hud").hidden = true; $("#dock").hidden = true; seiten(false); if (R.frei) R.frei.an(false); zeigeStart(); };
  }

  // ---------- Eingabe ----------
  const zeiger = new Map(); let zug = null;
  function eingabe(cv) {
    cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY }); zug = { x: e.clientX, y: e.clientY, cx: R.cam.x, cy: R.cam.y, bewegt: false, dist: null, zoom: R.cam.zoom }; flugZiel = null; if (zeiger.size === 2) { const [a, b] = [...zeiger.values()]; zug.dist = Math.hypot(a.x - b.x, a.y - b.y); } });
    cv.addEventListener("pointermove", e => {
      if (!zeiger.has(e.pointerId) || !zug) return; zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (zeiger.size === 2 && zug.dist) { const [a, b] = [...zeiger.values()]; R.cam.zoom = Math.max(R.zoomMin || 0.5, Math.min(2.5, zug.zoom * Math.hypot(a.x - b.x, a.y - b.y) / zug.dist)); zug.bewegt = true; return; }
      const dx = e.clientX - zug.x, dy = e.clientY - zug.y;
      if (Math.hypot(dx, dy) > 8) zug.bewegt = true;
      if (zug.bewegt && R.ist3d) { R.cam.x = zug.cx + dx; R.cam.y = zug.cy + dy; }
      else if (zug.bewegt) { R.cam.x = Math.max(-R.W, Math.min(R.W, zug.cx + dx)); R.cam.y = Math.max(-R.H * 1.2, Math.min(R.H * 0.6, zug.cy + dy)); }
    });
    const ende = e => { zeiger.delete(e.pointerId); if (zug && !zug.bewegt && zeiger.size === 0 && e.type === "pointerup") tippen(e.clientX, e.clientY); if (zeiger.size === 0) { if (zug && zug.bewegt && R.panEnde) R.panEnde(); zug = null; } };
    cv.addEventListener("pointerup", ende); cv.addEventListener("pointercancel", ende);
    cv.addEventListener("wheel", e => { e.preventDefault(); R.cam.zoom = Math.max(R.zoomMin || 0.5, Math.min(2.5, R.cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); }, { passive: false });
  }

  function tippen(sx, sy) {
    if (!S) return;
    for (const c of coinsAnStellen) if (Math.hypot(sx - c.x, sy - c.y) < 28) { einsammeln(c.k, c.x, c.y); return; }
    if (lambo) { const [lx, ly] = R.iso(lambo.x, lambo.y); if (Math.hypot(sx - lx, sy - ly) < 34) { plusMuenzen(Math.max(25 + S.stufe * 5, rund(einkommen() * 2)), lx, ly); burst(lx, ly, 14, ["#ffd166", "#ffffff", "#16b5b0"]); A.sfx("lambo"); ereignis("lambo", 1); sprich("hueseyin", "Hey Leon! 👋 Gut aufgepasst – hier ist eine Lieferung Münzen für dich!"); lambo = null; return; } }
    if (window.LC_MONSTER && window.LC_MONSTER.tippe(sx, sy)) return;
    const treffer = R.pick ? R.pick(sx, sy) : undefined;
    if (treffer) { A.sfx("tap"); if (treffer.turm) { turmBlatt(); if (S.tut === 3) S.tut = 4; } else if (F()[treffer.x + "," + treffer.y]) feldAntippen(treffer.x, treffer.y); return; }
    const objs = R.pick ? [] : welt.gebaeude().map(o => ({ ...o, base: R.iso(o.x + 0.5, o.y + 0.5) })).sort((a, b) => (b.x + b.y) - (a.x + a.y));
    for (const o of objs) {
      const top = lastTops[o.x + "," + o.y] ?? o.base[1] - R.th() * 2;
      if (Math.abs(sx - o.base[0]) < R.tw() * 0.42 && sy <= o.base[1] + R.th() * 0.5 && sy >= top - 6) { A.sfx("tap");
        if (o.turm) {
          // Der hohe Turm verdeckt Gebäude direkt dahinter: tippt man auf deren Bodenfeld, öffnet sich das Gebäude
          const [fi, fj] = R.feldAn(sx, sy);
          if (S.tut >= 4 && F()[fi + "," + fj] && fi + fj < TURM[0] + TURM[1]) { feldAntippen(fi, fj); return; }
          turmBlatt(); if (S.tut === 3) S.tut = 4;
        } else feldAntippen(o.x, o.y);
        return;
      }
    }
    const [i, j] = R.feldAn(sx, sy);
    if (frei(i, j)) { A.sfx("tap"); bauMenue(i, j); }
    else if (i >= 0 && j >= 0 && i < N && j < N && welt.gesperrt(i, j)) { A.sfx("fehler"); sprich("bauleiter", amGold() ? `Dieses Gebiet ist noch abgesperrt. Ab Riesenrad-Stufe ${radStufe() < 2 ? 2 : 4} wird es zu neuem Bauland!` : amPalme() ? "Dieses Gebiet ist noch abgesperrt. Ab Stufe 10 wird es zu neuem Bauland!" : `Dieses Gebiet ist noch abgesperrt. Ab Stufe ${S.stufe < 3 ? 3 : 5} wird es zu neuem Bauland!`); }
    else if (welt.strasse(i, j)) toast("Auf der Straße kann man nicht bauen. Such dir ein Sandfeld!");
  }

  function feldAntippen(x, y) {
    const k = x + "," + y, g = F()[k];
    if (g.bauEnde && g.bauEnde > Date.now()) {
      const rest = Math.ceil((g.bauEnde - Date.now()) / 1000);
      blatt(`<div class="info-kopf"><span class="k-icon gross">🏗️</span><div><h2>Hier wird gebaut!</h2><p class="leise">${defs[g.id].name} · noch ${rest} Sekunden</p></div></div><p>Hilf den Bauarbeitern: Löse eine Aufgabe und das Gebäude ist sofort fertig.</p><button class="knopf gold" id="turbo">⚡ Turbo-Bau</button>`);
      $("#turbo").onclick = () => { zu(); frage({ titel: "⚡ Turbo-Bau", unter: "Löse die Aufgabe – dann ist es sofort fertig!", kontext: {}, bonus: 0, turbo: true }, () => { g.bauEnde = Date.now() - 1; ereignis("turbo", 1); dirty = true; }); };
      return;
    }
    if ((g.lager || 0) >= 1) { const [px, py] = R.iso(x + 0.5, y + 0.5); einsammeln(k, px, (lastTops[k] ?? py) - 16); return; }
    infoBlatt(k);
  }

  function einsammeln(k, x, y) {
    const g = F()[k], n = g ? Math.floor(g.lager || 0) : 0;
    if (n < 1) return;
    g.lager -= n; plusMuenzen(n, x, y); plusXP(Math.max(1, Math.round(n / 10))); burst(x, y, 12, ["#ffd166", "#fff6c9"]); ereignis("sammeln", n);
    if (S.tut === 1 || (S.tut === 0 && S.gebaut > 0)) { S.tut = 2; setTimeout(() => sprich("yagmur", "Klasse! So verdienst du Münzen. Unten links bei 📋 warten Aufträge von mir und Hüseyin – mit tollen Belohnungen!", 8000), 600); }
  }

  // ---------- Hauptschleife ----------
  function tutorialFeld() {
    if (!S || S.tut !== 0) return null;
    for (const [i, j] of [[3, 6], [3, 5], [5, 6], [6, 6], [2, 5]]) if (frei(i, j)) return [i, j];
    return null;
  }
  // Das 3D-Spiel ist fürs Querformat gebaut: im Hochformat pausiert es hinter dem Dreh-Hinweis
  // Wenn sich das Bild nicht dreht (z. B. Dreh-Sperre oder App ohne Querformat), kann Leon trotzdem hochkant spielen.
  let hochZuletzt = null, hochOk = false;
  try { hochOk = localStorage.getItem("lc_hochOk") === "1"; } catch (e) { }
  function hochErlauben() { hochOk = true; try { localStorage.setItem("lc_hochOk", "1"); } catch (e) { } hochZuletzt = null; hochPruefen(); try { dispatchEvent(new Event("resize")); } catch (e) { } }
  { const b = $("#drehOk"); if (b) b.addEventListener("click", e => { e.stopPropagation(); hochErlauben(); }); }
  function querJetzt() {
    const vv = window.visualViewport, w = vv ? vv.width : innerWidth, h = vv ? vv.height : innerHeight;
    if (w && h) return w >= h;
    try { if (screen.orientation && screen.orientation.type) return screen.orientation.type.indexOf("landscape") === 0; } catch (e) { }
    return innerWidth >= innerHeight;
  }
  function hochPruefen() {
    const hoch = !hochOk && !!S && !!(R.frei && R.frei.bereit) && !querJetzt();
    if (hoch !== hochZuletzt) { hochZuletzt = hoch; $("#dreh").hidden = !hoch; document.documentElement.classList.toggle("hochkant", hoch); }
    return hoch;
  }
  function schleife(now) {
    if (msAn()) { last = now; requestAnimationFrame(schleife); return; }
    if (hochPruefen()) { last = now; requestAnimationFrame(schleife); return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; t += dt;
    if (S) {
      // Tag und Nacht: 4 Minuten Tag, 1,5 Minuten Nacht
      const ph = t % 330, glatt = k => k * k * (3 - 2 * k);
      const nNeu = ph < 230 ? 0 : ph < 245 ? glatt((ph - 230) / 15) : ph < 315 ? 1 : 1 - glatt((ph - 315) / 15);
      if ((nNeu > 0.5) !== (nacht > 0.5)) A.call("tag", nNeu > 0.5);
      nacht = nNeu;
      if (flugZiel) { R.cam.y += (flugZiel.y - R.cam.y) * Math.min(1, dt * 2.5); if (Math.abs(flugZiel.y - R.cam.y) < 1) flugZiel = null; }

      alleFelder().forEach(fe => Object.entries(fe).forEach(([k, g]) => {
        const hier = fe === F();
        if (g.bauEnde) {
          if (g.bauEnde <= Date.now() && !hier) { delete g.bauEnde; delete g.bauDauer; dirty = true; return; }   // andere Insel: still fertig werden
          if (g.bauEnde <= Date.now()) { delete g.bauEnde; delete g.bauDauer; popAt[k] = t; const [x, y] = k.split(",").map(Number); const [px, py] = R.iso(x + 0.5, y + 0.5); burst(px, py - R.th() * 1.5, 26, ["#ffd166", "#ffffff", "#16b5b0"]); pops.push({ x: px, y: py - R.th() * 2.5, txt: defs[g.id].name + " fertig!", l: 1.4 }); A.sfx("bauen_fertig"); dirty = true; }
          return;
        }
        g.lager = Math.min(lagerMax(g), (g.lager || 0) + ertragProMin(g) * dt / 60);
      }));
      if (S.turm.bauEnde && S.turm.bauEnde <= Date.now()) {
        delete S.turm.bauEnde; delete S.turm.bauDauer; S.turm.stufe++; dirty = true; konfetti(); A.sfx("turm"); popAt[TURM[0] + "," + TURM[1]] = t; wackeln = 0.4;
        const [px, py] = R.iso(TURM[0] + 0.5, TURM[1] + 0.5); for (let i = 0; i < 4; i++) setTimeout(() => burst(px + (Math.random() - 0.5) * 120, py - R.th() * (2 + S.turm.stufe), 40, ["#ff5d8f", "#ffd166", "#7ff3ff", "#ffffff"]), i * 250);
        setTimeout(() => stufenTurm(), 900);
      }
      if (S.gold && S.gold.rad.bauEnde && S.gold.rad.bauEnde <= Date.now()) {
        const z = S.gold.rad; delete z.bauEnde; delete z.bauDauer; z.stufe++; dirty = true; konfetti(); A.sfx("turm");
        if (amGold()) { popAt[TURM[0] + "," + TURM[1]] = t; wackeln = 0.3; const [px, py] = R.iso(TURM[0] + 0.5, TURM[1] + 0.5); for (let i = 0; i < 4; i++) setTimeout(() => burst(px + (Math.random() - 0.5) * 140, py - R.th() * 6, 40, ["#ff5d8f", "#ffd166", "#7ff3ff", "#ffffff"]), i * 250); }
        setTimeout(() => stufenRad(), 900);
      }
      naechsterLambo -= dt;
      if (!lambo && naechsterLambo <= 0) { lambo = { s: -1, quer: Math.random() < 0.5 }; naechsterLambo = 40 + Math.random() * 40; A.sfx("lambo"); }
      naechsterTipp -= dt;
      if (naechsterTipp <= 0) { naechsterTipp = 300; const tl = (S.gold && D.tippsGold ? D.tipps.concat(D.tippsGold) : D.tipps).concat(S.palme ? TIPPS_PALME : []); if ($("#blatt").hidden && $("#mathe").hidden && S.tut >= 4) sprich("yagmur", tl[(S.tipp = ((S.tipp || 0) + 1)) % tl.length], 5000); }

      leute.forEach(p => { p.s += p.v * dt; if (p.s > N) p.s = 0; if (p.s < 0) p.s = N; if (p.quer) { p.x = p.s; p.y = p.spur; } else { p.x = p.spur; p.y = p.s; } });
      // Autos fahren ihre Runde, halten Abstand zu Leon und zueinander (siehe verkehrSchritt)
      const autos = verkehrSchritt(dt);

      const ctx = R.ctx;
      ctx.save();
      if (wackeln > 0) { wackeln -= dt; ctx.translate((Math.random() - 0.5) * 6 * wackeln * 4, (Math.random() - 0.5) * 6 * wackeln * 4); }
      R.szene(welt, t, { auswahl, autos, leute: leute.filter(p => !welt.gesperrt(Math.floor(p.x), Math.floor(p.y))), nacht, hinweisFeld: tutorialFeld() });
      if (window.LC_MONSTER) { window.LC_MONSTER.update(dt); if (!R.monster3d) window.LC_MONSTER.zeichne(ctx); }
      coinsAnStellen = [];
      welt.gebaeude().forEach(o => { const g = o.turm ? ZIEL() : F()[o.x + "," + o.y]; const k = fortschritt(g); if (k !== null) R.kran(o.x, o.y, t, k); });
      Object.entries(F()).forEach(([k, g]) => {
        if (g.bauEnde || (g.lager || 0) < 1) return;
        const [x, y] = k.split(",").map(Number), [px, py] = R.iso(x + 0.5, y + 0.5);
        const cy = (lastTops[k] ?? py - R.th() * 2) - 18 + Math.sin(t * 4 + x) * 4;
        const voll = g.lager >= lagerMax(g) * 0.99;
        ctx.fillStyle = "rgba(6,59,58,.25)"; ctx.beginPath(); ctx.ellipse(px, cy + 17, 10, 3, 0, 0, 7); ctx.fill();
        ctx.fillStyle = voll ? "#ff8a5c" : "#ffffff"; ctx.beginPath(); ctx.arc(px, cy, 16, 0, 7); ctx.fill();
        ctx.fillStyle = "#ffc531"; ctx.beginPath(); ctx.arc(px, cy, 12, 0, 7); ctx.fill();
        ctx.fillStyle = "#e0a325"; ctx.font = "700 14px Fredoka, system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("★", px, cy + 1);
        coinsAnStellen.push({ k, x: px, y: cy });
      });
      // Hinweis-Pfeil im Tutorial
      const tf = tutorialFeld();
      let ziel = tf ? R.iso(tf[0] + 0.5, tf[1] + 0.5) : null;
      if (!ziel && S.tut === 1 && coinsAnStellen.length) ziel = [coinsAnStellen[0].x, coinsAnStellen[0].y - 6];
      if (!ziel && S.tut === 3 && !amGold() && !amPalme()) { const [px, py] = R.iso(TURM[0] + 0.5, TURM[1] + 0.5); ziel = [px, (lastTops[TURM[0] + "," + TURM[1]] ?? py) - 4]; }
      if (ziel) { const by = ziel[1] - 34 - Math.abs(Math.sin(t * 5)) * 12; ctx.fillStyle = "#ff5d8f"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ziel[0], by + 22); ctx.lineTo(ziel[0] - 13, by + 6); ctx.lineTo(ziel[0] - 5, by + 6); ctx.lineTo(ziel[0] - 5, by - 10); ctx.lineTo(ziel[0] + 5, by - 10); ctx.lineTo(ziel[0] + 5, by + 6); ctx.lineTo(ziel[0] + 13, by + 6); ctx.closePath(); ctx.stroke(); ctx.fill(); }
      ctx.restore();

      fx = fx.filter(p => {
        if (p.typ === "punkt") { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.l -= dt * 1.3; ctx.globalAlpha = Math.max(0, p.l); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); ctx.globalAlpha = 1; return p.l > 0; }
        p.k += dt * 1.6; if (p.k < 0) return true; const k = Math.min(1, p.k), e = k * k;
        const x = p.x + (p.tx - p.x) * e, y = p.y + (p.ty - p.y) * e - Math.sin(k * Math.PI) * 60;
        ctx.fillStyle = "#ffc531"; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
        return k < 1;
      });
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      pops = pops.filter(p => { p.y -= 35 * dt; p.l -= dt * 0.8; ctx.globalAlpha = Math.max(0, Math.min(1, p.l)); ctx.font = "700 20px Fredoka, system-ui"; ctx.lineWidth = 5; ctx.strokeStyle = "#063b3a"; ctx.strokeText(p.txt, p.x, p.y); ctx.fillStyle = "#ffd166"; ctx.fillText(p.txt, p.x, p.y); ctx.globalAlpha = 1; return p.l > 0; });

      if (dirty && t - letzteSicherung > 3) speichern();
    } else {
      // Startbildschirm: Stadt im Hintergrund dreht sich langsam
      R.ctx.fillStyle = "#ffd04a"; R.ctx.fillRect(0, 0, R.W, R.H);
    }
    requestAnimationFrame(schleife);
  }
  function stufenTurm() {
    if (!$("#mathe").hidden) { setTimeout(stufenTurm, 700); return; }   // erst nach der Rechenaufgabe, sonst schließt sie das Fenster gleich wieder
    if (window.LC_MONSTER && window.LC_MONSTER.jubeln) window.LC_MONSTER.jubeln();   // die Sandfreunde jubeln mit
    const st = S.turm.stufe, s = D.turm.stufen[st - 1], ende = st >= D.turm.stufen.length;
    const zeigeBlatt = () => {
      blatt(`<div class="feier${ende ? " gross-feier" : ""}"><div class="feier-stern">${ende ? "🏆" : "🗼"}</div><h2>${ende ? "Der Mega-Turm ist fertig!" : `Etage ${st} fertig!`}</h2><p><b>${s.titel}</b></p><p>Dein Mega-Turm ist jetzt ${st * 85} Meter hoch!</p>${ende ? `<p>Du bist ein echter Super-Bürgermeister! Und das Beste: Es geht weiter …</p>` : ""}<button class="knopf gold" id="weiter-ok">${ende ? "Was kommt jetzt? ✨" : "Weiter bauen!"}</button></div>`);
      $("#weiter-ok").onclick = () => zu();
      // Kapitel 2 kommt sicher – auch wenn das Fenster anders zugeht (kapitel2Feier wartet, bis nichts mehr offen ist)
      if (ende) setTimeout(kapitel2Feier, 1000);
      if (ende) for (let i = 0; i < 3; i++) setTimeout(konfetti, 400 + i * 800);
    };
    if (window.LC_TURM3D) window.LC_TURM3D.zeige(st, s.titel).then(zeigeBlatt, zeigeBlatt); else zeigeBlatt();
  }

  // ---------- Schnittstelle für Zusatz-Module (z. B. js/monster.js) ----------
  const spielApi = {
    get S() { return S; }, felder: () => (S ? F() : {}), welt, frei, N, TURM, lastTops, fmt, frage, plusMuenzen, plusXP, burst, konfetti, sprich, toast, ereignis, hud, blatt, zu,
    ertragProMin, einkommen, sfx: A.sfx, dirty: () => { dirty = true; }, offen: () => $("#blatt").hidden && $("#mathe").hidden && !msAn()
  };
  if (window.LC_MONSTER) window.LC_MONSTER.init(spielApi);
  if (window.LC_MINISPIELE) window.LC_MINISPIELE.init(spielApi);
  if (window.LC_RESTAURANT) window.LC_RESTAURANT.init(spielApi);
  if (window.LC_FUSSBALL) window.LC_FUSSBALL.init(spielApi);

  // ---------- Freies Laufen (3D): Spiel-Logik für Joystick-Modus ----------
  const TIPPS_PALME = ["Auf der Palmen-Insel stehen eigene Gebäude. Fahr mit dem Boot hin und bau etwas Neues! 🌴", "Von ganz oben sieht die Palmen-Insel aus wie eine riesige Palme – mit zwölf Palmwedeln voller Villen und Strände!"];
  // ---------- Goldene Muscheln (3D): jeden Tag 5 versteckte Muscheln pro Insel ----------
  const MUSCHELN_PRO_TAG = 5;
  function muschelStand() {
    if (!S.muscheln || typeof S.muscheln !== "object" || S.muscheln.tag !== heute()) S.muscheln = { tag: heute(), gefunden: [], gesamt: (S.muscheln && +S.muscheln.gesamt) || 0, alleTage: (S.muscheln && +S.muscheln.alleTage) || 0 };
    if (!Array.isArray(S.muscheln.gefunden)) S.muscheln.gefunden = [];
    return S.muscheln;
  }
  function zufallAus(txt) { let h = 2166136261; for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h += 0x6d2b79f5; let x = h; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
  function muschelPlaetze() {
    const ort = ortJetzt(), rnd = zufallAus(heute() + ort + code), liste = [];
    // 2 an der Strandpromenade, 3 auf der Insel (gern in den Dünen am Rand, hinter Gebäuden oder auf einem Dach)
    for (let k = 0; k < 2; k++) liste.push({ id: ort + "-" + k, art: "promenade", u: (k * 0.5 + 0.1 + rnd() * 0.3) % 1, off: 0.18 + rnd() * 0.15 });
    const kand = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (!welt.strasse(i, j) && !(i === TURM[0] && j === TURM[1]) && !welt.palmen.some(([a, b]) => a === i && b === j)) kand.push([i, j]);
    for (let k = 2; k < MUSCHELN_PRO_TAG && kand.length; k++) { const [i, j] = kand.splice(Math.floor(rnd() * kand.length), 1)[0]; liste.push({ id: ort + "-" + k, art: "feld", i, j }); }
    return liste;
  }
  const muschelnRest = () => { if (!S) return 0; const st = muschelStand(), ort = ortJetzt(); return MUSCHELN_PRO_TAG - st.gefunden.filter(id => String(id).indexOf(ort + "-") === 0).length; };
  function muschelnFuer3d() {
    if (!S || S.tut < 4) return null;
    const st = muschelStand();
    return { key: st.tag + ortJetzt(), liste: muschelPlaetze().filter(m => !st.gefunden.includes(m.id)) };
  }
  function muschelGefunden(id, x, y) {
    if (!S || !id) return;
    const st = muschelStand(); if (st.gefunden.includes(id)) return;
    st.gefunden.push(id); st.gesamt++;
    const ort = String(id).split("-")[0], n = st.gefunden.filter(m => String(m).indexOf(ort + "-") === 0).length;
    plusMuenzen(Math.max(20, rund(einkommen() * 2)), x, y); plusXP(5); A.sfx("geheim"); burst(x, y, 18, ["#ffd86b", "#ff9ec4", "#ffffff"]);
    ereignis("muschel", 1);
    if (n >= MUSCHELN_PRO_TAG) {
      st.alleTage++; S.bausteine = (S.bausteine || 0) + 5; konfetti(); hud();
      setTimeout(() => sprich("hueseyin", "Wahnsinn, Chef! Alle 5 goldenen Muscheln von heute gefunden! 🐚 Dafür gibt's 🧱 5 Bausteine. Morgen verstecke ich neue!", 7000), 300);
    } else toast(`🐚 Goldene Muschel gefunden! ${n} von ${MUSCHELN_PRO_TAG} – heute sind noch ${MUSCHELN_PRO_TAG - n} versteckt.`, 4000);
    sticker(); dirty = true;
  }

  const freiApi = {
    offen: () => !!S && $("#blatt").hidden && $("#mathe").hidden && !msAn() && !document.querySelector("#lcd3:not(.weg), #lc3d:not(.weg)"),
    tippen: (x, y) => tippen(x, y),
    sfx: n => A.sfx(n),
    istGelernt: () => !!(S && S.lauf),
    gelernt: () => { if (!S || S.lauf) return; S.lauf = 1; dirty = true; if (S.tut === 0) sprich("yagmur", "Super, so läufst du! Lauf jetzt zum leuchtenden Feld und bau dort dein erstes Haus.", 8000); },
    sammeln: (art, x, y, kombo, id) => {
      if (!S) return;
      if (art === "muschel") { muschelGefunden(id, x, y); return; }
      const wert = Math.max(1, Math.round(einkommen() / 60));   // eine Lauf-Münze ≈ eine Sekunde Einkommen (mindestens 1)
      if (art === "stern") { plusXP(2); pops.push({ x, y: y - 10, txt: "+2 ⭐", l: 1 }); A.sfx("muenze"); ereignis("sterne", 1); hud(); dirty = true; }
      else plusMuenzen(wert, x, y);
      if (kombo >= 5 && kombo % 5 === 0) { const kb = Math.max(3, wert * 3); plusMuenzen(kb, x, y - 20); pops.push({ x, y: y - 40, txt: "Kombo-Bonus +" + fmt(kb), l: 1.3 }); }
    },
    muscheln: () => muschelnFuer3d(),
    // Münz-Rennen (Ringe in 60 s): Belohnung und Bestzeit
    rennenBest: () => (S && S.rennenBest) || null,
    stufe: () => (S && S.stufe) || 1,
    // eine Fahrt mit Hüseyins Lambo zählt für den Auftrag "lambo"
    fahrt: art => {
      if (!S || art !== "lambo") return;
      ereignis("lambo", 1);
      if (!S.lamboGefahren) { S.lamboGefahren = 1; dirty = true; sprich("hueseyin", "Wow, du fährst meinen Lambo! Pass gut auf ihn auf, Chef! 😎", 5000); }
    },
    rennenEnde: ({ geschafft, zeit, ringe, gesamt }) => {
      if (!S) return null;
      const e = einkommen();
      let lohn = geschafft ? Math.max(15 + S.stufe * 2, rund(e * 2)) : ringe * Math.max(2, rund(e / 20)), neu = false;
      if (geschafft && (!S.rennenBest || zeit < S.rennenBest)) { neu = true; S.rennenBest = zeit; lohn += Math.max(10, rund(e)); }
      if (geschafft) ereignis("rennen", 1);
      if (lohn > 0) plusMuenzen(lohn, innerWidth / 2, innerHeight * 0.4);
      plusXP(geschafft ? 5 : 1); A.sfx(geschafft ? "levelup" : "tap");
      const z = String(zeit).replace(".", ",");
      sprich("hueseyin", geschafft ? `Wow, Chef! ${z} Sekunden${neu ? " – neue Bestzeit!" : "!"} Hier sind ${lohn} Münzen.` : `Knapp! ${ringe} von ${gesamt} Ringen geschafft. ${lohn} Münzen für dich – nochmal?`, 5000);
      hud(); dirty = true;
      return { lohn, best: S.rennenBest, neu };
    },
    ziel: (art, i, j) => {
      if (!S) return null;
      if (art === "monster") return S.tut >= 4 ? { label: "Kämpfen!", icon: "⚔️" } : null;
      if (art === "turm") { if (amPalme()) return { label: "Palmen-Insel", icon: "🌴" };
        if (amGold()) return S.gold.rad.bauEnde ? { label: "Baustelle", icon: "🏗️" } : D.riesenrad.stufen[S.gold.rad.stufe] ? { label: "Riesenrad bauen", icon: "🎡" } : { label: "Riesenrad", icon: "🎡" };
        return S.turm.bauEnde ? { label: "Baustelle", icon: "🏗️" } : D.turm.stufen[S.turm.stufe] ? { label: "Etage bauen", icon: "🗼" } : { label: "Mega-Turm", icon: "🗼" }; }
      if (art === "gebaeude") {
        const g = F()[i + "," + j]; if (!g) return null;
        if (g.bauEnde && g.bauEnde > Date.now()) return { label: "Turbo!", icon: "⚡" };
        if ((g.lager || 0) >= 1) return { label: "Einsammeln", icon: "🪙" };
        if (msHat(g.id)) return { label: "Spielen", icon: "🎮" };
        if (rsHat(g.id)) return { label: "Reingehen", icon: "🍽️" };
        if (fbHat(g.id)) return { label: "Turnier spielen", icon: "⚽" };
        return (g.lvl || 1) >= MAX_LVL ? { label: "Ansehen", icon: "⭐" } : { label: "Ausbauen", icon: "⭐" };
      }
      if (art === "frei") return frei(i, j) ? { label: "Hier bauen", icon: "🏗️" } : null;
      return null;
    },
    aktion: (art, i, j, m) => {
      if (!S) return;
      if (art === "frei") { if (frei(i, j)) { A.sfx("tap"); bauMenue(i, j); } return; }
      if (art === "gebaeude") {
        const g = F()[i + "," + j]; if (!g) return;
        A.sfx("tap");
        if (msHat(g.id) && !(g.bauEnde && g.bauEnde > Date.now()) && (g.lager || 0) < 1) { MS().start(g.id); return; }   // Minispiel direkt im Lauf-Modus
        if (rsHat(g.id) && !(g.bauEnde && g.bauEnde > Date.now()) && (g.lager || 0) < 1) { RS().start(g.id); return; }   // ins Restaurant gehen
        if (fbHat(g.id) && !(g.bauEnde && g.bauEnde > Date.now()) && (g.lager || 0) < 1) { FB().start(g.id); return; }   // Fußball-Turnier im Stadion
        feldAntippen(i, j); return;
      }
      if (art === "turm") { A.sfx("tap"); turmBlatt(); if (S.tut === 3) S.tut = 4; return; }
      if (art === "monster" && window.LC_MONSTER && m) {
        const [px, py] = R.iso(m.x + 0.5, m.y + 0.5);
        if (!window.LC_MONSTER.tippe(px, py - R.th() * 0.68)) toast("Das Sandmonster steckt noch im Sand – gleich taucht es auf!");
      }
    }
  };

  // ---------- Los ----------
  function los() {
    const cv = $("#welt"); R.init(cv); R.groesse(cv);
    if (R.frei) R.frei.setzeApi(freiApi);
    addEventListener("resize", () => R.groesse(cv));
    eingabe(cv);
    $("#blatt-zu").onclick = zu; $("#blatt").addEventListener("click", e => { if (e.target.id === "blatt") zu(); });
    $("#menue").onclick = () => S && menue();
    $("#dock-auftraege").onclick = () => S && auftraegeBlatt();
    $("#dock-turm").onclick = () => { if (!S) return; turmBlatt(); if (S.tut === 3) S.tut = 4; };
    $("#ic-pokal").onclick = () => S && erfolgeBlatt();
    $("#ic-geschenk").onclick = () => S && (S.tag !== heute() ? tagesbonus() : tagesInfo());
    $("#ic-helm").onclick = () => S && helmAktion();
    $("#ic-auftraege").onclick = () => S && auftraegeBlatt();
    if ($("#dock-reise")) $("#dock-reise").onclick = () => { if (!S || !(S.gold || S.palme)) return; A.sfx("tap"); if (S.palme) reiseWahl(); else reise(amGold() ? "stadt" : "gold"); };
    const tonKnopf = () => { const st = window.LC_AUDIO && window.LC_AUDIO.istStumm && window.LC_AUDIO.istStumm(); $("#dock-ton").textContent = st ? "🔇" : "🔊"; musikKnopf(); };
    $("#dock-ton").onclick = () => { if (!window.LC_AUDIO) return; const st = !window.LC_AUDIO.istStumm(); window.LC_AUDIO.stumm(st); if (!st) A.call("musik", true); tonKnopf(); };

    // ---------- Musik-Auswahl (♪-Knopf, Blatt, kleiner Hinweis beim Liedwechsel) ----------
    const LA = () => window.LC_AUDIO && window.LC_AUDIO.musikStatus ? window.LC_AUDIO : null;
    const muStatus = () => { try { return LA() ? LA().musikStatus() : null; } catch (e) { return null; } };
    const muEq = `<i class="mu-eq" aria-hidden="true"><b></b><b></b><b></b><b></b></i>`;
    function musikKnopf() {
      const k = $("#dock-musik"), s = muStatus(); if (!k || !s) return;
      k.classList.toggle("spielt", s.spielt); k.classList.toggle("aus", s.modus === "aus");
      const emo = k.querySelector(".mu-emo"); if (emo) emo.textContent = s.modus === "aus" ? "🔕" : s.song.emoji;
      k.setAttribute("aria-label", "Musik auswählen – " + (s.modus === "aus" ? "Musik ist aus" : "läuft: " + s.song.name));
      k.title = s.modus === "aus" ? "Musik ist aus" : "♪ " + s.song.name;
    }
    function muJetzt(s) {
      if (s.modus === "aus") return `<div class="mu-jetzt aus"><span class="mu-gross">🔕</span><div class="mu-jt"><small>Musik</small><b>ist aus</b><span>Die Geräusche bleiben an.</span></div></div>`;
      if (s.pause) return `<div class="mu-jetzt pause"><span class="mu-gross">😌</span><div class="mu-jt"><small>Kurze Verschnaufpause …</small><b>gleich: ${s.song.emoji} ${s.song.name}</b><span>Danach geht die Musik von allein weiter.</span></div></div>`;
      const zeile = s.stumm ? "Alle Töne sind gerade aus" : !s.bereit ? "Tipp irgendwo hin, dann geht's los" : s.modus === "mix" ? "🔀 Mix: alle Lieder nacheinander" : s.song.info;
      return `<div class="mu-jetzt${s.spielt ? " spielt" : ""}"><span class="mu-gross">${s.song.emoji}</span><div class="mu-jt"><small>${s.spielt ? "♪ Läuft gerade" : "Ausgewählt"}</small><b>${s.song.name}</b><span>${zeile}</span></div>${s.spielt ? muEq : ""}</div>`;
    }
    function musikInhalt() {
      const s = muStatus(); if (!s) return `<h2>♪ Musik</h2><p>Musik geht auf diesem Gerät leider nicht.</p>`;
      const lieder = LA().lieder();
      return `<div id="mu-blatt"><h2>♪ Musik</h2>${muJetzt(s)}
        <div class="mu-liste">${lieder.map(l => { const an = s.modus !== "aus" && l.id === s.song.id;
          return `<button class="mu-lied${an ? " an" : ""}" data-lied="${l.id}"><span class="mu-emoji">${l.emoji}</span><span class="mu-text"><b>${l.name}</b><small>${l.info}</small></span>${an ? `<em class="mu-laeuft">${s.spielt ? muEq : ""}${s.pause ? "gleich" : s.spielt ? "läuft gerade" : "gewählt"}</em>` : ""}</button>`; }).join("")}</div>
        <div class="mu-unten"><div class="mu-modi"><button class="mu-modus${s.modus === "mix" ? " an" : ""}" data-modus="mix">🔀 Mix<small>alle Lieder nacheinander</small></button><button class="mu-modus${s.modus === "aus" ? " an" : ""}" data-modus="aus">🔕 Aus<small>nur Geräusche</small></button></div>
        <label class="mu-laut"><span aria-hidden="true">🔈</span><input type="range" id="mu-vol" min="0" max="100" step="5" value="${Math.round(s.lautstaerke / 0.5 * 100)}" aria-label="Musik-Lautstärke"><span aria-hidden="true">🔊</span></label></div>
        <button class="mu-alles" id="mu-alles">${s.stumm ? "🔊 Alle Töne wieder an" : "🔇 Alle Töne aus (auch Geräusche)"}</button></div>`;
    }
    function musikBinden() {
      document.querySelectorAll("#mu-blatt .mu-lied").forEach(b => b.onclick = () => { musikWahl("song", b.dataset.lied); });
      document.querySelectorAll("#mu-blatt .mu-modus").forEach(b => b.onclick = () => { musikWahl(b.dataset.modus); });
      const v = $("#mu-vol"); if (v) v.oninput = () => { if (LA()) LA().musikLautstaerke(v.value / 100 * 0.5); };
      const a = $("#mu-alles"); if (a) a.onclick = () => { $("#dock-ton").onclick(); musikNeu(); };
    }
    function musikWahl(m, id) {
      if (!LA()) return;
      A.sfx("tap"); A.call("init");
      if (m !== "aus" && LA().istStumm()) { LA().stumm(false); tonKnopf(); }
      LA().musikWahl(m, id); A.call("musik", true);
      musikNeu();
    }
    let muSchluessel = "";
    function musikNeu() {
      musikKnopf();
      const box = $("#mu-blatt"); if (!box || $("#blatt").hidden) return;
      const s = muStatus(), key = JSON.stringify(s); if (key === muSchluessel) return; muSchluessel = key;
      const scroll = $(".blatt-box").scrollTop;
      $("#blatt-inhalt").innerHTML = musikInhalt(); musikBinden(); $(".blatt-box").scrollTop = scroll;
    }
    function musikBlatt() { blatt(musikInhalt()); muSchluessel = JSON.stringify(muStatus()); musikBinden(); }
    let muToastTimer;
    function musikToast(txt) {
      let el = $("#mu-toast");
      if (!el) { el = document.createElement("div"); el.id = "mu-toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
      el.textContent = txt; el.hidden = false; el.classList.remove("rein"); void el.offsetWidth; el.classList.add("rein");
      clearTimeout(muToastTimer); muToastTimer = setTimeout(() => { el.hidden = true; }, 3200);
    }
    addEventListener("lc-musik", e => {
      const d = e.detail || {};
      if (d.art === "song" && d.grund === "mix" && d.song && S) musikToast(`♪ Jetzt: ${d.song.emoji} ${d.song.name}`);
      musikNeu();
    });
    setInterval(musikNeu, 1200);
    if ($("#dock-musik")) $("#dock-musik").onclick = () => { if (!S) return; A.call("init"); musikBlatt(); };
    tonKnopf();
    let audioAn = false;
    document.addEventListener("pointerdown", () => { if (audioAn) return; audioAn = true; A.call("init"); if (!(window.LC_AUDIO && window.LC_AUDIO.istStumm && window.LC_AUDIO.istStumm())) A.call("musik", true); }, { capture: true });
    // Querformat festhalten (geht nur auf manchen Geräten, iOS kann es nicht – Fehler werden ignoriert)
    document.addEventListener("pointerdown", () => { try { if (R.frei && R.frei.bereit && screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(() => {}); } catch (e) { } }, { once: true });
    document.addEventListener("visibilitychange", () => { if (!S) return; if (document.hidden) speichern(); else { offlineErtrag(); dirty = true; } });
    if (FIG.leon) { $("#avatar").innerHTML = FIG.leon.svg; $("#start-leon").innerHTML = FIG.leon.svg; }
    startTastatur();
    zeigeStart();
    requestAnimationFrame(schleife);
    window.LC_DEBUG = { get S() { return S; }, plusMuenzen: n => plusMuenzen(n), zeit: x => { t = x; }, get autos() { return autoSpuren; }, get lambo() { return lambo; }, neuerLambo: quer => { lambo = { s: -1, quer: !!quer }; naechsterLambo = 999; return lambo; }, keinLambo: () => { lambo = null; naechsterLambo = 999; },
    autoDazu: (i, s) => { if (!autoSpuren || autoSpuren.length >= 8) return null; const a = Object.assign({}, autoSpuren[i], { s, k: 1, aus: 0, ausZiel: 0, warte: 0, gier: 0, latV: 0, hupe: 0 }); autoSpuren.push(a); return autoSpuren.length - 1; },
    autosZurueck: () => { if (autoSpuren) autoSpuren.length = AUTO_SPUREN.length; }, reise: z => reise(z), kapitel2: () => kapitel2Feier(), palme: () => palmeFeier(), reiseWahl: () => reiseWahl() };
  }
  document.fonts && document.fonts.ready ? document.fonts.ready.then(los) : los();
})();
