const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const AVATAR_SWATCHES = [
  { id: "", label: "Default", hex: "#1a3b6e" },
  { id: "blue", label: "Blue", hex: "#1d4ed8" },
  { id: "indigo", label: "Indigo", hex: "#4338ca" },
  { id: "teal", label: "Teal", hex: "#0f766e" },
  { id: "emerald", label: "Emerald", hex: "#047857" },
  { id: "amber", label: "Amber", hex: "#b45309" },
  { id: "rose", label: "Rose", hex: "#be123c" },
  { id: "purple", label: "Purple", hex: "#6d28d9" },
];

const PREF_KEYS = {
  theme: "achswap_theme",
  layout: "achswap_layout",
  density: "achswap_density",
  sidebar: "achswap_sidebar",
};

const state = {
  user: null,
  inbox: "all",
  view: "all",
  q: "",
  items: [],
  cursor: null,
  thread: null,
  messages: [],
  expandedIds: new Set(),
  older: null,
  listVersion: 0,
  threadVersion: 0,
  replyDraft: null,
  composeRequest: null,
  composePreviewing: false,
  composeMinimized: false,
  composeExpanded: false,
  composeInitialHtml: "",
  insertMode: null,
  savedRange: null,
  theme: localStorage.getItem(PREF_KEYS.theme) === "light" ? "light" : "dark",
  layout: localStorage.getItem(PREF_KEYS.layout) === "split" ? "split" : "list",
  density:
    localStorage.getItem(PREF_KEYS.density) === "compact"
      ? "compact"
      : "comfortable",
  sidebarCollapsed: localStorage.getItem(PREF_KEYS.sidebar) === "collapsed",
  selectedAvatarColor: "",
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `/img/mail-icons.svg#${name}`);
  svg.append(use);
  return svg;
}

function setIcon(svgEl, name) {
  const use = svgEl?.querySelector("use");
  if (use) use.setAttribute("href", `/img/mail-icons.svg#${name}`);
}

// ---- Session Storage (shared across browser tabs) ----
const TOKEN_KEY = "achswap_token";
const token = () =>
  localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
function saveToken(value) {
  localStorage.setItem(TOKEN_KEY, value);
  sessionStorage.removeItem(TOKEN_KEY);
}
function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}
if (!localStorage.getItem(TOKEN_KEY) && sessionStorage.getItem(TOKEN_KEY))
  saveToken(sessionStorage.getItem(TOKEN_KEY));

window.addEventListener("storage", (event) => {
  if (event.key !== TOKEN_KEY || event.storageArea !== localStorage) return;
  if (!event.newValue && state.user) logout();
  else if (event.newValue && !state.user) bootstrap();
});

// ---- Preferences: Theme, Layout, Density, Sidebar ----
function applyTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  localStorage.setItem(PREF_KEYS.theme, state.theme);
  document.documentElement.dataset.theme = state.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta)
    meta.setAttribute(
      "content",
      state.theme === "light" ? "#F6F8FC" : "#0D1117",
    );
  const iconName = state.theme === "light" ? "moon" : "sun";
  const label =
    state.theme === "light" ? "Switch to Dark mode" : "Switch to Light mode";
  setIcon($("#theme-toggle svg"), iconName);
  $("#theme-toggle").title = label;
  setIcon($("#login-theme-toggle svg"), iconName);
  $("#login-theme-toggle").title = label;
  setIcon($("#popover-theme-btn svg"), iconName);
  $("#popover-theme-label").textContent = label;
  syncPreferenceCards();
}

function applyLayout(layout) {
  state.layout = layout === "split" ? "split" : "list";
  localStorage.setItem(PREF_KEYS.layout, state.layout);
  $("#mail-layout").classList.toggle("is-split", state.layout === "split");
  const isSplit = state.layout === "split";
  $("#layout-toggle").setAttribute("aria-pressed", String(isSplit));
  $("#layout-toggle").title = isSplit
    ? "Switch to full-width Gmail list"
    : "Switch to split reading pane";
  setIcon($("#layout-toggle svg"), isSplit ? "list" : "split");
  $("#popover-layout-label").textContent = isSplit
    ? "Disable split pane"
    : "Enable split pane";
  syncPreferenceCards();
}

function applyDensity(density) {
  state.density = density === "compact" ? "compact" : "comfortable";
  localStorage.setItem(PREF_KEYS.density, state.density);
  document.documentElement.dataset.density = state.density;
  syncPreferenceCards();
}

function applySidebar() {
  const isMobile = window.innerWidth <= 960;
  $("#workspace").classList.toggle(
    "sidebar-collapsed",
    !isMobile && state.sidebarCollapsed,
  );
  if (!isMobile) {
    $("#workspace").classList.remove("drawer-open");
    $("#drawer-backdrop").hidden = true;
    $("#sidebar-toggle").setAttribute(
      "aria-expanded",
      String(!state.sidebarCollapsed),
    );
  }
}

function syncPreferenceCards() {
  for (const btn of $$("[data-pref-theme]"))
    btn.classList.toggle("active", btn.dataset.prefTheme === state.theme);
  for (const btn of $$("[data-pref-layout]"))
    btn.classList.toggle("active", btn.dataset.prefLayout === state.layout);
  for (const btn of $$("[data-pref-density]"))
    btn.classList.toggle("active", btn.dataset.prefDensity === state.density);
}

applyTheme(state.theme);
applyLayout(state.layout);
applyDensity(state.density);
applySidebar();
window.addEventListener("resize", applySidebar);

// ---- API Helper ----
async function api(path, body) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token()}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("Could not reach the mailbox. Check your connection.");
  }
  const raw = await response.text().catch(() => "");
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = {};
  }
  if (response.status === 401) {
    logout();
    throw new Error("Your session expired. Please sign in again.");
  }
  if (!response.ok)
    throw Object.assign(
      new Error(
        data.error ||
          `Something went wrong (${response.status}). Please try again.`,
      ),
      { status: response.status },
    );
  return data;
}

function notify(message) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => ($("#toast").hidden = true), 4500);
}

// ---- Formatting Helpers ----
function initials(value) {
  return (value || "?")
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
}

function defaultName(email) {
  const local = String(email || "").split("@")[0] || "Team";
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join(" ");
}

function time(value, long = false) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (!long && sameDay) {
    return new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }
  const year =
    date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" };
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    ...year,
    ...(long ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

function fullTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? ""
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: "full",
        timeStyle: "short",
      }).format(date);
}

function inboxName(type) {
  return (
    {
      personal: "Personal",
      support: "Support",
      admin: "Admin",
      all: "All mail",
    }[type] || type
  );
}

function viewHeading() {
  if (state.inbox === "all") {
    if (state.view === "unread") return "Unread";
    if (state.view === "sent") return "Sent";
    return "All mail";
  }
  return inboxName(state.inbox);
}

function addressText(list) {
  return (list || [])
    .flatMap((a) => a.group || [a])
    .map((a) => a.address)
    .filter(Boolean)
    .join(", ");
}

function setAvatarVisual(node, nameOrEmail, color) {
  if (!node) return;
  node.textContent = initials(nameOrEmail);
  if (color) node.dataset.avatarColor = color;
  else delete node.dataset.avatarColor;
}

// ---- Rich Editor Helpers ----
function editorText(node) {
  return String(node?.innerText || "")
    .replace(/\u00a0/g, " ")
    .trim();
}
function editorHtml(node) {
  return String(node?.innerHTML || "").trim();
}
function editorHasContent(node) {
  return editorText(node).length > 0;
}
function setEditorEmpty(node) {
  node.classList.toggle("is-empty", !editorHasContent(node));
}
function setEditorHtml(node, html) {
  node.innerHTML = html || "";
  setEditorEmpty(node);
}
function validateAddresses(value, required) {
  const parsed = window.EmailRender.parseAddressField(value);
  if (parsed.invalid.length)
    throw new Error(
      `Enter valid email addresses (${parsed.invalid.join(", ")}).`,
    );
  if (required && !parsed.list.length)
    throw new Error("Enter at least one recipient.");
  return parsed.list.join(", ");
}

function saveEditorSelection() {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    if ($("#compose-body").contains(range.commonAncestorContainer)) {
      state.savedRange = range.cloneRange();
      return;
    }
  }
  state.savedRange = null;
}

function restoreEditorSelection() {
  const editor = $("#compose-body");
  editor.focus();
  if (state.savedRange) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(state.savedRange);
  }
}

function openInlineInsert(mode) {
  saveEditorSelection();
  state.insertMode = mode;
  const bar = $("#compose-insert-bar");
  const input = $("#compose-insert-input");
  input.value = "";
  input.placeholder =
    mode === "image"
      ? "Paste image URL (https://...)"
      : "Paste link URL (https://...)";
  bar.hidden = false;
  input.focus();
}

function closeInlineInsert() {
  state.insertMode = null;
  $("#compose-insert-bar").hidden = true;
  $("#compose-insert-input").value = "";
}

$("#compose-insert-cancel").addEventListener("click", () => {
  closeInlineInsert();
  $("#compose-body").focus();
});

