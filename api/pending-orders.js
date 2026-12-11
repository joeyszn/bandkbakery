import { getAdminClient, getUserFromRequest, applyCors, notConfigured } from './_lib/supabase.js';

export default async function handler(req, res){
  applyCors(req, res, 'GET, POST');
  if (req.method === 'OPTIONS') return res.status(204).end();

  const supabase = getAdminClient();
  if (!supabase) return notConfigured(res);

  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('pending_orders')
        .select('orders')
        .eq('user_id', user.id)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      return res.status(200).json({
        success: true,
        orders: data?.orders || []
      });
    }

    if (req.method === 'POST') {
      const { orders } = req.body || {};
      if (orders !== undefined && !Array.isArray(orders)) {
        return res.status(400).json({ error: 'orders must be a list' });
      }

      const { data, error } = await supabase
        .from('pending_orders')
        .upsert({
          user_id: user.id,
          orders: (orders || []).slice(0, 50),
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'user_id'
        })
        .select()
        .single();

      if (error) throw error;

      return res.status(200).json({
        success: true,
        orders: data?.orders || []
      });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Pending orders API error:', error?.message || error);
    return res.status(500).json({ error: 'Failed to process pending orders request' });
  }
}
