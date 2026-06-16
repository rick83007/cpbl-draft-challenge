# CPBL Draft Challenge

A static CPBL fantasy draft challenge game for GitHub Pages.

## Play Locally

Open `index.html` in a browser.

No backend and no npm install are required.

## Deploy To GitHub Pages

1. Create a GitHub repository.
2. Commit these files.
3. In GitHub, open `Settings -> Pages`.
4. Set the source to the repository branch and root folder.
5. Open the generated Pages URL.

## Game Format

- 8 rounds.
- Each round rolls one year-team pool.
- 26-player roster:
  - 13 hitters
  - 13 pitchers
- Hitters:
  - C, 1B, 2B, 3B, SS, OF, OF, OF, DH
  - Backup C
  - Corner IF
  - Middle IF
  - Backup OF
- Pitchers:
  - 5 SP
  - 6 RP
  - 2 CL
- Each round:
  - Draft 1 to 2 hitters.
  - Draft 1 to 2 pitchers.
  - The app dynamically tightens min/max picks so the roster always finishes exactly.

## Information Modes

- `Box Score | 數據公開`
  - Shows basic stats.
- `Scouting Report | 球探報告`
  - Shows team-relative category rankings.
- `Gut Call | 直覺選秀`
  - Shows only names and eligibility.

## Challenge Links

After finishing a draft, share the generated challenge link.

Friends receive:

- the same mode
- the same 8 rounds
- no visible prior results until they finish

The link supports relay-style comparison for up to 4 players.

Without a backend, links can fork if the same link is sent to multiple people at once. Use the newest completed link as the relay link.

## Data

`data/game-data.js` contains the generated CPBL official-derived dataset used by the game.

Current bundled dataset:

- Seasons: 1990-2025
- Team-seasons: 154
- Eligible hitters: 2519
- Eligible pitchers: 2154
- Source: public CPBL official record and player defense pages

The data file is static and can be hosted directly on GitHub Pages.

To regenerate the CPBL-derived static dataset:

```powershell
python scripts\build_cpbl_data.py --start-year 1990 --end-year 2025 --out data\game-data.js
```

For a faster parse-only smoke test:

```powershell
python scripts\build_cpbl_data.py --start-year 2024 --end-year 2024 --quick --out work\test-game-data.js
```

The full data build performs many read-only requests to CPBL pages, including player defensive records for position eligibility. Run it politely and expect it to take time.

## Scoring Summary

The app uses precomputed player scores from the data file.

The intended official-data scoring model:

- hitters are scored mainly by OPS+, OBP/BB%, SLG/power, baserunning, and PA
- hitters are compared mostly against same-year same-position pools
- SP/RP/CL use separate formulas
- small samples regress toward average
- final TeamScore converts to a 120-game record

The scoring model is original to this project and is not CPBL's official evaluation.