$("#compose-insert-apply").addEventListener("click", () => {
  const url = $("#compose-insert-input").value.trim();
  const mode = state.insertMode;
  if (!url) return;
  restoreEditorSelection();
  if (mode === "link") {
    const href = window.EmailRender.safeHref(url);
    if (!href) {
      $("#compose-error").textContent = "Enter a valid http/https/mailto URL.";
      return;
    }
    const sel = window.getSelection();
    if (sel && sel.isCollapsed) {
      document.execCommand(
        "insertHTML",
        false,
        `<a href="${window.EmailRender.escapeHtml(href)}">${window.EmailRender.escapeHtml(href)}</a>`,
      );
    } else {
      document.execCommand("createLink", false, href);
    }
  } else if (mode === "image") {
    if (!window.EmailRender.safeResourceUrl(url, "img")) {
      $("#compose-error").textContent = "Enter a valid image URL.";
      return;
    }
    const src = window.EmailRender.normalizeUrl(url);
    document.execCommand(
      "insertHTML",
      false,
      `<img src="${window.EmailRender.escapeHtml(src)}" alt="">`,
    );
  }
  $("#compose-error").textContent = "";
  setEditorEmpty($("#compose-body"));
  closeInlineInsert();
});

$("#compose-insert-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    $("#compose-insert-apply").click();
  } else if (event.key === "Escape") {
    event.preventDefault();
    closeInlineInsert();
    $("#compose-body").focus();
  }
});

function fillToolbar(toolbar, editor) {
  toolbar.replaceChildren();
  const actions = [
    ["bold", "B", "Bold"],
    ["italic", "I", "Italic"],
    ["underline", "U", "Underline"],
    ["insertUnorderedList", "•", "Bulleted list"],
    ["insertOrderedList", "1.", "Numbered list"],
    ["formatBlock:blockquote", "“", "Quote"],
    ["createLink", "Link", "Insert link"],
    ["insertImage", "Image", "Insert image"],
    ["insertHorizontalRule", "—", "Divider"],
  ];
  for (const [command, label, title] of actions) {
    const button = el("button", "", label);
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      if (command === "createLink") {
        openInlineInsert("link");
        return;
      }
      if (command === "insertImage") {
        openInlineInsert("image");
        return;
      }
      editor.focus();
      if (command.startsWith("formatBlock:")) {
        document.execCommand("formatBlock", false, command.split(":")[1]);
        return;
      }
      document.execCommand(command, false);
    });
    toolbar.append(button);
  }
}

function bindEditor(editor) {
  setEditorEmpty(editor);
  editor.addEventListener("input", () => setEditorEmpty(editor));
  editor.addEventListener("paste", (event) => {
    const html = event.clipboardData?.getData("text/html");
    const text = event.clipboardData?.getData("text/plain") || "";
    event.preventDefault();
    const safe = html
      ? window.EmailRender.sanitizeEmailHtml(html)
      : window.EmailRender.textToHtml(text);
    document.execCommand(
      "insertHTML",
      false,
      safe || window.EmailRender.escapeHtml(text),
    );
    setEditorEmpty(editor);
  });
}

const recipientControls = new WeakMap();

function initRecipientInput(input, onChange) {
  const box = input?.closest(".recipient-box");
  if (!box) return null;
  let items = [];
  const defaultPlaceholder = input.placeholder || "";

  function renderChips() {
    for (const old of box.querySelectorAll(".recipient-chip")) old.remove();
    for (let i = 0; i < items.length; i++) {
      const addr = items[i];
      const valid = window.EmailRender.EMAIL_ADDRESS.test(addr);
      const chip = el("span", `recipient-chip${valid ? "" : " is-invalid"}`);
      chip.dataset.address = addr;
      if (!valid) chip.title = "Invalid email address — click to edit";
      const avatar = el(
        "span",
        "recipient-chip-avatar",
        valid ? initials(addr)[0] || "@" : "!",
      );
      const text = el("span", "recipient-chip-text", addr);
      text.title = valid ? `Click to edit ${addr}` : `Invalid: ${addr} — click to edit`;
      text.addEventListener("click", (event) => {
        event.stopPropagation();
        if (input.disabled) return;
        items.splice(i, 1);
        input.value = addr;
        renderChips();
        onChange?.(getValue());
        input.focus();
      });
      const remove = el("button", "recipient-chip-remove");
      remove.type = "button";
      remove.setAttribute("aria-label", `Remove ${addr}`);
      remove.append(icon("close"));
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        if (input.disabled) return;
        items.splice(i, 1);
        renderChips();
        onChange?.(getValue());
        input.focus();
      });
      chip.append(avatar, text, remove);
      box.insertBefore(chip, input);
    }
    input.placeholder = items.length ? "Add another…" : defaultPlaceholder;
  }

  function addRaw(raw) {
    const parsed = window.EmailRender.parseAddressField(raw);
    if (!parsed.list.length) return false;
    let changed = false;
    for (const addr of parsed.list) {
      if (!items.includes(addr)) {
        items.push(addr);
        changed = true;
      }
    }
    if (changed) renderChips();
    return changed;
  }

  function commitInput() {
    const raw = input.value.trim();
    if (!raw) {
      input.value = "";
      return false;
    }
    const added = addRaw(raw);
    input.value = "";
    if (added) onChange?.(getValue());
    return added;
  }

  function getValue() {
    const pending = input.value.trim();
    const combined = pending
      ? [...items, ...window.EmailRender.parseAddressField(pending).list]
      : [...items];
    return [...new Set(combined)].join(", ");
  }

  function setValue(raw) {
    items = [];
    input.value = "";
    addRaw(raw);
    renderChips();
  }

  function clear() {
    items = [];
    input.value = "";
    renderChips();
    onChange?.("");
  }

  box.addEventListener("click", (event) => {
    if (event.target === box && !input.disabled) input.focus();
  });

  input.addEventListener("keydown", (event) => {
    if (
      event.key === " " ||
      event.key === "," ||
      event.key === ";" ||
      event.key === "Enter"
    ) {
      if (input.value.trim()) {
        event.preventDefault();
        commitInput();
      } else if (event.key === "Enter" || event.key === "," || event.key === ";") {
        event.preventDefault();
      }
      return;
    }
    if (event.key === "Tab" && input.value.trim()) {
      commitInput();
      return;
    }
    if (event.key === "Backspace" && !input.value && items.length) {
      event.preventDefault();
      items.pop();
      renderChips();
      onChange?.(getValue());
    }
  });

  input.addEventListener("input", () => {
    if (/[\s,;]/.test(input.value)) {
      if (/[\s,;]$/.test(input.value)) {
        commitInput();
      } else {
        const parts = input.value.split(/[\s,;]+/).filter(Boolean);
        if (parts.length > 1) {
          addRaw(parts.slice(0, -1).join(" "));
          input.value = parts.at(-1);
          onChange?.(getValue());
        }
      }
    } else {
      onChange?.(getValue());
    }
  });

  input.addEventListener("paste", (event) => {
    const pasted = event.clipboardData?.getData("text/plain") || "";
    if (!pasted) return;
    if (/[\s,;<>]/.test(pasted)) {
      event.preventDefault();
      addRaw(`${input.value} ${pasted}`);
      input.value = "";
      onChange?.(getValue());
    }
  });

  input.addEventListener("blur", () => {
    commitInput();
  });

  const ctrl = { commitInput, getValue, setValue, clear };
  recipientControls.set(input, ctrl);
  return ctrl;
}

function getRecipientValue(input) {
  const ctrl = recipientControls.get(input);
  if (!ctrl) return input?.value || "";
  ctrl.commitInput();
  return ctrl.getValue();
}

function clearRecipientField(input) {
  const ctrl = recipientControls.get(input);
  if (ctrl) ctrl.clear();
  else if (input) input.value = "";
}

function bindCopyToggle(button, row, field, onChange) {
  button.addEventListener("click", () => {
    const open = row.hidden;
    row.hidden = !open;
    button.setAttribute("aria-pressed", String(open));
    if (open) field.focus();
    else {
      clearRecipientField(field);
      onChange?.("");
    }
  });
}

function showCopyRow(button, row, value) {
  const has = Boolean(String(value || "").trim());
  row.hidden = !has;
  button.setAttribute("aria-pressed", String(has));
}

function renderHtml(host, html, options) {
  host.classList.add("email-frame");
  host.replaceChildren();
  window.EmailRender.renderEmail(host, html, options);
}

// ---- Password Visibility Toggles ----
for (const btn of $$("[data-toggle-password]")) {
  btn.addEventListener("click", () => {
    const input = btn.closest(".password-input-wrap")?.querySelector("input");
    if (!input) return;
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    btn.setAttribute("aria-pressed", String(!showing));
    btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    setIcon(btn.querySelector("svg"), showing ? "eye" : "eye-off");
  });
}

// ---- Login Screen ----
$("#login-theme-toggle").addEventListener("click", () =>
  applyTheme(state.theme === "light" ? "dark" : "light"),
);
$("#theme-toggle").addEventListener("click", () =>
  applyTheme(state.theme === "light" ? "dark" : "light"),
);
$("#popover-theme-btn").addEventListener("click", () =>
  applyTheme(state.theme === "light" ? "dark" : "light"),
);
$("#layout-toggle").addEventListener("click", () =>
  applyLayout(state.layout === "split" ? "list" : "split"),
);
$("#popover-layout-btn").addEventListener("click", () => {
  applyLayout(state.layout === "split" ? "list" : "split");
  closeAccountPopover();
});

