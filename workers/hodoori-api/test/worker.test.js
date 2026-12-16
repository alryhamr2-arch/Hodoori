import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = {
  FIREBASE_PROJECT_ID: "hodoori-4f344",
  ALLOWED_ORIGINS: "https://alryhamr2-arch.github.io"
};
const allowedOrigin = "https://alryhamr2-arch.github.io";
const protectedRoutes = [
  "/v1/head-appointments/review",
  "/v1/head-appointments/finalize",
  "/v1/students/verify-gender",
  "/v1/attendance/counterpart"
];

test("health endpoint explicitly reports that privileged operations are not production ready", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.service, "hodoori-api");
  assert.equal(body.status, "scaffold");
  assert.equal(body.production_ready, false);
});

test("allows CORS only for the configured GitHub Pages origin", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health", {
    headers: { origin: allowedOrigin }
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), allowedOrigin);
});

test("rejects unapproved browser origins", async () => {
  const response = await worker.fetch(new Request("https://worker.test/health", {
    headers: { origin: "https://evil.example" }
  }), env);
  assert.equal(response.status, 403);
});

test("answers allowed CORS preflight without exposing credentials", async () => {
  const response = await worker.fetch(new Request("https://worker.test/v1/session", {
    method: "OPTIONS",
    headers: { origin: allowedOrigin, "access-control-request-method": "GET" }
  }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), allowedOrigin);
  assert.equal(response.headers.get("access-control-allow-credentials"), null);
});

test("session endpoint requires a Firebase bearer token", async () => {
  const response = await worker.fetch(new Request("https://worker.test/v1/session"), env);
  assert.equal(response.status, 401);
});

for (const route of protectedRoutes) {
  test(`protected route ${route} rejects requests without a bearer token`, async () => {
    const response = await worker.fetch(new Request(`https://worker.test${route}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: allowedOrigin },
      body: "{}"
    }), env);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "unauthorized" });
  });
}

test("unknown API paths return 404", async () => {
  const response = await worker.fetch(new Request("https://worker.test/v1/not-a-route"), env);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: "not_found" });
});
