import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = {
  FIREBASE_PROJECT_ID: "hodoori-4f344",
  ALLOWED_ORIGINS: "https://alryhamr2-arch.github.io"
};

test("health endpoint identifies scaffold and is not production ready", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.service, "hodoori-api");
  assert.equal(body.production_ready, false);
});

test("rejects unapproved browser origins", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health", {
    headers: { origin: "https://evil.example" }
  }), env);
  assert.equal(response.status, 403);
});

test("session endpoint requires a Firebase bearer token", async () => {
  const response = await worker.fetch(new Request("https://worker.test/v1/session"), env);
  assert.equal(response.status, 401);
});

test("sensitive operations remain disabled rather than pretending to succeed", async () => {
  const response = await worker.fetch(new Request("https://worker.test/v1/head-appointments/finalize", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  }), env);
  assert.equal(response.status, 401);
});
