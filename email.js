// Which AI: reading the open email conversation.
//
// readEmailThread runs inside Gmail's page, only after you click the Which AI
// icon (or its right-click item) on that tab. It reads the conversation that's
// open: who wrote each message, when, and what they wrote, oldest first. It
// leaves out quoted earlier replies and signatures, keeps forwarded mail, and
// says which messages Gmail has collapsed or hidden (their full text isn't on
// the page). It changes nothing on the page and sends nothing anywhere.
//
// It looks for the page's accessible structure first (each message is a list
// item with the sender's email address on it) and only then for Gmail's own
// class names, so a small change in Gmail's page is less likely to break it.

/* exported readEmailThread */
async function readEmailThread() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const main = () => document.querySelector('[role="main"]') || document.body;
  const outermost = (els) => els.filter((el) => !els.some((o) => o !== el && o.contains(el)));
  const findItems = () => {
    let list = [...main().querySelectorAll('[role="listitem"]')].filter((el) => el.querySelector("[email]"));
    if (!list.length) list = [...main().querySelectorAll(".adn, .kv, .kQ")].filter((el) => el.querySelector("[email]"));
    return outermost(list);
  };

  // Gmail fills in the conversation a moment after its address changes.
  let items = findItems();
  for (let i = 0; i < 10 && !items.length; i++) {
    await sleep(200);
    items = findItems();
  }
  if (!items.length) return null;

  const title = document.title || "";
  const meAddr = (title.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/) || [""])[0];
  const me = meAddr.toLowerCase();
  let subject = ((main().querySelector("h2.hP, h2[data-thread-perm-id]") || {}).innerText || "").trim();
  if (!subject && meAddr) subject = title.split(" - " + meAddr)[0].trim();

  const visible = (el) => el.getClientRects().length > 0;
  const tidy = (t) => t.replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const QUOTES = '.gmail_quote, blockquote, .gmail_signature, [data-smartmail="gmail_signature"]';

  const messages = items.map((item) => {
    const who = item.querySelector("[email]");
    const email = (who.getAttribute("email") || "").toLowerCase();
    const from = (who.getAttribute("name") || who.innerText || email).trim();
    const dateEl = [...item.querySelectorAll("[title]")].find((e) => /\d:\d\d/.test(e.title) && /[A-Za-z]{3}/.test(e.title));
    const date = dateEl ? dateEl.title.trim() : "";
    const body = item.querySelector(".a3s, .ii.gt");
    let text = "", full = false;
    if (body && visible(body)) {
      text = body.innerText;
      for (const q of body.querySelectorAll(QUOTES)) {
        if (!visible(q)) continue; // hidden quotes aren't in the text anyway
        if (/forwarded message/i.test(q.innerText)) continue; // forwarded mail is the content
        text = text.replace(q.innerText, "");
      }
      // An earlier reply quoted as plain text ("On Mon, ... wrote:") and all below it.
      text = text.replace(/\n[^\n]{0,30}On [^\n]{8,200}wrote:\s*\n[\s\S]*$/, "");
      full = true;
    } else {
      // Collapsed: only a one-line preview is on the page.
      const skip = new Set([from, dateEl ? dateEl.innerText.trim() : ""]);
      const lines = item.innerText.split("\n").map((s) => s.trim()).filter((s) => s && !skip.has(s));
      text = lines.sort((a, b) => b.length - a.length)[0] || "";
    }
    text = tidy(text);
    if (text.length > 3000) text = text.slice(0, 3000).trimEnd() + " [...]";
    return { from, mine: !!me && email === me, date, text, full };
  });

  // The round "3" Gmail shows for messages it hides in the middle.
  let hidden = 0, hiddenAfter = 0;
  for (const el of main().querySelectorAll("span, div")) {
    if (el.children.length || !/^\d{1,3}$/.test((el.textContent || "").trim())) continue;
    if (items.some((it) => it.contains(el))) continue;
    let round = false;
    for (let a = el, i = 0; a && i < 3 && !round; a = a.parentElement, i++) {
      const r = a.getBoundingClientRect();
      const radius = parseFloat(getComputedStyle(a).borderTopLeftRadius) || 0;
      round = r.width >= 18 && r.width <= 80 && Math.abs(r.width - r.height) < 8 && radius >= r.width * 0.35;
    }
    if (!round && !el.closest(".adx")) continue;
    hidden = parseInt(el.textContent, 10);
    hiddenAfter = items.filter((it) => it.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).length;
    break;
  }

  return { subject, messages, hidden, hiddenAfter, collapsed: messages.filter((m) => !m.full).length };
}
