# User guide

Open the live site (the demo): https://heyamalnowaiser.github.io/qa-platform/

To test any website, use the local app on your own computer: see "QA Platform on your own computer" below.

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
| `check that "Total" is 150` / `تأكد أن "الإجمالي" 150` | Compares the value next to the label |
| `"A" or "B" is visible`, `never click "X"`, `"X" is disabled` | Asks: no check can say this for certain |
| "...and check the error is clear" / "...وتأكد أن رسالة الخطأ واضحة" | Runs, shows the app's real message and asks you whether it is clear |
| "press Apply", "اضغط تطبيق", "click the apply button" | Words are matched to the real buttons, fields, pages and texts of the app |

The engine works with rules and the app's real vocabulary. It is not AI and never says it is.

## The other tabs and pages

- **Scenarios**: suggested tests by category (happy path, negative, edge, validation, permissions, interruption), each marked automation, manual, or manual first. Accept, edit, reject or run them. **Explore** walks the app first and reports what it found.
- **Steps**: edit the test in plain language; the change is shown as a code difference before you apply it.
- **Code**: edit the code; the change is shown as a plain-language difference before you apply it. A line that cannot be converted is reported and your code is kept.
- **Issues**: product bugs found by failed checks, by exploring, or reported by you, each with steps to reproduce and a re-run button. A finding from exploring also shows what the screen showed and where it comes from: a general rule (sums, counts, the item you chose, an empty or made-up value accepted, the same value sent twice, a change with no message, state lost after a reload), the app profile (a known flow did not end the way the profile says), or a comparison with a known-good version. The Lab never compares: it has no known-good map of the demo apps.
- **Healing**: when a button or field was renamed and the new name clearly means the same, the Lab proposes the repair and shows that no check changes. Nothing is repaired until you accept. When it is not clear, or the button is really gone, nothing is pressed in its place and you see the closest names on the screen.
- **Home**: what is broken, what needs you, and whether you can release (see "Can we release?").
- **Library**: saved tests, run all, export, import, reset, Excel and CSV, and the **project glossary**, where you teach the platform your own words ("the green one" = the Checkout button).
- **By hand**: test cases and checklists that a person works through (see "Testing by hand" below).
- **Checks**: look at one page for layout, accessibility, hidden errors, broken links, Arabic, speed and more (see "Page checks" below).
- **Report**: one page to read, print or save as PDF (see "The report" below).
- **Quality**: the benchmark numbers, with sample sizes and every failure.

## Testing by hand

Open the page **By hand** ("يدوي").

1. **New test case** (what to do and what must happen) or **New checklist** (things to look at). Under **Features and requirements** you can name a feature and list its requirements, one per line; a case can then say which ones it covers. In the Library, "What it covers" does the same for an automated test.
2. **Start** shows one step at a time. Choose passed, failed, blocked or skip, add a note or a picture. Everything is saved as you go. **Pause and leave**, or just close the browser: **Continue** opens the same step.
3. On a failed step, **Write a bug report**. If that step already has an open bug, you are asked whether it is the same one. All bugs are in the Lab under **Issues**, where **Copy the bug report** and **Download** give a text you can paste into any bug tracker.
4. **Finish.** A finished session cannot be changed. If a step was skipped or has no result, the session is "inconclusive".

A result here is always marked "Manual: judged by a person". It never counts as recorded evidence.

**Excel and CSV:** open "Take it to Excel" on the By hand page or in the Library. The Excel file holds everything and is the best choice. "CSV that opens in Excel" works on Arabic and English computers; "CSV with commas" is for other programs and may open in one column in Excel. A text that starts with `=`, `+`, `-` or `@` gets an apostrophe in front, so Excel cannot run it as a formula.

**Passwords** are left out of Excel, CSV, bug reports and the Library's export file. After importing that file, a test that typed your own password asks for it when you run it. A password inside a picture is not hidden: do not attach such a picture.

## Your saved work, when something goes wrong

