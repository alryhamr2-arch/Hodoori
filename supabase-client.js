/**
 * Hodoori — isolated Supabase browser client.
 *
 * This module is imported by the staging index.html only for the public
 * academic catalog and official university links. Firebase still owns Auth
 * and protected workflows; this module is not a full application cutover.
 *
 * Security:
 * - Browser code uses only the Supabase publishable key.
 * - Never place a service_role / secret key in this file.
 * - Role authorization comes from profiles + RLS / trusted app_metadata,
 *   never from user-editable user_metadata.
 */

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/+esm';

export const SUPABASE_URL = 'https://zgxpoifvczmmuyyruimo.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_TvcUKVOY-wclkHY8yjy64Q_OHHIb603';

if (!SUPABASE_URL.startsWith('https://') || !SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')) {
  throw new Error('Supabase browser configuration is invalid.');
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: 'implicit'
  },
  global: {
    headers: {
      'X-Client-Info': 'hodoori-browser-staging'
    }
  }
});

/**
 * Verify the current session against Supabase Auth itself.
 * Do not authorize using a locally decoded token or user_metadata.
 */
export async function getVerifiedUser() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  const user = data?.user ?? null;
  if (!user) return null;
  if (user.email_confirmed_at == null) {
    throw new Error('البريد الإلكتروني غير موثق.');
  }
  return user;
}

/**
 * Read only the signed-in user's own profile.
 * The profiles SELECT policy must continue to enforce id = auth.uid().
 */
export async function getMyProfile() {
  const user = await getVerifiedUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, role, is_primary_admin, is_active, is_archived, university_id, college_id, specialization_id, major, batch, gender, university_name, college_name')
    .eq('id', user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data || data.is_active !== true || data.is_archived === true) {
    throw new Error('الحساب غير نشط أو لا يملك ملف صلاحيات معتمداً.');
  }
  return { ...data, email: user.email ?? data.email };
}


/**
 * Create a Supabase Auth account. The browser may submit a display name only;
 * it must never submit a role, manager flag, university scope, or admin claim.
 * The database creates a default student placeholder and trusted workflows
 * handle later student registration / manager requests / legacy review.
 */
export async function signUpWithPassword(email, password, fullName) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  const normalizedName = String(fullName ?? '').trim().replace(/\\s+/g, ' ').slice(0, 120);
  if (!normalizedEmail || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)) {
    throw new Error('أدخل بريداً إلكترونياً صحيحاً.');
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('كلمة المرور يجب ألا تقل عن 8 أحرف.');
  }
  if (!normalizedName) throw new Error('الاسم مطلوب.');

  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      emailRedirectTo: window.location.origin + window.location.pathname,
      data: { full_name: normalizedName }
    }
  });
  if (error) throw error;
  return data;
}

/**
 * Request review-based linking of the verified current Supabase identity to
 * exactly one legacy identity with the same email. The database performs all
 * matching and never grants the legacy role in this call.
 */
export async function claimLegacyIdentity() {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const { data, error } = await supabase.rpc('hodoori_claim_legacy_identity');
  if (error) throw error;
  return data;
}

export async function signInWithPassword(email, password) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!normalizedEmail || !password) throw new Error('أدخل البريد الإلكتروني وكلمة المرور.');

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password
  });
  if (error) throw error;
  if (!data?.user) throw new Error('لم يتم إنشاء جلسة دخول.');
  if (data.user.email_confirmed_at == null) {
    await supabase.auth.signOut({ scope: 'local' });
    throw new Error('يجب تأكيد البريد الإلكتروني قبل الدخول.');
  }
  return data;
}


/**
 * Read the public academic catalog using the same active-record boundary
 * as the legacy Firestore public catalog rules. Rows are stored as {id,data}.
 */
export async function getPublicAcademicCatalogs() {
  const tables = ['universities', 'colleges', 'specializations'];
  const results = await Promise.all(tables.map(async (table) => {
    const { data, error } = await supabase
      .from(table)
      .select('id, data')
      .order('id', { ascending: true });
    if (error) throw error;
    return [table, (data ?? []).map(row => ({
      ...(row.data && typeof row.data === 'object' ? row.data : {}),
      id: row.id
    }))];
  }));
  return Object.fromEntries(results);
}


/** Read active public links published by the official University of Bahri website. */
export async function getOfficialUniversityLinks() {
  const { data, error } = await supabase
    .from('university_public_links')
    .select('id, data')
    .order('id', { ascending: true });
  if (error) throw error;
  return (data ?? [])
    .map(row => ({ id: row.id, ...(row.data && typeof row.data === 'object' ? row.data : {}) }))
    .filter(link => link.is_active === true)
    .sort((a, b) => Number(a.sort_order ?? 999) - Number(b.sort_order ?? 999));
}

