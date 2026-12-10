/* LeonCity – Spieldaten. Reine Daten, keine Logik.
 * Neue Gebäude: einfach einen Eintrag ergänzen. "look" bestimmt, wie es gezeichnet wird (siehe render.js).
 * kosten = Münzen, ertrag = Münzen pro Minute, lager = wie viele Minuten Ertrag sich höchstens sammeln,
 * ab = ab welcher Stufe freigeschaltet, bauzeit = Sekunden, farbe = Hauptfarbe.
 * Regel: keine echten Marken oder Orte nennen.
 */
window.LC_DATA = {
  start: { muenzen: 300, insel: 10 },

  gebaeude: [
    { id: "sandhaus", name: "Sandhaus", icon: "🏠", look: "haus", kosten: 50, ertrag: 2, lager: 120, ab: 1, bauzeit: 6, farbe: "#ffffff", dach: "#ff8a5c", text: "Klein und gemütlich. Hier wohnen die ersten Leute." },
    { id: "palmenpark", name: "Palmenpark", icon: "🌴", look: "park", kosten: 40, ertrag: 1, lager: 120, ab: 1, bauzeit: 5, farbe: "#5fd36b", text: "Schatten, Schaukeln, gute Laune." },
    { id: "stempel_burger", name: "Stempel-Burger", icon: "🍔", look: "laden", kosten: 120, ertrag: 5, lager: 120, ab: 1, bauzeit: 8, farbe: "#ffd166", markise: "#ff5d5d", text: "Burger so groß wie ein Kamel-Höcker." },
    { id: "glasturm", name: "Glasturm", icon: "🏢", look: "turm", kosten: 250, ertrag: 9, lager: 120, ab: 2, bauzeit: 10, farbe: "#5fa8d3", hoehe: 2.4, text: "Aus Wüstenglas. Von oben sieht man bis zum Meer." },
    { id: "pizza_leonardo", name: "Pizza Leonardo", icon: "🍕", look: "laden", kosten: 200, ertrag: 7, lager: 120, ab: 2, bauzeit: 9, farbe: "#fff3d1", markise: "#3cb371", text: "Der Pizzabäcker wirft den Teig bis an die Decke." },
    { id: "tennisplatz", name: "Tennisplatz", icon: "🎾", look: "sport", kosten: 220, ertrag: 6, lager: 120, ab: 3, bauzeit: 9, farbe: "#3fae5a", text: "Aufschlag Leon!" },
    { id: "fischer_fritz", name: "Fischer-Fritz", icon: "🦐", look: "laden", kosten: 350, ertrag: 12, lager: 120, ab: 3, bauzeit: 11, farbe: "#bff0ee", markise: "#16b5b0", text: "Garnelen, Fisch und Tintenfisch. Lecker!" },
    { id: "schoko_fabrik", name: "Schoko-Fabrik", icon: "🍫", look: "fabrik", kosten: 500, ertrag: 16, lager: 120, ab: 4, bauzeit: 12, farbe: "#ff9ec4", text: "Riecht himmlisch. Leider weiß das auch Mama." },
    { id: "wolkenkratzer", name: "Wolkenkratzer", icon: "🏙️", look: "turm", kosten: 650, ertrag: 20, lager: 120, ab: 4, bauzeit: 14, farbe: "#3f6fb0", hoehe: 3.4, text: "Kratzt fast an den Wolken." },
    { id: "segel_hotel", name: "Segel-Hotel", icon: "⛵", look: "segel", kosten: 900, ertrag: 26, lager: 120, ab: 5, bauzeit: 16, farbe: "#ffffff", text: "Sieht aus wie ein riesiges Segel. 7 Sterne!" },
    { id: "leon_mall", name: "Leon-Mall", icon: "🛍️", look: "mall", kosten: 1200, ertrag: 32, lager: 120, ab: 6, bauzeit: 18, farbe: "#8fd0e0", text: "200 Läden und eine Rolltreppen-Rutsche." },
    { id: "stadion", name: "Fußballstadion", icon: "🏟️", look: "sport", kosten: 1600, ertrag: 40, lager: 120, ab: 7, bauzeit: 20, farbe: "#2f9e57", text: "50.000 Plätze und Flutlicht." },
    { id: "palmen_palast", name: "Palmen-Palast", icon: "👑", look: "palast", kosten: 0, ertrag: 50, lager: 120, ab: 99, geheim: true, bauzeit: 10, farbe: "#ffd166", text: "Nur mit dem Geheimcode aus der Box!" }
  ],

  // Mega-Turm: steht in der Mitte der Insel und wächst Stufe für Stufe.
  // bausteine = zusätzlich nötige Bausteine (gibt es fürs Entzaubern von Sandmonstern und aus Aufträgen).
  turm: {
    feld: [5, 5],
    stufen: [
      { kosten: 1200, titel: "Fundament aus Goldsand" },
      { kosten: 3200, titel: "Erdgeschoss mit Sprudel-Automat" },
      { kosten: 5600, titel: "Der Pizza-Stock", bausteine: 2 },
      { kosten: 8800, titel: "Kamel-Parkhaus", bausteine: 3 },
      { kosten: 12800, titel: "Die Spaghetti-Etage", bausteine: 4 },
      { kosten: 17600, titel: "Rutsche nach ganz unten", bausteine: 5 },
      { kosten: 24000, titel: "Fenster mit Wüstenblick", bausteine: 6 },
      { kosten: 32000, titel: "Der Burger-Balkon", bausteine: 8 },
      { kosten: 41600, titel: "Wolken-Lounge", bausteine: 10 },
      { kosten: 56000, titel: "Höher als jeder Turm der Welt!", bausteine: 12 }
    ]
  },

  // Erfahrung pro Stufe (Stufe 1 → 2 braucht 60 XP usw.)
  stufenXP: [0, 60, 160, 320, 560, 900, 1350, 1950, 2700, 3600, 4700, 6000],

  tipps: [
    "Tippe auf die Münzen über den Dächern, um sie einzusammeln!",
    "Je höher deine Stufe, desto mehr Gebäude kannst du bauen.",
    "Der Mega-Turm in der Mitte ist dein großes Ziel. Tipp ihn an!",
    "Gebäude kannst du ausbauen. Dann bringen sie mehr Münzen.",
    "Hast du den Lambo schon gesehen? Tipp ihn an, wenn er vorbeifährt!"
  ]
};
