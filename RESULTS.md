# Which AI: baseline test results

Run on 16 Dec 2026, 00:34 (Asia/Calcutta) with Which AI 3.1.1: 17 baseline cases (`bench/cases.js`), each run once per model, with each model's own JSON mode and the schema. The models were called by the same code the side panel uses (`llm.js`).

| Model | Success | Valid JSON, first reply | Valid JSON after 1 retry | Latency, median (first text / full reply) | Cost, total (per case) |
|---|---|---|---|---|---|
| Rules only (v2.4, no model) | 11/17 (65%) | n/a | n/a | under 1 ms | $0 |
| Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) | 13/17 (76%) (2 API errors) | 15/15 (100%) | 15/15 (100%) | 2.1 s / 2.6 s | $0.00888 ($0.00059) |
| Claude Haiku 5.5 (`claude-haiku-5-5`) | 17/17 (100%) | 17/17 (100%) | 17/17 (100%) | 2.1 s / 2.3 s | $0.00548 ($0.00032) |

- **Success:** the final reply passed the check and picked one of the tasks the case accepts.
- **Valid JSON:** the reply parsed as a single JSON object and passed every check in `llm.js` (the schema's types, the task ids, the length limits, no extra fields, other tasks different from the task). When a reply fails, Which AI asks once more and includes the error messages.
- **Latency:** from sending the request to the first text, and to the complete reply including any retry. Time spent waiting out a rate limit is left out.
- **Cost:** tokens used (thinking included) times the list price per million tokens, checked 2026-12-15:
  - Gemini 3.5 Flash-Lite: $0.30 in, $2.50 out. The free tier costs nothing.
  - Claude Haiku 5.5: $0.10 in, $0.50 out. For prompts up to 100,000 tokens.
- Gemini 3.5 Flash-Lite: 12,217 tokens in, 2,085 out; 0 cases needed the retry; slowest full reply 16.5 s.
- Claude Haiku 5.5: 31,873 tokens in, 4,591 out; 0 cases needed the retry; slowest full reply 3.5 s.

## What this shows

- **Every reply that came back was valid JSON on the first try** (Gemini 15/15, Claude 17/17), so no case needed the retry in this run. `tests/llm.test.js` tests the retry, and you can watch it live by ticking *For demos: break the first reply on purpose* in Settings.
- **Valid JSON is not the same as the right answer.** Gemini 3.5 Flash-Lite sent well-formed JSON but picked the wrong task twice: case 5 (summarise instead of slides, for "something to show my manager") and case 6 (summarise instead of translate, for selected Hindi text). Both times the right task was in its `other_tasks` list, so it saw the right answer but ranked it lower. In case 5 it wrote an executive summary of the doc. That's a fair reading of "show my manager", but the test set, written before the run, accepts only slides. In case 6 it summarised the Hindi article in English instead of translating it. Claude Haiku 5.5 picked an accepted task in all 17 cases.
- **2 Gemini calls failed at the API** (cases 8 and 10). Google's servers answered "this model is currently experiencing high demand" (a server-side 5xx error). For each case, Which AI tried 4 times, waited 20 s, then tried 4 more times, and the servers were still busy. That was on Google's side, on a free-tier key. Both cases count as failures. No reply came back, so they aren't in the JSON columns.
- **Both models beat the rules (11/17).** The rules miss 6 cases where the right task depends on what the goal or the selected text says: a fact-check (4), slides (5), two video goals (9, 10), a question about a PDF (12) and a polite rewrite (16). Claude got all 6 right. Gemini got 4: case 5 was a wrong pick and case 10 an API error.
- **Speed:** both models start answering after about 2 s (median). Claude was steadier: its slowest full reply took 3.5 s, while Gemini's took 16.5 s, and 5 of Gemini's replies took over 5 s.
- **Cost:** Claude cost about half as much per case ($0.00032 vs $0.00059). It counted more input tokens per case (about 1,900 vs 800), but its price per token is much lower. On the free tier, the Gemini run cost nothing.
- **Bottom line:** in this run, Claude Haiku 5.5 was the more accurate, steadier and cheaper model for this job. Gemini 3.5 Flash-Lite's free tier is a good way to try the extension without paying.

## Per case

| # | Case | Expected | Rules | Gemini 3.5 Flash-Lite | Claude Haiku 5.5 |
|---|---|---|---|---|---|
| 1 | Gmail conversation, someone waiting for an answer | reply or summarise | ✅ reply | ✅ reply (2.1 s) | ✅ reply (3.3 s) |
| 2 | A research paper on arXiv | paper or summarise | ✅ paper | ✅ paper (2.6 s) | ✅ paper (2.4 s) |
| 3 | A 20-minute lecture on YouTube | summarise or notes | ✅ summarise | ✅ summarise (6.0 s) | ✅ summarise (2.3 s) |
| 4 | A viral claim selected on the LinkedIn feed | factcheck | ❌ reply | ✅ factcheck (16.5 s) | ✅ factcheck (2.3 s) |
| 5 | Notes doc, goal: something to show my manager | slides | ❌ rewrite | ❌ summarise (1.0 s); slides only in its other tasks | ✅ slides (2.8 s) |
| 6 | Hindi text selected on a news site | translate | ✅ translate | ❌ summarise (9.4 s); translate only in its other tasks | ✅ translate (3.5 s) |
| 7 | Buggy code selected on GitHub | code or explain | ✅ code | ✅ code (4.8 s) | ✅ code (1.9 s) |
| 8 | Old photo open in Google Photos, goal: make it look new | photo | ✅ photo | ❌ API error: Google's servers busy ("high demand") | ✅ photo (2.3 s) |
| 9 | Diagram right-clicked, goal: a short animation | video or explainer | ❌ see | ✅ video (1.5 s) | ✅ explainer (2.3 s) |
| 10 | Architecture diagram on Google Images, goal: teach it in a video | explainer | ❌ explain | ❌ API error: Google's servers busy ("high demand") | ✅ explainer (2.8 s) |
| 11 | Product page, goal: is it better value than another | plan or research | ✅ plan | ✅ plan (1.5 s) | ✅ plan (2.7 s) |
| 12 | Rental agreement PDF, goal: a question about it | document | ❌ explain | ✅ document (3.5 s) | ✅ document (2.1 s) |
| 13 | Budget spreadsheet, goal: where we overspent | data | ✅ data | ✅ data (9.1 s) | ✅ data (2.1 s) |
| 14 | Hotel site, goal: plan a trip with kids | plan | ✅ plan | ✅ plan (1.4 s) | ✅ plan (2.8 s) |
| 15 | New tab, goal: a poster | imagine | ✅ imagine | ✅ imagine (11.8 s) | ✅ imagine (2.2 s) |
| 16 | Gmail, a blunt draft selected, goal: polite but firm | rewrite | ❌ reply | ✅ rewrite (1.4 s) | ✅ rewrite (2.2 s) |
| 17 | A news article on The Hindu | summarise or explain or notes | ✅ summarise | ✅ summarise (1.4 s) | ✅ summarise (2.1 s) |
