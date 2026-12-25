/* LeonCity – 3D-Szenen: "Zauber-Duell" gegen ein Sandmonster und "Leon läuft durch die Stadt".
 *   LC_SZENE3D.duell(opts)       -> Promise<{ geschafft, bonus, richtig, falsch, abgebrochen } | { fallback: true }>
 *   LC_SZENE3D.spaziergang(opts) -> Promise<{ ok: true } | { fallback: true }>
 *   LC_SZENE3D.verfuegbar()      -> bool (WebGL da)
 * Duell-Optionen:
 *   S            Spielstand (für LC_MATHE.neu/werte und die Joker in S.joker – gleiches Format wie spiel.js)
 *   runden       Anzahl Treffer bis zur Entzauberung (2–3)
 *   bonus        Bonus-Münzen pro sofort richtiger Antwort (mit Joker die Hälfte, wie in spiel.js)
 *   name, acc    Name und Zubehör des neuen Sandfreunds (name = null: nur "Entzaubert!")
 *   art          "sand" (Standard) oder "spinat": grünes Spinatmonster mit Spinatklecksen statt Sandbällen
 *   belohnung(bonusSumme) -> { muenzen, steine, xp }   nur für die Anzeige im Finale
 *   beiRichtig(ersterVersuch)  wird bei jeder richtigen Antwort aufgerufen (XP, Aufträge …)
 *   dirty()      Spielstand wurde verändert (Joker, Mathe-Statistik)
 *   frage(runde) optional: eigene Rechenaufgabe -> Promise<{ richtig }>, ersetzt die eingebaute Karte
 *   kontext      optional: Kontext für LC_MATHE.neu
 * Ohne WebGL (oder wenn three.js nicht lädt) löst das Promise sofort mit { fallback: true } auf.
 * three.js r128 wird erst beim ersten Aufruf geladen (js/lib/three.min.js), js/modelle3d.js muss geladen sein.
 */
