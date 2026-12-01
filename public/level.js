/*
 * level.js
 * A difficulty meter for practice questions: how many uncommon words, how long the sentences are and how long
 * the words are. The limits were set by measuring Pearson's public PTE Academic samples (numbers only: none of
 * their text is here), so "real" means no harder than most of those. Works in the browser and in Node.
 */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./words.js'));
  else root.LEVEL = root.WORDS ? make(root.WORDS) : null;
})(typeof self !== 'undefined' ? self : this, function (list) {
  const KNOWN = new Set(String(list || '').split(' '));

  // a word counts as common when it, or the word it is made from, is in the list
  function common(w) {
    if (w.length === 1 || KNOWN.has(w)) return true;
    const t = [];
    const swap = (end, ...to) => { if (w.length > end.length + 2 && w.endsWith(end)) for (const x of to) t.push(w.slice(0, -end.length) + x); };
    swap("'s", ''); swap("s'", 's', ''); swap('ies', 'y'); swap('es', '', 'e'); swap('s', '');
    swap('ied', 'y'); swap('ed', '', 'e'); swap('ing', '', 'e'); swap('ier', 'y'); swap('iest', 'y'); swap('er', '', 'e'); swap('ers', '', 'e'); swap('est', '', 'e');
    swap('ily', 'y'); swap('ably', 'able'); swap('ibly', 'ible'); swap('ly', ''); swap('ness', ''); swap('less', ''); swap('ful', '');
    const dbl = w.match(/^(.*([bdgklmnprt]))\2(ed|ing|er|ers|est)$/); if (dbl) t.push(dbl[1]);
    if (/is(e|ed|es|ing|ation|ations)$/.test(w)) t.push(w.replace(/is(e|ed|es|ing|ation|ations)$/, 'iz$1'));
    if (/iz(e|ed|es|ing|ation|ations)$/.test(w)) t.push(w.replace(/iz(e|ed|es|ing|ation|ations)$/, 'is$1'));
    if (/our/.test(w)) t.push(w.replace('our', 'or'));
    if (/^(un|re|non)/.test(w)) t.push(w.replace(/^(un|re|non)/, ''));
    return t.some((x) => KNOWN.has(x));
  }

  function syllables(w) {
    w = w.toLowerCase().replace(/[^a-z]/g, '');
    if (w.length > 3 && !/(?:[td]ed|[^aeiou]le)$/.test(w)) w = w.replace(/(?:ed|[^sxzcg]es|e)$/, (m) => (m.length === 3 ? m[0] : ''));
    return Math.max(1, (w.match(/[aeiouy]+/g) || []).length);
  }

  const split = (text) => String(text || '').replace(/[’‘]/g, "'").replace(/\b(Dr|Mr|Mrs|Ms|Prof|St|vs|e\.g|i\.e|etc)\./gi, '$1').replace(/(\d)\.(\d)/g, '$1$2')
    .split(/(?<=[.!?])["')]*\s+|\n+/).map((s) => s.trim()).filter((s) => /[A-Za-z]/.test(s));
  // co-operative and email count as one word, well-known and part-time as two
  const wordsOf = (s) => (s.match(/[A-Za-z][A-Za-z'-]*/g) || []).flatMap((w) => (w.includes('-') ? (KNOWN.has(w.replace(/-/g, '').toLowerCase()) ? [w.replace(/-/g, '')] : w.split('-').filter(Boolean)) : [w]));

  function measure(text) {
    const sents = split(text), hard = [];
    let n = 0, syl = 0, longest = 0;
    for (const s of sents) {
      const w = wordsOf(s);
      longest = Math.max(longest, w.length);
      w.forEach((x, i) => {
        n++; syl += syllables(x);
        const name = /^[A-Z]/.test(x) && i > 0; // names of people and places aren't hard vocabulary
        if (!name && !common(x.toLowerCase())) hard.push(x.toLowerCase());
      });
    }
    return { words: n, sentences: sents.length, perSentence: n / (sents.length || 1), longest, syllables: syl / (n || 1), hard: [...new Set(hard)], rare: 100 * new Set(hard).size / (n || 1) };
  }

  /* Limits per level. rare: uncommon words in 100; per: words per sentence; max: longest sentence; syl: syllables per word.
     Measured on Pearson's 24 public Read Aloud samples: average 2 uncommon words in 100, 17 words per sentence, 1.74
     syllables per word; three in four stay under 3.3, 20 and 1.93. Repeat Sentence and dictation samples mostly have no
     uncommon word, and three in four have one at most. A word used again counts once.
     Talks are allowed fewer uncommon and long words, since they are heard only once. */
  const LIMITS = {
    easy: { text: { rare: 2.5, per: 16, max: 22, syl: 1.8 }, talk: { rare: 2.5, per: 15, max: 22, syl: 1.7 }, line: { hard: 0, syl: 2.05, rs: 11, wfd: 10 } },
    real: { text: { rare: 4.5, per: 20, max: 28, syl: 1.95 }, talk: { rare: 4, per: 20, max: 30, syl: 1.85 }, line: { hard: 1, syl: 2.3, rs: 14, wfd: 12 } },
    hard: { text: { rare: 8, per: 24, max: 34, syl: 2.1 }, talk: { rare: 7, per: 22, max: 32, syl: 2 }, line: { hard: 2, syl: 2.4, rs: 14, wfd: 13 } }
  };
  const TALK = ['rl', 'sst', 'sgd', 'lmcm', 'lfib', 'hcs', 'lmcs', 'smw', 'hiw', 'rts', 'asq'], LINE = ['rs', 'wfd'];
  const join = (a) => (a || []).map((x) => (x && x.text !== undefined ? x.text : x)).join(' ');
  // the words a person has to understand in a question: its text, and separately its answer options
  function texts(it) {
    const fill = (it.parts || []).map((p, i) => p + (it.ans && it.ans[i] !== undefined ? it.ans[i] : '')).join('');
    const main = it.correct ? join(it.correct) : it.parts ? fill : Array.isArray(it.audio) ? join(it.audio) : it.text || it.audio || '';
    return { main, opts: [it.q || '', ...(it.opts || []).map((o) => (Array.isArray(o) ? o.join(', ') : o)), ...(it.bank || [])].filter(Boolean) };
  }
  /* score 1 or less = within the level. why and hard say what is wrong, for the rewrite. */
  function check(it, level) {
    const L = LIMITS[level] || LIMITS.real, t = it.type, x = texts(it), m = measure(x.main), why = [];
    if (t === 'di' || !m.words) return { ok: true, score: 0, hard: [], why };
    let score = 0;
    const over = (v, lim, text) => { const r = lim ? v / lim : v ? 1 + v / 2 : 0; score = Math.max(score, r); if (r > 1) why.push(text); };
    if (LINE.includes(t)) {
      over(m.hard.length, L.line.hard, 'uncommon words'); over(m.syllables, L.line.syl, 'words too long'); over(m.words, L.line[t], 'more than ' + L.line[t] + ' words');
    } else {
      const k = TALK.includes(t) ? L.talk : L.text;
      // a short text may always have one or two uncommon words
      over(m.hard.length, Math.max(level === 'easy' ? 1 : 2, k.rare * m.words / 100), 'too many uncommon words');
      over(m.perSentence, k.per, 'sentences too long on average'); over(m.longest, k.max, 'a sentence of ' + m.longest + ' words');
      if (m.words > 12) over(m.syllables, k.syl, 'too many long, abstract words');
    }
    const o = measure(x.opts.join('. ')), odd = o.hard.filter((w) => !m.hard.includes(w));
    if (o.words) over(odd.length, Math.max(2, (level === 'easy' ? 0.04 : level === 'hard' ? 0.15 : 0.08) * o.words), 'uncommon words in the options');
    // words that must be typed, spelled or chosen have to be common
    if (t === 'lfib' && level !== 'hard') over(it.ans.filter((w) => !common(String(w).toLowerCase())).length, level === 'easy' ? 0 : 1, 'gaps on uncommon words');
    return { ok: score <= 1, score, hard: [...m.hard, ...odd], why, m };
  }

  return { measure, common, syllables, check, texts, LIMITS };
});
