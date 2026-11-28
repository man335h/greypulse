// GreyPulse Netlify Serverless Function (/api/gmp)
// Supports IPOAlerts (Free & Pro plans), custom JSON APIs, and Google Sheets CSV.
//
// Environment variables (Netlify -> Site configuration -> Environment variables):
//   GMP_PROVIDER          = "ipoalerts" | "custom_json" | "sheet_csv"
//   GMP_API_KEY           = your IPOAlerts x-api-key (or custom API key)
//   IPOALERTS_INCLUDE_GMP = "true" (only for Pro plan + GMP add-on; omit or "false" on Free)
//   IPOALERTS_LIMIT       = optional per-page limit (default: auto-detect; Free plan max is 1)
//   GMP_FEED_URL          = required only for "custom_json" or "sheet_csv"
//   GMP_API_HEADER        = header name for custom_json (default: "x-api-key")
//   CACHE_TTL_MINUTES     = cache duration in minutes (default: 360 for ipoalerts, 15 otherwise)

let memoryCache = { expiresAt: 0, payload: null };

const FALLBACK_SNAPSHOT = [
  { id: 'monomark-engineering', name: 'Monomark Engineering', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: 65, gmp: 20, gmpPct: 30.77, gmpLow: 20, gmpHigh: 24, sub: null, sizeCr: 175.50, lot: 225, open: '2-Dec', close: '4-Dec', boa: '7-Dec', listing: '9-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-02' },
  { id: 'matangi-rubber', name: 'Matangi Rubber', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: 172, gmp: 30, gmpPct: 17.44, gmpLow: 21.5, gmpHigh: 31, sub: null, sizeCr: 125.16, lot: 87, open: '1-Dec', close: '3-Dec', boa: '4-Dec', listing: '8-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-01' },
  { id: 'aj-packaging', name: 'A J Packaging', board: 'SME', exchange: 'NSE SME', status: 'Upcoming', price: 180, gmp: 24, gmpPct: 13.33, gmpLow: 18, gmpHigh: 24, sub: null, sizeCr: 54.00, lot: 800, open: '1-Dec', close: '3-Dec', boa: '4-Dec', listing: '8-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-01' },
  { id: 'airpro-technology', name: 'Airpro Technology', board: 'SME', exchange: 'NSE SME', status: 'Open', price: 99, gmp: 3, gmpPct: 3.03, gmpLow: 3, gmpHigh: 4, sub: '0.8x', sizeCr: 35.64, lot: 1200, open: '27-Nov', close: '1-Dec', boa: '2-Dec', listing: '4-Dec', updated: '28-Nov 16:02', anchor: false, openSort: '2026-11-27' },
  { id: 'foodlink-fb', name: 'Foodlink F&B Holdings', board: 'Mainboard', exchange: 'Mainboard', status: 'Open', price: 191, gmp: 3.5, gmpPct: 1.83, gmpLow: 3.5, gmpHigh: 21, sub: '1.49x', sizeCr: 360.76, lot: 78, open: '26-Nov', close: '30-Nov', boa: '1-Dec', listing: '3-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-11-26' },
  { id: 'swara-baby-products', name: 'Swara Baby Products', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: 111, gmp: 1.5, gmpPct: 1.35, gmpLow: 1.5, gmpHigh: 3, sub: null, sizeCr: 799.88, lot: 135, open: '2-Dec', close: '4-Dec', boa: '7-Dec', listing: '9-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-02' },
  { id: 'vishwas-refoils', name: 'Vishwas Refoils & Consumer', board: 'SME', exchange: 'BSE SME', status: 'Upcoming', price: 90, gmp: null, gmpPct: 0, gmpLow: 0, gmpHigh: 0, sub: null, sizeCr: 25.78, lot: 1600, open: '3-Dec', close: '7-Dec', boa: '8-Dec', listing: '10-Dec', updated: '28-Nov 15:55', anchor: true, openSort: '2026-12-03' },
  { id: 'integris-medtech', name: 'Integris Medtech', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: null, gmp: null, gmpPct: null, gmpLow: 0, gmpHigh: 0, sub: null, sizeCr: null, lot: null, open: 'TBA', close: 'TBA', boa: 'TBA', listing: 'TBA', updated: '28-Nov 5:55', anchor: true, openSort: '2099-12-31' },
  { id: 'shree-siddhivinayak', name: 'Shree Siddhivinayak Greentech Industries', board: 'SME', exchange: 'NSE SME', status: 'Closed', price: 142, gmp: 1, gmpPct: 0.70, gmpLow: 1, gmpHigh: 25, sub: '1.69x', sizeCr: 93.66, lot: 1000, open: '25-Nov', close: '27-Nov', boa: '30-Nov', listing: '2-Dec', updated: '28-Nov 16:02', anchor: false, openSort: '2026-11-25' }
];

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[^0-9.-]/g, ''));
  return Number.isNaN(n) ? null : n;
}