/**
 * Atomically bind this browser installation to the currently authenticated user.
 * The database derives the owner from auth.uid(); callers cannot choose user_id.
 * A repeat call by the same user is idempotent. A different owner is rejected.
 */
export async function claimDevice(deviceId) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const normalizedDeviceId = String(deviceId ?? '').trim();
  if (normalizedDeviceId.length < 8 || normalizedDeviceId.length > 200) {
    throw new Error('معرّف الجهاز غير صالح.');
  }

  const { data, error } = await supabase.rpc('hodoori_claim_device', {
    p_device_id: normalizedDeviceId
  });
  if (error) {
    if (error.code === '23505') {
      throw new Error('هذا الجهاز مرتبط مسبقاً بحساب آخر.');
    }
    throw error;
  }
  return data;
}

/**
 * Disable a head within the signed-in university administrator's own scope.
 * The database re-checks role, university, current head and assignment state,
 * then updates both rows and writes the audit event in one transaction.
 */
export async function disableUniversityHead(headUid) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const targetUid = String(headUid ?? '').trim();
  if (!targetUid) throw new Error('معرّف رئيس التخصص مطلوب.');

  const { data, error } = await supabase.rpc('hodoori_disable_university_head', {
    p_head_uid: targetUid
  });
  if (error) throw error;
  return data;
}

/**
 * Refresh the primary administrator's trusted app_metadata through the
 * already-deployed server-side function. This never accepts a role from the
 * browser and is a no-op for every other account.
 */
export async function syncPrimaryAdminClaims() {
  const user = await getVerifiedUser();
  if (!user || String(user.email ?? '').trim().toLowerCase() !== 'omerabdelmoniem511@gmail.com') {
    throw new Error('هذه العملية مخصصة لمدير النظام الأساسي فقط.');
  }

  const { data, error } = await supabase.functions.invoke('sync-primary-admin-claims');
  if (error) throw error;

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) throw refreshError;
  if (!refreshed?.session) throw new Error('تعذر تحديث جلسة مدير النظام.');
  return data;
}

export async function signOutCurrentSession() {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export function onAuthStateChange(callback) {
  if (typeof callback !== 'function') throw new TypeError('Auth callback is required.');
  return supabase.auth.onAuthStateChange(callback);
}





/** Read Bahri college records for the primary-admin migration test workspace. */
export async function getAdminColleges() {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) throw new Error('مدير النظام الأساسي فقط.');
  const { data, error } = await supabase.from('colleges').select('id,data,updated_at').order('id');
  if (error) throw error;
  return (data ?? []).map(row => ({ id: row.id, ...(row.data || {}), updated_at: row.updated_at }));
}

/** Create, edit, activate/deactivate, archive or restore a college atomically. */
export async function saveAdminCollege(action, collegeId = null, payload = {}) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) throw new Error('مدير النظام الأساسي فقط.');
  const { data, error } = await supabase.rpc('hodoori_admin_save_college', {
    p_action: action, p_college_id: collegeId, p_payload: payload
  });
  if (error) throw error;
  return data;
}


/** Read Bahri specialization records for the primary-admin migration workspace. */
export async function getAdminSpecializations() {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) throw new Error('مدير النظام الأساسي فقط.');
  const { data, error } = await supabase.from('specializations').select('id,data,updated_at').order('id');
  if (error) throw error;
  return (data ?? []).map(row => ({ id: row.id, ...(row.data || {}), updated_at: row.updated_at }));
}

/** Create, edit, activate/deactivate, archive or restore a specialization atomically. */
export async function saveAdminSpecialization(action, specializationId = null, payload = {}) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) throw new Error('مدير النظام الأساسي فقط.');
  const { data, error } = await supabase.rpc('hodoori_admin_save_specialization', {
    p_action: action, p_specialization_id: specializationId, p_payload: payload
  });
  if (error) throw error;
  return data;
}


/** Read student records for the primary-admin migration workspace. */
export async function getAdminStudents() {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) throw new Error('مدير النظام الأساسي فقط.');
  const { data, error } = await supabase.from('students').select('id,data,updated_at').order('id');
  if (error) throw error;
  return (data ?? []).map(row => ({ id: row.id, ...(row.data || {}), updated_at: row.updated_at }));
}

/** Atomically update student data/number lock or archive/restore the record. */
export async function manageAdminStudent(action, studentId, payload = {}) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) throw new Error('مدير النظام الأساسي فقط.');
  const { data, error } = await supabase.rpc('hodoori_admin_manage_student', {
    p_action: action, p_student_id: studentId, p_payload: payload
  });
  if (error) throw error;
  return data;
}

