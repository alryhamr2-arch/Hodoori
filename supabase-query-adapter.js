/**
 * Hodoori — narrow Firestore query compatibility layer (staging only).
 *
 * Supports only patterns observed in index.html: equality, IN, orderBy on
 * created_at, limit, and document-cursor startAfter. It intentionally rejects
 * unsupported operators/orderings rather than silently returning wrong data.
 * It is NOT imported by index.html.
 */
import { supabase } from './supabase-client.js';

const TABLES = new Set([
  'universities','colleges','departments','specializations','students',
  'attendance','lectures','exams','student_results','head_assignments',
  'head_requests','result_review_cases','college_manager_requests',
  'college_manager_assignments','university_manager_requests',
  'university_manager_slots','device_claims','student_locks','user_devices',
  'academic_submissions','settings','audit_logs','head_attendance','test',
  'profiles'
]);

const DIRECT = {
  attendance: new Set(['lecture_id','student_id','university_id','specialization_id','major','batch','status','recorded_by']),
  lectures: new Set(['university_id','college_id','specialization_id','major','batch','title','lecture_date']),
  students: new Set(['user_id','university_id','college_id','specialization_id','major','batch','university_number']),
  audit_logs: new Set(['actor_uid','action','target_collection','target_id']),
  user_devices: new Set(['user_id','device_id','status']),
  profiles: new Set(['id','full_name','email','role','legacy_firebase_uid','is_primary_admin','is_active','is_archived','university_id','college_id','specialization_id','major','batch','gender','university_name','college_name'])
};
const PROFILE_FIELDS = 'id,full_name,email,role,legacy_firebase_uid,is_primary_admin,is_active,is_archived,university_id,college_id,specialization_id,major,batch,gender,university_name,college_name,created_at,updated_at';

function tableName(value) {
  if (!TABLES.has(value)) throw new Error(`Unsupported Hodoori collection: ${value}`);
  return value;
}
function fieldName(value) {
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error('Unsupported query field.');
  }
  return value;
}
function idValue(value) {
  const id = String(value ?? '').trim();
  if (!id || id.length > 512) throw new Error('A valid document id is required.');
  return id;
}
function queryColumn(table, field) {
  fieldName(field);
  if (table === 'profiles') {
    if (!DIRECT.profiles.has(field)) throw new Error(`Unsupported profiles field: ${field}`);
    return field;
  }
  if (field === 'id' || field === 'created_at' || field === 'updated_at') return field;
  return DIRECT[table]?.has(field) ? field : `data->>${field}`;
}
function rowDocument(table, row) {
  if (!row) return null;
  if (table === 'profiles') return { ...row };
  return { ...(row.data && typeof row.data === 'object' ? row.data : {}),
    id: row.id, created_at: row.created_at, updated_at: row.updated_at };
}
function snapshot(table, row) {
  const value = rowDocument(table, row);
  return {
    id: String(row.id),
    exists: () => value !== null,
    data: () => value ? { ...value } : undefined,
    ref: { id: String(row.id) }
  };
}
function applyFilter(builder, table, spec) {
  const column = queryColumn(table, spec.field);
  if (spec.op === '==') return builder.eq(column, spec.value);
  if (spec.op === 'in') {
    if (!Array.isArray(spec.value) || spec.value.length === 0 || spec.value.length > 100) {
      throw new Error('Firestore IN filter requires 1..100 values.');
    }
    return builder.in(column, spec.value);
  }
  throw new Error(`Unsupported Firestore where operator: ${spec.op}`);
}

export function where(field, op, value) {
  return { kind: 'where', field: fieldName(field), op, value };
}
export function orderBy(field, direction = 'asc') {
  if (!['asc','desc'].includes(direction)) throw new Error('Invalid order direction.');
  return { kind: 'orderBy', field: fieldName(field), direction };
}
export function limit(count) {
  if (!Number.isInteger(count) || count < 1 || count > 1000) throw new Error('limit must be 1..1000');
  return { kind: 'limit', count };
}
export function startAfter(documentSnapshot) {
  if (!documentSnapshot?.id) throw new Error('startAfter requires a document snapshot.');
  return { kind: 'startAfter', id: idValue(documentSnapshot.id) };
}
export function query(collectionRef, ...constraints) {
  const table = tableName(collectionRef);
  return { table, constraints };
}
export function collection(_db, name) {
  return tableName(name);
}
export function doc(_db, name, id) {
  return { table: tableName(name), id: idValue(id) };
}

export async function getDoc(reference) {
  const table = tableName(reference?.table);
  const fields = table === 'profiles' ? PROFILE_FIELDS : 'id,data,created_at,updated_at';
  const { data, error } = await supabase.from(table).select(fields).eq('id', idValue(reference.id)).maybeSingle();
  if (error) throw error;
  const row = data ? rowDocument(table, data) : null;
  return {
    id: idValue(reference.id),
    exists: () => row !== null,
    data: () => row ? { ...row } : undefined
  };
}

export async function getDocs(querySpec) {
  const table = tableName(querySpec?.table);
  const constraints = querySpec.constraints ?? [];
  const filters = constraints.filter(x => x?.kind === 'where');
  const orders = constraints.filter(x => x?.kind === 'orderBy');
  const limits = constraints.filter(x => x?.kind === 'limit');
  const cursors = constraints.filter(x => x?.kind === 'startAfter');
  if (orders.length > 1 || limits.length > 1 || cursors.length > 1) {
    throw new Error('Duplicate orderBy, limit, or startAfter constraint.');
  }
  // Firestore's default document-id ordering is preserved for cursor paging.
  if (orders.length && cursors.length) {
    throw new Error('startAfter with explicit orderBy needs a field-value cursor and is not supported yet.');
  }
  let builder = supabase.from(table)
    .select(table === 'profiles' ? PROFILE_FIELDS : 'id,data,created_at,updated_at');
  for (const filter of filters) builder = applyFilter(builder, table, filter);

  if (orders.length) {
    const field = orders[0].field;
    if (field !== 'created_at' && field !== 'updated_at' && field !== 'id') {
      throw new Error(`orderBy(${field}) needs a verified relational column; JSON ordering is not enabled in this adapter.`);
    }
    builder = builder.order(field, { ascending: orders[0].direction === 'asc' });
  } else {
    builder = builder.order('id', { ascending: true });
  }
  if (cursors.length) builder = builder.gt('id', cursors[0].id);
  if (limits.length) builder = builder.limit(limits[0].count);

  const { data, error } = await builder;
  if (error) throw error;
  const rows = data ?? [];
  const docs = rows.map(row => snapshot(table, row));
  return {
    docs,
    size: docs.length,
    empty: docs.length === 0,
    forEach(callback) { docs.forEach(callback); }
  };
}

/** Return a single-table reference for query(collection(db, name), ...). */
export function collectionRef(_db, name) {
  return collection(_db, name);
}

/** Counts rows matching the same supported where clauses. */
export async function getCountFromServer(querySpec) {
  const table = tableName(querySpec?.table);
  let builder = supabase.from(table).select('id', { count: 'exact', head: true });
  for (const filter of (querySpec.constraints ?? []).filter(x => x?.kind === 'where')) {
    builder = applyFilter(builder, table, filter);
  }
  const { count, error } = await builder;
  if (error) throw error;
  return { data: () => ({ count: count ?? 0 }) };
}
