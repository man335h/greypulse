// GreyPulse Netlify Serverless Function (/api/gmp)
// Supports:
//   - GMP_PROVIDER = "investorgain" (Live GMP + Live QIB/NII/RII Subscription merged)
//   - GMP_PROVIDER = "ipoalerts"    (IPOAlerts API — Free & Pro plans)
//   - GMP_PROVIDER = "custom_json"  (any JSON API endpoint via GMP_FEED_URL)
//   - GMP_PROVIDER = "sheet_csv"    (published Google Sheet CSV via GMP_FEED_URL)

let memoryCache = { expiresAt: 0, fetchedAt: 0, payload: null };

const FALLBACK_SNAPSHOT = [
  { id: 'monomark-engineering', name: 'Monomark Engineering', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: 65, gmp: 20, gmpPct: 30.77, gmpLow: 20, gmpHigh: 24, sub: null, qib: null, nii: null, rii: null, sizeCr: 175.50, lot: 225, open: '2-Dec', close: '4-Dec', boa: '7-Dec', listing: '9-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-02' },
  { id: 'matangi-rubber', name: 'Matangi Rubber', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: 172, gmp: 30, gmpPct: 17.44, gmpLow: 21.5, gmpHigh: 31, sub: null, qib: null, nii: null, rii: null, sizeCr: 125.16, lot: 87, open: '1-Dec', close: '3-Dec', boa: '4-Dec', listing: '8-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-01' },
  { id: 'aj-packaging', name: 'A J Packaging', board: 'SME', exchange: 'NSE SME', status: 'Upcoming', price: 180, gmp: 24, gmpPct: 13.33, gmpLow: 18, gmpHigh: 24, sub: null, qib: null, nii: null, rii: null, sizeCr: 54.00, lot: 800, open: '1-Dec', close: '3-Dec', boa: '4-Dec', listing: '8-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-01' },
  { id: 'airpro-technology', name: 'Airpro Technology', board: 'SME', exchange: 'NSE SME', status: 'Open', price: 99, gmp: 3, gmpPct: 3.03, gmpLow: 3, gmpHigh: 4, sub: '0.8x', qib: null, nii: 0.59, rii: 1.00, sizeCr: 35.64, lot: 1200, open: '27-Nov', close: '1-Dec', boa: '2-Dec', listing: '4-Dec', updated: '28-Nov 16:02', anchor: false, openSort: '2026-11-27' },
  { id: 'foodlink-fb', name: 'Foodlink F&B Holdings', board: 'Mainboard', exchange: 'Mainboard', status: 'Open', price: 191, gmp: 3.5, gmpPct: 1.83, gmpLow: 3.5, gmpHigh: 21, sub: '1.49x', qib: 1.00, nii: 0.74, rii: 4.09, sizeCr: 360.76, lot: 78, open: '26-Nov', close: '30-Nov', boa: '1-Dec', listing: '3-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-11-26' },
  { id: 'swara-baby-products', name: 'Swara Baby Products', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: 111, gmp: 1.5, gmpPct: 1.35, gmpLow: 1.5, gmpHigh: 3, sub: null, qib: null, nii: null, rii: null, sizeCr: 799.88, lot: 135, open: '2-Dec', close: '4-Dec', boa: '7-Dec', listing: '9-Dec', updated: '28-Nov 16:02', anchor: true, openSort: '2026-12-02' },
  { id: 'vishwas-refoils', name: 'Vishwas Refoils & Consumer', board: 'SME', exchange: 'BSE SME', status: 'Upcoming', price: 90, gmp: null, gmpPct: 0, gmpLow: 0, gmpHigh: 0, sub: null, qib: null, nii: null, rii: null, sizeCr: 25.78, lot: 1600, open: '3-Dec', close: '7-Dec', boa: '8-Dec', listing: '10-Dec', updated: '28-Nov 15:55', anchor: true, openSort: '2026-12-03' },
  { id: 'integris-medtech', name: 'Integris Medtech', board: 'Mainboard', exchange: 'Mainboard', status: 'Upcoming', price: null, gmp: null, gmpPct: null, gmpLow: 0, gmpHigh: 0, sub: null, qib: null, nii: null, rii: null, sizeCr: null, lot: null, open: 'TBA', close: 'TBA', boa: 'TBA', listing: 'TBA', updated: '28-Nov 5:55', anchor: true, openSort: '2099-12-31' },
  { id: 'shree-siddhivinayak', name: 'Shree Siddhivinayak Greentech Industries', board: 'SME', exchange: 'NSE SME', status: 'Closed', price: 142, gmp: 1, gmpPct: 0.70, gmpLow: 1, gmpHigh: 25, sub: '1.69x', qib: 4.27, nii: 0.97, rii: 2.35, sizeCr: 93.66, lot: 1000, open: '25-Nov', close: '27-Nov', boa: '30-Nov', listing: '2-Dec', updated: '28-Nov 16:02', anchor: false, openSort: '2026-11-25' }
];

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[^0-9.-]/g, ''));
  return Number.isNaN(n) ? null : n;
}

function normalizeKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(ipo|nse|bse|sme|limited|ltd|india)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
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

function stripTags(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8377;|&#x20b9;/gi, '₹')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#\d+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getTodayIstIso() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
}

function shortDateToIso(shortDate) {
  if (!shortDate || shortDate === 'TBA') return null;
  const m = String(shortDate).match(/(\d{1,2})[- ](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i);
  if (!m) return null;
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const targetMonth = months[m[2].toLowerCase()];
  const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  let year = nowIst.getFullYear();
  const currentMonth = nowIst.getMonth() + 1;
  if (currentMonth === 12 && targetMonth <= 2) year += 1;
  else if (currentMonth === 1 && targetMonth >= 11) year -= 1;
  return `${year}-${String(targetMonth).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
}

function parseInvestorGainSubHtml(html) {
  const subMap = new Map();
  const trMatches = html.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
  trMatches.forEach((tr) => {
    const tdMatches = tr.match(/<td\b[\s\S]*?<\/td>/gi);
    if (!tdMatches || tdMatches.length < 7) return;
    if (/data-cfemail|__cf_email__|\[email\s*protected\]/i.test(tdMatches[0])) return;
    const cols = tdMatches.map(stripTags);
    const rawName = cols[0] || '';
    if (!rawName || /^Name$/i.test(rawName) || /\bL@|L@\d/i.test(rawName)) return;

    const cleanName = rawName.split(/GMP:|NSE\s*SME|BSE\s*SME|\bIPO\b/i)[0].trim();
    const key = normalizeKey(cleanName);
    if (!key) return;

    // Columns: Name(0), Total(1), QIB(2), SHNI(3), BHNI(4), NII(5), RII(6)
    const totalMatch = String(cols[1] || '').match(/^\s*(\d+(?:,\d+)*(?:\.\d+)?)/);
    const total = totalMatch ? numOrNull(totalMatch[1]) : null;
    const qib = numOrNull(cols[2]);
    const nii = numOrNull(cols[5]);
    const rii = numOrNull(cols[6]);

    subMap.set(key, {
      sub: total !== null ? total + 'x' : null,
      qib,
      nii,
      rii
    });
  });
  return subMap;
}

function parseInvestorGainHtml(html, subMap) {
  const rows = [];
  const todayIso = getTodayIstIso();
  const trMatches = html.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];

  trMatches.forEach((tr, idx) => {
    const tdMatches = tr.match(/<td\b[\s\S]*?<\/td>/gi);
    if (!tdMatches || tdMatches.length < 10) return;

    if (/data-cfemail|__cf_email__|\[email\s*protected\]/i.test(tdMatches[0])) return;

    const cols = tdMatches.map(stripTags);
    const rawName = cols[0] || '';
    if (!rawName || /^Name$/i.test(rawName)) return;
    if (/\bL@|L@\d|\[email\s*protected\]|\(-?\d+(?:\.\d+)?%\)\s*$/i.test(rawName)) return;

    const extractDate = (val) => {
      const m = String(val || '').match(/\d{1,2}-[A-Za-z]{3}/);
      return m ? m[0] : 'TBA';
    };

    const open = extractDate(cols[7]);
    const close = extractDate(cols[8]);
    const boa = extractDate(cols[9]);
    const listing = extractDate(cols[10]);

    const openIso = shortDateToIso(open);
    const closeIso = shortDateToIso(close);
    const listingIso = shortDateToIso(listing);

    if (listingIso && listingIso < todayIso) return;

    let status = 'Upcoming';
    if (/(?:IPO|SME)\s*(?:CT|O)\b|\bOpen\b|\bClosing Today\b/i.test(rawName)) {
      status = 'Open';
    } else if (/(?:IPO|SME)\s*C\b|\bClosed\b/i.test(rawName)) {
      status = 'Closed';
    } else if (/(?:IPO|SME)\s*U\b|\bUpcoming\b/i.test(rawName)) {
      status = 'Upcoming';
    }

    if (closeIso && closeIso < todayIso) {
      status = 'Closed';
    } else if (openIso && closeIso && openIso <= todayIso && todayIso <= closeIso) {
      status = 'Open';
    } else if (openIso && openIso > todayIso) {
      status = 'Upcoming';
    }

    let board = 'Mainboard';
    let exchange = 'Mainboard';
    if (/NSE\s*SME/i.test(rawName)) {
      board = 'SME';
      exchange = 'NSE SME';
    } else if (/BSE\s*SME/i.test(rawName)) {
      board = 'SME';
      exchange = 'BSE SME';
    } else if (/\bSME\b/i.test(rawName)) {
      board = 'SME';
      exchange = 'SME';
    }

    const cleanName = rawName
      .replace(/\[email\s*protected\]/gi, '')
      .replace(/\s*(?:NSE\s*SME|BSE\s*SME|IPO)\s*(?:CT|U|O|C)?\s*$/i, '')
      .replace(/\s+(?:CT|U|O|C)$/, '')
      .trim();

    const gmpCol = cols[1] || '';
    const gmpMatch = gmpCol.match(/₹\s*(-?\d+(?:\.\d+)?)/);
    const pctMatch = gmpCol.match(/\((-?\d+(?:\.\d+)?)%\)/);
    const rangeMatch = gmpCol.match(/(-?\d+(?:\.\d+)?)\s*↓\s*\/\s*(-?\d+(?:\.\d+)?)\s*↑/);

    const gmp = gmpMatch ? Number(gmpMatch[1]) : null;
    const gmpPct = pctMatch ? Number(pctMatch[1]) : null;
    const gmpLow = rangeMatch ? Number(rangeMatch[1]) : (gmp ?? 0);
    const gmpHigh = rangeMatch ? Number(rangeMatch[2]) : (gmp ?? 0);

    const subRaw = (cols[3] || '').trim();
    const subFallback = subRaw && subRaw !== '-' && /x/i.test(subRaw) ? subRaw : null;
    const subInfo = subMap ? subMap.get(normalizeKey(cleanName)) : null;

    const price = numOrNull(cols[4]);
    const sizeCr = numOrNull(cols[5]);
    const lot = numOrNull(cols[6]);
    const updated = (cols[11] || '').trim() || 'Live';
    const anchor = /✅|yes|true/i.test(cols[12] || '');

    rows.push({
      id: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: cleanName || rawName,
      board,
      exchange,
      status,
      price,
      gmp,
      gmpPct: gmpPct !== null ? gmpPct : (price && gmp !== null ? Number(((gmp / price) * 100).toFixed(2)) : null),
      gmpLow,
      gmpHigh,
      sub: (subInfo && subInfo.sub) || subFallback,
      qib: subInfo ? subInfo.qib : null,
      nii: subInfo ? subInfo.nii : null,
      rii: subInfo ? subInfo.rii : null,
      sizeCr,
      lot,
      open,
      close,
      boa,
      listing,
      updated,
      anchor,
      openSort: openIso || '2099-12-31'
    });
  });

  return rows;
}

async function fetchInvestorGain(customUrl) {
  const gmpUrl = customUrl || 'https://www.investorgain.com/report/ipo-gmp-live/331/';
  const subUrl = 'https://www.investorgain.com/report/ipo-subscription-live/333/';
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
  };

  const [gmpRes, subRes] = await Promise.all([
    fetch(gmpUrl, { headers }),
    fetch(subUrl, { headers }).catch(() => null)
  ]);

  if (!gmpRes.ok) throw new Error('InvestorGain HTTP ' + gmpRes.status);
  const gmpHtml = await gmpRes.text();

  let subMap = new Map();
  if (subRes && subRes.ok) {
    const subHtml = await subRes.text();
    subMap = parseInvestorGainSubHtml(subHtml);
  }

  const parsed = parseInvestorGainHtml(gmpHtml, subMap);
  if (parsed.length === 0) {
    throw new Error('InvestorGain returned 0 parsed rows (table may be JS-rendered)');
  }
  return parsed;
}

// --- Existing IPOAlerts Code (kept intact) ---
function mapIpoAlertsRecord(item, idx) {
  const type = String(item.type || 'EQ').toUpperCase();
  const board = type === 'SME' ? 'SME' : 'Mainboard';
  const exchange = type === 'SME' ? 'SME' : (type === 'DEBT' ? 'DEBT' : 'Mainboard');

  const rawStatus = String(item.status || 'upcoming').toLowerCase();
  const status = rawStatus === 'open' ? 'Open' : rawStatus === 'closed' ? 'Closed' : 'Upcoming';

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
    qib: null,
    nii: null,
    rii: null,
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
  const startLimit = configuredLimit || 1;
  const openItems = await fetchIpoAlertsStatus('open', apiKey, includeGmp, startLimit, 4);
  let upcomingItems = [];
  try {
    upcomingItems = await fetchIpoAlertsStatus('upcoming', apiKey, includeGmp, startLimit, 4);
  } catch (e) {}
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

function normalizeGenericRecord(item, idx) {
  const name = String(item.name || item.companyName || item.ipoName || 'Unnamed IPO').trim();
  const exchange = String(item.exchange || item.category || item.board || 'Mainboard').trim();
  const board = exchange.toUpperCase().includes('SME') ? 'SME' : 'Mainboard';
  const rawStatus = String(item.status || 'Upcoming').toLowerCase();
  const status = rawStatus.includes('open') || rawStatus.includes('live') ? 'Open' : rawStatus.includes('close') ? 'Closed' : 'Upcoming';
  const price = numOrNull(item.price ?? item.upperPrice ?? item.issuePrice ?? item.priceBandMax);
  const gmp = numOrNull(item.gmp ?? item.latestGmp ?? item.gmpPrice);
  const gmpPct = numOrNull(item.gmpPct ?? item.gmpPercent ?? item.listingGainPercent) ??
    (price && gmp !== null ? Number(((gmp / price) * 100).toFixed(2)) : null);

  return {
    id: item.id || item.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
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
    qib: numOrNull(item.qib),
    nii: numOrNull(item.nii),
    rii: numOrNull(item.rii),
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

async function fetchLiveGmpItems() {
  const provider = (process.env.GMP_PROVIDER || 'investorgain').toLowerCase();
  const feedUrl = process.env.GMP_FEED_URL || '';
  const apiKey = (process.env.GMP_API_KEY || '').trim();
  const apiHeader = process.env.GMP_API_HEADER || 'x-api-key';
  const includeGmp = String(process.env.IPOALERTS_INCLUDE_GMP || '').toLowerCase() === 'true';
  const configuredLimit = Number(process.env.IPOALERTS_LIMIT) || 0;

  if (provider === 'investorgain') {
    return await fetchInvestorGain(feedUrl);
  }
  if (provider === 'ipoalerts' && apiKey) {
    return await fetchIpoAlerts(apiKey, includeGmp, configuredLimit);
  }
  if (provider === 'sheet_csv' && feedUrl) {
    const res = await fetch(feedUrl);
    if (!res.ok) throw new Error('Sheet CSV HTTP ' + res.status);
    return parseCsv(await res.text());
  }
  if (provider === 'custom_json' && feedUrl) {
    const headers = { Accept: 'application/json' };
    if (apiKey) headers[apiHeader] = apiKey;
    const res = await fetch(feedUrl, { headers });
    if (!res.ok) throw new Error('Feed API HTTP ' + res.status);
    const json = await res.json();
    const rawArr = Array.isArray(json) ? json : (json.ipos || json.data || json.results || []);
    return rawArr.map(normalizeGenericRecord);
  }
  return FALLBACK_SNAPSHOT;
}

exports.fetchLiveGmpItems = fetchLiveGmpItems;
exports.normalizeKey = normalizeKey;

exports.handler = async function (event) {
  const provider = (process.env.GMP_PROVIDER || 'investorgain').toLowerCase();
  const defaultTtlMin = provider === 'ipoalerts' ? 360 : 30;
  const ttlMinutes = Math.max(5, Number(process.env.CACHE_TTL_MINUTES) || defaultTtlMin);
  const ttlSeconds = ttlMinutes * 60;
  const now = Date.now();
  const forceRefresh = event && event.queryStringParameters && event.queryStringParameters.refresh === '1';
  const lastFetched = memoryCache.fetchedAt || 0;
  const allowBypass = forceRefresh && (now - lastFetched > 30 * 1000);

  if (!allowBypass && memoryCache.payload && memoryCache.expiresAt > now) {
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`
      },
      body: JSON.stringify({ ...memoryCache.payload, cached: true })
    };
  }

  try {
    const items = await fetchLiveGmpItems();
    const timeStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    const sourceLabel = 'Live · ' + timeStr;
    const payload = { sourceLabel, updatedAt: new Date().toISOString(), items };
    memoryCache = { expiresAt: now + ttlMinutes * 60 * 1000, fetchedAt: now, payload };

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
