import {
  EMAIL_DOMAIN,
  createSessionToken,
  getAllowedSendersForUser,
  getEnvPassMaterial,
  getEnvUser,
  hashSecret,
  requireAuth,
  safeEqual,
  verifySecret,
} from "./auth.js";
import { MailError } from "./mailbox.js";

export const AVATAR_COLORS = [
  "",
  "blue",
  "indigo",
  "teal",
  "emerald",
  "amber",
  "rose",
  "purple",
];

const initializedDbs = new WeakSet();

export async function ensureProfilesTable(db) {
  if (initializedDbs.has(db)) return;
  await db.execute(`CREATE TABLE IF NOT EXISTS user_profiles (
    email TEXT PRIMARY KEY,
    display_name TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    signature TEXT NOT NULL DEFAULT '',
    auto_signature INTEGER NOT NULL DEFAULT 0 CHECK (auto_signature IN (0, 1)),
    avatar_color TEXT NOT NULL DEFAULT '',
    password_hash TEXT,
    env_pass_hash TEXT,
    password_changed_at TEXT,
    token_version INTEGER NOT NULL DEFAULT 0 CHECK (token_version >= 0),
    updated_at TEXT NOT NULL
  )`);
  initializedDbs.add(db);
}

export function defaultDisplayName(email) {
  const local = String(email || "").split("@")[0] || "Team";
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

async function getProfileRow(db, email) {
  await ensureProfilesTable(db);
  const res = await db.execute({
    sql: "SELECT * FROM user_profiles WHERE email = ?",
    args: [email],
  });
  return res.rows[0] || null;
}

async function isCustomPasswordActive(row, envUser) {
  if (!row?.password_hash || !row?.env_pass_hash || !envUser) return false;
  return verifySecret(getEnvPassMaterial(envUser), row.env_pass_hash);
}

function formatProfile(email, row, hasCustomPassword, envUser = null) {
  const senders = getAllowedSendersForUser(email);
  return {
    email,
    displayName: row?.display_name || defaultDisplayName(email),
    customDisplayName: row?.display_name || "",
    title: row?.title || "",
    signature: row?.signature || "",
    autoSignature: Boolean(Number(row?.auto_signature || 0)),
    avatarColor: row?.avatar_color || "",
    hasCustomPassword: Boolean(hasCustomPassword),
    passwordChangedAt: hasCustomPassword
      ? row?.password_changed_at || null
      : null,
    allowSupport:
      envUser?.allowSupport ?? senders.includes(`support@${EMAIL_DOMAIN}`),
    senders,
    updatedAt: row?.updated_at || null,
  };
}

// Authenticates email + password using optional per-user DB password override.
// - Before a user changes their password, their ENV password works as before.
// - Once they change their password, only the new custom password works.
// - If an admin changes their ENV password (or triggers PASSWORD_RESET_USERS /
//   resetVersion in ENV), the stored env_pass_hash no longer matches, so the
//   custom override is automatically invalidated and the ENV password works again.
export async function verifyUserLogin(db, email, password) {
  const envUser = getEnvUser(email);
  if (!envUser) return null;
  const candidate = String(password ?? "");
  const row = await getProfileRow(db, envUser.email);
  const customActive = await isCustomPasswordActive(row, envUser);
  if (customActive) {
    const ok = await verifySecret(candidate, row.password_hash);
    if (!ok) return null;
    const tokenVersion = Number(row.token_version || 0);
    return {
      email: envUser.email,
      senders: getAllowedSendersForUser(envUser.email),
      tokenVersion,
      passwordSource: "custom",
      profile: formatProfile(envUser.email, row, true, envUser),
    };
  }
  if (!safeEqual(envUser.pass, candidate)) return null;
  let tokenVersion = Number(row?.token_version || 0);
  const hadStaleCustom = Boolean(row?.password_hash);
  if (hadStaleCustom) {
    const now = new Date().toISOString();
    tokenVersion += 1;
    await db.execute({
      sql: `UPDATE user_profiles
            SET password_hash = NULL,
                env_pass_hash = NULL,
                password_changed_at = NULL,
                token_version = ?,
                updated_at = ?
            WHERE email = ?`,
      args: [tokenVersion, now, envUser.email],
    });
  }
  return {
    email: envUser.email,
    senders: getAllowedSendersForUser(envUser.email),
    tokenVersion,
    passwordSource: "env",
    wasReset: hadStaleCustom,
    profile: formatProfile(envUser.email, row, false, envUser),
  };
}

// Verifies the session token cryptographically + against ENV + against the
// DB token_version so password changes immediately revoke other sessions.
export async function verifyUserSession(db, req) {
  const session = requireAuth(req);
  if (!session) return null;
  const row = await getProfileRow(db, session.email);
  const dbVersion = Number(row?.token_version || 0);
  if (session.tv !== dbVersion) return null;
  return {
    ...session,
    tokenVersion: dbVersion,
  };
}

export async function getUserProfile(db, email) {
  const envUser = getEnvUser(email);
  if (!envUser) throw new MailError(401, "Account is not available.");
  const row = await getProfileRow(db, envUser.email);
  const customActive = await isCustomPasswordActive(row, envUser);
  return formatProfile(envUser.email, row, customActive, envUser);
}

function cleanSingleLine(value, maxLen, fieldLabel) {
  const text = String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length > maxLen)
    throw new MailError(
      400,
      `${fieldLabel} must be ${maxLen} characters or fewer.`,
    );
  return text;
}

