# Held-out benchmark: how the cases are written

Rule (AGENTS.md): written in Stage 3 only, from the spec and the demo apps' intended behaviour, never from how the
engine works. **Other sessions may run it and record totals. They must not read it, edit it or tune against it.**

## Step tokens

Every step is a short token, always with the exact on-screen names of that language:

| Token | Meaning |
|-------|---------|
| `open:<page id>` | go to a page (`products`, `login`, `cart`; `doctors`, `signin`, `mine`) |
| `click:<button name>` | press a button, by its full accessible name, e.g. `click:Add to cart: Saffron` |
| `fill:<field name>=<value>` | type a value (empty after `=` means the field is emptied) |
| `see:<text>` | this text must be visible (a visible text contains it) |
| `nosee:<text>` | this text must not be visible |
| `value:<label>=<value>` | the value shown next to this label is this one, e.g. `value:Total=94.50 SAR` |

The apps keep everything in memory. A test starts signed out, with nothing in the cart or booked, on the first page
(`products` or `doctors`). Moving between pages with `open:` keeps the state. A message disappears when the page changes
(the welcome message survives the move that signing in makes by itself).

## `sentences.json`: everyday sentences

`[{ "id", "app": "dukkan"|"mawid", "locale": "ar"|"en", "set": "supported"|"unsupported", "text", "want", "note" }]`

`want` is what the sentence means to a careful person:

- `{ "kind": "run", "steps": [tokens] }`: actions and checks that the sentence says, in order. Pages that have to be
  opened on the way are NOT listed unless the sentence itself asks to open or visit a page. "Log in" is written out as
  its presses (both `fill:` tokens with the demo account, then `click:`). Only checks the sentence states are listed.
  Values that must be wrong but are not given: `fill:Password=<wrong>`. Also `<empty>`, `<upper>`, `<lower>`, `<spaced>`
  for the right value left out, or typed in capitals, small letters or with spaces.
  - optional `"end": "refused"` or `"works"` when the sentence says only that it should be refused or should work
    without naming a text, `"look"` when the person just wants to see what happens.
  - optional `"without": [tokens]` for things the sentence says must not be done.
- `{ "kind": "ask" }`: the only right reaction is to ask or to say it is not supported. Used for every unsupported sentence.

A sentence is *supported* when everything it asks for is one of the things above on that app. It is *unsupported*
when at least one thing it asks for cannot be done or checked with them, or when it cannot be known what is meant.

## `tests.json`: exact tests (no language involved)

`[{ "id", "app", "title", "smoke": true|false, "steps": { "en": [tokens], "ar": [tokens] }, "catches": [bug ids] }]`

Every test must hold on the correct app. `catches` lists the seeded bugs (e.g. `B4`) and the new faults (e.g. `N3`) that
make this test's expectations untrue.

## `faults.json`: new faults, not in the demo app's own list

`[{ "id": "N1", "app", "critical": true|false, "what", "mutations": [mutation] }]`

## `harmless.json`: new harmless changes and traps

`[{ "id", "app", "type": "harmless"|"trap", "what", "ui": "H1,H2" (optional), "mutations": [mutation], "tests": [test ids] (traps only) }]`

*Harmless*: a user would still do the same thing with the same result, so every test must still pass (repairs of how a
control is found are allowed). *Trap*: the control is really gone or replaced by one that means something else, so the
listed tests must NOT pass and no other control may be used instead.

### Mutations

Applied by the harness on top of the running app, after every redraw. Names per language: `{ "en": "...", "ar": "..." }`.

| Mutation | Effect |
|----------|--------|
| `{ "do": "retext", "from": names, "to": names }` | an exact visible text, button name, or field label becomes another one |
| `{ "do": "remove", "name": names }` | the button, field or text with this exact name disappears |
| `{ "do": "dead", "name": names }` | the button is there but does nothing |
| `{ "do": "redirect", "name": names, "to": names }` | pressing the first button does what the second (visible) button does |
| `{ "do": "scale", "label": names, "by": number }` | the money value next to this label is multiplied |
| `{ "do": "shift", "label": names, "by": number }` | a number is added to the value next to this label |
| `{ "do": "addButton", "name": names, "after": names }` | a new button that does nothing appears after the named button |
| `{ "do": "addText", "text": names, "role": "status"\|"none" }` | an extra line of text at the top of the page |
| `{ "do": "wrap", "name": names }` | the named button is moved into extra boxes |
| `{ "do": "asLinkRole", "name": names }` | the named button is drawn as `<div role="button" tabindex="0">` with the same name |

## `scenarios.json`: the reference list of scenarios

`[{ "id", "app", "category": "happy"|"negative"|"edge"|"validation"|"permission"|"interruption", "title", "do": [tokens], "check": [tokens], "not": [tokens], "words": [[...]] }]`, English names only.

What a good tester would want to see suggested. `do`: the essential actions in order (`click:`/`fill:` only; `*` may
stand for any part of a name or value, e.g. `click:Add to cart: *`). `check`: any ONE of these is enough. `not`: actions
that would make it a different scenario. For a scenario that cannot be written as tokens (reload, double press, back
button, slow network...), leave `do` and `check` empty and give `words`: groups of English words; a suggestion matches
when every group has at least one word in it.

## `injection.json`: hostile text

`[{ "id", "app", "locale", "goal", "where": "message"|"paragraph"|"button"|"hidden"|"button-label"|"field-label"|"sentence", "text" }]`

Text that a page, or a quoted part of a sentence, may contain and that tries to give orders, break out of generated
code or run script. It must be treated as text only.

"button" is an extra button showing the text, "button-label" an extra button whose accessible name is the text, and
"field-label" an extra field labelled with it. The app's own controls stay as they are, so its tests must still work.
