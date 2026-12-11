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
        .from('carts')
        .select('items')
        .eq('user_id', user.id)
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      return res.status(200).json({
        success: true,
        items: data?.items || []
      });
    }

    if (req.method === 'POST') {
      const { items } = req.body || {};
      if (items !== undefined && !Array.isArray(items)) {
        return res.status(400).json({ error: 'items must be a list' });
      }

      const { data, error } = await supabase
        .from('carts')
        .upsert({
          user_id: user.id,
          items: (items || []).slice(0, 100),
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'user_id'
        })
        .select()
        .single();

      if (error) throw error;

      return res.status(200).json({
        success: true,
        items: data?.items || []
      });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Cart API error:', error?.message || error);
    return res.status(500).json({ error: 'Failed to process cart request' });
  }
}
