package demo.rihla;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.Log;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Rihla, a small bus-trip app made only to be tested. One screen is drawn from the fields below;
 * every change draws it again. The app is opened with a link such as rihla://app/trip/2?lang=ar&bugs=none.
 */
public class MainActivity extends Activity {
  private static final String TAG = "Rihla";
  private static final int INK = Color.rgb(24, 38, 46);
  private static final int MUTED = Color.rgb(84, 101, 110);
  private static final int TEAL = Color.rgb(11, 93, 102);
  private static final int PAPER = Color.rgb(244, 246, 245);

  private String screen = "trips";
  private int tripId = 1;
  private int seats = 1;
  private String passenger = "";
  private String query = "";
  private String message = "";
  private boolean stopped = false;

  private ConnectivityManager network;
  private final ConnectivityManager.NetworkCallback onNetwork = new ConnectivityManager.NetworkCallback() {
    @Override
    public void onCapabilitiesChanged(Network which, NetworkCapabilities can) {
      if (!can.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return;
      runOnUiThread(() -> {
        if (!State.sendWaiting()) return;
        Log.i(TAG, "network is back, waiting bookings sent");
        message = Words.sentLater();
        draw();
      });
    }
  };

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    network = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
    if (saved == null) readLink(getIntent());
    else {
      screen = saved.getString("screen", "trips");
      tripId = saved.getInt("trip", 1);
      seats = saved.getInt("seats", 1);
      query = saved.getString("query", "");
      message = saved.getString("message", "");
      passenger = saved.getString("passenger", "");
      Log.i(TAG, "screen turned or restored");
    }
    draw();
    network.registerDefaultNetworkCallback(onNetwork);
  }

  @Override
  protected void onDestroy() {
    network.unregisterNetworkCallback(onNetwork);
    super.onDestroy();
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    out.putString("screen", screen);
    out.putInt("trip", tripId);
    out.putInt("seats", seats);
    out.putString("query", query);
    out.putString("message", message);
    if (!Bugs.on(Bugs.ROTATE_LOSES_NAME)) out.putString("passenger", passenger);
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    if (intent.getData() == null) return;
    readLink(intent);
    draw();
  }

  @Override
  protected void onStop() {
    super.onStop();
    stopped = true;
    Log.i(TAG, "in the background");
  }

  @Override
  protected void onStart() {
    super.onStart();
    if (!stopped) return;
    stopped = false;
    Log.i(TAG, "back in front");
    if (Bugs.on(Bugs.RESUME_RESETS_SEATS)) {
      seats = 1;
      draw();
    }
  }

  /** rihla://app/trips, /trip/N, /bookings, /login; "lang" and "bugs" stay as they are when not given. */
  private void readLink(Intent intent) {
    Uri link = intent.getData();
    if (link == null) return;
    String lang = link.getQueryParameter("lang");
    if (lang != null) Words.arabic = lang.equals("ar");
    String bugs = link.getQueryParameter("bugs");
    if (bugs != null) Bugs.set(bugs);
    java.util.List<String> path = link.getPathSegments();
    String first = path.isEmpty() ? "trips" : path.get(0);
    message = "";
    query = "";
    if (first.equals("trip") && path.size() > 1) {
      int id = 0;
      try {
        id = Integer.parseInt(path.get(1));
      } catch (NumberFormatException bad) {
        Log.i(TAG, "the link names no trip");
      }
      if (Trip.byId(id) == null || Bugs.on(Bugs.LINK_OPENS_LIST)) screen = "trips";
      else openTrip(id);
    } else screen = first.equals("bookings") || first.equals("login") ? first : "trips";
    Log.i(TAG, "opened by link: " + screen + (screen.equals("trip") ? "/" + tripId : ""));
  }

  private void openTrip(int id) {
    screen = "trip";
    tripId = id;
    seats = 1;
    passenger = "";
  }

  private void go(String next) {
    screen = next;
    message = "";
    query = "";
    Log.i(TAG, "screen: " + next);
    draw();
  }

  private boolean online() {
    NetworkCapabilities can = network.getNetworkCapabilities(network.getActiveNetwork());
    return can != null && can.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
  }