$("#forgot-toggle").addEventListener("click", () => {
  const help = $("#forgot-help");
  const open = help.hidden;
  help.hidden = !open;
  $("#forgot-toggle").setAttribute("aria-expanded", String(open));
});

// ---- Profile UI Sync ----
function currentProfile() {
  const user = state.user;
  if (!user) return null;
  const p = user.profile || {};
  return {
    email: user.email,
    displayName: p.displayName || defaultName(user.email),
    customDisplayName: p.customDisplayName || "",
    title: p.title || "",
    signature: p.signature || "",
    autoSignature: Boolean(p.autoSignature),
    avatarColor: p.avatarColor || "",
    hasCustomPassword: Boolean(p.hasCustomPassword),
    passwordChangedAt: p.passwordChangedAt || null,
    senders: user.senders || [],
  };
}

function applyProfileUi() {
  const p = currentProfile();
  if (!p) return;
  setAvatarVisual($("#avatar"), p.displayName, p.avatarColor);
  setAvatarVisual($("#sidebar-avatar"), p.displayName, p.avatarColor);
  setAvatarVisual($("#popover-avatar"), p.displayName, p.avatarColor);
  $("#user-name").textContent = p.displayName;
  $("#user-email").textContent = p.email;
  $("#account-trigger").title = `${p.displayName} (${p.email})`;
  $("#popover-email").textContent = p.email;
  $("#popover-greeting").textContent = `Hi, ${p.displayName}!`;
  if (p.title) {
    $("#popover-title").textContent = p.title;
    $("#popover-title").hidden = false;
  } else {
    $("#popover-title").textContent = "";
    $("#popover-title").hidden = true;
  }
  const access = $("#popover-access");
  access.replaceChildren();
  const domain = p.email.split("@")[1] || "";
  access.append(el("span", "badge personal", "Personal"));
  if (p.senders.includes(`support@${domain}`))
    access.append(el("span", "badge support", "Support"));
  if (p.senders.includes(`admin@${domain}`))
    access.append(el("span", "badge admin", "Admin"));
  $("#compose-signature-btn").hidden = !p.signature;
}

// ---- Account Popover ----
function openAccountPopover() {
  $("#account-popover").hidden = false;
  $("#account-trigger").setAttribute("aria-expanded", "true");
}

function closeAccountPopover() {
  $("#account-popover").hidden = true;
  $("#account-trigger").setAttribute("aria-expanded", "false");
}

$("#account-trigger").addEventListener("click", (event) => {
  event.stopPropagation();
  if ($("#account-popover").hidden) openAccountPopover();
  else closeAccountPopover();
});
$("#popover-close").addEventListener("click", closeAccountPopover);
document.addEventListener("click", (event) => {
  if (
    !$("#account-popover").hidden &&
    !event.target.closest(".account-anchor")
  ) {
    closeAccountPopover();
  }
});

// ---- Account Settings Modal (Profile, Password & Appearance) ----
function renderAvatarSwatches() {
  const host = $("#avatar-color-picker");
  host.replaceChildren();
  for (const swatch of AVATAR_SWATCHES) {
    const btn = el("button", "color-swatch");
    btn.type = "button";
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-label", `${swatch.label} avatar color`);
    btn.setAttribute(
      "aria-checked",
      String(state.selectedAvatarColor === swatch.id),
    );
    btn.style.background = swatch.hex;
    btn.title = swatch.label;
    btn.addEventListener("click", () => {
      state.selectedAvatarColor = swatch.id;
      updateProfilePreview();
      renderAvatarSwatches();
    });
    host.append(btn);
  }
}

function updateProfilePreview() {
  const p = currentProfile();
  if (!p) return;
  const typedName =
    $("#profile-display-name").value.trim() || defaultName(p.email);
  const typedTitle = $("#profile-title").value.trim();
  setAvatarVisual(
    $("#profile-avatar-preview"),
    typedName,
    state.selectedAvatarColor,
  );
  $("#profile-preview-name").textContent = typedName;
  $("#profile-preview-role").textContent = typedTitle || p.email;
  const sigLen = $("#profile-signature").value.length;
  $("#signature-counter").textContent = `${sigLen} / 1000`;
}

function updatePasswordStatusUi() {
  const p = currentProfile();
  if (!p) return;
  const banner = $("#password-status-card");
  banner.classList.toggle("is-custom", p.hasCustomPassword);
  setIcon(
    banner.querySelector("svg"),
    p.hasCustomPassword ? "check" : "key",
  );
  if (p.hasCustomPassword) {
    $("#password-status-title").textContent = "Custom password active";
    $("#password-status-desc").textContent = p.passwordChangedAt
      ? `Updated ${fullTime(p.passwordChangedAt)}. Your personal password is active and replaces the team default password.`
      : "Your personal password is active and replaces the team default password.";
  } else {
    $("#password-status-title").textContent = "Using default team password";
    $("#password-status-desc").textContent =
      "You are currently signing in with the password configured in the server environment. You can set a personal password below anytime.";
  }
}

function switchAccountTab(tabName) {
  for (const btn of $$("[data-account-tab]")) {
    const active = btn.dataset.accountTab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  }
  for (const panel of $$(".modal-panel")) {
    panel.hidden = panel.id !== `panel-${tabName}`;
  }
}

function populateAccountModal() {
  const p = currentProfile();
  if (!p) return;
  $("#account-modal-email").textContent = p.email;
  $("#profile-display-name").value = p.customDisplayName || "";
  $("#profile-title").value = p.title || "";
  $("#profile-signature").value = p.signature || "";
  $("#profile-auto-signature").checked = Boolean(p.autoSignature);
  state.selectedAvatarColor = p.avatarColor || "";
  $("#profile-readonly-email").textContent = p.email;
  const sendersHost = $("#profile-senders-list");
  sendersHost.replaceChildren(
    ...p.senders.map((addr) => {
      const kind = addr.startsWith("support@")
        ? "support"
        : addr.startsWith("admin@")
          ? "admin"
          : "personal";
      return el("span", `badge ${kind}`, addr);
    }),
  );
  $("#profile-error").textContent = "";
  $("#profile-success").textContent = "";
  $("#password-error").textContent = "";
  $("#password-success").textContent = "";
  $("#password-form").reset();
  $("#password-strength").hidden = true;
  renderAvatarSwatches();
  updateProfilePreview();
  updatePasswordStatusUi();
  syncPreferenceCards();
}

function openAccountModal(tab = "profile") {
  closeAccountPopover();
  closeDrawer();
  populateAccountModal();
  switchAccountTab(tab);
  $("#account-modal").showModal();
  if (tab === "security") $("#current-password").focus();
  else if (tab === "profile") $("#profile-display-name").focus();
}

$("#open-profile-btn").addEventListener("click", () =>
  openAccountModal("profile"),
);
$("#open-password-btn").addEventListener("click", () =>
  openAccountModal("security"),
);
$("#settings-trigger").addEventListener("click", () =>
  openAccountModal("profile"),
);
$("#sidebar-profile-btn").addEventListener("click", () =>
  openAccountModal("profile"),
);
$("#close-account-modal").addEventListener("click", () =>
  $("#account-modal").close(),
);
$("#account-modal").addEventListener("click", (event) => {
  if (event.target === $("#account-modal")) $("#account-modal").close();
});

for (const btn of $$("[data-account-tab]")) {
  btn.addEventListener("click", () => switchAccountTab(btn.dataset.accountTab));
}

$("#profile-display-name").addEventListener("input", updateProfilePreview);
$("#profile-title").addEventListener("input", updateProfilePreview);
$("#profile-signature").addEventListener("input", updateProfilePreview);

$("#profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const btn = $("#profile-save-btn");
  btn.disabled = true;
  $("#profile-error").textContent = "";
  $("#profile-success").textContent = "";
  try {
    const result = await api("profile", {
      displayName: $("#profile-display-name").value,
      title: $("#profile-title").value,
      signature: $("#profile-signature").value,
      autoSignature: $("#profile-auto-signature").checked,
      avatarColor: state.selectedAvatarColor,
    });
    state.user.profile = result.profile;
    applyProfileUi();
    updateProfilePreview();
    $("#profile-success").textContent = "Profile saved.";
    notify("Profile updated.");
  } catch (error) {
    $("#profile-error").textContent = error.message;
  } finally {
    btn.disabled = false;
  }
});

// Password strength meter
function evaluatePasswordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  if (pw.length < 8)
    return { pct: 20, label: "Too short (min 8 chars)", color: "#e5534b" };
  if (score <= 2) return { pct: 45, label: "Fair", color: "#d29922" };
  if (score <= 3) return { pct: 72, label: "Good", color: "#3b82f6" };
  return { pct: 100, label: "Strong", color: "#3fb950" };
}

