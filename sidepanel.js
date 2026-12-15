// sidepanel.js - shows what you're doing on the current page, suggests
// tasks, and for a chosen task shows the best apps and a ready-made prompt.

const D = WHICHAI_DATA;
const B = WhichAIBrain;
const L = WhichAILLM;
const $ = (sel) => document.querySelector(sel);
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const PASTE_KEYS = IS_MAC ? "Cmd+V" : "Ctrl+V";
const SHORTCUT = IS_MAC ? "Option+Shift+W" : "Alt+Shift+W";

const DEFAULT_SETTINGS = {
  translateTo: "English",
  workSites: D.DEFAULT_WORK_SITES.slice(),
  approved: [],
  myApps: [],
  fillApps: true
};

// Version 2: the AI model. Kept apart from the other settings, so the app
// list backup never contains your keys.
const DEFAULT_LLM = {
  model: "gemini-3.8-flash",
  keys: { gemini: "", claude: "" },
  jsonMode: true,
  breakFirst: false
};

const state = {
  llm: { ...DEFAULT_LLM, keys: { ...DEFAULT_LLM.keys } },
  ai: null, // the latest Ask AI run for this page
  aiAbort: null,
  aiWorkOk: false, // you said yes to sending a work page
  aiPendingGoal: null, // waiting for that yes
  rawOpen: false,
  ctx: { url: "", title: "" },
  result: null,
  taskId: null,
  promptEdits: {}, // your edits to a prompt, kept per task and page
  settings: { ...DEFAULT_SETTINGS },
  feedback: {}, // your Yes/No answers per task and app
  otherApp: {}, // the app you last picked in the dropdown, per task
  picture: null // the open picture, once it's ready as a PNG
};

// ---------- small helpers ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const SVG_NS = "http://www.w3.org/2000/svg";
function arrow(rotate) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "22");
  svg.setAttribute("height", "22");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M12 1.5 21.5 11H15.2v11.5H8.8V11H2.5z");
  path.setAttribute("fill", "currentColor");
  if (rotate) path.setAttribute("transform", `rotate(${rotate} 12 12)`);
  svg.append(path);
  return svg;
}

function formatDate(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const stripHash = (u) => String(u || "").split("#")[0];

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
}

// ---------- storage ----------
async function loadStored() {
  const { settings, feedback, otherApp, llm } = await chrome.storage.local.get(["settings", "feedback", "otherApp", "llm"]);
  state.settings = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  state.llm = { ...DEFAULT_LLM, ...(llm || {}), keys: { ...DEFAULT_LLM.keys, ...((llm && llm.keys) || {}) } };
  state.feedback = feedback || {};
  state.otherApp = otherApp || {};
}

// ---------- reading the page ----------
// Runs in the page, only when Chrome allows it (after you click the toolbar
// icon or the right-click menu). It reads the page's language, the text you
// selected and where the biggest picture on screen is. It sends nothing anywhere.
function readPageSignals() {
  const vw = window.innerWidth, vh = window.innerHeight;
  let mainImage = null, bestArea = 0;
  const found = [...document.images]
    .filter((img) => img.naturalWidth >= 200)
    .map((img) => ({ el: img, src: img.currentSrc || img.src || "", alt: img.alt || "" }));
  // Some photo sites show the picture as a background instead of an <img>.
  for (const el of document.querySelectorAll('[style*="background-image"]')) {
    const m = /url\(["']?([^"')]+)["']?\)/.exec(el.style.backgroundImage || "");
    if (m) found.push({ el, src: new URL(m[1], location.href).href, alt: el.getAttribute("aria-label") || "" });
  }
  for (const { el, src, alt } of found) {
    if (!src || src.length > 5000000) continue;
    const r = el.getBoundingClientRect();
    const x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(vw, r.right), y1 = Math.min(vh, r.bottom);
    const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    if (area > bestArea) {
      bestArea = area;
      mainImage = { src, alt, share: area / (vw * vh), rect: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, viewport: { w: vw, h: vh } };
    }
  }
  return {
    lang: document.documentElement.lang || "",
    selection: String(window.getSelection ? window.getSelection() : "").slice(0, 4000),
    contentType: document.contentType || "",
    mainImage: mainImage && mainImage.share >= 0.12 ? mainImage : null
  };
}

// Runs in the page when a picture is copied: says where the picture is on
// screen. Photo sites often keep hidden copies of the same picture (for
// zooming, or the previous view), so it takes the copy you can actually see.
function locatePicture(src) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const seen = (el) => {
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const r = el.getBoundingClientRect();
    const x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(vw, r.right), y1 = Math.min(vh, r.bottom);
    return x1 - x0 > 0 && y1 - y0 > 0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  const els = [...document.images].filter((i) => i.naturalWidth >= 100)
    .concat([...document.querySelectorAll('[style*="background-image"]')]);
  let best = null, bestArea = 0, match = null, matchArea = 0;
  for (const el of els) {
    const rect = seen(el);
    if (!rect) continue;
    const area = rect.w * rect.h;
    const same = (el.currentSrc || el.src) === src || (el.style && el.style.backgroundImage.includes(src));
    if (same && area > matchArea) { match = rect; matchArea = area; }
    if (area > bestArea) { best = rect; bestArea = area; }
  }
  const rect = match || best;
  return rect ? { rect, viewport: { w: vw, h: vh }, matched: !!match } : null;
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

async function readContext() {
  // Automated tests set this to show the panel for a made-up page.
  if (window.__WHICHAI_TEST_CONTEXT__) return { ...window.__WHICHAI_TEST_CONTEXT__ };

  const uiLang = chrome.i18n.getUILanguage();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab) return { url: "", title: "", uiLang };
  // A PDF open in a viewer extension: use the document's real address.
  const ctx = { tabId: tab.id, windowId: tab.windowId, url: B.unwrapViewerUrl(tab.url || tab.pendingUrl || ""), title: tab.title || "", uiLang };

  // What you right-clicked with "Which AI for this?" on this page.
  const { pick } = await chrome.storage.session.get("pick");
  if (pick && pick.tabId === tab.id && Date.now() - pick.at < 600000 && stripHash(B.unwrapViewerUrl(pick.pageUrl)) === stripHash(ctx.url)) {
    ctx.selection = pick.selection;
    ctx.srcUrl = pick.srcUrl;
    ctx.mediaType = pick.mediaType;
  }

  try {
    const [res] = await withTimeout(chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPageSignals }), 800);
    if (res && res.result) {
      ctx.signals = { lang: res.result.lang, contentType: res.result.contentType, mainImage: res.result.mainImage };
      if (!ctx.selection && res.result.selection.trim()) ctx.selection = res.result.selection;
    }
  } catch (e) {
    // Not allowed on this page (a Chrome page, a PDF, or a tab you haven't
    // clicked the icon on): the address and title are enough.
  }

  // An open Gmail conversation: read all of its messages.
  if (/^https:\/\/mail\.google\.com\//.test(ctx.url)) {
    try {
      const [res] = await withTimeout(chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readEmailThread }), 3500);
      if (res && res.result) ctx.signals = { ...(ctx.signals || {}), thread: res.result };
    } catch (e) {
      // Not allowed yet, or no conversation open.
    }
  }
  return ctx;
}

