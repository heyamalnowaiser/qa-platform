# Security review (Stage 10, 2026-12-27)

Done by the same project: two AI reviewers read the code as an attacker would, one the local side and one the web side, and tried their ideas on scratch copies. It is no independent audit. Every problem below was reproduced or shown in the code, fixed, and has a test.

## Problems found and fixed

| # | What could happen | Now | Test |
|---|---|---|---|
| 1 | On a read-only website, a link that sends data by script was let through, because "a link only opens a page" | A link is watched like a button. Only the page it brings may load freely | `e2e/local/safety.spec.ts` |
| 2 | A page could send what was typed or pressed a second later ("saved automatically"), when the step was already over | Sending stays shut until a new page arrives or the person approves. The note names the step to approve | same |
| 3 | A page could move the browser to another website by itself, and the next step would read it or type a password there | The address is checked before and after every step. Nothing is read or typed there | same |
| 4 | Live connections (WebSocket) and shared workers went past the read-only rule | Messages are stopped and shared workers are switched off on a site that may not be changed | same |
| 5 | An address that is an action (`/logout`) was opened like a page | Held for approval; page checks refuse it | same, `outside.spec.ts` |
| 6 | A window the site opened could stop the local app during a page check; so could a request for the address `//` | Neither does | `outside.spec.ts`, `safety.spec.ts`, `guard.test.ts` |
| 7 | A `robots.txt` written on purpose could keep the app busy for a very long time | A matcher whose time grows with the length only | `web.test.ts` |
| 8 | A `robots.txt` that sends us elsewhere was not followed, so its rules were missed | Followed on the same host, three times at most | `untrusted.test.ts` |
| 9 | An error text of a website reached an AI agent outside the marks for untrusted text; control characters could reach the terminal | Marked; control characters are removed | `untrusted.test.ts` |
| 10 | A typed password that a page shows again was visible in what exploring reads live (it was already hidden in kept evidence) | Hidden there too, in both engines | `secrets.test.ts` |
| 11 | An imported file could point a test of the demo apps at the QA Platform page itself, and press its buttons | Only addresses inside the demo apps open | `host.test.ts` |
| 12 | An imported file with broken steps or results stopped a page at every visit | Such parts are left out. A file that cannot be read changes nothing | `workspace.test.ts` |
| 13 | A password written by hand into edited test code was kept and exported | Taken out when saved and when exported | `workspace.test.ts` |
| 14 | Odd forms of an address (`\\host`, `/\host`) passed the check for "a path inside this site" | One strict rule for all places | `web.test.ts` |

## Checked, no problem found

- Local server: who can connect (this computer only), Host, Origin and Sec-Fetch-Site, the token of each start, JSON only, file paths, size limit, no CORS.
- Command line and MCP: which tools an agent has, and that none loosens a check, accepts a repair, closes an issue or names a version.
- The site: Content-Security-Policy, page text shown as text only, evidence shown without scripts in a closed frame, exports to Excel and CSV (no formulas), generated code (a hostile name cannot leave its quotes).
- Workflows: read-only by default, publish rights only on the publish job, actions pinned to full commit ids, no stored secret.
- Dependencies: `npm audit`, 0 known vulnerabilities on 2026-12-27. The secret scan of `npm run check` found nothing.

## Known limits, accepted

- Another user of the same Windows computer can open the local app while it runs.
- The session of a website you signed in to is a plain file in your user folder, until you delete it there.
- A website that asks for its data by POST (many do) is held for approval more often than before.
- GitHub Pages cannot forbid other websites to show our page in a frame. The local app does forbid it.
- A very long, specially made text can keep the page busy for some seconds. It is your own text, on your own device.

## Not checked

- No outside expert, and no attack tool, looked at it.
- A real website with a real sign-in. The attacks ran against made-up websites on this computer.
- What a website can do to Chromium itself; we rely on Playwright's version.
- How much memory a huge `robots.txt` or API answer takes.
- The switched-off AI adapter, beyond the fact that nothing starts it.
