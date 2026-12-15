# Which AI

A Chrome extension that tells you which AI app to use for what you're doing on any page, and gives you a ready-made prompt for it.

**Demo video:** [ADD-YOUR-YOUTUBE-LINK](https://youtu.be/HBnbJAnSZZ4) · **Test set:** [bench/cases.js](bench/cases.js) · **Model code:** [llm.js](llm.js)

**Results (17 cases, 16 Dec 2026):** Claude Haiku 5.5 17/17 · Gemini 3.5 Flash-Lite 13/17 (2 API errors) · rules alone 11/17. Every reply that came back was valid JSON. Full table: [RESULTS.md](RESULTS.md)

- **Version 2.4 (assignment 1):** rules plus a dated snapshot of public rankings from Arena (arena.ai). No AI model inside.
- **Version 3.1:** a new task, **Make an explainer video**, with Gemini Notebook, Claude and Gemini.
- **Version 3.0 (assignment 2):** adds an AI model, Gemini Flash or Claude Haiku with your own key. It reads the page, picks the task and writes the prompt. Its reply streams into the panel, comes back as JSON that follows a schema, and is checked every time. A reply that fails the check gets one retry that includes the error messages. Which apps are best still comes from the rankings, not from the model's opinion.

## Install

1. Unzip the file. You get a folder called `which-ai`.
2. In Chrome, go to `chrome://extensions` and turn on **Developer mode** (top right).
3. If an older Which AI is there, click **Remove** on it first.
4. Click **Load unpacked** and choose the `which-ai` folder (the one with `manifest.json` in it).
5. Click the puzzle-piece icon in the toolbar and pin **Which AI**.

Chrome will say the extension can "read and change your data on generativelanguage.googleapis.com and api.anthropic.com". Those are the two model services; Which AI talks to them only when you click Ask AI.

## Set up the AI model (once)

1. **Get a Gemini key (free):** go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey), sign in with your Google account and click **Create API key**. Copy it.
2. **Optional, for the second model: get a Claude key** at [platform.claude.com](https://platform.claude.com/settings/keys) (needs a few dollars of API credit). Without it, use two Gemini models for the comparison (see below).
3. Click the Which AI icon, then the **gear** (Settings). Under **AI model**:
   - **Model:** Gemini 3.8 Flash (or Claude Haiku 5.5).
   - Paste your key(s).
   - Leave **Use the model's own JSON mode** ticked.
4. Click **Test the model**. It should say "It works: ... answered in ... ms".
5. Click **Save settings**.

**On Gemini's free tier, pick Gemini 3.5 Flash-Lite.** Gemini 3.8 Flash's free tier allows only about 5 calls a minute and 20 a day, and is sometimes too busy to answer. If a call says nothing for 45 seconds, Which AI gives up, says so, and offers **Try Gemini 3.5 Flash-Lite instead** in one click. If the daily free calls run out, it says so straight away. They come back at midnight Pacific time (about 1:30 pm in India).

## How to use it

- **Click the toolbar icon** (or press **Alt+Shift+W**). The panel says what you're doing and suggests four tasks, as before.
- **Ask AI → Let AI decide.** The model reads the page's address and title, the text you selected and, in Gmail, the open conversation. While it answers you see:
  - **Page / Task / Why** filling in as the reply arrives. As soon as the task arrives, the best apps for it appear below.
  - **The prompt** being written into the prompt box. When it's done, Which AI adds the material under it word for word (your selection, the conversation, the paper's links), so the model never has to copy it.
  - **The check:** "Reply 1: valid JSON that matches the schema", or what was wrong and "Asked again, with these errors".
  - **The model's reply as it arrives (JSON):** open it to see the raw JSON stream in.
  - **Time, tokens and cost** of the call.
  - **Also fits:** other tasks the model suggests.