// ---------- the sign ----------
function renderSign() {
  const r = state.result;
  const where = r.picked === "text" ? `${r.sentence} and selected some text`
    : r.picked === "image" ? `${r.sentence} and picked an image`
    : r.sentence;
  $("#where").textContent = where;
  $("#pageTitle").textContent = /^https?:|^file:/.test(state.ctx.url || "") ? state.ctx.title || "" : "";

  $("#suggested").replaceChildren(
    ...r.tasks.map((id, i) => h("li", {},
      h("button", {
        class: "dest", type: "button", "data-task": id,
        "aria-pressed": state.taskId === id ? "true" : "false",
        onclick: () => selectTask(id)
      }, arrow(i === 0 ? 0 : 45), B.taskById(id).name)))
  );

  $("#workBanner").hidden = !r.isWork;

  const picked = $("#picked");
  const sel = (state.ctx.selection || "").trim();
  const img = pictureInUse();
  if (img) {
    const status = h("p", { class: "status", role: "status" });
    const preview = h("img", { alt: "The picture Which AI will copy", hidden: "" });
    const showResult = ({ png, error }) => {
      if (png) {
        preview.src = URL.createObjectURL(png);
        preview.hidden = false;
      } else {
        status.textContent = pictureHelp(error);
        status.classList.remove("ok");
      }
    };
    picked.replaceChildren(
      h("p", { class: "cap", text: state.ctx.mediaType === "image" ? "The image you picked" : "The picture on this page" }),
      preview,
      h("div", { class: "row" },
        h("button", { class: "btn btn-quiet", type: "button", onclick: async () => {
          status.textContent = "Copying...";
          const result = await getPicturePng();
          const ok = result.png ? await clipboardImage(result.png) : false;
          if (result.png) showResult(result);
          status.textContent = ok ? `Picture copied. Paste it with ${PASTE_KEYS}.` : result.png ? "Couldn't put the picture on the clipboard. Click Copy image again." : pictureHelp(result.error);
          status.classList.toggle("ok", ok);
        } }, "Copy image")),
      status
    );
    picked.hidden = false;
    getPicturePng().then(showResult);
  } else if (state.ctx.signals && state.ctx.signals.thread && r.picked === "thread") {
    picked.replaceChildren(...threadCard(state.ctx.signals.thread, sel));
    picked.hidden = false;
  } else if (sel) {
    const short = sel.length > 180 ? sel.slice(0, 180).trimEnd() + "..." : sel;
    picked.replaceChildren(h("p", { class: "cap", text: "Your selection" }), h("p", { text: short }));
    picked.hidden = false;
  } else if (B.isFeedPage(state.ctx.url)) {
    picked.replaceChildren(h("p", { class: "cap", text: "Pick a post first" }),
      h("p", { text: "A feed has many posts, so Which AI can't tell which one you mean. Select the post's text, then right-click it and choose Which AI for this?" }));
    picked.hidden = false;
  } else if (["images", "photos"].includes(r.kind)) {
    picked.replaceChildren(h("p", { class: "cap", text: "Open a picture first" }),
      h("p", { text: `Click the picture you want so it opens big, then click the Which AI icon again (or press ${SHORTCUT}). You can also right-click any picture and choose Which AI for this?` }));
    picked.hidden = false;
  } else {
    picked.hidden = true;
  }
}

// What Which AI read from the open email conversation, and what it missed.
function threadCard(thread, sel) {
  const n = thread.messages.length;
  const names = [...new Set(thread.messages.map((m) => m.from + (m.mine ? " (you)" : "")))];
  const out = [
    h("p", { class: "cap", text: "The conversation" }),
    h("p", { text: `${thread.subject ? thread.subject + ". " : ""}${n + (thread.hidden || 0)} messages, from ${names.join(", ")}${thread.hidden ? " and others" : ""}.` })
  ];
  const missing = [];
  if (thread.hidden) missing.push(`${thread.hidden} ${thread.hidden > 1 ? "are" : "is"} hidden`);
  if (thread.collapsed) missing.push(`${thread.collapsed} ${thread.collapsed > 1 ? "are" : "is"} collapsed, so only ${thread.collapsed > 1 ? "their" : "its"} first line is read`);
  if (missing.length) {
    out.push(h("p", { class: "warn-note", text: `${missing.join(" and ")}. In Gmail, click Expand all (the arrows at the top right of the conversation), then click Read again.` }));
  }
  if (sel) out.push(h("p", { class: "status", text: "Your selection is marked as the part you're replying to." }));
  out.push(h("div", { class: "row" }, h("button", { class: "btn btn-quiet", type: "button", onclick: () => refresh() }, "Read again")));
  return out;
}

// ---------- task lists ----------
function taskRow(id) {
  const task = B.taskById(id);
  return h("button", {
    class: "task-row", type: "button", "data-task": id,
    "aria-pressed": state.taskId === id ? "true" : "false",
    onclick: () => selectTask(id)
  }, h("span", { class: "t-name", text: task.name }), h("span", { class: "t-desc", text: task.desc }));
}

function renderAllTasks() {
  $("#allTasks summary").textContent = `All ${D.TASKS.length} tasks`;
  $("#taskGroups").replaceChildren(
    ...D.GROUPS.map((g) => h("div", {},
      h("h4", { text: g.name }),
      ...D.TASKS.filter((t) => t.group === g.id).map((t) => taskRow(t.id))))
  );
}

// ---------- did it work? ----------
function feedbackTag(taskId, key) {
  const fb = (state.feedback[taskId] || {})[key];
  if (!fb) return null;
  return fb.last === "up"
    ? h("span", { class: "tag", text: "Worked for you before" })
    : h("span", { class: "tag bad", text: "Didn't work for you before" });
}

async function saveFeedback(taskId, key, vote) {
  const forTask = (state.feedback[taskId] = state.feedback[taskId] || {});
  const prev = forTask[key] || { up: 0, down: 0 };
  forTask[key] = { up: prev.up + (vote === "up" ? 1 : 0), down: prev.down + (vote === "down" ? 1 : 0), last: vote, at: Date.now() };
  await chrome.storage.local.set({ feedback: state.feedback });
}

function feedbackRow(taskId, key, name) {
  const row = h("div", { class: "fb", hidden: true });
  const thanks = (vote) => {
    saveFeedback(taskId, key, vote);
    row.replaceChildren(h("span", { class: "status ok", role: "status", text: "Thanks. It'll be marked next time." }));
  };
  row.append(
    h("span", { text: `Did ${name} work for this?` }),
    h("button", { class: "btn btn-quiet", type: "button", onclick: () => thanks("up") }, "Yes"),
    h("button", { class: "btn btn-quiet", type: "button", onclick: () => thanks("down") }, "No")
  );
  return row;
}

// ---------- Open ----------
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = h("textarea", { style: "position:fixed;left:-9999px" });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

// ---------- pictures ----------
// The picture Which AI works with: the one you right-clicked, or the one open
// on a photo or image-search page. On other pages a big picture may just be
// decoration, so it's left alone.
function pictureInUse() {
  const r = state.result;
  const onPicturePage = state.ctx.mediaType === "image" || (r && ["images", "photos"].includes(r.kind));
  return onPicturePage ? B.imageFor(state.ctx) : null;
}

