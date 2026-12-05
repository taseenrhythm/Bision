# Bision v1.1 — Google Sign-in Edition

**Smarter sourcing. Stronger suppliers. Better decisions.**

Procurement-focused supply chain intelligence for SMEs. This separate independent full-stack edition preserves the existing procurement, inventory, supplier, quotation, forecasting, risk, reports, import and knowledge modules and adds Google account authentication and voluntary, aggregate testing feedback.

## Important status

- The already working GitHub Pages edition is a separate browser-only fictional demo. Do not replace its root `index.html` with `src/index.html`.
- ChatGPT Sites operates its own authentication gateway. This independent edition does not alter that site, migrate its user data, or bypass its sign-in.
- The Google edition requires a Google OAuth Web application registration and a backend server; GitHub Pages cannot execute the server. No live Google credentials, user records, tokens, or production database are bundled.
- Use fictional sample business data in the pilot. This is tested development/pilot software, not a security-audited commercial system.

## 1. Configure Google sign-in for a local pilot

Requires **Node.js 24+**. No npm dependencies.

1. In [Google Cloud Console](https://console.cloud.google.com/), create/select a project named Bision. Configure the Google Auth Platform branding, audience and Data Access. Request only OpenID and email identity.
2. If using an external app in testing mode, add the Google accounts of your consenting test users to the test user list. Do not add people without permission.
3. Create a client of type **Web application** in Google Auth Platform → Clients.
4. Add the exact authorized redirect URI:

   `http://127.0.0.1:3000/auth/google/callback`

   The login flow is a server-side authorization code flow. If an authorized JavaScript origin is requested, use `http://127.0.0.1:3000` for local testing.
5. Copy `.env.example` to `.env` on your own computer. Enter your own Google client ID and client secret directly in that private file. Set `BISION_ADMIN_EMAIL` to your own verified Gmail or Google Workspace email. Leave it empty to disable administrator access. **Do not send the secret in chat, place it in HTML, or commit it to GitHub.**
6. Run from this extracted folder:

   ```sh
   npm test
   npm run start:google
   ```

7. Open `http://127.0.0.1:3000/`. Select Continue with Google, choose a configured test account, then open a fictional demo workspace.
8. Open **Testing & privacy** from the sidebar or onboarding screen. Submit a fictional-data result only after reading the notice and opting in. The administrator sees account counts and cross-tester summaries after at least three contributors per module.

Google's official setup guide: https://developers.google.com/identity/protocols/oauth2/web-server

## 2. Deploy the independent Google edition

Use a host able to run a Node.js 24 web server behind HTTPS and attach a persistent writable volume. A Dockerfile is included as an alternative. This is a single-instance SQLite deployment, not a horizontal-scaling setup.

- Set the start command to `npm run start:google` (or use the Dockerfile).
- Set `PUBLIC_ORIGIN` to your actual assigned HTTPS origin, without a path (for example `https://your-bision-host.example`).
- Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BISION_ADMIN_EMAIL`, `PORT`, and `BISION_DB_PATH` via the host's environment settings. Keep the client secret private. For Docker, mount a writable persistent volume at `/app/data` and leave its default database path.
- Configure Google OAuth with the exact production callback: your HTTPS origin followed by `/auth/google/callback`. Do not use placeholders. Only use domains you control or are authorized to use.
- Preserve the public Host header through your HTTPS reverse proxy. The app rejects requests with an unexpected host or cross-origin POST. Configure the health check with the expected public Host header.
- Before inviting users, verify Google sign-in on the deployed URL, enable host-side rate limits and access logging without OAuth callback query strings, confirm backups and restore, and publish a privacy notice with your actual operator contact information. Configure Google OAuth audience and any applicable publishing/verification requirements.
- Point the GitHub repository's About link or demo landing link to your new deployed URL after you verify sign-in. Leave the working GitHub Pages demo in place until then.

A configured HTTPS host and OAuth credentials are not included. Local automated tests use synthetic signed tokens and mock Google responses; live Google sign-in has not yet been verified.

## 3. Account and testing data

The server stores only a verified Google account identifier, verified email, registration date and last sign-in date for login. Gmail and verified managed Google Workspace addresses are accepted; non-authoritative external email addresses are rejected for invitation safety. No Gmail inbox, contacts, calendar, password, access token, refresh token or ID token is stored.

A session is represented by a random opaque, hashed server-side token, expires after seven days, and can be revoked by signing out. The OAuth transaction uses state, nonce, PKCE and signature verification.

Users may choose to submit a result consisting of a predefined module, predefined outcome and a rating between 1 and 5. Consent is required for each submission. Repeated reports replace the same user's previous report for that module. No workspace fields, supplier identities, personal free text, uploaded files or real financial records are included. Individual feedback is linked internally to the account only for withdrawal and deduplication. Withdrawals take effect immediately; reports older than 90 days are cleaned up on the next request. The administrator view and CSV contain aggregate reports only for modules with at least three contributors, plus account counts in the view. Pilot operators should not use private account or business records for secondary testing without specific, informed permission. Provide a supported account-deletion/contact process before wider release.

Workspace data are server-side and membership-restricted. Test results never grant workspace access. Google sign-in is independent of team roles; a workspace owner must assign a verified Google email to add a collaborator.

## 4. Local offline edition and tests

`npm start` remains the original **loopback-only** personal development launcher with a fixed local owner. It does not enable Google login. Never expose it publicly. Run `npm run dev` for disposable local data.

`npm test` runs the original procurement/data integrity tests, signed synthetic JWT verification, OAuth code-exchange and anti-spoofing tests, and integration checks for session expiry rules, workspace isolation, consent, duplicate submission handling, minimum contributor threshold, aggregation, withdrawal and logout.

The Google edition stores data in `.local/bision-google.sqlite` by default; it does not share the previous local database or hosted records. Stop the server before taking an offline SQLite backup, or use a suitable consistent SQLite backup mechanism. Never put data or credentials in Git.

## Structure

- `src/`: original business UI and core server logic
- `scripts/google-auth.mjs`: Google OIDC auth and verification
- `scripts/google-server.mjs`: independent HTTP server, secure sessions, account data and opt-in testing
- `scripts/local.mjs`: personal offline launcher (not for public hosting)
- `tests/`: automated tests
- `.env.example`: placeholder environment configuration
- `Dockerfile`: optional Node 24 container deployment

Forecasts are descriptive estimates, not guarantees. Use appropriate sample data. No external purchase orders, funds transfers, live supplier lookups or automated business decisions occur.