- **Importing** replaces what is saved. When there is work here already, or something in the file cannot be read, the Library asks first and shows both sides in numbers.
- **No room left:** the page says that your last change was not saved. What was saved before stays.
- **Saved work that cannot be read** is kept as a copy, never written over. The page offers it as a file. In the local app the copy lies beside the old file, with `unread` in its name. A file that is there but cannot be opened is left alone, and the page says so.
- **Two windows:** in the browser each follows the other. In the local app the second one to save is told to load the page again; what it did since then is not saved, and the message offers it as a file.
- **The local app stopped while you worked:** start it again and go on. The page loads once by itself, and your last change is saved then. When something else changed the work meanwhile, your change is offered as a file. Do not close the tab before that; the browser asks first.
- **Closing the page while a test runs** stops the run, and the browser asks first. Going to another page of the platform does not stop it.
- Work saved by every earlier version opens. The files in `apps/web/src/testing/old-work/` prove it.

## Page checks

Open **Checks**, choose a page and a window size, tick what to look for, and press "Check the page". Each check opens the page for real.

| Check | What it looks for | Lab (public site) | Local app, your websites | Android and iPhone |
|---|---|---|---|---|
| Layout | sideways scroll, covered buttons, cut text, missing pictures, words like "undefined" | yes | yes | no |
| Accessibility | what the axe-core rules can find by machine | yes | yes | no |
| Hidden errors | script errors and files that did not arrive while the page opens | yes | yes | no |
| Broken links | every link that stays on the same site | yes | yes | no |
| Arabic and right-to-left | page direction, split letters, broken letters, words left in English, mixed digits | yes | yes | no |
| Speed | five loads, the middle one is compared with Google's limits | yes | yes | no |
| Visual change | the page against a picture you accepted | no | yes | no |
| API answer | status, a text and a JSON field of one address, by reading only | no | yes | no |

- **Failed** means something is surely wrong. **Inconclusive** means something needs your eyes, or there was nothing to judge (for example the Arabic check on an English page). **Blocked** means the page could not be opened or looked at. Every result says what was looked at and what was not.
- **Visual change:** a small change in one place counts too, such as another price. A page longer than 6000 pixels is compared only to there, and the answer says so. The first time there is nothing to compare with. Look at the picture and press "This is right". From then on a change is "failed" until you accept the new picture or the page goes back. Nothing accepts a picture by itself.
- "Make it a bug report" puts a finding into the same issues as everything else.
- The narrow window is a computer browser 375 pixels wide. It is not a phone.
- A passed accessibility check is not a certificate. A machine finds only part of these problems.

## The report

Open **Report**. It shows whether the saved evidence allows a release, open bugs, coverage by feature and requirement, runs day by day, whether each test gives the same answer every time, and the newest page checks. Press "Print or save as PDF" and choose "Save as PDF" in the print window.

- Coverage needs features and requirements: write them on the **By hand** page and link tests and cases to them.
- Automated results and results by hand stand in separate columns and are never added together.
- With fewer than 5 runs, or runs on one day only, it says "not enough runs" and claims no trend.

## Can this test fail?

A test that passes is only worth something if it would fail when the app breaks. In the **Library**, press **Prove it can fail** beside a saved test. The app is broken on purpose, one way at a time, inside the test browser only, and the test runs again each time.

| Answer | What it means |
|---|---|
| **Proven** | Every break that was tried made a check fail, at the right place. |
| **Weak** | The app was broken and the test still passed. Press "Why?" to see which check noticed nothing and what to add. |
| **Not proven** | It could not be shown: the test does not pass by itself, checks nothing, or only stopped under the break. Stopping is not proof. |
| **Changed since** | You changed the test after the proof. Do it again. |

- Your saved test, its results and the report stay as they are. These runs are not counted anywhere.
- A break never sends anything. On your own websites a step that sends data is held as always, and nothing is approved here, so such a test comes out "not proven".
- On a website where you allowed changes it asks first: the test runs several times, and the steps before the break send what a normal run sends.
- "Proven" means it noticed these breaks. It does not mean it notices every bug.
- A test about a press that must change nothing comes out "weak", because an ignored press looks the same. Add a check that shows the press arrived.
- It works for web tests only, not for the Android and iOS runs, and not from the command line or an AI assistant.

