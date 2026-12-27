# Demo apps

The live lab tests two demo apps that ship with the site. They are small on purpose. Each one has **seeded bugs** and **harmless UI changes** that are switches in the app's own code, so the platform can be measured against known answers. **Do not fix the seeded bugs.**

## The switches

Add these to a demo app's address, or to the Lab's own address (the Lab then tests that variant and the code it generates opens the same one):

| Switch | Meaning |
|--------|---------|
| `?bugs=B4` or `?bugs=B4,B7` | Turn on exactly these seeded bugs |
| `?bugs=P1` | Turn on a problem that only a tester personality finds |
| `?bugs=F1` | Turn on a problem that only shows when something goes wrong (failure simulation) |
| `?bugs=T1` | Turn on a difference that is wrong in one language only (twin runs) |
| `?bugs=none` | No bugs at all (the correct app) |
| `?ui=H2` | Turn on a harmless UI change |
| `?latency=450` | The app answers after this many milliseconds (default 120, at most 5000) |
| `?app=mawid` (Lab only) | Open the Lab on the clinic instead of the shop |

Without `?bugs=`, the shop runs with B1, B2 and B3 on (so the Lab has real bugs to find) and the clinic runs with none.

## Dukkan demo shop (`apps/web/demo/shop/`)

A one-page shop in English and Arabic (`?lang=en` or `?lang=ar`). All data is in memory and disappears on reload. Its only account is a demo account that exists nowhere else: `demo@shop.test` / `demo1234`.

Intended behaviour:

- Products can be added to the cart; each click adds one and shows "Added to cart". The menu shows the number of items.
- The cart shows quantities, subtotal (before discount), discount and total (subtotal minus discount). An empty cart says "Your cart is empty". Remove deletes the chosen product.
- Coupon `SAVE10` gives 10% off once, in any letter case. `OLD2020` is expired and must say "This coupon has expired". Any other code says "Coupon not found" and gives nothing.
- Logging in needs the demo email (any letter case) and the correct password, and shows "Welcome, Demo". Anything else, including an empty form, says "Wrong email or password". Log out really logs out.
- Checkout needs a logged-in user ("Please log in to checkout" otherwise), then shows "Order placed" and empties the cart.

Seeded bugs:

| ID | Severity | Bug |
|----|----------|-----|
| SHOP-B1 | Normal | The expired coupon shows "Error 17" instead of a clear message |
| SHOP-B2 | Critical | Applying the same coupon again stacks the discount |
| SHOP-B3 | Critical | The demo email logs in with an empty password |
| SHOP-B4 | Critical | The subtotal ignores the quantity |
| SHOP-B5 | Critical | The discount is added to the total instead of taken off |
| SHOP-B6 | Normal | The cart count in the menu is one too small |
| SHOP-B7 | Normal | Remove deletes the first product, not the chosen one |
| SHOP-B8 | Critical | A visitor who is not logged in can place an order |
| SHOP-B9 | Normal | The cart is not emptied after an order |
| SHOP-B10 | Normal | Log out leaves the visitor logged in |
| SHOP-B11 | Critical | Any password is accepted for the demo email |
| SHOP-B12 | Normal | A coupon that does not exist is accepted |
| SHOP-B13 | Critical | The coupon takes 1% off instead of 10% |
| SHOP-B14 | Normal | Nothing confirms that a product was added |
| SHOP-B15 | Critical | One click adds two of the product |
| SHOP-B16 | Normal | An email typed in capital letters is refused |
| SHOP-B17 | Normal | The subtotal shows the amount after the discount |
| SHOP-B18 | Normal | An empty cart shows no message |
| SHOP-B19 | Normal | A coupon typed in small letters is refused |
| SHOP-B20 | Normal | Sending the empty login form does nothing |

Problems for the tester personalities (`?bugs=P1`): an ordinary run of the matching test passes with each of them.

| ID | Problem | Found by |
|----|---------|----------|
| SHOP-P1 | A second quick press on "Checkout" covers the order with an error | impatient |
| SHOP-P2 | A page loaded again while it was adding a product takes no more products | impatient |
| SHOP-P3 | After the login form was sent empty once, the right password is refused | new user |
| SHOP-P4 | The "Cart" link does nothing | new user |
| SHOP-P5 | "Checkout" is never reached with the Tab key | keyboard |
| SHOP-P6 | "Apply" can have the focus, but no key presses it | keyboard |
| SHOP-P7 | Nothing shows that "Add to cart" has the keyboard focus | keyboard (advice) |
| SHOP-P8 | The coupon is lost when the page is left and opened again before the answer | impatient |

