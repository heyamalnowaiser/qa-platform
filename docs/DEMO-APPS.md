# Demo apps

The live lab tests demo apps that ship with the site. They are small on purpose and contain known, seeded bugs for the platform to find. **Do not fix the seeded bugs.**

## Dukkan demo shop (`apps/web/demo/shop/`)

A one-page shop in English and Arabic (`?lang=en` or `?lang=ar`). All data is in memory and disappears on reload. Its only account is a demo account that exists nowhere else: `demo@shop.test` / `demo1234`.

Intended behaviour:

- Products can be added to the cart; the cart shows quantities, subtotal, discount and total.
- Coupon `SAVE10` gives 10% off once. Coupon `OLD2020` is expired and must say "This coupon has expired" / "انتهت صلاحية هذا الكوبون". Any other code says "Coupon not found".
- Logging in needs the demo email and the correct password, and shows "Welcome, Demo" / "أهلاً بك، ديمو".
- Checkout needs a logged-in user and then shows "Order placed".

Seeded bugs (Stage 1):

| ID | Severity | Bug | Intended behaviour |
|----|----------|-----|--------------------|
| SHOP-B1 | Major | The expired coupon `OLD2020` shows "Error 17" / "خطأ 17" | A clear message that the coupon has expired |
| SHOP-B2 | Critical | Applying `SAVE10` again stacks the discount (20%, 30%, ...) | The discount applies once |
| SHOP-B3 | Critical | The demo email logs in with an empty password | An empty password is rejected |

The full benchmark (at least 40 seeded bugs, 40 correct behaviours and 10 harmless UI changes) is built in Stage 2; the held-out part is written in Stage 3 under the rule in `AGENTS.md`.
