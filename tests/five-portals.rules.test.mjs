// Emulator coverage for five-portal tenant isolation and manager approval.
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, setDoc, getDoc, getDocs, query, collection, where, serverTimestamp, writeBatch, updateDoc
} from 'firebase/firestore';

const projectId = 'demo-hodoori';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') }
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const now = new Date();
    await setDoc(doc(db, 'universities/uni_bahri'), {
      name: 'جامعة بحري', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'colleges/college_a'), {
      university_id: 'uni_bahri', name: 'كلية أ', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'colleges/college_b'), {
      university_id: 'uni_bahri', name: 'كلية ب', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'specializations/spec_a'), {
      university_id: 'uni_bahri', college_id: 'college_a', name: 'محاسبة', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'specializations/spec_b'), {
      university_id: 'uni_bahri', college_id: 'college_b', name: 'إدارة أعمال', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'departments/dept_b'), {
      university_id: 'uni_bahri', specialization_id: 'spec_b',
      name: 'قسم كلية ب', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'profiles/uni_manager'), {
      id: 'uni_manager', full_name: 'مدير الجامعة', email: 'uni@example.com',
      role: 'university_admin', university_id: 'uni_bahri', university_name: 'جامعة بحري',
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'profiles/college_manager_a'), {
      id: 'college_manager_a', full_name: 'مدير كلية أ', email: 'college-a@example.com',
      role: 'college_admin', university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_a', college_name: 'كلية أ', is_active: true, is_archived: false,
      created_at: now, updated_at: now
    });
    await setDoc(doc(db, 'profiles/student_a'), {
      id: 'student_a', full_name: 'طالب أ', email: 'student-a@example.com',
      role: 'student', university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_a', college_name: 'كلية أ', major: 'محاسبة',
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'college_manager_assignments/college_a'), {
      uid: 'college_manager_a', university_id: 'uni_bahri', college_id: 'college_a',
      is_active: true, approved_by: 'uni_manager'
    });
    await setDoc(doc(db, 'college_manager_requests/college_manager_a'), {
      user_id: 'college_manager_a', full_name: 'مدير كلية أ',
      email: 'college-a@example.com', phone: '0912345678',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      requested_college_name: 'كلية أ', college_id: 'college_a',
      college_name: 'كلية أ', status: 'approved', is_archived: false,
      created_at: now, updated_at: now
    });
    await setDoc(doc(db, 'head_requests/head_applicant_a'), {
      user_id: 'head_applicant_a', full_name: 'مرشح كلية أ', email: 'head-a@example.com',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_a', college_name: 'كلية أ',
      specialization_id: 'spec_a', major: 'محاسبة', gender: 'male',
      status: 'pending', is_archived: false, created_at: now, updated_at: now
    });
    await setDoc(doc(db, 'head_requests/head_applicant_b'), {
      user_id: 'head_applicant_b', full_name: 'مرشح كلية ب', email: 'head-b@example.com',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_b', college_name: 'كلية ب',
      specialization_id: 'spec_b', major: 'إدارة أعمال', gender: 'female',
      status: 'pending', is_archived: false, created_at: now, updated_at: now
    });
    await setDoc(doc(db, 'audit_logs/academic_log'), {
      target_collection: 'students', action: 'archive_student'
    });
    await setDoc(doc(db, 'audit_logs/platform_log'), {
      target_collection: 'profiles', action: 'update_staff_profile'
    });
    await setDoc(doc(db, 'head_attendance/head_record_a'), {
      university_id: 'uni_bahri', college_id: 'college_a',
      specialization_id: 'spec_a', target_uid: 'head_a', status: 'present'
    });
    await setDoc(doc(db, 'student_locks/sl_1001'), {
      user_id: 'student_a', university_number: '1001',
      is_archived: false, created_at: now, updated_at: now
    });
    await setDoc(doc(db, 'academic_submissions/student_a'), {
      user_id: 'student_a', student_id: 'student_a', full_name: 'طالب أ',
      university_number: '1001', university_name: 'جامعة بحري',
      major: 'محاسبة', status: 'pending', created_at: now, updated_at: now
    });
    await setDoc(doc(db, 'result_review_cases/case_a'), {
      university_id: 'uni_bahri', status: 'pending'
    });

    await setDoc(doc(db, 'lectures/lecture_conflicting_college'), {
      title: 'محاضرة ببيانات كلية متعارضة', lecture_date: '2026-12-01',
      major: 'محاسبة', specialization_id: 'spec_a',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_b', college_name: 'كلية أ',
      created_by: 'seed_admin', created_at: now,
      is_active: true, is_archived: false
    });

    await setDoc(doc(db, 'lectures/legacy_name_conflict'), {
      title: 'سجل قديم باسم كلية متعارض مع التخصص', lecture_date: '2026-12-01',
      major: 'إدارة أعمال', specialization_id: 'spec_b',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_name: 'كلية أ', created_by: 'seed_admin', created_at: now,
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'lectures/legacy_spec_conflict'), {
      title: 'سجل قديم بتخصص يتعارض مع اسم الكلية', lecture_date: '2026-12-01',
      major: 'محاسبة', specialization_id: 'spec_a',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_name: 'كلية ب', created_by: 'seed_admin', created_at: now,
      is_active: true, is_archived: false
    });

    await setDoc(doc(db, 'lectures/explicit_id_spec_conflict'), {
      title: 'سجل بمعرف كلية صحيح وتخصص تابع لكلية أخرى', lecture_date: '2026-12-01',
      major: 'إدارة أعمال', specialization_id: 'spec_b',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_a', college_name: 'كلية أ',
      created_by: 'seed_admin', created_at: now,
      is_active: true, is_archived: false
    });

    for (const [id, collegeId, collegeName, specId, major] of [
      ['student_a', 'college_a', 'كلية أ', 'spec_a', 'محاسبة'],
      ['student_b', 'college_b', 'كلية ب', 'spec_b', 'إدارة أعمال']
    ]) {
      await setDoc(doc(db, 'students', id), {
        user_id: id, full_name: id, university_number: id === 'student_a' ? '1001' : '2001',
        major, batch: '2023', university_id: 'uni_bahri', university_name: 'جامعة بحري',
        college_id: collegeId, college_name: collegeName, specialization_id: specId,
        qr_token: 'qr_token_' + id, created_by: 'seed_admin',
        created_at: now, updated_at: now, is_active: true, is_archived: false
      });
      await setDoc(doc(db, 'student_results', id), {
        student_uid: id, student_name: id, university_number: id === 'student_a' ? '1001' : '2001',
        university_id: 'uni_bahri', university_name: 'جامعة بحري',
        college_id: collegeId, college_name: collegeName, specialization: major,
        batch: '2023', academic_year: '2026', subjects: [], final_result: { subjects: [] }
      });
      await setDoc(doc(db, 'lectures', 'lecture_' + id), {
        title: 'محاضرة ' + id, lecture_date: '2026-12-01', major,
        specialization_id: specId, university_id: 'uni_bahri', university_name: 'جامعة بحري',
        college_id: collegeId, created_by: 'seed_admin', created_at: now,
        is_active: true, is_archived: false
      });
      await setDoc(doc(db, 'attendance', 'lecture_' + id + '_' + id), {
        student_id: id, student_uid: id, student_name: id,
        university_number: id === 'student_a' ? '1001' : '2001', major,
        university_id: 'uni_bahri', university_name: 'جامعة بحري',
        specialization_id: specId, college_id: collegeId,
        lecture_id: 'lecture_' + id, lecture_title: 'محاضرة ' + id,
        lecture_date: '2026-12-01', recorded_by: 'head_a',
        attended_at: now, status: 'present', is_archived: false
      });
    }
    await setDoc(doc(db, 'students/student_legacy_college_name'), {
      user_id: 'student_legacy_college_name', full_name: 'طالب تسجيل ذاتي',
      university_number: '3002', major: 'محاسبة', batch: '2023',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_name: 'كلية أ', created_by: 'student_legacy_college_name',
      created_at: now, updated_at: now, is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/new_result_a'), {
      user_id: 'new_result_a', full_name: 'طالب أ', university_number: '3001',
      major: 'محاسبة', batch: '2023', university_id: 'uni_bahri',
      university_name: 'جامعة بحري', college_id: 'college_a', college_name: 'كلية أ',
      specialization_id: 'spec_a', qr_token: 'qr_new_result_a',
      created_by: 'seed_admin', created_at: now, updated_at: now,
      is_active: true, is_archived: false
    });
  });
});