(function () {
  "use strict";
  const THREE_URL = "js/lib/three.min.js";
  const LADE_TIMEOUT = 6000;
  const TAU = Math.PI * 2;
  let ladeVersprechen = null, laeuft = null;

  function ladeThree() {
    if (window.THREE && window.THREE.WebGLRenderer) return Promise.resolve(window.THREE);
    if (ladeVersprechen) return ladeVersprechen;
    ladeVersprechen = new Promise((ok, fehl) => {
      const s = document.createElement("script");
      s.src = THREE_URL; s.async = true;
      s.onload = () => window.THREE ? ok(window.THREE) : fehl(new Error("kein THREE"));
      s.onerror = () => { s.remove(); ladeVersprechen = null; fehl(new Error("laden fehlgeschlagen")); };
      document.head.appendChild(s);
    });
    return ladeVersprechen;
  }
  function mitTimeout(p, ms) {
    return new Promise((ok, fehl) => { const id = setTimeout(() => fehl(new Error("timeout")), ms); p.then(v => { clearTimeout(id); ok(v); }, e => { clearTimeout(id); fehl(e); }); });
  }
  const sfx = n => { try { window.LC_AUDIO && window.LC_AUDIO.sfx(n); } catch (e) {} };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const glatt = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const sanft = k => k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.pow(1 - k, 3);
  const mix = (a, b, k) => a + (b - a) * k;
  const klemme = (v, a, b) => v < a ? a : v > b ? b : v;
  const zufall = a => a[Math.floor(Math.random() * a.length)];
  const fmt = n => Math.floor(n).toLocaleString("de-DE");
  const heute = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  let glCache = null;
  function webglDa() {
    if (glCache === null) {
      try { const c = document.createElement("canvas"); const gl = c.getContext("webgl") || c.getContext("experimental-webgl"); glCache = !!gl; const lc = gl && gl.getExtension("WEBGL_lose_context"); if (lc) lc.loseContext(); }
      catch (e) { glCache = false; }
    }
    return glCache;
  }

  // ======================================================================
  // CSS
  // ======================================================================
  const CSS = `
#lcd3{position:fixed;inset:0;z-index:2147483000;background:#ffcf6b;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;animation:d3Ein .35s ease-out;font-family:Nunito,system-ui,sans-serif;color:#063b3a}
#lcd3 canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#lcd3.weg{animation:d3Aus .35s ease-in forwards}
#lcd3 .d3-zu{position:absolute;top:calc(10px + env(safe-area-inset-top));right:12px;width:40px;height:40px;border-radius:50%;border:2px solid rgba(255,255,255,.9);background:rgba(6,59,58,.28);color:#fff;font:700 18px Fredoka,system-ui,sans-serif;z-index:5}
#lcd3 .d3-oben{position:absolute;left:16px;right:62px;top:calc(12px + env(safe-area-inset-top));display:flex;flex-direction:column;gap:6px;opacity:0;transform:translateY(-12px);transition:opacity .4s,transform .4s;pointer-events:none}
#lcd3.balken .d3-oben{opacity:1;transform:none}
#lcd3 .d3-balken{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.92);border:3px solid #b48cff;border-radius:99px;padding:4px 12px 4px 4px;box-shadow:0 4px 14px rgba(120,80,200,.25)}
#lcd3 .d3-mon{flex:0 0 38px;width:38px;height:38px;border-radius:50%;overflow:hidden;background:#efe6ff}
#lcd3 .d3-mon svg{width:100%;height:100%;display:block}
#lcd3 .d3-leiste-box{flex:1;min-width:0}
#lcd3 .d3-leiste-box b{display:block;font:700 13px Fredoka,system-ui,sans-serif;color:#6b45c9;letter-spacing:.3px}
#lcd3 .d3-leiste{height:12px;border-radius:99px;background:#efe6ff;overflow:hidden;margin-top:2px}
#lcd3 .d3-leiste i{display:block;height:100%;width:100%;border-radius:99px;background:linear-gradient(90deg,#b48cff,#4fe0d8,#ff9ee6);transition:width .7s cubic-bezier(.3,1.4,.5,1)}
#lcd3 .d3-runde{align-self:flex-start;background:#16b5b0;color:#fff;border:2px solid #fff;border-radius:99px;padding:3px 12px;font:700 14px Fredoka,system-ui,sans-serif;box-shadow:0 3px 0 #0b7a76}
#lcd3 .d3-titel{position:absolute;left:0;right:0;top:24%;text-align:center;padding:0 16px;pointer-events:none;font:700 46px/1.05 Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 3px 0 #0b7a76,0 0 2px #0b7a76,0 6px 18px rgba(11,122,118,.55);opacity:0}
#lcd3 .d3-titel.da{animation:d3Pop .7s cubic-bezier(.2,1.6,.4,1) both}
#lcd3 .d3-titel.weg{transition:opacity .4s;opacity:0!important}
#lcd3 .d3-titel small{display:block;font-size:20px;margin-top:6px}
#lcd3 .d3-blase{position:absolute;left:0;top:0;max-width:min(240px,62vw);background:#fff;border-radius:18px;padding:9px 13px;font:700 15px/1.25 Nunito,system-ui,sans-serif;color:#063b3a;box-shadow:0 6px 18px rgba(6,59,58,.25);border:3px solid #b48cff;opacity:0;transform:translate(-50%,-100%) scale(.6);transition:opacity .2s,transform .25s cubic-bezier(.2,1.6,.4,1);pointer-events:none;z-index:3}
#lcd3 .d3-blase.leon{border-color:#ffc531}
#lcd3 .d3-blase.da{opacity:1;transform:translate(-50%,-100%) scale(1)}
#lcd3 .d3-blase:after{content:"";position:absolute;left:50%;bottom:-11px;margin-left:-9px;border:9px solid transparent;border-top-color:inherit;border-bottom:0}
#lcd3 .d3-karte{position:absolute;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));margin:0 auto;max-width:520px;background:#fff;border-radius:26px;padding:14px 14px 12px;box-shadow:0 10px 30px rgba(6,59,58,.3);border:3px solid #ffc531;transform:translateY(130%);transition:transform .45s cubic-bezier(.2,1.2,.4,1);z-index:4}
#lcd3 .d3-karte.da{transform:none}
#lcd3 .d3-kopf{display:flex;align-items:center;gap:8px;font:700 16px Fredoka,system-ui,sans-serif;color:#6b45c9}
#lcd3 .d3-kopf span{flex:1}
#lcd3 .d3-frage{font:700 21px/1.25 Fredoka,system-ui,sans-serif;margin:8px 0 10px;color:#063b3a}
#lcd3 .d3-opts{display:grid;grid-template-columns:1fr 1fr;gap:9px}
#lcd3 .d3-opts button{border:0;border-radius:16px;padding:14px 6px;background:#eef6ff;font:700 21px Fredoka,system-ui,sans-serif;color:#063b3a;box-shadow:0 3px 0 #cfe0f5;transition:transform .1s}
#lcd3 .d3-opts button:active{transform:translateY(2px)}
#lcd3 .d3-opts button.richtig{background:#5fd36b;color:#fff;box-shadow:0 3px 0 #2fae5a;animation:d3Puls .3s}
#lcd3 .d3-opts button.falsch{background:#ffd9cc;color:#e0336b;box-shadow:none;animation:d3Wackel .3s}
#lcd3 .d3-opts button.weg{opacity:.2;text-decoration:line-through}
#lcd3 .d3-info{text-align:center;margin:10px 0 0;font-size:15px;font-weight:800;color:#e0a325;min-height:19px}
#lcd3 .d3-info b.ok{color:#2fae5a}
#lcd3 .d3-joker{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
#lcd3 .d3-joker button{display:flex;align-items:center;gap:7px;border:2px solid #ffc531;background:#fff8dc;border-radius:16px;padding:5px 7px;font:800 13px Nunito,system-ui,sans-serif;color:#063b3a;text-align:left}
#lcd3 .d3-joker svg{flex:0 0 34px;width:34px;height:34px;border-radius:50%}
#lcd3 .d3-joker small{display:block;font-size:11px;color:#3d6f6c}
#lcd3 .d3-joker button:disabled{opacity:.45}
#lcd3 .d3-ende{position:absolute;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));margin:0 auto;max-width:460px;text-align:center;opacity:0;transform:translateY(30px);transition:opacity .4s,transform .5s cubic-bezier(.2,1.4,.4,1);pointer-events:none;z-index:4}
#lcd3 .d3-ende.da{opacity:1;transform:none;pointer-events:auto}
#lcd3 .d3-ende .klein{font:700 22px Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 2px 0 #0b7a76,0 0 10px rgba(11,122,118,.6)}
#lcd3 .d3-ende .name{font:700 44px/1.05 Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 3px 0 #d99a12,0 0 2px #d99a12,0 6px 18px rgba(217,154,18,.55);margin:2px 0 10px}
#lcd3 .d3-ende p{font:700 16px/1.3 Nunito,system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(6,59,58,.7);margin:0 0 10px}
#lcd3 .d3-lohn{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;margin-bottom:14px}
#lcd3 .d3-lohn span{background:#fff;border:3px solid #ffc531;border-radius:99px;padding:6px 13px;font:700 19px Fredoka,system-ui,sans-serif;color:#063b3a;box-shadow:0 3px 0 #d99a12;animation:d3Pop .6s cubic-bezier(.2,1.6,.4,1) both}
#lcd3 .d3-lohn span:nth-child(2){animation-delay:.15s}#lcd3 .d3-lohn span:nth-child(3){animation-delay:.3s}
#lcd3 .d3-knopf{border:3px solid #fff;border-radius:20px;padding:15px 38px;background:linear-gradient(180deg,#ffd75e,#ffc531);color:#063b3a;font:700 23px Fredoka,system-ui,sans-serif;box-shadow:0 5px 0 #d99a12,0 10px 24px rgba(11,122,118,.35);animation:d3Wipp 1.2s ease-in-out infinite}
#lcd3 .d3-knopf:active{transform:translateY(3px);box-shadow:0 2px 0 #d99a12}
#lcd3 .d3-tipp{position:absolute;right:14px;bottom:calc(12px + env(safe-area-inset-bottom));font:700 13px Fredoka,system-ui,sans-serif;color:rgba(255,255,255,.95);text-shadow:0 1px 2px rgba(11,122,118,.9);pointer-events:none;transition:opacity .3s;opacity:0}
#lcd3.ueberspringbar .d3-tipp{opacity:1}
@keyframes d3Ein{from{opacity:0}}@keyframes d3Aus{to{opacity:0}}
@keyframes d3Pop{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:none}}
@keyframes d3Wipp{50%{transform:scale(1.06)}}
@keyframes d3Puls{50%{transform:scale(1.08)}}
@keyframes d3Wackel{25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
@media (min-height:760px){#lcd3 .d3-frage{font-size:23px}#lcd3 .d3-opts button{padding:16px 6px;font-size:23px}}
/* ---- Sand-Kampf (Action) ---- */
#lcd3.ak .d3-oben{left:50%;right:auto;width:min(340px,40vw);margin-left:calc(min(340px,40vw) / -2);flex-direction:row;align-items:center}
#lcd3.ak .d3-balken{flex:1;min-width:0}
#lcd3.ak .d3-runde{align-self:center;white-space:nowrap}
#lcd3 .ak-hud{position:absolute;left:calc(12px + env(safe-area-inset-left));top:calc(10px + env(safe-area-inset-top));display:flex;align-items:center;gap:8px;z-index:3;pointer-events:none;opacity:0;transition:opacity .3s}
#lcd3.ak-an .ak-hud{opacity:1}
@media (orientation:portrait){#lcd3.ak .d3-oben{left:12px;right:60px;width:auto;margin-left:0}#lcd3 .ak-hud{top:calc(64px + env(safe-area-inset-top))}#lcd3 .ak-hinweis{top:calc(112px + env(safe-area-inset-top))}}
#lcd3 .ak-herzen{display:flex;gap:3px;background:rgba(255,255,255,.92);border:3px solid #ff7eb6;border-radius:99px;padding:4px 9px;box-shadow:0 4px 12px rgba(200,60,120,.25)}
#lcd3 .ak-herzen svg{width:26px;height:26px;transition:transform .3s,opacity .3s,filter .3s}
#lcd3 .ak-herzen svg.weg{opacity:.3;transform:scale(.75);filter:grayscale(1)}
#lcd3 .ak-herzen svg.autsch{animation:akPlopp .5s}
#lcd3 .ak-kristall{width:42px;height:42px;border-radius:50%;background:rgba(255,255,255,.8);border:3px solid #d5d0e0;display:grid;place-items:center;opacity:.55;transition:opacity .3s,border-color .3s,box-shadow .3s}
#lcd3 .ak-kristall svg{width:26px;height:26px}
#lcd3 .ak-kristall.da{opacity:1;border-color:#4fe0d8;box-shadow:0 0 18px 4px rgba(79,224,216,.8);animation:d3Wipp 1s ease-in-out infinite}
#lcd3 .ak-stickzone{position:absolute;left:0;top:64px;bottom:0;width:50%;z-index:2;touch-action:none;display:none}
#lcd3.ak-an .ak-stickzone{display:block}
#lcd3 .ak-stick{position:absolute;left:96px;top:calc(100% - 100px);width:126px;height:126px;margin:-63px 0 0 -63px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.12),rgba(255,255,255,.3));border:3px solid rgba(255,255,255,.8);box-shadow:0 4px 16px rgba(6,59,58,.25);pointer-events:none;opacity:0;transition:opacity .25s;z-index:2}
#lcd3.ak-an .ak-stick{opacity:.7}#lcd3.ak-an .ak-stick.aktiv{opacity:1}
#lcd3 .ak-knauf{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#c8f4ff 55%,#7fd6ea);box-shadow:0 3px 0 rgba(6,59,58,.3)}
#lcd3 .ak-knoepfe{position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:calc(14px + env(safe-area-inset-bottom));width:236px;height:200px;z-index:3;opacity:0;pointer-events:none;transition:opacity .3s}
#lcd3.ak-an .ak-knoepfe{opacity:1;pointer-events:auto}
#lcd3 .ak-k{position:absolute;border-radius:50%;border:3px solid #fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font:700 12px Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.35);box-shadow:0 5px 0 rgba(0,0,0,.18),0 8px 18px rgba(6,59,58,.3);touch-action:none;padding:0;transition:transform .08s}
#lcd3 .ak-k svg{width:42%;height:42%}
#lcd3 .ak-k small{font-size:11px;line-height:1}
#lcd3 .ak-k.druck{transform:translateY(3px) scale(.94)}
#lcd3 .ak-sprung{right:0;bottom:0;width:94px;height:94px;background:linear-gradient(180deg,#46e0d8,#14a49e)}
#lcd3 .ak-rolle{right:106px;bottom:0;width:74px;height:74px;background:linear-gradient(180deg,#c9a9ff,#8d63ea)}
#lcd3 .ak-zauber{right:18px;bottom:108px;width:88px;height:88px;background:linear-gradient(180deg,#ffd75e,#f5a623)}
#lcd3 .ak-zauber:disabled{background:linear-gradient(180deg,#e2ddd5,#bdb6ab);box-shadow:0 4px 0 rgba(0,0,0,.12)}
#lcd3 .ak-zauber.bereit{animation:akGlueh 1s ease-in-out infinite}
#lcd3 .ak-hinweis{position:absolute;left:50%;top:calc(62px + env(safe-area-inset-top));transform:translate(-50%,-8px);background:rgba(255,255,255,.95);border:3px solid #4fe0d8;border-radius:18px;padding:6px 16px;font:700 18px/1.2 Fredoka,system-ui,sans-serif;color:#063b3a;opacity:0;transition:opacity .25s,transform .25s;pointer-events:none;z-index:3;text-align:center;max-width:min(560px,86vw)}
#lcd3 .ak-hinweis.da{opacity:1;transform:translate(-50%,0)}
#lcd3 .ak-gross{position:absolute;left:0;right:0;top:30%;text-align:center;font:700 80px/1 Fredoka,system-ui,sans-serif;color:#fff;text-shadow:0 4px 0 #0b7a76,0 0 3px #0b7a76,0 8px 22px rgba(11,122,118,.55);pointer-events:none;opacity:0;z-index:3}
#lcd3 .ak-gross.pink{color:#fff;text-shadow:0 4px 0 #c64b8f,0 0 3px #c64b8f,0 8px 22px rgba(198,75,143,.5)}
#lcd3 .ak-gross.da{animation:akZahl .9s cubic-bezier(.2,1.5,.4,1) both}
#lcd3 .ak-vignette{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 30% 50%,rgba(120,90,255,0) 35%,rgba(90,60,200,.45));opacity:0;transition:opacity .35s;z-index:1}
#lcd3.ak-frage .ak-vignette{opacity:1}
#lcd3 .ak-drehen{position:absolute;inset:0;z-index:6;background:rgba(6,59,58,.86);display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#fff;text-align:center;padding:20px;font:700 16px Nunito,system-ui,sans-serif}
#lcd3 .ak-drehen svg{width:96px;height:96px;animation:d3Wipp 1.4s ease-in-out infinite}
#lcd3 .ak-drehen b{font:700 28px Fredoka,system-ui,sans-serif}
#lcd3.ak-dreh .ak-drehen{display:flex}
#lcd3 .ak-mama{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.95);border:3px solid #ff9ee6;border-radius:20px;padding:8px 12px;margin:0 auto 12px;max-width:440px;text-align:left}
#lcd3 .ak-mama svg{flex:0 0 52px;width:52px;height:52px;border-radius:50%}
#lcd3 .ak-mama p{margin:0;color:#063b3a;text-shadow:none;font:700 15px/1.3 Nunito,system-ui,sans-serif}
#lcd3 .ak-zwei{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
#lcd3 .d3-knopf.zweit{background:#fff;animation:none;box-shadow:0 5px 0 #b8c7c6,0 10px 24px rgba(11,122,118,.25)}
@keyframes akGlueh{50%{box-shadow:0 5px 0 rgba(0,0,0,.18),0 0 26px 10px rgba(255,215,94,.95);transform:scale(1.06)}}
@keyframes akPlopp{40%{transform:scale(1.6)}}
@keyframes akZahl{0%{opacity:0;transform:scale(2.4)}35%{opacity:1;transform:scale(1)}75%{opacity:1}100%{opacity:0;transform:scale(.9)}}
/* Rätsel-Karte im Querformat: rechts, zweispaltig */
@media (orientation:landscape){
#lcd3 .d3-karte{left:auto;right:calc(12px + env(safe-area-inset-right));top:50%;bottom:auto;margin:0;width:min(660px,60vw);max-width:none;max-height:calc(100% - 20px);overflow:auto;transform:translate(125%,-50%);display:grid;grid-template-columns:1fr 1.05fr;column-gap:14px;grid-template-areas:"kopf kopf" "frage opts" "info opts" "joker opts";align-items:start}
#lcd3 .d3-karte.da{transform:translate(0,-50%)}
#lcd3 .d3-kopf{grid-area:kopf}#lcd3 .d3-frage{grid-area:frage;font-size:22px;margin:6px 0 4px}#lcd3 .d3-opts{grid-area:opts;align-self:center;margin-top:6px}
#lcd3 .d3-info{grid-area:info;text-align:left;margin:4px 0 0}#lcd3 .d3-joker{grid-area:joker;grid-template-columns:1fr;gap:6px;margin-top:8px}
#lcd3 .d3-opts button{padding:20px 6px;font-size:27px}
#lcd3 .d3-ende{max-width:560px}
#lcd3.ak .d3-ende{left:auto;right:calc(16px + env(safe-area-inset-right));top:50%;bottom:auto;width:min(470px,54vw);margin:0;transform:translateY(calc(-50% + 30px))}
#lcd3.ak .d3-ende.da{transform:translateY(-50%)}
}
#lcd3.ak-frage .ak-knoepfe,#lcd3.ak-frage .ak-stick,#lcd3.ak-frage .ak-hinweis{opacity:0;pointer-events:none}
@media (orientation:landscape) and (max-height:440px){
#lcd3 .d3-karte{padding:10px 12px}#lcd3 .d3-frage{font-size:19px}#lcd3 .d3-opts button{padding:15px 4px;font-size:24px}
#lcd3 .d3-joker button{padding:3px 6px;font-size:12px}#lcd3 .d3-joker svg{flex-basis:28px;width:28px;height:28px}
#lcd3 .d3-ende{bottom:8px}#lcd3.ak .d3-ende{bottom:auto}#lcd3 .d3-ende .name{font-size:34px;margin:0 0 6px}#lcd3 .d3-ende p{margin-bottom:6px}#lcd3 .d3-knopf{padding:10px 30px;font-size:20px}
#lcd3 .d3-lohn{margin-bottom:8px}#lcd3 .d3-titel{top:12%;font-size:40px}#lcd3 .ak-gross{font-size:64px;top:24%}
#lcd3 .ak-knoepfe{transform:scale(.86);transform-origin:right bottom}
#lcd3 .ak-mama{margin-bottom:8px;padding:6px 10px}#lcd3 .ak-mama svg{flex-basis:42px;width:42px;height:42px}
}
`;
  function cssEinmal() {
    if (document.getElementById("lcd3-css")) return;
    const st = document.createElement("style"); st.id = "lcd3-css"; st.textContent = CSS; document.head.appendChild(st);
  }
  function leinwand(w, h, mal) { const c = document.createElement("canvas"); c.width = w; c.height = h; mal(c.getContext("2d"), w, h); return c; }

  // ======================================================================
  // Welt: goldene Stadt am Meer, Straße, Sanddünen, Abendhimmel
  // ======================================================================
  const STR_X = -1.0, STR_B = 3.2, STR_ENDE = -4.5; // Straße entlang z, endet vor den Dünen
  function hoehe(x, z) {
    const meer = glatt((x - 17) / 12);
    const duenenZone = Math.max(glatt((z + 12) / 8), glatt((-x - 18) / 8));
    const arena = glatt((Math.hypot(x - 0.1, (z + 0.2) * 1.15) - 4.2) / 5);
    const strasse = 1 - (z < -1 ? 1 - glatt((Math.abs(x - STR_X) - 3) / 4) : 0);
    let d = Math.sin(x * 0.23 + z * 0.11) * 1.0 + Math.sin(x * 0.09 - z * 0.31 + 1.3) * 1.3 + Math.sin((x + z) * 0.5) * 0.25 + 1.1;
    d = Math.max(0, d) * 1.15;
    return d * duenenZone * arena * strasse * (1 - meer) - meer * 2.4;
  }

  function baueWelt(THREE, renderer, scene, W) {
    const { merk, farbe, std } = W;
    const welt = { updates: [] };
    // Himmel (Verlauf Blau → Rosa → Gold, Sonnenglanz)
    const sonnenRicht = new THREE.Vector3(-0.62, 0.1, -0.78).normalize();
    function himmelMat(warm) {
      return merk(new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uSonne: { value: sonnenRicht }, uWarm: { value: warm ? 1 : 0 } },
        vertexShader: "varying vec3 vP; void main(){ vP = (modelMatrix*vec4(position,1.0)).xyz - cameraPosition; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
        fragmentShader: [
          "uniform vec3 uSonne; uniform float uWarm; varying vec3 vP;",
          "void main(){",
          " vec3 d = normalize(vP); float h = d.y;",
          " vec3 gold = vec3(1.0,0.80,0.42); vec3 rosa = vec3(1.0,0.64,0.76); vec3 blau = vec3(0.30,0.62,0.95); vec3 hell = vec3(1.0,0.92,0.72);",
          " vec3 c = mix(gold, rosa, smoothstep(0.0, 0.17, h));",
          " c = mix(c, mix(blau, vec3(1.0,0.86,0.62), uWarm), smoothstep(0.15, 0.6, h));",
          " c = mix(c, hell, 1.0 - smoothstep(-0.08, 0.02, h));",
          " float s = max(dot(d, uSonne), 0.0);",
          " c += vec3(1.0,0.75,0.35) * pow(s, 8.0) * 0.5 + vec3(1.0,0.95,0.8) * pow(s, 140.0) * 0.7;",
          " c = min(c, vec3(1.0));",
          " gl_FragColor = linearToOutputTexel(vec4(pow(c, vec3(2.2)), 1.0));",
          "}"].join("\n")
      }));
    }
    const himmelGeo = merk(new THREE.SphereGeometry(450, 24, 16));
    const himmel = new THREE.Mesh(himmelGeo, himmelMat(false)); himmel.renderOrder = -1; scene.add(himmel);
    welt.himmel = himmel;
    const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(himmelGeo, himmelMat(true)));
    const sonneTex = merk(new THREE.CanvasTexture(leinwand(128, 128, (g, w) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, "rgba(255,255,245,1)"); r.addColorStop(0.22, "rgba(255,246,200,1)"); r.addColorStop(0.34, "rgba(255,214,110,.7)"); r.addColorStop(1, "rgba(255,190,120,0)");
      g.fillStyle = r; g.fillRect(0, 0, w, w);
    })));
    const sonne = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: sonneTex, fog: false, depthWrite: false, transparent: true })));
    sonne.position.copy(sonnenRicht).multiplyScalar(400); sonne.scale.set(110, 110, 1); scene.add(sonne);
    const wolkeTex = merk(new THREE.CanvasTexture(leinwand(128, 64, g => {
      [[34, 40, 22], [60, 30, 26], [88, 38, 22], [64, 44, 20]].forEach(b => { const r = g.createRadialGradient(b[0], b[1], 0, b[0], b[1], b[2]); r.addColorStop(0, "rgba(255,255,255,.95)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 64); });
    })));
    for (let i = 0; i < 10; i++) {
      const wo = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: wolkeTex, fog: false, depthWrite: false, transparent: true, opacity: 0.85, color: i % 2 ? 0xffffff : 0xffe1ec })));
      const a = i / 10 * TAU + 0.2; wo.position.set(Math.cos(a) * 300, 45 + (i * 37 % 90), Math.sin(a) * 300);
      const s = 90 + (i * 53 % 70); wo.scale.set(s, s / 2, 1); scene.add(wo);
    }
    // Umgebung für Spiegelungen (Glastürme, Gold, Augen): aus dem gemalten Abendhimmel mit Sonne und Wolken
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const rt = merk(pmrem.fromScene(envScene, 0, 1, 1000)); scene.environment = rt.texture; pmrem.dispose();
    } catch (e) {}
    // Dunst in Himmelsfarbe: die Skyline staffelt sich nach hinten
    scene.fog = new THREE.Fog(farbe("#ffc2a2"), 95, 620);
    welt.sonnenRicht = sonnenRicht;

    // Lichtstrahlen der Sonne (additive Bahnen, die immer zur Kamera zeigen)
    const rayTex = merk(new THREE.CanvasTexture(leinwand(64, 256, (g, w, h) => {
      const q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, "rgba(255,255,255,0)"); q.addColorStop(0.5, "rgba(255,255,255,1)"); q.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = q; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "destination-in";
      const l = g.createLinearGradient(0, h, 0, 0); l.addColorStop(0, "rgba(0,0,0,1)"); l.addColorStop(0.5, "rgba(0,0,0,.35)"); l.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = l; g.fillRect(0, 0, w, h);
    })));
    const rayGeo = merk(new THREE.PlaneGeometry(1, 1)); rayGeo.translate(0, 0.5, 0);
    const strahlen = new THREE.Group(); strahlen.position.copy(sonnenRicht).multiplyScalar(380); scene.add(strahlen);
    const rays = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(rayGeo, merk(new THREE.MeshBasicMaterial({ map: rayTex, color: farbe(i % 3 ? "#ffd99a" : "#ffb8c8"), transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
      m.scale.set(14 + (i * 7 % 18), 240 + (i * 37 % 120), 1); m.rotation.z = i / 9 * TAU + (i % 2) * 0.2; m.renderOrder = -0.5; strahlen.add(m); rays.push(m);
    }
    welt.updates.push((dt, t) => {
      if (welt.kamera) strahlen.quaternion.copy(welt.kamera.quaternion);
      rays.forEach((m, i) => { m.rotation.z += dt * 0.015 * (i % 2 ? 1 : -1); m.material.opacity = 0.06 + 0.04 * Math.sin(t * 0.7 + i * 1.7); });
    });
    // schwebender Sandstaub im Abendlicht
    const schweb = LC_MODELLE.partikel({ max: 160, additiv: true }); scene.add(schweb); welt.schweb = schweb;
    welt.fokus = new THREE.Vector3();
    let schwebT = 0;
    welt.updates.push(dt => {
      schwebT -= dt;
      if (schwebT <= 0) { schwebT = 0.06; const a = Math.random() * TAU, r = 1 + Math.random() * 6; schweb.emit({ x: welt.fokus.x + Math.cos(a) * r, y: 0.2 + Math.random() * 2.6, z: welt.fokus.z + Math.sin(a) * r, vx: 0.15 + Math.random() * 0.15, vy: (Math.random() - 0.4) * 0.08, vz: (Math.random() - 0.5) * 0.1, farbe: Math.random() < 0.5 ? "#fff0c0" : "#ffd28a", groesse: 0.02 + Math.random() * 0.025, leben: 2.5 + Math.random() * 2, typ: 0 }); }
      schweb.update(dt);
    });

    // Licht: warmes Abendlicht, Gesichter von vorn gut beleuchtet, goldene Kanten von hinten
    // Himmelslicht leicht lila-blau: Schattenseiten werden lila statt grau
    // (physikalisch korrekte Lichter: Intensitäten mal PI entsprechen den alten Werten)
    // Fill: kühles Himmelslicht blau/rosa; Key: tief stehende goldene Abendsonne von links mit langen weichen Schatten; Rim: Gegenlicht von hinten
    const PI = Math.PI;
    scene.add(new THREE.HemisphereLight(farbe("#8fa4ff"), farbe("#ffa98a"), 0.42 * PI));
    const key = new THREE.DirectionalLight(farbe("#ffc77a"), 2.7 * PI);
    const keyRicht = new THREE.Vector3(-0.78, 0.42, 0.46).normalize();
    scene.add(key); scene.add(key.target);
    key.castShadow = true;
    const sc = key.shadow.camera; sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 80; sc.updateProjectionMatrix();
    key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.035;
    welt.key = key;
    welt.schattenZiel = (x, z) => { key.target.position.set(x, 0, z); key.position.set(x + keyRicht.x * 30, keyRicht.y * 30, z + keyRicht.z * 30); key.target.updateMatrixWorld(); };
    welt.schattenZiel(0, 0);
    const fuell = new THREE.DirectionalLight(farbe("#ff9ec8"), 0.3 * PI); fuell.position.set(6, 2, 5); scene.add(fuell);
    const rand = new THREE.DirectionalLight(farbe("#ffb347"), 1.7 * PI); rand.position.copy(sonnenRicht).multiplyScalar(10).setY(3); scene.add(rand);

    // Boden mit Dünen (Vertex-Farben: hell auf den Kämmen, satter in den Mulden – kein Braun)
    const bGeo = merk(new THREE.PlaneGeometry(320, 320, 140, 140)); bGeo.rotateX(-Math.PI / 2);
    {
      const p = bGeo.attributes.position, c = new Float32Array(p.count * 3), tmp = new THREE.Color();
      const kamm = farbe("#ffd77e"), mulde = farbe("#eda640"), sand = farbe("#f9c25a"), platz = farbe("#ffe3b0"), nass = farbe("#ffd98f");
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), h = hoehe(x, z);
        p.setY(i, h);
        const sx = Math.sin(x * 1.7 + z * 0.9) * 0.5 + Math.sin(x * 0.4 - z * 1.3) * 0.5;
        tmp.copy(sand).lerp(h > 0.6 ? kamm : mulde, klemme(Math.abs(h - 0.6) / 1.4, 0, 1) * 0.9).lerp(mulde, 0.15 + sx * 0.12);
        const stadt = z < -9 && Math.abs(x) < 24 && h < 0.2 ? 1 - glatt((z + 12) / 3) : 0;
        tmp.lerp(platz, stadt * 0.7);
        if (h < -0.05) tmp.lerp(nass, 0.6);
        c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b;
      }
      bGeo.setAttribute("color", new THREE.BufferAttribute(c, 3)); bGeo.computeVertexNormals();
    }
    // feine Sandkörnung (Farbe) und Windrippel (Relief)
    const kornTex = merk(new THREE.CanvasTexture(leinwand(256, 256, (g, w, h) => {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6000; i++) { const v = 0.84 + Math.random() * 0.16; g.fillStyle = `rgba(${Math.round(255 * v)},${Math.round(238 * v)},${Math.round(212 * v)},.65)`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5); }
      for (let i = 0; i < 500; i++) { g.fillStyle = "rgba(255,255,250,.9)"; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
    })));
    kornTex.wrapS = kornTex.wrapT = THREE.RepeatWrapping; kornTex.repeat.set(90, 90); kornTex.encoding = THREE.sRGBEncoding; kornTex.anisotropy = 4;
    const rillTex = merk(new THREE.CanvasTexture(leinwand(256, 256, (g, w, h) => {
      g.fillStyle = "#808080"; g.fillRect(0, 0, w, h); g.lineCap = "round";
      for (let k = 0; k < 15; k++) for (let lage = 0; lage < 2; lage++) {
        g.strokeStyle = lage ? "rgba(0,0,0,.25)" : "rgba(255,255,255,.55)"; g.lineWidth = lage ? 3 : 6; g.beginPath();
        for (let x = 0; x <= w; x += 8) { const y = k * 17.07 + Math.sin(x / w * TAU * 2 + k * 1.3) * 5 + lage * 5; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
        g.stroke();
      }
      for (let i = 0; i < 3000; i++) { const v = Math.random() * 255 | 0; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
    })));
    rillTex.wrapS = rillTex.wrapT = THREE.RepeatWrapping; rillTex.repeat.set(60, 60); rillTex.anisotropy = 4;
    const boden = new THREE.Mesh(bGeo, std("#ffffff", { vertexColors: true, map: kornTex, bumpMap: rillTex, bumpScale: 0.03, roughness: 0.95, envMapIntensity: 0.35 }));
    boden.receiveShadow = true; scene.add(boden);
    // Meer (türkis, glänzend)
    const meerMat = std("#06b6cf", { roughness: 0.06, metalness: 0.2, envMapIntensity: 1.15 });
    const meer = new THREE.Mesh(merk(new THREE.PlaneGeometry(900, 900)), meerMat); meer.rotation.x = -Math.PI / 2; meer.position.y = -0.45; scene.add(meer);
    const glitzerMeer = LC_MODELLE.partikel({ max: 120, additiv: true }); scene.add(glitzerMeer); welt.glitzerMeer = glitzerMeer;
    let meerT = 0;
    welt.updates.push(dt => {
      meerT -= dt;
      if (meerT <= 0) { meerT = 0.05; glitzerMeer.emit({ x: 24 + Math.random() * 70, y: -0.3, z: -60 + Math.random() * 70, farbe: "#fff6d0", groesse: 0.5 + Math.random() * 0.4, leben: 0.9, typ: 1 }); }
      glitzerMeer.update(dt);
    });

    // Straße mit Gehwegen
    const strLen = 80;
    const strTex = merk(new THREE.CanvasTexture(leinwand(64, 128, g => {
      g.fillStyle = "#f7cf92"; g.fillRect(0, 0, 64, 128);
      g.fillStyle = "#ffc531"; g.fillRect(29, 10, 6, 54);
      g.fillStyle = "rgba(230,190,120,.25)"; for (let i = 0; i < 60; i++) g.fillRect(Math.random() * 64, Math.random() * 128, 2, 2);
    })));
    strTex.wrapS = strTex.wrapT = THREE.RepeatWrapping; strTex.repeat.set(1, strLen / 5); strTex.encoding = THREE.sRGBEncoding;
    const strasse = new THREE.Mesh(merk(new THREE.PlaneGeometry(STR_B, strLen)), std("#ffffff", { map: strTex, roughness: 0.8 }));
    strasse.rotation.x = -Math.PI / 2; strasse.position.set(STR_X, 0.02, STR_ENDE - strLen / 2); strasse.receiveShadow = true; scene.add(strasse);
    const gehMat = std("#ffdcae", { roughness: 0.6 }), kanteMat = std("#16b5b0", { roughness: 0.5 });
    const box = merk(new THREE.BoxGeometry(1, 1, 1)); box.translate(0, 0.5, 0);
    [-1, 1].forEach(s => {
      const g = new THREE.Mesh(box, gehMat); g.scale.set(1.1, 0.1, strLen); g.position.set(STR_X + s * (STR_B / 2 + 0.55), 0, STR_ENDE - strLen / 2); g.receiveShadow = true; scene.add(g);
      const k = new THREE.Mesh(box, kanteMat); k.scale.set(0.12, 0.12, strLen); k.position.set(STR_X + s * (STR_B / 2 + 0.06), 0, STR_ENDE - strLen / 2); scene.add(k);
    });

    // Gebäude
    const fensterTex = merk(new THREE.CanvasTexture(leinwand(64, 64, g => {
      g.fillStyle = "#fff0d6"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#33c4d0";
      for (let y = 6; y < 64; y += 16) for (let x = 5; x < 64; x += 16) g.fillRect(x, y, 9, 8);
    })));
    fensterTex.wrapS = fensterTex.wrapT = THREE.RepeatWrapping; fensterTex.encoding = THREE.sRGBEncoding;
    const goldTex = merk(new THREE.CanvasTexture(leinwand(64, 64, (g, w, h) => {
      const lg = g.createLinearGradient(0, 0, 0, 32); lg.addColorStop(0, "#ffe18a"); lg.addColorStop(0.45, "#ffc531"); lg.addColorStop(0.62, "#e0920f"); lg.addColorStop(1, "#ffd25a");
      g.fillStyle = lg; g.fillRect(0, 0, w, 32); g.fillRect(0, 32, w, 32);
      g.fillStyle = "#fff6d2"; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h);
    })));
    goldTex.wrapS = goldTex.wrapT = THREE.RepeatWrapping; goldTex.encoding = THREE.sRGBEncoding;
    const glasTex = merk(new THREE.CanvasTexture(leinwand(64, 64, (g, w, h) => {
      g.fillStyle = "#7fd0f2"; g.fillRect(0, 0, w, h); g.fillStyle = "#3aa6d8"; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 4);
      g.fillStyle = "#ffffff"; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h);
    })));
    glasTex.wrapS = glasTex.wrapT = THREE.RepeatWrapping; glasTex.encoding = THREE.sRGBEncoding;
    const matCache = {};
    function fassade(art, rx, ry) {
      rx = Math.max(1, Math.round(rx)); ry = Math.max(1, Math.round(ry));
      const k = art + rx + "x" + ry; if (matCache[k]) return matCache[k];
      const basis = art === "gold" ? goldTex : art === "glas" ? glasTex : fensterTex;
      const t = merk(basis.clone()); t.needsUpdate = true; t.repeat.set(rx, ry);
      return (matCache[k] = art === "gold" ? std("#ffffff", { map: t, metalness: 0.88, roughness: 0.22, envMapIntensity: 1.45 })
        : art === "glas" ? std("#ffffff", { map: t, metalness: 0.9, roughness: 0.05, envMapIntensity: 1.9 })
          : std("#ffffff", { map: t, roughness: 0.5 }));
    }
    const dachGold = std("#ffc531", { metalness: 0.85, roughness: 0.3 }), dachTurk = std("#16b5b0", { metalness: 0.2, roughness: 0.4 });
    const spitzeGeo = merk(new THREE.ConeGeometry(1, 1, 8)); spitzeGeo.translate(0, 0.5, 0);
    const zylGeo = merk(new THREE.CylinderGeometry(1, 1, 1, 16)); zylGeo.translate(0, 0.5, 0);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    function haus(x, z, b, t, h, art, drehung) {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = drehung || 0; scene.add(g);
      const rund = art === "glas" && rnd() < 0.4;
      const m = new THREE.Mesh(rund ? zylGeo : box, fassade(art, (rund ? b * 3 : b) / 2, h / 2.2)); m.scale.set(rund ? b / 2 : b, h, rund ? b / 2 : t); m.castShadow = m.receiveShadow = true; g.add(m);
      if (art === "weiss") { const d = new THREE.Mesh(box, rnd() < 0.5 ? dachGold : dachTurk); d.scale.set(b * 0.6, 0.6, t * 0.6); d.position.y = h; g.add(d); }
      else {
        const s = new THREE.Mesh(spitzeGeo, art === "gold" ? dachGold : fassade("glas", 1, 1)); s.scale.set(b * 0.42, h * 0.25, b * 0.42); s.position.y = h; g.add(s);
        if (art === "gold") { const n = new THREE.Mesh(zylGeo, dachGold); n.scale.set(0.12, h * 0.25, 0.12); n.position.y = h * 1.2; g.add(n); }
      }
      return g;
    }
    // entlang der Straße
    for (let z = -12; z > -80; z -= 6.5 + rnd() * 2) {
      [-1, 1].forEach(s => {
        const r = rnd(), art = r < 0.3 ? "weiss" : r < 0.68 ? "gold" : "glas";
        const b = 3 + rnd() * 2.2, h = art === "weiss" ? 4 + rnd() * 6 : 10 + rnd() * 16;
        haus(STR_X + s * (STR_B / 2 + 1.4 + b / 2 + rnd() * 0.8), z, b, b, h, art);
      });
    }
    // zweite Reihe und Skyline
    for (let i = 0; i < 46; i++) {
      const x = (rnd() * 2 - 1) * 70, z = -20 - rnd() * 130;
      if (Math.abs(x - STR_X) < 9 && z > -85) continue;
      if (x > 20 && z > -70) continue; // dort ist das Meer
      const r = rnd(), art = r < 0.3 ? "weiss" : r < 0.7 ? "gold" : "glas";
      const b = 4 + rnd() * 5, h = art === "weiss" ? 6 + rnd() * 10 : 18 + rnd() * 40;
      haus(x, z, b, b, h, art);
    }
    // der Mega-Turm im Hintergrund (golden, mit Nadel)
    const turm = new THREE.Group(); turm.position.set(14, 0, -125); scene.add(turm);
    let y = 0; const goldT = fassade("gold", 3, 18);
    [[9, 30], [7.2, 22], [5.4, 18], [3.6, 14], [2.2, 10]].forEach(([r, h]) => { const m = new THREE.Mesh(zylGeo, goldT); m.scale.set(r, h, r); m.position.y = y; turm.add(m); y += h; });
    const nadel = new THREE.Mesh(spitzeGeo, dachGold); nadel.scale.set(1.4, 30, 1.4); nadel.position.y = y; turm.add(nadel);
    const glanzTex = merk(new THREE.CanvasTexture(leinwand(128, 128, g => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.2, "rgba(255,240,170,.9)"); r.addColorStop(1, "rgba(255,180,60,0)");
      g.fillStyle = r; g.fillRect(0, 0, 128, 128); g.fillStyle = "rgba(255,255,255,.8)"; g.fillRect(62, 4, 4, 120); g.fillRect(4, 62, 120, 4);
    })));
    const glanz = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: glanzTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })));
    glanz.position.y = y + 30; glanz.scale.set(16, 16, 1); turm.add(glanz);
    welt.updates.push((dt, t) => { glanz.material.rotation = t * 0.5; const s = 16 * (1 + Math.sin(t * 3) * 0.15); glanz.scale.set(s, s, 1); });

    // Palmen
    const stammGeo = merk(new THREE.CylinderGeometry(0.13, 0.2, 1, 6)); stammGeo.translate(0, 0.5, 0);
    const stammMat = std("#f0c878", { roughness: 0.9 });
    const blattGeo = merk(new THREE.ConeGeometry(0.45, 2.2, 4)); blattGeo.translate(0, 1.1, 0); blattGeo.scale(1, 1, 0.25);
    const blattMat = std("#1fbf68", { roughness: 0.6, flatShading: true });
    function palme(x, z, h) {
      const p = new THREE.Group(); p.position.set(x, hoehe(x, z), z); p.rotation.y = rnd() * TAU;
      const st = new THREE.Mesh(stammGeo, stammMat); st.scale.set(1, h, 1); st.rotation.z = 0.1; p.add(st);
      const kr = new THREE.Group(); kr.position.set(-Math.sin(0.1) * h, h, 0); p.add(kr);
      for (let b = 0; b < 7; b++) { const bl = new THREE.Mesh(blattGeo, blattMat); bl.rotation.order = "YXZ"; bl.rotation.y = b / 7 * TAU; bl.rotation.x = 1.15 + (b % 2) * 0.25; kr.add(bl); }
      p.traverse(o => { if (o.isMesh) o.castShadow = true; });
      scene.add(p); return p;
    }
    for (let z = -8; z > -76; z -= 7) [-1, 1].forEach(s => palme(STR_X + s * (STR_B / 2 + 0.75), z + s * 1.5, 3.4 + rnd() * 0.8));
    [[-7, 2], [-9, -4], [8.5, 7], [9.5, -5], [16, -8], [19, 1], [-14, 6], [-6, 9], [21, -14]].forEach(([x, z]) => palme(x, z, 3 + rnd() * 1.4));
    welt.hoehe = hoehe;
    welt.update = (dt, t) => welt.updates.forEach(f => f(dt, t));
    return welt;
  }

  // ======================================================================
  // Die Bühne: Overlay, Renderer, Uhr, Kamera, Figuren
  // ======================================================================
  function buehne(THREE, art, opts) {
    return new Promise(fertig => {
      cssEinmal();
      const ov = document.createElement("div"); ov.id = "lcd3";
      ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", art === "duell" ? "Zauber-Duell" : "Leon läuft durch die Stadt");
      const monSvg = window.LC_MONSTER && window.LC_MONSTER.svg ? window.LC_MONSTER.svg({ verzaubert: true, art: opts.art }) : "";
      ov.innerHTML = `
        <div class="d3-oben"><div class="d3-balken"><span class="d3-mon">${monSvg}</span><div class="d3-leiste-box"><b>Verzauberung</b><div class="d3-leiste"><i></i></div></div></div><div class="d3-runde"></div></div>
        <button class="d3-zu" type="button" aria-label="Schließen">✕</button>
        <div class="d3-titel"></div>
        <div class="d3-blase"></div>
        <div class="d3-karte"></div>
        <div class="d3-ende"></div>
        <div class="d3-tipp">Tippen zum Überspringen</div>`;
      const cv = document.createElement("canvas"); ov.insertBefore(cv, ov.firstChild);
      const $ = s => ov.querySelector(s);

      let renderer;
      try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: "high-performance" }); }
      catch (e) { fertig({ fallback: true }); return; }
      document.body.appendChild(ov);
      let Wd = innerWidth, Hd = innerHeight;
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(Wd, Hd, false);
      renderer.outputEncoding = THREE.sRGBEncoding;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.82;
      renderer.physicallyCorrectLights = true;
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const weg = [];
      const merk = x => { weg.push(x); return x; };
      const farbe = hex => new THREE.Color(hex).convertSRGBToLinear();
      const std = (hex, o) => merk(new THREE.MeshStandardMaterial(Object.assign({ color: farbe(hex), roughness: 0.7 }, o || {})));
      const W = { merk, farbe, std };

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(44, Wd / Hd, 0.1, 1200);
      const welt = baueWelt(THREE, renderer, scene, W);
      const M = window.LC_MODELLE;
      const leon = M.leon({ helm: !!opts.helm, tablet: art === "duell" }); scene.add(leon);
      const schattenWerfen = o => o.traverse(x => { if (x.isMesh) { x.castShadow = true; x.receiveShadow = !x.material.transparent; } });
      schattenWerfen(leon);
      welt.kamera = camera; scene.add(camera);
      const effekte = M.partikel({ max: 700, additiv: true }); scene.add(effekte);
      const staub = M.partikel({ max: 300, additiv: false }); scene.add(staub);
      let monster = null;

      // ---------- Uhr, Warten, Tweens ----------
      let uhr = 0, uhrEcht = 0, zeitFaktor = 1, zu = false, skip = false, letzte = 0, raf = 0;
      const wartende = [], tweens = [], echtWartende = [], echtTweens = [], beiZu = [];
      // Echtzeit (läuft auch in der Zeitlupe normal weiter): für Karten, Countdown, Kamera
      const warteEcht = s => skip ? Promise.resolve() : new Promise(ok => echtWartende.push({ bis: uhrEcht + s, ok }));
      function tweenEcht(dauer, fn) { if (dauer <= 0) { fn(1); return Promise.resolve(); } return new Promise(ok => echtTweens.push({ t: 0, dauer, fn, ok })); }
      const warte = s => skip ? Promise.resolve() : new Promise(ok => wartende.push({ bis: uhr + s, ok }));
      function tween(dauer, fn) {
        if (skip || dauer <= 0) { fn(1); return Promise.resolve(); }
        return new Promise(ok => tweens.push({ t: 0, dauer, fn, ok }));
      }

      // ---------- Kamera mit weichen Schnitten ----------
      const kPos = new THREE.Vector3(), kZiel = new THREE.Vector3(), aPos = new THREE.Vector3(), aZiel = new THREE.Vector3();
      const sollPos = new THREE.Vector3(), sollZiel = new THREE.Vector3();
      let schussFn = null, schussStart = 0, blendDauer = 0, blendStart = 0, wackeln = 0, versatz = 0, versatzSoll = 0, versatzX = 0, versatzXSoll = 0, basisFov = 42, fovPlus = 0;
      function schuss(fn, blend) {
        aPos.copy(kPos); aZiel.copy(kZiel);
        schussFn = fn; schussStart = uhrEcht; blendDauer = skip ? 0 : (blend || 0); blendStart = uhrEcht;
      }
      function abstandFaktor() { const a = camera.aspect; return klemme(0.74 / a, 0.9, 1.75); }
      function kameraUpdate(dt) {
        if (!schussFn) return;
        schussFn(uhrEcht - schussStart, sollPos, sollZiel, dt);
        const k = blendDauer > 0 ? glatt((uhrEcht - blendStart) / blendDauer) : 1;
        kPos.copy(aPos).lerp(sollPos, k); kZiel.copy(aZiel).lerp(sollZiel, k);
        if (k >= 1) blendDauer = 0;
        camera.position.copy(kPos);
        if (wackeln > 0) { camera.position.x += (Math.random() - 0.5) * wackeln; camera.position.y += (Math.random() - 0.5) * wackeln; wackeln = Math.max(0, wackeln - dt * 0.5); }
        camera.lookAt(kZiel);
        versatz += (versatzSoll - versatz) * Math.min(1, dt * 4); versatzX += (versatzXSoll - versatzX) * Math.min(1, dt * 4);
        if (Math.abs(versatz) > 0.002 || Math.abs(versatzX) > 0.002) camera.setViewOffset(Wd, Hd, Wd * versatzX, Hd * versatz, Wd, Hd); else camera.clearViewOffset();
        fovPlus *= Math.exp(-dt * 3); const fv = basisFov + (Math.abs(fovPlus) > 0.05 ? fovPlus : 0);
        if (Math.abs(camera.fov - fv) > 0.01) { camera.fov = fv; camera.updateProjectionMatrix(); }
      }

      // ---------- Sprechblase / Titel ----------
      const blase = $(".d3-blase");
      let blasenZiel = null, blasenBis = 0;
      const v3 = new THREE.Vector3();
      function sag(wer, text, dauer) {
        blase.textContent = text; blase.classList.toggle("leon", wer === leon); blase.classList.add("da");
        blasenZiel = wer; blasenBis = uhr + (dauer || 2.4);
        if (wer && wer.isObject3D) positioniereBlase();
      }
      function positioniereBlase() {
        if (!blasenZiel) return;
        blasenZiel.updateMatrixWorld(); v3.set(0, blasenZiel === leon ? 1.95 : 1.45, 0); blasenZiel.localToWorld(v3);
        v3.project(camera);
        const x = (v3.x + 1) / 2 * Wd, y = (1 - v3.y) / 2 * Hd;
        const bw = blase.offsetWidth || 200;
        blase.style.left = klemme(x, bw / 2 + 10, Wd - bw / 2 - 10) + "px"; blase.style.top = klemme(y, 90, Hd - 40) + "px";
      }
      function blasenUpdate() {
        if (blasenZiel && uhr > blasenBis) { blase.classList.remove("da"); blasenZiel = null; }
        positioniereBlase();
      }
      const titelEl = $(".d3-titel");
      function titel(html, dauer) {
        titelEl.innerHTML = html; titelEl.classList.remove("da", "weg"); void titelEl.offsetWidth; titelEl.classList.add("da");
        if (dauer) warte(dauer).then(() => titelEl.classList.add("weg"));
      }

      // ---------- Effekte ----------
      const hv = new THREE.Vector3();
      function weltPos(obj, out) { obj.updateMatrixWorld(true); return obj.getWorldPosition(out || new THREE.Vector3()); }
      function glitzerBurst(p, n, farben, st, gr) {
        for (let i = 0; i < n; i++) {
          const u = Math.random() * 2 - 1, th = Math.random() * TAU, s = Math.sqrt(1 - u * u), v = (0.8 + Math.random() * 2) * (st || 1);
          effekte.emit({ x: p.x, y: p.y, z: p.z, vx: s * Math.cos(th) * v, vy: u * v + 0.5, vz: s * Math.sin(th) * v, farbe: farben[i % farben.length], groesse: (gr || 0.12) * (0.7 + Math.random() * 0.6), leben: 0.6 + Math.random() * 0.7, bremse: 0.2, schwerkraft: 1, typ: 1 });
        }
      }
      function staubWolke(x, z, n, st) {
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          staub.emit({ x: x + Math.cos(a) * 0.1, y: 0.05, z: z + Math.sin(a) * 0.1, vx: Math.cos(a) * (0.3 + Math.random() * 0.6) * (st || 1), vy: 0.25 + Math.random() * 0.5, vz: Math.sin(a) * (0.3 + Math.random() * 0.6) * (st || 1),
            farbe: zufall(["#ffe2a0", "#ffd27a", "#fff0cc"]), groesse: 0.05 + Math.random() * 0.05, wachsen: 1.0, leben: 0.45 + Math.random() * 0.35, bremse: 0.3, schwerkraft: 0.1, typ: 0 });
        }
      }
      let staubT = 0;
      function laufStaub(dt, st) { staubT -= dt; if (staubT <= 0) { staubT = 0.2; staubWolke(leon.position.x, leon.position.z, st > 1 ? 3 : 2, st); } }

      // Zauberstrahl
      const strahlGeo = merk(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true)); strahlGeo.translate(0, 0.5, 0);
      const strahlTex = merk(new THREE.CanvasTexture(leinwand(64, 8, (g, w, h) => { const lg = g.createLinearGradient(0, 0, w, 0); lg.addColorStop(0, "rgba(255,255,255,0)"); lg.addColorStop(0.5, "rgba(255,255,255,1)"); lg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = lg; g.fillRect(0, 0, w, h); })));
      const strahlMat = merk(new THREE.MeshBasicMaterial({ color: 0xffc94a, map: strahlTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const kernMat = merk(new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const strahl = new THREE.Group(); scene.add(strahl);
      const strahlAussen = new THREE.Mesh(strahlGeo, strahlMat); strahl.add(strahlAussen);
      const strahlKern = new THREE.Mesh(strahlGeo, kernMat); strahl.add(strahlKern);
      const glowMat = merk(new THREE.MeshBasicMaterial({ color: 0xffa52e, map: strahlTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      const strahlGlow = new THREE.Mesh(strahlGeo, glowMat); strahl.add(strahlGlow);
      // Lichtquelle, die die Szene beim Zaubern und beim Treffer kurz golden anstrahlt (immer in der Szene, damit nichts neu kompiliert)
      const zauberLicht = new THREE.PointLight(farbe("#ffd27a"), 0, 8, 2); scene.add(zauberLicht);
      function blitz(p, staerke, dauer) { zauberLicht.position.copy(p); zauberLicht.intensity = staerke; return tween(dauer || 0.6, k => { zauberLicht.intensity = staerke * (1 - k) * (1 - k); }); }
      function funken(p, n) {
        for (let i = 0; i < n; i++) {
          const u = Math.random() * 2 - 1, th = Math.random() * TAU, q = Math.sqrt(1 - u * u), v = 2.5 + Math.random() * 3.5;
          effekte.emit({ x: p.x, y: p.y, z: p.z, vx: q * Math.cos(th) * v, vy: Math.abs(u) * v * 0.8 + 1, vz: q * Math.sin(th) * v, farbe: zufall(["#ffffff", "#fff1b0", "#ffb347"]), groesse: 0.035 + Math.random() * 0.03, leben: 0.35 + Math.random() * 0.35, bremse: 0.15, schwerkraft: 6, typ: 1 });
        }
      }
      strahl.visible = false;
      const handGlanz = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: merk(new THREE.CanvasTexture(leinwand(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,226,120,.9)"); r.addColorStop(1, "rgba(255,200,80,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }))), color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
      handGlanz.scale.setScalar(0.6); scene.add(handGlanz);
      const yAchse = new THREE.Vector3(0, 1, 0);
      function zauberStrahl(von, nach, dauer) {
        // wächst von der Hand zum Ziel, Glitzer fliegt mit, Promise löst beim Auftreffen auf
        strahl.visible = true; strahl.position.copy(von);
        const d = new THREE.Vector3().subVectors(nach, von), len = d.length(); d.normalize();
        strahl.quaternion.setFromUnitVectors(yAchse, d);
        return tween(dauer, k => {
          const e = sanft(k);
          strahlAussen.scale.set(0.11, len * e, 0.11); strahlKern.scale.set(0.035, len * e, 0.035); strahlGlow.scale.set(0.32, len * e, 0.32);
          strahlMat.opacity = 0.85; kernMat.opacity = 1; glowMat.opacity = 0.32 + Math.random() * 0.08;
          zauberLicht.position.set(von.x + d.x * len * e, von.y + d.y * len * e, von.z + d.z * len * e); zauberLicht.intensity = 18 + Math.random() * 6;
          for (let i = 0; i < 4; i++) {
            const f = Math.random() * e, a = Math.random() * TAU, r = 0.04 + Math.random() * 0.1;
            const px = von.x + d.x * len * f, py = von.y + d.y * len * f, pz = von.z + d.z * len * f;
            effekte.emit({ x: px + Math.cos(a) * r, y: py + Math.sin(a) * r, z: pz, vx: d.x * 2 + (Math.random() - 0.5), vy: d.y * 2 + (Math.random() - 0.3), vz: d.z * 2 + (Math.random() - 0.5),
              farbe: zufall(["#ffd75e", "#ffffff", "#ffe58a", "#fff1b0"]), groesse: 0.06 + Math.random() * 0.07, leben: 0.4 + Math.random() * 0.3, bremse: 0.3, typ: 1 });
          }
        });
      }
      function strahlAus(dauer) {
        return tween(dauer, k => { strahlMat.opacity = 0.85 * (1 - k); kernMat.opacity = 1 - k; glowMat.opacity = 0.32 * (1 - k); if (k >= 1) strahl.visible = false; });
      }

      // weiche Kontaktschatten (lila) unter den Figuren
      const schattenTex = merk(new THREE.CanvasTexture(leinwand(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(90,60,170,.55)"); r.addColorStop(0.6, "rgba(90,60,170,.25)"); r.addColorStop(1, "rgba(90,60,170,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); })));
      const schattenGeo = merk(new THREE.PlaneGeometry(1, 1)); schattenGeo.rotateX(-Math.PI / 2);
      const schatten = [];
      function schattenFuer(obj, gr) {
        const m = new THREE.Mesh(schattenGeo, merk(new THREE.MeshBasicMaterial({ map: schattenTex, transparent: true, depthWrite: false, fog: false })));
        m.renderOrder = 1; scene.add(m); schatten.push({ m, obj, gr });
      }
      schattenFuer(leon, 0.9);
      // Sandball
      const ballMat = std("#f5b942", { roughness: 0.95 });
      const ball = new THREE.Mesh(merk(new THREE.IcosahedronGeometry(0.13, 1)), ballMat); ball.visible = false; scene.add(ball);

      // Fußspuren im Sand hinter Leon (verblassen langsam)
      const spurTex = merk(new THREE.CanvasTexture(leinwand(32, 64, g => {
        g.fillStyle = "rgba(214,128,40,.5)"; g.beginPath(); g.ellipse(16, 42, 9, 17, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(16, 13, 8, 10, 0, 0, TAU); g.fill();
        g.fillStyle = "rgba(255,240,200,.35)"; g.beginPath(); g.ellipse(18, 44, 5, 12, 0, 0, TAU); g.fill();
      })));
      const spurGeo = merk(new THREE.PlaneGeometry(0.11, 0.22)); spurGeo.rotateX(-Math.PI / 2);
      const spuren = [], letzteSpur = {};
      for (let i = 0; i < 36; i++) { const m = new THREE.Mesh(spurGeo, merk(new THREE.MeshBasicMaterial({ map: spurTex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -1 }))); m.visible = false; m.renderOrder = 1; scene.add(m); spuren.push({ m, alter: 99 }); }
      let spurI = 0;
      function spurenUpdate(dt) {
        spuren.forEach(sp => { if (!sp.m.visible) return; sp.alter += dt; sp.m.material.opacity = 0.75 * (1 - glatt((sp.alter - 4) / 3)); if (sp.alter > 7) sp.m.visible = false; });
        if (!leon.visible) return;
        ["L", "R"].forEach(k => {
          const f = weltPos(leon.gelenke["fuss" + k], hv), b = welt.hoehe(f.x, f.z);
          if (f.y - b > 0.11) return;
          if (f.z < -1 && Math.abs(f.x - STR_X) < STR_B / 2 + 1.2) return; // nicht auf Straße und Gehweg
          if (letzteSpur[k] && letzteSpur[k].distanceTo(f) < 0.32) return;
          letzteSpur[k] = f.clone();
          const sp = spuren[spurI++ % spuren.length];
          sp.m.position.set(f.x, b + 0.03, f.z + 0.02); sp.m.rotation.y = leon.rotation.y; sp.m.visible = true; sp.alter = 0;
        });
      }
      // Linsen-Glanz, wenn die Sonne im Bild ist
      const flareTex = merk(new THREE.CanvasTexture(leinwand(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,.9)"); r.addColorStop(0.55, "rgba(255,255,255,.35)"); r.addColorStop(0.8, "rgba(255,255,255,.5)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); })));
      const flares = [[0.0, 0.16, "#fff1c8"], [0.3, 0.05, "#ffb8d8"], [0.55, 0.03, "#9ff0ff"], [0.8, 0.08, "#ffd27a"], [1.25, 0.05, "#c9b4ff"]].map(([f, gr, c]) => {
        const sp = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: flareTex, color: farbe(c), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, fog: false })));
        sp.renderOrder = 20; camera.add(sp); return { sp, f, gr };
      });
      const sonnePos = new THREE.Vector3();
      function flareUpdate() {
        sonnePos.copy(welt.sonnenRicht).multiplyScalar(400).project(camera);
        const sicht = sonnePos.z < 1 && Math.abs(sonnePos.x) < 1.25 && Math.abs(sonnePos.y) < 1.25;
        const st = sicht ? (1 - Math.max(Math.abs(sonnePos.x), Math.abs(sonnePos.y)) / 1.25) : 0;
        const ty = Math.tan(camera.fov * Math.PI / 360), tx = ty * camera.aspect;
        flares.forEach(({ sp, f, gr }) => {
          sp.material.opacity = st * 0.55; sp.visible = st > 0.01; if (!sp.visible) return;
          const x = sonnePos.x * (1 - 2 * f), y = sonnePos.y * (1 - 2 * f);
          sp.position.set(x * tx, y * ty, -1); sp.scale.setScalar(gr * (1 + st));
        });
      }

      // ---------- Qualität (automatisch) und Leuchten (Bloom) ----------
      const QW = opts.qualitaet || window.LC_3D_QUALITAET || "auto";
      let stufe = QW === "niedrig" ? 0 : QW === "mittel" ? 1 : 2;
      const autoQ = !(QW === "hoch" || QW === "mittel" || QW === "niedrig");
      const bloom = { an: false, rtS: null, rtA: null, rtB: null };
      const quadKam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadSzene = new THREE.Scene();
      const quad = new THREE.Mesh(merk(new THREE.PlaneGeometry(2, 2)), null); quad.frustumCulled = false; quadSzene.add(quad);
      const VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
      const qMat = (fs, u) => merk(new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false }));
      const mHell = qMat("uniform sampler2D tS; varying vec2 vUv; void main(){ vec4 c = texture2D(tS, vUv); float l = min(min(c.r, c.g), c.b); gl_FragColor = vec4(c.rgb * smoothstep(0.8, 0.97, l), 1.0); }", { tS: { value: null } });
      const mBlur = qMat("uniform sampler2D tB; uniform vec2 uR; varying vec2 vUv; void main(){ vec4 c = texture2D(tB, vUv) * 0.227027;" +
        " c += (texture2D(tB, vUv + uR * 1.3846) + texture2D(tB, vUv - uR * 1.3846)) * 0.3162162; c += (texture2D(tB, vUv + uR * 3.2308) + texture2D(tB, vUv - uR * 3.2308)) * 0.0702703; gl_FragColor = c; }", { tB: { value: null }, uR: { value: new THREE.Vector2() } });
      const mKomp = qMat("uniform sampler2D tS; uniform sampler2D tB; uniform float uSt; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tS, vUv).rgb + texture2D(tB, vUv).rgb * uSt, 1.0); }", { tS: { value: null }, tB: { value: null }, uSt: { value: 1.1 } });
      function bloomZiele() {
        ["rtS", "rtA", "rtB"].forEach(k => { if (bloom[k]) { bloom[k].dispose(); bloom[k] = null; } });
        if (!bloom.an) return;
        const pr = renderer.getPixelRatio(), w = Math.max(1, Math.floor(Wd * pr)), h = Math.max(1, Math.floor(Hd * pr));
        const opt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat };
        bloom.rtS = renderer.capabilities.isWebGL2 && THREE.WebGLMultisampleRenderTarget ? new THREE.WebGLMultisampleRenderTarget(w, h, opt) : new THREE.WebGLRenderTarget(w, h, opt);
        bloom.rtS.texture.encoding = THREE.sRGBEncoding;
        bloom.rtA = new THREE.WebGLRenderTarget(w >> 1, h >> 1, opt); bloom.rtB = new THREE.WebGLRenderTarget(w >> 1, h >> 1, opt);
      }
      function pass(m, ziel) { quad.material = m; renderer.setRenderTarget(ziel); renderer.render(quadSzene, quadKam); }
      function zeichne() {
        if (!bloom.an || !bloom.rtS) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
        renderer.setRenderTarget(bloom.rtS); renderer.render(scene, camera);
        mHell.uniforms.tS.value = bloom.rtS.texture; pass(mHell, bloom.rtA);
        const tw = 1 / bloom.rtA.width, th = 1 / bloom.rtA.height;
        [1, 2.2].forEach(sp => {
          mBlur.uniforms.tB.value = bloom.rtA.texture; mBlur.uniforms.uR.value.set(tw * sp, 0); pass(mBlur, bloom.rtB);
          mBlur.uniforms.tB.value = bloom.rtB.texture; mBlur.uniforms.uR.value.set(0, th * sp); pass(mBlur, bloom.rtA);
        });
        mKomp.uniforms.tS.value = bloom.rtS.texture; mKomp.uniforms.tB.value = bloom.rtA.texture; pass(mKomp, null);
      }
      function setzeStufe(n) {
        stufe = n;
        renderer.setPixelRatio(Math.min(n >= 2 ? 2 : n === 1 ? 1.5 : 1, window.devicePixelRatio || 1));
        renderer.shadowMap.enabled = n >= 1; welt.key.castShadow = n >= 1;
        const ms = n >= 2 ? 2048 : 1024;
        if (welt.key.shadow.mapSize.x !== ms) { welt.key.shadow.mapSize.set(ms, ms); if (welt.key.shadow.map) { welt.key.shadow.map.dispose(); welt.key.shadow.map = null; } }
        bloom.an = n >= 2;
        groesse();
      }
      let qZeit = 0, qSumme = 0, qBilder = 0;
      function qualitaetPruefen(roh) {
        if (!autoQ || stufe === 0 || skip) return;
        qZeit += roh; if (qZeit < 1.2) return; // Anlaufen abwarten
        qSumme += roh; qBilder++;
        if (qSumme >= 2) { const mittel = qSumme / qBilder; qSumme = 0; qBilder = 0; if (mittel > 0.042) setzeStufe(stufe - 1); }
      }

      // ---------- Schleife ----------
      function groesse() {
        Wd = innerWidth; Hd = innerHeight; renderer.setSize(Wd, Hd, false);
        camera.aspect = Wd / Hd; basisFov = camera.aspect < 0.8 ? 50 : camera.aspect > 1.5 ? 47 : 42; camera.fov = basisFov; camera.updateProjectionMatrix();
        bloomZiele();
      }
      setzeStufe(stufe); addEventListener("resize", groesse);
      const aktualisierer = [];
      function bild(jetzt) {
        if (zu) return;
        raf = requestAnimationFrame(bild);
        if (window.LC_3D_MANUELL) { letzte = jetzt; return; } // Test/Video: Takt kommt von außen (LC_3D_TICK)
        const roh = letzte ? (jetzt - letzte) / 1000 : 0; letzte = jetzt;
        if (roh > 0 && roh < 0.5) qualitaetPruefen(roh);
        schritt(roh);
      }
      window.LC_3D_TICK = s => { if (!zu) schritt(s); };
      function schritt(roh) {
        const dtE = Math.min(0.05, roh), dt = dtE * zeitFaktor;
        uhr += dt; uhrEcht += dtE;
        for (let i = echtWartende.length - 1; i >= 0; i--) if (echtWartende[i].bis <= uhrEcht) { const w = echtWartende.splice(i, 1)[0]; w.ok(); }
        for (let i = echtTweens.length - 1; i >= 0; i--) { const tw = echtTweens[i]; tw.t += dtE; const k = Math.min(1, tw.t / tw.dauer); tw.fn(k); if (k >= 1) { echtTweens.splice(i, 1); tw.ok(); } }
        for (let i = wartende.length - 1; i >= 0; i--) if (wartende[i].bis <= uhr) { const w = wartende.splice(i, 1)[0]; w.ok(); }
        for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; tw.t += dt; const k = Math.min(1, tw.t / tw.dauer); tw.fn(k); if (k >= 1) { tweens.splice(i, 1); tw.ok(); } }
        aktualisierer.forEach(f => f(dt));
        leon.update(dt); if (monster) monster.update(dt);
        schatten.forEach(s => { s.m.visible = s.obj.visible; s.m.position.set(s.obj.position.x, welt.hoehe(s.obj.position.x, s.obj.position.z) + 0.04, s.obj.position.z); s.m.scale.setScalar(s.gr * (s.obj.scale.x || 1)); });
        effekte.update(dt); staub.update(dt);
        welt.update(dt, uhr);
        if (handGlanz.material.opacity > 0) { weltPos(leon.handR, handGlanz.position); handGlanz.material.rotation = uhr * 4; }
        kameraUpdate(dtE);
        spurenUpdate(dt);
        welt.fokus.copy(kZiel); welt.schattenZiel(klemme(kZiel.x, -60, 60), klemme(kZiel.z, -90, 30));
        flareUpdate();
        blasenUpdate();
        ov.dataset.t = uhr.toFixed(2); ov.dataset.q = stufe;
        zeichne();
      }

      // ---------- Ende / Aufräumen ----------
      let ergebnis = null;
      function schliessen(r) {
        if (zu) return; zu = true; ergebnis = r;
        cancelAnimationFrame(raf); removeEventListener("resize", groesse);
        if (window.LC_3D_TICK) delete window.LC_3D_TICK;
        beiZu.splice(0).forEach(f => { try { f(); } catch (e) {} });
        wartende.length = 0; tweens.length = 0; echtWartende.length = 0; echtTweens.length = 0;
        ov.classList.add("weg");
        setTimeout(aufraeumen, 360);
      }
      function aufraeumen() {
        try {
          leon.dispose(); if (monster) monster.dispose(); effekte.dispose(); staub.dispose(); if (welt.glitzerMeer) welt.glitzerMeer.dispose(); if (welt.schweb) welt.schweb.dispose();
          ["rtS", "rtA", "rtB"].forEach(k => { if (bloom[k]) bloom[k].dispose(); });
          if (welt.key && welt.key.shadow && welt.key.shadow.map) welt.key.shadow.map.dispose();
          weg.forEach(x => { try { x.dispose && x.dispose(); } catch (e) {} });
          // Alle Sprites teilen sich in three.js eine Geometrie: ohne dispose() hält deren Listener-Liste diesen
          // Renderer samt Leinwand für immer fest (Speicherleck pro Duell). dispose() löst das, die Stadt lädt sie neu.
          scene.traverse(o => { if (o.isSprite && o.geometry) o.geometry.dispose(); });
          scene.clear && scene.clear();
          renderer.renderLists && renderer.renderLists.dispose();
          renderer.dispose();
          renderer.forceContextLoss && renderer.forceContextLoss();
        } catch (e) {}
        weg.length = 0;
        ov.remove();
        fertig(ergebnis || { geschafft: false, abgebrochen: true });
      }
      $(".d3-zu").addEventListener("click", e => { e.stopPropagation(); sfx("schliessen"); schliessen(art === "duell" ? { geschafft: false, abgebrochen: true, bonus: 0, richtig: 0, falsch: 0 } : { ok: true }); });
      cv.addEventListener("webglcontextlost", e => { e.preventDefault(); if (!zu) schliessen(art === "duell" ? { geschafft: false, abgebrochen: true, bonus: 0 } : { ok: true }); }, { once: true });
      let ueberspringbar = false, ueberspringen = null;
      ov.addEventListener("pointerdown", e => {
        if (!ueberspringbar || (e.target.closest && e.target.closest("button"))) return;
        sfx("tap"); skip = true; wartende.splice(0).forEach(w => w.ok()); tweens.splice(0).forEach(tw => { tw.fn(1); tw.ok(); }); echtWartende.splice(0).forEach(w => w.ok()); echtTweens.splice(0).forEach(tw => { tw.fn(1); tw.ok(); });
        if (ueberspringen) ueberspringen();
      });
      function setzeUeberspringbar(an, fn) { ueberspringbar = an; ueberspringen = fn || null; ov.classList.toggle("ueberspringbar", an); if (!an) skip = false; }

      // Shader vorab bauen, dann los
      camera.position.set(0, 2, 8); camera.lookAt(0, 1, 0);
      try { renderer.compile(scene, camera); } catch (e) {}
      raf = requestAnimationFrame(bild);

      const B = { THREE, W, ov, $, scene, camera, leon, effekte, staub, welt, opts, warte, tween, schuss, sag, titel, glitzerBurst, staubWolke, laufStaub, zauberStrahl, strahlAus, handGlanz, ball, weltPos, schliessen, setzeUeberspringbar, aktualisierer, abstandFaktor, schattenFuer,
        get monster() { return monster; }, set monster(m) { monster = m; if (m) schattenWerfen(m); }, blitz, funken,
        get zeitFaktor() { return zeitFaktor; }, set zeitFaktor(v) { zeitFaktor = v; },
        get wackeln() { return wackeln; }, set wackeln(v) { wackeln = v; }, set versatz(v) { versatzSoll = v; }, set versatzX(v) { versatzXSoll = v; },
        get uhr() { return uhr; }, get uhrEcht() { return uhrEcht; }, get zu() { return zu; },
        warteEcht, tweenEcht, fovKick: v => { fovPlus = v; }, beimSchliessen: f => beiZu.push(f) };
      const ablauf = art === "duell" ? kampfAblauf(B) : spazierAblauf(B);
      ablauf.catch(e => { try { console.info("LeonCity: 3D-Szene beendet (" + (e && e.message) + ")"); } catch (x) {} if (!zu) schliessen(art === "duell" ? { fallback: true } : { ok: true }); });
    });
  }

  // Leon dreht sich weich in eine Richtung
  function dreheZu(B, obj, ziel, dauer) {
    const von = obj.rotation.y; let d = ziel - von; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    return B.tween(dauer, k => { obj.rotation.y = von + d * glatt(k); });
  }
  const richtung = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

  // ======================================================================
  // Sand-Kampf: Action-Duell im Querformat. Linker Stick laufen, rechts Springen / Rolle / Zaubern.
  // Leon sammelt Zauber-Kristalle; mit einem Kristall zaubert er – dann friert die Welt ein und eine
  // Rechenaufgabe erscheint. Richtig = großer Zauberstrahl, falsch = der Zauber verpufft („Pfff!“).
  // ======================================================================
  const ARENA = { x: 0.1, z: -0.2, rx: 3.5, rz: 3.0 };
  const MON_HEIM = { x: 0.1, z: -2.3 };
  const LEON_START = { x: 0.1, z: 1.7 };
  const winkelNach = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return a + d * Math.min(1, k); };
  const SVG = {
    herz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.3 3 4.5 6.6 4.5c2.2 0 3.8 1.3 5.4 3.2 1.6-1.9 3.2-3.2 5.4-3.2 3.6 0 5.7 3.8 4.2 7.3C19.5 16.4 12 21 12 21z" fill="#ff4f8b" stroke="#fff" stroke-width="1.6"/><ellipse cx="7.8" cy="8.7" rx="2" ry="1.3" fill="#fff" opacity=".65" transform="rotate(-30 7.8 8.7)"/></svg>',
    kristall: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l6.5 7.5L12 22 5.5 9.5z" fill="#7ff3ff" stroke="#2f9fc2" stroke-width="1.3" stroke-linejoin="round"/><path d="M5.5 9.5h13M12 2l-2.6 7.5L12 22l2.6-12.5z" stroke="#fff" stroke-width=".9" fill="none" opacity=".8"/></svg>',
    zauber: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20L14.5 9.5" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/><path d="M17 1.5l1.3 3.6 3.6 1.3-3.6 1.3L17 11.3l-1.3-3.6-3.6-1.3 3.6-1.3z" fill="#fff"/><circle cx="20" cy="13" r="1.3" fill="#fff"/><circle cx="11" cy="3.5" r="1" fill="#fff"/></svg>',
    sprung: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l7.5 8.5h-4.8v6.5H9.3V11H4.5z" fill="#fff"/><rect x="5" y="19.6" width="14" height="2.4" rx="1.2" fill="#fff" opacity=".85"/></svg>',
    rolle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12.5a8 8 0 1 1-2.8-6.4" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M19.6 2.2l.2 6-5.8-1z" fill="#fff"/></svg>',
    drehen: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="23" y="6" width="18" height="34" rx="4" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/><rect x="12" y="30" width="40" height="22" rx="5" fill="#4fe0d8" stroke="#fff" stroke-width="3"/><path d="M47 12a17 17 0 0 1 7 14" stroke="#ffd75e" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M58 23.5l-4 6-4.6-5z" fill="#ffd75e"/></svg>'
  };
  const TIPPS_SPINAT = {
    ball: "Siehst du den grünen Kreis? Da platscht gleich ein Spinatklecks hin – lauf schnell raus, mein Schatz!",
    welle: "Wenn die Spinatwelle kommt, drück auf Springen – dann hüpfst du einfach drüber!",
    wirbel: "Vor dem Blätterwirbel kannst du weglaufen oder mit der Rolle zur Seite flitzen!",
    start: "Hol dir zuerst den leuchtenden Kristall und überleg in Ruhe – beim Zaubern bleibt die Zeit stehen!"
  };
  const TIPPS = {
    ball: "Siehst du den Kreis im Sand? Da landet gleich ein Sandball – lauf schnell raus, mein Schatz!",
    welle: "Wenn die Sandwelle kommt, drück auf Springen – dann hüpfst du einfach drüber!",
    wirbel: "Vor dem Wirbelsturm kannst du weglaufen oder mit der Rolle zur Seite flitzen!",
    start: "Hol dir zuerst den leuchtenden Kristall und überleg in Ruhe – beim Zaubern bleibt die Zeit stehen!"
  };

  // Kamera, die Leon und das Monster beide ganz ins Bild nimmt (Fragen, Finale)
  function zweiShot(B, az, el, o) {
    o = o || {};
    return (t, p, z) => {
      const L = B.leon.position, M = B.monster ? B.monster.position : L, cam = B.camera;
      const a = az + (o.dreh || 0) * t + (o.pendel ? Math.sin(t * 0.3) * o.pendel : 0);
      const rx = Math.cos(a), rz = -Math.sin(a);
      const sep = Math.abs((L.x - M.x) * rx + (L.z - M.z) * rz);
      const vf = cam.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * cam.aspect);
      const hw = (sep / 2 + (o.rand || 0.85)) * 1.12 / (o.breite || 1);
      const d = Math.min(Math.max(hw / Math.tan(hf), (o.hh || 1.25) / Math.tan(vf), o.min || 3), o.max || 99);
      z.set((L.x + M.x) / 2, o.y || 0.8, (L.z + M.z) / 2);
      p.set(z.x + Math.sin(a) * Math.cos(el) * d, z.y + Math.sin(el) * d, z.z + Math.cos(a) * Math.cos(el) * d);
      p.y = Math.max(p.y, B.welt.hoehe(p.x, p.z) + 0.5);
    };
  }

  // Seite (+1/-1), auf der eine seitliche Kamera nicht hinter einer Düne steht
  function freieSeite(B, M, L, off) {
    const a0 = richtung(M, L), mx = (M.x + L.x) / 2, mz = (M.z + L.z) / 2;
    const h = s => { let m = 0; for (const r of [2.5, 3.5, 4.5]) m = Math.max(m, B.welt.hoehe(mx + Math.sin(a0 + off * s) * r, mz + Math.cos(a0 + off * s) * r)); return m; };
    const hp = h(1), hm = h(-1);
    return Math.abs(hp - hm) < 0.05 ? (Math.random() < 0.5 ? 1 : -1) : hp < hm ? 1 : -1;
  }

  async function kampfAblauf(B) {
    const { THREE, opts, leon, warte, tween, schuss, sag, titel, $, ov, welt } = B;
    const S = opts.S || {};
    const RUNDEN = klemme(opts.runden || 3, 1, 5);
    const BONUS = opts.bonus == null ? 5 : opts.bonus;
    const MA = window.LC_MATHE;
    if (!MA && typeof opts.frage !== "function") throw new Error("LC_MATHE fehlt");
    // Erfahrung = Zahl der schon befreundeten Sandmonster: das erste Monster ist ganz leicht
    const ERF = Math.min(6, S.monster && Array.isArray(S.monster.freunde) ? S.monster.freunde.length : 0);
    const SPI = opts.art === "spinat", TX = SPI ? TIPPS_SPINAT : TIPPS;
    const monster = window.LC_MODELLE.monster({ verzaubert: true, art: SPI ? "spinat" : undefined }); B.monster = monster; B.scene.add(monster);
    monster.scale.setScalar(1.35); B.schattenFuer(monster, 1.3);
    monster.position.set(MON_HEIM.x, 0, MON_HEIM.z); monster.visible = false;
    leon.rotation.order = "YXZ";
    const lp = new THREE.Vector3(LEON_START.x, 0, LEON_START.z); // logische Position (ohne Sprung/Rolle)
    leon.position.copy(lp); leon.rotation.y = Math.PI;

    // ---------- Bedienoberfläche ----------
    ov.classList.add("ak");
    const ebene = document.createElement("div");
    ebene.innerHTML = `<div class="ak-hud"><div class="ak-herzen">${SVG.herz.repeat(3)}</div><div class="ak-kristall" aria-label="Zauber-Kristall">${SVG.kristall}</div></div>
      <div class="ak-vignette"></div><div class="ak-stickzone"></div><div class="ak-stick"><div class="ak-knauf"></div></div>
      <div class="ak-knoepfe"><button type="button" class="ak-k ak-zauber" disabled aria-label="Zaubern">${SVG.zauber}<small>Zaubern</small></button><button type="button" class="ak-k ak-sprung" aria-label="Springen">${SVG.sprung}<small>Springen</small></button><button type="button" class="ak-k ak-rolle" aria-label="Rolle">${SVG.rolle}<small>Rolle</small></button></div>
      <div class="ak-hinweis"></div><div class="ak-gross"></div>
      <div class="ak-drehen">${SVG.drehen}<b>Dreh dein Handy quer!</b><span>Der ${SPI ? "Spinat" : "Sand"}-Kampf spielt sich im Querformat.</span><button type="button" class="d3-knopf zweit">So spielen</button></div>`;
    while (ebene.firstChild) ov.appendChild(ebene.firstChild);
    const herzEls = [...ov.querySelectorAll(".ak-herzen svg")], kristallEl = $(".ak-kristall"), hinweisEl = $(".ak-hinweis"), grossEl = $(".ak-gross");
    const stickEl = $(".ak-stick"), knauf = $(".ak-knauf"), zone = $(".ak-stickzone");

    // ---------- Eingabe: Touch-Stick, Knöpfe, Tastatur (und LC_3D_EINGABE für Tests) ----------
    const ein = { x: 0, y: 0, sprung: false, rolle: false, zauber: false }, tasten = {};
    let stickId = null, sx0 = 0, sy0 = 0;
    const stickRuhe = () => { stickEl.style.left = ""; stickEl.style.top = ""; knauf.style.transform = ""; stickEl.classList.remove("aktiv"); };
    zone.addEventListener("pointerdown", e => {
      if (stickId !== null) return; e.preventDefault(); stickId = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (x) {}
      sx0 = e.clientX; sy0 = e.clientY; stickEl.style.left = sx0 + "px"; stickEl.style.top = sy0 + "px"; stickEl.classList.add("aktiv"); ein.x = ein.y = 0;
    });
    zone.addEventListener("pointermove", e => {
      if (e.pointerId !== stickId) return;
      let dx = e.clientX - sx0, dy = e.clientY - sy0; const l = Math.hypot(dx, dy), m = 54;
      if (l > m) { dx *= m / l; dy *= m / l; }
      knauf.style.transform = `translate(${dx}px,${dy}px)`; ein.x = dx / m; ein.y = dy / m;
    });
    const loslassen = e => { if (e.pointerId !== stickId) return; stickId = null; ein.x = ein.y = 0; stickRuhe(); };
    zone.addEventListener("pointerup", loslassen); zone.addEventListener("pointercancel", loslassen);
    function knopf(sel, k) {
      const b = $(sel);
      b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); if (b.disabled) return; ein[k] = true; b.classList.add("druck"); });
      const auf = () => b.classList.remove("druck");
      ["pointerup", "pointerleave", "pointercancel"].forEach(n => b.addEventListener(n, auf));
      b.addEventListener("click", e => e.preventDefault());
      return b;
    }
    const kZauber = knopf(".ak-zauber", "zauber"); knopf(".ak-sprung", "sprung"); knopf(".ak-rolle", "rolle");
    function taste(e, an) {
      if (!ov.classList.contains("ak-an")) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(k)) e.preventDefault();
      tasten[k] = an;
      if (an && !e.repeat) { if (k === " ") ein.sprung = true; if (k === "Shift" || k === "k") ein.rolle = true; if (k === "e" || k === "j") ein.zauber = true; }
    }
    const kd = e => taste(e, true), ku = e => taste(e, false);
    addEventListener("keydown", kd); addEventListener("keyup", ku);
    B.beimSchliessen(() => { removeEventListener("keydown", kd); removeEventListener("keyup", ku); });
    function eingabe() {
      let x = ein.x, y = ein.y;
      const t = tasten;
      if (t.ArrowLeft || t.a) x -= 1; if (t.ArrowRight || t.d) x += 1; if (t.ArrowUp || t.w) y -= 1; if (t.ArrowDown || t.s) y += 1;
      const T = window.LC_3D_EINGABE;
      if (T) { x += T.x || 0; y += T.y || 0; ["sprung", "rolle", "zauber"].forEach(k => { if (T[k]) { ein[k] = true; T[k] = false; } }); }
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      return { x, y, l: Math.min(1, l) };
    }

    // ---------- Anzeigen ----------
    let phase = "intro", herzen = 3, treffer = 0, bonusSumme = 0, richtigN = 0, hat = false, letzteGefahr = "start";
    const leiste = $(".d3-leiste i"), rundeEl = $(".d3-runde");
    const zeigeStand = () => { leiste.style.width = Math.max(0, (1 - treffer / RUNDEN) * 100) + "%"; rundeEl.textContent = `Zauber ${Math.min(treffer + 1, RUNDEN)} von ${RUNDEN}`; };
    function zeigeHerzen(autsch) {
      herzEls.forEach((h, i) => {
        h.classList.toggle("weg", i >= herzen);
        if (autsch && i === herzen) { h.classList.remove("autsch"); void h.getBoundingClientRect(); h.classList.add("autsch"); }
      });
    }
    function zeigeKristall() {
      kristallEl.classList.toggle("da", hat);
      kZauber.disabled = !(hat && phase === "kampf"); kZauber.classList.toggle("bereit", hat && phase === "kampf");
    }
    let hinweisBis = 0; const gezeigt = {};
    function hinweis(text, dauer, einmal) {
      if (einmal) { if (gezeigt[einmal]) return; gezeigt[einmal] = true; }
      hinweisEl.innerHTML = text; hinweisEl.classList.add("da"); hinweisBis = B.uhrEcht + (dauer || 2.4);
    }
    function gross(text, pink) { grossEl.textContent = text; grossEl.classList.toggle("pink", !!pink); grossEl.classList.remove("da"); void grossEl.offsetWidth; grossEl.classList.add("da"); }
    const drehEl = $(".ak-drehen"); let trotzdemHoch = false;
    drehEl.querySelector("button").addEventListener("click", () => { trotzdemHoch = true; sfx("tap"); ov.classList.remove("ak-dreh"); });
    const hochformat = () => innerHeight > innerWidth * 1.05;

    // ---------- Gemeinsame Bausteine (Texturen, Geometrien) ----------
    const tex = cv => { const t = B.W.merk(new THREE.CanvasTexture(cv)); t.encoding = THREE.sRGBEncoding; return t; };
    const merk = B.W.merk, farbe = B.W.farbe;
    const ringTex = tex(leinwand(128, 128, g => {
      const r = g.createRadialGradient(64, 64, 10, 64, 64, 62);
      if (SPI) { r.addColorStop(0, "rgba(90,230,110,.2)"); r.addColorStop(0.72, "rgba(90,230,110,.3)"); r.addColorStop(0.82, "rgba(40,200,90,.95)"); r.addColorStop(0.92, "rgba(230,255,140,.9)"); r.addColorStop(1, "rgba(200,255,120,0)"); }
      else { r.addColorStop(0, "rgba(255,120,90,.18)"); r.addColorStop(0.72, "rgba(255,120,90,.28)"); r.addColorStop(0.82, "rgba(255,90,70,.95)"); r.addColorStop(0.92, "rgba(255,230,120,.9)"); r.addColorStop(1, "rgba(255,200,90,0)"); }
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    }));
    const flachGeo = merk(new THREE.PlaneGeometry(1, 1)); flachGeo.rotateX(-Math.PI / 2);
    const wellenTex = tex(leinwand(8, 64, g => {
      const lg = g.createLinearGradient(0, 64, 0, 0);
      if (SPI) { lg.addColorStop(0, "rgba(40,190,85,1)"); lg.addColorStop(0.5, "rgba(95,225,110,1)"); lg.addColorStop(0.78, "rgba(210,255,170,1)"); }
      else { lg.addColorStop(0, "rgba(214,140,60,1)"); lg.addColorStop(0.5, "rgba(245,180,90,1)"); lg.addColorStop(0.78, "rgba(255,236,190,1)"); } lg.addColorStop(0.9, "rgba(255,255,255,.95)"); lg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = lg; g.fillRect(0, 0, 8, 64);
    }));
    const wellenGeo = merk(new THREE.CylinderGeometry(1, 1.06, 0.5, 72, 1, true)); wellenGeo.translate(0, 0.25, 0);
    const wirbelTex = tex(leinwand(64, 64, g => {
      g.clearRect(0, 0, 64, 64);
      for (let i = -64; i < 128; i += 16) { g.strokeStyle = SPI ? "rgba(120,235,120,.85)" : "rgba(255,226,170,.85)"; g.lineWidth = 6; g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 40, 0); g.stroke(); g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 2; g.beginPath(); g.moveTo(i + 6, 64); g.lineTo(i + 46, 0); g.stroke(); }
    }));
    wirbelTex.wrapS = wirbelTex.wrapT = THREE.RepeatWrapping;
    const glanzTex = tex(leinwand(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(150,245,255,.75)"); r.addColorStop(1, "rgba(120,200,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }));
    const saeuleTex = tex(leinwand(8, 64, g => { const lg = g.createLinearGradient(0, 64, 0, 0); lg.addColorStop(0, "rgba(255,255,255,.95)"); lg.addColorStop(0.4, "rgba(255,255,255,.35)"); lg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = lg; g.fillRect(0, 0, 8, 64); }));

    // ---------- Zauber-Kristall ----------
    const kristall = new THREE.Group(); kristall.visible = false; B.scene.add(kristall);
    const kStein = new THREE.Mesh(merk(new THREE.OctahedronGeometry(0.2, 0)), merk(new THREE.MeshStandardMaterial({ color: farbe("#9ff7ff"), emissive: farbe("#35d6ff"), emissiveIntensity: 1.5, roughness: 0.12, metalness: 0.15, flatShading: true })));
    kStein.scale.set(1, 1.55, 1); kStein.position.y = 0.75; kStein.castShadow = true; kristall.add(kStein);
    const kGlanz = new THREE.Sprite(merk(new THREE.SpriteMaterial({ map: glanzTex, color: 0xffffff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    kGlanz.scale.setScalar(0.8); kGlanz.position.y = 0.75; kristall.add(kGlanz);
    const kSaeule = new THREE.Mesh(merk(new THREE.CylinderGeometry(0.1, 0.16, 3.2, 16, 1, true)), merk(new THREE.MeshBasicMaterial({ map: saeuleTex, color: farbe("#7ff3ff"), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })));
    kSaeule.position.y = 1.6; kristall.add(kSaeule);
    const kBoden = new THREE.Mesh(flachGeo, merk(new THREE.MeshBasicMaterial({ map: glanzTex, color: farbe("#7ff3ff"), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })));
    kBoden.scale.setScalar(1.3); kBoden.position.y = 0.03; kristall.add(kBoden);
    let kristallDa = false, naechsterKristall = 99, kristallZahl = 0;
    function kristallSetzen() {
      const M = monster.position;
      let x = 0, z = 0;
      for (let v = 0; v < 40; v++) {
        const a = Math.random() * TAU, rr = 0.3 + Math.random() * 0.6;
        x = ARENA.x + Math.cos(a) * rr * ARENA.rx * 0.9; z = ARENA.z + Math.sin(a) * rr * ARENA.rz * 0.9;
        const dl = Math.hypot(x - lp.x, z - lp.z), dm = Math.hypot(x - M.x, z - M.z);
        if (dm > 2.1 && dl > 1.6 && (kristallZahl > 0 || dl < 3.2)) break;
      }
      kristall.position.set(x, welt.hoehe(x, z), z); kristall.visible = true; kristallDa = true; kristallZahl++;
      B.glitzerBurst(new THREE.Vector3(x, 0.8, z), 24, ["#7ff3ff", "#ffffff", "#c9a6ff"], 1.0, 0.1); sfx("geheim");
      if (kristallZahl === 1) hinweis("Hol dir den leuchtenden Kristall!", 3, "kristall");
    }
    function kristallUpdate(dt) {
      if (!kristallDa) { if (!hat && phase === "kampf") { naechsterKristall -= dt; if (naechsterKristall <= 0) kristallSetzen(); } return; }
      const T = B.uhr;
      kStein.rotation.y += dt * 2.2; kStein.position.y = 0.75 + Math.sin(T * 3) * 0.08; kGlanz.position.y = kStein.position.y;
      kGlanz.material.opacity = 0.45 + Math.sin(T * 6) * 0.15; kSaeule.material.opacity = 0.28 + Math.sin(T * 4) * 0.08;
      if (Math.random() < dt * 10) B.effekte.emit({ x: kristall.position.x + (Math.random() - 0.5) * 0.5, y: 0.3 + Math.random() * 0.8, z: kristall.position.z + (Math.random() - 0.5) * 0.5, vx: 0, vy: 0.6, vz: 0, farbe: zufall(["#7ff3ff", "#ffffff", "#c9a6ff"]), groesse: 0.06, leben: 0.7, typ: 1 });
      if (phase === "kampf" && Math.hypot(lp.x - kristall.position.x, lp.z - kristall.position.z) < 0.7) {
        kristallDa = false; kristall.visible = false; hat = true; zeigeKristall();
        sfx("muenze"); B.glitzerBurst(B.weltPos(kStein), 40, ["#7ff3ff", "#ffffff", "#ffd75e", "#c9a6ff"], 1.4, 0.12);
        hinweis("Super! Jetzt den goldenen <b>Zaubern</b>-Knopf drücken!", 3, "zaubern");
      }
    }

    // ---------- Leon steuern ----------
    const vel = new THREE.Vector3(), schubs = new THREE.Vector3(), rolleDir = new THREE.Vector3(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3(), rechts = new THREE.Vector3(), soll = new THREE.Vector3();
    const SPRUNG_D = 0.68, ROLLE_D = 0.5, TEMPO = 3.4;
    let sprungT = -1, rolleT = -1, rolleCd = 0, unverwundbar = 0, duckBis = 0;
    const sprungHoehe = () => sprungT >= 0 ? Math.sin(Math.PI * klemme(sprungT / SPRUNG_D, 0, 1)) * 0.75 : 0;
    function begrenzen(p) {
      const u = (p.x - ARENA.x) / ARENA.rx, v = (p.z - ARENA.z) / ARENA.rz, l = Math.hypot(u, v);
      if (l > 1) { p.x = ARENA.x + u / l * ARENA.rx; p.z = ARENA.z + v / l * ARENA.rz; }
    }
    function leonSteuern(dt) {
      const e = eingabe();
      B.camera.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
      rechts.set(-fwd.z, 0, fwd.x);
      soll.set(0, 0, 0).addScaledVector(rechts, e.x).addScaledVector(fwd, -e.y);
      if (ein.sprung) {
        ein.sprung = false;
        if (sprungT < 0 && rolleT < 0) { sprungT = 0; leon.spiele("springen", { neu: true, ab: 0.18 }); sfx("tap"); B.staubWolke(lp.x, lp.z, 4, 1); }
      }
      if (ein.rolle) {
        ein.rolle = false;
        if (rolleT < 0 && sprungT < 0 && rolleCd <= 0) {
          rolleT = 0; rolleCd = 0.75;
          rolleDir.copy(e.l > 0.2 ? soll : tmp.set(Math.sin(leon.rotation.y), 0, Math.cos(leon.rotation.y))).setY(0).normalize();
          leon.spiele("ducken", { neu: true, tempo: 2 }); sfx("tap"); B.fovKick(5);
        }
      }
      if (ein.zauber) { ein.zauber = false; if (hat && sprungT < 0 && rolleT < 0) { zaubern().catch(fehler); return; } }
      rolleCd -= dt; duckBis -= dt;
      if (rolleT >= 0) {
        rolleT += dt; const k = rolleT / ROLLE_D;
        vel.copy(rolleDir).multiplyScalar(6.5 * (1 - k * 0.55));
        if (k > 0.2 && k < 0.9 && Math.random() < 0.6) B.staubWolke(lp.x, lp.z, 1, 1.2);
        if (k >= 1) { rolleT = -1; leon.spiele("stehen", { neu: true }); }
      } else vel.lerp(tmp.copy(soll).multiplyScalar(TEMPO), Math.min(1, dt * 10));
      lp.x += (vel.x + schubs.x) * dt; lp.z += (vel.z + schubs.z) * dt;
      schubs.multiplyScalar(Math.exp(-dt * 6));
      begrenzen(lp);
      tmp.subVectors(lp, monster.position); tmp.y = 0; const dm = tmp.length();
      if (dm < 1.3 && dm > 1e-3) lp.addScaledVector(tmp, (1.3 - dm) / dm);
      if (sprungT >= 0) { sprungT += dt; if (sprungT >= SPRUNG_D) { sprungT = -1; B.staubWolke(lp.x, lp.z, 5, 1.2); } }
      // Blickrichtung und Bewegung
      const sp = Math.hypot(vel.x, vel.z);
      const zielRy = rolleT >= 0 ? Math.atan2(rolleDir.x, rolleDir.z) : sp > 0.4 ? Math.atan2(vel.x, vel.z) : richtung(lp, monster.position);
      leon.rotation.y = winkelNach(leon.rotation.y, zielRy, dt * (sp > 0.4 ? 12 : 5));
      if (sprungT < 0 && rolleT < 0 && duckBis <= 0) {
        const name = sp > 2.3 ? "rennen" : sp > 0.35 ? "laufen" : "stehen";
        leon.spiele(name);
        if (leon.anim) leon.anim.tempo = name === "stehen" ? 1 : klemme(sp / (name === "rennen" ? 3.4 : 1.7), 0.6, 1.3);
        if (sp > 0.35) B.laufStaub(dt, sp > 2.3 ? 1.3 : 0.7);
      }
      if (unverwundbar > 0) { unverwundbar -= dt; leon.visible = unverwundbar <= 0 || Math.floor(unverwundbar * 12) % 2 === 0; } else leon.visible = true;
    }
    // Darstellung: logische Position + Rolle (Überschlag um die Körpermitte)
    function leonDarstellen() {
      leon.position.set(lp.x, welt.hoehe(lp.x, lp.z), lp.z);
      if (rolleT >= 0) {
        const k = klemme(rolleT / ROLLE_D, 0, 1), th = glatt(k) * TAU, h = 0.42, ry = leon.rotation.y, s = Math.sin(th);
        leon.rotation.x = th;
        leon.position.y += h * (1 - Math.cos(th)) + Math.sin(k * Math.PI) * 0.25;
        leon.position.x -= h * s * Math.sin(ry); leon.position.z -= h * s * Math.cos(ry);
      } else leon.rotation.x = 0;
    }
    function sterne() {
      const k = B.weltPos(leon.kopfPunkt);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * TAU;
        B.effekte.emit({ x: k.x + Math.cos(a) * 0.25, y: k.y + 0.25, z: k.z + Math.sin(a) * 0.25, vx: -Math.sin(a) * 1.2, vy: 0.5, vz: Math.cos(a) * 1.2, farbe: zufall(["#ffe066", "#ffffff", "#ffd75e"]), groesse: 0.09, leben: 0.7, bremse: 0.6, typ: 1 });
      }
    }
    function getroffen(von, art) {
      if (phase !== "kampf" || unverwundbar > 0 || rolleT >= 0) return false;
      herzen--; letzteGefahr = art; zeigeHerzen(true); unverwundbar = 1.6;
      tmp.subVectors(lp, von); tmp.y = 0; if (tmp.lengthSq() < 1e-4) tmp.set(0, 0, 1); tmp.normalize(); schubs.copy(tmp).multiplyScalar(6);
      B.wackeln = 0.16; B.fovKick(-4); sfx("fehler"); leon.gesicht("ups"); leon.spiele("ducken", { neu: true }); duckBis = 0.4; sprungT = -1;
      sterne(); B.staubWolke(lp.x, lp.z, 8, 1.6);
      if (Math.random() < 0.6) { monster.spiele("kichern", { neu: true }); sag(monster, zufall(["Hihi! Erwischt!", "Kicher!", SPI ? "Hihi! Grün steht dir!" : "Hihi! Sandig, was?"]), 1.3); monRuhe = 1.2; }
      setTimeout(() => { if (!B.zu && phase === "kampf") leon.gesicht("froh"); }, 900);
      if (herzen <= 0) verloren().catch(fehler);
      return true;
    }

    // ---------- Monster: bewegt sich hin und her und greift an ----------
    let monT = 0, angriffT = 2.4, monRuhe = 0, letzterAngriff = "";
    const sf = () => 1 + ERF * 0.09 + treffer * 0.07;
    const pauseZeit = () => Math.max(1.8, (ERF === 0 ? 3.7 : 3.1) - ERF * 0.2 - treffer * 0.35) * (0.85 + Math.random() * 0.3);
    function monsterKI(dt) {
      monT += dt;
      const w = 1.2 + ERF * 0.1, vx = monster.position.x;
      monster.position.x = MON_HEIM.x + Math.sin(monT * 0.45) * w; monster.position.z = MON_HEIM.z + Math.sin(monT * 0.31 + 1) * 0.35;
      if (Math.abs(monster.position.x - vx) > dt * 0.3 && Math.random() < dt * 6) B.staubWolke(monster.position.x, monster.position.z + 0.3, 1, 0.8);
      monster.rotation.y = winkelNach(monster.rotation.y, richtung(monster.position, lp), dt * 4);
      if (monRuhe > 0) { monRuhe -= dt; if (monRuhe <= 0) { monster.spiele("sitzen"); monster.gesicht("frech"); } }
      angriffT -= dt;
      if (angriffT <= 0) { angriffT = pauseZeit(); angriff(); }
    }
    function angriff() {
      const pool = ["ball", "ball"];
      if (ERF >= 1 || treffer >= 1) pool.push("welle");
      if (ERF >= 2 || treffer >= 2) pool.push("wirbel");
      let a = zufall(pool); if (a === letzterAngriff && pool.length > 2) a = zufall(pool.filter(x => x !== a)); letzterAngriff = a;
      if (a === "ball") {
        monster.spiele("werfen", { neu: true }); monster.gesicht("kichern"); monRuhe = 1.1;
        const n = ERF >= 4 || (ERF >= 2 && treffer >= 2) ? 2 : 1;
        for (let i = 0; i < n; i++) gefahren.push({ art: "ballStart", t: -0.42 - i * 0.45 });
      } else if (a === "welle") {
        monster.spiele("huepfen", { neu: true }); monRuhe = 1.0;
        gefahren.push({ art: "welleStart", t: -0.55 });
      } else {
        monster.spiele("kichern", { neu: true }); monRuhe = 1.2;
        gefahren.push({ art: "wirbelStart", t: -0.6 });
        sag(monster, "Wirbelwind!", 1.2);
      }
    }

    // ---------- Gefahren: Sandbälle, Sandwellen, Wirbelstürme ----------
    const gefahren = [];
    // Spinatklecks: weicher grüner Klumpen mit zwei Blättchen, hinterlässt einen lustigen Platsch-Fleck
    const spinatMat = SPI ? merk(new THREE.MeshStandardMaterial({ color: farbe("#3fd062"), roughness: 0.45, emissive: farbe("#2fbf55"), emissiveIntensity: 0.25 })) : null;
    const spinatBlattMat = SPI ? merk(new THREE.MeshStandardMaterial({ color: farbe("#9af27c"), roughness: 0.5, side: THREE.DoubleSide })) : null;
    const spinatGeo = SPI ? merk(new THREE.IcosahedronGeometry(0.15, 2)) : null, blattGeo = SPI ? merk(new THREE.SphereGeometry(1, 10, 6)) : null;
    if (SPI) { const p = spinatGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.16 * Math.sin(x * 40) * Math.sin(y * 33 + z * 21); p.setXYZ(i, x * k, y * k, z * k); } spinatGeo.computeVertexNormals(); }
    const klecksTex = SPI ? tex(leinwand(128, 128, g => {
      g.fillStyle = "rgba(70,215,100,.9)"; g.beginPath();
      for (let k = 0; k <= 24; k++) { const a = k / 24 * TAU, rr = 34 + (k % 2 ? 10 : 0) + Math.sin(k * 2.3) * 6; g.lineTo(64 + Math.cos(a) * rr, 64 + Math.sin(a) * rr); } g.fill();
      [[18, 30, 8], [108, 40, 7], [100, 104, 9], [24, 98, 6], [64, 12, 6]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
      g.fillStyle = "rgba(220,255,180,.8)"; g.beginPath(); g.ellipse(52, 52, 14, 8, -0.5, 0, TAU); g.fill();
    })) : null;
    const ballMesh = () => {
      if (!SPI) { const m = new THREE.Mesh(B.ball.geometry, B.ball.material); m.castShadow = true; B.scene.add(m); return m; }
      const g = new THREE.Group(), k = new THREE.Mesh(spinatGeo, spinatMat); k.castShadow = true; g.add(k);
      [-1, 1].forEach(s => { const b = new THREE.Mesh(blattGeo, spinatBlattMat); b.scale.set(0.05, 0.11, 0.015); b.position.set(s * 0.06, 0.17, 0); b.rotation.z = -s * 0.6; g.add(b); });
      B.scene.add(g); return g;
    };
    function klecksMesh(x, y, z) {
      const m = new THREE.Mesh(flachGeo, merk(new THREE.MeshBasicMaterial({ map: klecksTex, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 })));
      m.position.set(x, y + 0.04, z); m.rotation.y = Math.random() * TAU; m.scale.setScalar(1.4); m.renderOrder = 2; B.scene.add(m); return m;
    }
    function ringMesh() { const m = new THREE.Mesh(flachGeo, merk(new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }))); m.renderOrder = 2; B.scene.add(m); return m; }
    function wellenMesh() { const m = new THREE.Mesh(wellenGeo, merk(new THREE.MeshStandardMaterial({ map: wellenTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 1, emissive: farbe(SPI ? "#4fd365" : "#ffb347"), emissiveIntensity: 0.45 }))); B.scene.add(m); return m; }
    function wirbelMesh() {
      const g = new THREE.Group();
      [[0.16, 0.34, 0.55, 0.28], [0.34, 0.58, 0.6, 0.82], [0.58, 0.86, 0.62, 1.4]].forEach(([r0, r1, h, y], i) => {
        const tx = wirbelTex.clone(); tx.needsUpdate = true; merk(tx); tx.repeat.set(2 + i, 1);
        const m = new THREE.Mesh(merk(new THREE.CylinderGeometry(r1, r0, h, 28, 1, true)), merk(new THREE.MeshStandardMaterial({ map: tx, color: farbe(SPI ? "#9cf08a" : "#ffcf86"), transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide, roughness: 1, emissive: farbe(SPI ? "#6fe07a" : "#ffcf7a"), emissiveIntensity: 0.3 })));
        m.position.y = y; m.userData.tx = tx; m.userData.v = 7 - i * 1.5; g.add(m);
      });
      g.scale.setScalar(0.01); B.scene.add(g); return g;
    }
    function weg(o) { if (!o) return; o.parent && o.parent.remove(o); }
    function gefahrenWeg() {
      gefahren.forEach(gf => { weg(gf.ball); weg(gf.ring); weg(gf.mesh); if (gf.mesh || gf.ring) B.staubWolke((gf.ziel || gf.pos || lp).x, (gf.ziel || gf.pos || lp).z, 4, 1); });
      gefahren.length = 0;
    }
    function gefahrenUpdate(dt) {
      for (let i = gefahren.length - 1; i >= 0; i--) {
        const gf = gefahren[i]; gf.t += dt;
        if (gf.art === "ballStart" && gf.t >= 0) {
          const start = B.weltPos(monster.handR), flug = 1.35 / sf();
          const ziel = new THREE.Vector3(lp.x + vel.x * flug * 0.45, 0, lp.z + vel.z * flug * 0.45); begrenzen(ziel); ziel.y = welt.hoehe(ziel.x, ziel.z);
          const mitte = start.clone().add(ziel).multiplyScalar(0.5); mitte.y = 3.3;
          Object.assign(gf, { art: "ball", t: 0, flug, ziel, kurve: new THREE.QuadraticBezierCurve3(start, mitte, ziel), ball: ballMesh(), ring: ringMesh() });
          gf.ring.position.set(ziel.x, ziel.y + 0.035, ziel.z);
          hinweis(SPI ? "Achtung, Spinatklecks! Lauf aus dem grünen Kreis!" : "Achtung, Sandball! Lauf aus dem roten Kreis!", 2.4, "ball");
        }
        if (gf.art === "ball") {
          const k = Math.min(1, gf.t / gf.flug);
          gf.kurve.getPoint(k, gf.ball.position); gf.ball.rotation.x += dt * 9; gf.ball.rotation.z += dt * 6;
          gf.ring.scale.setScalar(1.6 * (0.55 + 0.45 * k) * (1 + Math.sin(gf.t * 18) * 0.04)); gf.ring.material.opacity = 0.55 + 0.45 * k;
          if (Math.random() < 0.5) B.staub.emit({ x: gf.ball.position.x, y: gf.ball.position.y, z: gf.ball.position.z, vx: 0, vy: -0.3, vz: 0, farbe: SPI ? "#8ff07a" : "#ffd889", groesse: 0.07, leben: 0.4, typ: 0 });
          if (k >= 1) {
            for (let j = 0; j < 3; j++) B.staubWolke(gf.ziel.x, gf.ziel.z, 6, 2);
            if (SPI) {
              for (let j = 0; j < 16; j++) { const a = Math.random() * TAU, v = 1 + Math.random() * 2; B.staub.emit({ x: gf.ziel.x, y: gf.ziel.y + 0.1, z: gf.ziel.z, vx: Math.cos(a) * v, vy: 1.5 + Math.random() * 2, vz: Math.sin(a) * v, farbe: zufall(["#4fd365", "#8ff07a", "#d4ffb8"]), groesse: 0.08, leben: 0.6, schwerkraft: 7, typ: 0 }); }
              gefahren.push({ art: "klecks", t: 0, mesh: klecksMesh(gf.ziel.x, gf.ziel.y, gf.ziel.z) });
            }
            B.wackeln = Math.max(B.wackeln, 0.035);
            if (Math.hypot(lp.x - gf.ziel.x, lp.z - gf.ziel.z) < 0.8 && sprungHoehe() < 0.5) getroffen(gf.ziel, "ball");
            weg(gf.ball); weg(gf.ring); gefahren.splice(i, 1);
          }
        }
        if (gf.art === "klecks") { gf.mesh.material.opacity = 1 - glatt((gf.t - 1.2) / 1.3); if (gf.t > 2.5) { weg(gf.mesh); gefahren.splice(i, 1); } continue; }
        if (gf.art === "welleStart" && gf.t >= 0) {
          Object.assign(gf, { art: "welle", t: 0, pos: monster.position.clone().setY(0), tempo: 2.3 * sf(), mesh: wellenMesh(), traf: false });
          gf.mesh.position.copy(gf.pos); B.wackeln = Math.max(B.wackeln, 0.07); sfx("bauen_start");
          hinweis((SPI ? "Spinatwelle!" : "Sandwelle!") + " Drück auf <b>Springen</b>!", 2.4, "welle");
        }
        if (gf.art === "welle") {
          const r = 0.8 + gf.tempo * gf.t;
          gf.mesh.scale.set(r, 1 + Math.sin(gf.t * 10) * 0.08, r); gf.mesh.material.opacity = 1 - glatt((r - 5.5) / 2);
          for (let j = 0; j < 3; j++) { const a = Math.random() * TAU; B.staub.emit({ x: gf.pos.x + Math.cos(a) * r, y: 0.25, z: gf.pos.z + Math.sin(a) * r, vx: Math.cos(a) * 1.2, vy: 1.2, vz: Math.sin(a) * 1.2, farbe: zufall(SPI ? ["#b8f59a", "#7be08a", "#e6ffd0"] : ["#ffe2a0", "#ffd27a", "#fff0cc"]), groesse: 0.07, wachsen: 0.8, leben: 0.4, schwerkraft: 3, typ: 0 }); }
          const d = Math.hypot(lp.x - gf.pos.x, lp.z - gf.pos.z);
          if (!gf.traf && Math.abs(d - r) < 0.3 && sprungHoehe() < 0.3) { if (getroffen(gf.pos, "welle")) gf.traf = true; }
          if (r > 7.5) { weg(gf.mesh); gefahren.splice(i, 1); }
        }
        if (gf.art === "wirbelStart" && gf.t >= 0) {
          const M = monster.position, d = tmp.subVectors(lp, M).setY(0).normalize();
          Object.assign(gf, { art: "wirbel", t: 0, pos: new THREE.Vector3(M.x + d.x * 1.3, 0, M.z + d.z * 1.3), leben: 5.5, tempo: 1.0 * sf(), mesh: wirbelMesh() });
          sfx("bauen_start");
          hinweis((SPI ? "Blätterwirbel!" : "Wirbelsturm!") + " Lauf weg oder mach eine <b>Rolle</b>!", 2.6, "wirbel");
        }
        if (gf.art === "wirbel") {
          const zielR = tmp.subVectors(lp, gf.pos).setY(0); const dl = zielR.length();
          if (dl > 0.01) gf.pos.addScaledVector(zielR.normalize(), gf.tempo * dt);
          gf.pos.x += Math.sin(gf.t * 2.3) * dt * 0.6; begrenzen(gf.pos);
          const auf = glatt(gf.t / 0.5), aus = 1 - glatt((gf.t - gf.leben + 0.6) / 0.6);
          gf.mesh.scale.setScalar(Math.max(0.01, auf * aus)); gf.mesh.position.set(gf.pos.x, welt.hoehe(gf.pos.x, gf.pos.z), gf.pos.z);
          gf.mesh.children.forEach(m => { m.rotation.y += dt * m.userData.v; m.userData.tx.offset.x -= dt * 0.8; });
          for (let j = 0; j < 2; j++) { const a = Math.random() * TAU, h = Math.random() * 1.6; B.staub.emit({ x: gf.pos.x + Math.cos(a) * (0.2 + h * 0.4), y: h, z: gf.pos.z + Math.sin(a) * (0.2 + h * 0.4), vx: -Math.sin(a) * 2, vy: 0.8, vz: Math.cos(a) * 2, farbe: zufall(["#ffe2a0", "#ffd27a", "#fff0cc"]), groesse: 0.06, leben: 0.5, typ: 0 }); }
          if (auf * aus > 0.6 && dl < 0.7) getroffen(gf.pos, "wirbel");
          if (gf.t > gf.leben) { weg(gf.mesh); gefahren.splice(i, 1); }
        }
      }
    }

    // ---------- Kamera: schräg hinter Leon, Blick zum Monster ----------
    const fPos = new THREE.Vector3(), fZiel = new THREE.Vector3(); let fYaw = null, fInit = false;
    function folge(t, p, z, dt) {
      dt = dt || 0.016;
      const M = monster.position; const dx = lp.x - M.x, dz = lp.z - M.z, l = Math.hypot(dx, dz) || 1;
      const quer = B.camera.aspect > 1;
      const sollYaw = Math.atan2(dx / l, dz / l) + 0.3;
      fYaw = fYaw === null ? sollYaw : winkelNach(fYaw, sollYaw, dt * 2.2);
      const D = quer ? 4.5 : 6.4, H = quer ? 2.2 : 2.9;
      const sx = lp.x + Math.sin(fYaw) * D, sz = lp.z + Math.cos(fYaw) * D, sy = Math.max(H, welt.hoehe(sx, sz) + 1.1);
      const tx = mix(lp.x, M.x, 0.42), tz = mix(lp.z, M.z, 0.42);
      if (!fInit) { fPos.set(sx, sy, sz); fZiel.set(tx, 0.9, tz); fInit = true; }
      const k = Math.min(1, dt * 5);
      fPos.x += (sx - fPos.x) * k; fPos.y += (sy - fPos.y) * k; fPos.z += (sz - fPos.z) * k;
      fZiel.x += (tx - fZiel.x) * k; fZiel.z += (tz - fZiel.z) * k; fZiel.y = 0.9 + sprungHoehe() * 0.25;
      const sp = Math.hypot(vel.x, vel.z) / TEMPO;
      p.copy(fPos); p.y += Math.sin(B.uhr * 9) * 0.025 * sp; z.copy(fZiel);
    }

    // ---------- Zaubern: Welt friert ein, Rechenaufgabe ----------
    async function zaubern() {
      phase = "frage"; hat = false; zeigeKristall(); vel.set(0, 0, 0); ein.x = ein.y = 0;
      leon.rotation.x = 0; leon.rotation.y = richtung(lp, monster.position); leon.visible = true;
      leon.spiele("zaubern", { neu: true }); leon.gesicht("konzentriert");
      ov.classList.add("ak-frage"); sfx("geheim");
      B.handGlanz.material.opacity = 0.8; B.handGlanz.scale.setScalar(0.5);
      B.tweenEcht(0.35, k => { B.zeitFaktor = mix(1, 0.04, k); });
      const quer = innerWidth > innerHeight;
      hinweisEl.classList.remove("da"); hinweisBis = 0;
      schuss(zweiShot(B, richtung(monster.position, lp) + 1.2, 0.14, { rand: 0.55, pendel: 0.05, breite: quer ? 0.42 : 1, hh: quer ? 1.25 : 2.2 }), 0.6);
      if (quer) B.versatzX = 0.29; else B.versatz = 0.26;
      gross("Zeitlupe!");
      await B.warteEcht(0.45);
      const r = await frageKarte(B, { S, MA, BONUS, nr: treffer + 1, von: RUNDEN });
      B.versatzX = 0; B.versatz = 0; ov.classList.remove("ak-frage");
      gefahrenWeg();
      B.zeitFaktor = 1; B.handGlanz.material.opacity = 0;
      if (r.richtig) {
        richtigN++; bonusSumme += r.bonus || 0; treffer++;
        phase = "zauber";
        await trefferSequenz(treffer >= RUNDEN, treffer / RUNDEN);
        zeigeStand();
        if (treffer >= RUNDEN) { await sieg(); return; }
        if (treffer === 1 && ERF === 0) hinweis("Toll! Das Monster wird jetzt etwas wilder …", 2.6);
      } else {
        phase = "pfff";
        await verpuffen();
      }
      phase = "kampf"; leon.gesicht("froh"); leon.spiele("stehen", { neu: true });
      naechsterKristall = 1.2; angriffT = Math.max(angriffT, 1.8); unverwundbar = Math.max(unverwundbar, 0.6);
      schuss(folge, 0.8); zeigeKristall();
    }
    // Richtige Antwort: großer Zauberstrahl, Kamera-Schwenk, Treffer in Zeitlupe
    async function trefferSequenz(letzter, anteil) {
      const MP = monster.position.clone(), LP = lp.clone();
      leon.rotation.y = richtung(LP, MP);
      const seite = freieSeite(B, MP, LP, 1.5);
      schuss(zweiShot(B, richtung(MP, LP) + 1.5 * seite, 0.12, { rand: 0.8, min: 4.2, dreh: (letzter ? -0.16 : -0.1) * seite }), 0.4);
      leon.spiele("zaubern", { neu: true }); leon.gesicht("konzentriert");
      await tween(0.3, k => { B.handGlanz.material.opacity = k; B.handGlanz.scale.setScalar(0.3 + k * 0.5); });
      sfx("bauen_fertig");
      const von = B.weltPos(leon.handR), nach = B.weltPos(monster.koerper); nach.y += 0.05;
      B.zeitFaktor = 0.6;
      await B.zauberStrahl(von, nach, 0.35);
      B.zeitFaktor = letzter ? 0.22 : 0.32; B.fovKick(-7);
      sfx("konfetti"); B.wackeln = letzter ? 0.16 : 0.1;
      monster.spiele("getroffen", { neu: true }); monRuhe = 1.4;
      monster.glitzerExplosion(letzter ? 40 : 55, ["#b48cff", "#4fe0d8", "#ff9ee6", "#ffffff"], 1.4);
      B.glitzerBurst(nach, 60, ["#ffd75e", "#ffffff", "#ffe58a", "#7ff3ff"], 1.8, 0.15);
      B.blitz(nach, letzter ? 120 : 80, 0.9); B.funken(nach, letzter ? 70 : 45); monster.sandSpritzer(letzter ? 34 : 22, 1.5);
      monster.zauber(Math.max(0.15, 1 - anteil));
      schuss((t, p, z) => { const a = richtung(MP, LP) + (1.75 - t * 0.35) * seite, vf = B.camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * B.camera.aspect), dd = Math.max(3.0, 1.05 / Math.tan(hf)); z.set(MP.x, 0.8, MP.z); p.set(MP.x + Math.sin(a) * dd, 1.15, MP.z + Math.cos(a) * dd); }, 0.3);
      B.strahlAus(0.3);
      B.tween(0.35, k => { B.handGlanz.material.opacity = 1 - k; });
      gross(letzter ? "Volltreffer!" : zufall(["Treffer!", "Zack!", "Super!"]));
      if (!letzter) sag(monster, zufall(["Huch! Das kitzelt!", "Hey! Mein Glitzer!", "Uiii! Schon weniger verzaubert …", "Oh! Du bist ja schlau!"]), 1.8);
      await B.warteEcht(letzter ? 1.5 : 1.2);
      B.zeitFaktor = 1;
      leon.spiele(letzter ? "stehen" : "jubeln", { neu: true }); leon.gesicht("lachen");
      if (!letzter) await warte(0.7);
    }
    // Falsche Antwort: der Zauber verpufft lustig, kein Schaden
    async function verpuffen() {
      const h = B.weltPos(leon.handR);
      sfx("falsch"); gross("Pfff!", true);
      schuss(zweiShot(B, richtung(monster.position, lp) + 1.45 * freieSeite(B, monster.position, lp, 1.45), 0.14, { rand: 0.8, min: 4, dreh: -0.1 }), 0.5);
      for (let i = 0; i < 28; i++) B.staub.emit({ x: h.x, y: h.y, z: h.z, vx: (Math.random() - 0.5) * 1.6, vy: 0.5 + Math.random() * 1.2, vz: (Math.random() - 0.5) * 1.6, farbe: zufall(["#e6def2", "#f6cde4", "#ffffff", "#d4cbe2"]), groesse: 0.1 + Math.random() * 0.1, wachsen: 1.6, leben: 0.9 + Math.random() * 0.5, bremse: 0.6, schwerkraft: 0, typ: 0 });
      B.glitzerBurst(h, 8, ["#ffffff", "#ff9ee6"], 0.5, 0.08);
      leon.spiele("ducken", { neu: true }); leon.gesicht("ups");
      monster.spiele("kichern", { neu: true }); monRuhe = 1.2;
      sag(leon, "Pfff! Der nächste Zauber klappt!", 1.8);
      await warte(1.0);
      sag(monster, zufall(["Hihi! Der Zauber ist verpufft!", "Kicher! Hol dir den nächsten Kristall!"]), 1.8);
      await warte(0.5);
    }
    // Alle Herzen weg: freundliches „Nochmal!“ mit Tipp von Mama Yagmur
    let verlorenLaeuft = false;
    async function verloren() {
      if (verlorenLaeuft) return; verlorenLaeuft = true;
      phase = "aus"; gefahrenWeg(); zeigeKristall(); ov.classList.remove("ak-an"); stickRuhe(); ein.x = ein.y = 0;
      leon.visible = true; leon.rotation.x = 0;
      B.zeitFaktor = 0.45; leon.spiele("ducken", { neu: true }); leon.gesicht("ups");
      monster.spiele("kichern", { neu: true }); monRuhe = 0; sag(monster, "Hihi! Erwischt! Aber nicht traurig sein!", 2.4);
      const quer = innerWidth > innerHeight;
      // Kamera bleibt hinter Leon (dort steht nie eine Düne im Weg), das Bild rückt zur Seite für die Karte
      if (quer) B.versatzX = 0.22; else B.versatz = 0.14;
      await B.warteEcht(1.3); B.zeitFaktor = 1;
      leon.spiele("stehen", { neu: true }); leon.gesicht("froh"); monster.spiele("sitzen"); monster.gesicht("frech");
      const FIG = window.LC_FIGUREN || {};
      const ende = $(".d3-ende");
      ende.innerHTML = `<div class="name">Nochmal!</div><div class="ak-mama">${FIG.yagmur ? FIG.yagmur.svg : ""}<p><b>Mama Yagmur:</b> „${esc(TX[letzteGefahr] || TX.start)}“</p></div>` +
        `<div class="ak-zwei"><button class="d3-knopf" type="button" data-w="nochmal">Nochmal!</button><button class="d3-knopf zweit" type="button" data-w="spaeter">Später</button></div>`;
      ende.classList.add("da"); sfx("oeffnen");
      const w = await new Promise(ok => ende.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { sfx("tap"); ok(b.dataset.w); }, { once: true })));
      ende.classList.remove("da"); B.versatzX = 0; B.versatz = 0;
      if (w === "spaeter") { B.schliessen({ geschafft: false, bonus: 0, richtig: richtigN, falsch: B.fehlversuche || 0 }); return; }
      // ohne Strafe weiter: Herzen voll, Fortschritt bleibt
      herzen = 3; zeigeHerzen(); lp.set(LEON_START.x, 0, LEON_START.z); vel.set(0, 0, 0); schubs.set(0, 0, 0); sprungT = rolleT = -1;
      leon.rotation.y = Math.PI; angriffT = 3; verlorenLaeuft = false;
      fInit = false; fYaw = null; schuss(folge, 0.8);
      await countdown();
      unverwundbar = 1.5;
    }
    async function countdown() {
      ov.classList.add("ak-an"); zeigeKristall();
      for (const z of ["3", "2", "1"]) { gross(z); sfx("tap"); await B.warteEcht(0.7); }
      gross("Los!"); sfx("konfetti");
      phase = "kampf"; zeigeKristall();
      if (!hat && !kristallDa) naechsterKristall = kristallZahl ? 0.5 : 2.6;
    }
    async function sieg() {
      phase = "finale"; ov.classList.remove("ak-an"); gefahrenWeg(); kristall.visible = false; kristallDa = false; stickRuhe();
      leon.visible = true; leon.rotation.x = 0;
      await finale(B, { bonusSumme, LP: lp.clone(), MP: monster.position.clone() });
      await B.knopfWarten;
      B.schliessen({ geschafft: true, bonus: bonusSumme, richtig: richtigN, falsch: B.fehlversuche || 0 });
    }
    function fehler(e) {
      try { console.info("LeonCity: Sand-Kampf beendet (" + (e && e.message) + ")"); } catch (x) {}
      if (!B.zu) B.schliessen({ fallback: true });
    }

    // ---------- Jedes Bild ----------
    B.aktualisierer.push(dt => {
      try {
        if (hinweisBis && B.uhrEcht > hinweisBis) { hinweisEl.classList.remove("da"); hinweisBis = 0; }
        const pause = phase === "kampf" && hochformat() && !trotzdemHoch;
        ov.classList.toggle("ak-dreh", pause);
        if (phase === "kampf" && !pause) { leonSteuern(dt); monsterKI(dt); }
        if (phase !== "intro" && !pause) gefahrenUpdate(dt);
        kristallUpdate(dt);
        if (phase !== "finale" && phase !== "intro") leonDarstellen();
        ov.dataset.ak = JSON.stringify({ p: phase, h: herzen, t: treffer, hat, k: kristallDa ? [+kristall.position.x.toFixed(2), +kristall.position.z.toFixed(2)] : null,
          l: [+lp.x.toFixed(2), +lp.z.toFixed(2)], m: [+monster.position.x.toFixed(2), +monster.position.z.toFixed(2)], s: +sprungHoehe().toFixed(2), c: [+fwd.x.toFixed(3), +fwd.z.toFixed(3)],
          g: gefahren.map(g => { const q = g.ziel || g.pos; return [g.art, q ? +q.x.toFixed(2) : 0, q ? +q.z.toFixed(2) : 0, g.art === "welle" ? +(0.8 + g.tempo * g.t).toFixed(2) : g.art === "ball" ? +(g.t / g.flug).toFixed(2) : 0]; }) });
      } catch (e) { fehler(e); }
    });

    // ---------- Intro (antippen = überspringen) ----------
    B.setzeUeberspringbar(true, () => { monster.visible = true; monster.spiele("sitzen", { neu: true }); leon.spiele("stehen"); });
    const flug = new THREE.CatmullRomCurve3([new THREE.Vector3(34, 30, 30), new THREE.Vector3(16, 12, 15), new THREE.Vector3(5, 4.2, 9), new THREE.Vector3(1.6, 2.4, 6.3)]);
    const flugZiel = new THREE.CatmullRomCurve3([new THREE.Vector3(-6, 2, -30), new THREE.Vector3(-2, 1.4, -12), new THREE.Vector3(0, 1.0, -3), new THREE.Vector3(0.1, 0.9, -0.6)]);
    schuss((t, p, z) => { const k = glatt(t / 3.0); flug.getPoint(k, p); flugZiel.getPoint(k, z); });
    leon.spiele("stehen"); leon.gesicht("froh");
    await warte(2.6);
    B.wackeln = 0.06; leon.gesicht("staunen");
    for (let i = 0; i < 5; i++) B.staubWolke(MON_HEIM.x, MON_HEIM.z, 3, 1.4);
    await warte(0.5);
    monster.visible = true; monster.spiele("auftauchen", { neu: true }); sfx("oeffnen");
    schuss((t, p, z) => { const vf = B.camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * B.camera.aspect), d = Math.max(2.8, 1.1 / Math.tan(hf)); z.set(MON_HEIM.x, 0.85, MON_HEIM.z); p.set(MON_HEIM.x + 0.3 + Math.sin(t * 0.5) * 0.4, 1.15, MON_HEIM.z + d); }, 0.8);
    await warte(1.4);
    monster.spiele("kichern", { neu: true });
    sag(monster, "Hihi! Fang mich doch – wenn du kannst!", 2.4);
    await warte(2.2);
    monster.spiele("sitzen", { neu: true }); monster.gesicht("frech");
    schuss(folge, 1.0);
    sag(leon, "Mit Köpfchen zaubere ich dich frei!", 2.0); leon.gesicht("froh");
    await warte(1.4);
    B.setzeUeberspringbar(false);
    monster.visible = true; leon.rotation.y = Math.PI;
    if (B.camera.aspect < 1) hinweis("Tipp: Dreh dein Handy quer!", 2.5);
    titel((SPI ? "Spinat-Kampf!" : "Sand-Kampf!") + "<small>Kristall holen · Frage lösen · zaubern</small>", 1.8); sfx("konfetti");
    ov.classList.add("balken"); zeigeStand(); zeigeHerzen();
    await B.warteEcht(2.1);
    await countdown();
    hinweis("Links: laufen · Rechts: springen, rollen, zaubern", 2.6);
    await new Promise(() => {}); // das Ende kommt über sieg()/verloren() → B.schliessen
  }

  // Eine Rechenaufgabe als Karte (oder über opts.frage). Ein Versuch: richtig = Zauber, falsch = verpufft.
  // Läuft in Echtzeit (die Spielwelt steht derweil fast still). Löst mit { richtig, erster, bonus } auf.
  function frageKarte(B, o) {
    const { opts, $ } = B;
    if (typeof opts.frage === "function") {
      return Promise.resolve(opts.frage(o.nr)).then(r => {
        if (r && r.richtig) return { richtig: true, erster: true, bonus: 0 };
        B.fehlversuche = (B.fehlversuche || 0) + 1; return { richtig: false };
      });
    }
    const S = o.S, MA = o.MA;
    const FIG = window.LC_FIGUREN || {};
    const jokerRest = wer => { if (!S.joker || S.joker.tag !== heute()) S.joker = { tag: heute(), rest: { yagmur: 3, hueseyin: 3 } }; return S.joker.rest[wer] || 0; };
    const a = MA.neu(S, opts.kontext || {});
    const karte = $(".d3-karte");
    karte.innerHTML = `<div class="d3-kopf"><span>✨ Zauber-Rätsel ${o.nr} von ${o.von}</span></div>
      <div class="d3-frage">${(a.fach && MA.faecher && MA.faecher[a.fach]) ? `<span class="m-fach">${MA.faecher[a.fach].icon} ${MA.faecher[a.fach].name}</span>` : ""}${a.frage}</div>
      <div class="d3-opts">${a.anzeige.map((x, i) => `<button type="button" data-i="${i}">${x}</button>`).join("")}</div>
      <p class="d3-info">Die Zeit steht still – überleg in Ruhe!${o.BONUS ? ` Richtig = Zauber + <b>${fmt(o.BONUS)} Bonus-Münzen</b>` : ""}</p>
      <div class="d3-joker"><button type="button" data-joker="yagmur">${FIG.yagmur ? FIG.yagmur.svg : ""}<span>Mama fragen<small>2 falsche weg · ${jokerRest("yagmur")}×</small></span></button><button type="button" data-joker="hueseyin">${FIG.hueseyin ? FIG.hueseyin.svg : ""}<span>Hüseyin anrufen<small>Tipp · ${jokerRest("hueseyin")}×</small></span></button></div>`;
    requestAnimationFrame(() => karte.classList.add("da"));
    sfx("oeffnen");
    const info = karte.querySelector(".d3-info");
    const dirty = () => { try { opts.dirty && opts.dirty(); } catch (e) {} };
    let jokerBenutzt = false, gesperrt = false;
    return new Promise(fertig => {
      karte.querySelectorAll("[data-joker]").forEach(j => {
        if (!jokerRest(j.dataset.joker)) j.disabled = true;
        j.onclick = () => {
          const wer = j.dataset.joker; if (gesperrt || !jokerRest(wer)) return;
          S.joker.rest[wer]--; jokerBenutzt = true; dirty(); sfx("tap");
          const sm = j.querySelector("small"); if (sm) sm.textContent = sm.textContent.replace(/\d+×/, S.joker.rest[wer] + "×");
          karte.querySelectorAll("[data-joker]").forEach(x => x.disabled = true);
          if (wer === "yagmur") {
            const falsche = a.anzeige.map((_, i) => i).filter(i => i !== a.richtigIndex && !karte.querySelector(`[data-i="${i}"]`).disabled).sort(() => Math.random() - 0.5).slice(0, 2);
            falsche.forEach(i => { const b = karte.querySelector(`[data-i="${i}"]`); b.disabled = true; b.classList.add("weg"); });
            info.innerHTML = `<b>Mama Yagmur:</b> „Zwei Antworten kannst du streichen. Du schaffst das, mein Schatz!“`;
          } else info.innerHTML = `<b>Hüseyin:</b> „Pass auf, Chef: ${a.tipp}“`;
        };
      });
      karte.querySelectorAll("[data-i]").forEach(b => b.onclick = async () => {
        if (gesperrt) return;
        gesperrt = true;
        const i = +b.dataset.i;
        karte.querySelectorAll("button").forEach(x => x.disabled = true);
        if (i === a.richtigIndex) {
          b.classList.add("richtig"); b.textContent += " ✓"; sfx("richtig");
          MA.werte(S, a, true); dirty();
          try { opts.beiRichtig && opts.beiRichtig(true); } catch (e) {}
          const bonus = jokerBenutzt ? Math.round(o.BONUS / 2) : o.BONUS;
          info.innerHTML = `<b class="ok">Richtig! Zauber los!${bonus ? ` +${fmt(bonus)} Bonus-Münzen` : ""}</b>`;
          await B.warteEcht(0.7);
          karte.classList.remove("da");
          fertig({ richtig: true, erster: true, bonus });
        } else {
          B.fehlversuche = (B.fehlversuche || 0) + 1; b.classList.add("falsch"); sfx("falsch");
          MA.werte(S, a, false); dirty();
          karte.querySelector(`[data-i="${a.richtigIndex}"]`).classList.add("richtig");
          info.innerHTML = `Pfff! Richtig wäre <b>${a.anzeige[a.richtigIndex]}</b> gewesen. ${a.tipp ? "Tipp: " + a.tipp : ""}`;
          await B.warteEcht(2.0);
          karte.classList.remove("da");
          await B.warteEcht(0.2);
          fertig({ richtig: false });
        }
      });
    });
  }

  // Verzauberung weg: Glitzer-Explosion, Freundschaft, Abklatschen, Belohnung
  async function finale(B, o) {
    const { THREE, leon, monster, warte, tween, schuss, sag, opts, $ } = B;
    const MP = o.MP.clone(), LP = o.LP.clone(), fs = freieSeite(B, MP, LP, 1.5);
    B.versatz = 0.05;
    schuss((t, p, z) => { const a = richtung(MP, LP) + (1.0 - t * 0.2) * fs, vf = B.camera.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * B.camera.aspect), dd = Math.max(2.8, 1.3 / Math.tan(hf)); z.set(MP.x, 0.8, MP.z); p.set(MP.x + Math.sin(a) * dd, 1.15, MP.z + Math.cos(a) * dd); }, 0.6);
    monster.spiele("entzaubern", { neu: true }); sfx("geheim");
    await warte(1.0);
    sfx("konfetti"); B.wackeln = 0.08;
    B.glitzerBurst(B.weltPos(monster.koerper), 90, ["#b48cff", "#4fe0d8", "#ffd166", "#ffffff", "#ff9ee6"], 2.4, 0.16);
    B.blitz(B.weltPos(monster.koerper), 80, 1.2); B.funken(B.weltPos(monster.koerper), 40);
    $(".d3-leiste i").style.width = "0%";
    await warte(0.6);
    B.ov.classList.remove("balken");
    if (opts.acc) { monster.zubehoer(opts.acc); B.glitzerBurst(B.weltPos(monster.koerper).add(new THREE.Vector3(0, 0.5, 0)), 25, ["#ffffff", "#ff9ee6"], 1, 0.1); }
    sag(monster, opts.name ? "Juhuu! Danke, Leon! Jetzt bin ich wieder fröhlich!" : "Juhuu! Danke, Leon!", 2.4);
    await warte(1.6);
    // Zu Leon hüpfen und abklatschen
    const ziel = LP.clone().lerp(MP, 0.45); ziel.y = 0; const startP = monster.position.clone();
    monster.huegel(false); monster.spiele("huepfen", { neu: true });
    monster.rotation.y = richtung(MP, LP);
    schuss(zweiShot(B, richtung(MP, LP) + 1.45 * fs, 0.13, { min: 4, hh: 1.4 }), 0.9);
    leon.rotation.y = richtung(LP, MP); leon.gesicht("lachen");
    await tween(1.25, k => { monster.position.lerpVectors(startP, ziel, k); });
    monster.spiele("jubeln", { neu: true });
    leon.spiele("abklatschen", { neu: true });
    await warte(0.32);
    const hand = B.weltPos(leon.handR);
    B.glitzerBurst(hand, 50, ["#ffd75e", "#ffffff", "#ff9ee6", "#4fe0d8"], 1.6, 0.13); sfx("muenzen_viel");
    monster.herzchen(6);
    await warte(0.7);
    // Belohnung
    leon.spiele("jubeln", { neu: true });
    const quer = innerWidth > innerHeight, az = richtung(MP, LP) + 1.5 * fs;
    dreheZu(B, monster, az - 0.55 * fs, 0.6); dreheZu(B, leon, az + 0.6 * fs, 0.6);
    const lohn = opts.belohnung ? opts.belohnung(o.bonusSumme) : null;
    const ende = $(".d3-ende");
    const SPF = opts.art === "spinat";
    ende.innerHTML = (opts.name ? `<div class="klein">Neuer ${SPF ? "Spinatfreund" : "Sandfreund"}:</div><div class="name">${esc(opts.name)}!</div><p>${esc(opts.name)} wohnt jetzt in deiner Stadt.</p>`
      : `<div class="name">Entzaubert!</div><p>Das ${SPF ? "Spinatmonster" : "Sandmonster"} ist wieder fröhlich.</p>`) +
      (lohn ? `<div class="d3-lohn"><span><i class="mz"></i> +${fmt(lohn.muenzen || 0)}</span><span>🧱 +${fmt(lohn.steine || 0)}</span>${lohn.xp ? `<span>⭐ +${fmt(lohn.xp)} XP</span>` : ""}</div>` : "") +
      `<button class="d3-knopf" type="button">Super!</button>`;
    ende.classList.add("da"); sfx("levelup");
    if (quer) { B.versatz = 0; B.versatzX = 0.27; } else B.versatz = 0.1;
    schuss(zweiShot(B, az, 0.08, { pendel: 0.2, y: 0.95, hh: 1.5, min: quer ? 4.6 : 3, max: 5.4, breite: quer ? 0.45 : 1 }), 1.2);
    // Glitzer-Regen
    let regen = 0;
    B.aktualisierer.push(dt => {
      regen -= dt; if (regen > 0) return; regen = 0.06;
      B.effekte.emit({ x: (LP.x + MP.x) / 2 + (Math.random() - 0.5) * 4, y: 3.2, z: (LP.z + MP.z) / 2 + (Math.random() - 0.5) * 2, vx: 0, vy: -0.8, vz: 0, farbe: zufall(["#ffd75e", "#ffffff", "#ff9ee6", "#4fe0d8", "#b48cff"]), groesse: 0.1, leben: 2.5, typ: 1 });
    });
    let tapp = 0;
    B.aktualisierer.push(dt => { tapp += dt; if (tapp > 2.6) { tapp = 0; if (leon.anim.name === "jubeln") { leon.spiele("winken", { neu: true }); } else { leon.spiele("jubeln", { neu: true }); } } });
    B.knopfWarten = new Promise(ok => ende.querySelector("button").addEventListener("click", () => { sfx("tap"); ok(); }, { once: true }));
  }

  // ======================================================================
  // Leon läuft durch die Stadt (~10 s)
  // ======================================================================
  async function spazierAblauf(B) {
    const { THREE, leon, warte, tween, schuss, sag, titel, $ } = B;
    leon.helm(!!B.opts.helm);
    const Z0 = -46, Z1 = -12;
    leon.position.set(STR_X, 0, Z0); leon.rotation.y = 0; leon.spiele("laufen");
    B.aktualisierer.push(dt => { if (leon.anim.name === "rennen") B.laufStaub(dt, 1.4); else if (leon.anim.name === "laufen") B.laufStaub(dt, 0.6); });
    const f = () => Math.min(1.4, B.abstandFaktor());
    // 1: von vorn, Kamera fährt rückwärts vor Leon her
    schuss((t, p, z) => { const q = leon.position; z.set(q.x, 1.05, q.z); p.set(q.x + 0.6, 1.25, q.z + 3.2 * f()); });
    titel("Leon läuft durch<br>die Stadt", 2.2);
    let geh = tween(2.6, k => { leon.position.z = Z0 + k * 2.6 * 1.0; });
    await geh;
    // 2: Winken zur Kamera
    leon.spiele("winken", { neu: true }); leon.gesicht("lachen"); sfx("tap");
    sag(leon, "Hallo! Das ist meine Stadt!", 1.8);
    await warte(1.7);
    // 3: Rennen, Kamera seitlich mit den goldenen Türmen
    leon.gesicht("froh"); leon.spiele("rennen", { neu: true, tempo: 1.1 });
    // schräg von vorn, die Kamera bleibt auf dem Gehweg (nicht in den Häusern)
    schuss((t, p, z) => { const q = leon.position; z.set(q.x, 1.0, q.z); p.set(STR_X + 1.9, 1.05, q.z + 2.6 + 1.6 * f()); }, 0.7);
    const zS = leon.position.z;
    await tween(3.0, k => { leon.position.z = zS + k * 9.5; });
    // 4: Sprung mit Faust hoch – leichte Zeitlupe
    leon.spiele("springen", { neu: true }); leon.gesicht("lachen"); sfx("bauen_fertig");
    schuss((t, p, z) => { const q = leon.position; z.set(q.x, 1.4, q.z); p.set(q.x + 1.4, 0.55, q.z + 3.1 * f()); }, 0.4);
    const zJ = leon.position.z;
    B.zeitFaktor = 0.55;
    await tween(1.0, k => { leon.position.z = zJ + k * 1.6; });
    B.zeitFaktor = 1;
    for (let i = 0; i < 3; i++) B.staubWolke(leon.position.x, leon.position.z, 5, 1.6);
    // 5: Jubeln, Kamera kreist
    leon.spiele("jubeln", { neu: true }); sfx("konfetti");
    B.glitzerBurst(B.weltPos(leon.kopfPunkt).add(new THREE.Vector3(0, 0.6, 0)), 50, ["#ffd75e", "#ffffff", "#4fe0d8", "#ff9ee6"], 1.4, 0.12);
    schuss((t, p, z) => { const q = leon.position, a = Math.sin(t * 0.5) * 0.25; z.set(q.x, 1.0, q.z); p.set(q.x + Math.sin(a) * 3.4 * f(), 1.45, q.z + Math.cos(a) * 3.4 * f()); }, 0.8);
    B.versatz = 0.1;
    await warte(1.2);
    const ende = $(".d3-ende");
    ende.innerHTML = `<div class="name">LeonCity</div><p>Bau die tollste Stadt am Meer!</p><button class="d3-knopf" type="button">Super!</button>`;
    ende.classList.add("da");
    await new Promise(ok => ende.querySelector("button").addEventListener("click", ok, { once: true }));
    sfx("tap");
    B.schliessen({ ok: true });
  }

  // ======================================================================
  function starte(art, opts) {
    if (laeuft) return laeuft;
    if (!webglDa() || !window.LC_MODELLE) return Promise.resolve({ fallback: true });
    laeuft = mitTimeout(ladeThree(), LADE_TIMEOUT)
      .then(THREE => buehne(THREE, art, opts || {}))
      .catch(e => { try { console.info("LeonCity: 3D-Szene übersprungen (" + (e && e.message) + ")"); } catch (x) {} return { fallback: true }; })
      .then(r => { laeuft = null; return r; });
    return laeuft;
  }
  window.LC_SZENE3D = {
    duell: o => starte("duell", o),
    spaziergang: o => starte("spaziergang", o),
    verfuegbar: () => webglDa() && !!window.LC_MODELLE,
    get laeuft() { return !!laeuft; }
  };
})();
