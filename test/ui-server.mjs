// Isolated local test server: fake identities, in-memory database, intercepted provider.
process.env.TURSO_DATABASE_URL = "file::memory:";
process.env.TURSO_AUTH_TOKEN = "";
process.env.AUTH_SECRET = "browser-test-only-secret";
process.env.TEAM_USERS_JSON = JSON.stringify([
  { email: "asif@achswap.app", password: "test-password" },
  { email: "john@achswap.app", password: "test-password" },
  { email: "koushik@achswap.app", password: "test-password", allowSupport: false },
]);
process.env.RESEND_API_KEY = "local-test-never-sent";
const originalFetch = globalThis.fetch;
const sent = new Map();
let sequence = 0;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith("https://api.resend.com/")) {
    if (init.method === "POST") {
      const key = init.headers["Idempotency-Key"];
      if (!sent.has(key)) sent.set(key, { id: `test-${++sequence}` });
      return Response.json(sent.get(key));
    }
    return Response.json({
      message_id: `<${url.split("/").at(-1)}@resend.test>`,
    });
  }
  return originalFetch(input, init);
};
const { getDatabase } = await import("../db.js");
const { migrate } = await import("../scripts/migrate.mjs");
const { seed, seedReply } = await import("./fixtures.js");
const db = getDatabase();
await migrate(db);
await seed(
  db,
  "support@achswap.app",
  "order",
  "A quick question about my swap",
  {
    text: "Hi AchSwap team,\n\nI submitted a swap yesterday and wanted to check on its status. The transaction is confirmed, but I’m not seeing the updated balance yet.\n\nCould you take a look when you have a moment?\n\nThanks so much,\nJane",
    date: "2026-09-02T10:30:00Z",
  },
);
await seed(
  db,
  "asif@achswap.app",
  "personal",
  "Notes for our next conversation",
  {
    text: "Hey Asif,\n\nHere are a few thoughts ahead of our call. It would be great to walk through the new experience together.\n\nTalk soon,\nAlex",
    date: "2026-09-02T09:20:00Z",
  },
);
await seed(db, "admin@achswap.app", "admin", "September workspace review", {
  text: "The monthly workspace review is ready. Please review the account settings with the team.",
  date: "2026-09-02T08:00:00Z",
});
await seed(db, "support@achswap.app", "feedback", "Loving the new experience", {
  text: "Just wanted to say the latest update feels really smooth. Keep it up!",
  date: "2026-09-01T17:45:00Z",
});
await seed(db, "support@achswap.app", "wallet", "Connecting a new wallet", {
  text: "Is it possible to connect a second wallet to my account?",
  date: "2026-09-01T14:00:00Z",
});
await seed(db, "john@achswap.app", "private", "John private note", {
  text: "This must never be visible to Asif.",
});
await seed(db, "support@achswap.app", "html", "An HTML message", {
  text: "",
  html: `<html><head><style>
    body { background:#f4f6f8; margin:0; }
    .cta { background:#003579; color:#fff; padding:12px 20px; display:inline-block; border-radius:8px; text-decoration:none; }
    @media only screen and (max-width: 600px) { .wrap { width:100% !important; } }
  </style></head>
  <body bgcolor="#f4f6f8">
    <script>alert(1)</script>
    <table class="wrap" width="600" align="center" style="background:#ffffff;padding:24px;border-radius:8px">
      <tr><td>
        <h1 style="color:#003579;font-size:22px">Hello from HTML.</h1>
        <p>Read the <a href="https://achswap.app/docs">docs</a> or continue.</p>
        <p><a class="cta" href="https://achswap.app/start">Get started</a></p>
        <p><a href="https://achswap.app"><img src="https://cdn.example/logo.png" width="120" height="40" alt="Logo"></a></p>
        <hr>
        <p style="color:#656d76;font-size:13px">AchSwap support</p>
      </td></tr>
    </table>
  </body></html>`,
  date: "2026-08-31T09:00:00Z",
});
await seed(db, "support@achswap.app", "team", "Team thread", {
  to: [{ address: "support@achswap.app" }, { address: "other@example.net" }],
  cc: [{ address: "cc@example.net" }],
  replyTo: [{ address: "jane@example.net" }],
  text: "Please include everyone on the reply.",
  date: "2026-08-30T09:00:00Z",
});
// A real-shaped Gmail reply: new text on top, the whole history quoted below,
// and an open-tracking pixel as its only "design".
await seed(db, "support@achswap.app", "badge", "Following up on the badge", {
  fromEmail: "austin@example.net",
  fromName: "Austin Newkirk",
  text: "Hi team,\n\nCould you check the badge on our profiles?\n\nThanks,\nAustin",
  date: "2026-09-10T09:00:00Z",
});
await seedReply(db, "support@achswap.app", "badge", "badge-reply", {
  fromEmail: "austin@example.net",
  fromName: "Austin Newkirk",
  subject: "Re: Following up on the badge",
  text: "Those badges are live now.\n\nThanks,\nAustin\n\nOn Thu, Sep 10, 2026 at 9:00 AM Austin Newkirk <austin@example.net>\nwrote:\n\n> Hi team,\n>\n> Could you check the badge on our profiles?\n>\n> Thanks,\n> Austin\n",
  html: `<div dir="ltr">Those badges are live now.<br><br>Thanks,<br>Austin<img src="https://cdn.example/pixel.png" width="1" height="1"></div><br><div class="gmail_quote gmail_quote_container"><div dir="ltr" class="gmail_attr">On Thu, Sep 10, 2026 at 9:00 AM Austin Newkirk &lt;austin@example.net&gt; wrote:<br></div><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">Hi team,<br>Could you check the badge on our profiles?</blockquote></div>`,
  date: "2026-09-10T10:00:00Z",
});
const { app } = await import("../app.js");
const port = Number(process.env.DEMO_PORT || 3031);
app.listen(port, "127.0.0.1", () => {
  console.log(`Isolated mailbox preview: http://127.0.0.1:${port}`);
  console.log(
    "Demo accounts (password: test-password): asif@achswap.app (full), john@achswap.app (full), koushik@achswap.app (admin-only)",
  );
});
