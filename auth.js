import "dotenv/config";
import crypto from "crypto";

// Default senders most team members get, plus their own personal address.
// e.g. asif@achswap.app -> [support, admin, asif@], but NOT sukanto@/hossain@.
// Support-restricted members (koushik@/rollins@) get [admin, own personal] only.
export const EMAIL_DOMAIN = (
  process.env.EMAIL_DOMAIN || "achswap.app"
).toLowerCase();
export const DEFAULT_SENDERS = [
  `support@${EMAIL_DOMAIN}`,
  `admin@${EMAIL_DOMAIN}`,
];

export function getAuthSecret() {
  return process.env.AUTH_SECRET || "";
}

// Strip surrounding single/double quotes (dotenv needs quotes when the
// password contains `#`, but Vercel dashboard values must NOT include them).
function unquote(v) {
  const s = String(v ?? "");
  if (s.length >= 2) {
    const f = s[0];
    const l = s[s.length - 1];
    if ((f === '"' && l === '"') || (f === "'" && l === "'"))
      return s.slice(1, -1);
  }
  return s;
}

// Users come ONLY from server-side env vars (never sent to the client).
// Set these in `.env` locally and in Vercel Dashboard -> Settings -> Environment Variables.
//
// Per-user inbox scope: most members get support + admin + personal.
// Koushik and Rollins get admin + personal ONLY (no support access).
// For TEAM_USERS_JSON, an entry is support-restricted when it sets
// `"allowSupport": false` (or `"support": false`), or when its optional
// `"inboxes"` list does not include `"support"`. Entries without any of
// those fields keep full support access.
function hasSupportAccess(entry) {
  if (!entry || typeof entry !== "object") return true;
  if (entry.allowSupport === false || entry.support === false) return false;
  if (Array.isArray(entry.inboxes))
    return entry.inboxes
      .map((v) => String(v).toLowerCase())
      .includes("support");
  return true;
}

export function getUsers() {
  if (process.env.TEAM_USERS_JSON) {
    try {
      const entries = JSON.parse(process.env.TEAM_USERS_JSON);
      if (!Array.isArray(entries)) return [];
      return entries
        .map((u) => ({
          email: String(u.email || "")
            .trim()
            .toLowerCase(),
          pass: String(u.password || ""),
          allowSupport: hasSupportAccess(u),
          resetVersion: String(
            u.passwordReset ?? u.resetVersion ?? u.passwordVersion ?? "",
          ).trim(),
        }))
        .filter(
          (u) =>
            u.pass &&
            u.email.endsWith(`@${EMAIL_DOMAIN}`) &&
            /^[^\s@]+@[^\s@]+$/.test(u.email),
        );
    } catch {
      return [];
    }
  }
  const legacy = (emailEnv, emailDefault, passEnv, allowSupport = true) => ({
    email: (process.env[emailEnv] || emailDefault).trim().toLowerCase(),
    pass: unquote(process.env[passEnv] || ""),
    allowSupport,
    resetVersion: "",
  });
  const users = [
    legacy("USER_HOSSAIN_EMAIL", "hossain@achswap.app", "USER_HOSSAIN_PASS"),
    legacy("USER_SUKANTO_EMAIL", "sukanto@achswap.app", "USER_SUKANTO_PASS"),
    legacy("USER_ASIF_EMAIL", "asif@achswap.app", "USER_ASIF_PASS"),
    // Admin-only: admin inbox + personal only, no support access.
    legacy(
      "USER_KOUSHIK_EMAIL",
      "koushik@achswap.app",
      "USER_KOUSHIK_PASS",
      false,
    ),
    legacy(
      "USER_ROLLINS_EMAIL",
      "rollins@achswap.app",
      "USER_ROLLINS_PASS",
      false,
    ),
  ];
  // Drop entries with no password configured so a missing env var = disabled login.
  return users.filter(
    (u) => u.email && u.pass && u.email.endsWith(`@${EMAIL_DOMAIN}`),
  );
}

