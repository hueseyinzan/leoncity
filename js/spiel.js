/* LeonCity – Spiellogik Schritt 1: Stadt bauen, Münzen verdienen, Rechenaufgaben beim Bauen. */
(function () {
  const D = window.LC_DATA, M = window.LC_MATHE, SP = window.LC_SPEICHER, R = window.LC_RENDER;
  const $ = s => document.querySelector(s);
  const fmt = n => Math.floor(n).toLocaleString("de-DE");
  const defs = Object.fromEntries(D.gebaeude.map(g => [g.id, g]));
  const GEHEIM_HASH = "9806d112c6628c2c96c488430b804eb54ff0439b3530ab24bb26b144c7d5446d";
  const MAX_LVL = 5;

  let code = null, S = null, dirty = false, t = 0, last = 0;
  const lastTops = {};
  let auswahl = null, fx = [], pops = [], coinsAnStellen = [], lambo = null, naechsterLambo = 20, naechsterTipp = 25;

  // ---------- Welt ----------
  const N = D.start.insel;
  const welt = {
    insel: N,
    strasse: (i, j) => i >= 0 && j >= 0 && i < N && j < N && (i === 4 || j === 4) && !(i === D.turm.feld[0] && j === D.turm.feld[1]),
    palmen: [[0, 0], [9, 0], [0, 9], [9, 9], [2, 0], [0, 6], [9, 3], [7, 9]],
    gebaeude: () => {
      const list = Object.entries(S.felder).map(([k, g]) => {
        const [x, y] = k.split(",").map(Number), def = defs[g.id];
        return { x, y, g, zeichne: () => (lastTops[k] = R.zeichneGebaeude(g, def, x, y, t, fortschritt(g) ?? 1)) };
      });
      const [tx, ty] = D.turm.feld;
      list.push({ x: tx, y: ty, turm: true, zeichne: () => (lastTops[tx + "," + ty] = R.zeichneTurm(S.turm.stufe, tx, ty, t, S.turm.bauEnde ? fortschritt(S.turm) : null)) });
      return list;
    }
  };
  const frei = (i, j) => i >= 0 && j >= 0 && i < N && j < N && !welt.strasse(i, j) && !S.felder[i + "," + j] && !(i === D.turm.feld[0] && j === D.turm.feld[1]) && !welt.palmen.some(([a, b]) => a === i && b === j);
  function fortschritt(g) { if (!g.bauEnde) return null; const k = 1 - (g.bauEnde - Date.now()) / (g.bauDauer * 1000); return k >= 1 ? null : Math.max(0.05, k); }
  const ertragProMin = g => defs[g.id].ertrag * (1 + 0.6 * ((g.lvl || 1) - 1));
  const lagerMax = g => ertragProMin(g) * defs[g.id].lager;
  const ausbauKosten = g => Math.round(defs[g.id].kosten * 1.5 * (g.lvl || 1) / 10) * 10 || 100;

  function neuerStand() {
    return { v: 1, muenzen: D.start.muenzen, xp: 0, stufe: 1, felder: { "2,2": { id: "sandhaus", lvl: 1, lager: 20 }, "6,2": { id: "palmenpark", lvl: 1, lager: 0 } }, turm: { stufe: 0 }, mathe: {}, statistik: { richtig: 0, falsch: 0 }, geheim: [], zuletzt: Date.now(), gebaut: 0 };
  }

  // ---------- Start / Login ----------
  function zeigeLogin(fehler) {
    $("#login").hidden = false;
    $("#login-fehler").textContent = fehler || "";
    const inp = $("#code");
    inp.value = "";
    inp.oninput = () => {
      let v = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (v.startsWith("LC")) v = v.slice(2);
      v = v.slice(0, 8);
      inp.value = "LC-" + v.slice(0, 4) + (v.length > 4 ? "-" + v.slice(4) : "");
    };
    $("#login-form").onsubmit = async e => {
      e.preventDefault();
      const c = inp.value.trim();
      if (!/^LC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)) { $("#login-fehler").textContent = "Der Code sieht so aus: LC-XXXX-XXXX. Er steht hinten auf deinem Ausweis."; return; }
      SP.merkeCode(c); await starte(c);
    };
  }

  async function starte(c) {
    code = c; $("#login").hidden = true; $("#laden").hidden = false;
    S = (await SP.laden(c)) || neuerStand();
    $("#laden").hidden = true;
    // Ertrag während der Abwesenheit
    const weg = Math.min((Date.now() - (S.zuletzt || Date.now())) / 60000, 24 * 60);
    let verdient = 0;
    Object.values(S.felder).forEach(g => { if (!g.bauEnde || g.bauEnde < Date.now()) { const vorher = g.lager || 0; g.lager = Math.min(lagerMax(g), vorher + ertragProMin(g) * weg); verdient += g.lager - vorher; } });
    S.zuletzt = Date.now();
    hud(); R.zentriere(N);
    if (S.gebaut === 0) toast("👩 Mama Yagmur: Willkommen, Bürgermeister Leon! Tippe auf ein freies Sandfeld, um dein erstes Gebäude zu bauen.", 7000);
    else if (verdient >= 5) toast(`Willkommen zurück! Deine Gebäude haben ${fmt(verdient)} Münzen gesammelt. Tipp auf die Münzen!`, 5000);
    speichern();
  }

  function speichern() { S.zuletzt = Date.now(); SP.speichern(code, S); dirty = false; }

  // ---------- HUD ----------
  function hud() {
    $("#m-wert").textContent = fmt(S.muenzen);
    $("#stufe").textContent = S.stufe;
    const a = D.stufenXP[S.stufe - 1] || 0, b = D.stufenXP[S.stufe] || a + 2000;
    $("#xp-balken").style.width = Math.min(100, (S.xp - a) / (b - a) * 100) + "%";
  }
  function plusMuenzen(n, x, y) {
    S.muenzen += n; dirty = true;
    if (x !== undefined) {
      const ziel = $("#m-icon").getBoundingClientRect();
      for (let i = 0; i < Math.min(8, 2 + n / 20); i++) fx.push({ typ: "fliegen", x, y, tx: ziel.left + ziel.width / 2, ty: ziel.top + ziel.height / 2, k: -i * 0.06 });
      pops.push({ x, y: y - 10, txt: "+" + fmt(n), l: 1 });
    }
    hud(); $("#muenzen").classList.remove("puls"); void $("#muenzen").offsetWidth; $("#muenzen").classList.add("puls");
  }
  function plusXP(n) {
    S.xp += n;
    while (D.stufenXP[S.stufe] !== undefined && S.xp >= D.stufenXP[S.stufe]) {
      S.stufe++;
      const neu = D.gebaeude.filter(g => g.ab === S.stufe).map(g => g.icon + " " + g.name);
      konfetti();
      toast(`⭐ Stufe ${S.stufe}!` + (neu.length ? ` Neu freigeschaltet: ${neu.join(", ")}` : ""), 6000);
    }
    hud(); dirty = true;
  }

  // ---------- Effekte ----------
  function burst(x, y, n, farben) { for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = 60 + Math.random() * 160; fx.push({ typ: "punkt", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, l: 1, c: farben[i % farben.length] }); } }
  function konfetti() { for (let i = 0; i < 6; i++) setTimeout(() => burst(R.W * (0.15 + 0.7 * Math.random()), R.H * 0.3, 30, ["#ff5d8f", "#ffd166", "#16b5b0", "#7be08a", "#ffffff"]), i * 150); }
  let toastTimer;
  function toast(txt, ms = 3500) { const el = $("#toast"); el.textContent = txt; el.hidden = false; el.classList.remove("rein"); void el.offsetWidth; el.classList.add("rein"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, ms); }

  // ---------- Blätter (Bottom Sheets) ----------
  function blatt(html) { $("#blatt-inhalt").innerHTML = html; $("#blatt").hidden = false; }
  function zu() { $("#blatt").hidden = true; auswahl = null; }

  function bauMenue(i, j) {
    auswahl = [i, j];
    const liste = D.gebaeude.filter(g => !g.geheim || S.geheim.includes(g.id)).filter(g => !(g.geheim && Object.values(S.felder).some(f => f.id === g.id)));
    blatt(`<h2>Was möchtest du bauen?</h2><div class="karten">${liste.map(g => {
      const zu = S.stufe < g.ab, teuer = S.muenzen < g.kosten;
      return `<button class="karte${zu ? " zu" : teuer ? " teuer" : ""}" data-bau="${g.id}" ${zu ? "disabled" : ""}>
        <span class="k-icon">${zu ? "🔒" : g.icon}</span><b>${g.name}</b>
        <span class="k-info">${zu ? "ab Stufe " + g.ab : `🪙 ${fmt(g.kosten)} · +${g.ertrag}/Min.`}</span></button>`;
    }).join("")}</div>`);
    document.querySelectorAll("[data-bau]").forEach(b => b.onclick = () => waehleBau(b.dataset.bau));
  }

  function waehleBau(id) {
    const def = defs[id], [i, j] = auswahl;
    if (S.muenzen < def.kosten) { toast(`Dir fehlen noch ${fmt(def.kosten - S.muenzen)} Münzen. Sammle Münzen von deinen Gebäuden ein!`); return; }
    const bauen = bonus => {
      S.muenzen -= def.kosten; if (bonus) plusMuenzen(bonus);
      S.felder[i + "," + j] = { id, lvl: 1, lager: 0, bauEnde: Date.now() + def.bauzeit * 1000, bauDauer: def.bauzeit };
      S.gebaut = (S.gebaut || 0) + 1; plusXP(Math.max(10, Math.round(def.kosten / 5))); hud(); dirty = true; zu();
      const [px, py] = R.iso(i + 0.5, j + 0.5); burst(px, py, 14, ["#ffd166", "#ffffff"]);
    };
    // Aufgaben nur ab und zu: die ersten 2 Bauten immer (zum Kennenlernen), danach etwa jedes zweite Mal
    if ((S.gebaut || 0) < 2 || Math.random() < 0.5) {
      zu(); auswahl = [i, j];
      frage({ titel: `${def.icon} ${def.name} bauen`, unter: `Kosten: ${fmt(def.kosten)} Münzen · Du hast: ${fmt(S.muenzen)}`, kontext: { kosten: def.kosten, name: def.name, thema: Math.random() < 0.5 ? "plusminus" : undefined }, bonus: Math.max(10, Math.round(def.kosten * 0.15 / 5) * 5) }, bauen);
    } else bauen(0);
  }

  function infoBlatt(k) {
    const g = S.felder[k], def = defs[g.id];
    const kosten = ausbauKosten(g), max = (g.lvl || 1) >= MAX_LVL;
    blatt(`<div class="info-kopf"><span class="k-icon gross">${def.icon}</span><div><h2>${def.name}</h2><p class="leise">Stufe ${g.lvl || 1} von ${MAX_LVL} · +${fmt(ertragProMin(g))} Münzen pro Minute</p></div></div>
      <p>${def.text}</p>
      ${max ? `<p class="ok">Voll ausgebaut! ⭐</p>` : `<button class="knopf" id="ausbau" ${S.muenzen < kosten ? "disabled" : ""}>Ausbauen auf Stufe ${(g.lvl || 1) + 1} · 🪙 ${fmt(kosten)}</button>`}
      ${S.muenzen < kosten && !max ? `<p class="leise">Dir fehlen noch ${fmt(kosten - S.muenzen)} Münzen.</p>` : ""}`);
    const b = $("#ausbau");
    if (b) b.onclick = () => {
      const los = bonus => { S.muenzen -= kosten; if (bonus) plusMuenzen(bonus); g.lvl = (g.lvl || 1) + 1; g.bauEnde = Date.now() + def.bauzeit * 800 * g.lvl; g.bauDauer = def.bauzeit * 0.8 * g.lvl; plusXP(Math.round(kosten / 5)); hud(); dirty = true; zu(); };
      if (Math.random() < 0.5) { zu(); frage({ titel: `${def.icon} ${def.name} ausbauen`, unter: `Kosten: ${fmt(kosten)} · Du hast: ${fmt(S.muenzen)}`, kontext: { kosten, name: def.name }, bonus: Math.max(10, Math.round(kosten * 0.15 / 5) * 5) }, los); }
      else los(0);
    };
  }

  function turmBlatt() {
    const st = S.turm.stufe, next = D.turm.stufen[st];
    if (S.turm.bauEnde) { toast("Am Mega-Turm wird gerade gebaut. Gleich ist die neue Etage fertig!"); return; }
    blatt(`<div class="info-kopf"><span class="k-icon gross">🗼</span><div><h2>Mega-Turm</h2><p class="leise">Etage ${st} von ${D.turm.stufen.length}</p></div></div>
      <div class="turm-leiter">${D.turm.stufen.map((s, i) => `<span class="${i < st ? "fertig" : i === st ? "jetzt" : ""}"></span>`).join("")}</div>
      ${next ? `<p>Nächste Etage: <b>${next.titel}</b></p><button class="knopf" id="turm-bau" ${S.muenzen < next.kosten ? "disabled" : ""}>Etage ${st + 1} bauen · 🪙 ${fmt(next.kosten)}</button>
      ${S.muenzen < next.kosten ? `<p class="leise">Dir fehlen noch ${fmt(next.kosten - S.muenzen)} Münzen.</p>` : ""}` : `<p class="ok">Dein Turm ist höher als jeder Turm der Welt! 🏆</p>`}`);
    const b = $("#turm-bau");
    if (b) b.onclick = () => {
      zu();
      frage({ titel: `🗼 Etage ${st + 1}: ${next.titel}`, unter: `Der Bauleiter hat eine Frage an dich!`, kontext: {}, bonus: Math.round(next.kosten * 0.2 / 10) * 10 }, bonus => {
        S.muenzen -= next.kosten; if (bonus) plusMuenzen(bonus);
        S.turm.bauEnde = Date.now() + (12 + st * 3) * 1000; S.turm.bauDauer = 12 + st * 3; plusXP(Math.round(next.kosten / 4)); hud(); dirty = true;
      });
    };
  }

  // ---------- Rechenaufgabe (Bauleiter-Frage) ----------
  function frage(o, weiter) {
    const a = M.neu(S, o.kontext);
    let versuche = 0;
    const el = $("#mathe");
    el.innerHTML = `<div class="m-karte"><div class="m-kopf"><span class="m-avatar">L</span><div><b>${o.titel}</b><span>${o.unter}</span></div></div>
      <p class="m-frage">${a.frage}</p><div class="m-opts">${a.anzeige.map((x, i) => `<button data-i="${i}">${x}</button>`).join("")}</div>
      <p class="m-info">Richtig = <b>+${fmt(o.bonus)} Bonus-Münzen</b></p></div>`;
    el.hidden = false;
    el.querySelectorAll("[data-i]").forEach(b => b.onclick = () => {
      const i = +b.dataset.i, richtig = i === a.richtigIndex;
      if (richtig) {
        b.classList.add("richtig"); b.textContent += " ✓"; M.werte(S, a, versuche === 0); plusXP(5);
        el.querySelector(".m-info").innerHTML = versuche === 0 ? `<b class="ok">Richtig! Bau startet … +${fmt(o.bonus)} Bonus-Münzen</b>` : `<b class="ok">Jetzt stimmt's! Bau startet …</b>`;
        el.querySelectorAll("button").forEach(x => x.disabled = true);
        const r = b.getBoundingClientRect(); burst(r.left + r.width / 2, r.top, 18, ["#ffd166", "#7be08a", "#ffffff"]);
        setTimeout(() => { el.hidden = true; weiter(versuche === 0 ? o.bonus : 0); }, 1100);
      } else {
        versuche++; b.classList.add("falsch"); b.disabled = true;
        if (versuche === 1) { M.werte(S, a, false); el.querySelector(".m-info").innerHTML = `Fast! Tipp: ${a.tipp}`; }
        else {
          const rb = el.querySelector(`[data-i="${a.richtigIndex}"]`); rb.classList.add("richtig");
          el.querySelector(".m-info").innerHTML = `Die Lösung ist <b>${a.anzeige[a.richtigIndex]}</b>. Beim nächsten Mal klappt's! Bau startet …`;
          el.querySelectorAll("button").forEach(x => x.disabled = true);
          setTimeout(() => { el.hidden = true; weiter(0); }, 2600);
        }
      }
    });
  }

  // ---------- Menü ----------
  function menue() {
    const st = S.statistik || { richtig: 0, falsch: 0 };
    const themen = { einmaleins: "Einmaleins", plusminus: "Plus & Minus", malgeteilt: "Mal & Geteilt", flaeche: "Fläche & Umfang", uhrzeit: "Uhrzeit", geld: "Geld", brueche: "Brüche" };
    blatt(`<h2>Menü</h2>
      <form id="geheim-form" class="zeile"><input id="geheim" placeholder="Geheimcode" autocomplete="off" autocapitalize="characters"><button class="knopf klein">Einlösen</button></form>
      <p class="leise" id="geheim-msg">Den Geheimcode findest du unter dem Rubbelfeld der Geheimcode-Karte.</p>
      <h3>Rechen-Profi</h3><p class="leise">${st.richtig} richtig · ${st.falsch} falsch</p>
      <div class="themen">${Object.entries(S.mathe || {}).map(([k, v]) => `<span>${themen[k] || k}: ${"★".repeat(v.lvl)}${"☆".repeat(5 - v.lvl)}</span>`).join("") || `<span class="leise">Noch keine Aufgaben gelöst.</span>`}</div>
      <h3>Spielstand</h3><p class="leise">${SP.online() ? "Wird online gespeichert – auf jedem Handy gleich." : "Wird auf diesem Gerät gespeichert."}</p>
      <button class="knopf hell" id="abmelden">Anderen Spielcode eingeben</button>`);
    $("#geheim-form").onsubmit = async e => {
      e.preventDefault();
      const v = $("#geheim").value.toUpperCase().replace(/\s/g, "");
      const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)))).map(b => b.toString(16).padStart(2, "0")).join("");
      if (h === GEHEIM_HASH) {
        if (!S.geheim.includes("palmen_palast")) { S.geheim.push("palmen_palast"); dirty = true; konfetti(); zu(); toast("🌴 Geheimcode richtig! Der Palmen-Palast ist freigeschaltet – tippe auf ein freies Feld und bau ihn gratis!", 7000); }
        else $("#geheim-msg").textContent = "Diesen Code hast du schon eingelöst. 😉";
      } else $("#geheim-msg").textContent = "Hmm, dieser Code stimmt nicht. Schau nochmal genau hin!";
    };
    $("#abmelden").onclick = () => { speichern(); SP.vergissCode(); zu(); S = null; zeigeLogin(); };
  }

  // ---------- Eingabe: Tippen, Ziehen, Zoomen ----------
  const zeiger = new Map(); let zug = null;
  function eingabe(cv) {
    cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY }); zug = { x: e.clientX, y: e.clientY, cx: R.cam.x, cy: R.cam.y, bewegt: false, dist: null, zoom: R.cam.zoom }; if (zeiger.size === 2) { const [a, b] = [...zeiger.values()]; zug.dist = Math.hypot(a.x - b.x, a.y - b.y); } });
    cv.addEventListener("pointermove", e => {
      if (!zeiger.has(e.pointerId) || !zug) return; zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (zeiger.size === 2 && zug.dist) { const [a, b] = [...zeiger.values()]; R.cam.zoom = Math.max(0.5, Math.min(2.5, zug.zoom * Math.hypot(a.x - b.x, a.y - b.y) / zug.dist)); zug.bewegt = true; return; }
      const dx = e.clientX - zug.x, dy = e.clientY - zug.y;
      if (Math.hypot(dx, dy) > 8) zug.bewegt = true;
      if (zug.bewegt) { R.cam.x = zug.cx + dx; R.cam.y = zug.cy + dy; }
    });
    const ende = e => { zeiger.delete(e.pointerId); if (zug && !zug.bewegt && zeiger.size === 0 && e.type === "pointerup") tippen(e.clientX, e.clientY); if (zeiger.size === 0) zug = null; };
    cv.addEventListener("pointerup", ende); cv.addEventListener("pointercancel", ende);
    cv.addEventListener("wheel", e => { e.preventDefault(); R.cam.zoom = Math.max(0.5, Math.min(2.5, R.cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); }, { passive: false });
  }

  function tippen(sx, sy) {
    if (!S) return;
    // 1. Münzen über Dächern
    for (const c of coinsAnStellen) if (Math.hypot(sx - c.x, sy - c.y) < 26) { einsammeln(c.k, c.x, c.y); return; }
    // 2. Lambo
    if (lambo) { const [lx, ly] = R.iso(lambo.x, lambo.y); if (Math.hypot(sx - lx, sy - ly) < 30) { plusMuenzen(25, lx, ly); burst(lx, ly, 12, ["#2b2b2e", "#ffd166"]); toast("🏎️ Hüseyin winkt dir aus dem Lambo zu! +25 Münzen"); lambo = null; return; } }
    // 3. Gebäude (auch am Körper antippbar), vorderste zuerst
    const objs = welt.gebaeude().map(o => ({ ...o, base: R.iso(o.x + 0.5, o.y + 0.5) })).sort((a, b) => (b.x + b.y) - (a.x + a.y));
    for (const o of objs) {
      const top = o.top !== undefined ? o.top : o.base[1] - R.th() * 2;
      const hit = Math.abs(sx - o.base[0]) < R.tw() * 0.42 && sy <= o.base[1] + R.th() * 0.5 && sy >= (lastTops[o.x + "," + o.y] ?? top) - 6;
      if (hit) { if (o.turm) turmBlatt(); else feldAntippen(o.x, o.y); return; }
    }
    // 4. leeres Feld
    const [i, j] = R.feldAn(sx, sy);
    if (frei(i, j)) bauMenue(i, j);
    else if (welt.strasse(i, j)) toast("Auf der Straße kann man nicht bauen. Such dir ein Sandfeld!");
  }

  function feldAntippen(x, y) {
    const k = x + "," + y, g = S.felder[k];
    if (g.bauEnde && g.bauEnde > Date.now()) {
      const rest = Math.ceil((g.bauEnde - Date.now()) / 1000);
      blatt(`<h2>${defs[g.id].icon} Hier wird gebaut!</h2><p>Noch <b>${rest} Sekunden</b>. Du kannst den Bauarbeitern helfen: Löse eine Aufgabe und das Gebäude ist sofort fertig.</p><button class="knopf" id="turbo">⚡ Turbo-Bau mit Rechenaufgabe</button>`);
      $("#turbo").onclick = () => { zu(); frage({ titel: "⚡ Turbo-Bau", unter: "Richtig gerechnet = sofort fertig!", kontext: {}, bonus: 0 }, bonus => { g.bauEnde = Date.now() - 1; dirty = true; }); };
      return;
    }
    if ((g.lager || 0) >= 1) { const [px, py] = R.iso(x + 0.5, y + 0.5); einsammeln(k, px, py - R.th() * 2); return; }
    infoBlatt(k);
  }

  function einsammeln(k, x, y) {
    const g = S.felder[k], n = Math.floor(g.lager || 0);
    if (n < 1) return;
    g.lager -= n; plusMuenzen(n, x, y); plusXP(Math.max(1, Math.round(n / 10))); burst(x, y, 10, ["#ffd166", "#fff6c9"]);
  }

  // ---------- Hauptschleife ----------
  function schleife(now) {
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; t += dt;
    if (S) {
      // Produktion und Baustellen
      Object.entries(S.felder).forEach(([k, g]) => {
        if (g.bauEnde) {
          if (g.bauEnde <= Date.now()) { delete g.bauEnde; delete g.bauDauer; const [x, y] = k.split(",").map(Number); const [px, py] = R.iso(x + 0.5, y + 0.5); burst(px, py - R.th() * 1.5, 24, ["#ffd166", "#ffffff", "#16b5b0"]); pops.push({ x: px, y: py - R.th() * 2.5, txt: defs[g.id].name + " fertig!", l: 1.4 }); dirty = true; }
          return;
        }
        g.lager = Math.min(lagerMax(g), (g.lager || 0) + ertragProMin(g) * dt / 60);
      });
      if (S.turm.bauEnde && S.turm.bauEnde <= Date.now()) {
        delete S.turm.bauEnde; delete S.turm.bauDauer; S.turm.stufe++; dirty = true; konfetti();
        toast(`🗼 Etage ${S.turm.stufe} fertig: ${D.turm.stufen[S.turm.stufe - 1].titel}!`, 5000);
      }
      // Lambo fährt die Straße entlang
      naechsterLambo -= dt;
      if (!lambo && naechsterLambo <= 0) { lambo = { s: -1, quer: Math.random() < 0.5 }; naechsterLambo = 35 + Math.random() * 30; }
      if (lambo) { lambo.s += dt * 1.6; if (lambo.quer) { lambo.x = lambo.s; lambo.y = 4.5; } else { lambo.x = 4.5; lambo.y = lambo.s; } if (lambo.s > N + 1) lambo = null; }
      naechsterTipp -= dt;
      if (naechsterTipp <= 0) { naechsterTipp = 120; if ($("#blatt").hidden && $("#mathe").hidden) { toast("👩 Mama Yagmur: " + D.tipps[(S.tipp = ((S.tipp || 0) + 1)) % D.tipps.length], 5000); } }

      const autos = [
        { x: ((t * 0.5) % (N + 2)) - 1, y: 4.3, farbe: "ff5d5d" },
        { x: 4.7, y: ((t * 0.4 + 5) % (N + 2)) - 1, farbe: "ffffff" },
        { x: N - ((t * 0.45 + 3) % (N + 2)), y: 4.7, farbe: "ffd166" }
      ];
      if (lambo) autos.push({ x: lambo.x, y: lambo.y, farbe: "2b2b2e" });

      const ctx = R.ctx;
      R.szene(welt, t, { auswahl, autos });
      // Baukräne, Münzen über Dächern
      coinsAnStellen = [];
      welt.gebaeude().forEach(o => {
        const g = o.turm ? S.turm : S.felder[o.x + "," + o.y];
        const k = fortschritt(g);
        if (k !== null) R.kran(o.x, o.y, t, k);
      });
      Object.entries(S.felder).forEach(([k, g]) => {
        if (g.bauEnde || (g.lager || 0) < 1) return;
        const [x, y] = k.split(",").map(Number), [px, py] = R.iso(x + 0.5, y + 0.5);
        const cy = (lastTops[k] ?? py - R.th() * 2) - 16 + Math.sin(t * 4 + x) * 4;
        const voll = g.lager >= lagerMax(g) * 0.99;
        ctx.fillStyle = "rgba(6,59,58,.25)"; ctx.beginPath(); ctx.ellipse(px, cy + 15, 10, 3, 0, 0, 7); ctx.fill();
        ctx.fillStyle = voll ? "#ff8a5c" : "#ffffff"; ctx.beginPath(); ctx.arc(px, cy, 15, 0, 7); ctx.fill();
        ctx.fillStyle = "#ffc531"; ctx.beginPath(); ctx.arc(px, cy, 11, 0, 7); ctx.fill();
        ctx.fillStyle = "#e0a325"; ctx.font = "700 13px Fredoka, system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("$", px, cy + 1);
        coinsAnStellen.push({ k, x: px, y: cy });
      });

      // Partikel und Popups
      fx = fx.filter(p => {
        if (p.typ === "punkt") { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.l -= dt * 1.3; ctx.globalAlpha = Math.max(0, p.l); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, 7); ctx.fill(); ctx.globalAlpha = 1; return p.l > 0; }
        p.k += dt * 1.6; if (p.k < 0) return true; const k = Math.min(1, p.k), e = k * k;
        const x = p.x + (p.tx - p.x) * e, y = p.y + (p.ty - p.y) * e - Math.sin(k * Math.PI) * 60;
        ctx.fillStyle = "#ffc531"; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
        return k < 1;
      });
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      pops = pops.filter(p => { p.y -= 35 * dt; p.l -= dt * 0.8; ctx.globalAlpha = Math.max(0, Math.min(1, p.l)); ctx.font = "700 20px Fredoka, system-ui"; ctx.lineWidth = 5; ctx.strokeStyle = "#063b3a"; ctx.strokeText(p.txt, p.x, p.y); ctx.fillStyle = "#ffd166"; ctx.fillText(p.txt, p.x, p.y); ctx.globalAlpha = 1; return p.l > 0; });

      if (dirty && Math.floor(t * 10) % 30 === 0) speichern();
    }
    requestAnimationFrame(schleife);
  }

  // ---------- Los ----------
  function los() {
    const cv = $("#welt"); R.init(cv); R.groesse(cv);
    addEventListener("resize", () => R.groesse(cv));
    eingabe(cv);
    $("#blatt-zu").onclick = zu; $("#blatt").addEventListener("click", e => { if (e.target.id === "blatt") zu(); });
    $("#menue").onclick = () => S && menue();
    document.addEventListener("visibilitychange", () => { if (document.hidden && S) speichern(); });
    const c = SP.letzterCode(); c ? starte(c) : zeigeLogin();
    requestAnimationFrame(schleife);
    window.LC_DEBUG = { get S() { return S; }, plusMuenzen: n => plusMuenzen(n) };
  }
  document.fonts && document.fonts.ready ? document.fonts.ready.then(los) : los();
})();
