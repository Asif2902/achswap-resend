import crypto from "node:crypto";
import { requireAuth } from "./auth.js";
import { getDatabase } from "./db.js";
import { MailError } from "./mailbox.js";
import { verifyUserSession } from "./profiles.js";

export function authenticated(methods, operation) {
  const allowedMethods = Array.isArray(methods) ? methods : [methods];
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!allowedMethods.includes(req.method)) {
      res.setHeader("Allow", allowedMethods.join(", "));
      return res.status(405).json({ error: "Method not allowed." });
    }
    // Fast-fail missing/forged/expired/ENV-reset tokens before hitting DB.
    if (!requireAuth(req))
      return res.status(401).json({ error: "Please log in to continue." });
    try {
      const db = getDatabase();
      const user = await verifyUserSession(db, req);
      if (!user)
        return res.status(401).json({ error: "Please log in to continue." });
      let body = req.body || {};
      if (typeof body === "string") {
        try {
          body = JSON.parse(body);
        } catch {
          throw new MailError(400, "Invalid JSON.");
        }
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new MailError(400, "Invalid request.");
      const result = await operation(db, user, body, req.query || {}, req);
      return res.status(200).json({ ok: true, ...result });
    } catch (error) {
      if (error instanceof MailError)
        return res.status(error.status).json({ error: error.message });
      const incident = crypto.randomUUID();
      console.error(
        JSON.stringify({
          event: "mail_api_failed",
          incident,
          message: error?.message || String(error),
          code: error?.code,
          stack: error?.stack?.split("\n").slice(0, 5).join("\n"),
        }),
      );
      return res.status(503).json({
        error:
          "Mailbox service is unavailable. Your send may already be saved; retry the same request.",
        incident,
      });
    }
  };
}
