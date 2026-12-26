/**
 * Hodoori — staged Firestore document adapter for Supabase.
 *
 * Deliberately explicit: this is NOT a drop-in Firestore SDK replacement.
 * It maps Firestore-style documents to the existing public.<collection>
 * schema (id TEXT, data JSONB, created_at, updated_at).
 * Keep this module isolated until per-workflow query/RLS tests pass.
 */
import { supabase } from './supabase-client.js';

const COLLECTIONS = new Set([
  'universities','colleges','departments','specializations','students',
  'attendance','lectures','exams','student_results','head_assignments',
  'head_requests','result_review_cases','college_manager_requests','college_manager_assignments',
  'university_manager_requests','university_manager_slots','device_claims',
  'student_locks','user_devices','academic_submissions','settings',
  'audit_logs','head_attendance','test'
]);

function assertCollection(name) {
  if (!COLLECTIONS.has(name)) throw new Error(`Unsupported Hodoori collection: ${name}`);
  return name;
}
function assertId(id) {
  const value = String(id ?? '').trim();
  if (!value || value.length > 512) throw new Error('A valid document id is required.');
  return value;
}
function toDocument(row) {
  if (!row) return null;
  return {
    ...(row.data && typeof row.data === 'object' ? row.data : {}),
    id: row.id,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}
function toRow(document, id) {
  const { id: ignoredId, created_at, updated_at, ...data } = document ?? {};
  return { id: assertId(id ?? ignoredId), data };
}
function throwIfError(result) {
  if (result.error) throw result.error;
  return result.data;
}

/** Read one Firestore-shaped document; missing documents return null. */
export async function getDocument(collection, id) {
  assertCollection(collection);
  const result = await supabase.from(collection).select('id,data,created_at,updated_at')
    .eq('id', assertId(id)).maybeSingle();
  return toDocument(throwIfError(result));
}

/**
 * List documents. Filters are explicit equality predicates against JSONB data.
 * Example: listDocuments('students', { filters: { university_id: 'u1' }, limit: 100 }).
 */
export async function listDocuments(collection, options = {}) {
  assertCollection(collection);
  const { filters = {}, limit = 100, offset = 0, orderBy = 'created_at', ascending = true } = options;
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('limit must be 1..1000');
  if (!Number.isInteger(offset) || offset < 0) throw new Error('offset must be non-negative');
  if (!['created_at','updated_at','id'].includes(orderBy)) throw new Error('Unsupported orderBy field');
  let query = supabase.from(collection).select('id,data,created_at,updated_at')
    .order(orderBy, { ascending }).range(offset, offset + limit - 1);
  for (const [field, value] of Object.entries(filters)) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(field)) throw new Error(`Invalid filter field: ${field}`);
    query = query.eq(`data->>${field}`, String(value));
  }
  const rows = throwIfError(await query);
  return (rows ?? []).map(toDocument);
}

/** Insert a new document. Duplicate ids fail rather than overwrite silently. */
export async function addDocument(collection, document, id) {
  assertCollection(collection);
  const row = toRow(document, id);
  const inserted = throwIfError(await supabase.from(collection)
    .insert(row).select('id,data,created_at,updated_at').single());
  return toDocument(inserted);
}

/** Replace the JSON document for a known id. */
export async function setDocument(collection, id, document, options = {}) {
  assertCollection(collection);
  const row = toRow(document, id);
  if (options.merge === true) {
    const current = await getDocument(collection, id);
    row.data = { ...(current ?? {}), ...(document ?? {}) };
    delete row.data.id;
    delete row.data.created_at;
    delete row.data.updated_at;
  }
  const saved = throwIfError(await supabase.from(collection).upsert(row, { onConflict: 'id' })
    .select('id,data,created_at,updated_at').single());
  return toDocument(saved);
}

/** Patch selected document fields without exposing arbitrary table names. */
export async function updateDocument(collection, id, patch) {
  assertCollection(collection);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('patch must be an object');
  const current = await getDocument(collection, id);
  if (!current) throw new Error('Document not found.');
  const data = { ...current, ...patch };
  delete data.id; delete data.created_at; delete data.updated_at;
  const saved = throwIfError(await supabase.from(collection).update({ data })
    .eq('id', assertId(id)).select('id,data,created_at,updated_at').single());
  return toDocument(saved);
}

export async function deleteDocument(collection, id) {
  assertCollection(collection);
  throwIfError(await supabase.from(collection).delete().eq('id', assertId(id)));
  return true;
}

/**
 * Count matching documents using an exact-count request.
 * Equality filters use the same JSONB convention as listDocuments.
 */
export async function countDocuments(collection, filters = {}) {
  assertCollection(collection);
  let query = supabase.from(collection).select('id', { count: 'exact', head: true });
  for (const [field, value] of Object.entries(filters)) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(field)) throw new Error(`Invalid filter field: ${field}`);
    query = query.eq(`data->>${field}`, String(value));
  }
  const result = await query;
  if (result.error) throw result.error;
  return result.count ?? 0;
}