const PICTURE_HELP = {
  access: () => `Which AI can't see this tab right now. Press ${SHORTCUT} or click the Which AI icon, then try again. Or right-click the picture and choose Which AI for this?`,
  hidden: () => "Couldn't find the picture on screen. Make sure it's open and you can see it, then try again.",
  other: () => "Couldn't copy the picture. Right-click it on the page and choose Copy image, then paste it into the app."
};

async function blobToPng(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * scale)), Math.max(1, Math.round(bmp.height * scale)));
  canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: "image/png" });
}

// 1) Download the picture itself. Works for pictures built into the page and
//    for sites that allow it; Google Photos and many others don't.
async function downloadPng(src) {
  if (!/^(https?:|data:image\/)/i.test(src)) return null;
  try {
    const res = await withTimeout(fetch(src), 4000);
    if (!res.ok) return null;
    return await blobToPng(await res.blob());
  } catch (e) {
    return null;
  }
}

function pictureError(why, detail) {
  const e = new Error(detail || why);
  e.why = why;
  return e;
}

async function screenshot(windowId) {
  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  } catch (e) {
    if (!/MAX_CAPTURE/i.test(e.message || "")) throw e;
    await new Promise((r) => setTimeout(r, 700)); // Chrome allows two a second
    return chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  }
}

// 2) Take the picture from the screen: a screenshot of the tab, cut down to
//    where the picture is. Needs no site permission, only the click you gave
//    when you opened Which AI on that tab. Throws with a reason.
async function capturePng(src) {
  const ctx = state.ctx;
  if (!ctx.tabId || !ctx.windowId) throw pictureError("other", "no tab");
  const access = (e) => /permission|cannot access|activeTab|cannot be scripted/i.test(e.message || "") ? pictureError("access", e.message) : pictureError("other", e.message);
  const [active] = await chrome.tabs.query({ active: true, windowId: ctx.windowId });
  if (!active || active.id !== ctx.tabId) throw pictureError("hidden", "the tab isn't in front");
  let where;
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: ctx.tabId }, func: locatePicture, args: [src || ""] });
    where = res && res.result;
  } catch (e) {
    throw access(e);
  }
  if (!where || where.rect.w < 20 || where.rect.h < 20) throw pictureError("hidden", "no visible picture");
  let shot;
  try {
    shot = await screenshot(ctx.windowId);
  } catch (e) {
    throw access(e);
  }
  const bmp = await createImageBitmap(await (await fetch(shot)).blob());
  const k = bmp.width / where.viewport.w; // screen pixels per page pixel
  const { x, y, w, h: rh } = where.rect;
  const sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(rh * k));
  const canvas = new OffscreenCanvas(sw, sh);
  canvas.getContext("2d").drawImage(bmp, Math.round(x * k), Math.round(y * k), sw, sh, 0, 0, sw, sh);
  return blobToPng(await canvas.convertToBlob({ type: "image/png" }));
}

// Gets the picture ready as a PNG, once per picture. A failure isn't kept,
// so the next try starts afresh.
function preparePicture() {
  const src = pictureInUse();
  if (!src) return Promise.reject(pictureError("hidden", "no picture"));
  const key = state.ctx.tabId + "|" + src;
  if (state.picture && state.picture.key === key) return state.picture.promise;
  const promise = (async () => (await downloadPng(src)) || (await capturePng(src)))();
  state.picture = { key, promise };
  promise.catch(() => { if (state.picture && state.picture.key === key) state.picture = null; });
  return promise;
}

async function getPicturePng() {
  try {
    return { png: await preparePicture() };
  } catch (e) {
    console.warn("Which AI: couldn't copy the picture:", e.message);
    return { error: e };
  }
}

function pictureHelp(error) {
  return (PICTURE_HELP[error && error.why] || PICTURE_HELP.other)();
}

async function clipboardImage(png) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return true;
  } catch (e) {
    console.warn("Which AI: clipboard:", e.message);
    return false;
  }
}

// The app's address, with the prompt in it for apps that accept that
// (ChatGPT, Claude). The prompt lands in their box; nothing is sent.
function appUrl(url, prefill, prompt) {
  if (!prefill || !prompt || prompt.length > 6000) return url;
  try {
    const u = new URL(url);
    u.searchParams.set(prefill, prompt);
    return u.toString();
  } catch (e) {
    return url;
  }
}

// ---------- Open ----------
const FILL_ORIGINS = D.FILL_HOSTS.map((host) => `https://${host}/*`);

// Asks Chrome, once, to let Which AI fill in the chat apps. Must run straight
// after your click. Returns true if allowed.
async function mayFill(url) {
  let host = "";
  try { host = new URL(url).hostname; } catch (e) { return false; }
  if (state.settings.fillApps === false || !D.FILL_HOSTS.includes(host)) return false;
  try {
    if (await chrome.permissions.request({ origins: FILL_ORIGINS })) return true;
  } catch (e) {
    return false;
  }
  // You said no: stop asking, until you turn it back on in Settings.
  state.settings = { ...state.settings, fillApps: false };
  chrome.storage.local.set({ settings: state.settings });
  return false;
}

function waitForLoad(tabId, ms) {
  return new Promise((resolve) => {
    const done = () => { chrome.tabs.onUpdated.removeListener(onUpd); clearTimeout(timer); resolve(); };
    const onUpd = (id, info) => { if (id === tabId && info.status === "complete") done(); };
    const timer = setTimeout(done, ms);
    chrome.tabs.onUpdated.addListener(onUpd);
    chrome.tabs.get(tabId).then((t) => { if (t.status === "complete") done(); }).catch(done);
  });
}

async function toJpegDataUrl(png) {
  const bmp = await createImageBitmap(png);
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const g = canvas.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, bmp.width, bmp.height);
  g.drawImage(bmp, 0, 0);
  const jpg = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.92 });
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(jpg);
  });
}

// Open: puts the picture (for picture tasks) or the prompt on the clipboard,
// opens the app and, where allowed, fills in its message box. You press Send.
async function openApp(url, item, name, prefill) {
  const status = item.querySelector(".open-status");
  const say = (t) => { if (status) status.textContent = t; };
  const prompt = $("#prompt").value;
  const fb = item.querySelector(".fb");
  if (fb) fb.hidden = false;
  const fill = await mayFill(url); // first, while Chrome still counts your click

  const pictureTask = B.IMAGE_TASKS.includes(state.taskId) && !!pictureInUse();
  let png = null, error = null, copied = false;
  if (pictureTask) {
    say("Getting the picture...");
    ({ png, error } = await getPicturePng());
    copied = png ? await clipboardImage(png) : false;
  } else {
    copied = await copyText(prompt);
  }
  const inLink = !fill && !!prefill && prompt.length <= 6000;
  const tab = await chrome.tabs.create({ url: inLink ? appUrl(url, prefill, prompt) : url });

  if (fill) {
    say(`Filling in ${name}...`);
    let res = null;
    try {
      await waitForLoad(tab.id, 20000);
      const picture = png ? { dataUrl: await toJpegDataUrl(png), name: "which-ai-picture.jpg" } : null;
      const [out] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: fillApp, args: [prompt, picture] });
      res = out && out.result;
    } catch (e) {
      console.warn("Which AI: couldn't fill in the app:", e.message);
    }
    if (res && res.filled && (!pictureTask || res.attached)) {
      say(pictureTask ? `Done: the picture and prompt are in ${name}. Check them and press Send.` : `Done: the prompt is in ${name}. Check it and press Send.`);
      return;
    }
    if (res && res.filled && pictureTask) {
      say(copied ? `The prompt is in ${name}, but ${name} didn't take the picture from Which AI. It's copied: click ${name}'s message box and press ${PASTE_KEYS}.` : `The prompt is in ${name}. ${pictureHelp(error)}`);
      return;
    }
    if (res && res.reason) console.warn("Which AI:", res.reason);
    // Couldn't fill in: fall through to the paste-it-yourself messages.
    say(`Couldn't fill in ${name} (are you signed in?). ` + pasteYourself(name, pictureTask, copied, png, error, false));
    return;
  }
  say(pasteYourself(name, pictureTask, copied, png, error, inLink));
}

