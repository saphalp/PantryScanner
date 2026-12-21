# Pantry scanner

A phone-first app for scanning groceries in and out of the pantry. It is a Next.js front end plus a
thin server-side proxy to the `ingest-pantry` Supabase Edge Function, which does all the data work.
The browser never sees the function's URL or secret.

The earlier single-page version is in `legacy/index.html`.

## Environment variables

All four are required and server-only. Never give them a `NEXT_PUBLIC_` prefix.

| Name | What it is |
| --- | --- |
| `PANTRY_FUNCTION_URL` | URL of the `ingest-pantry` function |
| `PANTRY_INGEST_SECRET` | Sent to the function as `x-ingest-secret` |
| `APP_PASSCODE` | Unlocks the app. Use a long one: the app is on the public internet |
| `SESSION_SECRET` | Signs the session cookie, at least 32 characters. Make one with `openssl rand -hex 32` |

Changing `SESSION_SECRET` logs out every device. Changing only `APP_PASSCODE` does not.

## Local development

```sh
npm ci
cp .env.example .env.local   # then fill in the values
npm run dev:phone            # next dev --experimental-https -H 0.0.0.0
```

The camera and the session cookie both need HTTPS. The first run makes a local certificate with
`mkcert` and may ask for your Mac password.

To open it on the phone:

1. Put the phone on the same Wi-Fi as the Mac.
2. Find the Mac's address with `ipconfig getifaddr en0`.
3. Open `https://<that address>:3000` in Safari. The certificate is not made for that address, so
   Safari warns: choose **Show Details**, then **visit this website**.

Live reload may not work on the phone because of that certificate; reload the page by hand. If the
Mac's address changes, restart the dev server, which only accepts the addresses it had at startup.

Local development talks to the real function, so saves change the real pantry.

## Checks

```sh
npm run typecheck
npm run lint
npm run build
```

## Deploying to Vercel

1. Push the repository to GitHub and import it in Vercel. The default Next.js settings are right.
2. Under **Settings → Environment Variables**, add all four variables above for **Production**. Add
   them for **Preview** only if preview deployments should reach the real pantry.
3. Deploy. After changing a variable, redeploy for it to take effect.
4. On the iPhone, open the site in Safari, then **Share → Add to Home Screen**.

## Good to know

- **Same item twice:** after a scan, that barcode is ignored until it has been out of view for
  2 seconds, so an item held in front of the camera is not added twice.
- **Quick mode** applies to Add only. Its Undo removes the same number of grams.
- **Offline queue:** saves that get no answer wait in `localStorage` and are sent in order when the
  app is online or reopened. If the connection drops after the function has saved but before the
  reply arrives, the retry saves it a second time: the function has no way to spot a repeat.
- **No offline start:** there is no service worker, so the app needs a connection to open.
- **Passcode limit:** after 5 wrong tries, waits grow from 5 seconds to 15 minutes. Counts are held
  in memory for each server instance, so treat this as a brake and rely on a long passcode.
