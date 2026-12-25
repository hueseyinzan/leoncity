/* LeonCity – Rechenaufgaben, die zur Stadt passen.
 *
 * Lehrplan-Bezug (Bildungsstandards Primarbereich, Lehrpläne BY/NRW/BW):
 *   Nur Stoff der 4. Klasse: Stufe 1–3 (die Stufen 4–5 = Vorgriff auf Klasse 5 werden nicht mehr gestellt).
 *   Dazu Deutsch, Sachunterricht, Englisch, Musik und Kunst aus js/wissen_*.js.
 * Jedes Thema hat eigene Stufen. 3 richtige hintereinander → schwerer, 2 falsche hintereinander → leichter.
 * Neue Themen werden mit der Stadtstufe freigeschaltet (freiAb).
 *
 * API (unverändert):  LC_MATHE.neu(state, kontext) → { frage, anzeige[4], richtigIndex, tipp, thema, klasse, … }
 *                     LC_MATHE.werte(state, aufgabe, richtig)
 * Zusätzlich:         LC_MATHE.namen (Anzeigenamen der Themen), LC_MATHE.erzeuge(thema, stufe, kontext) zum Testen.
 *
 * Wichtig: Texte landen per innerHTML im Spiel → keine spitzen Klammern und kein kaufmännisches Und verwenden.
 */
