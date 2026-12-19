import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, serverTimestamp, getDoc, getDocs, collection, query, where } from 'firebase/firestore';

const projectId = 'demo-hodoori';
const uid = 'student_new';
const headUid = 'head_a';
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
    await setDoc(doc(db, 'universities/uni_a'), { name: 'جامعة بحري', is_active: true, is_archived: false });
    await setDoc(doc(db, 'universities/uni_b'), { name: 'جامعة أخرى', is_active: true, is_archived: false });
    await setDoc(doc(db, 'colleges/college_a'), { university_id: 'uni_a', name: 'كلية أ', is_active: true, is_archived: false });
    await setDoc(doc(db, 'colleges/college_b'), { university_id: 'uni_b', name: 'كلية ب', is_active: true, is_archived: false });
    await setDoc(doc(db, 'specializations/spec_a'), { university_id: 'uni_a', college_id: 'college_a', name: 'علوم الحاسوب', is_active: true, is_archived: false });
    await setDoc(doc(db, 'specializations/spec_b'), { university_id: 'uni_b', college_id: 'college_b', name: 'علوم الحاسوب', is_active: true, is_archived: false });
    await setDoc(doc(db, 'profiles/' + headUid), {
      role: 'head', major: 'علوم الحاسوب', university_id: 'uni_a',
      specialization_id: 'spec_a', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'profiles/university_manager_a'), {
      role: 'university_admin', university_id: 'uni_a', university_name: 'جامعة بحري',
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'profiles/university_manager_b'), {
      role: 'university_admin', university_id: 'uni_b', university_name: 'جامعة أخرى',
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/assigned_a'), {
      user_id: 'student_a', full_name: 'Student A', university_number: '1001',
      university_name: 'جامعة بحري', college_name: 'كلية أ', major: 'علوم الحاسوب',
      university_id: 'uni_a', specialization_id: 'spec_a', qr_token: 'qr_assigned_a',
      created_by: 'admin_a', created_at: serverTimestamp(), updated_at: serverTimestamp(),
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/assigned_b'), {
      user_id: 'student_b', full_name: 'Student B', university_number: '2001',
      university_name: 'جامعة أخرى', college_name: 'كلية ب', major: 'علوم الحاسوب',
      university_id: 'uni_b', specialization_id: 'spec_b', qr_token: 'qr_assigned_b',
      created_by: 'admin_a', created_at: serverTimestamp(), updated_at: serverTimestamp(),
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/unassigned'), {
      user_id: 'student_c', full_name: 'Student C', university_number: '3001',
      university_name: 'جامعة غير مصنفة', college_name: 'كلية غير مصنفة',
      major: 'علوم الحاسوب', is_archived: false
    });
    await setDoc(doc(db, 'students/student_a'), {
      user_id: 'student_a', full_name: 'Student A', university_number: '1001',
      major: 'علوم الحاسوب', university_id: 'uni_a', specialization_id: 'spec_a',
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/student_c'), {
      user_id: 'student_c', full_name: 'Student C', university_number: '3001',
      major: 'علوم الحاسوب', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'lectures/lecture_a'), {
      title: 'Lecture A', major: 'علوم الحاسوب', university_id: 'uni_a',
      specialization_id: 'spec_a', is_archived: false
    });
    await setDoc(doc(db, 'lectures/lecture_b'), {
      title: 'Lecture B', major: 'علوم الحاسوب', university_id: 'uni_b',
      specialization_id: 'spec_b', is_archived: false
    });
    await setDoc(doc(db, 'attendance/att_a'), {
      student_id: 'assigned_a', student_uid: 'student_a', major: 'علوم الحاسوب',
      university_id: 'uni_a', specialization_id: 'spec_a',
      lecture_id: 'lecture_a', is_archived: false
    });
    await setDoc(doc(db, 'attendance/att_b'), {
      student_id: 'assigned_b', student_uid: 'student_b', major: 'علوم الحاسوب',
      university_id: 'uni_b', specialization_id: 'spec_b',
      lecture_id: 'lecture_b', is_archived: false
    });
  });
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

test('student can register using only name, university number, specialization and department', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const student = {
    user_id: uid,
    full_name: 'Student Example',
    university_number: '2026001',
    university_name: 'جامعة بحري',
    major: 'علوم الحاسوب',
    department: 'تقنية المعلومات',
    qr_token: 'qr_token_student_2026',
    lock_id: 'sl_2026001',
    is_active: true,
    is_archived: false,
    created_by: uid,
    created_at: stamp,
    updated_at: stamp
  };
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/sl_2026001'), {
    user_id: uid,
    university_number: '2026001',
    is_archived: false,
    created_at: stamp,
    updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), student);
  await assertSucceeds(batch.commit());
});

test('student can register with college and batch without a department field', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const student = {
    user_id: uid,
    full_name: 'Student Batch Example',
    university_number: '2026009',
    university_name: 'جامعة بحري',
    college_name: 'كلية العلوم الإدارية',
    major: 'إدارة أعمال',
    batch: '2024',
    qr_token: 'qr_token_student_batch_2026',
    lock_id: 'sl_2026009',
    is_active: true,
    is_archived: false,
    created_by: uid,
    created_at: stamp,
    updated_at: stamp
  };
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/sl_2026009'), {
    user_id: uid,
    university_number: '2026009',
    is_archived: false,
    created_at: stamp,
    updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), student);
  await assertSucceeds(batch.commit());
});

