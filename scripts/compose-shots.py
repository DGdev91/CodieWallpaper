# Assemble les captures pour la publication :
#  - insère l'aperçu (vue intégrée) dans les captures de l'éditeur de scène ;
#  - copie les captures dans release/screenshots/<langue>/ avec des noms clairs.
#   python scripts/compose-shots.py <dossier des captures> <dossier de sortie>
import json, os, shutil, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
NAMES = {
    'settings-1': '01-settings', 'settings-2': '02-settings-animations-background',
    'chat': '03-chat', 'chat-character': '04-chat-character-outfit', 'chat-streaming': '05-streaming-mode',
    'character-info': '06-character-info', 'character-persona': '07-character-persona',
    'character-outfits': '08-character-outfits', 'character-anims': '09-character-animations',
    'character-voice': '10-character-voice', 'character-history': '11-character-history',
    'character-memory': '12-character-memory', 'character-diary': '13-character-diary',
}
for lang in sorted(os.listdir(src)):
    d = os.path.join(src, lang)
    if not os.path.isdir(d):
        continue
    out = os.path.join(dst, lang)
    os.makedirs(out, exist_ok=True)
    for k, v in NAMES.items():
        p = os.path.join(d, f'{k}.png')
        if os.path.exists(p):
            shutil.copy(p, os.path.join(out, f'{v}.png'))
    bounds = json.load(open(os.path.join(d, 'bounds.json'), encoding='utf8'))
    for i, sc in enumerate(bounds['scenes'], 1):
        slug = f'scene-{i}'
        ed = os.path.join(d, f'{slug}-editor.png')
        pv = os.path.join(d, f'{slug}-editor-preview.png')
        wp = os.path.join(d, f'{slug}-wallpaper.png')
        if os.path.exists(ed) and os.path.exists(pv):
            img = Image.open(ed).convert('RGB')
            b = bounds[slug]
            prev = Image.open(pv).convert('RGB').resize((round(b['width']), round(b['height'])), Image.LANCZOS)
            img.paste(prev, (round(b['x']), round(b['y'])))
            img.save(os.path.join(out, f'{20 + i:02d}-scene-editor-{i}.png'))
        if os.path.exists(wp):
            Image.open(wp).convert('RGB').save(os.path.join(out, f'{30 + i:02d}-wallpaper-{i}.jpg'), quality=92)
    print(lang, len(os.listdir(out)))