export function getEnvUser(email) {
  const norm = String(email || "")
    .trim()
    .toLowerCase();
  if (!norm) return null;
  return getUsers().find((u) => safeEqual(u.email, norm)) || null;
}

// Optional ENV password reset config.
// Admins can reset a member's custom password in two ways without touching the DB:
//   1. Change that member's password in ENV (USER_*_PASS or TEAM_USERS_JSON).
//   2. Add the member to PASSWORD_RESET_USERS, e.g.:
//        PASSWORD_RESET_USERS=asif@achswap.app
//        PASSWORD_RESET_USERS=asif@achswap.app:2,john@achswap.app
//        PASSWORD_RESET_USERS=*:2
//      (or set "resetVersion": "2" on their TEAM_USERS_JSON entry).
// Any change to the ENV password or reset marker invalidates their saved DB
// custom password override and restores login via the ENV password.
export function getEnvResetMarker(email, envUser = null) {
  const norm = String(email || "")
    .trim()
    .toLowerCase();
  const parts = [];
  const user = envUser || getEnvUser(norm);
  if (user?.resetVersion) parts.push(`u:${user.resetVersion}`);
  const raw = unquote(process.env.PASSWORD_RESET_USERS || "").trim();
  if (raw) {
    let wildcard = "";
    let specific = "";
    for (const token of raw.split(/[,;\s]+/).filter(Boolean)) {
      const idx = token.indexOf(":");
      const target = (idx >= 0 ? token.slice(0, idx) : token)
        .trim()
        .toLowerCase();
      const version = (idx >= 0 ? token.slice(idx + 1) : "1").trim() || "1";
      if (target === "*") wildcard = version;
      else if (target === norm) specific = version;
    }
    if (wildcard) parts.push(`*:${wildcard}`);
    if (specific) parts.push(`e:${specific}`);
  }
  return parts.join("|");
}

export function getEnvPassMaterial(envUser) {
  if (!envUser) return "";
  return `${envUser.email}\0${envUser.pass}\0${getEnvResetMarker(envUser.email, envUser)}`;
}

// Short non-reversible tag of the user's current ENV password + reset marker,
// embedded into session tokens so changing a user's ENV password or triggering
// PASSWORD_RESET_USERS immediately invalidates their existing sessions.
export function getEnvAuthTag(email, envUser = null) {
  const secret = getAuthSecret();
  const user = envUser || getEnvUser(email);
  if (!secret || !user) return "";
  return crypto
    .createHmac("sha256", secret)
    .update(`env-tag-v1\0${getEnvPassMaterial(user)}`)
    .digest("base64url")
    .slice(0, 16);
}

export function getAllowedSendersForUser(email) {
  const norm = String(email || "")
    .trim()
    .toLowerCase();
  const user = getUsers().find((u) => u.email === norm);
  if (!user) return [];
  // Shared addresses + own personal address only.
  // Asif can use support/admin/asif@ but never sukanto@/hossain@, etc.
  // Support-restricted members (koushik@/rollins@) get admin + personal only.
  const senders =
    user.allowSupport === false
      ? [`admin@${EMAIL_DOMAIN}`]
      : [...DEFAULT_SENDERS];
  if (!senders.includes(norm)) senders.push(norm);
  return senders;
}

export function safeEqual(a, b) {
  const ab = Buffer.from(String(a), "utf8");
  const bb = Buffer.from(String(b), "utf8");
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashSecret(value) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16);
    crypto.scrypt(
      String(value),
      salt,
      SCRYPT_PARAMS.keylen,
      { N: SCRYPT_PARAMS.N, r: SCRYPT_PARAMS.r, p: SCRYPT_PARAMS.p },
      (err, derived) => {
        if (err) reject(err);
        else
          resolve(
            `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt.toString("hex")}$${derived.toString("hex")}`,
          );
      },
    );
  });
}

