(() => {
  const ALLOWED_TAGS = new Set([
    "A",
    "ABBR",
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "B",
    "BDI",
    "BDO",
    "BIG",
    "BLOCKQUOTE",
    "BR",
    "BUTTON",
    "CAPTION",
    "CENTER",
    "CITE",
    "CODE",
    "COL",
    "COLGROUP",
    "DD",
    "DEL",
    "DETAILS",
    "DFN",
    "DIV",
    "DL",
    "DT",
    "EM",
    "FIGCAPTION",
    "FIGURE",
    "FONT",
    "FOOTER",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HEADER",
    "HR",
    "I",
    "IMG",
    "INS",
    "KBD",
    "LI",
    "MAIN",
    "MARK",
    "NAV",
    "OL",
    "P",
    "PRE",
    "Q",
    "S",
    "SAMP",
    "SECTION",
    "SMALL",
    "SPAN",
    "STRONG",
    "STYLE",
    "SUB",
    "SUMMARY",
    "SUP",
    "TABLE",
    "TBODY",
    "TD",
    "TFOOT",
    "TH",
    "THEAD",
    "TIME",
    "TR",
    "TT",
    "U",
    "UL",
    "VAR",
  ]);
  const ALLOWED_CSS = new Set([
    "background",
    "background-color",
    "background-image",
    "background-position",
    "background-repeat",
    "background-size",
    "align-content",
    "align-items",
    "align-self",
    "border",
    "border-bottom",
    "border-bottom-color",
    "border-bottom-left-radius",
    "border-bottom-right-radius",
    "border-bottom-style",
    "border-bottom-width",
    "border-collapse",
    "border-color",
    "border-left",
    "border-left-color",
    "border-left-style",
    "border-left-width",
    "border-radius",
    "border-right",
    "border-right-color",
    "border-right-style",
    "border-right-width",
    "border-spacing",
    "border-style",
    "border-top",
    "border-top-color",
    "border-top-left-radius",
    "border-top-right-radius",
    "border-top-style",
    "border-top-width",
    "border-width",
    "box-shadow",
    "box-sizing",
    "caption-side",
    "clear",
    "color",
    "column-gap",
    "direction",
    "display",
    "flex",
    "flex-basis",
    "flex-direction",
    "flex-flow",
    "flex-grow",
    "flex-shrink",
    "flex-wrap",
    "float",
    "font",
    "font-family",
    "font-size",
    "font-style",
    "font-variant",
    "font-weight",
    "gap",
    "height",
    "justify-content",
    "left",
    "letter-spacing",
    "line-height",
    "list-style",
    "list-style-position",
    "list-style-type",
    "margin",
    "margin-bottom",
    "margin-left",
    "margin-right",
    "margin-top",
    "max-height",
    "max-width",
    "min-height",
    "min-width",
    "object-fit",
    "object-position",
    "opacity",
    "order",
    "outline",
    "outline-offset",
    "overflow",
    "overflow-wrap",
    "overflow-x",
    "overflow-y",
    "padding",
    "padding-bottom",
    "padding-left",
    "padding-right",
    "padding-top",
    "position",
    "right",
    "row-gap",
    "table-layout",
    "text-align",
    "text-decoration",
    "text-indent",
    "text-overflow",
    "text-shadow",
    "text-transform",
    "top",
    "vertical-align",
    "visibility",
    "white-space",
    "width",
    "word-break",
    "word-spacing",
    "word-wrap",
    "z-index",
  ]);
  const EMAIL_ADDRESS =
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
  const FRAME_CSS = `
    html, body { margin: 0; padding: 0; }
    img { max-width: 100%; }
  `;
  // "Designed" means the message carries its own layout and must render
  // untouched in a frame. Images alone do not qualify: most replies from
  // Gmail/Outlook carry only a tracking pixel or a signature logo, and
  // framing those shows a white page of light-theme text inside a dark
  // mailbox. Those read far better as themed text.
  function looksDesigned(html) {
    const raw = String(html || "");
    return (
      /<table\b/i.test(raw) ||
      /<(?:td|th|tr)\b/i.test(raw) ||
      /\bbgcolor\s*=/i.test(raw) ||
      /<style[\s>]/i.test(raw)
    );
  }
  // Open-tracking and layout spacer images. Dropping them keeps senders from
  // logging every read and stops 1px images from forcing a frame.
  function isTrackingPixel(node) {
    const tiny = (w, h) => w >= 0 && w <= 3 && h >= 0 && h <= 3;
    if (
      tiny(
        parseFloat(node.getAttribute("width")),
        parseFloat(node.getAttribute("height")),
      )
    )
      return true;
    const style = parseStyle(node.getAttribute("style"));
    if (tiny(parseFloat(style.width), parseFloat(style.height))) return true;
    return /display\s*:\s*none/i.test(node.getAttribute("style") || "");
  }
  function hasOwnBackground(html) {
    const raw = String(html || "");
    return /\bbgcolor\s*=/i.test(raw) || /background(?:-color)?\s*:/i.test(raw);
  }

  function parseStyle(style) {
    const map = {};
    for (const chunk of String(style || "").split(";")) {
      const index = chunk.indexOf(":");
      if (index < 0) continue;
      const property = chunk.slice(0, index).trim().toLowerCase();
      const value = chunk.slice(index + 1).trim();
      if (property && value) map[property] = value;
    }
    return map;
  }

  function normalizeUrl(value) {
    const url = String(value || "").trim();
    if (/^\/\/[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z]{2,}/.test(url))
      return `https:${url}`;
    return url;
  }

  function safeHref(value) {
    const href = normalizeUrl(value);
    if (!href || href.length > 2000) return null;
    if (
      /^(https?:|mailto:)/i.test(href) &&
      !/^https?:\/\/javascript\b/i.test(href)
    )
      return href;
    if (href.startsWith("#") && /^#[A-Za-z][\w:-]*$/.test(href)) return href;
    return null;
  }

  function safeResourceUrl(value, kind = "img") {
    const url = normalizeUrl(value);
    if (!url || url.length > 8000) return false;
    if (/^(https?:\/\/)/i.test(url)) return true;
    if (kind === "img" && /^cid:[^\s<>]+$/i.test(url)) return true;
    if (
      kind === "img" &&
      /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(url)
    )
      return true;
    if (
      kind === "css" &&
      /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(url)
    )
      return true;
    return false;
  }

  function cssUrlSafe(value) {
    const urls = [
      ...String(value).matchAll(/url\s*\(\s*(['"]?)([^)'"]+)\1\s*\)/gi),
    ];
    if (!urls.length) return !/url\s*\(/i.test(value);
    return urls.every((match) => safeResourceUrl(match[2].trim(), "css"));
  }

  function propertyAllowed(property) {
    return !/^(behavior|-moz-binding|binding|accelerator)$/i.test(property);
  }

  function cssValueAllowed(property, value) {
    const trimmed = String(value || "").trim();
    if (!trimmed || trimmed.length > 800) return false;
    if (
      /javascript:|expression\s*\(|-moz-binding|behavior\s*:|@import/i.test(
        trimmed,
      )
    )
      return false;
    if (!cssUrlSafe(trimmed)) return false;
    if (property === "position" && !/^(static|relative)\b/i.test(trimmed))
      return false;
    return true;
  }

  function sanitizeStyleAttribute(style) {
    const declarations = [];
    for (const [property, value] of Object.entries(parseStyle(style))) {
      if (propertyAllowed(property) && cssValueAllowed(property, value))
        declarations.push(`${property}: ${value}`);
    }
    return declarations.join("; ");
  }

  function safeSelector(selector) {
    const value = String(selector || "").trim();
    if (!value || value.length > 800) return false;
    if (
      /javascript:|expression\s*\(|@import|<\/style|@font-face|@keyframes|@charset|@layer|@supports/i.test(
        value,
      )
    )
      return false;
    return true;
  }

  function matchingBrace(text, openIndex) {
    let depth = 0;
    for (let i = openIndex; i < text.length; i++) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  function sanitizeCssRules(text) {
    const kept = [];
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open < 0) break;
      const selector = text.slice(i, open).trim();
      const close = matchingBrace(text, open);
      if (close < 0) break;
      const body = text.slice(open + 1, close);
      i = close + 1;
      if (/^@media\b/i.test(selector)) {
        if (!safeSelector(selector)) continue;
        const inner = sanitizeCssRules(body);
        if (inner) kept.push(`${selector} { ${inner} }`);
        continue;
      }
      if (/^@/i.test(selector)) continue;
      if (!safeSelector(selector)) continue;
      const declarations = sanitizeStyleAttribute(body);
      if (declarations) kept.push(`${selector} { ${declarations} }`);
    }
    return kept.join("\n");
  }

  function sanitizeCssText(css) {
    let text = String(css || "")
      .replace(/<\/style/gi, "")
      .replace(/</g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/@import[^;{}]*;?/gi, "");
    text = text.replace(
      /url\s*\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,
      (all, quote, url) => {
        const normalized = normalizeUrl(url.trim());
        return safeResourceUrl(normalized, "css")
          ? `url(${quote}${normalized}${quote})`
          : "none";
      },
    );
    return sanitizeCssRules(text);
  }

  function isTransparent(value) {
    return (
      !value ||
      /^(transparent|rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\))$/i.test(value)
    );
  }

  function classifyAnchor(anchor, parent) {
    const elements = [...anchor.children];
    const hasText = [...anchor.childNodes].some(
      (node) => node.nodeType === 3 && node.textContent.trim(),
    );
    if (
      elements.length &&
      elements.every(
        (node) => node.tagName === "IMG" || node.tagName === "BR",
      ) &&
      elements.some((node) => node.tagName === "IMG") &&
      !hasText
    )
      return "linked-image";
    const style = parseStyle(anchor.getAttribute("style"));
    const className = `${anchor.className || ""} ${anchor.id || ""}`;
    if (/\b(btn|button|cta|pill)\b/i.test(className)) return "button";
    const parentStyle = parseStyle(parent?.getAttribute?.("style") || "");
    const background =
      style["background-color"] ||
      style.background ||
      anchor.getAttribute("bgcolor") ||
      parentStyle["background-color"] ||
      parentStyle.background ||
      parent?.getAttribute?.("bgcolor");
    const display = String(style.display || "").toLowerCase();
    const padding =
      style.padding ||
      style["padding-top"] ||
      style["padding-left"] ||
      style["padding-right"] ||
      style["padding-bottom"];
    const boxed = /inline-block|block|inline-flex|flex/.test(display);
    if (
      !isTransparent(background) &&
      (boxed || padding || style["border-radius"])
    )
      return "button";
    if (parent?.getAttribute?.("bgcolor") && (boxed || padding))
      return "button";
    return "link";
  }

  const COPY_ATTRS = new Set([
    "href",
    "src",
    "style",
    "class",
    "id",
    "alt",
    "title",
    "width",
    "height",
    "bgcolor",
    "background",
    "align",
    "valign",
    "colspan",
    "rowspan",
    "cellpadding",
    "cellspacing",
    "border",
    "role",
    "dir",
    "lang",
    "color",
    "face",
    "size",
    "target",
    "rel",
    "type",
    "start",
    "data-email-role",
    "referrerpolicy",
    "loading",
    "decoding",
    "nowrap",
    "hspace",
    "vspace",
  ]);

  function copySafeAttributes(source, dest) {
    for (const attr of [...source.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc") continue;
      if (COPY_ATTRS.has(name)) dest.setAttribute(attr.name, attr.value);
    }
    const style = sanitizeStyleAttribute(dest.getAttribute("style") || "");
    if (style) dest.setAttribute("style", style);
    else dest.removeAttribute("style");
  }

  function sanitizeInto(source, dest) {
    for (const node of [...source.childNodes]) {
      if (node.nodeType === 3) {
        dest.append(document.createTextNode(node.textContent));
        continue;
      }
      if (node.nodeType !== 1) continue;
      const tag = node.tagName;
      if (
        tag === "SCRIPT" ||
        tag === "IFRAME" ||
        tag === "OBJECT" ||
        tag === "EMBED" ||
        tag === "LINK" ||
        tag === "META" ||
        tag === "BASE" ||
        tag === "FORM" ||
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "SVG" ||
        tag === "MATH" ||
        tag === "VIDEO" ||
        tag === "AUDIO" ||
        tag === "TEMPLATE"
      )
        continue;
      if (tag === "STYLE") {
        const css = sanitizeCssText(node.textContent);
        if (!css.trim()) continue;
        const style = document.createElement("style");
        style.textContent = css;
        dest.append(style);
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        sanitizeInto(node, dest);
        continue;
      }
      const nextTag = tag === "BUTTON" ? "SPAN" : tag;
      const copy = document.createElement(nextTag.toLowerCase());
      copySafeAttributes(node, copy);
      if (nextTag === "A") {
        const href = safeHref(copy.getAttribute("href"));
        if (href) {
          copy.setAttribute("href", href);
          if (/^https?:/i.test(href)) {
            copy.setAttribute("target", "_blank");
            copy.setAttribute("rel", "noopener noreferrer nofollow");
          }
        } else copy.removeAttribute("href");
        copy.setAttribute("referrerpolicy", "no-referrer");
      }
      if (nextTag === "IMG") {
        const src = normalizeUrl(copy.getAttribute("src"));
        if (!safeResourceUrl(src, "img") || isTrackingPixel(copy)) continue;
        copy.setAttribute("src", src);
        copy.setAttribute("referrerpolicy", "no-referrer");
        copy.setAttribute("loading", "lazy");
        copy.setAttribute("decoding", "async");
        if (!copy.hasAttribute("alt")) copy.setAttribute("alt", "");
      }
      sanitizeInto(node, copy);
      if (nextTag === "A") {
        copy.setAttribute("data-email-role", classifyAnchor(copy, dest));
        if (!copy.getAttribute("href") && !copy.querySelector("img")) {
          dest.append(...copy.childNodes);
          continue;
        }
      }
      dest.append(copy);
    }
  }

  function sanitizeEmailHtml(html) {
    const raw = String(html || "");
    if (!raw.trim()) return "";
    const parsed = new DOMParser().parseFromString(raw, "text/html");
    const wrap = document.createElement("div");
    parsed.querySelectorAll("head style").forEach((style) => {
      const css = sanitizeCssText(style.textContent);
      if (css.trim()) {
        const node = document.createElement("style");
        node.textContent = css;
        wrap.append(node);
      }
    });
    const body = parsed.body;
    const presentational =
      body.getAttribute("style") ||
      body.getAttribute("bgcolor") ||
      body.getAttribute("background") ||
      body.getAttribute("width") ||
      body.getAttribute("align");
    if (presentational) {
      const canvas = document.createElement("div");
      canvas.className = "email-canvas";
      copySafeAttributes(body, canvas);
      const existing = canvas.getAttribute("class");
      canvas.className = ["email-canvas", existing].filter(Boolean).join(" ");
      sanitizeInto(body, canvas);
      wrap.append(canvas);
    } else {
      sanitizeInto(body, wrap);
    }
    return wrap.innerHTML;
  }

  function sizeFrame(iframe) {
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const height = Math.max(
        doc.body ? doc.body.scrollHeight : 0,
        doc.documentElement ? doc.documentElement.scrollHeight : 0,
        40,
      );
      iframe.style.height = `${height}px`;
    } catch {
      /* sandbox without same-origin */
    }
  }

  // The mailbox paints its own dark surface, so an author's text and
  // background colors -- picked for a white page -- cannot come with them.
  // Framed mail keeps its colors; mail rendered inline is themed instead.
  const THEMED_AWAY = new Set([
    "color",
    "background",
    "background-color",
    "background-image",
  ]);
  function applyTheme(root) {
    for (const node of root.querySelectorAll("style")) node.remove();
    for (const node of root.querySelectorAll("[bgcolor]"))
      node.removeAttribute("bgcolor");
    for (const node of root.querySelectorAll("font[color]"))
      node.removeAttribute("color");
    for (const node of root.querySelectorAll("[style]")) {
      const kept = Object.entries(parseStyle(node.getAttribute("style")))
        .filter(([property]) => !THEMED_AWAY.has(property))
        .map(([property, value]) => `${property}: ${value}`)
        .join("; ");
      if (kept) node.setAttribute("style", kept);
      else node.removeAttribute("style");
    }
  }

  function renderEmail(host, html, options = {}) {
    const safe = sanitizeEmailHtml(html);
    const designed = looksDesigned(html) || looksDesigned(safe);
    host.classList.toggle("is-designed", designed);
    host.classList.toggle("is-simple", !designed);
    if (!designed) {
      const wrap = document.createElement("div");
      wrap.className = "email-simple";
      wrap.innerHTML = safe || "";
      if (options.theme) applyTheme(wrap);
      host.replaceChildren(wrap);
      return wrap;
    }
    const ownBackground = hasOwnBackground(html) || hasOwnBackground(safe);
    const iframe = document.createElement("iframe");
    iframe.className = "email-iframe";
    iframe.title = "Email message";
    iframe.setAttribute(
      "sandbox",
      "allow-popups allow-popups-to-escape-sandbox allow-same-origin",
    );
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.setAttribute("scrolling", "no");
    const paint = ownBackground
      ? "html,body{background:transparent}"
      : "html,body{background:#fff;color:#222}";
    iframe.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>${FRAME_CSS}${paint}</style></head><body>${
      safe || "<p>This message has no HTML content.</p>"
    }</body></html>`;
    iframe.addEventListener("load", () => {
      sizeFrame(iframe);
      try {
        const doc = iframe.contentDocument;
        if (!doc) return;
        doc.querySelectorAll("img").forEach((img) => {
          img.addEventListener("load", () => sizeFrame(iframe));
          img.addEventListener("error", () => {
            if (img.dataset.broken) return;
            img.dataset.broken = "1";
            img.style.outline = "1px dashed #d0d7de";
            sizeFrame(iframe);
          });
        });
      } catch {
        /* ignore */
      }
    });
    host.replaceChildren(iframe);
    return iframe;
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function textToHtml(text) {
    const trimmed = String(text || "");
    if (!trimmed.trim()) return "";
    return `<div>${escapeHtml(trimmed).replace(/\r\n|\r|\n/g, "<br>")}</div>`;
  }

  function htmlToPlainText(html) {
    const node = document.createElement("div");
    node.innerHTML = sanitizeEmailHtml(html);
    return (node.innerText || "").trim();
  }

  function normalizeAddress(value) {
    return String(value || "")
      .trim()
      .toLowerCase();
  }

  function expandAddresses(list) {
    return (Array.isArray(list) ? list : [])
      .flatMap((entry) =>
        entry && Array.isArray(entry.group) ? entry.group : [entry],
      )
      .map((entry) => ({
        name: String(entry?.name || ""),
        address: normalizeAddress(entry?.address),
      }))
      .filter((entry) => entry.address);
  }

  function uniqueAddresses(list) {
    const seen = new Set();
    const result = [];
    for (const entry of list || []) {
      if (!entry?.address || seen.has(entry.address)) continue;
      seen.add(entry.address);
      result.push(entry);
    }
    return result;
  }

  function formatAddresses(list) {
    return expandAddresses(list)
      .map((entry) => entry.address)
      .join(", ");
  }

  function subjectFor(subject, mode) {
    const value = String(subject || "").trim() || "(No subject)";
    if (mode === "forward")
      return /^fwd:/i.test(value) ? value : `Fwd: ${value}`;
    if (mode === "reply" || mode === "replyAll")
      return /^re:/i.test(value) ? value : `Re: ${value}`;
    return value;
  }

  function replyRecipients(parent, inboxAddress, mode = "reply") {
    const inbox = normalizeAddress(inboxAddress);
    const from = parent?.from_email
      ? [
          {
            name: parent.from_name || "",
            address: normalizeAddress(parent.from_email),
          },
        ]
      : [];
    const replyTo = expandAddresses(parent?.reply_to);
    const to = expandAddresses(parent?.to);
    const cc = expandAddresses(parent?.cc);
    const sender = replyTo.length ? replyTo : from;
    if (mode === "forward") return { to: [], cc: [], bcc: [] };
    if (mode === "reply") {
      const targets =
        parent?.direction === "outbound"
          ? to.filter((entry) => entry.address !== inbox)
          : sender.filter((entry) => entry.address !== inbox);
      return {
        to: uniqueAddresses(targets.length ? targets : sender),
        cc: [],
        bcc: [],
      };
    }
    if (parent?.direction === "outbound") {
      const nextTo = uniqueAddresses(
        to.filter((entry) => entry.address !== inbox),
      );
      return {
        to: nextTo.length ? nextTo : uniqueAddresses(to),
        cc: uniqueAddresses(
          cc.filter(
            (entry) =>
              entry.address !== inbox &&
              !nextTo.some((item) => item.address === entry.address),
          ),
        ),
        bcc: [],
      };
    }
    const primary = uniqueAddresses(
      sender.filter((entry) => entry.address !== inbox),
    );
    const nextTo = uniqueAddresses([
      ...primary,
      ...to.filter(
        (entry) =>
          entry.address !== inbox &&
          !primary.some((item) => item.address === entry.address),
      ),
    ]);
    return {
      to: nextTo.length ? nextTo : uniqueAddresses(sender),
      cc: uniqueAddresses(
        cc.filter(
          (entry) =>
            entry.address !== inbox &&
            !nextTo.some((item) => item.address === entry.address),
        ),
      ),
      bcc: [],
    };
  }

  function buildQuoteHtml(parent) {
    const when = parent?.received_at
      ? new Date(parent.received_at).toUTCString()
      : "";
    const who = escapeHtml(
      parent?.from_name || parent?.from_email || "Unknown",
    );
    const inner = parent?.html_body
      ? sanitizeEmailHtml(parent.html_body)
      : textToHtml(parent?.text_body || parent?.display_text || "");
    return `<div class="email-quote" style="margin-top:16px;padding-top:12px;border-top:1px solid #d0d7de;"><p style="color:#656d76;font-size:13px;margin:0 0 8px;">On ${escapeHtml(when)}, ${who} wrote:</p><blockquote type="cite" style="margin:0;padding:0 0 0 12px;border-left:2px solid #d0d7de;">${inner}</blockquote></div>`;
  }

  function buildForwardHtml(parent) {
    const who = parent?.from_name
      ? `${parent.from_name} <${parent.from_email || ""}>`
      : parent?.from_email || "";
    const to = formatAddresses(parent?.to);
    const inner = parent?.html_body
      ? sanitizeEmailHtml(parent.html_body)
      : textToHtml(parent?.text_body || parent?.display_text || "");
    return `<div class="email-forward" style="margin-top:16px;padding-top:12px;border-top:1px solid #d0d7de;"><p style="color:#656d76;font-size:13px;margin:0 0 12px;">---------- Forwarded message ----------<br>From: ${escapeHtml(who)}<br>Date: ${escapeHtml(parent?.received_at || "")}<br>Subject: ${escapeHtml(parent?.subject || "")}<br>To: ${escapeHtml(to)}</p>${inner}</div>`;
  }

  // Reply quoting, per client. Each of these wraps the whole quoted history
  // in one subtree, so lifting the subtree out leaves exactly the new text --
  // whether the sender top-posted or bottom-posted.
  const QUOTE_SUBTREE =
    ".gmail_quote,.gmail_quote_container,.yahoo_quoted,.moz-cite-prefix," +
    ".protonmail_quote,.zmail_extra,.tutanota_quote,blockquote[type=cite]," +
    "#mail-editor-reference-message-container";
  // Outlook instead drops a header div and leaves the quote as its siblings,
  // so everything from the marker to the end of the message is quoted.
  const QUOTE_TAIL = "[id^=divRplyFwdMsg],#appendonsend";
  // "On <date> <someone> wrote:", however the client wrapped or ordered it.
  // An "On"/"At" opener or a bracketed address is required so that an ordinary
  // sentence ending in "wrote:" does not start a quote.
  const ATTRIBUTION =
    /^\s*(?:(?:on|at)\b[\s\S]{10,400}?|[\s\S]{0,200}?<[^<>@\s]+@[^<>\s]+>[\s\S]{0,40}?)\bwrote\s*:\s*$/i;
  // A hard separator: nothing a sender writes ever follows one of these, so
  // the rest of the message is history.
  const DIVIDER =
    /^\s*(?:-{2,}\s*(?:original message|forwarded message|original-nachricht)\s*-{2,}|_{10,})\s*$/i;
  const isQuoteLead = (value) => {
    const text = String(value || "").trim();
    return ATTRIBUTION.test(text) || DIVIDER.test(text);
  };

  function takeTrailingQuote(container, quoted) {
    const marker = container.querySelector(QUOTE_TAIL);
    if (!marker || marker.parentNode !== container) return;
    let first = marker;
    const divider = first.previousElementSibling;
    if (divider && divider.tagName === "HR") first = divider;
    const tail = [];
    for (let node = first; node; node = node.nextSibling) tail.push(node);
    quoted.append(...tail);
  }

  // An attribution line followed by a blockquote, with no client class to go
  // on. Common from clients that hand-roll their quoting.
  function takeAttributedQuote(container, quoted) {
    for (const block of [...container.querySelectorAll("blockquote")]) {
      // Anything already inside a client's quote subtree has been lifted out.
      if (block.parentElement?.closest(QUOTE_SUBTREE)) continue;
      const lead = block.previousElementSibling;
      if (!lead || !isQuoteLead(lead.textContent)) continue;
      quoted.append(lead, block);
    }
  }

  // Splits a message body into the text the sender just wrote and the history
  // they quoted underneath it. Returns HTML strings; `quoted` is "" when the
  // message carries no quote.
  function splitQuotedHtml(html) {
    const container = document.createElement("div");
    container.innerHTML = sanitizeEmailHtml(html);
    const quoted = document.createElement("div");
    takeTrailingQuote(container, quoted);
    const roots = [...container.querySelectorAll(QUOTE_SUBTREE)].filter(
      (node) => !node.parentElement?.closest(QUOTE_SUBTREE),
    );
    for (const root of roots) {
      const lead = root.previousElementSibling;
      if (lead && isQuoteLead(lead.textContent)) quoted.append(lead);
      quoted.append(root);
    }
    takeAttributedQuote(container, quoted);
    // A pure forward is nothing but quote: keep it as the body.
    if (!container.textContent.trim() && !container.querySelector("img"))
      return { body: quoted.innerHTML, quoted: "" };
    return { body: container.innerHTML, quoted: quoted.innerHTML };
  }

  const isQuotedLine = (line) => /^\s{0,3}>/.test(line);

  // Same split for plain text. The quote starts at the first marker; it ends
  // at the last "> " line when the sender wrote underneath the quote, and at
  // the end of the message otherwise. Either way the text they wrote -- above
  // the quote or below it -- is what stays in the body.
  function splitQuotedText(text) {
    const lines = String(text || "").split(/\r\n|\r|\n/);
    let start = -1;
    let divider = false;
    for (let i = 0; i < lines.length && start < 0; i++) {
      // Gmail wraps a long attribution over two lines; test the pair as well.
      if (
        isQuoteLead(lines[i]) ||
        ATTRIBUTION.test(`${lines[i]} ${lines[i + 1] || ""}`.trim()) ||
        isQuotedLine(lines[i])
      )
        start = i;
    }
    if (start < 0) return { body: String(text || ""), quoted: "" };
    for (let i = start; i < lines.length && !divider; i++)
      divider = DIVIDER.test(lines[i]);
    let end = lines.length - 1;
    // A "> " run that something follows is an inline reply, so the quote ends
    // with the run. A divider means the rest of the message is history.
    if (!divider) {
      let lastQuoted = -1;
      for (let i = start; i < lines.length; i++)
        if (isQuotedLine(lines[i])) lastQuoted = i;
      if (lastQuoted > start) end = lastQuoted;
    }
    const body = [...lines.slice(0, start), ...lines.slice(end + 1)]
      .join("\n")
      .trim();
    if (!body) return { body: String(text || ""), quoted: "" };
    return {
      body,
      quoted: lines
        .slice(start, end + 1)
        .join("\n")
        .trim(),
    };
  }

  // True when the sender's HTML holds formatting a plain-text rendering drops.
  // Text wrapped in divs and line breaks -- what this app sends -- does not.
  function htmlAddsFormatting(html) {
    const safe = sanitizeEmailHtml(html);
    return /<(?:a|img|ul|ol|table|blockquote|h[1-6]|strong|b|em|i|u|pre|code|hr|font)\b/i.test(
      safe,
    );
  }

  function parseAddressField(value) {
    const raw = String(value || "");
    const extracted = [];
    // Support pasted "Display Name <user@domain.com>" entries alongside plain
    // space-, comma-, semicolon-, or newline-separated addresses.
    const remainder = raw.replace(
      /[^,;<\n]*<\s*([^<>\s,;]+@[^<>\s,;]+)\s*>/g,
      (_, email) => {
        extracted.push(email);
        return " ";
      },
    );
    const tokens = [
      ...extracted,
      ...remainder
        .split(/[\s,;]+/)
        .map((entry) => entry.replace(/^[<>"']+|[<>"']+$/g, "").trim())
        .filter(Boolean),
    ];
    const seen = new Set();
    const list = [];
    for (const entry of tokens) {
      const norm = entry.toLowerCase();
      if (seen.has(norm)) continue;
      seen.add(norm);
      list.push(norm);
    }
    const invalid = list.filter((entry) => !EMAIL_ADDRESS.test(entry));
    return { list, invalid };
  }

  window.EmailRender = {
    sanitizeEmailHtml,
    renderEmail,
    htmlToPlainText,
    textToHtml,
    escapeHtml,
    safeHref,
    safeResourceUrl,
    normalizeUrl,
    replyRecipients,
    subjectFor,
    buildQuoteHtml,
    buildForwardHtml,
    parseAddressField,
    looksDesigned,
    splitQuotedHtml,
    splitQuotedText,
    htmlAddsFormatting,
    EMAIL_ADDRESS,
  };
})();
