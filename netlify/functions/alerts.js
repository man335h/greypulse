const { getStore } = require('@netlify/blobs');
const webpush = require('web-push');

function getAlertStore() {
  return getStore('greypulse-alerts');
}

function configureWebPush() {
  const pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:alerts@greypulse.app').trim();
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  return true;
}

async function sendNotification(subscriptions, payload) {
  const results = [];
  if (configureWebPush() && Array.isArray(subscriptions)) {
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(sub, JSON.stringify(payload));
        results.push({ ok: true, endpoint: sub.endpoint });
      } catch (err) {
        results.push({ ok: false, statusCode: err.statusCode, endpoint: sub.endpoint });
      }
    }
  }
  // Optional ntfy.sh fallback if NTFY_TOPIC env var is set
  const ntfyTopic = (process.env.NTFY_TOPIC || '').trim();
  if (ntfyTopic) {
    try {
      await fetch(`https://ntfy.sh/${encodeURIComponent(ntfyTopic)}`, {
        method: 'POST',
        headers: { Title: payload.title || 'GreyPulse Alert' },
        body: payload.body || ''
      });
    } catch (e) {}
  }
  return results;
}

exports.sendNotification = sendNotification;
exports.getAlertStore = getAlertStore;

exports.handler = async function (event) {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const store = getAlertStore();

    if (event.httpMethod === 'GET') {
      const vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
      const pushConfigured = Boolean(vapidPublicKey && process.env.VAPID_PRIVATE_KEY);
      const savedRules = (await store.get('rules', { type: 'json' })) || [];
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ pushConfigured, vapidPublicKey, rules: savedRules })
      };
    }

    if (event.httpMethod === 'POST') {
      const body = JSON.parse(event.body || '{}');

      if (body.action === 'subscribe' && body.subscription && body.subscription.endpoint) {
        const subs = (await store.get('subscriptions', { type: 'json' })) || [];
        const filtered = subs.filter((s) => s.endpoint !== body.subscription.endpoint);
        filtered.push(body.subscription);
        await store.setJSON('subscriptions', filtered);
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true, count: filtered.length }) };
      }

      if (body.action === 'save_rules' && Array.isArray(body.rules)) {
        await store.setJSON('rules', body.rules);
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true, count: body.rules.length }) };
      }

      if (body.action === 'test') {
        const subs = (await store.get('subscriptions', { type: 'json' })) || [];
        if (subs.length === 0 && !process.env.NTFY_TOPIC) {
          return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'No push subscription saved yet. Tap Enable Push first.' }) };
        }
        await sendNotification(subs, {
          title: 'GreyPulse Alerts Active',
          body: 'Test notification succeeded! You will be alerted when your IPO GMP or QIB targets hit.',
          url: '/'
        });
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
      }

      return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: 'Unknown action' }) };
    }

    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: err.message }) };
  }
};
