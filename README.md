# Golf.com.au Friends Score Extract

Extracts friends' golf.com.au handicap scores for the current golf week.

## Rules

- The user logs into golf.com.au manually when needed.
- Start Date is always the previous Sunday, excluding the current day. If run on a Sunday, use the Sunday 7 days earlier.
- Extract date window is Start Date through Start Date + 6 days.
- Scan all Friends.
- Output CSV columns: `Golf ID`, `Golfer Name`, `Date Played`, `Course`, `Hcp Score`.
- Ignore scores played at `Torquay GC`.
- Ignore incomplete rows with:
  - a slashed-zero/disambiguation marker in `Hcp Score`
  - a `9H` / nine-hole marker in `Hcp Score`
  - `!` in `Gross Diff`
  - an hourglass beside `Gross Diff`
- On the live profile score table, a 9-hole marker may also appear through the tee marker text such as `1-9` or `10-18`; treat that as a 9-hole score and ignore it.
- On the live profile score table, an hourglass beside `Gross Diff` may be exposed to the scraper as `Daily Diff = --`; treat that as the same incomplete-score marker.
- If a golfer has multiple valid rounds in the extract window, output only the round with the highest numeric `Hcp Score`.
- If no valid score remains for a golfer, output fallback:
  - `Date Played` = Start Date
  - `Course` = `None`
  - `Hcp Score` = `0`

## Setup

```powershell
npm install
npx playwright install chromium
```

## Run

```powershell
npm run extract
```

The script opens a visible Chromium window using `playwright-profile/` so your golf.com.au login can be reused. Log in manually if prompted, navigate to the Friends area if needed, then return to the terminal and press Enter.

By default the CSV is written to `dist/friends-score-extract-YYYY-MM-DD.csv`, where the date is the Sunday Start Date.

## PDF Score Scanner

To choose a PDF from your computer and display the top 5 male and top 5 female scores:

```powershell
npm run pdf-app
```

Then open `http://localhost:4173` in your browser and select the PDF. The scanner reads the PDF in the browser and supports the CPL results report layout, where home-team players are listed as `Name(gender) Score` and away-team players are listed as `Score Name(gender)`. Use the Best score dropdown to switch between highest-score and lowest-score ranking.

## Notes

Golf.com.au markup can change, so the browser adapter in `src/extract.js` is intentionally isolated from the weekly date and score filtering rules in `src/rules.js`.
