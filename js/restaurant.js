/* LeonCity – Restaurant-Besuch: Leon geht in eins seiner Restaurants, setzt sich, bestellt 1–3 Sachen von der Speisekarte,
 * der Kellner bringt das Essen, Leon isst (Mmmh!), dann kommt die Rechnung. Einmal pro Tag und Restaurant lädt der Koch ein.
 * Eigenes Vollbild-Fenster (#rest) mit eigener kleiner three.js-Szene (eigener Renderer, wird beim Rausgehen komplett abgebaut).
 * Ohne WebGL: dieselbe Karte und dasselbe Essen, nur mit einem gemalten Raum (CSS) statt 3D.
 * Schnittstelle (wie js/minispiele.js): window.LC_RESTAURANT = { init(api), start(id), hat(id), aktiv(), schliessen(), knopfHtml(id), binde(id), sticker(getS) }
 * Spielstand: S.restaurant = { tag: { id: "JJJJ-MM-TT" }, besuche: n } (alte Spielstände haben das Feld nicht).
 * Regeln: hell und bunt, kein Braun, kindgerecht; keine Zeichen <, >, & in Texten (landen per innerHTML).
 */
(function () {
  "use strict";
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const fmt = n => Math.floor(n).toLocaleString("de-DE");
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const preisRund = n => n >= 100 ? Math.round(n / 10) * 10 : n >= 20 ? Math.round(n / 5) * 5 : Math.max(1, Math.round(n));
  const sfx = n => { try { if (api && api.sfx) api.sfx(n); else if (window.LC_AUDIO) window.LC_AUDIO.sfx(n); } catch (e) { } };

  // ---------- Speisekarten (w = Preis-Gewicht 1–3, f = Farbe des Tellerrands) ----------
  const KARTEN = {
    stempel_burger: { gruss: "Hallo Leon! Willkommen bei Stamped Burger. Was darf es heute sein?", wand: "#fff3c4", akzent: "#ff5d5d", boden: ["#fff6dc", "#ffc9c9"], tuch: "#ff6b6b", deko: "🍔",
      essen: [["🍔", "Riesen-Burger", 3, "#ffc531"], ["🍟", "Knusper-Pommes", 1, "#ff5d5d"], ["🧀", "Käse-Burger", 3, "#ffd166"], ["🥤", "Erdbeer-Milchshake", 2, "#ff8fbf"], ["🧅", "Zwiebelringe", 1, "#ffc531"], ["🥗", "Kleiner Salat", 1, "#7be08a"], ["🍦", "Softeis", 1, "#7be0d8"]] },
    pizza_leonardo: { gruss: "Buongiorno Leon! Willkommen bei Pizza Leonardo. Hunger auf Pizza?", wand: "#fff7de", akzent: "#3cb371", boden: ["#fffbea", "#bdefd2"], tuch: "#ff6b6b", deko: "🍕",
      essen: [["🍝", "Monster-Spaghetti mit Seafood", 4, "#ff8a5c", 2.6], ["🍕", "Pizza Margherita", 3, "#ff5d5d"], ["🫑", "Gemüse-Pizza", 3, "#3cb371"], ["🍝", "Spaghetti Tomate", 2, "#ff5d5d"], ["🥗", "Bunter Salat", 1, "#7be08a"], ["🍋", "Zitronen-Limo", 1, "#ffd166"], ["🍨", "Eis-Becher", 2, "#ff8fbf"]] },
    sushi_restaurant: { gruss: "Konnichiwa Leon! Schön, dass du da bist. Dein Lieblingsessen wartet schon!", wand: "#fff6ee", akzent: "#ff5d8f", boden: ["#fff8ee", "#ffcfe0"], tuch: "#ff8fb5", deko: "🍣",
      essen: [["🍣", "Lachs-Sushi", 3, "#ff8a5c"], ["🍙", "Reis-Bällchen", 1, "#ffffff"], ["🍤", "Tempura-Garnele", 2, "#ffc531"], ["🥟", "Teigtaschen", 2, "#ffd166"], ["🍜", "Nudelsuppe", 2, "#ff8fb5"], ["🍡", "Bunte Mochi", 1, "#9b6bff"], ["🧃", "Apfelsaft", 1, "#7be08a"]] },
    fischer_fritz: { gruss: "Ahoi Leon! Willkommen bei Fischer-Fritz. Heute ganz frisch aus dem Meer!", wand: "#e6fbfa", akzent: "#16b5b0", boden: ["#f4fffd", "#a9ebe6"], tuch: "#5fa8d3", deko: "🦐",
      essen: [["🍝", "Monster-Spaghetti mit Seafood", 4, "#ff8a5c", 2.6], ["🐟", "Fischbrötchen", 2, "#5fa8d3"], ["🍤", "Garnelen", 3, "#ff8a5c"], ["🦑", "Tintenfisch-Ringe", 2, "#ffc531"], ["🍟", "Pommes", 1, "#ffd166"], ["🥒", "Gurkensalat", 1, "#7be08a"], ["🍋", "Zitronen-Limo", 1, "#ffd166"]] },
    salmegg_restaurant: { gruss: "Hallo Leon! Willkommen im Salmegg. Von hier siehst du direkt aufs Wasser!", wand: "#eefcff", akzent: "#16b5b0", boden: ["#f6fdff", "#bfe9ff"], tuch: "#ffc531", deko: "⚓",
      essen: [["🐟", "Lachs vom Grill", 3, "#ff8a5c"], ["🥔", "Ofen-Kartoffeln", 1, "#ffd166"], ["🍝", "Nudeln mit Soße", 2, "#ff5d5d"], ["🥗", "Gartensalat", 1, "#7be08a"], ["🍰", "Erdbeer-Kuchen", 2, "#ff8fbf"], ["🧃", "Apfelschorle", 1, "#7be0d8"]] },
    restaurant_bonamia: { gruss: "Willkommen im Bonami, Leon! Setz dich, hier ist unsere Karte.", wand: "#fff1e8", akzent: "#16b5b0", boden: ["#fffaf0", "#ffd2bd"], tuch: "#16b5b0", deko: "🍽️",
      essen: [["🍖", "Lamm vom Grill", 3, "#ff8a5c"], ["🍝", "Pasta", 2, "#ffd166"], ["🥗", "Bunter Salat", 1, "#7be08a"], ["🍚", "Butter-Reis", 1, "#ffffff"], ["🫓", "Warmes Fladenbrot", 1, "#ffc531"], ["🍮", "Vanille-Pudding", 2, "#ffd166"], ["🥤", "Orangen-Limo", 1, "#ff8a5c"]] },
    waffelhuette: { gruss: "Hallo Leon! In der Waffel-Hütte duftet es heute wieder himmlisch!", wand: "#e8fcf4", akzent: "#ff7fb0", boden: ["#f6fffb", "#ffcfe4"], tuch: "#ff7fb0", deko: "🧇",
      essen: [["🧇", "Puderzucker-Waffel", 2, "#ffffff"], ["🍓", "Erdbeer-Waffel", 3, "#ff5d5d"], ["🍫", "Schoko-Waffel", 3, "#ff8fbf"], ["🍦", "Waffel mit Eis", 3, "#7be0d8"], ["🍌", "Bananen-Waffel", 2, "#ffd166"], ["🥛", "Kakao", 1, "#ffc531"]] },
    eisdiele: { gruss: "Hallo Leon! Willkommen in der Regenbogen-Eisdiele. Welche Farbe heute?", wand: "#fff0f7", akzent: "#ff7fb0", boden: ["#fffafd", "#c4f0ff"], tuch: "#7be0d8", deko: "🍦",
      essen: [["🍦", "Regenbogen-Eis", 2, "#ff7fb0"], ["🍨", "Riesen-Eisbecher", 3, "#9b6bff"], ["🍧", "Wassereis Kirsch", 1, "#ff5d5d"], ["🍓", "Erdbeer-Shake", 2, "#ff8fbf"], ["🍪", "Keks-Eis", 2, "#ffd166"], ["🍒", "Kirsch-Becher", 2, "#ff5d5d"], ["🥥", "Kokos-Eis", 2, "#7be0d8"]] }
  };
  const MAX_WAHL = 3;

  let api = null;
  const defs = () => { const D = window.LC_DATA; return D ? Object.fromEntries(D.gebaeude.map(g => [g.id, g])) : {}; };

  // ---------- Spielstand ----------
  function stand() {
    const S = api && api.S; if (!S) return null;
    if (!S.restaurant || typeof S.restaurant !== "object") S.restaurant = {};
    const R = S.restaurant;
    if (!R.tag || typeof R.tag !== "object") R.tag = {};
    if (typeof R.besuche !== "number" || !isFinite(R.besuche)) R.besuche = 0;
    return R;
  }
  const einkommen = () => { try { return api && api.einkommen ? api.einkommen() || 0 : 0; } catch (e) { return 0; } };
  const preisEinheit = () => Math.max(2, einkommen() / 25);
  const preisVon = w => preisRund(w * preisEinheit());

  // ---------- Stil ----------
  const CSS = `
#rest{position:fixed;inset:0;z-index:80;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;font-family:Nunito,system-ui,sans-serif;color:#063b3a;background:linear-gradient(180deg,#ffe9a8,#ffd98a 60%,#ffc56b);animation:restEin .35s ease-out}
#rest[hidden]{display:none}
@keyframes restEin{from{opacity:0}to{opacity:1}}
#rest canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#rest .r-kopf{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) 0 calc(10px + env(safe-area-inset-left));z-index:3;pointer-events:none}
#rest .r-titel{background:#fff;border:3px solid var(--rk,#16b5b0);border-radius:99px;padding:5px 14px;font:700 17px Fredoka,system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 0 rgba(6,59,58,.15);max-width:48vw}
#rest .r-geld{background:#fff;border-radius:99px;padding:5px 12px;font:700 16px Fredoka,system-ui;box-shadow:0 4px 0 rgba(6,59,58,.15);white-space:nowrap}
#rest .r-raus{margin-left:auto;pointer-events:auto;border:3px solid #fff;border-radius:99px;padding:7px 14px;background:linear-gradient(135deg,#3fe0d8,#0b9f99);color:#fff;font:700 16px Fredoka,system-ui;box-shadow:0 4px 0 rgba(6,59,58,.25);white-space:nowrap}
#rest .r-raus:active{transform:translateY(2px)}
#rest .r-blase{position:absolute;left:50%;top:calc(58px + env(safe-area-inset-top));transform:translateX(-50%);max-width:min(88vw,520px);background:#fff;border-radius:20px;padding:9px 16px;font:700 16px/1.3 Fredoka,system-ui;text-align:center;box-shadow:0 5px 0 rgba(6,59,58,.12),0 8px 22px rgba(6,59,58,.18);z-index:3;pointer-events:none;transition:opacity .25s,transform .25s}
#rest .r-blase.weg{opacity:0;transform:translateX(-50%) translateY(-8px)}
#rest .r-blase b{color:var(--rk,#16b5b0)}
#rest .r-mmh{position:absolute;left:50%;top:34%;transform:translate(-50%,-50%) scale(.4);font:700 62px Fredoka,system-ui;color:#fff;-webkit-text-stroke:3px var(--rk,#ff5d8f);text-shadow:0 5px 0 rgba(6,59,58,.2);white-space:nowrap;pointer-events:none;z-index:3;opacity:0;transition:opacity .3s,transform .45s cubic-bezier(.2,1.6,.4,1)}
#rest .r-mmh.an{opacity:1;transform:translate(-50%,-50%) scale(1)}
#rest .r-karte{position:absolute;z-index:4;background:#fffdf6;border:4px solid #fff;border-radius:24px;box-shadow:0 0 0 3px var(--rk,#16b5b0),0 10px 30px rgba(6,59,58,.25);display:flex;flex-direction:column;overflow:hidden;transition:transform .35s cubic-bezier(.2,1.2,.4,1),opacity .25s}
#rest .r-karte[hidden]{display:none}
#rest .r-karte.weg{opacity:0;pointer-events:none}
#rest .r-k-kopf{padding:10px 16px 6px;text-align:center;background:repeating-linear-gradient(90deg,var(--rk,#16b5b0) 0 18px,#fff 18px 36px);border-bottom:3px solid var(--rk,#16b5b0)}
#rest .r-k-kopf h2{display:inline-block;margin:0;background:#fff;border-radius:14px;padding:2px 14px;font:700 21px Fredoka,system-ui}
#rest .r-k-inhalt{flex:1;overflow-y:auto;padding:10px 12px;-webkit-overflow-scrolling:touch;touch-action:pan-y}
#rest .r-k-fuss{padding:8px 12px 12px;border-top:2px dashed #ffe0a0}
#rest .r-k-fuss .knopf{margin:4px 0}
#rest .r-leise{color:#3d7a77;font-size:14px;text-align:center;margin:2px 0 6px}
#rest .r-gerichte{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#rest .r-g{display:flex;align-items:center;gap:8px;border:3px solid #ffe8b0;background:#fff;border-radius:16px;padding:6px 8px;text-align:left;font:700 15px/1.15 Fredoka,system-ui;color:#063b3a;position:relative;min-height:56px}
#rest .r-g i.e{font-style:normal;font-size:32px;line-height:1;flex:none;width:40px;text-align:center}
#rest .r-g span{flex:1;min-width:0;-webkit-hyphens:auto;hyphens:auto}
#rest .r-g small{display:block;font:700 13px Fredoka,system-ui;color:#3d7a77;margin-top:2px}
#rest .r-g.an{border-color:var(--rk,#16b5b0);background:#fff7d6;box-shadow:0 0 0 2px var(--rk,#16b5b0)}
#rest .r-g.an::after{content:"✓";position:absolute;right:-6px;top:-8px;width:24px;height:24px;border-radius:50%;background:var(--rk,#16b5b0);color:#fff;font:700 15px/24px Fredoka,system-ui;text-align:center;border:2px solid #fff}
#rest .r-g:disabled{opacity:.45}
#rest .r-zeile{display:flex;justify-content:space-between;align-items:center;font:700 17px Fredoka,system-ui;padding:6px 4px;border-bottom:2px dotted #ffe0a0}
#rest .r-summe{display:flex;justify-content:space-between;font:700 20px Fredoka,system-ui;padding:8px 4px 2px}
#rest .r-summe.durch b{text-decoration:line-through;color:#9aa8a6}
#rest .r-geschenk{margin:10px 0 2px;padding:10px;border-radius:16px;background:linear-gradient(135deg,#fff3b0,#ffd75e);text-align:center;font:700 18px/1.3 Fredoka,system-ui;animation:restWipp 1.4s ease-in-out infinite}
#rest .r-gross{font-size:46px;text-align:center;line-height:1.1;margin:4px 0}
#rest .r-danke{font:700 20px/1.3 Fredoka,system-ui;text-align:center;margin:4px 0}
@keyframes restWipp{0%,100%{transform:rotate(-1.5deg)}50%{transform:rotate(1.5deg) scale(1.03)}}
/* Hochkant: Karte unten; quer: Karte rechts */
#rest .r-karte{left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));max-height:58%}
@media (orientation:landscape){#rest .r-karte{left:auto;right:calc(10px + env(safe-area-inset-right));top:calc(54px + env(safe-area-inset-top));bottom:calc(8px + env(safe-area-inset-bottom));width:min(46vw,430px);max-height:none}
  #rest .r-blase{left:calc(27% + env(safe-area-inset-left) / 2);max-width:min(48vw,420px)}
  #rest.ohne-karte .r-blase{left:50%;max-width:min(70vw,520px)}}
@media (max-height:430px){#rest .r-g{min-height:48px;padding:4px 6px;font-size:14px}#rest .r-zeile{font-size:15px;padding:3px 4px}#rest .r-summe{font-size:17px;padding:4px 4px 0}#rest .r-geschenk{font-size:15px;padding:7px;margin-top:6px}#rest .r-gross{font-size:34px}#rest .r-danke{font-size:17px}#rest .r-k-inhalt{padding:6px 10px}#rest .r-k-fuss{padding:6px 10px 8px}#rest .r-g i.e{font-size:28px;width:34px}#rest .r-k-kopf h2{font-size:18px}#rest .r-blase{font-size:14px;padding:7px 12px}}
/* Ohne 3D: gemalter Raum */
#rest .r-raum{position:absolute;inset:0;display:none;background:linear-gradient(180deg,var(--rw,#fff3c4) 0 58%,var(--ra,#16b5b0) 58% 61%,#fffaf0 61%)}
#rest.ohne3d .r-raum{display:block}
#rest .r-fenster{position:absolute;top:16%;width:18%;height:26%;border:6px solid #fff;border-radius:14px;background:linear-gradient(180deg,#ffe9a8,#ffc56b 65%,#3fd6d0 65%,#16b5b0)}
#rest .r-tisch{position:absolute;left:50%;top:60%;transform:translateX(-50%);width:min(70vw,420px);height:22%;border-radius:50%;background:radial-gradient(ellipse at 50% 40%,#fff,#f3f3f3 60%,var(--rt,#ff6b6b) 61%);box-shadow:0 12px 0 rgba(6,59,58,.12)}
#rest .r-tisch-leute{position:absolute;left:50%;top:38%;transform:translateX(-50%);font-size:min(16vw,92px);line-height:1;white-space:nowrap}
#rest .r-teller2d{position:absolute;left:50%;top:58%;transform:translateX(-50%);display:flex;gap:4vw;font-size:min(14vw,80px);line-height:1}
#rest .r-teller2d i{font-style:normal;transition:transform .3s,opacity .3s}
#rest .r-kellner2d{position:absolute;top:30%;font-size:min(16vw,92px);line-height:1;transition:left 1.4s ease-in-out}
#rest-lauf{position:fixed;right:calc(14px + env(safe-area-inset-right));bottom:calc(196px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:6px;height:50px;padding:0 16px 0 10px;border-radius:25px;border:4px solid #fff;background:linear-gradient(135deg,#ffd84a,#f2a412);color:#063b3a;font:700 17px Fredoka,system-ui;box-shadow:0 5px 0 rgba(6,59,58,.3),0 8px 20px rgba(242,164,18,.4);z-index:9;animation:aktionRein .3s cubic-bezier(.2,1.6,.4,1)}
#rest-lauf[hidden]{display:none}
#rest-lauf span{font-size:22px}
@media (max-height:430px){#rest-lauf{height:46px;font-size:16px;bottom:calc(172px + env(safe-area-inset-bottom))}}
.ms-offen #rest-lauf,.rest-offen #rest-lauf{display:none}
`;
  function stilEinbauen() {
    if (document.getElementById("rest-stil")) return;
    const s = document.createElement("style"); s.id = "rest-stil"; s.textContent = CSS; document.head.appendChild(s);
  }

  // ---------- Zustand ----------
  let ov = null, el = {}, akt = null, zustand = "aus", wahl = [], bestellung = [], raf = 0, last = 0, zeitT = 0, phaseT = 0, tempo = 1, testFaktor = 1;
  let welt = null;   // 3D-Szene (oder null ohne WebGL)
  let blaseTimer = 0;

  function baueDom() {
    stilEinbauen();
    ov = document.createElement("div"); ov.id = "rest"; ov.hidden = true; ov.lang = "de";
    ov.innerHTML = `<div class="r-raum"></div>
      <div class="r-kopf"><span class="r-titel"></span><span class="r-geld"></span><button class="r-raus" type="button">🚪 Rausgehen</button></div>
      <div class="r-blase weg"></div><div class="r-mmh">Mmmh! 😋</div>
      <div class="r-karte" hidden><div class="r-k-kopf"><h2></h2></div><div class="r-k-inhalt"></div><div class="r-k-fuss"></div></div>`;
    document.body.appendChild(ov);
    el = { raum: ov.querySelector(".r-raum"), titel: ov.querySelector(".r-titel"), geld: ov.querySelector(".r-geld"), raus: ov.querySelector(".r-raus"), blase: ov.querySelector(".r-blase"),
      mmh: ov.querySelector(".r-mmh"), karte: ov.querySelector(".r-karte"), kKopf: ov.querySelector(".r-k-kopf h2"), kInhalt: ov.querySelector(".r-k-inhalt"), kFuss: ov.querySelector(".r-k-fuss") };
    el.raus.addEventListener("click", e => { e.stopPropagation(); schliessen(); });
    ov.addEventListener("contextmenu", e => e.preventDefault());
    ov.addEventListener("pointerdown", e => { if (zustand === "essen" && !e.target.closest("button")) tempo = 3; });   // tippen = schneller essen
    addEventListener("resize", () => { if (zustand !== "aus" && welt) welt.groesse(); });
    addEventListener("keydown", e => { if (zustand !== "aus" && (e.key || "").toLowerCase() === "escape") { e.preventDefault(); schliessen(); } });
    document.addEventListener("visibilitychange", () => { if (zustand !== "aus" && !document.hidden) schleife(); });
  }
  function geldAnzeigen() { const S = api && api.S; el.geld.innerHTML = `<i class="mz"></i> ${fmt(S ? S.muenzen : 0)}`; }
  function sag(txt, ms) {
    clearTimeout(blaseTimer);
    el.blase.innerHTML = txt; el.blase.classList.remove("weg");
    if (ms) blaseTimer = setTimeout(() => el.blase.classList.add("weg"), ms);
  }
  const blaseWeg = () => { clearTimeout(blaseTimer); el.blase.classList.add("weg"); };
  function karteZeigen(titel, inhalt, fuss) {
    el.kKopf.textContent = titel; el.kInhalt.innerHTML = inhalt; el.kFuss.innerHTML = fuss || "";
    el.karte.hidden = false; el.karte.classList.remove("weg"); el.kInhalt.scrollTop = 0; ov.classList.remove("ohne-karte");
  }
  function karteZu() { el.karte.classList.add("weg"); ov.classList.add("ohne-karte"); setTimeout(() => { if (el.karte.classList.contains("weg")) el.karte.hidden = true; }, 260); }

  // ---------- Ablauf ----------
  function speisekarte() {
    zustand = "karte"; wahl = [];
    const K = KARTEN[akt.id];
    const S = api && api.S, R = stand(), frei = R && R.tag[akt.id] !== heute();
    const zeichne = () => {
      karteZeigen("📜 Speisekarte",
        `<p class="r-leise">Tipp an, was du essen möchtest – bis zu ${MAX_WAHL} Sachen.${frei ? " 🎁" : ""}</p>
         <div class="r-gerichte">${K.essen.map((g, i) => `<button type="button" class="r-g${wahl.includes(i) ? " an" : ""}" data-i="${i}" ${!wahl.includes(i) && wahl.length >= MAX_WAHL ? "disabled" : ""}><i class="e">${g[0]}</i><span>${g[1]}<small><i class="mz"></i> ${fmt(preisVon(g[2]))}</small></span></button>`).join("")}</div>`,
        `<button type="button" class="knopf gold" id="r-bestellen" ${wahl.length ? "" : "disabled"}>${wahl.length ? `Bestellen (${wahl.length}) ✓` : "Such dir was aus 😋"}</button>`);
      el.kInhalt.querySelectorAll(".r-g").forEach(b => b.onclick = () => {
        const i = +b.dataset.i, k = wahl.indexOf(i);
        if (k >= 0) wahl.splice(k, 1); else if (wahl.length < MAX_WAHL) wahl.push(i); else return;
        sfx("tap"); const st = el.kInhalt.scrollTop; zeichne(); el.kInhalt.scrollTop = st;
      });
      const b = el.kFuss.querySelector("#r-bestellen"); if (b) b.onclick = bestellen;
    };
    zeichne();
    void S;
  }
  function bestellen() {
    if (zustand !== "karte" || !wahl.length) return;
    const K = KARTEN[akt.id];
    bestellung = wahl.map(i => ({ e: K.essen[i][0], name: K.essen[i][1], preis: preisVon(K.essen[i][2]), farbe: K.essen[i][3], gross: K.essen[i][4] || 1 }));
    karteZu(); sfx("richtig");
    sag(`Sehr gerne! ${bestellung.map(b => b.e).join(" ")} kommt sofort!`, 2600);
    zustand = "holen"; phaseT = 0; tempo = 1;
    if (welt) welt.kellnerLos(); else kellner2d("holen");
  }
  function servieren() {
    zustand = "servieren"; phaseT = 0;
    sag(bestellung.some(b => b.gross > 1) ? "Achtung, Monster-Portion! 🍝🦐 Die hat noch niemand ganz geschafft, Leon!" : "Bitte schön, Leon! Guten Appetit! 😊", 2800); sfx("muenze");
    if (welt) welt.tellerHin(bestellung); else teller2d(bestellung);
  }
  function essenLos() {
    zustand = "essen"; phaseT = 0; tempo = 1;
    el.mmh.textContent = "Mmmh! 😋"; el.mmh.classList.add("an"); sfx("richtig");
    setTimeout(() => el.mmh.classList.remove("an"), 1300);
    if (welt) welt.leonFreut();
  }
  function rechnung() {
    zustand = "rechnung"; blaseWeg();
    const S = api && api.S, R = stand();
    const summe = bestellung.reduce((s, b) => s + b.preis, 0);
    const gratis = !!R && R.tag[akt.id] !== heute();
    const zuWenig = !gratis && (!S || S.muenzen < summe);
    const bonus = gratis ? Math.max(15, preisRund(einkommen() * 0.8)) : 0;
    const zeilen = bestellung.map(b => `<div class="r-zeile"><span>${b.e} ${b.name}</span><span><i class="mz"></i> ${fmt(b.preis)}</span></div>`).join("");
    let extra = "", knopf = "";
    if (gratis) {
      extra = `<div class="r-geschenk">🎁 Der Koch lädt dich ein!<br>Heute ist es gratis – und du bekommst <i class="mz"></i> ${fmt(bonus)} Bonus!</div>`;
      knopf = `<button type="button" class="knopf gold" id="r-zahlen">Danke, lieber Koch! 💛</button>`;
    } else if (zuWenig) {
      extra = `<div class="r-geschenk">👨‍🍳 Heute geht es aufs Haus! Der Koch freut sich, dass es dir geschmeckt hat.</div>`;
      knopf = `<button type="button" class="knopf gold" id="r-zahlen">Danke! 💛</button>`;
    } else knopf = `<button type="button" class="knopf gold" id="r-zahlen">Bezahlen · <i class="mz"></i> ${fmt(summe)}</button>`;
    karteZeigen("🧾 Rechnung", `${zeilen}<div class="r-summe${gratis || zuWenig ? " durch" : ""}"><span>Zusammen</span><b><i class="mz"></i> ${fmt(summe)}</b></div>${extra}`, knopf);
    sag(gratis ? "Der Koch hat eine Überraschung für dich! 🎁" : "Hat es geschmeckt? Hier ist die Rechnung.", 0);
    el.kFuss.querySelector("#r-zahlen").onclick = () => bezahlt(summe, gratis, zuWenig, bonus);
    if (gratis || zuWenig) setTimeout(() => { el.kInhalt.scrollTop = el.kInhalt.scrollHeight; }, 400);
    sfx("oeffnen");
  }
  function bezahlt(summe, gratis, zuWenig, bonus) {
    if (zustand !== "rechnung") return;
    zustand = "fertig";
    const S = api && api.S, R = stand();
    let gezahlt = 0;
    if (S && R) {
      if (gratis) { R.tag[akt.id] = heute(); if (bonus > 0 && api.plusMuenzen) api.plusMuenzen(bonus); }
      else if (!zuWenig) { gezahlt = Math.min(summe, Math.max(0, S.muenzen)); S.muenzen -= gezahlt; }
      R.besuche++; R.zuletzt = akt.id;
      try { if (api.plusXP) api.plusXP(2); if (api.hud) api.hud(); if (api.dirty) api.dirty(); } catch (e) { }
    }
    letztes = { id: akt.id, summe, gezahlt, gratis, bonus: gratis ? bonus : 0, zuWenig };
    geldAnzeigen(); sfx(gratis ? "levelup" : "muenzen_viel");
    if (welt) welt.feiern(gratis);
    karteZeigen(gratis ? "🎉 Danke!" : "💛 Danke!", `<div class="r-gross">${gratis ? "🎁" : "😋"}</div>
      <p class="r-danke">${gratis ? `Bonus: <i class="mz"></i> +${fmt(bonus)}` : zuWenig ? "Lass es dir gut gehen!" : `Bezahlt: <i class="mz"></i> ${fmt(gezahlt)}`}</p>
      <p class="r-leise">Danke für deinen Besuch, Leon! Bis bald! 👋${gratis ? "<br>Morgen gibt es hier wieder eine Einladung." : ""}</p>`,
      `<button type="button" class="knopf" id="r-raus2">🚪 Rausgehen</button><button type="button" class="knopf hell" id="r-noch">🍽️ Noch was bestellen</button>`);
    el.kFuss.querySelector("#r-raus2").onclick = schliessen;
    el.kFuss.querySelector("#r-noch").onclick = () => { if (welt) welt.tischLeer(); else teller2d([]); sag("Gerne! Hier ist die Karte nochmal.", 2200); speisekarte(); };
    sag(gratis ? "Der Koch winkt dir zu! 👨‍🍳" : "Danke, Leon! Komm bald wieder!", 2500);
  }
  let letztes = null;

  // ---------- Bild-Schleife ----------
  function schleife() { if (!raf && zustand !== "aus" && !document.hidden) { last = 0; raf = requestAnimationFrame(schritt); } }
  function schritt(now) {
    raf = 0;
    if (zustand === "aus" || document.hidden) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000) * tempo * testFaktor; last = now; zeitT += dt; phaseT += dt;
    if (welt) {
      welt.update(dt, zeitT);
      if (zustand === "holen" && welt.kellnerDa()) servieren();
      else if (zustand === "servieren" && phaseT > 1.0) essenLos();
      else if (zustand === "essen" && welt.essen(dt)) rechnung();
    } else {
      if (zustand === "holen" && phaseT > 2.6) servieren();
      else if (zustand === "servieren" && phaseT > 1.0) essenLos();
      else if (zustand === "essen" && essen2d(dt)) rechnung();
    }
    raf = requestAnimationFrame(schritt);
  }

  // ---------- Ohne WebGL: gemalter Raum ----------
  let teller2dL = [], biss2d = 0, biss2dT = 0;
  function raum2d() {
    const K = KARTEN[akt.id];
    ov.style.setProperty("--rw", K.wand); ov.style.setProperty("--ra", K.akzent); ov.style.setProperty("--rt", K.tuch);
    el.raum.innerHTML = `<div class="r-fenster" style="left:8%"></div><div class="r-fenster" style="right:8%"></div>
      <div class="r-tisch-leute">🧒</div><div class="r-tisch"></div><div class="r-teller2d"></div><div class="r-kellner2d" style="left:72%">🤵</div>`;
  }
  function kellner2d(art) { const k = el.raum.querySelector(".r-kellner2d"); if (!k) return; k.style.left = art === "holen" ? "88%" : "64%"; if (art === "holen") setTimeout(() => { k.style.left = "64%"; }, 1300); }
  function teller2d(liste) {
    const t = el.raum.querySelector(".r-teller2d"); if (!t) return;
    t.innerHTML = liste.map(b => b.gross > 1 ? `<i style="font-size:2.2em">${b.e}🦐🦑</i>` : `<i>${b.e}</i>`).join(""); teller2dL = [...t.children].map((x, i) => ({ x, k: 1, b: liste[i] && liste[i].gross > 1 ? 0.07 : 0.34 })); biss2d = 0; biss2dT = 0;
  }
  function essen2d(dt) {
    biss2dT += dt; if (biss2dT < 0.75) return false; biss2dT = 0;
    const offen = teller2dL.filter(t => t.k > 0.05); if (!offen.length) return true;
    const t = offen[biss2d++ % offen.length]; t.k = Math.max(0, t.k - (t.b || 0.34)); t.x.style.transform = `scale(${0.3 + t.k * 0.7})`; if (t.k <= 0.05) t.x.style.opacity = "0";
    sfx("tap"); return false;
  }

  // ======================================================================
  // 3D-Szene
  // ======================================================================
  function baueWelt(id) {
    const THREE = window.THREE; if (!THREE || !THREE.WebGLRenderer) return null;
    const K = KARTEN[id], def = defs()[id] || { name: "Restaurant", icon: "🍽️" };
    let renderer;
    try {
      const cv = document.createElement("canvas");
      const ctx = cv.getContext("webgl", { antialias: true, alpha: false }) || cv.getContext("experimental-webgl", { antialias: true, alpha: false });
      if (!ctx) return null;
      renderer = new THREE.WebGLRenderer({ canvas: cv, context: ctx, antialias: true, powerPreference: "low-power" });
    } catch (e) { return null; }
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(new THREE.Color("#ffe3a0").convertSRGBToLinear(), 1);
    ov.insertBefore(renderer.domElement, ov.firstChild);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(new THREE.Color("#fff1cc").convertSRGBToLinear(), 9, 20);
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 40);
    const weg = [];   // Geometrien, Materialien, Texturen
    const merk = x => { weg.push(x); return x; };
    const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
    const lambert = (hex, o) => merk(new THREE.MeshLambertMaterial(Object.assign({ color: lin(hex) }, o || {})));
    const leinwand = (w, h, mal) => { const c = document.createElement("canvas"); c.width = w; c.height = h; mal(c.getContext("2d"), w, h); return c; };
    const tex = (c, rep) => { const t = merk(new THREE.CanvasTexture(c)); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };
    const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

    // Licht: warm und hell
    scene.add(new THREE.HemisphereLight(lin("#fffaf0"), lin("#ffd9b0"), 0.72));
    const sonne = new THREE.DirectionalLight(lin("#fff1d0"), 0.55); sonne.position.set(2.5, 6, 4); scene.add(sonne);
    scene.add(new THREE.AmbientLight(lin("#ffffff"), 0.1));

    // ---- Statische Möbel: alles mit Vertex-Farben zu EINEM Mesh verschmolzen (ein Draw Call) ----
    const teile = [], M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), SK = new THREE.Vector3();
    function teil(geo, hex, x, y, z, rx, ry, rz, sx, sy, sz) {
      let g = geo.index ? geo.toNonIndexed() : geo.clone(); geo.dispose();
      E.set(rx || 0, ry || 0, rz || 0); Q.setFromEuler(E); V.set(x, y, z); SK.set(sx || 1, sy || sx || 1, sz || sx || 1);
      M4.compose(V, Q, SK); g.applyMatrix4(M4);
      const c = lin(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3)); teile.push(g);
    }
    const box = (w, h, d, hex, x, y, z, ry) => teil(new THREE.BoxGeometry(w, h, d), hex, x, y, z, 0, ry || 0, 0);
    const zyl = (rt, rb, h, hex, x, y, z, seg) => teil(new THREE.CylinderGeometry(rt, rb, h, seg || 20), hex, x, y, z);
    const kugel = (r, hex, x, y, z, sy) => teil(new THREE.SphereGeometry(r, 14, 10), hex, x, y, z, 0, 0, 0, 1, sy || 1, 1);
    function verschmelzen() {
      let n = 0; teile.forEach(g => { n += g.attributes.position.count; });
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
      teile.forEach(g => { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); });
      const g = merk(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.computeBoundingSphere();
      return new THREE.Mesh(g, merk(new THREE.MeshLambertMaterial({ vertexColors: true })));
    }

    // Raum: 10 m breit, 8 m tief, Rückwand bei z = -4
    const RW = 5, RZ = -4, HOCH = 3.4;
    const bodenT = tex(leinwand(128, 128, (g, w) => { g.fillStyle = K.boden[0]; g.fillRect(0, 0, w, w); g.fillStyle = K.boden[1]; g.fillRect(0, 0, w / 2, w / 2); g.fillRect(w / 2, w / 2, w / 2, w / 2); g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 3; g.strokeRect(0, 0, w, w); }), [10, 8]);
    const boden = new THREE.Mesh(merk(new THREE.PlaneGeometry(RW * 2, 8)), merk(new THREE.MeshLambertMaterial({ map: bodenT })));
    boden.rotation.x = -Math.PI / 2; boden.position.set(0, 0, 0); scene.add(boden);
    // Wände: oben Wandfarbe, unten ein Streifen in Akzentfarbe, dazwischen goldene Leiste
    const wandT = tex(leinwand(64, 256, (g, w, h) => {
      g.fillStyle = K.wand; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,.45)"; for (let y = 0; y < h * 0.66; y += 32) g.fillRect(0, y, w, 14);   // zarte Streifen
      g.fillStyle = "#ffc531"; g.fillRect(0, h * 0.66, w, 8);
      g.fillStyle = K.akzent; g.fillRect(0, h * 0.66 + 8, w, h); g.fillStyle = "rgba(255,255,255,.25)"; for (let x = 0; x < w; x += 32) g.fillRect(x, h * 0.66 + 8, 6, h);
    }), [6, 1]);
    const wandM = merk(new THREE.MeshLambertMaterial({ map: wandT }));
    const wand = (w, x, z, ry) => { const m = new THREE.Mesh(merk(new THREE.PlaneGeometry(w, HOCH)), wandM); m.position.set(x, HOCH / 2, z); m.rotation.y = ry; scene.add(m); };
    wand(RW * 2, 0, RZ, 0); wand(8, -RW, 0, Math.PI / 2); wand(8, RW, 0, -Math.PI / 2);
    // Fenster mit goldenem Himmel, türkisem Meer und einer Palme
    const fensterT = tex(leinwand(256, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#ffe9a8"); gr.addColorStop(0.62, "#ffc56b"); gr.addColorStop(0.62, "#46e3ea"); gr.addColorStop(1, "#16b5b0");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = "#fff6c8"; g.beginPath(); g.arc(w * 0.68, h * 0.5, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,.9)"; [[50, 60, 30], [80, 52, 24], [170, 80, 22], [195, 74, 18]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });
      g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 4; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(20 + k * 60, 190 + k * 9); g.lineTo(56 + k * 60, 190 + k * 9); g.stroke(); }
      g.strokeStyle = "#ffb347"; g.lineWidth = 9; g.beginPath(); g.moveTo(52, h); g.quadraticCurveTo(44, 190, 64, 130); g.stroke();
      g.fillStyle = "#3fcf5c"; for (let k = 0; k < 6; k++) { const a = -Math.PI * 0.95 + k * 0.4; g.beginPath(); g.ellipse(64 + Math.cos(a) * 26, 130 + Math.sin(a) * 14, 32, 9, a, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = "#ffffff"; g.lineWidth = 14; g.strokeRect(0, 0, w, h); g.lineWidth = 8; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
      g.strokeStyle = "#ffc531"; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18);
    }));
    const fensterM = merk(new THREE.MeshBasicMaterial({ map: fensterT })), fensterG = merk(new THREE.PlaneGeometry(1.7, 1.6));
    [[-3.3, RZ + 0.01, 0], [3.3, RZ + 0.01, 0], [-RW + 0.01, -1.0, Math.PI / 2], [RW - 0.01, 0.6, -Math.PI / 2]].forEach(([x, z, ry]) => { const m = new THREE.Mesh(fensterG, fensterM); m.position.set(x, 1.85, z); m.rotation.y = ry; scene.add(m); });
    // Schild an der Rückwand
    const schildT = tex(leinwand(1024, 256, (g, w, h) => {
      g.fillStyle = "#ffffff"; rr(g, 6, 6, w - 12, h - 12, 60); g.fill();
      g.lineWidth = 14; g.strokeStyle = "#ffc531"; rr(g, 14, 14, w - 28, h - 28, 54); g.stroke();
      g.fillStyle = K.akzent; g.textAlign = "center"; g.textBaseline = "middle";
      let px = 112; g.font = `700 ${px}px Fredoka, Nunito, system-ui, sans-serif`;
      const txt = def.name; while (g.measureText(txt).width > w - 300 && px > 40) { px -= 6; g.font = `700 ${px}px Fredoka, Nunito, system-ui, sans-serif`; }
      g.fillText(txt, w / 2 + 50, h / 2 + 6);
      g.font = "120px system-ui, sans-serif"; g.fillText(def.icon || K.deko, 120, h / 2 + 8);
    }));
    const schild = new THREE.Mesh(merk(new THREE.PlaneGeometry(3.2, 0.8)), merk(new THREE.MeshBasicMaterial({ map: schildT, transparent: true })));
    schild.position.set(0, 2.5, RZ + 0.03); scene.add(schild);
    // Wimpel-Girlande quer durch den Raum
    const wimpelT = tex(leinwand(512, 64, (g, w, h) => {
      const F = [K.akzent, "#ffc531", "#ffffff", K.tuch, "#7be0d8", "#ff8fbf"];
      g.strokeStyle = "#ffffff"; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 6); g.lineTo(w, 6); g.stroke();
      for (let k = 0; k < 16; k++) { g.fillStyle = F[k % F.length]; g.beginPath(); g.moveTo(k * 32 + 2, 6); g.lineTo(k * 32 + 30, 6); g.lineTo(k * 32 + 16, 58); g.closePath(); g.fill(); }
    }));
    const wimpelM = merk(new THREE.MeshBasicMaterial({ map: wimpelT, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
    [[-0.9, 3.0], [1.2, 3.05]].forEach(([z, y], k) => { const m = new THREE.Mesh(merk(new THREE.PlaneGeometry(RW * 2, 0.42)), wimpelM); m.position.set(0, y, z - 1.2 * k); scene.add(m); });

    // Theke hinten rechts mit Vitrine
    const TX = 2.7, TZ = -2.9;
    box(2.6, 1.0, 0.7, K.akzent, TX, 0.5, TZ); box(2.75, 0.08, 0.85, "#ffffff", TX, 1.04, TZ); box(2.6, 0.12, 0.72, "#ffc531", TX, 0.06, TZ);
    for (let k = 0; k < 5; k++) box(0.08, 0.86, 0.02, "#ffffff", TX - 1.04 + k * 0.52, 0.5, TZ + 0.36);
    box(2.2, 0.06, 0.4, "#ffffff", TX, 1.8, RZ + 0.25); box(2.2, 0.06, 0.4, "#ffffff", TX, 2.25, RZ + 0.25);   // Regal
    ["#ff8fbf", "#7be0d8", "#ffd166", "#ff5d5d", "#9b6bff", "#7be08a"].forEach((c, k) => { zyl(0.07, 0.07, 0.22, c, TX - 0.9 + k * 0.36, 1.94, RZ + 0.25, 10); zyl(0.06, 0.06, 0.18, c, TX - 0.75 + k * 0.3, 2.37, RZ + 0.25, 10); });
    // Kasse und Glocke
    box(0.32, 0.18, 0.26, "#ffffff", TX + 0.9, 1.17, TZ); kugel(0.08, "#ffc531", TX - 0.9, 1.12, TZ + 0.1, 0.7);

    // Tische und Stühle (Leons Tisch in der Mitte vorne)
    const TISCH_H = 0.76;
    function tisch(x, z, r, tuch) {
      zyl(r, r, 0.06, "#ffffff", x, TISCH_H, z, 28); zyl(r + 0.02, r + 0.02, 0.1, tuch, x, TISCH_H - 0.07, z, 28);
      zyl(0.05, 0.05, TISCH_H - 0.1, "#ffc531", x, (TISCH_H - 0.1) / 2, z, 10); zyl(0.28, 0.32, 0.04, "#ffc531", x, 0.02, z, 18);
      kugel(0.06, "#ffffff", x + r * 0.45, TISCH_H + 0.07, z - r * 0.4, 1.4); kugel(0.05, K.tuch, x + r * 0.45, TISCH_H + 0.16, z - r * 0.4);   // Blumenvase
    }
    function stuhl(x, z, ry, farbe) {
      const sx = Math.sin(ry), sz = Math.cos(ry);
      zyl(0.22, 0.22, 0.06, farbe, x, 0.46, z, 16); zyl(0.03, 0.03, 0.44, "#ffffff", x, 0.23, z, 8); zyl(0.17, 0.19, 0.03, "#ffffff", x, 0.015, z, 14);
      teil(new THREE.BoxGeometry(0.42, 0.42, 0.05), farbe, x - sx * 0.2, 0.74, z - sz * 0.2, 0, ry, 0);
      teil(new THREE.BoxGeometry(0.04, 0.3, 0.04), "#ffffff", x - sx * 0.2 + sz * 0.16, 0.58, z - sz * 0.2 - sx * 0.16, 0, ry, 0);
      teil(new THREE.BoxGeometry(0.04, 0.3, 0.04), "#ffffff", x - sx * 0.2 - sz * 0.16, 0.58, z - sz * 0.2 + sx * 0.16, 0, ry, 0);
    }
    tisch(0, 0, 0.62, K.tuch); stuhl(0, -0.78, 0, K.akzent);   // Leons Platz (schaut zur Kamera)
    [[-3.0, -1.4], [-3.4, 1.4], [3.4, 0.9]].forEach(([x, z], k) => {
      tisch(x, z, 0.5, k % 2 ? "#ffc531" : K.tuch);
      stuhl(x - 0.72, z, -Math.PI / 2, k % 2 ? K.akzent : "#7be0d8"); stuhl(x + 0.72, z, Math.PI / 2, k % 2 ? K.akzent : "#7be0d8");
    });
    // Pflanzen in den Ecken (bunte Töpfe, frisches Grün)
    function pflanze(x, z, gr, topf) {
      zyl(0.22 * gr, 0.17 * gr, 0.42 * gr, topf, x, 0.21 * gr, z, 14); zyl(0.23 * gr, 0.23 * gr, 0.05 * gr, "#ffffff", x, 0.43 * gr, z, 14);
      kugel(0.34 * gr, "#3fcf5c", x, 0.82 * gr, z); kugel(0.26 * gr, "#5fe07a", x + 0.18 * gr, 1.05 * gr, z + 0.06 * gr); kugel(0.22 * gr, "#2fbf58", x - 0.16 * gr, 1.1 * gr, z - 0.04 * gr);
      kugel(0.06 * gr, "#ff8fbf", x + 0.1 * gr, 1.28 * gr, z + 0.16 * gr); kugel(0.05 * gr, "#ffd166", x - 0.22 * gr, 0.98 * gr, z + 0.26 * gr);
    }
    pflanze(-4.4, -3.4, 1.4, "#7be0d8"); pflanze(4.5, -1.6, 1.2, "#ff8fbf"); pflanze(-4.5, 0.1, 1.0, "#ffc531"); pflanze(1.0, -3.55, 0.9, "#ff8fbf"); pflanze(-1.0, -3.55, 0.9, "#7be0d8");
    // Hängelampen (gold)
    [[-2.6, -1.0], [0, -0.1], [2.6, -1.4]].forEach(([x, z]) => { zyl(0.01, 0.01, 0.8, "#ffffff", x, HOCH - 0.4, z, 6); teil(new THREE.SphereGeometry(0.24, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), "#ffc531", x, HOCH - 0.86, z); kugel(0.1, "#fff8d6", x, HOCH - 0.88, z); });
    const moebel = verschmelzen(); scene.add(moebel);

    // ---- Leuchtende Lampen-Kerne (ein Material, MeshBasic) ----
    // ---- Figuren: Leon am Tisch, Kellner, Koch hinter der Theke ----
    const FIG = [];
    const groesse = (o, m) => { const b = new THREE.Box3().setFromObject(o), h = b.max.y - b.min.y; if (h > 0) o.scale.setScalar(m / h); return o; };
    function einfacheFigur(hemd, kopfHex) {
      const g = new THREE.Group();
      const m1 = lambert(hemd), m2 = lambert(kopfHex || "#f6d0aa"), m3 = lambert("#23264a");
      const k = new THREE.Mesh(merk(new THREE.CylinderGeometry(0.2, 0.24, 0.8, 14)), m1); k.position.y = 0.9; g.add(k);
      const b = new THREE.Mesh(merk(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 10)), m3); b.position.y = 0.25; g.add(b);
      const kopf = new THREE.Mesh(merk(new THREE.SphereGeometry(0.2, 16, 12)), m2); kopf.position.y = 1.5; g.add(kopf);
      g.update = (dt, z) => { if (z === "gehen") k.rotation.z = Math.sin(zeitT * 10) * 0.05; else k.rotation.z = 0; };
      g.spiele = () => { }; g.gesicht = () => { }; g.dispose = () => { };
      return g;
    }
    const M = window.LC_MODELLE;
    let leon, kellner, koch;
    try { leon = M && M.leon ? M.leon({ srgb: true, detail: "normal" }) : null; } catch (e) { leon = null; }
    if (!leon) leon = einfacheFigur("#1f2b63");
    groesse(leon, 1.4); leon.position.set(0, -0.12, -0.72); leon.rotation.y = 0; scene.add(leon); FIG.push(leon);
    try { kellner = M && M.person ? M.person({ typ: "erwachsener", look: "kellner", seed: 11, haarFarbe: "#2b2230", weiblich: false, farbe: K.akzent, einfach: true, srgb: true, detail: "normal" }) : null; } catch (e) { kellner = null; }
    if (!kellner) kellner = einfacheFigur(K.akzent);
    groesse(kellner, 1.74); scene.add(kellner); FIG.push(kellner);
    try { koch = M && M.person ? M.person({ typ: "koch", seed: 77, einfach: true, srgb: true, detail: "normal" }) : null; } catch (e) { koch = null; }
    if (!koch) koch = einfacheFigur("#ffffff");
    groesse(koch, 1.78); koch.position.set(TX - 0.2, 0, TZ - 0.55); koch.rotation.y = 0.15; scene.add(koch); FIG.push(koch);
    // Weiße Schürze für den Kellner (kleine Platte vor dem Bauch, folgt ihm)
    const tablett = new THREE.Group(); scene.add(tablett);
    const tabM = new THREE.Mesh(merk(new THREE.CylinderGeometry(0.3, 0.3, 0.025, 24)), lambert("#ffc531")); tablett.add(tabM);
    const tabR = new THREE.Mesh(merk(new THREE.TorusGeometry(0.3, 0.018, 6, 24)), lambert("#ffffff")); tabR.rotation.x = Math.PI / 2; tabR.position.y = 0.02; tablett.add(tabR);
    tablett.visible = false;

    // Kellner-Wege: steht neben Leons Tisch, holt das Essen an der Theke
    const PLATZ = new THREE.Vector3(1.05, 0, -0.2), THEKE = new THREE.Vector3(TX - 0.6, 0, TZ + 0.85);
    kellner.position.copy(PLATZ); kellner.rotation.y = -Math.PI / 2 - 0.5;
    const K_ = { ziel: null, weg: [], warten: 0, traegt: false, da: false };
    function zu(ziel, dt, v) {
      const dx = ziel.x - kellner.position.x, dz = ziel.z - kellner.position.z, d = Math.hypot(dx, dz);
      if (d < 0.03) return true;
      const s = Math.min(d, v * dt); kellner.position.x += dx / d * s; kellner.position.z += dz / d * s;
      const soll = Math.atan2(dx, dz); let dr = soll - kellner.rotation.y; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2;
      kellner.rotation.y += dr * Math.min(1, dt * 10);
      return false;
    }
    const drehZu = (x, z, dt) => { const soll = Math.atan2(x - kellner.position.x, z - kellner.position.z); let dr = soll - kellner.rotation.y; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2; kellner.rotation.y += dr * Math.min(1, dt * 6); };

    // ---- Teller und Essen (Teller als Mesh, Essen als große Emoji-Sprites) ----
    const tellerG = merk(new THREE.CylinderGeometry(0.17, 0.13, 0.035, 24)), randG = merk(new THREE.TorusGeometry(0.155, 0.014, 6, 24));
    const weissM = lambert("#ffffff");
    const emojiTex = {};
    const emojiT = e => emojiTex[e] || (emojiTex[e] = tex(leinwand(128, 128, (g, w, h) => { g.textAlign = "center"; g.textBaseline = "middle"; g.font = "104px system-ui, 'Noto Color Emoji', 'Apple Color Emoji', sans-serif"; g.fillText(e, w / 2, h / 2 + 6); })));
    let teller = [];
    function tellerBauen(liste) {
      tellerWeg();
      teller = liste.map((b, k) => {
        const grp = new THREE.Group();
        const t = new THREE.Mesh(tellerG, weissM); grp.add(t);
        const r = new THREE.Mesh(randG, lambert(b.farbe || K.akzent)); r.rotation.x = Math.PI / 2; r.position.y = 0.02; grp.add(r);
        const sm = merk(new THREE.SpriteMaterial({ map: emojiT(b.e), transparent: true, depthWrite: false }));
        const sp = new THREE.Sprite(sm); sp.center.set(0.5, 0.12); sp.scale.set(0.36, 0.36, 1); sp.position.y = 0.02; grp.add(sp);
        if (b.gross > 1) {   // Riesen-Portion: größerer Teller, Garnelen und Tintenfisch obendrauf
          [["🍝", -0.3, 0.42, 0.75], ["🍝", 0.3, 0.42, 0.75], ["🍝", 0, 0.78, 0.7], ["🦐", -0.42, 0.12, 0.38], ["🦑", 0.42, 0.16, 0.38], ["🦐", -0.1, 0.62, 0.34], ["🐚", 0.22, 0.95, 0.3], ["🦞", 0.02, 1.15, 0.42], ["🦐", 0.38, 0.6, 0.32], ["🍋", -0.36, 0.86, 0.26]].forEach(([e, x, y, g]) => { const z = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: emojiT(e), transparent: true, depthWrite: false }))); z.scale.set(g, g, 1); z.position.set(x, y, 0.01); sp.add(z); });
        }
        grp.userData = { sp, k: 1, ziel: null, start: null, t: 0, biss: b.gross > 1 ? 0.07 : 0.34, gr: b.gross || 1 };
        return grp;
      });
    }
    function tellerWeg() { teller.forEach(g => { if (g.parent) g.parent.remove(g); g.children.forEach(c => { if (c.material && c.material !== weissM) c.material.dispose(); }); }); teller = []; }
    const PLAETZE = [[[0, 0.2]], [[-0.22, 0.2], [0.22, 0.2]], [[-0.34, 0.16], [0, 0.3], [0.34, 0.16]]];

    // ---- Herzchen und Sterne ----
    const FUNK = [], FUNK_E = ["💖", "⭐", "✨", "💛", "😋"];
    for (let i = 0; i < 14; i++) { const s = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: emojiT(FUNK_E[i % FUNK_E.length]), transparent: true, depthWrite: false }))); s.visible = false; s.userData = { l: 0, v: new THREE.Vector3() }; scene.add(s); FUNK.push(s); }
    let funkI = 0;
    function funken(x, y, z, n, kraft) {
      for (let k = 0; k < n; k++) {
        const s = FUNK[funkI++ % FUNK.length]; s.visible = true; s.position.set(x + (Math.random() - 0.5) * 0.2, y, z + (Math.random() - 0.5) * 0.2);
        s.userData.l = 1; s.userData.v.set((Math.random() - 0.5) * 0.8 * kraft, 0.9 + Math.random() * 0.8 * kraft, (Math.random() - 0.5) * 0.4); s.scale.setScalar(0.01);
      }
    }
    // Deko-Emoji auf der Theke
    const dekoS = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: emojiT(K.deko), transparent: true }))); dekoS.center.set(0.5, 0); dekoS.scale.set(0.55, 0.55, 1); dekoS.position.set(TX + 0.35, 1.08, TZ + 0.05); scene.add(dekoS);

    // ---- Kamera ----
    const versatz = { x: 0, y: 0 };
    let W = 1, H = 1;
    function groesseSetzen() {
      W = ov.clientWidth || innerWidth; H = ov.clientHeight || innerHeight;
      let dpr = Math.min(2, window.devicePixelRatio || 1); if (W * H * dpr * dpr > 2.4e6) dpr = Math.max(1, Math.sqrt(2.4e6 / (W * H)));
      renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
      camera.aspect = W / H; camera.fov = W / H < 1 ? 60 : 46; camera.updateProjectionMatrix();
    }
    groesseSetzen();
    const BLICK = new THREE.Vector3();
    function kamera(t, dt) {
      const quer = W >= H, karte = !el.karte.hidden && !el.karte.classList.contains("weg");
      const zx = karte && quer ? W * 0.23 : 0, zy = karte && !quer ? H * 0.2 : 0;
      versatz.x += (zx - versatz.x) * Math.min(1, dt * 4); versatz.y += (zy - versatz.y) * Math.min(1, dt * 4);
      const nah = zustand === "essen" || zustand === "servieren" ? 1 : 0;
      kamera.n = (kamera.n || 0) + (nah - (kamera.n || 0)) * Math.min(1, dt * 1.5);
      const n = kamera.n, abst = quer ? 1 : 1.12;
      camera.position.set(Math.sin(t * 0.22) * 0.35, 1.95 - n * 0.2 + (quer ? 0 : 0.3), (3.3 - n * 0.6) * abst);
      BLICK.set(Math.sin(t * 0.22) * 0.12, 0.98, -0.5); camera.lookAt(BLICK);
      if (Math.abs(versatz.x) > 0.5 || Math.abs(versatz.y) > 0.5) camera.setViewOffset(W, H, versatz.x, versatz.y, W, H); else camera.clearViewOffset();
    }

    // ---- Ablauf-Steuerung ----
    let essZeit = 0, bissN = 0;
    const tmp = new THREE.Vector3();
    const api3d = {
      groesse: groesseSetzen,
      kellnerLos() { K_.weg = [THEKE]; K_.da = false; K_.traegt = false; K_.warten = 0; tellerBauen(bestellung); },
      kellnerDa: () => K_.da,
      tellerHin() {
        let pl = PLAETZE[Math.min(3, teller.length) - 1] || PLAETZE[0];
        const mi = bestellung.findIndex(b => b.gross > 1);
        if (mi >= 0) { const rest = [[-0.45, 0.38], [0.45, 0.38]]; let r = 0; pl = teller.map((_, k) => k === mi ? [0, 0.1] : rest[r++ % 2]); }   // Monster-Teller in die Mitte
        teller.forEach((g, k) => { const wp = new THREE.Vector3(); g.getWorldPosition(wp); scene.attach(g); g.userData.start = wp; g.userData.ziel = new THREE.Vector3(pl[k][0], TISCH_H + 0.035, pl[k][1]); g.userData.t = 0; });
        tablett.visible = false; K_.traegt = false;
      },
      tischLeer() { tellerWeg(); },
      leonFreut() { try { leon.gesicht && leon.gesicht("lachen"); leon.spiele && leon.spiele("jubeln"); } catch (e) { } essZeit = 0; bissN = 0; funken(0, TISCH_H + 0.25, 0.4, 5, 1); },
      essen(dt) {
        essZeit += dt;
        if (essZeit < 0.8) return false;
        if (essZeit > 0.8 + bissN * 0.7) {
          const offen = teller.filter(g => g.userData.k > 0.02);
          if (!offen.length) return essZeit > 1.2 + bissN * 0.7;
          const g = offen[bissN % offen.length]; g.userData.k = Math.max(0, g.userData.k - (g.userData.biss || 0.34));
          g.getWorldPosition(tmp); funken(tmp.x, tmp.y + 0.2, tmp.z + 0.12, 2, 0.7); sfx("tap");
          if (bissN % 3 === 1) { try { leon.gesicht && leon.gesicht(bissN % 2 ? "lachen" : "froh"); } catch (e) { } }
          bissN++;
        }
        return false;
      },
      feiern(gross) { funken(0, TISCH_H + 0.3, 0.35, gross ? 12 : 6, 1.4); try { leon.spiele && leon.spiele("jubeln"); koch.spiele && koch.spiele("winken"); kellner.spiele && kellner.spiele("winken"); } catch (e) { } },
      update(dt, t) {
        // Kellner laufen lassen
        let zust = "stehen";
        if (K_.weg.length) {
          zust = "gehen";
          if (zu(K_.weg[0], dt, 1.5)) {
            const war = K_.weg.shift();
            if (war === THEKE) { K_.warten = 1.1; try { koch.spiele && koch.spiele("winken"); } catch (e) { } }
          }
        } else if (K_.warten > 0) {
          drehZu(TX, TZ, dt); K_.warten -= dt;
          if (K_.warten <= 0) {   // Teller aufs Tablett, zurück zum Tisch
            K_.traegt = true; tablett.visible = true;
            teller.forEach((g, k) => { g.position.set((k - (teller.length - 1) / 2) * 0.17, 0.03, (k % 2) * 0.06 - 0.03); g.scale.setScalar(0.62 * Math.min(1.6, g.userData.gr || 1)); tablett.add(g); });
            K_.weg = [new THREE.Vector3(1.9, 0, -0.6), PLATZ];
          }
        } else {
          if (!K_.da && K_.traegt === true && kellner.position.distanceTo(PLATZ) < 0.05) K_.da = true;
          drehZu(0, 0.1, dt);
        }
        try { kellner.update(dt, zust); } catch (e) { }
        if (tablett.visible) {
          const r = kellner.rotation.y;
          tablett.position.set(kellner.position.x + Math.sin(r) * 0.34, 1.08 + (zust === "gehen" ? Math.abs(Math.sin(t * 9)) * 0.015 : 0), kellner.position.z + Math.cos(r) * 0.34);
          tablett.rotation.y = r;
        }
        // Teller vom Tablett auf den Tisch gleiten lassen
        teller.forEach(g => {
          const u = g.userData;
          if (u.ziel && u.t < 1) { u.t = Math.min(1, u.t + dt * 2.2); const e = u.t * u.t * (3 - 2 * u.t); g.position.lerpVectors(u.start, u.ziel, e); g.position.y += Math.sin(u.t * Math.PI) * 0.15; const gr = u.gr || 1, g0 = 0.62 * Math.min(1.6, gr); g.scale.setScalar(g0 + (gr - g0) * e); }
          const ks = u.k <= 0.02 ? 0 : 0.35 + u.k * 0.65; const s = u.sp.scale.x + (0.36 * ks - u.sp.scale.x) * Math.min(1, dt * 10);
          u.sp.scale.set(s, s, 1); u.sp.visible = s > 0.01;
        });
        // Funken
        FUNK.forEach(s => {
          const u = s.userData; if (u.l <= 0) { s.visible = false; return; }
          u.l -= dt * 0.8; s.position.addScaledVector(u.v, dt); u.v.y -= dt * 0.6;
          const k = u.l > 0.8 ? (1 - u.l) / 0.2 : 1; s.scale.setScalar(0.2 * k * (0.6 + u.l * 0.4)); s.material.opacity = Math.min(1, u.l * 2);
        });
        try { leon.update(dt); koch.update(dt); } catch (e) { }
        dekoS.position.y = 1.08 + Math.sin(t * 2) * 0.02;
        kamera(t, dt);
        renderer.render(scene, camera);
      },
      zahlen: () => { try { const i = renderer.info.render; return { calls: i.calls, dreiecke: i.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }; } catch (e) { return null; } },
      abbauen() {
        tellerWeg();
        FIG.forEach(f => { try { if (f.dispose) f.dispose(); } catch (e) { } if (f.parent) f.parent.remove(f); });
        scene.traverse(o => { if (o.isSprite && o.geometry) o.geometry.dispose(); if (o.isMesh) { if (o.geometry) o.geometry.dispose(); } });
        weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) { } });
        try { renderer.renderLists && renderer.renderLists.dispose(); } catch (e) { }
        try { renderer.dispose(); } catch (e) { }
        try { renderer.forceContextLoss(); } catch (e) { }
        if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
    return api3d;
  }

  // ---------- Öffnen / Schließen ----------
  function start(id) {
    if (!KARTEN[id] || zustand !== "aus") return false;
    if (window.LC_MINISPIELE && window.LC_MINISPIELE.aktiv()) return false;
    if (window.LC_FUSSBALL && window.LC_FUSSBALL.aktiv()) return false;
    if (!ov) baueDom();
    const def = defs()[id] || { name: "Restaurant", icon: "🍽️" }, K = KARTEN[id];
    akt = { id, name: def.name, icon: def.icon };
    zustand = "rein"; zeitT = 0; phaseT = 0; tempo = 1; bestellung = []; wahl = []; letztes = null;
    ov.style.setProperty("--rk", K.akzent);
    el.titel.textContent = `${def.icon} ${def.name}`; geldAnzeigen();
    el.karte.hidden = true; el.mmh.classList.remove("an"); blaseWeg();
    ov.hidden = false; document.documentElement.classList.add("rest-offen");
    laufKnopf(false);
    try { welt = baueWelt(id); } catch (e) { welt = null; try { console.warn("Restaurant 3D", e); } catch (x) { } }
    ov.classList.toggle("ohne3d", !welt);
    if (!welt) raum2d(); else el.raum.innerHTML = "";
    sfx("oeffnen");
    sag(K.gruss, 0);
    speisekarte();
    schleife();
    return true;
  }
  function schliessen() {
    if (!ov || zustand === "aus") return;
    zustand = "aus"; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (welt) { try { welt.abbauen(); } catch (e) { } welt = null; }
    ov.hidden = true; el.karte.hidden = true; el.raum.innerHTML = ""; blaseWeg(); teller2dL = [];
    document.documentElement.classList.remove("rest-offen");
    sfx("schliessen");
    if (api) { try { if (api.hud) api.hud(); if (api.dirty) api.dirty(); } catch (e) { } }
  }

  // ---------- Zweiter Knopf im Lauf-Modus (wenn der große Aktionsknopf schon etwas anderes zeigt, z. B. „Spielen“) ----------
  let laufEl = null, laufZiel = null, laufTimer = 0;
  function laufKnopf(an) {
    if (!an) { if (laufEl) laufEl.hidden = true; laufZiel = null; return; }
    if (!laufEl) {
      stilEinbauen();
      laufEl = document.createElement("button"); laufEl.id = "rest-lauf"; laufEl.type = "button"; laufEl.innerHTML = "<span>🍽️</span><b>Reingehen</b>";
      laufEl.addEventListener("pointerdown", e => e.stopPropagation());
      laufEl.addEventListener("click", e => { e.stopPropagation(); if (laufZiel) { sfx("tap"); start(laufZiel); } });
      document.body.appendChild(laufEl);
    }
    if (laufEl.hidden) { laufEl.hidden = false; laufEl.style.animation = "none"; void laufEl.offsetWidth; laufEl.style.animation = ""; }
  }
  function restaurantNah() {
    const R = window.LC_RENDER, fr = R && R.frei;
    if (!api || !api.S || !fr || !fr.bereit || !fr.aktiv || fr.steuerungFremd || fr.fahrt || !document.documentElement.classList.contains("lauf")) return null;
    if (api.offen && !api.offen()) return null;
    const p = fr.pos(); if (!p || p.h > 0.08) return null;
    const F = api.felder ? api.felder() : {}, fi = Math.floor(p.x), fj = Math.floor(p.y);
    let best = null, bd = 0.45;
    for (let i = fi - 1; i <= fi + 1; i++) for (let j = fj - 1; j <= fj + 1; j++) {
      const g = F[i + "," + j]; if (!g || !KARTEN[g.id] || (g.bauEnde && g.bauEnde > Date.now())) continue;
      const cx = clamp(p.x, i, i + 1), cz = clamp(p.y, j, j + 1), d = Math.hypot(p.x - cx, p.y - cz);
      if (d < bd) { bd = d; best = g.id; }
    }
    return best;
  }
  function laufPruefen() {
    if (zustand !== "aus") return;
    let id = null;
    try { id = restaurantNah(); } catch (e) { id = null; }
    // Zeigt der große Knopf schon „Reingehen“, braucht es keinen zweiten
    if (id) { const a = document.getElementById("aktion"); if (a && !a.hidden && /Reingehen/.test(a.textContent || "")) id = null; }
    laufZiel = id; laufKnopf(!!id);
    // über den großen Aktionsknopf setzen (dessen Platz hängt vom Layout ab)
    if (id && laufEl) {
      const a = document.getElementById("aktion"), r = a && !a.hidden ? a.getBoundingClientRect() : null;
      if (r && r.width) { laufEl.style.bottom = Math.round(innerHeight - r.top + 10) + "px"; laufEl.style.right = Math.max(8, Math.round(innerWidth - r.right)) + "px"; }
      else { laufEl.style.bottom = ""; laufEl.style.right = ""; }
    }
  }

  window.LC_RESTAURANT = {
    init(a) { api = a; if (!laufTimer) laufTimer = setInterval(laufPruefen, 250); },
    start, schliessen,
    hat: id => !!KARTEN[id],
    aktiv: () => zustand !== "aus",
    ids: () => Object.keys(KARTEN),
    karte: id => KARTEN[id] ? KARTEN[id].essen.map(g => ({ icon: g[0], name: g[1], preis: preisVon(g[2]) })) : [],
    get ergebnis() { return letztes; },
    knopfHtml(id) {
      if (!KARTEN[id]) return "";
      const R = stand(), frei = R && R.tag[id] !== heute();
      return `<button class="knopf rest-rein" id="rest-rein" type="button">🍽️ Reingehen und bestellen${frei ? " <small>🎁</small>" : ""}</button>`;
    },
    binde(id) { const b = document.getElementById("rest-rein"); if (!b || !KARTEN[id]) return; b.onclick = () => { try { api && api.zu && api.zu(); } catch (e) { } start(id); }; },
    sticker(getS) {
      return [{ id: "feinschmecker", icon: "😋", name: "Feinschmecker", tipp: "Iss 5-mal in deinen Restaurants", ok: () => { const S = getS(); return !!(S && S.restaurant && S.restaurant.besuche >= 5); } }];
    },
    // nur für Tests
    _debug: () => ({ zustand, wahl: wahl.slice(), bestellung: bestellung.slice(), dreiD: !!welt, zahlen: welt && welt.zahlen ? welt.zahlen() : null, laufZiel }),
    _tempo(v) { testFaktor = v || 1; }
  };
})();