function pasteYourself(name, pictureTask, copied, png, error, inLink) {
  if (pictureTask) {
    if (copied && inLink) return `Picture copied, and ${name} opens with the prompt in its box. Click the box, press ${PASTE_KEYS} to add the picture, then send.`;
    if (copied) return `Picture copied. In ${name}, press ${PASTE_KEYS} to add it, then click Copy prompt below and paste the prompt too.`;
    return (png ? "Couldn't put the picture on the clipboard. Click Copy image above and try again." : pictureHelp(error)) +
      (inLink ? ` The prompt is already in ${name}'s box.` : " Then click Copy prompt below and paste the prompt too.");
  }
  if (copied && inLink) return `Prompt copied, and it's already in ${name}'s box. If it isn't, paste it with ${PASTE_KEYS}.`;
  return copied ? `Prompt copied. Paste it in ${name} with ${PASTE_KEYS}.` : `Opened ${name}. Copy the prompt below and paste it in.`;
}

function appItem({ rank, key, name, why, url, taskId, prefill }) {
  const item = h("li", { class: rank ? "item" : "item no-rank" });
  const btn = h("button", {
    class: rank ? "btn btn-primary" : "btn btn-secondary", type: "button",
    "aria-label": `Open ${name}`, title: `Copy the prompt and open ${name}`,
    onclick: () => openApp(url, item, name, prefill)
  }, "Open");
  if (rank) item.append(h("span", { class: "rank", text: String(rank) }));
  item.append(
    h("div", {},
      h("p", { class: "name", text: name }),
      why ? h("p", { class: "why", text: why }) : null,
      feedbackTag(taskId, key),
      h("p", { class: "status open-status", role: "status" })),
    btn,
    feedbackRow(taskId, key, name)
  );
  return item;
}

// The "Or pick another app" dropdown: your own apps first, then the groups
// that fit this task, then the rest.
function appChoices(task) {
  const key = task.id === "slides" ? "slides" : task.id === "explainer" ? "t2v" : task.board;
  const lib = D.APP_LIBRARY.map((g, i) => ({ ...g, i }))
    .sort((a, b) => (b.for.includes(key) ? 1 : 0) - (a.for.includes(key) ? 1 : 0) || a.i - b.i);
  const mine = state.settings.myApps.length ? [{ group: "Your apps", for: [], apps: state.settings.myApps.map((a) => ({ ...a, mine: true })) }] : [];
  return mine.concat(lib);
}

function otherAppRow(task, pickedNames) {
  const flat = [];
  const select = h("select", { class: "pick", "aria-label": "Choose an app" },
    ...appChoices(task).map((g) => h("optgroup", { label: g.group },
      ...g.apps.map((a) => { flat.push(a); return h("option", { value: String(flat.length - 1) }, a.name); }))));
  const remembered = flat.findIndex((a) => a.name === state.otherApp[task.id]);
  const fallback = flat.findIndex((a) => !a.mine && !pickedNames.includes(a.name));
  select.value = String(remembered >= 0 ? remembered : Math.max(0, fallback));
  const remember = () => {
    state.otherApp[task.id] = flat[+select.value].name;
    chrome.storage.local.set({ otherApp: state.otherApp });
  };
  select.addEventListener("change", remember);

  const item = h("li", { class: "item other" });
  const btn = h("button", {
    class: "btn btn-primary", type: "button", "aria-label": "Open the app chosen in the list",
    onclick: () => {
      const app = flat[+select.value];
      remember();
      item.querySelector(".fb").replaceWith(feedbackRow(task.id, "lib:" + app.name, app.name));
      openApp(app.url, item, app.name, app.prefill);
    }
  }, "Open");
  item.append(
    h("span", { class: "rank", text: "+" }),
    h("div", {}, h("p", { class: "name", text: "Or pick another app" }), select,
      h("p", { class: "why", text: "Add your own apps in Settings." }),
      h("p", { class: "status open-status", role: "status" })),
    btn,
    feedbackRow(task.id, "lib:", "it")
  );
  return item;
}

// ---------- Ask AI (version 2) ----------
// The model reads the page, picks the task and writes the prompt. Its reply
// streams in: the task is picked as soon as it arrives (so the best apps show
// straight away) and the prompt fills in while the model writes it. Every
// reply is checked against a schema; a failed reply is retried once.
const aiView = {}; // the live parts of the card while a reply streams

