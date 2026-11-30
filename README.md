# PTE Quest

A practice app for the PTE Academic test. It runs full mock tests, part tests and single-question-type drills that follow the real test's question counts, timings and recorder behaviour, and it marks your answers with Claude or Gemini using Pearson's trait-based scoring. Outside the test screens it works like a game: XP, levels, a daily streak and daily quests, plus a goal chart and a study plan that start from your first mock.

Everything runs on your own computer. The only thing you need to add is an API key, either Claude (Anthropic) or Gemini (Google).

![Practice library](docs/library.png)

## What you need

- [Node.js](https://nodejs.org) 18 or newer
- One API key. Either works, and you don't need both:
  - Claude: [console.anthropic.com](https://console.anthropic.com/settings/keys)
  - Gemini: [aistudio.google.com](https://aistudio.google.com/apikey)
- Chrome or Microsoft Edge on a computer. Speaking questions use the browser's speech recognition, which these two browsers support. A headset with a microphone works best.

## Quick start

```bash
git clone https://github.com/tennex741/pte-quest.git
cd pte-quest
cp .env.example .env        # on Windows: copy .env.example .env
```

Open `.env` in a text editor and paste your key on **one** of these lines:

```
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
```

The app uses whichever key is there. If you fill in both, it uses Claude unless you also set `AI_PROVIDER=gemini`.

Then start the app:

```bash
npm start
```

Open **http://localhost:3000** in Chrome or Edge. Allow the microphone when the browser asks. There is nothing to install with npm: the server has no dependencies.

## Two ways to add your key

**1. In `.env` (recommended).** The server forwards AI requests to Claude or Gemini, so your key never reaches the browser. Use this when you run the app on your own machine.

**2. In the browser.** If the server has no key, or you host only the `public/` folder somewhere static (GitHub Pages, Netlify and similar), the page asks for a Claude or Gemini key the first time it needs one. The key is saved in that browser's local storage and sent straight to Anthropic or Google from the page. Use **AI key** in the Practice library to change it, remove it or switch service. Only do this on a device you trust, since anyone using that browser profile can read the key.

## What's inside

**Tests**
- Full mock tests: a new AI-written mock every time (66 questions, all 22 question types, about 2 hours) and three ready-made mocks (two full-length, one short) that start instantly.
- Part tests for Speaking & Writing, Reading and Listening, AI-written or ready-made.
- Drills for any single question type, with real timings.
- Covers the current test format, including Summarize Group Discussion and Respond to a Situation.
- Test screens switch to a plain, exam-style layout so the real test feels familiar. The microphone opens at the beep and closes after 3 seconds of silence, recordings play once, and there is no going back.
- A difficulty switch for AI-written questions: real exam level (default) or slightly harder.

**Scoring**
- Each question earns trait points (Content, Form, Grammar, Vocabulary, Oral fluency, Pronunciation and so on), and each trait counts towards specific skills, following Pearson's published scoring guide. A zero for Content or Form zeroes the whole answer, as in the real test.
- Read Aloud, Repeat Sentence, Answer Short Question, Write From Dictation, the listening and reading tasks are marked in the browser.
- Describe Image, Re-tell Lecture, Summarize Group Discussion, Respond to a Situation, Summarize Written Text, Write Essay and Summarize Spoken Text are marked by Claude or Gemini against the official band descriptors.
- Results show per-skill estimates on the 10–90 scale with feedback and a tip for each answer.

**Progress**
- My plan: your target (Superior, Proficient or Competent English, or set your own exam date), a goal chart against your first full mock, daily practice goals and quests.
- Score insights: which question types carry the most marks in each skill, and where to focus first.
- Progress is saved in the browser you use (local storage). Clearing site data or using private browsing removes it.

## Settings

Set these in `.env`:

| Setting | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Your Claude (Anthropic) API key |
| `GEMINI_API_KEY` | none | Your Gemini (Google) API key |
| `AI_PROVIDER` | whichever key is set | `claude` or `gemini`. Only needed when both keys are set; Claude is used if you leave it out |
| `CLAUDE_MODEL` | `claude-sonnet-5-5` | Claude model used for writing questions and marking. `claude-haiku-5-5` is cheaper; `claude-opus-5-5` is the most capable |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model used for writing questions and marking. `gemini-3.5-flash-lite` is cheaper |
| `PORT` | `3000` | Port the app runs on |
| `HOST` | `127.0.0.1` | Address the server listens on. Keep the default unless you know you need another |
| `RATE_LIMIT_PER_MIN` | `60` | Maximum AI requests per minute, to protect your bill |
| `ANTHROPIC_BASE_URL` | `https://api.anthropic.com` | Change only if you route Claude calls through a proxy |
| `GEMINI_BASE_URL` | `https://generativelanguage.googleapis.com` | Change only if you route Gemini calls through a proxy |

Speech recognition uses Australian English by default. To change it, open the browser console on the app and run `localStorage.setItem('pte-speech-lang', 'en-GB')` (or `en-US`, `en-IN` and so on).

## API usage

Every AI-written question type is one request, and every answer the AI marks is one request. An AI-written full mock uses about 22 requests to write and about 15 to mark. Ready-made tests only use marking requests, and ready-made drills of browser-marked types use none. You can check what you spend in the Anthropic Console or Google AI Studio.

On Gemini's free plan, Google limits how many requests you can make and uses what you send, including your answers, to improve its products ([pricing and data use](https://aistudio.google.com/docs/pricing)). If the app hits a per-minute limit it waits and tries again, so a full mock can take longer to write. If some question types are missing, wait a while or use a ready-made mock.

Scores from Claude and Gemini can differ a little. Stay with one to compare your results over time.

## Good to know

- Scores are estimates to guide practice. They are not official PTE scores, and Pearson's own pronunciation and fluency engine can't be reproduced exactly: the app estimates those traits from the speech transcript.
- Speech recognition in Chrome and Edge sends your audio to the browser maker's speech service to turn it into text.
- Voices come from your computer's text-to-speech voices, so they will sound different from the real test. If no voice is available, the page offers the transcript instead.
- Speech recognition only works on `localhost` or over HTTPS. If you run the server for other devices on your network (`HOST=0.0.0.0`), anyone on that network can use your API key, and their browsers will need HTTPS for the microphone.

## Project layout

```
server.js              Static file server + /api/ai proxy (no dependencies)
public/index.html      The app
public/bank.js         Ready-made questions for the ready-made mocks and drills
public/providers.js    How to call Claude and Gemini (used by the server and the page)
public/claude-shim.js  Connects the app to the AI, speech recognition, text-to-speech and storage
.env.example           Settings template
```

## Disclaimer

PTE Quest is an independent study tool. It is not affiliated with or endorsed by Pearson. PTE and PTE Academic are trademarks of Pearson. All practice questions are original.

## License

MIT. See [LICENSE](LICENSE).
