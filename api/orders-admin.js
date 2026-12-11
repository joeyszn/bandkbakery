import { getAdminClient, getUserFromRequest, isAdmin, applyCors, notConfigured } from './_lib/supabase.js';
import { sendStatusEmail } from './_lib/email.js';

// The five order stages, in the order the bakery moves through them (cancelled can be set at any time).
const ADMIN_STATUSES = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];

function parseItems(items){
  if (Array.isArray(items)) return items;
  if (typeof items === 'string') {
    try { const parsed = JSON.parse(items); return Array.isArray(parsed) ? parsed : []; } catch (e) { return []; }
  }
  return [];
}

function normalizeFromSupabase(row = {}){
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
    items: parseItems(row.items),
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

export default async function handler(req, res) {
  applyCors(req, res, 'GET, PATCH');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const supabase = getAdminClient();
  if (!supabase) return notConfigured(res);

  // Only signed-in users whose email is listed in ADMIN_EMAILS may use this endpoint.
  const user = await getUserFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Please sign in.' });
  if (!isAdmin(user)) return res.status(403).json({ error: 'This account is not an admin.' });

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return res.status(200).json((data || []).map(normalizeFromSupabase));
    }

    if (req.method === 'PATCH') {
      const { order_id, admin_status } = req.body || {};

      if (!order_id || typeof order_id !== 'string') {
        return res.status(400).json({ error: 'order_id is required' });
      }

      if (!ADMIN_STATUSES.includes(admin_status)) {
        return res.status(400).json({ error: `admin_status must be one of: ${ADMIN_STATUSES.join(', ')}` });
      }

      // Read the current stage first, so the customer is only emailed when it really changes.
      const { data: found, error: readError } = await supabase
        .from('orders')
        .select('admin_status')
        .eq('order_id', order_id)
        .limit(1);
      if (readError) throw readError;
      const before = found?.[0];
      if (!before) return res.status(404).json({ error: 'Order not found' });

      const { data, error } = await supabase
        .from('orders')
        .update({ admin_status })
        .eq('order_id', order_id)
        .select();

      if (error) throw error;
      if (!data?.length) return res.status(404).json({ error: 'Order not found' });

      const row = data[0];
      const changed = (before.admin_status || 'pending') !== admin_status;
      const emailed = changed
        ? await sendStatusEmail({ ...row, items: parseItems(row.items) }, admin_status)
        : false;
      return res.status(200).json({ success: true, emailed, data: normalizeFromSupabase(row) });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Admin orders error:', error?.message || error);
    return res.status(500).json({ error: 'Failed to process orders' });
  }
}
