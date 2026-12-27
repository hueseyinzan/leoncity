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
    { id: "waffelhuette", name: "Waffel-Hütte", icon: "🧇", look: "laden", modell3d: "waffelhuette", kosten: 650, ertrag: 6, lager: 60, ab: 2, bauzeit: 8, farbe: "#c8f5e6", markise: "#ff7fb0", text: "Frisch aus dem Eisen – mit Puderzucker und Erdbeeren!" },
    { id: "sushi_restaurant", name: "Sushi-Restaurant", icon: "🍣", look: "laden", modell3d: "sushi_restaurant", kosten: 900, ertrag: 8, lager: 60, ab: 2, bauzeit: 9, farbe: "#fff6e8", markise: "#ff5d8f", text: "Leons Lieblingsessen! Im Fenster fährt das Sushi auf einem Laufband Karussell." },
    { id: "tennisplatz", name: "Tennisplatz", icon: "🎾", look: "sport", modell3d: "tennisplatz", kosten: 1320, ertrag: 6, lager: 60, ab: 3, bauzeit: 9, farbe: "#3fae5a", text: "Aufschlag Leon! Die Ballmaschine schießt gelbe Bälle übers Netz – kannst du sie zurückspielen?" },
    { id: "restaurant_bonamia", name: "Restaurant Bonami", icon: "🍽️", look: "laden", modell3d: "restaurant_bonamia", kosten: 1550, ertrag: 10, lager: 60, ab: 3, bauzeit: 10, farbe: "#ffe6d6", markise: "#16b5b0", text: "Lecker essen auf der Terrasse, unter bunten Sonnenschirmen und Lichterketten. Guten Appetit!" },
    { id: "fischer_fritz", name: "Fischer-Fritz", icon: "🦐", look: "laden", kosten: 2100, ertrag: 12, lager: 60, ab: 3, bauzeit: 11, farbe: "#bff0ee", markise: "#16b5b0", text: "Garnelen, Fisch und Tintenfisch. Lecker!" },
    { id: "salmegg_restaurant", name: "Salmegg Restaurant", icon: "⚓", look: "laden", modell3d: "salmegg_restaurant", kosten: 1800, ertrag: 11, lager: 60, ab: 3, bauzeit: 10, farbe: "#e8fbff", markise: "#16b5b0", text: "Direkt am Wasser: Essen auf der Terrasse über dem Meer, mit Steg und Laternen. Die Fische winken!" },
    { id: "kino", name: "Kino Cinemix Darmstadt", icon: "🎬", look: "laden", modell3d: "kino", kosten: 2600, ertrag: 13, lager: 60, ab: 3, bauzeit: 11, farbe: "#ffe9f3", markise: "#9b6bff", text: "Roter Teppich, Riesen-Popcorn und heute „Terminal“ – Leons Lieblingsfilm! Film ab!" },
    { id: "jugendstilbad", name: "Jugendstilbad", icon: "🏊", look: "palast", modell3d: "jugendstilbad", kosten: 3000, ertrag: 14, lager: 60, ab: 3, bauzeit: 12, farbe: "#e0fbf6", text: "Schwimmen wie ein König: Unter der türkisen Glaskuppel glitzert das Wasser. Platsch!" },
    { id: "schoko_fabrik", name: "Schoko-Fabrik", icon: "🍫", look: "fabrik", kosten: 4000, ertrag: 16, lager: 60, ab: 4, bauzeit: 12, farbe: "#ff9ec4", text: "Riecht himmlisch. Leider weiß das auch Mama." },
    { id: "wolkenkratzer", name: "Wolkenkratzer", icon: "🏙️", look: "turm", kosten: 5200, ertrag: 20, lager: 60, ab: 4, bauzeit: 14, farbe: "#3f6fb0", hoehe: 3.4, text: "Kratzt fast an den Wolken." },
    { id: "segel_hotel", name: "Segel-Hotel", icon: "⛵", look: "segel", modell3d: "segel_hotel", kosten: 9000, ertrag: 26, lager: 60, ab: 5, bauzeit: 16, farbe: "#ffffff", text: "Sieht aus wie ein riesiges Segel. 7 Sterne!" },
    { id: "nana_princess", name: "Nana Princess", icon: "🏖️", look: "palast", modell3d: "nana_princess", kosten: 7600, ertrag: 24, lager: 60, ab: 5, bauzeit: 15, farbe: "#ffffff", text: "Weiß wie Zuckerguss, blau wie das Meer – mit Pool und blauen Kuppeln wie in Griechenland." },
    { id: "leon_mall", name: "Leon-Mall", icon: "🛍️", look: "mall", kosten: 14400, ertrag: 32, lager: 60, ab: 6, bauzeit: 18, farbe: "#8fd0e0", text: "200 Läden und eine Rolltreppen-Rutsche." },
    { id: "flughafen_terminal", name: "Flughafen-Terminal", icon: "✈️", look: "mall", modell3d: "flughafen_terminal", kosten: 12000, ertrag: 30, lager: 60, ab: 6, bauzeit: 18, farbe: "#e8f7ff", text: "So ein Terminal wie in Leons Lieblingsfilm – hier könnte man glatt wohnen! Bitte anschnallen." },
    { id: "stadion", name: "Fußballstadion", icon: "🏟️", look: "sport", kosten: 22400, ertrag: 40, lager: 60, ab: 7, bauzeit: 20, farbe: "#2f9e57", text: "50.000 Plätze und Flutlicht." },
    { id: "taj_hotel", name: "Taj-Hotel auf der Palme", icon: "🕌", look: "palast", modell3d: "taj_hotel", kosten: 26000, ertrag: 46, lager: 60, ab: 7, bauzeit: 22, farbe: "#fff3d6", text: "Ein Palast mit goldenen Kuppeln auf einer Insel in Palmenform. Zimmerservice kommt mit dem Boot!" },
    { id: "spiral_turm", name: "Spiral-Turm", icon: "🌀", look: "turm", modell3d: "spiral_turm", kosten: 10500, ertrag: 28, lager: 60, ab: 5, bauzeit: 16, farbe: "#38cfe0", hoehe: 3.0, text: "Jede Etage dreht sich ein kleines Stück weiter – wie eine Wendeltreppe bis in die Wolken!" },
    { id: "kristall_turm", name: "Kristall-Turm", icon: "💎", look: "turm", modell3d: "kristall_turm", kosten: 16000, ertrag: 34, lager: 60, ab: 6, bauzeit: 18, farbe: "#7cc4ff", hoehe: 3.2, text: "Spitz und funkelnd wie ein riesiger Edelstein. In der Sonne glitzert die ganze Stadt!" },
    { id: "zwillingstuerme", name: "Zwillingstürme", icon: "🏙️", look: "turm", modell3d: "zwillingstuerme", kosten: 28000, ertrag: 48, lager: 60, ab: 7, bauzeit: 22, farbe: "#38cfe0", hoehe: 3.4, text: "Zwei Glastürme halten sich an der Hand: Über die goldene Himmelsbrücke läufst du hoch über der Stadt hin und her." },
    { id: "gold_nadel", name: "Gold-Nadel", icon: "🗼", look: "turm", modell3d: "gold_nadel", kosten: 36000, ertrag: 58, lager: 60, ab: 8, bauzeit: 24, farbe: "#6fbfff", hoehe: 3.8, text: "Der schlankste Turm der Stadt – seine goldene Spitze kitzelt die Wolken!" },
    { id: "palmen_palast", name: "Palmen-Palast", icon: "👑", look: "palast", kosten: 0, ertrag: 50, lager: 60, ab: 99, geheim: true, bauzeit: 10, farbe: "#ffd166", text: "Nur mit dem Geheimcode aus der Box!" },

    // ---------- Kapitel 2: Goldstrand-Insel (wird frei, wenn der Mega-Turm fertig ist) ----------
    // insel: "gold" = nur dort baubar. abRad = ab welcher Riesenrad-Stufe freigeschaltet (statt Spieler-Stufe).
    { id: "eisdiele", insel: "gold", abRad: 0, name: "Regenbogen-Eisdiele", icon: "🍦", look: "laden", modell3d: "eisdiele", kosten: 25000, ertrag: 70, lager: 60, ab: 1, bauzeit: 20, farbe: "#fff0f7", markise: "#ff7fb0", text: "Sieben Sorten in sieben Farben – und eine riesige Waffel auf dem Dach!" },
    { id: "karussell", insel: "gold", abRad: 0, name: "Pferdchen-Karussell", icon: "🎠", look: "park", modell3d: "karussell", kosten: 40000, ertrag: 100, lager: 60, ab: 1, bauzeit: 22, farbe: "#7be0d8", text: "Pferdchen, Delfine und ein Kamel drehen sich im Kreis. Festhalten!" },
    { id: "aquarium", insel: "gold", abRad: 1, name: "Glitzer-Aquarium", icon: "🐠", look: "mall", modell3d: "aquarium", kosten: 70000, ertrag: 160, lager: 60, ab: 1, bauzeit: 24, farbe: "#bff6ff", text: "Eine gläserne Kuppel voller bunter Fische. Ein Rochen winkt dir zu!" },
    { id: "wasserpark", insel: "gold", abRad: 3, name: "Rutschen-Wasserpark", icon: "🌊", look: "park", modell3d: "wasserpark", kosten: 120000, ertrag: 250, lager: 60, ab: 1, bauzeit: 26, farbe: "#46e3ea", text: "Riesenrutschen in Türkis und Gold. Platsch – mitten in den Pool!" },
    { id: "achterbahn", insel: "gold", abRad: 5, name: "Looping-Achterbahn", icon: "🎢", look: "sport", modell3d: "achterbahn", kosten: 200000, ertrag: 380, lager: 60, ab: 1, bauzeit: 28, farbe: "#ff5d8f", text: "Einmal über Kopf und zurück! Hüseyin schreit am lautesten." },
    { id: "raketen_startplatz", insel: "gold", abRad: 7, name: "Raketen-Startplatz", icon: "🚀", look: "turm", modell3d: "raketen_startplatz", kosten: 320000, ertrag: 560, lager: 60, ab: 1, bauzeit: 30, farbe: "#ffffff", hoehe: 2.6, text: "3 … 2 … 1 … Start! Von hier fliegen Satelliten ins All." },
    // ---------- Palmen-Insel (dritte Insel) ----------
    // insel: "palme" = nur dort baubar. Freigeschaltet über die normale Spieler-Stufe (ab).
    { id: "atlantis_palast", insel: "palme", name: "Atlantis-Palast", icon: "🏰", look: "palast", modell3d: "atlantis_palast", kosten: 48000, ertrag: 80, lager: 60, ab: 8, bauzeit: 26, farbe: "#ffb4a2", text: "Zwei rosa Türme mit einem riesigen Bogen dazwischen – und vorne ein Pool zum Reinspringen. Platsch!" },
    { id: "royal_palast", insel: "palme", name: "Royal-Palast", icon: "👑", look: "palast", modell3d: "royal_palast", kosten: 54000, ertrag: 90, lager: 60, ab: 9, bauzeit: 27, farbe: "#e6f8ff", text: "Weiße Kästen, versetzt gestapelt wie Bauklötze – und ganz oben schwimmst du in einem Pool zwischen den Türmen!" },
    { id: "welt_dorf", insel: "palme", name: "Welt-Dorf", icon: "🎪", look: "laden", modell3d: "welt_dorf", kosten: 36000, ertrag: 64, lager: 60, ab: 8, bauzeit: 24, farbe: "#fff3d6", markise: "#ff5d8f", text: "Ein bunter Markt mit Häusern aus aller Welt: Lampions, Pagode, Windmühle und leckere Stände!" },
    { id: "lagunen_wasserpark", insel: "palme", name: "Lagunen-Wasserpark", icon: "💦", look: "park", modell3d: "lagunen_wasserpark", kosten: 60000, ertrag: 100, lager: 60, ab: 9, bauzeit: 28, farbe: "#46e3ea", text: "Hoch hinauf auf den Rutschenturm und dann ab durch die bunten Röhren – mitten ins Wellenbecken!" }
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

  // Kapitel 2: Sonnen-Riesenrad auf der Goldstrand-Insel, wächst wie der Mega-Turm Stufe für Stufe.
  // Balancing-Simulation: ca. 3 weitere Wochen (2 × 15 Min./Tag) nach dem Mega-Turm.
  riesenrad: {
    feld: [5, 5],
    stufen: [
      { kosten: 60000, titel: "Fundament im Goldsand", bausteine: 10 },
      { kosten: 100000, titel: "Zwei Riesen-Beine", bausteine: 16 },
      { kosten: 150000, titel: "Die goldene Achse", bausteine: 22 },
      { kosten: 220000, titel: "Der große Radring", bausteine: 28 },
      { kosten: 300000, titel: "Speichen wie Sonnenstrahlen", bausteine: 34 },
      { kosten: 400000, titel: "Die ersten Gondeln", bausteine: 40 },
      { kosten: 520000, titel: "Alle Gondeln sind dran", bausteine: 46 },
      { kosten: 660000, titel: "Tausend bunte Lichter", bausteine: 52 },
      { kosten: 820000, titel: "Die Sternen-Gondel ganz oben", bausteine: 58 },
      { kosten: 1000000, titel: "Das größte Riesenrad der Welt!", bausteine: 64 }
    ]
  },

  // Erfahrung pro Stufe (Stufe 1 → 2 braucht 120 XP usw.). Balancing-Simulation: Mega-Turm nach ca. 3 Wochen (2 × 15 Min./Tag).
  // Stufe 13–20 gehören zu Kapitel 2 (Goldstrand-Insel): dort fließen viel mehr Münzen, daher die großen Sprünge.
  stufenXP: [0, 120, 320, 3200, 5600, 9000, 13500, 19500, 27000, 36000, 47000, 60000, 300000, 500000, 800000, 1200000, 1800000, 2600000, 3600000, 5000000],

  tipps: [
    "Tippe auf die Münzen über den Dächern, um sie einzusammeln!",
    "Je höher deine Stufe, desto mehr Gebäude kannst du bauen.",
    "Der Mega-Turm in der Mitte ist dein großes Ziel. Tipp ihn an!",
    "Gebäude kannst du ausbauen. Dann bringen sie mehr Münzen.",
    "Hast du Hüseyins Lambo schon gesehen? Tipp ihn an, wenn er vorbeifährt!"
  ],
  // Tipps, sobald die Goldstrand-Insel frei ist
  tippsGold: [
    "Mit dem Boot-Knopf ⛵ fährst du zwischen LeonCity und der Goldstrand-Insel hin und her.",
    "Deine Gebäude in LeonCity verdienen weiter Münzen, auch wenn du auf der Goldstrand-Insel bist.",
    "Das Sonnen-Riesenrad ist dein neues großes Ziel. Tipp es an!",
    "Mit jeder Riesenrad-Stufe werden neue Gebäude und neues Bauland frei."
  ]
};
