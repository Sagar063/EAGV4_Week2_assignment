// bench.js - the test-set page. Runs bench/cases.js through the rules and
// two models with your keys from Settings, and makes the results table.

const L = WhichAILLM;
const BN = WhichAIBench;
const CASES = WHICHAI_CASES;
const $ = (s) => document.querySelector(s);

let llm = { model: "gemini-3.8-flash", keys: { gemini: "", claude: "" }, jsonMode: true, breakFirst: false };
let rules = BN.runRules(CASES);
let run = null; // { when, version, jsonMode, cases, rules, models: [{ info, rows }] }
let ctrl = null;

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

function hasKey(model) { return !!L.keyFor({ model, keys: llm.keys }); }

function chosen() {
  const ids = [$("#modelA").value, $("#modelB").value].filter(Boolean);
  return [...new Set(ids)].map((id) => L.modelInfo(id));
}

function fillSelects(saved) {
  const extra = L.MODELS.some((m) => m.id === llm.model) ? [] : [L.modelInfo(llm.model)];
  const options = () => [...L.MODELS, ...extra].map((m) => h("option", { value: m.id }, `${m.name}${hasKey(m.id) ? "" : " (no key)"}`));
  $("#modelA").replaceChildren(...options());
  $("#modelB").replaceChildren(...options());
  // Defaults: one Gemini and one Claude model, or two of the provider you have a key for.
  const g = hasKey("gemini-3.8-flash"), c = hasKey("claude-haiku-5-5");
  let a = "gemini-3.8-flash", b = "claude-haiku-5-5";
  // Free Gemini keys: each model has its own small daily free quota, and you've
  // probably used some of 3.8 Flash's (about 20 a day) trying it out, so the
  // test set compares two other Gemini models.
  if (g && !c) { a = "gemini-3.5-flash-lite"; b = "gemini-3.6-flash"; }
  if (c && !g) { a = "claude-haiku-5-5"; b = "claude-haiku-4-5"; }
  $("#modelA").value = (saved && saved.a) || a;
  $("#modelB").value = (saved && saved.b) || b;
}

function showSetup() {
  const models = chosen();
  const lines = models.map((m) => hasKey(m.id)
    ? `${m.name}: key found in Settings.`
    : h("span", { class: "missing", text: `${m.name}: no ${L.PROVIDERS[m.provider].label} key. Add it in the side panel's Settings, then reload this page.` }));
  $("#keys").replaceChildren(...lines.flatMap((l, i) => (i ? [h("br"), l] : [l])));
  const free = $("#freeTier").checked && models.some((m) => m.provider === "gemini");
  $("#prices").textContent = models.map((m) => m.price ? `${m.name}: $${m.price[0].toFixed(2)} / $${m.price[1].toFixed(2)} per million tokens in / out.` : `${m.name}: price unknown.`).join(" ") + ` Checked ${L.PRICES_CHECKED}.` +
    (free ? ` With the free-tier wait, each Gemini model takes about ${Math.ceil((CASES.length * 15) / 60)} minutes; the models run side by side.` : "") +
    (free && models.some((m) => m.id === "gemini-3.8-flash") ? " Gemini 3.8 Flash's free tier allows about 20 calls a day, and this uses 17 or more." : "");
  $("#breakWarn").hidden = !llm.breakFirst;
  $("#run").disabled = !!ctrl || !models.length || !models.every((m) => hasKey(m.id));
  try { chrome.storage.local.set({ benchCfg: { a: $("#modelA").value, b: $("#modelB").value, jsonMode: $("#jsonMode").checked, freeTier: $("#freeTier").checked } }); } catch (e) { /* not in the extension */ }
  renderTables();
}

