import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";

const projectId = "demo-hodoori";
const databaseId = "ai-studio-hodoori-3dfdcb8c-547e-49de-90f0-56e552739641";
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099";
const functionsHost = process.env.FUNCTIONS_EMULATOR_HOST || "127.0.0.1:5001";
const app = initializeApp({ projectId }, "hodoori-integration-tests");
const db = getFirestore(app, databaseId);

async function authRequest(path, body) {
  const response = await fetch(`http://${authHost}/identitytoolkit.googleapis.com/v1/${path}?key=fake-api-key`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
  });
  const result = await response.json();
  assert.equal(response.ok, true, `Auth emulator ${path} failed: ${JSON.stringify(result)}`);
  return result;
}

async function createVerifiedUser(email) {
  const password = "Hodoori-Test-Password-2026!";
  const created = await authRequest("accounts:signUp", { email, password, returnSecureToken: true });
  await getAuth(app).updateUser(created.localId, { emailVerified: true });
  const userRecord = await getAuth(app).getUser(created.localId);
  assert.equal(userRecord.emailVerified, true, `Auth Admin SDK did not verify ${email}`);
  const verified = await authRequest("accounts:signInWithPassword", { email, password, returnSecureToken: true });
  const tokenClaims = JSON.parse(Buffer.from(verified.idToken.split(".")[1], "base64url").toString("utf8"));
  assert.equal(tokenClaims.email_verified, true, `ID token is not verified for ${email}`);
  return { uid: verified.localId, token: verified.idToken, email };
}

async function callable(user, name, data = {}) {
  const response = await fetch(`http://${functionsHost}/${projectId}/europe-west1/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${user.token}` },
    body: JSON.stringify({ data })
  });
  return { status: response.status, body: await response.json() };
}

async function seedProfile(user, fields) {
  await db.doc(`profiles/${user.uid}`).set({
    id: user.uid, email: user.email, full_name: user.email.split("@")[0],
    is_active: true, is_archived: false, ...fields
  });
}

