# User guide

Open the live site: https://heyamalnowaiser.github.io/qa-platform/

## Run your first test

1. In the Lab, click an example, or type a test the way you would say it and press **Test this** (or Ctrl + Enter). Arabic or English, quotes optional.
2. Read **what was understood**. If one part is unclear you get one short question about that part only. If you did not say what should happen, the Lab proposes an expected result, labels it an assumption, and waits for one click.
3. Watch it run on the demo app beside the chat. The **Steps** tab shows each step as it happens.
4. Read the verdict. Click any "evidence: step N" link to see the page as it was recorded, and use **Evidence** to replay the run step by step.
5. Save the test to the **Library**. If it passed, the **Code** tab has the Playwright script.

## Ways to say things

| You can say | What happens |
|-------------|--------------|
| "Log in, add two items to the cart and check the total is 105 SAR" / "سجل دخول وضيف منتجين للسلة وتأكد إن المجموع 105 ريال" | Runs, and checks the Total itself, not any 105 on the page |
| "Try to log in with a wrong password and see what happens" / "جرب أدخل بكلمة مرور غلط وشف وش يصير" | A negative test; the expected result is proposed as an assumption |
| "Test the cart for me" / "اختبر لي السلة" | A broad goal: scenarios for the cart, each runnable with one click |
| "...and check the error is clear" / "...وتأكد أن رسالة الخطأ واضحة" | Runs, shows the app's real message and asks you whether it is clear |
| "press Apply", "اضغط تطبيق", "click the apply button" | Words are matched to the real buttons, fields, pages and texts of the app |

The engine works with rules and the app's real vocabulary. It is not AI and never says it is.

## The other tabs and pages

- **Scenarios**: suggested tests by category (happy path, negative, edge, validation, permissions, interruption), each marked automation, manual, or manual first. Accept, edit, reject or run them. **Explore** walks the app first and reports what it found.
- **Steps**: edit the test in plain language; the change is shown as a code difference before you apply it.
- **Code**: edit the code; the change is shown as a plain-language difference before you apply it. A line that cannot be converted is reported and your code is kept.
- **Issues**: product bugs found by failed checks, by exploring, or reported by you, each with steps to reproduce and a re-run button. A finding from exploring also shows what the screen showed and where it comes from: a general rule (sums, counts, the item you chose, an empty or made-up value accepted, the same value sent twice, a change with no message, state lost after a reload), the app profile (a known flow did not end the way the profile says), or a comparison with a known-good version. The Lab never compares: it has no known-good map of the demo apps.
- **Healing**: when a button or field was renamed, the Lab proposes the repair and shows that no check changes. Nothing is repaired until you accept.
- **Home**: what is broken, what needs you, and whether the saved tests say you can release. With no saved runs it says there is not enough evidence.
- **Library**: saved tests, run all, export, import, reset, and the **project glossary**, where you teach the platform your own words ("the green one" = the Checkout button).
- **Quality**: the benchmark numbers, with sample sizes and every failure.

## Reading a verdict

- **Passed**: every check held and cites recorded steps.
- **Failed**: a check did not hold in two attempts. Likely cause: product bug.
- **Inconclusive**: there was nothing to judge, the attempts disagreed, or the check needs your judgement.
- **Blocked**: the test could not continue (an element was not found, or the page did not load).

## What it cannot do yet

The live lab tests the two demo apps on the site only. Testing real sites needs the local engine, which is not connected yet. See the **Coming later** page for the full list.