- **Type what you want** in the box ("something to show my manager on Monday") and click **Ask AI**. With a key, the model reads your goal; without one, the old keyword rules do.
- **Make an explainer video (new in 3.1).** On a diagram, a chart, a paper or any topic. Open a picture on Google Images (or right-click any picture) and the panel now suggests it, or type "make a video explaining this". No public ranking tests explainer videos, so the panel lists apps by what each can do, not by rank:
  - **Gemini Notebook** (the new name for NotebookLM): Video Overview makes a narrated explainer from your sources. Add the picture or the paper, then Studio > Video Overview > Explainer.
  - **Claude:** draws an animated explainer with code (the diagram, labels and arrows that move). On Team and Enterprise plans, Claude Motion exports it as an MP4.
  - **Gemini:** Create video makes a short AI clip from your picture, good for one animated moment.
  **Open** puts the picture and a ready prompt (explain the diagram part by part, in the order things flow) into Claude or Gemini; for Gemini Notebook the picture is copied for you to add as a source.
- Everything from version 2.4 still works: Open fills in chat apps, pictures, Gmail conversations, your own apps and work-site warnings.

**On work sites** Which AI asks before sending anything: "This looks like a work site. Sends ... Check your company's AI rules first", with Send anyway and Cancel.

## What the model must return (the schema)

Every reply must be one JSON object, nothing else, with exactly these fields:

| Field | Rule |
|---|---|
| `page` | what the page is, 3 to 80 characters |
| `task` | one of the 20 task ids (`write`, `rewrite`, `reply`, `translate`, `summarise`, `notes`, `explain`, `factcheck`, `research`, `document`, `paper`, `see`, `imagine`, `photo`, `explainer`, `video`, `slides`, `plan`, `code`, `data`) |
| `why` | one sentence, 10 to 220 characters |
| `prompt` | the instruction for the AI app, 40 to 1500 characters |
| `other_tasks` | up to 2 task ids, no repeats, never the same as `task` |
| `confidence` | `high`, `medium` or `low` |

No other fields are allowed. The schema is `SCHEMA` in `llm.js`.

**How it's enforced:**
1. The model is asked for JSON in its own JSON mode (Gemini `responseJsonSchema`, Claude `output_config.format`). These modes accept only part of JSON Schema, so they get a copy without the length limits.
2. Every reply is checked in full by `llm.js` (`check` and `validate`): it must parse as JSON with no code fence, and pass every rule above.
3. If the check fails, Which AI sends the reply back with the list of errors ("$.task must be one of: ... (got "presentation")") and asks once more. If the second reply also fails, the panel falls back to the ready-made suggestions.

**To see the retry in action:** in Settings, tick **For demos: break the first reply on purpose**. The first reply's task is changed to `presentation`, which isn't a task id. The check catches it, the model gets the error and the second reply passes. **Untick it before you run the test set**, or every first reply counts as invalid (the test-set page warns you).

## Run the test set (the results table)

The baseline task set is `bench/cases.js`: 17 pages and goals, each with the task(s) that count as right. Examples are a Gmail conversation, an arXiv paper, a viral claim on LinkedIn, Hindi text, buggy code, a rental agreement PDF with a question, "something to show my manager on Monday" and "teach this diagram to my team in a short video".