  // ---------- drawing ----------

  private void draw() {
    LinearLayout page = column();
    page.setBackgroundColor(PAPER);
    page.setFitsSystemWindows(true);
    boolean mirrored = Words.arabic && !Bugs.on(Bugs.ARABIC_NOT_MIRRORED);
    page.setLayoutDirection(mirrored ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);

    LinearLayout bar = row();
    bar.setBackgroundColor(TEAL);
    bar.setPadding(dp(16), dp(4), dp(8), dp(4));
    TextView brand = text(Words.brand(), 20, Color.WHITE);
    brand.setTypeface(Typeface.DEFAULT_BOLD);
    bar.addView(brand, new LinearLayout.LayoutParams(0, wrap(), 1));
    bar.addView(barButton(Words.trips(), v -> go("trips")));
    bar.addView(barButton(Words.myTrips(), v -> go("bookings")));
    if (State.signedIn) bar.addView(barButton(Words.signOut(), v -> {
      State.signedIn = false;
      go("trips");
    }));
    else bar.addView(barButton(Words.signIn(), v -> go("login")));
    page.addView(bar, new LinearLayout.LayoutParams(fill(), wrap()));

    LinearLayout body = column();
    body.setPadding(dp(16), dp(12), dp(16), dp(24));
    if (!message.isEmpty()) {
      TextView note = text(message, 16, INK);
      note.setTypeface(Typeface.DEFAULT_BOLD);
      note.setPadding(dp(12), dp(12), dp(12), dp(12));
      note.setBackground(box(Color.rgb(255, 239, 200), 8));
      note.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
      body.addView(note, spaced());
    }
    if (screen.equals("trip")) drawTrip(body);
    else if (screen.equals("bookings")) drawBookings(body);
    else if (screen.equals("login")) drawLogin(body);
    else drawTrips(body);

    ScrollView scroll = new ScrollView(this);
    scroll.addView(body);
    page.addView(scroll, new LinearLayout.LayoutParams(fill(), 0, 1));
    setContentView(page);
  }

  private void drawTrips(LinearLayout body) {
    EditText search = field(Words.search(), query, InputType.TYPE_CLASS_TEXT, EditorInfo.IME_ACTION_SEARCH);
    search.setOnEditorActionListener((view, action, event) -> {
      if (action != EditorInfo.IME_ACTION_SEARCH) return false;
      if (Bugs.on(Bugs.SEARCH_KEY_IGNORED)) return true;
      hideKeyboard(view);
      message = "";
      query = view.getText().toString().trim();
      Log.i(TAG, "searched");
      draw();
      return true;
    });
    body.addView(search, spaced());

    int shown = 0;
    for (Trip trip : Trip.ALL) {
      if (Bugs.on(Bugs.LIST_CUT_SHORT) && trip.id > 8) continue;
      if (!trip.name().toLowerCase().contains(query.toLowerCase())) continue;
      shown++;
      LinearLayout card = card();
      card.addView(line(trip.name(), Words.money(trip.price)));
      if (State.FAVOURITES.contains(trip.id)) card.addView(text(Words.favourite(), 14, TEAL));
      card.setOnClickListener(v -> {
        openTrip(trip.id);
        message = "";
        Log.i(TAG, "screen: trip/" + trip.id);
        draw();
      });
      card.setOnLongClickListener(v -> {
        if (Bugs.on(Bugs.LONG_PRESS_SILENT)) return true;
        State.FAVOURITES.add(trip.id);
        message = Words.saved();
        Log.i(TAG, "favourite: trip/" + trip.id);
        draw();
        return true;
      });
      body.addView(card, spaced());
    }
    if (shown == 0) body.addView(text(Words.noTrips(), 16, MUTED), spaced());
  }

