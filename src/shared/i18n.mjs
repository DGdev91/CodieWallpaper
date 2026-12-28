// Translations. The source text (French) is the key: t('Discussion') returns the
// translation of the chosen language, or the French one if there is none.
// Variables are written {name}: t('{n} messages', { n: 3 }).
// The dictionaries are in src/locales/<language>.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LANGUAGES = [
  { code: 'fr', name: 'Français' },
  { code: 'en', name: 'English' },
  { code: 'ja', name: '日本語' },
  { code: 'zh-CN', name: '简体中文' },
  { code: 'es', name: 'Español' },
  { code: 'it', name: 'Italiano' },
  { code: 'de', name: 'Deutsch' },
  { code: 'pt', name: 'Português' },
  { code: 'ko', name: '한국어' },
];
const CODES = LANGUAGES.map(l => l.code);
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'locales');

let lang = 'fr';
let dict = {};

// 'auto': Windows language, otherwise English.
export function resolveLanguage(pref, systemLocale = 'en') {
  if (CODES.includes(pref)) return pref;
  const sys = String(systemLocale || 'en');
  if (/^zh/i.test(sys)) return 'zh-CN';
  const base = sys.split(/[-_]/)[0].toLowerCase();
  return CODES.includes(base) ? base : 'en';
}

export function loadDictionary(code) {
  if (code === 'fr') return {};
  try { return JSON.parse(fs.readFileSync(path.join(DIR, `${code}.json`), 'utf8')); } catch { return {}; }
}

export function setLanguage(code) {
  lang = CODES.includes(code) ? code : 'en';
  dict = loadDictionary(lang);
  return lang;
}
export const getLanguage = () => lang;
export const getDictionary = () => dict;

export function format(s, vars) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m)) : s;
}
export function t(s, vars) { return format(dict[s] || s, vars); }
// Singular / plural: tn(n, '{n} message', '{n} messages').
export function tn(n, one, many, vars = {}) { return t(Math.abs(n) > 1 ? many : one, { n, ...vars }); }
