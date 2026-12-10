// Looks up a PayPal capture with the shop's own credentials, so the server can confirm a
// payment really happened and for how much. Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET
// in Vercel; set PAYPAL_ENV=sandbox to test against the sandbox.
const BASE = String(process.env.PAYPAL_ENV || '').toLowerCase() === 'sandbox'
  ? 'https://api-m.sandbox.paypal.com'
  : 'https://api-m.paypal.com';

async function getAccessToken(){
  const id = process.env.PAYPAL_CLIENT_ID;
  const secret = process.env.PAYPAL_CLIENT_SECRET;
  if (!id || !secret) throw new Error('PayPal credentials are not configured');
  const resp = await fetch(`${BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });
  if (!resp.ok) throw new Error(`PayPal auth failed (${resp.status})`);
  const json = await resp.json();
  return json.access_token;
}

// Returns { ok, reason, amount, status } for the given capture id and expected total.
export async function verifyCapture(captureId, expectedTotal){
  if (!captureId || !/^[A-Z0-9]{8,40}$/i.test(captureId)) {
    return { ok: false, reason: 'missing or malformed PayPal capture id' };
  }
  try {
    const token = await getAccessToken();
    const resp = await fetch(`${BASE}/v2/payments/captures/${encodeURIComponent(captureId)}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!resp.ok) return { ok: false, reason: `PayPal capture lookup failed (${resp.status})` };
    const capture = await resp.json();
    const status = capture?.status;
    const currency = capture?.amount?.currency_code;
    const amount = Number(capture?.amount?.value);
    if (status !== 'COMPLETED') return { ok: false, reason: `capture status is ${status}`, amount, status };
    if (currency !== 'USD') return { ok: false, reason: `capture currency is ${currency}`, amount, status };
    if (Math.round(amount * 100) !== Math.round(expectedTotal * 100)) {
      return { ok: false, reason: `paid ${amount} but order total is ${expectedTotal}`, amount, status };
    }
    return { ok: true, amount, status };
  } catch (e) {
    return { ok: false, reason: e?.message || 'PayPal verification error' };
  }
}