  private void drawTrip(LinearLayout body) {
    Trip trip = Trip.byId(tripId);
    if (trip == null) return;
    TextView title = text(trip.name(), 22, INK);
    title.setTypeface(Typeface.DEFAULT_BOLD);
    body.addView(title, spaced());

    EditText name = field(Words.passenger(), passenger, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_WORDS, EditorInfo.IME_ACTION_DONE);
    // The app keeps the name itself; the system's own saving of the field would hide the seeded bug.
    name.setSaveEnabled(false);
    name.addTextChangedListener(new TextWatcher() {
      @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
      @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
      @Override public void afterTextChanged(Editable s) { passenger = s.toString(); }
    });
    body.addView(name, spaced());

    int counted = Bugs.on(Bugs.TOTAL_IGNORES_SEATS) ? 1 : seats;
    LinearLayout card = card();
    card.addView(line(Words.price(), Words.money(trip.price)));
    card.addView(line(Words.seats(), String.valueOf(seats)));
    card.addView(line(Words.total(), Words.money(trip.price * counted)));
    body.addView(card, spaced());

    LinearLayout buttons = row();
    buttons.addView(button(Words.addSeat(), false, v -> {
      if (seats < 9) seats++;
      message = "";
      draw();
    }), new LinearLayout.LayoutParams(0, wrap(), 1));
    buttons.addView(button(Words.removeSeat(), false, v -> {
      if (seats > 1) seats--;
      message = "";
      draw();
    }), new LinearLayout.LayoutParams(0, wrap(), 1));
    body.addView(buttons, spaced());

    body.addView(button(Words.book(), true, v -> {
      hideKeyboard(v);
      if (Bugs.on(Bugs.CRASH_ON_BOOK)) throw new IllegalStateException("seeded crash");
      boolean waiting = !online();
      State.BOOKINGS.add(new State.Booking(trip, waiting && !Bugs.on(Bugs.OFFLINE_SAYS_CONFIRMED)));
      Log.i(TAG, "booked trip/" + trip.id + (waiting ? " while offline" : ""));
      if (waiting && !Bugs.on(Bugs.OFFLINE_SAYS_CONFIRMED)) message = Words.offline();
      else message = Bugs.on(Bugs.ARABIC_SHOWS_ENGLISH) ? "Booking confirmed" : Words.confirmed();
      draw();
    }), spaced());
  }

  private void drawBookings(LinearLayout body) {
    if (State.BOOKINGS.isEmpty()) body.addView(text(Words.noBookings(), 16, MUTED), spaced());
    for (int i = 0; i < State.BOOKINGS.size(); i++) {
      State.Booking booking = State.BOOKINGS.get(i);
      LinearLayout card = card();
      card.addView(line(booking.trip.name(), booking.waiting ? Words.stateWaiting() : Words.stateConfirmed()));
      int at = i;
      card.setOnTouchListener(new Swipe(() -> {
        int gone = Bugs.on(Bugs.SWIPE_CANCELS_OTHER) ? (at + 1) % State.BOOKINGS.size() : at;
        Log.i(TAG, "cancelled trip/" + State.BOOKINGS.get(gone).trip.id);
        State.BOOKINGS.remove(gone);
        message = Words.cancelled();
        draw();
      }));
      body.addView(card, spaced());
    }
  }

  private void drawLogin(LinearLayout body) {
    if (State.signedIn) return;
    EditText user = field(Words.userName(), "", InputType.TYPE_CLASS_TEXT, EditorInfo.IME_ACTION_NEXT);
    EditText password = field(Words.password(), "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD, EditorInfo.IME_ACTION_DONE);
    body.addView(user, spaced());
    body.addView(password, spaced());
    body.addView(button(Words.showPassword(), false, v -> password.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)), spaced());
    body.addView(button(Words.next(), true, v -> {
      hideKeyboard(v);
      // The demo account of the whole project; it opens nothing real.
      boolean right = user.getText().toString().trim().equalsIgnoreCase("sara") && password.getText().toString().equals("demo1234");
      Log.i(TAG, right ? "signed in" : "sign-in refused");
      if (right || Bugs.on(Bugs.WRONG_PASSWORD_ACCEPTED)) {
        State.signedIn = true;
        go("trips");
        message = Words.welcome();
      } else message = Words.wrong();
      draw();
    }), spaced());
  }

  /** A row that slides under the finger and calls back when it was pulled far enough to either side. */
  private final class Swipe implements View.OnTouchListener {
    private final Runnable done;
    private float from;