// ---------- tables ----------
function summaryRows() {
  const rs = BN.summarize(rules.map((r) => ({ ...r, usage: { input: 0, output: 0 }, cost: 0 })));
  const rows = [["Rules only (v2.4, no model)", BN.pct(rs.success, rs.n), "n/a", "n/a", "under 1 ms", "$0"]];
  const models = run ? run.models : chosen().map((info) => ({ info, rows: [] }));
  for (const m of models) {
    if (!m.rows.length) { rows.push([m.info.name, "not run yet", "", "", "", ""]); continue; }
    const s = BN.summarize(m.rows);
    const done = m.rows.length < CASES.length ? ` (${m.rows.length} of ${CASES.length} so far)` : "";
    rows.push([
      m.info.name + done,
      BN.pct(s.success, s.n) + (s.apiErrors ? `, ${s.apiErrors} API error${s.apiErrors > 1 ? "s" : ""}` : ""),
      BN.pct(s.valid1, s.answered),
      BN.pct(s.valid, s.answered),
      `${BN.secs(s.medFirst)} / ${BN.secs(s.medTotal)}`,
      s.cost === null ? "n/a" : `${BN.money(s.cost)} (${BN.money(s.answered ? s.cost / s.answered : 0)} per case)`
    ]);
  }
  return rows;
}

function renderTables() {
  $("#summary").replaceChildren(
    h("thead", {}, h("tr", {}, ...["Model", "Success", "Valid JSON, first reply", "Valid JSON after 1 retry", "Latency, median (first text / full reply)", "Cost, total"].map((t) => h("th", { text: t })))),
    h("tbody", {}, ...summaryRows().map((r) => h("tr", {}, ...r.map((c) => h("td", { text: c }))))));

  const models = run ? run.models : chosen().map((info) => ({ info, rows: [] }));
  $("#cases").replaceChildren(
    h("thead", {}, h("tr", {}, h("th", { text: "#" }), h("th", { text: "Case" }), h("th", { text: "Expected" }), h("th", { text: "Rules" }), ...models.map((m) => h("th", { text: m.info.name })))),
    h("tbody", {}, ...CASES.map((c, i) => h("tr", {},
      h("td", { text: String(i + 1) }),
      h("td", {}, c.name, c.goal ? h("span", { class: "sub", text: `Goal: "${c.goal}"` }) : null),
      h("td", { text: c.expect.join(" or ") }),
      h("td", {}, mark(rules[i].ok), " ", rules[i].task),
      ...models.map((m) => modelCell(m, i))))));
}

function mark(ok) { return h("span", { class: ok ? "yes" : "no", text: ok ? "✓" : "✗" }); }

function modelCell(m, i) {
  const row = m.rows[i];
  if (!row) return h("td", { class: "wait", text: run && ctrl ? "..." : "" });
  if (row.apiError) return h("td", { class: "cell", onclick: (e) => showReply(e, m, row) }, mark(false), row.errCode === "skipped" ? " not run" : " API error");
  return h("td", { class: "cell", onclick: (e) => showReply(e, m, row) },
    mark(row.ok), " ", row.task || "(invalid)",
    h("span", { class: "sub", text: [row.valid1 ? "valid first time" : row.valid ? "fixed by the retry" : "invalid after retry", BN.secs(row.totalMs), BN.money(row.cost)].join(" · ") }));
}

function showReply(e, m, row) {
  document.querySelectorAll(".per-case td.selected").forEach((td) => td.classList.remove("selected"));
  e.currentTarget.classList.add("selected");
  const pre = $("#reply");
  pre.hidden = false;
  if (row.apiError) { pre.textContent = `${m.info.name}, ${row.id}:\n${row.apiError}`; return; }
  const parts = [`${m.info.name}, case "${row.id}"`];
  row.replies.forEach((t, k) => {
    parts.push(`\n-- Reply ${k + 1}${k === 0 && row.broken1 ? " (broken on purpose by the demo setting)" : ""} --\n${t}`);
    if (k === 0 && !row.valid1) parts.push("Check failed:\n" + row.errors1.map((x) => "- " + x).join("\n"));
  });
  if (row.notes && row.notes.length) parts.push("\nNotes: " + row.notes.join(" "));
  parts.push(`\nTokens: ${row.usage.input} in, ${row.usage.output} out. First text ${BN.secs(row.firstTextMs)}, full reply ${BN.secs(row.totalMs)}.`);
  pre.textContent = parts.join("\n");
}

