import { requireAuth, renewSessionToken } from "../auth.js";
import { getDatabase } from "../db.js";
import { getUserProfile, verifyUserSession } from "../profiles.js";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }
  if (!requireAuth(req)) {
    return res.status(401).json({ error: "Unauthorized. Please log in." });
  }
  try {
    const db = getDatabase();
    const session = await verifyUserSession(db, req);
    if (!session) {
      return res.status(401).json({ error: "Unauthorized. Please log in." });
    }
    const profile = await getUserProfile(db, session.email);
    // Hand back a fresh token once the current one is past half its life (or
    // needs upgrading to include the ENV tag), so active sessions roll forward.
    const token = renewSessionToken(session);
    return res.status(200).json({
      ok: true,
      user: {
        email: session.email,
        senders: session.senders,
        profile,
      },
      ...(token ? { token } : {}),
    });
  } catch {
    return res
      .status(503)
      .json({ error: "Mailbox service is temporarily unavailable." });
  }
}
