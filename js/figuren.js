/* LeonCity – Figuren als gezeichnete Porträts (SVG). Später austauschbar gegen eigene Bilder ("Foto wählen"). */
(function () {
  const kopf = (haut, inhalt) => `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="50" fill="#bff0ee"/>${inhalt.replace(/HAUT/g, haut)}</svg>`;
  const F = {
    leon: {
      name: "Leon",
      svg: kopf("#f3c9a0", `
        <path d="M14 100c2-22 16-32 36-32s34 10 36 32z" fill="#16b5b0"/>
        <path d="M36 70l14 12 14-12" fill="none" stroke="#0b7a76" stroke-width="4" stroke-linecap="round"/>
        <rect x="42" y="56" width="16" height="14" rx="6" fill="HAUT"/>
        <ellipse cx="50" cy="44" rx="21" ry="23" fill="HAUT"/>
        <path d="M28 40c0-16 10-24 23-24s22 8 22 22c-6-6-14-9-24-8-8 1-14 4-21 10z" fill="#2a2a3a"/>
        <circle cx="42" cy="46" r="3" fill="#063b3a"/><circle cx="58" cy="46" r="3" fill="#063b3a"/>
        <circle cx="43" cy="45" r="1" fill="#fff"/><circle cx="59" cy="45" r="1" fill="#fff"/>
        <path d="M42 56q8 7 16 0" fill="none" stroke="#063b3a" stroke-width="2.5" stroke-linecap="round"/>
        <circle cx="36" cy="54" r="3.5" fill="#ff9e9e" opacity=".5"/><circle cx="64" cy="54" r="3.5" fill="#ff9e9e" opacity=".5"/>`)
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
        <path d="M38 55q12-4 24 0" fill="none" stroke="#c9a07a" stroke-width="3" stroke-linecap="round"/>`)
    }
  };
  window.LC_FIGUREN = F;
})();