test('student without a staff profile can still read their own records and exams', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'students/student_without_profile'), {
      user_id: 'student_without_profile', full_name: 'طالب بلا ملف موظف',
      university_number: '9001', major: 'محاسبة', batch: '2023',
      university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_a', college_name: 'كلية أ',
      specialization_id: 'spec_a', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'exams/exam_for_student_without_profile'), {
      title: 'امتحان تجريبي', exam_date: '2026-12-20T09:00:00.000Z',
      audience: 'college', university_id: 'uni_bahri',
      university_name: 'جامعة بحري', college_id: 'college_a',
      college_name: 'كلية أ', is_active: true, is_archived: false
    });
  });
  const db = env.authenticatedContext('student_without_profile', {
    email: 'student-no-profile@example.com', email_verified: true
  }).firestore();
  await assertSucceeds(getDoc(doc(db, 'students/student_without_profile')));
  await assertSucceeds(getDoc(doc(db, 'exams/exam_for_student_without_profile')));
});

test('college manager can read own college records but not another college', async () => {
  const db = env.authenticatedContext('college_manager_a', {
    email: 'college-a@example.com', email_verified: true
  }).firestore();

  await assertSucceeds(getDoc(doc(db, 'college_manager_assignments/college_a')));
  await assertSucceeds(getDoc(doc(db, 'head_requests/head_applicant_a')));
  await assertFails(getDoc(doc(db, 'head_requests/head_applicant_b')));
  const ownRequests = await assertSucceeds(getDocs(query(
    collection(db, 'head_requests'),
    where('university_id', '==', 'uni_bahri'),
    where('college_id', '==', 'college_a')
  )));
  assert.equal(ownRequests.size, 1);
  await assertFails(updateDoc(doc(db, 'head_requests/head_applicant_a'), {
    status: 'approved', college_approved_by: 'college_manager_a',
    college_approved_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(db, 'students/student_a')));
  const nameMatchedStudents = await assertSucceeds(getDocs(query(
    collection(db, 'students'),
    where('university_id', '==', 'uni_bahri'),
    where('college_name', '==', 'كلية أ')
  )));
  assert.ok(nameMatchedStudents.docs.some(d => d.id === 'student_legacy_college_name'));
  await assertSucceeds(updateDoc(doc(db, 'students/student_legacy_college_name'), {
    full_name: 'طالب تم تصحيح اسمه', updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db, 'students/student_legacy_college_name'), {
    is_archived: true, is_active: false,
    archived_at: serverTimestamp(), archived_by: 'college_manager_a',
    updated_at: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(db, 'student_results/student_a')));
  await assertSucceeds(getDoc(doc(db, 'lectures/lecture_student_a')));
  await assertSucceeds(getDoc(doc(db, 'attendance/lecture_student_a_student_a')));
  await assertSucceeds(setDoc(doc(db, 'audit_logs/college_manager_log'), {
    action: 'update_student', target_collection: 'students', target_id: 'student_a',
    university_id: 'uni_bahri', actor_uid: 'college_manager_a',
    actor_name: 'مدير كلية أ', actor_email: 'college-a@example.com',
    actor_role: 'college_admin', created_at: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db, 'audit_logs/college_manager_cross_tenant_log'), {
    action: 'update_student', target_collection: 'students', target_id: 'student_b',
    university_id: 'another_university', actor_uid: 'college_manager_a',
    actor_name: 'مدير كلية أ', actor_email: 'college-a@example.com',
    actor_role: 'college_admin', created_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db, 'lectures/lecture_student_a'), {
    title: 'محاضرة معدلة داخل الكلية', updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db, 'attendance/lecture_student_a_student_a'), {
    status: 'absent', updated_at: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db, 'student_results/new_result_a'), {
    student_uid: 'new_result_a', student_name: 'طالب أ', university_number: '3001',
    university_id: 'uni_bahri', college_id: 'college_a', college_name: 'كلية أ',
    specialization: 'محاسبة', batch: '2023', academic_year: '2026', subjects: []
  }));
  await assertFails(setDoc(doc(db, 'student_results/new_result_a'), {
    student_uid: 'new_result_a', student_name: 'طالب أ', university_number: '9999',
    university_id: 'uni_bahri', college_id: 'college_a', college_name: 'كلية أ',
    specialization: 'محاسبة', batch: '2023', academic_year: '2026', subjects: []
  }));
  await assertFails(updateDoc(doc(db, 'student_results/student_b'), {
    updated_at: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db, 'result_review_cases/college_case_a'), {
    university_id: 'uni_bahri', university_name: 'جامعة بحري', college_id: 'college_a', college_name: 'كلية أ',
    batch: '2023', academic_year: '2026', result_type: 'final',
    student_number: '3001', source_name: 'طالب أ', source_specialization: 'محاسبة',
    subjects: [], status: 'pending', created_by: 'college_manager_a',
    updated_by: 'college_manager_a', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(db, 'result_review_cases/college_case_a')));
  await assertFails(setDoc(doc(db, 'result_review_cases/college_case_b'), {
    university_id: 'uni_bahri', college_id: 'college_b', college_name: 'كلية ب',
    batch: '2023', academic_year: '2026', result_type: 'final',
    student_number: '2001', source_name: 'طالب ب', source_specialization: 'إدارة أعمال',
    subjects: [], status: 'pending', created_by: 'college_manager_a',
    updated_by: 'college_manager_a', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db, 'students/student_a'), {
    full_name: 'اسم الطالب بعد التصحيح', updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db, 'students/student_a'), {
    is_archived: true, is_active: false, archived_at: serverTimestamp(),
    archived_by: 'college_manager_a', updated_at: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(db, 'students/student_a')));
  await assertSucceeds(updateDoc(doc(db, 'students/student_a'), {
    is_archived: false, is_active: true, archived_at: null,
    archived_by: '', updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(db, 'lectures/lecture_student_a'), {
    is_archived: true, is_active: false, archived_at: serverTimestamp(),
    archived_by: 'college_manager_a', updated_at: serverTimestamp()
  }));
  await assertSucceeds(getDoc(doc(db, 'lectures/lecture_student_a')));
  await assertSucceeds(updateDoc(doc(db, 'lectures/lecture_student_a'), {
    is_archived: false, is_active: true, archived_at: null,
    archived_by: '', updated_at: serverTimestamp()
  }));

  await assertFails(getDoc(doc(db, 'students/student_b')));
  await assertFails(getDoc(doc(db, 'colleges/college_b')));
  await assertFails(getDoc(doc(db, 'specializations/spec_b')));
  await assertFails(getDoc(doc(db, 'departments/dept_b')));
  await assertFails(getDoc(doc(db, 'student_results/student_b')));
  await assertFails(getDoc(doc(db, 'lectures/lecture_student_b')));
  await assertFails(getDoc(doc(db, 'attendance/lecture_student_b_student_b')));
  // A conflicting explicit college_id must override legacy name/specialization hints.
  await assertFails(getDoc(doc(db, 'lectures/lecture_conflicting_college')));
  // Legacy records without college_id are visible only when every available tenant hint agrees.
  await assertFails(getDoc(doc(db, 'lectures/legacy_name_conflict')));
  await assertFails(getDoc(doc(db, 'lectures/legacy_spec_conflict')));
  await assertFails(getDoc(doc(db, 'lectures/explicit_id_spec_conflict')));
});

test('platform administrator cannot read student, result, lecture or attendance records', async () => {
  const db = env.authenticatedContext('platform_admin', {
    email: 'omerabdelmoniem511@gmail.com', email_verified: true
  }).firestore();

  await assertFails(getDoc(doc(db, 'students/student_a')));
  await assertFails(getDoc(doc(db, 'profiles/student_a')));
  await assertFails(getDoc(doc(db, 'college_manager_requests/college_manager_a')));
  await assertFails(getDoc(doc(db, 'college_manager_assignments/college_a')));
  await assertFails(getDocs(collection(db, 'college_manager_assignments')));
  await assertSucceeds(getDoc(doc(db, 'profiles/college_manager_a')));
  await assertSucceeds(updateDoc(doc(db, 'profiles/college_manager_a'), {
    roles: ['college_admin'], updated_at: serverTimestamp()
  }));
  await assertFails(getDocs(collection(db, 'profiles')));
  const staffProfiles = await assertSucceeds(getDocs(query(
    collection(db, 'profiles'), where('role', 'in', ['admin', 'university_admin', 'college_admin', 'head'])
  )));
  assert.equal(staffProfiles.size, 2);
  await assertFails(getDoc(doc(db, 'student_results/student_a')));
  await assertFails(getDoc(doc(db, 'lectures/lecture_student_a')));
  await assertFails(getDoc(doc(db, 'attendance/lecture_student_a_student_a')));
  await assertFails(getDoc(doc(db, 'head_attendance/head_record_a')));
  await assertFails(getDoc(doc(db, 'audit_logs/academic_log')));
  await assertSucceeds(getDoc(doc(db, 'audit_logs/platform_log')));
  await assertFails(getDoc(doc(db, 'student_locks/sl_1001')));
  await assertFails(getDoc(doc(db, 'academic_submissions/student_a')));
  await assertFails(getDoc(doc(db, 'result_review_cases/case_a')));
  await assertFails(updateDoc(doc(db, 'student_locks/sl_1001'), {
    is_archived: true, updated_at: serverTimestamp()
  }));
});

test('university manager can atomically approve a college manager and assign one college', async () => {
  const applicantDb = env.authenticatedContext('college_applicant', {
    email: 'new.manager@example.com', email_verified: true
  }).firestore();
  await assertSucceeds(setDoc(doc(applicantDb, 'college_manager_requests/college_applicant'), {
    user_id: 'college_applicant', full_name: 'مدير جديد', email: 'new.manager@example.com',
    phone: '12345678', university_id: 'uni_bahri', university_name: 'جامعة بحري',
    requested_college_name: 'كلية ب', status: 'pending', is_archived: false,
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));

  const managerDb = env.authenticatedContext('uni_manager', {
    email: 'uni@example.com', email_verified: true
  }).firestore();
  const batch = writeBatch(managerDb);
  batch.update(doc(managerDb, 'college_manager_requests/college_applicant'), {
    status: 'approved', college_id: 'college_b', college_name: 'كلية ب',
    reviewed_by: 'uni_manager', updated_at: serverTimestamp()
  });
  batch.set(doc(managerDb, 'college_manager_assignments/college_b'), {
    uid: 'college_applicant', university_id: 'uni_bahri', college_id: 'college_b',
    is_active: true, approved_by: 'uni_manager', approved_at: serverTimestamp()
  });
  batch.set(doc(managerDb, 'profiles/college_applicant'), {
    id: 'college_applicant', full_name: 'مدير جديد', email: 'new.manager@example.com',
    role: 'college_admin', roles: ['college_admin'],
    university_id: 'uni_bahri', university_name: 'جامعة بحري',
    college_id: 'college_b', college_name: 'كلية ب', is_active: true, is_archived: false,
    created_at: serverTimestamp(), updated_at: serverTimestamp()
  });
  await assertSucceeds(batch.commit());

  const assignedDb = env.authenticatedContext('college_applicant', {
    email: 'new.manager@example.com', email_verified: true
  }).firestore();
  await assertSucceeds(getDoc(doc(assignedDb, 'students/student_b')));
  await assertFails(getDoc(doc(assignedDb, 'students/student_a')));
});

test('college manager cannot edit a student outside the assigned college', async () => {
  const db = env.authenticatedContext('college_manager_a', {
    email: 'college-a@example.com', email_verified: true
  }).firestore();
  await assertFails(updateDoc(doc(db, 'students/student_b'), {
    full_name: 'تغيير غير مسموح', updated_at: serverTimestamp()
  }));
});


test('university manager can list only students assigned to Bahri university', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'universities/other_uni'), {
      name: 'جامعة أخرى', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/other_uni_student'), {
      user_id: 'other_uni_student', full_name: 'طالب جامعة أخرى',
      university_number: '88001', major: 'تخصص آخر',
      university_id: 'other_uni', university_name: 'جامعة أخرى',
      qr_token: 'qr_other_uni_student', created_by: 'seed_admin',
      created_at: new Date(), updated_at: new Date(), is_active: true, is_archived: false
    });
  });
  const db = env.authenticatedContext('uni_manager', {
    email: 'uni@example.com', email_verified: true
  }).firestore();
  const ownStudents = await assertSucceeds(getDocs(query(
    collection(db, 'students'),
    where('university_id', '==', 'uni_bahri')
  )));
  assert.ok(ownStudents.size >= 4);
  assert.ok(ownStudents.docs.every(student => student.data().university_id === 'uni_bahri'));
  await assertFails(getDoc(doc(db, 'students/other_uni_student')));
  await assertFails(getDocs(query(
    collection(db, 'students'),
    where('university_id', '==', 'other_uni')
  )));
});



test('students cannot edit exam notices while platform admin can', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const now = new Date();
    await setDoc(doc(db, 'exams/exam_update_guard'), {
      title: 'موعد امتحان', exam_date: '2026-12-20T09:00:00.000Z',
      audience: 'college', university_id: 'uni_bahri',
      university_name: 'جامعة بحري', college_id: 'college_a',
      college_name: 'كلية أ', created_by: 'uni_manager',
      created_at: now, updated_at: now, is_active: true, is_archived: false
    });
  });

  const studentDb = env.authenticatedContext('student_a', {
    email: 'student-a@example.com', email_verified: true
  }).firestore();
  await assertFails(updateDoc(doc(studentDb, 'exams/exam_update_guard'), {
    title: 'تعديل غير مصرح به', updated_at: serverTimestamp()
  }));

  const adminDb = env.authenticatedContext('platform_admin', {
    email: 'omerabdelmoniem511@gmail.com', email_verified: true
  }).firestore();
  await assertSucceeds(updateDoc(doc(adminDb, 'exams/exam_update_guard'), {
    title: 'موعد امتحان معدل', updated_at: serverTimestamp()
  }));
});



