package demo.rihla;

/** Every text of the app, English first and Arabic second. */
final class Words {
  static boolean arabic = false;

  private Words() {}

  static String say(String en, String ar) {
    return arabic ? ar : en;
  }

  static String brand() { return say("Rihla", "رحلة"); }
  static String trips() { return say("Trips", "الرحلات"); }
  static String myTrips() { return say("My trips", "حجوزاتي"); }
  static String signIn() { return say("Sign in", "دخول"); }
  static String signOut() { return say("Sign out", "خروج"); }
  static String search() { return say("Search for a city", "ابحث عن مدينة"); }
  static String noTrips() { return say("No trips found", "ما فيه رحلات"); }
  static String price() { return say("Price", "السعر"); }
  static String seats() { return say("Seats", "المقاعد"); }
  static String total() { return say("Total", "الإجمالي"); }
  static String money(int amount) { return amount + " " + say("SAR", "ريال"); }
  static String addSeat() { return say("Add a seat", "زد مقعد"); }
  static String removeSeat() { return say("Remove a seat", "انقص مقعد"); }
  static String passenger() { return say("Passenger name", "اسم المسافر"); }
  static String book() { return say("Book", "احجز"); }
  static String confirmed() { return say("Booking confirmed", "تم تأكيد الحجز"); }
  static String offline() { return say("You are offline. The booking is saved and will be sent later.", "أنت غير متصل. حفظنا الحجز وبنرسله لاحقاً."); }
  static String sentLater() { return say("You are online again. The booking was sent.", "رجع الاتصال. تم إرسال الحجز."); }
  static String stateConfirmed() { return say("Confirmed", "مؤكد"); }
  static String stateWaiting() { return say("Waiting to be sent", "بانتظار الإرسال"); }
  static String cancelled() { return say("The booking was cancelled", "تم إلغاء الحجز"); }
  static String noBookings() { return say("No bookings yet", "ما فيه حجوزات"); }
  static String saved() { return say("Saved to favourites", "انحفظت في المفضلة"); }
  static String favourite() { return say("Favourite", "مفضلة"); }
  static String userName() { return say("User name", "اسم المستخدم"); }
  static String password() { return say("Password", "كلمة المرور"); }
  static String showPassword() { return say("Show password", "أظهر كلمة المرور"); }
  static String next() { return say("Continue", "متابعة"); }
  static String wrong() { return say("Wrong user name or password", "اسم المستخدم أو كلمة المرور غير صحيحة"); }
  static String welcome() { return say("Welcome, Sara", "مرحباً سارة"); }
}
