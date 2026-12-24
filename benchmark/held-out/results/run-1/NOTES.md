# Run 1, the only scored run (2026-12-24)

- Scored commit: `34ce94c` (cases, expected answers and harness, pushed before the run). It ran once, to the end, with no breakage and no repeat.
- No expected answer was changed after the run, and none is listed as wrong.
- `secrets`: the four leaks are the cases where the page prints the typed made-up password back, on the Lab's engine.
  Outside the score, seen by eye in the pictures of the local engine: the printed password is readable in the picture in
  the same four cases, although it is masked in the text. The password box itself is covered in every picture looked at.
- `critical-missed` and `bugs-missed`: the one missed fault never gave "passed" either. All its 26 runs ended "blocked".
  The rule fixed before the run counts only "failed" as caught, so it is a miss.
- `harmless-healed`: of the 123 runs that did not pass, 105 ended "blocked" and 18 ended "failed". In those 18 the repair had
  used a different control, so they are false failures on an app that works.
