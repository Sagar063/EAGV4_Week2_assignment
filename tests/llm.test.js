// Tests for llm.js and the test set. Run: node --test tests/
// No network: a fake fetch streams replies the way Gemini and Claude do.

const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../llm.js");
const B = require("../brain.js");
const CASES = require("../bench/cases.js");
const Bench = require("../bench/benchlib.js");

const good = { page: "A research paper on arXiv", task: "paper", why: "It's a research paper, so understanding it is the main job.", prompt: "Help me understand this research paper from first principles: the problem, the key idea and the results, with one everyday analogy.", other_tasks: ["summarise"], confidence: "high" };

// ---- a fake fetch that streams SSE ----
function sse(blocks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(ctrl) {
      // split across chunk boundaries on purpose
      const all = blocks.join("");
      for (let i = 0; i < all.length; i += 7) ctrl.enqueue(enc.encode(all.slice(i, i + 7)));
      ctrl.close();
    }
  });
}
function geminiStream(text, usage = { promptTokenCount: 900, candidatesTokenCount: 120, thoughtsTokenCount: 40 }) {
  const parts = text.match(/[\s\S]{1,25}/g) || [""];
  const blocks = parts.map((p, i) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: p }], role: "model" }, ...(i === parts.length - 1 ? { finishReason: "STOP" } : {}) }], ...(i === parts.length - 1 ? { usageMetadata: usage } : {}) })}\r\n\r\n`);
  return sse(blocks);
}
function claudeStream(text, inTok = 800, outTok = 150) {
  const parts = text.match(/[\s\S]{1,25}/g) || [""];
  const blocks = [
    `event: message_start\ndata: ${JSON.stringify({ type: "message_start", message: { usage: { input_tokens: inTok, output_tokens: 1 } } })}\n\n`,
    `event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n`,
    `event: ping\ndata: {"type": "ping"}\n\n`,
    ...parts.map((p) => `event: content_block_delta\ndata: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } })}\n\n`),
    `event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n`,
    `event: message_delta\ndata: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: outTok } })}\n\n`,
    `event: message_stop\ndata: {"type":"message_stop"}\n\n`
  ];
  return sse(blocks);
}
function fakeFetch(replies, log = []) {
  let i = 0;
  return async (url, init) => {
    const body = JSON.parse(init.body);
    log.push({ url, headers: init.headers, body });
    const r = replies[Math.min(i++, replies.length - 1)];
    if (r.status) return new Response(JSON.stringify({ error: { message: r.message } }), { status: r.status, headers: r.headers || {} });
    const stream = url.includes("anthropic") ? claudeStream(r.text) : geminiStream(r.text);
    return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } });
  };
}
const ctx = CASES.find((c) => c.id === "arxiv-paper").ctx;

test("schema: a good reply passes", () => {
  const c = L.check(JSON.stringify(good));
  assert.equal(c.ok, true, c.errors.join("\n"));
});

test("schema: wrong task id, extra field, too many other tasks, missing field", () => {
  const bad = { ...good, task: "presentation", extra: 1, other_tasks: ["notes", "summarise", "explain"] };
  delete bad.confidence;
  const c = L.check(JSON.stringify(bad));
  assert.equal(c.ok, false);
  assert.equal(c.json, true);
  const all = c.errors.join("\n");
  assert.match(all, /\$\.task must be one of: write, rewrite/);
  assert.match(all, /got "presentation"/);
  assert.match(all, /\$\.extra is not allowed/);
  assert.match(all, /\$\.other_tasks has 3 items; at most 2/);
  assert.match(all, /\$\.confidence is missing/);
});

test("schema: other_tasks may not repeat the task; code fences and broken JSON are caught", () => {
  assert.match(L.check(JSON.stringify({ ...good, other_tasks: ["paper"] })).errors[0], /must not repeat/);
  const fenced = L.check("```json\n" + JSON.stringify(good) + "\n```");
  assert.equal(fenced.json, false);
  assert.match(fenced.errors[0], /code fence/);
  const cut = L.check(JSON.stringify(good).slice(0, 60));
  assert.equal(cut.json, false);
  assert.match(cut.errors[0], /not valid JSON/);
});

test("the API copy of the schema has no length limits, the checker keeps them", () => {
  const api = JSON.stringify(L.apiSchema());
  assert.doesNotMatch(api, /maxLength|minLength|maxItems|uniqueItems/);
  assert.match(api, /"additionalProperties":false/);
  assert.match(L.check(JSON.stringify({ ...good, prompt: "x".repeat(1600) })).errors[0], /too long/);
});

test("peek reads fields from unfinished JSON while it streams", () => {
  const full = JSON.stringify({ ...good, prompt: 'Say "hi"\nthen é stop' });
  const half = full.slice(0, full.indexOf("then") + 3);
  const p = L.peek(half);
  assert.equal(p.task, "paper");
  assert.equal(p.page, good.page);
  assert.equal(p.prompt, 'Say "hi"\nthe');
  assert.equal(L.peek('{"page":"x","task":"pap').task, ""); // not finished yet
  assert.equal(L.peek('{"task":"nonsense",').task, ""); // not a real task
  assert.equal(L.peekString('{"why":"a \\u00e', "why").value, "a "); // half an escape waits
});

test("Gemini: streams, passes, counts tokens and cost; sends the schema and thinking level", async () => {
  const log = [];
  const deltas = [];
  const r = await L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, fetch: fakeFetch([{ text: JSON.stringify(good) }], log) },
    (ev) => { if (ev.type === "delta") deltas.push(ev.text); });
  assert.equal(r.ok, true);
  assert.equal(r.value.task, "paper");
  assert.ok(deltas.length > 5, "text arrives in pieces");
  assert.deepEqual(r.usage, { input: 900, output: 160 });
  assert.ok(Math.abs(r.cost - (900 * 0.75 + 160 * 3.75) / 1e6) < 1e-12);
  const req = log[0];
  assert.match(req.url, /models\/gemini-3\.8-flash:streamGenerateContent\?alt=sse$/);
  assert.equal(req.headers["x-goog-api-key"], "k");
  assert.equal(req.body.generationConfig.responseMimeType, "application/json");
  assert.ok(req.body.generationConfig.responseJsonSchema.properties.task.enum.includes("paper"));
  assert.equal(req.body.generationConfig.thinkingConfig.thinkingLevel, "low");
  assert.match(req.body.contents[0].parts[0].text, /Attention Is All You Need/);
});

test("Claude: a bad first reply is retried once, with the error message in the request", async () => {
  const log = [];
  const r = await L.suggest(ctx, "", { model: "claude-haiku-5-5", keys: { claude: "k" }, fetch: fakeFetch([{ text: "```json\n" + JSON.stringify(good) + "\n```" }, { text: JSON.stringify(good) }], log) });
  assert.equal(r.ok, true);
  assert.equal(r.attempts.length, 2);
  assert.equal(r.attempts[0].ok, false);
  assert.equal(log.length, 2);
  const second = log[1].body.messages;
  assert.equal(second.length, 3);
  assert.equal(second[1].role, "assistant");
  assert.match(second[2].content, /didn't pass the check/);
  assert.match(second[2].content, /code fence/);
  assert.equal(log[0].headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(log[0].headers["anthropic-version"], "2026-10-21");
  assert.equal(log[0].body.output_config.effort, "low");
  assert.equal(log[0].body.output_config.format.type, "json_schema");
  assert.deepEqual(r.usage, { input: 1600, output: 300 });
});

test("two bad replies: gives up after one retry", async () => {
  const r = await L.suggest(ctx, "", { model: "claude-haiku-5-5", keys: { claude: "k" }, fetch: fakeFetch([{ text: '{"task":"nope"}' }]) });
  assert.equal(r.ok, false);
  assert.equal(r.attempts.length, 2);
  assert.equal(r.value, null);
});

test("demo setting: the first reply is broken on purpose and the retry fixes it", async () => {
  const r = await L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, breakFirst: true, fetch: fakeFetch([{ text: JSON.stringify(good) }]) });
  assert.equal(r.attempts[0].broken, true);
  assert.match(r.attempts[0].errors[0], /got "presentation"/);
  assert.equal(r.ok, true);
});

test("prompt-only mode puts the schema in the system prompt and asks for no JSON mode", async () => {
  const log = [];
  await L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, jsonMode: false, fetch: fakeFetch([{ text: JSON.stringify(good) }], log) });
  assert.equal(log[0].body.generationConfig.responseMimeType, undefined);
  assert.match(log[0].body.systemInstruction.parts[0].text, /"additionalProperties":false/);
});

test("a refused optional setting is dropped and the call repeated; rate limits wait and retry", async () => {
  const log = [];
  const waits = [];
  const r = await L.suggest(ctx, "", { model: "gemini-3.5-flash-lite", keys: { gemini: "k" }, fetch: fakeFetch([
    { status: 400, message: "Invalid JSON payload: Unknown name \"responseJsonSchema\"" },
    { status: 429, message: "Resource exhausted", headers: { "retry-after": "1" } },
    { text: JSON.stringify(good) }
  ], log) }, (ev) => { if (ev.type === "wait") waits.push(ev.seconds); });
  assert.equal(r.ok, true);
  assert.equal(log[0].body.generationConfig.responseJsonSchema !== undefined, true);
  assert.equal(log[1].body.generationConfig.responseJsonSchema, undefined);
  assert.deepEqual(waits, [1]);
  assert.match(r.notes[0], /schema setting/);
  assert.ok(r.waitedMs >= 1000);
});

test("a server that never answers is given up on, with a plain message", async () => {
  const silent = (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  });
  const t0 = Date.now();
  await assert.rejects(() => L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, idleMs: 300, fetch: silent }),
    (e) => e.code === "timeout" && /didn't answer for 0 seconds/.test(e.message) && /free tier/.test(L.friendlyError(e, L.modelInfo("gemini-3.8-flash"))));
  assert.ok(Date.now() - t0 < 3000);
});

test("a stream that stops halfway is given up on too; Stop still means stop", async () => {
  const stalls = async (url, init) => {
    const enc = new TextEncoder();
    const body = new ReadableStream({
      start(c) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"page":"x"' }] } }] })}\r\n\r\n`));
        init.signal.addEventListener("abort", () => c.error(Object.assign(new Error("aborted"), { name: "AbortError" })));
      }
    });
    return new Response(body, { status: 200 });
  };
  await assert.rejects(() => L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, idleMs: 300, fetch: stalls }), (e) => e.code === "timeout");
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 100);
  await assert.rejects(() => L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, idleMs: 5000, signal: stop.signal, fetch: stalls }), (e) => e.name === "AbortError");
});

