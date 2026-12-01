# Notices

## Independent project

PTE Quest is an independent study tool. It is not affiliated with, sponsored by or endorsed by Pearson. "PTE", "PTE Academic" and "Pearson" are trademarks of Pearson and are used here only to say which exam this tool helps people practise for.

- The questions, instructions, interface and recordings in this repository were made for this project. None were copied from a real or published test.
- The marking levels are this project's own summary. Facts such as which skills a question type counts towards, maximum points and word limits come from Pearson's public [Score Guide](https://www.pearsonpte.com/content/dam/ELL/pte/pearsonpte/pdfs/pte-academic-pdfs/PTE-Academic-Test-Taker-Score-Guide.pdf), which is Pearson's copyright and is not included here.
- The difficulty limits in `public/level.js` are numbers measured on Pearson's public samples. None of the samples' text is included.
- Scores are estimates and are not PTE scores.
- If you believe something here is yours, please open an issue and it will be looked at promptly.

## A private copy of the official wording

If a person keeps their own copy of the official band wording in `settings/rubric.json` in their data folder, the app uses it on that computer only. Such a file must not be added to this repository or shared. Don't put it in a pull request.

## Other people's work

| What | Licence | Where it is |
|---|---|---|
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) voice model, and its [ONNX version](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) | Apache-2.0 | Made the recordings in `public/audio`. The model itself is downloaded by the user, not included |
| [kokoro-js](https://github.com/hexgrad/kokoro), [Transformers.js](https://github.com/huggingface/transformers.js) | Apache-2.0 | Downloaded by the user, not included |
| [ONNX Runtime](https://github.com/microsoft/onnxruntime) | MIT | Downloaded by the user, not included |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng), inside kokoro-js's phonemizer | GPL-3.0 | Downloaded by the user, not included |
| [Node.js](https://github.com/nodejs/node) | [MIT and others](https://github.com/nodejs/node/blob/main/LICENSE) | Inside PTE-Quest.exe only. Its licence text comes with each release |
| [SCOWL](http://wordlist.aspell.net) word lists, through [wordlist-english](https://github.com/jacksonrayhamilton/wordlist-english) | Free to use, change and redistribute with its notice (`public/words-LICENSE.txt`) | Most of the words in `public/words.js` |
| [Atkinson Hyperlegible](https://fonts.google.com/specimen/Atkinson+Hyperlegible), [Fredoka](https://fonts.google.com/specimen/Fredoka) | SIL Open Font License | Loaded from Google Fonts |

PTE Quest itself is under the MIT licence (see LICENSE).
