// Emotion of an answer, guessed on the PC (words, emojis, punctuation), for the
// facial expression. Same emotions as the Animations page.
// Returns { emotion, score } or null (neutral). Languages: fr, en, es, ja, zh,
// it, de, pt, ko.

export const EMOTIONS = ['joy', 'laugh', 'excited', 'surprised', 'shy', 'proud', 'think', 'sad', 'upset', 'nervous', 'tired'];
// Default VRM expression of each emotion.
export const FACE = { joy: 'happy', laugh: 'happy', excited: 'happy', surprised: 'surprised', shy: 'relaxed', proud: 'happy', think: 'neutral', sad: 'sad', upset: 'angry', nervous: 'surprised', tired: 'relaxed' };

const W = {
  laugh: ['haha', 'hihi', 'hehe', 'mdr', 'lol', 'ptdr', 'jaja', '笑', '哈哈', 'rire', 'je ris', 'trop drôle', 'hilarant', 'funny', 'hilarious', '😂', '🤣', '😆', '😹',
    'ahah', 'ahahah', 'che ridere', 'troppo divertente', 'zum lachen', 'lustig', 'kkkk', 'rsrs', 'engraçado', 'ㅋㅋ', 'ㅎㅎ', '웃겨'],
  joy: ['super', 'génial', 'genial', 'chouette', 'trop bien', 'content', 'contente', 'heureux', 'heureuse', 'ravie', 'ravi', 'adore', 'j’adore', "j'adore", 'merci', 'bravo', 'yay', 'great', 'awesome', 'happy', 'glad', 'love it', 'thank', 'genial', 'feliz', 'gracias', 'いいね', '嬉しい', 'ありがとう', '开心', '谢谢', '太好了', '😊', '😄', '😁', '🥰', '☺', '💖', '❤', '✨',
    'fantastico', 'grazie', 'felice', 'bravissimo', 'che bello', 'toll', 'danke', 'schön', 'freut mich', 'glücklich', 'ótimo', 'obrigado', 'obrigada', 'que bom', 'adorei', '고마워', '감사', '기뻐', '행복', '최고'],
  excited: ['waouh', 'wow', 'incroyable', 'trop fort', 'excitée', 'excité', 'hâte', 'vas-y', 'allez', 'go go', "let's go", 'amazing', 'excited', 'can’t wait', 'increíble', 'すごい', '太棒', '🤩', '🎉', '🔥', '🥳',
    'incredibile', 'non vedo l’ora', 'forza', 'unglaublich', 'wahnsinn', 'krass', 'los geht', 'incrível', 'mal posso esperar', 'vamos lá', '대박', '신난다', '신나', '기대돼'],
  surprised: ['quoi ?', 'sérieux', 'serieux', 'vraiment ?', 'pas possible', 'oh !', 'ah bon', 'what?', 'really?', 'no way', 'oh my', 'en serio', 'えっ', '本当', '真的吗', '😮', '😲', '😯', '🙀', '😱',
    'davvero?', 'sul serio', 'non ci credo', 'ma dai', 'echt?', 'wirklich?', 'im ernst', 'sério?', 'mentira', 'nossa', '진짜?', '정말?', '헐'],
  shy: ['rougis', 'rougir', 'gênée', 'gêné', 'timide', 'arrête', 'chut', 'oh toi', 'embarrass', 'blush', 'shy', 'vergüenza', '恥ずかしい', '害羞', '😳', '🙈', '☺️',
    'arrossisco', 'arrossire', 'imbarazzo', 'imbarazzata', 'timida', 'smettila', 'verlegen', 'schüchtern', 'peinlich', 'errötet', 'vergonha', 'tímida', 'sem graça', '부끄러', '쑥스러', '창피'],
  proud: ['fière', 'fier', 'évidemment', 'bien sûr', 'comme prévu', 'je te l’avais dit', 'proud', 'of course', 'told you', 'orgullosa', '当然', '😎', '💪',
    'orgogliosa', 'ovviamente', 'te l’avevo detto', 'stolz', 'natürlich', 'hab’s dir ja gesagt', 'orgulhosa', 'com certeza', 'eu te avisei', '당연하지', '뿌듯', '자랑스'],
  think: ['hmm', 'hum', 'voyons', 'je pense', 'peut-être', 'réfléchir', 'je me demande', 'let me think', 'maybe', 'i wonder', 'quizás', 'うーん', '嗯', '🤔',
    'vediamo', 'mi chiedo', 'forse', 'lass mich überlegen', 'vielleicht', 'ich frage mich', 'deixa eu pensar', 'talvez', 'será que', '글쎄', '아마', '생각해'],
  sad: ['triste', 'dommage', 'désolée', 'désolé', 'snif', 'pleure', 'me manque', 'sad', 'sorry', 'miss you', 'unfortunately', 'lo siento', 'triste', '悲しい', 'ごめん', '难过', '😢', '😭', '😞', '💔', '🥺',
    'peccato', 'mi dispiace', 'mi manchi', 'piango', 'traurig', 'schade', 'tut mir leid', 'vermisse', 'que pena', 'desculpa', 'saudade', 'chorando', '슬퍼', '미안', '아쉽', '보고 싶'],
  upset: ['énervée', 'énervé', 'agacée', 'fâchée', 'fâché', 'pas content', 'grr', 'tsk', 'ça suffit', 'laisse-moi finir', 'hmpf', 'angry', 'annoyed', 'stop it', 'enfadada', 'むかつく', '生气', '😠', '😡', '😤', '💢',
    'arrabbiata', 'arrabbiato', 'infastidita', 'uffa', 'basta così', 'lasciami finire', 'wütend', 'genervt', 'es reicht', 'lass mich ausreden', 'irritada', 'que raiva', 'já chega', 'deixa eu terminar', '화나', '화났', '짜증', '그만해'],
  nervous: ['inquiète', 'inquiet', 'peur', 'attention', 'stress', 'oh non', 'aïe', 'worried', 'scared', 'careful', 'oh no', 'miedo', 'こわい', '害怕', '😰', '😨', '😬', '😟',
    'preoccupata', 'preoccupato', 'paura', 'attenzione', 'sorge', 'angst', 'vorsicht', 'oh nein', 'preocupada', 'medo', 'cuidado', 'ah, não', '걱정', '무서', '조심', '어떡해'],
  tired: ['fatiguée', 'fatigué', 'sommeil', 'dodo', 'bâille', 'épuisée', 'tired', 'sleepy', 'yawn', 'cansada', '眠い', '困', '😴', '🥱', '😪',
    'stanca', 'stanco', 'sonno', 'sbadiglio', 'müde', 'erschöpft', 'gähn', 'cansado', 'sonolenta', 'bocejo', '졸려', '피곤', '하품'],
};

