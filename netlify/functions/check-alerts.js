// Runs every 30 minutes during Indian market hours: 04:00-12:30 UTC (9:30 AM - 6:00 PM IST), Mon-Fri
const { fetchLiveGmpItems, normalizeKey } = require('./gmp');
const { getAlertStore, sendNotification } = require('./alerts');

exports.config = {
  schedule: '*/30 4-12 * * 1-5'
};

exports.handler = async function () {
  try {
    const store = getAlertStore();
    const rules = (await store.get('rules', { type: 'json' })) || [];
    const activeRules = rules.filter((r) => r.enabled && !r.triggered);
    if (activeRules.length === 0) {
      return { statusCode: 200, body: 'No active alert rules' };
    }

    const subs = (await store.get('subscriptions', { type: 'json' })) || [];
    if (subs.length === 0 && !process.env.NTFY_TOPIC) {
      return { statusCode: 200, body: 'No push subscriptions registered' };
    }

    const items = await fetchLiveGmpItems();
    const itemMap = new Map();
    items.forEach((item) => itemMap.set(normalizeKey(item.name), item));

    let changed = false;
    for (const rule of rules) {
      if (!rule.enabled || rule.triggered) continue;
      const ipo = itemMap.get(normalizeKey(rule.ipoName));
      if (!ipo) continue;

      const reasons = [];
      if (rule.targetGmpRs !== null && rule.targetGmpRs !== '' && ipo.gmp !== null && ipo.gmp >= Number(rule.targetGmpRs)) {
        reasons.push(`GMP hit ₹${ipo.gmp} (target ₹${rule.targetGmpRs})`);
      }
      if (rule.targetGmpPct !== null && rule.targetGmpPct !== '' && ipo.gmpPct !== null && ipo.gmpPct >= Number(rule.targetGmpPct)) {
        reasons.push(`GMP % hit +${ipo.gmpPct}% (target +${rule.targetGmpPct}%)`);
      }
      if (rule.targetQib !== null && rule.targetQib !== '' && ipo.qib !== null && ipo.qib >= Number(rule.targetQib)) {
        reasons.push(`QIB sub hit ${ipo.qib}x (target ${rule.targetQib}x)`);
      }
      if (rule.notifyOnOpen && ipo.status === 'Open') {
        reasons.push(`IPO is now OPEN for bidding`);
      }

      if (reasons.length > 0) {
        await sendNotification(subs, {
          title: `${ipo.name} Alert`,
          body: reasons.join(' · '),
          tag: `greypulse-${ipo.id}`,
          url: '/'
        });
        rule.triggered = true;
        rule.triggeredAt = new Date().toISOString();
        changed = true;
      }
    }

    if (changed) {
      await store.setJSON('rules', rules);
    }

    return { statusCode: 200, body: 'Alert check complete' };
  } catch (err) {
    return { statusCode: 500, body: err.message };
  }
};
