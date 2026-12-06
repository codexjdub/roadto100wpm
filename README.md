# Road to 100 WPM

A research-backed typing coach built from the ground up to take you to **100 words per minute** — focusing on the habits that actually break plateaus: consistent finger mapping, key overlap (40–70% rollover), eyes-up read-ahead, quick typo recovery, and fast/clean daily intervals.

**Use it here:** https://codexjdub.github.io/roadto100wpm/

## Three simple tabs

- **Today (`#/today` & `#/session`).** Always gives you one clear next step. First visit: a 60-second starting speed check. Every day after: your adaptive 20-minute routine tailored to your current phase (Phase 1 Mechanics → Phase 2 Rollover & Flow → Phase 3 Breaking to 100 WPM), plus the single biggest thing slowing you down right now.
- **Practice (`#/practice`).** Plain-English cards for every drill and all 8 short technique lessons — Speed Test (with optional moving pace guide), Real Sentences (books & Wikipedia), Key Overlap (Rollover), Read-Ahead Drill (hides the current word on first key), Fix Your Slowest Pairs (bigrams & trigrams), Trouble Words (clears each word smoothly twice), Type Your Own Text, and Lessons 1–8.
- **Progress (`#/progress`).** Your monthly consistency calendar, speed/accuracy/key-overlap trends against the 100 WPM goal line, an interactive 26-key QWERTY weakness map, slowest letter pairs & 3-letter chunks, and JSON backup/restore.

## Your data

Everything stays locally in your browser (`localStorage` key `rt100.v2`) and nothing is sent anywhere. Use **Export backup (JSON)** on the Progress tab to back up or move devices.

## Running locally

Open `index.html` in any browser (or serve with `python3 -m http.server`). Zero build step, zero dependencies.

## Tests

GitHub Actions runs both suites on every push:

- **Unit tests (Node):**

  ```bash
  node --test tests/*.test.js
  ```

- **End-to-end browser tests (headless Chrome):**

  ```bash
  bash tools/browser_tests.sh
  ```

## Versions

Before pushing a release, bump the version everywhere (`version.json`, `index.html`, and `?v=` asset links):

```bash
python3 tools/bump_version.py <new-version>
```

## Texts and licenses

- Classic literature excerpts are public domain via [Project Gutenberg](https://www.gutenberg.org/).
- Wikipedia excerpts are by Wikipedia contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), lightly edited for typing with revision links preserved in `js/texts.js`.
- `tools/build_texts.py` rebuilds `js/texts.js` from source anchors.