test('student can submit the four registration fields for university review', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students/' + uid), {
      user_id: uid, full_name: 'Student Example',
      university_number: '2026003', university_name: 'جامعة بحري',
      major: 'علوم الحاسوب', department: 'تقنية المعلومات',
      qr_token: 'qr_token_student_2026003', lock_id: 'sl_2026003',
      is_active: true, is_archived: false, created_by: uid,
      created_at: new Date(), updated_at: new Date()
    });
  });
  const db = studentDb();
  await assertFails(setDoc(doc(db, 'academic_submissions/' + uid), {
    user_id: uid, student_id: uid, full_name: 'Student Example',
    university_number: '2026003', university_name: 'جامعة بحري',
    major: 'هندسة', department: 'تقنية المعلومات',
    status: 'pending', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, 'academic_submissions/' + uid), {
    user_id: uid, student_id: uid, full_name: 'Student Example',
    university_number: '2026003', university_name: 'جامعة بحري',
    major: 'علوم الحاسوب', department: 'قسم مختلف',
    status: 'pending', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db, 'academic_submissions/' + uid), {
    user_id: uid, student_id: uid, full_name: 'Student Example',
    university_number: '2026003', university_name: 'جامعة بحري',
    major: 'علوم الحاسوب', department: 'تقنية المعلومات',
    status: 'pending', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
});

test('student can submit college and batch for academic review without a department', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students/' + uid), {
      user_id: uid, full_name: 'Student Batch Example',
      university_number: '2026010', university_name: 'جامعة بحري',
      college_name: 'كلية العلوم الإدارية', major: 'إدارة أعمال', batch: '2024',
      qr_token: 'qr_token_submission_batch', lock_id: 'sl_2026010',
      is_active: true, is_archived: false, created_by: uid,
      created_at: new Date(), updated_at: new Date()
    });
  });
  const db = studentDb();
  await assertSucceeds(setDoc(doc(db, 'academic_submissions/' + uid), {
    user_id: uid, student_id: uid, full_name: 'Student Batch Example',
    university_number: '2026010', university_name: 'جامعة بحري',
    college_name: 'كلية العلوم الإدارية', major: 'إدارة أعمال', batch: '2024',
    status: 'pending', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
});

test('student cannot self-register under a university other than Bahri', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/sl_2026002'), {
    user_id: uid, university_number: '2026002',
    is_archived: false, created_at: stamp, updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), {
    user_id: uid, full_name: 'Student Example', university_number: '2026002',
    university_name: 'جامعة أخرى', college_name: 'كلية الحاسوب',
    major: 'علوم الحاسوب', batch: '2026',
    qr_token: 'qr_token_other_university', lock_id: 'sl_2026002',
    is_active: true, is_archived: false, created_by: uid,
    created_at: stamp, updated_at: stamp
  });
  await assertFails(batch.commit());
});

test('student cannot self-verify gender in their registration or academic submission', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/sl_2028001'), {
    user_id: uid, university_number: '2028001',
    is_archived: false, created_at: stamp, updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), {
    user_id: uid, full_name: 'Student Example', university_number: '2028001',
    university_name: 'جامعة المثال', college_name: 'كلية الحاسوب',
    major: 'علوم الحاسوب', batch: '2028',
    gender: 'male', gender_verified: true, gender_verified_by: 'admin_a',
    gender_verified_at: stamp,
    qr_token: 'qr_token_self_verified', lock_id: 'sl_2028001',
    is_active: true, is_archived: false, created_by: uid,
    created_at: stamp, updated_at: stamp
  });
  await assertFails(batch.commit());

  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'students/' + uid), {
      user_id: uid, full_name: 'Student Example', university_number: '2028001',
      university_name: 'جامعة المثال', college_name: 'كلية الحاسوب',
      major: 'علوم الحاسوب', batch: '2028', qr_token: 'qr_token_seeded',
      lock_id: 'sl_2028001', is_active: true, is_archived: false,
      created_by: uid, created_at: new Date(), updated_at: new Date()
    });
  });
  await assertFails(setDoc(doc(db, 'academic_submissions/' + uid), {
    user_id: uid, student_id: uid, full_name: 'Student Example',
    university_number: '2028001', university_name: 'جامعة المثال',
    college_name: 'كلية الحاسوب', major: 'علوم الحاسوب', batch: '2028',
    status: 'pending', gender: 'male', gender_verified: true,
    gender_verified_by: 'admin_a', gender_verified_at: stamp,
    created_at: stamp, updated_at: stamp
  }));
});

test('student cannot choose a different lock ID to bypass global number uniqueness', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/sl_custom_2026001'), {
    user_id: uid, university_number: '2026001',
    is_archived: false, created_at: stamp, updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), {
    user_id: uid, full_name: 'Student Example', university_number: '2026001',
    university_name: 'جامعة المثال', college_name: 'كلية الحاسوب',
    major: 'علوم الحاسوب', batch: '2026',
    qr_token: 'qr_token_noncanonical_lock', lock_id: 'sl_custom_2026001',
    is_active: true, is_archived: false, created_by: uid,
    created_at: stamp, updated_at: stamp
  });
  await assertFails(batch.commit());
});

test('admin-created student records must atomically create their canonical global number lock', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'colleges/college_a'), {
      university_id: 'uni_a', name: 'كلية الحاسوب', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'specializations/spec_a'), {
      university_id: 'uni_a', college_id: 'college_a', name: 'علوم الحاسوب',
      is_active: true, is_archived: false
    });
  });
  const db = env.authenticatedContext('admin_a', {
    email: 'omerabdelmoniem511@gmail.com', email_verified: true
  }).firestore();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/sl_2026001'), {
    user_id: 'admin_student_1', university_number: '2026001',
    is_archived: false, created_at: stamp, updated_at: stamp
  });
  batch.set(doc(db, 'students/admin_student_1'), {
    user_id: '', full_name: 'Student Example', university_number: '2026001',
    major: 'علوم الحاسوب', university_id: 'uni_a', university_name: 'جامعة بحري',
    college_id: 'college_a', college_name: 'كلية الحاسوب',
    specialization_id: 'spec_a', lock_id: 'sl_2026001',
    qr_token: 'qr_token_admin_student', is_active: true, is_archived: false,
    created_by: 'admin_a', created_at: stamp, updated_at: stamp
  });
  await assertSucceeds(batch.commit());
});

