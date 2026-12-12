/* LeonCity – Spieldaten. Reine Daten, keine Logik.
 * Neue Gebäude: einfach einen Eintrag ergänzen. "look" bestimmt, wie es gezeichnet wird (siehe render.js).
 * kosten = Münzen, ertrag = Münzen pro Minute, lager = wie viele Minuten Ertrag sich höchstens sammeln (auch offline),
 * ab = ab welcher Stufe freigeschaltet, bauzeit = Sekunden, farbe = Hauptfarbe.
 * Regel: keine echten Logos oder fremde Markenbilder – alles eigene, verspielte Designs.
 * modell3d = eigenes, detailreiches 3D-Modell aus js/wahrzeichen3d.js (2D zeichnet weiter nach "look").
 */
window.LC_DATA = {
  start: { muenzen: 300, insel: 10 },

  gebaeude: [
    { id: "sandhaus", name: "Sandhaus", icon: "🏠", look: "haus", kosten: 100, ertrag: 2, lager: 60, ab: 1, bauzeit: 6, farbe: "#ffffff", dach: "#ff8a5c", text: "Klein und gemütlich. Hier wohnen die ersten Leute." },
    { id: "palmenpark", name: "Palmenpark", icon: "🌴", look: "park", kosten: 80, ertrag: 1, lager: 60, ab: 1, bauzeit: 5, farbe: "#5fd36b", text: "Schatten, Schaukeln, gute Laune." },
    { id: "stempel_burger", name: "Stamped Burger", icon: "🍔", look: "laden", kosten: 240, ertrag: 5, lager: 60, ab: 1, bauzeit: 8, farbe: "#ffd166", markise: "#ff5d5d", text: "Burger so groß wie ein Kamel-Höcker." },
    { id: "glasturm", name: "Glasturm", icon: "🏢", look: "turm", kosten: 1000, ertrag: 9, lager: 60, ab: 2, bauzeit: 10, farbe: "#5fa8d3", hoehe: 2.4, text: "Aus Wüstenglas. Von oben sieht man bis zum Meer." },
    { id: "pizza_leonardo", name: "Pizza Leonardo", icon: "🍕", look: "laden", kosten: 800, ertrag: 7, lager: 60, ab: 2, bauzeit: 9, farbe: "#fff3d1", markise: "#3cb371", text: "Der Pizzabäcker wirft den Teig bis an die Decke." },
    { id: "sushi_restaurant", name: "Sushi-Restaurant", icon: "🍣", look: "laden", modell3d: "sushi_restaurant", kosten: 900, ertrag: 8, lager: 60, ab: 2, bauzeit: 9, farbe: "#fff6e8", markise: "#ff5d8f", text: "Leons Lieblingsessen! Im Fenster fährt das Sushi auf einem Laufband Karussell." },
    { id: "tennisplatz", name: "Tennisplatz", icon: "🎾", look: "sport", kosten: 1320, ertrag: 6, lager: 60, ab: 3, bauzeit: 9, farbe: "#3fae5a", text: "Aufschlag Leon!" },
    { id: "fischer_fritz", name: "Fischer-Fritz", icon: "🦐", look: "laden", kosten: 2100, ertrag: 12, lager: 60, ab: 3, bauzeit: 11, farbe: "#bff0ee", markise: "#16b5b0", text: "Garnelen, Fisch und Tintenfisch. Lecker!" },
    { id: "salmegg_restaurant", name: "Salmegg Restaurant", icon: "⚓", look: "laden", modell3d: "salmegg_restaurant", kosten: 1800, ertrag: 11, lager: 60, ab: 3, bauzeit: 10, farbe: "#e8fbff", markise: "#16b5b0", text: "Direkt am Wasser: Essen auf der Terrasse über dem Meer, mit Steg und Laternen. Die Fische winken!" },
    { id: "kino", name: "Kino", icon: "🎬", look: "laden", modell3d: "kino", kosten: 2600, ertrag: 13, lager: 60, ab: 3, bauzeit: 11, farbe: "#ffe9f3", markise: "#9b6bff", text: "Heute: Terminal – Leons Lieblingsfilm! Popcorn-Duft bis auf die Straße." },
    { id: "schoko_fabrik", name: "Schoko-Fabrik", icon: "🍫", look: "fabrik", kosten: 4000, ertrag: 16, lager: 60, ab: 4, bauzeit: 12, farbe: "#ff9ec4", text: "Riecht himmlisch. Leider weiß das auch Mama." },
    { id: "wolkenkratzer", name: "Wolkenkratzer", icon: "🏙️", look: "turm", kosten: 5200, ertrag: 20, lager: 60, ab: 4, bauzeit: 14, farbe: "#3f6fb0", hoehe: 3.4, text: "Kratzt fast an den Wolken." },
    { id: "segel_hotel", name: "Segel-Hotel", icon: "⛵", look: "segel", kosten: 9000, ertrag: 26, lager: 60, ab: 5, bauzeit: 16, farbe: "#ffffff", text: "Sieht aus wie ein riesiges Segel. 7 Sterne!" },
    { id: "nana_princess", name: "Nana Princess", icon: "🏖️", look: "palast", modell3d: "nana_princess", kosten: 7600, ertrag: 24, lager: 60, ab: 5, bauzeit: 15, farbe: "#ffffff", text: "Weiß wie Zuckerguss, blau wie das Meer – mit Pool und blauen Kuppeln wie in Griechenland." },
    { id: "leon_mall", name: "Leon-Mall", icon: "🛍️", look: "mall", kosten: 14400, ertrag: 32, lager: 60, ab: 6, bauzeit: 18, farbe: "#8fd0e0", text: "200 Läden und eine Rolltreppen-Rutsche." },
    { id: "flughafen_terminal", name: "Flughafen-Terminal", icon: "✈️", look: "mall", modell3d: "flughafen_terminal", kosten: 12000, ertrag: 30, lager: 60, ab: 6, bauzeit: 18, farbe: "#e8f7ff", text: "So ein Terminal wie in Leons Lieblingsfilm – hier könnte man glatt wohnen! Bitte anschnallen." },
    { id: "stadion", name: "Fußballstadion", icon: "🏟️", look: "sport", kosten: 22400, ertrag: 40, lager: 60, ab: 7, bauzeit: 20, farbe: "#2f9e57", text: "50.000 Plätze und Flutlicht." },
    { id: "taj_hotel", name: "Taj-Hotel auf der Palme", icon: "🕌", look: "palast", modell3d: "taj_hotel", kosten: 26000, ertrag: 46, lager: 60, ab: 7, bauzeit: 22, farbe: "#fff3d6", text: "Ein Palast mit goldenen Kuppeln auf einer Insel in Palmenform. Zimmerservice kommt mit dem Boot!" },
    { id: "palmen_palast", name: "Palmen-Palast", icon: "👑", look: "palast", kosten: 0, ertrag: 50, lager: 60, ab: 99, geheim: true, bauzeit: 10, farbe: "#ffd166", text: "Nur mit dem Geheimcode aus der Box!" }
  ],

  // Mega-Turm: steht in der Mitte der Insel und wächst Stufe für Stufe.
  // bausteine = zusätzlich nötige Bausteine (gibt es fürs Entzaubern von Sandmonstern und aus Aufträgen).
  turm: {
    feld: [5, 5],
    stufen: [
      { kosten: 1200, titel: "Fundament aus Goldsand" },
      { kosten: 3200, titel: "Erdgeschoss mit Sprudel-Automat" },
      { kosten: 5600, titel: "Der Pizza-Stock", bausteine: 6 },
      { kosten: 8800, titel: "Kamel-Parkhaus", bausteine: 14 },
      { kosten: 12800, titel: "Die Spaghetti-Etage", bausteine: 24 },
      { kosten: 17600, titel: "Rutsche nach ganz unten", bausteine: 36 },
      { kosten: 24000, titel: "Fenster mit Wüstenblick", bausteine: 50 },
      { kosten: 32000, titel: "Der Burger-Balkon", bausteine: 66 },
      { kosten: 41600, titel: "Wolken-Lounge", bausteine: 84 },
      { kosten: 56000, titel: "Höher als jeder Turm der Welt!", bausteine: 100 }
    ]
  },

  // Erfahrung pro Stufe (Stufe 1 → 2 braucht 120 XP usw.). Balancing-Simulation: Mega-Turm nach ca. 3 Wochen (2 × 15 Min./Tag).
  stufenXP: [0, 120, 320, 3200, 5600, 9000, 13500, 19500, 27000, 36000, 47000, 60000],

  tipps: [
    "Tippe auf die Münzen über den Dächern, um sie einzusammeln!",
    "Je höher deine Stufe, desto mehr Gebäude kannst du bauen.",
    "Der Mega-Turm in der Mitte ist dein großes Ziel. Tipp ihn an!",
    "Gebäude kannst du ausbauen. Dann bringen sie mehr Münzen.",
    "Hast du den Lambo schon gesehen? Tipp ihn an, wenn er vorbeifährt!"
  ]
};
