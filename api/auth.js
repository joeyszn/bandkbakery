import { getAdminClient, getAuthClient, getBearerToken, getUserFromRequest, applyCors, notConfigured } from './_lib/supabase.js';

function publicUser(user){
  return user ? {
    id: user.id,
    email: user.email,
    name: user.user_metadata?.name || ''
  } : null;
}

function publicSession(session){
  return session ? {
    access_token: session.access_token,
    refresh_token: session.refresh_token
  } : null;
}

export default async function handler(req, res){
  applyCors(req, res, 'GET, POST');
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    if (req.method === 'POST') {
      const { action, email, password, name, newsletter, refresh_token } = req.body || {};

      // Access tokens expire after about an hour; the browser trades its refresh token for a new pair.
      if (action === 'refresh') {
        if (!refresh_token || typeof refresh_token !== 'string') {
          return res.status(400).json({ error: 'refresh_token is required' });
        }
        const supabase = getAuthClient();
        if (!supabase) return notConfigured(res);
        const { data, error } = await supabase.auth.refreshSession({ refresh_token });
        if (error || !data?.session) {
          return res.status(401).json({ error: 'Session expired. Please sign in again.' });
        }
        return res.status(200).json({
          success: true,
          user: publicUser(data.user),
          session: publicSession(data.session)
        });
      }

      if (action === 'signup' || action === 'login') {
        if (!email || !password) {
          return res.status(400).json({ error: 'Email and password are required' });
        }
        // A fresh client per request, so one person's session is never kept on a shared client.
        const supabase = getAuthClient();
        if (!supabase) return notConfigured(res);

        const { data, error } = action === 'signup'
          ? await supabase.auth.signUp({
              email: String(email),
              password: String(password),
              options: { data: { name: String(name || '').slice(0, 120), newsletter: newsletter === true } }
            })
          : await supabase.auth.signInWithPassword({ email: String(email), password: String(password) });

        if (error) {
          return res.status(400).json({ error: action === 'signup' ? (error.message || 'Sign up failed') : 'Incorrect email or password' });
        }

        return res.status(200).json({
          success: true,
          user: publicUser(data.user),
          session: publicSession(data.session)
        });
      }

      if (action === 'logout') {
        const user = await getUserFromRequest(req);
        if (!user) {
          return res.status(401).json({ error: 'Not authenticated' });
        }

        const admin = getAdminClient();
        if (admin) {
          const { error } = await admin.auth.admin.signOut(getBearerToken(req));
          if (error) {
            return res.status(400).json({ error: 'Logout failed' });
          }
        }

        return res.status(200).json({ success: true });
      }

      return res.status(400).json({ error: 'Invalid action. Use signup, login, refresh, or logout.' });
    }

    if (req.method === 'GET') {
      const user = await getUserFromRequest(req);
      if (!user) {
        return res.status(401).json({ error: 'Not authenticated' });
      }

      return res.status(200).json({ success: true, user: publicUser(user) });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Auth error:', error?.message || error);
    return res.status(500).json({ error: 'Failed to process auth request' });
  }
}
