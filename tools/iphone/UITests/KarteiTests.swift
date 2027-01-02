import XCTest

/// Installs Kartei on the home screen like a person does, and uses it there. The tests build on each other.
final class KarteiTests: Phone {
  func test01Install() {
    install(address, seeing: "Anmelden", as: "Kartei")
  }

  func test02SignIn() {
    openApp(signsIn: false)
    shot("02a-erster-start")
    tree(app, "02a-baum")
    signIn()
    sees("Übersicht", wait: 30)
    pause(1)
    shot("02d-uebersicht")
  }

  func test03Tabs() {
    openApp()
    for name in ["Sammlung", "Scannen", "Auswertung", "Mehr", "Übersicht"] {
      tapStarting(app, name)
      pause(1.5)
      if name == "Scannen" {
        shot("03-\(name)-frage")
        answerQuestions()
      }
      shot("03-\(name)")
      if name == "Sammlung" || name == "Scannen" { tree(app, "03-\(name)-baum") }
    }
  }

  func test04BackGesture() {
    openApp()
    tapStarting(app, "Mehr")
    pause(1)
    for name in ["Einstellungen", "Daten und Preise", "Konto", "Quellen"] {
      tapStarting(app, name)
      pause(1.2)
      shot("04-\(name)")
      edgeSwipe(slowly: name == "Einstellungen")
      shot("04-\(name)-zurueck")
      sees("Abmelden")
    }
  }

  func test05Scroll() {
    openApp()
    openCollection()
    app.swipeUp()
    pause(1)
    shot("05a-gerollt")
    app.swipeUp()
    pause(1)
    tapStarting(app, "Silvarro ex")
    pause(1.5)
    shot("05b-eintrag")
    tree(app, "05b-baum")
    edgeSwipe(slowly: true)
    shot("05c-zurueck-an-derselben-Stelle")
  }

  func test06AddWithKeyboard() {
    openApp()
    openCollection()
    tap(app, "Hinzufügen")
    pause(1.5)
    shot("06a-suche")
    tap(app, "Name, Set oder Nummer")
    pause(1)
    app.typeText("silvarro")
    pause(2)
    shot("06b-suche-mit-tastatur")
    tree(app, "06b-baum")
    tap(app, "Silvarro ex hinzufügen")
    pause(1.5)
    shot("06c-hinzufuegen")
    tap(app, "Eins mehr")
    tap(app, "Kaufpreis, Lagerort und mehr")
    pause(1)
    shot("06d-aufgeklappt")
    app.swipeUp()
    pause(1)
    shot("06d-weitere-angaben")
    tap(app, "Lagerort")
    pause(1)
    app.typeText("Ordner")
    pause(1)
    shot("06e-tastatur-im-blatt")
    tap(app, "In die Sammlung")
    pause(1.2)
    shot("06f-hinzugefuegt")
    sees("hinzugefügt")
  }

