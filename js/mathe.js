/* LeonCity – Rechenaufgaben, die zur Stadt passen.
 * Jedes Thema hat Stufen 1–5. 3 richtige hintereinander → schwerer, 2 falsche hintereinander → leichter.
 * Eine Aufgabe = { frage, antwort, optionen[4], tipp, thema }.
 */
(function () {
  const r = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const fmt = n => n.toLocaleString("de-DE");
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // plausible falsche Antworten
  function optionen(ans, typ) {
    const set = new Set([ans]);
    const cands = typ === "zeit" ? [] : [ans + 10, ans - 10, ans + 1, ans - 1, ans + 100, ans - 100, ans * 2, Math.round(ans / 2), ans + 5, ans - 5];
    let guard = 0;
    while (set.size < 4 && guard++ < 50) {
      let c = cands.length ? cands.splice(Math.floor(Math.random() * cands.length), 1)[0] : ans + r(-20, 20);
      if (typeof c === "number" && c > 0 && c !== ans) set.add(c);
    }
    return shuffle([...set]);
  }

  const themen = {
    einmaleins(lvl) {
      const max = [0, 5, 10, 10, 12, 20][lvl];
      const a = r(2, max), b = r(2, lvl >= 4 ? 12 : 10);
      const ctx = pick([
        [`Jede Etage hat ${a} Fenster. Wie viele Fenster haben ${b} Etagen?`],
        [`Ein Kran hebt ${a} Steine pro Fahrt. Wie viele Steine sind es nach ${b} Fahrten?`],
        [`${b} Palmen bekommen je ${a} Liter Wasser. Wie viele Liter sind das?`]
      ])[0];
      return { frage: ctx, antwort: a * b, tipp: `Rechne ${a} × ${b}.` };
    },
    plusminus(lvl, k) {
      const scale = [0, 100, 1000, 1000, 10000, 100000][lvl];
      const kosten = k && k.kosten ? k.kosten : r(scale / 10, scale / 2);
      const hast = k && k.hast > kosten ? k.hast : kosten + r(Math.max(10, scale / 20), scale / 2);
      if ((k && k.kosten) || Math.random() < 0.5) return { frage: `${k && k.name ? k.name : "Das Gebäude"} kostet ${fmt(kosten)} Münzen. Du hast ${fmt(hast)}. Wie viele Münzen bleiben dir übrig?`, antwort: hast - kosten, tipp: `Rechne ${fmt(hast)} − ${fmt(kosten)}.` };
      const a = r(scale / 10, scale / 2), b = r(scale / 10, scale / 2);
      return { frage: `Am Morgen kommen ${fmt(a)} Besucher, am Nachmittag ${fmt(b)}. Wie viele Besucher sind es zusammen?`, antwort: a + b, tipp: `Rechne ${fmt(a)} + ${fmt(b)}.` };
    },
    malgeteilt(lvl) {
      if (Math.random() < 0.5) {
        const a = r(2, [0, 9, 25, 50, 125, 250][lvl]) * (lvl >= 3 ? 1 : 1), b = r(2, lvl >= 3 ? 9 : 6);
        return { frage: `Ein Laden bringt ${fmt(a)} Münzen pro Stunde. Wie viele Münzen bringt er in ${b} Stunden?`, antwort: a * b, tipp: `Rechne ${fmt(a)} × ${b}.` };
      }
      const b = r(2, [0, 5, 9, 9, 12, 25][lvl]), q = r(2, [0, 10, 12, 50, 100, 200][lvl]);
      return { frage: `${fmt(b * q)} Ziegel werden auf ${b} Lastwagen verteilt. Wie viele Ziegel kommen auf jeden Lastwagen?`, antwort: q, tipp: `Rechne ${fmt(b * q)} : ${b}.` };
    },
    flaeche(lvl) {
      const a = r(2, 3 + lvl * 2), b = r(2, 3 + lvl * 2);
      if (lvl >= 3 && Math.random() < 0.4) return { frage: `Um einen Park (${a} m lang, ${b} m breit) kommt ein Zaun. Wie viele Meter Zaun braucht man?`, antwort: 2 * (a + b), tipp: `Umfang = 2 × (${a} + ${b}).` };
      return { frage: `Dein Grundstück ist ${a} Felder lang und ${b} Felder breit. Wie viele Felder hat es?`, antwort: a * b, tipp: `Fläche = Länge × Breite = ${a} × ${b}.` };
    },
    uhrzeit(lvl) {
      const h = r(8, 18), m = pick([0, 5, 10, 15, 20, 30, 35, 40, 45, 50]);
      const dauer = pick(lvl <= 2 ? [15, 30, 45] : [25, 35, 45, 50, 75, 90, 105]);
      const end = h * 60 + m + dauer;
      const z = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
      const opts = shuffle([end, end + 10, end - 10, end + 60].map(z));
      return { frage: `Die Hochbahn fährt um ${z(h * 60 + m)} Uhr los und braucht ${dauer} Minuten. Wann kommt sie an?`, antwort: z(end), optionen: opts, tipp: `Zähle erst bis zur vollen Stunde, dann weiter.` };
    },
    geld(lvl) {
      const preis = pick([150, 250, 199, 350, 120, 275, 90, 425]);
      const n = r(2, lvl + 2);
      const e = c => (c / 100).toFixed(2).replace(".", ",") + " €";
      const ans = preis * n;
      const opts = shuffle([ans, ans + 100, ans - 50, ans + 10].map(e));
      const was = pick(["Eis am Strand", "Saft in der Leon-Mall", "Burger bei Stempel-Burger", "Pizza-Stück"]);
      return { frage: `Ein ${was} kostet ${e(preis)}. Leon kauft ${n} Stück. Wie viel kostet das?`, antwort: e(ans), optionen: opts, tipp: `${e(preis)} × ${n}. Rechne erst in Cent: ${preis} × ${n}.` };
    },
    brueche(lvl) {
      const [name, d] = pick(lvl <= 2 ? [["Hälfte", 2], ["Viertel", 4]] : [["Hälfte", 2], ["Viertel", 4], ["Drittel", 3], ["Fünftel", 5], ["Zehntel", 10]]);
      const q = r(2, lvl <= 2 ? 10 : 25), total = q * d;
      const art = name === "Hälfte" ? "die" : "ein";
      return { frage: `Von ${total} Fenstern im Turm soll ${art} ${name} leuchten. Wie viele Fenster sind das?`, antwort: q, tipp: `${art === "die" ? "Die" : "Ein"} ${name} = ${total} : ${d}.` };
    }
  };

  const freiAb = { einmaleins: 1, plusminus: 1, malgeteilt: 1, flaeche: 2, uhrzeit: 2, geld: 3, brueche: 3 };

  function neu(state, kontext) {
    state.mathe = state.mathe || {};
    const stadtStufe = state.stufe || 1;
    const frei = Object.keys(themen).filter(t => freiAb[t] <= stadtStufe);
    let thema = kontext && kontext.thema && frei.includes(kontext.thema) ? kontext.thema : pick(frei);
    const s = state.mathe[thema] = state.mathe[thema] || { lvl: 1, serie: 0, fehler: 0 };
    const a = themen[thema](s.lvl, kontext);
    a.thema = thema;
    if (!a.optionen) a.optionen = optionen(a.antwort);
    a.anzeige = a.optionen.map(o => typeof o === "number" ? fmt(o) : o);
    a.richtigIndex = a.optionen.findIndex(o => o === a.antwort);
    return a;
  }

  function werte(state, aufgabe, richtig) {
    const s = state.mathe[aufgabe.thema];
    if (richtig) { s.serie++; s.fehler = 0; if (s.serie >= 3 && s.lvl < 5) { s.lvl++; s.serie = 0; } }
    else { s.fehler++; s.serie = 0; if (s.fehler >= 2 && s.lvl > 1) { s.lvl--; s.fehler = 0; } }
    state.statistik = state.statistik || { richtig: 0, falsch: 0 };
    state.statistik[richtig ? "richtig" : "falsch"]++;
  }

  window.LC_MATHE = { neu, werte };
})();