function formatShortDate(isoDate) {
  if (!isoDate || isoDate === 'TBA') return 'TBA';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return String(isoDate);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).replace(' ', '-');
}

function parseUpperPrice(priceRange) {
  if (!priceRange) return null;
  const parts = String(priceRange).split(/[-–]/).map((p) => numOrNull(p)).filter((n) => n !== null);
  return parts.length > 0 ? Math.max(...parts) : null;
}

function mapIpoAlertsRecord(item, idx) {
  const type = String(item.type || 'EQ').toUpperCase();
  const board = type === 'SME' ? 'SME' : 'Mainboard';
  const exchange = type === 'SME' ? 'SME' : (type === 'DEBT' ? 'DEBT' : 'Mainboard');

  const rawStatus = String(item.status || 'upcoming').toLowerCase();
  const status = rawStatus === 'open'
    ? 'Open'
    : rawStatus === 'closed'
      ? 'Closed'
      : 'Upcoming';

  const price = parseUpperPrice(item.priceRange);
  const agg = item.gmp && item.gmp.aggregations ? item.gmp.aggregations : null;
  const gmp = agg ? numOrNull(agg.median ?? agg.mean ?? agg.mode) : null;
  const gmpLow = agg ? (numOrNull(agg.min) ?? 0) : 0;
  const gmpHigh = agg ? (numOrNull(agg.max) ?? 0) : 0;
  const gmpPct = (price && gmp !== null) ? Number(((gmp / price) * 100).toFixed(2)) : null;

  const schedule = Array.isArray(item.schedule) ? item.schedule : [];
  const boaEntry = schedule.find((s) => /allotment/i.test(String(s.event || '')));
  const subVal = item.subscription && item.subscription.timesSubscribed !== undefined
    ? Number(item.subscription.timesSubscribed).toFixed(2).replace(/\.00$/, '') + 'x'
    : null;

  const updatedRaw = (item.gmp && item.gmp.lastUpdatedAt) || (item.subscription && item.subscription.updatedAt) || null;
  const updated = updatedRaw
    ? new Date(updatedRaw).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'Live API';

  return {
    id: item.id || item.slug || ('ipoalerts-' + idx),
    name: String(item.name || item.symbol || 'Unnamed IPO').trim(),
    board,
    exchange,
    status,
    price,
    gmp,
    gmpPct,
    gmpLow,
    gmpHigh,
    sub: subVal,
    sizeCr: numOrNull(item.issueSize),
    lot: numOrNull(item.minQty),
    open: formatShortDate(item.startDate),
    close: formatShortDate(item.endDate),
    boa: boaEntry ? formatShortDate(boaEntry.date) : 'TBA',
    listing: formatShortDate(item.listingDate),
    updated,
    anchor: false,
    openSort: item.startDate || '2099-12-31'
  };
}

function normalizeGenericRecord(item, idx) {
  const name = String(item.name || item.companyName || item.ipoName || 'Unnamed IPO').trim();
  const exchange = String(item.exchange || item.category || item.board || 'Mainboard').trim();
  const board = exchange.toUpperCase().includes('SME') ? 'SME' : 'Mainboard';
  const rawStatus = String(item.status || 'Upcoming').toLowerCase();
  const status = rawStatus.includes('open') || rawStatus.includes('live')
    ? 'Open'
    : rawStatus.includes('close')
      ? 'Closed'
      : 'Upcoming';

  const price = numOrNull(item.price ?? item.upperPrice ?? item.issuePrice ?? item.priceBandMax);
  const gmp = numOrNull(item.gmp ?? item.latestGmp ?? item.gmpPrice);
  const gmpPct = numOrNull(item.gmpPct ?? item.gmpPercent ?? item.listingGainPercent) ??
    (price && gmp !== null ? Number(((gmp / price) * 100).toFixed(2)) : null);

  return {
    id: item.id || item.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + idx,
    name,
    board,
    exchange,
    status,
    price,
    gmp,
    gmpPct,
    gmpLow: numOrNull(item.gmpLow) ?? (gmp ?? 0),
    gmpHigh: numOrNull(item.gmpHigh) ?? (gmp ?? 0),
    sub: item.sub || item.subscription || null,
    sizeCr: numOrNull(item.sizeCr ?? item.issueSizeCr ?? item.issueSize),
    lot: numOrNull(item.lot ?? item.lotSize ?? item.minQty),
    open: String(item.open || item.openDate || 'TBA'),
    close: String(item.close || item.closeDate || 'TBA'),
    boa: String(item.boa || item.allotmentDate || 'TBA'),
    listing: String(item.listing || item.listingDate || 'TBA'),
    updated: String(item.updated || item.updatedAt || 'Live'),
    anchor: Boolean(item.anchor),
    openSort: String(item.openSort || item.openDateIso || '2099-12-31')
  };
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((line, idx) => {
    const cols = line.split(',').map((c) => c.trim());
    const obj = {};
    headers.forEach((h, i) => { obj[h] = cols[i] ?? ''; });
    return normalizeGenericRecord(obj, idx);
  });
}

