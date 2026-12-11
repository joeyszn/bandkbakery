// Shared server helpers for the /api functions.
// Files under api/_lib are not exposed as routes by Vercel.
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;

const CLIENT_OPTIONS = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
};

let adminClient = null;

// Service-role client for server-side reads/writes. Never send this key to a browser.
// Returns null when the service role key is missing, so callers fail closed.
export function getAdminClient(){
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return null;
  if (!adminClient) adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, CLIENT_OPTIONS);
  return adminClient;
}

// A fresh, stateless client for sign-in / sign-up. Using a new client per request keeps one
// user's session from being stored on a shared client and reused for someone else's request.
export function getAuthClient(){
  const key = ANON_KEY || SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return null;
  return createClient(SUPABASE_URL, key, CLIENT_OPTIONS);
}

export function getBearerToken(req){
  const header = req.headers['authorization'] || req.headers['Authorization'] || '';
  const match = String(header).match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function getUserFromRequest(req){
  const token = getBearerToken(req);
  const client = getAdminClient() || getAuthClient();
  if (!client || !token) return null;
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch (e) {
    return null;
  }
}

// Admins are listed by email in the ADMIN_EMAILS environment variable (comma separated).
// If it is not set, nobody is an admin.
export function isAdmin(user){
  if (!user?.email) return false;
  const allowed = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(String(user.email).toLowerCase());
}

const DEFAULT_ORIGINS = [
  'https://bandkbakery.com',
  'https://www.bandkbakery.com',
  'http://localhost:3000'
];

// Only reflect CORS headers for our own site. Same-origin requests from the site itself
// don't need CORS at all, so this just stops other websites from calling the API.
export function applyCors(req, res, methods){
  const extra = String(process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const allowed = new Set([...DEFAULT_ORIGINS, ...extra]);
  const origin = req.headers?.origin;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Vary', 'Origin');
  if (origin && allowed.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', `${methods}, OPTIONS`);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
}

export function notConfigured(res){
  return res.status(500).json({ error: 'Server is not configured. Please contact the bakery.' });
}
