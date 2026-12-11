# Reps

A minimalist gym and habit tracker for two people. Static site, no backend, no account.

Each profile keeps its own weekly workout plan, habits, creatine setting and history.
All data stays in the browser (LocalStorage) and can be exported as JSON.

## Run locally

```bash
python3 -m http.server 8000
```

Open <http://localhost:8000>.

## Deploy

Copy the files to any static host. GitHub Pages serves the repository root as it is; there is no build step.
All paths are relative, so the app also works from a repository subpath.

## Data

Data lives in this browser only. Export a backup from **Profile → Your data** before clearing browser data.
Import checks the file before it replaces anything.

## Notes

- Creatine reminders are in-app. A static site cannot schedule notifications in the background.
  A browser notification can appear only while the app is open, and iOS Safari does not support it.
- On iPhone: open the site in Safari, tap Share, then **Add to Home Screen**. It then opens full screen and works offline.