$("#new-password").addEventListener("input", () => {
  const val = $("#new-password").value;
  const wrap = $("#password-strength");
  if (!val) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  const info = evaluatePasswordStrength(val);
  const fill = $("#password-strength-fill");
  fill.style.width = `${info.pct}%`;
  fill.style.backgroundColor = info.color;
  $("#password-strength-label").textContent = info.label;
  $("#password-strength-label").style.color = info.color;
});

$("#password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const btn = $("#password-save-btn");
  $("#password-error").textContent = "";
  $("#password-success").textContent = "";
  const currentPassword = $("#current-password").value;
  const newPassword = $("#new-password").value;
  const confirmPassword = $("#confirm-password").value;
  if (newPassword.length < 8) {
    $("#password-error").textContent =
      "New password must be at least 8 characters.";
    return;
  }
  if (newPassword !== confirmPassword) {
    $("#password-error").textContent =
      "New password and confirmation do not match.";
    return;
  }
  btn.disabled = true;
  try {
    const result = await api("password", {
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (result.token) saveToken(result.token);
    if (result.profile) state.user.profile = result.profile;
    $("#password-form").reset();
    $("#password-strength").hidden = true;
    updatePasswordStatusUi();
    $("#password-success").textContent =
      "Password updated. Your new password is active and other sessions were signed out.";
    notify("Password updated.");
  } catch (error) {
    $("#password-error").textContent = error.message;
  } finally {
    btn.disabled = false;
  }
});

// Appearance preference cards
for (const btn of $$("[data-pref-theme]"))
  btn.addEventListener("click", () => applyTheme(btn.dataset.prefTheme));
for (const btn of $$("[data-pref-layout]"))
  btn.addEventListener("click", () => applyLayout(btn.dataset.prefLayout));
for (const btn of $$("[data-pref-density]"))
  btn.addEventListener("click", () => applyDensity(btn.dataset.prefDensity));

// ---- Navigation Drawer & Sidebar Toggle ----
function openDrawer() {
  $("#workspace").classList.add("drawer-open");
  $("#drawer-backdrop").hidden = false;
  $("#sidebar-toggle").setAttribute("aria-expanded", "true");
}

function closeDrawer() {
  $("#workspace").classList.remove("drawer-open");
  $("#drawer-backdrop").hidden = true;
  if (window.innerWidth <= 960)
    $("#sidebar-toggle").setAttribute("aria-expanded", "false");
}

$("#sidebar-toggle").addEventListener("click", () => {
  if (window.innerWidth <= 960) {
    if ($("#workspace").classList.contains("drawer-open")) closeDrawer();
    else openDrawer();
  } else {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem(
      PREF_KEYS.sidebar,
      state.sidebarCollapsed ? "collapsed" : "open",
    );
    applySidebar();
  }
});
$("#drawer-backdrop").addEventListener("click", closeDrawer);

$("#brand-home").addEventListener("click", () => {
  selectInboxAndView("all", "all");
});

// ---- Login / Logout / Enter Workspace ----
function logout() {
  clearToken();
  state.user = null;
  state.thread = null;
  state.messages = [];
  state.replyDraft = null;
  state.composeRequest = null;
  state.listVersion++;
  state.threadVersion++;
  closeAccountPopover();
  closeDrawer();
  if ($("#account-modal").open) $("#account-modal").close();
  $("#workspace").hidden = true;
  $("#login").hidden = false;
  $("#composer").hidden = true;
  $("#conversation-list").replaceChildren();
  $("#reader").replaceChildren();
  $("#compose-form").reset();
  setEditorHtml($("#compose-body"), "");
  $("#login-form").elements.password.value = "";
}

async function enter(user) {
  state.user = user;
  $("#login").hidden = true;
  $("#workspace").hidden = false;
  readerEmpty();
  applyProfileUi();
  const supportAddress = `support@${user.email.split("@")[1]}`;
  const canSeeSupport = (user.senders || []).includes(supportAddress);
  const supportButton = document.querySelector('[data-inbox="support"]');
  if (supportButton) supportButton.hidden = !canSeeSupport;
  if (!canSeeSupport && state.inbox === "support") {
    state.inbox = "all";
    state.view = "all";
  }
  syncNavActive();
  $("#compose-from").replaceChildren(
    ...user.senders.map((address) => {
      const option = el("option", "", address);
      option.value = address;
      return option;
    }),
  );
  await refreshList();
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector("button[type=submit]");
  button.disabled = true;
  $("#login-error").textContent = "";
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: form.elements.email.value,
        password: form.elements.password.value,
      }),
    });
    const raw = await response.text().catch(() => "");
    let data = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      data = {};
    }
    if (!response.ok) throw new Error(data.error || "Unable to sign in.");
    saveToken(data.token);
    form.elements.password.value = "";
    await enter(data.user);
  } catch (error) {
    $("#login-error").textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$("#logout").addEventListener("click", logout);

// ---- Navigation Sync & Counts ----
function syncNavActive() {
  $("#inbox-title").textContent = viewHeading();
  for (const b of $$(".sidebar-nav .nav-item")) {
    const active =
      b.dataset.inbox === state.inbox &&
      (state.inbox === "all"
        ? b.dataset.navView === state.view
        : b.dataset.navView === "all");
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  for (const b of $$(".tabs [data-view]")) {
    const active = b.dataset.view === state.view;
    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  }
}

function updateCounts(unread) {
  const total = Object.values(unread || {}).reduce((a, b) => a + b, 0);
  for (const node of $$("[data-count]")) {
    const kind = node.dataset.count;
    if (kind === "all" || kind === "unread-nav") {
      node.textContent = total ? String(total) : "";
      continue;
    }
    const address =
      kind === "personal"
        ? state.user.email
        : `${kind}@${state.user.email.split("@")[1]}`;
    const count = unread[address] || 0;
    node.textContent = count ? String(count) : "";
  }
}

function selectInboxAndView(inbox, view) {
  if (!leaveDraft()) return;
  state.replyDraft = null;
  state.inbox = inbox;
  state.view = view;
  closeDrawer();
  syncNavActive();
  readerEmpty();
  refreshList();
}

for (const button of $$(".sidebar-nav .nav-item")) {
  button.addEventListener("click", () => {
    selectInboxAndView(
      button.dataset.inbox || "all",
      button.dataset.navView || "all",
    );
  });
}

for (const button of $$(".tabs [data-view]")) {
  button.addEventListener("click", () => {
    state.view = button.dataset.view;
    syncNavActive();
    refreshList();
  });
}

// ---- Search ----
function updateSearchUi() {
  const val = $("#search").value;
  $("#search-clear").hidden = !val;
  if (state.q) {
    $("#search-banner-text").textContent = `Search results for “${state.q}”`;
    $("#search-banner").hidden = false;
  } else {
    $("#search-banner").hidden = true;
  }
}

function clearSearch() {
  $("#search").value = "";
  state.q = "";
  updateSearchUi();
  refreshList();
}

$("#search").addEventListener("input", () => {
  $("#search-clear").hidden = !$("#search").value;
  if (!$("#search").value.trim() && state.q) {
    state.q = "";
    updateSearchUi();
    refreshList();
  }
});

$("#search-clear").addEventListener("click", clearSearch);
$("#search-banner-clear").addEventListener("click", clearSearch);

$("#search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  state.q = $("#search").value.trim();
  updateSearchUi();
  if (state.layout !== "split") {
    $("#mail-layout").classList.remove("reading");
  }
  refreshList();
});

$("#refresh").addEventListener("click", () => {
  refreshList();
  if (state.thread && !state.replyDraft?.replyTo) openThread(state.thread.id);
});
$("#load-more").addEventListener("click", () => refreshList(true));

// ---- Conversation List Rendering (Gmail Style) ----
async function toggleConversationRead(item, makeUnread) {
  try {
    await api("read", { conversationId: item.id, unread: makeUnread });
    await refreshList();
    notify(
      makeUnread
        ? "Conversation marked as unread."
        : "Conversation marked as read.",
    );
  } catch (error) {
    notify(error.message);
  }
}

function renderList() {
  const root = $("#conversation-list");
  root.replaceChildren();
  const countText = state.items.length
    ? `1–${state.items.length}${state.cursor ? "+" : ""}`
    : "0";
  $("#result-count").textContent = countText;
  $("#result-count").setAttribute(
    "aria-label",
    `${state.items.length}${state.cursor ? " or more" : ""} conversations`,
  );
  if (!state.items.length) {
    root.append(
      el(
        "div",
        "empty-list",
        state.q
          ? `No conversations match “${state.q}”.`
          : state.view === "unread"
            ? "You’re all caught up — no unread messages."
            : state.view === "sent"
              ? "No sent conversations in this mailbox yet."
              : "You’re all caught up.\nMessages will appear here when they arrive.",
      ),
    );
    return;
  }
  for (const item of state.items) {
    const isSelected = item.id === state.thread?.id;
    const isUnread = Boolean(item.unread_count);
    const row = el(
      "div",
      `conversation${isSelected ? " selected" : ""}${isUnread ? " unread" : ""}`,
    );
    row.setAttribute("role", "button");
    row.tabIndex = 0;
    row.dataset.id = item.id;
    row.setAttribute("aria-pressed", String(isSelected));
    row.setAttribute(
      "aria-label",
      `${item.subject || "(No subject)"} — ${inboxName(item.inbox_type)}`,
    );

    const avatarWrap = el("div", "row-avatar-wrap");
    avatarWrap.append(
      el("span", "avatar", initials(item.from_name || item.from_email)),
    );
    if (isUnread) avatarWrap.append(el("span", "unread-dot"));

    const senderCol = el("div", "row-sender-col");
    senderCol.append(
      el(
        "span",
        "row-sender",
        item.from_name || item.from_email || "Unknown sender",
      ),
    );
    if (item.message_count > 1) {
      senderCol.append(el("span", "row-msg-count", `${item.message_count}`));
    }

    const contentCol = el("div", "row-content-col");
    if (state.inbox === "all") {
      contentCol.append(
        el("span", `badge ${item.inbox_type}`, inboxName(item.inbox_type)),
      );
    }
    contentCol.append(
      el("span", "row-subject", item.subject || "(No subject)"),
      el("span", "row-sep", "—"),
      el("span", "row-preview", item.preview || "Open conversation"),
    );

    const endCol = el("div", "row-end-col");
    endCol.append(el("span", "row-date", time(item.updated_at)));

    const hoverActions = el("div", "row-hover-actions");
    const readToggleBtn = el("button", "row-action-btn");
    readToggleBtn.type = "button";
    readToggleBtn.title = isUnread ? "Mark as read" : "Mark as unread";
    readToggleBtn.setAttribute(
      "aria-label",
      isUnread ? "Mark as read" : "Mark as unread",
    );
    readToggleBtn.append(icon(isUnread ? "mail-open" : "mail-unread"));
    readToggleBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleConversationRead(item, !isUnread);
    });
    hoverActions.append(readToggleBtn);
    endCol.append(hoverActions);

    row.append(avatarWrap, senderCol, contentCol, endCol);
    row.addEventListener("click", () => openThread(item.id));
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openThread(item.id);
      }
    });
    root.append(row);
  }
}