test('global university-number lock prevents a second account registering the same number at another university', async () => {
  const lockId = 'sl_2026001';
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'student_locks/' + lockId), {
      user_id: 'student_a',
      university_number: '2026001',
      is_archived: false,
      created_at: new Date(),
      updated_at: new Date()
    });
  });

  const db = studentDb();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/' + lockId), {
    user_id: uid,
    university_number: '2026001',
    is_archived: false,
    created_at: stamp,
    updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), {
    user_id: uid,
    full_name: 'Student Example',
    university_number: '2026001',
    university_name: 'جامعة أخرى',
    college_name: 'كلية أخرى',
    major: 'هندسة',
    batch: '2026',
    qr_token: 'qr_token_global_duplicate',
    lock_id: lockId,
    is_active: true,
    is_archived: false,
    created_by: uid,
    created_at: stamp,
    updated_at: stamp
  });
  await assertFails(batch.commit());
});

test('student cannot assign themselves a university or specialization tenant ID during open registration', async () => {
  const db = studentDb();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'student_locks/sl_2027001'), {
    user_id: uid, university_number: '2027001',
    is_archived: false, created_at: stamp, updated_at: stamp
  });
  batch.set(doc(db, 'students/' + uid), {
    user_id: uid, full_name: 'Student Example', university_number: '2027001',
    university_name: 'جامعة المثال', college_name: 'كلية الحاسوب',
    major: 'علوم الحاسوب', batch: '2027',
    university_id: 'self_assigned_university',
    specialization_id: 'self_assigned_specialization',
    qr_token: 'qr_token_student_2027', lock_id: 'sl_2027001',
    is_active: true, is_archived: false, created_by: uid,
    created_at: stamp, updated_at: stamp
  });
  await assertFails(batch.commit());
});

test('head can read only students assigned to their own university and specialization', async () => {
  const db = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  await assertSucceeds(getDoc(doc(db, 'students/assigned_a')));
  await assertFails(getDoc(doc(db, 'students/assigned_b')));
  await assertFails(getDoc(doc(db, 'students/unassigned')));
  const scoped = query(
    collection(db, 'students'),
    where('university_id', '==', 'uni_a'),
    where('specialization_id', '==', 'spec_a'),
    where('major', '==', 'علوم الحاسوب')
  );
  const result = await assertSucceeds(getDocs(scoped));
  assert.deepEqual(result.docs.map(d => d.id).sort(), ['assigned_a', 'student_a']);
});

test('head cannot read lectures or attendance from another university with the same specialization name', async () => {
  const db = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  await assertSucceeds(getDoc(doc(db, 'lectures/lecture_a')));
  await assertFails(getDoc(doc(db, 'lectures/lecture_b')));
  await assertSucceeds(getDoc(doc(db, 'attendance/att_a')));
  await assertFails(getDoc(doc(db, 'attendance/att_b')));
  const scopedAttendance = query(
    collection(db, 'attendance'),
    where('university_id', '==', 'uni_a'),
    where('specialization_id', '==', 'spec_a'),
    where('major', '==', 'علوم الحاسوب')
  );
  const result = await assertSucceeds(getDocs(scopedAttendance));
  assert.deepEqual(result.docs.map(d => d.id), ['att_a']);
});

test('unassigned student cannot read university lectures by matching major name', async () => {
  const db = env.authenticatedContext('student_c', {
    email: 'studentc@example.test', email_verified: true
  }).firestore();
  await assertFails(getDoc(doc(db, 'lectures/lecture_a')));
});

test('student lecture queries must include university and specialization tenant constraints', async () => {
  const db = env.authenticatedContext('student_a', {
    email: 'studenta@example.test', email_verified: true
  }).firestore();
  const broadQuery = query(
    collection(db, 'lectures'),
    where('major', '==', 'علوم الحاسوب')
  );
  await assertFails(getDocs(broadQuery));

  const scopedQuery = query(
    collection(db, 'lectures'),
    where('university_id', '==', 'uni_a'),
    where('specialization_id', '==', 'spec_a'),
    where('major', '==', 'علوم الحاسوب')
  );
  const result = await assertSucceeds(getDocs(scopedQuery));
  assert.deepEqual(result.docs.map(d => d.id), ['lecture_a']);
});


// A head profile must be tied to an active specialization within the same university.
test('admin cannot approve a head profile linked to a specialization from another university', async () => {
  const db = env.authenticatedContext('admin_a', {
    email: 'omerabdelmoniem511@gmail.com', email_verified: true
  }).firestore();
  await assertFails(setDoc(doc(db, 'profiles/head_b'), {
    id: 'head_b',
    full_name: 'Head B',
    email: 'headb@example.test',
    role: 'head',
    is_primary_admin: false,
    is_active: true,
    is_archived: false,
    university_id: 'uni_b',
    university_name: 'جامعة أخرى',
    specialization_id: 'spec_a',
    major: 'علوم الحاسوب',
    created_at: serverTimestamp(),
    updated_at: serverTimestamp()
  }));
});

test('admin can create a head profile with a matching active university and specialization', async () => {
  const db = env.authenticatedContext('admin_a', {
    email: 'omerabdelmoniem511@gmail.com', email_verified: true
  }).firestore();
  await assertSucceeds(setDoc(doc(db, 'profiles/head_b'), {
    id: 'head_b',
    full_name: 'Head B',
    email: 'headb@example.test',
    role: 'head',
    is_primary_admin: false,
    is_active: true,
    is_archived: false,
    university_id: 'uni_a',
    university_name: 'جامعة بحري',
    specialization_id: 'spec_a',
    major: 'علوم الحاسوب',
    created_at: serverTimestamp(),
    updated_at: serverTimestamp()
  }));
});

test('head student list query must include university, specialization and major constraints', async () => {
  const db = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  await assertFails(getDocs(query(
    collection(db, 'students'),
    where('university_id', '==', 'uni_a'),
    where('specialization_id', '==', 'spec_a')
  )));
});


test('public specialization catalog query must exclude archived records', async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDocs(query(
    collection(db, 'specializations'),
    where('is_active', '==', true)
  )));
  const visible = await assertSucceeds(getDocs(query(
    collection(db, 'specializations'),
    where('is_active', '==', true),
    where('is_archived', '==', false)
  )));
  assert.deepEqual(visible.docs.map(d => d.id).sort(), ['spec_a', 'spec_b']);
});


