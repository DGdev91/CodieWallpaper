# Guide de publication : Codie Wallpaper 2.0.0

Ce dossier contient tout ce qu’il faut pour publier l’application sur CodieHub et sur le Discord de Codie.

## Contenu

| Élément | Rôle |
| --- | --- |
| `Codie-Wallpaper-Setup-2.0.0.zip` | L’installateur Windows (64 bits), `Codie-Wallpaper-Setup-2.0.0.exe`, dans un .zip. C’est le fichier à proposer au téléchargement. |
| `textes/<langue>/description-codiehub.md` | La description complète de l’application, pour la page CodieHub (fr, en, ja, zh-CN, es). |
| `textes/<langue>/annonce-discord.md` | Un message court d’annonce pour le Discord. |
| `textes/<langue>/changelog-<version>.md` | Les nouveautés de chaque version, pour la fiche produit (fr, en). |
| `captures/<langue>/` | Les captures d’écran de chaque interface, dans chaque langue (réglages, discussion, personnage, mode streaming, éditeur de scène, fonds d’écran). |
| `scenes/*.codiescene` | Quatre scènes d’exemple à partager : elles sont aussi installées automatiquement avec l’application. |
| `banniere/` | La bannière de présentation 1920 × 1080, dans les 5 langues (PNG et JPG). Le dossier `source/` permet de modifier le texte (`banner.html`) et de la régénérer (`npx electron render.cjs <dossier source> [dossier de sortie]` : les 5 langues, ou une seule avec `LANG_BANNER=fr`). |
| `icone/` | L’icône de l’application (PNG 1024 px et ICO). |
| `licences/` | La licence MIT de l’application et les licences des bibliothèques incluses. |
| `codie-wallpaper-2.0.0-source.zip` | Le code source complet (pour GitHub, ou pour qui veut contribuer). |
| `SHA256SUMS-2.0.0.txt` | Les empreintes des fichiers de la version, pour vérifier un téléchargement. |

Les fichiers des versions précédentes (1.0.1, 1.1.0, 1.1.1…) restent dans le dossier : le script de publication ne supprime rien.

## Captures conseillées pour la page

0. `banniere/banniere-<langue>.jpg` : la bannière, en image d’en-tête.
1. `31-wallpaper-1.jpg`, `33-wallpaper-3.jpg`, `34-wallpaper-4.jpg` : rendus plein écran (image principale).
2. `21-scene-editor-1.png` : l’éditeur de scène avec son aperçu.
3. `03-chat.png` et `04-chat-character-outfit.png` : la discussion et le choix du personnage.
4. `05-streaming-mode.png` : le mode streaming (écran + Twitch).
5. `08-character-outfits.png`, `10-character-voice.png`, `12-character-memory.png` : la configuration du personnage.
6. `01-settings.png` : les réglages.

Les captures utilisent **Lilya**, le personnage par défaut de CODE27, et des conversations fictives (mode démo) : aucune donnée personnelle et aucun modèle sous licence d’un tiers n’y apparaît. Les arrière-plans des scènes ont été générés localement avec ComfyUI (Qwen-Image) pour l’application.

## Avant de publier

- [ ] **Nom d’auteur** : la licence et l’application indiquent « Codie Wallpaper contributors ». Remplace-le par ton pseudo si tu veux être crédité (fichiers `LICENSE` et `package.json`, champ `author`), puis reconstruis avec `npm run dist`.
- [ ] **Lien de téléchargement** : complète la ligne « Téléchargement » de l’annonce Discord.
- [ ] **SmartScreen** : l’installateur n’est pas signé. Windows affichera « Windows a protégé votre ordinateur » : il faut cliquer sur *Informations complémentaires › Exécuter quand même*. Mentionne-le dans la description, ou fais signer l’installateur (certificat de signature de code) pour supprimer l’avertissement.
- [ ] **Traductions** : elles ont été faites automatiquement (Ollama, qwen3.6). Si des membres de la communauté parlent japonais, chinois ou espagnol, une relecture est bienvenue : les fichiers sont `src/locales/<langue>.json` (texte français → traduction).
- [ ] **Avertissement** : garde la mention « application non officielle » et le rappel de ne partager que du contenu qu’on a le droit de diffuser.

## Reconstruire après une modification

```
npm install
npm run i18n      # nouvelles phrases → traductions (Ollama doit tourner)
npm test
npm run dist      # crée dist/Codie-Wallpaper-Setup-<version>.exe
node scripts/make-release.mjs <dossier des captures>
```

Les captures se refont en mode démo (fenêtres cachées, rien ne s’affiche sur le bureau) :

```
set CODIE_WALLPAPER_HOME=<dossier de démo>
set CODIE_WP_DEMO=<dossier du modèle Lilya extrait du zip>
set CODIE_WP_SHOTS=<dossier de sortie>
npx electron .
python scripts/compose-shots.py <dossier de sortie> <captures composées>
```