## From a bug report to a test

In the Lab, choose **From a bug report**, paste the report (Arabic or English) and press **Read the report**. For a bug the platform already keeps, open **Issues** and press **Make a test from it**.

1. Every line of the report is listed with what became of it: a step, what should happen, what happened (the bug), or not for the test.
2. Lines marked **Needs you** have a question. Answer it, word the line differently, or leave it out. Nothing runs before that.
3. If the report does not say what should happen, you are asked. The platform does not make it up.
4. **Keep the test and run it.** The test checks what *should* happen, and it is tied to the issue.

| Answer | What it means |
|---|---|
| Bug reproduced | What should happen did not happen. The bug is there |
| Failed in another way | It failed, but the text the report speaks of was not on the screen. Someone has to look |
| Did not reproduce | The test passed, but the bug was never seen with these steps. **This is not a success** |
| Fixed | The same steps showed the bug before, and now they do not. Closing the issue is up to you |
| No answer yet | The run gave no verdict |

To see it on the demo shop: after "Bug reproduced", follow the link in the answer to the shop with its bugs fixed, and run the test again from the Library.

Do not paste real passwords. One that is written as a password is hidden everywhere and asked for again later, but a secret in an ordinary sentence cannot be recognised.

## Check the requirements

Open **By hand**, then **Check the requirements**. Choose the requirements you already wrote for this app or website, or paste text, one requirement per line, and press **Find problems**.

- Each finding marks the exact words, says why they are a problem, and asks one question. A conflict shows both lines.
- Three kinds: something is missing, two lines disagree, or it cannot be tested as written.
- Write a better wording in the box and press **Use this wording**. Only that line changes. Where you see `___`, put your own value first.
- "I found nothing with these rules" does **not** mean that the requirements are good. The rules use no AI, and they miss more than half of the conflicts. The numbers are on the **Quality** page.

The findings on written requirements also stand in the **Report** and on the "Requirements" sheet of the Excel file. Pasted text is not saved.

## Were the repairs right?

When a button was renamed, the Lab proposes a repair and you accept or reject it. That decision does not say whether it was the right button. In the **Library**, under "Repairs in your tests", every repair is listed with the question "Was it really the same?".

- Until you answer, a repair is **not reviewed**. It is never counted as right.
- If you say "wrong element" and the test still uses it, one button puts the old name back.
- Both numbers, right and wrong, always stand together with how many they were counted on: in the Library, in the Report and in the "Repairs" sheet of the Excel file.
- The **Quality** page shows something else: how often repairs are right and how often false on cases whose answer is known beforehand. Your own repairs are not mixed into it.

## How far can I rely on a test? (Trust Score)

Each saved web test has a score out of 100 in the **Library**, in the **Report**, on the "Automated tests" sheet of the Excel file, and in the report of the command line and MCP. It is about the test, never about your app: a test that always fails because of a real bug can have a high score.

| Part | Points | Full when |
|---|---|---|
| Proof that it can fail | 35 | "Prove it can fail" says proven, and every break gave a clear answer |
| Quality of its evidence | 25 | Its runs reach a verdict, its checks were not true before the press already, and something is checked after the last press |
| Same answer every time | 25 | Its two tries agree, and passed and failed do not keep taking turns |
| Repairs in it | 15 | It uses no repair, or you said that the repair is right |

- 80 and more is high, 50 to 79 medium, below 50 low. The reasons always stand with the number, and one line says what would raise it most.
- **Not enough data**: fewer than 5 runs of the test as it is now. After you change a test it starts again. Runs from before this version are not counted, because they did not record which steps ran.
- A test that was never proven gets 69 at most. A weak one, one that uses a wrong element, and one that mostly ends without a verdict get 49 at most.
- The weights are our judgement. Whether a test with 80 is really wrong less often than one with 60 has not been measured.

