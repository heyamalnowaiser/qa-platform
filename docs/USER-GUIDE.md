# User guide

Open the live site: https://heyamalnowaiser.github.io/qa-platform/

## Run your first test

1. In the conversation, click an example, or type a test and press **Test this** (or Ctrl + Enter).
2. Watch it run on the demo shop beside the chat. The **Steps** tab shows each step as it happens.
3. Read the verdict. Click any "evidence: step N" link to see the page as it was recorded.
4. If the test passed, open the **Code** tab to copy or download the Playwright script.

## What you can write today

Put names and texts in "quotes". Join steps with commas, "then" or "and".

| English | Arabic |
|---------|--------|
| Open the login page / the cart / the products page | افتح صفحة تسجيل الدخول / السلة / المنتجات |
| Click "Apply" | اضغط "تطبيق" |
| Type "SAVE10" in "Coupon code" | اكتب "SAVE10" في "كود الخصم" |
| Check that "Order placed" is visible | تحقق أن "تم استلام طلبك" ظاهر |
| Check that "Error" is not visible | تحقق أن "خطأ" غير ظاهر |
| Log in | سجل الدخول |
| Add two items | أضف منتجين |
| Apply an expired coupon | طبق كوبون منتهي |

If the platform does not understand a sentence it says so, runs nothing, and offers the closest wording it supports.

## Reading a verdict

- **Passed**: every check held and cites recorded steps.
- **Failed**: a check did not hold in two attempts. Likely cause: product bug.
- **Inconclusive**: there was nothing to judge (no checks), or the two attempts disagreed.
- **Blocked**: the test could not continue (an element was not found, or the page did not load).

## What it cannot do yet

The live lab tests the demo apps on the site only. Testing real sites needs the local engine, which is not connected yet. See the **Coming later** page for the full list.