1. In Settings, click **Run the test set and make the results table** (or open `chrome-extension://<id>/bench/bench.html`).
2. Pick **Model A** and **Model B**. With a Claude key: Gemini 3.5 Flash-Lite (or 3.8 Flash) and Claude Haiku 5.5. With only a free Gemini key: Gemini 3.5 Flash-Lite and Gemini 3.6 Flash (or 3.8 Flash, if you haven't used many of its 20 free calls today).
3. Leave **My Gemini key is on the free tier** ticked: it waits 13 s between Gemini calls, to stay under about 5 a minute. The waiting isn't counted in the latency.
4. Click **Run the test set**. It makes 34 calls (about 4 minutes on the free tier; the two models run side by side) and fills in both tables as it goes. The rules (version 2.4) run too, as the baseline. If a model's daily free calls run out, its remaining cases are marked "not run".
5. Click **Download RESULTS.md**. Optionally download `results.json`, which has every reply.

The summary table has, for each model:

| Column | Meaning |
|---|---|
| Success | the final reply passed the check and picked a task the case accepts |
| Valid JSON, first reply | the first reply passed every check, before any retry |
| Valid JSON after 1 retry | passed after the retry with the error messages |
| Latency | median time to the first text, and to the full reply including any retry (waiting out a rate limit is left out) |
| Cost | tokens used × the list price (in `llm.js`, checked 15 Dec 2026). On Gemini's free tier you pay nothing |

If a model says to slow down (a per-minute limit), Which AI waits the time it asks for and tries again, up to 3 times. A used-up daily quota or a model that never answers stops with a plain message instead of waiting.

## Put the results in your repository

1. Replace `RESULTS.md` in the `which-ai` folder with the one you downloaded.
2. On GitHub: open your repository, click **Add file > Upload files**, drag in the whole `which-ai` folder's contents (or just `RESULTS.md`), and click **Commit changes**.
   With git: `git add . && git commit -m "Assignment 2: LLM, streaming, schema check, results" && git push`.

## Settings

- **AI model:** model, Gemini and Claude keys, JSON mode, the demo setting, Test the model and the test set link.
- **Put the picture and prompt into the AI app for me:** on by default.
- **Translate into:** the language for the Translate task.
- **Your AI apps:** add any tool as `name, link`, one per line, with a backup file. The backup never contains your keys.
- **Work sites** and **AI tools your company allows.**

## Privacy

- Which AI reads only the page's address and title, the text you select, the picture you have open and, in Gmail, the open conversation. It reads them only after you click its icon or right-click menu.
- **Ask AI** sends the address, title, your selection, what you typed and the Gmail conversation (if one is open) to the model you chose: Google for Gemini, Anthropic for Claude. It sends them only when you click Let AI decide or Ask AI, and asks first on work sites. Pictures are never sent to the model.
- On Gemini's **free tier**, Google may use what you send to improve its products. Use Ask AI on pages you're happy to share, and not on company or private material.
- Your keys are stored in Chrome on this computer (`chrome.storage.local`) and sent only to Google or Anthropic. Blur them in videos.
- **Open** still only copies, opens the app and fills in its message box. Which AI never presses Send.

## What's in the folder

| File | What it does |
|---|---|
| `manifest.json` | Tells Chrome what the extension is and what it may do |
| `background.js` | Opens the side panel and adds the right-click item |
| `sidepanel.html`, `.css`, `.js` | The panel you see, including the Ask AI card and Settings |
| `brain.js` | The rules: page type, goal matching, ready-made prompts, best apps, and `material()`, which goes under the model's prompt |
| `llm.js` | **The model (new):** Gemini and Claude calls, streaming (server-sent events), the schema, the check, the retry, tokens and cost |
| `email.js` | Reads the open Gmail conversation (never changes it) |
| `fill.js` | Fills in a chat app after you click Open (never presses Send) |
| `data.js` | Tasks, app links, the app dropdown and the Arena ranking snapshot |
| `bench/cases.js` | The baseline task set: 17 cases with the tasks that count as right |
| `bench/bench.html`, `.js`, `.css`, `benchlib.js` | The test-set page and the results table |
| `tests/llm.test.js` | Checks for the schema, the check, streaming, the retry and the table: `node --test tests/llm.test.js` (no network needed) |
| `RESULTS.md` | The results table from the test set (Gemini 3.5 Flash-Lite vs Claude Haiku 5.5), with notes on what it shows |

## Limits

- The model sees only what Which AI reads (address, title, selection, Gmail conversation), not the whole page. On a long article with nothing selected it guesses from the title.
- Model names and prices change. Pick another model in Settings (or type its id under **Another model**) and update the prices in `llm.js` (`MODELS`, `PRICES_CHECKED`).
- Gemini 3.8 Flash's price is Google's introductory price until 31 Dec 2026; it doubles from 1 Jan 2027.
- The test set has 17 cases, run once each, so one case is about 6 points. Run it twice to see how much the numbers move.
- Everything in the 2.4 limits still applies: Gmail only for whole conversations, filling in depends on each chat app's page, Arena ranks specific model versions.

## Credits

- Rankings: [Arena](https://arena.ai/leaderboard)
- Typeface: Barlow by The Barlow Project Authors, SIL Open Font License (`fonts/OFL-LICENSE.txt`)
