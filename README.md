# Bision

**Smarter sourcing. Stronger suppliers. Better decisions.**

Bision is a procurement-focused supply chain intelligence platform for small and medium businesses. It includes supplier comparisons, purchase requests and approvals, inventory tracking, cost analysis, descriptive forecasts, risk alerts, spreadsheet imports, CSV exports and a contextual knowledge center.

This distribution contains the latest corrected frontend, backend and automated tests, plus an independent local SQLite launcher. No hosted business records, credentials, user identities or private deployment IDs are included.

## Run on your own computer

Requires **Node.js 24 or newer**. No packages or API keys are necessary.

1. Extract the complete ZIP into a folder named `Bision`.
2. Open a terminal in that folder.
3. Run:

   ```bash
   npm start
   ```

4. Open **http://127.0.0.1:3000/** in a browser.
5. Choose the fictional demo workspace or create an empty business workspace.

On Windows, you can instead double-click `START_BISION.bat`. Keep the terminal open while using the website; press Ctrl+C to stop the server.

Local records are saved to `.local/bision.sqlite` and survive restarts. The data folder is excluded from Git. Back up that file only while Bision is stopped. Use `npm run dev` for a disposable in-memory test workspace.

## Upload to GitHub

Create a repository called `Bision` and upload the **extracted project contents**, not the ZIP itself. In a terminal, from the extracted folder:

```bash
git init
git add .
git commit -m "Initial Bision release"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/Bision.git
git push -u origin main
```

Replace YOUR_USERNAME with your GitHub username. Use GitHub's sign-in and standard credential manager; never put a token or password in source. If your remote repository already contains commits, clone it first and copy the files into the clone instead of force-pushing.

A GitHub Actions workflow runs the test suite on push and pull requests.

### Important: GitHub is source hosting, not a full backend host

GitHub Pages cannot execute Bision's database/API backend. Uploading the repository does not publish a working full-stack website. The included local launcher is loopback-only and uses a fixed local owner for single-user development and testing. **Do not expose that server through a public tunnel, proxy, or web host.**

For public or multi-user deployment, use a suitable backend host, database and trusted authentication gateway with server-validated identity. The original hosted Worker expects trusted ChatGPT Sites authentication headers and a D1-compatible DB binding; the independent ZIP does not configure a new cloud project. Never deploy the Worker publicly while trusting client-supplied identity headers.

## Run automated tests

```bash
npm test
```

The test suite covers exact delivery-rate aggregation, chronological forecast validation, numeric and currency input checks, atomic imports, landed costs, purchase-order transitions, partial receipts, inventory calculations, permissions and tenant isolation.

## Project structure

- `src/index.html` — application shell
- `src/style.css` — graphite and bronze visual theme
- `src/client.js` — frontend, dashboards, forms, charts and data import
- `src/server.js` — API, validation, analytics, authorization and procurement workflow
- `drizzle/0000_bision.sql` — database schema
- `scripts/build.mjs` — dependency-free Worker assembly
- `scripts/local.mjs` — persistent local Node.js/SQLite adapter
- `tests/` — isolated tests
- `.github/workflows/ci.yml` — continuous integration

## Forecast and data limitations

Bision estimates demand using historical observations; it does not guarantee future demand. Use valid supplier quotations and actual delivery records. Dates in imported spreadsheets must use YYYY-MM-DD text. The first worksheet is supported. Missing costs are not confirmed zero. The system does not place external orders, transfer funds, or automatically fetch live suppliers, courier data, customs fees or market exchange rates.

The standalone launcher is for personal, local use. The existing hosted version is a separate service: data in this ZIP and data on that hosted website are not automatically synchronized.