test('specialization heads can read only their own specialization assignment slots', async () => {
  const headUid = 'head_assignment_scope';
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'profiles/' + headUid), {
      id: headUid, full_name: 'رئيس التخصص', email: 'head-scope@example.com',
      role: 'head', university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_a', college_name: 'كلية أ',
      specialization_id: 'spec_a', major: 'محاسبة', gender: 'male', batch: '2023',
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/' + headUid), {
      user_id: headUid, university_id: 'uni_bahri', specialization_id: 'spec_a',
      major: 'محاسبة', batch: '2023', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/student_2024'), {
      user_id: 'student_2024', university_id: 'uni_bahri', specialization_id: 'spec_a',
      major: 'محاسبة', batch: '2024', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'head_assignments/uni_bahri__spec_a__2023__male'), {
      uid: headUid, gender: 'male', university_id: 'uni_bahri',
      college_id: 'college_a', specialization_id: 'spec_a', batch: '2023', is_active: true
    });
    await setDoc(doc(db, 'head_assignments/uni_bahri__spec_a__2023__female'), {
      uid: 'head_female_a', gender: 'female', university_id: 'uni_bahri',
      college_id: 'college_a', specialization_id: 'spec_a', batch: '2023', is_active: true
    });
    await setDoc(doc(db, 'head_assignments/uni_bahri__spec_a__2024__female'), {
      uid: 'head_female_2024', gender: 'female', university_id: 'uni_bahri',
      college_id: 'college_a', specialization_id: 'spec_a', batch: '2024', is_active: true
    });
    await setDoc(doc(db, 'head_assignments/uni_bahri__spec_b__2023__male'), {
      uid: 'head_b', gender: 'male', university_id: 'uni_bahri',
      college_id: 'college_b', specialization_id: 'spec_b', batch: '2023', is_active: true
    });
    await setDoc(doc(db, 'attendance/attendance_2023'), {
      university_id: 'uni_bahri', specialization_id: 'spec_a', major: 'محاسبة', batch: '2023'
    });
    await setDoc(doc(db, 'attendance/attendance_2024'), {
      university_id: 'uni_bahri', specialization_id: 'spec_a', major: 'محاسبة', batch: '2024'
    });
  });
  const db = env.authenticatedContext(headUid, {
    email: 'head-scope@example.com', email_verified: true
  }).firestore();
  await assertSucceeds(getDoc(doc(db, 'head_assignments/uni_bahri__spec_a__2023__male')));
  await assertSucceeds(getDoc(doc(db, 'head_assignments/uni_bahri__spec_a__2023__female')));
  await assertFails(getDoc(doc(db, 'head_assignments/uni_bahri__spec_a__2024__female')));
  await assertFails(getDoc(doc(db, 'head_assignments/uni_bahri__spec_b__2023__male')));
  await assertSucceeds(getDoc(doc(db, 'students/' + headUid)));
  await assertFails(getDoc(doc(db, 'students/student_2024')));
  await assertSucceeds(getDoc(doc(db, 'attendance/attendance_2023')));
  await assertFails(getDoc(doc(db, 'attendance/attendance_2024')));
  await assertFails(getDocs(collection(db, 'head_assignments')));
});

