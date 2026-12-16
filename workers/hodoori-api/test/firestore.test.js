import test from "node:test";
import assert from "node:assert/strict";
import { getGoogleAccessToken, firestoreRequest } from "../src/firestore.js";

test("service-account OAuth fails closed when secret is absent", async () => {
  await assert.rejects(() => getGoogleAccessToken({}), /FIREBASE_SERVICE_ACCOUNT_JSON is not configured/);
});

test("service-account OAuth rejects malformed JSON", async () => {
  await assert.rejects(() => getGoogleAccessToken({ FIREBASE_SERVICE_ACCOUNT_JSON: "not-json" }), /not valid JSON/);
});

test("Firestore transport rejects a project mismatch before making network requests", async () => {
  let called = false;
  const env = {
    FIREBASE_PROJECT_ID: "hodoori-4f344",
    FIRESTORE_DATABASE_ID: "ai-studio-hodoori-3dfdcb8c-547e-49de-90f0-56e552739641",
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      project_id: "different-project",
      client_email: "worker@different-project.iam.gserviceaccount.com",
      private_key: "not-used"
    })
  };
  await assert.rejects(() => firestoreRequest(env, "/documents/profiles/test", {}, async () => {
    called = true;
    throw new Error("network must not be called");
  }), /project does not match/);
  assert.equal(called, false);
});
