/*
 * study.js
 * The Study tab's guide: for each part of the test and each question type, what to do, what to look or listen
 * for and what to be careful about. In our own words; timings match the app. The page itself is drawn by
 * studyView() in index.html, which adds how many marks each question type is worth.
 */
window.STUDY = {
  rules: [
    { t: 'Never leave anything blank', d: 'There are no marks for an empty answer, and wrong answers lose nothing, except in the three types that take marks off for wrong picks.' },
    { t: 'Keep talking, without long pauses', d: 'In the real test the microphone closes after 3 seconds of silence. This app lets it run, but practise as if it doesn’t: start within 1–2 seconds of the beep and keep going.' },
    { t: 'Obey every word limit', d: 'Summaries and essays outside their word range score zero for Form, and then zero for everything. Watch the word counter.' },
    { t: 'Spelling counts', d: 'In fill-in-the-blank, dictation and written answers, a misspelled word is a wrong word. Choose British or American spelling and use it throughout.' },
    { t: 'Only tick what you’re sure of', d: 'Multiple Choice (Multiple Answers) in Reading and Listening, and Highlight Incorrect Words, take a mark off for every wrong choice.' },
    { t: 'Manage the clock', d: 'Reading has one timer for the whole part. Don’t spend more than about 2 minutes on any single reading question.' }
  ],
  parts: {
    part1: {
      lead: 'Your voice and your writing. The speaking questions count most for Speaking; Summarize Written Text and Write Essay are the Writing questions in this part.',
      tips: [
        'Speak at a steady, natural pace, like reading the news. Smooth and clear beats fast.',
        'Don’t stop to correct yourself: a self-correction costs more in fluency than the small mistake did.',
        'Use the preparation time fully: plan your first sentence before the beep.',
        'Use a headset and keep the microphone near your mouth, but not in front of it, so your breathing isn’t recorded.'
      ]
    },
    part2: {
      lead: 'One 30-minute timer for every reading question. Fill in the Blanks questions are where most of the Reading marks are.',
      tips: [
        'Aim for about 2 minutes per question, and less for the short ones.',
        'For gaps, use grammar first: does the word need to be a noun, verb, adjective or adverb? Then check the meaning.',
        'Learn common word partners (collocations), such as “make a decision”, “play a role” and “highly likely”.',
        'Don’t get stuck: if one question is taking too long, make your best choice and move on.'
      ]
    },
    part3: {
      lead: 'Every recording plays once. Write From Dictation and Summarize Spoken Text carry heavy marks for Listening and Writing.',
      tips: [
        'Use the countdown before each recording to read the question and the options.',
        'Take short notes: keywords, numbers and names. Use the erasable notepad in the real test.',
        'Type exactly what you hear, not what you think should be there.',
        'Keep enough focus for the end of the part: Write From Dictation comes last and is worth a lot.'
      ]
    }
  },
  types: {
    pi: {
      goal: 'Introduce yourself for 30 seconds. Not scored, but it’s sent to universities with your results.',
      time: '25 s to prepare · 30 s to speak',
      do: ['Say your name, where you’re from and what you study or do.', 'Mention why you’re taking the test and your future plans.', 'Speak clearly and smile: it sets your voice up for the rest of the test.'],
      look: ['Use the time to settle your voice and check the microphone works.'],
      care: ['Don’t memorise something that sounds robotic. Keep it natural.']
    },
    ra: {
      goal: 'Read a short passage aloud, clearly and smoothly.',
      time: '35 s to prepare · up to 40 s to read',
      do: ['In the preparation time, read the passage silently and mark the pauses at commas and full stops in your head.', 'Find hard words and say them quietly to yourself.', 'Start within 1–2 seconds of the beep and read at a steady pace.', 'Pause briefly at punctuation, not in the middle of a phrase.'],
      look: ['Plurals and past tenses (-s, -ed): say the endings clearly.', 'Numbers, dates and names, and long words with several syllables.'],
      care: ['Every missed, added or changed word is an error, including “a” and “the”.', 'If you stumble, keep going. Don’t go back and repeat.', 'Fluency and pronunciation are worth more than content here: smooth rhythm matters.']
    },
    rs: {
      goal: 'Repeat a sentence exactly as you heard it.',
      time: 'Listen once · 15 s to answer',
      do: ['Listen to the meaning and rhythm, not to single words.', 'Start speaking straight after the beep, while the sentence is still fresh.', 'Copy the speaker’s pace and intonation.'],
      look: ['The sentence structure: who did what, and when.', 'Small words: prepositions, articles and word endings.'],
      care: ['If you miss part of it, still say everything you remember, fluently. Silence scores zero.', 'Counts for both Speaking and Listening, and there are many of them in the test: practise a lot.']
    },
    di: {
      goal: 'Describe a chart, table, map or process in 40 seconds.',
      time: '25 s to prepare · 40 s to speak',
      do: ['Open with the title: “This bar chart shows…”', 'Describe the 2–3 most important features: highest, lowest, biggest change or main trend.', 'Use one or two numbers from the image.', 'Finish with a conclusion: “Overall, …”'],
      look: ['Labels, units (%, millions, years) and the overall trend.', 'For a process: the first and last steps.'],
      care: ['Don’t try to describe everything. Fluency matters more than detail.', 'Don’t stop if you’re unsure of a number: say “around” and keep talking.']
    },
    rl: {
      goal: 'Listen to a lecture (often with a video) and retell it in your own words.',
      time: 'Lecture up to 90 s · 10 s to prepare · 40 s to speak',
      do: ['Take notes on the topic, 3–4 key points and the conclusion.', 'Start with “The speaker was talking about…”', 'Give the key points in order, linking them: “First… He also mentioned…”', 'End with the speaker’s conclusion or main message.'],
      look: ['Signposts: “the main reason”, “however”, “in conclusion”.', 'Repeated words: they usually name the topic.'],
      care: ['Notes should be keywords only, or you’ll miss what comes next.', 'Keep talking for most of the 40 seconds, without long pauses.', 'Nothing written in the video will help you: listen.']
    },
    asq: {
      goal: 'Answer a simple general-knowledge question in one or a few words.',
      time: 'Listen once · 10 s to answer',
      do: ['Answer immediately with just the key word or a short phrase.', 'If you’re unsure, say your best guess rather than nothing.'],
      look: ['The question word: what, who, how many, which.'],
      care: ['Don’t give a long sentence: only the answer is marked.', 'Short but frequent: there are several in each test.']
    },
    sgd: {
      goal: 'Listen to three people discuss a topic, then summarise the discussion.',
      time: 'Discussion up to 3 min · 10 s to prepare · 2 min to speak',
      do: ['Note each speaker’s main opinion and one reason.', 'Begin with the topic: “The speakers discussed whether…”', 'Give each speaker’s view in turn: “The first speaker argued… while the second…”', 'Mention where they agreed or what they concluded.'],
      look: ['Agree or disagree signals: “I see your point, but…”, “exactly”.', 'Any compromise reached at the end.'],
      care: ['Cover all three speakers, not just the first.', 'Two minutes is long: use the structure to keep going.']
    },
    rts: {
      goal: 'Respond to an everyday situation as if you were really there.',
      time: '10 s to prepare · 40 s to speak',
      do: ['Read who you’re speaking to and what you need to achieve.', 'Greet them and explain the situation briefly.', 'Make your request or suggestion clearly and politely.', 'Close with thanks or the next step.'],
      look: ['Every part of the task: explain, apologise, ask, suggest.', 'Who the listener is (lecturer, friend, landlord), so you use the right tone.'],
      care: ['Answer the actual task. Going off topic loses content marks.', 'Speak to the person directly (“Hi Professor…”), not about them.']
    },
    swt: {
      goal: 'Summarise a passage in one single sentence.',
      time: '10 min · one sentence of 5–75 words',
      do: ['Find the topic and the main point of each paragraph.', 'Join them in one sentence with words like “while”, “because”, “although” and “which”.', 'Aim for about 25–50 words, then check the grammar.'],
      look: ['The opening and closing paragraphs, which usually hold the main idea.', 'Contrasts (however, but), which mark points worth including.'],
      care: ['Exactly ONE sentence: one capital letter at the start and one full stop at the end. Two sentences scores zero.', 'Don’t add your own opinion or ideas that aren’t in the text.']
    },
    essay: {
      goal: 'Write an argumentative essay on the topic given.',
      time: '20 min · 200–300 words',
      do: ['Spend 2–3 minutes planning: your position and two main reasons.', 'Introduction: restate the topic and give your opinion.', 'Two body paragraphs: each with one main idea, an explanation and an example.', 'Conclusion: summarise your view. Leave 2 minutes to check spelling.'],
      look: ['What the prompt asks: agree or disagree, discuss both views, advantages and disadvantages, or causes and solutions. Answer that exactly.'],
      care: ['Under 200 or over 300 words loses Form marks, and very short or long essays score zero.', 'Stay on topic: an off-topic essay scores zero.', 'Mix simple and complex sentences, and use linking words such as “furthermore” and “in contrast”.']
    },
    rwfib: {
      goal: 'Choose the right word for each gap from a drop-down list.',
      time: 'Shares the 30-minute Reading timer',
      do: ['Read the whole passage once quickly for meaning.', 'For each gap, decide which part of speech fits the grammar.', 'Then pick the option that fits the meaning and the word partner.'],
      look: ['The words just before and after the gap (“in ___ of”, “highly ___”).', 'Singular or plural, and the verb tense.'],
      care: ['Distractors often look similar (effect/affect, economic/economical).', 'Each gap is marked separately, so one hard gap doesn’t ruin the question.']
    },
    mcm: {
      goal: 'Read a passage and choose all the correct options.',
      time: 'Shares the 30-minute Reading timer',
      do: ['Read the question first so you know what to look for.', 'Find evidence in the passage for each option.', 'Tick only the options the text clearly supports.'],
      look: ['Options that repeat words from the text but change the meaning.'],
      care: ['Every wrong tick takes a mark off, and the lowest score is 0. If unsure, tick only one you’re confident about.', 'Low marks for the time it takes: don’t spend more than about 2 minutes here.']
    },
    ro: {
      goal: 'Put shuffled sentences into the right order.',
      time: 'Shares the 30-minute Reading timer',
      do: ['Find the opening sentence: it introduces the topic and doesn’t depend on anything earlier.', 'Link pairs using pronouns (it, they, this), connectors (however, as a result) and time words.', 'Read your final order once to check it flows.'],
      look: ['Sentences starting with “This”, “However” or “They”: these can’t come first.', 'General statement first, examples later.'],
      care: ['Marks are for each correct adjacent pair, so getting most pairs right still earns marks.']
    },
    rfib: {
      goal: 'Drag words from a box into the gaps.',
      time: 'Shares the 30-minute Reading timer',
      do: ['Read the passage for meaning first.', 'Fill the easy gaps first, which narrows the choices for the hard ones.', 'Check the grammar of each sentence with your word in it.'],
      look: ['Collocations and parts of speech, as in the drop-down type.'],
      care: ['There are extra words that don’t fit anywhere. Don’t try to use them all.']
    },
    mcs: {
      goal: 'Read a passage and choose the one correct answer.',
      time: 'Shares the 30-minute Reading timer',
      do: ['Read the question first.', 'Rule out options that are wrong, too extreme or not mentioned.', 'Choose the one the text supports most directly.'],
      look: ['Words like “always”, “only” and “never” in options: they’re usually wrong.'],
      care: ['Worth little: answer and move on quickly.']
    },
    sst: {
      goal: 'Listen to a lecture and write a summary of it.',
      time: 'Lecture 60–90 s · 10 min to write · 50–70 words',
      do: ['Take notes on the topic, main points and conclusion.', 'Write 3–4 full sentences: topic → main point → example or evidence → conclusion.', 'Start with “The speaker discussed…”', 'Check the word count and spelling before time runs out.'],
      look: ['The main argument, not small details.', 'Numbers and research results that support it.'],
      care: ['Must be 50–70 words for full Form marks. Under 40 or over 100 scores zero for everything.', 'Write full sentences, not notes or bullet points.', 'Counts for both Listening and Writing: one of the highest-value questions.']
    },
    lmcm: {
      goal: 'Listen to a talk and choose all the correct options.',
      time: 'Recording up to 90 s',
      do: ['Read the question and options during the countdown.', 'Note keywords as you listen.', 'Tick only the options you clearly heard.'],
      look: ['Options that use the speaker’s words but change the meaning.'],
      care: ['Every wrong tick takes a mark off. Two sure answers beat three guesses.']
    },
    lfib: {
      goal: 'Type the missing words into a transcript as you listen.',
      time: 'Recording up to 60 s',
      do: ['Skim the text in the countdown.', 'Type the first letters of each word quickly as you hear it, then complete it after the recording ends.', 'Check the spelling and grammar of every word.'],
      look: ['Word endings (-s, -ed, -tion) and whether the grammar needs a plural.'],
      care: ['A misspelled word is wrong.', 'Type exactly the word you hear, even if another word would make sense.']
    },
    hcs: {
      goal: 'Choose the summary that best matches a recording.',
      time: 'Recording up to 90 s',
      do: ['Take notes on the main point and supporting points.', 'Eliminate summaries with wrong details or extra information.', 'Pick the one that covers the whole talk accurately.'],
      look: ['A summary that matches only one part of the talk is a trap.'],
      care: ['Counts for both Listening and Reading. Read the options carefully, as they’re long.']
    },
    lmcs: {
      goal: 'Listen and choose the one correct answer.',
      time: 'Recording up to 60 s',
      do: ['Read the question before the recording starts.', 'Listen for the main idea or the specific detail asked.', 'Rule out options that weren’t said.'],
      look: ['The speaker’s main purpose or conclusion.'],
      care: ['Worth little: decide quickly and move on.']
    },
    smw: {
      goal: 'Choose the words that finish a recording (they’re replaced by a beep).',
      time: 'Recording up to 70 s',
      do: ['Follow the argument as it builds.', 'Predict the ending before you look at the options.', 'Pick the option that completes the last sentence logically.'],
      look: ['The last two sentences, especially “in other words” or “so”.'],
      care: ['The answer must fit the meaning, not just repeat a word you heard.']
    },
    hiw: {
      goal: 'Click the words in a transcript that are different from what the speaker says.',
      time: 'Recording up to 50 s',
      do: ['Before the audio starts, put your cursor at the first word.', 'Follow each word with your eyes as the speaker talks.', 'Click a word the moment it differs from what you hear.'],
      look: ['Changed words are usually similar: a different number, an opposite or a near-synonym.'],
      care: ['Every wrong click takes a mark off. Only click when you’re sure.', 'Don’t stop following if you lose your place: find the speaker again quickly.']
    },
    wfd: {
      goal: 'Type a sentence exactly as you heard it.',
      time: 'Listen once · sentence of 5–13 words',
      do: ['Listen to the whole sentence and repeat it in your head.', 'Type it immediately, starting with the words you’re surest of.', 'Check spelling, plurals and past tenses before moving on.'],
      look: ['Small words and endings: “the”, “of”, “-s”, “-ed”.'],
      care: ['Every correct word scores, so write everything you remember, even partly.', 'Counts heavily for both Listening and Writing. Practise a lot.']
    }
  }
};