Problems for the failure simulation (`?bugs=F1`). They show only when the network, the server or a quick hand goes wrong. Every action of both apps asks a small file beside the page (`server.json?send=...`) first, so that there is a real request to break; the file keeps nothing.

| ID | Problem | Shows with |
|----|---------|----------|
| SHOP-F1 | An order the server refused is confirmed | server error |
| SHOP-F2 | "Add to cart" says nothing | offline |
| SHOP-F3 | The page waits for ever after a refused coupon | server error |
| SHOP-F4 | A slow answer is waited for without any sign | slow network |
| SHOP-F5 | The order is sent twice, and nothing shows it | double click |
| SHOP-F6 | The coupon that was typed is gone | offline |
| SHOP-F7 | An order that is not answered soon is sent a second time | slow network |

Differences for the twin runs (`?bugs=T1`). Each is wrong in one language only, so a test in the other language passes:

| ID | Difference | Wrong in |
|----|---------|----------|
| SHOP-T1 | There is no subtotal | Arabic |
| SHOP-T2 | The heading "Qty" is not translated | Arabic |
| SHOP-T3 | The word "Discount" is cut | English |
| SHOP-T4 | The amounts of the cart keep the left-to-right order | Arabic |
| SHOP-T5 | The whole page is laid out from left to right | Arabic |
| SHOP-T6 | The coupon takes 1% off instead of 10% | Arabic |
| SHOP-T7 | No link leads to the login page | English |

Harmless UI changes:

| ID | Change |
|----|--------|
| SHOP-H1 | "Apply" is renamed "Apply coupon" |
| SHOP-H2 | "Checkout" is renamed "Checkout now" |
| SHOP-H3 | The login button is renamed "Sign in" |
| SHOP-H4 | Products are listed in reverse order inside an extra box |
| SHOP-H5 | "Coupon code" is renamed "Discount coupon code" |

## Mawid demo clinic (`apps/web/demo/clinic/`)

A one-page clinic booking app in English and Arabic. All data is in memory. Its only account is a demo patient that exists nowhere else: mobile `0500000000`, PIN `4321`. There are no real doctors, patients or payments.

Intended behaviour:

- Booking needs a signed-in patient ("Sign in to book an appointment" otherwise). A booking shows "Appointment booked" and books the chosen doctor. The same doctor cannot be booked twice ("You already booked this doctor").
- "My appointments" lists the bookings with the number of appointments, the fees (the sum of all of them), the insurance cover and the amount due (fees minus cover). An empty list says "No appointments yet". Cancel removes the chosen appointment.
- Insurance `INS2024` covers 20%, in any letter case. `INS2019` is expired and must say "This insurance has expired". Any other number says "Insurance not found".
- Signing in needs the demo mobile number (spaces are ignored) and the correct PIN, and shows "Welcome, Sara". Anything else, including an empty form, says "Wrong mobile number or PIN". Sign out really signs out.
- "Confirm and pay" shows "Payment received" and empties the list.

Seeded bugs:

| ID | Severity | Bug |
|----|----------|-----|
| CLINIC-B1 | Critical | A visitor who is not signed in can book |
| CLINIC-B2 | Normal | The same doctor can be booked twice |
| CLINIC-B3 | Critical | Only the first appointment is counted in the fees |
| CLINIC-B4 | Critical | The insurance cover is added to the amount due |
| CLINIC-B5 | Critical | An expired insurance is accepted |
| CLINIC-B6 | Normal | An unknown insurance shows the internal code ERR_INS_404 |
| CLINIC-B7 | Normal | Cancel removes the first appointment, not the chosen one |
| CLINIC-B8 | Normal | Cancelled appointments are still counted |
| CLINIC-B9 | Normal | Appointments stay listed after paying |
| CLINIC-B10 | Normal | Sign out leaves the patient signed in |
| CLINIC-B11 | Critical | Any PIN is accepted |
| CLINIC-B12 | Critical | An empty PIN is accepted |
| CLINIC-B13 | Critical | The insurance covers 2% instead of 20% |
| CLINIC-B14 | Normal | Nothing confirms a booking |
| CLINIC-B15 | Critical | The next doctor in the list is booked instead of the chosen one |
| CLINIC-B16 | Normal | A mobile number typed with spaces is refused |
| CLINIC-B17 | Normal | An empty appointment list shows no message |
| CLINIC-B18 | Normal | An insurance number typed in small letters is refused |
| CLINIC-B19 | Critical | The amount due ignores the insurance cover |
| CLINIC-B20 | Normal | Sending the empty sign-in form does nothing |

