const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/datastore";
let cachedToken = null;
let cachedUntil = 0;

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function encodeJson(value) {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}
function pemToDer(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function parseServiceAccount(raw) {
  if (typeof raw !== "string" || !raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not configured");
  let account;
  try { account = JSON.parse(raw); } catch { throw new Error("Service account secret is not valid JSON"); }
  if (typeof account.client_email !== "string" ||
      !account.client_email.endsWith(".iam.gserviceaccount.com") ||
      typeof account.private_key !== "string" ||
      typeof account.project_id !== "string") {
    throw new Error("Service account secret is missing required fields");
  }
  return account;
}

export async function getGoogleAccessToken(env, fetchImpl = fetch) {
  if (cachedToken && Date.now() < cachedUntil) return cachedToken;
  const account = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    encodeJson({ alg: "RS256", typ: "JWT" }),
    encodeJson({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })
  ].join(".");
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToDer(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + base64url(new Uint8Array(signature));
  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion
    })
  });
  if (!response.ok) throw new Error("Google OAuth token exchange failed");
  const payload = await response.json();
  if (typeof payload.access_token !== "string" || !Number.isFinite(payload.expires_in)) {
    throw new Error("Google OAuth returned an invalid token response");
  }
  cachedToken = payload.access_token;
  cachedUntil = Date.now() + Math.max(0, payload.expires_in - 60) * 1000;
  return cachedToken;
}

export async function firestoreRequest(env, path, options = {}, fetchImpl = fetch) {
  const account = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (account.project_id !== env.FIREBASE_PROJECT_ID) {
    throw new Error("Service account project does not match configured Firebase project");
  }
  const database = env.FIRESTORE_DATABASE_ID;
  if (typeof database !== "string" || !database) throw new Error("FIRESTORE_DATABASE_ID is not configured");
  const token = await getGoogleAccessToken(env, fetchImpl);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/databases/${encodeURIComponent(database)}${path}`;
  const response = await fetchImpl(url, {
    ...options,
    headers: { ...(options.headers || {}), authorization: `Bearer ${token}`, "content-type": "application/json" }
  });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 500) }; }
  if (!response.ok) {
    const error = new Error(`Firestore request failed (${response.status})`);
    error.status = response.status;
    error.details = body;
    throw error;
  }
  return body;
}
