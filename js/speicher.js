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

  async function laden(code) {
    let lokal = null;
    try { lokal = JSON.parse(localStorage.getItem(KEY(code)) || "null"); } catch (e) {}
    const f = await fbStart();
    if (f) {
      try {
        const snap = await f.fs.getDoc(f.fs.doc(f.db, "staedte", code));
        const online = snap.exists() ? snap.data().stand : null;
        if (online && (!lokal || (online.gespeichert || 0) > (lokal.gespeichert || 0))) return online;
      } catch (e) { console.warn("Laden aus Firebase fehlgeschlagen", e); }
    }
    return lokal;
  }

  let timer = null;
  function speichern(code, stand) {
    stand.gespeichert = Date.now();
    try { localStorage.setItem(KEY(code), JSON.stringify(stand)); } catch (e) {}
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const f = await fbStart();
      if (!f) return;
      try { await f.fs.setDoc(f.fs.doc(f.db, "staedte", code), { stand: JSON.parse(JSON.stringify(stand)) }); }
      catch (e) { console.warn("Speichern in Firebase fehlgeschlagen", e); }
    }, 1500);
  }

  function letzterCode() { try { return localStorage.getItem("leoncity:code"); } catch (e) { return null; } }
  function merkeCode(code) { try { localStorage.setItem("leoncity:code", code); } catch (e) {} }
  function vergissCode() { try { localStorage.removeItem("leoncity:code"); } catch (e) {} }

  window.LC_SPEICHER = { laden, speichern, letzterCode, merkeCode, vergissCode, online: () => !!(window.LC_CONFIG && window.LC_CONFIG.firebase) };
})();
