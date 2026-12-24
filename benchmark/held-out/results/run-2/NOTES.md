# Run 2, "after fixes" (2026-12-24)

- Asked for by the owner after the Stage 3X fixes (pull request 11). Scored commit: `0019ff7`, pushed before the run. Its
  product code is that of main at `4f61ad2`. It ran once, to the end, with no breakage and no repeat.
- Cases, expected answers, targets and counting rules are those of `34ce94c`. The web and local apps were rebuilt just before.
- Before the run, the harness's dry run also typed the 12 made-up passwords, as it had before run 1. Only the number of
  pictures was looked at.
- `secrets`: still 4 on the Lab's engine, for one reason only. Evidence, events and exported code no longer hold the password;
  the engine's live reading of the page does (`survey` in `secrets-inpage.json`), and the rule counts it. In run 1 all of
  evidence, events and reading held it.
- Pictures of the same four cases, looked at by eye, outside the score: the printed password and the password box are
  covered in every one. Pictures left out on purpose: 0 (counted separately in `secrets-browser.json`).
- `critical-missed` and `bugs-missed`: the same fault as in run 1, again "blocked" in all its 26 runs.
- Single verdicts (`compared.json`): 116 moved, none away from "passed". 34 now pass; 82 went from "failed" to "blocked"
  because a wrong repair is no longer made.
- 23 runs under harmless changes passed without a repair in run 1 and pass with one now.
- The run took 31 minutes, run 1 took 23. Replaying generated code, which does not use the engine, was slower too, so part of
  it may be the computer. The cause was not measured.
