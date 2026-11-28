# GreyPulse — Deploy-Ready Netlify Package (GMP + QIB + iPhone Push Alerts)

## 1. Upload & Deploy (1 Commit)
Upload all files inside `greypulse-netlify/` to your `greypulse` GitHub repo (including `package.json`, `netlify.toml`, `public/`, and `netlify/functions/`). Netlify automatically installs `@netlify/blobs` and `web-push`, deploys `/api/gmp` and `/api/alerts`, and activates the scheduled background checker (`check-alerts.js`) every 30 min during Indian market hours (9:30 AM – 6:00 PM IST, Mon–Fri).

## 2. Enable Native iPhone Web Push (2 Minutes)
1. On your Mac Terminal, generate a free VAPID key pair once:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. In **Netlify → Site configuration → Environment variables**, add:
   - `VAPID_PUBLIC_KEY` = *(public key)*
   - `VAPID_PRIVATE_KEY` = *(private key — check "Contains secret values")*
   - `VAPID_SUBJECT` = `mailto:your-email@example.com`
   - *(Optional zero-VAPID alternative: set `NTFY_TOPIC` = your private ntfy.sh topic name)*
3. Trigger a redeploy in Netlify.
4. On iPhone Safari, open `https://greypulse.netlify.app`, tap **Share → Add to Home Screen**, open GreyPulse from your Home Screen, tap the **Bell icon → Enable Push → Send Test**, and set per-IPO GMP or QIB alerts!