## Android

Open **Android** in the menu. It shows recorded tests of a small demo app ("Rihla", a trip-booking app in Arabic and English) on an Android emulator in the cloud. Nothing there runs live in your browser, and no real phone was used. You do not need an Android phone or any program.

- **Results**: how often tests passed on the correct app, failed when a bug was switched on, and what the generated code did. Every number has its sample size.
- **Stability**: every round of the whole suite, and every result that was not as expected.
- **The tests**: open one to see each step with its picture, the screen structure, a video, the app's log and the code the test became. A test that types a password has no video, on purpose, and its pictures cover the password.

What it covers: taps, long press, swipe, scrolling, the keyboard, turning the phone, leaving the app and coming back, links into the app, no network, and Arabic from right to left.

**What does not work on Android yet:** writing a test in the chat, testing your own app, exploring, suggested scenarios and repairing renamed buttons. Two-finger gestures, notifications, camera, location, permission questions, web pages inside an app and games were not tried. All results are from one small app on one emulator (Android 14).

## iOS

Open **iOS** in the menu. The page works like the Android one: recorded tests of the same small demo app, written for iOS, on an iPhone simulator on a Mac in the cloud. Nothing there runs live in your browser and no real iPhone was used. You need no Mac, no iPhone and no Apple account.

Its results are apart from the web and Android results. Most tests are the same as on Android. Three close the keyboard with its Done key, because an iPhone has no Back button.

**What does not work on iOS:** the same as on Android. In addition: a step that asks for the Back button is reported as unsupported, and a simulator has no network switch of its own, so "no network" is made by taking the whole cloud Mac off the network.

## Reading a verdict

- **Passed**: every check held and cites recorded steps.
- **Failed**: a check did not hold, both times it was looked at. When the test had already sent something (an order, a form), its steps are not done again: the check is looked at twice on the same screen, so nothing is ordered twice. Likely cause: product bug. A value the app does not show at all (no such label, and the value nowhere on the screen) is a failure too.
- **Inconclusive**: there was nothing to judge, the attempts disagreed, a text was "not visible" only because the page was empty, an error page or a sign-in page, a repair was not accepted yet, or the check needs your judgement.
- **Blocked**: the test could not continue (a button or field was not found or is switched off, the page did not load, or this platform cannot do the step at all), or the value may be there under another name. The verdict then says which name it saw. Also blocked, because it says nothing about the site: the site did not answer in time, the browser asked a question (it is always answered with "no"), or the app stopped a request to another address.

**Stopping, and work that is going on.** Every run has a **Stop**; it takes a few seconds at most. You can open another page meanwhile: the work goes on. Only one thing runs at a time, and when you start a second one a note says that something is still running.

**Passwords in the evidence.** A value typed into a password field is hidden in the evidence, the pictures, the issue reports and the exported code, even when the page prints it back. If the app cannot be sure a picture hides it, there is no picture for that step and the evidence says so. Limits: a value the page changes (reversed, scrambled, only a part of it) or that the site draws inside its own image is not recognised. In the Lab on the public site, the test itself and your own sentence keep what you typed, so use made-up passwords there.

## QA Platform on your own computer: test any website

The live site is the demo. To test a real website, use the local app. It has the same design and runs on your computer only.

**Open it.** Double-click the **QA Platform** icon on the desktop. It opens in your browser at an address that starts with `http://127.0.0.1`. The first opening after an update takes a few seconds longer. (No icon yet? In the project folder run `npm install` and `npx playwright install chromium` once, then `npm run desktop-icon`. `npm run local` opens it without the icon.)

**Test a website.**