// ---------- running ----------
async function runAll() {
  const models = chosen();
  ctrl = new AbortController();
  $("#run").disabled = true;
  $("#stop").disabled = false;
  for (const b of ["#copyMd", "#saveMd", "#saveJson"]) $(b).disabled = true;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  run = {
    when: `${new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} (${tz})`,
    version: (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getManifest) ? chrome.runtime.getManifest().version : "dev",
    jsonMode: $("#jsonMode").checked,
    cases: CASES,
    rules,
    models: models.map((info) => ({ info, rows: [] }))
  };
  renderTables();
  const total = CASES.length * models.length;
  const progress = () => {
    const done = run.models.reduce((s, m) => s + m.rows.length, 0);
    $("#progress").textContent = `${done} of ${total} calls done...`;
  };
  progress();
  const cfgFor = (info) => ({ ...llm, model: info.id, jsonMode: run.jsonMode, signal: ctrl.signal });
  // Free-tier limits are per model, so the two models run side by side.
  const gapFor = (info) => (info.provider === "gemini" && $("#freeTier").checked ? 13000 : 0);
  const one = (m) => BN.runModel(CASES, cfgFor(m.info), (row) => { m.rows.push(row); progress(); renderTables(); }, { gapMs: gapFor(m.info) });
  try {
    await Promise.all(run.models.map(one));
    $("#progress").textContent = `Done: ${total} calls. Copy or download the table below.`;
  } catch (e) {
    $("#progress").textContent = e.name === "AbortError" ? "Stopped. The table shows the cases that finished." : `Stopped by an error: ${e.message}`;
  }
  ctrl = null;
  $("#stop").disabled = true;
  for (const b of ["#copyMd", "#saveMd", "#saveJson"]) $(b).disabled = false;
  showSetup();
}

function download(name, text, type) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a);
  a.click();
  a.remove();
}

function markdown() { return BN.toMarkdown(run); }

async function init() {
  $("#caseCount").textContent = String(CASES.length);
  let saved = null;
  try {
    const got = await chrome.storage.local.get(["llm", "benchCfg"]);
    if (got.llm) llm = { ...llm, ...got.llm, keys: { ...llm.keys, ...(got.llm.keys || {}) } };
    saved = got.benchCfg || null;
  } catch (e) { /* opened outside the extension: no keys */ }
  fillSelects(saved);
  $("#jsonMode").checked = saved && saved.jsonMode !== undefined ? saved.jsonMode : llm.jsonMode !== false;
  $("#freeTier").checked = !(saved && saved.freeTier === false);
  for (const s of ["#modelA", "#modelB", "#jsonMode", "#freeTier"]) $(s).addEventListener("change", () => { run = null; showSetup(); });
  $("#run").addEventListener("click", runAll);
  $("#stop").addEventListener("click", () => ctrl && ctrl.abort());
  $("#copyMd").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      $("#copyStatus").textContent = "Copied. Paste it into RESULTS.md in your repository.";
    } catch (e) {
      $("#copyStatus").textContent = "Couldn't copy. Use Download RESULTS.md instead.";
    }
  });
  $("#saveMd").addEventListener("click", () => download("RESULTS.md", markdown(), "text/markdown"));
  $("#saveJson").addEventListener("click", () => {
    const strip = run.models.map((m) => ({ model: m.info.id, name: m.info.name, price: m.info.price, summary: BN.summarize(m.rows), rows: m.rows }));
    download("results.json", JSON.stringify({ when: run.when, version: run.version, jsonMode: run.jsonMode, pricesChecked: L.PRICES_CHECKED, rules, models: strip }, null, 2), "application/json");
  });
  showSetup();
}

init();
