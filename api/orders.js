import { getAdminClient, getUserFromRequest, applyCors, notConfigured } from './_lib/supabase.js';
import { priceOrder } from './_lib/catalog.js';
import { verifyCapture } from './_lib/paypal.js';
import { sendOrderEmails } from './_lib/email.js';
import { randomBytes } from 'node:crypto';

const ORDER_ID_PATTERN = /^BK-\d{4}-[A-Z0-9]{4,12}$/;

function text(value, max = 200){
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s ? s.slice(0, max) : null;
}

function newOrderId(){
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let suffix = '';
  for (const b of bytes) suffix += alphabet[b % alphabet.length];
  return `BK-${new Date().getFullYear()}-${suffix}`;
}

function toClient(row = {}){
  return {
    orderId: row.order_id || null,
    name: row.name || null,
    email: row.email || null,
    phone: row.phone || null,
    method: row.method || 'Pickup',
    address: row.address || null,
    pickupLocation: row.pickup_location || null,
    city: row.city || null,
    state: row.state || null,
    zip: row.zip || null,
    schedule: row.schedule || null,
    notes: row.notes || null,
    items: typeof row.items === 'string' ? safeJson(row.items) : (row.items || []),
    subtotal: Number(row.subtotal) || 0,
    deliveryFee: Number(row.delivery_fee) || 0,
    total: Number(row.total) || 0,
    paypalTransactionId: row.paypal_transaction_id || null,
    paymentStatus: row.payment_status || null,
    adminStatus: row.admin_status || 'pending',
    capturedAt: row.captured_at || null,
    createdAt: row.created_at || null
  };
}

function safeJson(s){
  try { return JSON.parse(s); } catch (e) { return []; }
}

export default async function handler(req, res) {
  applyCors(req, res, 'GET, POST');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const supabase = getAdminClient();
  if (!supabase) return notConfigured(res);

  try {
    const user = await getUserFromRequest(req);
    if (!user) return res.status(401).json({ error: 'Please sign in to view or place orders.' });

    // A signed-in customer only ever sees their own orders.
    if (req.method === 'GET') {
      let query = supabase.from('orders').select('*');
      if (user.email && user.email_confirmed_at) {
        // Also include orders placed with the same (verified) email before accounts were linked.
        const email = String(user.email).replace(/"/g, '');
        query = query.or(`user_id.eq.${user.id},email.eq."${email}"`);
      } else {
        query = query.eq('user_id', user.id);
      }
      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;
      return res.status(200).json((data || []).map(toClient));
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const captureId = text(body.paypalTransactionId, 40);
      const method = String(body.method || '').toLowerCase() === 'delivery' ? 'Delivery' : 'Pickup';

      // Same PayPal payment submitted twice (e.g. a retry or a replay): return the existing order.
      // Returns true when a response was sent.
      const answerWithExisting = async () => {
        const { data: existing, error: findError } = await supabase
          .from('orders').select('*').eq('paypal_transaction_id', captureId).limit(1);
        if (findError) throw findError;
        if (!existing?.length) return false;
        if (existing[0].user_id && existing[0].user_id !== user.id) {
          res.status(409).json({ error: 'This payment is already attached to another order.' });
        } else {
          res.status(200).json({ success: true, data: toClient(existing[0]) });
        }
        return true;
      };
      if (captureId && await answerWithExisting()) return;

      // Prices come from the server's catalog, never from the browser.
      const priced = priceOrder(body.items, method);
      const verification = priced.problems.length
        ? { ok: false, reason: priced.problems.join('; ') }
        : await verifyCapture(captureId, priced.total);

      if (!verification.ok) {
        console.warn('Order payment NOT verified:', verification.reason);
      }

      const clientOrderId = text(body.orderId, 40);
      const row = {
        order_id: clientOrderId && ORDER_ID_PATTERN.test(clientOrderId) ? clientOrderId : newOrderId(),
        user_id: user.id,
        name: text(body.name, 120),
        email: text(body.email, 200) || user.email || null,
        phone: text(body.phone, 40),
        method,
        address: text(body.address, 300),
        pickup_location: text(body.pickupLocation, 200),
        city: text(body.city, 100),
        state: text(body.state, 50),
        zip: text(body.zip, 20),
        schedule: text(body.schedule, 100),
        notes: text(body.notes, 1000),
        items: priced.items,
        subtotal: priced.subtotal,
        delivery_fee: priced.deliveryFee,
        total: priced.total,
        paypal_transaction_id: captureId,
        // Orders whose payment can't be confirmed with PayPal are still saved (the customer may
        // really have paid), but flagged so the bakery checks PayPal before baking.
        payment_status: verification.ok ? 'COMPLETED' : 'UNVERIFIED',
        admin_status: 'pending',
        captured_at: verification.ok ? new Date().toISOString() : null,
        created_at: new Date().toISOString()
      };

      const { data, error } = await supabase.from('orders').insert(row).select();
      // 23505 = unique violation: a simultaneous request saved this payment first (see the unique
      // index in supabase_security.sql). Answer with that order instead of failing.
      if (error?.code === '23505' && captureId && await answerWithExisting()) return;
      if (error) throw error;
      const saved = Array.isArray(data) ? data[0] : data;

      if (verification.ok) await sendOrderEmails(saved || row);

      return res.status(200).json({
        success: true,
        verified: verification.ok,
        data: toClient(saved || row)
      });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Orders error:', error?.message || error);
    return res.status(500).json({ error: 'Failed to process order' });
  }
}