const secs = (ms) => (ms === null || ms === undefined ? "n/a" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const money = (x) => (x === null || x === undefined ? "price n/a" : x < 0.01 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`);
const listJoin = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);

function aiInfo() { return L.modelInfo(state.llm.model); }
function hasAIKey() { return !!L.keyFor(state.llm); }

// The page an AI reply belongs to. A reply for another page is never shown.
function ctxKey(ctx = state.ctx) {
  const th = ctx.signals && ctx.signals.thread;
  return [ctx.tabId, ctx.url, (ctx.selection || "").length, ctx.srcUrl || "", th ? th.messages.length + "." + th.collapsed : ""].join("|");
}
function currentAI() { return state.ai && state.ai.key === ctxKey() ? state.ai : null; }

function whatGetsSent(goal) {
  const parts = ["this page's address and title"];
  if ((state.ctx.selection || "").trim()) parts.push("the text you selected");
  const th = state.ctx.signals && state.ctx.signals.thread;
  if (th && th.messages && th.messages.length && !(state.ctx.mediaType === "image")) parts.push("the email conversation");
  if (goal) parts.push("what you typed");
  return `Sends ${listJoin(parts)} to ${L.PROVIDERS[aiInfo().provider].org} (${aiInfo().name}).`;
}

function renderAI() {
  const info = aiInfo();
  $("#aiModel").textContent = info.name;
  $("#goalBtn").textContent = hasAIKey() ? "Ask AI" : "Find tasks";
  for (const k of Object.keys(aiView)) delete aiView[k];
  const body = $("#aiBody");

  if (!hasAIKey()) {
    body.replaceChildren(
      h("p", { class: "ai-lead", text: "Let an AI model read this page, pick the task and write the prompt for you." }),
      h("div", { class: "row" }, h("button", {
        class: "btn btn-secondary", type: "button",
        onclick: () => openSettings(info.provider === "claude" ? "#claudeKey" : "#geminiKey")
      }, `Add a ${L.PROVIDERS[info.provider].label} API key`)));
    return;
  }
  if (state.aiPendingGoal !== null) {
    body.replaceChildren(
      h("p", { class: "warn-note", text: `This looks like a work site. ${whatGetsSent(state.aiPendingGoal)} Check your company's AI rules first.` }),
      h("div", { class: "row" },
        h("button", { class: "btn btn-primary", type: "button", onclick: () => {
          const goal = state.aiPendingGoal;
          state.aiWorkOk = true;
          state.aiPendingGoal = null;
          runAI(goal);
        } }, "Send anyway"),
        h("button", { class: "btn btn-quiet", type: "button", onclick: () => { state.aiPendingGoal = null; renderAI(); } }, "Cancel")));
    return;
  }
  const ai = currentAI();
  if (!ai) {
    body.replaceChildren(
      h("p", { class: "ai-lead", text: "Let AI read this page, pick the best task and write the prompt. Or type what you want below." }),
      h("div", { class: "row" }, h("button", { class: "btn btn-primary", type: "button", id: "aiGo", onclick: () => runAI("") }, "Let AI decide")),
      h("p", { class: "hint", text: whatGetsSent("") }));
    return;
  }

  const running = ai.status === "running";
  aiView.status = h("p", { class: "ai-status", role: "status", "aria-live": "polite" });
  aiView.page = h("dd");
  aiView.task = h("dd");
  aiView.why = h("dd");
  aiView.checks = h("ul", { class: "ai-checks" });
  aiView.raw = h("pre", { class: "ai-raw" });
  aiView.stats = h("p", { class: "ai-stats" });
  aiView.others = h("div", { class: "ai-others" });
  // After an error or a stop with nothing received, only the message is shown.
  const nothing = !running && !ai.raw.some(Boolean);
  const fallback = fallbackFor(ai);
  body.replaceChildren(...[
    ai.goal ? h("p", { class: "ai-goal" }, "You asked: ", h("q", { text: ai.goal })) : null,
    aiView.status,
    nothing ? null : h("dl", { class: "ai-fields" }, h("dt", { text: "Page" }), aiView.page, h("dt", { text: "Task" }), aiView.task, h("dt", { text: "Why" }), aiView.why),
    aiView.checks,
    nothing ? null : h("details", { class: "ai-raw-box", open: state.rawOpen, ontoggle: (e) => { state.rawOpen = e.target.open; } },
      h("summary", { text: "The model's reply as it arrives (JSON)" }), aiView.raw),
    aiView.stats,
    aiView.others,
    h("div", { class: "row" }, running
      ? h("button", { class: "btn btn-quiet", type: "button", onclick: stopAI }, "Stop")
      : [fallback ? h("button", { class: "btn btn-primary", type: "button", onclick: () => switchModel(fallback.id, ai.goal) }, `Try ${fallback.name} instead`) : null,
        h("button", { class: fallback ? "btn btn-quiet" : "btn btn-secondary", type: "button", onclick: () => runAI(ai.goal) }, ai.status === "error" ? "Try again" : "Ask again"),
        ai.status === "error" ? h("button", { class: "btn btn-quiet", type: "button", onclick: () => openSettings() }, "Settings") : null,
        h("button", { class: "btn btn-quiet", type: "button", onclick: clearAI }, "Clear")])
  ].filter(Boolean));
  updateAIView();
}

// When a Gemini model is busy or out of free quota, a lighter Gemini model
// usually still answers: offer it in one click.
// Busy, silent or out of free quota: another Gemini model has its own
// capacity and quota, so it usually still answers.
function fallbackFor(ai) {
  if (ai.status !== "error" || !/timeout|quota|^429$|^5\d\d$/.test(ai.errorCode || "")) return null;
  if (ai.model.provider !== "gemini") return null;
  const id = ["gemini-3.5-flash-lite", "gemini-3.6-flash"].find((m) => m !== ai.model.id);
  return id ? L.modelInfo(id) : null;
}

async function switchModel(id, goal) {
  state.llm = { ...state.llm, model: id };
  await chrome.storage.local.set({ llm: state.llm });
  runAI(goal);
}

function aiStatusText(ai) {
  const name = ai.model.name;
  if (ai.status === "running") {
    const s = Math.floor((Date.now() - ai.started) / 1000);
    const clock = s >= 1 ? ` (${s} s)` : "";
    if (ai.waiting) {
      const org = L.PROVIDERS[ai.model.provider].org;
      return `${ai.waitStatus >= 500 ? `${org}'s servers are busy` : `${org} says to slow down`}, so Which AI waits ${ai.waiting} s and tries again${clock}.`;
    }
    const started = !!ai.raw[ai.attempt - 1];
    if (ai.attempt > 1) return (started ? `${name} is writing a corrected reply...` : "Asking again, with the errors...") + clock;
    if (started) return `${name} is writing...${clock}`;
    return `${name} is reading the page...${clock}` + (s >= 15 ? " Slow today; Which AI gives up after 45 s of silence." : "");
  }
  if (ai.status === "done") return `Done: ${name} picked ${B.taskById(ai.value.task).name}.`;
  if (ai.status === "failed") return "The reply still didn't pass the check after one retry, so Which AI shows its ready-made suggestions instead.";
  if (ai.status === "stopped") return "Stopped.";
  return ai.error || "Something went wrong.";
}

function checkItem(c) {
  if (c.ok) return h("li", { class: "ok", text: `Reply ${c.attempt}: valid JSON that matches the schema.` });
  return h("li", { class: "bad" },
    `Reply ${c.attempt}${c.broken ? " (broken on purpose by the demo setting)" : ""}: ${c.json ? "valid JSON, but it doesn't match the schema" : "not valid JSON"}.`,
    h("ul", {}, ...c.errors.slice(0, 5).map((e) => h("li", { text: e }))),
    c.attempt === 1 ? h("span", { class: "then", text: "Asked again, with these errors." }) : null);
}

function statsText(ai) {
  const done = ai.checks;
  if (!done.length) return "";
  const r = ai.result;
  const usage = done.reduce((s, c) => ({ input: s.input + c.usage.input, output: s.output + c.usage.output }), { input: 0, output: 0 });
  const cost = ai.model.price ? done.reduce((s, c) => s + c.cost, 0) : null;
  const total = r ? r.totalMs : done.reduce((s, c) => s + c.totalMs, 0);
  return `First text after ${secs(done[0].firstTextMs)} · full reply ${secs(total)}${done.length > 1 ? " (2 tries)" : ""} · ` +
    `${usage.input.toLocaleString()} tokens in, ${usage.output.toLocaleString()} out · ${money(cost)}`;
}

function updateAIView() {
  const ai = currentAI();
  if (!ai || !aiView.status) return;
  const pv = ai.status === "done" ? ai.value : ai.preview || {};
  aiView.status.textContent = aiStatusText(ai);
  aiView.status.className = "ai-status " + ai.status;
  aiView.page.textContent = pv.page || "...";
  aiView.task.replaceChildren(pv.task
    ? h("button", { class: "link-btn", type: "button", onclick: () => selectTask(pv.task) }, B.taskById(pv.task).name)
    : "...");
  aiView.why.textContent = pv.why || "...";
  aiView.raw.textContent = ai.raw.length > 1
    ? ai.raw.map((t, i) => `-- Reply ${i + 1}${i ? " (after the errors)" : ""} --\n${t}`).join("\n\n")
    : ai.raw[0] || "";
  aiView.raw.scrollTop = aiView.raw.scrollHeight;
  aiView.checks.replaceChildren(...ai.checks.map(checkItem));
  aiView.stats.textContent = statsText(ai);
  const others = ai.status === "done" ? ai.value.other_tasks.filter((id) => B.taskById(id)) : [];
  aiView.others.replaceChildren(...(others.length
    ? [h("span", { text: "Also fits: " }), ...others.map((id) => h("button", { class: "chip-btn", type: "button", onclick: () => selectTask(id) }, B.taskById(id).name))]
    : []));
  syncAIPrompt();
}