test('head loses tenant access when the assigned university is inactive', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'universities/uni_a'), {
      is_active: false, is_archived: false
    });
  });
  const db = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  await assertFails(getDoc(doc(db, 'students/assigned_a')));
});

test('head can archive only students in the assigned university and specialization', async () => {
  const db = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  await assertSucceeds((await import('firebase/firestore')).updateDoc(doc(db, 'students/assigned_a'), {
    is_archived: true, is_active: false, archived_at: serverTimestamp(),
    archived_by: headUid, updated_at: serverTimestamp()
  }));
  await assertFails((await import('firebase/firestore')).updateDoc(doc(db, 'students/assigned_b'), {
    is_archived: true, is_active: false, archived_at: serverTimestamp(),
    archived_by: headUid, updated_at: serverTimestamp()
  }));
});

test('head cannot record attendance for inactive students or inactive lectures', async () => {
  const db = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  const updateDoc = (await import('firebase/firestore')).updateDoc;
  const attendance = {
    student_id: 'assigned_a', student_uid: 'student_a',
    student_name: 'Student A', university_number: '1001',
    major: 'علوم الحاسوب', university_id: 'uni_a',
    specialization_id: 'spec_a', lecture_id: 'lecture_a',
    lecture_title: 'Lecture A', lecture_date: '2026-12-18',
    source: 'qr', status: 'present', is_archived: false,
    recorded_by: headUid, attended_at: serverTimestamp()
  };
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'students/assigned_a'), { is_active: false });
  });
  await assertFails(setDoc(doc(db, 'attendance/lecture_a_assigned_a'), attendance));
  await env.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'students/assigned_a'), { is_active: true });
    await updateDoc(doc(context.firestore(), 'lectures/lecture_a'), { is_active: false });
  });
  await assertFails(setDoc(doc(db, 'attendance/lecture_a_assigned_a'), attendance));
});

test('university manager can approve only pending academic data for their own university', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const stamp = new Date();
    await setDoc(doc(db, 'students/pending_a'), {
      user_id: 'pending_a', full_name: 'Pending A', university_number: '4001',
      university_name: 'جامعة بحري', college_name: 'كلية أ',
      major: 'علوم الحاسوب', batch: '2026',
      created_by: 'pending_a', created_at: stamp, updated_at: stamp,
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'academic_submissions/pending_a'), {
      user_id: 'pending_a', student_id: 'pending_a', full_name: 'Pending A',
      university_number: '4001', university_name: 'جامعة بحري',
      college_name: 'كلية أ', major: 'علوم الحاسوب', batch: '2026',
      status: 'pending', created_at: stamp, updated_at: stamp
    });
    await setDoc(doc(db, 'students/pending_b'), {
      user_id: 'pending_b', full_name: 'Pending B', university_number: '4002',
      university_name: 'جامعة أخرى', college_name: 'كلية ب',
      major: 'علوم الحاسوب', batch: '2026',
      created_by: 'pending_b', created_at: stamp, updated_at: stamp,
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'academic_submissions/pending_b'), {
      user_id: 'pending_b', student_id: 'pending_b', full_name: 'Pending B',
      university_number: '4002', university_name: 'جامعة أخرى',
      college_name: 'كلية ب', major: 'علوم الحاسوب', batch: '2026',
      status: 'pending', created_at: stamp, updated_at: stamp
    });
  });

  const db = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.update(doc(db, 'students/pending_a'), {
    university_id: 'uni_a', university_name: 'جامعة بحري',
    college_id: 'college_a', college_name: 'كلية أ',
    specialization_id: 'spec_a', major: 'علوم الحاسوب',
    updated_at: serverTimestamp()
  });
  batch.update(doc(db, 'academic_submissions/pending_a'), {
    status: 'reviewed', reviewed_by: 'university_manager_a',
    reviewed_at: serverTimestamp(), updated_at: serverTimestamp()
  });
  await assertSucceeds(batch.commit());

  const foreignBatch = (await import('firebase/firestore')).writeBatch(db);
  foreignBatch.update(doc(db, 'students/pending_b'), {
    university_id: 'uni_b', university_name: 'جامعة أخرى',
    college_id: 'college_b', college_name: 'كلية ب',
    specialization_id: 'spec_b', major: 'علوم الحاسوب',
    updated_at: serverTimestamp()
  });
  foreignBatch.update(doc(db, 'academic_submissions/pending_b'), {
    status: 'reviewed', reviewed_by: 'university_manager_a',
    reviewed_at: serverTimestamp(), updated_at: serverTimestamp()
  });
  await assertFails(foreignBatch.commit());
});

