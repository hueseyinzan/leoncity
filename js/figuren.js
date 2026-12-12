/* LeonCity – Figuren als gezeichnete Porträts (SVG). Später austauschbar gegen eigene Bilder ("Foto wählen"). */
(function () {
  const kopf = (haut, inhalt) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="50" fill="#bff0ee"/>${inhalt.replace(/HAUT/g, haut)}</svg>`;
  // Perlenkette entlang des Ausschnitts (quadratische Kurve)
  const perlen = (() => { let o = ""; for (let i = 0; i <= 10; i++) { const t = i / 10, x = (1 - t) * (1 - t) * 40 + 2 * (1 - t) * t * 50 + t * t * 60, y = (1 - t) * (1 - t) * 70 + 2 * (1 - t) * t * 81 + t * t * 70; o += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.35" fill="#fffaf0" stroke="#e2d6c0" stroke-width=".4"/>`; } return o; })();
  const F = {
    leon: {
      name: "Leon",
      svg: kopf("#e0a77f", `
        <path d="M10 100c2-21 18-31 40-31s38 10 40 31z" fill="#23387a"/>
        <path d="M27 76c1-11 10-17 23-17s22 6 23 17c-6-5-14-7-23-7s-17 2-23 7z" fill="#3552a6"/>
        <rect x="43" y="56" width="14" height="14" rx="6" fill="HAUT"/>
        <path d="M45 74v8M55 74v8" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/><circle cx="45" cy="83" r="1.6" fill="#ffc531"/><circle cx="55" cy="83" r="1.6" fill="#ffc531"/>
        <path d="M37 97l2-10 5.5 4.5 5.5-8 5.5 8 5.5-4.5 2 10z" fill="#ffc531" stroke="#f5a700" stroke-width="1.2" stroke-linejoin="round"/>
        <ellipse cx="29" cy="46" rx="4" ry="5.5" fill="HAUT"/><ellipse cx="71" cy="46" rx="4" ry="5.5" fill="HAUT"/>
        <ellipse cx="50" cy="46" rx="20.5" ry="22" fill="HAUT"/>
        <path d="M29.5 43c-2-15 8-25 21-25s23 9 20 25c-2-6-5-9-8-10-6 1-10-1-14-4-3 3-9 5-13 4-3 2-5 5-6 10z" fill="#1c1a2e"/>
        <path d="M40 40q3-1.5 6 0M54 40q3-1.5 6 0" stroke="#1c1a2e" stroke-width="2" fill="none" stroke-linecap="round"/>
        <ellipse cx="43" cy="47" rx="3.6" ry="4.2" fill="#2b2550"/><ellipse cx="57" cy="47" rx="3.6" ry="4.2" fill="#2b2550"/>
        <circle cx="44.2" cy="45.6" r="1.4" fill="#fff"/><circle cx="58.2" cy="45.6" r="1.4" fill="#fff"/>
        <path d="M43.5 56q6.5 6 13 0" fill="#fff" stroke="#c8565a" stroke-width="2" stroke-linecap="round"/>
        <circle cx="36" cy="54" r="3.5" fill="#ff8a7a" opacity=".4"/><circle cx="64" cy="54" r="3.5" fill="#ff8a7a" opacity=".4"/>`)
    },
    yagmur: {
      name: "Mama Yagmur",
      // lange, voluminöse Wellen mit Seitenscheitel: Ansatz dunkelbraun, Längen Karamell/Honig; türkises Kleid mit Gold, Perlen
      svg: kopf("#eab88f", `
        <path d="M24 44C19 24 33 12 50 12c18 0 31 11 27 32 3 12 8 20 6 32 4 9 2 17 6 24H12c4-7 1-15 5-24-2-12 4-20 7-32z" fill="#4a2c1f"/>
        <path d="M17 76c-2-12 5-19 7-30l9 8c-2 14-1 30-3 46H12c4-7 1-15 5-24zM83 76c2-12-5-19-7-30l-9 8c2 14 1 30 3 46h20c-4-7-2-15-7-24z" fill="#b87a3f"/>
        <path d="M14 100c3-8 0-15 6-25M86 100c-3-8 0-15-6-25M24 92c0-8-3-14 2-22M76 92c0-8 3-14-2-22" stroke="#e0b062" stroke-width="2.6" fill="none" stroke-linecap="round"/>
        <path d="M14 100c2-20 16-30 36-30s34 10 36 30z" fill="#2fd0c5"/>
        <path d="M30 79c6-5 13-8 20-8s14 3 20 8" stroke="#79e8df" stroke-width="1.4" fill="none" opacity=".7"/>
        <rect x="44" y="57" width="12" height="14" rx="5" fill="HAUT"/>
        <path d="M38.5 70.5C42 81 58 81 61.5 70.5Z" fill="HAUT"/>
        <path d="M38.5 70.5C42 81 58 81 61.5 70.5" stroke="#ffc531" stroke-width="1.8" fill="none"/>
        ${perlen}
        <path d="M31 46C31 31 39 23 50 23S69 31 69 46c0 12-8 21-19 21S31 58 31 46z" fill="HAUT"/>
        <path d="M27 50c-3-17 4-31 15-34 12-3 25 1 30 13 3 7 3 15 1 23-2-8-5-14-10-17-7-4-13-2-17-9-3 7-10 13-19 24z" fill="#4a2c1f"/>
        <path d="M42 17c10-2 22 2 28 11 4 7 4 15 2 23-2-8-5-13-9-16-6-4-14-6-21-18z" fill="#6e4128"/>
        <path d="M27 50c-1-10 2-20 9-26 3 4 3 9 0 14-3 4-6 7-9 12zM73 52c1-6 0-12-3-16" fill="#b87a3f"/>
        <path d="M45 19c8 0 17 5 22 13M33 27c-3 5-4 11-4 17" stroke="#d19a52" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".9"/>
        <circle cx="31.5" cy="54" r="1.9" fill="#fffaf0" stroke="#e8dcc6" stroke-width=".5"/><circle cx="68.5" cy="54" r="1.9" fill="#fffaf0" stroke="#e8dcc6" stroke-width=".5"/>
        <path d="M37 39.6q4.6-4 9.4-1.4l-.3 1.3q-4.4-1.6-9.1.1zM53.6 38.2q4.8-2.6 9.4 1.4l-.3.1q-4.6-1.7-9.1-.2z" fill="#3a2219" stroke="#3a2219" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M38.4 45.6q3.6-3.6 7.2 0q-3.6 2.6-7.2 0zM54.4 45.6q3.6-3.6 7.2 0q-3.6 2.6-7.2 0z" fill="#fff"/>
        <circle cx="42" cy="45.3" r="2.3" fill="#5a3220"/><circle cx="58" cy="45.3" r="2.3" fill="#5a3220"/>
        <circle cx="42" cy="45.3" r="1.1" fill="#1a0f0c"/><circle cx="58" cy="45.3" r="1.1" fill="#1a0f0c"/>
        <circle cx="42.8" cy="44.5" r=".7" fill="#fff"/><circle cx="58.8" cy="44.5" r=".7" fill="#fff"/>
        <path d="M38 45.4q4-4.4 8 0M54 45.4q4-4.4 8 0M38.4 44.6l-1.6-1.2M61.6 44.6l1.6-1.2" stroke="#22161a" stroke-width="1.2" fill="none" stroke-linecap="round"/>
        <path d="M49.4 47.5q-1.4 4 .1 5.2q1.2.4 2.2-.2" stroke="#d39572" stroke-width="1" fill="none" stroke-linecap="round"/>
        <circle cx="37" cy="53" r="3.6" fill="#ff8f9a" opacity=".4"/><circle cx="63" cy="53" r="3.6" fill="#ff8f9a" opacity=".4"/>
        <path d="M44.2 56.4q2.8-1.6 5.8-.6q3-1 5.8.6q-2.6 4.4-5.8 4.4t-5.8-4.4z" fill="#d6455f"/>
        <path d="M44.2 56.4q5.8 2.6 11.6 0" stroke="#a52b45" stroke-width=".8" fill="none"/>
        <path d="M48 59.2q2 .6 4 0" stroke="#fff" stroke-width=".7" opacity=".5" fill="none" stroke-linecap="round"/>`)
    },
    hueseyin: {
      name: "Hüseyin",
      // kurze schwarze Haare (Seiten kurz, oben nach oben/hinten), gepflegter Dreitagebart, olivfarbene Haut,
      // hellgrauer Blazer, weißes Hemd mit offenem Kragen, selbstbewusstes Schmunzeln
      svg: kopf("#c48c62", `
        <path d="M8 100c2-22 18-32 42-32s40 10 42 32z" fill="#9198a8"/>
        <path d="M38 69l12 29 12-29z" fill="#fbfbfd"/>
        <path d="M44.5 68.5L50 80l5.5-11.5z" fill="HAUT"/>
        <path d="M43 66.5l7 13.5-10-6zM57 66.5l-7 13.5 10-6z" fill="#eef0f5" stroke="#d5d9e2" stroke-width=".6" stroke-linejoin="round"/>
        <path d="M36 70l14 30h-6L30 75zM64 70L50 100h6l14-25z" fill="#9aa2b1"/>
        <path d="M26 86h9l1-2h-9z" fill="#2fd4c4"/>
        <rect x="43" y="56" width="14" height="15" rx="6" fill="HAUT"/>
        <ellipse cx="29.5" cy="47" rx="3.6" ry="5.4" fill="HAUT"/><ellipse cx="70.5" cy="47" rx="3.6" ry="5.4" fill="HAUT"/>
        <path d="M30 40c0-14 8-20 20-20s20 6 20 20v9c0 11-8 19-20 19S30 60 30 49z" fill="HAUT"/>
        <path d="M30.4 46c.6 13 8 21.5 19.6 21.5S69 59 69.6 46c-2 6-5 9-9 10-3-2.4-7-3-10.6-3s-7.6.6-10.6 3c-4-1-7-4-9-10z" fill="#2a2226" opacity=".32"/>
        <path d="M42.6 56.6q3.6-2.6 7.4-1.4 3.8-1.2 7.4 1.4-3.6-.4-7.4.4-3.8-.8-7.4-.4z" fill="#2a2226" opacity=".7"/>
        <path d="M46.5 64.6q3.5 1.4 7 0" stroke="#2a2226" stroke-width="2" opacity=".35" stroke-linecap="round"/>
        <path d="M29.6 44c-1.5-9 .5-15 5-19.5C39 18 50 14.5 60 16.5c7 1.2 10.8 6 10.5 13.5-.3 5-.8 10-1.6 14-.8-5-2-9-4.5-11.4-5-1.6-11-2.2-17-2-6 .2-11 1.4-14.6 3.4-2 3-3.4 6-4.2 10z" fill="#141217"/>
        <path d="M30.5 42c.3-3 1-6 2.4-8.4M69.5 42c-.3-3-1-6-2.4-8.4" stroke="#5b4f52" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>
        <path d="M38 25q8-6 19-5.5M41 29q8-4 18-3M49 18q7-1 13 2.5" stroke="#3a3946" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".9"/>
        <path d="M36.6 41q5-3 10.4-.8l-.4 1.8q-4.8-1.4-10 .6zM53 39.4q5.4-2.8 10.6 0l.2 1.6q-5-1.8-10.4.2z" fill="#141217" stroke="#141217" stroke-width=".9" stroke-linejoin="round"/>
        <path d="M38.4 46.4q3.6-3.2 7.2 0q-3.6 2.2-7.2 0zM54.4 46.2q3.6-3.2 7.2 0q-3.6 2.2-7.2 0z" fill="#fff"/>
        <circle cx="42" cy="46.2" r="2.1" fill="#3a2214"/><circle cx="58" cy="46" r="2.1" fill="#3a2214"/>
        <circle cx="42.7" cy="45.5" r=".65" fill="#fff"/><circle cx="58.7" cy="45.3" r=".65" fill="#fff"/>
        <path d="M38.2 46.2q3.8-3.8 7.6 0M54.2 46q3.8-3.8 7.6 0" stroke="#1a1214" stroke-width="1.3" fill="none" stroke-linecap="round"/>
        <path d="M49.2 47.5q-1.8 4.6.2 5.8q1.6.5 2.8-.3" stroke="#9c6a48" stroke-width="1.1" fill="none" stroke-linecap="round"/>
        <path d="M44 59.4q5.6 3 12.6-1.6" stroke="#6e2f2c" stroke-width="1.7" fill="none" stroke-linecap="round"/>
        <path d="M57.6 56.6q1.2 1 .6 2.4" stroke="#8a4c3c" stroke-width="1" fill="none" stroke-linecap="round"/>`)
    },
    bauleiter: {
      name: "Bauleiter Bodo",
      svg: kopf("#f0c29a", `
        <path d="M14 100c2-22 16-32 36-32s34 10 36 32z" fill="#ff8a5c"/>
        <path d="M30 76h40" stroke="#ffd166" stroke-width="5"/>
        <rect x="42" y="56" width="16" height="14" rx="6" fill="HAUT"/>
        <ellipse cx="50" cy="46" rx="20" ry="21" fill="HAUT"/>
        <path d="M27 38c0-14 10-22 23-22s23 8 23 22z" fill="#ffc531"/><rect x="24" y="36" width="52" height="6" rx="3" fill="#ffb000"/>
        <circle cx="43" cy="48" r="2.8" fill="#063b3a"/><circle cx="57" cy="48" r="2.8" fill="#063b3a"/>
        <path d="M40 58q10 4 20 0" fill="none" stroke="#063b3a" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M38 55q12-4 24 0" fill="none" stroke="#f2b84a" stroke-width="3" stroke-linecap="round"/>`)
    }
  };
  window.LC_FIGUREN = F;
})();
