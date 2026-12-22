/* LeonCity – Spielstand speichern.
 * Jetzt: auf dem Gerät (localStorage). Sobald js/config.js eine Firebase-Konfiguration enthält,
 * wird der Spielstand zusätzlich in Firestore unter "staedte/<Spielcode>" gespeichert,
 * damit er auf jedem Handy gleich ist. Kein Konto nötig, nur der Spielcode.
 */
(function () {
  const KEY = code => "leoncity:" + code;
  let fb = null; // Firestore-Verbindung, falls konfiguriert
  // Firebase-SDK liegt lokal (js/lib/firebase), damit es ohne fremde Server und offline-fähig lädt.
  const FB_BASIS = (() => { try { return new URL("lib/firebase/", document.currentScript.src).href; } catch (e) { return "js/lib/firebase/"; } })();

  async function fbStart() {
    const cfg = window.LC_CONFIG && window.LC_CONFIG.firebase;
    if (!cfg || fb) return fb;
    try {
      const app = await import(FB_BASIS + "firebase-app.js");
      const fs = await import(FB_BASIS + "firebase-firestore.js");
      const db = fs.getFirestore(app.initializeApp(cfg));
      fb = { fs, db };
    } catch (e) { console.warn("Firebase nicht erreichbar, spiele lokal weiter.", e); }
    return fb;
  }

  // Ohne Netz nicht ewig auf Firebase warten: offline sofort lokal, sonst höchstens 8 s.
  const mitZeit = (p, ms) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error("Zeitüberschreitung")), ms))]);
  const offline = () => { try { return navigator.onLine === false; } catch (e) { return false; } };
  // Online wird erst geschrieben, wenn der Online-Stand einmal gelesen wurde und nicht neuer ist als der geladene
  // (sonst könnte ein älterer Stand den neueren von einem anderen Gerät überschreiben).
  const geprueft = {}, basis = {};
  // Spielfortschritt: Riesenrad, Mega-Turm, Stufe und XP werden im normalen Spiel nie kleiner.
  // Ist ein Stand darin weiter, ist der andere ein neues/zurückgesetztes Spiel – der weitere gewinnt dann immer, egal wie alt.
  const fortschritt = st => { st = st || {}; return [(st.gold && st.gold.rad && +st.gold.rad.stufe) || 0, (st.turm && +st.turm.stufe) || 0, +st.stufe || 0, +st.xp || 0]; };
  const vergleich = (a, b) => { const x = fortschritt(a), y = fortschritt(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1; return 0; };
  const besser = (online, lokal) => { const v = vergleich(online, lokal); return v ? v > 0 : (online.gespeichert || 0) > (lokal.gespeichert || 0); };
  // Neustart: Ist LC_CONFIG.neustart größer als die Nummer im Spielstand, gilt der alte Stand als gelöscht
  // (auf jedem Gerät und online). So kann das Spiel einmal sauber zurückgesetzt werden.
  const NEUSTART = () => +(window.LC_CONFIG && window.LC_CONFIG.neustart) || 0;
  const gueltig = st => st && (+st.neustart || 0) >= NEUSTART() ? st : null;
  const onlineLesen = async (f, code) => { const snap = await mitZeit(f.fs.getDoc(f.fs.doc(f.db, "staedte", code)), 8000); return snap.exists() ? gueltig(snap.data().stand) : null; };

  async function laden(code) {
    let lokal = null;
    try { lokal = gueltig(JSON.parse(localStorage.getItem(KEY(code)) || "null")); } catch (e) {}
    basis[code] = (lokal && lokal.gespeichert) || 0;
    if (offline()) return lokal;
    let f = null;
    try { f = await mitZeit(fbStart(), 8000); } catch (e) { f = null; }
    if (f) {
      try {
        const online = await onlineLesen(f, code);
        geprueft[code] = true;
        if (online && (!lokal || besser(online, lokal))) { basis[code] = online.gespeichert || 0; return online; }
      } catch (e) { console.warn("Laden aus Firebase fehlgeschlagen", e); }
    }
    return lokal;
  }

  let timer = null;
  function speichern(code, stand) {
    stand.gespeichert = Date.now();
    stand.neustart = NEUSTART();
    try { localStorage.setItem(KEY(code), JSON.stringify(stand)); } catch (e) {}
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (offline()) return;
      const f = await fbStart();
      if (!f) return;
      try {
        if (!geprueft[code]) {
          const online = await onlineLesen(f, code);
          if (online && (vergleich(online, stand) > 0 || (online.gespeichert || 0) > (basis[code] || 0))) { console.warn("Online-Spielstand ist weiter oder neuer – wird nicht überschrieben."); return; }
          geprueft[code] = true;
        }
        await f.fs.setDoc(f.fs.doc(f.db, "staedte", code), { stand: JSON.parse(JSON.stringify(stand)) });
      } catch (e) { console.warn("Speichern in Firebase fehlgeschlagen", e); }
    }, 1500);
  }

  function letzterCode() { try { return localStorage.getItem("leoncity:code"); } catch (e) { return null; } }
  function merkeCode(code) { try { localStorage.setItem("leoncity:code", code); } catch (e) {} }
  function vergissCode() { try { localStorage.removeItem("leoncity:code"); } catch (e) {} }

  window.LC_SPEICHER = { laden, speichern, letzterCode, merkeCode, vergissCode, online: () => !!(window.LC_CONFIG && window.LC_CONFIG.firebase) };
})();