export function verifySecret(value, stored) {
  return new Promise((resolve) => {
    try {
      const parts = String(stored || "").split("$");
      if (parts.length !== 6 || parts[0] !== "scrypt") return resolve(false);
      const N = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p))
        return resolve(false);
      const salt = Buffer.from(parts[4], "hex");
      const expected = Buffer.from(parts[5], "hex");
      if (!salt.length || !expected.length) return resolve(false);
      crypto.scrypt(
        String(value),
        salt,
        expected.length,
        { N, r, p },
        (err, derived) => {
          if (err || derived.length !== expected.length) return resolve(false);
          resolve(crypto.timingSafeEqual(derived, expected));
        },
      );
    } catch {
      resolve(false);
    }
  });
}

// Synchronous ENV-only credential check (retained for tests / fallback).
// Production login uses verifyUserLogin(db, email, password) in profiles.js
// to honor optional per-user custom passwords and automatic ENV resets.
export function verifyCredentials(email, password) {
  const user = getEnvUser(email);
  if (!user) return null;
  if (!safeEqual(user.pass, String(password ?? ""))) return null;
  return { email: user.email, senders: getAllowedSendersForUser(user.email) };
}

// ---- Stateless signed session token (works on Vercel serverless) ----
// Format: base64url(payload) + "." + base64url(signature)
// payload = JSON { email, exp, tv, ef } ; signature = HMAC-SHA256(payload, AUTH_SECRET)
export const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
// Past the halfway mark a live session is handed a fresh token, so anyone who
// keeps using the mailbox is never signed out mid-week.
export const TOKEN_RENEW_AFTER_MS = TOKEN_TTL_MS / 2;

export function renewSessionToken(session) {
  if (!session?.email || !session.exp) return null;
  if (
    !session.needsUpgrade &&
    session.exp - Date.now() > TOKEN_RENEW_AFTER_MS
  )
    return null;
  return createSessionToken(session.email, {
    tokenVersion: session.tokenVersion ?? session.tv ?? 0,
  });
}

export function createSessionToken(email, options = {}) {
  const secret = getAuthSecret();
  if (!secret)
    throw new Error("Missing AUTH_SECRET. Set it in .env / Vercel env vars.");
  const norm = String(email).trim().toLowerCase();
  const envUser = getEnvUser(norm);
  const tv = Number.isInteger(options.tokenVersion) ? options.tokenVersion : 0;
  const payload = JSON.stringify({
    email: norm,
    exp: Date.now() + TOKEN_TTL_MS,
    tv,
    ...(envUser ? { ef: getEnvAuthTag(norm, envUser) } : {}),
  });
  const b64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", secret)
    .update(b64)
    .digest("base64url");
  return `${b64}.${sig}`;
}

export function verifySessionToken(token) {
  try {
    const secret = getAuthSecret();
    if (!secret || !token) return null;
    const parts = String(token).split(".");
    if (parts.length !== 2) return null;
    const [b64, sig] = parts;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(b64)
      .digest("base64url");
    if (!safeEqual(sig, expected)) return null;
    const payload = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    if (!payload.email || !payload.exp || Date.now() > payload.exp) return null;
    const email = String(payload.email).trim().toLowerCase();
    // Token is only valid if the user still exists in env.
    const envUser = getEnvUser(email);
    if (!envUser) return null;
    // If token carries an ENV password/reset tag, verify it still matches ENV.
    if (payload.ef !== undefined) {
      const currentTag = getEnvAuthTag(email, envUser);
      if (!currentTag || !safeEqual(payload.ef, currentTag)) return null;
    }
    const tv = Number.isInteger(payload.tv) ? payload.tv : 0;
    return {
      email,
      senders: getAllowedSendersForUser(email),
      exp: payload.exp,
      tv,
      tokenVersion: tv,
      needsUpgrade: payload.ef === undefined,
    };
  } catch {
    return null;
  }
}

export function getBearerToken(req) {
  // Express: req.headers.authorization | Vercel: req.headers.authorization
  const h = req.headers?.authorization || req.headers?.Authorization || "";
  const m = String(h).match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

export function requireAuth(req) {
  const session = verifySessionToken(getBearerToken(req));
  return session; // null = unauthorized
}
