/*
 * benchlib.js - runs the baseline task set and writes the results table.
 * Used by bench.html (in Chrome, with your keys from Settings) and by the
 * tests. It calls exactly the code the side panel calls: brain.js for the
 * rules and llm.js suggest() for the models.
 */

const WhichAIBench = (() => {
  const B = typeof WhichAIBrain !== "undefined" ? WhichAIBrain : require("../brain.js");
  const L = typeof WhichAILLM !== "undefined" ? WhichAILLM : require("../llm.js");

  // Version 1's answer: the typed goal if it matches, otherwise the page's
  // first suggestion.
  function rulesPick(c) {
    const fromGoal = c.goal ? B.matchGoal(c.goal) : [];
    return fromGoal[0] || B.detectPage(c.ctx, {}).tasks[0];
  }

  function runRules(cases) {
    return cases.map((c) => {
      const t0 = Date.now();
      const task = rulesPick(c);
      return { id: c.id, task, ok: c.expect.includes(task), best: c.expect[0] === task, ms: Date.now() - t0 };
    });
  }

  const pause = (ms, signal) => new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    if (signal) signal.addEventListener("abort", () => { clearTimeout(t); reject(Object.assign(new Error("Stopped"), { name: "AbortError" })); }, { once: true });
  });

  // One case on one model. Never throws: an API error becomes a row. If the
  // provider is busy (5xx) or silent, the case waits busyWaitMs and gets one
  // more try, so a short spike of demand doesn't count as a failure.
  async function runCase(c, cfg, opts = {}) {
    try {
      return await runCaseOnce(c, cfg);
    } catch (e) {
      if (e.name === "AbortError") throw e;
      if (e.code === "timeout" || e.status >= 500) {
        await pause(opts.busyWaitMs === undefined ? 20000 : opts.busyWaitMs, cfg.signal);
        try {
          return { ...(await runCaseOnce(c, cfg)), afterBusy: true };
        } catch (e2) {
          if (e2.name === "AbortError") throw e2;
          return errorRow(c, cfg, e2);
        }
      }
      return errorRow(c, cfg, e);
    }
  }

  function errorRow(c, cfg, e) {
    const code = e.code || (e.status === 401 || e.status === 403 ? "auth" : String(e.status || ""));
    return { id: c.id, task: "", ok: false, apiError: L.friendlyError(e, L.modelInfo(cfg.model)), errCode: code };
  }

  async function runCaseOnce(c, cfg) {
    const r = await L.suggest(c.ctx, c.goal, cfg);
    const task = r.ok ? r.value.task : "";
    return {
      id: c.id, task, ok: r.ok && c.expect.includes(task), best: r.ok && c.expect[0] === task,
      valid1: r.attempts[0].ok, json1: r.attempts[0].json, valid: r.ok, retried: r.attempts.length > 1,
      errors1: r.attempts[0].errors, broken1: r.attempts[0].broken,
      firstTextMs: r.firstTextMs, totalMs: r.totalMs, waitedMs: r.waitedMs,
      usage: r.usage, cost: r.cost, value: r.value, notes: r.notes,
      replies: r.attempts.map((a) => a.text)
    };
  }

  // gapMs: wait between calls (free tiers allow only a few calls a minute).
  // The waiting isn't counted in any latency. After an error that will repeat
  // for every case (no key, a refused key, a used-up daily quota), the rest
  // of the cases are marked as not run instead of being called.
  async function runModel(cases, cfg, onRow, opts = {}) {
    const rows = [];
    let fatal = null;
    for (const [i, c] of cases.entries()) {
      let row;
      if (fatal) {
        row = { id: c.id, task: "", ok: false, apiError: `Not run: ${fatal}`, errCode: "skipped" };
      } else {
        if (i > 0 && opts.gapMs) await pause(opts.gapMs, cfg.signal);
        row = await runCase(c, cfg, opts);
        if (["nokey", "auth", "quota-day", "quota-zero"].includes(row.errCode)) fatal = row.apiError;
      }
      rows.push(row);
      if (onRow) onRow(row, c);
    }
    return rows;
  }

  function median(xs) {
    const s = xs.filter((x) => typeof x === "number").sort((a, b) => a - b);
    if (!s.length) return null;
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function summarize(rows) {
    const answered = rows.filter((r) => !r.apiError);
    const costs = answered.map((r) => r.cost).filter((x) => typeof x === "number");
    return {
      n: rows.length,
      answered: answered.length,
      apiErrors: rows.length - answered.length,
      success: rows.filter((r) => r.ok).length,
      best: rows.filter((r) => r.best).length,
      valid1: answered.filter((r) => r.valid1).length,
      json1: answered.filter((r) => r.json1).length,
      valid: answered.filter((r) => r.valid).length,
      retried: answered.filter((r) => r.retried).length,
      broken: answered.filter((r) => r.broken1).length,
      medFirst: median(answered.map((r) => r.firstTextMs)),
      medTotal: median(answered.map((r) => r.totalMs)),
      maxTotal: answered.length ? Math.max(...answered.map((r) => r.totalMs)) : null,
      tokensIn: answered.reduce((s, r) => s + r.usage.input, 0),
      tokensOut: answered.reduce((s, r) => s + r.usage.output, 0),
      cost: costs.length === answered.length && answered.length ? costs.reduce((a, b) => a + b, 0) : null
    };
  }

  const pct = (a, b) => (b ? `${a}/${b} (${Math.round((100 * a) / b)}%)` : "n/a");
  const secs = (ms) => (ms === null || ms === undefined ? "n/a" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
  function money(x) {
    if (x === null || x === undefined) return "n/a";
    if (x === 0) return "$0";
    return x < 0.01 ? `$${x.toFixed(5)}` : `$${x.toFixed(4)}`;
  }

  // run: { when, version, jsonMode, cases, rules, models: [{ info, rows }] }
  function toMarkdown(run) {
    const cases = run.cases;
    const rs = summarize(run.rules.map((r) => ({ ...r, usage: { input: 0, output: 0 }, cost: 0 })));
    const lines = [];
    lines.push("# Which AI: baseline test results", "");
    lines.push(`Run on ${run.when} with Which AI ${run.version}: ${cases.length} baseline cases (\`bench/cases.js\`), each run once per model, ${run.jsonMode ? "with each model's own JSON mode and the schema" : "with the schema in the prompt only (no JSON mode)"}. The models were called by the same code the side panel uses (\`llm.js\`).`, "");
    lines.push("| Model | Success | Valid JSON, first reply | Valid JSON after 1 retry | Latency, median (first text / full reply) | Cost, total (per case) |");
    lines.push("|---|---|---|---|---|---|");
    lines.push(`| Rules only (v2.4, no model) | ${pct(rs.success, rs.n)} | n/a | n/a | under 1 ms | $0 |`);
    for (const m of run.models) {
      const s = summarize(m.rows);
      const errs = s.apiErrors ? ` (${s.apiErrors} API error${s.apiErrors > 1 ? "s" : ""})` : "";
      const per = s.cost !== null && s.answered ? ` (${money(s.cost / s.answered)})` : "";
      lines.push(`| ${m.info.name} (\`${m.info.id}\`) | ${pct(s.success, s.n)}${errs} | ${pct(s.valid1, s.answered)} | ${pct(s.valid, s.answered)} | ${secs(s.medFirst)} / ${secs(s.medTotal)} | ${money(s.cost)}${per} |`);
    }
    lines.push("");
    lines.push("- **Success:** the final reply passed the check and picked one of the tasks the case accepts.");
    lines.push("- **Valid JSON:** the reply parsed as a single JSON object and passed every check in `llm.js` (the schema's types, the task ids, the length limits, no extra fields, other tasks different from the task). When a reply fails, Which AI asks once more and includes the error messages.");
    lines.push("- **Latency:** from sending the request to the first text, and to the complete reply including any retry. Time spent waiting out a rate limit is left out.");
    const priced = run.models.filter((m) => m.info.price);
    if (priced.length) {
      lines.push(`- **Cost:** tokens used (thinking included) times the list price per million tokens, checked ${L.PRICES_CHECKED}:`);
      for (const m of priced) lines.push(`  - ${m.info.name}: $${m.info.price[0].toFixed(2)} in, $${m.info.price[1].toFixed(2)} out. ${m.info.priceNote}`.trimEnd());
    }
    for (const m of run.models) {
      const s = summarize(m.rows);
      if (s.broken) lines.push(`- **Note:** the demo setting "break the first reply on purpose" was on for ${m.info.name}, so its first-reply figures are not real.`);
      lines.push(`- ${m.info.name}: ${s.tokensIn.toLocaleString("en-US")} tokens in, ${s.tokensOut.toLocaleString("en-US")} out; ${s.retried} case${s.retried === 1 ? "" : "s"} needed the retry; slowest full reply ${secs(s.maxTotal)}.`);
    }
    lines.push("");
    lines.push("## Per case", "");
    lines.push(`| # | Case | Expected | Rules | ${run.models.map((m) => m.info.name).join(" | ")} |`);
    lines.push(`|---|---|---|---|${run.models.map(() => "---").join("|")}|`);
    cases.forEach((c, i) => {
      const r = run.rules[i];
      const cells = run.models.map((m) => {
        const row = m.rows[i];
        if (!row) return "not run";
        if (row.apiError) return row.errCode === "skipped" ? "not run" : "API error";
        const mark = row.ok ? "✅" : "❌";
        const extra = [row.retried ? "retried" : "", secs(row.totalMs)].filter(Boolean).join(", ");
        return `${mark} ${row.task || "(invalid)"} (${extra})`;
      });
      lines.push(`| ${i + 1} | ${c.name} | ${c.expect.join(" or ")} | ${r.ok ? "✅" : "❌"} ${r.task} | ${cells.join(" | ")} |`);
    });
    return lines.join("\n") + "\n";
  }

  return { rulesPick, runRules, runCase, runModel, summarize, toMarkdown, median, pct, secs, money };
})();

if (typeof self !== "undefined") self.WhichAIBench = WhichAIBench;
if (typeof module !== "undefined") module.exports = WhichAIBench;
