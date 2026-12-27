// Translates a French Markdown document with Ollama, section by section.
//   node scripts/translate-doc.mjs release-src/description.fr.md en ja zh-CN es
// Writes description.<language>.md next to the source file.
import fs from 'node:fs';

const [src, ...langs] = process.argv.slice(2);
const MODEL = process.env.OLLAMA_MODEL || 'qwen3.6:latest';
const NAMES = { en: 'English', ja: 'Japanese', 'zh-CN': 'Simplified Chinese', es: 'Spanish (addressing the reader with "tú")', it: 'Italian', de: 'German (addressing the reader with "du")', pt: 'Brazilian Portuguese', ko: 'Korean' };

const text = fs.readFileSync(src, 'utf8');
// Sections: split before each level-2 heading.
const sections = text.split(/\n(?=## )/);

async function translate(part, lang) {
  const r = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    body: JSON.stringify({
      model: MODEL, stream: false, think: false, keep_alive: '30m', options: { temperature: 0.2, num_ctx: 16384 },
      messages: [
        {
          role: 'system',
          content: `Translate this French Markdown section of a store page for "Codie Wallpaper" (a Windows app showing a CODE27 AI companion character as an animated 3D wallpaper) into ${NAMES[lang]}.
Keep the Markdown structure exactly (headings, lists, bold, blockquotes, inline code, emojis). Never translate: Codie Wallpaper, CODE27, Pod, Twitch, OBS, VRM, Mixamo, CodieHub, Windows, keyboard shortcuts, file names and extensions.
Write natural, appealing marketing text for a gaming/anime community. Output only the translated Markdown, nothing else.`,
        },
        { role: 'user', content: part },
      ],
    }),
  });
  if (!r.ok) throw new Error(`Ollama ${r.status}`);
  return (await r.json()).message.content.trim();
}

for (const lang of langs) {
  const out = [];
  for (const s of sections) out.push(await translate(s, lang));
  const dest = src.replace(/\.fr\.md$/, `.${lang}.md`);
  fs.writeFileSync(dest, `${out.join('\n\n')}\n`);
  console.log(dest);
}
