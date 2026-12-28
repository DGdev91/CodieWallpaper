import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveLanguage, setLanguage, t, tn } from '../src/shared/i18n.mjs';

test('resolveLanguage choisit la langue de Windows, sinon l’anglais', () => {
  assert.equal(resolveLanguage('auto', 'fr-CA'), 'fr');
  assert.equal(resolveLanguage('auto', 'ja-JP'), 'ja');
  assert.equal(resolveLanguage('auto', 'zh-TW'), 'zh-CN');
  assert.equal(resolveLanguage('auto', 'ru-RU'), 'en');
  assert.equal(resolveLanguage('es', 'fr-FR'), 'es');
});

test('t et tn traduisent et remplacent les variables', () => {
  setLanguage('fr');
  assert.equal(t('Tenue {n}', { n: 2 }), 'Tenue 2');
  assert.equal(tn(1, '{n} message', '{n} messages'), '1 message');
  assert.equal(tn(3, '{n} message', '{n} messages'), '3 messages');
  setLanguage('en');
  assert.notEqual(t('Discussion'), 'Discussion');
});

test('chaque dictionnaire couvre les phrases et garde les variables', () => {
  const source = JSON.parse(fs.readFileSync('src/locales/_source.json', 'utf8'));
  const vars = s => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const lang of ['en', 'ja', 'zh-CN', 'es', 'it', 'de', 'pt', 'ko']) {
    const d = JSON.parse(fs.readFileSync(`src/locales/${lang}.json`, 'utf8'));
    const missing = source.filter(k => !d[k]);
    assert.ok(missing.length <= 5, `${lang} : ${missing.length} phrases manquantes`);
    for (const [k, v] of Object.entries(d)) assert.equal(vars(v), vars(k), `${lang} : ${k}`);
  }
});