const norm = s => String(s ?? '').toLowerCase().replace(/[’`]/g, '’');

// Score per emotion: words and emojis (+2), repetitions and punctuation (bonus).
export function detectEmotion(text, { minScore = 2 } = {}) {
  const s = norm(text);
  if (!s.trim()) return null;
  const score = Object.fromEntries(EMOTIONS.map(e => [e, 0]));
  for (const [e, words] of Object.entries(W)) for (const w of words) {
    const k = norm(w);
    let i = s.indexOf(k);
    while (i >= 0) {
      // Latin words: whole ones ("super" yes, "superposé" no).
      const latin = /^[a-zß-ÿ’' -]+$/i.test(k);
      const okBefore = !latin || i === 0 || !/[a-zß-ÿ]/i.test(s[i - 1]);
      const okAfter = !latin || i + k.length >= s.length || !/[a-zß-ÿ]/i.test(s[i + k.length]);
      if (okBefore && okAfter) score[e] += 2;
      i = s.indexOf(k, i + k.length);
    }
  }
  const bangs = (s.match(/!/g) ?? []).length;
  const asks = (s.match(/\?/g) ?? []).length;
  if (/!{2,}|\?!|!\?/.test(s)) { score.excited += 1; score.surprised += 1; }
  if (bangs && score.joy) score.joy += 1;
  if (/\.\.\.|…/.test(s)) { score.think += 0.5; score.sad += 0.3; }
  if (asks >= 2 && !score.surprised) score.think += 0.5;
  // "pas content", "nicht glücklich": negation turns joy around.
  if (/(?<![a-zß-ÿ])(pas|not|no|jamais|non|nicht|não)\s+(très\s+|molto\s+|sehr\s+|muito\s+)?(content|contente|génial|super|happy|great|contento|contenta|felice|froh|glücklich|feliz)(?![a-zß-ÿ])/.test(s)) { score.joy = 0; score.upset += 2; }
  let best = null;
  for (const e of EMOTIONS) if (score[e] >= minScore && (!best || score[e] > best.score)) best = { emotion: e, score: score[e] };
  return best;
}

// Answer of a small local model (Ollama) → known emotion, or null.
export function parseModelEmotion(reply) {
  const s = norm(reply);
  return EMOTIONS.find(e => new RegExp(`\\b${e}\\b`).test(s)) ?? null;
}
