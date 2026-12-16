const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/datastore";
let cachedToken = null;
let cachedUntil = 0;
let cachedIdentity = null;

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function encodeJson(value) {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}
function pemToDer(pem) {
  if (typeof pem !== "string" || !pem.startsWith("-----BEGIN PRIVATE KEY-----") ||
      !pem.trimEnd().endsWith("-----END PRIVATE KEY-----")) {
    throw new Error("Service account private key must be an unencrypted PKCS#8 PEM");
  }
  const normalizedPem = pem.replace(/\\n/g, "\n");
  const body = normalizedPem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  let binary;
  try { binary = atob(body); } catch { throw new Error("Service account private key is malformed"); }
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function parseServiceAccount(raw) {
  if (typeof raw !== "string" || !raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not configured");
  let account;
  try { account = JSON.parse(raw); } catch { throw new Error("Service account secret is not valid JSON"); }
  if (!account || typeof account.client_email !== "string" ||
      !/^[^@]+@[^@]+\\.iam\\.gserviceaccount\\.com$/.test(account.client_email) ||
      typeof account.private_key !== "string" ||
      typeof account.project_id !== "string" || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(account.project_id)) {
    throw new Error("Service account secret is missing valid required fields");
  }
  // Validate the key encoding before any outbound request.
  pemToDer(account.private_key);
  return account;
}

export async function getGoogleAccessToken(env, fetchImpl = fetch) {
  const account = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (account.project_id !== env.FIREBASE_PROJECT_ID) {
    throw new Error("Service account project does not match configured Firebase project");
  }
  const identity = account.client_email + "|" + account.project_id;
  if (cachedToken && cachedIdentity === identity && Date.now() < cachedUntil) return cachedToken;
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
  if (typeof payload.access_token !== "string" || !payload.access_token ||
      payload.token_type !== "Bearer" || !Number.isFinite(payload.expires_in) || payload.expires_in <= 0) {
    throw new Error("Google OAuth returned an invalid token response");
  }
  cachedToken = payload.access_token;
  cachedIdentity = identity;
  cachedUntil = Date.now() + Math.max(0, payload.expires_in - 60) * 1000;
  return cachedToken;
}

export async function firestoreRequest(env, path, options = {}, fetchImpl = fetch) {
  const account = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if (account.project_id !== env.FIREBASE_PROJECT_ID) {
    throw new Error("Service account project does not match configured Firebase project");
  }
  const database = env.FIRESTORE_DATABASE_ID;
  if (typeof database !== "string" || !/^[a-zA-Z0-9_-]+$/.test(database)) {
    throw new Error("FIRESTORE_DATABASE_ID is not configured or invalid");
  }
  if (typeof path !== "string" || !path.startsWith("/documents/") ||
      path.includes("..") || path.includes("://")) {
    throw new Error("Firestore path is invalid");
  }
  const token = await getGoogleAccessToken(env, fetchImpl);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/databases/${encodeURIComponent(database)}${path}`;
  const response = await fetchImpl(url, {
    ...options,
    headers: { ...(options.headers || {}), authorization: `Bearer ${token}`, "content-type": "application/json" }
  });
  const responseText = await response.text();
  let body = null;
  try { body = responseText ? JSON.parse(responseText) : null; }
  catch { body = { raw: responseText.slice(0, 500) }; }
  if (!response.ok) {
    const error = new Error(`Firestore request failed (${response.status})`);
    error.status = response.status;
    error.details = body;
    throw error;
  }
  return body;
}
