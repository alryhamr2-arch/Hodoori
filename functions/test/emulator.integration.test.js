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
  const manager = await createVerifiedUser("manager-a@example.test");
  const otherManager = await createVerifiedUser("manager-b@example.test");
  const maleHead = await createVerifiedUser("male-head@example.test");
  const femaleHead = await createVerifiedUser("female-head@example.test");

  await seedProfile(admin, { role: "admin" });
  await seedProfile(manager, { role: "university_admin", university_id: "uni_a" });
  await seedProfile(otherManager, { role: "university_admin", university_id: "uni_b" });
  await seedProfile(maleHead, { role: "student" });
  await seedProfile(femaleHead, {
    role: "head", gender: "female", university_id: "uni_a",
    college_id: "college_a", specialization_id: "spec_a",
    major: "علوم الحاسوب"
  });
  await db.doc("head_requests/male_head_request").set({
    user_id: maleHead.uid, full_name: "Male Head", email: maleHead.email,
    university_id: "uni_a", university_name: "جامعة بحري",
    college_id: "college_a", college_name: "كلية أ",
    specialization_id: "spec_a", major: "علوم الحاسوب",
    gender: "male", status: "pending", is_archived: false
  });
  await db.doc("universities/uni_a").set({ name: "جامعة بحري", is_active: true, is_archived: false });
  await db.doc("colleges/college_a").set({
    university_id: "uni_a", is_active: true, is_archived: false
  });
  await db.doc("specializations/spec_a").set({
    university_id: "uni_a", college_id: "college_a",
    name: "علوم الحاسوب", is_active: true, is_archived: false
  });
  await db.doc(`students/${maleHead.uid}`).set({
    user_id: maleHead.uid, full_name: "Male Head", university_number: "1001",
    university_name: "جامعة بحري", college_name: "كلية أ", major: "علوم الحاسوب",
    gender: "male", gender_verified: false, is_active: true, is_archived: false
  });
  await db.doc("academic_submissions/" + maleHead.uid).set({
    user_id: maleHead.uid, student_id: maleHead.uid, full_name: "Male Head",
    university_number: "1001", university_name: "جامعة بحري", college_name: "كلية أ",
    major: "علوم الحاسوب", batch: "2026", status: "reviewed"
  });

  const crossUniversity = await callable(otherManager, "reviewHeadAppointmentByUniversity", {
    requestId: "male_head_request", status: "university_approved"
  });
  assert.equal(crossUniversity.body.error?.status, "PERMISSION_DENIED", `another university manager must not review this request: ${JSON.stringify(crossUniversity.body)}`);

  const prematureFinal = await callable(admin, "finalizeHeadAppointment", {
    requestId: "male_head_request"
  });
  assert.equal(prematureFinal.body.error?.status, "FAILED_PRECONDITION", `central approval must wait for the university stage: ${JSON.stringify(prematureFinal.body)}`);

  const reviewed = await callable(manager, "reviewHeadAppointmentByUniversity", {
    requestId: "male_head_request", status: "university_approved"
  });
  assert.equal(reviewed.status, 200, JSON.stringify(reviewed.body));

  const unverifiedFinalize = await callable(admin, "finalizeHeadAppointment", {
    requestId: "male_head_request"
  });
  assert.equal(unverifiedFinalize.body.error?.status, "FAILED_PRECONDITION",
    `central approval must reject an unverified student gender: ${JSON.stringify(unverifiedFinalize.body)}`);

  const unauthorizedGender = await callable(manager, "verifyStudentGender", {
    studentId: maleHead.uid, gender: "male"
  });
  assert.equal(unauthorizedGender.body.error?.status, "PERMISSION_DENIED",
    `university managers must not perform central gender verification: ${JSON.stringify(unauthorizedGender.body)}`);

  const wrongGender = await callable(admin, "verifyStudentGender", {
    studentId: maleHead.uid, gender: "female"
  });
  assert.equal(wrongGender.status, 200, JSON.stringify(wrongGender.body));
  const mismatchFinalize = await callable(admin, "finalizeHeadAppointment", {
    requestId: "male_head_request"
  });
  assert.equal(mismatchFinalize.body.error?.status, "FAILED_PRECONDITION",
    `head request gender must match the verified student gender: ${JSON.stringify(mismatchFinalize.body)}`);

  const correctedGender = await callable(admin, "verifyStudentGender", {
    studentId: maleHead.uid, gender: "male"
  });
  assert.equal(correctedGender.body.error?.status, "FAILED_PRECONDITION",
    `a verified gender must not be silently overwritten: ${JSON.stringify(correctedGender.body)}`);
  // Reset only the emulator fixture to represent an administrator's corrected source-record review.
  await db.doc(`students/${maleHead.uid}`).update({ gender_verified: false, gender: "male" });
  await db.doc("academic_submissions/" + maleHead.uid).update({ gender_verified: false, gender: "male" });
  const verifiedGender = await callable(admin, "verifyStudentGender", {
    studentId: maleHead.uid, gender: "male"
  });
  assert.equal(verifiedGender.status, 200, JSON.stringify(verifiedGender.body));

  const finalized = await callable(admin, "finalizeHeadAppointment", {
    requestId: "male_head_request"
  });
  assert.equal(finalized.status, 200, JSON.stringify(finalized.body));
  const promoted = (await db.doc(`profiles/${maleHead.uid}`).get()).data();
  assert.equal(promoted.role, "head");
  assert.deepEqual(promoted.roles, ["head", "student"]);
  assert.equal((await db.doc("head_requests/male_head_request").get()).data().status, "approved");

  await db.doc(`head_assignments/uni_a__spec_a__male`).set({
    uid: maleHead.uid, gender: "male", university_id: "uni_a",
    college_id: "college_a", specialization_id: "spec_a", is_active: true
  });
  await db.doc(`head_assignments/uni_a__spec_a__female`).set({
    uid: femaleHead.uid, gender: "female", university_id: "uni_a",
    college_id: "college_a", specialization_id: "spec_a", is_active: true
  });
  await db.doc("lectures/lecture_a").set({
    university_id: "uni_a", college_id: "college_a",
    specialization_id: "spec_a", major: "علوم الحاسوب",
    is_active: true, is_archived: false, lecture_date: "2026-12-16"
  });
  await db.doc("students/student_a").set({
    university_id: "uni_a", college_id: "college_a",
    specialization_id: "spec_a", major: "علوم الحاسوب",
    is_active: true, is_archived: false
  });
  await db.doc("students/student_b").set({
    university_id: "uni_a", college_id: "college_a",
    specialization_id: "spec_a", major: "علوم الحاسوب",
    is_active: true, is_archived: false
  });
  await db.doc("attendance/attendance_a").set({
    student_id: "student_a", lecture_id: "lecture_a",
    university_id: "uni_a", specialization_id: "spec_a",
    major: "علوم الحاسوب", status: "present", is_archived: false
  });

  const incomplete = await callable(maleHead, "recordCounterpartHeadAttendance", {
    lectureId: "lecture_a"
  });
  assert.equal(incomplete.body.error?.status, "FAILED_PRECONDITION", `counterpart attendance must wait until every active student is marked: ${JSON.stringify(incomplete.body)}`);

  await db.doc("attendance/attendance_b").set({
    student_id: "student_b", lecture_id: "lecture_a",
    university_id: "uni_a", specialization_id: "spec_a",
    major: "علوم الحاسوب", status: "absent", is_archived: false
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
