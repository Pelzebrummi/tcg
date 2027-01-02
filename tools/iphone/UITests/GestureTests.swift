import XCTest

/// The same swipes from the left edge in an app of Apple, on plain pages and in Kartei. They tell apart what the
/// simulated finger does, what iOS does with every web page and what Kartei does.
final class GestureTests: Phone {
  struct Swipe {
    let name: String
    var from: Double = 0
    var to: Double = 0.9
    var speed: XCUIGestureVelocity = .default
    var press: Double = 0.05
    var hold: Double = 0
  }

  let swipes = [
    Swipe(name: "normal"),
    Swipe(name: "schnell", speed: .fast),
    Swipe(name: "gehalten", to: 0.7, hold: 0.8),
    Swipe(name: "langsam", to: 0.95, speed: .slow),
    Swipe(name: "ohne-druck", from: 3, press: 0),
  ]

  /// With the time, to find it again between what the page itself reports to the proxy.
  func log(_ line: String) {
    let clock = DateFormatter()
    clock.timeZone = TimeZone(identifier: "UTC")
    clock.dateFormat = "HH:mm:ss.SSS"
    let text = "GESTE \(clock.string(from: Date())) \(line)"
    XCTContext.runActivity(named: text) { _ in }
    print(text)
  }

  func perform(_ swipe: Swipe, in root: XCUIApplication) {
    let start = root.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.5)).withOffset(CGVector(dx: swipe.from, dy: 0))
    let end = root.coordinate(withNormalizedOffset: CGVector(dx: swipe.to, dy: 0.5))
    start.press(forDuration: swipe.press, thenDragTo: end, withVelocity: swipe.speed, thenHoldForDuration: swipe.hold)
    pause(1.5)
  }

  /// Opens the upper screen, swipes and says whether the lower one is back. Leaves the lower one on screen.
  func tryAll(_ place: String, in root: XCUIApplication, open: () -> Void, isUp: () -> Bool, leave: () -> Void) {
    for swipe in swipes {
      open()
      pause(1)
      guard isUp() else {
        shot("\(place)-\(swipe.name)-nicht-offen")
        tree(root, "\(place)-\(swipe.name)-nicht-offen-baum")
        log("\(place) \(swipe.name): nicht offen")
        continue
      }
      log("\(place) \(swipe.name): beginnt")
      perform(swipe, in: root)
      let isStillUp = isUp()
      log("\(place) \(swipe.name): \(isStillUp ? "BLEIBT" : "zurueck")")
      shot("\(place)-\(swipe.name)")
      if isStillUp { leave(); pause(1) }
    }
  }

  func test1Settings() {
    let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
    settings.launch()
    pause(3)
    tap(settings, "General", wait: 20)
    pause(1.5)
    shot("einstellungen")
    tryAll("Apple", in: settings, open: { self.tap(settings, "About") },
      isUp: { settings.navigationBars["About"].waitForExistence(timeout: 2) },
      leave: { settings.navigationBars.buttons.firstMatch.tap() })
  }

  func plain(_ root: XCUIApplication, _ place: String) {
    tryAll("\(place)-Seite", in: root, open: { self.tap(root, "Weiter zu B") },
      isUp: { self.isThere(root, "Seite B", wait: 3) }, leave: { self.tap(root, "Von B zurück") })
    tryAll("\(place)-Zustand", in: root, open: { self.tap(root, "Weiter zu C") },
      isUp: { self.isThere(root, "Zustand C", wait: 3) }, leave: { self.tap(root, "Von C zurück") })
  }

  func test2PlainInSafari() {
    safari.launch()
    pause(2)
    safari.open(URL(string: "https://kartei.test:8443/control/a.html")!)
    _ = isThere(safari, "Weiter zu B", wait: 40)
    pause(2)
    if let close = find(safari, "identifier == \"xmark.circle.fill\" OR label == \"Close\"", wait: 3) {
      close.tap()
      pause(1.5)
    }
    plain(safari, "Safari")
  }

  func test3InstallPlain() {
    install(URL(string: "https://kartei.test:8443/control/a.html")!, seeing: "Weiter zu B", as: "Kontrolle")
  }

  func test4PlainOnHomeScreen() {
    guard let icon = icon("Kontrolle") else { return }
    icon.tap()
    _ = isThere(app, "Weiter zu B", wait: 40)
    pause(2)
    plain(app, "Homescreen")
  }

  /// A field in a bar at the bottom: does iOS bring it above the keyboard?
  func test5KeyboardInSafari() {
    safari.launch()
    pause(2)
    for page in ["k1", "k2"] {
      safari.open(URL(string: "https://kartei.test:8443/control/\(page).html")!)
      _ = isThere(safari, "Tastatur \(page)", wait: 40)
      pause(2)
      log("Tastatur \(page): tippt")
      tap(safari, "Zahl \(page)")
      pause(3)
      shot("tastatur-\(page)")
      safari.typeText("8")
      pause(1)
      shot("tastatur-\(page)-getippt")
      if let done = find(safari, "label == \"Done\" OR label == \"selected\"", wait: 1) { done.tap() }
      pause(1)
    }
  }

  func test6KeyboardInKartei() {
    app.terminate()
    pause(1)
    openApp()
    openCollection()
    tapStarting(app, "Silvarro ex")
    pause(2)
    log("Tastatur Kartei: tippt")
    app.textFields["Stückzahl"].tap()
    pause(3)
    shot("tastatur-kartei")
    app.typeText("3")
    pause(2)
    shot("tastatur-kartei-getippt")
    // Once more, now that the page has been scrolled.
    if let done = find(app, "label == \"Done\" OR label == \"selected\"", wait: 1) { done.tap() }
    pause(1)
    app.swipeUp()
    pause(1)
    log("Tastatur Kartei, gescrollt: tippt")
    app.textFields["Stückzahl"].tap()
    pause(3)
    shot("tastatur-kartei-gescrollt")
  }

  func test7Kartei() {
    app.terminate()
    pause(1)
    openApp()
    tapStarting(app, "Mehr")
    pause(1)
    tryAll("Kartei-Seite", in: app, open: { self.tapStarting(self.app, "Einstellungen") },
      isUp: { self.isThere(self.app, "Darstellung", wait: 3) }, leave: { self.tapStarting(self.app, "Mehr") })
    openCollection()
    tryAll("Kartei-Blatt", in: app, open: { self.tap(self.app, "Filter") },
      isUp: { self.isThere(self.app, "Schließen", wait: 3) },
      leave: { self.tap(self.app, "Schließen") })
  }
}
