const GOOGLE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const REQUIRED_ACTIONS = new Set([
  "/v1/head-appointments/review",
  "/v1/head-appointments/finalize",
  "/v1/students/verify-gender",
  "/v1/attendance/counterpart"
]);
let jwksCache = null;
let jwksExpiresAt = 0;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}
function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    "access-control-max-age": "600",
    "vary": "Origin"
  };
}
async function getJwks(forceRefresh = false) {
  if (!forceRefresh && jwksCache && Date.now() < jwksExpiresAt) return jwksCache;
  const response = await fetch(GOOGLE_JWKS_URL, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Firebase signing keys unavailable");
  const body = await response.json();
  if (!Array.isArray(body.keys) || body.keys.length === 0) throw new Error("Invalid Firebase signing keys");
  jwksCache = body.keys;
  jwksExpiresAt = Date.now() + 30 * 60 * 1000;
  return jwksCache;
}
function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Malformed token encoding");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function decodeJsonPart(value) {
  const parsed = JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Malformed token claims");
  return parsed;
}
async function verifyFirebaseIdToken(token, projectId) {
  if (typeof projectId !== "string" || !projectId ||
      typeof token !== "string" || token.length > 10000) throw new Error("Missing or invalid bearer token");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed bearer token");
  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    throw new Error("Unsupported token signature");
  }
  let keys = await getJwks();
  let jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && key.use === "sig" && key.n && key.e);
  // Google rotates signing keys. Refresh once before rejecting a token with a new key id.
  if (!jwk) {
    keys = await getJwks(true);
    jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA" && key.use === "sig" && key.n && key.e);
  }
  if (!jwk) throw new Error("Unknown token signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const signature = decodeBase64Url(parts[2]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signed);
  const now = Math.floor(Date.now() / 1000);
  if (!valid || claims.iss !== `https://securetoken.google.com/${projectId}` ||
      claims.aud !== projectId || typeof claims.sub !== "string" || !claims.sub ||
      claims.sub.length > 128 || typeof claims.exp !== "number" || claims.exp <= now ||
      typeof claims.iat !== "number" || claims.iat > now + 60 || claims.iat > claims.exp ||
      typeof claims.auth_time !== "number" || claims.auth_time > now + 60 ||
      (claims.nbf !== undefined && (typeof claims.nbf !== "number" || claims.nbf > now)) ||
      claims.email_verified !== true) {
    throw new Error("Firebase ID token rejected");
  }
  return { uid: claims.sub, email: typeof claims.email === "string" ? claims.email.toLowerCase() : "" };
}
function bearer(request) {
  const value = request.headers.get("authorization") || "";
  const match = value.match(/^Bearer ([^\\s]+)$/i);
  if (!match) throw new Error("Bearer token required");
  return match[1];
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin");
    const cors = corsHeaders(origin, env);
    if (origin && Object.keys(cors).length === 0) return json({ error: "origin_not_allowed" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ service: "hodoori-api", status: "scaffold", production_ready: false }, 200, cors);
    }
    if (REQUIRED_ACTIONS.has(url.pathname) && request.method === "POST") {
      try {
        await verifyFirebaseIdToken(bearer(request), env.FIREBASE_PROJECT_ID);
        return json({ error: "not_implemented", message: "This action is not enabled until the secure Firestore handler is deployed." }, 501, cors);
      } catch {
        return json({ error: "unauthorized" }, 401, cors);
      }
    }
    if (url.pathname === "/v1/session" && request.method === "GET") {
      try {
        const actor = await verifyFirebaseIdToken(bearer(request), env.FIREBASE_PROJECT_ID);
        return json({ authenticated: true, uid: actor.uid }, 200, cors);
      } catch {
        return json({ error: "unauthorized" }, 401, cors);
      }
    }
    return json({ error: "not_found" }, 404, cors);
  }
};