test("head appointment approvals and counterpart attendance run end-to-end in Firebase emulators", async () => {
  const admin = await createVerifiedUser("omerabdelmoniem511@gmail.com");
  const manager = await createVerifiedUser("college-manager-a@example.test");
  const otherManager = await createVerifiedUser("college-manager-b@example.test");
  const universityManager = await createVerifiedUser("university-manager@example.test");
  const maleHead = await createVerifiedUser("male-head@example.test");
  const femaleHead = await createVerifiedUser("female-head@example.test");

  await seedProfile(admin, { role: "admin" });
  await seedProfile(manager, { role: "college_admin", university_id: "uni_a", college_id: "college_a" });
  await seedProfile(otherManager, { role: "college_admin", university_id: "uni_a", college_id: "college_b" });
  await seedProfile(universityManager, { role: "university_admin", university_id: "uni_a" });
  await seedProfile(maleHead, { role: "student" });
  await seedProfile(femaleHead, {
    role: "head", gender: "female", university_id: "uni_a",
    college_id: "college_a", specialization_id: "spec_a",
    major: "علوم الحاسوب", batch: "2026"
  });
  await db.doc(`head_requests/${maleHead.uid}`).set({
    user_id: maleHead.uid, full_name: "Male Head", email: maleHead.email,
    university_id: "uni_a", university_name: "جامعة بحري",
    college_id: "college_a", college_name: "كلية أ",
    specialization_id: "spec_a", major: "علوم الحاسب", batch: "2026",
    gender: "male", status: "pending", is_archived: false
  });
  await db.doc("universities/uni_a").set({ name: "جامعة بحري", is_active: true, is_archived: false });
  await db.doc("colleges/college_a").set({
    university_id: "uni_a", is_active: true, is_archived: false
  });
  await db.doc("colleges/college_b").set({
    university_id: "uni_a", is_active: true, is_archived: false
  });
  await db.doc("college_manager_assignments/college_a").set({
    uid: manager.uid, university_id: "uni_a", college_id: "college_a", is_active: true
  });
  await db.doc("college_manager_assignments/college_b").set({
    uid: otherManager.uid, university_id: "uni_a", college_id: "college_b", is_active: true
  });
  await db.doc("specializations/spec_a").set({
    university_id: "uni_a", college_id: "college_a",
    name: "علوم الحاسوب", is_active: true, is_archived: false
  });
  await db.doc(`students/${maleHead.uid}`).set({
    user_id: maleHead.uid, full_name: "Male Head", university_number: "1001",
    university_name: "جامعة بحري", college_name: "كلية أ", major: "علوم الحاسوب", batch: "2026",
    gender: "male", gender_verified: false, is_active: true, is_archived: false
  });
  await db.doc("academic_submissions/" + maleHead.uid).set({
    user_id: maleHead.uid, student_id: maleHead.uid, full_name: "Male Head",
    university_number: "1001", university_name: "جامعة بحري", college_name: "كلية أ",
    major: "علوم الحاسوب", batch: "2026", status: "reviewed"
  });

  const crossCollege = await callable(otherManager, "reviewHeadAppointmentByCollege", {
    requestId: maleHead.uid, status: "approved"
  });
  assert.equal(crossCollege.body.error?.status, "PERMISSION_DENIED", `a manager assigned to another college must not review this request: ${JSON.stringify(crossCollege.body)}`);

  const universityAttempt = await callable(universityManager, "reviewHeadAppointmentByUniversity", {
    requestId: maleHead.uid, status: "university_approved"
  });
  assert.equal(universityAttempt.body.error?.status, "PERMISSION_DENIED",
    `university managers must not approve specialization-head requests: ${JSON.stringify(universityAttempt.body)}`);

  const centralAttemptBefore = await callable(admin, "finalizeHeadAppointment", {
    requestId: maleHead.uid
  });
  assert.equal(centralAttemptBefore.body.error?.status, "PERMISSION_DENIED",
    `central system admin must not approve head appointments: ${JSON.stringify(centralAttemptBefore.body)}`);

  const reviewed = await callable(manager, "reviewHeadAppointmentByCollege", {
    requestId: maleHead.uid, status: "approved"
  });
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));
  assert.equal(reviewed.body.result?.status, "approved",
    `manager approval must be final: ${JSON.stringify(reviewed.body)}`);

  const promoted = (await db.doc(`profiles/${maleHead.uid}`).get()).data();
  assert.equal(promoted.role, "head");
  assert.equal(promoted.major, "علوم الحاسوب", "approved head profile must store the canonical specialization name");
  assert.deepEqual(promoted.roles, ["head", "student"]);
  const approvedRequest = (await db.doc(`head_requests/${maleHead.uid}`).get()).data();
  assert.equal(approvedRequest.status, "approved");
  assert.equal(approvedRequest.college_approved_by, manager.uid);
  const approvedStudent = (await db.doc(`students/${maleHead.uid}`).get()).data();
  assert.equal(approvedStudent.gender, "male");
  assert.equal(approvedStudent.gender_verified, true);
  assert.equal(approvedStudent.gender_verified_by, manager.uid);
  const approvedSlot = (await db.doc("head_assignments/uni_a__spec_a__2026__male").get()).data();
  assert.equal(approvedSlot.uid, maleHead.uid);
  assert.equal(approvedSlot.is_active, true);

  const centralAttemptAfter = await callable(admin, "finalizeHeadAppointment", {
    requestId: maleHead.uid
  });
  assert.equal(centralAttemptAfter.body.error?.status, "PERMISSION_DENIED",
    `central system admin must remain outside the appointment workflow: ${JSON.stringify(centralAttemptAfter.body)}`);

  await db.doc(`head_assignments/uni_a__spec_a__2026__male`).set({
    uid: maleHead.uid, gender: "male", university_id: "uni_a",
    college_id: "college_a", specialization_id: "spec_a", batch: "2026", is_active: true
  });
  await db.doc(`head_assignments/uni_a__spec_a__2026__female`).set({
    uid: femaleHead.uid, gender: "female", university_id: "uni_a",
    college_id: "college_a", specialization_id: "spec_a", batch: "2026", is_active: true
  });
  await db.doc(`students/${femaleHead.uid}`).set({
    user_id: femaleHead.uid, university_id: "uni_a", college_id: "college_a",
    specialization_id: "spec_a", major: "علوم الحاسوب", batch: "2026",
    is_active: true, is_archived: false
  });
  await db.doc("lectures/lecture_a").set({
    university_id: "uni_a", college_id: "college_a",
    specialization_id: "spec_a", major: "علوم الحاسوب",
    is_active: true, is_archived: false, lecture_date: "2026-12-16"
  });
  await db.doc("students/student_a").set({
    university_id: "uni_a", college_id: "college_a",
    specialization_id: "spec_a", major: "علوم الحاسوب", batch: "2026",
    is_active: true, is_archived: false
  });
  await db.doc("students/student_b").set({
    university_id: "uni_a", college_id: "college_a",
    specialization_id: "spec_a", major: "علوم الحاسوب", batch: "2026",
    is_active: true, is_archived: false
  });
  await db.doc("attendance/attendance_a").set({
    student_id: "student_a", lecture_id: "lecture_a",
    university_id: "uni_a", specialization_id: "spec_a",
    major: "علوم الحاسوب", batch: "2026", status: "present", is_archived: false
  });

  const incomplete = await callable(maleHead, "recordCounterpartHeadAttendance", {
    lectureId: "lecture_a"
  });
  assert.equal(incomplete.body.error?.status, "FAILED_PRECONDITION", `counterpart attendance must wait until every active student is marked: ${JSON.stringify(incomplete.body)}`);

  await db.doc("attendance/attendance_b").set({
    student_id: "student_b", lecture_id: "lecture_a",
    university_id: "uni_a", specialization_id: "spec_a",
    major: "علوم الحاسوب", batch: "2026", status: "absent", is_archived: false
  });
  await db.doc("attendance/attendance_female_head").set({
    student_id: femaleHead.uid, lecture_id: "lecture_a",
    university_id: "uni_a", specialization_id: "spec_a",
    major: "علوم الحاسوب", batch: "2026", status: "present", is_archived: false
  });
  const recorded = await callable(maleHead, "recordCounterpartHeadAttendance", {
    lectureId: "lecture_a"
  });
  assert.equal(recorded.status, 200, JSON.stringify(recorded.body));
  assert.equal(recorded.body.result.targetUid, femaleHead.uid);

  const duplicate = await callable(maleHead, "recordCounterpartHeadAttendance", {
    lectureId: "lecture_a"
  });
  assert.equal(duplicate.body.error?.status, "ALREADY_EXISTS", `duplicate counterpart attendance must be rejected: ${JSON.stringify(duplicate.body)}`);
  const rows = await db.collection("head_attendance").get();
  assert.equal(rows.size, 1);
}, { timeout: 120000 });

test.after(async () => {
  await deleteApp(app);
});