test('head and university manager can edit only name and department inside their own scope', async () => {
  const updateDoc = (await import('firebase/firestore')).updateDoc;
  const headDb = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  await assertSucceeds(updateDoc(doc(headDb, 'students/assigned_a'), {
    full_name: 'Edited by Head', department: 'A', updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(headDb, 'students/assigned_b'), {
    full_name: 'Unauthorized Edit', department: 'B', updated_at: serverTimestamp()
  }));

  const managerDb = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  await assertSucceeds(updateDoc(doc(managerDb, 'students/assigned_a'), {
    full_name: 'Edited by University Manager', department: 'A', updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(managerDb, 'students/assigned_b'), {
    full_name: 'Unauthorized Edit', department: 'B', updated_at: serverTimestamp()
  }));
});

test('university manager can deactivate only head appointments in their own university', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const stamp = new Date();
    await setDoc(doc(db, 'profiles/head_a'), {
      id: 'head_a', full_name: 'Head A', email: 'head@example.test',
      role: 'head', gender: 'male', university_id: 'uni_a',
      university_name: 'جامعة بحري', college_id: 'college_a',
      college_name: 'كلية أ', specialization_id: 'spec_a',
      major: 'علوم الحاسوب', is_active: true, is_archived: false,
      created_at: stamp, updated_at: stamp
    }, { merge: true });
    await setDoc(doc(db, 'head_assignments/uni_a__spec_a__male'), {
      uid: 'head_a', gender: 'male', university_id: 'uni_a',
      college_id: 'college_a', specialization_id: 'spec_a',
      is_active: true, approved_by: 'university_manager_a', approved_at: stamp
    });
    await setDoc(doc(db, 'profiles/head_b'), {
      id: 'head_b', full_name: 'Head B', email: 'head-b@example.test',
      role: 'head', gender: 'male', university_id: 'uni_b',
      university_name: 'جامعة أخرى', college_id: 'college_b',
      college_name: 'كلية ب', specialization_id: 'spec_b',
      major: 'علوم الحاسوب', is_active: true, is_archived: false,
      created_at: stamp, updated_at: stamp
    });
    await setDoc(doc(db, 'head_assignments/uni_b__spec_b__male'), {
      uid: 'head_b', gender: 'male', university_id: 'uni_b',
      college_id: 'college_b', specialization_id: 'spec_b',
      is_active: true, approved_by: 'admin_a', approved_at: stamp
    });
  });

  const db = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  const updateDoc = (await import('firebase/firestore')).updateDoc;
  await assertFails(updateDoc(doc(db, 'profiles/head_a'), {
    is_active: false, updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db, 'head_assignments/uni_a__spec_a__male'), {
    is_active: false
  }));
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.update(doc(db, 'profiles/head_a'), {
    is_active: false, updated_at: serverTimestamp()
  });
  batch.update(doc(db, 'head_assignments/uni_a__spec_a__male'), {
    is_active: false
  });
  await assertSucceeds(batch.commit());

  const foreignBatch = (await import('firebase/firestore')).writeBatch(db);
  foreignBatch.update(doc(db, 'profiles/head_b'), {
    is_active: false, updated_at: serverTimestamp()
  });
  foreignBatch.update(doc(db, 'head_assignments/uni_b__spec_b__male'), {
    is_active: false
  });
  await assertFails(foreignBatch.commit());
});

test('university manager can create a missing college and specialization in Bahri', async () => {
  const db = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  await assertSucceeds(setDoc(doc(db, 'colleges/college_new_for_student'), {
    university_id: 'uni_a', university_name: 'جامعة بحري',
    name: 'كلية جديدة', is_active: true, is_archived: false,
    created_by: 'university_manager_a',
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db, 'specializations/spec_new_for_student'), {
    name: 'تخصص جديد', college_id: 'college_new_for_student',
    college_name: 'كلية جديدة', university_id: 'uni_a',
    university_name: 'جامعة بحري', is_active: true, is_archived: false,
    created_by: 'university_manager_a',
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
});

test('university manager can edit college and specialization records only inside their university', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const stamp = new Date();
    await setDoc(doc(db, 'colleges/manager_college_a'), {
      university_id: 'uni_a', university_name: 'جامعة بحري',
      name: 'كلية إدارة', code: 'M1', description: '',
      is_active: true, is_archived: false,
      created_by: 'university_manager_a', created_at: stamp, updated_at: stamp
    });
    await setDoc(doc(db, 'specializations/manager_spec_a'), {
      name: 'إدارة', code: 'M1', college_id: 'manager_college_a',
      college_name: 'كلية إدارة', university_id: 'uni_a',
      university_name: 'جامعة بحري', is_active: true, is_archived: false,
      created_by: 'university_manager_a', created_at: stamp, updated_at: stamp
    });
    await setDoc(doc(db, 'colleges/manager_college_b'), {
      university_id: 'uni_b', university_name: 'جامعة أخرى',
      name: 'كلية أخرى', code: 'B1', description: '',
      is_active: true, is_archived: false,
      created_by: 'admin_a', created_at: stamp, updated_at: stamp
    });
    await setDoc(doc(db, 'specializations/manager_spec_b'), {
      name: 'تخصص آخر', code: 'B1', college_id: 'college_b',
      college_name: 'كلية ب', university_id: 'uni_b',
      university_name: 'جامعة أخرى', is_active: true, is_archived: false,
      created_by: 'admin_a', created_at: stamp, updated_at: stamp
    });
  });

  const db = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  const updateDoc = (await import('firebase/firestore')).updateDoc;
  await assertSucceeds(updateDoc(doc(db, 'colleges/manager_college_a'), {
    name: 'كلية الإدارة الجديدة', code: 'M2', updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db, 'specializations/manager_spec_a'), {
    name: 'إدارة الأعمال', code: 'M2', updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db, 'colleges/manager_college_b'), {
    name: 'محاولة تعديل خارج الجامعة', updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db, 'specializations/manager_spec_b'), {
    name: 'محاولة تعديل خارج الجامعة', updated_at: serverTimestamp()
  }));
});


test('central admin cannot create or modify college and specialization records outside Bahri', async () => {
  const db = env.authenticatedContext('central_admin', {
    email: 'omerabdelmoniem511@gmail.com', email_verified: true
  }).firestore();
  const updateDoc = (await import('firebase/firestore')).updateDoc;

  await assertFails(updateDoc(doc(db, 'colleges/manager_college_b'), {
    name: 'محاولة تعديل إداري خارج بحري', updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db, 'specializations/manager_spec_b'), {
    name: 'محاولة تعديل إداري خارج بحري', updated_at: serverTimestamp()
  }));

  const stamp = serverTimestamp();
  await assertFails(setDoc(doc(db, 'colleges/admin_foreign_college'), {
    university_id: 'uni_b', university_name: 'جامعة أخرى',
    name: 'كلية خارج بحري', code: 'X1', description: '',
    is_active: true, is_archived: false,
    created_by: 'central_admin', created_at: stamp, updated_at: stamp
  }));
  await assertFails(setDoc(doc(db, 'specializations/admin_foreign_spec'), {
    name: 'تخصص خارج بحري', code: 'X1', college_id: 'college_b',
    college_name: 'كلية ب', university_id: 'uni_b',
    university_name: 'جامعة أخرى', is_active: true, is_archived: false,
    created_by: 'central_admin', created_at: stamp, updated_at: stamp
  }));
});