// Is the prompt for this task the AI's (streaming or finished)?
function aiOwnsTask(id) {
  const ai = currentAI();
  if (!ai) return false;
  if (ai.status === "running") return ai.preview.task === id;
  return ai.status === "done" && ai.value.task === id;
}

function aiPromptText() {
  const ai = currentAI();
  if (!ai) return "";
  if (ai.status === "done") return L.fullPrompt(ai.value, state.ctx, state.settings);
  return ai.preview.prompt ? ai.preview.prompt + " ▍" : "";
}

// While the prompt streams, keep the prompt box up to date (unless you've
// started editing it).
function syncAIPrompt() {
  const ta = document.getElementById("prompt");
  if (!ta || ta.dataset.ai !== "1" || state.promptEdits[ta.dataset.key] !== undefined) return;
  ta.value = aiPromptText() || "The AI is writing your prompt...";
  ta.readOnly = (currentAI() || {}).status === "running";
  ta.style.height = "auto";
  ta.style.height = Math.min(Math.max(ta.scrollHeight + 4, 150), 360) + "px";
}

async function runAI(goal = "") {
  goal = String(goal || "").trim();
  if (!hasAIKey()) { openSettings(aiInfo().provider === "claude" ? "#claudeKey" : "#geminiKey"); return; }
  if (state.result && state.result.isWork && !state.aiWorkOk) {
    state.aiPendingGoal = goal;
    renderAI();
    $("#ai").scrollIntoView({ block: "nearest" });
    return;
  }
  stopAI();
  const ctrl = new AbortController();
  state.aiAbort = ctrl;
  const ai = { key: ctxKey(), goal, status: "running", model: aiInfo(), started: Date.now(), attempt: 1, raw: [""], preview: {}, checks: [], picked: {} };
  state.ai = ai;
  renderAI();
  $("#ai").scrollIntoView({ block: "nearest" });

  let frame = 0;
  const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; updateAIView(); }); };
  const tick = setInterval(() => { if (state.ai === ai) later(); }, 1000); // the seconds counter
  try {
    try {
      const res = await L.suggest(state.ctx, goal, { ...state.llm, signal: ctrl.signal, settings: state.settings }, (ev) => {
        if (state.ai !== ai) return;
        if (ev.type === "attempt") {
          ai.attempt = ev.attempt;
          ai.raw[ev.attempt - 1] = "";
          ai.preview = {};
          ai.waiting = 0;
        } else if (ev.type === "delta") {
          ai.waiting = 0;
          ai.raw[ev.attempt - 1] = ev.text;
          ai.preview = ev.preview;
          // The task arrives before the prompt: show its best apps right away.
          if (ai.preview.task && !ai.picked[ev.attempt]) {
            ai.picked[ev.attempt] = true;
            const changed = state.taskId !== ai.preview.task;
            state.taskId = ai.preview.task;
            renderReco({ animate: changed });
            syncPressed();
          }
        } else if (ev.type === "checked") {
          ai.checks.push(ev.check);
          ai.raw[ev.attempt - 1] = ev.check.text;
        } else if (ev.type === "wait") {
          ai.waiting = ev.seconds;
          ai.waitStatus = ev.status;
        }
        later();
      });
      if (state.ai !== ai) return;
      ai.result = res;
      if (res.ok) {
        ai.status = "done";
        ai.value = res.value;
        state.taskId = res.value.task;
      } else {
        ai.status = "failed";
      }
    } catch (e) {
      if (state.ai !== ai) return;
      ai.status = e.name === "AbortError" ? "stopped" : "error";
      ai.error = e.name === "AbortError" ? "" : L.friendlyError(e, ai.model);
      ai.errorCode = e.code || String(e.status || "");
      // A refusal from the provider (busy, quota, key) is shown in the panel; only
      // unexpected failures go to Chrome's error list.
      if (e.name !== "AbortError") (e.status || e.code ? console.info : console.warn)("Which AI: the model call failed:", e);
    }
  } finally {
    clearInterval(tick); // also when a newer run took over
  }
  if (frame) cancelAnimationFrame(frame);
  if (state.aiAbort === ctrl) state.aiAbort = null;
  renderAI();
  renderReco();
  syncPressed();
}

function stopAI() {
  if (state.aiAbort) {
    state.aiAbort.abort();
    state.aiAbort = null;
  }
}

function clearAI() {
  stopAI();
  state.ai = null;
  renderAI();
  renderReco();
}