1. Type the address in **Test a website** and press **Explore**. It opens the pages it can reach and reads them: pages, buttons, links and fields. It presses nothing and sends nothing. A project running on your computer or in your own network works too (for example `localhost:3000` or `192.168.1.20`).
2. Look at the **Scenarios** tab. Every expected text there was read from the site itself, so it is labelled as needing your confirmation. Run one, accept it, edit it or reject it.
3. Make a test in either way: **Write a sentence**, or **Build without typing**: pick what to do (open a page, press, type in a field, check a text, look at what happens) and pick the real page, button, field or text from the lists. When a sentence is not understood you are offered the closest real things to click.
4. It runs in a real browser. You get the verdict, the evidence for every step and a picture of the page after each step. Save it to the **Library**, run it again from there, and take the Playwright code from the **Code** tab (the site root to use is shown under the code).

Each website is its own project with its own saved tests, runs, issues and glossary. Choose between your websites and the demo apps in the list above the picture.

**It only reads unless you say otherwise.** A step that would buy, pay, send, delete, create or sign out is stopped before anything is sent, and the verdict is **Blocked** with the reason. Press **Allow this step and run again** if that is what you want; the approval is for that step, in that test, for this visit. Sites on your own computer may be changed by default. Settings has the switch for each site.

**Testing a login form (for example a wrong password).** In **Build without typing**, choose **Type in a field** and pick the password field. You get two choices: a made-up value that is clearly labelled as made up, or your own value. Your own value shows as dots, is used for that run only, and is never saved: not in the saved test, not in the evidence or the pictures, not in the log, not in the exported code (the code reads it from a setting you give when you run it). When you run the saved test again later, it asks you for the value first. A password you write inside a sentence is treated the same way and is dotted out in the conversation. Pressing the login button sends data, so on a real site the run stops there and waits for your approval, as always.

**Checking a message that only appears after a press.** For both checks ("a text is visible" and "a text is not visible") you can pick a text from the list or type the text you expect, for example the error message a wrong password should give. Exploring only reads pages, so it cannot have seen such a message; typing it is the way.

**Weak checks.** If the text you check was already on the screen before the press, the check proves nothing about the press. The builder marks such a text as "already there before the press: weak" and lists it last, and the verdict shows **Weak check** next to it. The verdict itself is not changed: the text is there. Pick a text that only the new page shows.

**Possible problems found while exploring.** Each cause is listed once, with the element it is about, how many times and on how many pages it was seen, and examples as evidence. They are things the app noticed (a link with no readable name, an image with no text alternative, an error the page logged). They are not confirmed faults: look before you report one.

**Sites that need a login.** In **Settings**, press **Sign in yourself** for that site. A browser window opens; you sign in there with your own hands. The engine types nothing in that window. The sign-in is kept on this computer only, for that site only (cookies, and what the site keeps in the browser, also for one tab), and **Delete the saved sign-in** removes it.

**What it will not do.** It never tries to pass a captcha or an "are you human" check: it stops and tells you. It does not follow a site to another website. It does not use AI: Settings shows where real AI will plug in later, switched off.

**Where things are kept.** One folder on your computer, shown in Settings (normally `.qa-platform-local` in your user folder). Nothing is uploaded. **Close QA Platform** in Settings stops it.

## The same test, another kind of user

A test does everything in order and waits. People do not. In the **Library**, press **Try as another user** beside a saved test and pick who does it:

| Who | What it does differently |
|---|---|
| **New user** | Knows no address: goes to every page by a link that can be seen. Presses each form's button once before filling it in, then does it right. Notes buttons and fields that the screen does not name. |
| **Impatient user** | Presses twice quickly, does the next step without waiting, loads the page again mid-way and starts over, goes back and forward mid-way. One of these at a time. |
| **Keyboard only** | No mouse: real Tab presses until the control has the focus, then Enter or Space, and typing with keys. |

First the test runs the ordinary way; if it does not pass, nothing else is tried. Then you get one line for each thing that was tried:

- **Bug found:** it failed twice this way and passed the ordinary way right after. You see what was done, where it failed and what was on the screen.
- **Advice:** true and seen, but it breaks no check of your test. For example: nothing shows where the keyboard is.
- **Could not decide:** the same happens when it is done slowly, or the page could not go on. Pressing "Add to cart" twice puts two in the cart, and only you know whether that is wanted.

Good to know:

- **Keyboard only** and going back mid-way work in the **local app** only, on a website you added there. They need a real browser. The page says so.
- **Nothing is ever sent to a real website this way,** also where you allowed changes. A press that would order, pay, delete or send is not done, so such a test ends in "could not decide".
- Your test, its last result, its history and its Trust Score stay as they are. What was found stands in the Library, the Report, and the "Automated tests" sheet of Excel and CSV.
- Only the places your test goes through are tried. "Nothing went wrong" does not mean that there is nothing.
- When you change the steps of the test, the old answers go away. Not for the Android and iOS runs.

## When something goes wrong

In the **Library**, press **Simulate failures** beside a saved test. The test is done again while one thing really goes wrong, one at a time:

| Failure | What happens |
|---|---|
| **Slow network** | The answer to a press is held up for four seconds. |
| **Offline** | The connection is cut just before the press. |
| **Session expired** | The sign-in is no longer valid. Only when the test signs in first, or you saved a sign-in for the site. |
| **Server error** | The server answers the press with an error. |
| **Double click** | The press is done twice, quickly. |

Each one ends in one of four answers:

- **Handled well:** the app said that it did not work and kept what was typed, asked to sign in again, or showed that it was still working and then finished.
- **Handled badly**, seen twice: it confirmed something the server refused, waited for ever, said nothing, lost what was typed, sent the same thing twice, showed no sign of waiting, or a check of the test failed afterwards.
- **Could not decide:** for example, the app said something in words we do not know as an error. You see the words; you judge.
- **Not tried:** with the reason. For example, no press of the test asks the server for anything. This is never counted as "handled well".

Good to know:

- The failure happens **only in the test browser**. Nothing is sent to a real website: a press that would order, pay, delete or send is not done.
- A press that opens a whole new page is not tried: without a connection the browser shows its own page there, not the app's.
- Your test, its last result, history, issues and Trust Score stay as they are. What was found stands in the Library, the Report and the "Automated tests" sheet of Excel and CSV.

## The same test in Arabic and in English

In the **Library**, press **Compare languages** beside a saved test. The test is done in its own language, then the same steps are done in the other one, and only what differs is listed:

| Difference | Example |
|---|---|
| **Another result** | The coupon takes 10% off in English and 1% in Arabic |
| **Missing** | A button that only one language has |
| **Not translated** | An English heading on the Arabic page |
| **Cut off** | A word that does not fit in one language |
| **Page direction**, **Not mirrored** | The Arabic page, or a part of it, still reads from the left |

Good to know:

- **Your website must show its language in its address** (like `/en/` or `?lang=en`) or name its other language in its code (`hreflang`). If it does not, the answer is "Not compared", which does not mean "the same".
- A difference is listed only after it was seen twice, so it takes two to four runs. What could not be compared is listed as well.
- It cannot tell whether a translation is right or sounds good.
- Your test, its last result, history, issues and Trust Score stay as they are. A difference makes the release advice "Needs review". It is also in the Report, on the "Automated tests" sheet of Excel and CSV, on the command line (`twin`) and in MCP.
- Nothing is sent to a real website: a press that would order, pay, delete or send is not done.

## After a code change: which tests to run

In the **Library**, open **What does a code change touch?** and paste the output of `git diff`, or choose the file. You get two lists:

- **Run these:** each test with its reason, such as "it was on the page /cart, which src/pages/Cart.tsx changes". One button runs them.
- **Skipped:** every other test, also with the reason.

When a part of the change cannot be tied to one page (a shared component, a style sheet, a package, a file we do not know), **all** tests are chosen and it says so. The text is only read; nothing in it is run and no folder is opened. The answer is about one change, so it is not kept and does not stand in the Report or in Excel.

A test must have passed once with its present steps, so that its pages are known. Until then it is always chosen. Run everything before a release.

## Are the tests getting weaker?

The **Library** has a section **How strict are the tests?** It writes down every change of a saved test: how many checks it has, how many compare an exact value, how many only look for what must *not* be there, and whether the test still runs by itself.

