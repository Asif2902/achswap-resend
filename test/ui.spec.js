import { test, expect } from "@playwright/test";

async function login(page, email = "asif@achswap.app", password = "test-password") {
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.locator('#login-form input[name="password"]').fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("#workspace")).toBeVisible();
  await expect(page.locator(".conversation").first()).toBeVisible();
}

async function openSidebarIfMobile(page) {
  const sidebar = page.locator("#sidebar");
  const box = await sidebar.boundingBox();
  if (!box || box.x < 0) {
    await page.locator("#sidebar-toggle").click();
    await expect(page.locator("#workspace")).toHaveClass(/drawer-open/);
  }
}

async function signOut(page) {
  await page.locator("#account-trigger").click();
  await expect(page.locator("#account-popover")).toBeVisible();
  await page.locator("#logout").click();
  await expect(page.locator("#login")).toBeVisible();
}

test("filters isolate personal mail; support reply uses support and is persisted", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await login(page);
  await expect(page.getByText("John private note")).toHaveCount(0);
  await page.screenshot({
    path: "test-results/desktop-gmail-dark.png",
    fullPage: true,
  });
  await page.locator('.sidebar-nav [data-inbox="personal"]').click();
  await expect(page.locator(".conversation")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Notes for our next conversation — Personal" })
    .click();
  await page
    .getByRole("button", { name: /Reply from asif@achswap.app/ })
    .click();
  await expect(page.locator(".reply-head")).toContainText("asif@achswap.app");
  await page.locator('.sidebar-nav [data-inbox="support"]').click();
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
  await page.locator("#compose").click();
  await expect(page.locator("#composer")).toBeVisible();
  await expect(page.locator("#compose-from option")).toHaveCount(3);
  await expect(page.locator("#compose-from")).toHaveValue("asif@achswap.app");
  await page.locator("#compose-to").fill("friend@example.net");
  await page.locator("#compose-subject").fill("A personal follow-up");
  await page.locator("#compose-body").fill("Hello from my personal inbox.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("#composer")).toBeHidden();
  await expect(page.locator(".reader-head")).toContainText("asif@achswap.app");
  await page.locator('.sidebar-nav [data-nav-view="sent"]').click();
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

test("compose CC/BCC and HTML are sent to the API and dock can minimize/expand", async ({
  page,
}) => {
  await login(page);
  await page.locator("#compose").click();
  await expect(page.locator("#composer")).toBeVisible();
  // Floating Gmail compose dock supports minimize and expand without blocking the inbox.
  await page.locator("#minimize-compose").click();
  await expect(page.locator("#composer")).toHaveClass(/is-minimized/);
  await page.locator("#compose-header-bar").click();
  await expect(page.locator("#composer")).not.toHaveClass(/is-minimized/);
  await page.locator("#expand-compose").click();
  await expect(page.locator("#composer")).toHaveClass(/is-expanded/);
  await page.locator("#expand-compose").click();

  await page.locator("#compose-to").fill("friend@example.net");
  await page.locator("#compose-to").press("Enter");
  await page.locator("#toggle-cc").click();
  // Gmail-style space, comma, and Enter multi-recipient chips in CC
  await page.locator("#compose-cc").type("cc@example.net ");
  await page.locator("#compose-cc").type("second@example.net,");
  await page.locator("#compose-cc").type("bad-email ");
  const ccChips = page.locator('[data-recipient-box="compose-cc"] .recipient-chip');
  await expect(ccChips).toHaveCount(3);
  await expect(ccChips.nth(2)).toHaveClass(/is-invalid/);
  // Remove invalid chip cleanly via its × button
  await ccChips.nth(2).getByRole("button", { name: "Remove bad-email" }).click();
  await expect(ccChips).toHaveCount(2);
  await page.locator("#toggle-bcc").click();
  await page.locator("#compose-bcc").type("secret@example.net hidden@example.net ");
  await expect(
    page.locator('[data-recipient-box="compose-bcc"] .recipient-chip'),
  ).toHaveCount(2);
  await page.locator("#compose-subject").fill("Styled hello");
  await page.locator("#compose-body").fill("Hello with a button");
  await page.screenshot({
    path: "test-results/desktop-compose-chips.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator("#compose-preview")).toContainText(
    "Hello with a button",
  );
  const pending = page.waitForRequest("**/api/send");
  await page.getByRole("button", { name: "Send message" }).click();
  const payload = (await pending).postDataJSON();
  expect(payload.to).toContain("friend@example.net");
  expect(payload.cc).toContain("cc@example.net");
  expect(payload.cc).toContain("second@example.net");
  expect(payload.bcc).toContain("secret@example.net");
  expect(payload.bcc).toContain("hidden@example.net");
  expect(payload.html).toMatch(/Hello with a button/);
  await expect(page.locator("#composer")).toBeHidden();
  await expect(page.locator(".message-addresses").last()).toContainText(
    "Cc: cc@example.net, second@example.net",
  );
  await expect(page.locator(".message-addresses").last()).toContainText(
    "Bcc: secret@example.net, hidden@example.net",
  );
});

test("reply all prefills recipients and omits the current inbox", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("button", { name: "Team thread — Support" }).click();
  await page
    .locator(".message-actions")
    .getByRole("button", { name: "Reply all" })
    .first()
    .click();
  const replyToBox = page.locator('[data-recipient-box="reply-to"]');
  const replyCcBox = page.locator('[data-recipient-box="reply-cc"]');
  await expect(replyToBox.locator(".recipient-chip")).toHaveCount(2);
  await expect(replyToBox).toContainText("jane@example.net");
  await expect(replyToBox).toContainText("other@example.net");
  await expect(replyCcBox.locator(".recipient-chip")).toHaveCount(1);
  await expect(replyCcBox).toContainText("cc@example.net");
  await expect(replyToBox).not.toContainText("support@achswap.app");
  await expect(replyCcBox).not.toContainText("support@achswap.app");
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

test("profile editing, password changing, light theme, split view, and mark-unread work end to end", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Use john@achswap.app so mutating john's password never impacts asif tests.
  await login(page, "john@achswap.app", "test-password");

  // 1. Toggle Light theme & Split reading pane (Gmail styles).
  await page.locator("#theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({
    path: "test-results/desktop-gmail-light.png",
    fullPage: true,
  });
  await page.locator("#layout-toggle").click();
  await expect(page.locator("#mail-layout")).toHaveClass(/is-split/);

  // 2. Search by sender display name + clear search.
  await page.locator("#search").fill("Austin Newkirk");
  await page.locator("#search").press("Enter");
  await expect(page.locator("#search-banner")).toBeVisible();
  await expect(page.locator(".conversation")).toHaveCount(1);
  await page.locator("#search-banner-clear").click();
  await expect(page.locator("#search-banner")).toBeHidden();

  // 3. Open a thread and mark it unread via Gmail toolbar.
  await page
    .getByRole("button", { name: "Connecting a new wallet — Support" })
    .click();
  await expect(page.locator("#reader")).toContainText("second wallet");
  await page
    .locator("#reader")
    .getByRole("button", { name: "Mark as unread" })
    .click();
  await expect(
    page.locator('.conversation[data-id="wallet"]'),
  ).toHaveClass(/unread/);

  // 4. Open Account Popover -> Profile settings -> update display name, title, signature, color.
  await page.locator("#account-trigger").click();
  await expect(page.locator("#account-popover")).toBeVisible();
  await page.locator("#open-profile-btn").click();
  await expect(page.locator("#account-modal")).toBeVisible();
  await page.locator("#profile-display-name").fill("John Miller");
  await page.locator("#profile-title").fill("Support Engineer");
  await page.locator("#profile-signature").fill("Best,\nJohn — AchSwap");
  await page.getByRole("radio", { name: "Teal avatar color" }).click();
  await page.locator("#profile-save-btn").click();
  await expect(page.locator("#profile-success")).toContainText("Profile saved");
  await expect(page.locator("#user-name")).toHaveText("John Miller");
  await expect(page.locator("#avatar")).toHaveAttribute(
    "data-avatar-color",
    "teal",
  );

  // 5. Switch to Password & Security tab and capture modal screenshot.
  await page.locator("#tab-security").click();
  await expect(page.locator("#password-status-title")).toHaveText(
    "Using default team password",
  );
  await page.screenshot({
    path: "test-results/desktop-profile-modal.png",
    fullPage: true,
  });

  // Wrong current password returns inline error without logging out.
  await page.locator("#current-password").fill("wrong-pass");
  await page.locator("#new-password").fill("JohnCustom#2026");
  await page.locator("#confirm-password").fill("JohnCustom#2026");
  await page.locator("#password-save-btn").click();
  await expect(page.locator("#password-error")).toContainText(
    "Current password is incorrect",
  );

  // Valid password change succeeds, updates status, and keeps session alive.
  await page.locator("#current-password").fill("test-password");
  await page.locator("#new-password").fill("JohnCustom#2026");
  await page.locator("#confirm-password").fill("JohnCustom#2026");
  await page.locator("#password-save-btn").click();
  await expect(page.locator("#password-success")).toContainText(
    "Password updated",
  );
  await expect(page.locator("#password-status-title")).toHaveText(
    "Custom password active",
  );
  await page.locator("#close-account-modal").click();

  // Sign out -> old ENV password must fail -> new custom password must succeed, profile persists!
  await signOut(page);
  await page.getByLabel("Email address").fill("john@achswap.app");
  await page.locator('#login-form input[name="password"]').fill("test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("#login-error")).toContainText(
    "Invalid email or password",
  );

  await page
    .locator('#login-form input[name="password"]')
    .fill("JohnCustom#2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("#workspace")).toBeVisible();
  await expect(page.locator("#user-name")).toHaveText("John Miller");
  expect(errors).toEqual([]);
});

test("mobile mailbox, reader and composer fit the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await openSidebarIfMobile(page);
  await page.locator('.sidebar-nav [data-inbox="admin"]').click();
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
  await page.locator("#mobile-compose").click();
  await expect(page.locator("#composer")).toBeVisible();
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
  await expect(page.locator("#composer")).toBeHidden();
});

test("mailbox panes and composer stay usable across phone, tablet and desktop widths", async ({
  page,
}) => {
  await login(page);
  for (const width of [320, 390, 680, 768, 960, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await openSidebarIfMobile(page);
    await page.locator('.sidebar-nav [data-inbox="all"][data-nav-view="all"]').click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.locator("#account-trigger")).toBeVisible();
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
    if (width <= 680) {
      await page.getByRole("button", { name: "Back to conversations" }).click();
      await page.locator("#mobile-compose").click();
    } else if (width <= 960) {
      await openSidebarIfMobile(page);
      await page.locator("#compose").click();
    } else {
      await page.locator("#compose").click();
    }
    expect(
      await page
        .locator("#composer")
        .evaluate((composer) => composer.scrollWidth <= composer.clientWidth),
    ).toBe(true);
    await expect(
      page.getByRole("button", { name: "Send message" }),
    ).toBeInViewport();
    await page.getByRole("button", { name: "Close new message" }).click();
    if (await page.getByRole("button", { name: "Back to conversations" }).isVisible()) {
      await page.getByRole("button", { name: "Back to conversations" }).click();
    }
  }
});

test("forward sends to new recipients with the original HTML quoted", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("button", { name: "An HTML message — Support" }).click();
  await page
    .locator(".message-actions")
    .getByRole("button", { name: "Forward" })
    .first()
    .click();
  await expect(page.locator("#reply-to")).toHaveValue("");
  await expect(page.locator("#reply-subject")).toHaveValue(
    "Fwd: An HTML message",
  );
  await page.locator("#reply-to").fill("new@example.net");
  await page.locator(".reply-to-row").getByRole("button", { name: "Bcc", exact: true }).click();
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
  await signOut(second);
  await expect(page.locator("#login")).toBeVisible();
  await expect(page.locator("#workspace")).toBeHidden();
  await second.getByLabel("Email address").fill("asif@achswap.app");
  await second
    .locator('#login-form input[name="password"]')
    .fill("test-password");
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
  await expect(cards.last().locator(".pill-new")).toHaveText("New");
  const body = cards.last().locator(".message-body");
  await expect(body).toContainText("Those badges are live now.");
  await expect(body).not.toContainText("Could you check the badge");
  const quote = cards.last().locator(".message-quote");
  await expect(quote).toBeHidden();
  await page.getByRole("button", { name: "Show quoted text" }).click();
  await expect(quote).toBeVisible();
  await expect(quote).toContainText("> Could you check the badge");
  await page.getByRole("button", { name: "Hide quoted text" }).click();
  await expect(quote).toBeHidden();
  await expect(body.locator("iframe")).toHaveCount(0);
  const original = cards.last().locator(".message-original");
  await page.getByRole("button", { name: "Show original formatting" }).click();
  await expect(original).toBeVisible();
  await expect(original).toContainText("Those badges are live now.");
  await expect(original.locator(".email-simple")).toBeVisible();
  await expect(original.locator("iframe")).toHaveCount(0);
  await expect(original.locator("img")).toHaveCount(0);
  await page.getByRole("button", { name: "Back to conversations" }).click();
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
    result.emphasis = (({ body, quoted }) => ({ body: text(body), quoted }))(
      window.EmailRender.splitQuotedHtml(
        `<div>New text with a <blockquote>pull quote</blockquote> inside.</div>`,
      ),
    );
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