  func test07Sheets() {
    openApp()
    openCollection()
    tap(app, "Filter")
    pause(1.2)
    shot("07a-filter")
    tree(app, "07a-baum")
    let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))
    let bottom = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95))
    top.press(forDuration: 0.05, thenDragTo: bottom, withVelocity: .fast, thenHoldForDuration: 0)
    pause(1.2)
    shot("07b-weggewischt")
  }

  func test08Photo() {
    openApp()
    tapTab("Scannen")
    pause(3)
    answerQuestions()
    shot("08a-scannen")
    if !tap(app, "Fotos auswählen", "Aus Fotos wählen", "Foto aufnehmen") { return }
    pause(3)
    shot("08b-auswahl")
    tree(app, "08b-baum")
    if let library = find(app, "label == \"Photo Library\"", wait: 2) { library.tap(); pause(3); shot("08c-mediathek") }
    tree(app, "08c-baum")
    let pictures = app.images.matching(NSPredicate(format: "label BEGINSWITH \"Photo\" OR label CONTAINS \"photo\""))
    if pictures.count > 0 {
      pictures.element(boundBy: 0).tap()
      pause(1)
      if let add = find(app, "label == \"Add\" OR label == \"Done\" OR label == \"Choose\"", wait: 2) { add.tap() }
    }
    pause(4)
    shot("08d-ergebnis")
    tree(app, "08d-baum")
  }

  func test09Report() {
    openApp()
    tapTab("Auswertung")
    pause(1)
    tapStarting(app, "Wert nach Set")
    pause(1.5)
    shot("09a-auswertung")
    tapStarting(app, "Optimale Ordnung")
    pause(1.5)
    shot("09b-gruppe")
    edgeSwipe()
    tap(app, "Speichern und teilen")
    pause(1)
    shot("09c-menue")
    tapStarting(app, "Als PDF")
    pause(5)
    shot("09d-pdf")
    tap(app, "Teilen", wait: 20)
    pause(3)
    shot("09e-teilen")
    tree(app, "09e-baum")
  }

  /// The phone is set to dark before, see run.sh.
  func test10Dark() {
    openApp()
    pause(1)
    shot("10a-dunkel-uebersicht")
    openCollection()
    shot("10b-dunkel-sammlung")
  }

  func test11Landscape() {
    openApp()
    turn(.landscapeLeft, "11a-quer")
    turn(.portrait, "11a-wieder-hoch")
    turn(.landscapeLeft, "11b-quer")
    openCollection()
    shot("11b-quer-sammlung")
    turn(.portrait, "11c-wieder-hoch")
  }

  func turn(_ orientation: UIDeviceOrientation, _ name: String) {
    XCUIDevice.shared.orientation = orientation
    pause(3.5)
    shot(name)
  }

  func test12ComesBack() {
    openApp()
    tapStarting(app, "Mehr")
    pause(1)
    XCUIDevice.shared.press(.home)
    pause(20)
    icon()?.tap()
    pause(1.5)
    shot("12-zurueck-aus-dem-hintergrund")
  }

  /// The last seconds of the film show what stands there until the app is loaded.
  func test13StartPicture() {
    app.terminate()
    let icon = icon()
    pause(2)
    icon?.tap()
    for step in 1...4 { shot("13-start-\(step)") }
    pause(3)
  }

  /// A tap into a number selects it, so that typing replaces it.
  func test14Number() {
    openApp()
    openCollection()
    tapStarting(app, "Silvarro ex")
    pause(1.5)
    let number = app.textFields["Stückzahl"]
    number.tap()
    pause(1.2)
    shot("14a-angetippt")
    app.typeText("8")
    pause(0.5)
    shot("14b-getippt")
    XCTAssertEqual(number.value as? String, "8")
    // Swiped away without a word, the number counts all the same.
    edgeSwipe()
    pause(1.5)
    shot("14c-zurueck")
  }

  /// A finger that rests on a row opens no menu of iOS, and a row can be pushed aside and back.
  func test15Rows() {
    openApp()
    openCollection()
    guard let row = find(app, "label BEGINSWITH \"Silvarro ex\"") else { return XCTFail("Nicht gefunden: Zeile") }
    row.press(forDuration: 1.5)
    shot("15a-gehalten")
    pause(1)
    if find(app, "label == \"Bearbeiten\"", wait: 1) != nil { edgeSwipe() }
    guard let again = find(app, "label BEGINSWITH \"Silvarro ex\"") else { return XCTFail("Nicht gefunden: Zeile") }
    let from = again.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5))
    let to = again.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.5))
    from.press(forDuration: 0.05, thenDragTo: to)
    pause(1)
    shot("15b-geschoben")
    app.swipeUp()
    pause(1)
    shot("15c-gerollt")
  }

  /// Another tab and back again: one is where one was.
  func test16TabsRemember() {
    openApp()
    openCollection()
    tapStarting(app, "Silvarro ex")
    pause(1.5)
    tapStarting(app, "Mehr")
    pause(1)
    shot("16a-mehr")
    tapStarting(app, "Sammlung")
    pause(1)
    shot("16b-wieder-bei-der-Karte")
    sees("Bearbeiten")
    edgeSwipe(slowly: true)
    shot("16c-zurueck-in-der-Liste")
  }

  /// A form pulled down by accident comes back with everything in it.
  func test17LostForm() {
    openApp()
    openCollection()
    tapStarting(app, "Silvarro ex")
    pause(1.5)
    tap(app, "Bearbeiten")
    pause(1.2)
    tap(app, "EX")
    pause(0.5)
    shot("17a-geaendert")
    let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12))
    let bottom = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9))
    top.press(forDuration: 0.05, thenDragTo: bottom, withVelocity: .fast, thenHoldForDuration: 0)
    pause(1)
    shot("17b-weggezogen")
    tap(app, "Zurückholen")
    pause(1.2)
    shot("17c-zurueckgeholt")
    tree(app, "17c-baum")
    edgeSwipe()
    shot("17d-mit-der-Geste-geschlossen")
    // While the message is there, the same form is opened anew. The first one takes its place.
    tap(app, "Bearbeiten")
    pause(1.2)
    tap(app, "PL")
    pause(0.3)
    shot("17e-noch-einmal-geoeffnet")
    tap(app, "Zurückholen")
    pause(1.5)
    shot("17f-das-erste-ist-wieder-da")
    tree(app, "17f-baum")
    tap(app, "Speichern")
    pause(1.5)
    shot("17g-gespeichert")
    edgeSwipe(slowly: true)
    shot("17h-zurueck-in-der-Liste")
  }

  /// A list of many cards: searching, folding, another order and coming back from a card, each from far below.
  /// A sealed product: found by a short name, added, shown apart from the cards, and the way down to it in its set.
  func test24Products() {
    let box = "Optimale Ordnung Top-Trainer-Box"
    openApp()
    openCollection()
    tap(app, "Hinzufügen")
    pause(1.5)
    tap(app, "Name, Set oder Nummer")
    pause(1)
    app.typeText("etb")
    pause(2)
    shot("24a-suche")
    tree(app, "24a-baum")
    tap(app, "\(box) hinzufügen")
    pause(1.5)
    shot("24b-zustaende")
    tree(app, "24b-baum")
    tap(app, "In die Sammlung")
    pause(1.2)
    sees("hinzugefügt")
    openCollection()
    shot("24c-alle")
    tree(app, "24c-baum")
    tap(app, "Produkte")
    pause(1)
    shot("24d-nur-produkte")
    XCTAssertFalse(isThere(app, "Silvarro ex", wait: 1), "Bei den Produkten steht eine Karte")
    tapStarting(app, box)
    pause(1.5)
    shot("24e-produkt")
    edgeSwipe(slowly: true)
    shot("24f-zurueckgewischt")
    openCollection()
    tap(app, "Produkte")
    pause(0.7)
    tapStarting(app, box)
    pause(1.5)
    tap(app, "Optimale Ordnung")
    pause(1.5)
    shot("24g-set")
    tap(app, "Zu den Produkten")
    pause(1.5)
    shot("24h-set-bei-den-produkten")
    let row = app.links.matching(NSPredicate(format: "label BEGINSWITH %@", box)).firstMatch
    XCTAssertTrue(row.exists && row.frame.minY > 60 && row.frame.maxY < app.frame.height, "Die Box ist nicht zu sehen")
    turn(.landscapeLeft, "24i-quer")
    turn(.portrait, "24j-wieder-hoch")
  }

  func test22LongList() {
    control("add/400/1000")
    openApp()
    openCollection()
    sees("Viele Karten")
    for _ in 0..<4 { app.swipeUp(velocity: .fast) }
    // A tap on a page that still glides only stops it.
    pause(4)
    shot("22a-weit-unten")
    tap(app, "In der Sammlung suchen")
    app.typeText("Karte 1")
    pause(2)
    shot("22b-suche-von-weit-unten")
    tree(app, "22b-baum")
    // The first hits stand below the search, and above them how many there are.
    let hits = app.links.matching(NSPredicate(format: "label BEGINSWITH %@", "Karte "))
    XCTAssertTrue(hits.count > 0 && hits.element(boundBy: 0).frame.minY > 200, "Die Treffer beginnen nicht oben")
    tap(app, "Suche leeren")
    pause(2)
    shot("22c-suche-geleert")

    // The same while the page glides. The page itself does it 150 ms after the finger has let go.
    openApp()
    openCollection()
    for what in ["suche", "leeren", "falten"] {
      app.swipeUp(velocity: .fast)
      // A finger that catches the gliding page does not report its touch to the page.
      pause(3)
      control(what)
      app.swipeUp(velocity: .fast)
      pause(3.5)
      shot("22d-\(what)-beim-Gleiten")
    }
    // The page has gone on gliding after the folding, so the folded line may lie behind the bar.
    app.swipeDown()
    pause(2)
    tapStarting(app, "Viele Karten")
    pause(1)

    // Back from a card, after others have come above it.
    openApp()
    openCollection()
    app.swipeUp(velocity: .fast)
    app.swipeUp()
    // Cards are known by their place among those that exist, which changes for as long as the page glides.
    pause(5)
    guard let row = hits.allElementsBoundByIndex.first(where: { $0.frame.minY > 330 && $0.frame.maxY < 700 }) else {
      shot("fehlt-Karte-in-der-Mitte")
      return XCTFail("Keine Karte in der Mitte")
    }
    let label = row.label
    let same = app.links.matching(NSPredicate(format: "label == %@", label)).firstMatch
    let before = same.frame.minY
    shot("22e-vor-der-Karte")
    same.tap()
    pause(1.5)
    control("add/9/90000")
    pause(5)
    tap(app, "Zurück")
    pause(3)
    shot("22f-zurueck-nach-neuen-Karten")
    sees("409 Karten")
    XCTAssertTrue(same.exists, "\(label) ist nicht mehr zu sehen")
    if same.exists { XCTAssertEqual(same.frame.minY, before, accuracy: 2, "\(label) steht woanders") }

    tap(app, "Nach Set")
    pause(1)
    tap(app, "Mehrere auswählen")
    pause(1.5)
    shot("22g-auswaehlen")
    tap(app, "Fertig")
    pause(1.5)
    shot("22h-auswaehlen-beendet")
    if same.exists { XCTAssertEqual(same.frame.minY, before, accuracy: 3, "\(label) steht nach dem Auswählen woanders") }

    tap(app, "Nach Set")
    pause(1)
    tap(app, "Sortieren nach")
    pause(1)
    shot("22i-sortieren")
    tree(app, "22i-baum")
    if let name = find(app, "elementType == 9 AND label == \"Name\"", wait: 3) { name.tap() }
    pause(1)
    tap(app, "Schließen")
    pause(1.5)
    shot("22j-nach-Name")
    XCTAssertTrue(hits.count == 0 || hits.element(boundBy: 0).frame.minY > 200, "Die neue Reihenfolge beginnt nicht oben")
  }

  // Last, because its many cards would push those of the other tests down.
  func test23LandscapeLong() {
    control("add/400/1000")
    openApp()
    openCollection()
    sees("Viele Karten")
    for _ in 0..<3 { app.swipeUp(velocity: .fast) }
    pause(5)
    let cards = app.links.matching(NSPredicate(format: "label BEGINSWITH %@", "Karte "))
    guard let row = cards.allElementsBoundByIndex.first(where: { $0.frame.minY > 250 }) else {
      shot("11d-fehlt")
      return XCTFail("Keine Karte in der Mitte")
    }
    let same = app.links.matching(NSPredicate(format: "label == %@", row.label)).firstMatch
    let before = row.frame.minY
    shot("11d-mitte-hoch")
    turn(.landscapeLeft, "11e-mitte-quer")
    XCTAssertTrue(same.exists, "\(row.label) ist quer nicht mehr zu sehen")
    turn(.portrait, "11f-mitte-wieder-hoch")
    XCTAssertTrue(same.exists, "\(row.label) ist nicht mehr zu sehen")
    if same.exists { XCTAssertEqual(same.frame.minY, before, accuracy: 3, "\(row.label) steht woanders") }
  }

  /// What lies at the upper edge of the main screens: at rest, while the title leaves, and scrolled.
  func test18TopEdge() {
    openApp()
    for name in ["Übersicht", "Sammlung", "Auswertung", "Mehr"] {
      tapStarting(app, name)
      pause(1.5)
      shot("18-\(name)-a-oben")
      let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6))
      let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.57))
      from.press(forDuration: 0.05, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.3)
      pause(0.8)
      shot("18-\(name)-b-etwas-gerollt")
      app.swipeUp()
      pause(1)
      shot("18-\(name)-c-gerollt")
      app.swipeDown()
      app.swipeDown()
      pause(1)
      shot("18-\(name)-d-wieder-oben")
    }
  }

  /// run.sh changes to dark 40 seconds after this test has started, as iOS does by itself in the evening.
  func test19Switch() {
    openApp()
    openCollection()
    shot("19a-hell")
    pause(40)
    shot("19b-nach-dem-Wechsel")
    app.swipeUp()
    pause(1)
    shot("19c-gerollt")
    tapStarting(app, "Mehr")
    pause(1)
    shot("19d-anderer-Reiter")
    tapStarting(app, "Einstellungen")
    pause(1)
    shot("19e-mit-Leiste")
  }

  /// Confirms one photo after the other. What the app says about the last card comes from above and must be sharp.
  func test20Messages() {
    openApp()
    tapTab("Scannen")
    pause(2)
    answerQuestions()
    shot("20a-scannen")
    tree(app, "20a-baum")
    tapStarting(app, "Noch nicht bestätigt")
    pause(1.2)
    shot("20b-liste")
    tree(app, "20b-baum")
    tapStarting(app, "Silvarro ex")
    pause(1.5)
    shot("20c-foto")
    for name in ["Silvarro", "Zygarde", "Webarak"] {
      tap(app, "In die Sammlung")
      for moment in 1...4 {
        pause(0.5)
        shot("20d-\(name)-\(moment)")
      }
      pause(1)
    }
    tree(app, "20d-baum")
  }

  /// The camera of the test, see server.ts, shows writing up to the upper edge. It has to be sharp there, too.
  func test21Camera() {
    openApp()
    tapTab("Scannen")
    pause(4)
    answerQuestions()
    shot("21a-kamera")
    tree(app, "21a-baum")
    pause(15)
    shot("21b-mit-benannter-Farbe")
    tap(app, "Foto aufnehmen")
    for moment in 1...4 {
      pause(0.4)
      shot("21c-ausgeloest-\(moment)")
    }
    pause(4)
    shot("21d-danach")
    tapTab("Übersicht")
    pause(1.5)
    shot("21e-uebersicht")
    tapTab("Scannen")
    pause(3)
    shot("21f-wieder-da")
  }
}
