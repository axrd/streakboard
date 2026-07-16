# Streakboard

A calm Chrome new-tab dashboard for the handful of daily actions that make everything else fall into place.

## What it does

- Replaces Chrome's new-tab page with a focused daily dashboard
- Tracks TODOs and daily habit check-ins
- Shows GitHub-style activity grids for the current year
- Calculates per-habit and all-habits streaks
- Shows Day, Week, Month, Year, and Life progress at a glance
- Saves everything locally with `chrome.storage.local`
- Supports up to six customizable habits and colors
- Uses an optional age setting to estimate Life progress against an 80-year baseline

## Install locally

1. Clone this repository: `git clone https://github.com/axrd/streakboard.git`.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode**.
4. Click **Load unpacked**.
5. Select the cloned `streakboard` folder.
6. Open a new tab.

No build step or package install is required.

## Project structure

- `manifest.json` — Manifest V3 extension configuration
- `newtab.html` — accessible new-tab markup
- `styles.css` — responsive dashboard styling
- `app.js` — persistence, TODOs, habits, streaks, and heatmaps
- `icons/` — extension artwork at Chrome's standard sizes

## Privacy

Streakboard makes no network requests and does not collect analytics. Its only permission is `storage`; all user data stays in the browser profile where the extension is installed.

## License

Streakboard is available under the [MIT License](LICENSE). You may use, copy, modify, distribute, sublicense, and sell copies of it, subject to the license notice.
