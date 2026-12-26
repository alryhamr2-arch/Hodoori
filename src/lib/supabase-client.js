/**
 * Hodoori Supabase client (migration branch only).
 * Browser-safe publishable key; never put a service_role/secret key here.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.89.0';

export const SUPABASE_URL = 'https://zgxpoifvczmmuyyruimo.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_TvcUKVOY-wclkHY8yjy64Q_OHHIb603';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce'
  },
  global: {
    headers: { 'X-Client-Info': 'hodoori-web-supabase-migration' }
  }
});

export async function getCurrentSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function getCurrentUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  return data.user;
}

export async function signInWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(email || '').trim().toLowerCase(),
    password
  });
  if (error) throw error;
  return data;
}

export async function registerWithEmail({ email, password, fullName, redirectTo = location.origin }) {
  const { data, error } = await supabase.auth.signUp({
    email: String(email || '').trim().toLowerCase(),
    password,
    options: {
      data: { full_name: String(fullName || '').trim() },
      emailRedirectTo: redirectTo
    }
  });
  if (error) throw error;
  // Deliberately do not write profiles.role from the browser.
  // Account/profile provisioning must be performed by a trusted server workflow.
  return data;
}

export async function sendPasswordReset(email, redirectTo = location.origin) {
  const { error } = await supabase.auth.resetPasswordForEmail(
    String(email || '').trim().toLowerCase(),
    { redirectTo }
  );
  if (error) throw error;
}

export async function resendConfirmation(email, redirectTo = location.origin) {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: String(email || '').trim().toLowerCase(),
    options: { emailRedirectTo: redirectTo }
  });
  if (error) throw error;
}

export async function signOutEverywhere() {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function getMyProfile() {
  const user = await getCurrentUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, is_primary_admin, is_active, is_archived, university_id, college_id, specialization_id, major, batch, gender, university_name, college_name')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function resolveMyPortal() {
  const [user, profile] = await Promise.all([getCurrentUser(), getMyProfile()]);
  if (!user) return { user: null, profile: null, portal: 'guest' };
  if (!user.email_confirmed_at) return { user, profile, portal: 'verify-email' };
  if (!profile || profile.is_active !== true || profile.is_archived === true) {
    return { user, profile, portal: 'pending-profile' };
  }
  const allowed = new Set(['admin', 'university_admin', 'college_admin', 'head', 'student']);
  const role = allowed.has(profile.role) ? profile.role : 'pending-profile';
  return { user, profile, portal: role };
}

export function onAuthStateChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback({ event, session, user: session?.user || null });
  });
  return data.subscription;
}