async function refreshList(more = false) {
  const version = ++state.listVersion;
  $("#list-error").textContent = "";
  $("#refresh").disabled = true;
  $("#refresh").classList.add("is-spinning");
  $("#load-more").disabled = true;
  const query = new URLSearchParams({
    inbox: state.inbox,
    view: state.view,
    q: state.q,
  });
  if (more && state.cursor) query.set("cursor", state.cursor);
  try {
    const data = await api(`conversations?${query}`);
    if (version !== state.listVersion) return;
    state.items = more
      ? [
          ...state.items,
          ...data.conversations.filter(
            (c) => !state.items.some((i) => i.id === c.id),
          ),
        ]
      : data.conversations;
    state.cursor = data.nextCursor;
    updateCounts(data.unread);
    renderList();
    $("#load-more").hidden = !state.cursor;
  } catch (error) {
    if (version === state.listVersion)
      $("#list-error").textContent = error.message;
  } finally {
    if (version === state.listVersion) {
      $("#refresh").disabled = false;
      $("#refresh").classList.remove("is-spinning");
      $("#load-more").disabled = false;
    }
  }
}

// ---- Thread Reader ----
function readerEmpty() {
  state.thread = null;
  state.messages = [];
  state.expandedIds = new Set();
  state.threadVersion++;
  $("#mail-layout").classList.remove("reading");
  const empty = el("div", "reader-empty");
  const symbol = el("span", "empty-symbol");
  symbol.append(icon("mail"));
  empty.append(
    symbol,
    el("h2", "", "Select a conversation"),
    el("p", "", "Choose an email from the list to read or reply."),
  );
  $("#reader").replaceChildren(empty);
}

function leaveDraft() {
  return (
    !state.replyDraft?.dirty || window.confirm("Discard your unsent reply?")
  );
}

function backToList() {
  if (!leaveDraft()) return;
  const prevId = state.thread?.id;
  state.replyDraft = null;
  $("#mail-layout").classList.remove("reading");
  if (state.layout !== "split") {
    state.thread = null;
    renderList();
  }
  if (prevId) {
    $$(".conversation")
      .find((node) => node.dataset.id === prevId)
      ?.focus({ preventScroll: true });
  }
}

async function openThread(id, older = false) {
  if (state.thread?.id !== id && state.replyDraft?.replyTo && !leaveDraft())
    return;
  if (state.thread?.id !== id) state.replyDraft = null;
  const newSelection = state.thread?.id !== id;
  const version = ++state.threadVersion;
  try {
    const data = await api(
      `conversation?${new URLSearchParams({ id, ...(older ? { before: state.older } : {}) })}`,
    );
    if (version !== state.threadVersion) return;
    state.thread = data.conversation;
    state.messages = older
      ? [...data.messages, ...state.messages]
      : data.messages;
    state.older = data.olderCursor;
    if (newSelection) {
      // Gmail behavior: expand unread messages + latest message; collapse older read ones.
      state.expandedIds = new Set();
      for (const m of state.messages) {
        if (m.unread) state.expandedIds.add(m.id);
      }
      if (state.messages.length) state.expandedIds.add(state.messages.at(-1).id);
    } else if (older) {
      // Newly loaded older messages start expanded so user immediately sees them.
      for (const m of data.messages) state.expandedIds.add(m.id);
    } else if (state.messages.length) {
      state.expandedIds.add(state.messages.at(-1).id);
    }
    renderThread();
    renderList();
    $("#mail-layout").classList.add("reading");
    if (newSelection) {
      $("#reader").focus({ preventScroll: true });
      scrollToNewest();
    }
    const inboundIds = data.messages
      .filter((m) => m.direction === "inbound")
      .map((m) => m.id);
    if (inboundIds.length) {
      await api("read", { messageIds: inboundIds });
      refreshList();
    }
  } catch (error) {
    notify(error.message);
  }
}

function foldToggle(host, label, reveal) {
  const button = el("button", "quote-toggle");
  button.type = "button";
  button.setAttribute("aria-expanded", "false");
  const text = el("span", "", `Show ${label}`);
  button.append(el("span", "quote-dots", "•••"), text);
  button.addEventListener("click", () => {
    const open = host.hidden;
    if (open) reveal();
    host.hidden = !open;
    button.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", String(open));
    text.textContent = `${open ? "Hide" : "Show"} ${label}`;
  });
  return button;
}

function renderMessageBody(card, message) {
  const designed =
    message.html_body && window.EmailRender.looksDesigned(message.html_body);
  const body = el("div", "message-body");
  const quote = el("div", "message-quote");
  quote.hidden = true;
  let quoted = "";
  let reveal = () => {};
  if (designed) {
    const split = window.EmailRender.splitQuotedHtml(message.html_body);
    quoted = split.quoted;
    body.classList.add("is-html", "is-designed");
    quote.classList.add("message-frame");
    renderHtml(body, split.body, { theme: true });
    reveal = () => {
      if (quote.dataset.rendered) return;
      quote.dataset.rendered = "1";
      renderHtml(quote, quoted, { theme: true });
    };
  } else {
    const split = window.EmailRender.splitQuotedText(
      message.text_body || message.display_text || "",
    );
    quoted = split.quoted;
    body.textContent = split.body || "(No text content)";
    quote.textContent = quoted;
  }
  card.append(body);
  if (quoted) card.append(foldToggle(quote, "quoted text", reveal), quote);
  if (!designed && window.EmailRender.htmlAddsFormatting(message.html_body)) {
    const original = el("div", "message-original message-frame");
    original.hidden = true;
    card.append(
      foldToggle(original, "original formatting", () => {
        if (original.dataset.rendered) return;
        original.dataset.rendered = "1";
        renderHtml(original, message.html_body, { theme: true });
      }),
      original,
    );
  }
}

function scrollToNewest() {
  const scrollPane = $(".reader-scroll");
  if (!scrollPane) return;
  const cards = [...scrollPane.querySelectorAll(".message-card")];
  const target = cards.find((card) => card.dataset.new) || cards.at(-1);
  // Keep subject header fully visible for short threads or when first message is unread.
  if (!target || target === cards[0] || cards.length <= 2) {
    scrollPane.scrollTop = 0;
    return;
  }
  const offset =
    target.getBoundingClientRect().top -
    scrollPane.getBoundingClientRect().top -
    16;
  scrollPane.scrollTop = Math.max(0, scrollPane.scrollTop + offset);
}

