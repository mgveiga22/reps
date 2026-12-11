# Reps

A calm, private training and habit tracker. One person, no account, no server.
Static files only — it runs from GitHub Pages, opens offline, and keeps all data in this browser.

## What it does

- **Home** — custom or automatic greeting, today's workout, quick start, weekly goal ring,
  workout streak, workouts this month, next rest day, daily habits, recent activity and a
  rest-day screen when the plan says rest.
- **Workouts** — several weekly programs (splits), any training/rest day, exercises with
  sets, reps, rest and an optional target weight, drag-free reordering, duplicate a day or
  a whole program, and a searchable exercise library with alternatives. A new workout
  starts each exercise with its target weight, or with the top set of your last session
  when no target is set.
- **Live workout** — weight and reps for every set, one tap to complete a set, a drop-set
  toggle on each set, automatic rest timer (30–180 s or custom), previous performance with an
  improved / matched / lower comparison, supersets (two exercises, rest after the pair),
  personal record badges, exercise notes, skip / replace / add exercises, drag to reorder,
  workout duration, completion percentage, automatic saving after every tap and a completion
  summary with volume and new records. The screen stays awake while a workout is open.
- **Progress** — a weekly report (workouts, volume, exercises, time, habits, new records and
  the biggest strength gains), total workouts, volume, sets, minutes, streak, strength curve
  per exercise, weekly volume, bodyweight, body measurements, progress photos, personal
  records, muscle groups, habit history (last 14 days and a calendar per habit), a workout
  calendar (completed / scheduled / missed / rest) and full history. Every chart has a time
  range: week, month, 3 months, year or all time.
- **Habits** — creatine, water, protein, sleep, steps and stretching by default. Counted or
  simple check habits, custom targets and units, chosen days, reminder times, streaks,
  monthly calendar and history in Progress, and an on/off switch for each habit.
- **Settings** — name, photo, greeting, goal, kg/lb, light/dark/system theme, accent and
  button colours (palettes or a custom picker), default rest timer, weekly workout goal,
  default sets and reps for new exercises, workout reminder, habit management, JSON backup
  and restore, CSV export, the automatic daily recovery point, and a confirmed reset.

## Data

Everything is stored in `localStorage` under `reps.state.v2` on this device and browser.
Progress photos live in `reps.photos.v1` (compressed, so a workout tap never rewrites them)
and a daily recovery point is kept in `reps.autobackup.v1`. Export a JSON backup from
**Settings → Data** before clearing browser data; it includes photos. Import checks the file
before it replaces anything. The app asks the browser for persistent storage and shows a
reminder on Home when no backup was saved in 14 days. Settings shows the last backup date and
the automatic recovery point with a restore button.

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

1. `?v=4` in the imports and in `index.html` (`js/app.js?v=4`).
2. `CACHE` in `sw.js` (`reps-cache-v9`).

## Limits

- Reminders are in-app. A static site cannot wake itself up in the background; a browser
  notification can appear only while the app is open. iPhone web notifications are limited,
  so use the in-app reminder there.
- Data is per browser and per device. Use the JSON backup to move it.
- On iPhone: open the site in Safari, tap Share, then **Add to Home Screen**. It then opens
  full screen and works offline.