test('attendance creation requires QR for presence and manual source only for absence', async () => {
  const headUid = 'head_attendance_source';
  const lectureIds = ['source_qr_present', 'source_manual_absent', 'source_manual_present', 'source_qr_absent'];
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'profiles/' + headUid), {
      id: headUid, full_name: 'رئيس التخصص', email: 'head-source@example.com',
      role: 'head', university_id: 'uni_bahri', university_name: 'جامعة بحري',
      college_id: 'college_a', college_name: 'كلية أ',
      specialization_id: 'spec_a', major: 'محاسبة', batch: '2023',
      is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/' + headUid), {
      user_id: headUid, university_id: 'uni_bahri', specialization_id: 'spec_a',
      major: 'محاسبة', batch: '2023', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'students/student_a'), {
      user_id: 'student_a', university_id: 'uni_bahri', specialization_id: 'spec_a',
      major: 'محاسبة', batch: '2023', is_active: true, is_archived: false
    });
    for (const lectureId of lectureIds) {
      await setDoc(doc(db, 'lectures/' + lectureId), {
        title: 'محاضرة اختبار المصدر', lecture_date: '2026-12-20',
        major: 'محاسبة', specialization_id: 'spec_a',
        university_id: 'uni_bahri', university_name: 'جامعة بحري',
        college_id: 'college_a', college_name: 'كلية أ',
        created_by: headUid, created_at: new Date(),
        is_active: true, is_archived: false
      });
    }
  });
  const db = env.authenticatedContext(headUid, {
    email: 'head-source@example.com', email_verified: true
  }).firestore();
  const base = lectureId => ({
    student_id: 'student_a', student_uid: 'student_a', student_name: 'طالب أ',
    university_number: '1001', major: 'محاسبة', batch: '2023',
    university_id: 'uni_bahri', university_name: 'جامعة بحري',
    specialization_id: 'spec_a', college_id: 'college_a',
    lecture_id: lectureId, lecture_title: 'محاضرة اختبار المصدر',
    lecture_date: '2026-12-20', recorded_by: headUid,
    attended_at: serverTimestamp(), is_archived: false
  });
  await assertSucceeds(setDoc(doc(db, 'attendance/source_qr_present_student_a'), {
    ...base('source_qr_present'), source: 'qr', status: 'present'
  }));
  await assertSucceeds(setDoc(doc(db, 'attendance/source_manual_absent_student_a'), {
    ...base('source_manual_absent'), source: 'manual', status: 'absent'
  }));
  await assertFails(setDoc(doc(db, 'attendance/source_manual_present_student_a'), {
    ...base('source_manual_present'), source: 'manual', status: 'present'
  }));
  await assertFails(setDoc(doc(db, 'attendance/source_qr_absent_student_a'), {
    ...base('source_qr_absent'), source: 'qr', status: 'absent'
  }));
});

