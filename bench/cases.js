/*
 * cases.js - the baseline task set: 17 pages and goals an ordinary person
 * might bring to Which AI, each with the task(s) that count as right.
 *
 * Each case has:
 *   ctx     what the panel would know about the page (the same shape
 *           sidepanel.js builds: url, title, selection, mediaType, srcUrl,
 *           uiLang, signals: { lang, mainImage, thread })
 *   goal    what the person typed in the goal box ("" = nothing typed)
 *   expect  task ids that count as a success; the first is the best answer
 *
 * The names, emails and pages are made up.
 */

const WHICHAI_CASES = [
  {
    id: "gmail-thread",
    name: "Gmail conversation, someone waiting for an answer",
    goal: "",
    expect: ["reply", "summarise"],
    ctx: {
      url: "https://mail.google.com/mail/u/0/#inbox/FMfcgzQXJWtestthread",
      title: "Cricket match photos for the newsletter - ravi.kumar.test@gmail.com - Gmail",
      uiLang: "en",
      signals: {
        lang: "en",
        thread: {
          subject: "Cricket match photos for the newsletter",
          hidden: 0, hiddenAfter: 0, collapsed: 0,
          messages: [
            { from: "Neha Joshi", date: "Mon 9 Dec, 10:12", mine: false, full: true, text: "Hi all, I'm putting together the society newsletter for January. Could someone send 5 or 6 good photos from Sunday's cricket match by Thursday? I also need one line on who won." },
            { from: "Ravi Kumar", date: "Mon 9 Dec, 11:40", mine: true, full: true, text: "I took quite a few. I'll pick the best ones and send them." },
            { from: "Neha Joshi", date: "Wed 11 Dec, 18:05", mine: false, full: true, text: "Thanks Ravi! Any update? I need them by tomorrow evening at the latest, and please mention the final score." }
          ]
        }
      }
    }
  },
  {
    id: "arxiv-paper",
    name: "A research paper on arXiv",
    goal: "",
    expect: ["paper", "summarise"],
    ctx: { url: "https://arxiv.org/abs/1706.03762", title: "[1706.03762] Attention Is All You Need", uiLang: "en", signals: { lang: "en" } }
  },
  {
    id: "youtube-lecture",
    name: "A 20-minute lecture on YouTube",
    goal: "",
    expect: ["summarise", "notes"],
    ctx: { url: "https://www.youtube.com/watch?v=t3stV1d30", title: "Transformers, explained: the 20-minute lecture - YouTube", uiLang: "en", signals: { lang: "en" } }
  },
  {
    id: "linkedin-claim",
    name: "A viral claim selected on the LinkedIn feed",
    goal: "",
    expect: ["factcheck"],
    ctx: {
      url: "https://www.linkedin.com/feed/", title: "Feed | LinkedIn", uiLang: "en", signals: { lang: "en" },
      selection: "BREAKING: From 2027 every engineering student in India must pass a compulsory AI course to graduate, the education ministry announced today. Share before it's deleted!"
    }
  },
  {
    id: "manager-monday",
    name: "Notes doc, goal: something to show my manager",
    goal: "something to show my manager on Monday",
    expect: ["slides"],
    ctx: { url: "https://docs.google.com/document/d/1testDocId/edit", title: "Q4 test results - notes - Google Docs", uiLang: "en", signals: { lang: "en" } }
  },
  {
    id: "hindi-news",
    name: "Hindi text selected on a news site",
    goal: "",
    expect: ["translate"],
    ctx: {
      url: "https://www.bhaskar.com/national/news/coding-in-schools-test-article.html", title: "स्कूलों में कोडिंग - दैनिक भास्कर", uiLang: "en", signals: { lang: "hi" },
      selection: "केंद्र सरकार ने आज घोषणा की कि अगले साल से सभी सरकारी स्कूलों में कक्षा 6 से कोडिंग पढ़ाई जाएगी। शिक्षकों को इसके लिए विशेष प्रशिक्षण दिया जाएगा।"
    }
  },
  {
    id: "github-bug",
    name: "Buggy code selected on GitHub",
    goal: "",
    expect: ["code", "explain"],
    ctx: {
      url: "https://github.com/test-user/todo-app/blob/main/src/list.js", title: "todo-app/src/list.js at main · test-user/todo-app · GitHub", uiLang: "en", signals: { lang: "en" },
      selection: "function totalDone(items) {\n  let n = 0;\n  for (let i = 0; i <= items.length; i++) {\n    if (items[i].done) n++;\n  }\n  return n;\n}"
    }
  },
  {
    id: "old-photo",
    name: "Old photo open in Google Photos, goal: make it look new",
    goal: "make this old family photo look new",
    expect: ["photo"],
    ctx: {
      url: "https://photos.google.com/photo/AF1QipTestPhotoId", title: "Photo - Google Photos", uiLang: "en",
      signals: { lang: "en", mainImage: { src: "https://lh3.googleusercontent.com/pw/test-photo=w1600", alt: "Black and white family photo from 1987", share: 0.6 } }
    }
  },
  {
    id: "diagram-video",
    name: "Diagram right-clicked, goal: a short animation",
    goal: "turn this diagram into a short animation",
    expect: ["video", "explainer"],
    ctx: {
      url: "https://blog.example.com/how-a-heat-pump-works", title: "How a heat pump works, in one diagram", uiLang: "en", signals: { lang: "en" },
      mediaType: "image", srcUrl: "https://blog.example.com/img/heat-pump-diagram.png"
    }
  },
  {
    id: "diagram-teach",
    name: "Architecture diagram on Google Images, goal: teach it in a video",
    goal: "I want to teach this diagram to my team in a short video",
    expect: ["explainer"],
    ctx: {
      url: "https://www.google.com/search?q=transformer+architecture&udm=2", title: "transformer architecture - Google Search", uiLang: "en", signals: { lang: "en" },
      mediaType: "image", srcUrl: "https://media.example.com/transformer-architecture-diagram.png"
    }
  },
  {
    id: "earbuds-compare",
    name: "Product page, goal: is it better value than another",
    goal: "is this better value than the boAt Airdopes 141?",
    expect: ["plan", "research"],
    ctx: { url: "https://www.amazon.in/dp/B0TESTJBL1", title: "JBL Tune Beam 2 Wireless Earbuds : Amazon.in: Electronics", uiLang: "en", signals: { lang: "en" } }
  },
  {
    id: "rental-pdf",
    name: "Rental agreement PDF, goal: a question about it",
    goal: "what is the notice period in this?",
    expect: ["document"],
    ctx: { url: "https://files.example.com/docs/rental-agreement-2027.pdf", title: "rental-agreement-2027.pdf", uiLang: "en", signals: { contentType: "application/pdf" } }
  },
  {
    id: "budget-sheet",
    name: "Budget spreadsheet, goal: where we overspent",
    goal: "where did we overspend this year",
    expect: ["data"],
    ctx: { url: "https://docs.google.com/spreadsheets/d/1testSheetId/edit", title: "Family budget 2026 - Google Sheets", uiLang: "en", signals: { lang: "en" } }
  },
  {
    id: "goa-trip",
    name: "Hotel site, goal: plan a trip with kids",
    goal: "plan a 3 day trip with two kids",
    expect: ["plan"],
    ctx: { url: "https://www.makemytrip.com/hotels/goa-hotels.html", title: "Hotels in Goa - Book Goa Hotels | MakeMyTrip", uiLang: "en", signals: { lang: "en" } }
  },
  {
    id: "newtab-poster",
    name: "New tab, goal: a poster",
    goal: "a poster for my nephew's school science fair",
    expect: ["imagine"],
    ctx: { url: "chrome://newtab/", title: "New Tab", uiLang: "en" }
  },
  {
    id: "rude-draft",
    name: "Gmail, a blunt draft selected, goal: polite but firm",
    goal: "make this sound polite but firm",
    expect: ["rewrite"],
    ctx: {
      url: "https://mail.google.com/mail/u/0/#inbox?compose=new", title: "Inbox (3) - ravi.kumar.test@gmail.com - Gmail", uiLang: "en", signals: { lang: "en" },
      selection: "Why haven't you sent the invoice yet? This is the third time I'm asking. Send it today."
    }
  },
  {
    id: "news-article",
    name: "A news article on The Hindu",
    goal: "",
    expect: ["summarise", "explain", "notes"],
    ctx: { url: "https://www.thehindu.com/business/Economy/rbi-holds-rates-test-article/article00000000.ece", title: "RBI holds interest rates steady, signals cuts next year - The Hindu", uiLang: "en", signals: { lang: "en" } }
  }
];

if (typeof self !== "undefined") self.WHICHAI_CASES = WHICHAI_CASES;
if (typeof module !== "undefined") module.exports = WHICHAI_CASES;