test("Gemini daily or zero quota: no waiting, a clear message", async () => {
  const quota = (quotaId, message) => async () => new Response(JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message,
    details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId }] }, { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "38s" }] } }), { status: 429 });
  const waits = [];
  const t0 = Date.now();
  await assert.rejects(() => L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, fetch: quota("GenerateRequestsPerDayPerProjectPerModel-FreeTier", "You exceeded your current quota. limit: 20, model: gemini-3.8-flash") }, (ev) => ev.type === "wait" && waits.push(ev)),
    (e) => e.code === "quota-day" && /today's free requests for Gemini 3\.8 Flash/.test(L.friendlyError(e, L.modelInfo("gemini-3.8-flash"))));
  assert.equal(waits.length, 0);
  assert.ok(Date.now() - t0 < 1000);
  await assert.rejects(() => L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: { gemini: "k" }, fetch: quota("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "Quota exceeded, limit: 0, model: gemini-3.8-flash") }),
    (e) => e.code === "quota-zero");
});

test("API errors become plain messages", async () => {
  await assert.rejects(() => L.suggest(ctx, "", { model: "claude-haiku-5-5", keys: { claude: "bad" }, fetch: fakeFetch([{ status: 401, message: "invalid x-api-key" }]) }),
    (e) => /refused the API key/.test(L.friendlyError(e, L.modelInfo("claude-haiku-5-5"))));
  await assert.rejects(() => L.suggest(ctx, "", { model: "gemini-3.8-flash", keys: {} }), /No Gemini API key/);
});