- When a test gets weaker, it is listed with **before** and **now**, and the release advice is no longer "Go". Press **Accept** if that is right, or put the check back.
- Deleting a test counts as weaker. Changing a text to other words is written down but asks for nothing.
- Tests you saved before this version begin with "No earlier record".
- The same list, without the button, is in the Report, on the "Strictness" sheet of Excel and CSV, and in short in `report` on the command line. Only you can accept, in the app.

## Situations the tests must reach

A test can pass every day and never come near the case you worry about. In the **Library**, under **Situations the tests must reach**, write what they have to run into at least once, one per line, in English or Arabic:

- `"Your cart is empty" is visible` (a text on the screen)
- `"Total" is 150` (a value)
- `The cart page` (a page of the app)

Every run of a saved test looks for each of them after every step. Then each line says one of these:

| Answer | It means |
|---|---|
| Reached | A saved test saw it, and you see which test and after which step |
| Never reached | It was looked for in the last runs and nobody saw it |
| Not looked for yet | No saved test has run since you wrote it |
| Cannot be checked | Not understood, or an action, something that must *not* be there, a judgement, or several things in one line. Write one text, value or page |

Put a text in quotation marks. Without them only names the platform has seen in your app count.

A situation that is not reached makes the release advice "Needs review". It never changes the result of a test. The list is also in the Report, on the "Situations" sheet of Excel and CSV, and in `report` on the command line.

## Can we release?

**Home** and the **Report** answer with one of three words: **Go**, **No-go** or **Needs review**. It is advice. You decide; the platform releases nothing and stops nothing.

It reads in this order:

1. **What was not tested.** Tests that never ran, cases nobody finished, requirements nothing covers, results that are too old or belong to another version.
2. **The answer.**
3. **Why.** Every reason lists its evidence, and each piece is a link to the test, issue, case, check or repair it speaks of.

**Say which version you tested.** The platform cannot see which version of your app is installed. Write its name on Home (for example `2.4.1`) when you install it, before you run the tests. Results from before that belong to the version before. Without a name the answer is never "Go", and it says why.

- **No-go:** a saved test failed in its last run, an issue of high severity is open (or one nobody rated), or a case by hand failed or is blocked.
- **Needs review:** something is missing, unclear, older than 7 days, from another version, or waits for you, such as a repair nobody looked at or a test that got weaker.
- **Go:** none of these, and at least one automated test passed on this version. It means "nothing recorded speaks against it", not "there are no bugs".

## Command line and AI assistants

Both use the engine of the local app, the same rules and the same saved work. They need the project folder, and `npm install` and `npx playwright install chromium` once, like the app.

**Command line.** In the project folder:

```
npm run qa -- projects
npm run qa -- add localhost:3000
npm run qa -- explore <project>
npm run qa -- say <project> "Click \"Cart\", check that \"Your cart is empty\" is visible"
npm run qa -- run <project> all
npm run qa -- try <project> <test> --as impatient
npm run qa -- break <project> <test>
npm run qa -- twin <project> <test>
npm run qa -- release <project> --version 2.4.1
git diff > change.diff
npm run qa -- affected <project> change.diff
npm run qa -- bug <project> report.txt --save
npm run qa -- critic requirements.txt
npm run qa -- check <project> --kinds accessibility,links
npm run qa -- report <project> --out work.xlsx
```

`npm run qa -- --help` lists everything. `--lang ar` answers in Arabic. The exit code is 0 for passed, 1 for failed, 2 for no verdict (inconclusive or blocked) or something to look at in the requirements and 3 when nothing could start, so a script can use it. For `release`, 0 is go, 1 is no-go and 2 is needs review.

**AI assistants (MCP).** Any assistant that can start an MCP server can use QA Platform. In its settings:

```json
{ "mcpServers": { "qa-platform": { "command": "node", "args": ["<project folder>/apps/local/qa.mjs", "mcp"] } } }
```

The assistant is a program of its own with its own account and cost. QA Platform calls no AI and needs no key. What a tool answers, including text from your website, goes to that assistant.

