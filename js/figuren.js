/* LeonCity – Figuren als gezeichnete Porträts (SVG). Später austauschbar gegen eigene Bilder ("Foto wählen"). */
(function () {
  const kopf = (haut, inhalt) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="50" fill="#bff0ee"/>${inhalt.replace(/HAUT/g, haut)}</svg>`;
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
      svg: kopf("#f1c7a3", `
        <path d="M22 60c-4-30 8-46 28-46s32 16 28 46c-2 14-8 22-8 22H30s-6-8-8-22z" fill="#3a2b3f"/>
        <path d="M16 100c2-20 16-30 34-30s32 10 34 30z" fill="#ff7aa8"/>
        <rect x="43" y="58" width="14" height="13" rx="6" fill="HAUT"/>
        <ellipse cx="50" cy="45" rx="19" ry="22" fill="HAUT"/>
        <path d="M31 42c2-14 10-20 20-20s17 6 19 18c-8-8-22-10-39 2z" fill="#3a2b3f"/>
        <circle cx="43" cy="46" r="2.8" fill="#063b3a"/><circle cx="57" cy="46" r="2.8" fill="#063b3a"/>
        <path d="M39 41q4-2 7 0M54 41q4-2 7 0" stroke="#063b3a" stroke-width="1.5" fill="none" stroke-linecap="round"/>
        <path d="M43 56q7 6 14 0" fill="#d9475f" stroke="#d9475f" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="37" cy="53" r="3.5" fill="#ff9e9e" opacity=".55"/><circle cx="63" cy="53" r="3.5" fill="#ff9e9e" opacity=".55"/>
        <circle cx="30" cy="54" r="2.5" fill="#ffd166"/><circle cx="70" cy="54" r="2.5" fill="#ffd166"/>`)
    },
    hueseyin: {
      name: "Hüseyin",
      svg: kopf("#e9b98f", `
        <path d="M14 100c2-22 16-32 36-32s34 10 36 32z" fill="#26272b"/>
        <path d="M44 70l6 10 6-10" fill="#fff"/>
        <rect x="42" y="56" width="16" height="14" rx="6" fill="HAUT"/>
        <ellipse cx="50" cy="44" rx="21" ry="23" fill="HAUT"/>
        <path d="M29 38c1-15 10-22 21-22s21 7 21 21c-8-5-16-7-21-7s-13 2-21 8z" fill="#1f1f26"/>
        <path d="M33 56c4 10 10 13 17 13s13-3 17-13c-4 4-10 5-17 5s-13-1-17-5z" fill="#1f1f26" opacity=".85"/>
        <rect x="33" y="40" width="15" height="9" rx="3" fill="#1f1f26"/><rect x="52" y="40" width="15" height="9" rx="3" fill="#1f1f26"/><path d="M48 44h4" stroke="#1f1f26" stroke-width="2"/>
        <path d="M36 42l5-1" stroke="#fff" stroke-width="1.5" opacity=".6"/><path d="M55 42l5-1" stroke="#fff" stroke-width="1.5" opacity=".6"/>
        <path d="M43 57q7 5 14 0" fill="none" stroke="#063b3a" stroke-width="2.5" stroke-linecap="round"/>`)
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
