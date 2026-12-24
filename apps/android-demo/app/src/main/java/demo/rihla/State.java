package demo.rihla;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** What the app remembers while it runs. Nothing is written to a server: there is none. */
final class State {
  static final class Booking {
    final Trip trip;
    boolean waiting;

    Booking(Trip trip, boolean waiting) {
      this.trip = trip;
      this.waiting = waiting;
    }
  }

  static boolean signedIn = false;
  static final List<Booking> BOOKINGS = new ArrayList<>();
  static final Set<Integer> FAVOURITES = new HashSet<>();

  private State() {}

  /** Sends what was booked offline. True when there was something to send. */
  static boolean sendWaiting() {
    boolean sent = false;
    for (Booking booking : BOOKINGS) {
      if (booking.waiting) sent = true;
      booking.waiting = false;
    }
    return sent;
  }
}
