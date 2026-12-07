import { requireAuth, getAllowedSendersForUser } from "../auth.js";
import { getDatabase } from "../db.js";
import { verifyUserSession } from "../profiles.js";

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
    const session = await verifyUserSession(getDatabase(), req);
    if (!session) {
      return res.status(401).json({ error: "Unauthorized. Please log in." });
    }
    return res
      .status(200)
      .json({ senders: getAllowedSendersForUser(session.email) });
  } catch {
    return res
      .status(503)
      .json({ error: "Mailbox service is temporarily unavailable." });
  }
}
