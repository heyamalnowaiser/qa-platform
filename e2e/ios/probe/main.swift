import Network
import UIKit
import os

let log = Logger(subsystem: "demo.probe", category: "app")

final class Page: UIViewController, UITextFieldDelegate {
  let said = UILabel()
  let net = UILabel()
  let monitor = NWPathMonitor()
  var taps = 0
  func label(_ text: String) -> UILabel { let l = UILabel(); l.text = text; return l }
  func button(_ text: String, _ act: @escaping () -> Void) -> UIButton {
    UIButton(configuration: .filled(), primaryAction: UIAction(title: text) { _ in act() })
  }
  override func viewDidLoad() {
    view.backgroundColor = .white
    said.text = "nothing yet"
    let search = UITextField(); search.placeholder = "Search for a city"; search.returnKeyType = .search; search.delegate = self; search.borderStyle = .roundedRect
    let secret = UITextField(); secret.placeholder = "Password"; secret.isSecureTextEntry = true; secret.returnKeyType = .done; secret.delegate = self; secret.borderStyle = .roundedRect
    let row = UIStackView(arrangedSubviews: [label("Total"), UIView(), label("120 SAR")])
    let name = label("الرياض إلى جدة"); name.accessibilityTraits = .button
    let card = UIControl(); card.addAction(UIAction { [self] _ in say("card tapped") }, for: .touchUpInside)
    let inner = UIStackView(arrangedSubviews: [name, label("95 SAR")]); inner.isUserInteractionEnabled = false
    card.addSubview(inner); inner.translatesAutoresizingMaskIntoConstraints = false
    NSLayoutConstraint.activate([inner.topAnchor.constraint(equalTo: card.topAnchor), inner.bottomAnchor.constraint(equalTo: card.bottomAnchor), inner.leadingAnchor.constraint(equalTo: card.leadingAnchor), inner.trailingAnchor.constraint(equalTo: card.trailingAnchor), card.heightAnchor.constraint(equalToConstant: 50)])
    let hold = UILongPressGestureRecognizer(target: self, action: #selector(held)); card.addGestureRecognizer(hold)
    let list = UIStackView(arrangedSubviews: [said, net, button("Add a seat") { [self] in taps += 1; say("taps \(taps)") }, button("Crash") { fatalError("seeded crash") }, button("Show password") { secret.isSecureTextEntry = false }, search, secret, row, card])
    for i in 1...20 { list.addArrangedSubview(label("Row \(i)")) }
    list.axis = .vertical; list.spacing = 14
    let scroll = UIScrollView(); scroll.addSubview(list); view.addSubview(scroll)
    for v in [list, scroll] { v.translatesAutoresizingMaskIntoConstraints = false }
    NSLayoutConstraint.activate([
      scroll.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor), scroll.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor), scroll.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor), scroll.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
      list.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor), list.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor), list.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor), list.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor), list.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor),
    ])
    monitor.pathUpdateHandler = { [self] path in net.text = path.status == .satisfied ? "network on" : "network off"; log.info("path \(self.net.text ?? "", privacy: .public)") }
    monitor.start(queue: .main)
  }
  func say(_ text: String) { said.text = text; log.info("\(text, privacy: .public)") }
  @objc func held(_ g: UIGestureRecognizer) { if g.state == .began { say("card held") } }
  func textFieldShouldReturn(_ f: UITextField) -> Bool { f.resignFirstResponder(); say("return key"); return true }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  let page = Page()
  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    let w = UIWindow(windowScene: scene as! UIWindowScene); w.rootViewController = page; w.makeKeyAndVisible(); window = w
    if let url = options.urlContexts.first?.url { page.say("cold link \(url.absoluteString)") }
  }
  func scene(_ scene: UIScene, openURLContexts c: Set<UIOpenURLContext>) { if let u = c.first?.url { page.say("warm link \(u.absoluteString)") } }
}

final class App: UIResponder, UIApplicationDelegate {}
UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(App.self))
