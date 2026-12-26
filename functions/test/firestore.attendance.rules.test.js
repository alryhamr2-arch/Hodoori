import { readFile } from "node:fs/promises";
import { before, after, test } from "node:test";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";

const projectId = "demo-hodoori";
const databaseId = "ai-studio-hodoori-3dfdcb8c-547e-49de-90f0-56e552739641";
const adminUid = "platform-admin-test";
const lectureId = "lecture-test";
let testEnv;

before(async () => {
  const rules = await readFile(new URL("../../firestore.rules", import.meta.url), "utf8");
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules, host: "127.0.0.1", port: 8080, databaseId }
  });
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "lectures", lectureId), {
      university_id: "bahri", specialization_id: "accounting",
      major: "المحاسبة", is_active: true, is_archived: false
    });
    for (const studentId of ["student-present", "student-absent", "student-cross-scope", "student-unauthorized"]) {
      await setDoc(doc(db, "students", studentId), {
        university_id: "bahri", specialization_id: "accounting",
        college_id: "business", major: "المحاسبة", batch: "2026",
        is_active: true, is_archived: false
      });
    }
  });
});

after(async () => {
  await testEnv?.cleanup();
});

function manualAttendance(db, uid, studentId, status, overrides = {}) {
  return setDoc(doc(db, "attendance", `${lectureId}_${studentId}`), {
    student_id: studentId,
    student_name: "Test Student",
    university_number: "TEST-001",
    major: "المحاسبة",
    batch: "2026",
    university_id: "bahri",
    specialization_id: "accounting",
    college_id: "business",
    lecture_id: lectureId,
    lecture_title: "Test Lecture",
    lecture_date: "2026-12-26",
    source: "manual",
    status,
    is_archived: false,
    recorded_by: uid,
    attended_at: serverTimestamp(),
    ...overrides
  });
}

test("platform admin can manually record present and absent within the same tenant", async () => {
  const db = testEnv.authenticatedContext(adminUid, {
    email: "omerabdelmoniem511@gmail.com",
    email_verified: true
  }).firestore();

  await assertSucceeds(manualAttendance(db, adminUid, "student-present", "present"));
  await assertSucceeds(manualAttendance(db, adminUid, "student-absent", "absent"));
});

test("ordinary verified student cannot create manual attendance", async () => {
  const uid = "ordinary-student";
  const db = testEnv.authenticatedContext(uid, {
    email: "student@example.test",
    email_verified: true
  }).firestore();

  await assertFails(manualAttendance(db, uid, "student-unauthorized", "present"));
});

test("platform admin cannot manually record attendance across specialization scope", async () => {
  const db = testEnv.authenticatedContext(adminUid, {
    email: "omerabdelmoniem511@gmail.com",
    email_verified: true
  }).firestore();

  await assertFails(manualAttendance(db, adminUid, "student-cross-scope", "present", {
    specialization_id: "different-specialization"
  }));
});
