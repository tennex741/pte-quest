# PTE Quest

A practice app for the PTE Academic test. It runs full mock tests, part tests and single-question-type drills that follow the real test's question counts, timings and recorder behaviour, and it marks your answers with Claude or Gemini using the traits and skills in Pearson's 2026 PTE Academic Score Guide. After every test it checks its own marking and learns from mistakes. Outside the test screens it works like a game: XP, levels, a daily streak and daily quests, plus a goal chart and a study plan that start from your first mock.

Everything runs on your own computer, and all your results are saved there. The only thing you need to add is an API key, either Claude (Anthropic) or Gemini (Google).

![Practice library](docs/library.png)

## What you need

- [Node.js](https://nodejs.org) 18 or newer (not needed with the Windows program, `PTE-Quest.exe`)
- One API key. Either works, and you don't need both:
  - Claude: [console.anthropic.com](https://console.anthropic.com/settings/keys)
  - Gemini: [aistudio.google.com](https://aistudio.google.com/apikey)
- Chrome or Microsoft Edge on a computer. Speaking questions use the browser's speech recognition, which these two browsers support. A headset with a microphone works best.

## Windows program (nothing to install)

Download **PTE-Quest.exe** from [Releases](https://github.com/tennex741/pte-quest/releases/latest) and double-click it. It starts everything and opens PTE Quest in your browser. Keep its window open while you practise; closing it stops the app. Starting it twice just opens the one already running.

- It is one file with Node.js and the app inside, so it can be copied anywhere. To use settings, put a `.env` file next to it.
- It isn't signed, so Windows may say "Windows protected your PC" the first time. Choose **More info**, then **Run anyway**, only if you got the file from someone you trust or built it yourself.
- To build it from this folder on Windows, run `npm run build:exe` (Node.js 24). It downloads two build tools into `build/`, and leaves `PTE-Quest.exe` in this folder.

## Quick start

```bash
git clone https://github.com/tennex741/pte-quest.git
cd pte-quest
npm start
```

The app opens in your browser at **http://localhost:3000**. Use Chrome or Edge: if another browser opens, copy that address into one of them.

A small window asks for your API key. Choose **Claude** or **Gemini**, paste your key and press **Save key**. The app checks the key with a free request and you're ready to practise. Allow the microphone when the browser asks.

There is nothing to install with npm: the server has no dependencies. You can skip the key and still use the ready-made tests, but answers that need AI marking won't be scored.

## Two ways to add your key

**1. In the window that opens (easiest).** The key is saved in that browser's local storage and sent straight to Anthropic or Google from the page. Only do this on a device you trust, since anyone using that browser profile can read the key. Use **AI key** in the Practice library to change it, remove it or switch service. This also works if you host only the `public/` folder somewhere static (GitHub Pages, Netlify and similar).

**2. In `.env`.** The server forwards AI requests to Claude or Gemini, so your key never reaches the browser and the window doesn't appear. Copy the template:

```bash
cp .env.example .env        # on Windows: copy .env.example .env
```

Then paste your key on **one** of these lines and restart the app:

```
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
```

The app uses whichever key is there. If you fill in both, it uses Claude unless you also set `AI_PROVIDER=gemini`.

## What's inside

**Tests**
- Full mock tests: a new AI-written mock every time (66 questions, all 22 question types, about 2 hours) and six ready-made mocks (five full-length, one short) that start instantly. No question appears in more than one ready-made mock.
- Part tests for Speaking & Writing, Reading and Listening, AI-written or ready-made (5 to 9 ready-made sets each).
- Drills for any single question type, with real timings. Drills give you questions you haven't seen yet first, then the ones you saw longest ago.
- About 500 ready-made questions: at least 17 of every type.
- A Study tab: golden rules for the test, where the marks are in each part, and for every question type how to do it, what to look and listen for, and what to be careful about.
- Covers the current test format, including Summarize Group Discussion and Respond to a Situation.
- Test screens switch to a plain, exam-style layout so the real test feels familiar. The microphone opens at the beep and stays open for the full response time (or until you press Next), recordings play once, and there is no going back.
- Lectures play as a lecture video: a lecturer talking in a teaching room, filmed with wide shots and close-ups. Nothing is written in the video, so it gives no help with the answers.
- While you speak, a live voice wave under the recorder shows that the microphone is hearing you.

**Difficulty**
- Every question is measured for uncommon words, sentence length and word length. The limits were set by measuring Pearson's public PTE Academic samples, so "real exam level" means no harder than most of them. All ready-made questions are within it.
- AI-written questions get the same limits as exact rules. Any that still come out too hard are sent back once to be rewritten in plainer English, with the hard words named. Spare questions are used first, so this usually costs no extra request.
- Repeat Sentence and Write From Dictation are mostly about campus life. Other questions stay with everyday subjects, and need no knowledge of the topic.
- Three levels for AI-written questions: easier (to build up), real exam level (default) or slightly harder. The results page shows how many questions were within real exam level.
- The meter can't judge everything. It doesn't measure how difficult an idea is, and for reading passages and lectures, where Pearson publishes few samples, it uses limits close to those for Read Aloud.

**Voices**
- On Windows the app opens in Microsoft Edge (if installed), whose natural voices sound like real people and have the accents the real test uses: Australian, British, American, Indian, Irish, Canadian, New Zealand, South African and more. Each question gets a different accent, and each speaker in a discussion a different person. Lectures use only American, British and Australian voices, read a little slower, at lecture pace. `OPEN_BROWSER=default` in `.env` uses your default browser instead, and setting `pte-voice` to `app` in the browser's local storage turns the accents off.
- With a Gemini key (saved in the app or as GEMINI_API_KEY in `.env`), Gemini reads the recordings instead. It uses Gemini's speech model (gemini-3.8-flash-tts) and voices from Gemini's voice library with different English accents. Lectures are read by an American, British or Australian voice (preferring voices the library describes as teachers or professors) at about 145 words a minute, the pace measured in real university lectures, with a short pause after each key point and stress on key terms. Discussions and short recordings use a wider range of accents. Each recording is made once and kept in the browser, so doing a question again uses none of your Gemini allowance. If Gemini can't speak (its daily limit is reached, or you're offline), Edge's accents and then the app's own voices take over, so a test never stops. Setting `pte-voice` to `edge` turns Gemini's voices off.
- In other browsers, or if Edge's voices aren't available (they need the internet), the app's own voices below are used.
- Ready-made lectures are written as lecturers actually speak in class, with the odd "so", "right?" or "um", not read out like the news.
- Ready-made tests use natural recordings that come with the app, with British and American women and men. Group discussions have a different person for each speaker.
- AI-written questions are read by the same natural voices, running on your own computer. They are paced towards 150 words a minute, close to a real lecturer. The app offers the voice once: a free download of about 350 MB, kept in your `.pte-quest` folder, with no limits and nothing sent to the internet. You can also get it from the headset check in the Practice library.
- Recordings are prepared while you answer earlier questions, so they start on time. On a slow computer a long lecture may need a moment ("Preparing the recording"). It uses about 1 GB of memory while it runs and gives it back when idle.
- Without the download, the app uses the most natural voice your browser has.

**Scoring**
- Each question earns trait points (Content, Form, Grammar, Vocabulary, Oral fluency, Pronunciation and so on), with the maximum points, word limits and band levels in Pearson's [PTE Academic Test Taker Score Guide](https://www.pearsonpte.com/content/dam/ELL/pte/pearsonpte/pdfs/pte-academic-pdfs/PTE-Academic-Test-Taker-Score-Guide.pdf) (2026 edition). A zero for Content or Form zeroes the whole answer, as in the real test.
- Each question type counts towards the skills that guide lists. For example, Read Aloud counts for Speaking only, and Fill in the Blanks (Dropdown) for Reading only. Results saved by earlier versions are worked out again the same way.
- Read Aloud, Repeat Sentence, Answer Short Question, Write From Dictation, the listening and reading tasks are marked in the browser.
- Describe Image, Re-tell Lecture, Summarize Group Discussion, Respond to a Situation, Summarize Written Text, Write Essay and Summarize Spoken Text are marked by Claude or Gemini against those bands, summarised in our own words (see [NOTICE](NOTICE.md)).
- **Second check:** after every test, sectional test or drill, the results go back to the AI. It looks again at every mark it gave, and at the answer keys of multiple-choice and short-answer questions you got wrong, and corrects mistakes in either direction. The old mark and the reason are kept with the answer. This mirrors Pearson, which double-marks Content on the same seven question types.
- **Learning:** when the second check finds a wrong mark, it writes a short note on how to apply that band, and the marker gets the note next time. Notes never outrank Pearson's bands, and notes that would simply make marking kinder or harsher are refused. See or clear them in Score insights. The AI model itself isn't retrained.
- Answers the AI couldn't mark are saved, left out of your scores rather than counted as zero, and can be marked later with **Mark now** in My plan.
- Results show per-skill estimates on the 10–90 scale with feedback and a tip for each answer.

**Progress**
- My plan: your target (Superior, Proficient or Competent English, or set your own exam date), a goal chart against your first full mock, daily practice goals and quests.
- Score board: your scores come from sectional tests and full mocks only. Single-type drills are practice: they count for XP, quests and your per-question averages, but never move the score board or the climb chart.
- Score insights: which question types carry the most marks in each skill, and where to focus first.
- Closed the page in the middle of a test? My plan shows it under **Unfinished test**, with your answers and the clock as you left them.

## Your data

Everything you do is saved as files on your own computer, in a `.pte-quest` folder in your home folder (for example `C:\Users\you\.pte-quest`). My plan shows the exact place.

| Folder | What is in it |
|---|---|
| `attempts` | The score of every test and drill |
| `details` | The questions, your answers, marks, feedback and any corrections |
| `drafts` | Unfinished tests |
| `plans` | Your daily quests |
| `settings` | Goal, exam date, difficulty, recent topics and the AI's marking notes |

- It doesn't depend on one browser, and it survives restarting, clearing site data and updating or re-downloading the app.
- To back up or move to another computer, copy that folder. To start again, delete it and clear this site's data in your browser. To keep it somewhere else, or to give each person on a shared computer their own, set `DATA_DIR`.
- Your API key is never saved in these files. Your answers leave your computer only to be marked by Claude or Gemini.
- Progress an earlier version kept in your browser is moved over the first time you open the page. If you used `http://127.0.0.1:3000` before, open that address once.
- If the app is stopped while you practise, results wait in the browser and are moved over next time. On static hosting, or from another device, progress is kept in that browser instead.

## Settings

Set these in `.env`:

| Setting | Default | What it does |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Your Claude (Anthropic) API key |
| `GEMINI_API_KEY` | none | Your Gemini (Google) API key |
| `AI_PROVIDER` | whichever key is set | `claude` or `gemini`. Only needed when both keys are set; Claude is used if you leave it out |
| `CLAUDE_MODEL` | `claude-sonnet-5-5` | Claude model used for writing questions and marking. `claude-haiku-5-5` is cheaper; `claude-opus-5-5` is the most capable |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model used for marking. If you set it, it is used for everything |
| `GEMINI_WRITE_MODEL` | `gemini-3.5-flash-lite` | Gemini model used for writing questions |
| `PORT` | `3000` | Port the app runs on |
| `HOST` | `127.0.0.1` | Address the server listens on. Keep the default unless you know you need another |
| `DATA_DIR` | `.pte-quest` in your home folder | Where results are saved |
| `NATURAL_VOICE` | `yes` | Set to `no` to never offer or use the downloaded voice |
| `OPEN_BROWSER` | `yes` | Set to `no` to stop the app opening your browser when it starts |
| `RATE_LIMIT_PER_MIN` | `60` | Maximum AI requests per minute, to protect your bill |
| `ANTHROPIC_BASE_URL` | `https://api.anthropic.com` | Change only if you route Claude calls through a proxy |
| `GEMINI_BASE_URL` | `https://generativelanguage.googleapis.com` | Change only if you route Gemini calls through a proxy |

Speech recognition uses Australian English by default. To change it, open the browser console on the app and run `localStorage.setItem('pte-speech-lang', 'en-GB')` (or `en-US`, `en-IN` and so on).

## API usage

| | Gemini | Claude |
|---|---|---|
| Write a full AI mock | about 10 requests | about 22 |
| Mark a full mock | about 5 | about 15 |
| Second check of a full mock | about 4 | about 6 |

Ready-made tests only use marking and checking requests. A drill of a browser-marked type uses one request at most, to check answer keys, and none if you get everything right. You can check what you spend in the Anthropic Console or Google AI Studio.

On Gemini's free plan, Google limits how many requests you can make and uses what you send, including your answers, to improve its products ([pricing and data use](https://aistudio.google.com/docs/pricing)). To stay inside those limits the app puts several question types in one request, writes with the faster Flash-Lite model, marks with Flash, and uses the other model when one reaches its limit. Your own limits are shown in [Google AI Studio](https://aistudio.google.com/rate-limit), and daily limits reset at midnight Pacific time.

Scores from Claude and Gemini can differ a little. Stay with one to compare your results over time.

## Good to know

- Scores are estimates to guide practice. They are not official PTE scores. Pearson doesn't publish how trait points become a score from 10 to 90, the overall score here is the average of the skills (Pearson says its own is not an average), and Pearson's own pronunciation and fluency engine can't be reproduced exactly: the app estimates those traits from the speech transcript.
- Speech recognition in Chrome and Edge sends your audio to the browser maker's speech service to turn it into text.
- The natural voices are computer-made (Kokoro, Apache-2.0 licence; its pronunciation uses eSpeak NG). They are British and American: there is no Australian one, and the real test uses recordings of real people. Edge's accent voices are Microsoft's, used through the browser's own speech feature; no Microsoft audio is stored in this project.
- Other websites open in your browser cannot use the app's server, your key in `.env` or your saved results.
- Speech recognition only works on `localhost` or over HTTPS. If you run the server for other devices on your network (`HOST=0.0.0.0`), anyone on that network can use your API key, and their browsers will need HTTPS for the microphone.

## Project layout

```
server.js              Static file server, /api/ai proxy and saved results (no dependencies)
public/index.html      The app
public/bank.js         Ready-made questions for the ready-made mocks and drills
public/bank2.js        More ready-made questions (Mocks D to F and more drill questions)
public/lecture.js      The lecture video for lecture questions
public/wave.js         The live voice wave while recording
public/study.js        The Study tab's guide to every part and question type
public/gemini-voice.js Gemini's natural voices with accents, when the AI key is a Gemini key
public/providers.js    How to call Claude and Gemini (used by the server and the page)
public/voice.js        Plays recordings and the natural voice (voice-worker.js runs it)
public/audio/          Recordings of the ready-made questions
public/claude-shim.js  Connects the app to the AI, speech recognition, text-to-speech and storage
NOTICE.md              Trademarks, other people's work and licences
.env.example           Settings template
scripts/build-exe.js   Builds PTE-Quest.exe
```

## Disclaimer

PTE Quest is an independent study tool. It is not affiliated with or endorsed by Pearson. PTE and PTE Academic are trademarks of Pearson. The questions and recordings were made for this project. See [NOTICE](NOTICE.md) for other people's work and licences.

## License

MIT. See [LICENSE](LICENSE).
