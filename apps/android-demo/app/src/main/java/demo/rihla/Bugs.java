package demo.rihla;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/** The seeded bugs. They are off unless the app is opened with "bugs=<id>[,<id>]". Listed in docs/DEMO-APPS.md. */
final class Bugs {
  static final String TOTAL_IGNORES_SEATS = "total-ignores-seats";
  static final String WRONG_PASSWORD_ACCEPTED = "wrong-password-accepted";
  static final String OFFLINE_SAYS_CONFIRMED = "offline-says-confirmed";
  static final String ROTATE_LOSES_NAME = "rotate-loses-name";
  static final String RESUME_RESETS_SEATS = "resume-resets-seats";
  static final String LINK_OPENS_LIST = "link-opens-list";
  static final String SEARCH_KEY_IGNORED = "search-key-ignored";
  static final String LONG_PRESS_SILENT = "long-press-silent";
  static final String SWIPE_CANCELS_OTHER = "swipe-cancels-other";
  static final String LIST_CUT_SHORT = "list-cut-short";
  static final String ARABIC_NOT_MIRRORED = "arabic-not-mirrored";
  static final String ARABIC_SHOWS_ENGLISH = "arabic-shows-english";

  /** Not one of the bugs the tests must catch: it shows what a verdict says when the app is gone. */
  static final String CRASH_ON_BOOK = "crash-on-book";

  private static Set<String> on = new HashSet<>();

  private Bugs() {}

  static void set(String list) {
    on = new HashSet<>(Arrays.asList(list.split(",")));
  }

  static boolean on(String id) {
    return on.contains(id);
  }
}
