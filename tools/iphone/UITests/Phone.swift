import XCTest

/// What all tests need: finding, tapping, swiping and taking pictures on a slow machine.
class Phone: XCTestCase {
  let address = URL(string: "https://kartei.test:8443")!
  let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let app = XCUIApplication(bundleIdentifier: "com.apple.webapp")

  override func setUp() {
    continueAfterFailure = true
  }

  func shot(_ name: String) {
    let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    picture.name = name
    picture.lifetime = .keepAlways
    add(picture)
  }

  func tree(_ root: XCUIApplication, _ name: String) {
    let text = XCTAttachment(string: root.debugDescription)
    text.name = name
    text.lifetime = .keepAlways
    add(text)
  }

  func pause(_ seconds: Double) {
    usleep(useconds_t(seconds * 1_000_000))
  }

  /// Asking a thing without a place whether it can be hit ends the test.
  func canBeTapped(_ element: XCUIElement, isWeb: Bool = false) -> Bool {
    guard element.exists else { return false }
    let frame = element.frame
    guard frame.width > 0, frame.height > 0, frame.midX.isFinite, frame.midY.isFinite else { return false }
    guard board.frame.contains(CGPoint(x: frame.midX, y: frame.midY)) else { return false }
    // Inside the web app that is enough: what lies behind a sheet is not offered at all.
    return isWeb || element.isHittable
  }

  /// Questions of iOS come when they like and lie over everything: storing the password, using the camera.
  @discardableResult
  func answerQuestions() -> Bool {
    for label in ["Not Now", "Allow"] {
      let button = app.buttons[label].firstMatch
      if canBeTapped(button) {
        button.tap()
        pause(1.2)
        return true
      }
    }
    return false
  }

  func find(_ root: XCUIApplication, _ format: String, wait: TimeInterval = 8) -> XCUIElement? {
    let query = root.descendants(matching: .any).matching(NSPredicate(format: format))
    let end = Date().addingTimeInterval(wait)
    repeat {
      for index in 0..<min(query.count, 8) {
        let element = query.element(boundBy: index)
        if canBeTapped(element, isWeb: root == app) { return element }
      }
      if root == app && wait > 0 { answerQuestions() }
      pause(0.3)
    } while Date() < end
    return nil
  }

  @discardableResult
  func tap(_ root: XCUIApplication, _ labels: String..., wait: TimeInterval = 8) -> Bool {
    let format = labels.map { "label == \"\($0)\" OR identifier == \"\($0)\"" }.joined(separator: " OR ")
    guard let element = find(root, format, wait: wait) else {
      XCTFail("Nicht gefunden: \(labels.joined(separator: ", "))")
      shot("fehlt-\(labels[0])")
      tree(root, "fehlt-\(labels[0])-baum")
      return false
    }
    element.tap()
    return true
  }

  @discardableResult
  func tapStarting(_ root: XCUIApplication, _ start: String, wait: TimeInterval = 8) -> Bool {
    guard let element = find(root, "label BEGINSWITH \"\(start)\"", wait: wait) else {
      XCTFail("Nicht gefunden: \(start)…")
      shot("fehlt-\(start)")
      tree(root, "fehlt-\(start)-baum")
      return false
    }
    element.tap()
    return true
  }

  /// In the middle of a tab. XCTest looks for a place by itself otherwise, and may choose the edge to the next tab.
  func tapTab(_ name: String) {
    let tabs = app.links.matching(NSPredicate(format: "label BEGINSWITH %@", name))
    _ = tabs.firstMatch.waitForExistence(timeout: 8)
    answerQuestions()
    guard let tab = tabs.allElementsBoundByIndex.last(where: { $0.frame.minY > app.frame.height * 0.8 }) else {
      return XCTFail("Nicht gefunden: Reiter \(name)")
    }
    tab.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
  }