    Swipe(Runnable done) {
      this.done = done;
    }

    @Override
    public boolean onTouch(View view, MotionEvent event) {
      float moved = event.getRawX() - from;
      switch (event.getActionMasked()) {
        case MotionEvent.ACTION_DOWN:
          from = event.getRawX();
          return true;
        case MotionEvent.ACTION_MOVE:
          if (Math.abs(moved) > ViewConfiguration.get(MainActivity.this).getScaledTouchSlop()) view.getParent().requestDisallowInterceptTouchEvent(true);
          view.setTranslationX(moved);
          return true;
        case MotionEvent.ACTION_UP:
          if (Math.abs(moved) > view.getWidth() * 0.3f) done.run();
          else view.setTranslationX(0);
          return true;
        default:
          view.setTranslationX(0);
          return true;
      }
    }
  }

  // ---------- small helpers ----------

  private int dp(int value) {
    return Math.round(value * getResources().getDisplayMetrics().density);
  }

  private static int wrap() {
    return ViewGroup.LayoutParams.WRAP_CONTENT;
  }

  private static int fill() {
    return ViewGroup.LayoutParams.MATCH_PARENT;
  }

  private LinearLayout.LayoutParams spaced() {
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(fill(), wrap());
    params.bottomMargin = dp(10);
    return params;
  }

  private LinearLayout column() {
    LinearLayout view = new LinearLayout(this);
    view.setOrientation(LinearLayout.VERTICAL);
    return view;
  }

  private LinearLayout row() {
    LinearLayout view = new LinearLayout(this);
    view.setOrientation(LinearLayout.HORIZONTAL);
    view.setGravity(Gravity.CENTER_VERTICAL);
    return view;
  }

  private LinearLayout card() {
    LinearLayout view = column();
    view.setPadding(dp(14), dp(12), dp(14), dp(12));
    view.setBackground(box(Color.WHITE, 10));
    return view;
  }

  private GradientDrawable box(int color, int radius) {
    GradientDrawable shape = new GradientDrawable();
    shape.setColor(color);
    shape.setCornerRadius(dp(radius));
    return shape;
  }

  private TextView text(String value, int size, int color) {
    TextView view = new TextView(this);
    view.setText(value);
    view.setTextSize(size);
    view.setTextColor(color);
    return view;
  }

  /** A label at the reading start and its value at the end. */
  private LinearLayout line(String label, String value) {
    LinearLayout view = row();
    view.setMinimumHeight(dp(32));
    view.addView(text(label, 16, INK), new LinearLayout.LayoutParams(wrap(), wrap()));
    view.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
    view.addView(text(value, 16, MUTED), new LinearLayout.LayoutParams(wrap(), wrap()));
    return view;
  }

  private Button button(String label, boolean main, View.OnClickListener press) {
    Button view = new Button(this);
    view.setAllCaps(false);
    view.setText(label);
    view.setTextSize(16);
    if (main) {
      view.setTextColor(Color.WHITE);
      view.setBackgroundTintList(android.content.res.ColorStateList.valueOf(TEAL));
    }
    view.setOnClickListener(press);
    return view;
  }

  private Button barButton(String label, View.OnClickListener press) {
    Button view = new Button(this, null, android.R.attr.borderlessButtonStyle);
    view.setAllCaps(false);
    view.setText(label);
    view.setTextColor(Color.WHITE);
    view.setMinWidth(dp(48));
    view.setMinimumWidth(dp(48));
    view.setPadding(dp(8), 0, dp(8), 0);
    view.setOnClickListener(press);
    return view;
  }

  private EditText field(String hint, String value, int type, int action) {
    EditText view = new EditText(this);
    view.setHint(hint);
    view.setText(value);
    view.setSingleLine(true);
    view.setInputType(type);
    view.setImeOptions(action | EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN);
    view.setTextColor(INK);
    // Also password fields follow the direction of the page.
    view.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
    return view;
  }

  private void hideKeyboard(View view) {
    InputMethodManager keyboard = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
    keyboard.hideSoftInputFromWindow(view.getWindowToken(), 0);
  }
}
