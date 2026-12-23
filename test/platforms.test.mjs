import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeVideoId, YouTubeChat } from '../src/main/platforms.mjs';
import { eventKey } from '../src/shared/stream-events.mjs';
import { toolsFor } from '../src/main/chat.mjs';

test('adresse d’un live YouTube', () => {
  assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('https://youtube.com/live/dQw4w9WgXcQ?si=x'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeVideoId('pas une adresse'), null);
});

test('messages YouTube : format commun, Super Chat = remerciement', () => {
  const got = [];
  const yt = new YouTubeChat({ key: 'k', video: 'x', onMessage: m => got.push(m) });
  yt.emit({ id: '1', snippet: { type: 'textMessageEvent', displayMessage: 'salut <3' }, authorDetails: { displayName: 'Viewer', channelId: 'c1', isChatModerator: true } });
  yt.emit({ id: '2', snippet: { type: 'superChatEvent', superChatDetails: { amountMicros: 5000000, amountDisplayString: '5,00 €', userComment: 'go' } }, authorDetails: { displayName: 'Fan', channelId: 'c2' } });
  assert.equal(got[0].kind, 'msg');
  assert.equal(got[0].platform, 'youtube');
  assert.equal(got[0].roles.mod, true);
  assert.equal(eventKey(got[1]), 'superchat');
  assert.equal(got[1].count, 5);
});

test('les plateformes passent par la file du stream : jamais d’outil', () => {
  // ScreenShare envoie tous les messages de plateforme avec la source « twitch ».
  assert.equal(toolsFor({ source: 'twitch' }), 'none');
});