// Fetch paginated IPOAlerts status (auto-compatible with Free plan max limit=1 and Pro plan limit=10)
async function fetchIpoAlertsStatus(status, apiKey, includeGmp, perPageLimit, maxPages) {
  const gmpParam = includeGmp ? '&includeGmp=true' : '';
  const headers = { 'x-api-key': apiKey, Accept: 'application/json' };
  const collected = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages && page <= maxPages) {
    const url = `https://api.ipoalerts.in/ipos?status=${status}&limit=${perPageLimit}&page=${page}${gmpParam}`;
    const res = await fetch(url, { headers });

    if (res.status === 400 && perPageLimit > 1 && page === 1) {
      // Free tier enforces max limit=1 — automatically retry with limit=1
      return fetchIpoAlertsStatus(status, apiKey, includeGmp, 1, maxPages);
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`IPOAlerts ${status} HTTP ${res.status}${errText ? ': ' + errText.slice(0, 120) : ''}`);
    }

    const json = await res.json();
    if (Array.isArray(json.ipos)) collected.push(...json.ipos);
    totalPages = (json.meta && Number(json.meta.totalPages)) || 1;
    page += 1;
  }

  return collected;
}

async function fetchIpoAlerts(apiKey, includeGmp, configuredLimit) {
  // Free tier allows status=open with limit=1 (status=upcoming & includeGmp require Pro).
  // Fetch open first; try upcoming gracefully so Free plans still return live open IPOs.
  const startLimit = configuredLimit || 1;
  const openItems = await fetchIpoAlertsStatus('open', apiKey, includeGmp, startLimit, 4);
  let upcomingItems = [];
  try {
    upcomingItems = await fetchIpoAlertsStatus('upcoming', apiKey, includeGmp, startLimit, 4);
  } catch (e) {
    // Expected on Free plan where status=upcoming returns HTTP 400
  }
  const combined = [...openItems, ...upcomingItems];

  const seen = new Set();
  const unique = combined.filter((item) => {
    const key = item.id || item.slug || item.name;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return unique.map(mapIpoAlertsRecord);
}

exports.handler = async function () {
  const provider = (process.env.GMP_PROVIDER || '').toLowerCase();
  const defaultTtlMin = provider === 'ipoalerts' ? 360 : 15; // 6-hour cache protects 25 req/day Free tier
  const ttlMinutes = Math.max(5, Number(process.env.CACHE_TTL_MINUTES) || defaultTtlMin);
  const ttlSeconds = ttlMinutes * 60;
  const now = Date.now();

  if (memoryCache.payload && memoryCache.expiresAt > now) {
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`
      },
      body: JSON.stringify({ ...memoryCache.payload, cached: true })
    };
  }

  const feedUrl = process.env.GMP_FEED_URL || '';
  const apiKey = (process.env.GMP_API_KEY || '').trim();
  const apiHeader = process.env.GMP_API_HEADER || 'x-api-key';
  const includeGmp = String(process.env.IPOALERTS_INCLUDE_GMP || '').toLowerCase() === 'true';
  const configuredLimit = Number(process.env.IPOALERTS_LIMIT) || 0;

  try {
    let items = FALLBACK_SNAPSHOT;
    let sourceLabel = 'Snapshot · 28 Nov 2026';

    if (provider === 'ipoalerts' && apiKey) {
      items = await fetchIpoAlerts(apiKey, includeGmp, configuredLimit);
      const timeStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      sourceLabel = 'Live · ' + timeStr;
    } else if (provider === 'sheet_csv' && feedUrl) {
      const res = await fetch(feedUrl);
      if (!res.ok) throw new Error('Sheet CSV HTTP ' + res.status);
      const csv = await res.text();
      items = parseCsv(csv);
      sourceLabel = 'Live Sheet · ' + new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    } else if (provider === 'custom_json' && feedUrl) {
      const headers = { Accept: 'application/json' };
      if (apiKey) headers[apiHeader] = apiKey;
      const res = await fetch(feedUrl, { headers });
      if (!res.ok) throw new Error('Feed API HTTP ' + res.status);
      const json = await res.json();
      const rawArr = Array.isArray(json) ? json : (json.ipos || json.data || json.results || []);
      items = rawArr.map(normalizeGenericRecord);
      sourceLabel = 'Live API · ' + new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    }

    const payload = { sourceLabel, updatedAt: new Date().toISOString(), items };
    memoryCache = { expiresAt: now + ttlMinutes * 60 * 1000, payload };

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`
      },
      body: JSON.stringify(payload)
    };
  } catch (err) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceLabel: 'Fallback Snapshot · 28 Nov 2026',
        warning: err.message,
        items: FALLBACK_SNAPSHOT
      })
    };
  }
};
