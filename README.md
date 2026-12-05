# Willi Server Hub

The homepage at [willi-server.com](https://willi-server.com/) lists William Riegler's current projects, hosted services, and upcoming work. The root of this repository contains the live HTML, CSS, JavaScript, and artwork.

## Local development

Install the browser test dependencies.

```powershell
npm ci
```

Install the Playwright browser engines if they are missing.

```powershell
npx playwright install chromium firefox webkit
```

Serve the site from the repository root.

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

Run the browser checks in a second terminal.

```powershell
npm test
```

## Deployment

The homepage updater on the hub pulls the `main` branch of this repository over HTTPS. It stages the static files, checks Nginx and the served pages, and retains the previous release for rollback.

```bash
sudo update-willi-service
```

The installed updater is maintained separately from routine website deployments. Review and install changes to `updateMain.sh` explicitly before using them on the hub.
