/*
 * brain.js - the part of Which AI that decides.
 *
 * Version 1 uses plain rules:
 *   detectPage()  reads the page address and title (plus text you selected or
 *                 an image you right-clicked) and guesses what you're doing.
 *   matchGoal()   matches words you type ("make slides") to tasks.
 *   buildPrompt() fills a ready-made prompt for the chosen task.
 *   bestApps()    turns the Arena ranking for a task into apps you can open.
 *
 * Version 2 (the LLM assignment) can replace detectPage, matchGoal and
 * buildPrompt with calls to a language model, keeping the same inputs and
 * outputs. bestApps should stay rule-based: an LLM's own idea of "the best
 * model" is out of date, so give it the ranking data instead.
 */

const WhichAIBrain = (() => {
  const D = typeof WHICHAI_DATA !== "undefined" ? WHICHAI_DATA : require("./data.js");

  const taskById = (id) => D.TASKS.find((t) => t.id === id);

  function parseUrl(url) {
    try {
      const u = new URL(url);
      return { host: u.hostname.replace(/^www\./, "").toLowerCase(), path: u.pathname, protocol: u.protocol };
    } catch (e) {
      return { host: "", path: "", protocol: "" };
    }
  }

  function hostIs(host, list) {
    return list.some((d) => host === d || host.endsWith("." + d));
  }

  const NEWS_SITES = [
    "wikipedia.org", "medium.com", "substack.com", "bbc.com", "bbc.co.uk",
    "nytimes.com", "theguardian.com", "reuters.com", "apnews.com",
    "thehindu.com", "timesofindia.indiatimes.com", "indianexpress.com",
    "hindustantimes.com", "ndtv.com", "livemint.com", "economictimes.indiatimes.com",
    "moneycontrol.com", "theverge.com", "wired.com", "techcrunch.com",
    "forbes.com", "bloomberg.com", "cnn.com", "aljazeera.com", "scroll.in",
    "thewire.in", "news.ycombinator.com", "arxiv.org"
  ];

  // Checked in order; the first match wins.
  const PAGE_KINDS = [
    {
      kind: "email", sentence: "You're on an email",
      tasks: ["reply", "write", "rewrite", "summarise"],
      test: ({ host }) =>
        ["mail.google.com", "outlook.live.com", "outlook.office.com", "outlook.office365.com",
         "mail.yahoo.com", "mail.proton.me", "mail.zoho.com", "outlook.com"].includes(host)
    },
    {
      kind: "slides", sentence: "You're on a slide deck",
      tasks: ["slides", "imagine", "rewrite", "summarise"],
      test: ({ host, path, url, title }) =>
        (host === "docs.google.com" && path.startsWith("/presentation")) ||
        /\.(pptx?|key)(\?|#|$)/i.test(url) ||
        /\bpowerpoint\b/i.test(title) ||
        (host.endsWith("sharepoint.com") && /\/:p:\//.test(path)) ||
        (host === "canva.com" && /\/design\//.test(path))
    },
    {
      kind: "sheet", sentence: "You're on a spreadsheet",
      tasks: ["data", "explain", "summarise", "write"],
      test: ({ host, path, url, title }) =>
        (host === "docs.google.com" && path.startsWith("/spreadsheets")) ||
        /\.(xlsx?|csv)(\?|#|$)/i.test(url) ||
        /\bexcel\b/i.test(title) ||
        (host.endsWith("sharepoint.com") && /\/:x:\//.test(path))
    },
    {
      kind: "paper", sentence: "You're reading a research paper",
      tasks: ["paper", "summarise", "notes", "slides"],
      test: ({ host, path }) =>
        (host === "arxiv.org" && /^\/(abs|pdf|html)\//.test(path)) ||
        (hostIs(host, ["openreview.net"]) && /^\/(forum|pdf)/.test(path)) ||
        hostIs(host, ["aclanthology.org", "biorxiv.org", "medrxiv.org", "pubmed.ncbi.nlm.nih.gov", "doi.org", "proceedings.neurips.cc", "papers.nips.cc", "proceedings.mlr.press", "jmlr.org", "ssrn.com"]) ||
        (host === "ncbi.nlm.nih.gov" && path.startsWith("/pmc")) ||
        (host === "semanticscholar.org" && path.startsWith("/paper")) ||
        (host === "researchgate.net" && path.startsWith("/publication")) ||
        (host === "ieeexplore.ieee.org" && path.startsWith("/document")) ||
        (host === "dl.acm.org" && path.startsWith("/doi")) ||
        (host === "link.springer.com" && /^\/(article|chapter)/.test(path)) ||
        (host === "sciencedirect.com" && path.startsWith("/science/article")) ||
        (host === "nature.com" && path.startsWith("/articles")) ||
        (host === "science.org" && path.startsWith("/doi"))
    },
    {
      kind: "pdf", sentence: "You're reading a PDF",
      tasks: ["document", "summarise", "notes", "translate"],
      test: ({ url, title, signals }) =>
        /\.pdf(\?|#|$)/i.test(url) || /\.pdf$/i.test(title || "") ||
        (signals && signals.contentType === "application/pdf")
    },
    {
      kind: "doc", sentence: "You're on a document",
      tasks: ["rewrite", "summarise", "write", "translate"],
      test: ({ host, path, url, title }) =>
        (host === "docs.google.com" && path.startsWith("/document")) ||
        host === "notion.so" || host.endsWith(".notion.site") ||
        /\.(docx?|odt|rtf)(\?|#|$)/i.test(url) ||
        /\bword\b.*(document|online)/i.test(title) ||
        (host.endsWith("sharepoint.com") && /\/:w:\//.test(path))
    },
    {
      kind: "video", sentence: "You're watching a video",
      tasks: ["summarise", "notes", "explain", "video"],
      test: ({ host, path }) =>
        (host === "youtube.com" && (path.startsWith("/watch") || path.startsWith("/shorts") || path.startsWith("/live"))) ||
        host === "m.youtube.com" || host === "youtu.be" || host === "vimeo.com" ||
        host === "dailymotion.com" || host === "ted.com"
    },
    {
      kind: "social", sentence: "You're on social media",
      tasks: ["notes", "summarise", "factcheck", "reply"],
      test: ({ host }) =>
        hostIs(host, ["x.com", "twitter.com", "linkedin.com", "facebook.com", "reddit.com",
          "threads.net", "threads.com", "quora.com", "bsky.app", "mastodon.social", "sharechat.com", "kooapp.com"])
    },
    {
      kind: "photos", sentence: "You're looking at photos",
      tasks: ["photo", "imagine", "write", "video"],
      test: ({ host }) =>
        hostIs(host, ["instagram.com", "photos.google.com", "flickr.com", "unsplash.com",
          "behance.net", "dribbble.com", "500px.com", "pexels.com", "icloud.com"]) ||
        /(^|\.)pinterest\.[a-z.]+$/.test(host)
    },
    {
      kind: "code", sentence: "You're looking at code",
      tasks: ["code", "explain", "summarise", "research"],
      test: ({ host }) =>
        hostIs(host, ["github.com", "gitlab.com", "stackoverflow.com", "stackexchange.com",
          "codepen.io", "replit.com", "bitbucket.org", "jsfiddle.net", "codesandbox.io", "kaggle.com"]) ||
        host === "localhost" || host === "127.0.0.1"
    },
    {
      kind: "shopping", sentence: "You're shopping",
      tasks: ["plan", "factcheck", "summarise", "explain"],
      test: ({ host }) =>
        /(^|\.)amazon\.[a-z.]+$/.test(host) || /(^|\.)ebay\.[a-z.]+$/.test(host) ||
        hostIs(host, ["flipkart.com", "myntra.com", "meesho.com", "ajio.com", "nykaa.com",
          "croma.com", "reliancedigital.in", "tatacliq.com", "bigbasket.com", "bestbuy.com",
          "walmart.com", "target.com", "etsy.com", "ikea.com"])
    },
    {
      kind: "travel", sentence: "You're planning travel",
      tasks: ["plan", "research", "translate", "summarise"],
      test: ({ host, path }) =>
        /(^|\.)(booking|airbnb|tripadvisor|expedia|agoda)\.[a-z.]+$/.test(host) ||
        hostIs(host, ["makemytrip.com", "goibibo.com", "irctc.co.in", "cleartrip.com",
          "ixigo.com", "yatra.com", "skyscanner.com", "skyscanner.co.in"]) ||
        (/(^|\.)google\.[a-z.]+$/.test(host) && (path.startsWith("/maps") || path.startsWith("/travel")))
    },
    {
      kind: "images", sentence: "You're looking at images",
      tasks: ["photo", "see", "explainer", "video"],
      test: ({ host, path, url, signals }) =>
        (/(^|\.)google\.[a-z.]+$/.test(host) && path.startsWith("/search") && /[?&](udm=2|tbm=isch)\b/.test(url)) ||
        (host === "bing.com" && path.startsWith("/images")) ||
        (host === "duckduckgo.com" && /[?&]ia=images\b/.test(url)) ||
        /^image\//.test((signals && signals.contentType) || "")
    },
    {
      kind: "search", sentence: "You're searching the web",
      tasks: ["research", "factcheck", "explain", "plan"],
      test: ({ host, path }) =>
        (/(^|\.)google\.[a-z.]+$/.test(host) && path.startsWith("/search")) ||
        (host === "bing.com" && path.startsWith("/search")) ||
        host === "duckduckgo.com" || host === "search.yahoo.com"
    },
    {
      kind: "article", sentence: "You're reading an article",
      tasks: ["summarise", "notes", "explain", "factcheck"],
      test: ({ host }) => hostIs(host, NEWS_SITES)
    }
  ];

  const FALLBACK_WEB = {
    kind: "web", sentence: "You're on a web page",
    tasks: ["summarise", "explain", "research", "translate"]
  };
  const FALLBACK_NONE = {
    kind: "none", sentence: "Pick what you want to do",
    tasks: ["write", "research", "imagine", "explain"]
  };

  // Non-Latin scripts: Devanagari to Malayalam, Arabic, Japanese, Chinese,
  // Korean, Cyrillic. Used to spot text in another language.
  const NON_LATIN = /[\u0900-\u0D7F\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0400-\u04FF]/g;

  function primaryLang(tag) {
    return String(tag || "").toLowerCase().split(/[-_]/)[0];
  }

  function isForeign(ctx) {
    const ui = primaryLang(ctx.uiLang || "en");
    const page = primaryLang(ctx.signals && ctx.signals.lang);
    if (page && page !== ui && page !== "und") return true;
    const sel = ctx.selection || "";
    if (sel.length >= 8 && ui === "en") {
      const letters = sel.replace(/[\s\d\p{P}\p{S}]/gu, "").length || 1;
      const other = (sel.match(NON_LATIN) || []).length;
      if (other / letters > 0.3) return true;
    }
    return false;
  }

  function looksLikeCode(text) {
    if (!text || text.split("\n").length < 2) return false;
    return /[{};]\s*$|=>|\bfunction\b|\bdef\s+\w+\(|\bclass\s+\w+|<\/?[a-z][a-z0-9-]*[\s>]|\bimport\s+\w+|\bconst\s+\w+\s*=/m.test(text);
  }

  // ctx: { url, title, selection, srcUrl, mediaType, uiLang, signals: { lang, contentType, mainImage } }
  // settings: { workSites: [] }
  // returns: { kind, sentence, tasks: [4 task ids], isWork, foreign, picked }
  function detectPage(ctx = {}, settings = {}) {
    const url = ctx.url || "";
    const { host, path, protocol } = parseUrl(url);
    const info = { url, host, path, title: ctx.title || "", signals: ctx.signals || null };
    const isWeb = protocol === "http:" || protocol === "https:" || protocol === "file:";

    let page = isWeb ? PAGE_KINDS.find((k) => k.test(info)) || FALLBACK_WEB : FALLBACK_NONE;

    // Score tasks: page order gives 4,3,2,1 points; what you picked gives more.
    const scores = new Map();
    const add = (ids, weights) => ids.forEach((id, i) => scores.set(id, (scores.get(id) || 0) + (weights[i] || 0)));
    add(page.tasks, [4, 3, 2, 1]);

    let picked = null;
    const sel = (ctx.selection || "").trim();
    const isImage = ctx.mediaType === "image";
    if (isImage) {
      picked = "image";
      // Your own photos: edit and animate. Anything else (often a diagram or
      // a chart): explain it, in words or as a video.
      if (page.kind === "photos") add(["photo", "see", "imagine", "video"], [8, 7, 4, 3]);
      else add(["see", "photo", "explainer", "video"], [8, 7, 5, 3]);
    } else if (sel.length >= 3) {
      picked = "text";
      if (looksLikeCode(sel)) add(["code", "explain", "notes"], [9, 4, 2]);
      else if (sel.length > 600) add(["summarise", "notes", "explain", "translate"], [5, 4, 3, 1]);
      else add(["explain", "reply", "rewrite", "factcheck"], [4, 3, 2, 1]);
    }

    // An open email conversation: replying and catching up come first.
    const thread = ctx.signals && ctx.signals.thread;
    if (!isImage && thread && thread.messages && thread.messages.length) {
      picked = picked || "thread";
      add(["reply", "summarise", "notes"], [6, 5, 2]);
    }

    const foreign = isForeign(ctx);
    if (foreign) add(["translate"], [9]);

    const order = D.TASKS.map((t) => t.id);
    const tasks = [...scores.entries()]
      .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
      .map(([id]) => id)
      .slice(0, 4);

    const workSites = settings.workSites || D.DEFAULT_WORK_SITES;
    const isWork = isWeb && host !== "" && hostIs(host, workSites);

    const sentence = picked === "thread" && page.kind === "email" ? "You're reading an email conversation" : page.sentence;
    return { kind: page.kind, sentence, tasks, isWork, foreign, picked };
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // Words right after these verbs name what you want to make ("make a ppt
  // from my notes" -> slides, not notes), so they count extra.
  const MAKE_VERBS = "(?:make|create|build|generate|write|design|prepare|draft|produce|turn (?:it|this|that) into|convert (?:it|this|that) (?:in)?to)";

  // Words typed in the goal box -> up to 3 task ids, best first.
  function matchGoal(text) {
    const q = " " + String(text || "").toLowerCase().replace(/\s+/g, " ").trim() + " ";
    if (q.trim().length < 2) return [];
    const results = [];
    for (const task of D.TASKS) {
      let score = 0;
      for (const kw of task.keywords) {
        const k = escapeRegex(kw.toLowerCase());
        // Whole words only, so "app" doesn't match "apply" and "note" doesn't match "notes".
        const edge = /^\w/.test(kw) ? "\\b" : "";
        const end = /\w$/.test(kw) ? "\\b" : "";
        if (!new RegExp(edge + k + end).test(q)) continue;
        score += kw.includes(" ") ? 3 : 2;
        if (new RegExp(MAKE_VERBS + "\\s+(?:\\S+\\s+){0,2}" + edge + k + end).test(q)) score += 3;
      }
      if (score > 0) results.push({ id: task.id, score });
    }
    const order = D.TASKS.map((t) => t.id);
    return results
      .sort((a, b) => b.score - a.score || order.indexOf(a.id) - order.indexOf(b.id))
      .slice(0, 3)
      .map((r) => r.id);
  }

  // PDF viewers (Adobe Acrobat's extension, pdf.js) show a PDF at their own
  // address. Get the real address of the document back.
  function unwrapViewerUrl(url) {
    const u = String(url || "");
    if (!/^chrome-extension:\/\//i.test(u)) return u;
    try {
      const parsed = new URL(u);
      for (const key of ["file", "src", "url", "pdfurl"]) {
        const v = parsed.searchParams.get(key);
        if (v && /^https?:\/\//i.test(v)) return v;
      }
    } catch (e) { /* not a URL we understand */ }
    const m = u.match(/^chrome-extension:\/\/[a-p]{32}\/(https?:\/\/.+)$/i);
    if (!m) return u;
    try { return /%3A/i.test(m[1].slice(0, 12)) ? decodeURIComponent(m[1]) : m[1]; } catch (e) { return m[1]; }
  }

  function arxivId(url) {
    const m = String(url || "").match(/arxiv\.org\/(?:abs|pdf|html)\/([a-z-]+\/\d{7}|\d{4}\.\d{4,5})(v\d+)?/i);
    return m ? m[1] : null;
  }

  function isPdf(ctx = {}) {
    return /\.pdf(\?|#|$)/i.test(ctx.url || "") || (ctx.signals && ctx.signals.contentType === "application/pdf");
  }

  // A social feed (many posts) rather than one post's own page. Its address
  // says nothing about the post you mean, so prompts must not use it.
  const SOCIAL = ["linkedin.com", "x.com", "twitter.com", "instagram.com", "facebook.com", "reddit.com", "threads.net", "threads.com"];
  const POST_PATH = /\/(feed\/update|posts|status|p|reel|reels|comments|permalink|story\.php|t)\//;
  function isFeedPage(url) {
    const { host, path } = parseUrl(url);
    if (!hostIs(host, SOCIAL)) return false;
    return !POST_PATH.test(path + "/");
  }

  function isLinkable(url) {
    return /^https?:\/\//i.test(url || "");
  }

  // The picture a task should use: the one you right-clicked, otherwise the
  // biggest picture on screen (a photo open in Google Photos, the preview in
  // Google Images). Returns its address, or null.
  const IMAGE_TASKS = ["photo", "see", "video", "explainer"];
  const IMAGE_SRC = /^(https?:|data:image\/|blob:)/i;
  function imageFor(ctx = {}) {
    if (ctx.mediaType === "image" && IMAGE_SRC.test(ctx.srcUrl || "")) return ctx.srcUrl;
    const main = ctx.signals && ctx.signals.mainImage;
    return main && IMAGE_SRC.test(main.src || "") ? main.src : null;
  }

  // An email conversation read from the page, written out for a prompt.
  // Long conversations keep the newest messages whole and trim the oldest.
  const THREAD_BUDGET = 14000;
  function threadInfo(thread) {
    const msgs = thread.messages;
    const total = msgs.length + (thread.hidden || 0);
    const meName = (msgs.find((m) => m.mine) || {}).from || "";
    const last = msgs[msgs.length - 1];
    const parts = [];
    let n = 0;
    msgs.forEach((m, i) => {
      if (thread.hidden && i === thread.hiddenAfter) {
        parts.push(`[${thread.hidden} message${thread.hidden > 1 ? "s" : ""} here ${thread.hidden > 1 ? "were" : "was"} hidden in Gmail and ${thread.hidden > 1 ? "aren't" : "isn't"} included]`);
        n += thread.hidden;
      }
      n++;
      const who = m.from + (m.mine ? " (me)" : "");
      parts.push(`[Message ${n} of ${total}] ${who}${m.date ? ", " + m.date : ""}\n${m.text || "(no text)"}${m.full ? "" : "\n(collapsed in Gmail: only its first line is included)"}`);
    });
    if (thread.hidden && thread.hiddenAfter >= msgs.length) parts.push(`[${thread.hidden} more message(s) were hidden in Gmail and aren't included]`);
    // Trim from the oldest until it fits.
    let text = parts.join("\n\n");
    for (let i = 0; text.length > THREAD_BUDGET && i < parts.length - 1; i++) {
      if (parts[i].startsWith("[Message")) parts[i] = parts[i].split("\n")[0] + "\n(left out to keep this short)";
      text = parts.join("\n\n");
    }
    if (text.length > THREAD_BUDGET) text = text.slice(text.length - THREAD_BUDGET);
    return {
      text: (thread.subject ? `Subject: ${thread.subject}\n\n` : "") + text,
      me: meName ? ` (I am ${meName})` : "",
      replyTo: last && last.mine
        ? "write a short follow-up to my last message, since nobody has replied yet"
        : `write my reply to the last message${last ? ", from " + last.from : ""}`
    };
  }

  // The pieces a prompt is made from: what you selected, the email
  // conversation, the page's title and address (never a feed's address).
  function promptParts(ctx = {}, settings = {}) {
    const feed = isFeedPage(ctx.url);
    const sel = (ctx.selection || "").trim();
    const title = (ctx.title || "").trim();
    const url = isLinkable(ctx.url) && !feed ? ctx.url : "";
    const lang = settings.translateTo || "English";

    const id = arxivId(url);
    const paper = id
      ? `Paper: ${title && !/\.pdf$/i.test(title) ? title + " " : ""}(arXiv ${id})\nhttps://arxiv.org/abs/${id}\nPDF: https://arxiv.org/pdf/${id}${sel ? "\n\nThe part I'm reading:\n" + sel : ""}\n\n(If you can't open the links, I'll attach the PDF.)`
      : sel
        ? `${title || url ? "Paper: " + (title || url) + (url && title ? ` (${url})` : "") + "\n\n" : ""}${sel}`
        : url
          ? `Paper: ${title || url}\n${url}\n\n(If you can't open the link, I'll attach the PDF.)`
          : "[attach the paper's PDF, or paste its link]";

    let source;
    if (sel) source = (title || url ? `Source: ${title || url}${url && title ? ` (${url})` : ""}\n\n` : "") + sel;
    else if (url && isPdf(ctx)) source = `Document: ${title || url}\n${url}\n\n(If you can't open the link, I'll attach the PDF.)`;
    else if (url) source = `Page: ${title || url}\n${url}\n\n(If you can't open links, I'll paste the text.)`;
    else source = feed ? "[paste the post here]" : "[paste the text here]";

    const topic = sel && sel.length <= 200 ? sel : (!feed && title) || "[topic]";
    const image = imageFor(ctx) ? "" : "\n\n[attach the image]";
    const context = sel ? `\n\nUse this as context:\n${sel}` : "";

    const thread = ctx.signals && ctx.signals.thread && ctx.signals.thread.messages && ctx.signals.thread.messages.length ? threadInfo(ctx.signals.thread) : null;
    return { feed, sel, title, url, lang, id, paper, source, topic, image, context, thread };
  }

  // The prompt for a task. It uses only what you selected, the image you
  // right-clicked, and the page's title and address (never a feed's address).
  function buildPrompt(taskId, ctx = {}, settings = {}) {
    const task = taskById(taskId);
    if (!task) return "";
    const { sel, title, url, lang, paper, source, topic, image, context, thread } = promptParts(ctx, settings);
    const template = task.promptWithThread && thread ? task.promptWithThread
      : task.promptWithPicture && imageFor(ctx) ? task.promptWithPicture : task.prompt;
    const focus = thread && sel ? `\nThe part I'm replying to:\n${sel}\n` : "";
    return template
      .replace(/\{\{thread\}\}/g, thread ? thread.text : "")
      .replace(/\{\{me\}\}/g, thread ? thread.me : "")
      .replace(/\{\{replyTo\}\}/g, thread ? thread.replyTo : "")
      .replace(/\{\{focus\}\}/g, focus)
      .replace(/\{\{selection:([^}]*)\}\}/g, (_, fallback) => sel || fallback)
      .replace(/\{\{source\}\}/g, source)
      .replace(/\{\{paper\}\}/g, paper)
      .replace(/\{\{topic\}\}/g, topic)
      .replace(/\{\{title\}\}/g, title || "[title]")
      .replace(/\{\{url\}\}/g, url || "[link]")
      .replace(/\{\{lang\}\}/g, lang)
      .replace(/\{\{image\}\}/g, image)
      .replace(/\{\{context\}\}/g, context);
  }

  // Version 2: what goes under a prompt the AI model wrote. The model writes
  // only the instruction; the material it's about (your selection, the email
  // conversation, the paper's links, the page) is added here, word for word,
  // so the model never has to copy it. Pictures go in with Open instead.
  function material(taskId, ctx = {}, settings = {}) {
    if (IMAGE_TASKS.includes(taskId) && imageFor(ctx)) return "";
    const p = promptParts(ctx, settings);
    if (p.thread) {
      const whole = `The email conversation${p.thread.me}, oldest first:\n\n${p.thread.text}`;
      return p.sel ? `The part I mean:\n${p.sel}\n\n${whole}` : whole;
    }
    if (p.id || (taskId === "paper" && (p.sel || p.url))) return p.paper;
    if (p.sel || p.url) return p.source;
    return "";
  }

  // Ranking for a task -> up to 3 apps, best first, one per maker.
  // apiOnly lists models ranked above the last pick that have no app.
  function bestApps(taskId, limit = 3) {
    const task = taskById(taskId);
    // A job no public ranking measures (explainer videos): a short list of
    // apps that can do it, each with how. curated: true, so it isn't shown as a ranking.
    if (task && task.curated) {
      const picks = task.curated.map((c, i) => ({
        appKey: c.appKey || "tool:" + c.name,
        app: c.appKey ? D.APPS[c.appKey] : { name: c.name, url: c.url, maker: c.maker },
        why: c.why, rank: i + 1
      }));
      return { board: null, picks, apiOnly: [], curated: true };
    }
    const board = task && D.RANKINGS.boards[task.board];
    if (!board) return { board: null, picks: [], apiOnly: [] };
    const picks = [];
    const apiOnly = [];
    const seen = new Set();
    board.top.forEach((entry, i) => {
      if (picks.length >= limit) return;
      const app = D.APPS[entry.maker];
      if (!app) return;
      if (!app.name) {
        apiOnly.push({ ...entry, rank: i + 1, makerName: app.maker });
        return;
      }
      if (seen.has(entry.maker)) return;
      seen.add(entry.maker);
      picks.push({ appKey: entry.maker, app, model: entry.model, score: entry.score, rank: i + 1 });
    });
    return { board, picks, apiOnly };
  }

  function ordinal(n) {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  return { detectPage, matchGoal, buildPrompt, material, threadInfo, bestApps, taskById, ordinal, isForeign, looksLikeCode, imageFor, IMAGE_TASKS, unwrapViewerUrl, arxivId, isFeedPage };
})();

if (typeof self !== "undefined") self.WhichAIBrain = WhichAIBrain;
if (typeof module !== "undefined") module.exports = WhichAIBrain;
