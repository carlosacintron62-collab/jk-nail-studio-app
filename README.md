# JK Nail Studio App — deployable test copy

A standalone copy of the JK Nail Studio shop app (bilingual English/Khmer),
built to deploy to **Render's free tier** so the shop team in Siem Reap can
test it on their own phones before any public launch.

- **Stack:** one Node.js (>= 18) app, **zero npm dependencies** — `node:http`
  plus a JSON-file data store (`data.json`, created automatically on first run).
- **Run locally:** `npm start` — listens on `process.env.PORT` (default 3000).

## What it does

- **Customer side (no account needed to browse):** live opening hours, holiday
  closures, announcements, services and prices, team list, contact buttons
  (Call, SMS, Telegram, Email — these are device deep links, not an in-app
  carrier inbox).
- **Sign-up:** name + phone + email → an auto-generated, unique JK customer ID
  in the format `JKNS-XXXXXX`. Signing up again with the same phone returns the
  same profile and ID. A privacy notice (English/Khmer) is shown on the sign-up
  form and in the footer: the studio protects personal information in
  accordance with the laws of the Kingdom of Cambodia, uses it only for
  appointments and communication, never sells it, and will correct or delete it
  on request.
- **Appointment Book:** locked until the customer has signed up. The booking
  form is prefilled from their profile with their JK ID attached — service,
  preferred staff (No preference / Leak / Kim Ly / Tai / Ing), date, time, notes.
  Customers see their own bookings and message replies under their profile
  (lookup by JK ID or phone).
- **Messages:** customers send the studio a message (stored in the app); staff
  reply in the app and the customer sees the reply in their thread.
- **Staff desk:** appointments inbox (confirm / done / cancel), message inbox
  with reply, Hours & News editor (per-day open/close times, closure dates
  with reasons, announcement text — customers see changes immediately),
  Services editor (prices are blank by default and editable; no prices were
  invented), and a customer list with lookup by JK ID or phone.
- **Language:** English by default; the USA / Cambodia flag toggle switches
  the whole app (customer and staff sides) between English and Khmer.
  Customer-typed content always stays exactly as typed.

## Known test-phase limitations

- **The Staff Desk has NO password in this test version.** Anyone who opens
  the app can reach it. Do not announce this test link publicly; add staff
  authentication before any real launch.
- Data is stored in a local `data.json` file — fine for testing, not a
  production database.

## Deploy to Render (free tier)

You deploy from a Git repository (GitHub/GitLab) that contains this folder's
contents at its root.

1. Push this project to a Git repo (e.g. GitHub):
   - `git init && git add . && git commit -m "JK Nail Studio app"`
   - Create an empty repo on GitHub and push to it (follow GitHub's prompts).
2. Go to [render.com](https://render.com) and sign up / sign in.
3. Click **New +** → **Web Service** (or **New +** → **Blueprint** and select
   the repo — this project includes a `render.yaml` that pre-fills the
   settings below).
4. Connect the Git repo you just pushed.
5. Settings (if not using the Blueprint):
   - **Environment:** Node
   - **Plan:** Free
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - No environment variables are required (Render sets `PORT` automatically,
     and the app listens on `process.env.PORT`).
6. Click **Create Web Service**. Render builds and deploys; when it finishes
   you get a public URL like `https://jk-nail-studio-app.onrender.com`.
7. Open the URL, sign up as a test customer, and run through a booking.

### Free-tier caveats (important for testing)

- **The service sleeps after ~15 minutes without traffic.** The first visit
  after it sleeps takes 30–60 seconds to wake up. This is normal on the free
  plan, not a bug.
- **The free disk is ephemeral.** `data.json` lives on that disk, so test
  data (sign-ups, bookings, messages, edited hours) **may reset whenever the
  service restarts, sleeps-and-redeploys, or you push a new deploy**. Treat
  all data in the test deployment as disposable.
- Free hours/usage limits on Render can change; if the service is suspended
  for the month, it comes back next month or on a paid plan.
- For a real launch: move to a paid always-on plan and a real database
  (e.g. Render Postgres), and add a staff password — none of that is in this
  test copy.

## Files

- `server.js` — the whole backend (API + static file serving, no dependencies)
- `public/index.html` — the whole frontend (customer + staff UI, EN/KH)
- `package.json` — `npm start` → `node server.js`
- `render.yaml` — Render Blueprint (free web service)
- `data.json` — created on first run; the test data store (safe to delete to reset)