(function () {
  "use strict";

  // ===================================================================================
  // Werkzeuge
  // ===================================================================================
  const r = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const chance = p => Math.random() < p;
  const MINUS = "−";
  const SHY = "­"; // weiches Trennzeichen für lange Zahlwörter

  // Deutsche Zahlschreibweise: 1.234.567,89 (eigene Umsetzung, damit es auf jedem Handy gleich aussieht)
  function fmt(n, dez) {
    if (typeof n !== "number" || !isFinite(n)) return String(n);
    const neg = n < 0; n = Math.abs(n);
    const s = dez != null ? n.toFixed(dez) : String(Math.round(n * 1000) / 1000);
    let [g, d] = s.split(".");
    g = g.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (neg ? MINUS : "") + g + (d ? "," + d : "");
  }
  const eur = ct => fmt(ct / 100, 2) + " €";
  const grad = v => fmt(v) + " °C";
  const uhr = t => { t = ((t % 1440) + 1440) % 1440; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")} Uhr`; };
  const dauer = m => { const h = Math.floor(m / 60), mm = m % 60; return h && mm ? `${h} h ${mm} min` : h ? `${h} h` : `${mm} min`; };
  const minSek = s => { const m = Math.floor(s / 60), ss = s % 60; return m && ss ? `${m} min ${ss} s` : m ? `${m} min` : `${ss} s`; };
  const hoch = n => String(n).split("").map(c => "⁰¹²³⁴⁵⁶⁷⁸⁹"[+c]).join("");
  const ggt = (a, b) => (b ? ggt(b, a % b) : a);
  const kgv = (a, b) => (a / ggt(a, b)) * b;
  const liste = a => a.length > 1 ? a.slice(0, -1).join(", ") + " und " + a[a.length - 1] : a[0];
  const zahlen = a => a.map(x => fmt(x)).join(", ");
  const istPrim = n => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
  const teilerVon = n => { const t = []; for (let i = 1; i <= n; i++) if (n % i === 0) t.push(i); return t; };

  // Zahlwörter (bis unter eine Billion), mit weichen Trennstellen für schmale Handys
  const EIN = ["", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf", "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"];
  const ZEHN = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
  function bis999(n, ende) {
    const h = Math.floor(n / 100), rest = n % 100;
    let s = h ? EIN[h] + "hundert" + (rest ? SHY : "") : "";
    if (rest === 1 && ende) s += "eins";
    else if (rest < 20) s += EIN[rest];
    else s += (rest % 10 ? EIN[rest % 10] + "und" : "") + ZEHN[Math.floor(rest / 10)];
    return s;
  }
  function wort(n) {
    if (n === 0) return "null";
    const mrd = Math.floor(n / 1e9), mio = Math.floor(n / 1e6) % 1000, tsd = Math.floor(n / 1000) % 1000, rest = n % 1000;
    const teile = [];
    if (mrd) teile.push(mrd === 1 ? "eine Milliarde" : bis999(mrd, false) + " Milliarden");
    if (mio) teile.push(mio === 1 ? "eine Million" : bis999(mio, false) + " Millionen");
    let klein = "";
    if (tsd) klein += bis999(tsd, false) + "tausend" + (rest ? SHY : "");
    if (rest) klein += bis999(rest, true);
    if (klein) teile.push(klein);
    return teile.join(" ");
  }

  // ---------- typische Rechenfehler (für plausible falsche Antworten) ----------
  function ziffernDiff(a, b) { // spaltenweise immer „große minus kleine Ziffer“
    let res = 0, p = 1;
    while (a > 0 || b > 0) { res += Math.abs((a % 10) - (b % 10)) * p; a = Math.floor(a / 10); b = Math.floor(b / 10); p *= 10; }
    return res;
  }
  function ohneUebertrag(a, b) { // Addition, Übertrag vergessen
    let res = 0, p = 1;
    while (a > 0 || b > 0) { res += (((a % 10) + (b % 10)) % 10) * p; a = Math.floor(a / 10); b = Math.floor(b / 10); p *= 10; }
    return res;
  }
  function malOhneUebertrag(a, e) { // a · e (einstellig), Übertrag vergessen
    const d = String(a).split("").map(Number);
    return Number(d.map((x, i) => (i === 0 ? String(x * e) : String((x * e) % 10))).join(""));
  }
  function malOhneStellen(a, b) { // mehrstelliger Faktor, Stellenwert beim Untereinanderschreiben vergessen
    return String(b).split("").reduce((s, z) => s + a * +z, 0);
  }

  // ---------- Spiel-Bezug ----------
  const ARTIKEL = { Sandhaus: "das", Palmenpark: "den", Glasturm: "den", Tennisplatz: "den", "Schoko-Fabrik": "die", Wolkenkratzer: "den", "Segel-Hotel": "das", "Leon-Mall": "die", Fußballstadion: "das", "Palmen-Palast": "den",
    "Sushi-Restaurant": "das", "Salmegg Restaurant": "das", Kino: "das", "Flughafen-Terminal": "das", "Taj-Hotel auf der Palme": "das",
    "Regenbogen-Eisdiele": "die", "Pferdchen-Karussell": "das", "Glitzer-Aquarium": "das", "Rutschen-Wasserpark": "den", "Looping-Achterbahn": "die", "Raketen-Startplatz": "den" };
  const fuer = name => (ARTIKEL[name] ? `für ${ARTIKEL[name]} ${name}` : `für ${name}`);
  function gebKosten(id, notfall) {
    const d = window.LC_DATA && window.LC_DATA.gebaeude;
    const g = d && d.find(x => x.id === id);
    return g && g.kosten > 0 ? g.kosten : notfall;
  }
  const BAUTEN = () => [
    { ein: "ein Sandhaus", akk: "ein Sandhaus", viele: "Sandhäuser", k: gebKosten("sandhaus", 50) },
    { ein: "ein Palmenpark", akk: "einen Palmenpark", viele: "Palmenparks", k: gebKosten("palmenpark", 40) },
    { ein: "ein Glasturm", akk: "einen Glasturm", viele: "Glastürme", k: gebKosten("glasturm", 250) },
    { ein: "ein Tennisplatz", akk: "einen Tennisplatz", viele: "Tennisplätze", k: gebKosten("tennisplatz", 220) },
    { ein: "ein Wolkenkratzer", akk: "einen Wolkenkratzer", viele: "Wolkenkratzer", k: gebKosten("wolkenkratzer", 650) }
  ];

  // ---------- Bausteine für häufige Aufgabenarten ----------
  function malSatz(a, b, gross) { // a je Einheit, b Einheiten
    const A = fmt(a), B = fmt(b);
    const klein = [
      `Jede Etage im Mega-Turm hat ${A} Fenster. Wie viele Fenster haben ${B} Etagen?`,
      `${B} Palmen am Strand bekommen je ${A} Liter Wasser. Wie viele Liter sind das zusammen?`,
      `Pizza Leonardo backt ${B} Bleche mit je ${A} Pizzastücken. Wie viele Stücke sind das?`,
      `Ein Sandmonster baut ${B} Sandburgen mit je ${A} Türmchen. Wie viele Türmchen sind das?`
    ];
    const immer = [
      `Der Kran hebt bei jeder Fahrt ${A} Steine. Wie viele Steine sind es nach ${B} Fahrten?`,
      `Hüseyin fährt mit dem Lambo ${B} Runden. Jede Runde bringt ${A} Münzen. Wie viele Münzen bekommt er?`,
      `Am Strand liegen ${B} Reihen mit je ${A} Muscheln. Wie viele Muscheln sind das?`,
      `Fischer-Fritz füllt ${B} Kisten mit je ${A} Fischen. Wie viele Fische sind das?`
    ];
    return pick(gross ? immer : immer.concat(klein));
  }
  function teilSatz(p, d) {
    const P = fmt(p), D = fmt(d);
    return pick([
      `${P} Ziegel werden gleichmäßig auf ${D} Lastwagen verteilt. Wie viele Ziegel kommen auf jeden Lastwagen?`,
      `Fischer-Fritz verteilt ${P} Fische gleichmäßig auf ${D} Kisten. Wie viele Fische kommen in jede Kiste?`,
      `${P} Palmen sollen in ${D} gleich langen Reihen stehen. Wie viele Palmen stehen in einer Reihe?`,
      `Mama Yagmur teilt ${P} Münzen gerecht unter ${D} Kindern auf. Wie viele Münzen bekommt jedes Kind?`,
      `Der Kran muss ${P} Steine nach oben bringen. Er schafft ${D} Fahrten und nimmt immer gleich viele mit. Wie viele Steine sind es pro Fahrt?`
    ]);
  }
  const tippMal = (a, b) => `${fmt(a)} · ${fmt(b)} heißt: ${fmt(b)}-mal die ${fmt(a)}. Nutze eine leichte Nachbaraufgabe, zum Beispiel mal 5 oder mal 10.`;
  const tippGeteilt = (p, d) => `Denk an die Malaufgabe: Welche Zahl mal ${fmt(d)} ergibt ${fmt(p)}?`;

  function malRoh(a, b, frage, tipp, gross) {
    const p = a * b;
    return { frage: frage || malSatz(a, b, gross), antwort: p, tipp: tipp || tippMal(a, b), rechnung: `${a}*${b}`,
      falsch: [p + a, p - a, p + b, p - b, a + b, p + 10, p - 10] };
  }
  function teilRoh(p, d, frage, tipp) {
    const q = p / d;
    return { frage: frage || teilSatz(p, d), antwort: q, tipp: tipp || tippGeteilt(p, d), rechnung: `${p}/${d}`,
      falsch: [q + 1, q - 1, q * 10, q % 10 === 0 ? q / 10 : q + 10, q + d, p - d] };
  }

  // ===================================================================================
  // Themen
  // Jedes Thema: name, ab (Stadtstufe), stufen[1..5] = Liste von Aufgaben-Erzeugern (k = kontext)
  // Ein Erzeuger liefert: frage, antwort, falsch[], tipp, optional form/einheit/neg/null/schritt/rechnung/pruef/re
  // ===================================================================================
  const T = {};

  // -----------------------------------------------------------------------------------
  // Einmaleins (Kl. 4: Einmaleins, Zehnereinmaleins) → Kl. 5: Quadratzahlen und Potenzen
  // -----------------------------------------------------------------------------------
  T.einmaleins = { name: "Einmaleins", ab: 1, stufen: {
    1: [
      () => { const a = r(3, 9), b = r(3, 10); return malRoh(a, b); },
      () => { const a = r(4, 9), b = r(4, 9); return malRoh(a, b, `Wie viel ist ${a} · ${b}?`); },
      () => { const d = r(3, 9), q = r(3, 10); return teilRoh(q * d, d); }
    ],
    2: [
      () => { const a = r(2, 9) * 10, b = r(3, 9); const x = malRoh(a, b, null, `Rechne erst ${a / 10} · ${b}. Das Ergebnis ist dann 10-mal so groß.`, true); x.falsch = [a * b * 10, a * b / 10, a * b + a, a * b - a, a * b + 10]; return x; },
      () => { const a = r(3, 9), b = r(2, 9) * 10; const x = malRoh(a, b, `Wie viel ist ${a} · ${b}?`, `Rechne erst ${a} · ${b / 10}. Dann hängst du eine Null an.`); x.falsch = [a * b * 10, a * b / 10, a * b + a, a * b - 10, a + b]; return x; },
      () => { const d = r(3, 9), q = r(2, 9) * 10; const x = teilRoh(q * d, d, null, `Denk an das Einmaleins: ${(q * d) / 10} : ${d}. Dann ist das Ergebnis 10-mal so groß.`); x.falsch = [q / 10, q * 10, q + 10, q - 10, q + 1]; return x; }
    ],
    3: [
      () => { const a = r(2, 9) * 10, b = r(2, 9) * 10; const x = malRoh(a, b, `Wie viel ist ${a} · ${b}?`, `Rechne ${a / 10} · ${b / 10} und hänge dann zwei Nullen an.`); x.falsch = [(a * b) / 10, a * b * 10, a * b + 100, a * b - 100, a + b]; return x; },
      () => { const a = r(2, 9) * 100, b = r(3, 9); const x = malRoh(a, b, null, `Rechne ${a / 100} · ${b} und denk an die zwei Nullen.`, true); x.falsch = [(a * b) / 10, a * b * 10, a * b + 100, a * b - 100]; return x; },
      () => { const q = r(2, 9) * 10, d = r(2, 9) * 10; const x = teilRoh(q * d, d, `Wie viel ist ${fmt(q * d)} : ${d}?`, `Streiche bei beiden Zahlen eine Null. Dann rechne mit dem Einmaleins weiter.`); x.falsch = [q / 10, q * 10, q + 10, q - 10]; return x; },
      () => { const q = r(2, 9) * 100, d = r(3, 9); const x = teilRoh(q * d, d, null, `Rechne erst ${(q * d) / 100} : ${d}. Dann ist das Ergebnis 100-mal so groß.`); x.falsch = [q / 10, q * 10, q + 100, q - 100]; return x; }
    ],
    4: [
      () => { const n = r(4, 15); return { frage: `Wie viel ist ${n}²?`, antwort: n * n, rechnung: `${n}**2`, tipp: `${n}² heißt: ${n} · ${n}. Das ist eine Quadratzahl.`, falsch: [2 * n, n + 2, n * n + n, n * n - n, (n + 1) * (n + 1)] }; },
      () => { const n = r(5, 15); return { frage: `Der Platz vor der Leon-Mall ist quadratisch. Er hat ${n} Reihen mit je ${n} Platten. Wie viele Platten sind das? (Das ist ${n}².)`, antwort: n * n, rechnung: `${n}**2`, tipp: `Quadratzahl: Rechne die Zahl mal sich selbst.`, falsch: [2 * n, 4 * n, n * n + n, n * n - n] }; },
      () => { const [b, e] = pick([[2, 3], [2, 4], [3, 3], [10, 2], [10, 3], [5, 3], [4, 3], [2, 5]]); const v = b ** e;
        return { frage: `Wie viel ist ${b}${hoch(e)}?`, antwort: v, rechnung: `${b}**${e}`, tipp: `Die kleine Hochzahl sagt, wie oft die ${b} mit sich selbst malgenommen wird: ${Array(e).fill(b).join(" · ")}.`, falsch: [b * e, b + e, e ** b, b ** (e - 1), b ** (e + 1)] }; },
      () => { const n = r(2, 5); return { frage: `Leon stapelt Sandsteine zu einem Würfel: ${n} lang, ${n} breit und ${n} hoch. Wie viele Steine braucht er? (Das ist ${n}³.)`, antwort: n ** 3, rechnung: `${n}**3`, tipp: `${n}³ = ${n} · ${n} · ${n}. Rechne erst eine Schicht aus.`, falsch: [n * n, 3 * n, n ** 3 + n, 6 * n, n ** 3 - n * n] }; }
    ],
    5: [
      () => { const [b, e] = pick([[2, 6], [2, 7], [2, 8], [2, 10], [3, 4], [3, 5], [4, 4], [5, 4], [10, 4], [10, 5], [10, 6], [6, 3], [7, 3], [11, 2], [12, 2], [15, 2], [20, 2], [25, 2]]); const v = b ** e;
        return { frage: `Wie viel ist ${b}${hoch(e)}?`, antwort: v, rechnung: `${b}**${e}`, tipp: b === 10 ? `Bei 10 hoch eine Zahl zählst du die Nullen: Die Hochzahl sagt, wie viele.` : e === 2 ? `${b}² = ${b} · ${b}. Rechne ${b} · 10 und ${b} · ${b - 10} und addiere.` : `Rechne Schritt für Schritt: ${b} · ${b} = ${b * b}, dann weiter mal ${b}, bis es ${e} Faktoren sind.`, falsch: [b * e, v / b, v * b, b ** e + b, e ** b] }; },
      () => { const k = r(3, 9); const opt = [`10${hoch(k)}`, `10${hoch(k - 1)}`, `10${hoch(k + 1)}`, `${k}${hoch(10)}`];
        return { frage: `Im Mega-Turm wurden ${fmt(10 ** k)} Glasfenster eingebaut. Wie schreibt man diese Zahl als Zehnerpotenz?`, antwort: opt[0], falsch: opt.slice(1), pruef: "text", rechnung: `${10 ** k}`, tipp: `Zähle die Nullen. Die Anzahl der Nullen ist die Hochzahl bei der 10.` }; },
      () => { const a = r(2, 5), b = r(2, 3), e = r(2, 3); const v = a * a + b ** e;
        return { frage: `Rechne: ${a}² + ${b}${hoch(e)}`, antwort: v, rechnung: `${a}**2+${b}**${e}`, tipp: `Rechne zuerst jede Potenz aus. Dann addiere.`, falsch: [2 * a + b * e, a * a + b * e, 2 * a + b ** e, v + 1, (a + b) ** 2] }; },
      () => { const n = r(11, 20); return { frage: `Das Dach der Leon-Mall ist ein Quadrat mit ${n} m Seitenlänge. Wie viele Quadratmeter hat es? (${n}²)`, antwort: n * n, einheit: "m²", rechnung: `${n}**2`, tipp: `Rechne ${n} · 10 und ${n} · ${n - 10} und addiere.`, falsch: [2 * n, 4 * n, n * n + 10, n * n - 10, n * n + n] }; }
    ]
  } };

  // -----------------------------------------------------------------------------------
  // Plus & Minus (schriftlich, bis 1 Million) → Kl. 5: Millionen, Milliarde
  // -----------------------------------------------------------------------------------
  const BEREICH = { 1: [1000, 9999], 2: [10000, 99999], 3: [100000, 999999], 4: [1000000, 9999999], 5: [10000000, 999999999] };
  function plusRoh(a, b, satz) {
    const s = a + b;
    return { frage: satz, antwort: s, rechnung: `${a}+${b}`, tipp: `Schreibe die Zahlen stellengerecht untereinander. Rechne von rechts nach links und denk an den Übertrag.`,
      falsch: [ohneUebertrag(a, b), s + 10, s - 10, s + 100, s - 100, s + 1000, s - 1000, Math.abs(a - b)] };
  }
  function minusRoh(a, b, satz) {
    const d = a - b;
    return { frage: satz, antwort: d, rechnung: `${a}-${b}`, tipp: `Schreibe ${fmt(a)} oben und ${fmt(b)} darunter. Rechne von rechts: erst die Einer, dann die Zehner, dann weiter.`,
      falsch: [ziffernDiff(a, b), d + 10, d - 10, d + 100, d - 100, d + 1000, a + b] };
  }
  const plusSatz = (a, b) => pick([
    `Am Samstag kommen ${fmt(a)} Besucher in die Leon-Mall, am Sonntag ${fmt(b)}. Wie viele Besucher sind es zusammen?`,
    `Im Lager liegen ${fmt(a)} Steine. Der Kran bringt ${fmt(b)} neue Steine. Wie viele Steine sind es jetzt?`,
    `Leon hat ${fmt(a)} Münzen. Hüseyin schenkt ihm ${fmt(b)} Münzen. Wie viele Münzen hat Leon jetzt?`,
    `Fischer-Fritz verkauft im Juni ${fmt(a)} Fische und im Juli ${fmt(b)} Fische. Wie viele Fische sind das zusammen?`,
    `Die Sandmonster haben ${fmt(a)} Sandkörner gesammelt. Dann holen sie noch ${fmt(b)} dazu. Wie viele Sandkörner sind es jetzt?`
  ]);
  const minusSatz = (a, b) => pick([
    `Am Strand liegen ${fmt(a)} Muscheln. Die Sandmonster klauen ${fmt(b)} davon. Wie viele Muscheln bleiben übrig?`,
    `Im Lager liegen ${fmt(a)} Steine. Der Kran holt ${fmt(b)} Steine ab. Wie viele Steine bleiben im Lager?`,
    `Leon hat ${fmt(a)} Münzen. Er gibt ${fmt(b)} Münzen für neue Palmen aus. Wie viele Münzen hat er noch?`,
    `Der Mega-Turm soll ${fmt(a)} Fenster bekommen. ${fmt(b)} Fenster sind schon eingebaut. Wie viele fehlen noch?`
  ]);
  function plusMinusFrei(lvl) {
    const [lo, hi] = BEREICH[lvl];
    if (chance(0.5)) { const a = r(lo, hi), b = r(Math.floor(lo / 2), hi); return plusRoh(a, b, plusSatz(a, b)); }
    const a = r(lo * 2, hi), b = r(Math.floor(lo / 2), a - Math.floor(lo / 4)); return minusRoh(a, b, minusSatz(a, b));
  }
  T.plusminus = { name: "Plus & Minus", ab: 1, stufen: {} };
  [1, 2, 3, 4, 5].forEach(l => {
    T.plusminus.stufen[l] = [(k) => (k && k.kosten > 0 && typeof k.hast === "number" ? restgeld(l, k) : plusMinusFrei(l))];
  });
  T.plusminus.stufen[3].push(() => { const a = r(100000, 400000), b = r(100000, 300000), c = r(10000, 99999); const s = a + b + c;
    return { frage: `Die Leon-Mall zählt Besucher: im Januar ${fmt(a)}, im Februar ${fmt(b)} und im März ${fmt(c)}. Wie viele sind es zusammen?`, antwort: s, rechnung: `${a}+${b}+${c}`, tipp: `Schreibe alle drei Zahlen stellengerecht untereinander. Der Übertrag kann auch 2 sein.`, falsch: [s + 10000, s - 10000, s + 1000, s - 100, a + b] }; });
  T.plusminus.stufen[4].push(() => { const z = pick([1000000, 10000000]); const a = r(z / 10, z - 1); const d = z - a;
    return { frage: `Im Mega-Turm-Fonds sind ${fmt(a)} Münzen. Wie viele fehlen noch bis ${fmt(z)}?`, antwort: d, rechnung: `${z}-${a}`, tipp: `Ergänze in Schritten: erst bis zum nächsten vollen Zehner, dann Hunderter, dann weiter.`, falsch: [d + 1, d - 1, d + 10, ziffernDiff(z, a), d + 1000] }; });
  T.plusminus.stufen[5].push(() => { const a = r(100, 999) * 1000000, b = r(10, 99) * 1000000 + r(1, 9) * 100000; const s = a + b;
    return { frage: `Ein Sandsturm trägt ${fmt(a)} Sandkörner auf die Insel. Danach kommen noch ${fmt(b)} dazu. Wie viele Sandkörner sind es insgesamt?`, antwort: s, rechnung: `${a}+${b}`, tipp: `Rechne in Millionen: ${a / 1000000} Millionen + ${fmt(b / 1000000)} Millionen.`, falsch: [s + 1000000, s - 100000, s + 10000000, a + b * 10] }; });

  function restgeld(lvl, k) {
    const kosten = k.kosten, hast = k.hast, name = k.name || "den Bau";
    const fuerText = k.name ? fuer(name) : "für den Bau";
    if (hast < kosten) {
      const d = kosten - hast;
      return { frage: `${fuerText.charAt(0).toUpperCase() + fuerText.slice(1)} brauchst du ${fmt(kosten)} Münzen. Du hast ${fmt(hast)} Münzen. Wie viele Münzen fehlen dir noch?`, antwort: d, rechnung: `${kosten}-${hast}`, art: "fehlt",
        tipp: `Rechne ${fmt(kosten)} − ${fmt(hast)}. Oder ergänze von ${fmt(hast)} bis ${fmt(kosten)}.`, falsch: [kosten + hast, d + 10, d - 10, ziffernDiff(kosten, hast), d + 100] };
    }
    const rest = hast - kosten;
    const anfang = `${fuerText.charAt(0).toUpperCase() + fuerText.slice(1)} brauchst du ${fmt(kosten)} Münzen. Du hast ${fmt(hast)} Münzen.`;
    if (lvl >= 3 && chance(0.5)) {
      const n = r(lvl >= 4 ? 120 : 20, lvl >= 4 ? 980 : 300);
      const s = rest + n;
      return { frage: `${anfang} Nach dem Bezahlen sammelst du noch ${fmt(n)} Münzen ein. Wie viele Münzen hast du dann?`, antwort: s, rechnung: `${hast}-${kosten}+${n}`, art: "restgeld2",
        tipp: `Zwei Schritte: Erst ${fmt(hast)} − ${fmt(kosten)} rechnen, dann ${fmt(n)} dazuzählen.`, falsch: [rest, hast + n, s + 10, s - 10, hast + kosten + n, s + 100] };
    }
    return { frage: `${anfang} Wie viele Münzen bleiben dir übrig?`, antwort: rest, rechnung: `${hast}-${kosten}`, art: "restgeld",
      tipp: `Rechne ${fmt(hast)} − ${fmt(kosten)}. Oder ergänze von ${fmt(kosten)} bis ${fmt(hast)}.`, falsch: [hast + kosten, ziffernDiff(hast, kosten), rest + 10, rest - 10, rest + 100, rest - 100], null: true };
  }

  // -----------------------------------------------------------------------------------
  // Mal & Geteilt (halbschriftlich/schriftlich, Division mit Rest) → Kl. 5: mehrstellige Faktoren/Divisoren
  // -----------------------------------------------------------------------------------
  function malSchriftlich(a, b, gross) {
    const p = a * b;
    const f = [p + a, p - a, p + 10, p - 10, p + 100, p - 100];
    if (b < 10) f.unshift(malOhneUebertrag(a, b)); else f.unshift(malOhneStellen(a, b));
    return { frage: malSatz(a, b, gross), antwort: p, rechnung: `${a}*${b}`, falsch: f,
      tipp: b < 10 ? `Zerlege ${fmt(a)} in ${a >= 1000 ? "Tausender, Hunderter, Zehner und Einer" : a >= 100 ? "Hunderter, Zehner und Einer" : "Zehner und Einer"}. Nimm jeden Teil mal ${b} und addiere.`
        : b < 100 ? `Schriftlich: Rechne ${fmt(a)} · ${Math.floor(b / 10) * 10} und ${fmt(a)} · ${b % 10} und addiere die Teilergebnisse. Achte auf die Stellen.`
        : `Schriftlich: Nimm ${fmt(a)} nacheinander mal jede Ziffer von ${b}. Rücke jedes Teilergebnis eine Stelle weiter nach rechts und addiere.` };
  }
  function teilSchriftlich(q, d) {
    const p = q * d;
    const f = [q + 1, q - 1, q + 10, q - 10, q * 10];
    if (String(q).includes("0")) f.unshift(Number(String(q).replace(/0/g, "")) || q + 2);
    return { frage: teilSatz(p, d), antwort: q, rechnung: `${p}/${d}`, falsch: f, tipp: `Teile Stelle für Stelle von links: Wie oft passt die ${d} hinein? Probe: Ergebnis mal ${d}.` };
  }
  function mitRest(p, d) {
    const q = Math.floor(p / d), rest = p % d;
    const s = (a, b) => `${fmt(a)} Rest ${b}`;
    const f = [s(q, rest + 1 < d ? rest + 1 : rest - 1), s(q + 1, rest), s(q - 1, rest + d), s(q, d - rest === rest ? rest + 2 : d - rest), s(q - 1, rest)];
    const satz = pick([
      `Leon packt ${fmt(p)} Muscheln in Tüten zu je ${d} Stück. Wie viele volle Tüten gibt es und wie viele Muscheln bleiben übrig?`,
      `Fischer-Fritz legt ${fmt(p)} Fische in Kisten. In jede Kiste passen ${d} Fische. Wie viele volle Kisten gibt es und wie viele Fische bleiben übrig?`,
      `Der Kran stapelt ${fmt(p)} Steine zu Paketen mit je ${d} Steinen. Wie viele volle Pakete gibt es und wie viele Steine bleiben übrig?`
    ]);
    return { frage: satz, antwort: s(q, rest), falsch: f, pruef: "rest", rechnung: `[${p},${d}]`, tipp: `Suche die größte Zahl, die mal ${d} noch in ${fmt(p)} passt. Der Rest muss kleiner als ${d} sein.` };
  }
  function aufrunden(p, d) {
    if (p % d === 0) p += r(1, d - 1);
    const q = Math.ceil(p / d);
    return { frage: pick([
      `Die Jacht kann ${d} Gäste mitnehmen. ${fmt(p)} Gäste wollen eine Fahrt machen. Wie oft muss die Jacht mindestens fahren?`,
      `In einen Aufzug im Mega-Turm passen ${d} Leute. ${fmt(p)} Leute wollen nach oben. Wie oft muss der Aufzug mindestens fahren?`
    ]), antwort: q, rechnung: `Math.ceil(${p}/${d})`, falsch: [q - 1, q + 1, p % d, q + 2], tipp: `Rechne ${fmt(p)} : ${d}. Denk daran: Auch die übrigen Leute müssen mitfahren!` };
  }
  const restPaar = (qLo, qHi, dLo, dHi) => { const d = r(dLo, dHi), q = r(qLo, qHi), rest = r(1, d - 1); return [q * d + rest, d]; };
  T.malgeteilt = { name: "Mal & Geteilt", ab: 1, stufen: {
    1: [() => malSchriftlich(r(12, 49), r(3, 9)), () => { const d = r(2, 6); return teilSchriftlich(r(11, Math.floor(99 / d)), d); }, () => { const [p, d] = restPaar(3, 9, 3, 9); return mitRest(p, d); }],
    2: [() => malSchriftlich(r(102, 499), r(3, 9), true), () => { const d = r(3, 9); return teilSchriftlich(r(21, Math.floor(999 / d)), d); }, () => { const [p, d] = restPaar(11, 30, 3, 9); return mitRest(p, d); }, () => aufrunden(r(25, 90), pick([4, 6, 8, 12]))],
    3: [() => malSchriftlich(r(1001, 4999), r(3, 9), true), () => malSchriftlich(r(21, 89), r(12, 49)), () => { const d = r(3, 9); return teilSchriftlich(r(201, Math.floor(9999 / d)), d); }, () => { const [p, d] = restPaar(101, 300, 3, 9); return mitRest(p, d); }, () => aufrunden(r(100, 400), pick([6, 8, 12, 15, 25]))],
    4: [() => malSchriftlich(r(123, 899), r(13, 89), true), () => { const d = r(12, 25); return teilSchriftlich(r(21, 99), d); }, () => { const [p, d] = restPaar(21, 80, 11, 19); return mitRest(p, d); }],
    5: [() => malSchriftlich(r(123, 899), r(102, 399), true), () => { const d = r(12, 48); return teilSchriftlich(r(101, 999), d); }, () => { const [p, d] = restPaar(101, 400, 12, 25); return mitRest(p, d); }]
  } };

  // -----------------------------------------------------------------------------------
  // Zahlen (Stellenwert, Zahlenraum bis 1 Million) → Kl. 5: bis Milliarde, negative Zahlen
  // -----------------------------------------------------------------------------------
  const STELLEN = ["Einer", "Zehner", "Hunderter", "Tausender", "Zehntausender", "Hunderttausender", "Millionen", "Zehnmillionen", "Hundertmillionen"];
  function stellenAufbau() {
    const d = [r(1, 9), r(1, 9), r(1, 9), r(1, 9), r(1, 9), r(1, 9)].slice(0, pick([5, 6]));
    const z = r(1, d.length - 2); d[z] = 0;
    const L = d.length;
    const teile = d.map((x, i) => (x ? `${x} ${STELLEN[L - 1 - i]}` : null)).filter(Boolean);
    const ans = Number(d.join(""));
    const ohne = d.filter(x => x);
    const f = [Number(ohne.join(""))];
    for (let j = 1; j < L; j++) if (j !== z) { const c = ohne.slice(); c.splice(j, 0, 0); f.push(Number(c.join(""))); }
    f.push(ans * 10);
    return { frage: `Der Bauleiter schreibt eine Zahl in die Stellentafel: ${liste(teile)}. Welche Zahl ist das?`, antwort: ans, falsch: f, rechnung: `${ans}`,
      tipp: `Zeichne eine Stellentafel. Achtung: Eine Stelle fehlt im Text. Dort steht eine 0.` };
  }
  function zifferStelle(stellen) {
    let dig; do { dig = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, stellen); } while (dig[0] === 0);
    const n = Number(dig.join("")), pos = r(0, stellen - 1); // pos von links
    const ans = dig[pos];
    const f = [dig[pos - 1], dig[pos + 1], dig[pos - 2], dig[pos + 2]].filter(x => x !== undefined);
    const st = STELLEN[stellen - 1 - pos];
    return { frage: `Welche Ziffer steht in ${fmt(n)} an der ${st === "Millionen" ? "Millionen" : st}stelle?`, antwort: ans, falsch: f, null: true, pruef: "text",
      tipp: `Zähle von rechts: Einer, Zehner, Hunderter, Tausender, Zehntausender, Hunderttausender, Millionen …` };
  }
  function zahlwortAufgabe(gross) {
    let n, f;
    if (!gross) {
      const T1 = r(101, 999), R = pick([r(1, 99), r(101, 999)]); n = T1 * 1000 + R;
      f = [T1 * 10000 + R, R < 100 ? T1 * 100 + R : T1 * 1000 + Math.floor(R / 10), R < 100 ? T1 * 1000 + R * 10 : T1 * 100 + (R % 100), n * 10];
    } else {
      const M = r(2, 99), T1 = pick([0, r(1, 999)]), R = pick([0, r(1, 999)]); n = M * 1e6 + T1 * 1000 + R;
      if (n === M * 1e6) n += r(1, 9) * 100000;
      const t = Math.floor(n / 1000) % 1000, rr = n % 1000;
      f = [M * 1e5 + t * 100 + Math.floor(rr / 10), M * 1e7 + t * 1000 + rr, M * 1e6 + rr * 1000 + t, n * 10, Math.floor(n / 10)];
    }
    return { frage: `Schreibe als Zahl: „${wort(n)}“`, antwort: n, falsch: f, rechnung: `${n}`,
      tipp: gross ? `Zerlege das Zahlwort in Millionen, Tausender und den Rest. Jeder Teil hat drei Stellen.` : `Schreibe erst den Tausender-Teil, dann die drei letzten Stellen. Fehlende Stellen werden mit 0 aufgefüllt.` };
  }
  function nachbarAufgabe(lvl) {
    const s = lvl <= 1 ? pick([1000, 10000]) : pick([10000, 100000]);
    const n = r(2, 9) * s * (lvl <= 1 ? 1 : 1);
    if (chance(0.5)) return { frage: `Welche Zahl kommt direkt vor ${fmt(n)}?`, antwort: n - 1, rechnung: `${n}-1`, falsch: [n - s / 10, n - s - 1, n + 1, n - s / 10 - 1, n - 10], tipp: `Der Vorgänger ist um 1 kleiner. Alle Nullen werden zu Neunen.` };
    return { frage: `Welche Zahl kommt direkt nach ${fmt(n - 1)}?`, antwort: n, rechnung: `${n - 1}+1`, falsch: [n - 2, n - 1 + 10, n + s - 1, n * 10, n + s], tipp: `Der Nachfolger ist um 1 größer. Was passiert, wenn bei den Neunen 1 dazukommt?` };
  }
  function vergleiche(stellen, groesste) {
    let dig; do { dig = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, stellen); } while (dig[0] === 0 || dig[1] === 0);
    const base = Number(dig.join(""));
    const pos = shuffle(Array.from({ length: stellen - 2 }, (_, i) => i + 1)).slice(0, 3);
    const zs = [base].concat(pos.map(p => { const c = dig.slice(); [c[p], c[p + 1]] = [c[p + 1], c[p]]; return Number(c.join("")); }));
    const ans = groesste ? Math.max(...zs) : Math.min(...zs);
    return { frage: groesste ? `Vier Lastwagen bringen Sandkörner. Welche Zahl ist am größten?` : `Vier Lastwagen bringen Sandkörner. Welche Zahl ist am kleinsten?`, antwort: ans, falsch: zs.filter(x => x !== ans), pruef: "text",
      tipp: `Vergleiche von links nach rechts Stelle für Stelle. Die erste Stelle, die verschieden ist, entscheidet.` };
  }
  function buendeln() {
    const [st, p] = pick([["Hunderter", 100], ["Tausender", 1000], ["Zehner", 10]]);
    const k = r(101, 999); const n = k * p;
    return { frage: `Wie viele ${st} stecken in ${fmt(n)}?`, antwort: k, rechnung: `${n}/${p}`, falsch: [k * 10, Math.floor(k / 10), k % 100, k * 100], tipp: `Ein ${st.slice(0, -1) === "Zehne" ? "Zehner" : st} hat ${p === 10 ? "eine Null" : p === 100 ? "zwei Nullen" : "drei Nullen"}. Wie oft passt er in ${fmt(n)}?` };
  }
  function zahlenstrahl() {
    const [s, start] = pick([[10000, r(1, 8) * 100000], [1000, r(10, 90) * 1000], [100000, 0], [50000, r(1, 5) * 100000]]);
    const k = r(4, 9), ans = start + (k - 1) * s;
    return { frage: `Am Zahlenstrahl stehen die Striche in ${fmt(s)}er-Schritten. Der 1. Strich ist bei ${fmt(start)}. Welche Zahl gehört zum ${k}. Strich?`, antwort: ans, rechnung: `${start}+${k - 1}*${s}`, falsch: [ans + s, ans - s, start + k * s * 10, ans + s / 10], null: false,
      tipp: `Vom 1. bis zum ${k}. Strich sind es ${k - 1} Schritte, nicht ${k}.` };
  }
  function mitte() {
    const span = pick([100000, 20000, 10000, 2000]); const a = r(1, Math.floor(900000 / span)) * span; const m = a + span / 2;
    return { frage: `Welche Zahl liegt genau in der Mitte zwischen ${fmt(a)} und ${fmt(a + span)}?`, antwort: m, rechnung: `(${a}+${a + span})/2`, falsch: [m + span / 10, m - span / 10, a + span / 4, a + span + span / 2, a + span * 5], tipp: `Wie groß ist der Abstand der beiden Zahlen? Gehe die Hälfte davon weiter.` };
  }
  function grosseFakten() {
    return pick([
      { frage: `Wie viele Nullen hat eine Milliarde?`, antwort: 9, falsch: [6, 12, 8, 10], tipp: `Eine Million hat 6 Nullen. Eine Milliarde ist tausendmal so viel.` },
      { frage: `Wie viele Millionen sind eine Milliarde?`, antwort: 1000, falsch: [100, 10000, 10, 1000000], tipp: `Eine Milliarde hat 9 Nullen, eine Million hat 6 Nullen. Wie viele Nullen fehlen der Million noch?` },
      { frage: `Wie viele Tausender sind eine Million?`, antwort: 1000, falsch: [100, 10000, 10, 1000000], tipp: `Eine Million hat 6 Nullen, ein Tausender hat 3 Nullen. Wie viele Nullen fehlen dem Tausender noch?` },
      { frage: `Wie viele Nullen hat eine Million?`, antwort: 6, falsch: [3, 9, 5, 7], tipp: `Schreib die Million auf: tausend mal tausend.` }
    ]);
  }
  function plusGross() {
    const [w, s] = pick([["1 Million", 1e6], ["100.000", 1e5], ["10 Millionen", 1e7]]);
    const n = r(1, 98) * 1e7 + r(0, 9) * 1e6 + r(0, 9) * 1e5;
    if (chance(0.5)) return { frage: `Welche Zahl ist um ${w} größer als ${fmt(n)}?`, antwort: n + s, rechnung: `${n}+${s}`, falsch: [n + s * 10, n + s / 10, n + s * 100, n + s / 100], tipp: `Nur eine Stelle ändert sich. Welche Stelle gehört zu ${w}?` };
    const m = n + s * r(1, 3);
    return { frage: `Welche Zahl ist um ${w} kleiner als ${fmt(m)}?`, antwort: m - s, rechnung: `${m}-${s}`, falsch: [m - s * 10, m - s / 10, m - s * 100, m + s], tipp: `Nur eine Stelle ändert sich. Welche Stelle gehört zu ${w}?` };
  }
  function thermometer() {
    const art = r(0, 4);
    if (art === 0) { const s = r(-9, 4), d = r(3, 12), e = s + d;
      return { frage: `In der Wüstennacht zeigt das Thermometer ${grad(s)}. Bis zum Mittag wird es ${d} Grad wärmer. Wie viel Grad zeigt es dann?`, antwort: e, form: grad, neg: true, null: true, rechnung: `${s}+${d}`,
        falsch: [-e, s - d, e + 1, e - 1, d - s], tipp: `Stell dir das Thermometer vor: Von ${grad(s)} aus gehst du ${d} Striche nach oben.` }; }
    if (art === 1) { const s = r(-3, 8), d = r(5, 14), e = s - d;
      return { frage: `Am Abend zeigt das Thermometer am Strand ${grad(s)}. In der Nacht wird es ${d} Grad kälter. Wie viel Grad zeigt es dann?`, antwort: e, form: grad, neg: true, null: true, rechnung: `${s}-${d}`,
        falsch: [-e, s + d, e + 1, e - 1, d - s], tipp: `Gehe auf dem Thermometer ${d} Striche nach unten. Unter 0 geht es mit Minuszahlen weiter.` }; }
    if (art === 2) { const k = -pick([12, 15, 18, 20, 24]), w = r(14, 32), d = w - k;
      return { frage: `Im Kühlhaus von Fischer-Fritz ist es ${grad(k)}. Draußen ist es ${grad(w)}. Wie groß ist der Unterschied?`, antwort: d, einheit: "Grad", rechnung: `${w}-(${k})`,
        falsch: [w + k, d + 10, d - 1, d + 1], tipp: `Zähle in zwei Schritten: von ${grad(k)} bis 0 °C und dann von 0 °C bis ${grad(w)}.` }; }
    if (art === 3) { const s = -r(1, 4), d = r(3, 12), e = s + d;
      return { frage: `Der Aufzug im Mega-Turm startet in der Tiefgarage auf Etage ${fmt(s)}. Er fährt ${d} Etagen nach oben. Auf welcher Etage hält er?`, antwort: e, neg: true, null: true, rechnung: `${s}+${d}`,
        falsch: [d - s, -(d - s), e + 1, e - 1, s - d], tipp: `Zähle die Etagen: von ${fmt(s)} hoch bis 0, dann weiter.` }; }
    const zs = shuffle([-r(5, 12), -r(1, 4), 0, r(1, 9)]); const min = Math.min(...zs);
    return { frage: `Welche Temperatur ist am kältesten?`, antwort: min, form: grad, neg: true, null: true, falsch: zs.filter(x => x !== min), pruef: "text",
      tipp: `Je weiter eine Minuszahl von 0 entfernt ist, desto kälter ist es.` };
  }
  T.zahlen = { name: "Große Zahlen", ab: 1, stufen: {
    1: [stellenAufbau, () => nachbarAufgabe(1), () => { const n = r(10, 89) * 1000 + r(100, 999); const p = pick([1000, 100]); return { frage: `Welche Zahl ist um ${fmt(p)} größer als ${fmt(n)}?`, antwort: n + p, rechnung: `${n}+${p}`, falsch: [n + p * 10, n + p / 10, n + p / 100, n + 2 * p], tipp: `Nur eine Stelle ändert sich: die ${p === 1000 ? "Tausender" : "Hunderter"}stelle.` }; }],
    2: [() => zifferStelle(6), () => zahlwortAufgabe(false), mitte, () => nachbarAufgabe(2)],
    3: [() => vergleiche(6, chance(0.5)), buendeln, zahlenstrahl, () => zahlwortAufgabe(false)],
    4: [() => zahlwortAufgabe(true), grosseFakten, () => zifferStelle(9), plusGross],
    5: [thermometer, thermometer, plusGross, () => vergleiche(9, chance(0.5)), () => { const n = 1e9 - pick([1e7, 1e6, 1e5]); const d = 1e9 - n;
      return { frage: `Welche Zahl ist um ${fmt(d)} kleiner als eine Milliarde?`, antwort: n, rechnung: `1e9-${d}`, falsch: [1e9 - d * 10, 1e9 - d / 10, 1e9 - d * 100, n + d / 10], tipp: `Eine Milliarde = 1.000.000.000. Ziehe ${fmt(d)} ab: Dabei werden viele Nullen zu Neunen.` }; }]
  } };

  // -----------------------------------------------------------------------------------
  // Runden & Überschlagen
  // -----------------------------------------------------------------------------------
  const RNAME = { 10: "Zehner", 100: "Hunderter", 1000: "Tausender", 10000: "Zehntausender", 100000: "Hunderttausender", 1000000: "Millionen" };
  const rund = (n, p) => Math.round(n / p) * p;
  function rundeAufgabe(n, p, satz) {
    const a = rund(n, p), ab = Math.floor(n / p) * p, auf = ab + p;
    const kleiner = p >= 100 ? rund(n, p / 10) : null;
    return { frage: `${satz} Runde ${fmt(n)} auf ${RNAME[p]}.`, antwort: a, rechnung: `Math.round(${n}/${p})*${p}`, falsch: [a === ab ? auf : ab, kleiner, rund(n, p * 10), a + p, n, a - p].filter(x => x !== null),
      tipp: `Schau auf die Ziffer rechts neben der ${RNAME[p]}stelle. Bei 0 bis 4 rundest du ab, bei 5 bis 9 auf.` };
  }
  function grenzZahl(stellen, p) { // oft knapp an der Rundungsgrenze (4 oder 5 an der entscheidenden Stelle)
    let n = r(10 ** (stellen - 1), 10 ** stellen - 1);
    if (chance(0.5)) { const z = pick([4, 5]); const unter = n % (p / 10); n = Math.floor(n / p) * p + z * (p / 10) + unter; }
    return n % p === 0 ? n + r(1, 9) * (p / 10) : n;
  }
  const rundSatz = () => pick([`Im Stadion sitzen viele Zuschauer.`, `Die Sandmonster haben Sandkörner gezählt.`, `Leon zählt die Münzen in seiner Schatzkiste.`, `Der Bauleiter zählt die Steine im Lager.`]);
  function ueberschlagPlus(p, stellen) {
    const a = r(10 ** (stellen - 1), 10 ** stellen - 1), b = r(10 ** (stellen - 1), 10 ** stellen - 1);
    const minus = chance(0.4) && a !== b;
    const [x, y] = minus ? [Math.max(a, b), Math.min(a, b)] : [a, b];
    const ans = minus ? rund(x, p) - rund(y, p) : rund(x, p) + rund(y, p);
    const exakt = minus ? x - y : x + y;
    if (ans <= 0) return ueberschlagPlus(p, stellen);
    return { frage: `Überschlage: ${fmt(x)} ${minus ? MINUS : "+"} ${fmt(y)}. Runde dazu beide Zahlen auf ${RNAME[p]}.`, antwort: ans, rechnung: `Math.round(${x}/${p})*${p}${minus ? "-" : "+"}Math.round(${y}/${p})*${p}`,
      falsch: [exakt, ans + p, ans - p, rund(exakt, p * 10) === ans ? ans + 2 * p : rund(exakt, p * 10)], tipp: `Erst runden, dann rechnen: Mit glatten Zahlen geht es im Kopf.` };
  }
  function ueberschlagMal(lvl) {
    const [a, p] = lvl <= 3 ? pick([[r(21, 98), 10], [r(110, 980), 100]]) : pick([[r(1100, 9800), 1000], [r(11000, 98000), 10000]]);
    const b = r(3, 9), ra = rund(a, p);
    if (ra === a) return ueberschlagMal(lvl);
    const ans = ra * b;
    return { frage: `Fischer-Fritz verkauft an ${b} Tagen je ${fmt(a)} Fische. Überschlage: Runde ${fmt(a)} auf ${RNAME[p]} und rechne mal ${b}.`, antwort: ans, rechnung: `Math.round(${a}/${p})*${p}*${b}`,
      falsch: [a * b, ans + p * b, ans - p * b > 0 ? ans - p * b : ans * 10, ans * 10, ra + b], tipp: `Runde zuerst. Dann rechne mit dem Zehnereinmaleins.` };
  }
  function rundeEuro() {
    const ct = r(101, 4999); if (ct % 100 === 50 || ct % 100 === 0) return rundeEuro();
    const a = Math.round(ct / 100) * 100, an = a === Math.floor(ct / 100) * 100 ? a + 100 : a - 100;
    const was = pick(["Eine Pizza bei Pizza Leonardo", "Ein Burger bei Stamped Burger", "Ein Sonnenhut in der Leon-Mall", "Eine Portion Garnelen bei Fischer-Fritz", "Ein Sushi-Teller im Sushi-Restaurant"]);
    return { frage: `${was} kostet ${eur(ct)}. Runde auf ganze Euro.`, antwort: a, form: v => eur(v), rechnung: `Math.round(${ct}/100)`, re: "€", falsch: [an, Math.round(ct / 10) * 10 === a ? an + 100 : Math.round(ct / 10) * 10, Math.min(a, an) - 100 > 0 ? Math.min(a, an) - 100 : Math.max(a, an) + 100],
      tipp: `Schau auf die Ziffer direkt nach dem Komma. Ab 50 Cent rundest du auf.` };
  }
  function rundeZehntel() {
    const cm = r(101, 999); if (cm % 10 === 5 || cm % 10 === 0) return rundeZehntel();
    const a = Math.round(cm / 10) * 10, an = a === Math.floor(cm / 10) * 10 ? a + 10 : a - 10;
    const satz = pick([`Leon springt am Strand ${fmt(cm / 100)} m weit.`, `Eine Palme ist ${fmt(cm / 100)} m hoch.`, `Der Kranarm ist ${fmt(cm / 100)} m lang.`]);
    return { frage: `${satz} Runde auf Zehntel.`, antwort: a, form: v => fmt(v / 100) + " m", rechnung: `Math.round(${cm}/10)/10`, re: "m", falsch: [an, Math.round(cm / 100) * 100 === a ? a + 100 : Math.round(cm / 100) * 100, an + (an > a ? 10 : -10), a * 10],
      tipp: `Zehntel ist die erste Stelle nach dem Komma. Schau auf die Ziffer dahinter.` };
  }
  T.runden = { name: "Runden & Überschlagen", ab: 2, stufen: {
    1: [() => rundeAufgabe(grenzZahl(4, 10), 10, rundSatz()), () => rundeAufgabe(grenzZahl(4, 100), 100, rundSatz())],
    2: [() => rundeAufgabe(grenzZahl(5, 1000), 1000, rundSatz()), () => rundeAufgabe(grenzZahl(6, 10000), 10000, rundSatz()), () => rundeAufgabe(grenzZahl(6, 1000), 1000, rundSatz())],
    3: [() => ueberschlagPlus(1000, 4), () => ueberschlagPlus(100, 3), () => ueberschlagMal(3), () => rundeAufgabe(grenzZahl(6, 100000), 100000, rundSatz())],
    4: [() => rundeAufgabe(grenzZahl(7, 1000000), 1000000, rundSatz()), () => rundeAufgabe(grenzZahl(8, 100000), 100000, rundSatz()), rundeEuro, () => ueberschlagPlus(10000, 5)],
    5: [rundeZehntel, () => ueberschlagMal(5), () => ueberschlagPlus(100000, 6), () => rundeAufgabe(grenzZahl(9, 1000000), 1000000, rundSatz())]
  } };

  // -----------------------------------------------------------------------------------
  // Größen: Längen, Gewichte, Rauminhalt (Kl. 4) → Kl. 5: Kommaschreibweise
  // -----------------------------------------------------------------------------------
  const UMR = [
    { g: "km", k: "m", f: 1000, gw: "Kilometer", kw: "Meter", satz: x => `Leon läuft ${x} am Strand entlang.` },
    { g: "m", k: "cm", f: 100, gw: "Meter", kw: "Zentimeter", satz: x => `Der Kran hebt einen Stahlträger. Er ist ${x} lang.` },
    { g: "cm", k: "mm", f: 10, gw: "Zentimeter", kw: "Millimeter", satz: x => `Eine Schraube am Kran ist ${x} lang.` },
    { g: "kg", k: "g", f: 1000, gw: "Kilogramm", kw: "Gramm", satz: x => `Ein kleines Sandmonster wiegt ${x}.` },
    { g: "t", k: "kg", f: 1000, gw: "Tonnen", kw: "Kilogramm", satz: x => `Die Jacht hat ${x} Ladung an Bord.` },
    { g: "l", k: "ml", f: 1000, gw: "Liter", kw: "Milliliter", satz: x => `In der Gießkanne für die Palmen sind ${x} Wasser.` }
  ];
  function umrechnen() {
    const u = pick(UMR), x = r(2, u.f === 10 ? 30 : 12);
    if (chance(0.6)) { const a = x * u.f;
      return { frage: `${u.satz(`${x} ${u.g}`)} Wie viele ${u.kw} sind das?`, antwort: a, einheit: u.k, rechnung: `${x}*${u.f}`, falsch: [a * 10, a / 10, x * (u.f === 100 ? 1000 : 100), x * 10 === a ? x * 100 : x * 10],
        tipp: `1 ${u.g} = ${fmt(u.f)} ${u.k}. Rechne mal ${fmt(u.f)}.` }; }
    return { frage: `Wie viele ${u.gw} sind ${fmt(x * u.f)} ${u.k}?`, antwort: x, einheit: u.g, rechnung: `${x * u.f}/${u.f}`, falsch: [x * 10, x * 100, (x * u.f) / 10, (x * u.f) / 100],
      tipp: `${fmt(u.f)} ${u.k} sind 1 ${u.g}. Wie oft passt ${fmt(u.f)} in ${fmt(x * u.f)}?` };
  }
  function gemischt() {
    const u = pick([UMR[0], UMR[1], UMR[3], UMR[4], UMR[5]]);
    const a = r(1, 9), b = u.f === 100 ? pick([r(1, 9), r(11, 99)]) : pick([r(1, 9) * 10, r(11, 99), r(101, 999)]);
    const ans = a * u.f + b;
    return { frage: `${u.satz(`${a} ${u.g} ${b} ${u.k}`)} Wie viele ${u.kw} sind das?`, antwort: ans, einheit: u.k, rechnung: `${a}*${u.f}+${b}`,
      falsch: [Number(`${a}${b}`), a * u.f + b * 10, a * u.f * 10 + b, (a + 1) * u.f + b, a * u.f - b], tipp: `Rechne erst ${a} ${u.g} in ${u.k} um. Dann zähle ${b} ${u.k} dazu. Achtung bei den Nullen!` };
  }
  function bruchGroesse() {
    const [txt, v, e, f] = pick([["½ kg", 500, "g", 1000], ["¼ kg", 250, "g", 1000], ["¾ kg", 750, "g", 1000], ["½ l", 500, "ml", 1000], ["¼ l", 250, "ml", 1000], ["¾ l", 750, "ml", 1000],
      ["½ km", 500, "m", 1000], ["¼ km", 250, "m", 1000], ["¾ km", 750, "m", 1000], ["½ m", 50, "cm", 100], ["¼ m", 25, "cm", 100], ["¾ m", 75, "cm", 100], ["½ t", 500, "kg", 1000]]);
    return { frage: `Mama Yagmur sagt: „Wir brauchen ${txt}.“ Wie viel ist das in ${e}?`, antwort: v, einheit: e, rechnung: `${v}`, falsch: [f / 2, f / 4, (3 * f) / 4, v / 10, v * 10, f / 5].filter(x => x !== v),
      tipp: `1 ${txt.split(" ")[1]} = ${fmt(f)} ${e}. Nimm davon den passenden Teil.` };
  }
  function groessenSach() {
    const art = r(0, 3);
    if (art === 0) { const g = pick([150, 200, 250]), n = r(2, 4), v = 1000 - g * n;
      if (v <= 0) return groessenSach();
      return { frage: `Eine Flasche Saft hat 1 l. Leon gießt ${n} Gläser mit je ${g} ml ein. Wie viele ml sind noch in der Flasche?`, antwort: v, einheit: "ml", rechnung: `1000-${n}*${g}`, falsch: [g * n, 100 - g * n > 0 ? 100 - g * n : v + 100, v + g, v - 50 > 0 ? v - 50 : v + 50, `${v} l`],
        tipp: `1 l = 1.000 ml. Rechne erst aus, wie viel Saft in die Gläser kommt.` }; }
    if (art === 1) { const w = pick([125, 200, 250, 500]), n = pick([4, 8, 12, 16, 20]); const kg = w * n; if (kg % 1000) return groessenSach();
      return { frage: `Der Kran hebt ${n} Paletten. Jede Palette wiegt ${w} kg. Wie viele Tonnen sind das zusammen?`, antwort: kg / 1000, einheit: "t", rechnung: `${w}*${n}/1000`, falsch: [kg / 100, kg / 10000 || kg / 100 + 1, kg / 1000 + 1, `${fmt(kg)} t`],
        tipp: `Rechne erst die Kilogramm aus. 1.000 kg sind eine Tonne.` }; }
    if (art === 2) { const h = pick([300, 320, 350, 400]), n = pick(h === 320 ? [5, 10] : h === 350 ? [2, 4, 6, 8] : [3, 4, 5, 6]); const v = (h * n) / 100;
      return { frage: `Jede Etage im Mega-Turm ist ${h / 100 === Math.floor(h / 100) ? h / 100 + " m" : Math.floor(h / 100) + " m " + (h % 100) + " cm"} hoch. Wie hoch sind ${n} Etagen?`, antwort: v, einheit: "m", rechnung: `${h}*${n}/100`, falsch: [`${fmt(h * n)} m`, v + 1, Math.floor(h / 100) * n, v - 1],
        tipp: `Rechne in Zentimetern: ${h} cm · ${n}. Dann wandle in Meter um.` }; }
    const a = r(2, 8) * 100 + pick([0, 50]), b = r(2, 8) * 100 + pick([0, 50]); const s = a + b;
    return { frage: `Fischer-Fritz verkauft am Vormittag ${fmt(a)} g Garnelen und am Nachmittag ${fmt(b)} g. Wie viel ist das zusammen?`, antwort: s, form: v => (v >= 1000 && v % 1000 ? `${Math.floor(v / 1000)} kg ${v % 1000} g` : v % 1000 === 0 ? `${v / 1000} kg` : `${v} g`), rechnung: `${a}+${b}`, re: "g",
      falsch: [s + 100, s - 100, s + 1000, s + 50 === a + b ? s + 200 : s + 50], tipp: `Addiere die Gramm. 1.000 g sind ein Kilogramm.` };
  }
  function kommaUmrechnen() {
    const u = pick([UMR[0], UMR[1], UMR[3], UMR[5], UMR[4]]);
    const klein = u.f === 100 ? pick([r(101, 999), r(10, 99)]) : pick([r(11, 99) * 10, r(1001, 9999), r(101, 999) * 10]);
    const gStr = fmt(klein / u.f);
    if (chance(0.5)) return { frage: `${u.satz(`${gStr} ${u.g}`)} Wie viele ${u.kw} sind das?`, antwort: klein, einheit: u.k, rechnung: `${klein}`,
      falsch: [klein * 10, Math.round(klein / 10) === klein / 10 ? klein / 10 : klein + u.f, u.f === 100 ? klein * 10 + 1 : Number(String(klein).replace(/0+$/, "")) || klein + 1, klein + u.f],
      tipp: `1 ${u.g} = ${fmt(u.f)} ${u.k}. Verschiebe das Komma um so viele Stellen nach rechts, wie ${fmt(u.f)} Nullen hat.` };
    return { frage: `Schreibe ${fmt(klein)} ${u.k} in ${u.gw} mit Komma.`, antwort: klein / u.f, einheit: u.g, rechnung: `${klein}/${u.f}`, falsch: [klein / u.f * 10, klein / u.f / 10, klein / (u.f === 100 ? 1000 : 100), Math.floor(klein / u.f) + (klein % u.f) / (u.f * 10)],
      tipp: `${fmt(u.f)} ${u.k} sind 1 ${u.g}. Teile durch ${fmt(u.f)}: Das Komma rutscht nach links.` };
  }
  function kommaRechnen() {
    const art = r(0, 2);
    if (art === 0) { const a = r(11, 39) * 100, b = r(1, 9) * 100 + r(1, 9) * 10; const s = a + b;
      return { frage: `Leon joggt am Strand ${fmt(a / 1000)} km. Dann läuft er noch ${b} m bis zur Jacht. Wie viele Kilometer sind das zusammen?`, antwort: s / 1000, einheit: "km", rechnung: `(${a}+${b})/1000`,
        falsch: [(a + b / 10) / 1000, a / 1000 + b / 100, (s + 100) / 1000, (a + b * 10) / 1000], tipp: `Schreibe beides in Metern: ${fmt(a / 1000)} km = ? m. Dann addieren und zurück in km.` }; }
    if (art === 1) { const a = r(11, 49) * 100, b = r(1, 9) * 100 + pick([0, 50]); const s = a + b;
      return { frage: `Fischer-Fritz verkauft ${fmt(a / 1000)} kg Garnelen und ${b} g Tintenfisch. Wie viele Kilogramm sind das zusammen?`, antwort: s / 1000, einheit: "kg", rechnung: `(${a}+${b})/1000`,
        falsch: [(a + b / 10) / 1000, a / 1000 + b / 100, (s + 100) / 1000, (a + b * 10) / 1000], tipp: `Schreibe beides in Gramm. 1 kg = 1.000 g. Dann addieren und zurück in kg.` }; }
    const zs = [150, 105, 15, 51]; const ziel = pick([0, 1]);
    const opts = ziel === 0 ? ["1,5 m", "1,05 m", "105 mm", "15 cm"] : ["2,5 kg", "2,05 kg", "250 g", "2.050 g"];
    return { frage: `Welche Angabe ist am größten?`, antwort: opts[0], falsch: opts.slice(1), pruef: "text", tipp: `Wandle alle Angaben in die kleinere Einheit um. Dann vergleiche.`, zs };
  }
  T.groessen = { name: "Längen, Gewichte, Liter", ab: 3, stufen: {
    1: [umrechnen, umrechnen],
    2: [gemischt, bruchGroesse, umrechnen],
    3: [groessenSach, groessenSach, gemischt],
    4: [kommaUmrechnen, kommaUmrechnen, bruchGroesse],
    5: [kommaRechnen, kommaRechnen, kommaUmrechnen]
  } };

  // -----------------------------------------------------------------------------------
  // Geld (€ und ct) → Kl. 5: Kommazahlen rechnen
  // -----------------------------------------------------------------------------------
  const WAREN = [["ein Eis am Strand", "Eis"], ["ein Saft in der Leon-Mall", "Säfte"], ["ein Burger bei Stamped Burger", "Burger"], ["ein Stück Pizza bei Pizza Leonardo", "Pizzastücke"], ["ein Fischbrötchen bei Fischer-Fritz", "Fischbrötchen"], ["eine Sushi-Rolle im Sushi-Restaurant", "Sushi-Rollen"]];
  const gr = s => s.charAt(0).toUpperCase() + s.slice(1);
  function geldEuroCent() {
    const e = r(1, 19), c = pick([r(1, 9), r(10, 99)]);
    const ct = e * 100 + c;
    if (chance(0.5)) return { frage: `Leon hat ${e} € und ${c} ct in der Tasche. Wie viele Cent sind das?`, antwort: ct, einheit: "ct", rechnung: `${e}*100+${c}`, falsch: [Number(`${e}${c}`), e * 100 + c * 10, e * 1000 + c, ct + 100],
      tipp: `1 € = 100 ct. Rechne erst die Euro in Cent um.` };
    return { frage: `Wie viel Euro sind ${fmt(ct)} ct?`, antwort: ct, form: eur, rechnung: `${ct}/100`, re: "€", falsch: [ct * 10, ct * 100, c < 10 ? e * 100 + c * 10 : ct + 100, Math.floor(ct / 10)],
      tipp: `100 ct sind 1 €. Die letzten zwei Ziffern sind die Cent.` };
  }
  function preisMal(lvl) {
    const [w, pl] = pick(WAREN); const preis = lvl <= 1 ? pick([150, 250, 200, 350, 120, 300, 450]) : pick([199, 275, 125, 345, 90, 260, 415, 180]);
    const n = r(2, lvl <= 1 ? 5 : 8), ans = preis * n;
    return { frage: `${gr(w)} kostet ${eur(preis)}. Leon kauft ${n} ${pl}. Wie viel muss er bezahlen?`, antwort: ans, form: eur, rechnung: `${preis}*${n}/100`, re: "€",
      falsch: [ans + 100, ans - 100, ans + 10, ans - 50, preis + n * 100], tipp: `Rechne in Cent: ${preis} ct · ${n}. Dann wieder in Euro umwandeln.` };
  }
  function rueckgeld(lvl) {
    const schein = pick(lvl <= 2 ? [500, 1000] : [1000, 2000, 5000]);
    const preis = r(Math.floor(schein * 0.15 / 10), Math.floor(schein * 0.9 / 10)) * 10 - pick([0, 1, 5]) ;
    const [w] = preis > 1000 ? pick([["eine Badehose in der Leon-Mall"], ["ein Sonnenschirm für den Strand"], ["ein Modell vom Lambo"], ["eine Taucherbrille für die Jacht"]]) : pick(WAREN); const rest = schein - preis;
    return { frage: `${gr(w)} kostet ${eur(preis)}. Leon bezahlt mit ${eur(schein).replace(",00", "")}. Wie viel Rückgeld bekommt er?`, antwort: rest, form: eur, rechnung: `(${schein}-${preis})/100`, re: "€",
      falsch: [ziffernDiff(schein, preis), rest + 100, rest - 10, rest + 10, schein + preis], tipp: `Ergänze von ${eur(preis)} bis ${eur(schein).replace(",00", "")}: erst bis zum nächsten vollen Euro, dann weiter.` };
  }
  function zweiPreise() {
    const a = r(15, 89) * 10 + pick([0, 5, 9]), b = r(9, 49) * 10 + pick([0, 5]); const s = a + b;
    return { frage: `Mama Yagmur kauft eine Pizza für ${eur(a)} und einen Saft für ${eur(b)}. Wie viel kostet das zusammen?`, antwort: s, form: eur, rechnung: `(${a}+${b})/100`, re: "€",
      falsch: [ohneUebertrag(a, b), s + 100, s - 10, s + 10, s - 100], tipp: `Addiere erst die Euro, dann die Cent. 100 ct sind 1 €.` };
  }
  function mehrschrittGeld() {
    const [w, pl] = pick(WAREN); const preis = r(12, 69) * 10, n = r(2, 4), schein = pick([2000, 5000]);
    if (preis * n >= schein) return mehrschrittGeld();
    const ans = schein - preis * n;
    return { frage: `${gr(w)} kostet ${eur(preis)}. Leon kauft ${n} ${pl} und bezahlt mit ${eur(schein).replace(",00", "")}. Wie viel Geld bekommt er zurück?`, antwort: ans, form: eur, rechnung: `(${schein}-${preis}*${n})/100`, re: "€",
      falsch: [preis * n, schein - preis, ans + 100, ans - 100 > 0 ? ans - 100 : ans + 50, ans + 10], tipp: `Zwei Schritte: Erst ausrechnen, was alles zusammen kostet. Dann vom bezahlten Betrag abziehen.` };
  }
  function geldTeilen() {
    const n = pick([2, 3, 4, 5]), pro = r(150, 1500); const ges = pro * n;
    return { frage: `${n} Freunde essen bei Pizza Leonardo. Die Rechnung ist ${eur(ges)}. Sie teilen gerecht. Wie viel zahlt jeder?`, antwort: pro, form: eur, rechnung: `${ges}/${n}/100`, re: "€",
      falsch: [pro + 10, pro - 10, pro * 10, pro + 100, ges - n], tipp: `Rechne in Cent: ${fmt(ges)} ct : ${n}. Dann zurück in Euro.` };
  }
  function geldVergleich() {
    const e = r(2, 19), c = r(1, 9) * 10 + r(1, 9);
    const ans = e * 100 + c;
    const opts = [`${fmt(ans)} ct`, `${e}${String(c)[1]} ct`, `${fmt(e * 1000 + c)} ct`, `${fmt(e * 100 + Math.floor(c / 10))} ct`];
    return { frage: `Welcher Betrag ist genau so viel wie ${eur(ans)}?`, antwort: opts[0], falsch: opts.slice(1), pruef: "text", tipp: `1 € = 100 ct. Wie viele Cent sind ${e} €? Dann die Cent dazu.` };
  }
  function kiloPreis() {
    const [w, kg] = pick([["0,5", 0.5], ["1,5", 1.5], ["2,5", 2.5], ["0,25", 0.25], ["0,75", 0.75], ["2", 2], ["3", 3]]);
    const preis = r(8, 32) * 40; const ans = Math.round(preis * kg);
    const was = pick(["Garnelen", "Tintenfisch", "Lachs"]);
    return { frage: `Bei Fischer-Fritz kostet 1 kg ${was} ${eur(preis)}. Mama Yagmur kauft ${w} kg. Wie viel muss sie bezahlen?`, antwort: ans, form: eur, rechnung: `${preis}*${kg}/100`, re: "€",
      falsch: [preis, ans * 10, ans + preis, ans + 100, Math.round(preis / kg)], tipp: kg < 1 ? `${w} kg ist ein Teil von 1 kg. Überlege: Die Hälfte? Ein Viertel? Drei Viertel?` : `Rechne den Preis für die ganzen Kilogramm und dann für den Rest.` };
  }
  function grosseRechnung() {
    const a = r(41, 99) * 100 + r(0, 9) * 10, b = r(5, 19) * 100 + r(0, 9) * 10; const s = a + b; const schein = 20000;
    if (chance(0.5)) return { frage: `Hüseyin tankt den Lambo für ${eur(a)} und lässt ihn für ${eur(b)} waschen. Er bezahlt mit 200 €. Wie viel bekommt er zurück?`, antwort: schein - s, form: eur, rechnung: `(${schein}-${a}-${b})/100`, re: "€",
      falsch: [s, schein - a, schein - s + 100, schein - s - 10, ziffernDiff(schein, s)], tipp: `Erst beide Beträge addieren, dann von 200 € abziehen.` };
    const tag = r(9, 19) * 10000 + pick([0, 5000]), d = r(3, 5), diesel = r(100, 400) * 100 + 50; const ges = tag * d + diesel;
    return { frage: `Die Jacht kostet ${eur(tag)} pro Tag. Leon mietet sie für ${d} Tage. Dazu kommt Diesel für ${eur(diesel)}. Wie viel kostet alles?`, antwort: ges, form: eur, rechnung: `(${tag}*${d}+${diesel})/100`, re: "€",
      falsch: [tag * d, tag + diesel, ges + 10000, ges - 50, ges + 100], tipp: `Erst den Preis für alle Tage ausrechnen. Dann den Diesel dazuzählen.` };
  }
  T.geld = { name: "Geld", ab: 3, stufen: {
    1: [geldEuroCent, () => preisMal(1), () => rueckgeld(1)],
    2: [() => rueckgeld(2), zweiPreise, () => preisMal(2), geldEuroCent],
    3: [mehrschrittGeld, () => rueckgeld(3), () => preisMal(3)],
    4: [geldTeilen, geldVergleich, mehrschrittGeld],
    5: [kiloPreis, grosseRechnung, geldTeilen]
  } };

  // -----------------------------------------------------------------------------------
  // Zeit: Uhrzeit, Zeitspannen, h/min/s
  // -----------------------------------------------------------------------------------
  function ankunft(lvl) {
    const h = r(8, 18), m = r(0, 11) * 5, start = h * 60 + m;
    const d = lvl <= 1 ? pick([15, 30, 45, 20, 40]) : pick([25, 35, 50, 55, 75, 85, 95, 105, 125]);
    const end = start + d;
    const was = pick(["Die Hochbahn", "Die Jacht", "Der Bus zur Leon-Mall", "Der Lastwagen mit den Ziegeln"]);
    return { frage: `${was} fährt um ${uhr(start)} los. Die Fahrt dauert ${dauer(d)}. Wann kommt ${was.startsWith("Der") ? "er" : "sie"} an?`, antwort: end, form: uhr, pruef: "uhr", rechnung: `${start}+${d}`,
      falsch: [end + 10, end - 10, end + 60, end - 60, end + 40], tipp: `Rechne erst bis zur nächsten vollen Stunde. Dann rechne den Rest dazu.` };
  }
  function umrechnenZeit(lvl) {
    const art = lvl <= 1 ? r(0, 1) : r(0, 3);
    if (art === 0) { const h = r(2, 9); return { frage: `Der Kran arbeitet ${h} Stunden ohne Pause. Wie viele Minuten sind das?`, antwort: h * 60, einheit: "min", rechnung: `${h}*60`, falsch: [h * 100, h * 60 + 60, h * 60 - 60, h * 10], tipp: `1 Stunde hat 60 Minuten.` }; }
    if (art === 1) { const m = r(2, 9); return { frage: `Bei Pizza Leonardo ist eine Pizza nach ${m} Minuten im Ofen fertig. Wie viele Sekunden sind das?`, antwort: m * 60, einheit: "s", rechnung: `${m}*60`, falsch: [m * 100, m * 60 + 60, m * 60 - 60, m * 10], tipp: `1 Minute hat 60 Sekunden.` }; }
    if (art === 2) { const h = r(1, 3), m = r(1, 11) * 5; const a = h * 60 + m;
      return { frage: `Der Bau vom Glasturm dauert ${h} h ${m} min. Wie viele Minuten sind das?`, antwort: a, einheit: "min", rechnung: `${h}*60+${m}`, falsch: [h * 100 + m, a + 10, a - 10, Number(`${h}${m}`) === a ? a + 60 : Number(`${h}${m}`)], tipp: `Rechne erst die Stunden in Minuten um. Dann zähle ${m} Minuten dazu.` }; }
    const [txt, v] = pick([["eine Viertelstunde", 15], ["eine halbe Stunde", 30], ["eine Dreiviertelstunde", 45], ["anderthalb Stunden", 90]]);
    return { frage: `Mama Yagmur sagt: „In ${txt} gibt es Essen.“ Wie viele Minuten sind das?`, antwort: v, einheit: "min", rechnung: `${v}`, falsch: [15, 30, 45, 90, 25, 75, 150].filter(x => x !== v), tipp: `Eine ganze Stunde hat 60 Minuten. Teile sie passend auf.` };
  }
  function zeitspanne(lvl) {
    const start = r(lvl <= 2 ? 8 : 6, lvl <= 2 ? 15 : 10) * 60 + r(1, 11) * 5;
    const d = lvl <= 2 ? r(8, 40) * 5 : r(40, 120) * 5;
    const end = start + d;
    const hm = t => Math.floor(t / 60) * 100 + (t % 60);
    const dez = hm(end) - hm(start); // typischer Fehler: wie mit Hunderterzahlen gerechnet
    const fehl = dez % 100 >= 60 ? `${Math.floor(dez / 100)} h ${dez % 100} min` : d + 40;
    const satz = pick([`Der Kran arbeitet von ${uhr(start)} bis ${uhr(end)}.`, `Leon spielt von ${uhr(start)} bis ${uhr(end)} am Strand.`, `Pizza Leonardo backt von ${uhr(start)} bis ${uhr(end)} Pizzen.`]);
    return { frage: `${satz} Wie lange ist das?`, antwort: d, form: v => (typeof v === "number" ? dauer(v) : v), pruef: "dauer", rechnung: `${d}`, re: "min",
      falsch: [fehl, d + 5, d - 5, d + 60, d - 60, d + 10], tipp: `Rechne in Schritten: erst bis zur vollen Stunde, dann die ganzen Stunden, dann die restlichen Minuten.` };
  }
  function minutenInStunden() {
    const d = r(13, 39) * 5;
    const f = [Math.floor(d / 100) * 60 + (d % 100), d + 60, d - 60 > 0 ? d - 60 : d + 120, d + 20];
    return { frage: `Das Segel-Hotel ist in ${d} Minuten fertig gebaut. Wie viele Stunden und Minuten sind das?`, antwort: d, form: dauer, pruef: "dauer", rechnung: `${d}`, re: "min", falsch: f, tipp: `60 Minuten sind 1 Stunde. Wie oft passt 60 in ${d}? Was bleibt übrig?` };
  }
  function sekunden() {
    const m = r(1, 4), s = r(1, 11) * 5; const a = m * 60 + s;
    return { frage: `Hüseyin fährt mit dem Lambo eine Runde in ${m} min ${s} s. Wie viele Sekunden sind das?`, antwort: a, einheit: "s", rechnung: `${m}*60+${s}`, falsch: [m * 100 + s, a + 10, a - 10, a + 60, Number(`${m}${s}`)], tipp: `1 Minute hat 60 Sekunden. Rechne die Minuten um und zähle ${s} s dazu.` };
  }
  function tageStunden() {
    const art = r(0, 2);
    if (art === 0) { const t = r(2, 5); return { frage: `Die Jacht ist ${t} Tage auf dem Meer. Wie viele Stunden sind das?`, antwort: t * 24, einheit: "h", rechnung: `${t}*24`, falsch: [t * 12, t * 60, t * 24 + 24, t * 20], tipp: `Ein Tag hat 24 Stunden.` }; }
    if (art === 1) return { frage: `Wie viele Stunden hat eine Woche?`, antwort: 168, einheit: "h", rechnung: `7*24`, falsch: [144, 170, 70, 192], tipp: `Eine Woche hat 7 Tage, jeder Tag hat 24 Stunden.` };
    return pick([{ frage: `Wie viele Minuten hat ein Tag?`, antwort: 1440, einheit: "min", rechnung: `24*60`, falsch: [2400, 1400, 1200, 144], tipp: `Ein Tag hat 24 Stunden. Jede Stunde hat 60 Minuten.` },
      { frage: `Wie viele Sekunden hat eine Stunde?`, antwort: 3600, einheit: "s", rechnung: `60*60`, falsch: [360, 6000, 3000, 600], tipp: `Eine Stunde hat 60 Minuten, jede Minute hat 60 Sekunden.` }]);
  }
  function mitternacht() {
    const start = r(20, 23) * 60 + r(0, 11) * 5, d = r(48, 108) * 5; const end = (start + d) % 1440;
    return { frage: `Die Jacht fährt um ${uhr(start)} los und kommt am nächsten Morgen um ${uhr(end)} an. Wie lange dauert die Fahrt?`, antwort: d, form: dauer, pruef: "dauer", rechnung: `${d}`, re: "min",
      falsch: [1440 - d, d + 60, d - 60, d + 30], tipp: `Rechne erst bis Mitternacht (0:00 Uhr). Dann rechne die Zeit danach dazu.` };
  }
  function dezimalStunden() {
    const [w, v] = pick([["0,5", 0.5], ["1,5", 1.5], ["2,5", 2.5], ["0,25", 0.25], ["0,75", 0.75], ["1,25", 1.25], ["2,75", 2.75], ["3,5", 3.5]]);
    const ans = v * 60; const ganz = Math.floor(v), komma = w.split(",")[1];
    return { frage: `Der Bauleiter sagt: „Der Turbo-Bau dauert ${w} Stunden.“ Wie viele Minuten sind das?`, antwort: ans, einheit: "min", rechnung: `${v}*60`, falsch: [ganz * 60 + Number(komma), v * 100, ans + 15, ans - 15 > 0 ? ans - 15 : ans + 30], tipp: `0,5 h ist eine halbe Stunde. 0,25 h ist eine Viertelstunde.` };
  }
  function rueckwaerts() {
    const end = r(10, 18) * 60 + r(0, 11) * 5, d = r(14, 50) * 5; const start = end - d;
    return { frage: `Die Jacht kommt um ${uhr(end)} im Hafen an. Die Fahrt hat ${dauer(d)} gedauert. Wann ist sie losgefahren?`, antwort: start, form: uhr, pruef: "uhr", rechnung: `${end}-${d}`, falsch: [end + d, start + 10, start - 10, start + 60, start + 20],
      tipp: `Rechne rückwärts: Ziehe erst die ganzen Stunden ab, dann die Minuten.` };
  }
  function mehrereBauten() {
    const n = r(2, 4), d = r(13, 23) * 5, start = r(7, 10) * 60 + r(0, 11) * 5; const end = start + n * d;
    return { frage: `Leon baut ${n} Gebäude nacheinander. Jedes dauert ${dauer(d)}. Er beginnt um ${uhr(start)}. Wann ist er fertig?`, antwort: end, form: uhr, pruef: "uhr", rechnung: `${start}+${n}*${d}`, falsch: [start + d, end + 60, end - 60, end + 10, end - 10],
      tipp: `Rechne zuerst die ganze Bauzeit aus: ${n}-mal ${dauer(d)}. Dann rechne von der Startzeit weiter.` };
  }
  function rundenZeit() {
    const s = r(65, 115), n = r(3, 6); const t = s * n;
    return { frage: `Der Lambo von Hüseyin braucht für eine Runde ${minSek(s)}. Wie lange dauern ${n} Runden?`, antwort: t, form: minSek, pruef: "dauer", re: "s", rechnung: `${s}*${n}`, falsch: [t + 60, t - 60, t + 10, Math.floor(s / 60) * n * 60 + (s % 60) * n % 60 === t % 60 ? t + 20 : Math.floor(s / 60) * n * 60 + ((s % 60) * n) % 60],
      tipp: `Rechne alles in Sekunden: 1 min = 60 s. Am Ende wieder in Minuten und Sekunden umwandeln.` };
  }
  T.uhrzeit = { name: "Zeit", ab: 2, stufen: {
    1: [() => ankunft(1), () => umrechnenZeit(1)],
    2: [() => zeitspanne(2), () => umrechnenZeit(2), () => ankunft(2)],
    3: [() => zeitspanne(3), minutenInStunden, sekunden, tageStunden],
    4: [mitternacht, dezimalStunden, rueckwaerts],
    5: [mehrereBauten, rundenZeit, dezimalStunden, tageStunden]
  } };

  // -----------------------------------------------------------------------------------
  // Fläche & Umfang (Einheitsquadrate) → Kl. 5: m², cm², dm², ha
  // -----------------------------------------------------------------------------------
  function flaecheFelder() {
    const a = r(3, 9), b = r(2, 8);
    return { frage: pick([`Dein Grundstück ist ${a} Felder lang und ${b} Felder breit. Wie viele Felder hat es?`, `Der Boden der Leon-Mall wird mit Platten belegt: ${a} Reihen mit je ${b} Platten. Wie viele Platten sind das?`]),
      antwort: a * b, rechnung: `${a}*${b}`, falsch: [2 * (a + b), a + b, a * b + a, a * b - b], tipp: `Fläche = Länge mal Breite. Stell dir die Reihen vor.` };
  }
  function umfang() {
    const a = r(4, 25), b = r(2, a - 1);
    if (chance(0.25)) return { frage: `Ein quadratischer Pool hat eine Seitenlänge von ${a} m. Wie viele Meter Zaun braucht man rundherum?`, antwort: 4 * a, einheit: "m", rechnung: `4*${a}`, falsch: [2 * a, a * a, 3 * a, 4 * a + 4], tipp: `Ein Quadrat hat 4 gleich lange Seiten. Gehe einmal ganz herum.` };
    return { frage: `Um einen Palmenpark (${a} m lang, ${b} m breit) kommt ein Zaun. Wie viele Meter Zaun braucht man?`, antwort: 2 * (a + b), einheit: "m", rechnung: `2*(${a}+${b})`, falsch: [a + b, a * b, 2 * a + b, a + 2 * b], tipp: `Umfang = einmal ganz außen herum: Länge + Breite + Länge + Breite.` };
  }
  function seiteGesucht() {
    const a = r(3, 12), b = r(2, 9);
    if (chance(0.5)) return { frage: `Ein Pool hat ${a * b} Felder. Er ist ${b} Felder breit. Wie viele Felder ist er lang?`, antwort: a, rechnung: `${a * b}/${b}`, falsch: [a * b - b, a + 1, a - 1, a * b + b], tipp: `Welche Zahl mal ${b} ergibt ${a * b}?` };
    return { frage: `Ein quadratischer Platz hat einen Umfang von ${4 * a} m. Wie lang ist eine Seite?`, antwort: a, einheit: "m", rechnung: `${4 * a}/4`, falsch: [2 * a, a + 2, 4 * a - 4, a - 1], tipp: `Ein Quadrat hat 4 gleiche Seiten. Teile den Umfang gerecht auf.` };
  }
  function lForm() {
    const a = r(5, 10), b = r(3, 7), c = r(2, 5), d = r(2, 6); const s = a * b + c * d;
    return { frage: `Die Leon-Mall steht auf zwei Rechtecken: Eins ist ${a} mal ${b} Felder groß, das andere ${c} mal ${d} Felder. Wie viele Felder sind es zusammen?`, antwort: s, rechnung: `${a}*${b}+${c}*${d}`,
      falsch: [(a + c) * (b + d), a * b * c * d === s ? s + 1 : a + b + c + d, a * b, s + c], tipp: `Rechne jede Fläche einzeln aus. Dann addiere.` };
  }
  function qm() {
    const a = r(4, 20), b = r(3, 15);
    return { frage: `Der Pool im Segel-Hotel ist ${a} m lang und ${b} m breit. Wie groß ist seine Fläche?`, antwort: a * b, einheit: "m²", rechnung: `${a}*${b}`, falsch: [`${2 * (a + b)} m`, `${a * b} m`, a + b, 2 * (a + b)], tipp: `Fläche = Länge · Breite. Die Einheit ist dann Quadratmeter (m²).` };
  }
  function flaechenEinheiten(lvl) {
    const L = lvl <= 4 ? [
      { frage: `Wie viele cm² sind 1 m²?`, antwort: 10000, falsch: [100, 1000, 100000], tipp: `1 m² ist ein Quadrat mit 100 cm Seitenlänge. Rechne 100 · 100.` },
      { frage: `Wie viele dm² sind ${"x"} m²?`, x: r(2, 9), f: 100, e: "dm²", tipp: `Bei Flächen ist die Umrechnungszahl 100: 1 m² = 100 dm².` },
      { frage: `Wie viele cm² sind ${"x"} dm²?`, x: r(2, 9), f: 100, e: "cm²", tipp: `Bei Flächen ist die Umrechnungszahl 100: 1 dm² = 100 cm².` },
      { frage: `Wie viele m² sind ${"x"} dm²?`, x: r(2, 9) * 100, f: 0.01, e: "m²", tipp: `100 dm² sind 1 m².` }
    ] : [
      { frage: `Wie viele m² sind 1 ha (Hektar)?`, antwort: 10000, falsch: [100, 1000, 100000], tipp: `1 ha ist ein Quadrat mit 100 m Seitenlänge.` },
      { frage: `Wie viele m² sind ${"x"} cm²?`, x: r(2, 9) * 10000, f: 0.0001, e: "m²", tipp: `1 m² = 10.000 cm².` },
      { frage: `Wie viele m² sind ${"x"} a (Ar)?`, x: r(2, 9), f: 100, e: "m²", tipp: `1 a ist ein Quadrat mit 10 m Seitenlänge.` }
    ];
    const t = pick(L);
    if (t.antwort) return { frage: t.frage, antwort: t.antwort, falsch: t.falsch, rechnung: `${t.antwort}`, tipp: t.tipp };
    const ans = Math.round(t.x * t.f * 10000) / 10000;
    return { frage: t.frage.replace("x", fmt(t.x)), antwort: ans, einheit: t.e, rechnung: `${t.x}*${t.f}`, falsch: [ans * 10, ans / 10, ans * 100, ans / 100].filter(v => Number.isInteger(v) || ans < 1), tipp: t.tipp };
  }
  function fliesen() {
    const s = pick([10, 20, 25, 50]); const n = 10000 / (s * s);
    return { frage: `Eine Fliese ist ${s} cm lang und ${s} cm breit. Wie viele Fliesen braucht man für 1 m²?`, antwort: n, rechnung: `10000/(${s}*${s})`, falsch: [100 / s, 4 * (100 / s), n * 2, n + 10].map(Math.round), tipp: `Wie viele Fliesen passen in eine Reihe von 1 m Länge? Und wie viele solche Reihen passen auf 1 m Breite?` };
  }
  function hektar() {
    const [l, b] = pick([[200, 50], [250, 40], [500, 20], [100, 100], [400, 50], [500, 40], [200, 150]]); const ha = (l * b) / 10000;
    return { frage: `Der Strand ist ${l} m lang und ${b} m breit. Wie viele Hektar (ha) ist er groß?`, antwort: ha, einheit: "ha", rechnung: `${l}*${b}/10000`, falsch: [ha * 10, ha * 100, (l * b) / 1000, ha + 1], tipp: `Rechne erst die Fläche in m² aus. 10.000 m² sind ein Hektar.` };
  }
  function lFormQm() {
    const a = r(8, 20), b = r(5, 12), c = r(3, Math.min(7, a - 3)), d = r(2, Math.min(6, b - 2)); const s = a * b - c * d;
    return { frage: `Der Garten vom Palmen-Palast ist ${a} m lang und ${b} m breit. In der Ecke steht ein Pavillon mit ${c} m mal ${d} m. Wie viele m² bleiben für Rasen?`, antwort: s, einheit: "m²", rechnung: `${a}*${b}-${c}*${d}`,
      falsch: [a * b, a * b + c * d, s + c, 2 * (a + b) - 2 * (c + d)], tipp: `Ganze Fläche minus die Fläche vom Pavillon.` };
  }
  T.flaeche = { name: "Fläche & Umfang", ab: 2, stufen: {
    1: [flaecheFelder, flaecheFelder, () => { const a = r(3, 9); return { frage: `Ein quadratischer Platz ist ${a} Platten lang und ${a} Platten breit. Wie viele Platten liegen darauf?`, antwort: a * a, rechnung: `${a}*${a}`, falsch: [2 * a, 4 * a, a * a + a, a * a - 1], tipp: `Reihen mal Platten pro Reihe.` }; }],
    2: [umfang, umfang, seiteGesucht],
    3: [lForm, seiteGesucht, umfang],
    4: [qm, qm, () => flaechenEinheiten(4)],
    5: [fliesen, hektar, lFormQm, () => flaechenEinheiten(5)]
  } };

  // -----------------------------------------------------------------------------------
  // Brüche (Anteile ½ ¼ ¾ ⅓ ⅕ 1/10) → Kl. 5: erweitern, kürzen, vergleichen
  // -----------------------------------------------------------------------------------
  const NENNER = { 2: "Hälfte", 3: "Drittel", 4: "Viertel", 5: "Fünftel", 8: "Achtel", 10: "Zehntel" };
  function anteilVon(lvl) {
    const d = lvl <= 1 ? pick([2, 4]) : pick([3, 5, 10]);
    const q = r(2, lvl <= 1 ? 15 : 25), total = q * d;
    const teil = d === 2 ? "Die Hälfte" : `Ein ${NENNER[d]}`;
    const satz = pick([
      `Im Mega-Turm gibt es ${total} Fenster. ${teil} (1/${d}) davon leuchtet. Wie viele Fenster leuchten?`,
      `Am Strand stehen ${total} Palmen. ${teil} (1/${d}) davon bekommt heute Wasser. Wie viele Palmen sind das?`,
      `Leon hat ${total} Muscheln gesammelt. ${teil} (1/${d}) davon ist rosa. Wie viele Muscheln sind rosa?`,
      `Auf der Jacht sind ${total} Gäste. ${teil} (1/${d}) davon springt ins Meer. Wie viele Gäste springen ins Meer?`
    ]);
    return { frage: satz, antwort: q, rechnung: `${total}/${d}`,
      falsch: [q + 1, q - 1, total - q, total * d, d === 4 ? total / 2 : q * 2], tipp: `${teil} von ${total} heißt: ${total} durch ${d} teilen.` };
  }
  function anteilGroesse() {
    const [txt, d, ganz, e, wert] = pick([["Ein Viertel von 1 Stunde", 4, "1 h", "min", 60], ["Ein Fünftel von 1 kg", 5, "1 kg", "g", 1000], ["Ein Zehntel von 1 m", 10, "1 m", "cm", 100], ["Ein Drittel von 1 Stunde", 3, "1 h", "min", 60], ["Ein Zehntel von 1 l", 10, "1 l", "ml", 1000], ["Ein Fünftel von 1 m", 5, "1 m", "cm", 100]]);
    const ans = wert / d;
    return { frage: `Wie viel ist ${txt.charAt(0).toLowerCase() + txt.slice(1)}?`, antwort: ans, einheit: e, rechnung: `${wert}/${d}`, falsch: [ans * 10, ans / 10, wert / (d + 1) === Math.round(wert / (d + 1)) ? wert / (d + 1) : ans + 5, ans * 2, d * 10], tipp: `${ganz} = ${fmt(wert)} ${e}. Teile durch ${d}.` };
  }
  function dreiViertel() {
    const [z, n, w] = pick([[3, 4, "drei Viertel"], [2, 3, "zwei Drittel"], [2, 5, "zwei Fünftel"], [3, 10, "drei Zehntel"], [3, 5, "drei Fünftel"]]);
    const q = r(3, 15), total = q * n, ans = q * z;
    return { frage: `Von ${total} Palmen sind schon ${w} (${z}/${n}) gepflanzt. Wie viele Palmen sind das?`, antwort: ans, rechnung: `${total}/${n}*${z}`, falsch: [q, total * z, total - z, total - ans, ans + q], tipp: `Erst 1/${n} ausrechnen: ${total} : ${n}. Dann mal ${z}.` };
  }
  const bStr = (z, n) => `${z}/${n}`;
  function welcherAnteil() {
    const n = pick([4, 5, 6, 8, 10]); let k; do { k = r(1, n - 1); } while (ggt(k, n) !== 1);
    const f = [bStr(n - k, n), bStr(k, n - k), bStr(n, k), bStr(k, n + k)];
    return { frage: `Die Pizza von Pizza Leonardo hat ${n} gleich große Stücke. Leon isst ${k} ${k === 1 ? "Stück" : "Stücke"}. Welcher Bruchteil der Pizza ist das?`, antwort: bStr(k, n), falsch: f, pruef: "bruch", rechnung: `${k}/${n}`,
      tipp: `Der Nenner (unten) sagt, in wie viele Stücke die Pizza geteilt ist. Der Zähler (oben) sagt, wie viele Stücke Leon isst.` };
  }
  function kuerzen() {
    let z, n; do { n = r(2, 10); z = r(1, n - 1); } while (ggt(z, n) !== 1);
    const f = r(2, 6); const Z = z * f, N = n * f;
    const fs = [bStr(z, N), bStr(Z, n), bStr(z + 1, n), bStr(z, n + 1), bStr(n, z)];
    return { frage: `Leon hat ${Z}/${N} der Pizza gegessen. Kürze den Bruch so weit wie möglich.`, antwort: bStr(z, n), falsch: fs, pruef: "bruch", rechnung: `${Z}/${N}`, tipp: `Suche die größte Zahl, durch die Zähler und Nenner beide teilbar sind. Teile beide durch diese Zahl.` };
  }
  function erweitern() {
    let z, n; do { n = r(2, 9); z = r(1, n - 1); } while (ggt(z, n) !== 1);
    const f = r(2, 6);
    return { frage: `Erweitere ${z}/${n} mit ${f}.`, antwort: bStr(z * f, n * f), falsch: [bStr(z * f, n), bStr(z, n * f), bStr(z + f, n + f), bStr(z * f, n + f)], pruef: "bruch", rechnung: `${z}/${n}`, tipp: `Erweitern heißt: Zähler und Nenner mit derselben Zahl malnehmen.` };
  }
  function gleichwertig() {
    let z, n; do { n = r(2, 6); z = r(1, n - 1); } while (ggt(z, n) !== 1);
    const f = r(2, 4);
    const f1 = [bStr(z * f, n * f + 1), bStr(z + f, n + f), bStr(z * f, n), bStr(z, n * f), bStr(n * f, z * f)].filter(s => { const [a, b] = s.split("/").map(Number); return a * n !== b * z; });
    return { frage: `Welcher Bruch ist genauso groß wie ${z}/${n}?`, antwort: bStr(z * f, n * f), falsch: f1, pruef: "bruch", rechnung: `${z}/${n}`, tipp: `Gleich große Brüche entstehen, wenn man Zähler und Nenner mit derselben Zahl malnimmt.` };
  }
  function bruchVergleich() {
    const pool = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [1, 6], [5, 6], [1, 8], [3, 8], [5, 8], [7, 8], [1, 10], [3, 10], [7, 10], [9, 10]];
    let wahl; do { wahl = shuffle(pool.slice()).slice(0, 4); } while (new Set(wahl.map(([a, b]) => a / b)).size < 4);
    const max = chance(0.6); const ziel = wahl.reduce((m, x) => ((max ? x[0] / x[1] > m[0] / m[1] : x[0] / x[1] < m[0] / m[1]) ? x : m));
    return { frage: `Vier Freunde essen Pizza. Wer den ${max ? "größten" : "kleinsten"} Anteil isst, hat ${max ? "am meisten" : "am wenigsten"} gegessen. Welcher Bruch ist am ${max ? "größten" : "kleinsten"}?`, antwort: bStr(...ziel), falsch: wahl.filter(x => x !== ziel).map(x => bStr(...x)), pruef: "bruch", rechnung: `${ziel[0]}/${ziel[1]}`,
      tipp: `Mach die Brüche gleichnamig (gleicher Nenner) oder stell dir die Pizzastücke vor.` };
  }
  function werIsstMehr() {
    const paare = [[[3, 8], [1, 4]], [[1, 3], [1, 4]], [[2, 5], [1, 2]], [[3, 4], [5, 8]], [[2, 3], [3, 4]], [[1, 2], [3, 6]], [[2, 4], [4, 8]], [[3, 10], [1, 5]]];
    const [l, h] = pick(paare); const vl = l[0] / l[1], vh = h[0] / h[1];
    const ans = vl > vh ? "Leon" : vl < vh ? "Hüseyin" : "Beide gleich viel";
    return { frage: `Leon isst ${bStr(...l)} einer Pizza, Hüseyin ${bStr(...h)} einer gleich großen Pizza. Wer isst mehr?`, antwort: ans, falsch: ["Leon", "Hüseyin", "Beide gleich viel", "Kann man nicht sagen"].filter(x => x !== ans), pruef: "text",
      tipp: `Bringe beide Brüche auf denselben Nenner. Dann vergleiche die Zähler.` };
  }
  function gleichnamigPlus() {
    const n = pick([5, 6, 8, 10, 12]); const a = r(1, n - 2), b = r(1, n - 1 - a);
    const s = a + b; const g = ggt(s, n);
    return { frage: `Leon isst ${a}/${n} vom Kuchen, Mama Yagmur ${b}/${n}. Wie viel essen sie zusammen?`, antwort: bStr(s, n), falsch: [bStr(s, 2 * n), bStr(a * b, n), bStr(s + 1, n), bStr(s, n + 1)].filter(x => { const [p, q] = x.split("/").map(Number); return p * n !== q * s; }), pruef: "bruch", rechnung: `${s}/${n}`,
      tipp: `Bei gleichen Nennern addierst du nur die Zähler. Der Nenner bleibt gleich.`, g };
  }
  function anteilGross() {
    const [z, n] = pick([[3, 5], [2, 5], [3, 4], [3, 10], [7, 10], [5, 8], [2, 3]]);
    const ganz = pick(n === 8 ? [8, 16, 24] : n === 3 ? [3, 6, 9, 12] : [2, 3, 4, 5]); const m = ganz * 1000; const ans = (m / n) * z;
    if (!Number.isInteger(ans)) return anteilGross();
    return { frage: `Der Strand ist ${ganz} km lang. ${z}/${n} davon sind schon sauber gemacht. Wie viele Meter sind das?`, antwort: ans, einheit: "m", rechnung: `${m}/${n}*${z}`, falsch: [m / n, ans * 10, ans / 10, m - ans], tipp: `Rechne die km in m um. Dann erst 1/${n} ausrechnen und mal ${z} nehmen.` };
  }
  function wieVieleAchtel() {
    const [z, n, N] = pick([[3, 4, 8], [1, 2, 8], [2, 3, 6], [3, 5, 10], [1, 4, 12], [2, 5, 10], [5, 6, 12]]); const ans = (z * N) / n;
    return { frage: `Wie viele ${N === 8 ? "Achtel" : N === 6 ? "Sechstel" : N === 10 ? "Zehntel" : "Zwölftel"} sind ${z}/${n}?`, antwort: ans, rechnung: `${z}*${N}/${n}`, falsch: [z, ans + 1, ans - 1 > 0 ? ans - 1 : ans + 2, N - ans === ans ? ans + 3 : N - ans], tipp: `Erweitere ${z}/${n} so, dass unten ${N} steht.` };
  }
  T.brueche = { name: "Brüche", ab: 3, stufen: {
    1: [() => anteilVon(1), () => anteilVon(1)],
    2: [() => anteilVon(2), anteilGroesse],
    3: [dreiViertel, welcherAnteil, anteilGroesse],
    4: [kuerzen, erweitern, gleichwertig, wieVieleAchtel],
    5: [bruchVergleich, werIsstMehr, gleichnamigPlus, anteilGross]
  } };

  // -----------------------------------------------------------------------------------
  // Geometrie: Körper, Symmetrie, rechter Winkel → Kl. 5: Maßstab, Winkelarten
  // -----------------------------------------------------------------------------------
  const KOERPER = [["Würfel", 8, 12, 6], ["Quader", 8, 12, 6], ["quadratische Pyramide", 5, 8, 5], ["Dreiecksprisma", 6, 9, 5]];
  function koerper() {
    const [k, e, ka, f] = pick(KOERPER); const [was, v] = pick([["Ecken", e], ["Kanten", ka], ["Flächen", f]]);
    const form = { "Würfel": "eines Würfels", "Quader": "eines Quaders", "quadratische Pyramide": "einer quadratischen Pyramide", "Dreiecksprisma": "eines Dreiecksprismas" }[k];
    return { frage: `Der Bauleiter zeigt dir einen Baustein in Form ${form}. Wie viele ${was} hat dieser Körper?`,
      antwort: v, falsch: [4, 5, 6, 8, 9, 12, 10].filter(x => x !== v), pruef: "text", tipp: was === "Ecken" ? `Ecken sind die Spitzen. Zähle oben und unten.` : was === "Kanten" ? `Kanten sind die Linien, wo zwei Flächen aneinanderstoßen. Zähle oben, unten und an der Seite.` : `Zähle: oben, unten, vorne, hinten, links, rechts …` };
  }
  function symmetrieBuchstabe() {
    const sym = ["A", "H", "M", "T", "U", "V", "W", "X", "O", "Y", "I"], un = ["F", "G", "J", "L", "N", "P", "Q", "R", "S", "Z"];
    const nicht = chance(0.4);
    const ans = nicht ? pick(un) : pick(sym); const f = shuffle((nicht ? sym : un).slice()).slice(0, 3);
    return { frage: `Leon baut Leuchtbuchstaben für die Leon-Mall. Welcher Buchstabe ist ${nicht ? "NICHT " : ""}achsensymmetrisch?`, antwort: ans, falsch: f, pruef: "text", tipp: `Stell dir einen Spiegel in der Mitte vor. Sind beide Hälften gleich?` };
  }
  function symmetrieAchsen() {
    const [form, v] = pick([["ein Quadrat", 4], ["ein Rechteck (kein Quadrat)", 2], ["ein gleichseitiges Dreieck", 3], ["ein regelmäßiges Sechseck", 6], ["ein gleichschenkliges Dreieck (nicht gleichseitig)", 1]]);
    return { frage: `Wie viele Symmetrieachsen hat ${form}?`, antwort: v, falsch: [0, 1, 2, 3, 4, 6, 8].filter(x => x !== v), null: true, pruef: "text", tipp: `Falte die Form in Gedanken. Bei jeder Faltlinie, bei der beide Hälften genau aufeinanderliegen, hast du eine Achse.` };
  }
  function rechterWinkel() {
    if (chance(0.5)) { const ans = pick(["3:00 Uhr", "9:00 Uhr"]); const f = shuffle(["6:00 Uhr", "12:00 Uhr", "4:00 Uhr", "1:00 Uhr", "5:00 Uhr", "7:00 Uhr"]).slice(0, 3);
      return { frage: `Die Uhr am Mega-Turm: Um wie viel Uhr bilden der große und der kleine Zeiger einen rechten Winkel?`, antwort: ans, falsch: f, pruef: "text", tipp: `Ein rechter Winkel sieht aus wie eine Ecke von einem Blatt Papier. Der große Zeiger steht auf der 12.` }; }
    const [form, v] = pick([["ein Rechteck", 4], ["ein Quadrat", 4], ["ein rechtwinkliges Dreieck", 1], ["eine Fläche eines Würfels", 4]]);
    return { frage: `Wie viele rechte Winkel hat ${form}?`, antwort: v, falsch: [0, 1, 2, 3, 4, 8].filter(x => x !== v), null: true, pruef: "text", tipp: `Prüfe jede Ecke mit einem Geodreieck oder einer Papierecke.` };
  }
  function wuerfelAugen() {
    const x = r(1, 6);
    return { frage: `Auf einem Spielwürfel ergeben gegenüberliegende Seiten zusammen immer 7. Oben liegt eine ${x}. Welche Zahl liegt unten?`, antwort: 7 - x, falsch: [1, 2, 3, 4, 5, 6].filter(v => v !== 7 - x && v !== x), pruef: "text", tipp: `Welche Zahl musst du zu ${x} dazuzählen, damit 7 herauskommt?` };
  }
  function kantenmodell() {
    if (chance(0.5)) { const a = r(5, 25); return { frage: `Leon baut ein Kantenmodell von einem Würfel aus Strohhalmen. Jede Kante ist ${a} cm lang. Wie viel Strohhalm braucht er insgesamt?`, antwort: 12 * a, einheit: "cm", rechnung: `12*${a}`, falsch: [6 * a, 8 * a, 4 * a, 12 * a + a], tipp: `Zähle zuerst, wie viele Kanten ein Würfel hat.` }; }
    const n = r(2, 4); return { frage: `Ein großer Würfel aus Sandsteinen hat an jeder Kante ${n} kleine Würfel. Wie viele kleine Würfel sind es insgesamt?`, antwort: n ** 3, rechnung: `${n}**3`, falsch: [n * n, 3 * n, 6 * n, n ** 3 + n], tipp: `Rechne erst eine Schicht aus: ${n} · ${n}. Dann gibt es ${n} Schichten.` };
  }
  const MASSTAB = [[100, "m", 100], [1000, "m", 100], [10000, "km", 100000], [50000, "km", 100000], [500, "m", 100], [25000, "km", 100000]];
  function massstab() {
    const [M, e, f] = pick(MASSTAB);
    let p, real; let guard = 0;
    do { p = r(2, 15); real = (p * M) / f; } while (!Number.isInteger(real * 10) && guard++ < 50);
    const andere = e === "m" ? "cm" : "m"; const andereWert = e === "m" ? real * 100 : real * 1000;
    return { frage: `Auf dem Bauplan im Maßstab 1 : ${fmt(M)} ist eine Strecke ${p} cm lang. Wie lang ist sie in Wirklichkeit?`, antwort: real, einheit: e, rechnung: `${p}*${M}/${f}`, re: e,
      falsch: [real * 10, real / 10, `${fmt(real)} ${andere}`, `${fmt(p * M)} ${e}`, `${fmt(andereWert / 10)} ${andere}`], tipp: `1 cm auf dem Plan sind ${fmt(M)} cm in Wirklichkeit. Rechne ${p} · ${fmt(M)} cm und wandle dann um.` };
  }
  function massstabRueck() {
    const [M, real, e] = pick([[100, r(3, 20), "m"], [500, r(1, 9) * 5, "m"], [1000, r(2, 15) * 10, "m"], [10000, r(1, 9), "km"], [50000, r(1, 9) * 5, "km"]]);
    const cm = e === "m" ? real * 100 : real * 100000; const p = cm / M;
    if (!Number.isInteger(p * 10)) return massstabRueck();
    return { frage: `Die Strandpromenade ist in Wirklichkeit ${real} ${e} lang. Wie lang ist sie auf einer Karte im Maßstab 1 : ${fmt(M)}?`, antwort: p, einheit: "cm", rechnung: `${cm}/${M}`, re: "cm",
      falsch: [p * 10, p / 10, `${fmt(p)} mm`, `${fmt(p)} m`], tipp: `Wandle zuerst in cm um. Dann teile durch ${fmt(M)}.` };
  }
  function winkelArt() {
    const arten = [["spitzer Winkel", () => r(10, 85)], ["rechter Winkel", () => 90], ["stumpfer Winkel", () => r(95, 175)], ["gestreckter Winkel", () => 180], ["überstumpfer Winkel", () => r(190, 350)]];
    const [name, gen] = pick(arten); const w = gen();
    return { frage: `Der Kran auf der Baustelle dreht seinen Arm um ${w}°. Was für ein Winkel ist das?`, antwort: name, falsch: shuffle(arten.filter(a => a[0] !== name).map(a => a[0])).slice(0, 3), pruef: "text",
      tipp: `Spitz: kleiner als 90°. Recht: genau 90°. Stumpf: zwischen 90° und 180°. Gestreckt: 180°. Überstumpf: mehr als 180°.` };
  }
  function linien() {
    const L = [
      ["Strecke", "Eine Linie mit Anfangspunkt und Endpunkt heißt …"],
      ["Gerade", "Eine Linie ohne Anfang und ohne Ende heißt …"],
      ["Strahl", "Eine Linie mit Anfangspunkt, aber ohne Ende heißt …"]
    ];
    const [ans, q] = pick(L);
    return { frage: `Der Bauleiter zeichnet Linien auf den Bauplan. ${q}`, antwort: ans, falsch: ["Strecke", "Gerade", "Strahl", "Kurve"].filter(x => x !== ans), pruef: "text", tipp: `Ein Laserstrahl beginnt an der Lampe und geht immer weiter. Ein Lineal hat zwei Enden.` };
  }
  function uhrWinkel() {
    const h = pick([1, 2, 4, 5, 7, 8, 10, 11, 3, 9]); const w = Math.min(h, 12 - h) * 30;
    return { frage: `Wie groß ist der kleinere Winkel zwischen den Uhrzeigern um ${h}:00 Uhr?`, antwort: w, einheit: "°", rechnung: `${Math.min(h, 12 - h)}*30`, falsch: [h * 5, w + 30, w - 30 > 0 ? w - 30 : w + 60, 360 - w, h * 10].filter(v => v > 0), tipp: `Ein ganzer Kreis ist ein Vollwinkel. Teile ihn durch 12, dann kennst du den Winkel von einer Zahl zur nächsten.` };
  }
  function quaderKanten() {
    const a = r(4, 12), b = r(3, 10), c = r(2, 8);
    return { frage: `Ein Quader-Gerüst für den Kran ist ${a} m lang, ${b} m breit und ${c} m hoch. Wie viele Meter Stangen braucht man für alle Kanten?`, antwort: 4 * (a + b + c), einheit: "m", rechnung: `4*(${a}+${b}+${c})`, falsch: [a + b + c, 2 * (a + b + c), 12 * a, a * b * c], tipp: `Ein Quader hat 12 Kanten: je 4 gleich lange in jede Richtung.` };
  }
  T.geometrie = { name: "Geometrie", ab: 4, stufen: {
    1: [koerper, koerper, rechterWinkel],
    2: [symmetrieBuchstabe, symmetrieAchsen, rechterWinkel],
    3: [wuerfelAugen, kantenmodell, symmetrieAchsen, koerper],
    4: [massstab, winkelArt, linien],
    5: [massstabRueck, uhrWinkel, quaderKanten, massstab]
  } };

  // -----------------------------------------------------------------------------------
  // Muster & Zahlenfolgen → Kl. 5: Quadrat-/Zweierpotenzen, negative Zahlen, Kommazahlen
  // -----------------------------------------------------------------------------------
  function folgeRoh(z, next, tipp, opts) {
    const o = opts || {};
    const dez = z.some(x => !Number.isInteger(x));
    const show = dez ? z.map(x => fmt(x)).join("; ") : zahlen(z);
    const d = z[z.length - 1] - z[z.length - 2];
    return Object.assign({ frage: `${o.satz || "Wie geht die Zahlenfolge weiter?"} ${show}; …`, antwort: next, rechnung: `${next}`,
      falsch: [next + d, next - 1, next + 1, z[z.length - 1] + (d > 0 ? d + 1 : d - 1), next * 2, next + (dez ? 0.5 : 10)], tipp }, o.extra || {});
  }
  function folgePlus(lvl) {
    const d = lvl <= 1 ? r(3, 25) : pick([r(11, 99) * 10, r(2, 9) * 250, r(2, 9) * 1500]); const s = lvl <= 1 ? r(5, 200) : r(10, 900) * 10;
    const minus = chance(0.4); const z = [];
    for (let i = 0; i < 5; i++) z.push(minus ? s + (4 - i) * d + d : s + i * d);
    const next = minus ? z[4] - d : z[4] + d;
    return folgeRoh(z, next, `Schau, um wie viel sich die Zahlen jedes Mal ${minus ? "verkleinern" : "vergrößern"}.`, { satz: pick(["Wie geht die Zahlenfolge weiter?", "Der Kran stapelt Steine nach einem Muster. Welche Zahl kommt als Nächstes?"]) });
  }
  function folgeMal2() { const s = r(2, 12); const z = [s, s * 2, s * 4, s * 8, s * 16]; return folgeRoh(z, s * 32, `Vergleiche jede Zahl mit der vorherigen. Wird sie größer durch Plus oder durch Mal?`); }
  function folgeWechsel() {
    const a = r(4, 12), b = r(1, a - 1), s = r(10, 60); const z = [s]; for (let i = 1; i < 6; i++) z.push(i % 2 ? z[i - 1] + a : z[i - 1] - b);
    const next = z[5] + a; return folgeRoh(z, next, `Hier wechseln sich zwei Rechenschritte ab. Schau dir die Sprünge genau an.`, { extra: { falsch: [z[5] - b, next + 1, next - 1, z[5] + a - b, next + b] } });
  }
  function folgeWachsend() {
    const s = r(1, 20), st = r(1, 3); const z = [s]; for (let i = 1; i < 5; i++) z.push(z[i - 1] + st * i);
    const next = z[4] + st * 5; return folgeRoh(z, next, `Schau auf die Abstände zwischen den Zahlen. Sie bleiben nicht gleich.`, { extra: { falsch: [z[4] + st * 4, next + 1, next - 1, next + st, z[4] + st * 6] } });
  }
  function fensterMuster() {
    const a = r(2, 6), d = r(2, 5), n = r(6, 12); const ans = a + (n - 1) * d;
    return { frage: `Im 1. Stock vom Mega-Turm gibt es ${a} Fenster. In jedem Stock darüber sind es ${d} Fenster mehr. Wie viele Fenster hat der ${n}. Stock?`, antwort: ans, rechnung: `${a}+(${n}-1)*${d}`, falsch: [a + n * d, ans - d, n * d, ans + 1],
      tipp: `Vom 1. bis zum ${n}. Stock kommen ${n - 1}-mal ${d} Fenster dazu, nicht ${n}-mal.` };
  }
  function folgeQuadrat() { const s = r(1, 6); const z = [0, 1, 2, 3, 4].map(i => (s + i) ** 2); return folgeRoh(z, (s + 5) ** 2, `Das sind besondere Zahlen: 1 · 1, 2 · 2, 3 · 3 … Welche ist es hier?`); }
  function folgeFibo() { const a = r(1, 5), b = r(a + 1, 8); const z = [a, b]; for (let i = 2; i < 6; i++) z.push(z[i - 1] + z[i - 2]); return folgeRoh(z, z[4] + z[5], `Schau dir immer zwei Zahlen nebeneinander an. Was ergibt die nächste?`, { extra: { falsch: [z[5] + (z[5] - z[4]), z[5] * 2, z[4] + z[5] + 1, z[4] + z[5] - 1] } }); }
  function folgeMal3() { const s = r(1, 5); const z = [s, s * 3, s * 9, s * 27]; return folgeRoh(z, s * 81, `Mit welcher Zahl wird jedes Mal malgenommen?`); }
  function stelleN() {
    const d = r(3, 12), n = pick([10, 20, 25, 50, 100]);
    return { frage: `Die Zahlenfolge ${zahlen([d, 2 * d, 3 * d, 4 * d])}; … geht immer so weiter. Welche Zahl steht an der ${n}. Stelle?`, antwort: n * d, rechnung: `${n}*${d}`, falsch: [(n - 1) * d, (n + 1) * d, n + d, n * d + 1], tipp: `An der 1. Stelle steht 1 · ${d}, an der 2. Stelle 2 · ${d} …` };
  }
  function folgeZweierpot() { const k = r(0, 4); const z = [0, 1, 2, 3, 4].map(i => 2 ** (k + i)); return folgeRoh(z, 2 ** (k + 5), `Jede Zahl ist das Doppelte der vorherigen.`); }
  function folgeNegativ() {
    const d = r(2, 7), s = r(5, 15); const z = [0, 1, 2, 3, 4].map(i => s - i * d); const next = s - 5 * d;
    if (next >= 0) return folgeNegativ();
    return folgeRoh(z, next, `Die Folge wird immer um ${d} kleiner. Unter 0 geht es mit Minuszahlen weiter.`, { extra: { neg: true, null: true, falsch: [-next, next + d, next - 1, next + 1, next - d] } });
  }
  function folgeKomma() {
    const d = pick([0.25, 0.5, 0.75, 1.5, 0.2, 0.3]), s = pick([0.5, 1, 1.25, 2, 0.1]); const z = [0, 1, 2, 3, 4].map(i => Math.round((s + i * d) * 100) / 100); const next = Math.round((s + 5 * d) * 100) / 100;
    return folgeRoh(z, next, `Rechne den Abstand zwischen zwei Zahlen aus. Denk an Geld: 0,25 € sind 25 ct.`, { extra: { schritt: d, falsch: [Math.round((next + d) * 100) / 100, Math.round((next - d / 2) * 100) / 100, Math.round((next + 0.1) * 100) / 100, Math.round((z[4] + d * 10) * 100) / 100] } });
  }
  function folgeHalb() { const s = pick([3, 5, 7, 9, 11, 13]) * 16; const z = [s, s / 2, s / 4, s / 8]; return folgeRoh(z, s / 16, `Wie verändert sich jede Zahl? Wird sie kleiner durch Minus oder durch Geteilt?`, { extra: { falsch: [s / 8 - s / 16 * 0 - 2, s / 32 * 3, s / 16 + 1, s / 8 - (s / 4 - s / 8)].filter(v => v > 0 && Number.isInteger(v)) } }); }
  T.muster = { name: "Muster & Folgen", ab: 2, stufen: {
    1: [() => folgePlus(1), () => folgePlus(1)],
    2: [folgeMal2, folgeWechsel, () => folgePlus(2)],
    3: [folgeWachsend, fensterMuster, folgeWechsel],
    4: [folgeQuadrat, folgeFibo, folgeMal3, stelleN],
    5: [folgeZweierpot, folgeNegativ, folgeKomma, folgeHalb]
  } };

  // -----------------------------------------------------------------------------------
  // Daten & Zufall: sicher/möglich/unmöglich, Tabellen, Kombinieren → Kl. 5: Diagramme, Wahrscheinlichkeit als Anteil, Durchschnitt
  // -----------------------------------------------------------------------------------
  const ZUFALL = [
    { satz: "Leon würfelt einmal mit einem normalen Spielwürfel. Welches Ergebnis", unm: ["eine 7", "eine 0", "eine 10"], sicher: ["eine Zahl von 1 bis 6", "eine Zahl unter 7"], mgl: ["eine 6", "eine gerade Zahl", "eine 3", "eine Zahl über 4"] },
    { satz: "Im Säckchen sind 5 rote und 3 blaue Kugeln. Leon zieht ohne hinzusehen eine Kugel. Welche Farbe", unm: ["Grün", "Gelb"], sicher: ["Rot oder Blau"], mgl: ["Rot", "Blau"] },
    { satz: "Das Glücksrad in der Leon-Mall hat nur gelbe und grüne Felder. Welche Farbe", unm: ["Rot", "Blau"], sicher: ["Gelb oder Grün"], mgl: ["Gelb", "Grün"] },
    { satz: "In einer Kiste von Fischer-Fritz liegen nur Garnelen und Tintenfische. Er greift hinein. Was er herausholt", unm: ["ein Lachs", "ein Hai"], sicher: ["ein Meerestier"], mgl: ["eine Garnele", "ein Tintenfisch"] }
  ];
  function ereignis() {
    const z = pick(ZUFALL); const typ = pick(["unmöglich", "sicher", "möglich, aber nicht sicher"]);
    const [ans, rest] = typ === "unmöglich" ? [pick(z.unm), z.sicher.concat(z.mgl)] : typ === "sicher" ? [pick(z.sicher), z.unm.concat(z.mgl)] : [pick(z.mgl), z.unm.concat(z.sicher)];
    const frage = z.satz.startsWith("In einer Kiste") ? `${z.satz.replace(" Was er herausholt", "")} Was ist ${typ}?` : `${z.satz} ist ${typ}?`;
    return { frage, antwort: ans, falsch: shuffle(rest.slice()), pruef: "text",
      tipp: `Sicher: passiert immer. Möglich: kann passieren, muss aber nicht. Unmöglich: kann nie passieren.` };
  }
  function gluecksrad() {
    let c; do { c = [r(1, 6), r(1, 6), r(1, 6)]; } while (new Set(c).size < 3);
    const farben = ["Rot", "Blau", "Gelb"]; const max = chance(0.6);
    const idx = c.indexOf(max ? Math.max(...c) : Math.min(...c));
    return { frage: `Das Glücksrad am Strand hat ${c[0] + c[1] + c[2]} gleich große Felder: ${c[0]} rote, ${c[1]} blaue und ${c[2]} gelbe. Welche Farbe kommt am ${max ? "wahrscheinlichsten" : "unwahrscheinlichsten"}?`, antwort: farben[idx], falsch: farben.filter((_, i) => i !== idx).concat(["Alle gleich wahrscheinlich"]), pruef: "text",
      tipp: `Je mehr Felder eine Farbe hat, desto öfter bleibt das Rad dort stehen.` };
  }
  const TAGE = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
  function tabelleDifferenz(lvl) {
    const n = 3 + (lvl >= 3 ? 1 : 0); const tage = TAGE.slice(0, n); let v; do { v = tage.map(() => r(lvl >= 3 ? 40 : 12, lvl >= 3 ? 250 : 60)); } while (new Set(v).size < n);
    const i = r(0, n - 1); let j; do { j = r(0, n - 1); } while (j === i); const [a, b] = v[i] > v[j] ? [i, j] : [j, i];
    const tab = tage.map((t, k) => `${t} ${v[k]}`).join(", ");
    const ort = pick(["Stamped Burger verkauft Burger", "Pizza Leonardo verkauft Pizzen", "Fischer-Fritz verkauft Fischbrötchen"]);
    return { frage: `${ort}: ${tab}. Wie viele waren es am ${tage[a]} mehr als am ${tage[b]}?`, antwort: v[a] - v[b], rechnung: `${v[a]}-${v[b]}`, falsch: [v[a] + v[b], v[a] - v[b] + 10, v[a] - v[b] - 1, v[a] - v[b] + 1], tipp: `Suche die beiden Zahlen in der Liste. Dann rechne die größere minus die kleinere.` };
  }
  function strichliste() {
    const b = r(2, 9), s = r(1, 4); const n = b * 5 + s;
    return { frage: `Leon zählt, wie oft der Lambo von Hüseyin vorbeifährt. Auf seiner Strichliste sind ${b} Fünferbündel und ${s} einzelne ${s === 1 ? "Strich" : "Striche"}. Wie oft ist der Lambo vorbeigefahren?`, antwort: n, rechnung: `${b}*5+${s}`, falsch: [b + s, b * 4 + s, b * 10 + s, n + 1], tipp: `Ein Fünferbündel sind 5 Striche.` };
  }
  function kombinieren() {
    if (chance(0.6)) { const a = r(2, 6), b = r(2, 5);
      return pick([
        { frage: `Pizza Leonardo hat ${a} Teigsorten und ${b} Beläge. Jede Pizza bekommt einen Teig und einen Belag. Wie viele verschiedene Pizzen gibt es?`, antwort: a * b, rechnung: `${a}*${b}`, falsch: [a + b, a * b + 1, a * b - 1, 2 * (a + b)], tipp: `Nimm einen Teig und zähle alle Beläge dazu. Dann den nächsten Teig …` },
        { frage: `Leon hat ${a} T-Shirts und ${b} Badehosen für den Strand. Wie viele verschiedene Kombinationen kann er anziehen?`, antwort: a * b, rechnung: `${a}*${b}`, falsch: [a + b, a * b + 1, a * b - 1, 2 * (a + b)], tipp: `Zu jedem T-Shirt passt jede Badehose. Zeichne ein Baumdiagramm.` }]); }
    const n = r(3, 6); const ans = (n * (n - 1)) / 2;
    return { frage: `${n} Freunde stoßen in der Leon-Mall mit Saft an. Jeder stößt mit jedem genau einmal an. Wie oft klingen die Gläser?`, antwort: ans, rechnung: `${n}*${n - 1}/2`, falsch: [n * (n - 1), n * n, n, ans + 1].filter(x => x !== ans), tipp: `Der Erste stößt mit allen anderen an. Der Zweite nur noch mit denen, die übrig sind …` };
  }
  function meisteBesucher() {
    const tage = shuffle(TAGE.slice()).slice(0, 4); let v; do { v = tage.map(() => r(120, 990)); } while (new Set(v).size < 4);
    const max = chance(0.6); const idx = v.indexOf(max ? Math.max(...v) : Math.min(...v));
    return { frage: `Besucher im Palmenpark: ${tage.map((t, k) => `${t} ${fmt(v[k])}`).join(", ")}. An welchem Tag kamen ${max ? "die meisten" : "die wenigsten"} Besucher?`, antwort: tage[idx], falsch: tage.filter((_, k) => k !== idx), pruef: "text", tipp: `Vergleiche zuerst die Hunderter, dann die Zehner.` };
  }
  function saeule(lvl) {
    const s = lvl >= 5 ? pick([250, 500, 25]) : pick([10, 50, 100, 20]); const k = r(3, 12); const halb = lvl >= 5 && chance(0.5);
    const v = k * s + (halb ? s / 2 : 0);
    if (!Number.isInteger(v)) return saeule(lvl);
    return { frage: `In einem Säulendiagramm steht ein Kästchen für ${fmt(s)} Besucher. Die Säule für die Leon-Mall am Samstag ist ${k}${halb ? " und ein halbes" : ""} Kästchen hoch. Wie viele Besucher waren es?`, antwort: v, rechnung: `${k + (halb ? 0.5 : 0)}*${s}`,
      falsch: [k * s + (halb ? 0 : s), v + s, k + s, v * 10, halb ? k * s : v - s], tipp: `Rechne Kästchen mal ${fmt(s)}.${halb ? " Ein halbes Kästchen ist die Hälfte davon." : ""}` };
  }
  function saeulenVergleich() {
    const s = pick([50, 100, 200, 25]); const a = r(5, 12), b = r(2, a - 2);
    return { frage: `Im Diagramm ist ein Kästchen ${fmt(s)} Fische. Die Säule für Fischer-Fritz ist ${a} Kästchen hoch, die Säule für Stamped Burger ${b} Kästchen. Wie viele Fische sind das bei Fischer-Fritz mehr?`, antwort: (a - b) * s, rechnung: `(${a}-${b})*${s}`,
      falsch: [a - b, (a + b) * s, a * s, (a - b + 1) * s], tipp: `Zähle erst den Unterschied in Kästchen. Dann rechne mal ${fmt(s)}.` };
  }
  function wkAnteil() {
    if (chance(0.5)) { const [txt, g] = pick([["eine 6", 1], ["eine gerade Zahl", 3], ["eine Zahl größer als 4", 2], ["eine Zahl kleiner als 3", 2], ["eine 1 oder eine 2 oder eine 3", 3], ["eine Zahl größer als 1", 5]]);
      return { frage: `Leon würfelt einmal. In wie vielen von 6 Fällen würfelt er ${txt}? Wie groß ist die Wahrscheinlichkeit?`, antwort: `${g} von 6`, falsch: [`${6 - g} von 6`, `${g} von ${6 - g}`, `1 von ${g + 1}`, `${g + 1} von 6`].filter(x => { const [p, q] = x.split(" von ").map(Number); return p * 6 !== q * g && q > 0 && p <= q; }), pruef: "bruch", rechnung: `${g}/6`,
        tipp: `Zähle alle passenden Augenzahlen. Ein Würfel hat 6 Seiten.` }; }
    const n = pick([6, 8, 10, 12]); const k = r(1, n - 1);
    return { frage: `Das Glücksrad hat ${n} gleich große Felder. ${k} ${k === 1 ? "Feld ist" : "Felder sind"} rot. Wie groß ist die Wahrscheinlichkeit für Rot?`, antwort: `${k} von ${n}`,
      falsch: [`${n - k} von ${n}`, `${k} von ${n - k}`, `1 von ${n}`, `${k} von ${n + k}`].filter(x => { const [p, q] = x.split(" von ").map(Number); return p * n !== q * k && q > 0 && p <= q; }), pruef: "bruch", rechnung: `${k}/${n}`, tipp: `Günstige Felder von allen Feldern.` };
  }
  function durchschnitt() {
    const n = pick([3, 4, 5]); let v, s; do { v = Array.from({ length: n }, () => r(8, 40)); s = v.reduce((a, b) => a + b, 0); } while (s % n);
    const m = s / n;
    return { frage: `Fischer-Fritz fängt an ${n} Tagen: ${v.join(", ")} Fische. Wie viele Fische sind das im Durchschnitt pro Tag?`, antwort: m, rechnung: `(${v.join("+")})/${n}`, falsch: [s, m + 1, m - 1, Math.max(...v) - Math.min(...v)], tipp: `Zähle alle Fische zusammen. Teile dann durch die Anzahl der Tage.` };
  }
  T.daten = { name: "Daten & Zufall", ab: 4, stufen: {
    1: [ereignis, ereignis, strichliste],
    2: [gluecksrad, () => tabelleDifferenz(2), ereignis],
    3: [kombinieren, meisteBesucher, () => tabelleDifferenz(3)],
    4: [() => saeule(4), saeulenVergleich, meisteBesucher],
    5: [wkAnteil, durchschnitt, () => saeule(5)]
  } };

  // -----------------------------------------------------------------------------------
  // Teiler & Vielfache → Kl. 5: Primzahlen, Teilbarkeitsregeln, ggT/kgV
  // -----------------------------------------------------------------------------------
  function teilbarDurch(dLst, lo, hi, reihe) {
    const d = pick(dLst); let ans; do { ans = r(lo, hi); } while (ans % d);
    const f = []; let g = 0; while (f.length < 6 && g++ < 200) { const x = ans + r(-12, 12); if (x > 0 && x % d && !f.includes(x)) f.push(x); }
    return { frage: pick([`Welche Zahl ist durch ${d} teilbar?`, `Leon packt Steine in ${d}er-Päckchen. Bei welcher Anzahl bleibt kein Stein übrig?`]), antwort: ans, falsch: f, pruef: "text", rechnung: `${ans}%${d}===0`,
      tipp: reihe ? `Denk an die ${d}er-Reihe: ${d}, ${2 * d}, ${3 * d} … Teile probeweise durch ${d}.` : d === 2 ? `Durch 2 teilbar: Die letzte Ziffer ist gerade.` : d === 5 ? `Durch 5 teilbar: Die letzte Ziffer ist 0 oder 5.` : d === 10 ? `Durch 10 teilbar: Die letzte Ziffer ist 0.` : d === 3 ? `Durch 3 teilbar: Die Quersumme ist durch 3 teilbar.` : d === 9 ? `Durch 9 teilbar: Die Quersumme ist durch 9 teilbar.` : d === 4 ? `Durch 4 teilbar: Die letzten beiden Ziffern bilden eine Zahl, die durch 4 teilbar ist.` : `Denk an die ${d}er-Reihe: ${d}, ${2 * d}, ${3 * d} …` };
  }
  function teilerVonN() {
    const n = pick([12, 18, 20, 24, 30, 36, 40, 42, 48, 60, 28, 45]); const t = teilerVon(n).filter(x => x > 1 && x < n);
    const ans = pick(t); const f = shuffle([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16].filter(x => n % x)).slice(0, 4);
    return { frage: `${n} Palmen sollen in gleich langen Reihen stehen. Welche Reihenzahl geht ohne Rest? (Welche Zahl ist ein Teiler von ${n}?)`, antwort: ans, falsch: f, pruef: "text", rechnung: `${n}%${ans}===0`, tipp: `Ein Teiler geht ohne Rest auf. Prüfe mit dem Einmaleins.` };
  }
  function anzahlTeiler() {
    const n = pick([6, 8, 10, 12, 15, 16, 18, 20, 24, 30]); const c = teilerVon(n).length;
    return { frage: `Wie viele Teiler hat die Zahl ${n}? (1 und ${n} zählen mit.)`, antwort: c, rechnung: `${c}`, falsch: [c - 1, c + 1, c - 2, c + 2].filter(x => x > 0), tipp: `Suche Teiler-Paare: 1 · ${n}, 2 · ?, 3 · ? …` };
  }
  function vielfaches() {
    const d = r(3, 9); return teilbarDurch([d], 20, 99, true);
  }
  function gemeinsam() {
    const [a, b] = pick([[4, 6], [3, 4], [6, 8], [4, 10], [6, 9], [5, 6], [2, 7], [8, 12], [6, 10]]); const k = kgv(a, b);
    return { frage: `Bus A zur Leon-Mall fährt alle ${a} Minuten, Bus B alle ${b} Minuten. Gerade fahren beide gleichzeitig los. Nach wie vielen Minuten fahren sie wieder gleichzeitig?`, antwort: k, einheit: "min", rechnung: `${k}`,
      falsch: [a * b === k ? k * 2 : a * b, a + b, k + a, Math.abs(b - a) || k + b], tipp: `Schreibe die Vielfachen von ${a} und von ${b} auf. Welche Zahl kommt zuerst in beiden Reihen vor?` };
  }
  const ZUSAMMEN = [9, 15, 21, 25, 27, 33, 35, 39, 45, 49, 51, 57];
  function primzahl() {
    const primz = [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47];
    if (chance(0.6)) { const p = pick(primz); return { frage: pick([`Welche Zahl ist eine Primzahl?`, `Hüseyin sagt: „Primzahlen bringen Glück!“ Welche Hausnummer ist eine Primzahl?`, `Der Bauleiter sucht eine Primzahl für den Tresor-Code. Welche Zahl ist eine Primzahl?`]), antwort: p, falsch: shuffle(ZUSAMMEN.slice()).slice(0, 4), pruef: "text", rechnung: `${p}`, tipp: `Eine Primzahl hat genau zwei Teiler: 1 und sich selbst. Prüfe, ob die Zahl durch 3, 5 oder 7 teilbar ist.` }; }
    const z = pick(ZUSAMMEN.filter(x => x <= 49)); return { frage: pick([`Welche Zahl ist KEINE Primzahl?`, `Leon schreibt Zahlen auf Muscheln. Welche Zahl ist KEINE Primzahl?`]), antwort: z, falsch: shuffle(primz.slice()).slice(0, 4), pruef: "text", rechnung: `${z}`, tipp: `Suche eine Zahl, die noch einen anderen Teiler hat, zum Beispiel 3 oder 7.` };
  }
  function quersumme() {
    const d = pick([3, 9]); let ans; do { ans = r(100, 9999); } while (ans % d);
    const f = []; let g = 0; while (f.length < 5 && g++ < 300) { const x = ans + r(-30, 30); if (x > 99 && x % 3 && !f.includes(x)) f.push(x); }
    return { frage: pick([`Welche Zahl ist durch ${d} teilbar?`, `Fischer-Fritz will Fische gerecht auf ${d} Boote verteilen, ohne Rest. Welche Anzahl ist durch ${d} teilbar?`]), antwort: ans, falsch: f, pruef: "text", rechnung: `${ans}%${d}===0`, tipp: `Bilde die Quersumme (alle Ziffern zusammenzählen). Ist sie durch ${d} teilbar?` };
  }
  function ggtAufgabe() {
    const [a, b] = pick([[12, 18], [16, 24], [15, 25], [18, 27], [20, 30], [24, 36], [14, 21], [30, 45], [28, 42], [36, 48]]); const g = ggt(a, b);
    return { frage: `Leon hat ${a} rote und ${b} blaue Muscheln. Er will sie auf möglichst viele gleiche Ketten verteilen, ohne Rest. Wie viele Ketten werden es höchstens? (größter gemeinsamer Teiler)`, antwort: g, rechnung: `${g}`, falsch: [a / g === 2 ? g * 2 : g / 2 === Math.floor(g / 2) ? g / 2 : g + 1, b - a, g + 3, Math.min(a, b) / 2 === g ? g + 2 : Math.min(a, b) / 2].filter(x => Number.isInteger(x) && x > 0),
      tipp: `Schreibe alle Teiler von ${a} und von ${b} auf. Welcher ist der größte, der in beiden Listen steht?` };
  }
  function primZwischen() {
    const [a, b] = pick([[1, 20], [20, 40], [10, 30], [30, 50], [1, 10], [40, 50]]); const c = Array.from({ length: b - a - 1 }, (_, i) => a + 1 + i).filter(istPrim).length;
    return { frage: `Wie viele Primzahlen liegen zwischen ${a} und ${b}?`, antwort: c, rechnung: `${c}`, falsch: [c + 1, c - 1, c + 2, c - 2].filter(x => x > 0), tipp: `Schreibe die Zahlen auf und streiche alle, die durch 2, 3, 5 oder 7 teilbar sind (außer diese selbst).` };
  }
  function primfaktor() {
    const [n, fs] = pick([[60, [2, 2, 3, 5]], [36, [2, 2, 3, 3]], [42, [2, 3, 7]], [90, [2, 3, 3, 5]], [84, [2, 2, 3, 7]], [30, [2, 3, 5]], [66, [2, 3, 11]], [70, [2, 5, 7]]]);
    const last = fs[fs.length - 1];
    return { frage: `Zerlege in Primzahlen: ${n} = ${fs.slice(0, -1).join(" · ")} · ?`, antwort: last, rechnung: `${n}/(${fs.slice(0, -1).join("*")})`, falsch: [last + 1, last * 2, n / 2, last - 1 > 1 ? last - 1 : last + 2], tipp: `Rechne erst ${fs.slice(0, -1).join(" · ")} aus. Welche Zahl fehlt dann bis ${n}?` };
  }
  T.teiler = { name: "Teiler & Vielfache", ab: 5, stufen: {
    1: [() => teilbarDurch([2, 5, 10], 20, 400), vielfaches],
    2: [teilerVonN, anzahlTeiler, vielfaches],
    3: [gemeinsam, teilerVonN, () => teilbarDurch([4, 6, 25], 50, 500)],
    4: [primzahl, primzahl, quersumme],
    5: [ggtAufgabe, primZwischen, primfaktor, gemeinsam]
  } };

  // -----------------------------------------------------------------------------------
  // Rechenregeln: Klammern, Punkt vor Strich, Rechengesetze, Terme
  // -----------------------------------------------------------------------------------
  // js-Ausdruck → Anzeige mit ·, :, − und Hochzahlen
  const zeig = js => js.replace(/\*\*(\d+)/g, (_, e) => hoch(e)).replace(/\d+/g, m => fmt(+m)).replace(/\*/g, " · ").replace(/\//g, " : ").replace(/-/g, ` ${MINUS} `).replace(/\+/g, " + ");
  function termRoh(js, wert, falsch, tipp) {
    return { frage: `Rechne: ${zeig(js)}`, antwort: wert, rechnung: js, falsch, tipp };
  }
  const TIPP_REGELN = `Klammern zuerst. Dann Punktrechnung (· und :). Zuletzt Strichrechnung (+ und −).`;
  const termeL = {
    1: [
      () => { const a = r(2, 20), b = r(2, 20), c = r(2, 9); return termRoh(`(${a}+${b})*${c}`, (a + b) * c, [a + b * c, a * c + b, (a + b) * c + c, (a + b) + c], `Rechne zuerst, was in der Klammer steht.`); },
      () => { const b = r(2, 15), a = b + r(2, 20), c = r(2, 9); return termRoh(`(${a}-${b})*${c}`, (a - b) * c, [a - b * c > 0 ? a - b * c : a * c - b, a * c - b, (a - b) + c, (a - b) * c + c], `Rechne zuerst, was in der Klammer steht.`); },
      () => { const a = r(2, 9), b = r(2, 12), c = r(2, 12); return termRoh(`${a}*(${b}+${c})`, a * (b + c), [a * b + c, a + b + c, a * (b + c) + a, a * b * c], `Rechne zuerst die Klammer aus. Dann mal ${a}.`); }
    ],
    2: [
      () => { const a = r(5, 50), b = r(2, 9), c = r(2, 9); return termRoh(`${a}+${b}*${c}`, a + b * c, [(a + b) * c, a + b + c, a + b * c + 1, a * b + c], TIPP_REGELN); },
      () => { const b = r(2, 9), c = r(2, 9), a = b * c + r(5, 40); return termRoh(`${a}-${b}*${c}`, a - b * c, [(a - b) * c, a - b - c, a - b * c + 10, a - b * c - 1], TIPP_REGELN); },
      () => { const a = r(2, 9), b = r(2, 9), c = r(2, 9), d = r(2, 9); return termRoh(`${a}*${b}+${c}*${d}`, a * b + c * d, [(a * b + c) * d, a * b + c + d, a + b + c + d, a * b * c * d / (a * b * c * d) + a * b + c * d], TIPP_REGELN); },
      () => { const c = r(2, 9), q = r(2, 12), a = q * c, b = r(3, 30); return termRoh(`${a}/${c}+${b}`, q + b, [a / (c + b) === Math.floor(a / (c + b)) && a / (c + b) > 0 ? a / (c + b) : q + b + 1, q + b + 10, q * b, a + b], TIPP_REGELN); }
    ],
    3: [
      () => { const b = r(2, 9), c = r(2, 9), d = r(2, 20), a = b * c + r(5, 50); return termRoh(`${a}-${b}*${c}+${d}`, a - b * c + d, [(a - b) * c + d, a - b * c - d, a - (b * c + d) > 0 ? a - (b * c + d) : a - b * c + d + 2, a - b * c + d + 1], TIPP_REGELN); },
      () => { const c = r(2, 9), q = r(3, 12), s = q * c, a = r(2, s - 2), b = s - a, d = r(1, q - 1); return termRoh(`(${a}+${b})/${c}-${d}`, q - d, [a + b / c - d > 0 && Number.isInteger(a + b / c - d) ? a + b / c - d : q + d, q - d + 1, q + d, s - d], TIPP_REGELN); },
      () => { const a = r(3, 9), b = r(3, 12); const p = a * b; return { frage: `Welche Zahl fehlt? ${a} · ? = ${p}`, antwort: b, rechnung: `${p}/${a}`, falsch: [b + 1, b - 1, p - a, p + a], tipp: `Rechne die Umkehraufgabe: ${p} : ${a}.` }; },
      () => { const d = r(2, 9) * 10, q = r(2, 9); const p = d * q; return { frage: `Welche Zahl fehlt? ${fmt(p)} : ? = ${q}`, antwort: d, rechnung: `${p}/${q}`, falsch: [d / 10, d * 10, d + 10, p - q], tipp: `Rechne die Umkehraufgabe: ${q} · ? = ${fmt(p)}.` }; }
    ],
    4: [
      () => { const [a, b] = pick([[25, 4], [125, 8], [50, 2], [20, 5], [250, 4]]), x = r(3, 19); return { frage: `Rechne geschickt: ${a} · ${x} · ${b}`, antwort: a * x * b, rechnung: `${a}*${x}*${b}`, falsch: [a * b + x, a * x + b, a * x * b * 10, a * x * b / 10].filter(Number.isInteger), tipp: `Vertausche die Faktoren: Rechne zuerst ${a} · ${b}.` }; },
      () => { const c = r(13, 79), a = r(2, 8), b = 10 - a; return { frage: `Rechne geschickt: ${a} · ${c} + ${b} · ${c}`, antwort: 10 * c, rechnung: `${a}*${c}+${b}*${c}`, falsch: [a * c + b, (a + b) * c * 2, a * b * c, 10 * c + c], tipp: `Beide Male wird mit ${c} malgenommen. Fasse zusammen: (${a} + ${b}) · ${c}.` }; },
      () => { const a = r(2, 5), b = r(2, 9); const v = 2 ** a + 4 * b; return termRoh(`2**${a}+4*${b}`, v, [2 * a + 4 * b, (2 ** a + 4) * b, 2 ** a + 4 + b, v + 2], `Erst die Potenz, dann Punkt vor Strich.`); },
      () => { const c = r(2, 6), d = r(2, 6), b = r(2, 9), a = r(20, 60); const v = a - (b + c * d); if (v <= 0) return termeL[4][0](); return termRoh(`${a}-(${b}+${c}*${d})`, v, [a - (b + c) * d > 0 ? a - (b + c) * d : v + c, a - b + c * d, v + 1, a - b - c - d], `In der Klammer gilt auch: Punkt vor Strich.`); }
    ],
    5: [
      () => { const n = r(2, 5), p = r(4, 12), s = pick([50, 100]); if (n * p >= s) return termeL[5][1]();
        const opts = [`${s} − ${n} · ${p}`, `(${s} − ${n}) · ${p}`, `${s} − ${n} + ${p}`, `${n} · ${p} − ${s}`];
        return { frage: `Leon kauft ${n} Pizzen zu je ${p} € und bezahlt mit ${s} €. Welcher Rechenausdruck passt zum Rückgeld?`, antwort: opts[0], falsch: opts.slice(1), pruef: "text", tipp: `Was kosten die Pizzen zusammen? Das musst du vom bezahlten Geld abziehen.` }; },
      () => { const c = r(2, 5), q = r(10, 40), a = r(5, q * c - 5), b = q * c - a;
        const opts = [`(${a} + ${b}) : ${c}`, `${a} + ${b} : ${c}`, `${a} : ${c} + ${b}`, `(${a} + ${b}) · ${c}`];
        return { frage: `Hüseyin hat ${a} Münzen, Leon hat ${b} Münzen. Sie legen alles zusammen und teilen es gerecht durch ${c}. Welcher Rechenausdruck passt?`, antwort: opts[0], falsch: opts.slice(1), pruef: "text", tipp: `Erst zusammenlegen, dann teilen. Was muss also zuerst gerechnet werden?` }; },
      () => { const a = r(2, 4), b = r(1, 3); const k = 12 - b ** 3; const v = a * a * k; if (k <= 0) return termeL[5][0](); return termRoh(`${a}**2*(12-${b}**3)`, v, [a * 2 * (12 - b * 3), a * a * 12 - b ** 3, v + a, (a * a * 12 - b) ** 1 - 2], `Klammer zuerst, darin zuerst die Potenz. Dann die Potenz vorne.`); },
      () => { const a = r(2, 9), b = r(2, 9), c = r(2, 9), d = r(2, 5); const v = 100 - d * (a + b) + c; if (v <= 0) return termeL[5][0](); return termRoh(`100-${d}*(${a}+${b})+${c}`, v, [(100 - d) * (a + b) + c, 100 - d * (a + b) - c, 100 - d * a + b + c, v + d], TIPP_REGELN); }
    ]
  };
  T.rechenregeln = { name: "Rechenregeln", ab: 5, stufen: termeL };

  // -----------------------------------------------------------------------------------
  // Sachaufgaben (mehrere Schritte)
  // -----------------------------------------------------------------------------------
  function bauKosten() {
    const b = shuffle(BAUTEN().slice(0, 4)).slice(0, 2); const n = r(2, 4), m = r(1, 3);
    const s = n * b[0].k + m * b[1].k;
    return { frage: `${gr(b[0].ein)} kostet ${b[0].k} Münzen, ${b[1].ein} kostet ${b[1].k} Münzen. Leon baut ${n} ${b[0].viele} und ${m === 1 ? b[1].akk : m + " " + b[1].viele}. Wie viele Münzen kostet das?`,
      antwort: s, rechnung: `${n}*${b[0].k}+${m}*${b[1].k}`, falsch: [b[0].k + b[1].k, n * b[0].k + b[1].k, (n + m) * b[0].k, s + 10, s - 10], tipp: `Rechne erst die Kosten für jede Gebäudeart aus. Dann addiere.` };
  }
  function wocheVerkauf() {
    const x = r(23, 89); const was = pick([["Stamped Burger verkauft jeden Tag", "Burger"], ["Pizza Leonardo backt jeden Tag", "Pizzen"], ["Fischer-Fritz fängt jeden Tag", "Fische"]]);
    const t = pick([7, 14]);
    return { frage: `${was[0]} ${x} ${was[1]}. Wie viele ${was[1]} sind das in ${t === 7 ? "einer Woche" : "zwei Wochen"}?`, antwort: x * t, rechnung: `${x}*${t}`, falsch: [x * (t - 1), x + t, x * t + x, x * (t === 7 ? 5 : 10)], tipp: `Eine Woche hat 7 Tage. Rechne ${x} · ${t}.` };
  }
  function ertrag() {
    const e = r(2, 12), m = pick([15, 20, 30, 45, 60, 90]); const ziel = r(2, 3);
    return { frage: `Dein Laden bringt ${e} Münzen pro Minute. Du sammelst ${m} Minuten lang. Dann gibst du ${ziel * 10} Münzen für Palmen aus. Wie viele Münzen bleiben?`, antwort: e * m - ziel * 10, rechnung: `${e}*${m}-${ziel * 10}`, falsch: [e * m, e * m + ziel * 10, e + m, e * m - ziel], tipp: `Zwei Schritte: Erst die Münzen ausrechnen (mal), dann die Ausgabe abziehen.` };
  }
  function fischWoche() {
    const a = r(12, 40), b = r(3, 15); const di = 2 * a, mi = di - b; const s = a + di + mi;
    return { frage: `Fischer-Fritz fängt am Montag ${a} kg Fisch, am Dienstag doppelt so viel. Am Mittwoch fängt er ${b} kg weniger als am Dienstag. Wie viel kg fängt er an allen drei Tagen zusammen?`, antwort: s, einheit: "kg", rechnung: `${a}+2*${a}+(2*${a}-${b})`,
      falsch: [a + di, a + di + a - b, s + b, s + 2 * b, a + 2 + (a - b)], tipp: `Rechne Tag für Tag: erst Dienstag, dann Mittwoch. Zum Schluss alles addieren.` };
  }
  function turmHoehe() {
    const n = r(8, 25), h = r(3, 5), an = r(5, 20);
    return { frage: `Der Mega-Turm hat ${n} Etagen. Jede Etage ist ${h} m hoch. Oben drauf kommt eine Antenne mit ${an} m. Wie hoch ist alles zusammen?`, antwort: n * h + an, einheit: "m", rechnung: `${n}*${h}+${an}`, falsch: [n * h, n * (h + an), n + h + an, (n + 1) * h + an], tipp: `Erst alle Etagen ausrechnen: Anzahl mal Höhe. Dann die Antenne dazu.` };
  }
  function kranFahrten() {
    const p = pick([20, 25, 40, 50]), e = r(3, 8), s = p * r(4, 12); const ges = s * e;
    return { frage: `Für eine Etage braucht man ${s} Steine. Der Kran hebt pro Fahrt ${p} Steine. Wie viele Fahrten braucht er für ${e} Etagen?`, antwort: ges / p, rechnung: `${s}*${e}/${p}`, falsch: [s / p, ges, ges / p + e, s / p + e], tipp: `Erst ausrechnen, wie viele Steine für alle Etagen nötig sind. Dann durch ${p} teilen.` };
  }
  function jachtStrecke() {
    const v = r(6, 24) * 2, [txt, f] = pick([["2 h 30 min", 2.5], ["1 h 30 min", 1.5], ["30 min", 0.5], ["3 h 30 min", 3.5], ["15 min", 0.25]]); const ans = v * f;
    if (!Number.isInteger(ans)) return jachtStrecke();
    return { frage: `Die Jacht fährt in einer Stunde ${v} km. Wie weit kommt sie in ${txt}?`, antwort: ans, einheit: "km", rechnung: `${v}*${f}`, falsch: [v * Math.floor(f) + 30 === ans ? ans + v : v * Math.floor(f) + 30, v * Math.ceil(f), ans + v / 2, v * f * 2], tipp: f === 0.25 ? `15 Minuten sind eine Viertelstunde. Teile ${v} km durch 4.` : f === 0.5 ? `30 Minuten sind eine halbe Stunde. Nimm die Hälfte von ${v} km.` : `Rechne erst die ganzen Stunden: ${Math.floor(f)} · ${v} km. Für die halbe Stunde kommt die Hälfte von ${v} km dazu.` };
  }
  function lamboProportional() {
    const t1 = pick([10, 12, 15, 20]), s1 = pick([20, 30, 40]), k = pick([2, 3, 4]); const s2 = s1 * k;
    return { frage: `Der Lambo von Hüseyin fährt ${s1} km in ${t1} Minuten. Wie lange braucht er für ${s2} km, wenn er gleich schnell fährt?`, antwort: t1 * k, einheit: "min", rechnung: `${t1}*${s2}/${s1}`, falsch: [t1 + s2 - s1, t1 * k + t1, s2, t1 + k], tipp: `${s2} km sind ${k}-mal so weit wie ${s1} km. Also braucht er auch …` };
  }
  function dreisatz() {
    const n = r(3, 6), p = r(12, 45), m = r(n + 1, 12); const ges = n * p;
    return { frage: `${n} Palmen kosten zusammen ${ges} Münzen. Wie viel kosten ${m} Palmen?`, antwort: p * m, rechnung: `${ges}/${n}*${m}`, falsch: [ges + (m - n), ges * m, p * m + p, ges + p], tipp: `Rechne zuerst aus, was 1 Palme kostet.` };
  }
  function sandmonster() {
    const kg = r(3, 15) * 5, min = pick([2, 3, 4, 5, 6, 10, 12, 15]); if (60 % min) return sandmonster();
    const ans = kg * (60 / min);
    return { frage: `Ein Sandmonster schaufelt in ${min} Minuten ${kg} kg Sand weg. Wie viel kg schafft es in einer Stunde, wenn es so weitermacht?`, antwort: ans, einheit: "kg", rechnung: `${kg}*60/${min}`, falsch: [kg * 60, kg * min, ans + kg, kg + 60], tipp: `Wie oft passen ${min} Minuten in eine Stunde?` };
  }
  function einkaufKomma() {
    const kg = pick([1.5, 2.5, 0.5, 2]), pkg = r(12, 30) * 20, n = r(2, 4), brot = r(15, 25) * 10 + 5; const a = Math.round(kg * pkg), s = a + n * brot, schein = s < 2000 ? 2000 : 5000; const ans = schein - s;
    return { frage: `Mama Yagmur kauft ${fmt(kg)} kg Tomaten (1 kg kostet ${eur(pkg)}) und ${n} Brote zu je ${eur(brot)}. Sie bezahlt mit ${eur(schein).replace(",00", "")}. Wie viel Rückgeld bekommt sie?`, antwort: ans, form: eur, re: "€", rechnung: `(${schein}-${kg}*${pkg}-${n}*${brot})/100`,
      falsch: [s, schein - pkg - n * brot, ans + 100, ans - 10 > 0 ? ans - 10 : ans + 20, schein - a - brot], tipp: `Rechne in Schritten: Tomaten, Brote, alles zusammen, dann das Rückgeld.` };
  }
  T.sachaufgaben = { name: "Sachaufgaben", ab: 4, stufen: {
    1: [bauKosten, wocheVerkauf],
    2: [ertrag, wocheVerkauf, bauKosten],
    3: [fischWoche, turmHoehe, kranFahrten],
    4: [jachtStrecke, lamboProportional, kranFahrten],
    5: [dreisatz, sandmonster, einkaufKomma]
  } };

  // ===================================================================================
  // Aufgabe zusammenbauen: 4 verschiedene Antworten, genau eine richtig
  // ===================================================================================
  function schrittFuer(a) {
    const b = Math.abs(a);
    if (!Number.isInteger(a)) return 0.1;
    if (b < 20) return 1;
    const p = 10 ** Math.floor(Math.log10(b));
    return pick([Math.max(1, p / 100), Math.max(1, p / 10)]);
  }
  function baue(roh) {
    const show = roh.form ? (v => (typeof v === "number" ? roh.form(v) : String(v)))
      : (v => (typeof v === "number" ? fmt(v) + (roh.einheit ? (roh.einheit === "°" ? "°" : " " + roh.einheit) : "") : String(v)));
    const ans = roh.antwort;
    if (typeof ans === "number" && (!isFinite(ans) || (ans < 0 && !roh.neg))) return null;
    const ansStr = show(ans);
    const ganz = typeof ans === "number" && Number.isInteger(ans);
    const ok = v => {
      if (typeof v === "number") return isFinite(v) && (roh.neg || v >= 0) && (roh.null || v !== 0) && (!ganz || Number.isInteger(v));
      return typeof v === "string" && v.length > 0;
    };
    const opts = [ans], seen = new Set([ansStr]);
    const add = v => {
      if (opts.length >= 4 || !ok(v)) return;
      if (typeof v === "number" && !ganz) v = Math.round(v * 10000) / 10000;
      const s = show(v);
      if (seen.has(s) || /undefined|NaN|Infinity|null/.test(s)) return;
      seen.add(s); opts.push(v);
    };
    shuffle((roh.falsch || []).slice()).forEach(add);
    if (opts.length < 4 && typeof ans === "number" && roh.pruef !== "text") {
      const st = roh.schritt || schrittFuer(ans);
      shuffle([1, -1, 2, -2, 3, -3, 5, -5, 10, -10]).forEach(k => add(ans + k * st));
    }
    if (opts.length < 4) return null;
    shuffle(opts);
    const anzeige = opts.map(show);
    return {
      frage: roh.frage, antwort: ans, optionen: opts, anzeige, richtigIndex: anzeige.indexOf(ansStr), tipp: roh.tipp,
      rechnung: roh.rechnung, pruef: roh.pruef || (typeof ans === "number" ? "zahl" : "text"), re: roh.re, neg: !!roh.neg, art: roh.art
    };
  }

  // ===================================================================================
  // Andere Fächer (Klasse 4): Fragenkataloge aus js/wissen_*.js (window.LC_WISSEN)
  // Jede Frage: { s: Stufe 1–3, f: Frage, a: richtige Antwort, x: [3 falsche], t: Tipp }
  // ===================================================================================
  const MAX_LVL = 3;   // nur Stoff der 4. Klasse (Stufe 4–5 wären Vorgriff auf Klasse 5)
  const FAECHER = {
    mathe: { name: "Mathe", icon: "🔢", w: 0.36 },
    deutsch: { name: "Deutsch", icon: "📖", w: 0.2 },
    sachkunde: { name: "Sachunterricht", icon: "🌍", w: 0.22 },
    englisch: { name: "Englisch", icon: "🇬🇧", w: 0.14 },
    musikkunst: { name: "Musik und Kunst", icon: "🎨", w: 0.08 }
  };
  const benutzt = {};   // pro Thema: schon gestellte Fragen (erst wieder, wenn alle einmal dran waren)
  function bankErzeuger(key, fragen) {
    return L => () => {
      // Fragen der Stufe; gibt es zu wenige, auch die Nachbarstufen
      let pool = fragen.filter(q => q.s === L);
      if (pool.length < 4) pool = fragen.filter(q => Math.abs(q.s - L) <= 1);
      if (!pool.length) pool = fragen;
      const u = benutzt[key] = benutzt[key] || new Set();
      let frisch = pool.filter(q => !u.has(q));
      if (!frisch.length) { pool.forEach(q => u.delete(q)); frisch = pool; }
      const q = pick(frisch); u.add(q);
      return { frage: q.f, antwort: String(q.a), falsch: q.x.map(String), tipp: q.t, pruef: "text", art: "wissen" };
    };
  }
  (function faecherLaden() {
    const W = window.LC_WISSEN || {};
    Object.keys(W).forEach(fach => {
      if (!FAECHER[fach] || !W[fach] || !W[fach].themen) return;
      Object.entries(W[fach].themen).forEach(([k, th]) => {
        const fragen = (th.fragen || []).filter(q => q && q.f && q.a !== undefined && Array.isArray(q.x) && q.x.length >= 3 && q.t);
        if (fragen.length < 4) return;
        const key = fach + "_" + k, gen = bankErzeuger(key, fragen);
        T[key] = { name: FAECHER[fach].name + ": " + th.name, ab: 1, fach, stufen: { 1: [gen(1)], 2: [gen(2)], 3: [gen(3)] } };
      });
    });
  })();
  function waehleFach(liste) {
    if (liste.length <= 1) return liste[0] || "mathe";
    const w = liste.map(f => FAECHER[f].w);
    let z = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < liste.length; i++) { z -= w[i]; if (z <= 0) return liste[i]; }
    return liste[liste.length - 1];
  }

  // ===================================================================================
  // Themenwahl
  // ===================================================================================
  let letztesThema = null;
  const letzteFragen = [];
  const KERN = { plusminus: 0.3, malgeteilt: 0.3, einmaleins: 0.2 };

  function gewichtet(liste, state) {
    const st = state.stufe || 1;
    const w = liste.map(t => {
      let x = 1 + (KERN[t] || 0);
      const ab = T[t].ab;
      if (ab === st) x += 1.5; else if (ab === st - 1) x += 0.5; // neue Themen öfter
      const s = state.mathe && state.mathe[t];
      if (s && s.fehler > 0) x += 0.5; // Wackelkandidaten wiederholen
      return x;
    });
    let z = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < liste.length; i++) { z -= w[i]; if (z <= 0) return liste[i]; }
    return liste[liste.length - 1];
  }

  function erzeuge(thema, lvl, kontext) {
    const L = Math.max(1, Math.min(MAX_LVL, Math.round(+lvl) || 1));
    const gens = T[thema].stufen[L];
    for (let v = 0; v < 30; v++) {
      let roh;
      try { roh = pick(gens)(kontext); } catch (e) { roh = null; }
      if (!roh) continue;
      const a = baue(roh);
      if (!a || a.richtigIndex < 0) continue;
      if (letzteFragen.includes(a.frage + "|" + a.anzeige.slice().sort().join("|")) && v < 20) continue;
      a.thema = thema; a.stufe = L; a.klasse = "4"; a.fach = T[thema].fach || "mathe"; a.fachName = FAECHER[a.fach].name;
      return a;
    }
    // Notfall (sollte nie passieren): einfache Einmaleins-Aufgabe
    const x = r(3, 9), y = r(3, 9);
    const n = baue({ frage: `Wie viel ist ${x} · ${y}?`, antwort: x * y, falsch: [x * y + x, x * y - y, x + y], tipp: tippMal(x, y), rechnung: `${x}*${y}` });
    n.thema = thema; n.stufe = L; n.klasse = "4"; n.fach = "mathe"; n.fachName = FAECHER.mathe.name;
    return n;
  }

  function neu(state, kontext) {
    state.mathe = state.mathe || {};
    const stadtStufe = state.stufe || 1;
    const alleFrei = Object.keys(T).filter(t => T[t].ab <= stadtStufe);
    // Erst das Fach würfeln (Mathe, Deutsch, Sachunterricht, Englisch, Musik und Kunst), dann ein Thema darin
    const faecher = Object.keys(FAECHER).filter(f => alleFrei.some(t => (T[t].fach || "mathe") === f));
    const fach = waehleFach(faecher);
    const frei = alleFrei.filter(t => (T[t].fach || "mathe") === fach);
    const kandidaten = frei.length > 1 ? frei.filter(t => t !== letztesThema) : frei;
    let thema = kontext && kontext.thema && T[kontext.thema] && alleFrei.includes(kontext.thema) ? kontext.thema : gewichtet(kandidaten, state);
    const s = state.mathe[thema] = state.mathe[thema] || { lvl: 1, serie: 0, fehler: 0 };
    if (!(s.lvl >= 1 && s.lvl <= MAX_LVL)) s.lvl = Math.max(1, Math.min(MAX_LVL, Math.round(+s.lvl) || 1));
    const a = erzeuge(thema, s.lvl, kontext);
    letztesThema = thema;
    letzteFragen.push(a.frage + "|" + a.anzeige.slice().sort().join("|")); if (letzteFragen.length > 12) letzteFragen.shift();
    return a;
  }

  function werte(state, aufgabe, richtig) {
    state.mathe = state.mathe || {};
    const s = state.mathe[aufgabe.thema] = state.mathe[aufgabe.thema] || { lvl: 1, serie: 0, fehler: 0 };
    if (s.lvl > MAX_LVL) s.lvl = MAX_LVL;
    if (richtig) { s.serie++; s.fehler = 0; if (s.serie >= 3 && s.lvl < MAX_LVL) { s.lvl++; s.serie = 0; } }
    else { s.fehler++; s.serie = 0; if (s.fehler >= 2 && s.lvl > 1) { s.lvl--; s.fehler = 0; } }
    state.statistik = state.statistik || { richtig: 0, falsch: 0 };
    state.statistik[richtig ? "richtig" : "falsch"]++;
  }

  const namen = {}; Object.keys(T).forEach(k => (namen[k] = T[k].name));
  const freiAb = {}; Object.keys(T).forEach(k => (freiAb[k] = T[k].ab));
  window.LC_MATHE = { neu, werte, namen, freiAb, erzeuge, themen: Object.keys(T), faecher: FAECHER, _fmt: fmt, _wort: wort };
})();
