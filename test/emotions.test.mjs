import test from 'node:test';
import assert from 'node:assert/strict';
import { detectEmotion, parseModelEmotion, FACE, EMOTIONS } from '../src/shared/emotions.mjs';

const e = s => detectEmotion(s)?.emotion ?? null;

test('émotions courantes, plusieurs langues', () => {
  assert.equal(e('Hahaha, trop drôle ! 😂'), 'laugh');
  assert.equal(e('Merci, c’est génial ! 😊'), 'joy');
  assert.equal(e('Waouh, incroyable !! 🎉'), 'excited');
  assert.equal(e('Quoi ? Sérieux ? 😮'), 'surprised');
  assert.equal(e('Arrête, je rougis… 😳'), 'shy');
  assert.equal(e('Oh non, attention au boss, j’ai peur 😰'), 'nervous');
  assert.equal(e('Je suis désolée, c’est triste 😢'), 'sad');
  assert.equal(e('Grr, laisse-moi finir ! 😤'), 'upset');
  assert.equal(e('Hmm, je me demande… 🤔'), 'think');
  assert.equal(e('Je suis fatiguée, dodo 😴'), 'tired');
  assert.equal(e('Thank you, that is awesome!'), 'joy');
  assert.equal(e('ありがとう、嬉しい！'), 'joy');
});

test('neutre et pièges', () => {
  assert.equal(e('Il est dix heures quatorze.'), null);
  assert.equal(e('Les calques superposés'), null); // "super" inside another word
  assert.equal(e('Je ne suis pas contente du tout.'), 'upset');
  assert.equal(e(''), null);
});

test('réponse d’un modèle local et visages', () => {
  assert.equal(parseModelEmotion('Emotion: Surprised.'), 'surprised');
  assert.equal(parseModelEmotion('je ne sais pas'), null);
  for (const k of EMOTIONS) assert.ok(FACE[k]);
});

test('italien, allemand, portugais, coréen', () => {
  assert.equal(e('Grazie, è fantastico!'), 'joy');
  assert.equal(e('Uffa, lasciami finire!'), 'upset');
  assert.equal(e('Ich bin so müde… gähn'), 'tired');
  assert.equal(e('Ich weiß, tut mir leid.'), 'sad');
  assert.equal(e('Ich bin nicht glücklich.'), 'upset');
  assert.equal(e('Nossa, sério? Não acredito.'), 'surprised');
  assert.equal(e('Cuidado, estou com medo!'), 'nervous');
  assert.equal(e('ㅋㅋ 너무 웃겨'), 'laugh');
  assert.equal(e('걱정돼, 조심해'), 'nervous');
  assert.equal(e('Sono le dieci e un quarto.'), null);
});