// ---------- recommendations for the chosen task ----------
function renderReco({ animate = false } = {}) {
  const reco = $("#reco");
  const id = state.taskId;
  if (!id) { reco.hidden = true; return; }
  const task = B.taskById(id);
  const best = B.bestApps(id);
  const board = best.board;
  const work = state.result.isWork;
  const children = [h("h2", { text: task.name }), h("p", { class: "reco-desc", text: task.desc })];

  const privateSection = () => [
    h("h3", { text: "Private option" }),
    h("ul", { class: "list" },
      appItem({ key: "tool:private", name: D.PRIVATE_TOOL.name, url: D.PRIVATE_TOOL.url, why: D.PRIVATE_TOOL.what, taskId: id }))
  ];

  // On work sites: tools your company allows first, then the private option.
  if (work && state.settings.approved.length) {
    children.push(h("h3", { text: "Allowed by your company" }));
    children.push(h("ul", { class: "list" },
      ...state.settings.approved.map((a) => appItem({ name: a.name, url: a.url, key: "approved:" + a.name, taskId: id }))));
  }
  if (work && task.privateTip) children.push(...privateSection());

  children.push(h("h3", { text: best.curated ? "Apps that can make this" : "Best apps for this right now" }));
  children.push(h(best.curated ? "ul" : "ol", { class: "list" },
    ...best.picks.map((p, i) => appItem({
      rank: best.curated ? "•" : i + 1, key: p.appKey, name: p.app.name, url: p.app.url, prefill: p.app.prefill, taskId: id,
      why: p.why || `${p.app.maker}'s ${p.model} ranks ${B.ordinal(p.rank)} on Arena's ${board.name} ranking.`
    })),
    otherAppRow(task, best.picks.map((p) => p.app.name))
  ));
  for (const m of best.apiOnly) {
    children.push(h("p", { class: "note", text: `${m.model} from ${m.makerName} ranks ${B.ordinal(m.rank)}, but it's only available to developers, so it isn't listed.` }));
  }
  if (task.proxy) children.push(h("p", { class: "note", text: task.proxy }));

  if (task.tools.length) {
    children.push(h("h3", { text: "Ready-made tools" }));
    children.push(h("ul", { class: "list" },
      ...task.tools.map((t) => appItem({ key: "tool:" + t, name: D.TOOLS[t].name, url: D.TOOLS[t].url, why: D.TOOLS[t].what, taskId: id }))));
    children.push(h("p", { class: "note", text: "Common choices for this job. These aren't ranked." }));
  }
  if (!work && task.privateTip) children.push(...privateSection());

  // The prompt: your edits are kept for this task and page.
  const th = state.ctx.signals && state.ctx.signals.thread;
  const aiOwn = aiOwnsTask(id);
  const promptKey = id + "|" + (state.ctx.url || "") + "|" + (state.ctx.selection || "").length + "|" + (state.ctx.srcUrl || "") +
    "|" + (th ? th.messages.length + "." + th.collapsed + "." + th.hidden : "") + (aiOwn ? "|ai:" + currentAI().started : "");
  const ta = h("textarea", { class: "prompt", id: "prompt", "aria-label": "Prompt for the app", spellcheck: "false", "data-key": promptKey, "data-ai": aiOwn ? "1" : "" });
  ta.value = state.promptEdits[promptKey] !== undefined ? state.promptEdits[promptKey]
    : aiOwn ? aiPromptText() || "The AI is writing your prompt..."
    : B.buildPrompt(id, state.ctx, state.settings);
  ta.readOnly = aiOwn && currentAI().status === "running";
  ta.addEventListener("input", () => { state.promptEdits[promptKey] = ta.value; });
  const copyStatus = h("span", { class: "status", role: "status" });
  children.push(h("h3", { text: aiOwn ? `Your prompt, written by ${currentAI().model.name}` : "Your prompt" }), ta, h("div", { class: "row" },
    h("button", { class: "btn btn-secondary", type: "button", onclick: async () => {
      const ok = await copyText(ta.value);
      copyStatus.textContent = ok ? "Copied." : "Couldn't copy. Select the text and copy it yourself.";
      copyStatus.classList.toggle("ok", ok);
    } }, "Copy prompt"),
    copyStatus));

  const sel = (state.ctx.selection || "").trim();
  if (!sel && B.isFeedPage(state.ctx.url)) {
    children.push(h("p", { class: "note warn-note", text: "No post picked yet, so the prompt has no post in it. Select the post's text, then right-click it and choose Which AI for this?" }));
  }
  if (B.IMAGE_TASKS.includes(id) && (pictureInUse() || id !== "explainer")) {
    children.push(h("p", { class: "note", text: pictureInUse()
      ? "Open puts the picture and this prompt into chat apps like ChatGPT, Claude and Gemini for you; you check and press Send. Other apps: the picture is copied, so paste it, then copy and paste this prompt."
      : "The app needs the picture too. Open the picture on the page, or right-click it and choose Which AI for this?" }));
  }
  if (aiOwn) children.push(h("p", { class: "note", text: "The model wrote the instruction at the top. The material under it (your selection, the conversation, the page's link) is added by Which AI word for word." }));
  children.push(h("p", { class: "note", text: "Fill in anything in [square brackets] first. Open puts the prompt into chat apps for you, and copies it for the others." }));
  if (board) {
    children.push(h("p", { class: "source" },
      "Ranking: ",
      h("a", { href: board.url, target: "_blank", rel: "noopener" }, `Arena ${board.name}`),
      `, ${board.about}, ${formatDate(board.date)}. Apps can run a different version of a model than the one ranked.`));
  }

  reco.replaceChildren(...children);
  reco.hidden = false;
  ta.style.height = "auto";
  ta.style.height = Math.min(Math.max(ta.scrollHeight + 4, 150), 360) + "px";
  if (animate) {
    reco.classList.remove("enter");
    void reco.offsetWidth;
    reco.classList.add("enter");
  }
}

function renderFoot() {
  const r = D.RANKINGS;
  $("#foot").replaceChildren(
    "Rankings from ",
    h("a", { href: r.sourceUrl, target: "_blank", rel: "noopener" }, r.source),
    `, checked ${formatDate(r.checked)}. Which AI reads only the page address and title, the text you select and the picture you have open. Ask AI sends them to the model you chose, and only when you click it. Your settings and keys stay on this computer.`
  );
}

function syncPressed() {
  document.querySelectorAll("[data-task]").forEach((el) => {
    el.setAttribute("aria-pressed", el.dataset.task === state.taskId ? "true" : "false");
  });
}

function render() {
  state.result = B.detectPage(state.ctx, state.settings);
  // A big picture on an ordinary page (a news photo, say) is left out.
  if (state.ctx.signals && state.ctx.signals.mainImage && !["images", "photos"].includes(state.result.kind)) {
    state.ctx.signals = { ...state.ctx.signals, mainImage: null };
  }
  renderSign();
  renderAI();
  renderReco();
  syncPressed();
}

function selectTask(id) {
  const changed = state.taskId !== id;
  state.taskId = id;
  renderReco({ animate: changed });
  syncPressed();
  const reco = $("#reco");
  const smooth = window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
  reco.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  reco.focus({ preventScroll: true });
}

// ---------- goal box ----------
function onGoal(e) {
  e.preventDefault();
  const text = $("#goal").value;
  const out = $("#goalResults");
  if (!text.trim()) { out.replaceChildren(); return; }
  // With a key, the model reads the goal; without one, the keyword rules do.
  if (hasAIKey()) {
    out.replaceChildren();
    runAI(text);
    return;
  }
  const ids = B.matchGoal(text);
  if (!ids.length) {
    out.replaceChildren(h("p", { class: "empty", text: "No match yet. Try words like slides, summary, translate or edit photo, or open All tasks below." }));
    return;
  }
  // Open the best match straight away; list the others in case it's wrong.
  selectTask(ids[0]);
  out.replaceChildren(...ids.map(taskRow));
  syncPressed();
}

// ---------- settings ----------
function readList(text, bad) {
  const out = [];
  for (const line of text.split("\n").map((s) => s.trim()).filter(Boolean)) {
    const m = line.match(/^(.*?),\s*(https?:\/\/\S+)$/);
    if (m && m[1].trim()) out.push({ name: m[1].trim(), url: m[2] });
    else bad.push(line);
  }
  return out;
}

// The AI model part of Settings, read from the form (before it's saved, so
// Test the model can try a key straight away).
function readLLMForm() {
  const pick = $("#llmModel").value;
  return {
    model: pick === "__other" ? $("#llmOther").value.trim() : pick,
    keys: { gemini: $("#geminiKey").value.trim(), claude: $("#claudeKey").value.trim() },
    jsonMode: $("#jsonMode").checked,
    breakFirst: $("#breakFirst").checked
  };
}

function showModelInfo() {
  $("#llmOther").hidden = $("#llmModel").value !== "__other";
  const info = L.modelInfo(readLLMForm().model);
  const p = L.PROVIDERS[info.provider];
  $("#llmPrice").textContent = (info.price
    ? `$${info.price[0].toFixed(2)} per million tokens in, $${info.price[1].toFixed(2)} out (checked ${formatDate(L.PRICES_CHECKED)}). ${info.priceNote} `
    : "Which AI doesn't know this model's price, so its cost shows as n/a. ") + `Needs a ${p.label} key.`;
  $("#testStatus").textContent = "";
}