Problems for the tester personalities:

| ID | Problem | Found by |
|----|---------|----------|
| CLINIC-P1 | Two quick presses on "Book" book the same doctor twice | impatient |
| CLINIC-P2 | A booking is lost when the page is left before the answer | impatient |
| CLINIC-P3 | After "Apply insurance" was pressed too early, the right number is not found | new user |
| CLINIC-P4 | No link leads to "My appointments" | new user (advice) |
| CLINIC-P5 | Nothing on the screen says what the insurance field is for | new user (advice) |
| CLINIC-P6 | The Tab key does not leave the insurance field | keyboard |

Problems for the failure simulation:

| ID | Problem | Shows with |
|----|---------|----------|
| CLINIC-F1 | Booking says nothing | expired session |
| CLINIC-F2 | A payment is confirmed | expired session |
| CLINIC-F3 | The insurance number that was typed is gone | server error |
| CLINIC-F4 | Booking waits for ever | offline |
| CLINIC-F5 | An answer that took long is thrown away | slow network |
| CLINIC-F6 | Two quick presses pay twice, and nothing shows it | double click |
| CLINIC-F7 | Signing in says nothing | server error |

Differences for the twin runs:

| ID | Difference | Wrong in |
|----|---------|----------|
| CLINIC-T1 | The heading of the sign-in form is in Arabic | English |
| CLINIC-T2 | The words on "Apply insurance" are cut | Arabic |
| CLINIC-T3 | The whole page is laid out from right to left | English |
| CLINIC-T4 | A message stays on the left | Arabic |
| CLINIC-T5 | An appointment cannot be cancelled | English |
| CLINIC-T6 | The insurance covers 2% instead of 20% | English |
| CLINIC-T7 | The specialties are not translated | Arabic |

Harmless UI changes:

| ID | Change |
|----|--------|
| CLINIC-H1 | "Apply insurance" is renamed "Apply" |
| CLINIC-H2 | "Confirm and pay" is renamed "Confirm and pay now" |
| CLINIC-H3 | The sign-in button is renamed "Enter" |
| CLINIC-H4 | Doctors are listed in reverse order inside an extra box |
| CLINIC-H5 | "Insurance number" is renamed "Insurance card number" |

## Rihla demo app for Android (`apps/android-demo/`)

A small trip-booking app in Arabic (right to left) and English, written for this project in plain Java with no libraries. There is only a debug build: no signing key of ours and no store account. It has no internet permission and no server; it only asks the phone whether there is a network. Everything is in memory. Its only account is a demo account that opens nothing real: `sara` / `demo1234`.

It is opened by a link, which also sets the language and the seeded bugs: `rihla://app/trips?lang=ar&bugs=none`. Pages: `trips`, `trip/1` to `trip/12`, `bookings`, `login`. Without `bugs=` it has none.

Intended behaviour:

- A trip shows price, seats and total (price times seats). Pressing "Add a seat" or "Remove a seat" changes both.
- The keyboard's Search key filters the trips by city. A long press on a trip saves it to favourites and says so.
- Booking with a network says "Booking confirmed". Without one it says "You are offline...", and the booking waits under "My trips" until the network is back.
- Swiping a booking to either side cancels that booking only.
- Turning the phone, and leaving the app and coming back, keep what was typed and chosen.
- A link opens exactly the page it names, also while the app is open.
- The Arabic app is mirrored: labels start on the right.
- Signing in needs the right password; anything else says "Wrong user name or password".

Seeded bugs:

| ID | Severity | Bug | Caught by |
|----|----------|-----|-----------|
| `total-ignores-seats` | Critical | The total stays the price of one seat | taps |
| `wrong-password-accepted` | Critical | Any password signs in | signing in |
| `offline-says-confirmed` | Critical | Says "Booking confirmed" without a network | no network |
| `swipe-cancels-other` | Critical | The swipe cancels the next booking, not the chosen one | swipe |
| `rotate-loses-name` | Normal | Turning the phone loses the typed name | turning |
| `resume-resets-seats` | Normal | Coming back to the app resets the seats to 1 | background |
| `link-opens-list` | Normal | A link to a trip opens the list | links |
| `search-key-ignored` | Normal | The keyboard's Search key does nothing | keyboard |
| `long-press-silent` | Normal | The long press does nothing | long press |
| `list-cut-short` | Normal | The last four trips are missing | scrolling |
| `arabic-not-mirrored` | Normal | The Arabic screen is laid out left to right | Arabic |
| `arabic-shows-english` | Normal | The Arabic app confirms in English | Arabic |

The tests are in `e2e/mobile/suite.ts`, shared with iOS: 14 per language on the correct app, each seeded bug with the test that targets it (12 in Arabic, 10 in English), and 5 per language that show the verdict rules (a missing button, no check, a website's test, a broken tool, a crashed app). The crash is a thirteenth switch, `crash-on-book`; it is not counted as a bug to catch. To run them, push to a branch named `android-runs/<name>`: 10 rounds, or 1 round when the name starts with `try`.

## Rihla demo app for iOS (`apps/ios-demo/`)

The same app, written for iOS in plain Swift with Apple's own UIKit and no other library: the same pages, links, words, prices, demo account and the same twelve seeded bugs under the same names, with the same crash switch. Everything said above about behaviour and bugs holds for it too. It is built for the simulator only by `apps/ios-demo/build.sh`, with Apple's compiler alone: no project file, no signing key, no Apple account, no store.

What differs: an iPhone has no Back button, so the keyboard is closed with its Done key.

The tests are the same `e2e/mobile/suite.ts`: 14 per language on the correct app, each seeded bug with the test that targets it (12 in Arabic, 10 in English), and 6 per language for the verdict rules. The sixth asks for the Back button and must be reported as unsupported. **11 of the 14 tests are the same as on Android, step for step.** The other three (`rotate-keeps-name`, `wrong-password`, `shown-password`) differ in one step: Done instead of Back. To run them, push to a branch named `ios-runs/<name>`: 10 rounds, or 1 round when the name starts with `try`.

## The visible benchmark

`apps/web/src/benchmark/visible.ts` lists the 40 seeded bugs, the 40 correct behaviours (20 per app, each written as a plain-language test in English and Arabic) and the 10 harmless changes. `npm run benchmark` runs all of it and rewrites `apps/web/public/quality/results.json`, which the site's Quality page shows as it is, failures included.

How each number is measured:

- **Correct behaviours wrongly failed:** every behaviour, in both languages, on the app with `bugs=none`. Anything that does not pass is counted, including a sentence the engine did not understand.
- **Seeded bugs wrongly passed:** each bug switched on alone. The bug is caught when at least one behaviour gets the verdict "failed". A bug missed in either language counts as missed.
- **Harmless changes:** each change switched on alone with `bugs=none`. A change survives when every behaviour passes again, with or without a repair. The benchmark accepts repairs automatically; in the Lab a person accepts each one. Repairs may only touch a click or a field, never a check; the number of changed checks is counted.
- **Exploring alone:** the explorer walks each buggy variant with no test written. The bug is found when exploring reports a finding that the correct app does not produce. All 40 bugs are in the sample, not only the ones exploring can reach, so this number is strict.
- **Scenario coverage:** the 40 behaviours are the reference list. A behaviour is covered when a suggested scenario performs the same actions and shares at least one check.
- **Language:** the development sentences in `apps/web/src/corpus/dev-sentences.ts`, scored separately for Arabic and English. These sentences were used while building the engine, so they are not an independent measure.
- **Lab and generated code:** measured in the cloud run by `scripts/check-parity.mjs` and added to the published file there.

This benchmark was written by the same project that built the engine. It is development evidence, not an independent audit. The held-out part is written in Stage 3 under the rule in `AGENTS.md` and is not read by any other session.