function messageSnippet(message) {
  const split = window.EmailRender.splitQuotedText(
    message.text_body || message.display_text || "",
  );
  return String(split.body || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

function renderThread() {
  const reader = $("#reader");
  reader.replaceChildren();

  // Sticky Gmail Action Bar
  const toolbar = el("div", "reader-toolbar");
  const left = el("div", "reader-toolbar-left");

  const back = el("button", "back-button");
  back.type = "button";
  back.setAttribute("aria-label", "Back to conversations");
  back.append(icon("arrow-left"), el("span", "", "Back"));
  back.addEventListener("click", backToList);
  left.append(back);

  const unreadBtn = el("button", "icon-button icon-button-sm");
  unreadBtn.type = "button";
  unreadBtn.title = "Mark as unread";
  unreadBtn.setAttribute("aria-label", "Mark as unread");
  unreadBtn.append(icon("mail-unread"));
  unreadBtn.addEventListener("click", async () => {
    try {
      await api("read", { conversationId: state.thread.id, unread: true });
      notify("Conversation marked as unread.");
      if (state.layout !== "split") {
        state.replyDraft = null;
        readerEmpty();
      }
      await refreshList();
    } catch (error) {
      notify(error.message);
    }
  });
  left.append(unreadBtn);

  if (state.messages.length > 1) {
    const allExpanded = state.messages.every((m) =>
      state.expandedIds.has(m.id),
    );
    const toggleAllBtn = el("button", "ghost-toggle");
    toggleAllBtn.type = "button";
    toggleAllBtn.textContent = allExpanded ? "Collapse earlier" : "Expand all";
    toggleAllBtn.addEventListener("click", () => {
      if (allExpanded) {
        state.expandedIds = new Set([state.messages.at(-1).id]);
      } else {
        state.expandedIds = new Set(state.messages.map((m) => m.id));
      }
      renderThread();
    });
    left.append(toggleAllBtn);
  }

  const refreshBtn = el("button", "icon-button icon-button-sm");
  refreshBtn.type = "button";
  refreshBtn.title = "Refresh conversation";
  refreshBtn.setAttribute("aria-label", "Refresh conversation");
  refreshBtn.append(icon("refresh"));
  refreshBtn.addEventListener("click", () => openThread(state.thread.id));
  left.append(refreshBtn);

  const right = el("div", "reader-toolbar-right");
  const idx = state.items.findIndex((i) => i.id === state.thread.id);
  if (idx >= 0) {
    right.append(
      el("span", "thread-pos", `${idx + 1} of ${state.items.length}`),
    );
    const prevBtn = el("button", "icon-button icon-button-sm");
    prevBtn.type = "button";
    prevBtn.title = "Newer conversation";
    prevBtn.setAttribute("aria-label", "Newer conversation");
    prevBtn.disabled = idx <= 0;
    prevBtn.append(icon("chevron-left"));
    prevBtn.addEventListener("click", () => {
      if (idx > 0) openThread(state.items[idx - 1].id);
    });
    const nextBtn = el("button", "icon-button icon-button-sm");
    nextBtn.type = "button";
    nextBtn.title = "Older conversation";
    nextBtn.setAttribute("aria-label", "Older conversation");
    nextBtn.disabled = idx >= state.items.length - 1;
    nextBtn.append(icon("chevron-right"));
    nextBtn.addEventListener("click", () => {
      if (idx < state.items.length - 1) openThread(state.items[idx + 1].id);
    });
    right.append(prevBtn, nextBtn);
  }

  toolbar.append(left, right);
  reader.append(toolbar);

  const scroll = el("div", "reader-scroll");
  const header = el("header", "reader-head");
  const subjectRow = el("div", "reader-subject-row");
  subjectRow.append(
    el("h2", "", state.thread.subject || "(No subject)"),
    el(
      "span",
      `badge ${state.thread.inbox_type}`,
      `${inboxName(state.thread.inbox_type)} inbox`,
    ),
  );
  header.append(subjectRow, el("small", "", state.thread.inbox_address));
  scroll.append(header);

  const body = el("div", "thread-body");
  scroll.append(body);
  reader.append(scroll);

  if (state.older) {
    const older = el("button", "load-more", "Load earlier messages");
    older.type = "button";
    older.addEventListener("click", () => openThread(state.thread.id, true));
    body.append(older);
  }

  const canCollapse = state.messages.length > 1;
  for (const message of state.messages) {
    const isExpanded = !canCollapse || state.expandedIds.has(message.id);
    const card = el(
      "article",
      `message-card ${message.direction}${message.unread ? " is-new" : ""}${isExpanded ? "" : " is-collapsed"}`,
    );
    if (message.unread) card.dataset.new = "1";

    if (!isExpanded) {
      const collapsedRow = el("div", "message-collapsed-row");
      const stamp = el("time", "", time(message.received_at));
      stamp.dateTime = message.received_at || "";
      stamp.title = fullTime(message.received_at);
      collapsedRow.append(
        el("span", "avatar", initials(message.from_name || message.from_email)),
        el(
          "strong",
          "",
          message.from_name || message.from_email || "Unknown sender",
        ),
        el("span", "message-collapsed-snippet", messageSnippet(message)),
        stamp,
      );
      card.append(collapsedRow);
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute(
        "aria-label",
        `Expand message from ${message.from_name || message.from_email}`,
      );
      const expand = () => {
        state.expandedIds.add(message.id);
        renderThread();
      };
      card.addEventListener("click", expand);
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          expand();
        }
      });
      body.append(card);
      continue;
    }

    const meta = el("div", `message-meta${canCollapse ? " is-collapsible" : ""}`);
    const sender = el("div");
    const metaTop = el("div", "message-meta-top");
    metaTop.append(
      el(
        "strong",
        "",
        message.from_name || message.from_email || "Unknown sender",
      ),
    );
    if (message.from_name && message.from_email) {
      metaTop.append(
        el("span", "message-sender-email", `<${message.from_email}>`),
      );
    }
    if (message.unread) metaTop.append(el("span", "pill-new", "New"));
    sender.append(metaTop);

    const addressLines = [
      addressText(message.to) ? `To: ${addressText(message.to)}` : "",
      addressText(message.cc) ? `Cc: ${addressText(message.cc)}` : "",
      message.direction === "outbound" && addressText(message.bcc)
        ? `Bcc: ${addressText(message.bcc)}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    if (addressLines) {
      sender.append(el("div", "message-addresses", addressLines));
    }

    const metaRight = el("div", "message-meta-right");
    const stamp = el("time", "", time(message.received_at, true));
    stamp.dateTime = message.received_at || "";
    stamp.title = fullTime(message.received_at);
    metaRight.append(stamp);

    if (message.delivery_status !== "pending") {
      const quickReply = el("button", "icon-button icon-button-xs");
      quickReply.type = "button";
      quickReply.title = "Reply to this message";
      quickReply.setAttribute("aria-label", "Reply to this message");
      quickReply.append(icon("reply"));
      quickReply.addEventListener("click", (event) => {
        event.stopPropagation();
        startReply(message, "reply");
      });
      metaRight.append(quickReply);
    }

    meta.append(
      el("span", "avatar", initials(message.from_name || message.from_email)),
      sender,
      metaRight,
    );
    if (canCollapse) {
      meta.addEventListener("click", () => {
        state.expandedIds.delete(message.id);
        renderThread();
      });
    }
    card.append(meta);
    renderMessageBody(card, message);

    if (message.direction === "outbound") {
      const authorLabel =
        message.created_by === state.user?.email
          ? currentProfile()?.displayName || message.created_by.split("@")[0]
          : message.created_by?.split("@")[0] || "Team";
      card.append(
        el(
          "div",
          `message-status ${message.delivery_status}`,
          message.delivery_status === "sent"
            ? `Sent · ${authorLabel}${!message.message_id ? " · Thread information pending" : ""}`
            : "Send not confirmed · Saved for retry",
        ),
      );
    }

    for (const file of message.attachments) {
      const a = el("div", "attachment");
      a.append(
        icon("attachment"),
        el("span", "", file.filename || "Unnamed attachment"),
        el(
          "small",
          "",
          `${Math.ceil(file.size_bytes / 1024)} KB · ${file.storage_status === "stored" ? "File retained" : "File not retained"}`,
        ),
      );
      card.append(a);
    }

    const actions = el("div", "message-actions");
    if (message.delivery_status !== "pending") {
      for (const [mode, name, label] of [
        ["reply", "reply", "Reply"],
        ["replyAll", "reply-all", "Reply all"],
        ["forward", "forward", "Forward"],
      ]) {
        const button = el("button", "text-button");
        button.type = "button";
        button.append(icon(name), document.createTextNode(label));
        button.addEventListener("click", () => startReply(message, mode));
        actions.append(button);
      }
    }
    if (message.can_retry) {
      const retry = el(
        "button",
        "text-button",
        message.delivery_status === "sent"
          ? "Refresh thread info"
          : "Retry saved message",
      );
      retry.type = "button";
      retry.addEventListener("click", async () => {
        retry.disabled = true;
        try {
          await api("retry", { id: message.id });
          await openThread(state.thread.id);
          notify("Message status updated.");
        } catch (error) {
          notify(error.message);
        } finally {
          retry.disabled = false;
        }
      });
      actions.append(retry);
    }
    card.append(actions);
    body.append(card);
  }

  const slot = el("div");
  slot.id = "reply-slot";
  body.append(slot);
  renderReply();
}

// ---- Inline Reply Composer ----
function quotedText(message, mode) {
  if (mode !== "forward") return "";
  const who = message.from_name
    ? `${message.from_name} <${message.from_email || ""}>`
    : message.from_email || "";
  const body =
    message.text_body ||
    window.EmailRender.htmlToPlainText(message.html_body || "") ||
    message.display_text ||
    "";
  return `\n\n---------- Forwarded message ----------\nFrom: ${who}\nDate: ${message.received_at || ""}\nSubject: ${state.thread?.subject || message.subject || ""}\n\n${body}`;
}

function startReply(message, mode) {
  if (state.replyDraft && !leaveDraft()) return;
  const recipients = window.EmailRender.replyRecipients(
    message,
    state.thread.inbox_address,
    mode,
  );
  state.replyDraft = {
    replyTo: message.id,
    mode,
    to: addressText(recipients.to),
    cc: addressText(recipients.cc),
    bcc: "",
    subject: window.EmailRender.subjectFor(
      state.thread.subject || message.subject,
      mode,
    ),
    text: quotedText(message, mode),
    dirty: false,
    requestId: crypto.randomUUID(),
  };
  renderReply();
  const input = $("#reply-body");
  input?.scrollIntoView({ block: "nearest" });
  input?.focus();
}

function renderReply() {
  const slot = $("#reply-slot");
  if (!slot) return;
  slot.replaceChildren();
  if (!state.replyDraft) {
    const target = [...state.messages]
      .reverse()
      .find((m) => m.delivery_status !== "pending");
    if (!target) return;
    const bar = el("div", "reply-trigger-bar");
    for (const [mode, iconName, label] of [
      ["reply", "reply", "Reply"],
      ["replyAll", "reply-all", "Reply all"],
      ["forward", "forward", "Forward"],
    ]) {
      const btn = el("button", "pill-outline-btn");
      btn.type = "button";
      if (mode === "reply")
        btn.setAttribute(
          "aria-label",
          `Reply from ${state.thread.inbox_address}`,
        );
      btn.append(icon(iconName), el("span", "", label));
      btn.addEventListener("click", () => startReply(target, mode));
      bar.append(btn);
    }
    bar.append(el("small", "", `Sending from ${state.thread.inbox_address}`));
    slot.append(bar);
    return;
  }

  const target = state.messages.find((m) => m.id === state.replyDraft.replyTo);
  if (!target) {
    state.replyDraft = null;
    renderReply();
    return;
  }

  const draft = state.replyDraft;
  const form = el("form", "reply-form");
  const head = el("div", "reply-head");
  const headInfo = el("div");
  const modeLabel =
    draft.mode === "forward"
      ? "Forwarding as "
      : draft.mode === "replyAll"
        ? "Reply all as "
        : "Replying as ";
  headInfo.append(
    document.createTextNode(modeLabel),
    el("strong", "", state.thread.inbox_address),
  );

  const modes = el("div", "reply-mode");
  for (const [mode, label] of [
    ["reply", "Reply"],
    ["replyAll", "Reply all"],
    ["forward", "Forward"],
  ]) {
    const button = el("button", mode === draft.mode ? "active" : "", label);
    button.type = "button";
    button.addEventListener("click", () => {
      if (mode === draft.mode) return;
      draft.mode = mode;
      const recipients = window.EmailRender.replyRecipients(
        target,
        state.thread.inbox_address,
        mode,
      );
      draft.to = addressText(recipients.to);
      draft.cc = addressText(recipients.cc);
      draft.bcc = "";
      draft.subject = window.EmailRender.subjectFor(
        state.thread.subject || target.subject,
        mode,
      );
      draft.text = quotedText(target, mode);
      draft.dirty = false;
      renderReply();
      $("#reply-body")?.focus();
    });
    modes.append(button);
  }
  head.append(headInfo, modes);

  function makeReplyRecipientRow(id, labelText, initialValue, placeholder, onUpdate) {
    const row = el("div", "recipient-field-row");
    const lbl = el("label", "recipient-label", labelText);
    lbl.htmlFor = id;
    const box = el("div", "recipient-box");
    box.dataset.recipientBox = id;
    const input = el("input", "recipient-input");
    input.id = id;
    input.placeholder = placeholder;
    input.autocomplete = "off";
    box.append(input);
    row.append(lbl, box);
    const ctrl = initRecipientInput(input, (val) => {
      onUpdate(val);
      draft.dirty = true;
    });
    if (initialValue) ctrl.setValue(initialValue);
    return { row, input, ctrl };
  }

  const fields = el("div", "reply-fields");
  const toRow = el("div", "reply-to-row");
  const toField = makeReplyRecipientRow(
    "reply-to",
    "To",
    draft.to,
    "Recipients (Space, comma, or Enter)",
    (v) => {
      draft.to = v;
    },
  );
  const toInput = toField.input;

  const copyToggles = el("div", "compose-copy-toggles");
  const ccToggle = el("button", "ghost-toggle", "Cc");
  const bccToggle = el("button", "ghost-toggle", "Bcc");
  ccToggle.type = "button";
  bccToggle.type = "button";
  copyToggles.append(ccToggle, bccToggle);
  toRow.append(toField.row, copyToggles);

  const ccField = makeReplyRecipientRow(
    "reply-cc",
    "Cc",
    draft.cc,
    "Add Cc (Space, comma, or Enter)",
    (v) => {
      draft.cc = v;
    },
  );
  const ccRow = ccField.row;
  ccRow.id = "reply-cc-row";
  const ccInput = ccField.input;

  const bccField = makeReplyRecipientRow(
    "reply-bcc",
    "Bcc",
    draft.bcc,
    "Add Bcc (Space, comma, or Enter)",
    (v) => {
      draft.bcc = v;
    },
  );
  const bccRow = bccField.row;
  bccRow.id = "reply-bcc-row";
  const bccInput = bccField.input;

  const subjectLabel = el("label", "", "Subject");
  const subjectInput = el("input");
  subjectInput.id = "reply-subject";
  subjectInput.value = draft.subject;
  subjectInput.maxLength = 998;
  subjectInput.addEventListener("input", () => {
    draft.subject = subjectInput.value;
    draft.dirty = true;
  });
  subjectLabel.append(subjectInput);

  fields.append(toRow, ccRow, bccRow, subjectLabel);
  bindCopyToggle(ccToggle, ccRow, ccInput, (value) => {
    draft.cc = value;
    draft.dirty = true;
  });
  bindCopyToggle(bccToggle, bccRow, bccInput, (value) => {
    draft.bcc = value;
    draft.dirty = true;
  });
  showCopyRow(ccToggle, ccRow, draft.cc);
  showCopyRow(bccToggle, bccRow, draft.bcc);

  const textarea = el("textarea");
  textarea.id = "reply-body";
  textarea.placeholder = "Write a reply…";
  textarea.setAttribute("aria-label", "Reply message");
  textarea.required = true;
  textarea.maxLength = 100000;
  textarea.value = draft.text;
  textarea.disabled = !!draft.attempted;
  textarea.addEventListener("input", () => {
    draft.text = textarea.value;
    draft.dirty = true;
  });
  textarea.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  const error = el("p", "error");
  error.setAttribute("role", "alert");

  const footer = el("div", "reply-footer");
  const footerLeft = el("div", "reply-footer-left");
  const send = el(
    "button",
    "primary",
    draft.attempted ? "Retry same reply" : "Send reply",
  );
  send.type = "submit";
  footerLeft.append(send);

  const sig = currentProfile()?.signature;
  if (sig) {
    const sigBtn = el("button", "ghost-toggle", "+ Signature");
    sigBtn.type = "button";
    sigBtn.addEventListener("click", () => {
      const sep = textarea.value.trim() ? "\n\n--\n" : "--\n";
      textarea.value = `${textarea.value}${sep}${sig}`;
      draft.text = textarea.value;
      draft.dirty = true;
      textarea.focus();
    });
    footerLeft.append(sigBtn);
  }

  const cancel = el("button", "cancel-reply", "Discard");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    if (draft.dirty && !window.confirm("Discard this reply?")) return;
    state.replyDraft = null;
    renderReply();
  });

  footer.append(footerLeft, cancel);
  form.append(head, fields, textarea, error, footer);
  slot.append(form);

  form.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.tagName === "INPUT")
      event.preventDefault();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    send.disabled = true;
    textarea.disabled = true;
    draft.attempted = true;
    error.textContent = "";
    try {
      const to = validateAddresses(getRecipientValue(toInput), true);
      const cc = validateAddresses(getRecipientValue(ccInput), false);
      const bcc = validateAddresses(getRecipientValue(bccInput), false);
      const message = textarea.value.trim();
      if (!message) throw new Error("Write a message of up to 100 KB.");
      const result = await api("send", {
        replyTo: draft.replyTo,
        mode: draft.mode,
        to,
        cc,
        bcc,
        subject: subjectInput.value,
        message,
        requestId: draft.requestId,
      });
      state.replyDraft = null;
      await openThread(result.conversationId);
      notify(
        result.threadingPending
          ? "Sent. Thread information can be refreshed from this message."
          : "Reply sent and saved.",
      );
    } catch (e) {
      error.textContent = e.message;
      if (e.status === 400 || !e.status) {
        draft.attempted = false;
        draft.requestId = crypto.randomUUID();
        textarea.disabled = false;
        send.textContent = "Send reply";
      } else {
        send.textContent = "Retry same reply";
      }
    } finally {
      send.disabled = false;
    }
  });
}

// ---- Gmail Floating Compose Dock ----
function resetComposer() {
  $("#compose-form").reset();
  clearRecipientField($("#compose-to"));
  clearRecipientField($("#compose-cc"));
  clearRecipientField($("#compose-bcc"));
  setEditorHtml($("#compose-body"), "");
  state.composeInitialHtml = "";
  $("#compose-cc-row").hidden = true;
  $("#compose-bcc-row").hidden = true;
  $("#toggle-cc").setAttribute("aria-pressed", "false");
  $("#toggle-bcc").setAttribute("aria-pressed", "false");
  $("#compose-preview").hidden = true;
  $("#compose-body").hidden = false;
  $("#compose-toolbar").hidden = false;
  closeInlineInsert();
  $("#compose-preview-toggle").textContent = "Preview";
  $("#compose-error").textContent = "";
  $("#compose-form button[type=submit] span").textContent = "Send message";
  $("#compose-form")
    .querySelectorAll("input,select")
    .forEach((node) => (node.disabled = false));
  state.composePreviewing = false;
  state.composeMinimized = false;
  state.composeExpanded = false;
  $("#composer").classList.remove("is-minimized", "is-expanded");
  $("#expand-compose").setAttribute("aria-pressed", "false");
  setIcon($("#expand-compose svg"), "expand");
}

function appendComposeSignature() {
  const sig = currentProfile()?.signature;
  if (!sig) return;
  const sigHtml = `<br><br><div class="email-signature">--<br>${window.EmailRender.textToHtml(sig)}</div>`;
  const editor = $("#compose-body");
  editor.innerHTML = `${editor.innerHTML}${sigHtml}`;
  setEditorEmpty(editor);
}

function openCompose() {
  closeDrawer();
  if (!state.composeRequest) {
    resetComposer();
    const preferred =
      state.inbox === "support" || state.inbox === "admin"
        ? `${state.inbox}@${state.user.email.split("@")[1]}`
        : state.user.email;
    $("#compose-from").value = (state.user.senders || []).includes(preferred)
      ? preferred
      : state.user.email;
    const p = currentProfile();
    if (p?.autoSignature && p.signature) {
      appendComposeSignature();
      state.composeInitialHtml = editorHtml($("#compose-body"));
    }
    state.composeRequest = { requestId: crypto.randomUUID() };
  }
  state.composeMinimized = false;
  $("#composer").classList.remove("is-minimized");
  $("#composer").hidden = false;
  $("#compose-to").focus();
}

function composeIsDirty() {
  const current = editorHtml($("#compose-body"));
  if (!editorHasContent($("#compose-body"))) return false;
  return current !== state.composeInitialHtml;
}

function closeCompose() {
  if (
    (composeIsDirty() || state.composeRequest?.payload) &&
    !window.confirm(
      state.composeRequest?.payload
        ? "This send may already be saved. Close and check the conversation list?"
        : "Discard this unsent message?",
    )
  )
    return;
  state.composeRequest = null;
  resetComposer();
  $("#composer").hidden = true;
  refreshList();
}

$("#compose").addEventListener("click", openCompose);
$("#mobile-compose").addEventListener("click", openCompose);
$("#close-compose").addEventListener("click", (event) => {
  event.stopPropagation();
  closeCompose();
});
$("#minimize-compose").addEventListener("click", (event) => {
  event.stopPropagation();
  state.composeMinimized = !state.composeMinimized;
  if (state.composeMinimized) {
    state.composeExpanded = false;
    $("#composer").classList.remove("is-expanded");
    $("#expand-compose").setAttribute("aria-pressed", "false");
    setIcon($("#expand-compose svg"), "expand");
  }
  $("#composer").classList.toggle("is-minimized", state.composeMinimized);
});
$("#expand-compose").addEventListener("click", (event) => {
  event.stopPropagation();
  state.composeMinimized = false;
  state.composeExpanded = !state.composeExpanded;
  $("#composer").classList.remove("is-minimized");
  $("#composer").classList.toggle("is-expanded", state.composeExpanded);
  $("#expand-compose").setAttribute("aria-pressed", String(state.composeExpanded));
  setIcon(
    $("#expand-compose svg"),
    state.composeExpanded ? "collapse" : "expand",
  );
});
$("#compose-header-bar").addEventListener("click", () => {
  if (state.composeMinimized) {
    state.composeMinimized = false;
    $("#composer").classList.remove("is-minimized");
  }
});

$("#compose-signature-btn").addEventListener("click", () => {
  appendComposeSignature();
  $("#compose-body").focus();
});

initRecipientInput($("#compose-to"));
initRecipientInput($("#compose-cc"));
initRecipientInput($("#compose-bcc"));
bindCopyToggle($("#toggle-cc"), $("#compose-cc-row"), $("#compose-cc"));
bindCopyToggle($("#toggle-bcc"), $("#compose-bcc-row"), $("#compose-bcc"));
fillToolbar($("#compose-toolbar"), $("#compose-body"));
bindEditor($("#compose-body"));

$("#compose-body").addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    $("#compose-form").requestSubmit();
  }
});

$("#compose-preview-toggle").addEventListener("click", () => {
  state.composePreviewing = !state.composePreviewing;
  const previewing = state.composePreviewing;
  $("#compose-body").hidden = previewing;
  $("#compose-toolbar").hidden = previewing;
  if (previewing) closeInlineInsert();
  $("#compose-preview").hidden = !previewing;
  $("#compose-preview-toggle").textContent = previewing ? "Edit" : "Preview";
  if (previewing)
    renderHtml(
      $("#compose-preview"),
      window.EmailRender.sanitizeEmailHtml(editorHtml($("#compose-body"))),
    );
});

$("#compose-form").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && event.target.tagName === "INPUT")
    event.preventDefault();
});

$("#compose-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget,
    button = form.querySelector("button[type=submit]"),
    labelSpan = button.querySelector("span");
  button.disabled = true;
  $("#compose-error").textContent = "";
  const request = state.composeRequest;
  try {
    if (!request.payload) {
      const to = validateAddresses(getRecipientValue($("#compose-to")), true);
      const cc = validateAddresses(getRecipientValue($("#compose-cc")), false);
      const bcc = validateAddresses(getRecipientValue($("#compose-bcc")), false);
      const html = window.EmailRender.sanitizeEmailHtml(
        editorHtml($("#compose-body")),
      );
      const message = editorText($("#compose-body"));
      if (!message && !html)
        throw new Error("Write a message of up to 100 KB.");
      request.payload = {
        requestId: request.requestId,
        from: $("#compose-from").value,
        to,
        cc,
        bcc,
        subject: $("#compose-subject").value,
        message,
        html,
      };
    }
    form
      .querySelectorAll("input,select")
      .forEach((node) => (node.disabled = true));
    const result = await api("send", request.payload);
    state.composeRequest = null;
    resetComposer();
    $("#composer").hidden = true;
    await refreshList();
    await openThread(result.conversationId);
    notify("Message sent and saved.");
  } catch (error) {
    $("#compose-error").textContent = error.message;
    if (error.status === 400 || !error.status) {
      state.composeRequest = { requestId: crypto.randomUUID() };
      form
        .querySelectorAll("input,select")
        .forEach((node) => (node.disabled = false));
      labelSpan.textContent = "Send message";
    } else {
      labelSpan.textContent = "Retry same message";
    }
  } finally {
    button.disabled = false;
  }
});

// ---- Gmail Keyboard Shortcuts ----
document.addEventListener("keydown", (event) => {
  if (!state.user) return;
  if ($("#account-modal").open) return;
  if (event.key === "Escape") {
    if (!$("#account-popover").hidden) {
      closeAccountPopover();
      return;
    }
    if ($("#workspace").classList.contains("drawer-open")) {
      closeDrawer();
      return;
    }
    if (!$("#composer").hidden && !state.composeMinimized) {
      closeCompose();
      return;
    }
    if (
      $("#mail-layout").classList.contains("reading") &&
      state.layout !== "split"
    ) {
      backToList();
    }
    return;
  }
  const tag = event.target?.tagName;
  if (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    event.target?.isContentEditable ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  )
    return;

  if (event.key === "c") {
    event.preventDefault();
    openCompose();
  } else if (event.key === "/") {
    event.preventDefault();
    $("#search").focus();
  } else if (event.key === "r") {
    event.preventDefault();
    refreshList();
    if (state.thread && !state.replyDraft?.replyTo) openThread(state.thread.id);
  } else if (event.key === "u") {
    if ($("#mail-layout").classList.contains("reading")) {
      event.preventDefault();
      backToList();
    }
  } else if (event.key === "j" || event.key === "k") {
    if (!state.items.length) return;
    const idx = state.thread
      ? state.items.findIndex((i) => i.id === state.thread.id)
      : -1;
    const next =
      event.key === "j"
        ? Math.min(state.items.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    if (next !== idx && state.items[next]) {
      event.preventDefault();
      openThread(state.items[next].id);
    }
  }
});

window.addEventListener("beforeunload", (event) => {
  if (state.replyDraft?.dirty || composeIsDirty()) {
    event.preventDefault();
    event.returnValue = "";
  }
});

// ---- Bootstrap ----
async function bootstrap() {
  if (!token()) return;
  try {
    const data = await api("me");
    if (data.token) saveToken(data.token);
    await enter(data.user);
  } catch (error) {
    $("#login-error").textContent = error.message;
  }
}

bootstrap();