async function testModel() {
  const cfg = readLLMForm();
  const info = L.modelInfo(cfg.model);
  const status = $("#testStatus");
  status.classList.remove("ok");
  if (!cfg.model) { status.textContent = "Type a model id first."; return; }
  if (!L.keyFor(cfg)) { status.textContent = `Paste a ${L.PROVIDERS[info.provider].label} key first.`; return; }
  status.textContent = "Testing...";
  try {
    const r = await L.ping(cfg);
    status.textContent = `It works: ${info.name} answered in ${secs(r.ms)}. Click Save settings to keep it.`;
    status.classList.add("ok");
  } catch (e) {
    status.textContent = L.friendlyError(e, info);
  }
}

function openSettings(focusSel) {
  const models = (provider) => L.MODELS.filter((m) => m.provider === provider).map((m) => h("option", { value: m.id }, m.name));
  $("#llmModel").replaceChildren(
    h("optgroup", { label: "Google Gemini" }, ...models("gemini")),
    h("optgroup", { label: "Anthropic Claude" }, ...models("claude")),
    h("option", { value: "__other" }, "Another model (type its id)"));
  const known = L.MODELS.some((m) => m.id === state.llm.model);
  $("#llmModel").value = known ? state.llm.model : "__other";
  $("#llmOther").value = known ? "" : state.llm.model;
  $("#geminiKey").value = state.llm.keys.gemini || "";
  $("#claudeKey").value = state.llm.keys.claude || "";
  $("#jsonMode").checked = state.llm.jsonMode !== false;
  $("#breakFirst").checked = !!state.llm.breakFirst;
  showModelInfo();
  $("#translateTo").replaceChildren(...D.LANGUAGES.map((l) => h("option", { value: l, selected: l === state.settings.translateTo }, l)));
  $("#myApps").value = state.settings.myApps.map((a) => `${a.name}, ${a.url}`).join("\n");
  $("#workSites").value = state.settings.workSites.join("\n");
  $("#approved").value = state.settings.approved.map((a) => `${a.name}, ${a.url}`).join("\n");
  $("#fillApps").checked = state.settings.fillApps !== false;
  $("#settingsStatus").textContent = "";
  $("#main").hidden = true;
  $("#settings").hidden = false;
  window.scrollTo(0, 0);
  const target = typeof focusSel === "string" && $(focusSel);
  if (target) {
    target.scrollIntoView({ block: "center" });
    target.focus();
  } else {
    $("#backBtn").focus();
  }
}

function closeSettings() {
  $("#settings").hidden = true;
  $("#main").hidden = false;
  $("#settingsBtn").focus();
}

async function saveSettings(e) {
  e.preventDefault();
  const bad = [];
  const myApps = readList($("#myApps").value, bad);
  const approved = readList($("#approved").value, bad);
  if (bad.length) {
    $("#settingsStatus").textContent = `Couldn't read "${bad[0]}". Use a name, a comma, then a link starting with https://.`;
    $("#settingsStatus").classList.remove("ok");
    return;
  }
  const llm = readLLMForm();
  if (!llm.model) {
    $("#settingsStatus").textContent = "Type the model's id, or pick one from the list.";
    $("#settingsStatus").classList.remove("ok");
    return;
  }
  const workSites = $("#workSites").value.split("\n")
    .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, ""))
    .filter(Boolean);
  state.settings = { translateTo: $("#translateTo").value, workSites, approved, myApps, fillApps: $("#fillApps").checked };
  state.llm = llm;
  await chrome.storage.local.set({ settings: state.settings, llm: state.llm });
  $("#settingsStatus").textContent = "Settings saved.";
  $("#settingsStatus").classList.add("ok");
  render();
}

// A backup of your app list, as a small file you can keep or share.
function exportApps() {
  const apps = readList($("#myApps").value, []);
  const blob = new Blob([JSON.stringify({ whichAiApps: 1, apps }, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: "which-ai-my-apps.json" });
  document.body.append(a);
  a.click();
  a.remove();
  $("#settingsStatus").textContent = `Downloaded ${apps.length} app${apps.length === 1 ? "" : "s"}.`;
}

async function importApps(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  const text = await file.text();
  let apps = [];
  try {
    const data = JSON.parse(text);
    apps = (Array.isArray(data) ? data : data.apps || []).filter((a) => a && a.name && /^https?:\/\//.test(a.url || ""));
  } catch (err) {
    apps = readList(text, []); // a plain text file: one "name, link" per line
  }
  if (!apps.length) {
    $("#settingsStatus").textContent = "Couldn't find any apps in that file. Each needs a name and a link starting with https://.";
    return;
  }
  const existing = $("#myApps").value.trim();
  const lines = apps.map((a) => `${a.name}, ${a.url}`).filter((l) => !existing.includes(l));
  $("#myApps").value = [existing, ...lines].filter(Boolean).join("\n");
  $("#settingsStatus").textContent = `Loaded ${lines.length} app${lines.length === 1 ? "" : "s"}. Click Save settings to keep them.`;
}

// ---------- following the tab you're on ----------
// Sites the panel sends you to. Switching to one of them isn't a new page to
// work on, so the panel keeps showing the page you came from.
const AI_HOSTS = new Set([
  ...Object.values(D.APPS).map((a) => a.url),
  ...D.APP_LIBRARY.flatMap((g) => g.apps.map((a) => a.url))
].filter(Boolean).map(hostOf).filter((x) => !["docs.google.com", "github.com", "microsoft365.com"].includes(x)));

let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, 250);
}

async function refresh() {
  const next = await readContext();
  if (state.ctx.url && AI_HOSTS.has(hostOf(next.url))) return;
  // A different page: start again from its own suggestions.
  const newPage = stripHash(next.url) !== stripHash(state.ctx.url) || next.tabId !== state.ctx.tabId;
  // A different page or a new selection: an AI reply for the old one no longer applies.
  if (state.ai && state.ai.key !== ctxKey(next)) {
    stopAI();
    state.ai = null;
  }
  if (newPage) {
    state.aiWorkOk = false;
    state.aiPendingGoal = null;
  }
  state.ctx = next;
  if (newPage && state.taskId) {
    state.taskId = null;
    $("#goalResults").replaceChildren();
    window.scrollTo(0, 0);
  }
  render();
}

async function init() {
  await loadStored();
  renderAllTasks();
  renderFoot();
  $("#goalForm").addEventListener("submit", onGoal);
  $("#settingsBtn").addEventListener("click", () => ($("#settings").hidden ? openSettings() : closeSettings()));
  $("#backBtn").addEventListener("click", closeSettings);
  $("#settingsForm").addEventListener("submit", saveSettings);
  $("#exportApps").addEventListener("click", exportApps);
  $("#importApps").addEventListener("click", () => $("#importFile").click());
  $("#importFile").addEventListener("change", importApps);
  $("#llmModel").addEventListener("change", showModelInfo);
  $("#llmOther").addEventListener("input", showModelInfo);
  $("#testModel").addEventListener("click", testModel);
  $("#benchLink").addEventListener("click", (e) => {
    e.preventDefault();
    chrome.tabs.create({ url: chrome.runtime.getURL("bench/bench.html") });
  });
  await refresh();

  if (!window.__WHICHAI_TEST_CONTEXT__) {
    chrome.tabs.onActivated.addListener(scheduleRefresh);
    chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
      if (tab.active && (info.url || info.status === "complete")) scheduleRefresh();
    });
    chrome.windows.onFocusChanged.addListener(scheduleRefresh);
    chrome.storage.session.onChanged.addListener((changes) => { if (changes.pick) scheduleRefresh(); });
  }
}

init();
