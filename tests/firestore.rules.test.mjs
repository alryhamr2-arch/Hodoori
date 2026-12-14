import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';

const projectId = 'demo-hodoori';
const headUid = 'head_user_a';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'universities/uni_a'), { is_active: true, is_archived: false });
    await setDoc(doc(db, 'universities/uni_b'), { is_active: true, is_archived: false });
    await setDoc(doc(db, 'specializations/spec_a'), {
      university_id: 'uni_a', name: 'Computer Science', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'specializations/spec_b'), {
      university_id: 'uni_b', name: 'Computer Science', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'profiles/' + headUid), {
      role: 'head', major: 'Computer Science', university_id: 'uni_a',
      specialization_id: 'spec_a', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/student_a'), {
      full_name: 'Student A', university_number: '1001', major: 'Computer Science',
      university_id: 'uni_a', specialization_id: 'spec_a', is_archived: false
    });
    await setDoc(doc(db, 'students/student_b'), {
      full_name: 'Student B', university_number: '2001', major: 'Computer Science',
      university_id: 'uni_b', specialization_id: 'spec_b', is_archived: false
    });
    await setDoc(doc(db, 'lectures/lecture_a'), {
      title: 'Lecture A', lecture_date: '2026-12-14', major: 'Computer Science',
      university_id: 'uni_a', specialization_id: 'spec_a', is_archived: false
    });
    await setDoc(doc(db, 'lectures/lecture_b'), {
      title: 'Lecture B', lecture_date: '2026-12-14', major: 'Computer Science',
      university_id: 'uni_b', specialization_id: 'spec_b', is_archived: false
    });
  });
});

after(async () => {
  await env?.cleanup();
});

function headDb() {
  return env.authenticatedContext(headUid, {
    email: 'head-a@example.test', email_verified: true
  }).firestore();
}

test('head can read a student in their own university and specialization', async () => {
  await assertSucceeds(getDoc(doc(headDb(), 'students/student_a')));
});

test('head cannot read a student in another university with the same specialization name', async () => {
  await assertFails(getDoc(doc(headDb(), 'students/student_b')));
});

test('head can read their own specialization lecture but not another university lecture', async () => {
  const db = headDb();
  await assertSucceeds(getDoc(doc(db, 'lectures/lecture_a')));
  await assertFails(getDoc(doc(db, 'lectures/lecture_b')));
});

test('head can create attendance only for matching tenant lecture and student', async () => {
  const db = headDb();
  const valid = {
    student_id: 'student_a', student_uid: '', student_name: 'Student A',
    university_number: '1001', major: 'Computer Science',
    specialization_id: 'spec_a', university_id: 'uni_a',
    lecture_id: 'lecture_a', lecture_title: 'Lecture A',
    lecture_date: '2026-12-14', source: 'qr', note: '',
    is_archived: false, recorded_by: headUid, attended_at: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(db, 'attendance/lecture_a_student_a'), valid));

  const crossTenant = {
    ...valid, student_id: 'student_b', university_number: '2001',
    specialization_id: 'spec_b', university_id: 'uni_b',
    lecture_id: 'lecture_b', lecture_title: 'Lecture B'
  };
  await assertFails(setDoc(doc(db, 'attendance/lecture_b_student_b'), crossTenant));
});
