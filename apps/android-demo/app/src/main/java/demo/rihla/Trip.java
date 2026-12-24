package demo.rihla;

final class Trip {
  final int id;
  private final String en;
  private final String ar;
  final int price;

  private Trip(int id, String en, String ar, int price) {
    this.id = id;
    this.en = en;
    this.ar = ar;
    this.price = price;
  }

  String name() {
    return Words.say(en, ar);
  }

  static final Trip[] ALL = {
    new Trip(1, "Riyadh to Jeddah", "الرياض إلى جدة", 120),
    new Trip(2, "Riyadh to Dammam", "الرياض إلى الدمام", 80),
    new Trip(3, "Jeddah to Madinah", "جدة إلى المدينة", 95),
    new Trip(4, "Dammam to Hofuf", "الدمام إلى الهفوف", 40),
    new Trip(5, "Madinah to Yanbu", "المدينة إلى ينبع", 60),
    new Trip(6, "Tabuk to Alula", "تبوك إلى العلا", 75),
    new Trip(7, "Hail to Buraydah", "حائل إلى بريدة", 70),
    new Trip(8, "Taif to Bahah", "الطائف إلى الباحة", 65),
    new Trip(9, "Yanbu to Umluj", "ينبع إلى أملج", 45),
    new Trip(10, "Jazan to Sabya", "جازان إلى صبيا", 25),
    new Trip(11, "Khobar to Jubail", "الخبر إلى الجبيل", 35),
    new Trip(12, "Abha to Najran", "أبها إلى نجران", 90),
  };

  static Trip byId(int id) {
    for (Trip trip : ALL) if (trip.id == id) return trip;
    return null;
  }
}