test("the page description carries the goal, the selection and the thread, marked as page text", () => {
  const gm = CASES.find((c) => c.id === "gmail-thread");
  const d = L.describePage(gm.ctx, "", {});
  assert.match(d, /email conversation/i);
  assert.match(d, /<<<[\s\S]*Neha Joshi[\s\S]*>>>/);
  assert.match(d, /\(I am Ravi Kumar\)/);
  const nt = CASES.find((c) => c.id === "newtab-poster");
  assert.match(L.describePage(nt.ctx, nt.goal, {}), /What the person typed: "a poster/);
  assert.match(L.describePage(nt.ctx, nt.goal, {}), /Page address: \(none/);
});

test("material: what goes under the model's prompt", () => {
  const gm = CASES.find((c) => c.id === "gmail-thread").ctx;
  assert.match(B.material("reply", gm), /^The email conversation \(I am Ravi Kumar\), oldest first:[\s\S]*final score/);
  assert.match(B.material("paper", ctx), /arxiv\.org\/abs\/1706\.03762/);
  const li = CASES.find((c) => c.id === "linkedin-claim").ctx;
  assert.match(B.material("factcheck", li), /BREAKING/);
  assert.doesNotMatch(B.material("factcheck", li), /linkedin\.com\/feed/); // never a feed's address
  const photo = CASES.find((c) => c.id === "old-photo").ctx;
  assert.equal(B.material("photo", photo), ""); // the picture goes with Open
  assert.equal(B.material("imagine", CASES.find((c) => c.id === "newtab-poster").ctx), "");
  const full = L.fullPrompt(good, ctx, {});
  assert.ok(full.startsWith(good.prompt + "\n\nPaper:"));
});

test("test set: every case is well formed, rules baseline runs", () => {
  assert.equal(CASES.length, 17);
  for (const c of CASES) {
    assert.ok(c.expect.length && c.expect.every((t) => L.TASK_IDS.includes(t)), c.id);
    assert.equal(new Set(CASES.map((x) => x.id)).size, CASES.length);
  }
  const rows = Bench.runRules(CASES);
  const s = Bench.summarize(rows.map((r) => ({ ...r, usage: { input: 0, output: 0 }, cost: 0 })));
  assert.ok(s.success > 0 && s.success < CASES.length, `rules got ${s.success}/${CASES.length}`);
});

test("results table: Markdown with the summary and per-case rows", async () => {
  const cases = CASES.slice(0, 3);
  const cfg = { model: "gemini-3.8-flash", keys: { gemini: "k" }, fetch: fakeFetch([{ text: JSON.stringify(good) }]) };
  const rows = await Bench.runModel(cases, cfg);
  const md = Bench.toMarkdown({ when: "2026-12-15 22:00", version: "3.0.0", jsonMode: true, cases, rules: Bench.runRules(cases), models: [{ info: L.modelInfo(cfg.model), rows }] });
  assert.match(md, /\| Model \| Success \| Valid JSON, first reply/);
  assert.match(md, /\| Gemini 3\.8 Flash \(`gemini-3\.8-flash`\) \| 1\/3 \(33%\) \| 3\/3 \(100%\)/);
  assert.match(md, /## Per case/);
});

test("test set: free-tier spacing, and a used-up daily quota stops the rest", async () => {
  const cases = CASES.slice(0, 4);
  let calls = 0;
  const dayQuota = async () => { calls++; return new Response(JSON.stringify({ error: { code: 429, message: "quota", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } }), { status: 429 }); };
  const rows = await Bench.runModel(cases, { model: "gemini-3.8-flash", keys: { gemini: "k" }, fetch: dayQuota }, null, { gapMs: 10 });
  assert.equal(calls, 1);
  assert.equal(rows.length, 4);
  assert.equal(rows[1].errCode, "skipped");
  const t0 = Date.now();
  await Bench.runModel(cases.slice(0, 3), { model: "gemini-3.8-flash", keys: { gemini: "k" }, fetch: fakeFetch([{ text: JSON.stringify(good) }]) }, null, { gapMs: 150 });
  assert.ok(Date.now() - t0 >= 300, "waits between calls");
});

test("busy provider: a clear message, and the test set waits and tries the case once more", async () => {
  let calls = 0;
  const busyThenOk = async (url, init) => {
    calls++;
    if (calls <= 4) return new Response(JSON.stringify({ error: { code: 503, message: "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.", status: "UNAVAILABLE" } }), { status: 503, headers: { "retry-after": "0" } });
    return new Response(geminiStream(JSON.stringify(good)), { status: 200 });
  };
  const row = await Bench.runCase(CASES.find((c) => c.id === "arxiv-paper"), { model: "gemini-3.5-flash-lite", keys: { gemini: "k" }, fetch: busyThenOk }, { busyWaitMs: 10 });
  assert.equal(row.ok, true);
  assert.equal(row.afterBusy, true);
  assert.equal(calls, 5); // 1 + 3 quick retries inside llm.js, then the test set's second try
  const err = Object.assign(new Error("This model is currently experiencing high demand."), { status: 503 });
  assert.match(L.friendlyError(err, L.modelInfo("gemini-3.8-flash")), /Google's servers are too busy right now \(high demand\)/);
});