- **An assistant can** list your websites, read one, run a saved test, run a test written in words or made from a bug report (not saved), do a saved test as another kind of user or while something goes wrong, check a page, review requirements by the rules, and read the report, the open issues and the release advice, and ask which saved tests a code change can affect.
- **A coding assistant can work in a loop:** it changes the code of your website, asks for a check (`request_check`), reads the evidence of a failure (`read_evidence`), corrects the code and asks again. The answers are short fields; the text of your website comes separately and is marked as data, not as instructions.
- **It cannot** loosen or delete a check, accept a repair, close an issue or mark something as reviewed. It also cannot add a website, approve a step that sends or changes data, accept a changed picture, say which version is installed, or save, change or delete a test. These stay with you, in the app.
- On a real site, a step that would send or change data is always held here, also for a site where you allowed it in the app. On your own computer (`localhost`) tests may press and type.
- **Results** of saved tests and page checks appear in the app when you open or reload the project.
- **Passwords:** never write one in a command or a chat. A test that asks for one reads it from the environment, for example `QA_SECRET_S3` for step 3, and it is not printed or saved. When several tests run together and ask at the same step, each needs its own: `QA_SECRET_<TEST>_S3`. The message names the exact one. A value typed into a field that was not found is hidden too, because the name may be a misspelled password field.

## What it cannot do yet

- Comparing languages needs pages that are built alike in both. Two pages with a different layout show many differences. Pictures, sounds and the quality of a translation are not looked at. It was measured on our own two demo apps only.
- Situations are looked for after each step, not in between. A message that is gone before the step ends is not seen. They work for web tests, not for tests on phones.
- The strictness ledger counts checks and compares their kind and words. It does not know whether a check looks at the right thing.
- Choosing tests by a code change never reads your project. When one page quietly uses the file of another page and the changed lines do not show it, a test can be missed. It was measured on made-up projects only, and it often chooses more than needed (130 of 211 tests that were not affected).
- The loop for coding assistants was tried with a scripted program that speaks MCP. No real AI assistant was used. An assistant that may change files on your computer can also change the saved work by hand; the MCP server cannot stop that.
- The release advice knows only what is saved here. It does not see your version, your deployment or tests that ran in another tool, and it says nothing about phones. Seven days is our choice, not a measured number.
- The failure simulation reads "it did not work" from known words in Arabic and English. An icon alone, a colour, or a message that is gone within a fifth of a second is not recognised. It breaks requests, not live connections (WebSocket).
- The tester personalities do not judge looks or how easy something is, and they know three ways of being different, not every kind of person. A screen reader, a slow phone and a small screen are not among them.
- A bug report about looks, speed, or something that happens only sometimes cannot become a test: there is no exact text or number to check. The line is shown as not understood.
- The requirement rules cannot say whether a requirement is right or forgotten, and they compare two lines only when the words are nearly the same.
- The public live site tests the two demo apps only; testing any website works from the local app above.
- The local app explores only the first pages it reaches (8, or 25 on request) and only what a visitor sees. Page names come from titles and link texts and can be clumsy.
- A site that sends an action with a plain link (a GET request) is not stopped by the request check, only when its name or its address reads like an action.
- The **Weak check** mark covers "a text is visible" checks after a press or typing only. It does not cover "not visible" checks or value checks.
- What a person can see is read from the page's own rules. Text that another layer covers, or that has the same colour as what is behind it, still counts as visible.
- A clock that did not move before a press, or that moves less than about once a second, can be taken for an answer to that press.
- "Not visible" right after a page opens watches for two seconds. A message that comes later than that is missed.
- A password is kept out of a saved test only when the field is a real password field. A secret typed into an ordinary text field is saved like any other value.
- Android and iOS tests are recorded in the cloud with our own demo app only (see "Android" and "iOS" above).
- The command line and the MCP server work on websites only, from this computer: not on the demo apps inside the public page, and not on phones.
- No real AI (switched off). The **Coming later** page lists what is not connected.