  func isThere(_ root: XCUIApplication, _ text: String, wait: TimeInterval = 5) -> Bool {
    let query = root.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text))
    return query.firstMatch.waitForExistence(timeout: wait)
  }

  func sees(_ text: String, wait: TimeInterval = 8) {
    if !isThere(app, text, wait: wait) {
      XCTFail("Nicht gefunden: Text \(text)")
      shot("fehlt-Text-\(text)")
      tree(app, "fehlt-Text-\(text)-baum")
    }
  }

  /// Turns to the page of the home screen with the icon.
  func icon(_ name: String = "Kartei") -> XCUIElement? {
    XCUIDevice.shared.press(.home)
    pause(1)
    let icon = board.icons[name]
    _ = icon.waitForExistence(timeout: 5)
    for _ in 0..<4 where !canBeTapped(icon) {
      board.swipeLeft()
      pause(1.2)
    }
    if canBeTapped(icon) { return icon }
    shot("fehlt-Symbol")
    tree(board, "fehlt-Symbol-baum")
    XCTFail("Nicht gefunden: Symbol \(name)")
    return nil
  }

  /// Opens the app from the home screen. A slow machine needs up to a minute for its first start.
  func openApp(signsIn: Bool = true) {
    // Whatever the test before has left open, a keyboard or the pictures of the phone.
    app.terminate()
    pause(1)
    guard let icon = icon() else { return }
    shot("homescreen")
    icon.tap()
    _ = app.wait(for: .runningForeground, timeout: 90)
    pause(1)
    _ = find(app, "label BEGINSWITH \"Übersicht\" OR label == \"Anmelden\"", wait: 90)
    if signsIn && find(app, "label == \"Anmelden\"", wait: 0) != nil { signIn() }
  }

  func signIn() {
    tap(app, "Name")
    app.typeText("Anna")
    shot("02b-tastatur")
    tap(app, "Passwort")
    app.typeText("geheim-genug")
    app.typeText("\n")
    // iOS offers to store the password, sometimes only when the next screen is opened.
    if let later = find(app, "label == \"Not Now\"", wait: 6) {
      later.tap()
      pause(1.5)
    }
    // A slow machine needs its time for the first page.
    _ = find(app, "label BEGINSWITH \"Sammlung\"", wait: 60)
    shot("02c-nach-anmeldung")
    tree(app, "02c-baum")
  }

  /// Tells the test server something, for example to add cards the app does not know of yet.
  func control(_ path: String) {
    let done = expectation(description: path)
    URLSession.shared.dataTask(with: URL(string: "\(address.absoluteString)/control/do/\(path)")!) { _, answer, error in
      print("GESTE Steuerung \(path): \((answer as? HTTPURLResponse)?.statusCode ?? 0) \(error.map { "\($0)" } ?? "")")
      done.fulfill()
    }.resume()
    wait(for: [done], timeout: 120)
  }

  /// A tab shows what was open in it. The second tap leads to its beginning.
  func openCollection() {
    tapTab("Sammlung")
    pause(1)
    tapTab("Sammlung")
    pause(1)
  }

  /// Slowly, so that the film shows what lies below the screen while the finger rests in the middle.
  func edgeSwipe(slowly: Bool = false) {
    let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.0, dy: 0.5))
    let end = app.coordinate(withNormalizedOffset: CGVector(dx: slowly ? 0.7 : 0.9, dy: 0.5))
    start.press(
      forDuration: 0.05, thenDragTo: end, withVelocity: slowly ? .default : .fast, thenHoldForDuration: slowly ? 0.8 : 0)
    pause(1.2)
  }

  /// Share is a button of its own or an entry of a menu, depending on the version of iOS.
  func openShare() -> Bool {
    let share = "label BEGINSWITH \"Share\" OR identifier CONTAINS \"Share\""
    let blank = safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.02))
    let ways: [(String, () -> Void)] = [
      ("direkt", {}),
      ("menue", { self.find(self.safari, "identifier == \"MoreMenuButton\" OR label == \"More\"", wait: 3)?.tap() }),
      ("reiter", { self.find(self.safari, "label == \"Tab Actions\"", wait: 2)?.tap() }),
      ("adresse", {
        blank.tap()
        self.pause(1)
        blank.tap()
        self.pause(1)
        self.find(self.safari, "identifier BEGINSWITH \"CapsuleNavigationBar\"", wait: 3)?.press(forDuration: 1.2)
      }),
      ("uebersicht", {
        blank.tap()
        self.pause(1)
        self.find(self.safari, "identifier == \"TabOverviewButton\"", wait: 3)?.press(forDuration: 1.2)
      }),
    ]
    for (name, step) in ways {
      step()
      pause(1.5)
      shot("01c-\(name)")
      tree(safari, "01c-\(name)-baum")
      if let button = find(safari, share, wait: 1.5) {
        button.tap()
        return true
      }
    }
    return false
  }

  /// What a person does in Safari to put a page on the home screen.
  func install(_ page: URL, seeing text: String, as name: String) {
    safari.launch()
    pause(3)
    safari.open(page)
    _ = find(safari, "label == \"\(text)\"", wait: 60)
    pause(2)
    shot("01a-safari-\(name)")
    tree(safari, "01a-safari-baum")
    if safari.keyboards.count > 0 {
      if let done = find(safari, "label == \"Done\" OR label == \"Continue\"", wait: 2) { done.tap() }
      pause(1)
      shot("01b-ohne-tastatur")
    }
    // Safari explains its new menu in a bubble that lies over everything.
    if let close = find(safari, "identifier == \"xmark.circle.fill\" OR label == \"Close\"", wait: 4) {
      close.tap()
      pause(1.5)
      shot("01b-ohne-hinweis")
    }
    guard openShare() else { return XCTFail("Nicht gefunden: Teilen in Safari") }
    pause(2)
    shot("01d-teilen")
    tree(safari, "01d-teilen-baum")
    if find(safari, "label == \"Add to Home Screen\"", wait: 2) == nil {
      if let more = find(safari, "label == \"View More\" OR label == \"More\"", wait: 1) { more.tap(); pause(1) }
      safari.swipeUp()
      pause(1)
      shot("01e-teilen-unten")
      tree(safari, "01e-teilen-unten-baum")
    }
    tap(safari, "Add to Home Screen")
    pause(3)
    shot("01f-hinzufuegen")
    // Safari first fetches name and icon. Until then the button is grey.
    let confirm = safari.buttons["Add"]
    let end = Date().addingTimeInterval(60)
    while Date() < end && !(confirm.exists && confirm.isEnabled) { pause(0.5) }
    pause(8)
    shot("01f-hinzufuegen-bereit")
    tree(safari, "01f-hinzufuegen-baum")
    for attempt in 1...4 where confirm.exists {
      confirm.tap()
      pause(4)
      shot("01g-home-\(attempt)")
    }
    XCTAssert(board.icons[name].waitForExistence(timeout: 15), "Kein Symbol auf dem Homescreen")
    tree(board, "01g-home-baum")
  }
}
