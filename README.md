# GreyPulse — Deploy-Ready Netlify Package (IPOAlerts Ready)

Mobile-first, iOS-PWA-ready Indian IPO GMP tracker with a zero-dependency Netlify serverless backend (`/api/gmp`).

## Connecting Your IPOAlerts API Key (3 Steps)
1. In your **IPOAlerts Dashboard → API Keys**, create and copy your API key.
2. Push this `greypulse-netlify` folder to a GitHub repo and connect it to **Netlify** (Git deploy is required so Netlify builds the `/api/gmp` serverless function).
3. In **Netlify → Site configuration → Environment variables**, add:
   - `GMP_PROVIDER` = `ipoalerts`
   - `GMP_API_KEY` = `your_copied_api_key`
   - `IPOALERTS_INCLUDE_GMP` = `true` *(only if you have the IPOAlerts Pro plan + GMP add-on; omit or set `false` on the Free plan)*
   - `CACHE_TTL_MINUTES` = `120` *(optional; defaults to 120 minutes for IPOAlerts so 2 calls/refresh stays within the 25 requests/day Free tier)*

4. Trigger a redeploy in Netlify. Your app will automatically fetch live Open & Upcoming IPOs from `https://api.ipoalerts.in/ipos` and keep your API key safely hidden on the server.
# greypulse
