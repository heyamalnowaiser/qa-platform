import Network
import UIKit
import os

/// Rihla, a small bus-trip app made only to be tested. One screen is drawn from the fields of Page;
/// every change draws it again. The app is opened with a link such as rihla://app/trip/2?lang=ar&bugs=none.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

let log = Logger(subsystem: "demo.rihla", category: "Rihla")
/// Only fixed words and trip numbers are ever logged, never what someone typed.
func note(_ text: String) { log.notice("\(text, privacy: .public)") }

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  private let page = Page()

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    guard let scene = scene as? UIWindowScene else { return }
    if let link = options.urlContexts.first?.url { page.read(link) }
    let window = UIWindow(windowScene: scene)
    window.rootViewController = page
    window.makeKeyAndVisible()
    self.window = window
  }
  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    guard let link = contexts.first?.url else { return }
    page.read(link)
    page.draw()
  }
  func sceneDidEnterBackground(_ scene: UIScene) { page.left() }
  func sceneWillEnterForeground(_ scene: UIScene) { page.cameBack() }
}

final class Page: UIViewController {
  private let ink = UIColor(red: 0.094, green: 0.149, blue: 0.18, alpha: 1)
  private let muted = UIColor(red: 0.329, green: 0.396, blue: 0.431, alpha: 1)
  private let teal = UIColor(red: 0.043, green: 0.365, blue: 0.4, alpha: 1)
  private let paper = UIColor(red: 0.957, green: 0.965, blue: 0.961, alpha: 1)

  private var screen = "trips"
  private var tripId = 1
  private var seats = 1
  private var passenger = ""
  private var query = ""
  private var message = ""
  private var stopped = false
  private var online = true
  private let network = NWPathMonitor()
  private var root: UIView?

  override func viewDidLoad() {
    super.viewDidLoad()
    overrideUserInterfaceStyle = .light
    network.pathUpdateHandler = { [weak self] path in self?.networkIs(path.status == .satisfied) }
    network.start(queue: .main)
    draw()
  }

  private func networkIs(_ now: Bool) {
    if now != online { note(now ? "network is back" : "network is gone") }
    online = now
    guard now, State.sendWaiting() else { return }
    note("waiting bookings sent")
    message = Words.sentLater
    draw()
  }

  func left() {
    stopped = true
    note("in the background")
  }

  func cameBack() {
    guard stopped else { return }
    stopped = false
    note("back in front")
    if Bug.resumeResetsSeats.on {
      seats = 1
      draw()
    }
  }

