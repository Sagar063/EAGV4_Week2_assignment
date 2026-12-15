# Which AI 3.0: 2-minute demo script (assignment 2)

**Before you record**
- Use a personal Chrome profile; close tabs you don't want seen. Zoom Chrome to 110%.
- Set up the model (README, "Set up the AI model") and click **Test the model** once.
- **Never show a key.** Record Settings before you paste the keys, or blur that part when editing.
- Run the test set once beforehand, so you know it works and have `RESULTS.md` ready. Run it again on camera only if you like; it takes about a minute.
- Open beforehand: a harmless Gmail conversation (a friend, no work or phone numbers, **Expand all** clicked), a Google Doc of your own notes (nothing from work), and a new tab.

| Time | On screen | What you say |
|---|---|---|
| 0:00 | The panel on the Gmail conversation, rule suggestions showing | "Last week Which AI used rules to tell me which AI app to use. Now it has an AI model inside: Gemini Flash or Claude Haiku, with my own key." |
| 0:10 | Settings > AI model (keys already blurred or not yet pasted), then **Test the model** | "I pick the model here. Test the model makes one tiny call." |
| 0:20 | Back to the panel: click **Let AI decide**, open **The model's reply as it arrives (JSON)** | "It reads the conversation and streams its answer. You can watch the JSON arrive: page, task, why, then the prompt." |
| 0:35 | The best apps appear while the prompt is still being written | "As soon as the task arrives, the best apps show, still from Arena's rankings. The prompt writes itself below." |
| 0:45 | The green check: "Reply 1: valid JSON that matches the schema"; the time, tokens and cost line | "Every reply has to follow a schema: one of 20 task ids, length limits, no extra fields. This one passed, in about a second, for a fraction of a cent." |
| 0:55 | New tab or your notes doc: type "something to show my manager on Monday", click **Ask AI** | "I can just say what I want. The old keyword rules got this wrong. The model knows it means a presentation." |
| 1:05 | Settings: tick **break the first reply on purpose**; ask again; show the red check, then the green one | "If a reply fails the check, Which AI sends the errors back and asks once more. Here I break the first reply on purpose: it's caught, and the retry fixes it." |
| 1:20 | Untick the demo setting. Open the test-set page, show (or run) the results | "To compare models I run 17 baseline cases on both, plus the old rules." |
| 1:35 | The results table: success, valid JSON, latency, cost | "Success, valid-JSON rate, latency and cost, side by side. [Say your real numbers here.]" |
| 1:50 | GitHub: `RESULTS.md` in the repository | "The table is in my repository. Link below." |

**Title idea:** "My Chrome extension now has an AI brain: streaming, JSON schema checks and a model comparison"

**Description:** start with the course line, then the summary table from `RESULTS.md` and your repository link.
