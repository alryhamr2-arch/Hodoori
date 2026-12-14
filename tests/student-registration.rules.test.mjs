import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';

const projectId = 'demo-hodoori';
const uid = 'student_new';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
});

after(async () => {
  await env?.cleanup();
});

function studentDb() {
  return env.authenticatedContext(uid, {
    email: 'student@example.test',
    email_verified: true
  }).firestore();
}

test('student can register with typed university, college, specialization and batch without pre-created catalog entries', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const student = {
    user_id: uid,
    full_name: 'Student Example',
    university_number: '2026001',
    university_name: 'جامعة المثال',
    college_name: 'كلية الحاسوب',
    major: 'علوم الحاسوب',
    batch: '2026',
    qr_token: 'qr_token_student_2026',
    lock_id: 'lock_student_2026',
    is_active: true,
    is_archived: false,
    created_by: uid,
    created_at: stamp,
    updated_at: stamp
  };
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/lock_student_2026'), {
    user_id: uid,
    university_number: '2026001',
    is_archived: false,
    created_at: stamp,
    updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), student);
  await assertSucceeds(batch.commit());
});

test('student cannot assign themselves a university or specialization tenant ID during open registration', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/lock_student_2027'), {
    user_id: uid, university_number: '2027001',
    is_archived: false, created_at: stamp, updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), {
    user_id: uid, full_name: 'Student Example', university_number: '2027001',
    university_name: 'جامعة المثال', college_name: 'كلية الحاسوب',
    major: 'علوم الحاسوب', batch: '2027',
    university_id: 'self_assigned_university',
    specialization_id: 'self_assigned_specialization',
    qr_token: 'qr_token_student_2027', lock_id: 'lock_student_2027',
    is_active: true, is_archived: false, created_by: uid,
    created_at: stamp, updated_at: stamp
  });
  await assertFails(batch.commit());
});
