/* LeonCity – Fußball-Turnier im Stadion: Leon spielt mit „LeonCity FC“ gegen bunte Fantasie-Teams.
 * Viertelfinale → Halbfinale → Finale → goldener Pokal. Ein Spiel dauert 2 Minuten, 4 gegen 4 (mit Torwart).
 * Rolle „Stürmer“: Leon steuert den Mitspieler am Ball (goldener Ring), Hüseyin steht im Tor.
 * Rolle „Torwart“: Leon steht selbst im Tor (Hechtsprung, Fangen, Abwurf), Hüseyin stürmt, alle anderen spielen per KI.
 * Steuerung wie an der Konsole: linker Stick laufen, rechter Stick zielen und schießen (antippen = Pass / Wechseln),
 * dazu Knöpfe Sprint, Grätsche, Heber und Superschuss (goldene Leiste lädt sich auf).
 * Fouls: Grätsche an den Mann statt an den Ball = Pfiff, Schiedsrichterin Frida läuft hin, gelbe / gelb-rote / (sehr selten) rote Karte.
 * Danach Freistoß (Mauer, goldener Zielpunkt, gestrichelte Flugbahn, Kurve) oder – im Strafraum – ein einzelner Elfmeter.
 * Rote Karte: Spieler winkt und geht vom Platz; trifft es Leon, steuert er einfach einen Mitspieler weiter.
 * Torwart Leon: Kamera hinter dem eigenen Tor („Torwart-Sicht“, in der Pause umschaltbar auf „Übersicht“).
 * Unentschieden → Elfmeterschießen (ins Tor tippen oder wischen; beim Halten tippt Leon eine Seite an).
 * Eigenes Vollbild-Fenster (#fb) mit eigener three.js-Szene (eigener Renderer, wird beim Schließen komplett abgebaut).
 * Ohne WebGL: dasselbe Spiel von oben auf einer 2D-Leinwand.
 * Schnittstelle (wie js/restaurant.js): window.LC_FUSSBALL = { init(api), start(id), hat(id), aktiv(), schliessen(), knopfHtml(id), binde(id), sticker(getS) }
 * Spielstand: S.fussball = { siege, pokale, spiele, tore, runde, turnier: { teams: [8 Ids], runde: 0..2, erg: {...} },
 *   rolle: "sturm" | "tw", hilfe: 0/1 (Steuerung schon erklärt), hilfeTw: 0/1, supertore, twKam: "ueber" (nur wenn umgeschaltet) }
 *   (alte Spielstände haben die Felder nicht). Karten gelten nur im laufenden Spiel, es gibt keine Sperren.
 * Regeln: hell und bunt, kein Braun, niemand verletzt sich (Gefoulte purzeln mit Sternchen und stehen auf), keine echten Vereine oder Marken.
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
    ["siege", "pokale", "spiele", "tore", "supertore"].forEach(k => { F[k] = zahl(F[k]); });
    F.rolle = F.rolle === "tw" ? "tw" : "sturm";
    F.hilfe = F.hilfe ? 1 : 0; F.hilfeTw = F.hilfeTw ? 1 : 0;
    if (F.twKam !== "ueber") delete F.twKam;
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
#fb .fb-zone{position:absolute;left:0;top:60px;bottom:0;width:46%;z-index:2;display:none;touch-action:none}
#fb .fb-stick{position:absolute;left:calc(90px + env(safe-area-inset-left));top:calc(100% - 100px - env(safe-area-inset-bottom));width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.16),rgba(255,255,255,.4));border:3px solid rgba(255,255,255,.9);box-shadow:0 4px 18px rgba(6,59,58,.25);pointer-events:none;z-index:3;opacity:.6;display:none}
#fb .fb-stick.aktiv{opacity:1}
#fb .fb-stick i,#fb .fb-rs i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#3fe0d8,#0b7a76 75%);border:3px solid #fff;box-shadow:0 3px 0 rgba(6,59,58,.3)}
#fb .fb-stick b,#fb .fb-rs b{position:absolute;left:0;right:0;top:-24px;z-index:1;text-align:center;font:700 13px Fredoka,system-ui;color:#fff;text-shadow:0 1px 3px rgba(6,59,58,.7);pointer-events:none;white-space:nowrap}
#fb .fb-rs{position:absolute;right:calc(26px + env(safe-area-inset-right));bottom:calc(26px + env(safe-area-inset-bottom));width:128px;height:128px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.12),rgba(255,255,255,.38));border:3px solid rgba(255,255,255,.95);box-shadow:0 4px 18px rgba(6,59,58,.25);z-index:3;display:none;touch-action:none}
#fb .fb-rs b{top:auto;bottom:7px;font-size:12px}
#fb .fb-rs i{width:60px;height:60px;margin:-30px 0 0 -30px;background:radial-gradient(circle at 35% 30%,#ffe58a,#f2a412 75%);pointer-events:none}
#fb .fb-rs.aktiv i{background:radial-gradient(circle at 35% 30%,#fff3b0,#ffc531 70%)}
#fb .fb-rs.ohne i{background:radial-gradient(circle at 35% 30%,#ff9ec4,#ff5d8f 75%)}
#fb .fb-kraft{position:absolute;inset:-9px;border-radius:50%;pointer-events:none;background:conic-gradient(#ffc531 var(--p,0%),rgba(255,255,255,0) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 8px),#000 calc(100% - 7px));mask:radial-gradient(farthest-side,transparent calc(100% - 8px),#000 calc(100% - 7px))}
#fb .fb-a{position:absolute;z-index:3;width:68px;height:68px;margin:0 -34px -34px 0;border:4px solid #fff;border-radius:50%;color:#063b3a;font:700 12px/1 Fredoka,system-ui;box-shadow:0 5px 0 rgba(6,59,58,.3),0 8px 18px rgba(6,59,58,.22);display:none;touch-action:none;overflow:hidden;padding:0;background:linear-gradient(180deg,#ffffff,#d9f7f4)}
#fb .fb-a span{display:block;font-size:24px;line-height:1;margin-bottom:1px}
#fb .fb-a b{position:relative;display:block}
#fb .fb-a span.fb-l{font-size:12px;margin:0;letter-spacing:-.2px}
#fb .fb-a.druck{transform:translateY(3px) scale(.94)}
#fb .fb-a.wackel{animation:fbWackel .3s}
@keyframes fbWackel{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
#fb .fb-a1{right:calc(204px + env(safe-area-inset-right));bottom:calc(70px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#bff6ff,#5fd3ff)}
#fb .fb-a2{right:calc(190px + env(safe-area-inset-right));bottom:calc(148px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#d4ffd0,#6fe07a)}
#fb .fb-a3{right:calc(130px + env(safe-area-inset-right));bottom:calc(199px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#f1e2ff,#c29cff)}
#fb .fb-a4{right:calc(50px + env(safe-area-inset-right));bottom:calc(199px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#fff4c2,#ffd75e);width:74px;height:74px;margin:0 -37px -37px 0}
#fb .fb-a4 .fb-fuell{position:absolute;left:0;right:0;bottom:0;height:0;background:linear-gradient(180deg,#ffb300,#ff7a1a);pointer-events:none;transition:height .2s}
#fb .fb-a4.voll{background:linear-gradient(180deg,#fff27a,#ffb300);animation:fbSuper .7s ease-in-out infinite alternate;color:#7a2a00}
#fb .fb-a4.voll .fb-fuell{background:linear-gradient(180deg,#ff8a3d,#ff3d6e);opacity:.55}
@keyframes fbSuper{from{box-shadow:0 5px 0 rgba(6,59,58,.3),0 0 0 0 rgba(255,197,49,.9)}to{box-shadow:0 5px 0 rgba(6,59,58,.3),0 0 0 12px rgba(255,197,49,0),0 0 26px 8px rgba(255,214,90,.95);transform:scale(1.07)}}
#fb .fb-a1 .fb-puste{position:absolute;left:12px;right:12px;bottom:6px;height:6px;border-radius:3px;background:rgba(6,59,58,.2);overflow:hidden;pointer-events:none}
#fb .fb-a1 .fb-puste i{position:absolute;left:0;top:0;bottom:0;width:100%;background:#16b5b0;border-radius:3px}
#fb .fb-a.aus{opacity:.55}
#fb.tw .fb-a4 .fb-fuell{display:none}
#fb.tw .fb-a4{background:linear-gradient(180deg,#d6fbff,#7fdcff)}
#fb.spiel .fb-zone,#fb.spiel .fb-stick,#fb.spiel .fb-rs,#fb.spiel .fb-a{display:block}
#fb .fb-blitz{position:absolute;inset:0;z-index:2;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,rgba(255,240,170,0) 35%,rgba(255,190,40,.55) 100%)}
#fb .fb-blitz.an{animation:fbBlitz 1.6s ease-out}
@keyframes fbBlitz{0%{opacity:0}8%{opacity:1}100%{opacity:0}}
#fb .fb-gross.super{font-size:min(10.5vw,84px);color:#ffde3b;-webkit-text-stroke:4px #ff5d1a;text-shadow:0 6px 0 #c2185b,0 0 30px rgba(255,190,40,.9)}
@media (orientation:portrait){#fb .fb-zone{width:40%}}
@media (max-height:430px){#fb .fb-rs{width:116px;height:116px;right:calc(20px + env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom))}
  #fb .fb-a{width:60px;height:60px;margin:0 -30px -30px 0}#fb .fb-a span{font-size:21px}#fb .fb-a span.fb-l{font-size:11px}#fb .fb-a4{width:66px;height:66px;margin:0 -33px -33px 0}
  #fb .fb-a1{right:calc(182px + env(safe-area-inset-right));bottom:calc(56px + env(safe-area-inset-bottom))}#fb .fb-a2{right:calc(168px + env(safe-area-inset-right));bottom:calc(128px + env(safe-area-inset-bottom))}
  #fb .fb-a3{right:calc(112px + env(safe-area-inset-right));bottom:calc(176px + env(safe-area-inset-bottom))}#fb .fb-a4{right:calc(40px + env(safe-area-inset-right));bottom:calc(178px + env(safe-area-inset-bottom))}}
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
#fb .fb-rollen{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}
#fb .fb-rolle{position:relative;border:4px solid #d6f3ef;border-radius:18px;background:#fff;padding:6px 4px;font:700 16px/1.15 Fredoka,system-ui;color:#063b3a;box-shadow:0 4px 0 rgba(6,59,58,.12);cursor:pointer}
#fb .fb-rolle i{display:block;font-style:normal;font-size:34px;line-height:1.1}
#fb .fb-rolle small{display:block;font:600 12px Nunito,system-ui;color:#3d7a77;margin-top:2px}
#fb .fb-rolle.an{border-color:#ffc531;background:linear-gradient(180deg,#fffbe6,#fff1b8);box-shadow:0 0 0 3px #ffc531,0 4px 0 rgba(6,59,58,.15)}
#fb .fb-rolle.an::after{content:"✔";position:absolute;right:6px;top:4px;width:22px;height:22px;border-radius:50%;background:#16b5b0;color:#fff;font-size:14px;line-height:22px}
#fb .fb-hilfe{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0;text-align:left}
#fb .fb-hilfe div{display:flex;gap:7px;align-items:center;background:#e8fbf9;border-radius:12px;padding:5px 8px;font:600 13px/1.25 Nunito,system-ui;color:#063b3a}
#fb .fb-hilfe div i{font-style:normal;font-size:24px;flex:0 0 auto;width:30px;text-align:center}
#fb .fb-hilfe div b{color:#0b7a76}
#fb .fb-hilfe .breit{grid-column:1/-1}
#fb .fb-pc{font:600 12px/1.4 Nunito,system-ui;color:#3d7a77}
@media (orientation:portrait){#fb .fb-hilfe{grid-template-columns:1fr}}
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
  #fb .fb-blase{font-size:14px;padding:5px 12px;top:calc(44px + env(safe-area-inset-top))}
  #fb .fb-e-tw{bottom:calc(54px + env(safe-area-inset-bottom))}#fb .fb-e-tw button{height:54px}}
/* Karten-Zähler an der Anzeigetafel */
#fb .fb-kz{display:inline-flex;gap:2px;align-items:center}
#fb .fb-kz:empty{display:none}
#fb .fb-kz i{display:inline-block;width:9px;height:13px;border-radius:2px;border:1.5px solid #fff;box-shadow:0 1px 2px rgba(6,59,58,.35)}
#fb .fb-kz i.g{background:#ffd23f}
#fb .fb-kz i.r{background:#ff4d6d}
/* Schiedsrichter-Karte groß */
#fb .fb-kartei{position:absolute;left:50%;top:47%;transform:translate(-50%,-50%);z-index:5;pointer-events:none;display:none;flex-direction:column;align-items:center;gap:4px}
#fb .fb-kartei.an{display:flex;animation:fbKiAus 2.5s ease-in forwards}
#fb .fb-kk{position:relative;width:min(24vw,110px);height:min(33vw,150px)}
#fb .fb-kk i{position:absolute;inset:0;border-radius:14px;border:5px solid #fff;box-shadow:0 8px 0 rgba(6,59,58,.18),0 0 34px 10px rgba(255,236,150,.85);background:linear-gradient(160deg,#fff27a,#ffd23f 55%,#ffb300)}
#fb .fb-kk i::after{content:"";position:absolute;left:12%;top:8%;width:30%;height:70%;border-radius:8px;background:rgba(255,255,255,.35)}
#fb .fb-kk i.r{background:linear-gradient(160deg,#ff9aae,#ff4d6d 60%,#ff2d78)}
#fb .fb-kartei.an .fb-kk i{animation:fbKarte .7s cubic-bezier(.2,1.6,.4,1) both}
#fb .fb-kartei.an .fb-kk i.zwei{animation-delay:.75s;left:34%;top:-6%}
#fb .fb-kartei b{font:700 min(10vw,52px) Fredoka,system-ui;color:#ffd23f;-webkit-text-stroke:3px #fff;text-shadow:0 5px 0 #0b9f99,0 8px 20px rgba(6,59,58,.3);white-space:nowrap;animation:fbKiText .5s .35s cubic-bezier(.2,1.6,.4,1) both}
#fb .fb-kartei.rot b{color:#ff4d6d;text-shadow:0 5px 0 #c2185b,0 8px 20px rgba(6,59,58,.3)}
#fb .fb-kartei small{font:700 16px Fredoka,system-ui;background:#fff;border-radius:12px;padding:3px 12px;color:#063b3a;box-shadow:0 4px 0 rgba(6,59,58,.15);animation:fbKiText .4s .55s both}
@keyframes fbKarte{from{transform:translateY(120%) rotate(-38deg) scale(.6);opacity:0}to{transform:translateY(0) rotate(-7deg)}}
@keyframes fbKiText{from{transform:scale(.3);opacity:0}}
@keyframes fbKiAus{0%,85%{opacity:1}100%{opacity:0}}
/* Freistoß: Zielen mit dem rechten Stick, Tippen ins Tor, Kurve */
#fb .fb-fs-zone{position:absolute;left:0;right:0;top:44px;bottom:0;z-index:1;display:none;touch-action:none}
#fb.fs .fb-fs-zone{display:block}
#fb.fs .fb-zone{top:auto;height:42%;width:38%}
#fb.fs .fb-a1{display:none!important}
#fb .fb-fs-info{position:absolute;left:50%;top:calc(46px + env(safe-area-inset-top));transform:translateX(-50%);z-index:3;display:none;background:#fff;border-radius:16px;padding:5px 12px;font:700 13px/1.3 Fredoka,system-ui;color:#063b3a;text-align:center;box-shadow:0 4px 0 rgba(6,59,58,.15);pointer-events:none;width:max-content;max-width:min(92vw,560px)}
#fb .fb-fs-info b{color:#e0a325}
#fb.fs .fb-fs-info{display:block}
#fb .fb-fs-kraft{display:block;height:7px;border-radius:4px;background:#e6f4f2;margin-top:3px;overflow:hidden}
#fb .fb-fs-kraft i{display:block;height:100%;width:0;border-radius:4px;background:linear-gradient(90deg,#ffd23f,#ff9a2e,#ff5d8f)}
@media (max-height:430px){#fb .fb-fs-info{top:calc(42px + env(safe-area-inset-top));font-size:12px;padding:3px 10px}#fb.fs .fb-zone{height:48%}}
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
  // Eingaben (Bildschirm-Richtungen, y = nach oben): linker Stick (x, y), WASD (tx, ty), Pfeile (px, py),
  // rechter Stick (ax, ay; an = gedrückt, t = Haltezeit, max = weitester Zug, lx/ly = letzte klare Richtung), Maus-Ziel, Sprint, Leertaste
  const ein = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, ax: 0, ay: 0, an: false, t: 0, max: 0, lx: 0, ly: 0, sofort: false,
    maus: null, sprint: false, schuss: false, schussT: 0, fangenT: -9 };
  const tasten = {};
  let stickId = null, sx0 = 0, sy0 = 0, rsId = null, rsX0 = 0, rsY0 = 0;
  const hoch = () => (ov ? ov.clientHeight > ov.clientWidth : innerHeight > innerWidth);
  const RS_MAX = 50;

  // ---------- Fenster ----------
  function baueDom() {
    stilEinbauen();
    ov = document.createElement("div"); ov.id = "fb"; ov.hidden = true; ov.lang = "de";
    ov.innerHTML = `<div class="fb-kopf"><div class="fb-tafel"><span class="fb-i fb-i1">⭐</span><span class="fb-n fb-n1">LeonCity</span><span class="fb-kz fb-kz1"></span><b class="fb-stand">0 : 0</b><span class="fb-kz fb-kz2"></span><span class="fb-n fb-n2"></span><span class="fb-i fb-i2"></span><span class="fb-uhr">2:00</span></div></div>
      <button class="fb-raus" type="button">⏸ Pause</button>
      <div class="fb-blitz"></div><div class="fb-blase weg"></div><div class="fb-gross"></div>
      <div class="fb-kartei"><div class="fb-kk"></div><b></b><small></small></div>
      <div class="fb-fs-zone"></div><div class="fb-fs-info"></div>
      <div class="fb-zone"></div><div class="fb-stick"><b>Laufen</b><i></i></div>
      <div class="fb-rs"><span class="fb-kraft"></span><b class="fb-rs-t">Schießen</b><i></i></div>
      <button class="fb-a fb-a1" type="button"><b><span>💨</span>Sprint</b><em class="fb-puste"><i></i></em></button>
      <button class="fb-a fb-a2" type="button"><b><span>🦵</span><span class="fb-l">Grätsche</span></b></button>
      <button class="fb-a fb-a3" type="button"><b><span>🌈</span><span class="fb-l">Heber</span></b></button>
      <button class="fb-a fb-a4" type="button"><i class="fb-fuell"></i><b><span>🔥</span><span class="fb-l">Super</span></b></button>
      <div class="fb-elfer"><div class="fb-e-zonen"></div><div class="fb-e-tw"><button type="button" data-s="0">⬅️ Links</button><button type="button" data-s="1">⬆️ Mitte</button><button type="button" data-s="2">➡️ Rechts</button></div>
        <div class="fb-e-punkte"></div><div class="fb-e-info"></div></div>
      <div class="fb-karte" hidden><div class="fb-box"></div></div>`;
    document.body.appendChild(ov);
    const q = s => ov.querySelector(s);
    el = { tafel: q(".fb-tafel"), i1: q(".fb-i1"), n1: q(".fb-n1"), i2: q(".fb-i2"), n2: q(".fb-n2"), stand: q(".fb-stand"), uhr: q(".fb-uhr"), raus: q(".fb-raus"),
      blase: q(".fb-blase"), gross: q(".fb-gross"), blitz: q(".fb-blitz"), zone: q(".fb-zone"), stick: q(".fb-stick"), knauf: q(".fb-stick i"),
      rs: q(".fb-rs"), rsKnauf: q(".fb-rs i"), rsT: q(".fb-rs-t"), kraft: q(".fb-kraft"),
      a1: q(".fb-a1"), a2: q(".fb-a2"), a3: q(".fb-a3"), a4: q(".fb-a4"), puste: q(".fb-puste i"), fuell: q(".fb-fuell"),
      kz1: q(".fb-kz1"), kz2: q(".fb-kz2"), kartei: q(".fb-kartei"), fsZone: q(".fb-fs-zone"), fsInfo: q(".fb-fs-info"),
      zonen: q(".fb-e-zonen"), tw: q(".fb-e-tw"), punkte: q(".fb-e-punkte"), einfo: q(".fb-e-info"), karte: q(".fb-karte"), box: q(".fb-box") };
    el.raus.addEventListener("click", e => { e.stopPropagation(); rausKnopf(); });
    ov.addEventListener("contextmenu", e => e.preventDefault());
    // Maus zum Zielen (nur echte Maus, am PC)
    ov.addEventListener("pointermove", e => { if (e.pointerType === "mouse") { const r = ov.getBoundingClientRect(); ein.maus = { x: e.clientX - r.left, y: e.clientY - r.top, t: zeitT }; } });
    // Linker Stick: laufen (erscheint dort, wo der Daumen hinkommt)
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
    // Rechter Stick: ziehen und loslassen = Schuss in diese Richtung (weiter/länger = fester), antippen = Pass.
    // Ohne Ball: ziehen = Grätsche (als Torwart: Hechtsprung), antippen = Spieler wechseln (als Torwart: Fangen)
    el.rs.addEventListener("pointerdown", e => {
      if (rsId !== null) return; e.preventDefault(); e.stopPropagation(); rsId = e.pointerId; try { el.rs.setPointerCapture(e.pointerId); } catch (x) { }
      const r = el.rs.getBoundingClientRect(); rsX0 = r.left + r.width / 2; rsY0 = r.top + r.height / 2;
      ein.an = true; ein.t = 0; ein.max = 0; ein.ax = ein.ay = 0; ein.sofort = false; el.rs.classList.add("aktiv");
      ein.fs = fsAktiv(); ein.t0 = performance.now(); if (ein.fs) fsLaden();
      rsZiehen(e.clientX, e.clientY);
    });
    el.rs.addEventListener("pointermove", e => { if (e.pointerId === rsId) rsZiehen(e.clientX, e.clientY); });
    el.rs.addEventListener("pointerup", e => { if (e.pointerId === rsId) rsLos(true); });
    ["pointercancel", "lostpointercapture"].forEach(n => el.rs.addEventListener(n, e => { if (e.pointerId === rsId) rsLos(false); }));
    // Aktionsknöpfe rund um den rechten Stick
    const knopf = (b, an, aus) => {
      b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch (x) { } b.classList.add("druck"); if (an) an(); });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(n => b.addEventListener(n, () => { if (!b.classList.contains("druck")) return; b.classList.remove("druck"); if (aus) aus(); }));
    };
    knopf(el.a1, () => { ein.sprint = true; }, () => { ein.sprint = false; });
    knopf(el.a2, () => knopfAktion(2)); knopf(el.a3, () => knopfAktion(3)); knopf(el.a4, () => knopfAktion(4));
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
    // Freistoß: ins Tor tippen oder wischen = Zielpunkt setzen
    let fsFinger = null;
    const fsTipp = e => { const r = ov.getBoundingClientRect(); fsZielBildschirm(e.clientX - r.left, e.clientY - r.top); };
    el.fsZone.addEventListener("pointerdown", e => { e.preventDefault(); if (fsFinger !== null || !fsAktiv()) return; fsFinger = e.pointerId; try { el.fsZone.setPointerCapture(e.pointerId); } catch (x) { } fsTipp(e); });
    el.fsZone.addEventListener("pointermove", e => { if (e.pointerId === fsFinger) fsTipp(e); });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(n => el.fsZone.addEventListener(n, e => { if (e.pointerId === fsFinger) fsFinger = null; }));
  }
  function stickRuhe() { ein.x = ein.y = 0; if (!el.stick) return; el.stick.style.left = ""; el.stick.style.top = ""; el.knauf.style.transform = ""; el.stick.classList.remove("aktiv"); }
  function rsZiehen(cx, cy) {
    const dx = cx - rsX0, dy = cy - rsY0, l = Math.hypot(dx, dy), m = Math.min(1, l / RS_MAX);
    ein.ax = l > 5 ? dx / l * m : 0; ein.ay = l > 5 ? -dy / l * m : 0; ein.max = Math.max(ein.max, m);
    if (m > 0.35) { ein.lx = dx / l; ein.ly = -dy / l; }
    const k = l > RS_MAX ? RS_MAX / l : 1; el.rsKnauf.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    if (ein.fs) { fsStick(); return; }
    // ohne Ball: weit ziehen = sofort grätschen (Torwart: sofort hechten) – da zählt jede Zehntelsekunde
    if (!ein.sofort && m > 0.62 && aktiv() && spiel.ball.owner !== spiel.ctrl) {
      if (stickSofort(einheit(weltRichtung(dx / l, -dy / l)))) ein.sofort = true;
    }
  }
  function rsRuhe() { rsId = null; ein.an = false; ein.ax = ein.ay = 0; ein.max = 0; ein.t = 0; ein.fs = false; if (!el.rs) return; el.rsKnauf.style.transform = ""; el.rs.classList.remove("aktiv"); el.kraft.style.setProperty("--p", "0%"); }
  function rsLos(ausfuehren) {
    const tipp = ein.max < 0.35 && ein.t < 0.35, sofort = ein.sofort, kr = kraft(), w = einheit(weltRichtung(ein.lx, ein.ly)), warFs = ein.fs, fsTippen = ein.max < 0.25 && performance.now() - (ein.t0 || 0) < 230;
    rsRuhe();
    if (warFs) { fsLos(ausfuehren, fsTippen); return; }
    if (!ausfuehren || sofort) return;
    if (tipp) aktionTipp(); else aktionZiel(w, kr);
  }
  // Schusskraft 0..1: weiter gezogen und länger gehalten = fester
  function kraft() { if (ein.an) return ein.max < 0.35 ? 0 : clamp(0.15 + ein.max * 0.5 + clamp(ein.t / 1.0, 0, 1) * 0.45, 0, 1); if (ein.schuss) return clamp((ein.schussT - 0.08) / 0.8, 0, 1); return 0; }
  const einheit = w => { const l = Math.hypot(w.x, w.z); return l > 0.001 ? { x: w.x / l, z: w.z / l } : null; };
  function onKey(e) {
    if (zustand === "aus") return;
    const k = (e.key || "").toLowerCase(), runter = e.type === "keydown";
    if (k === "escape" && runter) { e.preventDefault(); rausKnopf(); return; }
    if (fsAktiv() || (ein.fsTaste && !runter)) {   // Freistoß am PC: Pfeile/WASD zielen, Leertaste halten = Kraft, Q/E Kurve, F Pass
      if (k === " " || k === "spacebar") { e.preventDefault(); if (runter && !e.repeat) { ein.fsTaste = true; fsLaden(); } else if (!runter && ein.fsTaste) { ein.fsTaste = false; fsLos(true, false); } return; }
      if (runter && !e.repeat && (k === "q" || k === "e")) { e.preventDefault(); fsEffet(k === "q" ? -1 : 1); return; }
      if (runter && !e.repeat && k === "f") { e.preventDefault(); fsPassen(); return; }
    }
    const lauf = { w: "o", s: "u", a: "l", d: "r" }, pfeil = { arrowup: "o", arrowdown: "u", arrowleft: "l", arrowright: "r" };
    if (lauf[k]) { e.preventDefault(); tasten[lauf[k]] = runter; ein.tx = (tasten.r ? 1 : 0) - (tasten.l ? 1 : 0); ein.ty = (tasten.o ? 1 : 0) - (tasten.u ? 1 : 0); return; }
    if (pfeil[k]) { e.preventDefault(); tasten["p" + pfeil[k]] = runter; ein.px = (tasten.pr ? 1 : 0) - (tasten.pl ? 1 : 0); ein.py = (tasten.po ? 1 : 0) - (tasten.pu ? 1 : 0); return; }
    if (k === " " || k === "spacebar") { e.preventDefault(); if (runter && !e.repeat) schussAn(); else if (!runter) schussLos(); return; }
    if (k === "shift") { e.preventDefault(); ein.sprint = runter; return; }
    if (runter && !e.repeat) {
      if (k === "e") { e.preventDefault(); knopfPass(); return; }
      if (k === "q") { e.preventDefault(); knopfAktion(2); return; }
      if (k === "r") { e.preventDefault(); knopfAktion(3); return; }
      if (k === "f") { e.preventDefault(); if (spiel && spiel.leonTw) knopfAktion(3); else knopfAktion(4); return; }
      if (k === "c") { e.preventDefault(); if (aktiv() && !spiel.leonTw && spiel.ball.owner !== spiel.ctrl) spielerWechsel(spiel); return; }
    }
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
    el.gross.textContent = txt; el.gross.classList.toggle("klein", klein === true); el.gross.classList.toggle("super", klein === "super"); el.gross.classList.remove("an"); void el.gross.offsetWidth; el.gross.classList.add("an");
    grossTimer = setTimeout(() => el.gross.classList.remove("an"), ms || 1400);
  }
  function karte(html, unten) { el.box.innerHTML = html; el.karte.hidden = false; el.karte.classList.toggle("unten", !!unten); el.box.scrollTop = 0; if (welt && welt.versatz) welt.versatz(!!unten); }
  const karteZu = () => { el.karte.hidden = true; if (welt && welt.versatz) welt.versatz(false); };
  function modus(m) {
    el.raus.textContent = m === "spiel" || m === "elfer" ? "⏸ Pause" : "🚪 Raus"; ov.classList.toggle("spiel", m === "spiel"); ov.classList.toggle("elfer", m === "elfer");
    if (m !== "spiel") { stickId = null; stickRuhe(); rsRuhe(); ein.schuss = false; ein.sprint = false; ein.fsTaste = false; [el.a1, el.a2, el.a3, el.a4].forEach(b => b.classList.remove("druck")); ov.classList.remove("fs"); fsUiAn = false; }
    else knoepfeBeschriften();
  }
  // Knöpfe je nach Rolle beschriften (Stürmer / Torwart)
  const uiAlt = {};
  let fsUiAn = false;
  function knoepfeBeschriften() {
    const tw = !!(spiel && spiel.leonTw);
    const B = (b, ic, t) => { b.querySelector("span").textContent = ic; b.querySelector(".fb-l").textContent = t; };
    if (fsAktiv()) {   // Freistoß: Kurve nach links / rechts, Pass
      B(el.a2, "⤺", "Kurve"); B(el.a3, "⤻", "Kurve"); B(el.a4, "👟", "Pass");
      for (const k in uiAlt) delete uiAlt[k];
      [el.a2, el.a3, el.a4].forEach(b => b.classList.remove("aus", "voll")); el.fuell.style.height = "0"; el.rsT.textContent = "Zielen"; el.rs.classList.remove("ohne");
      return;
    }
    B(el.a2, tw ? "🤸" : "🦵", tw ? "Hecht" : "Grätsche"); B(el.a3, tw ? "🧤" : "🌈", tw ? "Fangen" : "Heber"); B(el.a4, tw ? "👐" : "🔥", tw ? "Abwurf" : "Super");
    for (const k in uiAlt) delete uiAlt[k];
    ov.classList.toggle("tw", tw); el.a4.classList.remove("voll"); el.fuell.style.height = "0";
  }
  const setz = (k, v, f) => { if (uiAlt[k] !== v) { uiAlt[k] = v; f(v); } };
  // Anzeigen im Spiel: Schusskraft am rechten Stick, Puste am Sprint-Knopf, goldene Superschuss-Leiste
  function fsInfoHtml() {
    const sp = spiel, tw = sp && sp.leonTw, pc = !!(window.matchMedia && matchMedia("(pointer:fine)").matches);
    return `${tw ? `<b>${esc(sp.fs.schuetze.name)} schießt – du zielst!</b> ` : ""}🎯 <b>Rechter Stick:</b> ziehen = zielen · halten = Kraft · loslassen = Schuss!<br>👆 Ins Tor tippen = Ziel · ⤺ ⤻ Kurve · Stick antippen = Pass${pc ? "<br>⌨️ Pfeile zielen · Leertaste halten · Q/E Kurve · F Pass" : ""}<span class="fb-fs-kraft"><i></i></span>`;
  }
  function ui() {
    const sp = spiel; if (!sp || !el.rs || elfer) return;
    const fs = fsAktiv();
    if (fs !== fsUiAn) { fsUiAn = fs; ov.classList.toggle("fs", fs); knoepfeBeschriften(); if (fs) el.fsInfo.innerHTML = fsInfoHtml(); }
    if (fs) {
      const F = sp.fs;
      setz("kraft", Math.round(F.kraft * 20) * 5, v => { el.kraft.style.setProperty("--p", v + "%"); const i = el.fsInfo.querySelector(".fb-fs-kraft i"); if (i) i.style.width = v + "%"; });
      setz("eff", F.effet, v => { el.a2.classList.toggle("voll", v < 0); el.a3.classList.toggle("voll", v > 0); });
      return;
    }
    const hat = sp.ball.owner === sp.ctrl;
    setz("kraft", Math.round(kraft() * 20) * 5, v => el.kraft.style.setProperty("--p", v + "%"));
    setz("puste", Math.round(sp.puste * 20) * 5, v => { el.puste.style.width = v + "%"; });
    setz("leer", sp.pusteLeer, v => el.a1.classList.toggle("aus", v));
    if (!sp.leonTw) {
      setz("fuell", Math.round(sp.superL * 50) * 2, v => { el.fuell.style.height = v + "%"; });
      setz("voll", sp.superL >= 1, v => el.a4.classList.toggle("voll", v));
      setz("a2", hat, v => el.a2.classList.toggle("aus", v));
      setz("a3", !hat, v => el.a3.classList.toggle("aus", v));
    } else setz("a4", !hat, v => el.a4.classList.toggle("aus", v));
    setz("rsT", sp.leonTw ? (hat ? "Abwurf" : "Hechten") : (hat ? "Schießen" : "Grätsche"), v => { el.rsT.textContent = v; });
    setz("ohne", !hat, v => el.rs.classList.toggle("ohne", v));
  }
  function wackel(b) { if (!b) return; b.classList.remove("wackel"); void b.offsetWidth; b.classList.add("wackel"); }
  function tafel() {
    if (!spiel) return;
    const g = TEAM[spiel.gegner];
    el.i1.textContent = HEIM.icon; el.n1.textContent = hoch() ? HEIM.kurz : HEIM.name;
    el.i2.textContent = g.icon; el.n2.textContent = hoch() ? g.kurz : g.name;
    el.stand.textContent = `${spiel.tore[0]} : ${spiel.tore[1]}`;
    [el.kz1, el.kz2].forEach((e, t) => { const K = spiel.karten && spiel.karten[t], h = K ? '<i class="g"></i>'.repeat(Math.min(4, K.gelb)) + '<i class="r"></i>'.repeat(Math.min(2, K.rot)) : ""; if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } });
    const s = Math.max(0, Math.ceil(spiel.rest)); el.uhr.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    ov.classList.toggle("knapp", zustand === "spiel" && s <= 10 && s > 0 && spiel.phase === "lauf");
  }

  // ======================================================================
  // Simulation
  // ======================================================================
  const SLIDE = 0.5, FALL = 0.85, HECHT = 0.9;
  const sgn = t => t === 0 ? 1 : -1;   // Angriffsrichtung: Team 0 spielt nach +x
  function neuerSpieler(team, rolle, name, art, nr) {
    return { team, rolle, name, art, nr, x: 0, z: 0, vx: 0, vz: 0, a: team === 0 ? Math.PI / 2 : -Math.PI / 2, cd: 0, stealCd: 0, stun: 0, sprint: 0, sprintCd: 0, halte: 0, erwartet: 0, jubel: 0, tauch: 0, tauchVor: 0, rennt: 0,
      slide: 0, slideX: 0, slideZ: 0, slideTreffer: false, auf: 0, fall: 0, graetschCd: 0, hecht: 0, hechtX: 0, hechtZ: 0, hechtSeite: 0, kickT: 0, sprintAn: false,
      gelb: 0, rot: false, weg: false, bank: null, hopp: 0, sprungT: null, mauerT: 0, foulAbsicht: false, fsZiel: null };
  }
  function neuesSpiel(gegnerId, runde, rolle) {
    const tw = rolle === "tw";
    const sp = {
      gegner: gegnerId, runde, k: STUFE[runde], tore: [0, 0], rest: SPIELZEIT, phase: "anstoss", phaseT: 0, anstossTeam: 0, schuesse: [0, 0], ende: false,
      leonTw: tw, puste: 1, pusteLeer: false, superL: 0, superBereit: false, zeitlupe: 1, wechselSperre: 0, graetschGlobal: [4, 8], supertore: 0, torJubel: null,
      spieler: [
        tw ? neuerSpieler(0, "tw", "Leon", "leon", 10) : neuerSpieler(0, "tw", "Hüseyin", "hueseyin", 1),
        tw ? neuerSpieler(0, "sturm", "Hüseyin", "hueseyin", 9) : neuerSpieler(0, "sturm", "Leon", "leon", 10),
        neuerSpieler(0, "fluegel", TOM, "tom", 7), neuerSpieler(0, "abwehr", LINA, "lina", 5),
        neuerSpieler(1, "tw", "Torwart", "tw1", 1), neuerSpieler(1, "sturm", "", "g1", 9), neuerSpieler(1, "fluegel", "", "g2", 11), neuerSpieler(1, "abwehr", "", "g3", 4)
      ],
      ball: { x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, owner: null, letzter: null, team: -1, schuss: null, pass: null, rot: 0, super: null },
      ctrl: null, hinweis30: false, torschuetzen: [], gesagt: {},
      schiri: { x: 0, z: -B + 1.4, vx: 0, vz: 0, a: 0, rennt: 0, karte: null, kT: 0 }, foul: null, fs: null, mauer: null, mauerBis: 0, foulSperre: 0,
      karten: [{ gelb: 0, rot: 0 }, { gelb: 0, rot: 0 }], platzverweis: [0, 0], kiFoul: null, elferSchuetze: null,
      twKam: !(stand() && stand().twKam === "ueber"),
      stat: { schuss: [0, 0], plan: [0, 0], daneben: [0, 0], gehalten: [0, 0], torSchuss: [0, 0], torAnders: [0, 0], graetsche: [0, 0], graetscheGut: [0, 0], umgefallen: [0, 0], superschuss: 0, heber: 0, paesse: 0, abgewehrt: 0,
        fouls: [0, 0], karten: [], platzverweis: [0, 0], freistoss: [0, 0], fsTore: [0, 0], elferTore: [0, 0], mauer: 0 }
    };
    sp.ctrl = tw ? sp.spieler[0] : sp.spieler[1];
    foulPlan(sp);
    return sp;
  }
  const leonVon = sp => sp.spieler.find(p => p.art === "leon");
  const twName = sp => torwart(sp, 0).name;
  // Aufstellung zum Anstoß: anstossTeam bekommt den Ball in der Mitte
  function aufstellen(sp, team) {
    const P = sp.spieler, b = sp.ball;
    const POS = { tw: [-L + 0.8, 0], sturm: [-1.2, 0], fluegel: [-4, 4.6], abwehr: [-8.5, -1.5] };
    P.forEach(p => {
      p.fsZiel = null; p.mauerT = 0; p.sprungT = null; p.hopp = 0; p.foulAbsicht = false;
      if (p.weg) { p.x = p.bank.x; p.z = p.bank.z; p.vx = p.vz = 0; p.slide = 0; p.fall = 0; p.hecht = 0; p.jubel = 0; return; }
      const [u, v] = POS[p.rolle], s = sgn(p.team);
      p.x = s * u; p.z = p.team === 0 ? v : -v; p.vx = p.vz = 0; p.a = Math.atan2(s, 0); p.cd = 0; p.stun = 0; p.sprint = 0; p.halte = 0; p.erwartet = 0; p.jubel = 0; p.tauch = 0; p.tauchVor = 0;
      p.slide = 0; p.fall = 0; p.auf = 0; p.hecht = 0; p.kickT = 0; p.graetschCd = 0;
      if (p.rolle === "sturm" && p.team !== team) { p.x = s * -3.6; }
    });
    const stuermer = P.find(p => p.team === team && p.rolle === "sturm" && !p.weg) || P.find(p => p.team === team && p.rolle !== "tw" && !p.weg);
    stuermer.x = sgn(team) * -0.5; stuermer.z = 0;
    b.x = 0; b.z = 0; b.y = 0; b.vx = b.vz = b.vy = 0; b.schuss = null; b.pass = null; b.super = null; b.kurve = null; b.letzterSchuss = null; b.owner = stuermer; sp.mauer = null; sp.fs = null; sp.foul = null; sp.spray = null; b.letzter = stuermer; b.team = team;
    if (team === 0 && !sp.leonTw) sp.ctrl = stuermer;
    sp.phase = "anstoss"; sp.phaseT = 0; sp.anstossTeam = team; sp.zeitlupe = 1; sp.torJubel = null;
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const torwart = (sp, team) => sp.spieler[team === 0 ? 0 : 4];
  // Bildschirm-Richtung → Welt-Richtung (quer: rechts = +x, oben = -z; hochkant: rechts = +z, oben = +x)
  // Hochformat im Torwart-Modus: Blick von der anderen Seite (das eigene Tor ist oben, nicht unter den Knöpfen)
  // Torwart-Sicht: Kamera hinter dem eigenen Tor, Stick hoch = ins Feld, links = links aus Sicht der Kamera
  const twSicht = () => !!spiel && !!spiel.leonTw && !!spiel.twKam && !elfer && !!welt && !welt.zweiD;
  const gedreht = () => hoch() && !!spiel && !!spiel.leonTw && !elfer && !twSicht();
  function weltRichtung(x, y) {
    if (twSicht() && welt.blick) { const f = welt.blick(); return { x: -f.z * x + f.x * y, z: f.x * x + f.z * y }; }
    return hoch() ? (gedreht() ? { x: -y, z: -x } : { x: y, z: x }) : { x: x, z: -y };
  }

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
  const kannNicht = p => p.slide > 0 || p.fall > 0 || p.hecht > 0;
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
  function freiheit(sp, p) { let m = 99; sp.spieler.forEach(o => { if (o.team !== p.team && !o.weg) m = Math.min(m, dist(o, p)); }); return m; }
  function passZiel(sp, p, fx, fz) {
    let best = null, bw = -1e9;
    sp.spieler.forEach(c => {
      if (c === p || c.team !== p.team || c.rolle === "tw" || c.weg) return;
      const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz); if (d < 1.5) return;
      const cos = (dx * fx + dz * fz) / d;
      const w = cos * 2.2 - d / 18 + Math.min(3, freiheit(sp, c)) * 0.25 + (c.x - p.x) * sgn(p.team) * 0.03;
      if (w > bw) { bw = w; best = c; }
    });
    return best;
  }
  function kick(sp, p, vx, vz, vy) {
    const b = sp.ball;
    b.owner = null; b.vx = vx; b.vz = vz; b.vy = vy; b.y = Math.max(b.y, 0.02); b.letzter = p; b.team = p.team; b.schuss = null; b.pass = null; b.super = null;
    p.cd = 0.32; p.halte = 0; p.kickT = 0.32;
    sfx("kick");
    if (welt && welt.kick && !p.kickSchon) welt.kick(p);
    p.kickSchon = false;
  }
  function passe(sp, p, ziel, hoch) {
    const b = sp.ball;
    if (!ziel) { kick(sp, p, Math.sin(p.a) * 12, Math.cos(p.a) * 12, hoch ? 5 : 0.5); return; }
    const vonLeon = p === sp.ctrl && !sp.leonTw;
    const tx = ziel.x + ziel.vx * 0.45, tz = ziel.z + ziel.vz * 0.45;
    const dx = tx - b.x, dz = tz - b.z, d = Math.max(0.5, Math.hypot(dx, dz));
    if (hoch) {   // Heber-Pass: hoch über die Gegner, landet beim Mitspieler
      const v = clamp(6 + d * 0.45, 8, 14), t = d / v;
      kick(sp, p, dx / d * v, dz / d * v, Math.min(9, 0.5 * 9.8 * t));
      b.pass = { ziel, t: 0, vonLeon }; ziel.erwartet = t + 0.8;
    } else {
      const v = clamp(7 + d * 0.85, 9, 19);
      kick(sp, p, dx / d * v, dz / d * v, d > 11 ? 3.4 : 0.4);
      b.pass = { ziel, t: 0, vonLeon }; ziel.erwartet = 1.4;
    }
    if (p.team === 0 && !sp.leonTw) sp.ctrl = ziel.rolle === "tw" ? sp.ctrl : ziel;
  }
  // Schuss aufs Tor. power 0..1. zielZ: gewünschte Stelle im Tor (Breite), sonst automatisch weg vom Torwart
  function schiesse(sp, p, power, zielZ, fehler) {
    const b = sp.ball, gx = sgn(p.team) * (L + 0.4), tw = torwart(sp, 1 - p.team);
    const manuell = sp.leonTw && p.team === 1;   // Leon steht im Tor: er muss selbst halten
    let zz = zielZ != null ? zielZ : (tw.z > 0 ? -1 : 1) * rnd(1.2, 2.0);
    zz += rnd(-1, 1) * (fehler || 0.4);
    const zy = clamp(0.25 + power * 1.0 + rnd(0, 0.45), 0.2, 1.95);
    const dx = gx - b.x, dz = zz - b.z, d = Math.max(1, Math.hypot(dx, dz)), v = (14 + power * 11) * (manuell ? 0.8 : 1), t = d / v;
    const vy = Math.min(7.5, (zy - 0.05 + 0.5 * 9.8 * t * t) / t);
    kick(sp, p, dx / d * v, dz / d * v, vy);
    sp.schuesse[p.team]++;
    const daneben = Math.abs(zz) > GW / 2 - 0.15;
    let halten = false;
    if (!daneben && !manuell) {
      const weit = clamp(Math.abs(zz - tw.z) / 2.6, 0, 1);
      const pHalt = p.team === 0
        ? clamp(sp.k.twHalten * (1.25 - 0.6 * weit) * (d < 5 ? 0.75 : d > 12 ? 1.35 : 1) * (1.1 - 0.3 * power), 0.12, 0.85)
        : clamp(sp.k.hueHalten * (1.15 - 0.35 * weit) * (d < 5 ? 0.85 : d > 12 ? 1.2 : 1), 0.3, 0.9);
      halten = Math.random() < pHalt;
    }
    b.schuss = { team: p.team, zielZ: zz, zielY: zy, halten, daneben, power, manuell };
    if (manuell) {   // wo kreuzt der Ball die Torlinie? (goldener Ziel-Kreis für Torwart Leon)
      const tx = (-L - b.x) / (b.vx < -0.1 ? b.vx : -0.1);
      b.schuss.marke = { z: b.z + b.vz * tx, y: clamp(b.y + b.vy * tx - 4.9 * tx * tx, 0.2, 2.4) };
    }
    b.letzterSchuss = b.schuss; sp.stat.schuss[p.team]++; if (halten) sp.stat.plan[p.team]++; if (daneben) sp.stat.daneben[p.team]++;
    return b.schuss;
  }
  // Leon schießt ohne Ziel-Richtung (Tastatur): automatisch weg vom Torwart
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
  // Schuss genau in die gezogene Richtung (rechter Stick). Knapp daneben zieht die Zielhilfe noch ins Tor.
  function schussRichtung(sp, p, w, power) {
    const s = sgn(p.team), gx = s * L, dGoal = Math.hypot(gx - p.x, p.z);
    if (w.x * s > 0.2 && dGoal < 24) {
      const zz0 = p.z + w.z / w.x * (gx - p.x);
      if (Math.abs(zz0) < GW / 2 + 2.4) {
        const rand = GW / 2 - 0.3;
        const zz = Math.abs(zz0) < GW / 2 + 1.0 ? clamp(zz0, -rand, rand) : zz0;
        schiesse(sp, p, Math.max(0.2, power), zz, 0.12 + (1 - power) * 0.12 + dGoal * 0.01);
        return;
      }
    }
    const v = 12 + power * 12; kick(sp, p, w.x * v, w.z * v, 0.6 + power * 3.2);
  }
  // Heber: aufs Tor = Lupfer über den Torwart, sonst hoher Pass über die Gegner
  function heber(sp, p, w) {
    const s = sgn(p.team), gx = s * L, b = sp.ball, dGoal = Math.max(1, Math.hypot(gx - p.x, p.z));
    const fx = w ? w.x : Math.sin(p.a), fz = w ? w.z : Math.cos(p.a);
    if ((fx * (gx - p.x) - fz * p.z) / dGoal > 0.45 && dGoal < 19) {
      const tw = torwart(sp, 1 - p.team), twWeg = Math.abs(tw.x - s * L);
      let zz = w && Math.abs(fx) > 0.2 ? p.z + fz / fx * (gx - p.x) : rnd(-1, 1);
      zz = clamp(zz, -(GW / 2 - 0.45), GW / 2 - 0.45) + rnd(-0.25, 0.25);
      const zy = rnd(1.35, 1.75), tx = gx + s * 0.4, d = Math.hypot(tx - b.x, zz - b.z), v = clamp(5.5 + d * 0.32, 7, 11), t = d / v;
      kick(sp, p, (tx - b.x) / d * v, (zz - b.z) / d * v, (zy + 4.9 * t * t) / t);
      const halten = Math.random() < clamp(0.62 - twWeg * 0.2 - (dGoal < 7 ? 0.12 : 0) + sp.runde * 0.04, 0.12, 0.7);
      sp.schuesse[p.team]++; sp.stat.schuss[p.team]++; sp.stat.heber++; if (halten) sp.stat.plan[p.team]++;
      b.schuss = { team: p.team, zielZ: zz, zielY: zy, halten, daneben: false, power: 0.5, heber: true };
      b.letzterSchuss = b.schuss;
      if (p.team === 0 && Math.random() < 0.6) reporter("Ein Heber! Kommt der über den Torwart?", 1500);
      return;
    }
    const z = passZiel(sp, p, fx, fz);
    passe(sp, p, z, true);
  }
  // Superschuss: goldene Leiste voll → der Ball fliegt mit Feuerschweif und Kurve, der Torwart hat kaum eine Chance
  function superschuss(sp, p, w) {
    const s = sgn(p.team), b = sp.ball, tw = torwart(sp, 1 - p.team), gx = s * (L + 0.7);
    sp.superL = 0; sp.superBereit = false;
    let zz;
    if (w && w.x * s > 0.2) zz = clamp(p.z + w.z / w.x * (s * L - p.x), -(GW / 2 - 0.45), GW / 2 - 0.45);
    else zz = (tw.z > 0 ? -1 : 1) * rnd(1.4, 2.0);
    const zy = rnd(0.55, 1.5), d = Math.hypot(gx - b.x, zz - b.z), T = clamp(d / 22, 0.5, 1.35);
    const weit = Math.abs(p.x - s * L) > 17;
    const halten = Math.random() < [0.07, 0.1, 0.14][sp.runde] + (weit ? 0.25 : 0);
    const nx = -(zz - b.z) / d, nz = (gx - b.x) / d, bogen = (zz > b.z ? 1 : -1) * clamp(d * 0.2, 1.4, 3.6);
    const cx = (b.x + gx) / 2 + nx * bogen, cz = clamp((b.z + zz) / 2 + nz * bogen, -B + 0.6, B - 0.6);
    kick(sp, p, 0, 0, 0);
    b.super = { t: 0, T, x0: b.x, z0: b.z, y0: 0.12, x1: halten ? tw.x : gx, z1: zz, y1: zy, cx, cz, halten };
    b.schuss = { team: p.team, zielZ: zz, zielY: zy, halten, daneben: false, power: 1, super: true };
    b.letzterSchuss = b.schuss; sp.schuesse[p.team]++; sp.stat.schuss[p.team]++; sp.stat.superschuss++;
    gross("SUPERSCHUSS! 🔥", 1500, "super"); sfx("superschuss");
    if (el.blitz) { el.blitz.classList.remove("an"); void el.blitz.offsetWidth; el.blitz.classList.add("an"); }
    if (welt && welt.superschuss) welt.superschuss(p);
  }
  // Grätsche: rutschen; Ball getroffen = Ball gehört dir, nur Gegner getroffen = er purzelt kurz um (keine Fouls)
  function graetsche(sp, p, w) {
    if (!p || kannNicht(p) || p.auf > 0 || p.graetschCd > 0 || p.rolle === "tw" || sp.ball.owner === p) return false;
    { const tb = twHaelt(sp); if (tb && tb.team !== p.team) return false; }   // Torwart hält den Ball: keine Grätsche
    let dx = w ? w.x : Math.sin(p.a), dz = w ? w.z : Math.cos(p.a); const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    p.slide = SLIDE; p.slideX = dx; p.slideZ = dz; p.a = Math.atan2(dx, dz); p.slideTreffer = false;
    p.leonSlide = p === sp.ctrl && !sp.leonTw; p.graetschCd = p.leonSlide ? 0.8 : 2.5; p.vx = dx * 9.5; p.vz = dz * 9.5;
    sp.stat.graetsche[p.team]++;
    sfx("rutsch");
    if (welt && welt.staub) welt.staub(p);
    return true;
  }
  function slideKontakt(sp, p) {
    const b = sp.ball, fx = p.x + p.slideX * 0.5, fz = p.z + p.slideZ * 0.5;
    if (!p.foulAbsicht && !p.slideTreffer && b.owner !== p && !b.super && !b.kurve && b.y < 0.6 && Math.hypot(b.x - fx, b.z - fz) < 0.75) {
      const alt = b.owner;
      if (!(alt && (alt.team === p.team || alt.rolle === "tw"))) {
        p.slideTreffer = true;
        if (Math.random() < (p === sp.ctrl ? 0.95 : 0.82)) {
          b.owner = p; b.letzter = p; b.team = p.team; p.halte = 0; b.schuss = null; b.pass = null; b.letzterSchuss = null;
          if (alt) { alt.stun = 0.5; alt.cd = 0.6; }
          sp.stat.graetscheGut[p.team]++;
          sfx("tap");
          if (p === sp.ctrl && !sp.leonTw) { superPlus(sp, 0.16); if (Math.random() < 0.6) reporter(["Super Grätsche! Ball erobert!", "Was für eine Grätsche – sauber!", `${p.name} rutscht rein und holt den Ball!`][rint(3)], 1600); }
        } else {   // Ball nur weggespitzelt
          b.owner = null; b.vx = p.slideX * 6 + rnd(-1.5, 1.5); b.vz = p.slideZ * 6 + rnd(-1.5, 1.5); b.vy = 0.8; b.letzter = p; b.team = p.team; b.schuss = null; b.pass = null;
          if (alt) { alt.cd = 0.5; }
        }
      }
    }
    for (const o of sp.spieler) {
      if (o.team === p.team || o.rolle === "tw" || o.fall > 0 || o.slide > 0 || o.weg) continue;
      if (Math.hypot(o.x - fx, o.z - fz) < 0.62) {
        if (p.slideTreffer) { umfallen(sp, o, p); continue; }   // erst den Ball gespielt: fair
        if (sp.phase === "lauf" && foulErlaubt(sp, p)) { foulPfiff(sp, p, o); return; }   // nur den Gegner getroffen: Foul!
        if (o.sprungT == null) o.sprungT = 0;   // sonst hüpft er einfach drüber
      }
    }
  }
  function umfallen(sp, o, von, foul) {
    const b = sp.ball;
    o.fall = FALL; o.slide = 0; o.hecht = 0; o.vx = von.slideX * 2.5; o.vz = von.slideZ * 2.5; sp.stat.umgefallen[o.team]++;
    if (b.owner === o) { b.owner = null; b.vx = von.slideX * 4.5 + rnd(-1.2, 1.2); b.vz = von.slideZ * 4.5 + rnd(-1.2, 1.2); b.vy = 1; b.letzter = o; b.schuss = null; b.pass = null; }
    sfx("boing");
    if (welt && welt.staub) welt.staub(o);
    if (foul) return;
    if (o === sp.ctrl && !sp.leonTw) reporter(["Hoppla, Leon purzelt! Schnell wieder aufstehen!", "Ups! Alles gut – weiter geht's!"][rint(2)], 1600);
    else if (o.team === 1 && Math.random() < 0.35) reporter(["Hoppla! Schon steht er wieder – alles fair!", "Purzelbaum! Aber nichts passiert."][rint(2)], 1500);
  }
  // Torwart Leon: Hechtsprung, Fangen, Abwurf
  function hechtsprung(sp, p, w) {
    if (!p || p.hecht > 0 || p.fall > 0 || sp.ball.owner === p) return false;
    const b = sp.ball;
    let hx = w ? w.x : 0, hz = w ? w.z : (b.schuss && b.schuss.marke ? b.schuss.marke.z - p.z : b.z - p.z);
    const seite = Math.abs(hz) > 0.3 * Math.max(0.3, Math.abs(hx) + Math.abs(hz)) ? Math.sign(hz) : 0;
    if (seite) { hz = seite; hx = clamp(hx, -0.1, 0.35); } else { hx = 1; hz = 0; }
    const l = Math.hypot(hx, hz); p.hechtX = hx / l; p.hechtZ = hz / l; p.hechtSeite = seite;
    p.hecht = HECHT; ein.fangenT = zeitT;
    p.a = Math.atan2(1, 0);   // Blick zum Spielfeld
    sfx("rutsch");
    return true;
  }
  function fangen() {
    if (!aktiv()) return;
    const sp = spiel, c = sp.ctrl, b = sp.ball; ein.fangenT = zeitT; c.fangT = 0.4;
    if (!b.owner && !b.super && Math.hypot(b.x - c.x, b.z - c.z) < 1.5 && b.y < 2.2 && !(b.schuss && b.schuss.manuell)) {
      b.owner = c; b.letzter = c; b.team = 0; c.halte = 0; b.schuss = null; b.pass = null; sfx("tap");
    }
  }
  function abwurf(sp, p, w, power) {
    const b = sp.ball; if (b.owner !== p) return;
    if (!w) {
      let best = null, bw = -1e9;
      sp.spieler.forEach(c => { if (c.team === p.team && c !== p && !c.weg) { const v = Math.min(4, freiheit(sp, c)) + c.x * sgn(p.team) * 0.05; if (v > bw) { bw = v; best = c; } } });
      passe(sp, p, best, true);
    } else if (power > 0.72) {
      const v = 15 + power * 6; kick(sp, p, w.x * v, w.z * v, 5 + power * 2.5);
    } else {
      const z = passZiel(sp, p, w.x, w.z);
      if (z) passe(sp, p, z); else kick(sp, p, w.x * 12, w.z * 12, 1.2);
    }
    if (Math.random() < 0.4) reporter(["Leon wirft ab – schnell nach vorn!", "Starker Abwurf von Leon!"][rint(2)], 1400);
  }
  function spielerWechsel(sp) {
    if (sp.leonTw) return;
    const b = sp.ball, vor = { x: b.x + b.vx * 0.25, z: b.z + b.vz * 0.25 };
    const kand = sp.spieler.filter(p => p.team === 0 && p.rolle !== "tw" && p !== sp.ctrl && !p.weg).sort((a, c) => dist(a, vor) - dist(c, vor));
    if (!kand.length) return;
    sp.ctrl = kand[0]; sp.wechselSperre = 1.3; sfx("tap");
  }
  function superPlus(sp, n) {
    if (!sp || sp.leonTw || sp.superL >= 1) return;
    sp.superL = Math.min(1, sp.superL + n);
    if (sp.superL >= 1 && !sp.superBereit) { sp.superBereit = true; sfx("geheim"); reporter("🔥 Superschuss bereit! Hol dir den Ball und drück auf „Super“!", 2600); }
  }

  // ======================================================================
  // Fouls, Karten, Freistöße, Elfmeter im Spiel
  // ======================================================================
  const STRAF_T = 6, STRAF_B = 5.5, ZMAX = GW / 2 + 1.5, MAUER_H = 1.5;
  const imStrafraum = (x, z, team) => Math.abs(z) < STRAF_B && sgn(team) * x < -(L - STRAF_T);   // Strafraum vor dem Tor von team
  const dabei = p => !p.weg;
  const werIst = p => p.name || `Nr. ${p.nr}`;
  let foulRegel = null, fsRegel = null;   // nur für Tests
  // Torwart hat den Ball: Gegner halten Abstand (raus aus dem Strafraum und mind. TW_ABST Meter weg), bis er abgeworfen hat
  const TW_ABST = 7;
  const twHaelt = sp => { const o = sp.ball.owner; return o && o.rolle === "tw" && sp.phase === "lauf" ? o : null; };
  function abstandPunkt(tw, x, z) {
    const s = sgn(tw.team), gx = -s * L, R = STRAF_T + 0.4, Q = STRAF_B + 0.4;
    for (let k = 0; k < 2; k++) {
      let dx = x - tw.x, dz = z - tw.z, d = Math.hypot(dx, dz);
      if (d < TW_ABST) { if (d < 0.01) { dx = s; dz = 0; d = 1; } x = tw.x + dx / d * TW_ABST; z = tw.z + dz / d * TW_ABST; }
      const tief = s * (x - gx);
      if (tief < R && Math.abs(z) < Q) { if (R - tief < Q - Math.abs(z)) x = gx + s * R; else z = (z >= 0 ? 1 : -1) * Q; }
    }
    return { x: clamp(x, -L + 1, L - 1), z: clamp(z, -B + 0.4, B - 0.4) };
  }
  function foulPlan(sp) {   // KI-Fouls: die Gegner 1–3 Mal pro Spiel, Leons Mitspieler höchstens einmal
    const n = [1, 1, 2, 2, 3][rint(5)];
    sp.kiFoul = { rest: [Math.random() < 0.45 ? 1 : 0, n], zeiten: Array.from({ length: n }, (_, i) => SPIELZEIT * (0.1 + 0.78 * (i + rnd(0.2, 0.8)) / n)) };
  }
  function foulErlaubt(sp, p) {
    if (p.leonSlide) return true;   // Leons eigene Grätsche wird immer gepfiffen
    if (sp.foulSperre > 0 || !sp.kiFoul) return false;
    return sp.kiFoul.rest[p.team] > 0;
  }
  function foulPfiff(sp, t, o) {
    const b = sp.ball, hatteBall = b.owner === o;
    const hinten = Math.sin(o.a) * t.slideX + Math.cos(o.a) * t.slideZ > 0.35;   // in Laufrichtung des Gefoulten = von hinten
    const ballWeit = !hatteBall && Math.hypot(b.x - o.x, b.z - o.z) > 2.2;
    const s = sgn(o.team);
    const letzter = hatteBall && Math.abs(s * L - o.x) < 14 && !sp.spieler.some(q => q.team === t.team && q !== t && q.rolle !== "tw" && dabei(q) && s * (q.x - o.x) > 0);
    const leon = !!t.leonSlide;
    let karte = null;
    if (hinten && letzter && Math.random() < 0.5) karte = "rot";
    else if ((hinten || ballWeit) && (leon || Math.random() < 0.55)) karte = "gelb";
    if (foulRegel && foulRegel.karte !== undefined) karte = foulRegel.karte;
    if (karte === "gelb" && t.gelb > 0) karte = "gelbrot";
    if ((karte === "rot" || karte === "gelbrot") && sp.platzverweis[t.team]) karte = t.gelb > 0 ? "warnung" : "gelb";   // höchstens ein Platzverweis pro Team
    umfallen(sp, o, t, true);
    const straf = imStrafraum(o.x, o.z, t.team);
    sp.phase = "foul"; sp.phaseT = 0; sp.foulSperre = 8; sp.zeitlupe = 1;
    b.schuss = null; b.pass = null; b.super = null; b.kurve = null;
    sp.stat.fouls[t.team]++;
    if (!leon && sp.kiFoul && sp.kiFoul.rest[t.team] > 0) { sp.kiFoul.rest[t.team]--; if (t.team === 1) sp.kiFoul.zeiten.shift(); }
    sp.foul = { t, o, x: o.x, z: o.z, karte, gezeigt: false, ende: karte ? 4.2 : 2.1, straf };
    sp.spieler.forEach(p => { p.foulAbsicht = false; });
    sfx("pfiff"); setTimeout(() => sfx("pfiff"), 230);
    gross(straf ? "Elfmeter! 😮" : "Foul! 😮", 1300, true);
    const g = TEAM[sp.gegner].kurz, fuer = o.team === 0 ? "LeonCity" : "die " + g, was = straf ? "Elfmeter" : "Freistoß";
    if (leon) reporter(`Pfiff! Das war ein Foul von ${t.name}. Erst den Ball spielen, dann klappt's! ${was} für ${fuer}.`, 3000);
    else if (o.team === 0) reporter(`Pfiff! Foul an ${o.name}! ${was} für LeonCity!${o.art === "leon" ? " Aufstehen, Leon – alles gut!" : ""}`, 2800);
    else reporter(`Pfiff! Foul von ${werIst(t)}. ${was} für ${fuer}.`, 2600);
    if (welt && welt.foul) welt.foul(sp.foul);
  }
  let karteTimer = 0;
  function karteZeigen(sp, F) {
    const t = F.t, k = F.karte, team = t.team;
    if (k === "warnung") { reporter(`Schiri Frida: „Letzte Warnung, ${werIst(t)}! Jetzt schön fair bleiben!“`, 2800); return; }
    if (k === "gelb" || k === "gelbrot") { t.gelb++; if (k === "gelb") sp.karten[team].gelb++; }
    if (k === "rot" || k === "gelbrot") { t.rot = true; sp.karten[team].rot++; sp.platzverweis[team] = 1; sp.stat.platzverweis[team]++; }
    sp.stat.karten.push({ team, wer: werIst(t), karte: k });
    sp.schiri.karte = k; sp.schiri.kT = 2.5;
    sfx(k === "gelb" ? "pfiff" : "falsch");
    const rot = k !== "gelb";
    el.kartei.querySelector(".fb-kk").innerHTML = k === "gelbrot" ? '<i></i><i class="r zwei"></i>' : rot ? '<i class="r"></i>' : "<i></i>";
    el.kartei.querySelector("b").textContent = k === "gelb" ? "GELBE KARTE" : k === "rot" ? "ROTE KARTE" : "GELB-ROT";
    el.kartei.querySelector("small").textContent = `für ${werIst(t)}${t.team === 1 ? " (" + TEAM[sp.gegner].kurz + ")" : ""}`;
    el.kartei.classList.toggle("rot", rot); el.kartei.classList.remove("an"); void el.kartei.offsetWidth; el.kartei.classList.add("an");
    clearTimeout(karteTimer); karteTimer = setTimeout(() => el.kartei.classList.remove("an"), 2600);
    clearTimeout(grossTimer); el.gross.classList.remove("an");
    tafel(); blaseWeg();
    if (!rot) { setTimeout(() => { if (spiel === sp) reporter(t.art === "leon" ? "Gelbe Karte für Leon! Pass auf – noch eine, und du musst kurz raus!" : `Gelbe Karte für ${werIst(t)}. Schön fair bleiben!`, 2600); }, 2300); return; }
    platzverweis(sp, t);
  }
  function platzverweis(sp, t) {
    t.weg = true; t.slide = 0; t.hecht = 0; t.fsZiel = null;
    t.bank = { x: clamp(t.x, -L + 3, L - 3), z: (t.z >= 0 ? 1 : -1) * (B + 1.5) };
    const b = sp.ball; if (b.owner === t) { b.owner = null; }
    if (t.team === 0 && !sp.leonTw && sp.ctrl === t) {
      const neu = sp.spieler.filter(p => p.team === 0 && p.rolle !== "tw" && dabei(p)).sort((a, c) => dist(a, t) - dist(c, t))[0];
      if (neu) sp.ctrl = neu;
    }
    const txt = t.art === "leon" ? `Leon winkt und geht vom Platz – aber du spielst einfach als ${sp.ctrl.name} weiter! 💪`
      : t.team === 0 ? `${t.name} muss vom Platz und winkt – LeonCity spielt jetzt mit einem weniger. Ihr schafft das!` : `${werIst(t)} muss vom Platz und winkt fröhlich. Die ${TEAM[sp.gegner].kurz} sind nur noch zu dritt!`;
    setTimeout(() => { if (spiel === sp) reporter(txt, 3400); }, 2300);
    if (t.art === "leon") setTimeout(() => { if (spiel === sp) mama("Alles gut, mein Schatz! Jetzt zeigst du's als " + sp.ctrl.name + "! 💛", 2800); }, 5900);
  }
  function standardStart(sp) {
    const F = sp.foul; sp.foul = null;
    sp.spieler.forEach(p => { if (p.fall > 0) { p.fall = 0; p.auf = 0.05; } });
    if (F.straf) { elferEinzel(sp, F.o.team, F.o); return; }
    freistossStart(sp, F.o.team, F.x, F.z);
  }
  // Schiedsrichterin Frida läuft mit, zum Foul hin und zeigt die Karte
  function schiriSchritt(sp, dt) {
    const S = sp.schiri, b = sp.ball; if (!S) return;
    let tx, tz, v = 4.4, bx = b.x, bz = b.z;
    if (sp.phase === "foul" && sp.foul) { const F = sp.foul; tx = F.x + (F.x > 0 ? -0.9 : 0.9); tz = F.z + (F.z > 0 ? -1.5 : 1.5); v = 6.8; bx = F.t.x; bz = F.t.z; }
    else if (sp.phase === "fs" && sp.fs && sp.spray && sp.fs.phase === "aufbau" && sp.fs.t < 1.75) {   // zur Mauer laufen und die Linie sprühen
      const R = sp.spray, k = clamp((sp.fs.t - 0.55) / 1.15, 0, 1);
      tx = lerp(R.ax, R.bx, k) - R.ux * 0.55; tz = lerp(R.az, R.bz, k) - R.uz * 0.55; v = sp.fs.t < 0.55 ? 9 : 4;
      bx = tx + R.ux; bz = tz + R.uz;
    }
    else if (sp.phase === "fs" && sp.fs) { const F = sp.fs; tx = F.x + F.u.x * 1.6 - F.u.z * 2.6; tz = F.z + F.u.z * 1.6 + F.u.x * 2.6; v = 6; }
    else { tx = clamp(b.x * 0.8, -L + 4, L - 4); tz = clamp(b.z + (b.z > 0 ? -3.6 : 3.6), -B + 1, B - 1); }
    tz = clamp(tz, -B + 0.5, B - 0.5); tx = clamp(tx, -L + 1, L - 1);
    const dx = tx - S.x, dz = tz - S.z, d = Math.hypot(dx, dz), sv = d > 0.25 ? Math.min(v, d * 2.4) : 0;
    const k = Math.min(1, dt * 6); S.vx += ((d > 0.01 ? dx / d * sv : 0) - S.vx) * k; S.vz += ((d > 0.01 ? dz / d * sv : 0) - S.vz) * k;
    S.x += S.vx * dt; S.z += S.vz * dt; S.rennt = Math.hypot(S.vx, S.vz);
    const soll = S.rennt > 0.8 ? Math.atan2(S.vx, S.vz) : Math.atan2(bx - S.x, bz - S.z);
    let dr = soll - S.a; while (dr > Math.PI) dr -= TAU; while (dr < -Math.PI) dr += TAU; S.a += dr * Math.min(1, dt * 8);
    S.kT = Math.max(0, S.kT - dt); if (S.kT <= 0) S.karte = null;
    S.spray = !!(sp.phase === "fs" && sp.fs && sp.spray && sp.fs.phase === "aufbau" && sp.fs.t > 0.5 && sp.fs.t < 1.75);
  }

  // ---------- Freistoß ----------
  function freistossStart(sp, team, fx, fz) {
    const s = sgn(team), gx = s * L, b = sp.ball, P = sp.spieler;
    const x = clamp(fx, -L + 1.5, L - 1.5), z = clamp(fz, -B + 1, B - 1);
    const dx = gx - x, dz = -z, d = Math.max(1, Math.hypot(dx, dz)), ux = dx / d, uz = dz / d;
    b.owner = null; b.x = x; b.z = z; b.y = 0; b.vx = b.vz = b.vy = 0; b.schuss = b.pass = b.super = b.kurve = null; b.letzter = null; b.team = team; b.letzterSchuss = null;
    const feld = t => P.filter(p => p.team === t && p.rolle !== "tw" && dabei(p));
    const leon = leonVon(sp);
    let schuetze = team === 0 ? (sp.leonTw ? P[1] : (dabei(leon) ? leon : sp.ctrl)) : feld(1).sort((a, c) => dist(a, b) - dist(c, b))[0];
    if (!schuetze || !dabei(schuetze) || schuetze.rolle === "tw") schuetze = feld(team)[0];
    const ziele = new Map();
    const setze = (p, px, pz, bx, bz) => { const qx = clamp(px, -L + 0.6, L - 0.6), qz = clamp(pz, -B + 0.5, B - 0.5); ziele.set(p, { x: qx, z: qz, a: Math.atan2(bx - qx, bz - qz) }); };
    const seitA = (z * s >= 0 ? -1 : 1);   // Anlauf schräg von der Seite
    setze(schuetze, x - ux * 2.5 - uz * seitA * 1.1, z - uz * 2.5 + ux * seitA * 1.1, x, z);
    // Mauer: zwischen Ball und kurzem Pfosten, gut 3 m vor dem Ball (2–3 Spieler, je nach Abstand)
    const verteid = feld(1 - team).sort((a, c) => dist(a, b) - dist(c, b));
    const nM = Math.max(1, Math.min(verteid.length, d < 12.5 ? 3 : 2));
    const zp = clamp(z * 0.3, -GW / 2 + 0.7, GW / 2 - 0.7), mdx = gx - x, mdz = zp - z, md = Math.max(1, Math.hypot(mdx, mdz)), mux = mdx / md, muz = mdz / md;
    const A = Math.min(3.3, d * 0.4), wx = x + mux * A, wz = z + muz * A;
    const mauer = [];
    for (let i = 0; i < nM && i < verteid.length; i++) { const q = verteid[i], o = (i - (nM - 1) / 2) * 0.58; setze(q, wx - muz * o, wz + mux * o, x, z); mauer.push(q); }
    verteid.slice(nM).forEach((q, i) => setze(q, gx - s * 2.8, (i % 2 ? 1 : -1) * 2.1, x, z));
    feld(team).filter(p => p !== schuetze).forEach((p, i) => setze(p, gx - s * (4.2 + i * 0.9), (i % 2 ? -1 : 1) * (2.7 - i * 0.5), gx, 0));
    const twD = torwart(sp, 1 - team), twO = torwart(sp, team);
    setze(twD, gx - s * 0.55, clamp(-(zp >= 0 ? 1 : -1) * 0.55 + z * 0.06, -1.5, 1.5), x, z);
    setze(twO, -gx + s * 0.8, 0, x, z);
    P.forEach(p => { p.fsZiel = p.weg ? null : ziele.get(p) || null; p.slide = 0; p.hecht = 0; p.tauch = 0; p.tauchVor = 0; p.stun = 0; p.cd = 0; p.halte = 0; p.foulAbsicht = false; });
    const fs = { team, x, z, gx, u: { x: ux, z: uz }, d, schuetze, mauer, t: 0, phase: "aufbau", zielZ: zp >= 0 ? -1.75 : 1.75, zielY: 1.5, effet: 0, kraft: 0, laden: false, basis: null,
      nSeite: 1, zAchse: { x: 1, y: 0 }, direkt: d < 17, pass: false };
    const hb = (nM - 1) / 2 * 0.58 + 0.6, lx = wx - mux * 0.8, lz = wz - muz * 0.8;   // Sprühlinie knapp vor der Mauer
    sp.spray = { ax: lx + muz * hb, az: lz - mux * hb, bx: lx - muz * hb, bz: lz + mux * hb, ballX: x, ballZ: z, ux: mux, uz: muz, k: 0, aus: 0 };
    sp.fs = fs; sp.phase = "fs"; sp.phaseT = 0; sp.mauer = mauer;
    if (team === 0 && !sp.leonTw) sp.ctrl = schuetze;
    if (welt && welt.freistoss) welt.freistoss(fs);
    if (team === 0) reporter(sp.leonTw ? `Freistoß für LeonCity! ${schuetze.name} schießt – und du zielst, Leon!` : fs.direkt ? "Freistoß für LeonCity! Die Mauer steht. Zirkel ihn rein, Leon!" : "Freistoß für LeonCity! Schieß aufs Tor – oder tipp kurz für einen Pass!", 2600);
    else reporter(`Freistoß für die ${TEAM[sp.gegner].kurz}. LeonCity stellt die Mauer!${sp.leonTw ? " Pass gut auf, Leon!" : ""}`, 2400);
  }
  // Flugbahn des Freistoßes: Kurve (Effet) in der Fläche, Bogen in der Höhe. Weicher geschossen = höherer Bogen.
  function fsBahn(sp, fs, kraftWert) {
    const s = sgn(fs.team), kr = kraftWert == null ? fs.kraft : kraftWert, x0 = fs.x, z0 = fs.z, x1 = s * (L + 0.6);
    const y1 = fs.zielY + Math.max(0, kr - 0.78) * 2.8, z1 = fs.zielZ;
    const dx = x1 - x0, dz = z1 - z0, d = Math.max(1, Math.hypot(dx, dz)), nx = -dz / d, nz = dx / d;
    const bogen = fs.effet * (fs.nSeite || 1) * clamp(d * 0.2, 0.9, 3.0);
    const cx = (x0 + x1) / 2 + nx * bogen, cz = clamp((z0 + z1) / 2 + nz * bogen, -B + 0.4, B - 0.4);
    const v = 10 + kr * 14, T = clamp(d * (1 + Math.abs(fs.effet) * 0.08) / v, 0.5, 2.1), arc = 0.35 + (1 - kr) * 2.2;
    return { x0, z0, y0: 0.11, x1, z1, y1, cx, cz, arc, T, team: fs.team, d, t: 0 };
  }
  function bahnPunkt(K, k, o) {
    const u = 1 - k;
    o.x = u * u * K.x0 + 2 * u * k * K.cx + k * k * K.x1; o.z = u * u * K.z0 + 2 * u * k * K.cz + k * k * K.z1;
    o.y = lerp(K.y0, K.y1, k) + Math.sin(k * Math.PI) * K.arc; return o;
  }
  const sprungHoehe = tau => tau > 0 && tau < 0.6 ? Math.sin(tau / 0.6 * Math.PI) * 0.5 : 0;
  const _bp = {};
  function bahnBlock(K, mauer) {   // Bahn-Anteil (0..1), an dem der Ball an die Mauer prallt, sonst -1
    for (let i = 1; i <= 60; i++) {
      const k = i / 60; bahnPunkt(K, k, _bp); const tau = k * K.T - 0.12;
      for (const m of mauer) if (!m.weg && Math.hypot(_bp.x - m.x, _bp.z - m.z) < 0.42 && _bp.y < MAUER_H + sprungHoehe(tau)) return k;
    }
    return -1;
  }
  const fsAktiv = () => zustand === "spiel" && !!spiel && spiel.phase === "fs" && !!spiel.fs && spiel.fs.team === 0 && spiel.fs.phase === "zielen" && !elfer;
  const feldBild = (x, y, z) => !welt ? null : welt.zweiD ? (welt.feld ? welt.feld(x, z) : null) : welt.proj(x, y, z);
  function fsSchritt(sp, dt) {
    const fs = sp.fs, P = sp.spieler; fs.t += dt;
    P.forEach(p => {
      if (p.weg || kannNicht(p)) return;
      const Z = p.fsZiel;
      if (!Z) { lenke(p, 0, 0, dt); return; }
      if (fs.phase === "anlauf" && p === fs.schuetze) return;
      zieleBewegung(p, Z.x, Z.z, 7, dt);
      if (dist(p, Z) < 0.6) blick(p, Math.sin(Z.a), Math.cos(Z.a), dt, 8);
    });
    if (fs.phase === "aufbau") {
      if (sp.spray) sp.spray.k = clamp((fs.t - 0.55) / 1.15, 0, 1);
      if (fs.t > 1.95) {
        P.forEach(p => { const Z = p.fsZiel; if (Z && !p.weg) { p.x = Z.x; p.z = Z.z; p.a = Z.a; p.vx = p.vz = 0; p.fall = 0; p.auf = 0; p.slide = 0; } });
        fs.phase = fs.team === 0 ? "zielen" : "ki"; fs.t = 0;
        if (fs.team === 0) { blaseWeg(); rsRuhe(); }
      }
    } else if (fs.phase === "zielen") {
      // Bildschirm-Richtung des Tores (für Stick und Kurve passend zur Kamera)
      const p0 = feldBild(fs.gx, 1, 0), p1 = feldBild(fs.gx, 1, 1);
      if (p0 && p1) { const vx = p1.x - p0.x, vy = p1.y - p0.y, l = Math.hypot(vx, vy); if (l > 0.5) fs.zAchse = { x: vx / l, y: vy / l }; }
      fs.nSeite = Math.sign(fs.u.x * fs.zAchse.x) || 1;   // Kurve: ⤻ biegt den Ball auf dem Bildschirm nach rechts
      if (fs.laden) fs.kraft = Math.min(1, fs.kraft + dt / 1.1);
      // linker Stick / Tasten verschieben den Zielpunkt
      const sx = clamp(ein.x + ein.tx + ein.px, -1, 1), sy = clamp(ein.y + ein.ty + ein.py, -1, 1);
      if (Math.abs(sx) + Math.abs(sy) > 0.1 && !fs.basis) {
        fs.zielZ = clamp(fs.zielZ + (sx * fs.zAchse.x - sy * fs.zAchse.y) * 2.6 * dt, -ZMAX, ZMAX);
        if (!welt || !welt.zweiD) fs.zielY = clamp(fs.zielY + sy * 1.5 * dt, 0.15, GH + 0.9);
      }
    } else if (fs.phase === "ki") {
      if (fs.t > 1.0) fsKi(sp, fs);
    } else if (fs.phase === "anlauf") {
      const S = fs.schuetze, TA = 0.75, k = clamp(fs.t / TA, 0, 1), e = k * k * (1.6 - 0.6 * k), ax = S.x, az = S.z;   // Anlauf: schräg, wird schneller
      const zx = fs.x - fs.u.x * 0.45, zz = fs.z - fs.u.z * 0.45;
      S.x = lerp(fs.start.x, zx, e); S.z = lerp(fs.start.z, zz, e);
      S.vx = (S.x - ax) / Math.max(dt, 0.001); S.vz = (S.z - az) / Math.max(dt, 0.001);
      blick(S, lerp(zx - fs.start.x, fs.u.x, k), lerp(zz - fs.start.z, fs.u.z, k), dt, 14);
      if (fs.t >= TA - 0.12 && !fs.kickGezeigt) { fs.kickGezeigt = true; S.kickSchon = true; if (welt && welt.kick) welt.kick(S); }   // Ausholen schon vor dem Treffen
      if (fs.t >= TA) { S.vx = S.vz = 0; fsSchuss(sp, fs); }
    }
  }
  function fsAnlauf(sp, fs) {
    fs.phase = "anlauf"; fs.t = 0; fs.laden = false; fs.basis = null; fs.start = { x: fs.schuetze.x, z: fs.schuetze.z };
    if (fs.team === 0) sfx("tap");
  }
  function fsLaden() { if (!fsAktiv()) return; const fs = spiel.fs; fs.laden = true; fs.kraft = 0; fs.basis = { z: fs.zielZ, y: fs.zielY }; }
  function fsStick() {
    const fs = spiel && spiel.fs; if (!fs || !fs.basis || !fsAktiv()) return;
    const A = fs.zAchse, sx = ein.ax, sy = -ein.ay;
    fs.zielZ = clamp(fs.basis.z + (sx * A.x + sy * A.y) * 2.8, -ZMAX, ZMAX);
    if (!welt || !welt.zweiD) fs.zielY = clamp(fs.basis.y + ein.ay * 1.5, 0.15, GH + 0.9);
  }
  function fsLos(ausfuehren, tipp) {
    if (!fsAktiv()) return;
    const fs = spiel.fs; fs.laden = false; fs.basis = null;
    if (!ausfuehren) { fs.kraft = 0; return; }
    if (tipp) { fsPassen(); return; }
    fs.kraft = Math.max(0.12, fs.kraft); fsAnlauf(spiel, fs);
  }
  function fsEffet(r) { if (!fsAktiv()) return; const fs = spiel.fs; fs.effet = clamp(Math.round((fs.effet + r * 0.5) * 2) / 2, -1, 1); sfx("tap"); }
  function fsPassen() { if (!fsAktiv()) return; const fs = spiel.fs; fs.pass = true; fsAnlauf(spiel, fs); }
  function fsZielBildschirm(sx, sy) {
    if (!fsAktiv() || !welt || !welt.torPunkt) return;
    const fs = spiel.fs, P = welt.torPunkt(sx, sy, fs.gx); if (!P) return;
    fs.zielZ = clamp(P.z, -ZMAX, ZMAX); if (P.y != null) fs.zielY = clamp(P.y, 0.15, GH + 0.9);
    if (fs.basis) { fs.basis.z = fs.zielZ; fs.basis.y = fs.zielY; }
  }
  function fsKi(sp, fs) {
    if (fs.d > 16) fs.pass = true;
    else {
      const fehler = [0.55, 0.4, 0.3][sp.runde];
      for (let i = 0; i < 8; i++) {
        fs.zielZ = (Math.random() < 0.5 ? -1 : 1) * rnd(0.9, 2.1); fs.zielY = rnd(0.7, 1.75); fs.effet = rnd(-1, 1); fs.kraft = rnd(0.32, 0.75);
        if (bahnBlock(fsBahn(sp, fs), fs.mauer) < 0 && Math.random() > 0.15) break;
      }
      fs.zielZ += rnd(-1, 1) * fehler;
    }
    fsAnlauf(sp, fs);
  }
  function fsSchuss(sp, fs) {
    const S = fs.schuetze, b = sp.ball;
    sp.phase = "lauf"; sp.phaseT = 0; sp.fs = null;
    sp.spieler.forEach(p => { p.fsZiel = null; });
    S.a = Math.atan2(fs.u.x, fs.u.z);
    if (fs.pass) {
      sp.mauer = null;
      passe(sp, S, passZiel(sp, S, fs.u.x, fs.u.z));
      if (welt && welt.weich) welt.weich("spiel");
      return;
    }
    const K = fsBahn(sp, fs), tw = torwart(sp, 1 - fs.team);
    kick(sp, S, 0, 0, 0);
    b.x = K.x0; b.z = K.z0; b.y = K.y0;
    const imTor = Math.abs(K.z1) < GW / 2 - 0.12 && K.y1 < GH - 0.1 && K.y1 > 0;
    const manuell = fs.team === 1 && sp.leonTw;
    let halten = false;
    if (imTor && !manuell) {
      if (fs.team === 0) {
        const weit = Math.abs(K.z1 - tw.z), hochS = K.y1 > 1.35, ecke = Math.abs(K.z1) > GW / 2 - 0.8;
        halten = Math.random() < clamp(0.6 - weit * 0.16 - (hochS ? 0.1 : 0) - (ecke && hochS ? 0.12 : 0) + (K.d > 13 ? 0.12 : 0) + (K.d > 18 ? 0.15 : 0) + sp.runde * 0.04 - Math.abs(fs.effet) * 0.05, 0.06, 0.8);
      } else halten = Math.random() < clamp(sp.k.hueHalten * 0.85, 0.3, 0.8);
    }
    if (fsRegel && fsRegel.halten != null) halten = !!fsRegel.halten;
    K.halten = halten; b.kurve = K;
    b.schuss = { team: fs.team, zielZ: K.z1, zielY: K.y1, halten, daneben: !imTor, power: fs.kraft, fs: true, manuell };
    if (manuell) b.schuss.marke = { z: K.z1, y: clamp(K.y1, 0.2, 2.4) };
    b.letzterSchuss = b.schuss; sp.schuesse[fs.team]++; sp.stat.schuss[fs.team]++; sp.stat.freistoss[fs.team]++;
    fs.mauer.forEach(m => { m.sprungT = -0.12; m.mauerT = 1.0; });
    sp.mauerBis = 2.5;
    if (welt && welt.fsSchuss) welt.fsSchuss(fs.team);
    if (fs.team === 0 && Math.random() < 0.7) reporter(["Der Freistoß … über die Mauer?!", "Angelaufen – geschossen!", "Jetzt wird's spannend!"][rint(3)], 1500);
  }
  function mauerAbpraller(sp, b, m) {
    const K = b.kurve, s = sgn(K.team);
    b.kurve = null; b.schuss = null; b.letzterSchuss = null;
    b.vx = -s * rnd(3, 6); b.vz = rnd(-3.5, 3.5); b.vy = 2.6; b.letzter = m; b.team = m.team;
    sp.stat.mauer++; sfx("boing");
    reporter(K.team === 0 ? ["An die Mauer! Nochmal probieren – höher oder mit Kurve!", "Die Mauer springt und blockt!"][rint(2)] : "Die Mauer hält! Stark, LeonCity!", 2000);
  }
  function vorbei(sp, K) {
    const b = sp.ball, tw = torwart(sp, 1 - K.team);
    b.kurve = null; b.schuss = null;
    b.owner = tw; b.letzter = tw; b.team = tw.team; tw.halte = 0; b.vx = b.vz = b.vy = 0;
    if (K.team === 0) reporter(["Knapp vorbei! Fast drin!", "Uii – ganz knapp!", "Drüber! Nächstes Mal etwas weniger fest."][K.y1 > GH ? 2 : rint(2)], 2000);
    else reporter("Vorbei! Glück gehabt, LeonCity!", 1800);
  }
  // ---------- Elfmeter mitten im Spiel (Foul im Strafraum) ----------
  function elferEinzel(sp, team, opfer) {
    zustand = "spiel";
    const leon = leonVon(sp);
    sp.elferSchuetze = team === 0 ? (sp.leonTw ? (dabei(sp.spieler[1]) ? sp.spieler[1] : null) : (dabei(leon) ? leon : sp.ctrl)) : (opfer && dabei(opfer) && opfer.rolle !== "tw" ? opfer : null);
    elfer = { tore: [[], []], wer: team, phase: "wahl", t: 0, wahl: null, tw: null, treffer: false, fertig: false, einzel: true };
    modus("elfer"); blaseWeg(); el.punkte.style.display = "none";
    gross("ELFMETER!", 1500, true);
    elferAufbau();
  }
  function elferEinzelEnde() {
    const e = elfer, sp = spiel; elfer = null; el.punkte.style.display = "";
    const team = e.wer, schuetze = sp.elferSchuetze; sp.elferSchuetze = null; sp.mauer = null;
    if (e.treffer) {
      sp.tore[team]++; sp.stat.elferTore[team]++;
      sp.torschuetzen.push({ team, name: team === 0 && schuetze ? schuetze.name : "", super: false });
      aufstellen(sp, 1 - team);
      reporter(team === 0 ? "Elfmeter verwandelt! Anstoß für die Gäste." : "Der Elfmeter war drin. Anstoß für LeonCity – weiter geht's!", 2200);
    } else {
      aufstellen(sp, 1 - team);
      const b = sp.ball, tw = torwart(sp, 1 - team);
      b.owner = tw; b.letzter = tw; b.team = tw.team; tw.halte = 0;
      if (team === 1 && sp.leonTw) sp.stat.gehalten[0]++;
      reporter(team === 0 ? "Nicht drin – aber weiter geht's!" : "Gehalten! LeonCity hat den Ball!", 2000);
    }
    modus("spiel"); tafel();
    if (welt) welt.kamera("spiel");
  }

  // ---------- Eingaben ----------
  const aktiv = () => zustand === "spiel" && !!spiel && spiel.phase === "lauf" && !elfer;
  // Laufrichtung (Welt): linker Stick oder WASD; nur Pfeile = auch laufen
  function laufWelt() {
    const keinWasd = !ein.tx && !ein.ty;
    return weltRichtung(clamp(ein.x + ein.tx + (keinWasd ? ein.px : 0), -1, 1), clamp(ein.y + ein.ty + (keinWasd ? ein.py : 0), -1, 1));
  }
  // Zielrichtung (Welt, Länge 1) oder null: rechter Stick, Pfeiltasten oder Maus
  function zielWelt() {
    if (ein.an && ein.max >= 0.35) return einheit(weltRichtung(ein.lx, ein.ly));
    if (ein.px || ein.py) return einheit(weltRichtung(ein.px, ein.py));
    if (ein.maus && zeitT - ein.maus.t < 4 && welt && welt.boden && spiel && spiel.ctrl) {
      const g = welt.boden(ein.maus.x, ein.maus.y), c = spiel.ctrl;
      if (g) return einheit({ x: g.x - c.x, z: g.z - c.z });
    }
    return null;
  }
  function aktionTipp() {   // rechter Stick kurz angetippt
    if (!aktiv()) return;
    const sp = spiel, c = sp.ctrl, hat = sp.ball.owner === c;
    if (sp.leonTw) { if (hat) abwurf(sp, c, null, 0.5); else fangen(); return; }
    if (hat) passeRichtung(sp, c); else spielerWechsel(sp);
  }
  function aktionZiel(w, power) {   // rechter Stick gezogen und losgelassen
    if (!aktiv() || !w) return;
    const sp = spiel, c = sp.ctrl;
    if (sp.ball.owner !== c) return;
    if (sp.leonTw) abwurf(sp, c, w, power); else schussRichtung(sp, c, w, power);
  }
  function stickSofort(w) {   // rechter Stick ohne Ball weit gezogen
    if (!aktiv() || !w) return false;
    const sp = spiel, c = sp.ctrl;
    return sp.leonTw ? hechtsprung(sp, c, w) : graetsche(sp, c, w);
  }
  function knopfAktion(n) {
    if (fsAktiv()) { if (n === 2) fsEffet(-1); else if (n === 3) fsEffet(1); else if (n === 4) fsPassen(); return; }
    if (!aktiv()) return;
    const sp = spiel, c = sp.ctrl, b = sp.ball, hat = b.owner === c;
    const knopfEl = [null, el.a1, el.a2, el.a3, el.a4][n];
    if (sp.leonTw) {
      if (n === 2) { const lw = einheit(laufWelt()); if (!hechtsprung(sp, c, lw && Math.hypot(ein.x + ein.tx, ein.y + ein.ty) > 0.2 ? lw : null)) wackel(knopfEl); }
      else if (n === 3) fangen();
      else if (n === 4) { if (hat) abwurf(sp, c, zielWelt(), 0.5); else wackel(knopfEl); }
      return;
    }
    if (n === 2) { const lw = laufWelt(); if (hat || !graetsche(sp, c, Math.hypot(lw.x, lw.z) > 0.2 ? einheit(lw) : null)) wackel(knopfEl); }
    else if (n === 3) { if (hat) heber(sp, c, zielWelt() || (Math.hypot(laufWelt().x, laufWelt().z) > 0.2 ? einheit(laufWelt()) : null)); else wackel(knopfEl); }
    else if (n === 4) {
      if (sp.superL < 1) { wackel(knopfEl); if (!sp.gesagt.superLeer) { sp.gesagt.superLeer = 1; reporter("Die goldene Leiste füllt sich mit Pässen, Ballgewinnen und mit der Zeit!", 2600); } }
      else if (!hat) { wackel(knopfEl); reporter("Erst den Ball holen – dann der Superschuss! 🔥", 1800); }
      else superschuss(sp, c, zielWelt() || (Math.hypot(laufWelt().x, laufWelt().z) > 0.2 ? einheit(laufWelt()) : null));
    }
  }
  function passeRichtung(sp, c) {
    const w = laufWelt(), l = Math.hypot(w.x, w.z);
    const fx = l > 0.2 ? w.x / l : Math.sin(c.a), fz = l > 0.2 ? w.z / l : Math.cos(c.a);
    passe(sp, c, passZiel(sp, c, fx, fz));
  }
  function knopfPass() {
    if (!aktiv()) return;
    const sp = spiel, c = sp.ctrl, hat = sp.ball.owner === c;
    if (sp.leonTw) { if (hat) abwurf(sp, c, null, 0.5); return; }
    if (hat) passeRichtung(sp, c); else spielerWechsel(sp);
  }
  function schussAn() {
    if (fsAktiv()) { ein.fsTaste = true; fsLaden(); return; }
    if (!aktiv()) return;
    if (spiel.leonTw && spiel.ball.owner !== spiel.ctrl) { fangen(); return; }
    ein.schuss = true; ein.schussT = 0;
  }
  function schussLos() {
    if (!ein.schuss) return;
    ein.schuss = false;
    if (!aktiv()) return;
    const sp = spiel, c = sp.ctrl; if (!c || sp.ball.owner !== c) return;
    const kr = clamp((ein.schussT - 0.08) / 0.8, 0, 1), w = zielWelt();
    if (sp.leonTw) { abwurf(sp, c, w || einheit(laufWelt()), Math.max(0.3, kr)); return; }
    if (w) schussRichtung(sp, c, w, kr); else schiessenLeon(sp, c, kr);
  }

  // ---------- KI ----------
  function kiSpieler(sp, p, dt) {
    if (p.slide > 0 || p.fall > 0 || p.weg) return;
    if (p.auf > 0 || p.mauerT > 0) { lenke(p, 0, 0, dt); return; }
    const b = sp.ball, k = sp.k, s = sgn(p.team);
    const vMax = (p.team === 0 ? (sp.leonTw ? 5.45 : 5.4) : k.speed) * (p.sprint > 0 ? 1.3 : 1) * (p.stun > 0 ? 0.35 : 1);
    const twB = twHaelt(sp);
    if (twB && twB.team !== p.team) {   // Torwart hält den Ball: zurück, Abstand halten, zuschauen
      const q = abstandPunkt(twB, p.x, p.z);
      zieleBewegung(p, q.x, q.z, vMax * 0.85, dt); if (dist(p, q) < 0.4) blick(p, twB.x - p.x, twB.z - p.z, dt, 6);
      return;
    }
    if (b.owner === p) {   // mit Ball
      const gx = s * L, dx = gx - p.x, dz = -p.z, d = Math.hypot(dx, dz);
      p.halte += dt;
      let gegner = null, gd = 99; sp.spieler.forEach(o => { if (o.team !== p.team && o.rolle !== "tw" && o.fall <= 0 && !o.weg) { const dd = dist(o, p); if (dd < gd) { gd = dd; gegner = o; } } });
      if (p.halte > 0.35) {
        if (d < 5.5 || (d < k.schussR && Math.random() < k.schussRate * dt * (p.team === 0 ? 1.4 : 1))) { schiesse(sp, p, rnd(0.45, 0.95), null, p.team === 0 ? 0.6 : k.fehler); return; }
        if (gd < 1.8 && Math.random() < (p.team === 0 ? 1.6 : k.passRate) * dt * 2) { const z = passZiel(sp, p, dx / d, dz / d); if (z && freiheit(sp, z) > 2) { passe(sp, p, z); return; } }
      }
      // dribbeln: Richtung Tor, Gegnern seitlich ausweichen
      let mx = dx / d, mz = dz / d;
      if (gegner && gd < 3) {
        const px = -mz, pz = mx, seite = ((p.x - gegner.x) * px + (p.z - gegner.z) * pz) >= 0 ? 1 : -1, kk = 0.9 * (3 - gd) / 3;
        mx += px * seite * kk; mz += pz * seite * kk;
      }
      if (Math.abs(p.z) > B - 1.8) mz -= Math.sign(p.z) * 0.6;
      { const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; }
      lenke(p, mx * vMax * 0.84, mz * vMax * 0.84, dt);
      return;
    }
    // ohne Ball
    const team = sp.spieler.filter(o => o.team === p.team && o.rolle !== "tw" && !o.weg);
    const vorhersage = { x: b.x + b.vx * 0.3, z: b.z + b.vz * 0.3 };
    if (p.erwartet > 0 && b.pass && b.pass.ziel === p) {   // Pass annehmen: dem Ball entgegen
      zieleBewegung(p, b.x + b.vx * 0.15, b.z + b.vz * 0.15, vMax, dt, false); return;
    }
    const eigenBesitz = b.owner && b.owner.team === p.team;
    if (!eigenBesitz) {
      // Wer jagt den Ball? Der Nächste im Team (bei Team 0 ist der Nächste meist Leons Spieler)
      const naechste = team.slice().sort((a, c) => dist(a, vorhersage) - dist(c, vorhersage));
      if (naechste[0] === p) {
        // selten und fair: Grätsche, wenn der Ballführende nah ist
        const o = b.owner, KF = sp.kiFoul;
        if (p.team === 1 && KF && KF.rest[1] > 0 && KF.zeiten.length && SPIELZEIT - sp.rest > KF.zeiten[0] && sp.foulSperre <= 0 && o && o.team === 0 && o.rolle !== "tw" && o.fall <= 0 && !o.weg && p.graetschCd <= 0) {
          const d = dist(p, o);   // ab und zu foulen die Gegner (1–3 Mal pro Spiel): Grätsche an den Mann
          if (d > 0.8 && d < 2.5 && Math.random() < 3 * dt) {
            p.foulAbsicht = true;
            if (graetsche(sp, p, einheit({ x: o.x + o.vx * 0.22 - p.x, z: o.z + o.vz * 0.22 - p.z }))) return;
            p.foulAbsicht = false;
          }
        }
        if (o && o.team !== p.team && o.rolle !== "tw" && o.fall <= 0 && p.graetschCd <= 0 && sp.graetschGlobal[p.team] <= 0) {
          const d = dist(p, o), rate = p.team === 1 ? [0.25, 0.4, 0.45][sp.runde] : (sp.leonTw ? 0.6 : 0.4);
          if (d > 0.9 && d < 2.1 && Math.random() < rate * dt) {
            if (graetsche(sp, p, einheit({ x: o.x + o.vx * 0.25 - p.x, z: o.z + o.vz * 0.25 - p.z }))) { sp.graetschGlobal[p.team] = p.team === 1 ? [10, 8, 6][sp.runde] : 6; return; }
          }
        }
        zieleBewegung(p, vorhersage.x, vorhersage.z, vMax, dt, false); return;
      }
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
      if (!p.halteZiel) p.halteZiel = rnd(1.5, 2.5);   // in Ruhe abwerfen, nach 1,5–2,5 s
      if (p.halte > p.halteZiel) { p.halteZiel = 0; let best = null, bw = -1e9; sp.spieler.forEach(c => { if (c.team === p.team && c !== p && !c.weg) { const w = Math.min(4, freiheit(sp, c)) + c.x * s * 0.05; if (w > bw) { bw = w; best = c; } } }); passe(sp, p, best); }
      return;
    }
    const sch = b.schuss;
    if (sch && sch.team !== p.team && !b.owner) {   // Schuss kommt: hechten
      const ziel = sch.halten ? sch.zielZ - Math.sign(sch.zielZ - p.z) * Math.min(1.25, Math.abs(sch.zielZ - p.z) * 0.85) : lerp(p.z, sch.zielZ, sch.super ? 0.25 : 0.45);   // beim Hechten greifen die Hände weiter als der Körper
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
      let naechster = true; sp.spieler.forEach(o => { if (o !== p && !o.weg && dist(o, b) < dist(p, b) - 0.3) naechster = false; });
      if (naechster && Math.hypot(b.vx, b.vz) < 9) { zieleBewegung(p, b.x, b.z, v, dt, false); blick(p, b.x - p.x, b.z - p.z, dt); return; }
    }
    zieleBewegung(p, gx, clamp(b.z * 0.38, -1.9, 1.9), v, dt);
    blick(p, b.x - p.x, b.z - p.z, dt, 6);
  }
  // Torwart Leon: links laufen (oder von allein richtig stellen), mit Ball abwerfen
  function torwartSteuern(sp, c, lw, wl, sprintAn, dt) {
    const b = sp.ball;
    if (c.hecht > 0 || c.fall > 0) return;
    if (b.owner === c) {
      c.halte += dt; lenke(c, lw.x * 2.5, lw.z * 2.5, dt); blick(c, 1, wl > 0.15 ? lw.z : 0, dt, 8);
      if (c.halte > 3 && !sp.gesagt.abwurf) { sp.gesagt.abwurf = 1; reporter("Wirf den Ball zu einem Mitspieler! Rechts antippen oder „Abwurf“. 👐", 2800); }
      if (c.halte > 6) abwurf(sp, c, null, 0.5);   // Leon hat bequem Zeit, nach 6 s wirft er von allein
      return;
    }
    if (wl > 0.15) { const v = 5.4 * (sprintAn ? 1.25 : 1); lenke(c, lw.x * v, lw.z * v, dt); }
    else zieleBewegung(c, -L + 0.75, clamp(b.z * 0.38, -1.9, 1.9), 4.6, dt);
    blick(c, b.x - c.x, b.z - c.z, dt, 8);
  }

  // ---------- Ein Schritt der Simulation ----------
  function simSchritt(sp, dt) {
    const b = sp.ball, P = sp.spieler;
    sp.phaseT += dt;
    if (sp.phase === "anstoss") {
      P.forEach(p => { lenke(p, 0, 0, dt); });
      if (sp.phaseT > 1.1) { sp.phase = "lauf"; sp.phaseT = 0; sfx("pfiff"); }
    } else if (sp.phase === "tor") {
      P.forEach(p => { if (!kannNicht(p)) lenke(p, 0, 0, dt); if (p.jubel > 0) p.jubel += dt; });
      const J = sp.torJubel;
      if (J && J.p && J.p.team === J.team && !kannNicht(J.p) && sp.phaseT < 2.2) {   // Torschütze läuft jubelnd zur Eckfahne
        const s = sgn(J.team), tx = s * (L - 2.5), tz = J.p.z >= 0 ? B - 2 : -B + 2;
        zieleBewegung(J.p, tx, tz, 4.2, dt); blick(J.p, J.p.vx, J.p.vz, dt, 6);
      }
      if (sp.phaseT > 2.8) {
        if (sp.rest <= 0) { spielAbpfiff(); return; }
        aufstellen(sp, sp.anstossTeam);
        reporter(sp.anstossTeam === 0 ? "Anstoß für LeonCity FC!" : "Anstoß! Weiter geht's!", 1600);
      }
    } else if (sp.phase === "foul") {
      const F = sp.foul;
      P.forEach(p => { if (!kannNicht(p) && !p.weg) lenke(p, 0, 0, dt); });
      if (F.karte && !F.gezeigt && sp.phaseT > 1.2) { F.gezeigt = true; karteZeigen(sp, F); }
      if (sp.phaseT > F.ende) standardStart(sp);
    } else if (sp.phase === "fs") {
      fsSchritt(sp, dt);
    } else if (sp.phase === "lauf") {
      sp.rest -= dt; sp.foulSperre = Math.max(0, sp.foulSperre - dt);
      if (sp.mauer) { sp.mauerBis -= dt; if (sp.mauerBis <= 0 && !sp.ball.kurve) sp.mauer = null; }
      if (sp.spray) { sp.spray.aus += dt; if (sp.spray.aus > 4) sp.spray = null; }
      if (!sp.hinweis30 && sp.rest < 30) { sp.hinweis30 = true; reporter(sp.tore[0] > sp.tore[1] ? "Noch 30 Sekunden! LeonCity führt!" : sp.tore[0] === sp.tore[1] ? "Noch 30 Sekunden – wer schießt das Siegtor?" : sp.leonTw ? "Noch 30 Sekunden! Halt den Kasten sauber, Leon!" : "Noch 30 Sekunden! Gib alles, Leon!", 2600); }
      if (sp.rest <= 0) { sp.rest = 0; spielAbpfiff(); return; }
      sp.wechselSperre = Math.max(0, sp.wechselSperre - dt); sp.graetschGlobal[0] -= dt; sp.graetschGlobal[1] -= dt;
      superPlus(sp, dt * 0.0045);
      // Wen steuert Leon? Als Torwart immer den Torwart, sonst den Spieler am Ball
      const feld0 = P.filter(p => p.team === 0 && p.rolle !== "tw" && !p.weg);
      if (!sp.leonTw && sp.ctrl.weg && feld0.length) sp.ctrl = feld0[0];
      if (sp.leonTw) sp.ctrl = P[0];
      else if (b.owner && b.owner.team === 0 && b.owner.rolle !== "tw") sp.ctrl = b.owner;
      else if (sp.wechselSperre <= 0 && !kannNicht(sp.ctrl) && !(b.pass && b.pass.ziel.team === 0 && b.pass.ziel.rolle !== "tw")) {
        const vor = { x: b.x + b.vx * 0.25, z: b.z + b.vz * 0.25 };
        let best = sp.ctrl, bd = dist(sp.ctrl, vor) - 1.2;
        feld0.forEach(p => { const d = dist(p, vor); if (d < bd && !kannNicht(p)) { bd = d; best = p; } });
        sp.ctrl = best;
      }
      // Steuerung
      const c = sp.ctrl;
      if (ein.an) ein.t += dt;
      if (ein.schuss) ein.schussT += dt;
      const lw = laufWelt(); let wl = Math.hypot(lw.x, lw.z); if (wl > 1) { lw.x /= wl; lw.z /= wl; wl = 1; }
      const sprintAn = ein.sprint && !sp.pusteLeer && wl > 0.15 && !kannNicht(c);
      if (sprintAn) { sp.puste = Math.max(0, sp.puste - dt * 0.3); if (sp.puste <= 0) sp.pusteLeer = true; }
      else { sp.puste = Math.min(1, sp.puste + dt * 0.2); if (sp.puste > 0.3) sp.pusteLeer = false; }
      P.forEach(p => { p.sprintAn = false; }); c.sprintAn = sprintAn;
      if (sp.leonTw) torwartSteuern(sp, c, lw, wl, sprintAn, dt);
      else if (!kannNicht(c)) {
        if (c.auf > 0) lenke(c, 0, 0, dt);
        else {
          const vC = 6.1 * (sprintAn ? 1.33 : 1) * (b.owner === c ? 0.9 : 1) * (c.stun > 0 ? 0.4 : 1);
          lenke(c, lw.x * vC, lw.z * vC, dt);
          if (wl > 0.15) blick(c, lw.x, lw.z, dt, 16);
        }
      }
      P.forEach(p => { if (p === c || p.weg) return; if (p.rolle === "tw") kiTorwart(sp, p, dt); else kiSpieler(sp, p, dt); });
      // Zeitlupe: Superschuss, Freistoß von LeonCity, oder ein Schuss kommt auf Torwart Leon zu
      const zl = b.super ? 0.42 : (b.kurve && b.kurve.team === 0) ? 0.5 : (b.schuss && b.schuss.manuell && !b.owner) ? [0.5, 0.56, 0.62][sp.runde] : 1;
      sp.zeitlupe += (zl - sp.zeitlupe) * Math.min(1, dt * (zl < sp.zeitlupe ? 16 : 4));
    }
    if (sp.phase !== "lauf") sp.zeitlupe += (1 - sp.zeitlupe) * Math.min(1, dt * 3);
    schiriSchritt(sp, dt);
    const twB = twHaelt(sp);
    if (twB && !twB.abstandGesagt) {
      twB.abstandGesagt = true;
      if (!sp.gesagt.abstand && (twB.team === 1 ? !sp.leonTw : sp.leonTw)) { sp.gesagt.abstand = 1; reporter(twB.team === 1 ? "Der Torwart hat den Ball – alle gehen zurück, er darf in Ruhe abwerfen!" : "Du hast den Ball, Leon! Die Gegner müssen Abstand halten – wirf in Ruhe ab. 👐", 2600); }
    }
    if (!twB) P.forEach(p => { if (p.rolle === "tw") p.abstandGesagt = false; });
    // Bewegen
    P.forEach(p => {
      p.mauerT = Math.max(0, p.mauerT - dt);
      if (p.sprungT != null) { p.sprungT += dt; p.hopp = sprungHoehe(p.sprungT); if (p.sprungT > 0.65) { p.sprungT = null; p.hopp = 0; } }
      if (p.weg) {   // vom Platz gestellt: winkt und geht zur Bank
        const d = Math.hypot(p.bank.x - p.x, p.bank.z - p.z);
        if (d > 0.15) { zieleBewegung(p, p.bank.x, p.bank.z, 2.4, dt); blick(p, p.vx, p.vz, dt, 6); } else { lenke(p, 0, 0, dt); blick(p, 0, -Math.sign(p.bank.z), dt, 4); }
        p.x += p.vx * dt; p.z += p.vz * dt; p.rennt = Math.hypot(p.vx, p.vz); p.fall = 0; p.slide = 0;
        return;
      }
      p.cd = Math.max(0, p.cd - dt); p.stealCd = Math.max(0, p.stealCd - dt); p.stun = Math.max(0, p.stun - dt); p.sprint = Math.max(0, p.sprint - dt); p.sprintCd = Math.max(0, p.sprintCd - dt);
      p.erwartet = Math.max(0, p.erwartet - dt); p.auf = Math.max(0, p.auf - dt); p.graetschCd = Math.max(0, p.graetschCd - dt); p.kickT = Math.max(0, p.kickT - dt); p.fangT = Math.max(0, (p.fangT || 0) - dt);
      if (p.slide > 0) {
        const k = p.slide / SLIDE, v = 1.8 + 7.8 * k; p.vx = p.slideX * v; p.vz = p.slideZ * v; p.slide -= dt;
        if (sp.phase === "lauf") slideKontakt(sp, p);
        if (p.slide <= 0) { p.slide = 0; p.auf = p.slideTreffer ? 0.1 : 0.3; p.foulAbsicht = false; }
      } else if (p.fall > 0) {
        p.fall -= dt; const k = Math.max(0, 1 - dt * 5); p.vx *= k; p.vz *= k;
        if (p.fall <= 0) { p.fall = 0; p.auf = 0.05; }
      } else if (p.hecht > 0) {
        const t = HECHT - p.hecht, v = t < 0.3 ? 8.2 : Math.max(0, 8.2 * (1 - (t - 0.3) / 0.15));
        p.vx = p.hechtX * v; p.vz = p.hechtZ * v; p.hecht -= dt;
        const k = t < 0.16 ? t / 0.16 : t > HECHT - 0.25 ? Math.max(0, (HECHT - t) / 0.25) : 1;
        if (p.hechtSeite) { p.tauch = p.hechtSeite * Math.max(0.001, k); p.tauchVor = 0; } else { p.tauch = 0; p.tauchVor = k; }
        if (p.hecht <= 0) { p.hecht = 0; p.tauch = 0; p.tauchVor = 0; }
      }
      p.x += p.vx * dt; p.z += p.vz * dt;
      const sv = Math.hypot(p.vx, p.vz); p.rennt = kannNicht(p) ? 0 : sv;
      if (!kannNicht(p)) {
        if (sv > 0.4 && p !== sp.ctrl && p.rolle !== "tw" && !(sp.torJubel && sp.torJubel.p === p)) blick(p, p.vx, p.vz, dt, 10);
        else if (sv > 0.4 && p.rolle === "tw" && b.owner !== p && !b.schuss && p !== sp.ctrl) blick(p, b.x - p.x, b.z - p.z, dt, 6);
      }
      const rand = p.rolle === "tw" ? 0.2 : 0.35, randX = p.rolle === "tw" ? 0.2 : 1.0;   // Feldspieler nicht ins Tor hinein
      p.x = clamp(p.x, -L + randX, L - randX); p.z = clamp(p.z, -B + rand, B - rand);
      if (sp.leonTw && p === P[0]) { p.x = clamp(p.x, -L + 0.2, -L + 6.2); p.z = clamp(p.z, -5.6, 5.6); }   // Torwart Leon bleibt im Strafraum
      if (twB && p.team !== twB.team) {   // Abstand zum Torwart mit Ball: unsichtbare Wand, wer drin steht, wird sanft rausgeschoben
        const q = abstandPunkt(twB, p.x, p.z), dd = Math.hypot(q.x - p.x, q.z - p.z);
        if (dd > 0.001) { if (dd < 0.6) { p.x = q.x; p.z = q.z; } else { const kk = Math.min(1, dt * 4); p.x += (q.x - p.x) * kk; p.z += (q.z - p.z) * kk; } }
      }
    });
    // Spieler weichen einander etwas aus
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], c = P[j], dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.001 && d < 0.6 && !a.slide && !c.slide && !a.weg && !c.weg && !(sp.phase === "fs" && (a.fsZiel || c.fsZiel))) { const k = (0.6 - d) / d * 0.5; a.x -= dx * k; a.z -= dz * k; c.x += dx * k; c.z += dz * k; }
    }
    ballSchritt(sp, dt);
  }
  function ballSchritt(sp, dt) {
    const b = sp.ball, P = sp.spieler;
    if (b.owner) {
      const o = b.owner, fx = Math.sin(o.a), fz = Math.cos(o.a), vor = o.rolle === "tw" && sp.phase !== "anstoss" ? 0.35 : o.slide > 0 ? 0.6 : 0.5;
      const tx = o.x + fx * vor, tz = o.z + fz * vor;
      const vx = (tx - b.x) / Math.max(dt, 0.001), vz = (tz - b.z) / Math.max(dt, 0.001);
      b.x = tx; b.z = tz; b.y = o.rolle === "tw" ? 0.9 : 0; b.vx = vx * 0.5; b.vz = vz * 0.5; b.vy = 0; b.schuss = null; b.pass = null; b.super = null;
      b.rot += Math.hypot(o.vx, o.vz) * dt / BR;
      // Ball erobern (keine Fouls: einfach wegspitzeln)
      if (sp.phase === "lauf" && o.rolle !== "tw") {
        for (const p of P) {
          if (p.team === o.team || p.stealCd > 0 || p.stun > 0 || p.rolle === "tw" || kannNicht(p) || p.auf > 0 || p.weg) continue;
          if (Math.hypot(p.x - b.x, p.z - b.z) < 0.8) {
            p.stealCd = p === sp.ctrl ? 0.3 : 0.7;
            const chance = p === sp.ctrl ? 0.72 - sp.runde * 0.06 : p.team === 0 ? (sp.leonTw ? 0.4 : 0.3) : sp.k.steal;
            if (Math.random() < chance) {
              b.owner = p; b.letzter = p; b.team = p.team; p.halte = 0; o.stun = 0.55; b.letzterSchuss = null; o.cd = 0.5; sfx("tap");
              if (p === sp.ctrl && !sp.leonTw) superPlus(sp, 0.12);
              if (p.team === 0 && Math.random() < 0.5) reporter(`${p.name} holt sich den Ball!`, 1500);
              break;
            }
          }
        }
      }
      return;
    }
    // Superschuss: fliegt auf einer Kurve (fest vorgegebene Bahn) ins Tor
    if (b.super) {
      const S = b.super; S.t += dt; const k = Math.min(1, S.t / S.T), u = 1 - k;
      const nx = u * u * S.x0 + 2 * u * k * S.cx + k * k * S.x1, nz = u * u * S.z0 + 2 * u * k * S.cz + k * k * S.z1;
      b.vx = (nx - b.x) / Math.max(dt, 0.001); b.vz = (nz - b.z) / Math.max(dt, 0.001); b.x = nx; b.z = nz;
      b.y = lerp(S.y0, S.y1, k) + Math.sin(k * Math.PI) * 0.7; b.vy = 0; b.rot += Math.hypot(b.vx, b.vz) * dt / BR;
      if (Math.abs(b.x) > L + 0.3 && sp.phase === "lauf") { tor(sp, b.x > 0 ? 0 : 1); return; }
      if (k >= 1) {
        b.super = null;
        if (S.halten && sp.phase === "lauf") {
          const tw = torwart(sp, b.schuss ? 1 - b.schuss.team : 1);
          b.owner = tw; tw.halte = 0; tw.tauch = tw.tauch || 0.3; b.schuss = null; sp.stat.gehalten[tw.team]++; sfx("richtig");
          reporter(["Unglaublich! Der Torwart hält sogar den Superschuss!", "Wahnsinn – der Torwart fliegt und hält!"][rint(2)], 2200);
        } else { b.vx = Math.sign(S.x1) * 12; b.vz = 0; }
      }
      return;
    }
    // Freistoß: fliegt auf seiner Kurve; prallt an der Mauer ab, wird gehalten oder geht rein
    if (b.kurve) {
      const K = b.kurve, altX = b.x, altY = b.y; K.t += dt;
      const k = Math.min(1, K.t / K.T); bahnPunkt(K, k, _bp);
      const iv = 1 / Math.max(dt, 0.001);
      b.vx = (_bp.x - b.x) * iv; b.vz = (_bp.z - b.z) * iv; b.vy = (_bp.y - altY) * iv; b.x = _bp.x; b.z = _bp.z; b.y = _bp.y;
      const v = Math.hypot(b.vx, b.vz); b.rot += v * dt / BR;
      if (sp.phase !== "lauf") return;
      if (sp.mauer) for (const m of sp.mauer) { if (!m.weg && Math.hypot(b.x - m.x, b.z - m.z) < 0.42 && b.y < MAUER_H + (m.hopp || 0)) { mauerAbpraller(sp, b, m); return; } }
      const tw = torwart(sp, 1 - K.team);
      if (b.schuss && b.schuss.manuell) { if (leonHaelt(sp, b, tw, altX, v)) { b.kurve = null; return; } }
      else if (K.halten && ((altX - tw.x) * (b.x - tw.x) <= 0 || Math.abs(b.x - tw.x) < 0.5) && Math.abs(b.z - tw.z) < 2.0) {
        b.kurve = null; b.owner = tw; tw.halte = 0; tw.tauch = tw.tauch || 0.3; b.schuss = null; sp.stat.gehalten[tw.team]++; sfx("richtig");
        if (tw.team === 0) { hue("Den Freistoß hab ich! 🧤", 2000); gross("Gehalten! 🧤", 1100, true); }
        else reporter(["Gehalten! Toller Freistoß, aber der Torwart fliegt!", "Was für eine Parade! Fast drin!"][rint(2)], 2200);
        return;
      }
      const imTor = Math.abs(b.z) < GW / 2 - BR * 0.5 && b.y < GH - 0.05;
      if (Math.abs(b.x) > L - BR && !imTor) { vorbei(sp, K); return; }
      if (Math.abs(b.x) > L + 0.3) { b.kurve = null; tor(sp, b.x > 0 ? 0 : 1); return; }
      if (k >= 1) { b.kurve = null; b.schuss = null; }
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
      if (b.schuss.manuell) {
        if (leonHaelt(sp, b, tw, altX, v)) return;
      } else if (b.schuss.halten && ((altX - tw.x) * (b.x - tw.x) <= 0 || Math.abs(b.x - tw.x) < 0.6) && Math.abs(b.z - tw.z) < 1.7) {
        b.owner = tw; tw.halte = 0; tw.tauch = tw.tauch || 0.3; b.schuss = null; sp.stat.gehalten[tw.team]++;
        sfx("richtig");
        if (tw.team === 0) { hue(["Den hab ich! 🧤", "Gehalten! Kein Problem!", "Super Parade! 💪"][rint(3)], 2000); gross("Gehalten! 🧤", 1100, true); }
        else { reporter(["Gehalten! Der Torwart ist hellwach!", "Toller Schuss – aber gehalten!", "Was für eine Parade!"][rint(3)], 2000); if (b.letzter === sp.ctrl) superPlus(sp, 0.05); }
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
      if (p.cd > 0 || p.stun > 0 || p.fall > 0 || p.slide > 0 || p.weg) continue;
      const r = p.rolle === "tw" ? (b.y < 2.2 ? (p.hecht > 0 ? 1.3 : 1.0) : 0) : (b.y < 0.9 ? (v > 16 && !(b.pass && b.pass.ziel === p) ? 0.45 : 0.65) : 0);
      if (b.schuss && p.rolle === "tw" && p.team !== b.schuss.team && (!b.schuss.halten || b.schuss.manuell)) continue;   // nicht gehaltener Schuss geht vorbei
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < r && d < bd) { bd = d; best = p; }
    }
    if (best) {
      if (b.pass && b.pass.ziel === best && b.pass.vonLeon) { superPlus(sp, 0.1); sp.stat.paesse++; if (Math.random() < 0.25) reporter(["Toller Pass!", "Feiner Pass, Leon!", "Schön zugespielt!"][rint(3)], 1300); }
      b.letzterSchuss = null; b.owner = best; b.letzter = best; b.team = best.team; best.halte = 0; b.schuss = null; b.pass = null;
      if (best.team === 0 && best.rolle !== "tw" && !sp.leonTw) sp.ctrl = best;
    }
  }
  // Torwart Leon: berührt er den Ball? Mit „Fangen“ (oder im Hechtsprung) gefangen, sonst abgewehrt
  function leonHaelt(sp, b, tw, altX, v) {
    const hechtAn = tw.hecht > 0 && HECHT - tw.hecht < 0.72;
    const quert = (altX - tw.x) * (b.x - tw.x) <= 0 || Math.abs(b.x - tw.x) < 0.45;
    const mitte = tw.z + (hechtAn ? tw.hechtZ * 0.45 : 0), reichZ = hechtAn ? 1.4 : 0.62, reichY = hechtAn ? 1.55 : 2.15;
    if (!(quert && Math.abs(b.z - mitte) < reichZ && b.y < reichY)) return false;
    const fang = zeitT - ein.fangenT < 0.7 || (hechtAn && Math.random() < 0.72) || v < 11;
    sp.stat.gehalten[0]++;
    if (fang) {
      b.owner = tw; tw.halte = 0; b.schuss = null; b.letzter = tw; b.team = 0; sfx("richtig");
      gross(["Gefangen! 🧤", "Gehalten! 🧤", "Super Parade! 🧤"][rint(3)], 1200, true);
      reporter(["Leon hält! Was für eine Parade!", "Gefangen! Leon ist ein Klasse-Torwart!", "Leon fliegt – und hält den Ball fest!"][rint(3)], 2000);
      if (sp.stat.gehalten[0] === 1) setTimeout(() => { if (spiel === sp) mama("Toll gehalten, mein Schatz! 🧤💛", 2400); }, 1300);
    } else {
      b.vx = Math.abs(b.vx) * 0.32 + 1.5; b.vz = b.vz * 0.4 + rnd(-4, 4); b.vy = Math.abs(b.vy) * 0.3 + 2.2; b.schuss = null; b.letzter = tw; b.team = 0; tw.cd = 0.35;
      sp.stat.abgewehrt++; sfx("richtig"); gross("Abgewehrt! 🧤", 1000, true);
      if (Math.random() < 0.5) reporter("Abgewehrt! Tipp: Drück „Fangen“, dann hält Leon den Ball fest!", 2000);
    }
    return true;
  }
  function tor(sp, team) {
    if (sp.phase !== "lauf") return;
    const b = sp.ball, war = b.letzterSchuss, superTor = !!(war && war.super && war.team === team), fsTor = !!(war && war.fs && war.team === team);
    sp.tore[team]++; sp.phase = "tor"; sp.phaseT = 0; sp.anstossTeam = 1 - team;
    b.schuss = null; b.pass = null; b.super = null; b.kurve = null; b.vx *= 0.25; b.vz *= 0.25; sp.mauer = null;
    if (fsTor) sp.stat.fsTore[team]++;
    if (war && war.team === team) sp.stat.torSchuss[team]++; else sp.stat.torAnders[team]++;
    const sch = b.letzter && b.letzter.team === team ? b.letzter : null;
    sp.torschuetzen.push({ team, name: sch ? sch.name : "", super: superTor });
    sp.spieler.forEach(p => { p.jubel = p.team === team ? 0.001 : 0; p.tauch = 0; p.tauchVor = 0; p.slide = 0; p.hecht = 0; });
    sp.torJubel = { team, p: sch || sp.spieler.find(p => p.team === team && p.rolle === "sturm"), super: superTor };
    tafel();
    if (welt && welt.netz) welt.netz(team === 0 ? 1 : -1);
    if (team === 0) {
      if (superTor) { sp.supertore++; gross("SUPER-TOR! 🔥", 2400, "super"); } else if (fsTor) gross("FREISTOSS-TOR! 🎯", 2600, "super"); else gross("TOOOR! ⚽", 2200);
      sfx("jubel"); setTimeout(() => sfx("konfetti"), 250);
      if (welt) welt.jubel(true, sp.torJubel);
      const wer = sch && sch.name ? sch.name : "";
      if (sp.tore[0] === 1 || Math.random() < 0.45) setTimeout(() => { if (spiel === sp) mama(["Juhu, Leon! Ich bin so stolz auf euch! 💛", "Jaaa! So ein schönes Tor! 🎉", "Wunderbar! Weiter so, mein Schatz! 💛"][rint(3)]); }, 1500);
      reporter(superTor ? "SUPERSCHUSS-TOR! Der Ball brennt im Netz! 🔥" : fsTor ? "FREISTOSS-TOR! Über die Mauer – genau in den Winkel! 🎯" : `Tooor für LeonCity FC!${wer === "Leon" ? " Leon trifft – was für ein Schuss!" : wer ? " " + wer + " trifft!" : ""}`, 1700);
    } else {
      gross(fsTor ? "Freistoß-Tor der Gäste" : "Tor für die Gäste", 1600, true); sfx("falsch");
      if (welt) welt.jubel(false);
      superPlus(sp, 0.08);
      reporter(sp.leonTw ? ["Tor für die " + TEAM[sp.gegner].kurz + ". Kopf hoch, Leon – den nächsten hältst du!", "Der war schwer zu halten. Weiter, Leon!"][rint(2)]
        : ["Oh! Ein Tor für die " + TEAM[sp.gegner].kurz + ". Kopf hoch – ihr schafft das!", "Tor für die Gäste. Jetzt erst recht, LeonCity!"][rint(2)], 2600);
    }
  }
  function spielAbpfiff() {
    const sp = spiel; if (!sp || sp.ende) return;
    sp.ende = true; sp.phase = "ende"; sp.zeitlupe = 1;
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
    zustand = "spiel"; el.punkte.style.display = ""; if (spiel) spiel.elferSchuetze = null;
    elfer = { tore: [[], []], wer: 0, phase: "wahl", t: 0, wahl: null, tw: null, treffer: false, fertig: false };
    modus("elfer"); blaseWeg();
    gross("Elfmeterschießen!", 1500, true);
    elferAufbau();
  }
  function elferAufbau() {
    const e = elfer; e.phase = "wahl"; e.t = 0; e.wahl = null; e.tw = null;
    if (welt) welt.elfer(e.wer, spiel);
    elferUiSetzen(); elferPunkte();
    if (e.einzel) {
      const sch = spiel.elferSchuetze;
      if (e.wer === 0) { el.einfo.textContent = sch && sch.art !== "leon" ? `${sch.name} schießt – tipp ins Tor, wohin!` : "Tipp ins Tor, wohin du schießt!"; reporter("Elfmeter für LeonCity! Wohin geht der Schuss?", 2200); }
      else { el.einfo.textContent = spiel.leonTw ? "Du hältst! Tipp, wohin du springst!" : "Hüseyin hält! Tipp, wohin er springt!"; reporter(`Elfmeter für die ${TEAM[spiel.gegner].kurz}! ${spiel.leonTw ? "Halt ihn, Leon!" : "Hilf Hüseyin!"}`, 2200); }
    } else if (e.wer === 0) { el.einfo.textContent = "Tipp ins Tor, wohin du schießt!"; reporter(e.tore[0].length === 0 ? "Leon läuft an … wohin schießt er?" : "Leon ist wieder dran!", 2000); }
    else if (spiel.leonTw) { el.einfo.textContent = "Du hältst! Tipp, wohin du springst!"; reporter(e.tore[1].length === 0 ? "Leon steht im Tor! Wohin springt er?" : "Leon im Tor – links, Mitte oder rechts?", 2200); }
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
        if (!e.treffer) { gross(e.wahl.daneben ? "Daneben! 😮" : "Gehalten! 🧤", 1300, true); sfx("richtig"); if (welt) welt.jubel(true); if (spiel.leonTw) reporter(e.wahl.daneben ? "Puh, daneben!" : "Leon hält den Elfmeter!", 1600); else hue(e.wahl.daneben ? "Puh, daneben!" : "Hab ihn! 🧤", 1600); el.einfo.textContent = `Super, ${twName(spiel)}!`; }
        else { gross("Tor …", 1000, true); sfx("tap"); el.einfo.textContent = "Der war gut geschossen."; }
      }
    } else if (e.phase === "ergebnis" && e.t > 1.7) {
      if (e.einzel) { elferEinzelEnde(); return; }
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
    if (welt) { welt.kamera("orbit"); welt.gegner(g); if (welt.vorschau) welt.vorschau(F ? F.rolle : "sturm"); }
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
    const r = T.runde, g = TEAM[gegnerVon(T, r)], F = stand(), rolle = F ? F.rolle : "sturm";
    zustand = "vor";
    spiel = neuesSpiel(g.id, r, rolle); aufstellen(spiel, 0);
    if (welt) { welt.gegner(g); if (welt.aufstellung) welt.aufstellung(spiel); welt.kamera("spiel"); }
    el.tafel.style.visibility = ""; tafel();
    const rk = (id, icon, titel, klein) => `<button type="button" class="fb-rolle${rolle === id ? " an" : ""}" id="fb-rolle-${id}" data-r="${id}"><i>${icon}</i>${titel}<small>${klein}</small></button>`;
    karte(`<h2>${RUNDEN[r]}${r === 2 ? " 🏆" : ""}</h2>
      <div class="fb-vs"><div><i>${HEIM.icon}</i>${HEIM.name}</div><em>gegen</em><div><i>${g.icon}</i>${esc(g.name)}</div></div>
      <div class="fb-rollen">${rk("sturm", "⚽", "Ich bin Stürmer", "Tore schießen!")}${rk("tw", "🧤", "Ich bin Torwart", "Bälle halten!")}</div>
      <p class="leise">${["Die " + g.kurz + " sind ein gutes Team zum Aufwärmen.", "Die " + g.kurz + " sind schon schneller – pass gut auf!", "Das Finale! Die " + g.kurz + " sind richtig stark. Du schaffst das!"][r]}
      ${rolle === "tw" ? " Du stehst im Tor, Hüseyin stürmt für dich!" : " Du steuerst den Spieler mit dem goldenen Ring."}</p>
      <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-anpfiff">Anpfiff! ⚽</button><button type="button" class="knopf hell" id="fb-hilfe-k">❓ Steuerung</button></div>`);
    el.box.querySelectorAll(".fb-rolle").forEach(b => b.onclick = () => {
      const F2 = stand(); if (!F2 || F2.rolle === b.dataset.r) return;
      F2.rolle = b.dataset.r === "tw" ? "tw" : "sturm"; sfx("tap"); try { api.dirty && api.dirty(); } catch (e) { }
      vorSpiel();
    });
    el.box.querySelector("#fb-anpfiff").onclick = anpfiff;
    el.box.querySelector("#fb-hilfe-k").onclick = () => { sfx("tap"); hilfe(rolle, vorSpiel, false); };
  }
  // Steuerungs-Erklärung (einmal von allein, danach über „❓ Steuerung“)
  function hilfeHtml(rolle) {
    const z = (i, t, breit) => `<div${breit ? ' class="breit"' : ""}><i>${i}</i><span>${t}</span></div>`;
    if (rolle === "tw") return `<h2>🧤 So hältst du!</h2><div class="fb-hilfe">
      ${z("🕹️", "<b>Linker Stick:</b> im Tor laufen. Lässt du los, stellt sich Leon von allein richtig hin.")}
      ${z("🎯", "<b>Rechter Stick ziehen:</b> Hechtsprung in diese Richtung!")}
      ${z("⭕", "<b>Goldener Kreis:</b> Da fliegt der Ball hin. Spring dorthin!")}
      ${z("🧤", "<b>Fangen:</b> drücken, kurz bevor der Ball da ist. Sonst wehrt Leon ihn nur ab.")}
      ${z("👐", "<b>Abwurf:</b> Ball zum Mitspieler werfen. Rechter Stick: antippen = zum Freien, ziehen = in die Richtung.")}
      ${z("💨", "<b>Sprint:</b> gedrückt halten = schneller.")}
      ${z("🎥", "<b>Torwart-Sicht:</b> Du schaust von hinter dem Tor ins Feld. Stick hoch = raus aufs Feld. Umschalten in der Pause.", true)}
      ${z("⌨️", '<span class="fb-pc">Am PC: WASD laufen · Pfeile oder Maus zielen · Q Hechtsprung · F oder Leertaste Fangen · E Abwurf · Shift Sprint</span>', true)}</div>`;
    return `<h2>⚽ So spielst du!</h2><div class="fb-hilfe">
      ${z("🕹️", "<b>Linker Stick:</b> laufen.")}
      ${z("🎯", "<b>Rechter Stick ziehen und loslassen:</b> Schuss genau in diese Richtung. Weiter ziehen und länger halten = fester!")}
      ${z("👆", "<b>Rechter Stick antippen:</b> Pass zum Mitspieler. Ohne Ball: Spieler wechseln.")}
      ${z("🦵", "<b>Grätsche:</b> Rutsch zum Ball und schnapp ihn dir! (Oder rechten Stick ohne Ball ziehen.)")}
      ${z("💨", "<b>Sprint:</b> gedrückt halten = schneller. Der blaue Balken ist deine Puste.")}
      ${z("🌈", "<b>Heber:</b> Ball hoch über den Torwart lupfen.")}
      ${z("🔥", "<b>Superschuss:</b> Pässe, Ballgewinne und Zeit füllen die goldene Leiste. Ist sie voll, leuchtet der Knopf!", true)}
      ${z("🟨", "<b>Fair bleiben:</b> Grätsche zum Ball! Triffst du nur den Gegner, pfeift Schiri Frida. Von hinten gibt's Gelb.")}
      ${z("🎯", "<b>Freistoß:</b> Rechten Stick ziehen = zielen, halten = Kraft, loslassen = Schuss. ⤺ ⤻ = Kurve um die Mauer!")}
      ${z("⌨️", '<span class="fb-pc">Am PC: WASD laufen · Pfeile oder Maus zielen · Leertaste Schuss · E Pass · Q Grätsche · Shift Sprint · F Superschuss · R Heber · C Wechseln</span>', true)}</div>`;
  }
  function hilfe(rolle, weiter, erstes) {
    const F = stand(); if (F) { if (rolle === "tw") F.hilfeTw = 1; else F.hilfe = 1; try { api.dirty && api.dirty(); } catch (e) { } }
    karte(`${hilfeHtml(rolle)}<div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-hilfe-ok">${erstes ? "Alles klar – los! ⚽" : "Alles klar! 👍"}</button>${erstes ? '<button type="button" class="knopf hell" id="fb-hilfe-zu">Überspringen</button>' : ""}</div>`);
    el.box.querySelector("#fb-hilfe-ok").onclick = () => { sfx("tap"); weiter(); };
    const zu = el.box.querySelector("#fb-hilfe-zu"); if (zu) zu.onclick = () => { sfx("tap"); weiter(); };
  }
  function anpfiff() {
    if (!spiel) return;
    const F = stand(), rolle = spiel.leonTw ? "tw" : "sturm";
    if (F && !(rolle === "tw" ? F.hilfeTw : F.hilfe)) { hilfe(rolle, anpfiff, true); return; }
    karteZu(); zustand = "spiel"; modus("spiel"); el.raus.textContent = "⏸ Pause";
    aufstellen(spiel, 0); tafel(); sfx("pfiff");
    reporter(`Anpfiff im ${RUNDEN[spiel.runde]}! LeonCity FC gegen die ${TEAM[spiel.gegner].kurz}!${spiel.leonTw ? " Leon steht im Tor!" : ""}`, 2400);
    if (spiel.runde === 0) setTimeout(() => { if (spiel && zustand === "spiel" && spiel.tore[0] + spiel.tore[1] === 0) mama("Viel Glück, Leon! Ich sitze hier oben und jubel für dich! 💛", 2800); }, 3200);
    schleife();
  }
  function pause() {
    if (zustand !== "spiel" || !spiel) return;
    if (spiel.ende && !(elfer && !elfer.fertig)) return;
    zustand = "pause"; modus("aus");
    pauseKarte();
  }
  function pauseKarte() {
    if (zustand !== "pause" || !spiel) return;
    const kamKnopf = spiel.leonTw && welt && !welt.zweiD ? `<button type="button" class="knopf hell" id="fb-kam">🎥 Kamera: ${spiel.twKam ? "Torwart-Sicht" : "Übersicht"}</button>` : "";
    karte(`<h2>⏸ Pause</h2><p>Kurz verschnaufen! Es geht weiter, wenn du bereit bist.</p>
      <div class="fb-knoepfe"><button type="button" class="knopf gold gross" id="fb-weiter">Weiter ▶</button>${kamKnopf}<button type="button" class="knopf hell" id="fb-hilfe-p">❓ Steuerung</button><button type="button" class="knopf hell" id="fb-aufhoeren">Spiel abbrechen</button></div>`);
    const kb = el.box.querySelector("#fb-kam");
    if (kb) kb.onclick = () => {
      sfx("tap"); spiel.twKam = !spiel.twKam;
      const F = stand(); if (F) { if (spiel.twKam) delete F.twKam; else F.twKam = "ueber"; try { api.dirty && api.dirty(); } catch (e) { } }
      pauseKarte();
    };
    el.box.querySelector("#fb-weiter").onclick = () => { karteZu(); zustand = "spiel"; modus(elfer ? "elfer" : "spiel"); if (elfer) elferUiSetzen(); schleife(); };
    el.box.querySelector("#fb-hilfe-p").onclick = () => { sfx("tap"); hilfe(spiel.leonTw ? "tw" : "sturm", pauseKarte, false); };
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
      F.spiele++; F.tore += sp.tore[0]; F.supertore += sp.supertore || 0;
      if (sieg) {
        F.siege++;
        rundeGewonnen(T, r, sp.tore[0], sp.tore[1], !!nachElfer);
        if (r === 2) { pokal = true; F.pokale++; pokalLohn = rund(Math.max(60 + (api.S.stufe || 1) * 6, (api.einkommen ? api.einkommen() || 0 : 0) * 3)); xp += 5; }
        else T.runde = r + 1;
      }
      F.runde = T.runde;
      try { if (lohn + pokalLohn > 0 && api.plusMuenzen) api.plusMuenzen(lohn + pokalLohn); if (api.plusXP) api.plusXP(xp); if (api.hud) api.hud(); if (api.dirty) api.dirty(); } catch (e) { }
    }
    letztes = { sieg, tore: sp.tore.slice(), elfer: sp.elfer ? sp.elfer.slice() : null, runde: r, gegner: g.id, lohn, pokalLohn, xp, pokal, rolle: sp.leonTw ? "tw" : "sturm", stat: sp.stat, karten: sp.karten };
    const erg = `${sp.tore[0]} : ${sp.tore[1]}${sp.elfer ? ` <small class="leise">(Elfer ${sp.elfer[0]} : ${sp.elfer[1]})</small>` : ""}`;
    const tschuetzen = sp.torschuetzen.filter(t => t.team === 0 && t.name).map(t => t.name);
    const zaehl = {}; tschuetzen.forEach(n => { zaehl[n] = (zaehl[n] || 0) + 1; });
    const extra = [sp.supertore ? `🔥 ${sp.supertore} Super-Tor${sp.supertore > 1 ? "e" : ""}` : "", sp.stat.fsTore[0] ? `🎯 ${sp.stat.fsTore[0]} Freistoß-Tor${sp.stat.fsTore[0] > 1 ? "e" : ""}` : "", sp.leonTw && sp.stat.gehalten[0] ? `🧤 Leon hat ${sp.stat.gehalten[0]}× gehalten` : "",
      sp.karten[0].gelb + sp.karten[0].rot ? `Karten: ${"🟨".repeat(Math.min(4, sp.karten[0].gelb))}${"🟥".repeat(sp.karten[0].rot)} (nur für dieses Spiel)` : ""].filter(x => x).join(" · ");
    const torTxt = (Object.keys(zaehl).length ? `<p class="leise">⚽ Tore: ${Object.entries(zaehl).map(([n, k]) => esc(n) + (k > 1 ? " " + k + "×" : "")).join(", ")}</p>` : "") + (extra ? `<p class="leise">${extra}</p>` : "");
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
        <p class="leise">${sp.leonTw ? "Tipp: Spring zum goldenen Kreis und drück „Fangen“, kurz bevor der Ball kommt!" : "Tipp: Zieh den rechten Stick Richtung Tor-Ecke und lass los. Und spar dir den Superschuss für eine gute Chance auf!"}</p>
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
    let dt = Math.min(0.05, (now - (last || now)) / 1000) * testFaktor; last = now;
    if (spiel && zustand === "spiel" && !elfer && spiel.zeitlupe < 0.999) dt *= spiel.zeitlupe;   // Zeitlupe (Superschuss, Schuss auf Torwart Leon)
    zeitT += dt;
    const n = Math.max(1, Math.ceil(dt / 0.034)), h = dt / n;
    for (let i = 0; i < n; i++) {
      if (zustand === "spiel" && spiel && !elfer && !spiel.ende) simSchritt(spiel, h);
      else if (zustand === "spiel" && elfer) elferSchritt(h);
    }
    if (spiel && zustand === "spiel" && !elfer && Math.floor(zeitT * 4) !== schritt.letzt) { schritt.letzt = Math.floor(zeitT * 4); tafel(); }
    if (spiel && zustand === "spiel" && !elfer) ui();
    if (welt) welt.update(dt, zeitT, spiel, zustand);
    raf = requestAnimationFrame(schritt);
  }

  // ======================================================================
  // 3D-Stadion
  // ======================================================================
  function baueWelt() {
    const THREE = window.THREE; if (!THREE || !THREE.WebGLRenderer || ohne3dTest) return null;
    const einfach = !!(window.LC_GRAFIK && window.LC_GRAFIK.aktiv !== "3d");
    const sparsam = einfach || !!(window.LC_EFFEKTE && window.LC_EFFEKTE.aktuelleStufe === "niedrig");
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
    scene.fog = new THREE.Fog(lin("#d6f5ff"), 60, 140);
    const camera = new THREE.PerspectiveCamera(48, 1, 0.3, 260);
    const weg = [];
    const merk = x => { weg.push(x); return x; };
    const lambert = (hex, o) => merk(new THREE.MeshLambertMaterial(Object.assign({ color: lin(hex) }, o || {})));
    const basic = (hex, o) => merk(new THREE.MeshBasicMaterial(Object.assign({ color: lin(hex) }, o || {})));
    const leinwand = (w, h, mal) => { const c = document.createElement("canvas"); c.width = w; c.height = h; mal(c.getContext("2d"), w, h); return c; };
    let maxAniso = 4; try { maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4); } catch (e) { }
    const tex = (c, rep, aniso) => { const t = merk(new THREE.CanvasTexture(c)); t.encoding = THREE.sRGBEncoding; t.anisotropy = aniso || 4; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t; };
    const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); scene.add(m); return m; };
    const SCHRIFT = "Fredoka, Nunito, system-ui, sans-serif";
    // Matrix aus Position, Drehung, Größe
    const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
    function M(x, y, z, rx, ry, rz, sx, sy, sz) {
      _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); _p.set(x || 0, y || 0, z || 0);
      const a = sx == null ? 1 : sx; _s.set(a, sy == null ? a : sy, sz == null ? a : sz);
      return new THREE.Matrix4().compose(_p, _q, _s);
    }
    // Sammler: viele kleine Formen zu EINER Geometrie mit Vertex-Farben zusammenfügen (wenig Draw Calls).
    // farbe = "#hex" (feste Farbe) oder Zahl (Farb-Platz, später umfärbbar, z. B. Trikotfarbe)
    function sammler(mitUv) {
      const teile = [];
      return {
        add(geo, farbe, m) { const g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose(); if (m) g.applyMatrix4(m); teile.push([g, farbe]); return this; },
        bau() {
          let n = 0; teile.forEach(([g]) => { n += g.attributes.position.count; });
          const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = mitUv ? new Float32Array(n * 2) : null, slot = new Uint8Array(n);
          let o = 0; const cache = {};
          teile.forEach(([g, f]) => {
            const c = g.attributes.position.count;
            pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
            if (uv && g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
            if (typeof f === "number") slot.fill(f, o, o + c);
            else { const cc = cache[f] || (cache[f] = lin(f)); for (let i = o; i < o + c; i++) { col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b; } }
            o += c; g.dispose();
          });
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
          if (uv) geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
          geo.userData.slot = slot; geo.computeBoundingSphere();
          return merk(geo);
        }
      };
    }
    const farbMat = merk(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const farbMatD = merk(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const SEG = sparsam ? 8 : 12;
    const Zyl = (r1, r2, h, seg) => new THREE.CylinderGeometry(r1, r2, h, seg || SEG);
    const Kug = (r, w, h) => new THREE.SphereGeometry(r, w || SEG, h || Math.max(6, SEG - 3));

    // Licht: sonnig und hell (keine Schatten-Karten – Schatten sind weiche Flecken)
    scene.add(new THREE.HemisphereLight(lin("#ffffff"), lin("#bff2c8"), 0.82));
    const sonne = new THREE.DirectionalLight(lin("#fff1d0"), 0.78); sonne.position.set(12, 26, 16); scene.add(sonne);
    scene.add(new THREE.AmbientLight(lin("#ffffff"), 0.1));

    // ---- Himmel (Kuppel mit Verlauf und Wolken) und Sonne ----
    const himmelT = tex(leinwand(sparsam ? 512 : 1024, sparsam ? 256 : 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "#38b6ff"); gr.addColorStop(0.32, "#7fd3ff"); gr.addColorStop(0.49, "#dcf7ff"); gr.addColorStop(0.5, "#cdf3e4"); gr.addColorStop(1, "#9be6a8");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      const k = w / 1024;
      for (let i = 0; i < 14; i++) {
        const cx = (i / 14 + rnd(-0.02, 0.02)) * w, cy = h * rnd(0.3, 0.43), s = rnd(0.7, 1.3) * k;
        [[0, 0, 26], [-28, 6, 20], [28, 6, 22], [-12, -10, 20], [14, -8, 18], [44, 10, 14], [-44, 10, 13]].forEach(([dx, dy, r]) => {
          g.fillStyle = "rgba(190,226,255,.55)"; g.beginPath(); g.arc(cx + dx * s * 1.6, cy + dy * s + 5 * s, r * s * 1.05, 0, TAU); g.fill();
        });
        [[0, 0, 26], [-28, 6, 20], [28, 6, 22], [-12, -10, 20], [14, -8, 18], [44, 10, 14], [-44, 10, 13]].forEach(([dx, dy, r]) => {
          g.fillStyle = "rgba(255,255,255,.96)"; g.beginPath(); g.arc(cx + dx * s * 1.6, cy + dy * s, r * s, 0, TAU); g.fill();
        });
      }
    }));
    const himmel = mesh(merk(new THREE.SphereGeometry(200, 32, 16)), merk(new THREE.MeshBasicMaterial({ map: himmelT, side: THREE.BackSide, fog: false, depthWrite: false })), 0, -20, 0);
    himmel.renderOrder = -2;
    const sonneT = tex(leinwand(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(255,255,240,1)"); gr.addColorStop(0.22, "rgba(255,248,200,1)"); gr.addColorStop(0.4, "rgba(255,236,150,.45)"); gr.addColorStop(1, "rgba(255,230,140,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); }));
    const sonneS = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: sonneT, fog: false, depthWrite: false, transparent: true })));
    sonneS.position.copy(sonne.position).normalize().multiplyScalar(170); sonneS.scale.set(42, 42, 1); sonneS.renderOrder = -1; scene.add(sonneS);

    // ---- Boden und Rasen mit Mähstreifen ----
    mesh(merk(new THREE.PlaneGeometry(420, 420)), lambert("#86de78"), 0, -0.03, 0).rotation.x = -Math.PI / 2;
    const PX = sparsam ? 22 : 32;   // Pixel pro Meter
    const FW = 2 * L + 4, FH = 2 * B + 4;
    const rasenT = tex(leinwand(FW * PX, FH * PX, (g, w, h) => {
      const n = 14;
      for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? "#62d76c" : "#4cc85d"; g.fillRect(i * w / n, 0, w / n + 1, h); }
      // leichte Quer-Streifen (Karo-Muster vom Mähen)
      for (let j = 0; j < 8; j++) if (j % 2) { g.fillStyle = "rgba(255,255,255,.045)"; g.fillRect(0, j * h / 8, w, h / 8 + 1); }
      // feine Halme
      const halme = sparsam ? 7000 : 26000;
      for (let i = 0; i < halme; i++) {
        const x = Math.random() * w, y = Math.random() * h;
        g.fillStyle = Math.random() < 0.5 ? "rgba(30,140,60,.16)" : "rgba(200,255,190,.14)"; g.fillRect(x, y, 1, 2 + Math.random() * 2);
      }
      const X = m => (m + L + 2) * PX, Y = m => (m + B + 2) * PX;
      g.strokeStyle = "rgba(255,255,255,.96)"; g.lineWidth = 0.13 * PX; g.lineJoin = "round";
      g.strokeRect(X(-L), Y(-B), 2 * L * PX, 2 * B * PX);
      g.beginPath(); g.moveTo(X(0), Y(-B)); g.lineTo(X(0), Y(B)); g.stroke();
      g.beginPath(); g.arc(X(0), Y(0), 3 * PX, 0, TAU); g.stroke();
      [-1, 1].forEach(s => {
        const x0 = s > 0 ? X(L) : X(-L);
        g.strokeRect(Math.min(x0, x0 - s * 6 * PX), Y(-5.5), 6 * PX, 11 * PX);
        g.strokeRect(Math.min(x0, x0 - s * 2.2 * PX), Y(-3.4), 2.2 * PX, 6.8 * PX);
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(X(s * (L - 5)), Y(0), 0.18 * PX, 0, TAU); g.fill();
        g.beginPath(); g.arc(X(s * (L - 6)), Y(0), 2.2 * PX, s > 0 ? Math.PI * 0.62 : -Math.PI * 0.38, s > 0 ? Math.PI * 1.38 : Math.PI * 0.38); g.stroke();
        [-1, 1].forEach(q => { g.beginPath(); g.arc(x0, Y(q * B), 0.6 * PX, 0, TAU); g.stroke(); });
      });
      g.fillStyle = "#ffffff"; g.beginPath(); g.arc(X(0), Y(0), 0.2 * PX, 0, TAU); g.fill();
      // goldener Stern im Mittelkreis
      g.fillStyle = "rgba(255,213,74,.6)"; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = (i % 2 ? 0.9 : 2.1) * PX, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(X(0) + Math.cos(a) * r, Y(0) + Math.sin(a) * r); }
      g.closePath(); g.fill();
    }), null, maxAniso);
    const rasen = mesh(merk(new THREE.PlaneGeometry(FW, FH)), merk(new THREE.MeshLambertMaterial({ map: rasenT })), 0, 0, 0); rasen.rotation.x = -Math.PI / 2;

    // Alles Feste und Einfarbige kommt in EINE Geometrie
    const fest = sammler();

    // ---- Banden (bunte Werbung für LeonCity), alle in einer Geometrie ----
    const bandeT = tex(leinwand(1024, 128, (g, w, h) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      const F = [["#16b5b0", "LeonCity"], ["#ffc531", "Toor!"], ["#ff5d8f", "Goldstrand"], ["#3d7bff", "Palmen-Insel"], ["#3ccf91", "Mega-Turm"], ["#8f5cff", "LeonCity FC"]];
      const hh = h * 0.86;
      F.forEach(([c, t], i) => {
        const x0 = i * w / F.length, bw = w / F.length;
        const gr = g.createLinearGradient(0, 0, 0, hh); gr.addColorStop(0, c); gr.addColorStop(1, c); g.fillStyle = gr; g.fillRect(x0, 0, bw, hh);
        g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x0, 0, bw, hh * 0.22);
        g.fillStyle = "#ffffff"; g.font = `700 50px ${SCHRIFT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x0 + bw / 2, hh / 2 + 3, bw - 16);
      });
    }));
    bandeT.wrapS = THREE.RepeatWrapping;
    const BH = 0.7, banden = sammler(true);
    function bande(lang, x, z, ry) {
      const g = new THREE.BoxGeometry(lang, BH, 0.16).toNonIndexed(), uv = g.attributes.uv.array, rep = Math.max(1, Math.round(lang / 16));
      for (let i = 0; i < g.attributes.uv.count; i++) {
        const f = Math.floor(i / 6);
        if (f === 4 || f === 5) { uv[i * 2] *= rep; uv[i * 2 + 1] = 0.14 + uv[i * 2 + 1] * 0.86; } else { uv[i * 2] = 0.5; uv[i * 2 + 1] = 0.04; }
      }
      banden.add(g, "#ffffff", M(x, BH / 2, z, 0, ry || 0, 0));
    }
    bande(2 * L + 0.32, 0, -B - 0.08, 0); bande(2 * L + 0.32, 0, B + 0.08, 0);
    const endL = B - GW / 2;
    [-1, 1].forEach(s => { [-1, 1].forEach(q => bande(endL, s * (L + 0.08), q * (GW / 2 + endL / 2), Math.PI / 2)); });
    mesh(banden.bau(), merk(new THREE.MeshLambertMaterial({ map: bandeT, vertexColors: true })));

    // ---- Tore: weiße Pfosten, schräges Netz (wackelt bei einem Tor) ----
    const TDU = 1.5, TDO = 0.75, w2 = GW / 2;
    [-1, 1].forEach(s => {
      const gx = s * L;
      [-1, 1].forEach(q => fest.add(Zyl(0.07, 0.07, GH + 0.07, 12), "#ffffff", M(gx, (GH + 0.07) / 2, q * w2)));
      fest.add(Zyl(0.07, 0.07, GW + 0.14, 12), "#ffffff", M(gx, GH, 0, Math.PI / 2));
      // hinterer Rahmen (dünn, hellgrau)
      [-1, 1].forEach(q => {
        fest.add(Zyl(0.025, 0.025, TDU, 6), "#e3eef0", M(gx + s * TDU / 2, 0.03, q * w2, 0, 0, Math.PI / 2));
        const len = Math.hypot(TDU - TDO, GH), ang = Math.atan2(TDU - TDO, GH);
        fest.add(Zyl(0.025, 0.025, len, 6), "#e3eef0", M(gx + s * (TDO + TDU) / 2, GH / 2, q * w2, 0, 0, -s * ang));
        fest.add(Zyl(0.025, 0.025, TDO, 6), "#e3eef0", M(gx + s * TDO / 2, GH, q * w2, 0, 0, Math.PI / 2));
      });
      fest.add(Zyl(0.025, 0.025, GW, 6), "#e3eef0", M(gx + s * TDU, 0.03, 0, Math.PI / 2));
      fest.add(Zyl(0.025, 0.025, GW, 6), "#e3eef0", M(gx + s * TDO, GH, 0, Math.PI / 2));
    });
    const netzT = tex(leinwand(64, 64, (g, w) => {
      g.clearRect(0, 0, w, w); g.strokeStyle = "rgba(255,255,255,1)"; g.lineWidth = 4; g.lineCap = "round";
      g.beginPath(); g.moveTo(0, w / 2); g.lineTo(w / 2, 0); g.lineTo(w, w / 2); g.lineTo(w / 2, w); g.closePath(); g.stroke();
    }), [1, 1]);
    const netzM = merk(new THREE.MeshBasicMaterial({ map: netzT, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, color: lin("#ffffff") }));
    function netzGeo() {
      const pos = [], uv = [], Z = 0.16;
      const quad = (a, b, c, d, ua, ub, uc, ud) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud); };
      const lang = Math.hypot(TDU - TDO, GH);
      quad([0, GH, -w2], [0, GH, w2], [TDO, GH, w2], [TDO, GH, -w2], [-w2 / Z, 0], [w2 / Z, 0], [w2 / Z, TDO / Z], [-w2 / Z, TDO / Z]);
      quad([TDO, GH, -w2], [TDO, GH, w2], [TDU, 0, w2], [TDU, 0, -w2], [-w2 / Z, 0], [w2 / Z, 0], [w2 / Z, lang / Z], [-w2 / Z, lang / Z]);
      [-1, 1].forEach(q => {
        const z = q * w2;
        pos.push(0, 0, z, TDU, 0, z, TDO, GH, z, 0, 0, z, TDO, GH, z, 0, GH, z);
        uv.push(0, 0, TDU / Z, 0, TDO / Z, GH / Z, 0, 0, TDO / Z, GH / Z, 0, GH / Z);
      });
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      return merk(g);
    }
    const ng = netzGeo();
    const netze = [-1, 1].map(s => { const m = mesh(ng, netzM, s * L, 0, 0); m.scale.x = s; return { m, s, t: 0 }; });
    // Eckfahnen
    [-1, 1].forEach(sx => [-1, 1].forEach(sz => {
      fest.add(Zyl(0.03, 0.03, 1.5, 6), "#ffffff", M(sx * L, 0.75, sz * B));
      const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.4, 0, -0.5 * sx, -0.2, 0], 3)); fg.computeVertexNormals();
      fest.add(fg, (sx + sz) % 4 === 0 ? "#ffc531" : "#16b5b0", M(sx * L, 1.5, sz * B));
    }));

    // ---- Tribünen mit bunten Fans, Bannern und Wimpelketten ----
    const HAUT = ["#f6d3b8", "#eec39a", "#e0ab82", "#c98a62", "#f2c6a2", "#d69c72", "#b97a52"];
    const SHIRT = ["#16b5b0", "#ffc531", "#ffffff", "#ff5d8f", "#3fd6d0", "#ffd166", "#7fc8ff", "#16b5b0", "#ffc531", "#8f5cff", "#3ccf91"];
    const HAAR = ["#1a1726", "#2b2233", "#e8b85a", "#c8582b", "#1d2a4a", "#f2d27c"];
    function fansMalen(g, w, h, tifo) {
      const reihen = 8, rh = h / reihen, sk = w / 1024;
      for (let r = 0; r < reihen; r++) {
        g.fillStyle = r % 3 === 0 ? "#bff0ec" : r % 3 === 1 ? "#e9fbf9" : "#fff3c4"; g.fillRect(0, r * rh, w, rh);
        g.fillStyle = r % 2 ? "#16b5b0" : "#ffc531"; g.fillRect(0, r * rh + rh * 0.82, w, rh * 0.18);
        for (let x = 6 * sk + (r % 2) * 8 * sk; x < w; x += 16 * sk) {
          if (Math.random() < 0.06) continue;
          const y = r * rh + rh * 0.8, c = SHIRT[Math.floor(Math.random() * SHIRT.length)], hop = Math.random() * 3 * sk;
          g.fillStyle = c; rr(g, x - 6 * sk, y - 15 * sk - hop, 12 * sk, 15 * sk, 4 * sk); g.fill();
          g.fillStyle = HAUT[Math.floor(Math.random() * HAUT.length)]; g.beginPath(); g.arc(x, y - 19.5 * sk - hop, 4.8 * sk, 0, TAU); g.fill();
          g.fillStyle = HAAR[Math.floor(Math.random() * HAAR.length)]; g.beginPath(); g.arc(x, y - 21 * sk - hop, 4.8 * sk, Math.PI, TAU); g.fill();
          const z = Math.random();
          if (z < 0.3) { g.strokeStyle = c; g.lineWidth = 3 * sk; g.beginPath(); g.moveTo(x - 5 * sk, y - 13 * sk - hop); g.lineTo(x - 9 * sk, y - 27 * sk - hop); g.moveTo(x + 5 * sk, y - 13 * sk - hop); g.lineTo(x + 9 * sk, y - 27 * sk - hop); g.stroke(); }
          else if (z < 0.42) { g.fillStyle = Math.random() < 0.5 ? "#ffc531" : "#16b5b0"; g.fillRect(x - 11 * sk, y - 35 * sk - hop, 22 * sk, 6 * sk); g.fillStyle = "#ffffff"; g.fillRect(x - 3 * sk, y - 35 * sk - hop, 6 * sk, 6 * sk); }
          else if (z < 0.5) { g.strokeStyle = "#ffffff"; g.lineWidth = 1.5 * sk; g.beginPath(); g.moveTo(x + 6 * sk, y - 12 * sk); g.lineTo(x + 6 * sk, y - 40 * sk); g.stroke(); g.fillStyle = ["#ff5d8f", "#16b5b0", "#ffc531", "#8f5cff"][Math.floor(Math.random() * 4)]; g.fillRect(x + 6 * sk, y - 40 * sk, 14 * sk, 9 * sk); }
          else if (z < 0.55) { g.fillStyle = "#ff5d8f"; const hx = x, hy = y - 33 * sk; g.beginPath(); g.moveTo(hx, hy + 5 * sk); g.bezierCurveTo(hx - 9 * sk, hy - 3 * sk, hx - 4 * sk, hy - 9 * sk, hx, hy - 4 * sk); g.bezierCurveTo(hx + 4 * sk, hy - 9 * sk, hx + 9 * sk, hy - 3 * sk, hx, hy + 5 * sk); g.fill(); }
        }
      }
      if (tifo) {   // Fan-Choreo auf der Haupttribüne
        g.save(); g.font = `700 ${Math.round(h * 0.42)}px ${SCHRIFT}`; g.textAlign = "center"; g.textBaseline = "middle";
        g.lineWidth = h * 0.05; g.strokeStyle = "#16b5b0"; g.lineJoin = "round"; g.strokeText(tifo, w / 2, h * 0.48); g.fillStyle = "#ffd23f"; g.fillText(tifo, w / 2, h * 0.48);
        g.restore();
      }
    }
    const FT = sparsam ? 512 : 1024;
    const fansT = tex(leinwand(FT, FT / 4, (g, w, h) => fansMalen(g, w, h)), [1, 1]);
    const banner = sammler(true);
    const bannerT = tex(leinwand(1024, 512, (g, w, h) => {
      const B4 = [["#16b5b0", "#ffffff", "LeonCity FC"], ["#ffc531", "#063b3a", "Hopp, Leon!"], ["#ff5d8f", "#ffffff", "Wir lieben Fussball"], ["#8f5cff", "#ffffff", "Leon 10 - unser Star"]];
      B4.forEach(([bg, fg, t], i) => {
        const y0 = i * h / 4, hh = h / 4;
        g.fillStyle = "#ffffff"; g.fillRect(0, y0, w, hh); g.fillStyle = bg; rr(g, 6, y0 + 6, w - 12, hh - 12, 18); g.fill();
        g.fillStyle = "rgba(255,255,255,.25)"; for (let x = 30; x < w; x += 60) { g.beginPath(); g.arc(x, y0 + 14, 4, 0, TAU); g.fill(); }
        g.fillStyle = fg; g.font = `700 74px ${SCHRIFT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, w / 2, y0 + hh / 2 + 4, w - 200);
        const stern = (cx, cy, r) => { g.beginPath(); for (let k = 0; k < 10; k++) { const rr2 = k % 2 ? r * 0.45 : r, a = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(cx + Math.cos(a) * rr2, cy + Math.sin(a) * rr2); } g.closePath(); g.fill(); };
        g.fillStyle = i === 1 ? "#ffffff" : "#ffd23f"; stern(64, y0 + hh / 2, 34); stern(w - 64, y0 + hh / 2, 34);
      });
    }));
    const tribuenen = [];
    function tribuene(lang, tiefe, hoehe, x, z, ry, opt) {
      const T = M(x, 0, z, 0, ry, 0), tm = m => T.clone().multiply(m);
      const grp = new THREE.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry; scene.add(grp);
      const VORN = 1.3, schraeg = Math.hypot(tiefe, hoehe), wk = Math.atan2(hoehe, tiefe);
      const t = fansT.clone(); t.needsUpdate = true; merk(t); t.repeat.set(Math.max(1, Math.round(lang / 18)), Math.max(1, Math.round(schraeg / 6)));
      const fl = new THREE.Mesh(merk(new THREE.PlaneGeometry(lang, schraeg)), merk(new THREE.MeshLambertMaterial({ map: t })));
      fl.rotation.x = -Math.PI / 2 + wk; fl.position.set(0, VORN + hoehe / 2, -tiefe / 2 - 0.2); grp.add(fl);
      tribuenen.push({ grp, fl, y0: fl.position.y, ph: Math.random() * TAU });
      // Vorderwand (weiß, türkiser Streifen), Rückwand, Seitenwände
      fest.add(new THREE.BoxGeometry(lang + 0.4, VORN, 0.4), "#ffffff", tm(M(0, VORN / 2, -0.2)));
      fest.add(new THREE.BoxGeometry(lang + 0.42, 0.16, 0.42), "#16b5b0", tm(M(0, VORN - 0.1, -0.2)));
      fest.add(new THREE.BoxGeometry(lang + 0.4, hoehe + VORN + 1.2, 0.5), "#16b5b0", tm(M(0, (hoehe + VORN + 1.2) / 2, -tiefe - 0.45)));
      fest.add(new THREE.BoxGeometry(lang + 0.44, 0.26, 0.56), "#ffc531", tm(M(0, hoehe + VORN + 1.25, -tiefe - 0.45)));
      [-1, 1].forEach(q => {
        const sg = new THREE.BufferGeometry(), xx = q * (lang / 2 + 0.2);
        sg.setAttribute("position", new THREE.Float32BufferAttribute([xx, 0, 0, xx, 0, -tiefe - 0.2, xx, VORN + hoehe + 1.2, -tiefe - 0.2, xx, 0, 0, xx, VORN + hoehe + 1.2, -tiefe - 0.2, xx, VORN, 0], 3));
        sg.computeVertexNormals(); fest.add(sg, "#ffffff", T.clone());
      });
      // Dach über den hinteren Reihen
      if (opt.dach) {
        const dy = VORN + hoehe + 3.4, dt = tiefe * 0.55;
        fest.add(new THREE.BoxGeometry(lang + 1.2, 0.22, dt), "#ffffff", tm(M(0, dy, -tiefe + dt / 2 - 0.3, -0.12)));
        fest.add(new THREE.BoxGeometry(lang + 1.24, 0.3, 0.3), "#16b5b0", tm(M(0, dy - 0.02 + Math.sin(0.12) * dt / 2, -tiefe + dt - 0.3)));
        for (let i = 0; i <= 4; i++) fest.add(Zyl(0.12, 0.14, 3.4, 8), "#ffffff", tm(M(-lang / 2 + i * lang / 4, VORN + hoehe + 1.6, -tiefe - 0.45)));
      }
      // Wimpelkette oben
      const wn = Math.floor(lang / 0.9);
      for (let i = 0; i < wn; i++) {
        const xx = -lang / 2 + (i + 0.5) * lang / wn, sag = Math.sin((i % 10) / 10 * Math.PI) * 0.35;
        const wg = new THREE.BufferGeometry(); wg.setAttribute("position", new THREE.Float32BufferAttribute([-0.28, 0, 0, 0.28, 0, 0, 0, -0.5, 0], 3)); wg.computeVertexNormals();
        fest.add(wg, ["#ff5d8f", "#ffc531", "#16b5b0", "#7be08a", "#8f5cff", "#ffffff"][i % 6], tm(M(xx, VORN + hoehe + 1.2 - sag, -tiefe + 0.1)));
      }
      // Banner an der Vorderwand
      (opt.banner || []).forEach(([bx, idx]) => {
        const g = new THREE.PlaneGeometry(5.6, 0.8), uv = g.attributes.uv.array;
        for (let i = 0; i < uv.length; i += 2) uv[i + 1] = 1 - (idx + 1 - uv[i + 1]) / 4;
        banner.add(g, "#ffffff", tm(M(bx, VORN / 2 + 0.05, 0.02)));
      });
    }
    tribuene(2 * L + 10, 9, 6.5, 0, -B - 2.2, 0, { haupt: true, dach: true, banner: [[-10, 0], [0, 3], [10, 1]] });
    tribuene(2 * L + 10, 9, 6.5, 0, B + 2.2, Math.PI, { banner: [[-9, 2], [9, 0]] });
    tribuene(2 * B + 6, 7, 5.5, -L - 3.4, 0, Math.PI / 2, { banner: [[0, 1]] });
    tribuene(2 * B + 6, 7, 5.5, L + 3.4, 0, -Math.PI / 2, { dach: true, banner: [[0, 3]] });
    mesh(banner.bau(), merk(new THREE.MeshLambertMaterial({ map: bannerT, vertexColors: true })));
    // Flutlicht-Masten (weiß mit goldenem Rahmen, Lampen leuchten)
    const lampenT = tex(leinwand(128, 64, (g, w, h) => { g.fillStyle = "#fff6d6"; g.fillRect(0, 0, w, h); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { const gr = g.createRadialGradient(10 + i * 21.5, 11 + j * 21, 0, 10 + i * 21.5, 11 + j * 21, 10); gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.6, "#fffbe8"); gr.addColorStop(1, "#ffe9a8"); g.fillStyle = gr; g.beginPath(); g.arc(10 + i * 21.5, 11 + j * 21, 9, 0, TAU); g.fill(); } }));
    const lampen = sammler(true), glowPos = [];
    const dummy = new THREE.Object3D();
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const x = sx * (L + 10), z = sz * (B + 10.5), hm = 19;
      fest.add(Zyl(0.22, 0.38, hm, 10), "#ffffff", M(x, hm / 2, z));
      for (let k = 2; k < hm - 1; k += 3.2) fest.add(Zyl(0.42, 0.42, 0.18, 10), "#16b5b0", M(x, k, z));
      dummy.position.set(x, hm + 0.6, z); dummy.lookAt(0, 0, 0); dummy.updateMatrix();
      fest.add(new THREE.BoxGeometry(4.2, 2.4, 0.4), "#ffc531", dummy.matrix.clone());
      lampen.add(new THREE.PlaneGeometry(3.8, 2.0), "#ffffff", dummy.matrix.clone().multiply(M(0, 0, 0.21)));
      const v = new THREE.Vector3(0, 0, 0.6).applyMatrix4(dummy.matrix); glowPos.push(v.x, v.y, v.z);
    });
    mesh(lampen.bau(), merk(new THREE.MeshBasicMaterial({ map: lampenT, vertexColors: true })));
    const glowT = tex(leinwand(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(255,250,220,.9)"); gr.addColorStop(0.35, "rgba(255,240,180,.35)"); gr.addColorStop(1, "rgba(255,240,180,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); }));
    const glowG = merk(new THREE.BufferGeometry()); glowG.setAttribute("position", new THREE.Float32BufferAttribute(glowPos, 3));
    const glow = new THREE.Points(glowG, merk(new THREE.PointsMaterial({ map: glowT, size: 9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); scene.add(glow);
    mesh(fest.bau(), farbMat);

    // ---- Ball: klassisches Muster (schwarze Fünfecke auf Weiß) ----
    const ballGeo = (() => {
      const g0 = new THREE.IcosahedronGeometry(BR, sparsam ? 2 : 3), g = g0.index ? g0.toNonIndexed() : g0; if (g !== g0) g0.dispose();
      const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), phi = (1 + Math.sqrt(5)) / 2;
      const Z = [[0, 1, phi], [0, -1, phi], [0, 1, -phi], [0, -1, -phi], [1, phi, 0], [-1, phi, 0], [1, -phi, 0], [-1, -phi, 0], [phi, 0, 1], [-phi, 0, 1], [phi, 0, -1], [-phi, 0, -1]].map(v => new THREE.Vector3(...v).normalize());
      const a = new THREE.Vector3(), weiss = lin("#ffffff"), schwarz = lin("#1d2a4a"), naht = lin("#e6edf2");
      for (let i = 0; i < n; i += 3) {
        a.set(0, 0, 0); for (let k = 0; k < 3; k++) a.add(new THREE.Vector3(p.getX(i + k), p.getY(i + k), p.getZ(i + k)));
        a.normalize(); let m = 0; Z.forEach(z => { m = Math.max(m, a.dot(z)); });
        const c = m > 0.95 ? schwarz : m > 0.93 ? naht : weiss;
        for (let k = 0; k < 3; k++) { col[(i + k) * 3] = c.r; col[(i + k) * 3 + 1] = c.g; col[(i + k) * 3 + 2] = c.b; }
      }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
      return merk(g);
    })();
    const ballMat = merk(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: lin("#000000") }));
    const ballM = mesh(ballGeo, ballMat, 0, BR, 0);
    // weiche Schatten: alle in EINEM Draw Call (8 Spieler + Ball)
    const schattenT = tex(leinwand(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(6,59,58,.5)"); gr.addColorStop(0.55, "rgba(6,59,58,.28)"); gr.addColorStop(1, "rgba(6,59,58,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); }));
    const schattenG = merk(new THREE.PlaneGeometry(1, 1)); schattenG.rotateX(-Math.PI / 2);
    const schatten = new THREE.InstancedMesh(schattenG, merk(new THREE.MeshBasicMaterial({ map: schattenT, transparent: true, depthWrite: false })), 10);
    schatten.renderOrder = 1; schatten.frustumCulled = false; scene.add(schatten);
    const SM = new THREE.Matrix4();
    const setzSchatten = (i, x, z, sx, sz) => { SM.makeScale(sx, 1, sz || sx); SM.setPosition(x, 0.025, z); schatten.setMatrixAt(i, SM); };

    // ---- Spieler: eigene Kicker-Figuren (Trikot mit Nummer, Haare, Schuhe), 8 Draw Calls je Figur ----
    const SL = { trikot: 0, akzent: 1, hose: 2, stutzen: 3, haut: 4, haar: 5, schuh: 6, auge: 7, weiss: 8, hand: 9, mund: 10, sohle: 11, binde: 12, unterarm: 13 };
    const NUMMERN = [1, 4, 5, 7, 9, 10, 11];
    const nummerT = tex(leinwand(512, 512, (g, w) => {
      const c = w / 4; g.clearRect(0, 0, w, w); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      NUMMERN.forEach((n, i) => [0, 1].forEach(d => {
        const k = i + d * 7, x = (k % 4 + 0.5) * c, y = (Math.floor(k / 4) + 0.5) * c;
        g.font = `700 ${n > 9 ? 84 : 100}px ${SCHRIFT}`; g.lineWidth = 12; g.strokeStyle = d ? "rgba(255,255,255,.9)" : "rgba(6,59,58,.55)"; g.strokeText(String(n), x, y + 6);
        g.fillStyle = d ? "#063b3a" : "#ffffff"; g.fillText(String(n), x, y + 6);
      }));
    }));
    const nummerMat = merk(new THREE.MeshBasicMaterial({ map: nummerT, transparent: true, alphaTest: 0.2, depthWrite: false }));
    function kicker(o) {
      // Körper (Hose, Trikot, Hals, Kopf mit Gesicht und Haaren) = eine Geometrie
      const K = sammler(), HY = 1.47;
      K.add(Zyl(0.168, 0.186, 0.2), SL.hose, M(0, 0.7, 0));
      [-1, 1].forEach(s => K.add(Zyl(0.09, 0.098, 0.08), SL.hose, M(s * 0.088, 0.585, 0)));
      const prof = [[0.152, 0.79], [0.166, 0.86], [0.19, 0.99], [0.205, 1.1], [0.198, 1.17], [0.15, 1.222], [0.07, 1.246], [0.001, 1.25]].map(([r, y]) => new THREE.Vector2(r, y));
      K.add(new THREE.LatheGeometry(prof, SEG + 2), SL.trikot, M(0, 0, 0, 0, 0, 0, 1, 1, 0.78));
      K.add(Zyl(0.155, 0.155, 0.035), SL.akzent, M(0, 0.805, 0, 0, 0, 0, 1, 1, 0.8));
      K.add(new THREE.TorusGeometry(0.072, 0.022, 6, SEG + 2), SL.akzent, M(0, 1.24, 0, Math.PI / 2, 0, 0, 1, 0.85, 1));
      [-1, 1].forEach(s => { K.add(new THREE.BoxGeometry(0.03, 0.32, 0.075), SL.akzent, M(s * 0.188, 1.0, 0, 0, 0, s * 0.06)); K.add(Kug(0.072, 8, 6), SL.trikot, M(s * 0.198, 1.16, 0)); });
      K.add(Zyl(0.056, 0.062, 0.09), SL.haut, M(0, 1.275, 0));
      K.add(Kug(0.2, SEG + 4, SEG), SL.haut, M(0, HY, 0, 0, 0, 0, 1, 1.04, 0.96));
      [-1, 1].forEach(s => {
        K.add(Kug(0.045, 8, 6), SL.haut, M(s * 0.196, HY - 0.01, -0.005, 0, 0, 0, 0.55, 1, 0.8));
        K.add(Kug(0.037, 8, 6), SL.auge, M(s * 0.072, HY + 0.02, 0.172, 0, 0, 0, 0.85, 1.2, 0.6));
        K.add(Kug(0.012, 6, 4), SL.weiss, M(s * 0.072 + 0.012, HY + 0.038, 0.192));
        K.add(new THREE.BoxGeometry(0.075, 0.018, 0.02), SL.haar, M(s * 0.074, HY + 0.088, 0.172, -0.2, 0, -s * 0.12));
      });
      K.add(Kug(0.032, 8, 6), SL.haut, M(0, HY - 0.025, 0.19, 0, 0, 0, 1, 0.9, 1));
      K.add(new THREE.TorusGeometry(0.044, 0.011, 4, 10, Math.PI), SL.mund, M(0, HY - 0.058, 0.18, -0.3, 0, Math.PI));
      const kappe = (r, th, rx) => K.add(new THREE.SphereGeometry(r, SEG + 4, 8, 0, TAU, 0, th), SL.haar, M(0, HY + 0.012, -0.01, rx, 0, 0, 1, 1.04, 0.98));
      if (o.frisur === "leon") {
        kappe(0.214, Math.PI * 0.5, -0.34);
        for (let i = 0; i < 7; i++) { const u = (i - 3) / 3; K.add(new THREE.ConeGeometry(0.052, 0.15, 5), SL.haar, M(u * 0.15, HY + 0.18 - Math.abs(u) * 0.05, 0.1 - Math.abs(u) * 0.06, 0.75, 0, -u * 0.45)); }
        K.add(new THREE.ConeGeometry(0.06, 0.16, 5), SL.haar, M(0, HY + 0.215, -0.02, 0.4));
      } else if (o.frisur === "zopf") {
        kappe(0.215, Math.PI * 0.53, -0.24);
        [[0.05, -0.21, 0.078], [-0.06, -0.26, 0.068], [-0.16, -0.275, 0.056], [-0.245, -0.27, 0.042]].forEach(([dy, dz, r]) => K.add(Kug(r, 8, 6), SL.haar, M(0, HY + dy, dz)));
        K.add(new THREE.TorusGeometry(0.05, 0.016, 5, 10), SL.akzent, M(0, HY + 0.0, -0.235, 0.3));
      } else if (o.frisur === "locken") {
        kappe(0.21, Math.PI * 0.5, -0.3);
        for (let i = 0; i < 14; i++) { const a = i * 2.4, r2 = 0.12 + (i % 3) * 0.04; K.add(Kug(0.062, 7, 5), SL.haar, M(Math.cos(a) * r2, HY + 0.17 - r2 * 0.35, Math.sin(a) * r2 - 0.03)); }
      } else if (o.frisur === "seite") {
        kappe(0.212, Math.PI * 0.45, -0.28);
        K.add(Kug(0.09, 9, 6), SL.haar, M(0.05, HY + 0.17, 0.08, 0.2, 0, 0.2, 1.4, 0.55, 1.1));
      } else kappe(0.212, Math.PI * 0.47, -0.3);
      const korper = K.bau();
      // Arme (Ärmel, Unterarm, Hand / Handschuh)
      const armGeo = s => {
        const A = sammler();
        A.add(Zyl(0.066, 0.058, 0.17), SL.trikot, M(0, -0.075, 0));
        A.add(Zyl(0.06, 0.06, 0.026), SL.akzent, M(0, -0.162, 0));
        A.add(Zyl(0.048, 0.045, 0.13), SL.unterarm, M(0, -0.21, 0));
        A.add(Kug(0.047, 8, 6), SL.unterarm, M(0, -0.275, 0));
        A.add(Zyl(0.044, 0.038, 0.2), SL.unterarm, M(0, -0.37, 0.035, -0.35));
        A.add(Kug(0.056, 8, 6), SL.hand, M(0, -0.475, 0.07, 0, 0, 0, 0.9, 1.1, 0.8));
        if (o.binde && s > 0) A.add(Zyl(0.07, 0.07, 0.05), SL.binde, M(0, -0.1, 0));
        return A.bau();
      };
      const oberGeo = () => { const S = sammler(); S.add(Zyl(0.08, 0.067, 0.37), SL.haut, M(0, -0.185, 0)); S.add(Kug(0.067, 8, 6), SL.haut, M(0, -0.36, 0)); return S.bau(); };
      const unterGeo = () => {
        const S = sammler();
        S.add(Zyl(0.067, 0.05, 0.3), SL.stutzen, M(0, -0.16, 0)); S.add(Zyl(0.069, 0.069, 0.045), SL.akzent, M(0, -0.035, 0));
        S.add(new THREE.BoxGeometry(0.11, 0.08, 0.2), SL.schuh, M(0, -0.335, 0.03)); S.add(Kug(0.058, 8, 6), SL.schuh, M(0, -0.34, 0.13, 0, 0, 0, 0.95, 0.68, 1));
        S.add(new THREE.BoxGeometry(0.114, 0.024, 0.26), SL.sohle, M(0, -0.375, 0.06)); S.add(new THREE.BoxGeometry(0.116, 0.016, 0.1), SL.weiss, M(0, -0.31, 0.02));
        return S.bau();
      };
      const root = new THREE.Group(), k = new THREE.Group(); root.add(k); root.scale.setScalar(o.groesse || 0.9);
      const geos = [korper];
      k.add(new THREE.Mesh(korper, farbMat));
      const arme = [1, -1].map(s => { const g = armGeo(s); geos.push(g); const a = new THREE.Group(); a.position.set(s * 0.215, 1.175, 0); a.add(new THREE.Mesh(g, farbMat)); k.add(a); return a; });
      const hand = new THREE.Object3D(); hand.position.set(0, -0.56, 0.08); arme[0].add(hand);
      const huefte = [], knie = [];
      [1, -1].forEach(s => {
        const go = oberGeo(), gu = unterGeo(); geos.push(go, gu);
        const h = new THREE.Group(); h.position.set(s * 0.088, 0.75, 0); h.add(new THREE.Mesh(go, farbMat)); k.add(h);
        const kn = new THREE.Group(); kn.position.y = -0.36; kn.add(new THREE.Mesh(gu, farbMat)); h.add(kn);
        huefte.push(h); knie.push(kn);
      });
      const nrGeo = merk(new THREE.PlaneGeometry(0.21, 0.21));
      const nr = new THREE.Mesh(nrGeo, nummerMat); nr.position.set(0, 1.01, -0.158); nr.rotation.y = Math.PI; nr.renderOrder = 2; k.add(nr); if (o.ohneNr) nr.visible = false;
      const kopf = new THREE.Object3D(); kopf.position.set(0, HY + 0.32, 0); k.add(kopf);
      const pal = Array.from({ length: 14 }, () => new THREE.Color());
      pal[SL.haut].copy(lin(o.haut)); pal[SL.haar].copy(lin(o.haar)); pal[SL.auge].copy(lin("#1d2a4a")); pal[SL.weiss].copy(lin("#ffffff")); pal[SL.mund].copy(lin("#d9466f")); pal[SL.binde].copy(lin("#ffc531"));
      function faerben() {
        geos.forEach(g => { const sl = g.userData.slot, c = g.attributes.color.array; for (let i = 0; i < sl.length; i++) { const p = pal[sl[i]]; c[i * 3] = p.r; c[i * 3 + 1] = p.g; c[i * 3 + 2] = p.b; } g.attributes.color.needsUpdate = true; });
      }
      let ph = Math.random() * TAU, kickT = 0, nummer = 0, dunkel = false;
      function setzNummer() {
        const i = Math.max(0, NUMMERN.indexOf(nummer)), cell = i + (dunkel ? 7 : 0), u0 = (cell % 4) / 4, v1 = 1 - Math.floor(cell / 4) / 4, u1 = u0 + 0.25, v0 = v1 - 0.25;
        const uv = nrGeo.attributes.uv; uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0); uv.needsUpdate = true;
      }
      return {
        root, hoehe: 1.72 * (o.groesse || 0.9), kopf, hand,
        kit(kt, n) {
          pal[SL.trikot].copy(lin(kt.trikot)); pal[SL.akzent].copy(lin(kt.akzent)); pal[SL.hose].copy(lin(kt.hose)); pal[SL.stutzen].copy(lin(kt.stutzen));
          pal[SL.schuh].copy(lin(o.schuh || kt.schuh || "#ffffff")); pal[SL.sohle].copy(lin(kt.sohle || kt.akzent));
          pal[SL.unterarm].copy(lin(kt.langarm ? kt.trikot : o.haut)); pal[SL.hand].copy(lin(kt.handschuh || o.haut));
          faerben();
          const c = pal[SL.trikot]; dunkel = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.42; nummer = n; setzNummer();
        },
        kick() { kickT = 0.32; },
        update(dt, st, t) {
          const v = st.v || 0; ph += dt * (3.2 + v * 1.85);
          const sw = Math.min(1, v / 5.5) * (st.sprint ? 1.1 : 0.95);
          let hipL = Math.sin(ph) * sw, hipR = -hipL;
          let kneeL = Math.max(0, Math.sin(ph - 1.3)) * sw * 1.6 + 0.06, kneeR = Math.max(0, Math.sin(ph + Math.PI - 1.3)) * sw * 1.6 + 0.06;
          let armL = -hipL * 0.95, armR = -hipR * 0.95, armLz = 0.1 + sw * 0.1, armRz = -armLz;
          let lean = Math.min(0.3, v * 0.035) + (st.sprint ? 0.08 : 0), bodyY = Math.abs(Math.cos(ph)) * 0.055 * Math.min(1, v / 3), roll = 0, kx = 0, ky = 0;
          if (v < 0.6 && !st.bereit) { const a = Math.sin(t * 2 + ph) * 0.03; armL += a; armR -= a; bodyY = Math.sin(t * 2.2 + ph) * 0.008; }
          if (st.bereit && v < 1.5) { const w = Math.sin(t * 5.5 + ph * 0.3); kneeL = 0.55 + w * 0.08; kneeR = 0.55 - w * 0.08; hipL = hipR = -0.32; bodyY -= 0.07 - Math.abs(w) * 0.02; armL = armR = -0.75; armLz = 0.6 + w * 0.05; armRz = -0.6 + w * 0.05; lean = 0.2; }   // Torwart tänzelt leicht
          if (st.halten) { armL = armR = -1.15; armLz = 0.28; armRz = -0.28; }
          if (st.fang) { armL = armR = -1.45; armLz = 0.35; armRz = -0.35; }
          if (kickT > 0) {
            kickT -= dt; const q = 1 - kickT / 0.32;
            hipR = q < 0.35 ? lerp(0, 0.9, q / 0.35) : lerp(0.9, -1.35, Math.min(1, (q - 0.35) / 0.4));
            kneeR = q < 0.35 ? 1.3 * q / 0.35 : lerp(1.3, 0.05, Math.min(1, (q - 0.35) / 0.4));
            hipL = 0.1; kneeL = 0.15; armL = -0.5; armR = 0.6; armLz = 0.7; armRz = -0.5; lean = 0.06;
          }
          if (st.flieger) { armL = armR = 0; armLz = 1.45; armRz = -1.45; roll = Math.sin(t * 4) * 0.3; }
          else if (st.jubel) { armL = armR = -2.8 + Math.sin(t * 12) * 0.25; armLz = 0.35; armRz = -0.35; bodyY = Math.abs(Math.sin(t * 7)) * 0.35; lean = 0; hipL = hipR = 0.05; kneeL = kneeR = 0.1 + Math.abs(Math.sin(t * 7)) * 0.4; }
          if (st.winken) { armR = -2.6 + Math.sin(t * 9) * 0.3; armRz = -0.3 - Math.sin(t * 9) * 0.35; lean = 0.12; }   // winkt beim Rausgehen
          if (st.karte) { armL = -3.05; armLz = 0.12; }   // Schiri hält die Karte hoch
          if (st.spray) { armL = -0.85; armLz = 0.05; lean = 0.32; }   // Schiri sprüht die Freistoß-Linie
          if (st.mauer) { armL = armR = -0.62; armLz = -0.42; armRz = 0.42; lean = 0.04; }   // Mauer: Hände vor dem Bauch
          if (st.slide > 0) {   // Grätsche: nach hinten gelehnt, ein Bein lang nach vorn
            const e = Math.min(1, st.slide / 0.15), r = st.slide > 0.85 ? (1 - st.slide) / 0.15 : 1, q = e * r;
            kx = -0.8 * q; bodyY = -0.42 * q; lean = 0; hipL = -0.9 * q; kneeL = 0.05; hipR = 0.1 * q; kneeR = 1.7 * q;
            armL = -1.2 * q; armLz = 0.9 * q; armR = 1.0 * q; armRz = -0.5 * q;
          }
          if (st.fall > 0) {   // lustig umpurzeln und sofort wieder aufstehen
            const f = st.fall;
            if (f < 0.25) { kx = -1.5 * f / 0.25; bodyY = 0.12 * f / 0.25; }
            else if (f < 0.72) { kx = -1.5; bodyY = 0.12; }
            else { const q = (f - 0.72) / 0.28; kx = -1.5 * (1 - q); bodyY = 0.12 * (1 - q) + Math.sin(q * Math.PI) * 0.35; ky = q * TAU; }
            if (f > 0.1 && f < 0.8) { const w = Math.sin(t * 22); hipL = -1.1 + w * 0.45; hipR = -1.1 - w * 0.45; kneeL = kneeR = 0.4; armL = -2.4 + w * 0.5; armR = -2.4 - w * 0.5; armLz = 0.9; armRz = -0.9; }
            lean = 0;
          }
          if (st.roll) {   // Torwart-Hechtsprung zur Seite
            const h = Math.abs(st.roll); roll = Math.sign(st.roll) * h * 1.3; bodyY = Math.sin(Math.min(1, h) * Math.PI / 2) * 0.28;
            armL = armR = -2.9 * h; armLz = 0.25; armRz = -0.25; hipL = 0.15 * h; hipR = -0.1 * h; kneeL = kneeR = 0.15; lean = 0;
          } else if (st.vor) {   // Hechtsprung nach vorn
            const h = st.vor; kx = 1.35 * h; bodyY = 0.12 * h; armL = armR = -2.6 * h; armLz = 0.3; armRz = -0.3; hipL = hipR = 0.25 * h; lean = 0;
          }
          huefte[0].rotation.x = hipL; huefte[1].rotation.x = hipR; knie[0].rotation.x = kneeL; knie[1].rotation.x = kneeR;
          arme[0].rotation.set(armL, 0, armLz); arme[1].rotation.set(armR, 0, armRz);
          k.rotation.set(lean + kx, ky, roll); k.position.y = bodyY;
        },
        dispose() { }
      };
    }
    // Wer sieht wie aus (Leon: schwarze Stachelfrisur, goldene Schuhe, Kapitänsbinde; Hüseyin: groß, ohne Bart)
    const AUSSEHEN = {
      leon: { haut: "#c08d62", haar: "#0b0a10", frisur: "leon", groesse: 0.9, schuh: "#ffc531", binde: true },
      hueseyin: { haut: "#c48c62", haar: "#0b0a0e", frisur: "seite", groesse: 1.07 },
      tom: { haut: "#f2c6a2", haar: "#e8b85a", frisur: "kurz", groesse: 0.88 },
      lina: { haut: "#c98a62", haar: "#2b2233", frisur: "zopf", groesse: 0.86 },
      tw1: { haut: "#eec39a", haar: "#c8582b", frisur: "kurz", groesse: 0.97 },
      g1: { haut: "#f6d3b8", haar: "#e8b85a", frisur: "locken", groesse: 0.9 },
      g2: { haut: "#a86b4a", haar: "#1a1726", frisur: "kurz", groesse: 0.92 },
      g3: { haut: "#eec39a", haar: "#2b2233", frisur: "zopf", groesse: 0.88 }
    };
    const ARTEN = ["hueseyin", "leon", "tom", "lina", "tw1", "g1", "g2", "g3"];
    const fig = {};
    ARTEN.forEach(art => { const f = kicker(AUSSEHEN[art]); scene.add(f.root); fig[art] = f; });
    // Schiedsrichterin Frida: lila-goldenes Trikot, freundlich, mit Karte in der Hand (nur wenn sie sie zeigt)
    const schiriF = kicker({ haut: "#f2c6a2", haar: "#ff9a3d", frisur: "zopf", groesse: 0.95, ohneNr: true }); scene.add(schiriF.root);
    schiriF.kit({ trikot: "#c86bff", akzent: "#ffd23f", hose: "#ffffff", stutzen: "#c86bff", schuh: "#ffffff", sohle: "#ffd23f" }, 1);
    const karteMat = merk(new THREE.MeshBasicMaterial({ color: lin("#ffd23f"), side: THREE.DoubleSide }));
    const karteMesh = new THREE.Mesh(merk(new THREE.PlaneGeometry(0.26, 0.36)), karteMat); karteMesh.position.set(0, -0.17, 0.03); karteMesh.visible = false; schiriF.hand.add(karteMesh);
    const dose = new THREE.Mesh(merk(new THREE.CylinderGeometry(0.045, 0.045, 0.17, 8)), merk(new THREE.MeshLambertMaterial({ color: lin("#ffffff"), emissive: lin("#3a3a55"), emissiveIntensity: 0.2 }))); dose.position.set(0, -0.12, 0.05); dose.visible = false; schiriF.hand.add(dose);
    const KGELB = lin("#ffd23f"), KROT = lin("#ff4d6d");
    let gegnerTeam = TEAMS[0];
    const kitTeam = t => ({ trikot: t.f, akzent: t.f2, hose: t.h, stutzen: t.f, schuh: "#ffffff", sohle: t.f2 === "#ffffff" ? t.f : t.f2 });
    const kitTw0 = { trikot: "#ffd84a", akzent: "#16b5b0", hose: "#1d2a4a", stutzen: "#ffd84a", langarm: true, handschuh: "#3fe0d8", schuh: "#ffffff", sohle: "#16b5b0" };
    const kitTw1 = t => { const rosa = /^#ff(9e|6f)/.test(t.f); return { trikot: rosa ? "#ffd84a" : "#ff6fb5", akzent: "#ffffff", hose: "#ffffff", stutzen: rosa ? "#ffd84a" : "#ff6fb5", langarm: true, handschuh: "#ffc531", schuh: "#ffffff", sohle: "#ffffff" }; };
    const NR = { leon: 10, tom: 7, lina: 5, tw1: 1, g1: 9, g2: 11, g3: 4 };
    function kitsSetzen(rolle) {
      ARTEN.forEach(art => {
        const tw0 = art === (rolle === "tw" ? "leon" : "hueseyin"), team1 = /^(tw1|g\d)$/.test(art);
        const kt = art === "tw1" ? kitTw1(gegnerTeam) : team1 ? kitTeam(gegnerTeam) : tw0 ? kitTw0 : kitTeam(HEIM);
        fig[art].kit(kt, art === "hueseyin" ? (tw0 ? 1 : 9) : NR[art]);
      });
    }
    kitsSetzen("sturm");
    // Namensschilder über Leon und Hüseyin
    function schild(txt, farbe) {
      const t = tex(leinwand(256, 64, (g, w, h) => { g.font = `700 40px ${SCHRIFT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; g.lineWidth = 10; g.strokeStyle = "#ffffff"; g.strokeText(txt, w / 2, h / 2 + 2); g.fillStyle = farbe; g.fillText(txt, w / 2, h / 2 + 2); }));
      const s = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false }))); s.scale.set(1.9, 0.48, 1); s.renderOrder = 5; scene.add(s); return s;
    }
    const schildLeon = schild("Leon", "#0b9f99"), schildHue = schild("Hüseyin", "#e0a325");
    // goldener Ring unter dem gesteuerten Spieler, Pfeil darüber
    const ring = mesh(merk(new THREE.RingGeometry(0.55, 0.75, 32)), merk(new THREE.MeshBasicMaterial({ color: lin("#ffc531"), transparent: true, opacity: 0.95, depthWrite: false })), 0, 0.04, 0);
    ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2;
    const pfeil = new THREE.Mesh(merk(new THREE.ConeGeometry(0.2, 0.36, 4)), basic("#ffc531")); pfeil.rotation.x = Math.PI; scene.add(pfeil);
    // Ziel-Pfeil am Boden (rechter Stick): zeigt Richtung und Kraft
    const zielForm = new THREE.Shape(); zielForm.moveTo(-0.13, 0); zielForm.lineTo(0.13, 0); zielForm.lineTo(0.13, 0.72); zielForm.lineTo(0.32, 0.72); zielForm.lineTo(0, 1); zielForm.lineTo(-0.32, 0.72); zielForm.lineTo(-0.13, 0.72); zielForm.closePath();
    const zielG = merk(new THREE.ShapeGeometry(zielForm)); zielG.rotateX(Math.PI / 2);
    const zielMat = merk(new THREE.MeshBasicMaterial({ color: lin("#ffc531"), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    const zielPfeil = mesh(zielG, zielMat, 0, 0.05, 0); zielPfeil.renderOrder = 3; zielPfeil.visible = false;
    // goldener Kreis: hier kommt der Schuss aufs Tor (Hilfe für Torwart Leon)
    const markeM = merk(new THREE.MeshBasicMaterial({ color: lin("#ffd23f"), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, depthTest: false }));
    const marke = mesh(merk(new THREE.RingGeometry(0.3, 0.44, 28)), markeM, 0, 1, 0); marke.rotation.y = Math.PI / 2; marke.renderOrder = 6; marke.visible = false;
    // Freistoß: gestrichelte Flugbahn (ein Draw Call) und leuchtend goldener Zielpunkt im Tor
    const punktT = tex(leinwand(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.55, "rgba(255,255,255,1)"); gr.addColorStop(0.75, "rgba(255,255,255,.5)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, w); }));
    const BN = 34, bPos = new Float32Array(BN * 3), bCol = new Float32Array(BN * 3);
    const bGeo = merk(new THREE.BufferGeometry()); bGeo.setAttribute("position", new THREE.BufferAttribute(bPos, 3)); bGeo.setAttribute("color", new THREE.BufferAttribute(bCol, 3));
    const bahnP = new THREE.Points(bGeo, merk(new THREE.PointsMaterial({ size: 13, sizeAttenuation: false, map: punktT, vertexColors: true, transparent: true, depthWrite: false, depthTest: true, alphaTest: 0.05 })));
    bahnP.frustumCulled = false; bahnP.renderOrder = 7; bahnP.visible = false; scene.add(bahnP);
    const kernM = merk(new THREE.MeshBasicMaterial({ color: lin("#ffe27a"), transparent: true, opacity: 0.95, depthWrite: false, depthTest: true, side: THREE.DoubleSide }));
    const zielKern = mesh(merk(new THREE.CircleGeometry(0.2, 24)), kernM, 0, 1, 0); zielKern.rotation.y = Math.PI / 2; zielKern.renderOrder = 7; zielKern.visible = false;
    const BGOLD = lin("#ffd23f"), BWEISS = lin("#fff6c8"), BROSA = lin("#ff8fbf"), MGOLD = lin("#ffd23f");
    // Freistoßspray: weiße Schaumlinie vor der Mauer und Halbkreis am Ball (je ein Draw Call, nur beim Freistoß)
    const sprayT = tex(leinwand(256, 32, (g, w, h) => {
      for (let i = 0; i < 520; i++) { const x = 4 + Math.random() * (w - 8), r = Math.random(), y = h / 2 + (Math.random() - 0.5) * h * 0.6 * r; g.fillStyle = `rgba(255,255,255,${0.55 + Math.random() * 0.45})`; g.beginPath(); g.arc(x, y, 1.2 + Math.random() * 2.4 * (1 - r * 0.6), 0, TAU); g.fill(); }
    }));
    const sprayM = merk(new THREE.MeshBasicMaterial({ map: sprayT, transparent: true, depthWrite: false, opacity: 0.95 }));
    const sprayG = merk(new THREE.PlaneGeometry(1, 0.3)); sprayG.rotateX(-Math.PI / 2); sprayG.translate(0.5, 0, 0);
    const sprayLinie = new THREE.Mesh(sprayG, sprayM); sprayLinie.renderOrder = 1; sprayLinie.visible = false; scene.add(sprayLinie);
    // Torwart hat den Ball: gestrichelter Halbkreis zeigt den Abstand, den die Gegner halten müssen
    const abstG = merk(new THREE.RingGeometry(TW_ABST - 0.2, TW_ABST, 56, 1, -Math.PI / 2, Math.PI)); abstG.rotateX(-Math.PI / 2);
    const abstRing = new THREE.Mesh(abstG, merk(new THREE.MeshBasicMaterial({ color: lin("#fff6c8"), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }))); abstRing.renderOrder = 1; abstRing.visible = false; scene.add(abstRing);
    const sprayBM = merk(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.85, side: THREE.DoubleSide }));
    const sprayBogen = new THREE.Mesh(merk(new THREE.RingGeometry(0.4, 0.47, 20, 1, 0, Math.PI)), sprayBM); sprayBogen.renderOrder = 1; sprayBogen.visible = false; scene.add(sprayBogen);

    // ---- Funken (Feuerschweif, Rasen-Fetzen) und Sternchen über Umgefallenen: je ein Draw Call ----
    const sternT = tex(leinwand(64, 64, (g, w) => {
      const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.45, "rgba(255,255,255,.85)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? w * 0.2 : w * 0.5, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); } g.closePath(); g.fill();
    }));
    const PN = sparsam ? 110 : 240, fPos = new Float32Array(PN * 3), fCol = new Float32Array(PN * 3), fVel = new Float32Array(PN * 3), fLeben = new Float32Array(PN), fMax = new Float32Array(PN), fArt = new Uint8Array(PN);
    for (let i = 0; i < PN; i++) fPos[i * 3 + 1] = -50;
    const fGeo = merk(new THREE.BufferGeometry()); fGeo.setAttribute("position", new THREE.BufferAttribute(fPos, 3)); fGeo.setAttribute("color", new THREE.BufferAttribute(fCol, 3));
    const funkenP = new THREE.Points(fGeo, merk(new THREE.PointsMaterial({ size: 0.36, map: sternT, vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.05 }))); funkenP.frustumCulled = false; scene.add(funkenP);
    let fNext = 0, fAktiv = 0;
    const FEUER = ["#fff3a0", "#ffd23f", "#ff9a2e", "#ff5d8f"].map(lin), RASEN = ["#4cc85d", "#7be08a", "#ffffff", "#62d76c"].map(lin), GOLD = ["#ffd23f", "#fff3a0", "#ffffff", "#7fe9ff"].map(lin), SCHAUM = ["#ffffff", "#ffffff", "#f4fbff", "#e8f6ff"].map(lin);
    function funke(x, y, z, vx, vy, vz, art, leben) {
      const i = fNext; fNext = (fNext + 1) % PN;
      fPos[i * 3] = x; fPos[i * 3 + 1] = y; fPos[i * 3 + 2] = z; fVel[i * 3] = vx; fVel[i * 3 + 1] = vy; fVel[i * 3 + 2] = vz; fLeben[i] = fMax[i] = leben; fArt[i] = art; fAktiv = 2;
    }
    const SN = 24, sPos = new Float32Array(SN * 3); for (let i = 0; i < SN; i++) sPos[i * 3 + 1] = -50;
    const sGeo = merk(new THREE.BufferGeometry()); sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    const sterneP = new THREE.Points(sGeo, merk(new THREE.PointsMaterial({ size: 0.26, map: sternT, color: lin("#ffd23f"), transparent: true, depthWrite: false, alphaTest: 0.05, depthTest: false }))); sterneP.frustumCulled = false; sterneP.renderOrder = 6; scene.add(sterneP);

    // ---- Konfetti (ein Draw Call) ----
    const KN = sparsam ? 240 : 420, kPos = new Float32Array(KN * 3), kCol = new Float32Array(KN * 3), kVel = new Float32Array(KN * 3);
    const BUNT = ["#ff5d8f", "#ffc531", "#16b5b0", "#7be08a", "#ffffff", "#b69cff", "#3fd6d0"].map(lin);
    for (let i = 0; i < KN; i++) { const c = BUNT[i % BUNT.length]; kCol[i * 3] = c.r; kCol[i * 3 + 1] = c.g; kCol[i * 3 + 2] = c.b; kPos[i * 3 + 1] = -50; }
    const kGeo = merk(new THREE.BufferGeometry()); kGeo.setAttribute("position", new THREE.BufferAttribute(kPos, 3)); kGeo.setAttribute("color", new THREE.BufferAttribute(kCol, 3));
    const konf = new THREE.Points(kGeo, merk(new THREE.PointsMaterial({ size: 0.24, vertexColors: true, sizeAttenuation: true }))); konf.frustumCulled = false; scene.add(konf);
    let konfT = 0;
    function konfetti(cx, cz, breite, hoch) {
      for (let i = 0; i < KN; i++) {
        kPos[i * 3] = cx + rnd(-breite, breite); kPos[i * 3 + 1] = hoch ? rnd(0.5, 2) : rnd(6, 14); kPos[i * 3 + 2] = cz + rnd(-breite * 0.7, breite * 0.7);
        kVel[i * 3] = rnd(-1.4, 1.4); kVel[i * 3 + 1] = hoch ? rnd(4, 9) : rnd(-3.5, -1.5); kVel[i * 3 + 2] = rnd(-1.4, 1.4);
      }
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
      const podest = new THREE.Mesh(merk(new THREE.CylinderGeometry(2.6, 2.8, 0.5, 32)), lambert("#ffffff")); podest.position.y = -0.6; g.add(podest);
      const podRing = new THREE.Mesh(merk(new THREE.TorusGeometry(2.65, 0.1, 6, 40)), lambert("#ffc531")); podRing.rotation.x = Math.PI / 2; podRing.position.y = -0.35; g.add(podRing);
      g.position.set(0, 0.85, 0); g.visible = false; scene.add(g); pokalGrp = g;
      return g;
    }

    // ---- Kamera ----
    let W = 1, H = 1, kamArt = "orbit", kamT = 0, torJ = null, superAn = false;
    const kamPos = new THREE.Vector3(0, 20, 26), kamZiel = new THREE.Vector3(), kamSollPos = new THREE.Vector3(), kamSollZiel = new THREE.Vector3();
    const folge = { x: 0, z: 0 };
    let elferKam = null, fsFlug = null, fsFlugNach = 0;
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
        if (kamArt === "jubel" && sp) { const l = leonVon(sp); kamSollPos.set(l.x + (quer ? 0 : -6), 6, l.z + (quer ? 9 : 0)); kamSollZiel.set(l.x, 1, l.z); }
      } else if (kamArt === "pokal") {
        const a = t * 0.25;
        kamSollPos.set(Math.sin(a) * (quer ? 9 : 12), quer ? 4.2 : 5.5, Math.cos(a) * (quer ? 9 : 12)); kamSollZiel.set(0, quer ? 1.9 : 1.4, 0);
      } else if (kamArt === "elfer" && elferKam) {
        kamSollPos.copy(elferKam.pos); kamSollZiel.copy(elferKam.ziel);
      } else if (kamArt === "torjubel" && torJ && torJ.p) {   // Torjubel: nah ran an den Torschützen
        const p = torJ.p, a = kamT * 0.35 + (quer ? 0.5 : 0.2), r = quer ? 5.2 : 6.5;
        kamSollPos.set(p.x - Math.cos(a) * r * sgn(torJ.team), quer ? 2.4 : 3.2, p.z + Math.sin(a) * r * (p.z > 0 ? -1 : 1) + (p.z > 0 ? -1 : 1));
        kamSollZiel.set(p.x, 1.1, p.z);
      } else if (kamArt === "super" && sp) {   // Superschuss: hinter dem Ball her
        const b = sp.ball, s = sgn(sp.ball.team >= 0 ? sp.ball.team : 0), gx = s * L;
        const dx = gx - b.x, dz = -b.z, d = Math.max(1, Math.hypot(dx, dz));
        kamSollPos.set(b.x - dx / d * 5.2, 2.8 + b.y * 0.5, b.z - dz / d * 5.2 + (quer ? 3.4 : 2.0));
        kamSollZiel.set(lerp(b.x, gx, 0.5), 0.9, lerp(b.z, 0, 0.5));
      } else if (kamArt === "foul" && sp && sp.foul) {   // Pfiff: kurz hin zum Foul
        const F = sp.foul;
        if (quer) { kamSollPos.set(F.x, 5.2, F.z + 7.2); kamSollZiel.set(F.x, 0.5, F.z); }
        else { kamSollPos.set(F.x - 7.4, 7.2, F.z * 0.6); kamSollZiel.set(F.x + 1.2, 0.2, F.z * 0.85); }
      } else if (kamArt === "fs" && sp && sp.fs) {   // Freistoß: hinter dem Ball, Blick aufs Tor
        const F = sp.fs, back = quer ? 7.5 : 9.5, hh = quer ? 2.7 : 3.6, seit = quer ? 0.9 : 0.6, an = F.phase === "anlauf" ? Math.min(1, F.t / 0.75) : 0;
        const vorZiel = quer ? 0.6 : 0.52;   // Blick zwischen Ball und Tor, näher am Tor
        kamSollPos.set(F.x - F.u.x * (back - an * 1.2) - F.u.z * seit, hh - an * 0.35, F.z - F.u.z * (back - an * 1.2) + F.u.x * seit);
        kamSollZiel.set(lerp(F.x, F.gx, vorZiel), quer ? 0.75 : 0.55, lerp(F.z, 0, vorZiel));
      } else if (kamArt === "fsflug" && sp) {   // Freistoß im Flug: Kamera folgt dem Ball von hinten, in Zeitlupe
        const b = sp.ball, K = b.kurve, gx = fsFlug ? fsFlug.gx : sgn(b.team >= 0 ? b.team : 0) * L;
        if (K) { fsFlug.bx = b.x; fsFlug.by = b.y; fsFlug.bz = b.z; fsFlug.z1 = K.z1; }
        const F = fsFlug, ux = F.ux, uz = F.uz, sg = Math.sign(gx), stopp = Math.abs(gx - F.bx) < 4.5;   // kurz vor dem Tor bleibt sie stehen: Tor, Torwart und Netz im Bild
        if (!stopp) { F.kx = F.bx; F.kz = F.bz; F.ky = F.by; }
        const kx = F.kx != null ? F.kx : F.bx, kz = F.kz != null ? F.kz : F.bz, zurueck = quer ? 5 : 6.5;
        const sw = F.seite || 1;   // leicht seitlich versetzt, damit die Mauer nicht das Bild verdeckt
        kamSollPos.set(kx - ux * zurueck - uz * 1.8 * sw, (quer ? 3.0 : 3.8) + (F.ky || 0) * 0.35, kz - uz * zurueck + ux * 1.8 * sw);
        kamSollZiel.set(gx - sg * 0.5, 1.0, lerp(kz, F.z1, 0.5) * 0.6);
      } else if (sp && sp.leonTw && sp.twKam) {   // Torwart-Sicht: tief hinter dem eigenen Tor, Blick ins Feld
        const b = sp.ball;
        folge.x += (clamp(b.x, -L, L) - folge.x) * Math.min(1, dt * 2); folge.z += (clamp(b.z, -B, B) - folge.z) * Math.min(1, dt * 2);
        const vorn = clamp((folge.x + L) / (2 * L), 0, 1), cz = clamp(folge.z * 0.2, -1.6, 1.6);
        if (quer) { kamSollPos.set(-L - 4.6, 5.0, cz); kamSollZiel.set(-L + 3.2 + vorn * 3, 0, cz + folge.z * 0.3); }
        else { kamSollPos.set(-L - 6.0, 8.0, cz * 0.5); kamSollZiel.set(-L + 1.8 + vorn * 2, 0, cz * 0.5 + folge.z * 0.15); }
      } else if (sp) {
        const b = sp.ball, c = sp.ctrl || b, w = sp.leonTw ? 0.12 : 0.25;
        const fx = lerp(b.x, c.x, w), fz = lerp(b.z, c.z, w);
        folge.x += (fx - folge.x) * Math.min(1, dt * 3); folge.z += (fz - folge.z) * Math.min(1, dt * 3);
        if (quer) {
          const tx = clamp(folge.x, sp.leonTw ? -L + 2.8 : -L + 5.5, L - 5.5), tz = clamp(folge.z, -B + 3, B - 3.5), dz = sp.leonTw ? 0.9 : -0.3;
          kamSollPos.set(tx, 9.4, tz + 8.0 + dz); kamSollZiel.set(tx, 0, tz + dz);
        } else {
          const tx = clamp(folge.x, -L + 6, L - 6), tz = clamp(folge.z * 0.5, -3, 3);
          if (sp.leonTw) { const ux = clamp(folge.x, -L + 4.5, L - 6); kamSollPos.set(ux + 7.5, 20, tz); kamSollZiel.set(ux - 2, 0, tz); }
          else { kamSollPos.set(tx - 8.2, 18.5, tz); kamSollZiel.set(tx + 3.6, 0, tz); }
        }
      }
    }
    // Aufstellung im Turnierbaum: beide Teams am Mittelkreis
    function vorschauPos(rolle) {
      const tw = rolle === "tw" ? "leon" : "hueseyin", st = rolle === "tw" ? "hueseyin" : "leon";
      return { [tw]: [-L + 0.8, 0, Math.PI / 2], [st]: [-2, 0, Math.PI / 2], tom: [-3, 3, Math.PI / 2], lina: [-3, -3, Math.PI / 2], tw1: [L - 0.8, 0, -Math.PI / 2], g1: [2, 0, -Math.PI / 2], g2: [3, -3, -Math.PI / 2], g3: [3, 3, -Math.PI / 2] };
    }
    let vorschau = vorschauPos("sturm");
    const ZST = {};   // wiederverwendetes Zustands-Objekt für die Figuren
    const api3d = {
      groesse: groesseSetzen,
      kamera(art) {
        kamArt = art; kamT = 0;
        if (art === "spiel" && spiel) { folge.x = spiel.ball.x; folge.z = spiel.ball.z; kameraSoll(1, zeitT, spiel); kamPos.copy(kamSollPos); kamZiel.copy(kamSollZiel); if (spiel.leonTw && spiel.twKam) { camera.fov = W >= H ? 56 : 62; camera.updateProjectionMatrix(); } }
      },
      weich(art) { kamArt = art; kamT = 0; },
      foul() { if (kamArt === "spiel" || kamArt === "super") { kamArt = "foul"; kamT = 0; } },
      freistoss(fs) { kamArt = fs.team === 1 && spiel && spiel.leonTw && spiel.twKam ? "spiel" : "fs"; kamT = 0; },
      fsSchuss(team) {
        const sp = spiel, b = sp && sp.ball, K = b && b.kurve;
        if (team === 1 && sp.leonTw && sp.twKam) { kamArt = "spiel"; kamT = 0; return; }
        if (!K) { kamArt = "super"; kamT = 0; return; }
        const dx = K.x1 - K.x0, dz = K.z1 - K.z0, d = Math.hypot(dx, dz) || 1;
        const M = sp.mauer && sp.mauer.length ? sp.mauer : null, mx = M ? M.reduce((a, m) => a + m.x, 0) / M.length : K.x0, mz = M ? M.reduce((a, m) => a + m.z, 0) / M.length : K.z0;
        const seite = (dx / d) * (mz - K.z0) - (dz / d) * (mx - K.x0) > 0 ? -1 : 1;   // auf die Seite, wo die Mauer nicht steht
        fsFlug = { gx: sgn(team) * L, ux: dx / d, uz: dz / d, bx: b.x, by: b.y, bz: b.z, z1: K.z1, seite };
        kamArt = "fsflug"; kamT = 0;
      },
      // Blickrichtung der Kamera auf dem Rasen (für die Torwart-Sicht-Steuerung)
      blick() { const dx = kamZiel.x - kamPos.x, dz = kamZiel.z - kamPos.z, l = Math.hypot(dx, dz); return l > 0.01 ? { x: dx / l, z: dz / l } : { x: 1, z: 0 }; },
      kam: () => ({ x: +camera.position.x.toFixed(2), y: +camera.position.y.toFixed(2), z: +camera.position.z.toFixed(2), art: kamArt }),
      // Bildschirm-Punkt → Punkt in der Torebene (Freistoß: ins Tor tippen)
      torPunkt(sx, sy, gx) {
        const v = new THREE.Vector3(sx / W * 2 - 1, 1 - sy / H * 2, 0.5).unproject(camera).sub(camera.position);
        if (Math.abs(v.x) < 1e-4) return null; const k = (gx - camera.position.x) / v.x; if (k <= 0) return null;
        return { z: camera.position.z + v.z * k, y: camera.position.y + v.y * k };
      },
      gegner(t) { gegnerTeam = t; kitsSetzen(spiel && spiel.leonTw ? "tw" : (stand() || {}).rolle); },
      aufstellung(sp) { kitsSetzen(sp.leonTw ? "tw" : "sturm"); },
      vorschau(rolle) { vorschau = vorschauPos(rolle); kitsSetzen(rolle); },
      kick(p) { const f = fig[p.art]; if (f) f.kick(); },
      jubel(gut, J) {
        if (!gut) return;
        jubelT = 3.2; const b = spiel ? spiel.ball : { x: 0, z: 0 };
        if (J && spiel && kamArt !== "pokal") { torJ = J; kamArt = "torjubel"; kamT = 0; konfetti(sgn(J.team) * (L - 1), 0, 4.5, true); }
        else konfetti(kamArt === "pokal" ? 0 : clamp(b.x, -L, L) * 0.7, 0, kamArt === "pokal" ? 8 : 10);
      },
      netz(s) { netze.forEach(n => { if (n.s === s) n.t = 1; }); },
      superschuss(p) { superAn = true; if (kamArt === "spiel") { kamArt = "super"; kamT = 0; } for (let i = 0; i < 26; i++) funke(spiel.ball.x, 0.3, spiel.ball.z, rnd(-3, 3), rnd(1, 5), rnd(-3, 3), 2, rnd(0.4, 0.8)); },
      staub(p) { for (let i = 0; i < 12; i++) funke(p.x + rnd(-0.3, 0.3), 0.1, p.z + rnd(-0.3, 0.3), rnd(-2, 2), rnd(1.5, 3.5), rnd(-2, 2), 1, rnd(0.3, 0.55)); },
      pokal(an) { const g = pokalBauen(); g.visible = !!an; if (an) { konfetti(0, 0, 8); pokalAufstellung(); } },
      // Elfmeter: Kamera hinter den Schützen, Spieler aufstellen
      elfer(wer, sp) {
        const s = wer === 0 ? 1 : -1, gx = s * L;
        const quer = W >= H;
        elferKam = { pos: new THREE.Vector3(gx - s * (quer ? 11 : 13), quer ? 3.0 : 3.6, 0), ziel: new THREE.Vector3(gx, 1.0, 0) };
        kamArt = "elfer"; kamPos.copy(elferKam.pos); kamZiel.copy(elferKam.ziel);
        sp.spieler.forEach((p, i) => { p.vx = p.vz = 0; p.jubel = 0; p.tauch = 0; p.tauchVor = 0; p.rennt = 0; p.slide = 0; p.fall = 0; p.hecht = 0; p.hopp = 0; p.sprungT = null; if (p.weg) return; p.x = (i % 4 - 1.5) * 1.1 + (p.team ? 1 : -1) * 0.4; p.z = (p.team ? 1 : -1) * 1.2 + 6; p.a = 0; });
        const kand = [5, 6, 7].map(i => sp.spieler[i]).filter(p => !p.weg), leon = leonVon(sp);
        const schuetze = sp.elferSchuetze && sp.elferSchuetze.team === wer ? sp.elferSchuetze : wer === 0 ? (leon.weg ? sp.ctrl : leon) : kand[(elfer ? elfer.tore[1].length : 0) % kand.length];
        const tw = torwart(sp, 1 - wer);
        schuetze.x = gx - s * 6.4; schuetze.z = -0.5 * s; schuetze.a = Math.atan2(s, 0.08 * s);
        tw.x = gx - s * 0.3; tw.z = 0; tw.a = Math.atan2(-s, 0);
        const b = sp.ball; b.owner = null; b.super = null; b.x = gx - s * 5; b.z = 0; b.y = 0; b.vx = b.vz = b.vy = 0;
        if (sp.schiri) { sp.schiri.x = gx - s * 7.5; sp.schiri.z = 3.2; sp.schiri.a = Math.atan2(s * 0.3, -1); sp.schiri.rennt = 0; }   // Schiri Frida steht seitlich, nicht im Bild
        elferAnim = { wer, s, gx, schuetze, tw, start: { x: schuetze.x, z: schuetze.z }, t: 0, flug: null };
        groesseSetzen(); camera.updateMatrixWorld(); camera.position.copy(kamPos); camera.lookAt(kamZiel); camera.updateMatrixWorld();
      },
      elferSchuss(wer, wahl, twZ, treffer) {
        const A = elferAnim; if (!A) return;
        const b = spiel.ball;
        A.flug = { t: 0, x0: b.x, z0: b.z, x1: A.gx + A.s * (treffer || wahl.daneben ? 0.9 : -0.1), z1: wahl.z, y1: wahl.y, twZ, treffer, daneben: wahl.daneben };
        A.tw.tauch = Math.abs(twZ) > 0.6 ? Math.sign(twZ - A.tw.z) * 0.001 : 0;
        const f = fig[A.schuetze.art]; if (f) f.kick();
        if (treffer) setTimeout(() => { if (elferAnim === A) api3d.netz(A.s); }, 480);
      },
      versatz(an) { versatzAn = an; },
      proj(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H }; },
      // Bildschirm-Punkt → Punkt auf dem Rasen (für das Zielen mit der Maus)
      boden(sx, sy) {
        const v = new THREE.Vector3(sx / W * 2 - 1, 1 - sy / H * 2, 0.5).unproject(camera).sub(camera.position);
        if (v.y > -0.001) return null; const k = -camera.position.y / v.y;
        return { x: camera.position.x + v.x * k, z: camera.position.z + v.z * k };
      },
      update(dt, t, sp, zst) {
        kamT += dt;
        if (sp && elferAnim && kamArt === "elfer") elferAnimieren(dt, sp);
        let si = 0;
        // Figuren
        if (sp) {
          const b = sp.ball, ctrl = zst === "spiel" && !elfer ? sp.ctrl : null;
          if (kamArt === "torjubel" && sp.phase !== "tor") { kamArt = "spiel"; torJ = null; }
          if (kamArt === "super" && !b.super && !b.kurve) kamArt = sp.phase === "tor" ? kamArt : "spiel";
          if (kamArt === "fsflug" && !b.kurve) { fsFlugNach = (fsFlugNach || 0) + dt; if (sp.phase !== "tor" && fsFlugNach > 0.9) { kamArt = "spiel"; fsFlugNach = 0; } } else fsFlugNach = 0;
          if ((kamArt === "fs" && !sp.fs) || (kamArt === "foul" && !sp.foul)) kamArt = "spiel";
          let sterne = 0;
          sp.spieler.forEach(p => {
            const f = fig[p.art]; if (!f) return;
            f.root.visible = true;
            f.root.position.set(p.x, p.hopp || 0, p.z); f.root.rotation.set(0, p.a, 0);
            const ZS = ZST; ZS.v = p.rennt || 0; ZS.sprint = p.sprintAn; ZS.slide = p.slide > 0 ? 1 - p.slide / SLIDE : 0; ZS.fall = p.fall > 0 ? 1 - p.fall / FALL : 0;
            ZS.roll = p.tauch ? Math.sign(p.tauch) * Math.sign(Math.sin(p.a) || 1) * Math.abs(p.tauch) : 0; ZS.vor = p.tauchVor || 0;
            ZS.halten = p.rolle === "tw" && b.owner === p; ZS.bereit = p.rolle === "tw" && !b.owner && zst === "spiel" && !elfer && (sp.phase === "lauf" || sp.phase === "fs"); ZS.fang = (p.fangT || 0) > 0;
            ZS.flieger = !!(sp.phase === "tor" && sp.torJubel && sp.torJubel.p === p && p.team === sp.torJubel.team);
            ZS.jubel = !ZS.flieger && (p.jubel > 0 || (jubelT > 0 && p.team === 0 && zst !== "spiel"));
            ZS.winken = !!(p.weg && p.bank && Math.hypot(p.bank.x - p.x, p.bank.z - p.z) > 0.3); ZS.karte = ZS.spray = false; ZS.mauer = p.mauerT > 0 || (sp.phase === "fs" && sp.fs && sp.fs.mauer.includes(p));
            f.update(dt, ZS, t);
            const k = p.slide > 0 || p.fall > 0 || p.hecht > 0 ? 1.5 : 1;
            setzSchatten(si++, p.x, p.z, 0.95 * k * (f.hoehe / 1.55), 0.95 * (f.hoehe / 1.55));
            // Sternchen kreisen über dem Kopf, wenn jemand umgepurzelt ist
            if (p.fall > 0 && ZS.fall > 0.2 && ZS.fall < 0.85 && sterne < 8) {
              const kp = f.kopf.getWorldPosition(_p);
              for (let j = 0; j < 3; j++) { const a = t * 6 + j * TAU / 3, i = (sterne * 3 + j) * 3; sPos[i] = kp.x + Math.cos(a) * 0.3; sPos[i + 1] = kp.y + 0.1 + Math.sin(t * 9 + j) * 0.05; sPos[i + 2] = kp.z + Math.sin(a) * 0.3; }
              sterne++;
            }
          });
          for (let i = sterne * 3; i < SN; i++) sPos[i * 3 + 1] = -50;
          sGeo.attributes.position.needsUpdate = true;
          // Schiedsrichterin
          const SR = sp.schiri;
          if (SR) {
            schiriF.root.visible = kamArt !== "pokal"; schiriF.root.position.set(SR.x, 0, SR.z); schiriF.root.rotation.set(0, SR.a, 0);
            ZST.v = SR.rennt; ZST.sprint = false; ZST.slide = ZST.fall = ZST.roll = ZST.vor = 0; ZST.halten = ZST.bereit = ZST.fang = ZST.flieger = ZST.jubel = ZST.winken = ZST.mauer = false; ZST.karte = !!SR.karte; ZST.spray = !!SR.spray; dose.visible = !!SR.spray && !SR.karte;
            schiriF.update(dt, ZST, t); setzSchatten(si++, SR.x, SR.z, 0.95 * schiriF.hoehe / 1.55);
            if (SR.spray && Math.random() < dt * 40) { const hp = schiriF.hand.getWorldPosition(_p); funke(hp.x, Math.max(0.1, hp.y - 0.2), hp.z, rnd(-0.3, 0.3), -rnd(1.2, 2.2), rnd(-0.3, 0.3), 3, rnd(0.25, 0.45)); }
            karteMesh.visible = !!SR.karte; if (SR.karte) karteMat.color.copy(SR.karte === "gelb" || (SR.karte === "gelbrot" && SR.kT > 1.6) ? KGELB : KROT);
          }
          const l = leonVon(sp), h = sp.spieler.find(p => p.art === "hueseyin");
          schildLeon.position.set(l.x, fig.leon.hoehe + 0.5, l.z); schildHue.position.set(h.x, fig.hueseyin.hoehe + 0.45, h.z);
          schildLeon.visible = schildHue.visible = kamArt === "spiel" || kamArt === "jubel" || kamArt === "torjubel";
          const twS = sp.leonTw && sp.twKam && kamArt === "spiel";
          if (twS) schildLeon.visible = false;   // Torwart-Sicht: Leon steht direkt vor der Kamera, kein Schild nötig
          if (ctrl) { ring.visible = pfeil.visible = true; if (twS || kamArt === "fs" || kamArt === "fsflug") pfeil.visible = false; ring.position.set(ctrl.x, 0.04, ctrl.z); const k = 1 + Math.sin(t * 6) * 0.08; ring.scale.set(k, k, k); pfeil.position.set(ctrl.x, fig[ctrl.art].hoehe + (ctrl === l || ctrl === h ? 0.95 : 0.55) + Math.sin(t * 5) * 0.1, ctrl.z); pfeil.rotation.y = t * 2; }
          else ring.visible = pfeil.visible = false;
          // Ziel-Pfeil (rechter Stick / Zielen mit Tastatur oder Maus)
          const zw = ctrl && sp.phase === "lauf" && (ein.an || ein.schuss) ? zielWelt() : null;
          if (zw && ctrl) {
            const kr = kraft(), len = 1.4 + kr * 3.4, hat = b.owner === ctrl;
            zielPfeil.visible = true; zielPfeil.position.set(ctrl.x + zw.x * 0.5, 0.05, ctrl.z + zw.z * 0.5); zielPfeil.rotation.y = Math.atan2(zw.x, zw.z);
            zielPfeil.scale.set(0.9 + kr * 0.4, 1, len); zielMat.color.copy(hat ? lin(kr > 0.85 ? "#ff7a1a" : "#ffc531") : lin("#ff5d8f"));
          } else zielPfeil.visible = false;
          // goldener Kreis für Torwart Leon
          const sch = b.schuss;
          markeM.depthTest = false;
          if (sch && sch.manuell && sch.marke && !b.owner && sp.phase === "lauf") {
            marke.visible = true; marke.position.set(-L + 0.03, sch.marke.y, clamp(sch.marke.z, -GW / 2 - 0.6, GW / 2 + 0.6)); const k = 1 + Math.sin(t * 14) * 0.15; marke.scale.set(k, k, k);
          } else marke.visible = false;
          // Freistoß von LeonCity: gestrichelte Flugbahn, Pfeil am Ball, goldener Zielpunkt im Tor
          const FS = sp.phase === "fs" && sp.fs && sp.fs.team === 0 && sp.fs.phase === "zielen" && zst === "spiel" ? sp.fs : null;
          if (FS) {
            const K = fsBahn(sp, FS, FS.laden ? FS.kraft : 0.5), kb = bahnBlock(K, FS.mauer), s0 = sgn(FS.team);
            const drin = Math.abs(FS.zielZ) < GW / 2 - 0.12 && FS.zielY < GH - 0.1, ph = (t * 1.6) % 1;
            for (let i = 0; i < BN; i++) {
              const k = Math.min(1, (i + ph) / BN); bahnPunkt(K, k, _bp); const j = i * 3;
              bPos[j] = _bp.x; bPos[j + 1] = _bp.y + 0.02; bPos[j + 2] = _bp.z;
              const c = kb > 0 && k > kb ? BROSA : i % 2 ? BWEISS : BGOLD; bCol[j] = c.r; bCol[j + 1] = c.g; bCol[j + 2] = c.b;
            }
            bGeo.attributes.position.needsUpdate = true; bGeo.attributes.color.needsUpdate = true; bahnP.visible = true;
            const pk = 1 + Math.sin(t * 7) * 0.12;
            marke.visible = zielKern.visible = true; markeM.depthTest = true;
            marke.position.set(FS.gx - s0 * 0.04, FS.zielY, FS.zielZ); marke.scale.set(pk * 1.6, pk * 1.6, 1);
            zielKern.position.set(FS.gx - s0 * 0.05, FS.zielY, FS.zielZ); zielKern.scale.set(pk * 1.5, pk * 1.5, 1);
            markeM.color.copy(drin ? MGOLD : BROSA); kernM.color.copy(drin ? BWEISS : BROSA);
            const tx = K.cx - K.x0, tz = K.cz - K.z0, kr = FS.laden ? FS.kraft : 0.35;
            zielPfeil.visible = true; zielPfeil.position.set(K.x0, 0.05, K.z0); zielPfeil.rotation.y = Math.atan2(tx, tz);
            zielPfeil.scale.set(1 + kr * 0.4, 1, 1.2 + kr * 1.8); zielMat.color.copy(lin(kr > 0.85 ? "#ff7a1a" : "#ffc531"));
          } else { bahnP.visible = false; zielKern.visible = false; if (!(sch && sch.manuell)) markeM.color.copy(MGOLD); }
          // Abstand zum Torwart mit Ball
          const twB = zst === "spiel" ? twHaelt(sp) : null;
          if (twB) { abstRing.visible = true; abstRing.position.set(twB.x, 0.035, twB.z); abstRing.rotation.y = twB.team === 0 ? 0 : Math.PI; abstRing.material.opacity = 0.5 + Math.sin(t * 5) * 0.15; } else abstRing.visible = false;
          // Freistoßspray
          const R = sp.spray;
          if (R && R.k > 0 && kamArt !== "pokal") {
            const dx = R.bx - R.ax, dz = R.bz - R.az, len = Math.hypot(dx, dz), op = clamp(1 - (R.aus - 2.5) / 1.5, 0, 1);
            sprayLinie.visible = op > 0; sprayLinie.position.set(R.ax, 0.03, R.az); sprayLinie.rotation.set(0, Math.atan2(-dz, dx), 0); sprayLinie.scale.set(Math.max(0.01, len * R.k), 1, 1);
            sprayT.repeat.set(R.k, 1); sprayM.opacity = 0.95 * op;
            sprayBogen.visible = op > 0; sprayBogen.position.set(R.ballX, 0.03, R.ballZ); sprayBogen.rotation.set(-Math.PI / 2, 0, Math.atan2(R.uz, -R.ux) - Math.PI / 2); sprayBM.opacity = 0.85 * op * Math.min(1, R.k * 3);
          } else sprayLinie.visible = sprayBogen.visible = false;
          // Ball
          ballM.position.set(b.x, b.y + BR, b.z);
          const v = Math.hypot(b.vx, b.vz);
          if (v > 0.05) { ACHSE.set(b.vz / v, 0, -b.vx / v); Q.setFromAxisAngle(ACHSE, v * dt / BR); ballM.quaternion.premultiply(Q); }
          setzSchatten(si++, b.x, b.z, 0.7 / (1 + b.y * 0.35));
          ballM.visible = kamArt !== "pokal";
          // Superschuss: Ball glüht und zieht einen Feuer- und Sternenschweif
          if (b.super) {
            superAn = true; ballMat.emissive.setRGB(1.0, 0.45 + Math.sin(t * 30) * 0.1, 0.05);
            for (let j = 0; j < (sparsam ? 2 : 4); j++) funke(b.x + rnd(-0.12, 0.12), b.y + BR + rnd(-0.12, 0.12), b.z + rnd(-0.12, 0.12), rnd(-0.6, 0.6), rnd(0.2, 1.4), rnd(-0.6, 0.6), j % 3 === 2 ? 2 : 0, rnd(0.35, 0.7));
          } else if (superAn) { superAn = false; ballMat.emissive.setRGB(0, 0, 0); }
        } else {
          ZST.v = 0; ZST.sprint = ZST.slide = ZST.fall = ZST.roll = ZST.vor = 0; ZST.halten = ZST.bereit = ZST.fang = ZST.flieger = ZST.jubel = ZST.winken = ZST.karte = ZST.mauer = ZST.spray = false; dose.visible = false;
          ARTEN.forEach(art => { const f = fig[art], p = vorschau[art]; f.root.position.set(p[0], 0, p[1]); f.root.rotation.set(0, p[2], 0); f.update(dt, ZST, t); setzSchatten(si++, p[0], p[1], 0.95 * fig[art].hoehe / 1.55); });
          schiriF.root.visible = true; schiriF.root.position.set(0, 0, -2.6); schiriF.root.rotation.set(0, 0, 0); schiriF.update(dt, ZST, t); setzSchatten(si++, 0, -2.6, 0.9); karteMesh.visible = false;
          ring.visible = pfeil.visible = false; schildLeon.visible = schildHue.visible = false; zielPfeil.visible = marke.visible = false; bahnP.visible = zielKern.visible = false; abstRing.visible = sprayLinie.visible = sprayBogen.visible = false;
          ballM.position.set(0, BR, 0); setzSchatten(si++, 0, 0, 0.7);
          for (let i = 0; i < SN; i++) sPos[i * 3 + 1] = -50; sGeo.attributes.position.needsUpdate = true;
        }
        schatten.count = si; schatten.instanceMatrix.needsUpdate = true;
        // Tornetze wackeln nach einem Tor
        netze.forEach(n => { if (n.t > 0) { n.t = Math.max(0, n.t - dt * 0.8); n.m.scale.x = n.s * (1 + Math.sin((1 - n.t) * 18) * 0.28 * n.t); } else n.m.scale.x = n.s; });
        // Funken
        if (fAktiv > 0) {
          let lebt = false;
          for (let i = 0; i < PN; i++) {
            if (fLeben[i] <= 0) continue;
            fLeben[i] -= dt; const j = i * 3;
            if (fLeben[i] <= 0) { fPos[j + 1] = -50; continue; }
            lebt = true;
            const art = fArt[i], q = 1 - fLeben[i] / fMax[i];
            fVel[j + 1] -= (art === 1 ? 9 : art === 0 ? -1.5 : 2) * dt;
            fPos[j] += fVel[j] * dt; fPos[j + 1] += fVel[j + 1] * dt; fPos[j + 2] += fVel[j + 2] * dt;
            const P = art === 1 ? RASEN : art === 2 ? GOLD : art === 3 ? SCHAUM : FEUER, c = P[Math.min(P.length - 1, Math.floor(q * P.length))];
            fCol[j] = c.r; fCol[j + 1] = c.g; fCol[j + 2] = c.b;
          }
          fGeo.attributes.position.needsUpdate = true; fGeo.attributes.color.needsUpdate = true;
          if (!lebt) fAktiv--;
        }
        // Fans jubeln (springen)
        jubelT = Math.max(0, jubelT - dt);
        tribuenen.forEach(tr => { tr.fl.position.y = tr.y0 + (jubelT > 0 ? Math.abs(Math.sin(t * 9 + tr.ph)) * 0.35 : Math.abs(Math.sin(t * 2 + tr.ph)) * 0.04); });
        // Konfetti
        if (konfT > 0) {
          konfT -= dt;
          for (let i = 0; i < KN; i++) { kVel[i * 3 + 1] = Math.max(-3, kVel[i * 3 + 1] - 6 * dt); kPos[i * 3] += (kVel[i * 3] + Math.sin(t * 3 + i) * 0.8) * dt; kPos[i * 3 + 1] += kVel[i * 3 + 1] * dt; kPos[i * 3 + 2] += kVel[i * 3 + 2] * dt; if (konfT <= 0) kPos[i * 3 + 1] = -50; }
          kGeo.attributes.position.needsUpdate = true;
        }
        if (pokalGrp && pokalGrp.visible) { pokalGrp.children[0].rotation.y = t * 0.8; pokalGrp.position.y = 0.85 + Math.sin(t * 2) * 0.05; }
        // Kamera
        kameraSoll(dt, t, sp);
        const k = kamArt === "elfer" ? 1 : Math.min(1, dt * (kamArt === "spiel" ? (spiel && spiel.leonTw && spiel.twKam ? 3 : 4) : kamArt === "super" ? 6 : kamArt === "fsflug" ? 5 : kamArt === "fs" ? 2.6 : kamArt === "foul" ? 2.4 : kamArt === "torjubel" ? 2.2 : 1.6));
        kamPos.lerp(kamSollPos, k); kamZiel.lerp(kamSollZiel, k);
        camera.position.copy(kamPos); camera.lookAt(kamZiel);
        // Torwart-Sicht: etwas weiterer Blickwinkel, damit Tor und Feld drauf passen
        const fovSoll = kamArt === "spiel" && sp && sp.leonTw && sp.twKam ? (W >= H ? 56 : 62) : kamArt === "fs" ? (W >= H ? 29 : 43) : kamArt === "fsflug" ? (W >= H ? 40 : 54) : (W / H < 1 ? 58 : 44);
        if (Math.abs(camera.fov - fovSoll) > 0.05) { camera.fov += (fovSoll - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix(); }
        const quer = W >= H, zx = versatzAn && quer ? W * 0.25 : 0, zy = versatzAn && !quer ? H * 0.24 : 0;
        vers.x += (zx - vers.x) * Math.min(1, dt * 4); vers.y += (zy - vers.y) * Math.min(1, dt * 4);
        if (Math.abs(vers.x) > 0.5 || Math.abs(vers.y) > 0.5) camera.setViewOffset(W, H, vers.x, vers.y, W, H); else camera.clearViewOffset();
        renderer.render(scene, camera);
      },
      zahlen: () => { try { const i = renderer.info.render; return { calls: i.calls, dreiecke: i.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }; } catch (e) { return null; } },
      abbauen() {
        ARTEN.forEach(a => { try { fig[a].dispose(); } catch (e) { } });
        scene.traverse(o => { if (o.isMesh || o.isPoints) { if (o.geometry) o.geometry.dispose(); } });
        weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) { } });
        try { schatten.dispose && schatten.dispose(); } catch (e) { }
        try { renderer.renderLists && renderer.renderLists.dispose(); } catch (e) { }
        try { renderer.dispose(); } catch (e) { }
        try { renderer.forceContextLoss(); } catch (e) { }
        if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
    const Q = new THREE.Quaternion(), ACHSE = new THREE.Vector3();
    let jubelT = 0, elferAnim = null, versatzAn = false;
    const vers = { x: 0, y: 0 };
    function pokalAufstellung() {
      if (!spiel) return;
      spiel.spieler.forEach((p, i) => {
        if (p.team === 0) { const a = [-0.5, 0, 0.5, 1.0][i] * 1.3 + Math.PI; p.x = Math.sin(a) * 3.4; p.z = Math.cos(a) * 3.4; p.a = Math.atan2(-p.x, -p.z); p.jubel = 0.01; }
        else { p.x = -6 + (i - 4) * 1.4; p.z = -6; p.a = 0; p.jubel = 0; }
        p.vx = p.vz = 0; p.rennt = 0; p.tauch = 0; p.tauchVor = 0; p.slide = 0; p.fall = 0; p.hecht = 0;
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
      return quer ? (x, z) => [cx + x * sk, cy + z * sk, sk] : gedreht() ? (x, z) => [cx - z * sk, cy + x * sk, sk] : (x, z) => [cx + z * sk, cy - x * sk, sk];
    }
    function elferAbb() {   // Tor von vorn: Breite GW, Höhe GH
      const sk = Math.min(W / (GW + 3), H / (GH + 4)), cx = W / 2, by = H * 0.62;
      return (z, y) => [cx + z * sk * (elferW === 0 ? 1 : -1), by - y * sk, sk];
    }
    let spur = [];
    return {
      groesse, kamera(a) { art = a; }, gegner() { }, kick() { }, pokal() { }, aufstellung() { }, vorschau() { }, netz() { }, staub() { }, superschuss() { spur = []; },
      boden(sx, sy) {   // Bildschirm → Rasen (Umkehrung von abb)
        const quer = W >= H, m = 1.4;
        const sk = quer ? Math.min(W / (2 * L + 2 * m), (H - 60) / (2 * B + 2 * m)) : Math.min(W / (2 * B + 2 * m), (H - 60) / (2 * L + 2 * m));
        const cx = W / 2, cy = 30 + (H - 30) / 2;
        return quer ? { x: (sx - cx) / sk, z: (sy - cy) / sk } : gedreht() ? { x: (sy - cy) / sk, z: (cx - sx) / sk } : { x: (cy - sy) / sk, z: (sx - cx) / sk };
      },
      jubel(g) { if (g) jubelT = 2.5; },
      foul() { }, freistoss() { }, fsSchuss() { }, weich() { },
      feld(x, z) { const f = abb(), q = f(x, z); return { x: q[0], y: q[1] }; },
      torPunkt(sx, sy) { const g = this.boden(sx, sy); return g ? { z: g.z, y: null } : null; },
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
        // goldener Kreis (Torwart Leon) und Ziel-Pfeil
        const sch = sp.ball.schuss;
        if (sch && sch.manuell && sch.marke && !sp.ball.owner) { const [mx2, my2] = f(-L, clamp(sch.marke.z, -GW / 2 - 0.6, GW / 2 + 0.6)); c.strokeStyle = "#ffd23f"; c.lineWidth = 5; c.beginPath(); c.arc(mx2, my2, sk * (0.45 + Math.sin(t * 14) * 0.08), 0, TAU); c.stroke(); }
        const zw = sp.ctrl && zustand === "spiel" && (ein.an || ein.schuss) ? zielWelt() : null;
        if (zw) { const [p1x, p1y] = f(sp.ctrl.x, sp.ctrl.z), len = 1.4 + kraft() * 3.4, [p2x, p2y] = f(sp.ctrl.x + zw.x * len, sp.ctrl.z + zw.z * len); c.strokeStyle = sp.ball.owner === sp.ctrl ? "#ffc531" : "#ff5d8f"; c.lineWidth = sk * 0.3; c.lineCap = "round"; c.beginPath(); c.moveTo(p1x, p1y); c.lineTo(p2x, p2y); c.stroke(); }
        sp.spieler.forEach(p => {
          const [px, py] = f(p.x, p.z), t0 = FARBE(p.team);
          if (p === sp.ctrl && zustand === "spiel") { c.strokeStyle = "#ffc531"; c.lineWidth = 4; c.beginPath(); c.arc(px, py, sk * 0.75, 0, TAU); c.stroke(); }
          c.fillStyle = p.rolle === "tw" ? (p.team === 0 ? "#ffd84a" : "#ff6fb5") : t0.f; c.strokeStyle = "#ffffff"; c.lineWidth = 2;
          const hop = (p.jubel > 0 || jubelT > 0 && p.team === 0) ? Math.abs(Math.sin(t * 8)) * sk * 0.3 : (p.hopp || 0) * sk;
          const lieg = p.slide > 0 || p.fall > 0 || p.hecht > 0;
          c.beginPath(); if (lieg) c.ellipse(px, py, sk * 0.65, sk * 0.3, (hoch() ? -p.a : p.a - Math.PI / 2) + Math.PI / 2, 0, TAU); else c.arc(px, py - hop, sk * 0.45, 0, TAU); c.fill(); c.stroke();
          if (p.fall > 0) { c.fillStyle = "#ffd23f"; c.font = `${Math.round(sk * 0.6)}px system-ui`; c.textAlign = "center"; c.fillText("⭐", px, py - sk * 0.6); }
          if (p.name === "Leon" || p.name === "Hüseyin") { c.font = `700 ${Math.round(sk * 0.55)}px Fredoka, system-ui`; c.textAlign = "center"; c.fillStyle = "#063b3a"; c.fillText(p.name, px, py - sk * 0.8 - hop); }
          if (p.weg) { c.font = `${Math.round(sk * 0.6)}px system-ui`; c.textAlign = "center"; c.fillText("👋", px + sk * 0.5, py - sk * 0.5); }
        });
        // Schiedsrichterin (lila) mit Karte
        const SR = sp.schiri;
        if (SR) {
          const [rx, ry] = f(SR.x, SR.z); c.fillStyle = "#c86bff"; c.strokeStyle = "#ffd23f"; c.lineWidth = 2; c.beginPath(); c.arc(rx, ry, sk * 0.4, 0, TAU); c.fill(); c.stroke();
          if (SR.karte) { c.fillStyle = SR.karte === "gelb" || (SR.karte === "gelbrot" && SR.kT > 1.6) ? "#ffd23f" : "#ff4d6d"; c.strokeStyle = "#ffffff"; c.fillRect(rx + sk * 0.3, ry - sk * 1.4, sk * 0.5, sk * 0.7); c.strokeRect(rx + sk * 0.3, ry - sk * 1.4, sk * 0.5, sk * 0.7); }
        }
        // Freistoß: gestrichelte Bahn und Zielpunkt
        const FS = sp.phase === "fs" && sp.fs && sp.fs.team === 0 && sp.fs.phase === "zielen" ? sp.fs : null;
        if (FS) {
          const K = fsBahn(sp, FS, FS.laden ? FS.kraft : 0.5), kb = bahnBlock(K, FS.mauer), ph = (t * 1.6) % 1, o = {};
          for (let i = 0; i < 26; i++) { const k = Math.min(1, (i + ph) / 26); bahnPunkt(K, k, o); const [qx, qy] = f(o.x, o.z); c.fillStyle = kb > 0 && k > kb ? "#ff8fbf" : i % 2 ? "#fff6c8" : "#ffd23f"; c.beginPath(); c.arc(qx, qy - o.y * sk * 0.3, sk * 0.13, 0, TAU); c.fill(); }
          const [zx, zy] = f(FS.gx, FS.zielZ), drin = Math.abs(FS.zielZ) < GW / 2 - 0.12;
          c.strokeStyle = drin ? "#ffd23f" : "#ff8fbf"; c.lineWidth = 4; c.beginPath(); c.arc(zx, zy, sk * (0.45 + Math.sin(t * 7) * 0.06), 0, TAU); c.stroke();
        }
        const b = sp.ball, [qx, qy] = f(b.x, b.z);
        if (b.super) { spur.push([qx, qy]); if (spur.length > 14) spur.shift(); spur.forEach(([x, y], i) => { c.fillStyle = ["#ff5d8f", "#ff9a2e", "#ffd23f"][i % 3]; c.beginPath(); c.arc(x, y, sk * 0.1 * (i + 2) / 4, 0, TAU); c.fill(); }); } else spur = [];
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
    for (const k in tasten) tasten[k] = false; ein.tx = ein.ty = ein.px = ein.py = 0; ein.schuss = false; ein.sprint = false; ein.maus = null; ein.fangenT = -9;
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
    clearTimeout(blaseTimer); clearTimeout(grossTimer); clearTimeout(karteTimer); if (el.kartei) el.kartei.classList.remove("an");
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
        stat: spiel.stat, leonTw: spiel.leonTw, superL: +spiel.superL.toFixed(3), puste: +spiel.puste.toFixed(3), zeitlupe: +spiel.zeitlupe.toFixed(2), super: !!spiel.ball.super,
        schuss: spiel.ball.schuss ? { team: spiel.ball.schuss.team, manuell: !!spiel.ball.schuss.manuell, marke: spiel.ball.schuss.marke || null, halten: spiel.ball.schuss.halten } : null,
        spieler: spiel.spieler.map(p => ({ n: p.name, art: p.art, rolle: p.rolle, t: p.team, x: +p.x.toFixed(2), z: +p.z.toFixed(2), a: +p.a.toFixed(2), slide: +p.slide.toFixed(2), fall: +p.fall.toFixed(2), hecht: +p.hecht.toFixed(2), v: +Math.hypot(p.vx, p.vz).toFixed(2), gelb: p.gelb, weg: p.weg, hopp: +(p.hopp || 0).toFixed(2) })),
        foul: spiel.foul ? { karte: spiel.foul.karte, straf: spiel.foul.straf, x: +spiel.foul.x.toFixed(2), z: +spiel.foul.z.toFixed(2), taeter: spiel.spieler.indexOf(spiel.foul.t), opfer: spiel.spieler.indexOf(spiel.foul.o) } : null,
        fs: spiel.fs ? { team: spiel.fs.team, phase: spiel.fs.phase, x: +spiel.fs.x.toFixed(2), z: +spiel.fs.z.toFixed(2), d: +spiel.fs.d.toFixed(2), mauer: spiel.fs.mauer.map(m => spiel.spieler.indexOf(m)), zielZ: +spiel.fs.zielZ.toFixed(2), zielY: +spiel.fs.zielY.toFixed(2), effet: spiel.fs.effet, kraft: +spiel.fs.kraft.toFixed(2), schuetze: spiel.fs.schuetze.name, nSeite: spiel.fs.nSeite, zAchse: spiel.fs.zAchse } : null,
        karten: spiel.karten, kiFoul: spiel.kiFoul, kurve: !!spiel.ball.kurve, spray: spiel.spray, twHaelt: (o => o ? spiel.spieler.indexOf(o) : -1)(twHaelt(spiel)), twKam: spiel.twKam, schiri: { x: +spiel.schiri.x.toFixed(2), z: +spiel.schiri.z.toFixed(2), karte: spiel.schiri.karte } } : null,
      kam: welt && welt.kam ? welt.kam() : null, twSicht: twSicht(), fsAktiv: fsAktiv(),
      elfer: elfer ? { phase: elfer.phase, wer: elfer.wer, tore: elfer.tore.map(a => a.slice()) } : null
    }),
    _tempo(v) { testFaktor = v || 1; },
    _tor(team) { if (spiel && spiel.phase === "lauf") tor(spiel, team); },
    _rest(s) { if (spiel) spiel.rest = Math.min(spiel.rest, s); },
    _elferRegel(r) { elferRegel = r || null; },
    _ohne3d(v) { ohne3dTest = !!v; },
    _proj: (x, y, z) => welt && welt.proj ? welt.proj(x, y, z) : null,
    _super(v) { if (spiel) { spiel.superL = clamp(v, 0, 1); if (v < 1) spiel.superBereit = false; } },
    // Test: Spieler und Ball hinstellen (i = Index, Ball an Spieler o oder frei)
    _setze(i, x, z, a) { if (!spiel) return; const p = spiel.spieler[i]; p.x = x; p.z = z; p.vx = p.vz = 0; if (a != null) p.a = a; },
    _ballAn(i) { if (!spiel) return; const b = spiel.ball, p = spiel.spieler[i]; b.owner = p; b.letzter = p; b.team = p.team; b.schuss = null; b.pass = null; b.super = null; p.halte = 0; if (p.team === 0 && !spiel.leonTw && p.rolle !== "tw") spiel.ctrl = p; },
    // Test: ein Gegner schießt aufs Tor von LeonCity (für den Torwart-Modus)
    _gegnerSchuss(zz, power) { if (!spiel || spiel.phase !== "lauf") return null; const p = spiel.spieler[5]; p.x = -L + 9; p.z = 0.5; spiel.ball.owner = null; spiel.ball.x = p.x - 0.4; spiel.ball.z = p.z; spiel.ball.y = 0; const sch = schiesse(spiel, p, power == null ? 0.6 : power, zz == null ? null : zz, 0.05); return sch ? { zielZ: sch.zielZ, marke: sch.marke, manuell: sch.manuell } : null; },
    _hilfeHtml: r => hilfeHtml(r),
    _roh(i) { if (!spiel) return null; const p = spiel.spieler[i], o = {}; for (const k in p) if (typeof p[k] !== "object") o[k] = p[k]; return o; },
    _aktion(n) { knopfAktion(n); },
    _ctrl(i) { if (spiel && spiel.spieler[i].team === 0) spiel.ctrl = spiel.spieler[i]; },
    _torRechteck: t => torRechteck(t),
    _foulRegel(r) { foulRegel = r || null; },
    _fsRegel(r) { fsRegel = r || null; },
    _kiFoulAus() { if (spiel && spiel.kiFoul) { spiel.kiFoul.rest = [0, 0]; spiel.kiFoul.zeiten = []; } },
    // Test: Spieler i grätscht in Richtung (dx, dz)
    _graetsche(i, dx, dz) { if (!spiel) return false; const p = spiel.spieler[i]; p.graetschCd = 0; if (p.team === 0 && !spiel.leonTw) spiel.ctrl = p; return graetsche(spiel, p, einheit({ x: dx, z: dz })); },
    // Test: Foul von Spieler t an Spieler o auslösen (Karte optional erzwingen)
    _foul(t, o, karte) { if (!spiel || spiel.phase !== "lauf") return false; const T = spiel.spieler[t], O = spiel.spieler[o]; const w = einheit({ x: O.x - T.x, z: O.z - T.z }) || { x: 1, z: 0 }; T.slideX = w.x; T.slideZ = w.z; T.leonSlide = T === spiel.ctrl && !spiel.leonTw; const alt = foulRegel; if (karte !== undefined) foulRegel = { karte }; foulPfiff(spiel, T, O); foulRegel = alt; return true; },
    _freistoss(team, x, z) { if (!spiel) return; freistossStart(spiel, team, x, z); },
    _fsSetze(o) { if (spiel && spiel.fs) Object.assign(spiel.fs, o); },
    _fsBahn() { if (!spiel || !spiel.fs) return null; const K = fsBahn(spiel, spiel.fs); return { block: bahnBlock(K, spiel.fs.mauer), y1: K.y1, z1: K.z1, T: K.T }; },
    _weltRichtung: (x, y) => weltRichtung(x, y)
  };
})();
