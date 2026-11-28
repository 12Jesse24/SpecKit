# Classroom Guided Notes Quick Response

## Prerequisites

- Node.js LTS and npm
- A Google service account with the Google Sheets API enabled
- A supported single-question Guided Notes spreadsheet

## Configure credentials

1. If `.env` does not already exist, copy `.env.example` to `.env`:

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```

2. Set `TEACHER_USERNAME` and `TEACHER_PASSWORD` in `.env`.
3. Place the service-account JSON key under `secrets/` and set
   `GOOGLE_SERVICE_ACCOUNT_KEY_FILE=./secrets/service-account.json`.
4. Share the Guided Notes spreadsheet with the service account when using live Sheets.

Never commit `.env`, `credentials.json`, service-account keys, or files under `secrets/`.
Do not paste credential values into source files, test output, or issue reports.
The `.env.example` file contains placeholders only and should remain tracked.

## Install and start

From the repository root:

```powershell
npm install
npm run dev:server
```

In a second terminal:

```powershell
npm run dev:web
```

Open the Vite URL shown in the web terminal (normally `http://localhost:5173`).
The development server uses port `3000` and `./data/development.sqlite`.

For a local demo, log in with the teacher credentials from `.env`, import the supported
Guided Notes spreadsheet, open a question, log in as a student, submit an answer, settle
the activity, then trigger “寫回 Guided Notes”.

## Verify

```powershell
npm test
npm run typecheck
npm run test:stress
```

The stress command generates 100 virtual students in code and starts its own server on
port `3101` with `./test-data/stress-test.sqlite`. On repeat runs it clears only the
activity data inside that dedicated test database. It refuses alternate or development
database targets and does not call Google Sheets. The test database is ignored by Git.

To confirm which sensitive files Git ignores without opening them:

```powershell
git check-ignore -v .env credentials.json test-data\stress-test.sqlite
```