test('Bahri university name aliases remain accepted for head requests', async () => {
  const aliases = ['جامعة بحرى', 'جامعه بحري', 'جامعه بحرى', 'بحرى'];
  for (let i = 0; i < aliases.length; i++) {
    const alias = aliases[i];
    await env.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'universities/uni_a'), {
        name: alias, is_active: true, is_archived: false
      });
    });
    const uid = 'bahri_alias_' + i;
    const db = env.authenticatedContext(uid, {
      email: 'alias-' + i + '@example.test', email_verified: true
    }).firestore();
    await assertSucceeds(setDoc(doc(db, 'head_requests/' + uid), {
      user_id: uid, full_name: 'Bahri Alias Applicant',
      email: 'alias-' + i + '@example.test',
      university_id: 'uni_a', university_name: alias,
      college_id: '', college_name: 'كلية جديدة',
      specialization_id: '', major: 'تخصص جديد',
      gender: 'male', status: 'pending', is_archived: false,
      created_at: serverTimestamp(), updated_at: serverTimestamp()
    }));
  }
});

test('university manager can create and manage lecture schedules only in their university', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const stamp = new Date();
    await setDoc(doc(db, 'lectures/manager_lecture_b'), {
      title: 'Foreign Lecture', lecture_date: '2026-12-18',
      specialization_id: 'spec_b', major: 'علوم الحاسوب',
      department: 'الكل', university_id: 'uni_b',
      university_name: 'جامعة أخرى', is_active: true, is_archived: false,
      created_by: 'admin_a', created_at: stamp, updated_at: stamp
    });
  });

  const db = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  const lecture = {
    title: 'Manager Lecture', lecture_date: '2026-12-18',
    specialization_id: 'spec_a', major: 'علوم الحاسوب',
    department: 'الكل', university_id: 'uni_a',
    university_name: 'جامعة بحري', is_active: true, is_archived: false,
    created_by: 'university_manager_a',
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(db, 'lectures/manager_lecture_a'), lecture));
  const updateDoc = (await import('firebase/firestore')).updateDoc;
  await assertSucceeds(updateDoc(doc(db, 'lectures/manager_lecture_a'), {
    title: 'Updated Manager Lecture', lecture_date: '2026-12-19',
    updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(db, 'lectures/manager_lecture_b'), {
    title: 'Unauthorized Lecture Update', updated_at: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, 'lectures/manager_lecture_foreign'), {
    ...lecture, university_id: 'uni_b', university_name: 'جامعة أخرى',
    specialization_id: 'spec_b', created_by: 'university_manager_a',
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
});

test('central admin can verify student gender through a scoped Firestore batch', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const stamp = new Date();
    await setDoc(doc(db, 'students/gender_student'), {
      user_id: 'gender_student', full_name: 'Gender Student',
      university_number: '7001', university_name: 'جامعة بحري',
      college_name: 'كلية أ', major: 'علوم الحاسوب', batch: '2026',
      university_id: 'uni_a', college_id: 'college_a',
      specialization_id: 'spec_a', qr_token: 'gender_student_qr',
      is_active: true, is_archived: false, created_by: 'gender_student',
      created_at: stamp, updated_at: stamp
    });
    await setDoc(doc(db, 'academic_submissions/gender_student'), {
      user_id: 'gender_student', student_id: 'gender_student',
      full_name: 'Gender Student', university_number: '7001',
      university_name: 'جامعة بحري', college_name: 'كلية أ',
      major: 'علوم الحاسوب', batch: '2026', status: 'reviewed',
      reviewed_by: 'university_manager_a', reviewed_at: stamp,
      created_at: stamp, updated_at: stamp
    });
  });

  const db = env.authenticatedContext('central_admin', {
    email: 'omerabdelmoniem511@gmail.com', email_verified: true
  }).firestore();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.update(doc(db, 'students/gender_student'), {
    gender: 'male', gender_verified: true,
    gender_verified_by: 'central_admin',
    gender_verified_at: serverTimestamp(), updated_at: serverTimestamp()
  });
  batch.update(doc(db, 'academic_submissions/gender_student'), {
    gender: 'male', gender_verified: true,
    gender_verified_by: 'central_admin',
    gender_verified_at: serverTimestamp(), updated_at: serverTimestamp()
  });
  await assertSucceeds(batch.commit());
});

test('university manager accounts outside Bahri University are denied tenant access', async () => {
  const db = env.authenticatedContext('university_manager_b', {
    email: 'manager-b@example.test', email_verified: true
  }).firestore();
  await assertFails(getDoc(doc(db, 'universities/uni_b')));
  await assertFails(getDoc(doc(db, 'students/assigned_b')));
});

test('university manager can archive students in their university but not another university', async () => {
  const db = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  await assertSucceeds((await import('firebase/firestore')).updateDoc(doc(db, 'students/assigned_a'), {
    is_archived: true, is_active: false, archived_at: serverTimestamp(),
    archived_by: 'university_manager_a', updated_at: serverTimestamp()
  }));
  await assertFails((await import('firebase/firestore')).updateDoc(doc(db, 'students/assigned_b'), {
    is_archived: true, is_active: false, archived_at: serverTimestamp(),
    archived_by: 'university_manager_a', updated_at: serverTimestamp()
  }));
});