export async function updateUserProfile(db, user, input = {}) {
  const envUser = getEnvUser(user.email);
  if (!envUser) throw new MailError(401, "Account is not available.");
  const existing = await getProfileRow(db, envUser.email);
  const displayName =
    input.displayName !== undefined
      ? cleanSingleLine(input.displayName, 80, "Display name")
      : existing?.display_name || "";
  const title =
    input.title !== undefined
      ? cleanSingleLine(input.title, 80, "Role / title")
      : existing?.title || "";
  const signature =
    input.signature !== undefined
      ? String(input.signature ?? "")
          .replace(/\r\n/g, "\n")
          .trim()
      : existing?.signature || "";
  if (signature.length > 1000)
    throw new MailError(
      400,
      "Email signature must be 1,000 characters or fewer.",
    );
  const autoSignature =
    input.autoSignature !== undefined
      ? input.autoSignature
        ? 1
        : 0
      : Number(existing?.auto_signature || 0);
  const avatarColor =
    input.avatarColor !== undefined
      ? String(input.avatarColor ?? "")
          .trim()
          .toLowerCase()
      : existing?.avatar_color || "";
  if (!AVATAR_COLORS.includes(avatarColor))
    throw new MailError(400, "Choose a valid avatar color.");
  const now = new Date().toISOString();
  await ensureProfilesTable(db);
  await db.execute({
    sql: `INSERT INTO user_profiles (email, display_name, title, signature, auto_signature, avatar_color, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(email) DO UPDATE SET
            display_name = excluded.display_name,
            title = excluded.title,
            signature = excluded.signature,
            auto_signature = excluded.auto_signature,
            avatar_color = excluded.avatar_color,
            updated_at = excluded.updated_at`,
    args: [
      envUser.email,
      displayName,
      title,
      signature,
      autoSignature,
      avatarColor,
      now,
    ],
  });
  const updated = await getProfileRow(db, envUser.email);
  const customActive = await isCustomPasswordActive(updated, envUser);
  return { profile: formatProfile(envUser.email, updated, customActive, envUser) };
}

export async function changeUserPassword(db, user, input = {}) {
  const envUser = getEnvUser(user.email);
  if (!envUser) throw new MailError(401, "Account is not available.");
  const currentPassword = String(input.currentPassword ?? "");
  const newPassword = String(input.newPassword ?? "");
  const confirmPassword =
    input.confirmPassword === undefined ? null : String(input.confirmPassword);
  if (!currentPassword)
    throw new MailError(400, "Enter your current password.");
  if (newPassword.length < 8)
    throw new MailError(400, "New password must be at least 8 characters.");
  if (newPassword.length > 128)
    throw new MailError(400, "New password must be 128 characters or fewer.");
  if (!newPassword.trim())
    throw new MailError(400, "New password cannot be only spaces.");
  if (confirmPassword !== null && newPassword !== confirmPassword)
    throw new MailError(400, "New password and confirmation do not match.");

  const row = await getProfileRow(db, envUser.email);
  const customActive = await isCustomPasswordActive(row, envUser);
  const currentOk = customActive
    ? await verifySecret(currentPassword, row.password_hash)
    : safeEqual(envUser.pass, currentPassword);
  if (!currentOk)
    throw new MailError(400, "Current password is incorrect.");
  if (safeEqual(currentPassword, newPassword))
    throw new MailError(
      400,
      "Choose a new password that is different from your current password.",
    );

  const [passwordHash, envPassHash] = await Promise.all([
    hashSecret(newPassword),
    hashSecret(getEnvPassMaterial(envUser)),
  ]);
  const now = new Date().toISOString();
  const nextVersion = Number(row?.token_version || 0) + 1;
  await ensureProfilesTable(db);
  await db.execute({
    sql: `INSERT INTO user_profiles (email, password_hash, env_pass_hash, password_changed_at, token_version, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(email) DO UPDATE SET
            password_hash = excluded.password_hash,
            env_pass_hash = excluded.env_pass_hash,
            password_changed_at = excluded.password_changed_at,
            token_version = excluded.token_version,
            updated_at = excluded.updated_at`,
    args: [envUser.email, passwordHash, envPassHash, now, nextVersion, now],
  });
  const updated = await getProfileRow(db, envUser.email);
  const token = createSessionToken(envUser.email, {
    tokenVersion: nextVersion,
  });
  return {
    token,
    profile: formatProfile(envUser.email, updated, true, envUser),
  };
}
