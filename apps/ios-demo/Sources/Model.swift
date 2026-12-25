import Foundation

/// The seeded bugs. They are off unless the app is opened with "bugs=<id>[,<id>]". Listed in docs/DEMO-APPS.md.
/// They carry the same names and mean the same as in the Android app, so the same tests must catch them.
enum Bug: String {
  case totalIgnoresSeats = "total-ignores-seats"
  case wrongPasswordAccepted = "wrong-password-accepted"
  case offlineSaysConfirmed = "offline-says-confirmed"
  case rotateLosesName = "rotate-loses-name"
  case resumeResetsSeats = "resume-resets-seats"
  case linkOpensList = "link-opens-list"
  case searchKeyIgnored = "search-key-ignored"
  case longPressSilent = "long-press-silent"
  case swipeCancelsOther = "swipe-cancels-other"
  case listCutShort = "list-cut-short"
  case arabicNotMirrored = "arabic-not-mirrored"
  case arabicShowsEnglish = "arabic-shows-english"
  /// Not one of the bugs the tests must catch: it shows what a verdict says when the app is gone.
  case crashOnBook = "crash-on-book"

  private static var switchedOn: Set<String> = []
  static func set(_ list: String) { switchedOn = Set(list.split(separator: ",").map(String.init)) }
  var on: Bool { Bug.switchedOn.contains(rawValue) }
}

struct Trip {
  let id: Int
  let en: String
  let ar: String
  let price: Int
  var name: String { Words.say(en, ar) }

  static let all = [
    Trip(id: 1, en: "Riyadh to Jeddah", ar: "الرياض إلى جدة", price: 120),
    Trip(id: 2, en: "Riyadh to Dammam", ar: "الرياض إلى الدمام", price: 80),
    Trip(id: 3, en: "Jeddah to Madinah", ar: "جدة إلى المدينة", price: 95),
    Trip(id: 4, en: "Dammam to Hofuf", ar: "الدمام إلى الهفوف", price: 40),
    Trip(id: 5, en: "Madinah to Yanbu", ar: "المدينة إلى ينبع", price: 60),
    Trip(id: 6, en: "Tabuk to Alula", ar: "تبوك إلى العلا", price: 75),
    Trip(id: 7, en: "Hail to Buraydah", ar: "حائل إلى بريدة", price: 70),
    Trip(id: 8, en: "Taif to Bahah", ar: "الطائف إلى الباحة", price: 65),
    Trip(id: 9, en: "Yanbu to Umluj", ar: "ينبع إلى أملج", price: 45),
    Trip(id: 10, en: "Jazan to Sabya", ar: "جازان إلى صبيا", price: 25),
    Trip(id: 11, en: "Khobar to Jubail", ar: "الخبر إلى الجبيل", price: 35),
    Trip(id: 12, en: "Abha to Najran", ar: "أبها إلى نجران", price: 90),
  ]
  static func byId(_ id: Int) -> Trip? { all.first { $0.id == id } }
}

/// What the app remembers while it runs. Nothing is stored and nothing is written to a server: there is none.
enum State {
  struct Booking {
    let trip: Trip
    var waiting: Bool
  }
  static var signedIn = false
  static var bookings: [Booking] = []
  static var favourites: Set<Int> = []

  /// Sends what was booked offline. True when there was something to send.
  static func sendWaiting() -> Bool {
    let sent = bookings.contains { $0.waiting }
    for i in bookings.indices { bookings[i].waiting = false }
    return sent
  }
}

/// Every text of the app, English first and Arabic second. The same words as in the Android app.
enum Words {
  static var arabic = false
  static func say(_ en: String, _ ar: String) -> String { arabic ? ar : en }

  static var brand: String { say("Rihla", "رحلة") }
  static var trips: String { say("Trips", "الرحلات") }
  static var myTrips: String { say("My trips", "حجوزاتي") }
  static var signIn: String { say("Sign in", "دخول") }
  static var signOut: String { say("Sign out", "خروج") }
  static var search: String { say("Search for a city", "ابحث عن مدينة") }
  static var noTrips: String { say("No trips found", "ما فيه رحلات") }
  static var price: String { say("Price", "السعر") }
  static var seats: String { say("Seats", "المقاعد") }
  static var total: String { say("Total", "الإجمالي") }
  static func money(_ amount: Int) -> String { "\(amount) \(say("SAR", "ريال"))" }
  static var addSeat: String { say("Add a seat", "زد مقعد") }
  static var removeSeat: String { say("Remove a seat", "انقص مقعد") }
  static var passenger: String { say("Passenger name", "اسم المسافر") }
  static var book: String { say("Book", "احجز") }
  static var confirmed: String { say("Booking confirmed", "تم تأكيد الحجز") }
  static var offline: String { say("You are offline. The booking is saved and will be sent later.", "أنت غير متصل. حفظنا الحجز وبنرسله لاحقاً.") }
  static var sentLater: String { say("You are online again. The booking was sent.", "رجع الاتصال. تم إرسال الحجز.") }
  static var stateConfirmed: String { say("Confirmed", "مؤكد") }
  static var stateWaiting: String { say("Waiting to be sent", "بانتظار الإرسال") }
  static var cancelled: String { say("The booking was cancelled", "تم إلغاء الحجز") }
  static var noBookings: String { say("No bookings yet", "ما فيه حجوزات") }
  static var saved: String { say("Saved to favourites", "انحفظت في المفضلة") }
  static var favourite: String { say("Favourite", "مفضلة") }
  static var userName: String { say("User name", "اسم المستخدم") }
  static var password: String { say("Password", "كلمة المرور") }
  static var showPassword: String { say("Show password", "أظهر كلمة المرور") }
  static var next: String { say("Continue", "متابعة") }
  static var wrong: String { say("Wrong user name or password", "اسم المستخدم أو كلمة المرور غير صحيحة") }
  static var welcome: String { say("Welcome, Sara", "مرحباً سارة") }
}