/** Create a manually registered student through the guarded atomic RPC. */
export async function createAdminStudent(payload) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) {
    throw new Error('مدير النظام الأساسي فقط.');
  }
  const { data, error } = await supabase.rpc('hodoori_admin_create_student', {
    p_student: payload
  });
  if (error) throw error;
  return data;
}

/** Read the single platform settings document for the verified primary admin. */
export async function getPlatformSettings() {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) {
    throw new Error('إعدادات المنصة مخصصة لمدير النظام الأساسي.');
  }
  const { data, error } = await supabase.rpc('hodoori_get_platform_settings');
  if (error) throw error;
  return data && typeof data === 'object' ? data : {};
}

/**
 * Atomically replace platform settings and append the matching audit event.
 * The database rechecks trusted primary-admin claims and profile status.
 */
export async function updatePlatformSettings(settings) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) {
    throw new Error('تعديل إعدادات المنصة مخصص لمدير النظام الأساسي.');
  }
  const { data, error } = await supabase.rpc('hodoori_update_platform_settings', {
    p_settings: {
      platform_name: String(settings?.platform_name ?? 'حضوري').trim().slice(0,120) || 'حضوري',
      default_university_name: 'جامعة بحري',
      academic_year: String(settings?.academic_year ?? '').trim().slice(0,40),
      semester: String(settings?.semester ?? '').trim().slice(0,60),
      banner_notice: String(settings?.banner_notice ?? '').trim().slice(0,300),
      allow_student_self_signup: settings?.allow_student_self_signup === true,
      allow_head_requests: settings?.allow_head_requests === true
    }
  });
  if (error) throw error;
  return data;
}

/**
 * Supabase equivalent of the legacy primary-admin audit query:
 * target_collection IN the same five collections, newest first, max 200.
 * RLS remains authoritative; this helper does not grant or bypass access.
 */
export async function getPrimaryAdminAuditLogs(options = {}) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) {
    throw new Error('سجل التدقيق مخصص لمدير النظام الأساسي.');
  }

  const allowedTargets = [
    'universities', 'university_manager_requests', 'profiles',
    'user_devices', 'settings'
  ];
  const limit = Number.isInteger(options.limit) ? options.limit : 200;
  if (limit < 1 || limit > 200) {
    throw new Error('حد سجل التدقيق يجب أن يكون بين 1 و200.');
  }

  const { data, error } = await supabase
    .from('audit_logs')
    .select('id,data,created_at')
    .in('data->>target_collection', allowedTargets)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  return (data ?? []).map(row => ({
    id: row.id,
    ...(row.data && typeof row.data === 'object' ? row.data : {}),
    created_at: row.created_at
  }));
}

/**
 * Read a bounded primary-admin workspace preview through the signed-in JWT.
 * The allowlist prevents callers from turning this helper into an arbitrary
 * table reader; RLS remains the authoritative row-level boundary.
 */
const PRIMARY_ADMIN_PREVIEW_TABLES = Object.freeze([
  'universities', 'colleges', 'specializations', 'students', 'lectures',
  'attendance', 'exams', 'student_results', 'head_requests',
  'college_manager_requests', 'university_manager_requests'
]);

export async function getPrimaryAdminWorkspacePreview(options = {}) {
  const user = await getVerifiedUser();
  if (!user) throw new Error('يجب تسجيل الدخول أولاً.');
  const profile = await getMyProfile();
  if (profile.role !== 'admin' || profile.is_primary_admin !== true) {
    throw new Error('هذه البيانات مخصصة لمدير النظام الأساسي.');
  }

  const requested = Array.isArray(options.tables) && options.tables.length
    ? [...new Set(options.tables)]
    : PRIMARY_ADMIN_PREVIEW_TABLES;
  const invalid = requested.filter(table => !PRIMARY_ADMIN_PREVIEW_TABLES.includes(table));
  if (invalid.length) throw new Error('جدول غير مسموح في معاينة الإدارة.');

  const limit = Number.isInteger(options.limit) ? options.limit : 5;
  if (limit < 1 || limit > 20) throw new Error('حد المعاينة يجب أن يكون بين 1 و20.');

  const entries = await Promise.all(requested.map(async table => {
    const { data, error } = await supabase.from(table)
      .select('id,data,created_at,updated_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(table + ': ' + error.message);
    return [table, (data ?? []).map(row => ({
      id: row.id,
      ...(row.data && typeof row.data === 'object' ? row.data : {}),
      created_at: row.created_at,
      updated_at: row.updated_at
    }))];
  }));
  return Object.fromEntries(entries);
}
