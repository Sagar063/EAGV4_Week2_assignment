/*
 * data.js - everything Which AI knows, kept apart from the code so it is
 * easy to update.
 *
 *   TASKS     the 20 things people most often use AI for
 *   APPS      where an ordinary person can use each maker's models
 *   TOOLS     ready-made products for specific jobs (not ranked)
 *   RANKINGS  a snapshot of Arena (arena.ai) leaderboards
 *
 * To refresh the rankings, open each board's url, copy the top models into
 * its "top" list in rank order, and change "date" and RANKINGS.checked.
 */

const WHICHAI_DATA = (() => {
  const GROUPS = [
    { id: "write", name: "Write" },
    { id: "understand", name: "Understand" },
    { id: "create", name: "Create" },
    { id: "build", name: "Plan and build" }
  ];

  // board: which Arena ranking decides the "best apps".
  // proxy: shown when no ranking measures the task directly.
  // privateTip: offer an app that runs on your own computer.
  const TASKS = [
    {
      id: "write", group: "write", name: "Write something new",
      desc: "An email, message, post, caption or letter, drafted from a line or two.",
      board: "text", tools: ["grammarly"],
      keywords: ["write", "draft", "email", "mail", "post", "caption", "letter", "message", "bio", "essay", "story", "wish", "invite", "application"],
      prompt: "Help me write a [email / message / post / caption].\nWhat it's about: [one line]\nWho it's for: [person or audience]\nTone: [friendly / formal / funny]\nLength: [short / medium]{{context}}"
    },
    {
      id: "rewrite", group: "write", name: "Improve my writing",
      desc: "Fix grammar, change the tone, or make it shorter and clearer.",
      board: "text", tools: ["grammarly"], privateTip: true,
      keywords: ["rewrite", "improve", "grammar", "polish", "tone", "shorter", "proofread", "rephrase", "correct", "edit text", "better words"],
      prompt: "Improve the text below. Fix grammar, make it clearer and keep my meaning. Then give a shorter version.\n\n{{selection:[paste your text here]}}"
    },
    {
      id: "reply", group: "write", name: "Reply to this",
      desc: "A reply to an email, comment or message, in two lengths.",
      board: "text", tools: [], privateTip: true,
      keywords: ["reply", "respond", "response", "answer this", "write back"],
      prompt: "Write a reply to the message below.\nWhat I want to say: [a few words, e.g. yes, I'll send it by Monday / I need more time / please share the file]\nTone: polite and to the point. Give two versions, one short and one detailed.\n\nMessage:\n{{selection:[paste the message here]}}",
      // used instead when a whole email conversation is open
      promptWithThread: "Below is an email conversation{{me}}, oldest message first.\n\n1. Summarise it in 3 short points: who wants what, what has been agreed, and what is still open or asked of me.\n2. Then {{replyTo}}.\nWhat I want to say: [a few words, e.g. agreed, I'll do it today / I need more time / please share the file]\nTone: match the conversation; polite and to the point. Give two versions, one short and one detailed.\n{{focus}}\n{{thread}}"
    },
    {
      id: "translate", group: "write", name: "Translate",
      desc: "Into another language, keeping the meaning and tone natural.",
      board: "text", tools: ["gtranslate", "deepl"], privateTip: true,
      keywords: ["translate", "translation", "language", "hindi", "kannada", "tamil", "telugu", "marathi", "gujarati", "bengali", "german", "french", "spanish", "meaning in"],
      prompt: "Translate the text below into {{lang}}. Keep the meaning and tone natural, not word for word.\n\n{{selection:[paste the text here]}}"
    },
    {
      id: "summarise", group: "understand", name: "Summarise this",
      desc: "The main points of a page, thread, video or document.",
      board: "text", tools: ["notebooklm"], privateTip: true,
      keywords: ["summarise", "summarize", "summary", "tldr", "tl;dr", "short version", "gist", "overview of this", "in short"],
      prompt: "Summarise this in 5 short bullet points, then add one line on why it matters.\n\n{{source}}",
      promptWithThread: "Summarise this email conversation{{me}} in 5 short bullet points: who wants what, what has been agreed, what is still open, and any dates or numbers. Then list what I need to do, if anything.\n\n{{thread}}"
    },
    {
      id: "notes", group: "understand", name: "Make notes",
      desc: "Key points, numbers, dates and to-dos, with the source kept.",
      board: "text", tools: ["notebooklm"], privateTip: true,
      keywords: ["notes", "note", "key points", "takeaways", "bullet", "highlights", "save points", "study notes"],
      prompt: "Turn this into clear notes: key points, any numbers or dates, and actions to take. Keep the source link at the top.\n\n{{source}}"
    },
    {
      id: "explain", group: "understand", name: "Explain it simply",
      desc: "Plain language and an everyday example, for a topic that's new to you.",
      board: "text", tools: [],
      keywords: ["explain", "understand", "what is", "what does", "meaning", "simple", "eli5", "teach", "how does", "confused"],
      prompt: "Explain this simply, as if I'm new to the topic. Use one everyday example, then list 3 terms I should know.\n\n{{source}}"
    },
    {
      id: "factcheck", group: "understand", name: "Check if it's true",
      desc: "A claim checked against the web, with sources and a confidence level.",
      board: "search", tools: ["perplexity"],
      keywords: ["true", "fake", "fact", "verify", "check claim", "is it real", "rumour", "rumor", "hoax", "misleading"],
      prompt: "Check whether this claim is true. Search the web, cite your sources, and tell me how confident you are.\n\nClaim:\n{{selection:[paste the claim here]}}\n\nSeen on: {{url}}"
    },
    {
      id: "research", group: "understand", name: "Research a topic",
      desc: "An overview with sources: what it is, main views, latest news.",
      board: "search", tools: ["perplexity", "notebooklm"],
      keywords: ["research", "sources", "find out", "latest", "learn about", "background", "deep dive", "everything about", "news on"],
      prompt: "Research this topic and give me a short overview with sources: what it is, the main points of view, and the latest developments.\n\nTopic: {{topic}}"
    },
    {
      id: "document", group: "understand", name: "Ask about a document",
      desc: "Questions answered from a PDF, report, contract or spec.",
      board: "document", tools: ["notebooklm"], privateTip: true,
      keywords: ["pdf", "document", "contract", "report", "agreement", "paper", "spec", "srs", "policy", "terms", "manual", "file"],
      prompt: "I'll share a document. First give a one-paragraph summary, then answer my questions using only the document, and quote the parts you rely on.\n\nDocument: {{title}}\n{{url}}\n\nMy first question: [type your question]"
    },
    {
      id: "paper", group: "understand", name: "Understand a paper",
      desc: "The problem, the key idea, the results and the limits of a research paper, explained from the ground up.",
      board: "document", tools: ["notebooklm", "consensus", "perplexity"], privateTip: true,
      keywords: ["research paper", "paper", "arxiv", "journal", "study", "abstract", "publication", "thesis", "preprint"],
      prompt: "Help me understand this research paper. Assume I'm new to the field.\n1. In 3 sentences: the problem, the key idea, and the main result.\n2. The key idea from first principles, with one everyday analogy and one small worked example.\n3. What earlier approaches did, and why they fell short.\n4. Key terms, one line each.\n5. Limitations and open questions the authors admit, and any they don't.\n6. Three questions to check my understanding.\n\n{{paper}}"
    },
    {
      id: "see", group: "understand", name: "Explain an image",
      desc: "What a photo, screenshot or chart shows, with the key numbers pulled out.",
      board: "vision", tools: [],
      keywords: ["screenshot", "chart", "graph", "diagram", "read this image", "what is in this", "image shows", "identify", "picture shows"],
      prompt: "Look at the attached image and explain what it shows. If it's a chart or screenshot, pull out the key numbers or steps.{{image}}"
    },
    {
      id: "imagine", group: "create", name: "Create an image",
      desc: "A picture, poster, logo idea or illustration from a description.",
      board: "t2i", tools: ["canva", "firefly"],
      keywords: ["create image", "generate image", "draw", "logo", "poster", "illustration", "wallpaper", "art", "cartoon", "thumbnail", "make a picture", "image of"],
      prompt: "Create an image of: [describe the subject]\nStyle: [photo / illustration / poster / cartoon]\nShape: [square / tall for status and stories / wide]\nMood and colours: [describe]",
      // used instead when there's a picture to work from
      promptWithPicture: "Create a new image in the same style and colours as the attached picture, showing: [what the new image should show]\nShape: [square / tall for status and stories / wide]"
    },
    {
      id: "photo", group: "create", name: "Edit a photo",
      desc: "Brighten, remove the background, replace the sky, or fix a detail.",
      board: "imgedit", tools: ["firefly", "canva"],
      keywords: ["edit photo", "edit image", "photo", "background", "retouch", "enhance", "remove object", "sky", "brighten", "restore", "old photo", "pic"],
      prompt: "Edit the attached photo: [what to change, e.g. brighten it, remove the background, replace the sky]. Keep people and faces exactly as they are.{{image}}",
      promptWithPicture: "Edit the attached photo: improve the light, colours and sharpness so it looks its best.\nKeep people, faces and everything else exactly as they are, and keep the same size and shape.\nGive me the edited photo."
    },
    {
      id: "explainer", group: "create", name: "Make an explainer video",
      desc: "A narrated or animated video that explains a diagram, a paper or a topic step by step.",
      board: null, tools: [],
      // No public ranking tests explainer videos, so these apps are listed by
      // what each can do, not ranked. Checked 15 Dec 2026.
      curated: [
        { name: "Gemini Notebook", maker: "Google", url: "https://notebooklm.google.com/",
          why: "Video Overview makes a narrated explainer from your sources. Add the picture or the paper, then Studio > Video Overview > Explainer. It can take a while." },
        { appKey: "anthropic",
          why: "Draws an animated explainer with code: the diagram, labels and arrows that move. On Team and Enterprise plans, Claude Motion exports it as an MP4." },
        { appKey: "google",
          why: "Create video makes a short AI clip from your picture, with sound. Good for one animated moment, not a full lesson. May need a paid Google AI plan." }
      ],
      proxy: "No public ranking tests explainer videos, so these apps are listed by what they can do, not ranked (checked 15 Dec 2026). For a full narrated lesson, start with Gemini Notebook.",
      keywords: ["explainer", "explainer video", "video explanation", "explain in a video", "explain with a video", "video that explains", "animated explanation", "whiteboard video", "video overview", "teaching video", "lesson video", "tutorial video"],
      prompt: "Make a short explainer video, about 60 seconds, that teaches {{topic}} to someone new to it.\nPlan it as 4 to 6 scenes. For each scene give what's on screen (a simple diagram, labels, arrows that move) and one or two sentences of narration.\nStart with the question it answers, build the idea one piece at a time, and end with a one-line recap.\nStyle: clean, flat animation and calm narration.{{context}}",
      // used instead when there's a picture (a diagram, a chart) to explain
      promptWithPicture: "Make a short explainer video, about 60 seconds, of the attached diagram, for someone new to the topic.\nShow the whole diagram first. Then go through its parts in the order things flow through it: highlight each part, label it, and explain in one or two plain sentences what it does and why it's there.\nEnd by showing the whole diagram again, with a two-line recap of how the parts work together.\nStyle: clean, flat animation; labels and arrows appear as they're explained; calm narration.\n\nTopic: {{topic}}"
    },
    {
      id: "video", group: "create", name: "Make a short video",
      desc: "A few seconds of AI video from a description or a picture.",
      board: "t2v", tools: ["capcut"],
      keywords: ["video", "reel", "animation", "animate", "clip", "short film", "motion"],
      prompt: "Make a short video, about 8 seconds, of: [describe the scene]\nCamera: [slow pan / close-up / wide]\nStyle: [realistic / animated]\nSound: [none / music / natural sound]",
      promptWithPicture: "Turn the attached picture into a short video, about 8 seconds.\nMovement: gentle and natural; bring the scene to life without changing what's in it (if there are people, they smile and move a little, hair and clothes move in the breeze).\nKeep any people and faces exactly as they look in the picture.\nCamera: slow push-in.\nSound: natural background sound."
    },
    {
      id: "slides", group: "create", name: "Make a presentation",
      desc: "A slide outline or a designed deck from a topic, notes or a page.",
      board: "text", tools: ["gamma", "canva", "pptCopilot", "slidesGemini"],
      proxy: "No public ranking tests slide-making directly. These apps rank highest for everyday writing, which is what a deck outline needs.",
      keywords: ["ppt", "slide", "slides", "deck", "presentation", "powerpoint", "pitch", "keynote"],
      prompt: "Create a presentation of [number] slides about {{topic}}.\nAudience: [who]\nGoal: [inform / convince / teach]\nFor each slide give a title, 3 short bullets and an idea for a visual."
    },
    {
      id: "plan", group: "build", name: "Plan or compare",
      desc: "A trip, a purchase or a schedule, with options side by side.",
      board: "search", tools: ["perplexity"],
      keywords: ["plan", "trip", "itinerary", "budget", "buy", "which phone", "compare", "schedule", "decide", "choose", "best laptop", "holiday", "vs", "versus"],
      prompt: "Help me plan [a trip / a purchase / my week]. Budget: [ ]. Must-haves: [ ].\nCompare 3 options in a table with pros, cons and price, then recommend one.\n\nWhat I'm looking at: {{title}} ({{url}})"
    },
    {
      id: "code", group: "build", name: "Code or build a website",
      desc: "Fix or explain code, or build a small site or app from a description.",
      board: "webdev", tools: ["lovable", "ghcopilot"],
      keywords: ["code", "bug", "website", "web page", "app", "script", "python", "javascript", "html", "error", "program", "extension", "api"],
      prompt: "Help me with this code. Explain what it does, find any bugs, and suggest a fixed version.\n\n{{selection:[paste the code, or describe what you want to build]}}"
    },
    {
      id: "data", group: "build", name: "Work with a spreadsheet",
      desc: "Formulas, trends, odd values and a chart from your table.",
      board: "text", tools: ["excelCopilot", "sheetsGemini"], privateTip: true,
      proxy: "No public ranking tests spreadsheet work directly. These apps rank highest for everyday writing and reasoning.",
      keywords: ["excel", "spreadsheet", "sheet", "table", "csv", "formula", "data", "pivot", "numbers"],
      prompt: "I'll share a spreadsheet. Summarise what's in it, point out trends or odd values, and suggest one chart that tells the story.\n\n[attach the file or paste the table]"
    }
  ];

  // Where an ordinary person can use each maker's models. prefill: the link
  // parameter that puts a prompt into the app's message box when it opens
  // (works for ChatGPT, not sent automatically; Claude shows a safety warning
  // for prompts that arrive this way, so it isn't used there).
  const APPS = {
    google: { maker: "Google", name: "Gemini", url: "https://gemini.google.com/" },
    openai: { maker: "OpenAI", name: "ChatGPT", url: "https://chatgpt.com/", prefill: "q" },
    anthropic: { maker: "Anthropic", name: "Claude", url: "https://claude.ai/new" },
    meta: { maker: "Meta", name: "Meta AI", url: "https://www.meta.ai/" },
    xai: { maker: "xAI", name: "Grok", url: "https://grok.com/" },
    alibaba: { maker: "Alibaba", name: "Qwen Chat", url: "https://chat.qwen.ai/" },
    microsoft: { maker: "Microsoft", name: "Microsoft Copilot", url: "https://copilot.microsoft.com/" },
    kuaishou: { maker: "Kuaishou", name: "Kling AI", url: "https://klingai.com/" },
    bytedance: { maker: "ByteDance", name: "Dreamina", url: "https://dreamina.capcut.com/" },
    amazon: { maker: "Amazon", name: null, url: null } // ranked, but only for developers
  };

  // Ready-made products. Common choices, not ranked.
  const TOOLS = {
    gamma: { name: "Gamma", url: "https://gamma.app/", what: "Turns an outline into a designed deck." },
    canva: { name: "Canva", url: "https://www.canva.com/", what: "Slides, posters and social posts with AI design help." },
    pptCopilot: { name: "Copilot in PowerPoint", url: "https://www.microsoft365.com/", what: "Works inside PowerPoint. Needs a Microsoft 365 plan with Copilot." },
    slidesGemini: { name: "Gemini in Google Slides", url: "https://docs.google.com/presentation/", what: "Works inside Google Slides. Needs a Google plan that includes Gemini." },
    notebooklm: { name: "Gemini Notebook (was NotebookLM)", url: "https://notebooklm.google.com/", what: "Notes, summaries, audio and video overviews, and answers from your own files and links." },
    perplexity: { name: "Perplexity", url: "https://www.perplexity.ai/", what: "Quick answers with the sources listed." },
    consensus: { name: "Consensus", url: "https://consensus.app/", what: "Searches research papers and sums up what studies found." },
    gtranslate: { name: "Google Translate", url: "https://translate.google.com/", what: "Fast translation, including many Indian languages." },
    deepl: { name: "DeepL", url: "https://www.deepl.com/translator", what: "Natural-sounding translation, strongest for European languages." },
    grammarly: { name: "Grammarly", url: "https://www.grammarly.com/", what: "Grammar and tone fixes as you type." },
    firefly: { name: "Adobe Firefly", url: "https://firefly.adobe.com/", what: "Photo edits and generative fill from Adobe." },
    capcut: { name: "CapCut", url: "https://www.capcut.com/", what: "Edit short videos, with AI captions and effects." },
    excelCopilot: { name: "Copilot in Excel", url: "https://www.microsoft365.com/", what: "Formulas, charts and summaries inside Excel." },
    sheetsGemini: { name: "Gemini in Google Sheets", url: "https://docs.google.com/spreadsheets/", what: "Help with formulas and summaries inside Sheets." },
    lovable: { name: "Lovable", url: "https://lovable.dev/", what: "Builds a working website from a description." },
    ghcopilot: { name: "GitHub Copilot", url: "https://github.com/features/copilot", what: "Code help inside your editor and on GitHub." }
  };

  // Everything in the "Or pick another app" dropdown, by job. Edit freely;
  // people can also add their own apps in Settings.
  const APP_LIBRARY = [
    { group: "Chat assistants", for: ["text", "document", "vision", "search", "webdev"], apps: [
      { name: "Claude", url: "https://claude.ai/new" },
      { name: "ChatGPT", url: "https://chatgpt.com/", prefill: "q" },
      { name: "Gemini", url: "https://gemini.google.com/" },
      { name: "Microsoft Copilot", url: "https://copilot.microsoft.com/" },
      { name: "Meta AI", url: "https://www.meta.ai/" },
      { name: "Grok", url: "https://grok.com/" },
      { name: "DeepSeek", url: "https://chat.deepseek.com/" },
      { name: "Mistral Le Chat", url: "https://chat.mistral.ai/" },
      { name: "Qwen Chat", url: "https://chat.qwen.ai/" },
      { name: "Kimi", url: "https://www.kimi.com/" },
      { name: "Poe (many models)", url: "https://poe.com/" }
    ] },
    { group: "Search and research", for: ["search", "document"], apps: [
      { name: "Perplexity", url: "https://www.perplexity.ai/" },
      { name: "Gemini Notebook (was NotebookLM)", url: "https://notebooklm.google.com/" },
      { name: "You.com", url: "https://you.com/" },
      { name: "Consensus (research papers)", url: "https://consensus.app/" },
      { name: "Elicit (research papers)", url: "https://elicit.com/" }
    ] },
    { group: "Writing and translation", for: ["text"], apps: [
      { name: "Grammarly", url: "https://www.grammarly.com/" },
      { name: "QuillBot", url: "https://quillbot.com/" },
      { name: "DeepL", url: "https://www.deepl.com/translator" },
      { name: "Google Translate", url: "https://translate.google.com/" }
    ] },
    { group: "Images", for: ["t2i", "imgedit"], apps: [
      { name: "Adobe Firefly", url: "https://firefly.adobe.com/" },
      { name: "Canva", url: "https://www.canva.com/" },
      { name: "Midjourney", url: "https://www.midjourney.com/" },
      { name: "Ideogram", url: "https://ideogram.ai/" },
      { name: "Leonardo", url: "https://leonardo.ai/" },
      { name: "Krea", url: "https://www.krea.ai/" },
      { name: "Recraft", url: "https://www.recraft.ai/" }
    ] },
    { group: "Video and audio", for: ["t2v"], apps: [
      { name: "Kling AI", url: "https://klingai.com/" },
      { name: "Dreamina", url: "https://dreamina.capcut.com/" },
      { name: "Runway", url: "https://runwayml.com/" },
      { name: "Pika", url: "https://pika.art/" },
      { name: "Luma Dream Machine", url: "https://lumalabs.ai/dream-machine" },
      { name: "Sora", url: "https://sora.com/" },
      { name: "CapCut", url: "https://www.capcut.com/" },
      { name: "HeyGen (talking avatars)", url: "https://www.heygen.com/" },
      { name: "ElevenLabs (voice)", url: "https://elevenlabs.io/" },
      { name: "Suno (music)", url: "https://suno.com/" }
    ] },
    { group: "Slides and documents", for: ["slides"], apps: [
      { name: "Gamma", url: "https://gamma.app/" },
      { name: "Beautiful.ai", url: "https://www.beautiful.ai/" },
      { name: "Copilot in PowerPoint", url: "https://www.microsoft365.com/" },
      { name: "Gemini in Google Slides", url: "https://docs.google.com/presentation/" }
    ] },
    { group: "Code and websites", for: ["webdev"], apps: [
      { name: "Lovable", url: "https://lovable.dev/" },
      { name: "Bolt", url: "https://bolt.new/" },
      { name: "v0", url: "https://v0.app/" },
      { name: "Replit", url: "https://replit.com/" },
      { name: "GitHub Copilot", url: "https://github.com/features/copilot" }
    ] },
    { group: "On your own computer", for: [], apps: [
      { name: "LM Studio", url: "https://lmstudio.ai/" }
    ] }
  ];

  // Chat apps Which AI can fill in for you (picture and prompt), once you
  // allow it on these sites. It never presses Send.
  const FILL_HOSTS = [
    "chatgpt.com", "claude.ai", "gemini.google.com", "copilot.microsoft.com", "www.meta.ai",
    "grok.com", "chat.qwen.ai", "chat.deepseek.com", "chat.mistral.ai", "www.perplexity.ai"
  ];

  const PRIVATE_TOOL = {
    name: "LM Studio",
    url: "https://lmstudio.ai/",
    what: "Runs open models on your own computer, so nothing leaves your laptop. Slower and less capable than the big online apps."
  };

  // Snapshot of Arena (arena.ai) leaderboards. "maker" keys into APPS.
  const RANKINGS = {
    source: "Arena",
    sourceUrl: "https://arena.ai/leaderboard",
    checked: "2026-12-12",
    boards: {
      text: {
        name: "Text", about: "everyday writing and chat", date: "2026-11-22",
        url: "https://arena.ai/leaderboard/text",
        top: [
          { model: "Gemini 4 Carbon (High)", maker: "google", score: 1527 },
          { model: "Gemini 4 Argon (High)", maker: "google", score: 1520 },
          { model: "Gemini 4 Neon (xHigh)", maker: "google", score: 1512 },
          { model: "Muse Wonder (Max)", maker: "meta", score: 1512 },
          { model: "Claude Opus 5.5 (High)", maker: "anthropic", score: 1507 },
          { model: "Claude Fable 5 (High)", maker: "anthropic", score: 1504 },
          { model: "Claude Opus 4.6 (High)", maker: "anthropic", score: 1503 },
          { model: "Claude Fable 5.2 (Max)", maker: "anthropic", score: 1502 }
        ]
      },
      search: {
        name: "Search", about: "answers that use the web", date: "2026-11-20",
        url: "https://arena.ai/leaderboard/search",
        top: [
          { model: "Amazon-Web-Search-Agent", maker: "amazon", score: 1266 },
          { model: "Qwen3.8-Max", maker: "alibaba", score: 1261 },
          { model: "GPT-5.6 Sol (xHigh)", maker: "openai", score: 1256 },
          { model: "Claude Opus 4.6 (Search)", maker: "anthropic", score: 1252 },
          { model: "GPT-5.5 (Search)", maker: "openai", score: 1246 },
          { model: "Claude Opus 5 (High)", maker: "anthropic", score: 1238 },
          { model: "Claude Fable 5.1 (High)", maker: "anthropic", score: 1237 },
          { model: "GPT-6 Astra (Max)", maker: "openai", score: 1231 }
        ]
      },
      document: {
        name: "Document", about: "questions about documents", date: "2026-11-30",
        url: "https://arena.ai/leaderboard/chat/document",
        top: [
          { model: "Claude Fable 5.1 (Max)", maker: "anthropic", score: 1514 },
          { model: "Claude Opus 5 (High)", maker: "anthropic", score: 1509 },
          { model: "Claude Opus 4.6 (High)", maker: "anthropic", score: 1507 },
          { model: "Claude Opus 4.6", maker: "anthropic", score: 1506 },
          { model: "Claude Fable 5 (High)", maker: "anthropic", score: 1496 },
          { model: "Claude Opus 4.7 (High)", maker: "anthropic", score: 1495 },
          { model: "Claude Opus 4.7", maker: "anthropic", score: 1495 },
          { model: "GPT-5.5 (High)", maker: "openai", score: 1485 }
        ]
      },
      vision: {
        name: "Vision", about: "understanding images", date: "2026-11-25",
        url: "https://arena.ai/leaderboard/chat/vision",
        top: [
          { model: "Claude Fable 5 (High)", maker: "anthropic", score: 1309 },
          { model: "Claude Fable 5.2 (Max)", maker: "anthropic", score: 1302 },
          { model: "Claude Opus 4.7", maker: "anthropic", score: 1299 },
          { model: "Claude Opus 4.6 (High)", maker: "anthropic", score: 1298 },
          { model: "Claude Opus 4.7 (High)", maker: "anthropic", score: 1298 },
          { model: "Qwen3.8-Max", maker: "alibaba", score: 1295 },
          { model: "Gemini 3.7 Flash (High)", maker: "google", score: 1294 },
          { model: "Muse Spark", maker: "meta", score: 1294 }
        ]
      },
      webdev: {
        name: "WebDev", about: "building websites and apps", date: "2026-12-10",
        url: "https://arena.ai/leaderboard/code/webdev",
        top: [
          { model: "GPT-6.3 Astra (Max)", maker: "openai", score: 1829 },
          { model: "Claude Opus 5.5 (Max)", maker: "anthropic", score: 1817 },
          { model: "Claude Fable 5.2 (xHigh)", maker: "anthropic", score: 1815 },
          { model: "GPT-6.2 Astra (Max)", maker: "openai", score: 1772 },
          { model: "Claude Sonnet 5.5 (xHigh)", maker: "anthropic", score: 1772 },
          { model: "GPT-6 Astra (Max)", maker: "openai", score: 1765 },
          { model: "Gemini 4 Neon (xHigh)", maker: "google", score: 1761 },
          { model: "Gemini 4 Carbon (High)", maker: "google", score: 1758 }
        ]
      },
      t2i: {
        name: "Text-to-Image", about: "creating images", date: "2026-12-08",
        url: "https://arena.ai/leaderboard/text-to-image",
        top: [
          { model: "GPT-Image-2.5 Sunburst", maker: "openai", score: 1429 },
          { model: "GPT-Image-2.6 Sunburst (Medium)", maker: "openai", score: 1415 },
          { model: "GPT-Image-2.5 Flare", maker: "openai", score: 1399 },
          { model: "GPT-Image-2 (Medium)", maker: "openai", score: 1381 },
          { model: "MAI-Image-2.7", maker: "microsoft", score: 1377 },
          { model: "GPT-Image-2.6 Flare (Medium)", maker: "openai", score: 1375 },
          { model: "Gemini Nano Banana 3", maker: "google", score: 1356 },
          { model: "MAI-Image-2.6", maker: "microsoft", score: 1329 }
        ]
      },
      imgedit: {
        name: "Image Edit", about: "editing photos", date: "2026-12-08",
        url: "https://arena.ai/leaderboard/image-edit",
        top: [
          { model: "GPT-Image-2.5 Sunburst", maker: "openai", score: 1518 },
          { model: "GPT-Image-2.5 Flare", maker: "openai", score: 1485 },
          { model: "GPT-Image-2.6 Sunburst Medium", maker: "openai", score: 1481 },
          { model: "Gemini Nano Banana 3", maker: "google", score: 1480 },
          { model: "MAI-Image-2.7", maker: "microsoft", score: 1474 },
          { model: "GPT-Image-2 Medium", maker: "openai", score: 1461 },
          { model: "GPT-Image-2.6 Flare Medium", maker: "openai", score: 1458 },
          { model: "Grok Imagine Image 2.0", maker: "xai", score: 1438 }
        ]
      },
      t2v: {
        name: "Text-to-Video", about: "making videos", date: "2026-12-01",
        url: "https://arena.ai/leaderboard/video/text-to-video",
        top: [
          { model: "Gemini Omni 1.2 Flash", maker: "google", score: 1541 },
          { model: "Gemini Omni 1.1 Flash", maker: "google", score: 1514 },
          { model: "Gemini Omni Flash", maker: "google", score: 1511 },
          { model: "Kling 4.0", maker: "kuaishou", score: 1505 },
          { model: "Grok Imagine Video 1.5", maker: "xai", score: 1487 },
          { model: "Dreamina Seedance 2.5 (720p)", maker: "bytedance", score: 1487 },
          { model: "Dreamina Seedance 2.0 (720p)", maker: "bytedance", score: 1480 },
          { model: "Wan 3.0", maker: "alibaba", score: 1476 }
        ]
      }
    }
  };

  const LANGUAGES = [
    "English", "Hindi", "Kannada", "Tamil", "Telugu", "Marathi", "Gujarati",
    "Bengali", "Malayalam", "Punjabi", "German", "French", "Spanish",
    "Japanese", "Arabic"
  ];

  // Sites where pasting into a public AI might break company rules.
  const DEFAULT_WORK_SITES = [
    "sharepoint.com", "office.com", "office365.com", "teams.microsoft.com",
    "atlassian.net", "slack.com", "zoho.com", "salesforce.com"
  ];

  return { GROUPS, TASKS, APPS, TOOLS, APP_LIBRARY, PRIVATE_TOOL, RANKINGS, LANGUAGES, DEFAULT_WORK_SITES, FILL_HOSTS };
})();

if (typeof self !== "undefined") self.WHICHAI_DATA = WHICHAI_DATA;
if (typeof module !== "undefined") module.exports = WHICHAI_DATA;