test('university manager can manage lectures only within active Bahri academic catalog entries', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const now = new Date();
    await setDoc(doc(db, 'universities/other_uni'), {
      name: 'جامعة أخرى', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'colleges/other_college'), {
      university_id: 'other_uni', name: 'كلية أخرى', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'specializations/other_spec'), {
      university_id: 'other_uni', college_id: 'other_college',
      name: 'تخصص آخر', is_active: true, is_archived: false
    });
    await setDoc(doc(db, 'lectures/other_uni_lecture'), {
      title: 'محاضرة جامعة أخرى', lecture_date: '2026-12-01',
      major: 'تخصص آخر', specialization_id: 'other_spec',
      university_id: 'other_uni', university_name: 'جامعة أخرى',
      college_id: 'other_college', college_name: 'كلية أخرى',
      created_by: 'other_admin', created_at: now,
      is_active: true, is_archived: false
    });
  });

  const managerDb = env.authenticatedContext('uni_manager', {
    email: 'uni@example.com', email_verified: true
  }).firestore();

  await assertSucceeds(setDoc(doc(managerDb, 'lectures/uni_manager_lecture'), {
    title: 'محاضرة يديرها مدير الجامعة', lecture_date: '2026-12-02',
    study_year: '2', major: 'محاسبة', specialization_id: 'spec_a',
    department: 'الكل', university_id: 'uni_bahri', university_name: 'جامعة بحري',
    college_id: 'college_a', college_name: 'كلية أ',
    is_active: true, is_archived: false,
    created_by: 'uni_manager', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));

  await assertSucceeds(updateDoc(doc(managerDb, 'lectures/uni_manager_lecture'), {
    title: 'محاضرة بعد التعديل', updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(managerDb, 'lectures/uni_manager_lecture'), {
    college_id: 'college_b', updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(managerDb, 'lectures/uni_manager_lecture'), {
    specialization_id: 'spec_b', major: 'إدارة أعمال', updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(managerDb, 'lectures/uni_manager_lecture'), {
    is_archived: true, is_active: false,
    archived_at: serverTimestamp(), archived_by: 'uni_manager',
    updated_at: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(managerDb, 'lectures/uni_manager_lecture'), {
    is_archived: false, is_active: true,
    archived_at: null, archived_by: null,
    updated_at: serverTimestamp()
  }));

  await assertFails(setDoc(doc(managerDb, 'lectures/other_tenant_attempt'), {
    title: 'محاولة خارج الجامعة', lecture_date: '2026-12-02',
    major: 'تخصص آخر', specialization_id: 'other_spec',
    university_id: 'other_uni', university_name: 'جامعة أخرى',
    college_id: 'other_college', college_name: 'كلية أخرى',
    is_active: true, is_archived: false,
    created_by: 'uni_manager', created_at: serverTimestamp(), updated_at: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(managerDb, 'lectures/other_uni_lecture'), {
    title: 'تعديل غير مصرح', updated_at: serverTimestamp()
  }));
});