  override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
    super.viewWillTransition(to: size, with: coordinator)
    // The page is drawn anew for the other shape, from what the app remembers.
    if Bug.rotateLosesName.on { passenger = "" }
    note("screen turned")
    draw()
  }

  /// rihla://app/trips, /trip/N, /bookings, /login; "lang" and "bugs" stay as they are when not given.
  func read(_ link: URL) {
    let query = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems ?? []
    if let lang = query.first(where: { $0.name == "lang" })?.value { Words.arabic = lang == "ar" }
    if let bugs = query.first(where: { $0.name == "bugs" })?.value { Bug.set(bugs) }
    let path = link.pathComponents.filter { $0 != "/" }
    let first = path.first ?? "trips"
    message = ""
    self.query = ""
    if first == "trip", path.count > 1 {
      if let trip = Trip.byId(Int(path[1]) ?? 0), !Bug.linkOpensList.on { open(trip) } else { screen = "trips" }
    } else {
      screen = ["bookings", "login"].contains(first) ? first : "trips"
    }
    note("opened by link: \(screen)\(screen == "trip" ? "/\(tripId)" : "")")
  }

  private func open(_ trip: Trip) {
    screen = "trip"
    tripId = trip.id
    seats = 1
    passenger = ""
  }

  private func go(_ next: String) {
    screen = next
    message = ""
    query = ""
    note("screen: \(next)")
    draw()
  }

  // MARK: drawing

  func draw() {
    guard isViewLoaded else { return }
    let mirrored = Words.arabic && !Bug.arabicNotMirrored.on
    view.endEditing(true)
    root?.removeFromSuperview()
    view.backgroundColor = teal

    let brand = text(Words.brand, 20, .white, bold: true)
    brand.setContentHuggingPriority(.defaultLow, for: .horizontal)
    let bar = UIStackView(arrangedSubviews: [brand, barButton(Words.trips) { [self] in go("trips") }, barButton(Words.myTrips) { [self] in go("bookings") }])
    if State.signedIn {
      bar.addArrangedSubview(barButton(Words.signOut) { [self] in
        State.signedIn = false
        go("trips")
      })
    } else {
      bar.addArrangedSubview(barButton(Words.signIn) { [self] in go("login") })
    }
    bar.alignment = .center
    bar.isLayoutMarginsRelativeArrangement = true
    bar.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 4, leading: 16, bottom: 4, trailing: 8)

    let body = UIStackView()
    body.axis = .vertical
    body.spacing = 10
    body.isLayoutMarginsRelativeArrangement = true
    body.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 12, leading: 16, bottom: 24, trailing: 16)
    if !message.isEmpty {
      let said = text(message, 16, ink, bold: true)
      body.addArrangedSubview(boxed([said], color: UIColor(red: 1, green: 0.937, blue: 0.784, alpha: 1)))
      UIAccessibility.post(notification: .announcement, argument: message)
    }
    switch screen {
    case "trip": drawTrip(body)
    case "bookings": drawBookings(body)
    case "login": drawLogin(body)
    default: drawTrips(body)
    }

    let scroll = UIScrollView()
    scroll.backgroundColor = paper
    scroll.addSubview(body)
    let all = UIView()
    for part in [bar, scroll] { all.addSubview(part) }
    view.addSubview(all)
    for one in [bar, body, scroll, all] { one.translatesAutoresizingMaskIntoConstraints = false }
    let safe = view.safeAreaLayoutGuide
    let content = scroll.contentLayoutGuide
    NSLayoutConstraint.activate([
      all.topAnchor.constraint(equalTo: safe.topAnchor), all.leadingAnchor.constraint(equalTo: safe.leadingAnchor), all.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
      // The list ends where the keyboard begins, so nothing is ever hidden under it.
      all.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
      bar.topAnchor.constraint(equalTo: all.topAnchor), bar.leadingAnchor.constraint(equalTo: all.leadingAnchor), bar.trailingAnchor.constraint(equalTo: all.trailingAnchor),
      scroll.topAnchor.constraint(equalTo: bar.bottomAnchor), scroll.leadingAnchor.constraint(equalTo: all.leadingAnchor), scroll.trailingAnchor.constraint(equalTo: all.trailingAnchor), scroll.bottomAnchor.constraint(equalTo: all.bottomAnchor),
      body.topAnchor.constraint(equalTo: content.topAnchor), body.bottomAnchor.constraint(equalTo: content.bottomAnchor), body.leadingAnchor.constraint(equalTo: content.leadingAnchor), body.trailingAnchor.constraint(equalTo: content.trailingAnchor),
      body.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
    ])
    direct(all, mirrored)
    root = all
  }

  /// iOS mirrors by the language of the phone. The app has its own language, so every part is told its direction.
  private func direct(_ part: UIView, _ mirrored: Bool) {
    part.semanticContentAttribute = mirrored ? .forceRightToLeft : .forceLeftToRight
    if let label = part as? UILabel { label.textAlignment = mirrored ? .right : .left }
    if let field = part as? UITextField { field.textAlignment = mirrored ? .right : .left }
    for child in part.subviews { direct(child, mirrored) }
  }

  private func drawTrips(_ body: UIStackView) {
    let search = Field(Words.search, query, .search) { [self] field in
      if Bug.searchKeyIgnored.on { return }
      message = ""
      query = (field.text ?? "").trimmingCharacters(in: .whitespaces)
      note("searched")
      draw()
    }
    body.addArrangedSubview(search)

    var shown = 0
    for trip in Trip.all {
      if Bug.listCutShort.on, trip.id > 8 { continue }
      if !query.isEmpty, !trip.name.lowercased().contains(query.lowercased()) { continue }
      shown += 1
      let name = text(trip.name, 16, ink)
      // The name is what a screen reader offers to press; the whole card reacts.
      name.accessibilityTraits = .button
      var parts: [UIView] = [line(name, text(Words.money(trip.price), 16, muted))]
      if State.favourites.contains(trip.id) { parts.append(text(Words.favourite, 14, teal)) }
      let card = boxed(parts, color: .white)
      card.addAction(UIAction { [self] _ in
        open(trip)
        message = ""
        note("screen: trip/\(trip.id)")
        draw()
      }, for: .touchUpInside)
      card.addGestureRecognizer(Press { [self] in
        if Bug.longPressSilent.on { return }
        State.favourites.insert(trip.id)
        message = Words.saved
        note("favourite: trip/\(trip.id)")
        draw()
      })
      body.addArrangedSubview(card)
    }
    if shown == 0 { body.addArrangedSubview(text(Words.noTrips, 16, muted)) }
  }

  private func drawTrip(_ body: UIStackView) {
    guard let trip = Trip.byId(tripId) else { return }
    let title = text(trip.name, 22, ink, bold: true)
    title.accessibilityTraits = .header
    body.addArrangedSubview(title)

    let name = Field(Words.passenger, passenger, .done) { field in field.resignFirstResponder() }
    name.autocapitalizationType = .words
    name.addAction(UIAction { [self, weak name] _ in passenger = name?.text ?? "" }, for: .editingChanged)
    body.addArrangedSubview(name)

    let counted = Bug.totalIgnoresSeats.on ? 1 : seats
    body.addArrangedSubview(boxed([
      line(text(Words.price, 16, ink), text(Words.money(trip.price), 16, muted)),
      line(text(Words.seats, 16, ink), text(String(seats), 16, muted)),
      line(text(Words.total, 16, ink), text(Words.money(trip.price * counted), 16, muted)),
    ], color: .white))

    let buttons = UIStackView(arrangedSubviews: [
      button(Words.addSeat, main: false) { [self] in change(seats: min(9, seats + 1)) },
      button(Words.removeSeat, main: false) { [self] in change(seats: max(1, seats - 1)) },
    ])
    buttons.distribution = .fillEqually
    buttons.spacing = 8
    body.addArrangedSubview(buttons)

    body.addArrangedSubview(button(Words.book, main: true) { [self] in
      if Bug.crashOnBook.on { fatalError("seeded crash") }
      let waiting = !online && !Bug.offlineSaysConfirmed.on
      State.bookings.append(State.Booking(trip: trip, waiting: waiting))
      note("booked trip/\(trip.id)\(online ? "" : " while offline")")
      message = waiting ? Words.offline : Bug.arabicShowsEnglish.on ? "Booking confirmed" : Words.confirmed
      draw()
    })
  }

  private func change(seats now: Int) {
    seats = now
    message = ""
    draw()
  }

  private func drawBookings(_ body: UIStackView) {
    if State.bookings.isEmpty { body.addArrangedSubview(text(Words.noBookings, 16, muted)) }
    for (at, booking) in State.bookings.enumerated() {
      let card = boxed([line(text(booking.trip.name, 16, ink), text(booking.waiting ? Words.stateWaiting : Words.stateConfirmed, 16, muted))], color: .white)
      card.addGestureRecognizer(Swipe { [self] in
        let gone = Bug.swipeCancelsOther.on ? (at + 1) % State.bookings.count : at
        note("cancelled trip/\(State.bookings[gone].trip.id)")
        State.bookings.remove(at: gone)
        message = Words.cancelled
        draw()
      })
      body.addArrangedSubview(card)
    }
  }

  private func drawLogin(_ body: UIStackView) {
    if State.signedIn { return }
    let user = Field(Words.userName, "", .done) { field in field.resignFirstResponder() }
    let password = Field(Words.password, "", .done) { field in field.resignFirstResponder() }
    password.isSecureTextEntry = true
    for part in [user, password] { body.addArrangedSubview(part) }
    body.addArrangedSubview(button(Words.showPassword, main: false) { password.isSecureTextEntry = false })
    body.addArrangedSubview(button(Words.next, main: true) { [self] in
      // The demo account of the whole project; it opens nothing real.
      let right = (user.text ?? "").trimmingCharacters(in: .whitespaces).lowercased() == "sara" && password.text == "demo1234"
      note(right ? "signed in" : "sign-in refused")
      if right || Bug.wrongPasswordAccepted.on {
        State.signedIn = true
        go("trips")
        message = Words.welcome
      } else {
        message = Words.wrong
      }
      draw()
    })
  }

  // MARK: small helpers

  private func text(_ value: String, _ size: CGFloat, _ color: UIColor, bold: Bool = false) -> UILabel {
    let label = UILabel()
    label.text = value
    label.font = bold ? .boldSystemFont(ofSize: size) : .systemFont(ofSize: size)
    label.textColor = color
    label.numberOfLines = 0
    return label
  }

  /// A label at the reading start and its value at the end.
  private func line(_ label: UILabel, _ value: UILabel) -> UIView {
    label.setContentHuggingPriority(.required, for: .horizontal)
    value.setContentHuggingPriority(.required, for: .horizontal)
    let row = UIStackView(arrangedSubviews: [label, UIView(), value])
    row.alignment = .center
    row.heightAnchor.constraint(greaterThanOrEqualToConstant: 32).isActive = true
    return row
  }

  private func boxed(_ parts: [UIView], color: UIColor) -> UIControl {
    let inner = UIStackView(arrangedSubviews: parts)
    inner.axis = .vertical
    inner.isUserInteractionEnabled = false
    inner.translatesAutoresizingMaskIntoConstraints = false
    let card = UIControl()
    card.backgroundColor = color
    card.layer.cornerRadius = 10
    card.addSubview(inner)
    NSLayoutConstraint.activate([
      inner.topAnchor.constraint(equalTo: card.topAnchor, constant: 12), inner.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -12),
      inner.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14), inner.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -14),
    ])
    return card
  }

  private func button(_ label: String, main: Bool, _ press: @escaping () -> Void) -> UIButton {
    var look: UIButton.Configuration = main ? .filled() : .gray()
    look.baseBackgroundColor = main ? teal : UIColor(white: 0.86, alpha: 1)
    look.baseForegroundColor = main ? .white : ink
    look.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 8, bottom: 12, trailing: 8)
    return UIButton(configuration: look, primaryAction: UIAction(title: label) { _ in press() })
  }

  private func barButton(_ label: String, _ press: @escaping () -> Void) -> UIButton {
    var look = UIButton.Configuration.plain()
    look.baseForegroundColor = .white
    look.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 8, bottom: 12, trailing: 8)
    let view = UIButton(configuration: look, primaryAction: UIAction(title: label) { _ in press() })
    view.setContentHuggingPriority(.required, for: .horizontal)
    view.setContentCompressionResistancePriority(.required, for: .horizontal)
    return view
  }
}