test('head request requires an active college and a specialization belonging to that college', async () => {
  const db = env.authenticatedContext('head_applicant', {
    email: 'applicant@example.test', email_verified: true
  }).firestore();
  const valid = {
    user_id: 'head_applicant', full_name: 'Applicant Example', email: 'applicant@example.test',
    university_id: 'uni_a', university_name: 'جامعة بحري',
    college_id: 'college_a', college_name: 'كلية أ',
    specialization_id: 'spec_a', major: 'علوم الحاسوب', gender: 'male',
    status: 'pending', is_archived: false,
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  };
  await assertSucceeds(setDoc(doc(db, 'head_requests/head_applicant'), valid));
  const { gender: omittedGender, ...withoutGender } = valid;
  await assertFails(setDoc(doc(db, 'head_requests/head_applicant_missing_gender'), {
    ...withoutGender, user_id: 'head_applicant_missing_gender'
  }));
  // Unapproved college and specialization names must be accepted as pending requests.
  // Empty catalog IDs are intentional: the university manager will review the typed names.
  const unapprovedAcademicDb = env.authenticatedContext('head_applicant_unapproved', {
    email: 'applicant-unapproved@example.test', email_verified: true
  }).firestore();
  await assertSucceeds(setDoc(doc(unapprovedAcademicDb, 'head_requests/head_applicant_unapproved'), {
    ...valid,
    user_id: 'head_applicant_unapproved',
    email: 'applicant-unapproved@example.test',
    college_id: '',
    college_name: 'كلية جديدة غير معتمدة',
    specialization_id: '',
    major: 'تخصص جديد غير معتمد'
  }));

  // The exception applies only to unapproved academic catalog entries at Bahri University.
  const otherUniversityDb = env.authenticatedContext('head_applicant_other_uni', {
    email: 'applicant-other@example.test', email_verified: true
  }).firestore();
  await assertFails(setDoc(doc(otherUniversityDb, 'head_requests/head_applicant_other_uni'), {
    ...valid,
    user_id: 'head_applicant_other_uni',
    email: 'applicant-other@example.test',
    university_id: 'uni_b',
    university_name: 'جامعة أخرى'
  }));
});


test('head request accepts the canonical short Bahri university name used by the active university record', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'universities/uni_a'), {
      name: 'بحري', is_active: true, is_archived: false
    });
  });
  const db = env.authenticatedContext('head_applicant_bahri_short_name', {
    email: 'applicant-bahri@example.test', email_verified: true
  }).firestore();
  await assertSucceeds(setDoc(doc(db, 'head_requests/head_applicant_bahri_short_name'), {
    user_id: 'head_applicant_bahri_short_name',
    full_name: 'Applicant Bahri',
    email: 'applicant-bahri@example.test',
    university_id: 'uni_a',
    university_name: 'بحري',
    college_id: '',
    college_name: 'كلية جديدة',
    specialization_id: '',
    major: 'تخصص جديد',
    gender: 'male',
    status: 'pending',
    is_archived: false,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp()
  }));
});

test('university manager cannot directly advance a head request to university_approved', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'head_requests/head_applicant'), {
      user_id: 'head_applicant', full_name: 'Applicant Example',
      email: 'applicant@example.test', university_id: 'uni_a',
      university_name: 'جامعة بحري', college_id: 'college_a',
      college_name: 'كلية أ', specialization_id: 'spec_a',
      major: 'علوم الحاسوب', gender: 'male', status: 'pending',
      is_archived: false, created_at: new Date(), updated_at: new Date()
    });
  });
  const managerDb = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  await assertFails((await import('firebase/firestore')).updateDoc(
    doc(managerDb, 'head_requests/head_applicant'), {
      status: 'university_approved',
      university_reviewed_by: 'university_manager_a',
      university_reviewed_at: serverTimestamp(),
      updated_at: serverTimestamp()
    }
  ));
});

test('university manager cannot directly create or activate a head profile', async () => {
  const managerDb = env.authenticatedContext('university_manager_a', {
    email: 'manager@example.test', email_verified: true
  }).firestore();
  await assertFails(setDoc(doc(managerDb, 'profiles/new_head'), {
    id: 'new_head', full_name: 'New Head', email: 'newhead@example.test',
    role: 'head', roles: ['head', 'student'], gender: 'male',
    is_primary_admin: false, is_active: true, is_archived: false,
    university_id: 'uni_a', university_name: 'جامعة بحري',
    college_id: 'college_a', college_name: 'كلية أ',
    specialization_id: 'spec_a', major: 'علوم الحاسوب',
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
});

test('clients cannot directly create counterpart head attendance records', async () => {
  const headDb = env.authenticatedContext(headUid, {
    email: 'head@example.test', email_verified: true
  }).firestore();
  await assertFails(setDoc(doc(headDb, 'head_attendance/lecture_a_counterpart'), {
    lecture_id: 'lecture_a', target_uid: 'head_b',
    recorded_by: headUid, university_id: 'uni_a',
    specialization_id: 'spec_a', major: 'علوم الحاسوب',
    status: 'present', recorded_at: serverTimestamp()
  }));
});


// University-manager head approval must atomically promote the student profile,
// create the assignment slot, and approve the request under the deployed rules.

test('university manager can approve a head request when the applicant profile does not exist yet', async () => {
  const managerUid = 'university_manager_a';
  const candidateUid = 'head_candidate_without_profile';
  const createdAt = new Date('2026-02-01T00:00:00.000Z');

  // Deliberately seed only the pending request. The candidate profile is absent,
  // matching the real-world case after a student's profile document was removed.
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'head_requests/' + candidateUid), {
      user_id: candidateUid,
      full_name: 'مرشح بدون ملف مسبق',
      email: 'candidate-new@example.test',
      university_id: 'uni_a',
      university_name: 'جامعة بحري',
      college_id: 'college_a',
      college_name: 'كلية أ',
      specialization_id: 'spec_a',
      major: 'علوم الحاسوب',
      gender: 'female',
      status: 'pending',
      is_archived: false,
      created_at: createdAt,
      updated_at: createdAt
    });
  });

  const db = env.authenticatedContext(managerUid, {
    email: 'manager@example.test',
    email_verified: true
  }).firestore();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);

  // This is a create, not an update: no profiles/{candidateUid} document exists.
  batch.set(doc(db, 'profiles/' + candidateUid), {
    id: candidateUid,
    full_name: 'مرشح بدون ملف مسبق',
    email: 'candidate-new@example.test',
    role: 'head',
    roles: ['head', 'student'],
    university_id: 'uni_a',
    university_name: 'جامعة بحري',
    college_id: 'college_a',
    college_name: 'كلية أ',
    specialization_id: 'spec_a',
    major: 'علوم الحاسوب',
    gender: 'female',
    is_active: true,
    is_archived: false,
    is_primary_admin: false,
    created_at: stamp,
    updated_at: stamp
  });
  batch.set(doc(db, 'head_assignments/uni_a__spec_a__female'), {
    uid: candidateUid,
    gender: 'female',
    university_id: 'uni_a',
    college_id: 'college_a',
    specialization_id: 'spec_a',
    is_active: true,
    approved_by: managerUid,
    approved_at: stamp
  });
  batch.update(doc(db, 'head_requests/' + candidateUid), {
    status: 'approved',
    university_reviewed_by: managerUid,
    university_reviewed_at: stamp,
    university_review_note: '',
    approved_by: managerUid,
    approved_at: stamp,
    updated_at: stamp
  });

  await assertSucceeds(batch.commit());
  const promoted = await getDoc(doc(db, 'profiles/' + candidateUid));
  assert.equal(promoted.data().role, 'head');
  assert.deepEqual(promoted.data().roles, ['head', 'student']);
  const request = await getDoc(doc(db, 'head_requests/' + candidateUid));
  assert.equal(request.data().status, 'approved');
  const assignment = await getDoc(doc(db, 'head_assignments/uni_a__spec_a__female'));
  assert.equal(assignment.data().uid, candidateUid);
});

