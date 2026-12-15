// Which AI: filling in an AI app.
//
// fillApp runs inside the AI app's page (ChatGPT, Claude, Gemini...), and only
// after you click Open and have allowed Which AI on those sites. It finds the
// message box, adds the picture the way a paste or a drag-and-drop would, and
// types the prompt. It never presses Send.
//
// It doesn't rely on how any one app builds its page: it looks for the biggest
// box that looks like a chat box, then tries paste, then drop, then the app's
// own file picker, and checks after each try that a picture appeared.

/* exported fillApp */
async function fillApp(prompt, picture) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const HINT = /ask|message|prompt|chat|anything|type|write|reply|talk|help/i;

  function findBox() {
    const els = [...document.querySelectorAll('textarea, [contenteditable="true"], [contenteditable="plaintext-only"], div[role="textbox"]')]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 120 && r.height > 14 && !el.disabled && !el.readOnly && getComputedStyle(el).visibility !== "hidden";
      });
    let best = null, bestScore = -1;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const label = [el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.getAttribute("data-placeholder"), el.id, el.className].join(" ");
      const score = r.width + (r.bottom / window.innerHeight) * 400 + (HINT.test(label) ? 1000 : 0);
      if (score > bestScore) { best = el; bestScore = score; }
    }
    return best;
  }

  let box = null;
  for (let i = 0; i < 60 && !(box = findBox()); i++) await sleep(250);
  if (!box) return { filled: false, attached: false, reason: "no message box (signed out?)" };
  box.focus();
  await sleep(300);

  // ---- the picture ----
  let attached = false, how = "";
  if (picture && picture.dataUrl) {
    const [head, b64] = picture.dataUrl.split(",");
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const type = (head.match(/data:([^;]+)/) || [])[1] || "image/jpeg";
    const stem = picture.name.replace(/\.[a-z0-9]+$/i, "");
    const files = () => {
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], picture.name, { type, lastModified: Date.now() }));
      return dt;
    };
    // A picture counts as added when a new image (or the file's name) shows up.
    const marks = () => document.querySelectorAll('img, [style*="blob:"], [style*="data:image"]').length +
      (document.body.innerText.split(stem).length - 1);
    const added = async (before) => {
      for (let i = 0; i < 16; i++) {
        await sleep(250);
        if (marks() > before) return true;
      }
      return false;
    };
    // (dispatchEvent's answer only says whether the app called
    // preventDefault, which apps do when they take the file, so it's ignored.)
    const tries = [
      ["paste", () => { box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: files(), bubbles: true, cancelable: true })); }],
      ["drop", () => {
        const dt = files();
        const target = box.closest("form, fieldset") || box;
        for (const t of ["dragenter", "dragover", "drop"]) {
          target.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
        }
      }],
      ["file picker", () => {
        const input = [...document.querySelectorAll('input[type="file"]')]
          .find((i) => !i.accept || /image|\*/.test(i.accept));
        if (!input) return false;
        input.files = files().files;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }]
    ];
    for (const [name, run] of tries) {
      const before = marks();
      try {
        if (run() === false) continue;
      } catch (e) {
        continue;
      }
      if (await added(before)) { attached = true; how = name; break; }
    }
    box = findBox() || box;
    box.focus();
    await sleep(150);
  }

  // ---- the prompt ----
  const probe = prompt.trim().slice(0, 24);
  const has = () => (box.tagName === "TEXTAREA" ? box.value : box.innerText || "").includes(probe);
  if (box.tagName === "TEXTAREA") {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
    setter.call(box, prompt);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    // Replace anything already in the box (apps keep unsent drafts), then
    // paste: rich editors handle paste best.
    window.getSelection().selectAllChildren(box);
    if ((box.innerText || "").trim()) {
      document.execCommand("delete");
      await sleep(100);
      window.getSelection().selectAllChildren(box);
    }
    const dt = new DataTransfer();
    dt.setData("text/plain", prompt);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    box.dispatchEvent(ev);
    await sleep(200);
    if (!has()) document.execCommand("insertText", false, prompt);
  }
  await sleep(200);
  return { filled: has(), attached, how };
}
