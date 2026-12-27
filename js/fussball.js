/* LeonCity – Fußball-Turnier im Stadion: Leon spielt mit „LeonCity FC“ gegen bunte Fantasie-Teams.
 * Viertelfinale → Halbfinale → Finale → goldener Pokal. Ein Spiel dauert 2 Minuten, 4 gegen 4 (mit Torwart).
 * Leon steuert immer den Mitspieler, der dem Ball am nächsten ist (goldener Ring). Hüseyin steht im Tor.
 * Unentschieden → Elfmeterschießen (ins Tor tippen oder wischen; beim Halten tippt Leon eine Seite an).
 * Eigenes Vollbild-Fenster (#fb) mit eigener three.js-Szene (eigener Renderer, wird beim Schließen komplett abgebaut).
 * Ohne WebGL: dasselbe Spiel von oben auf einer 2D-Leinwand.
 * Schnittstelle (wie js/restaurant.js): window.LC_FUSSBALL = { init(api), start(id), hat(id), aktiv(), schliessen(), knopfHtml(id), binde(id), sticker(getS) }
 * Spielstand: S.fussball = { siege, pokale, spiele, tore, runde, turnier: { teams: [8 Ids], runde: 0..2, erg: {...} } } (alte Spielstände haben das Feld nicht).
 * Regeln: hell und bunt, kein Braun, keine Fouls, keine echten Vereine oder Marken; keine Zeichen <, >, & in Texten.
 */
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, k) => a + (b - a) * k;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = n => Math.floor(Math.random() * n);
  const fmt = n => Math.floor(n).toLocaleString("de-DE");
  const rund = n => n >= 1000 ? Math.round(n / 100) * 100 : n >= 100 ? Math.round(n / 10) * 10 : Math.max(5, Math.round(n / 5) * 5);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sfx = n => { try { if (api && api.sfx) api.sfx(n); else if (window.LC_AUDIO) window.LC_AUDIO.sfx(n); } catch (e) { } };

  // ---------- Spielfeld (Meter): Länge x = -L..L, Breite z = -B..B, Tore bei x = ±L ----------
  const L = 15, B = 9, GW = 5.2, GH = 2.1, BR = 0.24, SPIELZEIT = 120;
  const STADION = "stadion";

  // ---------- Teams (alles Fantasie) ----------
  const HEIM = { id: "leon", name: "LeonCity FC", kurz: "LeonCity", icon: "⭐", f: "#16b5b0", f2: "#ffc531", h: "#ffffff" };
  const TEAMS = [
    { id: "pinguine", name: "Blitz-Pinguine", kurz: "Pinguine", icon: "🐧", f: "#3d7bff", f2: "#ffffff", h: "#ffffff" },
    { id: "delfine", name: "Delfin-Kicker", kurz: "Delfine", icon: "🐬", f: "#6fc8ff", f2: "#ffffff", h: "#2f6fd6" },
    { id: "drachen", name: "Drachen-Elf", kurz: "Drachen", icon: "🐉", f: "#ff5d5d", f2: "#ffd166", h: "#ffffff" },
    { id: "raketen", name: "Regenbogen-Raketen", kurz: "Raketen", icon: "🚀", f: "#8f5cff", f2: "#ff6fb5", h: "#ffffff" },
    { id: "kaktus", name: "Kaktus-Kicker", kurz: "Kakteen", icon: "🌵", f: "#d6f74a", f2: "#2fbf6a", h: "#2fbf6a" },
    { id: "wolken", name: "Wolken-Flitzer", kurz: "Wolken", icon: "☁️", f: "#ffffff", f2: "#7fc8ff", h: "#7fc8ff" },
    { id: "ananas", name: "Ananas-Asse", kurz: "Ananas", icon: "🍍", f: "#ffb02e", f2: "#3ccf91", h: "#ffffff" },
    { id: "tiger", name: "Tiger-Turbos", kurz: "Tiger", icon: "🐯", f: "#ff8a3d", f2: "#ffffff", h: "#ffffff" },
    { id: "einhorn", name: "Einhorn-Zauberer", kurz: "Einhörner", icon: "🦄", f: "#ff9ec4", f2: "#ffffff", h: "#b69cff" },
    { id: "haie", name: "Hai-Sprinter", kurz: "Haie", icon: "🦈", f: "#5a6cff", f2: "#bfe9ff", h: "#ffffff" }
  ];
  const TEAM = Object.fromEntries([HEIM].concat(TEAMS).map(t => [t.id, t]));
  const RUNDEN = ["Viertelfinale", "Halbfinale", "Finale"];
  // Schwierigkeit je Runde: Viertelfinale leicht, Finale fordernd (aber gewinnbar)
  const STUFE = [
    { speed: 4.8, steal: 0.22, schussR: 8.5, schussRate: 0.55, fehler: 1.4, twHalten: 0.46, hueHalten: 0.76, passRate: 0.45, druck: 0 },
    { speed: 5.1, steal: 0.26, schussR: 10, schussRate: 0.7, fehler: 1.2, twHalten: 0.5, hueHalten: 0.71, passRate: 0.65, druck: 1 },
    { speed: 5.3, steal: 0.28, schussR: 11, schussRate: 0.85, fehler: 1.0, twHalten: 0.55, hueHalten: 0.67, passRate: 0.85, druck: 1 }
  ];
  const TOM = "Tom", LINA = "Lina";

  let api = null;
  const defs = () => { const D = window.LC_DATA; return D ? Object.fromEntries(D.gebaeude.map(g => [g.id, g])) : {}; };

  // ---------- Spielstand (nur neues Feld S.fussball, defensiv laden) ----------
  const zahl = v => typeof v === "number" && isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  function turnierOk(T) {
    if (!T || typeof T !== "object" || !Array.isArray(T.teams) || T.teams.length !== 8 || T.teams[0] !== "leon") return false;
    if (new Set(T.teams).size !== 8 || !T.teams.every(id => TEAM[id])) return false;
    if (![0, 1, 2].includes(T.runde)) return false;
    if (!T.erg || typeof T.erg !== "object") return false;
    return true;
  }
  function stand() {
    const S = api && api.S; if (!S) return null;
    if (!S.fussball || typeof S.fussball !== "object" || Array.isArray(S.fussball)) S.fussball = {};
    const F = S.fussball;
    ["siege", "pokale", "spiele", "tore"].forEach(k => { F[k] = zahl(F[k]); });
    if (!turnierOk(F.turnier)) F.turnier = null;
    F.runde = F.turnier ? F.turnier.runde : 0;
    return F;
  }
  function neuesTurnier() {
    const pool = TEAMS.map(t => t.id);
    for (let i = pool.length - 1; i > 0; i--) { const j = rint(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    return { teams: ["leon"].concat(pool.slice(0, 7)), runde: 0, erg: {} };
  }
  function turnier() { const F = stand(); if (!F) return null; if (!F.turnier) { F.turnier = neuesTurnier(); F.runde = 0; } return F.turnier; }
  function gegnerVon(T, r) {
    if (r === 0) return T.teams[1];
    if (r === 1) return T.erg.q1 && TEAM[T.erg.q1.s] ? T.erg.q1.s : T.teams[2];
    return T.erg.h1 && TEAM[T.erg.h1.s] ? T.erg.h1.s : T.teams[4];
  }
  function simuliere(ta, tb) {
    let a = rint(4), b = rint(4), ne = false;
    if (a === b) { ne = true; }
    const s = a > b ? ta : b > a ? tb : (Math.random() < 0.5 ? ta : tb);
    return { ta, tb, a, b, s, ne };
  }
  function rundeGewonnen(T, r, a, b, ne) {
    const g = gegnerVon(T, r);
    if (r === 0) {
      T.erg.q0 = { ta: "leon", tb: g, a, b, s: "leon", ne };
      T.erg.q1 = simuliere(T.teams[2], T.teams[3]); T.erg.q2 = simuliere(T.teams[4], T.teams[5]); T.erg.q3 = simuliere(T.teams[6], T.teams[7]);
    } else if (r === 1) {
      T.erg.h0 = { ta: "leon", tb: g, a, b, s: "leon", ne };
      T.erg.h1 = simuliere(T.erg.q2 ? T.erg.q2.s : T.teams[4], T.erg.q3 ? T.erg.q3.s : T.teams[6]);
    } else T.erg.f = { ta: "leon", tb: g, a, b, s: "leon", ne };
  }

  // ---------- Stil ----------
  const CSS = `
#fb{position:fixed;inset:0;z-index:80;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;font-family:Nunito,system-ui,sans-serif;color:#063b3a;background:linear-gradient(180deg,#8fdcff,#c9f1ff 55%,#7ad96b 56%);animation:fbEin .35s ease-out}
#fb[hidden]{display:none}
@keyframes fbEin{from{opacity:0}to{opacity:1}}
#fb canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#fb .fb-kopf{position:absolute;left:0;right:0;top:0;display:flex;align-items:flex-start;justify-content:center;padding:calc(6px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right)) 0 calc(8px + env(safe-area-inset-left));z-index:3;pointer-events:none}
#fb .fb-tafel{display:flex;align-items:center;gap:7px;background:#fff;border:3px solid #16b5b0;border-radius:18px;padding:3px 10px;font:700 15px Fredoka,system-ui;box-shadow:0 4px 0 rgba(6,59,58,.15);white-space:nowrap;max-width:calc(100vw - 120px);overflow:hidden}
#fb .fb-tafel .fb-n{overflow:hidden;text-overflow:ellipsis;max-width:22vw}
#fb .fb-tafel .fb-i{font-size:20px;line-height:1}
#fb .fb-stand{background:linear-gradient(180deg,#ffd75e,#ffc531);border-radius:10px;padding:1px 9px;font:700 20px Fredoka,system-ui;min-width:50px;text-align:center}
#fb .fb-uhr{background:#063b3a;color:#fff;border-radius:10px;padding:1px 8px;font:700 15px Fredoka,system-ui;min-width:44px;text-align:center}
#fb.knapp .fb-uhr{background:#ff5d8f;animation:fbPuls .5s ease-in-out infinite alternate}
@keyframes fbPuls{to{transform:scale(1.12)}}
#fb .fb-raus{position:absolute;right:calc(8px + env(safe-area-inset-right));top:calc(6px + env(safe-area-inset-top));z-index:7;border:3px solid #fff;border-radius:99px;padding:5px 12px;background:linear-gradient(135deg,#3fe0d8,#0b9f99);color:#fff;font:700 15px Fredoka,system-ui;box-shadow:0 4px 0 rgba(6,59,58,.25);white-space:nowrap}
#fb .fb-raus:active{transform:translateY(2px)}
#fb .fb-blase{position:absolute;left:50%;top:calc(50px + env(safe-area-inset-top));transform:translateX(-50%);max-width:min(84vw,520px);background:#fff;border-radius:18px;padding:6px 14px;font:700 15px/1.3 Fredoka,system-ui;text-align:center;box-shadow:0 5px 0 rgba(6,59,58,.12),0 8px 22px rgba(6,59,58,.18);z-index:3;pointer-events:none;transition:opacity .25s,transform .25s}
#fb .fb-blase.weg{opacity:0;transform:translateX(-50%) translateY(-8px)}
#fb .fb-blase b{color:#0b9f99}
#fb .fb-blase.mama b{color:#ff5d8f}
#fb .fb-gross{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%) scale(.3);font:700 min(17vw,96px) Fredoka,system-ui;color:#ffc531;-webkit-text-stroke:4px #fff;text-shadow:0 6px 0 #0b9f99,0 10px 24px rgba(6,59,58,.3);white-space:nowrap;pointer-events:none;z-index:4;opacity:0;transition:opacity .25s,transform .5s cubic-bezier(.2,1.7,.4,1)}
#fb .fb-gross.an{opacity:1;transform:translate(-50%,-50%) scale(1)}
#fb .fb-gross.klein{font-size:min(11vw,64px);color:#fff;-webkit-text-stroke:3px #16b5b0;text-shadow:0 5px 0 rgba(6,59,58,.25)}
#fb .fb-zone{position:absolute;left:0;top:60px;bottom:0;width:55%;z-index:2;display:none}
#fb .fb-stick{position:absolute;left:calc(90px + env(safe-area-inset-left));top:calc(100% - 100px - env(safe-area-inset-bottom));width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.16),rgba(255,255,255,.4));border:3px solid rgba(255,255,255,.9);box-shadow:0 4px 18px rgba(6,59,58,.25);pointer-events:none;z-index:3;opacity:.6;display:none}
#fb .fb-stick.aktiv{opacity:1}
#fb .fb-stick i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#3fe0d8,#0b7a76 75%);border:3px solid #fff;box-shadow:0 3px 0 rgba(6,59,58,.3)}
#fb .fb-k{position:absolute;z-index:3;border:4px solid #fff;border-radius:50%;color:#063b3a;font:700 17px/1.05 Fredoka,system-ui;box-shadow:0 5px 0 rgba(6,59,58,.3),0 8px 20px rgba(6,59,58,.25);display:none;touch-action:none;overflow:hidden;padding:0}
#fb .fb-k span{display:block;font-size:28px;line-height:1;margin-bottom:2px}
#fb .fb-k.druck{transform:translateY(3px) scale(.96)}
#fb .fb-schuss{right:calc(18px + env(safe-area-inset-right));bottom:calc(22px + env(safe-area-inset-bottom));width:104px;height:104px;background:linear-gradient(180deg,#ffe07a,#ffc531)}
#fb .fb-pass{right:calc(132px + env(safe-area-inset-right));bottom:calc(30px + env(safe-area-inset-bottom));width:82px;height:82px;background:linear-gradient(180deg,#7ff0ea,#2fd0c8);color:#fff;text-shadow:0 2px 0 rgba(6,59,58,.3)}
#fb .fb-ladung{position:absolute;left:0;right:0;bottom:0;height:0;background:rgba(255,93,143,.55);pointer-events:none}
#fb .fb-k b{position:relative}
#fb.spiel .fb-zone,#fb.spiel .fb-stick,#fb.spiel .fb-k{display:block}
@media (orientation:portrait){#fb .fb-pass{right:calc(22px + env(safe-area-inset-right));bottom:calc(140px + env(safe-area-inset-bottom))}#fb .fb-zone{width:62%}}
#fb .fb-karte{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;padding:calc(12px + env(safe-area-inset-top)) 12px calc(12px + env(safe-area-inset-bottom));background:rgba(6,59,58,.18)}
#fb .fb-karte[hidden]{display:none}
#fb .fb-box{background:#fffdf6;border:4px solid #fff;border-radius:24px;box-shadow:0 0 0 3px #16b5b0,0 10px 30px rgba(6,59,58,.3);width:min(94vw,640px);max-height:100%;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:12px 14px;text-align:center;animation:fbBox .35s cubic-bezier(.2,1.3,.4,1)}
@keyframes fbBox{from{transform:scale(.85);opacity:0}}
#fb .fb-box h2{margin:2px 0 4px;font:700 24px Fredoka,system-ui;color:#0b7a76}
#fb .fb-box p{margin:6px 0;font-size:16px;line-height:1.35}
#fb .fb-box .leise{color:#3d7a77;font-size:14px}
#fb .fb-box .knopf{margin:6px 0}
#fb .fb-knoepfe{display:flex;gap:8px;flex-wrap:wrap}
#fb .fb-knoepfe .knopf{flex:1 1 180px}
#fb .fb-vs{display:flex;align-items:center;justify-content:center;gap:10px;font:700 19px Fredoka,system-ui;margin:6px 0}
#fb .fb-vs i{font-style:normal;font-size:40px;display:block;line-height:1.1}
#fb .fb-vs em{font-style:normal;color:#ff5d8f;font-size:22px}
#fb .fb-wie{background:#e8fbf9;border-radius:14px;padding:6px 10px;font:700 14px/1.45 Fredoka,system-ui;color:#0b7a76}
#fb .fb-lohn{font:700 20px Fredoka,system-ui;color:#063b3a;background:linear-gradient(135deg,#fff3b0,#ffd75e);border-radius:14px;padding:6px 10px;display:inline-block}
#fb .fb-ergebnis{font:700 40px Fredoka,system-ui;margin:2px 0;color:#063b3a}
/* Turnierbaum */
#fb .fb-baum{display:grid;grid-template-columns:1fr 1fr 1fr auto;gap:6px;align-items:center;margin:8px 0;text-align:left}
#fb .fb-spalte{display:flex;flex-direction:column;justify-content:space-around;gap:6px;height:100%}
#fb .fb-spalte h4{margin:0;font:700 12px Fredoka,system-ui;color:#3d7a77;text-align:center;text-transform:uppercase;letter-spacing:.5px}
#fb .fb-sp{background:#fff;border:2px solid #d6f3ef;border-radius:10px;padding:2px 5px;font:700 12px/1.35 Fredoka,system-ui}
#fb .fb-sp.jetzt{border-color:#ffc531;box-shadow:0 0 0 2px #ffc531;animation:fbWipp 1.4s ease-in-out infinite}
#fb .fb-z{display:flex;align-items:center;gap:3px;white-space:nowrap;overflow:hidden}
#fb .fb-z span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
#fb .fb-z b{min-width:14px;text-align:right}
#fb .fb-z.leon{color:#0b7a76}
#fb .fb-z.raus{opacity:.45}
@media (orientation:portrait){#fb .fb-baum{grid-template-columns:1fr 1fr 1fr}#fb .fb-baum .fb-pokal{display:none}#fb .fb-tafel .fb-n{display:none}#fb .fb-tafel{gap:6px}}
#fb .fb-karte.unten{align-items:flex-end;background:none}
#fb .fb-karte.unten .fb-box{max-height:52%}
@media (orientation:landscape){#fb .fb-karte.unten{justify-content:flex-end;align-items:center;padding-top:calc(48px + env(safe-area-inset-top))}#fb .fb-karte.unten .fb-box{width:min(50vw,430px);max-height:100%}}
#fb .fb-pokal{font-size:44px;line-height:1;text-align:center;filter:drop-shadow(0 3px 0 #e0a325)}
#fb .fb-pokal small{display:block;font:700 11px Fredoka,system-ui;color:#3d7a77}
@keyframes fbWipp{0%,100%{transform:rotate(-1deg)}50%{transform:rotate(1deg) scale(1.03)}}
#fb .fb-gold{font-size:86px;line-height:1;filter:drop-shadow(0 6px 0 #e0a325) drop-shadow(0 0 22px #ffe58a);animation:fbWipp 1.2s ease-in-out infinite}
/* Elfmeterschießen */
#fb .fb-elfer{position:absolute;inset:0;z-index:3;display:none}
#fb.elfer .fb-elfer{display:block}
#fb .fb-e-info{position:absolute;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);background:#fff;border-radius:16px;padding:6px 14px;font:700 16px Fredoka,system-ui;box-shadow:0 4px 0 rgba(6,59,58,.15);white-space:nowrap;pointer-events:none}
#fb .fb-e-zonen{position:absolute;inset:0;display:none;touch-action:none}
#fb .fb-e-zonen.an{display:block}
#fb .fb-e-zonen button{position:absolute;border:3px dashed rgba(255,255,255,.95);background:rgba(255,197,49,.22);border-radius:12px;font-size:26px;color:#fff;text-shadow:0 2px 3px rgba(6,59,58,.4);animation:fbZone 1.1s ease-in-out infinite alternate}
#fb .fb-e-zonen button:active{background:rgba(255,197,49,.6)}
@keyframes fbZone{to{background:rgba(255,197,49,.42)}}
#fb .fb-e-tw{position:absolute;left:0;right:0;bottom:calc(60px + env(safe-area-inset-bottom));display:none;justify-content:center;gap:10px;padding:0 10px}
#fb .fb-e-tw.an{display:flex}
#fb .fb-e-tw button{flex:0 1 150px;height:64px;border:4px solid #fff;border-radius:20px;background:linear-gradient(180deg,#ffe07a,#ffc531);font:700 18px Fredoka,system-ui;color:#063b3a;box-shadow:0 5px 0 rgba(6,59,58,.3)}
#fb .fb-e-punkte{position:absolute;left:calc(8px + env(safe-area-inset-left));top:calc(52px + env(safe-area-inset-top));background:#fff;border-radius:14px;padding:4px 8px;font:700 15px Fredoka,system-ui;box-shadow:0 4px 0 rgba(6,59,58,.15);pointer-events:none}
#fb .fb-e-punkte div{display:flex;align-items:center;gap:3px;white-space:nowrap}
#fb .fb-e-punkte i{font-style:normal;display:inline-block;width:16px;height:16px;border-radius:50%;background:#e6eeee;border:2px solid #fff;box-shadow:0 0 0 1px #cfe0de}
#fb .fb-e-punkte i.ja{background:#3ccf91}
#fb .fb-e-punkte i.nein{background:#ff8fbf}
@media (max-height:430px){#fb .fb-box{padding:8px 12px}#fb .fb-box h2{font-size:20px}#fb .fb-box p{font-size:14px;margin:4px 0}#fb .fb-vs i{font-size:30px}#fb .fb-gold{font-size:60px}#fb .fb-ergebnis{font-size:30px}
  #fb .fb-schuss{width:92px;height:92px}#fb .fb-pass{width:74px;height:74px;right:calc(120px + env(safe-area-inset-right))}#fb .fb-blase{font-size:14px;padding:5px 12px;top:calc(44px + env(safe-area-inset-top))}
  #fb .fb-e-tw{bottom:calc(54px + env(safe-area-inset-bottom))}#fb .fb-e-tw button{height:54px}}
#fb-lauf{position:fixed;right:calc(14px + env(safe-area-inset-right));bottom:calc(196px + env(safe-area-inset-bottom));display:flex;align-items:center;gap:6px;height:50px;padding:0 16px 0 10px;border-radius:25px;border:4px solid #fff;background:linear-gradient(135deg,#ffd84a,#f2a412);color:#063b3a;font:700 17px Fredoka,system-ui;box-shadow:0 5px 0 rgba(6,59,58,.3),0 8px 20px rgba(242,164,18,.4);z-index:9;animation:aktionRein .3s cubic-bezier(.2,1.6,.4,1)}
#fb-lauf[hidden]{display:none}
#fb-lauf span{font-size:22px}
@media (max-height:430px){#fb-lauf{height:46px;font-size:16px;bottom:calc(172px + env(safe-area-inset-bottom))}}
.ms-offen #fb-lauf,.rest-offen #fb-lauf,.fb-offen #fb-lauf,.fb-offen #rest-lauf{display:none}
.knopf.fb-rein small{font-size:15px;margin-left:4px}
`;
  function stilEinbauen() {
    if (document.getElementById("fb-stil")) return;
    const s = document.createElement("style"); s.id = "fb-stil"; s.textContent = CSS; document.head.appendChild(s);
  }

  // ---------- Zustand ----------
  let ov = null, el = {}, zustand = "aus", raf = 0, last = 0, zeitT = 0, testFaktor = 1, welt = null, ohne3dTest = false;
  let blaseTimer = 0, grossTimer = 0;
  let spiel = null;     // laufendes Spiel (Simulation)
  let elfer = null;     // laufendes Elfmeterschießen
  let letztes = null;   // Ergebnis des letzten Spiels (für Tests)
  const ein = { x: 0, y: 0, tx: 0, ty: 0, schuss: false, schussT: 0 };   // Stick (x, y) und Tasten (tx, ty) in Bildschirm-Richtung, y = nach oben
  const tasten = {};
  let stickId = null, sx0 = 0, sy0 = 0;
  const hoch = () => (ov ? ov.clientHeight > ov.clientWidth : innerHeight > innerWidth);

  // ---------- Fenster ----------
  function baueDom() {
    stilEinbauen();
    ov = document.createElement("div"); ov.id = "fb"; ov.hidden = true; ov.lang = "de";
    ov.innerHTML = `<div class="fb-kopf"><div class="fb-tafel"><span class="fb-i fb-i1">⭐</span><span class="fb-n fb-n1">LeonCity</span><b class="fb-stand">0 : 0</b><span class="fb-n fb-n2"></span><span class="fb-i fb-i2"></span><span class="fb-uhr">2:00</span></div></div>
      <button class="fb-raus" type="button">⏸ Pause</button>
      <div class="fb-blase weg"></div><div class="fb-gross"></div>
      <div class="fb-zone"></div><div class="fb-stick"><i></i></div>
      <button class="fb-k fb-pass" type="button"><b><span>👟</span>Pass</b></button>
      <button class="fb-k fb-schuss" type="button"><i class="fb-ladung"></i><b><span>⚽</span>Schuss</b></button>
      <div class="fb-elfer"><div class="fb-e-zonen"></div><div class="fb-e-tw"><button type="button" data-s="0">⬅️ Links</button><button type="button" data-s="1">⬆️ Mitte</button><button type="button" data-s="2">➡️ Rechts</button></div>
        <div class="fb-e-punkte"></div><div class="fb-e-info"></div></div>
      <div class="fb-karte" hidden><div class="fb-box"></div></div>`;
    document.body.appendChild(ov);
    const q = s => ov.querySelector(s);
    el = { tafel: q(".fb-tafel"), i1: q(".fb-i1"), n1: q(".fb-n1"), i2: q(".fb-i2"), n2: q(".fb-n2"), stand: q(".fb-stand"), uhr: q(".fb-uhr"), raus: q(".fb-raus"),
      blase: q(".fb-blase"), gross: q(".fb-gross"), zone: q(".fb-zone"), stick: q(".fb-stick"), knauf: q(".fb-stick i"), pass: q(".fb-pass"), schuss: q(".fb-schuss"), ladung: q(".fb-ladung"),
      zonen: q(".fb-e-zonen"), tw: q(".fb-e-tw"), punkte: q(".fb-e-punkte"), einfo: q(".fb-e-info"), karte: q(".fb-karte"), box: q(".fb-box") };
    el.raus.addEventListener("click", e => { e.stopPropagation(); rausKnopf(); });
    ov.addEventListener("contextmenu", e => e.preventDefault());
    // Joystick
    const RMAX = 52;
    el.zone.addEventListener("pointerdown", e => {
      if (stickId !== null) return; e.preventDefault(); stickId = e.pointerId; try { el.zone.setPointerCapture(e.pointerId); } catch (x) { }
      const r = ov.getBoundingClientRect(); sx0 = e.clientX - r.left; sy0 = e.clientY - r.top;
      el.stick.style.left = sx0 + "px"; el.stick.style.top = sy0 + "px"; el.stick.classList.add("aktiv"); ein.x = ein.y = 0; el.knauf.style.transform = "";
    });
    el.zone.addEventListener("pointermove", e => {
      if (e.pointerId !== stickId) return;
      const r = ov.getBoundingClientRect(); let dx = e.clientX - r.left - sx0, dy = e.clientY - r.top - sy0, l = Math.hypot(dx, dy);
      if (l > RMAX * 1.3) { const k = (l - RMAX * 1.3) / l; sx0 += dx * k; sy0 += dy * k; dx = e.clientX - r.left - sx0; dy = e.clientY - r.top - sy0; l = Math.hypot(dx, dy); el.stick.style.left = sx0 + "px"; el.stick.style.top = sy0 + "px"; }
      const k = l > RMAX ? RMAX / l : 1; el.knauf.style.transform = `translate(${dx * k}px,${dy * k}px)`;
      const m = Math.min(1, l / RMAX); ein.x = l > 4 ? dx / l * m : 0; ein.y = l > 4 ? -dy / l * m : 0;
    });
    const los = e => { if (e.pointerId !== stickId) return; stickId = null; stickRuhe(); };
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(n => el.zone.addEventListener(n, los));
    // Knöpfe: Pass sofort, Schuss beim Loslassen (länger halten = fester)
    const druck = (b, an) => b.classList.toggle("druck", an);
    el.pass.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); druck(el.pass, true); knopfPass(); });
    el.schuss.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); try { el.schuss.setPointerCapture(e.pointerId); } catch (x) { } druck(el.schuss, true); schussAn(); });
    ["pointerup", "pointercancel"].forEach(n => {
      el.pass.addEventListener(n, () => druck(el.pass, false));
      el.schuss.addEventListener(n, () => { druck(el.schuss, false); schussLos(); });
    });
    // Elfmeter: Zonen (tippen oder wischen) und Torwart-Seiten
    let wisch = null;
    el.zonen.addEventListener("pointerdown", e => { e.preventDefault(); const r = ov.getBoundingClientRect(); wisch = { x: e.clientX - r.left, y: e.clientY - r.top, id: e.pointerId }; try { el.zonen.setPointerCapture(e.pointerId); } catch (x) { } });
    el.zonen.addEventListener("pointerup", e => {
      if (!wisch || e.pointerId !== wisch.id) return;
      const r = ov.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, w = wisch; wisch = null;
      const d = Math.hypot(x - w.x, y - w.y);
      // Wischen: Zielpunkt in Wischrichtung verlängern; Tippen: genau dort
      elferZiel(d > 25 ? x + (x - w.x) * 0.6 : x, d > 25 ? y + (y - w.y) * 0.6 : y);
    });
    el.tw.querySelectorAll("button").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); elferTorwart(+b.dataset.s); }));
  }
  function stickRuhe() { ein.x = ein.y = 0; if (!el.stick) return; el.stick.style.left = ""; el.stick.style.top = ""; el.knauf.style.transform = ""; el.stick.classList.remove("aktiv"); }
  function onKey(e) {
    if (zustand === "aus") return;
    const k = (e.key || "").toLowerCase(), runter = e.type === "keydown";
    if (k === "escape" && runter) { e.preventDefault(); rausKnopf(); return; }
    const map = { arrowup: "o", w: "o", arrowdown: "u", s: "u", arrowleft: "l", a: "l", arrowright: "r", d: "r" };
    if (map[k]) { e.preventDefault(); tasten[map[k]] = runter; ein.tx = (tasten.r ? 1 : 0) - (tasten.l ? 1 : 0); ein.ty = (tasten.o ? 1 : 0) - (tasten.u ? 1 : 0); return; }
    if (k === " " || k === "spacebar") { e.preventDefault(); if (runter && !e.repeat) schussAn(); else if (!runter) schussLos(); return; }
    if ((k === "shift" || k === "e") && runter && !e.repeat) { e.preventDefault(); knopfPass(); }
    if (k === "enter" && runter) { const b = el.box && !el.karte.hidden ? el.box.querySelector(".knopf.gold") : null; if (b) { e.preventDefault(); b.click(); } }
  }
  function onResize() { if (zustand !== "aus" && welt) { welt.groesse(); if (elfer) elferUiSetzen(); } }
  function onSicht() { if (zustand !== "aus" && !document.hidden) schleife(); else if (document.hidden && spiel && spiel.phase !== "ende" && zustand === "spiel") pause(); }
  function sag(txt, ms, mama) {
    clearTimeout(blaseTimer);
    el.blase.innerHTML = txt; el.blase.classList.toggle("mama", !!mama); el.blase.classList.remove("weg");
    if (ms) blaseTimer = setTimeout(() => el.blase.classList.add("weg"), ms);
  }
  const reporter = (txt, ms) => sag(`<b>🎙️ Reporter Kalle:</b> ${txt}`, ms || 2600);
  const mama = (txt, ms) => sag(`<b>💛 Mama Yagmur:</b> ${txt}`, ms || 2800, true);
  const hue = (txt, ms) => sag(`<b>🧤 Hüseyin:</b> ${txt}`, ms || 2600);
  const blaseWeg = () => { clearTimeout(blaseTimer); if (el.blase) el.blase.classList.add("weg"); };
  function gross(txt, ms, klein) {
    clearTimeout(grossTimer);
    el.gross.textContent = txt; el.gross.classList.toggle("klein", !!klein); el.gross.classList.remove("an"); void el.gross.offsetWidth; el.gross.classList.add("an");
    grossTimer = setTimeout(() => el.gross.classList.remove("an"), ms || 1400);
  }
  function karte(html, unten) { el.box.innerHTML = html; el.karte.hidden = false; el.karte.classList.toggle("unten", !!unten); el.box.scrollTop = 0; if (welt && welt.versatz) welt.versatz(!!unten); }
  const karteZu = () => { el.karte.hidden = true; if (welt && welt.versatz) welt.versatz(false); };
  function modus(m) { el.raus.textContent = m === "spiel" || m === "elfer" ? "⏸ Pause" : "🚪 Raus"; ov.classList.toggle("spiel", m === "spiel"); ov.classList.toggle("elfer", m === "elfer"); if (m !== "spiel") { stickId = null; stickRuhe(); ein.schuss = false; el.ladung.style.height = "0"; } }
  function tafel() {
    if (!spiel) return;
    const g = TEAM[spiel.gegner];
    el.i1.textContent = HEIM.icon; el.n1.textContent = hoch() ? HEIM.kurz : HEIM.name;
    el.i2.textContent = g.icon; el.n2.textContent = hoch() ? g.kurz : g.name;
    el.stand.textContent = `${spiel.tore[0]} : ${spiel.tore[1]}`;
    const s = Math.max(0, Math.ceil(spiel.rest)); el.uhr.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    ov.classList.toggle("knapp", zustand === "spiel" && s <= 10 && s > 0 && spiel.phase === "lauf");
  }

  // ======================================================================
  // Simulation
  // ======================================================================
  const sgn = t => t === 0 ? 1 : -1;   // Angriffsrichtung: Team 0 spielt nach +x
  function neuerSpieler(team, rolle, name, art) {
    return { team, rolle, name, art, x: 0, z: 0, vx: 0, vz: 0, a: team === 0 ? Math.PI / 2 : -Math.PI / 2, cd: 0, stealCd: 0, stun: 0, sprint: 0, sprintCd: 0, halte: 0, erwartet: 0, jubel: 0, tauch: 0, rennt: 0 };
  }
  function neuesSpiel(gegnerId, runde) {
    const sp = {
      gegner: gegnerId, runde, k: STUFE[runde], tore: [0, 0], rest: SPIELZEIT, phase: "anstoss", phaseT: 0, anstossTeam: 0, schuesse: [0, 0], ende: false,
      spieler: [
        neuerSpieler(0, "tw", "Hüseyin", "hueseyin"), neuerSpieler(0, "sturm", "Leon", "leon"), neuerSpieler(0, "fluegel", TOM, "tom"), neuerSpieler(0, "abwehr", LINA, "lina"),
        neuerSpieler(1, "tw", "Torwart", "tw1"), neuerSpieler(1, "sturm", "", "g1"), neuerSpieler(1, "fluegel", "", "g2"), neuerSpieler(1, "abwehr", "", "g3")
      ],
      ball: { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, owner: null, letzter: null, team: -1, schuss: null, pass: null, rot: 0 },
      ctrl: null, hinweis30: false, torschuetzen: [], gesagt: {}, stat: { schuss: [0, 0], plan: [0, 0], daneben: [0, 0], gehalten: [0, 0], torSchuss: [0, 0], torAnders: [0, 0] }
    };
    sp.ctrl = sp.spieler[1];
    return sp;
  }
  // Aufstellung zum Anstoß: anstossTeam bekommt den Ball in der Mitte
  function aufstellen(sp, team) {
    const P = sp.spieler, b = sp.ball;
    const POS = { tw: [-L + 0.8, 0], sturm: [-1.2, 0], fluegel: [-4, 4.6], abwehr: [-8.5, -1.5] };
    P.forEach(p => {
      const [u, v] = POS[p.rolle], s = sgn(p.team);
      p.x = s * u; p.z = p.team === 0 ? v : -v; p.vx = p.vz = 0; p.a = Math.atan2(s, 0); p.cd = 0; p.stun = 0; p.sprint = 0; p.halte = 0; p.erwartet = 0; p.jubel = 0; p.tauch = 0;
      if (p.rolle === "sturm" && p.team !== team) { p.x = s * -3.6; }
    });
    const stuermer = P.find(p => p.team === team && p.rolle === "sturm");
    stuermer.x = sgn(team) * -0.5; stuermer.z = 0;
    b.x = 0; b.z = 0; b.y = 0; b.vx = b.vz = b.vy = 0; b.schuss = null; b.pass = null; b.letzterSchuss = null; b.owner = stuermer; b.letzter = stuermer; b.team = team;
    if (team === 0) sp.ctrl = stuermer;
    sp.phase = "anstoss"; sp.phaseT = 0; sp.anstossTeam = team;
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const torwart = (sp, team) => sp.spieler[team === 0 ? 0 : 4];
  // Bildschirm-Richtung → Welt-Richtung (quer: rechts = +x, oben = -z; hochkant: rechts = +z, oben = +x)
  function weltRichtung(x, y) { return hoch() ? { x: y, z: x } : { x: x, z: -y }; }

  function zieleBewegung(p, tx, tz, v, dt, bremse) {
    let dx = tx - p.x, dz = tz - p.z; const d = Math.hypot(dx, dz);
    let sv = v; if (bremse !== false && d < 1.6) sv = v * d / 1.6;
    if (d > 0.001) { dx /= d; dz /= d; } else { dx = dz = 0; }
    lenke(p, dx * sv, dz * sv, dt);
  }
  function lenke(p, vx, vz, dt) {
    const k = Math.min(1, dt * 9);
    p.vx += (vx - p.vx) * k; p.vz += (vz - p.vz) * k;
  }
  function blick(p, dx, dz, dt, schnell) {
    if (Math.abs(dx) + Math.abs(dz) < 0.01) return;
    const soll = Math.atan2(dx, dz); let dr = soll - p.a; while (dr > Math.PI) dr -= TAU; while (dr < -Math.PI) dr += TAU;
    p.a += dr * Math.min(1, dt * (schnell || 12));
  }
  function grundPosition(sp, p) {
    const b = sp.ball, s = sgn(p.team), bu = b.x * s, bv = b.z;
    const besitz = b.owner ? (b.owner.team === p.team ? 1 : -1) : 0;
    let u, v;
    if (p.rolle === "sturm") { u = bu * 0.5 + 4.5; v = bv * 0.45; }
    else if (p.rolle === "fluegel") { u = bu * 0.55 + 0.5; v = (p.team === 0 ? 4.8 : -4.8) + bv * 0.3; }
    else { u = bu * 0.45 - 6.5; v = bv * 0.55; }
    u += besitz * 2.2;
    return { x: s * clamp(u, -L + 2.5, L - 2), z: clamp(v, -B + 1.2, B - 1.2) };
  }
  function freiheit(sp, p) { let m = 99; sp.spieler.forEach(o => { if (o.team !== p.team) m = Math.min(m, dist(o, p)); }); return m; }
  function passZiel(sp, p, fx, fz) {
    let best = null, bw = -1e9;
    sp.spieler.forEach(c => {
      if (c === p || c.team !== p.team || c.rolle === "tw") return;
      const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz); if (d < 1.5) return;
      const cos = (dx * fx + dz * fz) / d;
      const w = cos * 2.2 - d / 18 + Math.min(3, freiheit(sp, c)) * 0.25 + (c.x - p.x) * sgn(p.team) * 0.03;
      if (w > bw) { bw = w; best = c; }
    });
    return best;
  }
  function kick(sp, p, vx, vz, vy) {
    const b = sp.ball;
    b.owner = null; b.vx = vx; b.vz = vz; b.vy = vy; b.y = Math.max(b.y, 0.02); b.letzter = p; b.team = p.team; b.schuss = null; b.pass = null;
    p.cd = 0.32; p.halte = 0;
    sfx("kick");
    if (welt && welt.kick) welt.kick(p);
  }
  function passe(sp, p, ziel) {
    const b = sp.ball;
    if (!ziel) { kick(sp, p, Math.sin(p.a) * 12, Math.cos(p.a) * 12, 0.5); return; }
    const tx = ziel.x + ziel.vx * 0.45, tz = ziel.z + ziel.vz * 0.45;
    const dx = tx - b.x, dz = tz - b.z, d = Math.max(0.5, Math.hypot(dx, dz)), v = clamp(7 + d * 0.85, 9, 19);
    kick(sp, p, dx / d * v, dz / d * v, d > 11 ? 3.4 : 0.4);
    b.pass = { ziel, t: 0 }; ziel.erwartet = 1.4;
    if (p.team === 0) sp.ctrl = ziel.rolle === "tw" ? sp.ctrl : ziel;
  }
  // Schuss aufs Tor. power 0..1. zielZ: gewünschte Höhe im Tor (Breite), sonst automatisch weg vom Torwart
  function schiesse(sp, p, power, zielZ, fehler) {
    const b = sp.ball, gx = sgn(p.team) * (L + 0.4), tw = torwart(sp, 1 - p.team);
    let zz = zielZ != null ? zielZ : (tw.z > 0 ? -1 : 1) * rnd(1.2, 2.0);
    zz += rnd(-1, 1) * (fehler || 0.4);
    const zy = clamp(0.25 + power * 1.0 + rnd(0, 0.45), 0.2, 1.95);
    const dx = gx - b.x, dz = zz - b.z, d = Math.max(1, Math.hypot(dx, dz)), v = 14 + power * 11, t = d / v;
    const vy = Math.min(7.5, (zy - 0.05 + 0.5 * 9.8 * t * t) / t);
    kick(sp, p, dx / d * v, dz / d * v, vy);
    sp.schuesse[p.team]++;
    const daneben = Math.abs(zz) > GW / 2 - 0.15;
    let halten = false;
    if (!daneben) {
      const weit = clamp(Math.abs(zz - tw.z) / 2.6, 0, 1);
      const pHalt = p.team === 0
        ? clamp(sp.k.twHalten * (1.25 - 0.6 * weit) * (d < 5 ? 0.75 : d > 12 ? 1.35 : 1) * (1.1 - 0.3 * power), 0.12, 0.85)
        : clamp(sp.k.hueHalten * (1.15 - 0.35 * weit) * (d < 5 ? 0.85 : d > 12 ? 1.2 : 1), 0.3, 0.9);
      halten = Math.random() < pHalt;
    }
    b.schuss = { team: p.team, zielZ: zz, zielY: zy, halten, daneben, power };
    b.letzterSchuss = b.schuss; sp.stat.schuss[p.team]++; if (halten) sp.stat.plan[p.team]++; if (daneben) sp.stat.daneben[p.team]++;
    return b.schuss;
  }
  function schiessenLeon(sp, p, power) {
    const gx = sgn(p.team) * L, dx = gx - p.x, dz = -p.z, d = Math.hypot(dx, dz);
    const fx = Math.sin(p.a), fz = Math.cos(p.a), dot = (fx * dx + fz * dz) / d;
    if (dot < 0.15 && d > 7) {   // nicht Richtung Tor: einfach fest geradeaus (Befreiungsschlag)
      const v = 15 + power * 9; kick(sp, p, fx * v, fz * v, 1.5 + power * 3); return;
    }
    const w = weltRichtung(ein.x + ein.tx, ein.y + ein.ty);
    let zz = null; if (Math.abs(w.z) > 0.35) zz = Math.sign(w.z) * rnd(1.3, 1.9);
    schiesse(sp, p, power, zz, 0.35 + (1 - power) * 0.25);
  }

  // ---------- Eingaben ----------
  function knopfPass() {
    if (zustand !== "spiel" || !spiel || spiel.phase !== "lauf") return;
    const sp = spiel, c = sp.ctrl, b = sp.ball;
    if (b.owner === c && c) {
      const w = weltRichtung(ein.x + ein.tx, ein.y + ein.ty), l = Math.hypot(w.x, w.z);
      const fx = l > 0.2 ? w.x / l : Math.sin(c.a), fz = l > 0.2 ? w.z / l : Math.cos(c.a);
      passe(sp, c, passZiel(sp, c, fx, fz));
    } else sprinte(c);
  }
  function schussAn() {
    if (zustand !== "spiel" || !spiel || spiel.phase !== "lauf") return;
    ein.schuss = true; ein.schussT = 0;
    if (spiel.ball.owner !== spiel.ctrl) sprinte(spiel.ctrl);
  }
  function schussLos() {
    if (!ein.schuss) return;
    ein.schuss = false; el.ladung.style.height = "0";
    if (zustand !== "spiel" || !spiel || spiel.phase !== "lauf") return;
    const c = spiel.ctrl; if (c && spiel.ball.owner === c) schiessenLeon(spiel, c, clamp((ein.schussT - 0.08) / 0.8, 0, 1));
  }
  function sprinte(p) { if (p && p.sprintCd <= 0) { p.sprint = 0.9; p.sprintCd = 2.2; } }

  // ---------- KI ----------
  function kiSpieler(sp, p, dt) {
    const b = sp.ball, k = sp.k, s = sgn(p.team);
    const vMax = (p.team === 0 ? 5.4 : k.speed) * (p.sprint > 0 ? 1.3 : 1) * (p.stun > 0 ? 0.35 : 1);
    if (b.owner === p) {   // mit Ball
      const gx = s * L, dx = gx - p.x, dz = -p.z, d = Math.hypot(dx, dz);
      p.halte += dt;
      let gegner = null, gd = 99; sp.spieler.forEach(o => { if (o.team !== p.team && o.rolle !== "tw") { const dd = dist(o, p); if (dd < gd) { gd = dd; gegner = o; } } });
      if (p.halte > 0.35) {
        if (d < 5.5 || (d < k.schussR && Math.random() < k.schussRate * dt * (p.team === 0 ? 1.4 : 1))) { schiesse(sp, p, rnd(0.45, 0.95), null, p.team === 0 ? 0.6 : k.fehler); return; }
        if (gd < 1.8 && Math.random() < (p.team === 0 ? 1.6 : k.passRate) * dt * 2) { const z = passZiel(sp, p, dx / d, dz / d); if (z && freiheit(sp, z) > 2) { passe(sp, p, z); return; } }
      }
      // dribbeln: Richtung Tor, Gegnern seitlich ausweichen
      let mx = dx / d, mz = dz / d;
      if (gegner && gd < 3) {
        const px = -mz, pz = mx, seite = ((p.x - gegner.x) * px + (p.z - gegner.z) * pz) >= 0 ? 1 : -1, k = 0.9 * (3 - gd) / 3;
        mx += px * seite * k; mz += pz * seite * k;
      }
      if (Math.abs(p.z) > B - 1.8) mz -= Math.sign(p.z) * 0.6;
      { const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; }
      lenke(p, mx * vMax * 0.84, mz * vMax * 0.84, dt);
      return;
    }
    // ohne Ball
    const team = sp.spieler.filter(o => o.team === p.team && o.rolle !== "tw");
    const vorhersage = { x: b.x + b.vx * 0.3, z: b.z + b.vz * 0.3 };
    if (p.erwartet > 0 && b.pass && b.pass.ziel === p) {   // Pass annehmen: dem Ball entgegen
      zieleBewegung(p, b.x + b.vx * 0.15, b.z + b.vz * 0.15, vMax, dt, false); return;
    }
    const eigenBesitz = b.owner && b.owner.team === p.team;
    if (!eigenBesitz) {
      // Wer jagt den Ball? Der Nächste im Team (bei Team 0 ist der Nächste meist Leons Spieler)
      const naechste = team.slice().sort((a, c) => dist(a, vorhersage) - dist(c, vorhersage));
      if (naechste[0] === p) { zieleBewegung(p, vorhersage.x, vorhersage.z, vMax, dt, false); return; }
      if (naechste[1] === p && b.owner && Math.abs(b.x - s * -L) < (p.team === 0 ? 11 : k.druck ? 13 : 9)) {   // zweiter Gegner: zwischen Ball und Tor stellen
        const gx = -s * L; zieleBewegung(p, lerp(b.x, gx, 0.35), lerp(b.z, 0, 0.35), vMax * 0.9, dt); return;
      }
    }
    const g = grundPosition(sp, p);
    // nicht auf einem Haufen stehen
    team.forEach(o => { if (o !== p) { const d = dist(o, g); if (d < 2.2) { g.z += (g.z >= o.z ? 1 : -1) * (2.2 - d) * 0.6; } } });
    zieleBewegung(p, g.x, clamp(g.z, -B + 1, B - 1), vMax * 0.8, dt);
  }
  function kiTorwart(sp, p, dt) {
    const b = sp.ball, s = sgn(p.team), gx = -s * (L - 0.75);
    const v = p.team === 0 ? 5.2 : 3.9 + sp.runde * 0.5;
    if (b.owner === p) {   // Ball in den Händen: kurz halten, dann zum freiesten Mitspieler
      p.halte += dt; lenke(p, 0, 0, dt); blick(p, s, 0, dt);
      if (p.halte > 0.9) { let best = null, bw = -1e9; sp.spieler.forEach(c => { if (c.team === p.team && c !== p) { const w = Math.min(4, freiheit(sp, c)) + c.x * s * 0.05; if (w > bw) { bw = w; best = c; } } }); passe(sp, p, best); }
      return;
    }
    const sch = b.schuss;
    if (sch && sch.team !== p.team && !b.owner) {   // Schuss kommt: hechten
      const ziel = sch.halten ? sch.zielZ : lerp(p.z, sch.zielZ, 0.45);
      const dz = clamp(ziel, -GW / 2 + 0.2, GW / 2 - 0.2) - p.z;
      if (sch.halten) {   // rechtzeitig hinkommen (Hechtsprung)
        const tAn = Math.max(dt, Math.abs(p.x - b.x) / Math.max(4, Math.abs(b.vx)) - 0.05), schritt = Math.max(dt * 7, Math.abs(dz) * dt / tAn);
        p.z += clamp(dz, -schritt, schritt); p.vx *= 0.5; p.vz = 0;
      } else lenke(p, (gx - p.x) * 4, clamp(dz * 9, -8, 8), dt);
      if (Math.abs(dz) > 0.5 && !p.tauch) p.tauch = Math.sign(dz) * 0.001;
      if (p.tauch) p.tauch = Math.sign(p.tauch) * Math.min(1, Math.abs(p.tauch) + dt * 5);
      return;
    }
    if (p.tauch) { p.tauch = Math.sign(p.tauch) * Math.max(0, Math.abs(p.tauch) - dt * 2.5); if (Math.abs(p.tauch) < 0.01) p.tauch = 0; }
    // freier Ball im Strafraum und Torwart ist am nächsten: rauslaufen
    if (!b.owner && Math.abs(b.x - s * -L) < 5 && Math.abs(b.z) < 5.5) {
      let naechster = true; sp.spieler.forEach(o => { if (o !== p && dist(o, b) < dist(p, b) - 0.3) naechster = false; });
      if (naechster && Math.hypot(b.vx, b.vz) < 9) { zieleBewegung(p, b.x, b.z, v, dt, false); blick(p, b.x - p.x, b.z - p.z, dt); return; }
    }
    zieleBewegung(p, gx, clamp(b.z * 0.38, -1.9, 1.9), v, dt);
    blick(p, b.x - p.x, b.z - p.z, dt, 6);
  }

  // ---------- Ein Schritt der Simulation ----------
  function simSchritt(sp, dt) {
    const b = sp.ball, P = sp.spieler;
    sp.phaseT += dt;
    if (sp.phase === "anstoss") {
      P.forEach(p => { lenke(p, 0, 0, dt); });
      if (sp.phaseT > 1.1) { sp.phase = "lauf"; sp.phaseT = 0; sfx("pfiff"); }
    } else if (sp.phase === "tor") {
      P.forEach(p => { lenke(p, 0, 0, dt); if (p.jubel > 0) p.jubel += dt; });
      if (sp.phaseT > 2.8) {
        if (sp.rest <= 0) { spielAbpfiff(); return; }
        aufstellen(sp, sp.anstossTeam);
        reporter(sp.anstossTeam === 0 ? "Anstoß für LeonCity FC!" : "Anstoß! Weiter geht's!", 1600);
      }
    } else if (sp.phase === "lauf") {
      sp.rest -= dt;
      if (!sp.hinweis30 && sp.rest < 30) { sp.hinweis30 = true; reporter(sp.tore[0] > sp.tore[1] ? "Noch 30 Sekunden! LeonCity führt!" : sp.tore[0] === sp.tore[1] ? "Noch 30 Sekunden – wer schießt das Siegtor?" : "Noch 30 Sekunden! Gib alles, Leon!", 2600); }
      if (sp.rest <= 0) { sp.rest = 0; spielAbpfiff(); return; }
      // Leon steuert den Spieler, der dem Ball am nächsten ist
      const feld0 = P.filter(p => p.team === 0 && p.rolle !== "tw");
      if (b.owner && b.owner.team === 0 && b.owner.rolle !== "tw") sp.ctrl = b.owner;
      else if (!(b.pass && b.pass.ziel.team === 0 && b.pass.ziel.rolle !== "tw")) {
        const vor = { x: b.x + b.vx * 0.25, z: b.z + b.vz * 0.25 };
        let best = sp.ctrl, bd = dist(sp.ctrl, vor) - 1.2;
        feld0.forEach(p => { const d = dist(p, vor); if (d < bd) { bd = d; best = p; } });
        sp.ctrl = best;
      }
      // Steuerung
      const c = sp.ctrl;
      const w = weltRichtung(clamp(ein.x + ein.tx, -1, 1), clamp(ein.y + ein.ty, -1, 1));
      let wl = Math.hypot(w.x, w.z); if (wl > 1) { w.x /= wl; w.z /= wl; wl = 1; }
      const vC = 6.1 * (c.sprint > 0 ? 1.3 : 1) * (b.owner === c ? 0.9 : 1) * (c.stun > 0 ? 0.4 : 1);
      lenke(c, w.x * vC, w.z * vC, dt);
      if (wl > 0.15) blick(c, w.x, w.z, dt, 16);
      if (ein.schuss) { ein.schussT += dt; el.ladung.style.height = Math.round(clamp((ein.schussT - 0.08) / 0.8, 0, 1) * 100) + "%"; }
      P.forEach(p => { if (p === c) return; if (p.rolle === "tw") kiTorwart(sp, p, dt); else kiSpieler(sp, p, dt); });
    }
    // Bewegen
    P.forEach(p => {
      p.cd = Math.max(0, p.cd - dt); p.stealCd = Math.max(0, p.stealCd - dt); p.stun = Math.max(0, p.stun - dt); p.sprint = Math.max(0, p.sprint - dt); p.sprintCd = Math.max(0, p.sprintCd - dt); p.erwartet = Math.max(0, p.erwartet - dt);
      p.x += p.vx * dt; p.z += p.vz * dt;
      const sv = Math.hypot(p.vx, p.vz); p.rennt = sv;
      if (sv > 0.4 && p !== sp.ctrl && p.rolle !== "tw") blick(p, p.vx, p.vz, dt, 10);
      else if (sv > 0.4 && p.rolle === "tw" && b.owner !== p && !b.schuss) blick(p, b.x - p.x, b.z - p.z, dt, 6);
      const rand = p.rolle === "tw" ? 0.2 : 0.35, randX = p.rolle === "tw" ? 0.2 : 1.0;   // Feldspieler nicht ins Tor hinein
      p.x = clamp(p.x, -L + randX, L - randX); p.z = clamp(p.z, -B + rand, B - rand);
    });
    // Spieler weichen einander etwas aus
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], c = P[j], dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.001 && d < 0.6) { const k = (0.6 - d) / d * 0.5; a.x -= dx * k; a.z -= dz * k; c.x += dx * k; c.z += dz * k; }
    }
    ballSchritt(sp, dt);
  }
  function ballSchritt(sp, dt) {
    const b = sp.ball, P = sp.spieler;
    if (b.owner) {
      const o = b.owner, fx = Math.sin(o.a), fz = Math.cos(o.a), vor = o.rolle === "tw" && sp.phase !== "anstoss" ? 0.35 : 0.5;
      const tx = o.x + fx * vor, tz = o.z + fz * vor;
      const vx = (tx - b.x) / Math.max(dt, 0.001), vz = (tz - b.z) / Math.max(dt, 0.001);
      b.x = tx; b.z = tz; b.y = o.rolle === "tw" ? 0.9 : 0; b.vx = vx * 0.5; b.vz = vz * 0.5; b.vy = 0; b.schuss = null; b.pass = null;
      b.rot += Math.hypot(o.vx, o.vz) * dt / BR;
      // Ball erobern (keine Fouls: einfach wegspitzeln)
      if (sp.phase === "lauf" && o.rolle !== "tw") {
        for (const p of P) {
          if (p.team === o.team || p.stealCd > 0 || p.stun > 0 || p.rolle === "tw") continue;
          if (Math.hypot(p.x - b.x, p.z - b.z) < 0.8) {
            p.stealCd = p === sp.ctrl ? 0.3 : 0.7;
            const chance = p === sp.ctrl ? 0.72 - sp.runde * 0.06 : p.team === 0 ? 0.3 : sp.k.steal;
            if (Math.random() < chance) {
              b.owner = p; b.letzter = p; b.team = p.team; p.halte = 0; o.stun = 0.55; b.letzterSchuss = null; o.cd = 0.5; sfx("tap");
              if (p.team === 0 && Math.random() < 0.5) reporter(`${p.name} holt sich den Ball!`, 1500);
              break;
            }
          }
        }
      }
      return;
    }
    // freier Ball
    const altX = b.x;
    b.x += b.vx * dt; b.z += b.vz * dt;
    if (b.y > 0.001 || b.vy > 0) {
      b.vy -= 9.8 * dt; b.y += b.vy * dt;
      if (b.y <= 0) { b.y = 0; if (b.vy < -1.5) b.vy = -b.vy * 0.45; else b.vy = 0; b.vx *= 0.85; b.vz *= 0.85; }
    } else { b.y = 0; b.vy = 0; }
    if (b.y <= 0.001) { const v = Math.hypot(b.vx, b.vz); if (v > 0) { const nv = Math.max(0, v - (1.3 + v * 0.55) * dt); b.vx *= nv / v; b.vz *= nv / v; } }
    const v = Math.hypot(b.vx, b.vz); b.rot += v * dt / BR;
    if (b.pass) { b.pass.t += dt; if (b.pass.t > 2.5 || v < 2) b.pass = null; }
    // Banden
    if (Math.abs(b.z) > B - BR) { b.z = Math.sign(b.z) * (B - BR); b.vz = -b.vz * 0.7; }
    const imTor = Math.abs(b.z) < GW / 2 - BR * 0.5 && b.y < GH - 0.05;
    if (Math.abs(b.x) > L - BR && !imTor && Math.abs(b.x) < L + 0.2) { b.x = Math.sign(b.x) * (L - BR); b.vx = -b.vx * 0.6; if (b.schuss) b.schuss = null; }
    // Torwart fängt den Schuss
    if (b.schuss && sp.phase === "lauf") {
      const tw = torwart(sp, 1 - b.schuss.team);
      if (b.schuss.halten && ((altX - tw.x) * (b.x - tw.x) <= 0 || Math.abs(b.x - tw.x) < 0.6) && Math.abs(b.z - tw.z) < 1.7) {
        b.owner = tw; tw.halte = 0; tw.tauch = tw.tauch || 0.3; b.schuss = null; sp.stat.gehalten[tw.team]++;
        sfx("richtig");
        if (tw.team === 0) { hue(["Den hab ich! 🧤", "Gehalten! Kein Problem!", "Super Parade! 💪"][rint(3)], 2000); gross("Gehalten! 🧤", 1100, true); }
        else { reporter(["Gehalten! Der Torwart ist hellwach!", "Toller Schuss – aber gehalten!", "Was für eine Parade!"][rint(3)], 2000); }
        return;
      }
      if (b.schuss && (Math.sign(b.vx) !== sgn(b.schuss.team) || v < 3)) b.schuss = null;
    }
    if (Math.abs(b.x) > L + 0.3 && sp.phase === "lauf") { tor(sp, b.x > 0 ? 0 : 1); return; }
    if (Math.abs(b.x) > L + 1.1) { b.x = Math.sign(b.x) * (L + 1.1); b.vx = 0; b.vz *= 0.3; }
    // Ball annehmen
    if (sp.phase !== "lauf") return;
    let best = null, bd = 9;
    for (const p of P) {
      if (p.cd > 0 || p.stun > 0) continue;
      const r = p.rolle === "tw" ? (b.y < 2.2 ? 1.0 : 0) : (b.y < 0.9 ? (v > 16 && !(b.pass && b.pass.ziel === p) ? 0.45 : 0.65) : 0);
      if (b.schuss && p.rolle === "tw" && p.team !== b.schuss.team && !b.schuss.halten) continue;   // nicht gehaltener Schuss geht vorbei
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < r && d < bd) { bd = d; best = p; }
    }
    if (best) { b.letzterSchuss = null; b.owner = best; b.letzter = best; b.team = best.team; best.halte = 0; b.schuss = null; b.pass = null; if (best.team === 0 && best.rolle !== "tw") sp.ctrl = best; }
  }
  function tor(sp, team) {
    if (sp.phase !== "lauf") return;
    sp.tore[team]++; sp.phase = "tor"; sp.phaseT = 0; sp.anstossTeam = 1 - team;
    const b = sp.ball; b.schuss = null; b.pass = null; b.vx *= 0.25; b.vz *= 0.25;
    if (b.letzterSchuss && b.letzterSchuss.team === team) sp.stat.torSchuss[team]++; else sp.stat.torAnders[team]++;
    const sch = b.letzter && b.letzter.team === team ? b.letzter : null;
    sp.torschuetzen.push({ team, name: sch ? sch.name : "" });
    sp.spieler.forEach(p => { p.jubel = p.team === team ? 0.001 : 0; p.tauch = 0; });
    tafel();
    if (team === 0) {
      gross("TOOOR! ⚽", 2200); sfx("jubel"); setTimeout(() => sfx("konfetti"), 250);
      if (welt) welt.jubel(true);
      const wer = sch && sch.name ? sch.name : "";
      if (sp.tore[0] === 1 || Math.random() < 0.45) setTimeout(() => { if (spiel === sp) mama(["Juhu, Leon! Ich bin so stolz auf euch! 💛", "Jaaa! So ein schönes Tor! 🎉", "Wunderbar! Weiter so, mein Schatz! 💛"][rint(3)]); }, 1500);
      reporter(`Tooor für LeonCity FC!${wer === "Leon" ? " Leon trifft – was für ein Schuss!" : wer ? " " + wer + " trifft!" : ""}`, 1500);
    } else {
      gross("Tor für die Gäste", 1600, true); sfx("falsch");
      if (welt) welt.jubel(false);
      reporter(["Oh! Ein Tor für die " + TEAM[sp.gegner].kurz + ". Kopf hoch – ihr schafft das!", "Tor für die Gäste. Jetzt erst recht, LeonCity!"][rint(2)], 2600);
    }
  }
  function spielAbpfiff() {
    const sp = spiel; if (!sp || sp.ende) return;
    sp.ende = true; sp.phase = "ende";
    sfx("pfiff"); setTimeout(() => sfx("pfiff"), 300); setTimeout(() => sfx("pfiff"), 600);
    modus("aus"); tafel();
    if (sp.tore[0] === sp.tore[1]) {
      gross("Unentschieden!", 1600, true);
      reporter("Unentschieden! Jetzt gibt es Elfmeterschießen!", 2600);
      setTimeout(() => { if (spiel === sp && zustand === "spiel") elferStart(); }, 1700);
    } else {
      gross(sp.tore[0] > sp.tore[1] ? "Sieg! 🎉" : "Abpfiff!", 1500, true);
      setTimeout(() => { if (spiel === sp && zustand === "spiel") spielErgebnis(sp.tore[0] > sp.tore[1], false); }, 1500);
    }
  }

  // ======================================================================
  // Elfmeterschießen (je 3 Schüsse, dann so lange, bis es entschieden ist)
  // ======================================================================
  let elferRegel = null;   // nur für Tests: { leon: true/false, gegner: true/false }
  function elferStart() {
    zustand = "spiel";
    elfer = { tore: [[], []], wer: 0, phase: "wahl", t: 0, wahl: null, tw: null, treffer: false, fertig: false };
    modus("elfer"); blaseWeg();
    gross("Elfmeterschießen!", 1500, true);
    elferAufbau();
  }
  function elferAufbau() {
    const e = elfer; e.phase = "wahl"; e.t = 0; e.wahl = null; e.tw = null;
    if (welt) welt.elfer(e.wer, spiel);
    elferUiSetzen(); elferPunkte();
    if (e.wer === 0) { el.einfo.textContent = "Tipp ins Tor, wohin du schießt!"; reporter(e.tore[0].length === 0 ? "Leon läuft an … wohin schießt er?" : "Leon ist wieder dran!", 2000); }
    else { el.einfo.textContent = "Hüseyin hält! Tipp, wohin er springt!"; hue(e.tore[1].length === 0 ? "Ich halte den! Sag mir, wohin ich springen soll!" : "Wohin springe ich, Leon?", 2200); }
  }
  // Das Tor auf dem Bildschirm (für die Zonen und die Torwart-Seiten)
  function torRechteck(team) {
    const gx = team === 0 ? L : -L;
    const pr = (z, y) => welt ? welt.proj(gx, y, z) : { x: 0, y: 0 };
    const a = pr(-GW / 2, GH), c = pr(GW / 2, 0), links = a.x <= c.x ? -GW / 2 : GW / 2;
    return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), y0: Math.min(a.y, c.y), y1: Math.max(a.y, c.y), zLinks: links, zRechts: -links };
  }
  function elferUiSetzen() {
    const e = elfer; if (!e) return;
    el.zonen.classList.toggle("an", e.phase === "wahl" && e.wer === 0);
    el.tw.classList.toggle("an", e.phase === "wahl" && e.wer === 1);
    if (e.wer === 0) {
      const R = torRechteck(0), w = (R.x1 - R.x0) / 3, h = (R.y1 - R.y0) / 2;
      el.zonen.innerHTML = [0, 1, 2].map(k => [0, 1].map(r => `<button type="button" style="left:${Math.round(R.x0 + k * w + 3)}px;top:${Math.round(R.y0 + r * h + 3)}px;width:${Math.max(20, Math.round(w - 6))}px;height:${Math.max(20, Math.round(h - 6))}px" tabindex="-1">⚽</button>`).join("")).join("");
      e.rect = R;
    }
  }
  function elferPunkte() {
    const e = elfer, g = TEAM[spiel.gegner], n = Math.max(3, e.tore[0].length, e.tore[1].length);
    const zeile = (t, icon) => `<div>${icon} ${Array.from({ length: n }, (_, i) => `<i class="${e.tore[t][i] === true ? "ja" : e.tore[t][i] === false ? "nein" : ""}"></i>`).join("")}</div>`;
    el.punkte.innerHTML = zeile(0, HEIM.icon) + zeile(1, g.icon);
    el.stand.textContent = `${spiel.tore[0]} : ${spiel.tore[1]}`;
  }
  function elferZiel(x, y) {
    const e = elfer; if (!e || e.phase !== "wahl" || e.wer !== 0 || !e.rect) return;
    const R = e.rect, kx = clamp(Math.floor((x - R.x0) / ((R.x1 - R.x0) / 3)), 0, 2), ky = clamp(Math.floor((y - R.y0) / ((R.y1 - R.y0) / 2)), 0, 1);
    const z = lerp(R.zLinks, R.zRechts, (kx + 0.5) / 3) * 0.95, hochS = ky === 0;
    // Torwart rät eine Seite
    const k = STUFE[spiel.runde], richtig = Math.random() < 0.28 + spiel.runde * 0.05;
    const twSpalte = richtig ? kx : [0, 1, 2].filter(i => i !== kx)[rint(2)];
    const twZ = lerp(R.zLinks, R.zRechts, (twSpalte + 0.5) / 3) * 0.95;
    let treffer = twSpalte !== kx || Math.random() < (hochS && kx !== 1 ? 0.55 : 0.2);
    let daneben = treffer && hochS && kx !== 1 && Math.random() < 0.05;
    if (elferRegel && elferRegel.leon != null) { treffer = !!elferRegel.leon; daneben = false; }
    void k;
    e.wahl = { z, y: hochS ? 1.55 : 0.4, daneben }; e.tw = twZ; e.treffer = treffer && !daneben;
    e.phase = "anlauf"; e.t = 0; elferUiSetzen(); el.einfo.textContent = "Leon läuft an …"; sfx("tap");
  }
  function elferTorwart(seite) {
    const e = elfer; if (!e || e.phase !== "wahl" || e.wer !== 1) return;
    const R = torRechteck(1), spalte = rint(3), hochS = Math.random() < 0.4;
    const z = lerp(R.zLinks, R.zRechts, (spalte + 0.5) / 3) * 0.95, twZ = lerp(R.zLinks, R.zRechts, (seite + 0.5) / 3) * 0.95;
    const daneben = Math.random() < [0.14, 0.1, 0.07][spiel.runde];
    let treffer = !daneben && (spalte !== seite || Math.random() < 0.12);
    if (elferRegel && elferRegel.gegner != null) treffer = !!elferRegel.gegner;
    e.wahl = { z: daneben ? Math.sign(z || 1) * (GW / 2 + 0.5) : z, y: daneben ? 0.9 : hochS ? 1.5 : 0.45, daneben }; e.tw = twZ; e.treffer = treffer;
    e.phase = "anlauf"; e.t = 0; elferUiSetzen(); el.einfo.textContent = "Der Schütze läuft an …"; sfx("tap");
  }
  function elferSchritt(dt) {
    const e = elfer; if (!e) return;
    e.t += dt;
    if (e.phase === "anlauf" && e.t > 0.75) { e.phase = "flug"; e.t = 0; sfx("kick"); if (welt) welt.elferSchuss(e.wer, e.wahl, e.tw, e.treffer); }
    else if (e.phase === "flug" && e.t > 0.75) {
      e.phase = "ergebnis"; e.t = 0; e.tore[e.wer].push(e.treffer); elferPunkte();
      if (e.wer === 0) {
        if (e.treffer) { gross("TOOOR! ⚽", 1300); sfx("jubel"); if (welt) welt.jubel(true); el.einfo.textContent = "Treffer!"; }
        else { gross(e.wahl.daneben ? "Knapp daneben!" : "Gehalten!", 1300, true); sfx("falsch"); el.einfo.textContent = "Nächstes Mal klappt's!"; }
      } else {
        if (!e.treffer) { gross(e.wahl.daneben ? "Daneben! 😮" : "Gehalten! 🧤", 1300, true); sfx("richtig"); if (welt) welt.jubel(true); hue(e.wahl.daneben ? "Puh, daneben!" : "Hab ihn! 🧤", 1600); el.einfo.textContent = "Super, Hüseyin!"; }
        else { gross("Tor …", 1000, true); sfx("tap"); el.einfo.textContent = "Der war gut geschossen."; }
      }
    } else if (e.phase === "ergebnis" && e.t > 1.7) {
      const ent = elferEntschieden();
      if (ent !== null) { elferEnde(ent); return; }
      e.wer = 1 - e.wer; elferAufbau();
    }
  }
  function elferEntschieden() {
    const e = elfer, n0 = e.tore[0].filter(x => x).length, n1 = e.tore[1].filter(x => x).length, s0 = e.tore[0].length, s1 = e.tore[1].length;
    if (s0 <= 3 && s1 <= 3) {
      if (n0 + (3 - s0) < n1) return false;
      if (n1 + (3 - s1) < n0) return true;
      if (s0 === 3 && s1 === 3 && n0 !== n1) return n0 > n1;
      return null;
    }
    if (s0 === s1 && n0 !== n1) return n0 > n1;
    if (s0 >= 12 && s0 === s1) return true;   // Sicherheitsnetz
    return null;
  }
  function elferEnde(sieg) {
    const e = elfer; e.fertig = true;
    const n0 = e.tore[0].filter(x => x).length, n1 = e.tore[1].filter(x => x).length;
    spiel.elfer = [n0, n1];
    modus("aus");
    if (sieg) { gross("Gewonnen! 🎉", 1500); sfx("levelup"); if (welt) welt.jubel(true); }
    else { gross("Knapp verloren", 1500, true); }
    setTimeout(() => { if (zustand === "spiel" && elfer === e) { elfer = null; spielErgebnis(sieg, true); } }, 1600);
  }

  // ======================================================================
  // Turnier-Ablauf und Karten
  // ======================================================================
  function teamZeile(id, tore, klasse) {
    const t = TEAM[id];
    if (!t) return `<div class="fb-z raus"><i>❔</i><span>Wer kommt weiter?</span><b></b></div>`;
    return `<div class="fb-z${id === "leon" ? " leon" : ""}${klasse ? " " + klasse : ""}"><i>${t.icon}</i><span>${esc(hoch() ? t.kurz : t.name)}</span><b>${tore == null ? "" : tore}</b></div>`;
  }
  function spielBox(e, ta, tb, jetzt) {
    if (e) {
      const ne = e.ne ? " i.E." : "";
      return `<div class="fb-sp${jetzt ? " jetzt" : ""}">${teamZeile(e.ta, e.a, e.s !== e.ta ? "raus" : "")}${teamZeile(e.tb, e.b, e.s !== e.tb ? "raus" : "")}${ne ? `<div class="leise" style="font-size:10px;text-align:right">n. Elfmeter</div>` : ""}</div>`;
    }
    return `<div class="fb-sp${jetzt ? " jetzt" : ""}">${teamZeile(ta)}${teamZeile(tb)}</div>`;
  }
  function baumHtml(T) {
    const E = T.erg, r = T.runde, fertig = !!E.f;
    const q = [0, 1, 2, 3].map(i => spielBox(E["q" + i], T.teams[i * 2], T.teams[i * 2 + 1], i === 0 && r === 0 && !fertig)).join("");
    const h0 = spielBox(E.h0, E.q0 ? "leon" : null, E.q1 ? E.q1.s : null, r === 1 && !fertig);
    const h1 = spielBox(E.h1, E.q2 ? E.q2.s : null, E.q3 ? E.q3.s : null, false);
    const f = spielBox(E.f, E.h0 ? "leon" : null, E.h1 ? E.h1.s : null, r === 2 && !fertig);
    return `<div class="fb-baum"><div class="fb-spalte"><h4>Viertelfinale</h4>${q}</div><div class="fb-spalte"><h4>Halbfinale</h4>${h0}${h1}</div><div class="fb-spalte"><h4>Finale</h4>${f}</div>
      <div class="fb-pokal">🏆<small>Pokal</small></div></div>`;
  }
  function uebersicht() {
    zustand = "baum"; modus("aus"); blaseWeg(); spiel = null; elfer = null;
    const F = stand(), T = turnier();
    if (!T) { schliessen(); return; }
    const r = T.runde, g = TEAM[gegnerVon(T, r)];
    if (welt) welt.kamera("orbit");
    el.tafel.style.visibility = "hidden";
    el.raus.textContent = "🚪 Raus";
    karte(`<h2>🏆 Der LeonCity-Pokal</h2>
      ${baumHtml(T)}
      <p>Nächstes Spiel: <b>${RUNDEN[r]}</b> gegen <b>${g.icon} ${esc(g.name)}</b></p>
      ${F && (F.pokale || F.siege) ? `<p class="leise">🏆 Pokale: <b>${F.pokale}</b> · ⚽ Siege: <b>${F.siege}</b></p>` : `<p class="leise">Gewinne drei Spiele hintereinander und hol dir den goldenen Pokal!</p>`}
      <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-los">⚽ Los geht's!</button><button type="button" class="knopf hell" id="fb-zurueck">Zurück</button></div>`);
    el.box.querySelector("#fb-los").onclick = () => { sfx("tap"); vorSpiel(); };
    el.box.querySelector("#fb-zurueck").onclick = schliessen;
  }
  function vorSpiel() {
    const T = turnier(); if (!T) return;
    const r = T.runde, g = TEAM[gegnerVon(T, r)], F = stand();
    zustand = "vor";
    spiel = neuesSpiel(g.id, r); aufstellen(spiel, 0);
    if (welt) { welt.gegner(g); welt.kamera("spiel"); }
    el.tafel.style.visibility = ""; tafel();
    const erstes = !F || !F.spiele;
    karte(`<h2>${RUNDEN[r]}${r === 2 ? " 🏆" : ""}</h2>
      <div class="fb-vs"><div><i>${HEIM.icon}</i>${HEIM.name}</div><em>gegen</em><div><i>${g.icon}</i>${esc(g.name)}</div></div>
      <p class="fb-wie">🕹️ Links ziehen = laufen · 👟 Pass · ⚽ Schuss (halten = fester)<br>⌨️ WASD oder Pfeile · Leertaste = Schuss · E oder Shift = Pass</p>
      <p class="leise">${["Die " + g.kurz + " sind ein gutes Team zum Aufwärmen.", "Die " + g.kurz + " sind schon schneller – pass gut auf!", "Das Finale! Die " + g.kurz + " sind richtig stark. Du schaffst das!"][r]}${erstes ? " Du steuerst immer den Spieler mit dem goldenen Ring." : ""}</p>
      <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-anpfiff">Anpfiff! ⚽</button></div>`);
    el.box.querySelector("#fb-anpfiff").onclick = anpfiff;
  }
  function anpfiff() {
    if (!spiel) return;
    karteZu(); zustand = "spiel"; modus("spiel"); el.raus.textContent = "⏸ Pause";
    aufstellen(spiel, 0); tafel(); sfx("pfiff");
    reporter(`Anpfiff im ${RUNDEN[spiel.runde]}! LeonCity FC gegen die ${TEAM[spiel.gegner].kurz}!`, 2400);
    if (spiel.runde === 0) setTimeout(() => { if (spiel && zustand === "spiel" && spiel.tore[0] + spiel.tore[1] === 0) mama("Viel Glück, Leon! Ich sitze hier oben und jubel für dich! 💛", 2800); }, 3200);
    schleife();
  }
  function pause() {
    if (zustand !== "spiel" || !spiel) return;
    if (spiel.ende && !(elfer && !elfer.fertig)) return;
    zustand = "pause"; modus("aus");
    karte(`<h2>⏸ Pause</h2><p>Kurz verschnaufen! Es geht weiter, wenn du bereit bist.</p>
      <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-weiter">Weiter ▶</button><button type="button" class="knopf hell" id="fb-aufhoeren">Spiel abbrechen</button></div>`);
    el.box.querySelector("#fb-weiter").onclick = () => { karteZu(); zustand = "spiel"; modus(elfer ? "elfer" : "spiel"); if (elfer) elferUiSetzen(); schleife(); };
    el.box.querySelector("#fb-aufhoeren").onclick = () => { sfx("tap"); uebersicht(); };
  }
  function rausKnopf() {
    if (zustand === "spiel" && spiel && !spiel.ende) { pause(); return; }
    if (zustand === "spiel" && elfer && !elfer.fertig) { pause(); return; }
    if (zustand === "spiel") return;   // kurz nach dem Abpfiff: gleich kommt das Ergebnis
    if (zustand === "pause") { uebersicht(); return; }
    schliessen();
  }
  function lohnFuer(r, sieg) {
    const S = api && api.S; if (!S) return 0;
    const e = api.einkommen ? api.einkommen() || 0 : 0, st = S.stufe || 1;
    return sieg ? rund(Math.max(25 + st * 4, e * (1.5 + 0.6 * r))) : rund(Math.max(5, e * 0.3));
  }
  function spielErgebnis(sieg, nachElfer) {
    const sp = spiel; if (!sp) return;
    zustand = "ergebnis"; modus("aus"); blaseWeg();
    const F = stand(), T = turnier(), r = sp.runde, g = TEAM[sp.gegner];
    let lohn = lohnFuer(r, sieg), xp = sieg ? 2 + r : 1, pokalLohn = 0, pokal = false;
    if (F && T && !sp.belohnt) {
      sp.belohnt = true;
      F.spiele++; F.tore += sp.tore[0];
      if (sieg) {
        F.siege++;
        rundeGewonnen(T, r, sp.tore[0], sp.tore[1], !!nachElfer);
        if (r === 2) { pokal = true; F.pokale++; pokalLohn = rund(Math.max(60 + (api.S.stufe || 1) * 6, (api.einkommen ? api.einkommen() || 0 : 0) * 3)); xp += 5; }
        else T.runde = r + 1;
      }
      F.runde = T.runde;
      try { if (lohn + pokalLohn > 0 && api.plusMuenzen) api.plusMuenzen(lohn + pokalLohn); if (api.plusXP) api.plusXP(xp); if (api.hud) api.hud(); if (api.dirty) api.dirty(); } catch (e) { }
    }
    letztes = { sieg, tore: sp.tore.slice(), elfer: sp.elfer ? sp.elfer.slice() : null, runde: r, gegner: g.id, lohn, pokalLohn, xp, pokal };
    const erg = `${sp.tore[0]} : ${sp.tore[1]}${sp.elfer ? ` <small class="leise">(Elfer ${sp.elfer[0]} : ${sp.elfer[1]})</small>` : ""}`;
    const tschuetzen = sp.torschuetzen.filter(t => t.team === 0 && t.name).map(t => t.name);
    const zaehl = {}; tschuetzen.forEach(n => { zaehl[n] = (zaehl[n] || 0) + 1; });
    const torTxt = Object.keys(zaehl).length ? `<p class="leise">⚽ Tore: ${Object.entries(zaehl).map(([n, k]) => esc(n) + (k > 1 ? " " + k + "×" : "")).join(", ")}</p>` : "";
    if (pokal) { pokalFeier(erg, lohn, pokalLohn, xp); return; }
    if (sieg) {
      if (welt) welt.kamera("jubel");
      sfx("levelup"); if (welt) welt.jubel(true);
      karte(`<h2>🎉 Gewonnen!</h2><div class="fb-vs"><div><i>${HEIM.icon}</i></div><div class="fb-ergebnis">${erg}</div><div><i>${g.icon}</i></div></div>${torTxt}
        <p>LeonCity FC ist im <b>${RUNDEN[r + 1]}</b>!</p>
        <p class="fb-lohn"><i class="mz"></i> +${fmt(lohn)} Münzen · ⭐ +${xp} XP</p>
        <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-weiter2">Weiter zum ${RUNDEN[r + 1]} ▶</button><button type="button" class="knopf hell" id="fb-raus2">Später weiterspielen</button></div>`);
      el.box.querySelector("#fb-weiter2").onclick = () => { sfx("tap"); uebersicht(); };
      el.box.querySelector("#fb-raus2").onclick = schliessen;
      setTimeout(() => { if (zustand === "ergebnis") mama(["Das war toll, Leon! 💛", "Ihr seid weiter! Ich bin so stolz! 💛"][rint(2)], 2600); }, 600);
    } else {
      if (welt) welt.kamera("orbit");
      sfx("tap");
      karte(`<h2>Knapp verloren!</h2><div class="fb-vs"><div><i>${HEIM.icon}</i></div><div class="fb-ergebnis">${erg}</div><div><i>${g.icon}</i></div></div>${torTxt}
        <p>Das war ein spannendes Spiel! Probier es gleich nochmal – diesmal klappt's bestimmt.</p>
        <p class="fb-lohn"><i class="mz"></i> +${fmt(lohn)} Münzen fürs Mitspielen</p>
        <p class="leise">Tipp: Lauf mit dem Ball zum Tor und halte „Schuss“ kurz gedrückt – dann wird er fester!</p>
        <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-nochmal">Nochmal! ↻</button><button type="button" class="knopf hell" id="fb-raus2">Fertig</button></div>`);
      el.box.querySelector("#fb-nochmal").onclick = () => { sfx("tap"); vorSpiel(); };
      el.box.querySelector("#fb-raus2").onclick = schliessen;
      setTimeout(() => { if (zustand === "ergebnis") mama("Nicht traurig sein, Leon! Beim nächsten Mal gewinnt ihr! 💛", 2800); }, 600);
    }
  }
  function pokalFeier(erg, lohn, pokalLohn, xp) {
    zustand = "pokal";
    const F = stand(), n = F ? F.pokale : 1;
    if (welt) { welt.kamera("pokal"); welt.jubel(true); welt.pokal(true); }
    el.tafel.style.visibility = "hidden"; karteZu();
    gross("POKALSIEGER! 🏆", 3000, true);
    sfx("levelup"); setTimeout(() => sfx("jubel"), 400); setTimeout(() => sfx("konfetti"), 900);
    // fertiges Turnier: beim nächsten Mal beginnt ein neues
    if (F) { F.turnier = null; F.runde = 0; try { api.dirty && api.dirty(); } catch (e) { } }
    setTimeout(() => { if (zustand === "pokal") pokalKarte(erg, lohn, pokalLohn, xp, n); }, welt && !welt.zweiD ? 3200 : 1600);
  }
  function pokalKarte(erg, lohn, pokalLohn, xp, n) {
    karte(`<h2>🏆 LeonCity FC holt den Pokal!</h2>
      <p>Finale gewonnen: <b>${erg}</b></p>
      <p>Siegerehrung: Leon, Hüseyin, ${TOM} und ${LINA} stemmen den goldenen Pokal in die Luft! 🎉</p>
      <p class="fb-lohn"><i class="mz"></i> +${fmt(lohn + pokalLohn)} Münzen · ⭐ +${xp} XP</p>
      <p>💛 <b>Mama Yagmur:</b> Ihr seid die Besten! Ich bin sooo stolz auf dich!</p>
      <p class="leise">${n > 1 ? `Das ist schon dein ${n}. Pokal! 🏆` : "Dein erster Pokal! Dafür gibt es den Sticker „Pokalsieger“. 📒"}</p>
      <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-neu">Neues Turnier 🏆</button><button type="button" class="knopf hell" id="fb-raus2">Fertig</button></div>`, true);
    el.box.querySelector("#fb-neu").onclick = () => { sfx("tap"); if (welt) welt.pokal(false); uebersicht(); };
    el.box.querySelector("#fb-raus2").onclick = schliessen;
    blaseWeg();
  }

  // ---------- Bild-Schleife ----------
  function schleife() { if (!raf && zustand !== "aus" && !document.hidden) { last = 0; raf = requestAnimationFrame(schritt); } }
  function schritt(now) {
    raf = 0;
    if (zustand === "aus" || document.hidden) return;
    let dt = Math.min(0.05, (now - (last || now)) / 1000) * testFaktor; last = now; zeitT += dt;
    const n = Math.max(1, Math.ceil(dt / 0.034)), h = dt / n;
    for (let i = 0; i < n; i++) {
      if (zustand === "spiel" && spiel && !elfer && !spiel.ende) simSchritt(spiel, h);
      else if (zustand === "spiel" && elfer) elferSchritt(h);
    }
    if (spiel && zustand === "spiel" && !elfer && Math.floor(zeitT * 4) !== schritt.letzt) { schritt.letzt = Math.floor(zeitT * 4); tafel(); }
    if (welt) welt.update(dt, zeitT, spiel, zustand);
    raf = requestAnimationFrame(schritt);
  }

  // ======================================================================
  // 3D-Stadion
  // ======================================================================
  function baueWelt() {
    const THREE = window.THREE; if (!THREE || !THREE.WebGLRenderer || ohne3dTest) return null;
    const einfach = !!(window.LC_GRAFIK && window.LC_GRAFIK.aktiv !== "3d");
    let renderer;
    try {
      const cv = document.createElement("canvas");
      const ctx = cv.getContext("webgl", { antialias: !einfach, alpha: false }) || cv.getContext("experimental-webgl", { antialias: !einfach, alpha: false });
      if (!ctx) return null;
      renderer = new THREE.WebGLRenderer({ canvas: cv, context: ctx, antialias: !einfach, powerPreference: "low-power" });
    } catch (e) { return null; }
    renderer.outputEncoding = THREE.sRGBEncoding;
    const lin = hex => new THREE.Color(hex).convertSRGBToLinear();
    renderer.setClearColor(lin("#9fe3ff"), 1);
    ov.insertBefore(renderer.domElement, ov.firstChild);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(lin("#c9f1ff"), 45, 95);
    const camera = new THREE.PerspectiveCamera(48, 1, 0.3, 160);
    const weg = [];
    const merk = x => { weg.push(x); return x; };
    const lambert = (hex, o) => merk(new THREE.MeshLambertMaterial(Object.assign({ color: lin(hex) }, o || {})));
    const basic = (hex, o) => merk(new THREE.MeshBasicMaterial(Object.assign({ color: lin(hex) }, o || {})));
    const leinwand = (w, h, mal) => { const c = document.createElement("canvas"); c.width = w; c.height = h; mal(c.getContext("2d"), w, h); return c; };
    const tex = (c, rep) => { const t = merk(new THREE.CanvasTexture(c)); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };
    const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); scene.add(m); return m; };

    // Licht: sonnig und hell
    scene.add(new THREE.HemisphereLight(lin("#ffffff"), lin("#c8f5d0"), 0.78));
    const sonne = new THREE.DirectionalLight(lin("#fff4d6"), 0.72); sonne.position.set(10, 24, 14); scene.add(sonne);
    scene.add(new THREE.AmbientLight(lin("#ffffff"), 0.12));

    // ---- Boden und Rasen ----
    mesh(merk(new THREE.PlaneGeometry(140, 120)), lambert("#8be37a"), 0, -0.02, 0).rotation.x = -Math.PI / 2;
    const PX = 32;   // Pixel pro Meter
    const FW = 2 * L + 4, FH = 2 * B + 4;
    const rasenT = tex(leinwand(FW * PX, FH * PX, (g, w, h) => {
      const n = 12; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? "#5fd36b" : "#4fc65f"; g.fillRect(i * w / n, 0, w / n + 1, h); }
      const X = m => (m + L + 2) * PX, Y = m => (m + B + 2) * PX;
      g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 0.14 * PX; g.lineJoin = "round";
      g.strokeRect(X(-L), Y(-B), 2 * L * PX, 2 * B * PX);
      g.beginPath(); g.moveTo(X(0), Y(-B)); g.lineTo(X(0), Y(B)); g.stroke();
      g.beginPath(); g.arc(X(0), Y(0), 3 * PX, 0, TAU); g.stroke();
      [-1, 1].forEach(s => {
        const x0 = s > 0 ? X(L) : X(-L);
        g.strokeRect(Math.min(x0, x0 - s * 6 * PX), Y(-5.5), 6 * PX, 11 * PX);
        g.strokeRect(Math.min(x0, x0 - s * 2.2 * PX), Y(-3.4), 2.2 * PX, 6.8 * PX);
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(X(s * (L - 5)), Y(0), 0.18 * PX, 0, TAU); g.fill();
      });
      g.fillStyle = "#ffffff"; g.beginPath(); g.arc(X(0), Y(0), 0.2 * PX, 0, TAU); g.fill();
      // goldener Stern im Mittelkreis
      g.fillStyle = "rgba(255,213,74,.55)"; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = (i % 2 ? 0.9 : 2.1) * PX, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(X(0) + Math.cos(a) * r, Y(0) + Math.sin(a) * r); }
      g.closePath(); g.fill();
    }));
    const rasen = mesh(merk(new THREE.PlaneGeometry(FW, FH)), merk(new THREE.MeshLambertMaterial({ map: rasenT })), 0, 0, 0); rasen.rotation.x = -Math.PI / 2;

    // ---- Banden (bunte Werbung für LeonCity) ----
    const bandeT = tex(leinwand(1024, 64, (g, w, h) => {
      const F = [["#16b5b0", "LeonCity"], ["#ffc531", "⚽ Toor!"], ["#ff5d8f", "Goldstrand"], ["#3d7bff", "Palmen-Insel"], ["#7be05a", "Mega-Turm"], ["#8f5cff", "LeonCity FC"]];
      F.forEach(([c, t], i) => { g.fillStyle = c; g.fillRect(i * w / F.length, 0, w / F.length, h); g.fillStyle = "#ffffff"; g.font = "700 34px Fredoka, Nunito, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, (i + 0.5) * w / F.length, h / 2 + 2); });
    }), [1, 1]);
    bandeT.wrapS = THREE.RepeatWrapping;
    const BH = 0.7;
    function bande(lang, x, z, ry) {
      const t = bandeT.clone(); t.needsUpdate = true; merk(t); t.repeat.set(Math.max(1, Math.round(lang / 20)), 1);
      const m = mesh(merk(new THREE.BoxGeometry(lang, BH, 0.16)), [lambert("#ffffff"), lambert("#ffffff"), lambert("#ffffff"), lambert("#ffffff"), merk(new THREE.MeshLambertMaterial({ map: t })), merk(new THREE.MeshLambertMaterial({ map: t }))], x, BH / 2, z);
      m.rotation.y = ry || 0; return m;
    }
    bande(2 * L + 0.32, 0, -B - 0.08, 0); bande(2 * L + 0.32, 0, B + 0.08, 0);
    const endL = B - GW / 2;
    [-1, 1].forEach(s => { [-1, 1].forEach(q => bande(endL, s * (L + 0.08), q * (GW / 2 + endL / 2), Math.PI / 2)); });

    // ---- Tore mit Netz ----
    const netzT = tex(leinwand(128, 128, (g, w) => { g.clearRect(0, 0, w, w); g.strokeStyle = "rgba(255,255,255,.95)"; g.lineWidth = 3; for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, w); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }), [6, 3]);
    const netzM = merk(new THREE.MeshBasicMaterial({ map: netzT, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.2 }));
    const pfostenM = lambert("#ffffff"), TD = 1.3;
    const pfG = merk(new THREE.CylinderGeometry(0.08, 0.08, GH, 10)), latteG = merk(new THREE.CylinderGeometry(0.08, 0.08, GW + 0.16, 10));
    [-1, 1].forEach(s => {
      const gx = s * L;
      [-1, 1].forEach(q => mesh(pfG, pfostenM, gx, GH / 2, q * GW / 2));
      const latte = mesh(latteG, pfostenM, gx, GH, 0); latte.rotation.x = Math.PI / 2;
      const hinten = mesh(merk(new THREE.PlaneGeometry(GW, GH)), netzM, gx + s * TD, GH / 2, 0); hinten.rotation.y = Math.PI / 2;
      const dach = mesh(merk(new THREE.PlaneGeometry(TD, GW)), netzM, gx + s * TD / 2, GH, 0); dach.rotation.x = Math.PI / 2;
      [-1, 1].forEach(q => mesh(merk(new THREE.PlaneGeometry(TD, GH)), netzM, gx + s * TD / 2, GH / 2, q * GW / 2));
    });

    // ---- Tribünen mit jubelnden Fans ----
    const HAUT = ["#f6d3b8", "#eec39a", "#e0ab82", "#c98a62", "#f2c6a2", "#d69c72"];
    const SHIRT = ["#16b5b0", "#ffc531", "#ffffff", "#ff5d8f", "#3fd6d0", "#ffd166", "#7fc8ff", "#16b5b0", "#ffc531"];
    const fansT = tex(leinwand(512, 256, (g, w, h) => {
      const reihen = 7, rh = h / reihen;
      for (let r = 0; r < reihen; r++) {
        g.fillStyle = r % 2 ? "#e9fbf9" : "#bff0ec"; g.fillRect(0, r * rh, w, rh);
        g.fillStyle = r % 2 ? "#16b5b0" : "#ffc531"; g.fillRect(0, r * rh + rh * 0.8, w, rh * 0.2);
        for (let x = 6 + (r % 2) * 9; x < w; x += 18) {
          if (Math.random() < 0.08) continue;
          const y = r * rh + rh * 0.78, c = SHIRT[(x * 7 + r * 13) % SHIRT.length];
          g.fillStyle = c; rr(g, x - 6, y - 15, 12, 15, 4); g.fill();
          g.fillStyle = HAUT[(x + r * 3) % HAUT.length]; g.beginPath(); g.arc(x, y - 19, 4.6, 0, TAU); g.fill();
          if (Math.random() < 0.35) { g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 5, y - 13); g.lineTo(x - 9, y - 26); g.moveTo(x + 5, y - 13); g.lineTo(x + 9, y - 26); g.stroke(); }
          if (Math.random() < 0.12) { g.fillStyle = Math.random() < 0.5 ? "#ffc531" : "#16b5b0"; g.fillRect(x - 10, y - 34, 20, 7); }
        }
      }
    }), [6, 1]);
    const tribuenen = [];
    function tribuene(lang, tiefe, hoehe, x, z, ry) {
      const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry; scene.add(grp);
      const schraeg = Math.hypot(tiefe, hoehe), w = Math.atan2(hoehe, tiefe);
      const t = fansT.clone(); t.needsUpdate = true; merk(t); t.repeat.set(Math.max(1, Math.round(lang / 7)), 1);
      const fl = new THREE.Mesh(merk(new THREE.PlaneGeometry(lang, schraeg)), merk(new THREE.MeshLambertMaterial({ map: t })));
      fl.rotation.x = -Math.PI / 2 + w; fl.position.set(0, hoehe / 2 + 0.6, -tiefe / 2); grp.add(fl);
      const sockel = new THREE.Mesh(merk(new THREE.BoxGeometry(lang, 0.6, 0.4)), lambert("#ffffff")); sockel.position.set(0, 0.3, -0.2); grp.add(sockel);
      const rueck = new THREE.Mesh(merk(new THREE.BoxGeometry(lang, 1.0, 0.5)), lambert("#16b5b0")); rueck.position.set(0, hoehe + 1.0, -tiefe - 0.2); grp.add(rueck);
      const gold = new THREE.Mesh(merk(new THREE.BoxGeometry(lang, 0.22, 0.56)), lambert("#ffc531")); gold.position.set(0, hoehe + 1.55, -tiefe - 0.2); grp.add(gold);
      tribuenen.push({ grp, fl, y0: fl.position.y, ph: Math.random() * TAU });
      return grp;
    }
    tribuene(2 * L + 10, 9, 6.5, 0, -B - 2.2, 0);
    tribuene(2 * L + 10, 9, 6.5, 0, B + 2.2, Math.PI);
    tribuene(2 * B + 6, 7, 5.5, -L - 3.4, 0, Math.PI / 2);
    tribuene(2 * B + 6, 7, 5.5, L + 3.4, 0, -Math.PI / 2);
    // Flutlicht-Masten (türkis und gold)
    const mastG = merk(new THREE.CylinderGeometry(0.2, 0.3, 17, 10)), lampeG = merk(new THREE.BoxGeometry(3.4, 1.8, 0.4)), lichtG = merk(new THREE.PlaneGeometry(3.0, 1.45));
    const mastM = lambert("#ffffff"), rahmenM = lambert("#ffc531"), lichtM = basic("#fffbe0");
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const x = sx * (L + 9), z = sz * (B + 9.5);
      mesh(mastG, mastM, x, 8.5, z);
      const k = new THREE.Group(); k.position.set(x, 17.4, z); k.lookAt(0, 0, 0); scene.add(k);
      const r = new THREE.Mesh(lampeG, rahmenM); k.add(r);
      const l = new THREE.Mesh(lichtG, lichtM); l.position.z = 0.21; k.add(l);
    });
    // Wolken am Himmel
    const wolkeT = tex(leinwand(256, 128, (g) => { g.fillStyle = "#ffffff"; [[70, 80, 40], [120, 60, 52], [175, 78, 40], [120, 90, 44]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }); }));
    const wolkeM = merk(new THREE.SpriteMaterial({ map: wolkeT, transparent: true, depthWrite: false, fog: false }));
    const wolken = [];
    for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(wolkeM); const a = i / 7 * TAU; s.position.set(Math.cos(a) * 70, 22 + (i % 3) * 5, Math.sin(a) * 60); s.scale.set(26, 13, 1); scene.add(s); wolken.push(s); }

    // ---- Ball ----
    const ballT = tex(leinwand(256, 128, (g, w, h) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#1d2a4a";
      for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) { const cx = (k + (r % 2) * 0.5) * w / 6, cy = (r + 0.5) * h / 3; g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; g.lineTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12 * (r === 1 ? 1 : 0.8)); } g.closePath(); g.fill(); }
      g.fillStyle = "#ffc531"; g.fillRect(0, h / 2 - 2, w, 4);
    }));
    const ballM = mesh(merk(new THREE.SphereGeometry(BR, 18, 12)), merk(new THREE.MeshLambertMaterial({ map: ballT })), 0, BR, 0);
    const schattenT = tex(leinwand(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(6,59,58,.45)"); gr.addColorStop(1, "rgba(6,59,58,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); }));
    const schattenM = merk(new THREE.MeshBasicMaterial({ map: schattenT, transparent: true, depthWrite: false }));
    const schattenG = merk(new THREE.PlaneGeometry(1, 1));
    const schatten = (gr) => { const m = mesh(schattenG, schattenM, 0, 0.02, 0); m.rotation.x = -Math.PI / 2; m.scale.set(gr, gr, 1); m.renderOrder = 1; return m; };
    const ballSchatten = schatten(0.75);
    const Q = new THREE.Quaternion(), ACHSE = new THREE.Vector3();

    // ---- Spieler ----
    const geo = {
      bein: (() => { const g = merk(new THREE.CylinderGeometry(0.075, 0.065, 0.62, 8)); g.translate(0, -0.31, 0); return g; })(),
      schuh: (() => { const g = merk(new THREE.BoxGeometry(0.13, 0.09, 0.24)); g.translate(0, -0.63, 0.04); return g; })(),
      arm: (() => { const g = merk(new THREE.CylinderGeometry(0.055, 0.045, 0.46, 8)); g.translate(0, -0.23, 0); return g; })(),
      rumpf: merk(new THREE.CylinderGeometry(0.19, 0.16, 0.5, 12)),
      hose: merk(new THREE.CylinderGeometry(0.17, 0.19, 0.2, 12)),
      kopf: merk(new THREE.SphereGeometry(0.17, 14, 10)),
      haar: merk(new THREE.SphereGeometry(0.182, 14, 8, 0, TAU, 0, Math.PI * 0.52)),
      zopf: merk(new THREE.SphereGeometry(0.08, 8, 6)),
      auge: merk(new THREE.SphereGeometry(0.025, 6, 4)),
      ring: merk(new THREE.RingGeometry(0.55, 0.75, 32))
    };
    const augeM = lambert("#1d2a4a"), hautM = {};
    const haut = hex => hautM[hex] || (hautM[hex] = lambert(hex));
    const teamM = [0, 1].map(() => ({ trikot: lambert("#ffffff"), hose: lambert("#ffffff"), stutzen: lambert("#ffffff") }));
    const twM = { trikot: lambert("#ffd84a"), hose: lambert("#1d2a4a"), stutzen: lambert("#ffd84a") };
    const setzeTeam = (m, t) => { m.trikot.color.copy(lin(t.f)); m.hose.color.copy(lin(t.h)); m.stutzen.color.copy(lin(t.f2)); };
    setzeTeam(teamM[0], HEIM);
    function einfacheFigur(M, hautHex, haarHex, zopf) {
      const root = new THREE.Group(), k = new THREE.Group(); root.add(k);
      const mk = (g, m, x, y, z, p) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); (p || k).add(o); return o; };
      const beine = [-1, 1].map(s => { const b = new THREE.Group(); b.position.set(s * 0.09, 0.66, 0); k.add(b); mk(geo.bein, M.stutzen, 0, 0, 0, b); mk(geo.schuh, lambert("#ffffff"), 0, 0, 0, b); return b; });
      mk(geo.hose, M.hose, 0, 0.72, 0);
      mk(geo.rumpf, M.trikot, 0, 1.03, 0);
      const arme = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 0.24, 1.24, 0); a.rotation.z = s * 0.15; k.add(a); mk(geo.arm, M.trikot, 0, 0, 0, a); return a; });
      mk(geo.kopf, haut(hautHex), 0, 1.44, 0);
      const h = mk(geo.haar, lambert(haarHex), 0, 1.47, -0.01); h.rotation.x = -0.25;
      if (zopf) { mk(geo.zopf, lambert(haarHex), 0, 1.45, -0.2); mk(geo.zopf, lambert(haarHex), 0, 1.36, -0.24); }
      mk(geo.auge, augeM, -0.06, 1.46, 0.155); mk(geo.auge, augeM, 0.06, 1.46, 0.155);
      let ph = 0;
      return {
        root, hoehe: 1.62,
        update(dt, v, jubel, t) {
          ph += dt * (2.5 + v * 1.6);
          const sw = Math.min(1, v / 5) * 0.85;
          beine[0].rotation.x = Math.sin(ph) * sw; beine[1].rotation.x = -Math.sin(ph) * sw;
          arme[0].rotation.x = -Math.sin(ph) * sw * 0.8; arme[1].rotation.x = Math.sin(ph) * sw * 0.8;
          if (jubel) { arme[0].rotation.x = arme[1].rotation.x = Math.PI * 0.9 + Math.sin(t * 12) * 0.2; k.position.y = Math.abs(Math.sin(t * 7)) * 0.35; }
          else k.position.y = Math.abs(Math.sin(ph)) * 0.04 * Math.min(1, v / 3);
          k.rotation.x = Math.min(0.25, v * 0.03);
        },
        kick() { beine[1].rotation.x = -1.2; ph = Math.PI / 2; },
        dispose() { }
      };
    }
    function grosseFigur(f, m) {
      const root = new THREE.Group(), b = new THREE.Box3().setFromObject(f), h = b.max.y - b.min.y;
      if (h > 0) f.scale.setScalar(m / h);
      root.add(f);
      let zust = "";
      const spiele = n => { if (zust === n) return; zust = n; try { f.spiele && f.spiele(n); if (n === "rennen" && f.anim && f.anim.name !== "rennen") f.spiele("laufen"); } catch (e) { } };
      return {
        root, hoehe: m,
        update(dt, v, jubel, t) {
          spiele(jubel ? "jubeln" : v > 1.2 ? "rennen" : "stehen");
          try { f.update && f.update(dt * (v > 1.2 ? Math.min(1.6, 0.6 + v * 0.16) : 1)); } catch (e) { }
          f.position.y = jubel ? Math.abs(Math.sin(t * 7)) * 0.3 : 0;
        },
        kick() { }, dispose() { try { f.dispose && f.dispose(); } catch (e) { } }
      };
    }
    const MOD = window.LC_MODELLE, FAM = window.LC_FAMILIE;
    const figuren = [];
    function figurFuer(art, i) {
      let f = null;
      try {
        if (art === "leon" && MOD && MOD.leon) f = grosseFigur(MOD.leon({ srgb: true, detail: "normal" }), 1.5);
        if (art === "hueseyin" && FAM && FAM.hueseyin) f = grosseFigur(FAM.hueseyin({ srgb: true }), 1.8);
      } catch (e) { f = null; }
      if (f) return f;
      if (art === "leon") return einfacheFigur(teamM[0], "#e0ab82", "#1a1726");
      if (art === "hueseyin") return einfacheFigur(twM, "#c48c62", "#0b0a0e");
      if (art === "tom") return einfacheFigur(teamM[0], "#f2c6a2", "#e8b85a");
      if (art === "lina") return einfacheFigur(teamM[0], "#c98a62", "#2b2233", true);
      if (art === "tw1") return einfacheFigur(gegnerTwM, "#eec39a", "#4a2f24");
      const H = [["#f6d3b8", "#c8582b"], ["#a86b4a", "#1a1726"], ["#eec39a", "#2b2233"]][i % 3];
      return einfacheFigur(teamM[1], H[0], H[1], i === 2);
    }
    const gegnerTwM = { trikot: lambert("#ff6fb5"), hose: lambert("#ffffff"), stutzen: lambert("#ff6fb5") };
    ["hueseyin", "leon", "tom", "lina", "tw1", "g1", "g2", "g3"].forEach((art, i) => {
      const f = figurFuer(art, i); scene.add(f.root);
      f.schatten = schatten(0.95); figuren.push(f);
    });
    // Namensschilder über Leon und Hüseyin
    function schild(txt, farbe) {
      const t = tex(leinwand(256, 64, (g, w, h) => { g.font = "700 40px Fredoka, Nunito, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 10; g.strokeStyle = "#ffffff"; g.strokeText(txt, w / 2, h / 2 + 2); g.fillStyle = farbe; g.fillText(txt, w / 2, h / 2 + 2); }));
      const s = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }))); s.scale.set(1.9, 0.48, 1); s.renderOrder = 5; scene.add(s); return s;
    }
    const schildLeon = schild("Leon", "#0b9f99"), schildHue = schild("Hüseyin", "#e0a325");
    // goldener Ring unter dem gesteuerten Spieler
    const ring = mesh(geo.ring, merk(new THREE.MeshBasicMaterial({ color: lin("#ffc531"), transparent: true, opacity: 0.95, depthWrite: false })), 0, 0.04, 0);
    ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2;
    const pfeil = new THREE.Mesh(merk(new THREE.ConeGeometry(0.2, 0.36, 4)), basic("#ffc531")); pfeil.rotation.x = Math.PI; scene.add(pfeil);

    // ---- Konfetti (ein Draw Call) ----
    const KN = 360, kPos = new Float32Array(KN * 3), kCol = new Float32Array(KN * 3), kVel = new Float32Array(KN * 3);
    const BUNT = ["#ff5d8f", "#ffc531", "#16b5b0", "#7be08a", "#ffffff", "#b69cff", "#3fd6d0"].map(lin);
    for (let i = 0; i < KN; i++) { const c = BUNT[i % BUNT.length]; kCol[i * 3] = c.r; kCol[i * 3 + 1] = c.g; kCol[i * 3 + 2] = c.b; kPos[i * 3 + 1] = -50; }
    const kGeo = merk(new THREE.BufferGeometry()); kGeo.setAttribute("position", new THREE.BufferAttribute(kPos, 3)); kGeo.setAttribute("color", new THREE.BufferAttribute(kCol, 3));
    const konf = new THREE.Points(kGeo, merk(new THREE.PointsMaterial({ size: 0.22, vertexColors: true, sizeAttenuation: true }))); konf.frustumCulled = false; scene.add(konf);
    let konfT = 0;
    function konfetti(cx, cz, breite) {
      for (let i = 0; i < KN; i++) { kPos[i * 3] = cx + rnd(-breite, breite); kPos[i * 3 + 1] = rnd(6, 14); kPos[i * 3 + 2] = cz + rnd(-breite * 0.7, breite * 0.7); kVel[i * 3] = rnd(-1.2, 1.2); kVel[i * 3 + 1] = rnd(-3.5, -1.5); kVel[i * 3 + 2] = rnd(-1.2, 1.2); }
      konfT = 4.5; kGeo.attributes.position.needsUpdate = true;
    }

    // ---- Pokal (wird erst bei Bedarf gebaut) ----
    let pokalGrp = null;
    function pokalBauen() {
      if (pokalGrp) return pokalGrp;
      const g = new THREE.Group();
      const goldM = merk(new THREE.MeshPhongMaterial({ color: lin("#ffc531"), specular: lin("#fff6c8"), shininess: 90, emissive: lin("#ffb300"), emissiveIntensity: 0.18 }));
      const prof = [[0, 0], [0.55, 0], [0.55, 0.12], [0.3, 0.2], [0.13, 0.32], [0.11, 0.8], [0.22, 0.92], [0.55, 1.15], [0.7, 1.55], [0.74, 1.95], [0.66, 1.97], [0.6, 1.6], [0, 1.45]].map(([x, y]) => new THREE.Vector2(x, y));
      const becher = new THREE.Mesh(merk(new THREE.LatheGeometry(prof, 28)), goldM); g.add(becher);
      [-1, 1].forEach(s => { const h = new THREE.Mesh(merk(new THREE.TorusGeometry(0.32, 0.06, 8, 16, Math.PI * 1.1)), goldM); h.position.set(s * 0.72, 1.55, 0); h.rotation.z = s > 0 ? -Math.PI * 0.55 : Math.PI * 0.45 + Math.PI; g.add(h); });
      const sockel = new THREE.Mesh(merk(new THREE.CylinderGeometry(0.62, 0.7, 0.35, 24)), lambert("#16b5b0")); sockel.position.y = -0.17; g.add(sockel);
      const stern = new THREE.Mesh(merk(new THREE.OctahedronGeometry(0.16)), goldM); stern.position.y = 2.25; g.add(stern);
      // Podest
      const podest = new THREE.Mesh(merk(new THREE.CylinderGeometry(2.6, 2.8, 0.5, 32)), lambert("#ffffff")); podest.position.y = -0.6; g.add(podest);
      const podRing = new THREE.Mesh(merk(new THREE.TorusGeometry(2.65, 0.1, 6, 40)), lambert("#ffc531")); podRing.rotation.x = Math.PI / 2; podRing.position.y = -0.35; g.add(podRing);
      g.position.set(0, 0.85, 0); g.visible = false; scene.add(g); pokalGrp = g;
      return g;
    }

    // ---- Kamera ----
    let W = 1, H = 1, kamArt = "orbit", kamT = 0;
    const kamPos = new THREE.Vector3(0, 20, 26), kamZiel = new THREE.Vector3(), kamSollPos = new THREE.Vector3(), kamSollZiel = new THREE.Vector3();
    const folge = { x: 0, z: 0 };
    let elferKam = null;
    function groesseSetzen() {
      W = ov.clientWidth || innerWidth; H = ov.clientHeight || innerHeight;
      let dpr = Math.min(einfach ? 1.25 : 2, window.devicePixelRatio || 1); if (W * H * dpr * dpr > 2.2e6) dpr = Math.max(1, Math.sqrt(2.2e6 / (W * H)));
      renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
      camera.aspect = W / H; camera.fov = W / H < 1 ? 58 : 44; camera.updateProjectionMatrix();
    }
    groesseSetzen();
    function kameraSoll(dt, t, sp) {
      const quer = W >= H;
      if (kamArt === "orbit" || kamArt === "jubel") {
        const a = t * 0.08 + 0.6, r = quer ? 30 : 40;
        kamSollPos.set(Math.cos(a) * r, quer ? 15 : 22, Math.sin(a) * r * 0.8); kamSollZiel.set(0, 0, 0);
        if (kamArt === "jubel" && sp) { const l = sp.spieler[1]; kamSollPos.set(l.x + (quer ? 0 : -6), 6, l.z + (quer ? 9 : 0)); kamSollZiel.set(l.x, 1, l.z); }
      } else if (kamArt === "pokal") {
        const a = t * 0.25;
        kamSollPos.set(Math.sin(a) * (quer ? 9 : 12), quer ? 4.2 : 5.5, Math.cos(a) * (quer ? 9 : 12)); kamSollZiel.set(0, quer ? 1.9 : 1.4, 0);
      } else if (kamArt === "elfer" && elferKam) {
        kamSollPos.copy(elferKam.pos); kamSollZiel.copy(elferKam.ziel);
      } else if (sp) {
        const b = sp.ball, c = sp.ctrl || b;
        const fx = lerp(b.x, c.x, 0.25), fz = lerp(b.z, c.z, 0.25);
        folge.x += (fx - folge.x) * Math.min(1, dt * 3); folge.z += (fz - folge.z) * Math.min(1, dt * 3);
        if (quer) {
          const tx = clamp(folge.x, -L + 5.5, L - 5.5), tz = clamp(folge.z, -B + 3, B - 3.5);
          kamSollPos.set(tx, 10.2, tz + 8.6); kamSollZiel.set(tx, 0, tz - 0.4);
        } else {
          const tx = clamp(folge.x, -L + 6, L - 6), tz = clamp(folge.z * 0.5, -3, 3);
          kamSollPos.set(tx - 11.5, 16, tz); kamSollZiel.set(tx + 1.2, 0, tz);
        }
      }
    }
    const api3d = {
      groesse: groesseSetzen,
      kamera(art) { kamArt = art; kamT = 0; if (art === "spiel" && spiel) { folge.x = spiel.ball.x; folge.z = spiel.ball.z; kameraSoll(1, zeitT, spiel); kamPos.copy(kamSollPos); kamZiel.copy(kamSollZiel); } },
      gegner(t) { setzeTeam(teamM[1], t); const tw = t.f === "#ff9ec4" || t.f === "#ff6fb5" ? "#ffd84a" : "#ff6fb5"; gegnerTwM.trikot.color.copy(lin(tw)); gegnerTwM.stutzen.color.copy(lin(tw)); },
      kick(p) { const i = spiel ? spiel.spieler.indexOf(p) : -1; if (i >= 0 && figuren[i]) figuren[i].kick(); },
      jubel(gut) { if (gut) { jubelT = 3.2; const b = spiel ? spiel.ball : { x: 0, z: 0 }; konfetti(kamArt === "pokal" ? 0 : clamp(b.x, -L, L) * 0.7, 0, kamArt === "pokal" ? 8 : 10); } },
      pokal(an) { const g = pokalBauen(); g.visible = !!an; if (an) { konfetti(0, 0, 8); pokalAufstellung(); } },
      // Elfmeter: Kamera hinter den Schützen, Spieler aufstellen
      elfer(wer, sp) {
        const s = wer === 0 ? 1 : -1, gx = s * L;
        const quer = W >= H;
        elferKam = { pos: new THREE.Vector3(gx - s * (quer ? 11 : 13), quer ? 3.0 : 3.6, 0), ziel: new THREE.Vector3(gx, 1.0, 0) };
        kamArt = "elfer"; kamPos.copy(elferKam.pos); kamZiel.copy(elferKam.ziel);
        sp.spieler.forEach((p, i) => { p.x = (i % 4 - 1.5) * 1.1 + (p.team ? 1 : -1) * 0.4; p.z = (p.team ? 1 : -1) * 1.2 + 6; p.vx = p.vz = 0; p.a = 0; p.jubel = 0; p.tauch = 0; p.rennt = 0; });
        const schuetze = wer === 0 ? sp.spieler[1] : sp.spieler[5 + ((elfer ? elfer.tore[1].length : 0) % 3)];
        const tw = torwart(sp, 1 - wer);
        schuetze.x = gx - s * 6.4; schuetze.z = -0.5 * s; schuetze.a = Math.atan2(s, 0.08 * s);
        tw.x = gx - s * 0.3; tw.z = 0; tw.a = Math.atan2(-s, 0);
        const b = sp.ball; b.owner = null; b.x = gx - s * 5; b.z = 0; b.y = 0; b.vx = b.vz = b.vy = 0;
        elferAnim = { wer, s, gx, schuetze, tw, start: { x: schuetze.x, z: schuetze.z }, t: 0, flug: null };
        groesseSetzen(); camera.updateMatrixWorld(); camera.position.copy(kamPos); camera.lookAt(kamZiel); camera.updateMatrixWorld();
      },
      elferSchuss(wer, wahl, twZ, treffer) {
        const A = elferAnim; if (!A) return;
        const b = spiel.ball;
        A.flug = { t: 0, x0: b.x, z0: b.z, x1: A.gx + A.s * (treffer || wahl.daneben ? 0.9 : -0.1), z1: wahl.z, y1: wahl.y, twZ, treffer, daneben: wahl.daneben };
        A.tw.tauch = Math.abs(twZ) > 0.6 ? Math.sign(twZ - A.tw.z) * 0.001 : 0;
        const fi = spiel.spieler.indexOf(A.schuetze); if (figuren[fi]) figuren[fi].kick();
      },
      versatz(an) { versatzAn = an; },
      proj(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H }; },
      update(dt, t, sp, zst) {
        kamT += dt;
        if (sp && elferAnim && kamArt === "elfer") elferAnimieren(dt, sp);
        // Figuren
        if (sp) {
          const ctrl = zst === "spiel" && !elfer ? sp.ctrl : null;
          sp.spieler.forEach((p, i) => {
            const f = figuren[i]; if (!f) return;
            f.root.visible = true;
            f.root.position.set(p.x, 0, p.z); f.root.rotation.set(0, p.a, 0);
            if (p.tauch) { const s = Math.sign(p.tauch) * Math.sign(Math.sin(p.a) || 1), k = Math.abs(p.tauch); f.root.rotation.z = s * k * 1.15; f.root.position.y = Math.sin(k * Math.PI) * 0.35; }
            f.update(dt, p.rennt || 0, p.jubel > 0 || (jubelT > 0 && p.team === 0 && zst !== "spiel"), t);
            f.schatten.position.set(p.x, 0.02, p.z);
          });
          const l = sp.spieler[1], h = sp.spieler[0];
          schildLeon.position.set(l.x, figuren[1].hoehe + 0.5, l.z); schildHue.position.set(h.x, figuren[0].hoehe + 0.45, h.z);
          schildLeon.visible = schildHue.visible = kamArt === "spiel" || kamArt === "jubel";
          if (ctrl) { ring.visible = pfeil.visible = true; ring.position.set(ctrl.x, 0.04, ctrl.z); const k = 1 + Math.sin(t * 6) * 0.08; ring.scale.set(k, k, k); pfeil.position.set(ctrl.x, (ctrl === l ? figuren[1].hoehe + 0.95 : 2.1) + Math.sin(t * 5) * 0.1, ctrl.z); pfeil.rotation.y = t * 2; }
          else ring.visible = pfeil.visible = false;
          // Ball
          const b = sp.ball;
          ballM.position.set(b.x, b.y + BR, b.z);
          const v = Math.hypot(b.vx, b.vz);
          if (v > 0.05) { ACHSE.set(b.vz / v, 0, -b.vx / v); Q.setFromAxisAngle(ACHSE, v * dt / BR); ballM.quaternion.premultiply(Q); }
          ballSchatten.position.set(b.x, 0.02, b.z); const bs = 0.75 / (1 + b.y * 0.35); ballSchatten.scale.set(bs, bs, 1);
          ballM.visible = ballSchatten.visible = kamArt !== "pokal";
        } else {
          figuren.forEach((f, i) => { const p = vorschau[i]; f.root.position.set(p[0], 0, p[1]); f.root.rotation.set(0, p[2], 0); f.update(dt, 0, false, t); f.schatten.position.set(p[0], 0.02, p[1]); });
          ring.visible = pfeil.visible = false; schildLeon.visible = schildHue.visible = false;
          ballM.position.set(0, BR, 0); ballSchatten.position.set(0, 0.02, 0);
        }
        // Fans jubeln (springen)
        jubelT = Math.max(0, jubelT - dt);
        tribuenen.forEach(tr => { tr.fl.position.y = tr.y0 + (jubelT > 0 ? Math.abs(Math.sin(t * 9 + tr.ph)) * 0.35 : Math.abs(Math.sin(t * 2 + tr.ph)) * 0.04); });
        // Konfetti
        if (konfT > 0) {
          konfT -= dt;
          for (let i = 0; i < KN; i++) { kPos[i * 3] += (kVel[i * 3] + Math.sin(t * 3 + i) * 0.8) * dt; kPos[i * 3 + 1] += kVel[i * 3 + 1] * dt; kPos[i * 3 + 2] += kVel[i * 3 + 2] * dt; if (konfT <= 0) kPos[i * 3 + 1] = -50; }
          kGeo.attributes.position.needsUpdate = true;
        }
        if (pokalGrp && pokalGrp.visible) { pokalGrp.children[0].rotation.y = t * 0.8; pokalGrp.position.y = 0.85 + Math.sin(t * 2) * 0.05; }
        wolken.forEach((w, i) => { w.position.x += Math.sin(i) * dt * 0.3; });
        // Kamera
        kameraSoll(dt, t, sp);
        const k = kamArt === "elfer" ? 1 : Math.min(1, dt * (kamArt === "spiel" ? 4 : 1.6));
        kamPos.lerp(kamSollPos, k); kamZiel.lerp(kamSollZiel, k);
        camera.position.copy(kamPos); camera.lookAt(kamZiel);
        const quer = W >= H, zx = versatzAn && quer ? W * 0.25 : 0, zy = versatzAn && !quer ? H * 0.24 : 0;
        vers.x += (zx - vers.x) * Math.min(1, dt * 4); vers.y += (zy - vers.y) * Math.min(1, dt * 4);
        if (Math.abs(vers.x) > 0.5 || Math.abs(vers.y) > 0.5) camera.setViewOffset(W, H, vers.x, vers.y, W, H); else camera.clearViewOffset();
        renderer.render(scene, camera);
      },
      zahlen: () => { try { const i = renderer.info.render; return { calls: i.calls, dreiecke: i.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }; } catch (e) { return null; } },
      abbauen() {
        figuren.forEach(f => { try { f.dispose(); } catch (e) { } });
        scene.traverse(o => { if (o.isMesh || o.isPoints) { if (o.geometry) o.geometry.dispose(); } });
        weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) { } });
        Object.values(hautM).forEach(m => { try { m.dispose(); } catch (e) { } });
        try { renderer.renderLists && renderer.renderLists.dispose(); } catch (e) { }
        try { renderer.dispose(); } catch (e) { }
        try { renderer.forceContextLoss(); } catch (e) { }
        if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
    let jubelT = 0, elferAnim = null, versatzAn = false;
    const vers = { x: 0, y: 0 };
    // Aufstellung im Turnierbaum: beide Teams in einer Reihe am Mittelkreis
    const vorschau = [[-L + 0.8, 0, Math.PI / 2], [-2, 0, Math.PI / 2], [-3, 3, Math.PI / 2], [-3, -3, Math.PI / 2], [L - 0.8, 0, -Math.PI / 2], [2, 0, -Math.PI / 2], [3, -3, -Math.PI / 2], [3, 3, -Math.PI / 2]];
    function pokalAufstellung() {
      if (!spiel) return;
      spiel.spieler.forEach((p, i) => {
        if (p.team === 0) { const a = [-0.5, 0, 0.5, 1.0][i] * 1.3 + Math.PI; p.x = Math.sin(a) * 3.4; p.z = Math.cos(a) * 3.4; p.a = Math.atan2(-p.x, -p.z); p.jubel = 0.01; }
        else { p.x = -6 + (i - 4) * 1.4; p.z = -6; p.a = 0; p.jubel = 0; }
        p.vx = p.vz = 0; p.rennt = 0; p.tauch = 0;
      });
    }
    function elferAnimieren(dt, sp) {
      const A = elferAnim, e = elfer; if (!e) return;
      const b = sp.ball;
      if (e.phase === "anlauf") {
        const k = clamp(e.t / 0.75, 0, 1);
        A.schuetze.x = lerp(A.start.x, b.x - A.s * 0.45, k); A.schuetze.z = lerp(A.start.z, b.z - 0.2 * A.s, k); A.schuetze.rennt = 5;
      } else A.schuetze.rennt = 0;
      if (A.flug) {
        const F = A.flug; F.t += dt; const k = clamp(F.t / 0.5, 0, 1);
        if (k < 1 || F.treffer || F.daneben) {
          const kk = Math.min(1, k);
          b.x = lerp(F.x0, F.treffer || F.daneben ? A.gx + A.s * 0.9 : A.gx - A.s * 0.1, kk); b.z = lerp(F.z0, F.z1, kk); b.y = F.y1 * kk + Math.sin(kk * Math.PI) * 0.4;
          b.vx = A.s * 22 * (1 - kk); b.vz = 0;
          if (F.t > 0.5 && (F.treffer || F.daneben)) { b.y = Math.max(0, b.y - dt * 2); }
        } else {
          // gehalten: Ball prallt zurück
          b.x -= A.s * dt * 6; b.y = Math.max(0, b.y - dt * 3); b.vx = -A.s * 6;
        }
        // Torwart hechtet
        const tk = clamp(F.t / 0.35, 0, 1);
        A.tw.z = lerp(0, clamp(F.twZ, -GW / 2 + 0.3, GW / 2 - 0.3), tk * tk * (3 - 2 * tk));
        if (A.tw.tauch) A.tw.tauch = Math.sign(A.tw.tauch) * Math.min(1, tk);
        if (!F.treffer && !F.daneben && F.t > 0.5) { /* Torwart hält */ }
      } else { A.tw.z = Math.sin(zeitT * 3) * 0.25; A.tw.rennt = 0.8; }
      if (e.phase === "wahl") { A.flug = null; A.tw.tauch = 0; }
    }
    return api3d;
  }

  // ======================================================================
  // Ohne WebGL: 2D von oben (und Elfmeter von vorn)
  // ======================================================================
  function baueWelt2d() {
    const cv = document.createElement("canvas"); ov.insertBefore(cv, ov.firstChild);
    const c = cv.getContext("2d"); if (!c) return null;
    let W = 1, H = 1, DPR = 1, art = "orbit", elferW = 0;
    function groesse() { W = ov.clientWidth || innerWidth; H = ov.clientHeight || innerHeight; DPR = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); }
    groesse();
    let jubelT = 0;
    const FARBE = t => t === 0 ? HEIM : TEAM[spiel ? spiel.gegner : "pinguine"];
    function abb() {   // Welt → Bildschirm (von oben)
      const quer = W >= H, m = 1.4;
      const sk = quer ? Math.min(W / (2 * L + 2 * m), (H - 60) / (2 * B + 2 * m)) : Math.min(W / (2 * B + 2 * m), (H - 60) / (2 * L + 2 * m));
      const cx = W / 2, cy = 30 + (H - 30) / 2;
      return quer ? (x, z) => [cx + x * sk, cy + z * sk, sk] : (x, z) => [cx + z * sk, cy - x * sk, sk];
    }
    function elferAbb() {   // Tor von vorn: Breite GW, Höhe GH
      const sk = Math.min(W / (GW + 3), H / (GH + 4)), cx = W / 2, by = H * 0.62;
      return (z, y) => [cx + z * sk * (elferW === 0 ? 1 : -1), by - y * sk, sk];
    }
    return {
      groesse, kamera(a) { art = a; }, gegner() { }, kick() { }, pokal() { },
      jubel(g) { if (g) jubelT = 2.5; },
      elfer(wer, sp) { art = "elfer"; elferW = wer; const b = sp.ball; b.owner = null; b.x = 0; b.z = 0; b.y = 0; this.flug = null; },
      elferSchuss(wer, wahl, twZ, treffer) { this.flug = { t: 0, z: wahl.z, y: wahl.y, twZ, treffer, daneben: wahl.daneben }; },
      proj(x, y, z) { const f = elferAbb(); const [px, py] = f(z, y); return { x: px, y: py }; },
      update(dt, t, sp) {
        jubelT = Math.max(0, jubelT - dt);
        c.setTransform(DPR, 0, 0, DPR, 0, 0);
        const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#9fe3ff"); gr.addColorStop(1, "#c9f1ff"); c.fillStyle = gr; c.fillRect(0, 0, W, H);
        if (art === "elfer" && sp) {
          const f = elferAbb(), [x0, y0, sk] = f(-GW / 2, GH), [x1, y1] = f(GW / 2, 0);
          c.fillStyle = "#5fd36b"; c.fillRect(0, y1, W, H - y1);
          c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = 1; for (let x = Math.min(x0, x1); x < Math.max(x0, x1); x += 10) { c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); } for (let y = y0; y < y1; y += 10) { c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); }
          c.strokeStyle = "#ffffff"; c.lineWidth = 8; c.strokeRect(Math.min(x0, x1), y0, Math.abs(x1 - x0), y1 - y0);
          const F = this.flug, e = elfer; let bz = 0, by = 0, bs = 1.8, twz = Math.sin(t * 3) * 0.2, twTilt = 0;
          if (F && e) { F.t += dt; const k = clamp(F.t / 0.5, 0, 1); bz = F.z * k; by = F.y * k; bs = 1.8 - k * 1.1; const tk = clamp(F.t / 0.35, 0, 1); twz = F.twZ * tk; twTilt = Math.sign(F.twZ) * tk; }
          const tf = FARBE(elferW === 0 ? 1 : 0), [tx, ty] = f(twz, 0);
          c.save(); c.translate(tx, ty); c.rotate(twTilt * 1.1 * (elferW === 0 ? 1 : -1)); c.fillStyle = elferW === 0 ? "#ff6fb5" : "#ffd84a"; c.fillRect(-sk * 0.25, -sk * 1.3, sk * 0.5, sk * 0.9); c.fillStyle = "#f2c6a2"; c.beginPath(); c.arc(0, -sk * 1.5, sk * 0.2, 0, TAU); c.fill(); c.restore();
          void tf;
          const [bx, byy] = f(bz, by); c.fillStyle = "#ffffff"; c.strokeStyle = "#1d2a4a"; c.lineWidth = 3; c.beginPath(); c.arc(bx, F ? byy : H * 0.88, sk * 0.16 * bs, 0, TAU); c.fill(); c.stroke();
          return;
        }
        const f = abb(), [ax, ay, sk] = f(-L, -B), [bx2, by2] = f(L, B);
        c.fillStyle = "#4fc65f"; c.fillRect(Math.min(ax, bx2), Math.min(ay, by2), Math.abs(bx2 - ax), Math.abs(by2 - ay));
        c.strokeStyle = "#ffffff"; c.lineWidth = 3; c.strokeRect(Math.min(ax, bx2), Math.min(ay, by2), Math.abs(bx2 - ax), Math.abs(by2 - ay));
        const [m1x, m1y] = f(0, -B), [m2x, m2y] = f(0, B), [mx, my] = f(0, 0); c.beginPath(); c.moveTo(m1x, m1y); c.lineTo(m2x, m2y); c.stroke(); c.beginPath(); c.arc(mx, my, 3 * sk, 0, TAU); c.stroke();
        [-1, 1].forEach(s => { const [g1x, g1y] = f(s * L, -GW / 2), [g2x, g2y] = f(s * (L + 1), GW / 2); c.fillStyle = "rgba(255,255,255,.75)"; c.fillRect(Math.min(g1x, g2x), Math.min(g1y, g2y), Math.abs(g2x - g1x), Math.abs(g2y - g1y)); });
        if (!sp) return;
        sp.spieler.forEach(p => {
          const [px, py] = f(p.x, p.z), t0 = FARBE(p.team);
          if (p === sp.ctrl && zustand === "spiel") { c.strokeStyle = "#ffc531"; c.lineWidth = 4; c.beginPath(); c.arc(px, py, sk * 0.75, 0, TAU); c.stroke(); }
          c.fillStyle = p.rolle === "tw" ? (p.team === 0 ? "#ffd84a" : "#ff6fb5") : t0.f; c.strokeStyle = "#ffffff"; c.lineWidth = 2;
          const hop = (p.jubel > 0 || jubelT > 0 && p.team === 0) ? Math.abs(Math.sin(t * 8)) * sk * 0.3 : 0;
          c.beginPath(); c.arc(px, py - hop, sk * 0.45, 0, TAU); c.fill(); c.stroke();
          if (p.name === "Leon" || p.name === "Hüseyin") { c.font = `700 ${Math.round(sk * 0.55)}px Fredoka, system-ui`; c.textAlign = "center"; c.fillStyle = "#063b3a"; c.fillText(p.name, px, py - sk * 0.8 - hop); }
        });
        const b = sp.ball, [qx, qy] = f(b.x, b.z);
        c.fillStyle = "rgba(6,59,58,.25)"; c.beginPath(); c.arc(qx, qy, sk * 0.22, 0, TAU); c.fill();
        c.fillStyle = "#ffffff"; c.strokeStyle = "#1d2a4a"; c.lineWidth = 2; c.beginPath(); c.arc(qx, qy - b.y * sk * 0.5, sk * (0.26 + b.y * 0.05), 0, TAU); c.fill(); c.stroke();
      },
      zahlen: () => null, zweiD: true,
      abbauen() { if (cv.parentNode) cv.parentNode.removeChild(cv); }
    };
  }

  // ---------- Öffnen / Schließen ----------
  function start(id) {
    if ((id && id !== STADION) || zustand !== "aus") return false;
    if ((window.LC_MINISPIELE && window.LC_MINISPIELE.aktiv()) || (window.LC_RESTAURANT && window.LC_RESTAURANT.aktiv())) return false;
    if (!api || !api.S) return false;
    if (!ov) baueDom();
    zustand = "baum"; zeitT = 0; spiel = null; elfer = null; letztes = null;
    for (const k in tasten) tasten[k] = false; ein.tx = ein.ty = 0; ein.schuss = false;
    ov.hidden = false; document.documentElement.classList.add("fb-offen");
    laufKnopf(false);
    try { welt = baueWelt(); } catch (e) { welt = null; try { console.warn("Fußball 3D", e); } catch (x) { } }
    if (!welt) { try { welt = baueWelt2d(); } catch (e) { welt = null; } }
    addEventListener("resize", onResize); addEventListener("keydown", onKey); addEventListener("keyup", onKey); document.addEventListener("visibilitychange", onSicht);
    sfx("oeffnen");
    uebersicht();
    schleife();
    return true;
  }
  function schliessen() {
    if (!ov || zustand === "aus") return;
    const feiern = letztes && letztes.pokal;
    zustand = "aus"; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    removeEventListener("resize", onResize); removeEventListener("keydown", onKey); removeEventListener("keyup", onKey); document.removeEventListener("visibilitychange", onSicht);
    clearTimeout(blaseTimer); clearTimeout(grossTimer);
    if (welt) { try { welt.abbauen(); } catch (e) { } welt = null; }
    spiel = null; elfer = null; modus("aus");
    ov.hidden = true; karteZu(); blaseWeg(); el.gross.classList.remove("an"); el.zonen.innerHTML = "";
    document.documentElement.classList.remove("fb-offen");
    sfx("schliessen");
    if (api) { try { if (api.hud) api.hud(); if (api.dirty) api.dirty(); if (feiern && api.konfetti) setTimeout(() => api.konfetti(), 200); } catch (e) { } }
  }

  // ---------- Zweiter Knopf im Lauf-Modus (wenn der große Aktionsknopf etwas anderes zeigt, z. B. „Einsammeln“) ----------
  let laufEl = null, laufTimer = 0;
  function laufKnopf(an) {
    if (!an) { if (laufEl) laufEl.hidden = true; return; }
    if (!laufEl) {
      stilEinbauen();
      laufEl = document.createElement("button"); laufEl.id = "fb-lauf"; laufEl.type = "button"; laufEl.innerHTML = "<span>⚽</span><b>Turnier spielen</b>";
      laufEl.addEventListener("pointerdown", e => e.stopPropagation());
      laufEl.addEventListener("click", e => { e.stopPropagation(); sfx("tap"); start(STADION); });
      document.body.appendChild(laufEl);
    }
    if (laufEl.hidden) { laufEl.hidden = false; laufEl.style.animation = "none"; void laufEl.offsetWidth; laufEl.style.animation = ""; }
  }
  function stadionNah() {
    const R = window.LC_RENDER, fr = R && R.frei;
    if (!api || !api.S || !fr || !fr.bereit || !fr.aktiv || fr.steuerungFremd || fr.fahrt || !document.documentElement.classList.contains("lauf")) return false;
    if (api.offen && !api.offen()) return false;
    const p = fr.pos(); if (!p || p.h > 0.08) return false;
    const F = api.felder ? api.felder() : {}, fi = Math.floor(p.x), fj = Math.floor(p.y);
    for (let i = fi - 1; i <= fi + 1; i++) for (let j = fj - 1; j <= fj + 1; j++) {
      const g = F[i + "," + j]; if (!g || g.id !== STADION || (g.bauEnde && g.bauEnde > Date.now())) continue;
      const cx = clamp(p.x, i, i + 1), cz = clamp(p.y, j, j + 1);
      if (Math.hypot(p.x - cx, p.y - cz) < 0.45) return true;
    }
    return false;
  }
  function laufPruefen() {
    if (zustand !== "aus") return;
    let nah = false;
    try { nah = stadionNah(); } catch (e) { nah = false; }
    if (nah) { const a = document.getElementById("aktion"); if (a && !a.hidden && /Turnier/.test(a.textContent || "")) nah = false; }
    laufKnopf(nah);
    if (nah && laufEl) {
      const a = document.getElementById("aktion"), r = a && !a.hidden ? a.getBoundingClientRect() : null;
      if (r && r.width) { laufEl.style.bottom = Math.round(innerHeight - r.top + 10) + "px"; laufEl.style.right = Math.max(8, Math.round(innerWidth - r.right)) + "px"; }
      else { laufEl.style.bottom = ""; laufEl.style.right = ""; }
    }
  }

  window.LC_FUSSBALL = {
    init(a) { api = a; if (!laufTimer) laufTimer = setInterval(laufPruefen, 250); },
    start, schliessen,
    hat: id => id === STADION,
    aktiv: () => zustand !== "aus",
    teams: () => TEAMS.map(t => ({ id: t.id, name: t.name, icon: t.icon })),
    get ergebnis() { return letztes; },
    knopfHtml(id) {
      if (id !== STADION) return "";
      const F = stand(), n = F ? F.pokale : 0;
      return `<button class="knopf gold fb-rein" id="fb-rein" type="button">⚽ Turnier spielen${n ? ` <small>🏆 ${n}</small>` : ""}</button>`;
    },
    binde(id) { const b = document.getElementById("fb-rein"); if (!b || id !== STADION) return; b.onclick = () => { try { api && api.zu && api.zu(); } catch (e) { } start(STADION); }; },
    sticker(getS) {
      return [{ id: "pokalsieger", icon: "🏆", name: "Pokalsieger", tipp: "Gewinne das Fußball-Turnier im Stadion", ok: () => { const S = getS(); return !!(S && S.fussball && S.fussball.pokale >= 1); } }];
    },
    // nur für Tests
    _debug: () => ({
      zustand, dreiD: !!(welt && !welt.zweiD), welt: !!welt, zahlen: welt && welt.zahlen ? welt.zahlen() : null,
      spiel: spiel ? { phase: spiel.phase, tore: spiel.tore.slice(), rest: spiel.rest, runde: spiel.runde, gegner: spiel.gegner, ctrl: spiel.ctrl && spiel.ctrl.name, ctrlI: spiel.spieler.indexOf(spiel.ctrl),
        ball: { x: spiel.ball.x, z: spiel.ball.z, y: spiel.ball.y, owner: spiel.ball.owner ? spiel.spieler.indexOf(spiel.ball.owner) : -1 },
        stat: spiel.stat, spieler: spiel.spieler.map(p => ({ n: p.name, t: p.team, x: +p.x.toFixed(2), z: +p.z.toFixed(2) })) } : null,
      elfer: elfer ? { phase: elfer.phase, wer: elfer.wer, tore: elfer.tore.map(a => a.slice()) } : null
    }),
    _tempo(v) { testFaktor = v || 1; },
    _tor(team) { if (spiel && spiel.phase === "lauf") tor(spiel, team); },
    _rest(s) { if (spiel) spiel.rest = Math.min(spiel.rest, s); },
    _elferRegel(r) { elferRegel = r || null; },
    _ohne3d(v) { ohne3dTest = !!v; },
    _proj: (x, y, z) => welt && welt.proj ? welt.proj(x, y, z) : null,
    _torRechteck: t => torRechteck(t)
  };
})();
