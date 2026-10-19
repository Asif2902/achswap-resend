import { test, expect } from "@playwright/test";
async function login(page) {
  await page.goto("/");
  await page.getByLabel("Email address").fill("asif@achswap.app");
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("#workspace")).toBeVisible();
  await expect(page.locator(".conversation").first()).toBeVisible();
}
test("filters isolate personal mail; support reply uses support and is persisted", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  await expect(page.getByText("John private note")).toHaveCount(0);
  await page.locator("[data-inbox=personal]").click();
  await expect(page.locator(".conversation")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Notes for our next conversation — Personal" })
    .click();
  await page
    .getByRole("button", { name: /Reply from asif@achswap.app/ })
    .click();
  await expect(page.locator(".reply-head")).toContainText("asif@achswap.app");
  await page.locator("[data-inbox=support]").click();
  await page
    .getByRole("button", { name: "A quick question about my swap — Support" })
    .click();
  await page
    .getByRole("button", { name: /Reply from support@achswap.app/ })
    .click();
  await expect(page.locator(".reply-head")).toContainText(
    "support@achswap.app",
  );
  await page
    .getByLabel("Reply message")
    .fill("Thanks Jane. We’re checking on this for you.");
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.locator("#reader .message-body").last()).toContainText(
    "Thanks Jane. We’re checking on this for you.",
  );
  await expect(page.locator(".message-status").last()).toContainText("Sent");
  await page.screenshot({
    path: "test-results/desktop-mailbox.png",
    fullPage: true,
  });
  await page.reload();
  await expect(page.locator("#workspace")).toBeVisible();
  await page
    .getByRole("button", { name: "A quick question about my swap — Support" })
    .click();
  await expect(page.locator("#reader .message-body").last()).toContainText(
    "Thanks Jane. We’re checking on this for you.",
  );
  expect(errors).toEqual([]);
});
test("new personal message appears in Sent and cannot impersonate another member", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("button", { name: "New message", exact: true }).click();
  await expect(page.locator("#compose-from option")).toHaveCount(3);
  await expect(page.locator("#compose-from")).toHaveValue("asif@achswap.app");
  await page.locator("#compose-to").fill("friend@example.net");
  await page.locator("#compose-subject").fill("A personal follow-up");
  await page.locator("#compose-body").fill("Hello from my personal inbox.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#composer")).not.toBeVisible();
  await expect(page.locator(".reader-head")).toContainText("asif@achswap.app");
  await page.locator("[data-view=sent]").click();
  await expect(
    page.getByRole("button", { name: "A personal follow-up — Personal" }),
  ).toBeVisible();
});
test("HTML email renders buttons, images and layout without running scripts", async ({
  page,
}) => {
  const errors = [];
  const dialogs = [];
  const pixel = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=",
    "base64",
  );
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    dialog.dismiss();
  });
  await page.route(/https:\/\/cdn\.example\//, (route) =>
    route.fulfill({ contentType: "image/png", body: pixel }),
  );
  await login(page);
  await page.getByRole("button", { name: "An HTML message — Support" }).click();
  const frame = page
    .locator(".message-body.is-html")
    .first()
    .frameLocator("iframe");
  await expect(frame.locator("body")).toContainText("Hello from HTML.");
  await expect(frame.locator('a[data-email-role="button"]')).toHaveText(
    "Get started",
  );
  await expect(frame.locator('a[data-email-role="link"]')).toContainText(
    "docs",
  );
  await expect(frame.locator("img")).toHaveAttribute(
    "src",
    "https://cdn.example/logo.png",
  );
  await expect(frame.locator("table")).toBeVisible();
  expect(errors).toEqual([]);
  expect(dialogs).toEqual([]);
});
test("compose CC/BCC and HTML are sent to the API", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "New message", exact: true }).click();
  await page.locator("#compose-to").fill("friend@example.net");
  await page.getByRole("button", { name: "Cc", exact: true }).click();
  await page.locator("#compose-cc").fill("cc@example.net");
  await page.getByRole("button", { name: "Bcc", exact: true }).click();
  await page.locator("#compose-bcc").fill("secret@example.net");
  await page.locator("#compose-subject").fill("Styled hello");
  await page.locator("#compose-body").fill("Hello with a button");
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator("#compose-preview")).toContainText(
    "Hello with a button",
  );
  const pending = page.waitForRequest("**/api/send");
  await page.getByRole("button", { name: "Send message" }).click();
  const payload = (await pending).postDataJSON();
  expect(payload.to).toContain("friend@example.net");
  expect(payload.cc).toContain("cc@example.net");
  expect(payload.bcc).toContain("secret@example.net");
  expect(payload.html).toMatch(/Hello with a button/);
  await expect(page.locator("#composer")).not.toBeVisible();
  await expect(page.locator(".message-addresses").last()).toContainText(
    "Cc: cc@example.net",
  );
  await expect(page.locator(".message-addresses").last()).toContainText(
    "Bcc: secret@example.net",
  );
});
test("reply all prefills recipients and omits the current inbox", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("button", { name: "Team thread — Support" }).click();
  await page.getByRole("button", { name: "Reply all" }).first().click();
  await expect(page.locator("#reply-to")).toHaveValue(
    "jane@example.net, other@example.net",
  );
  await expect(page.locator("#reply-cc")).toHaveValue("cc@example.net");
  await expect(page.locator("#reply-to")).not.toHaveValue(
    "support@achswap.app",
  );
  await expect(page.locator("#reply-cc")).not.toHaveValue(
    "support@achswap.app",
  );
  await page.getByLabel("Reply message").fill("Looping everyone in.");
  const pending = page.waitForRequest("**/api/send");
  await page.getByRole("button", { name: "Send reply" }).click();
  const payload = (await pending).postDataJSON();
  expect(payload.mode).toBe("replyAll");
  expect(payload.to).toContain("jane@example.net");
  expect(payload.to).toContain("other@example.net");
  expect(payload.cc).toContain("cc@example.net");
  expect(payload.message).toMatch(/Looping everyone in/);
});
test("mobile mailbox, reader and composer fit the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.locator("[data-inbox=admin]").click();
  await page
    .getByRole("button", { name: "September workspace review — Admin" })
    .click();
  await page
    .getByRole("button", { name: /Reply from admin@achswap.app/ })
    .click();
  await expect(
    page.getByRole("button", { name: "Back to conversations" }),
  ).toBeVisible();
  await expect(page.locator(".reply-head")).toContainText("admin@achswap.app");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/mobile-mailbox.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Back to conversations" }).click();
  await expect(page.locator(".list-pane")).toBeVisible();
  await page.getByRole("button", { name: "New message", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "New message" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Send message" }),
  ).toBeInViewport();
  await page.locator("#compose-body").fill("An unsent mobile draft.");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Close new message" }).click();
  await expect(page.locator("#compose-body")).toHaveText(
    "An unsent mobile draft.",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Close new message" }).click();
  await expect(page.locator("#composer")).not.toBeVisible();
});

test("mailbox panes and composer stay usable across phone, tablet and desktop widths", async ({
  page,
}) => {
  await login(page);
  for (const width of [320, 390, 680, 768, 960, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator("[data-inbox=all]").click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator("[data-inbox=admin]")).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Sign out" }).filter({ visible: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "An HTML message — Support" })
      .click();
    await page
      .getByRole("button", { name: /Reply from support@achswap.app/ })
      .click();
    await page
      .getByRole("button", { name: "Send reply" })
      .scrollIntoViewIfNeeded();
    await expect(
      page.getByRole("button", { name: "Send reply" }),
    ).toBeInViewport();
    expect(
      await page
        .locator("#reader")
        .evaluate((reader) => reader.scrollWidth <= reader.clientWidth),
    ).toBe(true);
    await page
      .getByRole("button", { name: "New message", exact: true })
      .click();
    expect(
      await page
        .locator("#composer")
        .evaluate((composer) => composer.scrollWidth <= composer.clientWidth),
    ).toBe(true);
    await expect(
      page.getByRole("button", { name: "Send message" }),
    ).toBeInViewport();
    await page.getByRole("button", { name: "Close new message" }).click();
    if (width <= 960) {
      await page.getByRole("button", { name: "Back to conversations" }).click();
    }
  }
});
test("forward sends to new recipients with the original HTML quoted", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("button", { name: "An HTML message — Support" }).click();
  await page.getByRole("button", { name: "Forward" }).first().click();
  await expect(page.locator("#reply-to")).toHaveValue("");
  await expect(page.locator("#reply-subject")).toHaveValue(
    "Fwd: An HTML message",
  );
  await page.locator("#reply-to").fill("new@example.net");
  await page.getByRole("button", { name: "Bcc", exact: true }).click();
  await page.locator("#reply-bcc").fill("hidden@example.net");
  const pending = page.waitForRequest("**/api/send");
  await page.getByRole("button", { name: "Send reply" }).click();
  const payload = (await pending).postDataJSON();
  expect(payload.mode).toBe("forward");
  expect(payload.to).toContain("new@example.net");
  expect(payload.bcc).toContain("hidden@example.net");
  expect(payload.message).toMatch(/Forwarded message/);
  expect(payload.message).toMatch(/Hello from HTML/);
  await expect(page.locator("#reader .message-status").last()).toContainText(
    "Sent",
  );
  await expect(page.locator("#reader")).toContainText("Forwarded message");
});
test("API requires auth and denies direct requests to a different personal inbox", async ({
  page,
  request,
}) => {
  expect((await request.get("/api/conversations")).status()).toBe(401);
  await login(page);
  const result = await page.evaluate(async () => {
    const response = await fetch("/api/conversation?id=private", {
      headers: {
        Authorization: `Bearer ${localStorage.getItem("achswap_token")}`,
      },
    });
    return response.status;
  });
  expect(result).toBe(404);
});
test("the session is shared by every tab and survives a sign-out elsewhere", async ({
  page,
}) => {
  await login(page);
  const second = await page.context().newPage();
  await second.goto("/");
  await expect(second.locator("#workspace")).toBeVisible();
  await expect(second.locator("#login")).toBeHidden();
  await expect(second.locator("#user-email")).toHaveText("asif@achswap.app");
  // Signing out in one tab must sign the other out too.
  await second
    .getByRole("button", { name: "Sign out" })
    .filter({ visible: true })
    .click();
  await expect(second.locator("#login")).toBeVisible();
  await expect(page.locator("#login")).toBeVisible();
  await expect(page.locator("#workspace")).toBeHidden();
  // And signing back in brings the idle tab along.
  await second.getByLabel("Email address").fill("asif@achswap.app");
  await second.getByLabel("Password", { exact: true }).fill("test-password");
  await second.getByRole("button", { name: "Sign in" }).click();
  await expect(second.locator("#workspace")).toBeVisible();
  await expect(page.locator("#workspace")).toBeVisible();
  await second.close();
});
test("a quoted reply shows only the new text, with the history folded away", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  await page
    .getByRole("button", { name: "Following up on the badge — Support" })
    .click();
  const cards = page.locator("#reader .message-card");
  await expect(cards).toHaveCount(2);
  // Unseen messages are called out, and the thread opens on the first of them.
  await expect(cards.last().locator(".pill-new")).toHaveText("New");
  const body = cards.last().locator(".message-body");
  await expect(body).toContainText("Those badges are live now.");
  await expect(body).not.toContainText("Could you check the badge");
  // Nothing is lost: the quote is one click away.
  const quote = cards.last().locator(".message-quote");
  await expect(quote).toBeHidden();
  await page.getByRole("button", { name: "Show quoted text" }).click();
  await expect(quote).toBeVisible();
  await expect(quote).toContainText("> Could you check the badge");
  await page.getByRole("button", { name: "Hide quoted text" }).click();
  await expect(quote).toBeHidden();
  // A tracking pixel is not a design, so the reply is themed text and the
  // sender's own HTML stays available behind a toggle.
  await expect(body.locator("iframe")).toHaveCount(0);
  const original = cards.last().locator(".message-original");
  await page.getByRole("button", { name: "Show original formatting" }).click();
  await expect(original).toBeVisible();
  await expect(original).toContainText("Those badges are live now.");
  // No layout of its own, so it renders inline in the mailbox palette rather
  // than as a white frame -- and the tracking pixel is never requested.
  await expect(original.locator(".email-simple")).toBeVisible();
  await expect(original.locator("iframe")).toHaveCount(0);
  await expect(original.locator("img")).toHaveCount(0);
  // Reopening the thread drops the "New" flags now that they have been read.
  await page.locator("[data-inbox=all]").click();
  await page
    .getByRole("button", { name: "Following up on the badge — Support" })
    .click();
  await expect(page.locator("#reader .pill-new")).toHaveCount(0);
  expect(errors).toEqual([]);
});
test("quote splitting handles every client's style of quoting", async ({
  page,
}) => {
  await page.goto("/");
  const html = {
    gmail: `<div dir="ltr">New text.</div><br><div class="gmail_quote gmail_quote_container"><div dir="ltr" class="gmail_attr">On Thu, Sep 10, 2026 at 9:00 AM Jane &lt;j@x.net&gt; wrote:<br></div><blockquote class="gmail_quote">OLD HISTORY</blockquote></div>`,
    gmailOld: `<div>New text.</div><div class="gmail_quote"><div class="gmail_attr">On Thu Jane wrote:</div><blockquote class="gmail_quote">OLD HISTORY</blockquote></div>`,
    appleMail: `<div>New text.</div><div>On 10 Sep 2026, at 09:00, Jane &lt;j@x.net&gt; wrote:</div><blockquote type="cite">OLD HISTORY</blockquote>`,
    outlook: `<div>New text.</div><hr id="stopSpelling"><div id="divRplyFwdMsg">From: Jane</div><div>OLD HISTORY</div>`,
    bare: `<div>New text.</div><p>On Thu, Sep 10, 2026 at 9:00 AM Jane &lt;j@x.net&gt; wrote:</p><blockquote>OLD HISTORY</blockquote>`,
    bottomPosted: `<div class="gmail_quote"><blockquote class="gmail_quote">OLD HISTORY</blockquote></div><div>New text.</div>`,
  };
  const split = await page.evaluate((cases) => {
    const text = (value) => {
      const node = document.createElement("div");
      node.innerHTML = value;
      return (node.textContent || "").replace(/\s+/g, " ").trim();
    };
    const result = {};
    for (const [name, value] of Object.entries(cases)) {
      const parts = window.EmailRender.splitQuotedHtml(value);
      result[name] = { body: text(parts.body), quoted: text(parts.quoted) };
    }
    // A blockquote used for emphasis is not a reply quote.
    result.emphasis = (({ body, quoted }) => ({ body: text(body), quoted }))(
      window.EmailRender.splitQuotedHtml(
        `<div>New text with a <blockquote>pull quote</blockquote> inside.</div>`,
      ),
    );
    // A message that is nothing but quote keeps its content as the body.
    result.pureForward = (({ body, quoted }) => ({ body: text(body), quoted }))(
      window.EmailRender.splitQuotedHtml(
        `<div class="gmail_quote"><blockquote class="gmail_quote">OLD HISTORY</blockquote></div>`,
      ),
    );
    return result;
  }, html);
  for (const name of Object.keys(html)) {
    expect(split[name].body, name).toContain("New text.");
    expect(split[name].body, name).not.toContain("OLD HISTORY");
    expect(split[name].quoted, name).toContain("OLD HISTORY");
  }
  expect(split.emphasis.body).toContain("pull quote");
  expect(split.emphasis.quoted).toBe("");
  expect(split.pureForward.body).toContain("OLD HISTORY");
  expect(split.pureForward.quoted).toBe("");
  // Plain text: top-posted, bottom-posted, and an inline reply under the quote.
  const text = await page.evaluate(() => ({
    top: window.EmailRender.splitQuotedText(
      "New text.\n\nOn Thu, Sep 10, 2026 at 9:00 AM Jane <j@x.net>\nwrote:\n\n> OLD HISTORY\n> more old",
    ),
    inline: window.EmailRender.splitQuotedText(
      "On Thu, Sep 10, 2026 at 9:00 AM Jane <j@x.net> wrote:\n> OLD HISTORY\n\nNew text.",
    ),
    divider: window.EmailRender.splitQuotedText(
      "New text.\n--------------- Original Message ---------------\nFrom: Jane\nOLD HISTORY",
    ),
    none: window.EmailRender.splitQuotedText(
      "Just a message.\n\nThanks,\nJane",
    ),
  }));
  for (const name of ["top", "inline", "divider"]) {
    expect(text[name].body, name).toBe("New text.");
    expect(text[name].quoted, name).toContain("OLD HISTORY");
  }
  expect(text.none.quoted).toBe("");
  expect(text.none.body).toContain("Just a message.");
});
