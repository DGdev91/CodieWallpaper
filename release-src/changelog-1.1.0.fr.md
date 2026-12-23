# Codie Wallpaper 1.1.0

## Nouveau : Studio d'animation intégré
- Crée et retouche des animations sur ton propre personnage, directement dans l'app : menu de l'icône de la barre des tâches › « Studio d'animation… », ou Réglages › Animations.
- Pose en IK (mains, pieds, hanches) ou os par os, avec des préréglages de mains (poing, V, cœur, pointer…), des expressions du visage et la capture de pose depuis la webcam ou une vidéo.
- Envoi en un clic vers le fond d'écran, ou export en `.vrma`.
- **Import MMD :** les fichiers de mouvement `.vmd` (MikuMikuDance) sont convertis automatiquement vers le squelette VRM, avec l'IK des jambes et les expressions. L'import `.vrma` et `.fbx` (Mixamo) reste possible.
- **Respiration automatique :** le torse se bombe à chaque inspiration. Intensité et rythme réglables. Les respirations sont réparties de façon égale sur l'animation, qui se termine sur sa pose de départ. Le mouvement est ajouté à la lecture et à l'export, sans créer de clés.
- **Boucle :** une clé fantôme sur la dernière image montre qu'elle reprend la première. La modifier modifie le début.
- **Son de référence :** importe un mp3, wav, ogg… pour caler ton animation sur la musique. Le son joue pendant la lecture et sa forme d'onde s'affiche derrière la timeline. Il n'est pas exporté.
- **Timeline zoomable et navigable :** molette, raccourcis et barre de défilement.
- Barre d'outils simplifiée : menus Respiration, Audio et Outils.

## Nouveau : premier démarrage plus simple
- Un fond d'écran par défaut est fourni dès l'installation.
- Une fenêtre « Choisis ton personnage » s'ouvre au premier démarrage, une fois le Pod connecté.

## Langues
- L'interface, y compris le studio, est disponible en anglais, japonais, chinois simplifié et espagnol.

## Corrections
- **Windows 10 :** le fond et le personnage ne s'affichaient pas, et une erreur « Object has been destroyed » apparaissait à la fermeture.
- **Mode sombre :** les listes déroulantes avaient un fond blanc avec un texte clair, illisible.
- **Studio :** les articulations des doigts se décalaient du modèle quand la respiration était active.