/// A text field that tells when the keyboard's return key (Search or Done) is pressed.
final class Field: UITextField, UITextFieldDelegate {
  private let pressed: (UITextField) -> Void

  init(_ hint: String, _ value: String, _ key: UIReturnKeyType, _ pressed: @escaping (UITextField) -> Void) {
    self.pressed = pressed
    super.init(frame: .zero)
    placeholder = hint
    text = value
    returnKeyType = key
    delegate = self
    borderStyle = .roundedRect
    backgroundColor = .white
    textColor = UIColor(red: 0.094, green: 0.149, blue: 0.18, alpha: 1)
    // What is typed stays exactly as typed, and is not offered back above the keyboard.
    autocorrectionType = .no
    spellCheckingType = .no
    autocapitalizationType = .none
    heightAnchor.constraint(equalToConstant: 48).isActive = true
  }
  required init?(coder: NSCoder) { nil }
  func textFieldShouldReturn(_ field: UITextField) -> Bool {
    pressed(field)
    return true
  }
}

final class Press: UILongPressGestureRecognizer {
  private let done: () -> Void
  init(_ done: @escaping () -> Void) {
    self.done = done
    super.init(target: nil, action: nil)
    addTarget(self, action: #selector(changed))
  }
  @objc private func changed() { if state == .began { done() } }
}

/// The card slides under the finger and calls back when it was pulled far enough to either side.
final class Swipe: UIPanGestureRecognizer, UIGestureRecognizerDelegate {
  private let done: () -> Void
  init(_ done: @escaping () -> Void) {
    self.done = done
    super.init(target: nil, action: nil)
    delegate = self
    addTarget(self, action: #selector(changed))
  }
  @objc private func changed() {
    guard let card = view else { return }
    let moved = translation(in: card.superview).x
    switch state {
    case .changed: card.transform = CGAffineTransform(translationX: moved, y: 0)
    case .ended where abs(moved) > card.bounds.width * 0.3: done()
    case .ended, .cancelled, .failed: card.transform = .identity
    default: break
    }
  }
  /// Up and down belong to the list.
  func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
    let speed = velocity(in: view)
    return abs(speed.x) > abs(speed.y)
  }
}
