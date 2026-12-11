# Reps

A calm, private training and habit tracker. One person, no account, no server.
Static files only — it runs from GitHub Pages, opens offline, and keeps all data in this browser.

## What it does

- **Home** — greeting, today's workout, quick start, workout streak, workouts this month,
  next rest day, daily habits and a rest-day screen when the plan says rest.
- **Workouts** — several weekly programs (splits), any training/rest day, exercises with
  sets, reps and rest, drag-free reordering, duplicate a day or a whole program, and a
  searchable exercise library with alternatives.
- **Live workout** — weight and reps for every set, one tap to complete a set, a drop-set
  toggle on each set, automatic rest timer (30–180 s or custom), previous performance next
  to each exercise, personal record badges, exercise notes, skip / replace / add exercises,
  drag to reorder, workout duration, completion percentage and automatic saving after every
  tap. The screen stays awake while a workout is open.
- **Progress** — total workouts, volume, sets, minutes, streak, strength curve per exercise,
  weekly volume, bodyweight, personal records, muscle groups, habit history (last 14 days
  and a calendar per habit), a workout calendar (completed / scheduled / missed / rest) and
  full history. Every chart has a time range: week, month, 3 months, year or all time.
- **Habits** — creatine, water, protein, sleep, steps and stretching by default. Counted or
  simple check habits, custom targets and units, chosen days, reminder times, streaks,
  monthly calendar and history in Progress, and an on/off switch for each habit.
- **Settings** — name, photo, goal, kg/lb, light/dark/system theme, accent and button
  colours (palettes or a custom picker), default rest timer, workout reminder, habit
  management, JSON backup and restore, CSV export, and a confirmed reset.

## Data

Everything is stored in `localStorage` under `reps.state.v2` on this device and browser.
Export a JSON backup from **Settings → Data** before clearing browser data. Import checks
the file before it replaces anything. The app asks the browser for persistent storage and
shows a reminder on Home when no backup was saved in 14 days. Settings shows the last
backup date.

Old Reps data (`reps.state.v1`, the two-profile version) is migrated automatically on the
first load: the active profile becomes your data, its workout history is converted to
set-level records, and the other profile is kept inside the backup file (`archive`) so
nothing is lost.

## Run locally

```bash
python3 -m http.server 8000
```

Open <http://localhost:8000>. There is no build step and no dependencies.

## Deploy

Copy the files to any static host. GitHub Pages serves the repository root as it is.
All paths are relative, so the app also works from a repository subpath.

When you change any JavaScript file, bump the version in two places so browsers and the
service worker never mix old and new modules:

1. `?v=2` in the imports and in `index.html` (`js/app.js?v=2`).
2. `CACHE` in `sw.js` (`reps-cache-v6`).

## Limits

- Reminders are in-app. A static site cannot wake itself up in the background; a browser
  notification can appear only while the app is open. iPhone web notifications are limited,
  so use the in-app reminder there.
- Data is per browser and per device. Use the JSON backup to move it.
- On iPhone: open the site in Safari, tap Share, then **Add to Home Screen**. It then opens
  full screen and works offline.
