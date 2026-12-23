// Émotion d'une réponse, devinée sur le PC (mots, émojis, ponctuation), pour
// l'expression du visage. Mêmes émotions que la page Animations.
// Renvoie { emotion, score } ou null (neutre). Langues : fr, en, es, ja, zh.

export const EMOTIONS = ['joy', 'laugh', 'excited', 'surprised', 'shy', 'proud', 'think', 'sad', 'upset', 'nervous', 'tired'];
// Expression VRM par défaut de chaque émotion.
export const FACE = { joy: 'happy', laugh: 'happy', excited: 'happy', surprised: 'surprised', shy: 'relaxed', proud: 'happy', think: 'neutral', sad: 'sad', upset: 'angry', nervous: 'surprised', tired: 'relaxed' };

const W = {
  laugh: ['haha', 'hihi', 'hehe', 'mdr', 'lol', 'ptdr', 'jaja', '笑', '哈哈', 'rire', 'je ris', 'trop drôle', 'hilarant', 'funny', 'hilarious', '😂', '🤣', '😆', '😹'],
  joy: ['super', 'génial', 'genial', 'chouette', 'trop bien', 'content', 'contente', 'heureux', 'heureuse', 'ravie', 'ravi', 'adore', 'j’adore', "j'adore", 'merci', 'bravo', 'yay', 'great', 'awesome', 'happy', 'glad', 'love it', 'thank', 'genial', 'feliz', 'gracias', 'いいね', '嬉しい', 'ありがとう', '开心', '谢谢', '太好了', '😊', '😄', '😁', '🥰', '☺', '💖', '❤', '✨'],
  excited: ['waouh', 'wow', 'incroyable', 'trop fort', 'excitée', 'excité', 'hâte', 'vas-y', 'allez', 'go go', "let's go", 'amazing', 'excited', 'can’t wait', 'increíble', 'すごい', '太棒', '🤩', '🎉', '🔥', '🥳'],
  surprised: ['quoi ?', 'sérieux', 'serieux', 'vraiment ?', 'pas possible', 'oh !', 'ah bon', 'what?', 'really?', 'no way', 'oh my', 'en serio', 'えっ', '本当', '真的吗', '😮', '😲', '😯', '🙀', '😱'],
  shy: ['rougis', 'rougir', 'gênée', 'gêné', 'timide', 'arrête', 'chut', 'oh toi', 'embarrass', 'blush', 'shy', 'vergüenza', '恥ずかしい', '害羞', '😳', '🙈', '☺️'],
  proud: ['fière', 'fier', 'évidemment', 'bien sûr', 'comme prévu', 'je te l’avais dit', 'proud', 'of course', 'told you', 'orgullosa', '当然', '😎', '💪'],
  think: ['hmm', 'hum', 'voyons', 'je pense', 'peut-être', 'réfléchir', 'je me demande', 'let me think', 'maybe', 'i wonder', 'quizás', 'うーん', '嗯', '🤔'],
  sad: ['triste', 'dommage', 'désolée', 'désolé', 'snif', 'pleure', 'me manque', 'sad', 'sorry', 'miss you', 'unfortunately', 'lo siento', 'triste', '悲しい', 'ごめん', '难过', '😢', '😭', '😞', '💔', '🥺'],
  upset: ['énervée', 'énervé', 'agacée', 'fâchée', 'fâché', 'pas content', 'grr', 'tsk', 'ça suffit', 'laisse-moi finir', 'hmpf', 'angry', 'annoyed', 'stop it', 'enfadada', 'むかつく', '生气', '😠', '😡', '😤', '💢'],
  nervous: ['inquiète', 'inquiet', 'peur', 'attention', 'stress', 'oh non', 'aïe', 'worried', 'scared', 'careful', 'oh no', 'miedo', 'こわい', '害怕', '😰', '😨', '😬', '😟'],
  tired: ['fatiguée', 'fatigué', 'sommeil', 'dodo', 'bâille', 'épuisée', 'tired', 'sleepy', 'yawn', 'cansada', '眠い', '困', '😴', '🥱', '😪'],
};

const norm = s => String(s ?? '').toLowerCase().replace(/[’`]/g, '’');

// Score par émotion : mots et émojis (+2), répétitions et ponctuation (bonus).
export function detectEmotion(text, { minScore = 2 } = {}) {
  const s = norm(text);
  if (!s.trim()) return null;
  const score = Object.fromEntries(EMOTIONS.map(e => [e, 0]));
  for (const [e, words] of Object.entries(W)) for (const w of words) {
    const k = norm(w);
    let i = s.indexOf(k);
    while (i >= 0) {
      // Mots latins : entiers (« super » oui, « superposé » non).
      const latin = /^[a-zà-ÿ’' -]+$/i.test(k);
      const okBefore = !latin || i === 0 || !/[a-zà-ÿ]/i.test(s[i - 1]);
      const okAfter = !latin || i + k.length >= s.length || !/[a-zà-ÿ]/i.test(s[i + k.length]);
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
  // « pas content », « pas génial » : la négation retourne la joie.
  if (/\b(pas|not|no|jamais)\s+(très\s+)?(content|contente|génial|super|happy|great)\b/.test(s)) { score.joy = 0; score.upset += 2; }
  let best = null;
  for (const e of EMOTIONS) if (score[e] >= minScore && (!best || score[e] > best.score)) best = { emotion: e, score: score[e] };
  return best;
}

// Réponse d'un petit modèle local (Ollama) → émotion connue, ou null.
export function parseModelEmotion(reply) {
  const s = norm(reply);
  return EMOTIONS.find(e => new RegExp(`\\b${e}\\b`).test(s)) ?? null;
}
