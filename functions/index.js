import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { isBahriUniversityName } from "./bahri-tenant.js";

initializeApp();
const db = getFirestore(undefined, "ai-studio-hodoori-3dfdcb8c-547e-49de-90f0-56e552739641");
const REGION = "europe-west1";
const PRIMARY_ADMIN = "omerabdelmoniem511@gmail.com";

function requireAuth(request) {
  if (!request.auth?.uid || request.auth.token.email_verified !== true) {
    throw new HttpsError("unauthenticated", "يتطلب الإجراء حساباً موثق البريد.");
  }
  return { uid: request.auth.uid, email: String(request.auth.token.email || "").toLowerCase() };
}
async function profileFor(uid) {
  const snap = await db.doc(`profiles/${uid}`).get();
  if (!snap.exists || snap.data().is_active === false || snap.data().is_archived === true) {
    throw new HttpsError("permission-denied", "الحساب غير نشط أو لا يملك ملف صلاحيات.");
  }
  return snap.data();
}
async function requireAdmin(actor) {
  const p = await profileFor(actor.uid);
  if (actor.email !== PRIMARY_ADMIN && p.role !== "admin") {
    throw new HttpsError("permission-denied", "هذا الإجراء لمدير النظام فقط.");
  }
  return p;
}
function assertString(v, name) {
  if (typeof v !== "string" || !v.trim()) throw new HttpsError("invalid-argument", `قيمة ${name} مطلوبة.`);
  return v.trim();
}
function active(d) { return d.is_active === true && d.is_archived !== true; }
function normalizeAcademicName(value) {
  return String(value || "").normalize("NFKC").toLocaleLowerCase("ar")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[إأآٱ]/g, "ا").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[.,،؛:()\[\]{}"'\x60]/g, " ")
    .replace(/[^\u0600-\u06FFa-z0-9\s]/g, " ")
    .replace(/\s+/g, " ").trim()
    .split(" ").map(token => token.startsWith("ال") && token.length > 2 ? token.slice(2) : token)
    .join(" ").trim();
}
function academicNamesEquivalent(left, right) {
  const a = normalizeAcademicName(left), b = normalizeAcademicName(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const aw = a.split(" "), bw = b.split(" ");
  if (aw.length !== bw.length) return false;
  const oneEdit = (x, y) => {
    if (x === y) return true;
    if (Math.abs(x.length - y.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < x.length && j < y.length) {
      if (x[i] === y[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (x.length === y.length) { i++; j++; }
      else if (x.length > y.length) i++;
      else j++;
    }
    if (i < x.length || j < y.length) edits++;
    return edits <= 1;
  };
  return aw.every((word, index) => oneEdit(word, bw[index]));
}
async function requireBahriTenant(universityId) {
  if (typeof universityId !== "string" || !universityId.trim()) {
    throw new HttpsError("permission-denied", "الحساب غير مرتبط بجامعة بحري.");
  }
  const snap = await db.doc(`universities/${universityId}`).get();
  if (!snap.exists || !isBahriUniversityName(snap.data().name) || !active(snap.data())) {
    throw new HttpsError("permission-denied", "هذا الإجراء متاح لجامعة بحري فقط.");
  }
  return snap.data();
}

/** College manager approves or rejects specialization-head requests for the assigned college. */
export const reviewHeadAppointmentByCollege = onCall({ region: REGION }, async (request) => {
  const actor = requireAuth(request);
  const manager = await profileFor(actor.uid);
  if (manager.role !== "college_admin" || manager.is_active === false || manager.is_archived === true) {
    throw new HttpsError("permission-denied", "مدير الكلية المعتمد فقط يمكنه مراجعة طلبات رئاسة التخصص.");
  }
  await requireBahriTenant(manager.university_id);
  const collegeId = assertString(manager.college_id, "college_id");
  const [collegeSnap, assignmentSnap] = await Promise.all([
    db.doc(`colleges/${collegeId}`).get(),
    db.doc(`college_manager_assignments/${collegeId}`).get()
  ]);
  if (!collegeSnap.exists || !active(collegeSnap.data()) ||
      collegeSnap.data().university_id !== manager.university_id ||
      !assignmentSnap.exists || assignmentSnap.data().uid !== actor.uid ||
      assignmentSnap.data().university_id !== manager.university_id ||
      assignmentSnap.data().is_active !== true) {
    throw new HttpsError("permission-denied", "تكليف مدير الكلية غير نشط أو لا يطابق الكلية المسندة.");
  }

  const requestId = assertString(request.data?.requestId, "requestId");
  const status = request.data?.status;
  if (!["approved", "rejected"].includes(status)) {
    throw new HttpsError("invalid-argument", "حالة المراجعة غير صحيحة.");
  }
  const ref = db.doc(`head_requests/${requestId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "طلب التعيين غير موجود.");
  const req = snap.data();
  if (req.status !== "pending" || req.is_archived === true) {
    throw new HttpsError("failed-precondition", "الطلب تمت مراجعته مسبقاً أو أُرشف.");
  }
  if (req.university_id !== manager.university_id || req.college_id !== collegeId) {
    throw new HttpsError("permission-denied", "الطلب لا يتبع الكلية المسندة لهذا الحساب.");
  }
  if (req.user_id !== requestId || req.user_id === actor.uid) {
    throw new HttpsError("permission-denied", "لا يمكنك مراجعة هذا الطلب.");
  }

  if (status === "rejected") {
    await ref.update({
      status: "rejected",
      college_reviewed_by: actor.uid,
      college_reviewed_at: FieldValue.serverTimestamp(),
      college_review_note: String(request.data?.note || "").slice(0, 240),
      updated_at: FieldValue.serverTimestamp()
    });
    return { ok: true, status: "rejected" };
  }

  await activateHeadAppointment(requestId, actor.uid, manager.university_id, collegeId);
  return { ok: true, status: "approved" };
});

/** Legacy endpoint intentionally disabled: specialization-head approval belongs to the assigned college manager. */
export const reviewHeadAppointmentByUniversity = onCall({ region: REGION }, async () => {
  throw new HttpsError("permission-denied", "اعتماد رؤساء التخصصات من اختصاص مدير الكلية المسندة.");
});

/** Central administrator records gender only after checking the student's official university record. */
export const verifyStudentGender = onCall({ region: REGION }, async (request) => {
  const actor = requireAuth(request);
  await requireAdmin(actor);
  const studentId = assertString(request.data?.studentId, "studentId");
  const gender = request.data?.gender;
  if (!["male", "female"].includes(gender)) {
    throw new HttpsError("invalid-argument", "اختر نوعاً صحيحاً من القيم المعتمدة.");
  }
  const studentRef = db.doc(`students/${studentId}`);
  const submissionRef = db.doc(`academic_submissions/${studentId}`);
  await db.runTransaction(async (tx) => {
    const [studentSnap, submissionSnap] = await Promise.all([tx.get(studentRef), tx.get(submissionRef)]);
    if (!studentSnap.exists || !submissionSnap.exists) {
      throw new HttpsError("not-found", "سجل الطالب أو مقترح بياناته الأكاديمية غير موجود.");
    }
    const student = studentSnap.data();
    const submission = submissionSnap.data();
    if (student.university_name !== "جامعة بحري" ||
        student.is_active === false || student.is_archived === true ||
        submission.status !== "reviewed" || submission.user_id !== studentId ||
        submission.student_id !== studentId ||
        submission.university_number !== student.university_number ||
        submission.major !== student.major ||
        submission.university_name !== student.university_name ||
        submission.college_name !== student.college_name) {
      throw new HttpsError("failed-precondition", "يجب مراجعة البيانات الأكاديمية للطالب أولاً والتأكد من تطابقها.");
    }
    if (student.gender_verified === true && student.gender !== gender) {
      throw new HttpsError("failed-precondition", "يوجد نوع موثّق سابقاً؛ راجع السجل قبل أي تغيير.");
    }
    tx.update(studentRef, {
      gender, gender_verified: true, gender_verified_by: actor.uid,
      gender_verified_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp()
    });
    tx.update(submissionRef, {
      gender, gender_verified: true, gender_verified_by: actor.uid,
      gender_verified_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp()
    });
  });
  return { ok: true, studentId, gender, gender_verified: true };
});

/** Atomic appointment activation after the university manager approves the request. */
async function activateHeadAppointment(requestId, actorUid, universityId, collegeId) {
  const ref = db.doc(`head_requests/${requestId}`);

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new HttpsError("not-found", "طلب التعيين غير موجود.");
    const req = snap.data();
    if (req.status !== "pending" || req.is_archived === true || req.college_id !== collegeId) {
      throw new HttpsError("failed-precondition", "الطلب تمت مراجعته مسبقاً أو أُرشف ولا يمكن اعتماده مرة أخرى.");
    }
    if (!["male", "female"].includes(req.gender)) {
      throw new HttpsError("failed-precondition", "طلب التعيين لا يحتوي تصنيفاً صحيحاً للنوع.");
    }
    const [userSnap, studentSnap, uniSnap, collegeSnap, specSnap] = await Promise.all([
      tx.get(db.doc(`profiles/${req.user_id}`)),
      tx.get(db.doc(`students/${req.user_id}`)),
      tx.get(db.doc(`universities/${req.university_id}`)),
      tx.get(db.doc(`colleges/${req.college_id}`)),
      tx.get(db.doc(`specializations/${req.specialization_id}`))
    ]);
    if (req.university_id !== universityId || !uniSnap.exists || !isBahriUniversityName(uniSnap.data().name) || !active(uniSnap.data()) ||
        !collegeSnap.exists || !active(collegeSnap.data()) || collegeSnap.data().university_id !== req.university_id ||
        !specSnap.exists || !active(specSnap.data()) || specSnap.data().university_id !== req.university_id ||
        specSnap.data().college_id !== req.college_id || !academicNamesEquivalent(specSnap.data().name, req.major)) {
      throw new HttpsError("failed-precondition", "الجامعة أو الكلية أو التخصص غير نشط أو غير متطابق.");
    }
    if (!studentSnap.exists || studentSnap.data().is_active === false || studentSnap.data().is_archived === true ||
        !["male", "female"].includes(req.gender) || (studentSnap.data().gender_verified === true && studentSnap.data().gender !== req.gender)) {
      throw new HttpsError("failed-precondition", "يجب أن يكون سجل الطالب نشطاً وأن يتطابق النوع المختار مع أي نوع موثّق سابقاً.");
    }
    const student = studentSnap.data();
    if ((student.gender_verified === true && student.gender !== req.gender) || !academicNamesEquivalent(student.major, specSnap.data().name) || !academicNamesEquivalent(req.major, specSnap.data().name) ||
        student.university_name !== req.university_name || student.college_name !== req.college_name) {
      throw new HttpsError("failed-precondition", "نوع الطالب أو بياناته الأكاديمية الموثّقة لا تطابق طلب رئاسة التخصص.");
    }
    if (userSnap.exists && ["admin", "university_admin"].includes(userSnap.data().role)) {
      throw new HttpsError("permission-denied", "لا يمكن تحويل حساب إداري إلى رئيس تخصص.");
    }
    if (userSnap.exists && userSnap.data().role === "head" &&
        (userSnap.data().university_id !== req.university_id ||
         userSnap.data().specialization_id !== req.specialization_id ||
         userSnap.data().gender !== req.gender)) {
      throw new HttpsError("failed-precondition", "الحساب مرتبط مسبقاً بتعيين رئيس تخصص مختلف.");
    }
    const slotId = [req.university_id, req.specialization_id, req.gender].join("__");
    const slotRef = db.doc(`head_assignments/${slotId}`);
    const slotSnap = await tx.get(slotRef);
    if (slotSnap.exists && slotSnap.data().uid !== req.user_id && slotSnap.data().is_active === true) {
      const previousHeadSnap = await tx.get(db.doc(`profiles/${slotSnap.data().uid}`));
      const previousHead = previousHeadSnap.exists ? previousHeadSnap.data() : null;
      if (previousHead && previousHead.role === "head" && previousHead.is_active !== false && previousHead.is_archived !== true) {
        throw new HttpsError("already-exists", "يوجد رئيس نشط معتمد لهذا النوع في التخصص.");
      }
    }
    const profileRef = db.doc(`profiles/${req.user_id}`);
    const baseProfile = userSnap.exists ? userSnap.data() : {
      id: req.user_id, full_name: req.full_name, email: req.email,
      created_at: FieldValue.serverTimestamp()
    };
    tx.update(db.doc(`students/${req.user_id}`), {
      gender: req.gender, gender_verified: true, gender_verified_by: actorUid,
      gender_verified_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp()
    });
    tx.set(profileRef, {
      ...baseProfile, role: "head", roles: ["head", "student"], gender: req.gender,
      university_id: req.university_id, university_name: req.university_name,
      college_id: req.college_id, college_name: req.college_name,
      specialization_id: req.specialization_id, major: specSnap.data().name,
      is_active: true, is_archived: false, updated_at: FieldValue.serverTimestamp()
    });
    tx.set(slotRef, {
      uid: req.user_id, gender: req.gender, university_id: req.university_id,
      college_id: req.college_id, specialization_id: req.specialization_id,
      is_active: true, approved_by: actorUid, approved_at: FieldValue.serverTimestamp()
    });
    tx.update(ref, { status: "approved", college_approved_by: actorUid, college_approved_at: FieldValue.serverTimestamp(), updated_at: FieldValue.serverTimestamp() });
  });
  return { ok: true, status: "approved" };
}

/** Legacy endpoint intentionally disabled; the college manager is the sole specialization-head approver. */
export const finalizeHeadAppointment = onCall({ region: REGION }, async () => {
  throw new HttpsError("permission-denied", "اعتماد رؤساء التخصصات يتم من بوابة مدير الكلية.");
});

/**
 * Cross-register the counterpart head only after every active student in this
 * specialization has an attendance document for the lecture marked present/absent.
 * The actor cannot register themselves; the counterpart must be the active slot
 * for the opposite gender in the same university/specialization.
 */
export const recordCounterpartHeadAttendance = onCall({ region: REGION }, async (request) => {
  const actor = requireAuth(request);
  const actorProfile = await profileFor(actor.uid);
  if (actorProfile.role !== "head" || !["male", "female"].includes(actorProfile.gender)) {
    throw new HttpsError("permission-denied", "هذه الخدمة متاحة لرئيس تخصص معتمد فقط.");
  }
  await requireBahriTenant(actorProfile.university_id);
  const lectureId = assertString(request.data?.lectureId, "lectureId");
  
  const lectureRef = db.doc(`lectures/${lectureId}`);
  const lectureSnap = await lectureRef.get();
  if (!lectureSnap.exists) throw new HttpsError("not-found", "المحاضرة غير موجودة.");
  const lecture = lectureSnap.data();
  if (lecture.is_active === false || lecture.is_archived === true) throw new HttpsError("failed-precondition", "المحاضرة غير نشطة أو مؤرشفة.");
  if (lecture.university_id !== actorProfile.university_id || lecture.specialization_id !== actorProfile.specialization_id || lecture.major !== actorProfile.major) {
    throw new HttpsError("permission-denied", "المحاضرة خارج نطاق تخصصك.");
  }
  const otherGender = actorProfile.gender === "male" ? "female" : "male";
  const ownSlotId = [actorProfile.university_id, actorProfile.specialization_id, actorProfile.gender].join("__");
  const ownSlotSnap = await db.doc(`head_assignments/${ownSlotId}`).get();
  if (!ownSlotSnap.exists || ownSlotSnap.data().is_active !== true || ownSlotSnap.data().uid !== actor.uid) {
    throw new HttpsError("permission-denied", "تعيينك كرئيس تخصص غير نشط حالياً.");
  }
  const slotId = [actorProfile.university_id, actorProfile.specialization_id, otherGender].join("__");
  const slotSnap = await db.doc(`head_assignments/${slotId}`).get();
  if (!slotSnap.exists || slotSnap.data().is_active !== true || !slotSnap.data().uid) {
    throw new HttpsError("permission-denied", "المستهدف ليس الرئيس المعتمد المقابل في التخصص نفسه.");
  }

  const targetUid = slotSnap.data().uid;
  if (targetUid === actor.uid) throw new HttpsError("failed-precondition", "تعيين الرئيس المقابل غير صحيح.");
  const studentsSnap = await db.collection("students")
    .where("university_id", "==", actorProfile.university_id)
    .where("specialization_id", "==", actorProfile.specialization_id).get();
  const activeStudents = studentsSnap.docs.filter(d => {
    const student = d.data();
    return student.is_active !== false && student.is_archived !== true && student.major === lecture.major &&
      (!lecture.college_id || student.college_id === lecture.college_id) &&
      (!lecture.department || lecture.department === 'الكل' || String(lecture.department).replaceAll('/', ' ').split(/[ ,،|]+/).map(v => v.trim()).includes(String(student.department || '').trim()));
  });
  if (!activeStudents.length) throw new HttpsError("failed-precondition", "لا يوجد طلاب نشطون ضمن المحاضرة.");
  const attendanceSnap = await db.collection("attendance").where("lecture_id", "==", lectureId).get();
  const byStudent = new Map(attendanceSnap.docs.filter(d => {
    const row = d.data();
    return row.is_archived !== true && row.university_id === actorProfile.university_id &&
      row.specialization_id === actorProfile.specialization_id && row.major === lecture.major;
  }).map(d => [d.data().student_id, d.data()]));
  const missing = activeStudents.filter(d => {
    const row = byStudent.get(d.id);
    return !row || !["present", "absent"].includes(row.status);
  });
  if (missing.length) throw new HttpsError("failed-precondition", "لم يكتمل تسجيل حالات جميع الطلاب (حاضر أو غائب).", { remaining: missing.length });

  const target = await profileFor(targetUid);
  if (target.role !== "head" || target.gender !== otherGender ||
      target.university_id !== actorProfile.university_id ||
      target.specialization_id !== actorProfile.specialization_id ||
      (actorProfile.college_id && target.college_id !== actorProfile.college_id)) {
    throw new HttpsError("failed-precondition", "بيانات الرئيس المقابل لا تطابق التخصص.");
  }
  const id = `${lectureId}_${targetUid}`;
  await db.doc(`head_attendance/${id}`).create({
    lecture_id: lectureId, target_uid: targetUid, target_name: target.full_name || "",
    recorded_by: actor.uid, recorded_by_gender: actorProfile.gender,
    university_id: actorProfile.university_id, college_id: actorProfile.college_id || null,
    specialization_id: actorProfile.specialization_id, major: actorProfile.major, lecture_date: lecture.lecture_date || "",
    status: "present", recorded_at: FieldValue.serverTimestamp()
  }).catch((error) => {
    if (error.code === 6 || error.code === "already-exists") throw new HttpsError("already-exists", "تم تسجيل حضور الرئيس المقابل لهذه المحاضرة مسبقاً.");
    throw error;
  });
  return { ok: true, targetUid, lectureId };
});
