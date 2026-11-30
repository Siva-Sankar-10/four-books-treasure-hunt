# Twisted Series

A vintage romantic QR treasure hunt with three timed riddle stages and four physical books, built with React, Vite, and Supabase.

## Environment

Keep your existing local `.env` file. It must contain:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

A safe template is provided in `.env.example`. Never put the Supabase service-role key in a `VITE_` variable or frontend file.

## Install and run (Windows PowerShell)

```powershell
cd C:\java\four-books-treasure-hunt
npm install
npm run dev
```

Open the URL printed by Vite.

## Pages

- `/` — Master login, Control Room, or QR participant page when opened with `?token=...`
- `/helper` — helper secret-phrase entry page; returns the next QR after a valid phrase

## Supabase functions

The project uses these Edge Functions:

- `scan-qr` — validates a QR and starts its three-hour timer on first scan
- `verify-code` — validates a helper phrase and generates the next QR
- `master-generate-qr` — Master-only initial QR generation/replacement
- `master-dashboard` — Master-only stage/progress dashboard data
- `master-save-stage` — Master-only riddle, hint, and book-title updates

The three additional Master functions are deployed to the connected Supabase project. The initial QR is not generated automatically.

## Hunt rules

- Each chapter has a 3-hour timer, started on its first valid scan.
- The hint becomes available after 90 minutes.
- Chapter 1 and 2 use helper secret phrases.
- Chapter 3 does not require a helper phrase.
- Keep riddle and hint text empty until you are ready to enter your own content.

## Important

- Do not commit `.env`.
- The frontend uses only the publishable/anon key.
- Privileged database access stays inside Edge Functions using Supabase's server-side service-role environment variable.
- The production QR link must use the final deployed website URL. If the domain changes, generate the initial QR again from the Control Room.