test('university manager can atomically approve a head request and preserve legacy profile fields', async () => {
  const managerUid = 'university_manager_a';
  const candidateUid = 'head_candidate_a';
  const createdAt = new Date('2026-01-01T00:00:00.000Z');
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'profiles/' + candidateUid), {
      id: candidateUid,
      full_name: 'مرشح رئيس التخصص',
      email: 'candidate@example.test',
      role: 'student',
      roles: ['student'],
      university_id: 'uni_a',
      university_name: 'جامعة بحري',
      college_id: 'college_a',
      college_name: 'كلية أ',
      specialization_id: 'spec_a',
      major: 'علوم الحاسوب',
      gender: 'male',
      is_active: true,
      is_archived: false,
      is_primary_admin: false,
      created_at: createdAt,
      updated_at: createdAt,
      legacy_student_metadata: { source: 'older-registration-flow' }
    });
    await setDoc(doc(db, 'head_requests/' + candidateUid), {
      user_id: candidateUid,
      full_name: 'مرشح رئيس التخصص',
      email: 'candidate@example.test',
      university_id: 'uni_a',
      university_name: 'جامعة بحري',
      college_id: 'college_a',
      college_name: 'كلية أ',
      specialization_id: 'spec_a',
      major: 'علوم الحاسوب',
      gender: 'male',
      status: 'pending',
      is_archived: false,
      created_at: createdAt,
      updated_at: createdAt
    });
  });

  const db = env.authenticatedContext(managerUid, {
    email: 'manager@example.test',
    email_verified: true
  }).firestore();
  const stamp = serverTimestamp();
  const batch = (await import('firebase/firestore')).writeBatch(db);
  batch.set(doc(db, 'profiles/' + candidateUid), {
    id: candidateUid,
    full_name: 'مرشح رئيس التخصص',
    email: 'candidate@example.test',
    role: 'head',
    roles: ['head', 'student'],
    university_id: 'uni_a',
    university_name: 'جامعة بحري',
    college_id: 'college_a',
    college_name: 'كلية أ',
    specialization_id: 'spec_a',
    major: 'علوم الحاسوب',
    gender: 'male',
    is_active: true,
    is_archived: false,
    is_primary_admin: false,
    created_at: createdAt,
    updated_at: stamp,
    legacy_student_metadata: { source: 'older-registration-flow' }
  });
  batch.set(doc(db, 'head_assignments/uni_a__spec_a__male'), {
    uid: candidateUid,
    gender: 'male',
    university_id: 'uni_a',
    college_id: 'college_a',
    specialization_id: 'spec_a',
    is_active: true,
    approved_by: managerUid,
    approved_at: stamp
  });
  batch.update(doc(db, 'head_requests/' + candidateUid), {
    status: 'approved',
    university_reviewed_by: managerUid,
    university_reviewed_at: stamp,
    university_review_note: '',
    approved_by: managerUid,
    approved_at: stamp,
    updated_at: stamp
  });

  await assertSucceeds(batch.commit());
  const promoted = await getDoc(doc(db, 'profiles/' + candidateUid));
  assert.equal(promoted.data().role, 'head');
  assert.deepEqual(promoted.data().roles, ['head', 'student']);
  assert.deepEqual(promoted.data().legacy_student_metadata, { source: 'older-registration-flow' });
  const request = await getDoc(doc(db, 'head_requests/' + candidateUid));
  assert.equal(request.data().status, 'approved');
  const assignment = await getDoc(doc(db, 'head_assignments/uni_a__spec_a__male'));
  assert.equal(assignment.data().uid, candidateUid);
});

test('Bahri university manager can list academic submissions with supported Bahri name variants only', async () => {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'academic_submissions/legacy_variant'), {
      user_id: 'legacy_variant', student_id: 'legacy_variant', full_name: 'Legacy Student',
      university_number: '2026008', university_name: 'جامعه بحرى', major: 'إدارة أعمال',
      college_name: 'كلية العلوم الإدارية', batch: '2024', status: 'pending',
      created_at: new Date(), updated_at: new Date()
    });
  });
  const managerDb = env.authenticatedContext('university_manager_a', {
    email: 'manager@bahri.example', email_verified: true
  }).firestore();
  const result = await getDocs(query(collection(managerDb, 'academic_submissions'), where('university_name', '==', 'جامعه بحرى')));
  assert.equal(result.size, 1);
  const otherManagerDb = env.authenticatedContext('university_manager_b', {
    email: 'manager2@other.example', email_verified: true
  }).firestore();
  await assertFails(getDocs(query(collection(otherManagerDb, 'academic_submissions'), where('university_name', '==', 'جامعه بحرى'))));
});
