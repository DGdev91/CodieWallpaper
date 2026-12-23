# Codie Wallpaper 2.0.0

La 2.0 transforme Codie Wallpaper en centre de contrôle du Pod : réglages regroupés, micro du PC, compagnon de jeu, streaming multiplateforme, outils et intégrations. Les fonctions marquées **bêta** n'ont pas pu être essayées avec de vrais comptes : vos retours sont les bienvenus sur le Discord Codie.

## Réglages repensés
- **Une seule fenêtre, des pages par thème** (Tableau de bord, Connexion, Personnage, Fond d'écran, Animations, Voix, Micro, Compagnon de jeu, Streaming, Prompt Studio, Performances, Intégrations, Pod, Général).
- **Tableau de bord :** activité récente, souvenirs du personnage (cartes mémoire et journal du Pod).
- **Plusieurs Pods :** passer de l'un à l'autre, les renommer ou les oublier.

## Parler au personnage avec le micro du PC
- Modes **appuyer pour parler** (raccourci global, même en jeu), **basculer**, **mains libres** (détection de la voix) et **mot d'activation** (bêta).
- **Un simple clic suffit :** en « appuyer pour parler », un clic bref sur 🎙 (ou sur le raccourci) garde l'écoute ouverte jusqu'à ce que tu te taises. Un second clic envoie tout de suite.
- **Micro ouvert seulement quand elle écoute :** en « appuyer pour parler », le micro s'ouvre à l'appui et se referme quelques secondes après. Windows ne l'affiche plus « en cours d'utilisation » pour rien.
- **Reprise de phrase :** si tu reprends la parole pendant qu'elle réfléchit encore, ses deux morceaux de phrase partent ensemble au lieu d'un envoi trop tôt, comme sur le Pod.
- Ce que tu dis s'affiche dans la discussion. Si tu lui coupes la parole : elle s'arrête, finit sa phrase ou attend, au choix.

- **Pause des commentaires :** Ctrl+Alt+P (même en jeu), le menu de l'icône ou un nouveau clic sur le mode du tableau de bord. Elle se tait d'elle-même (le commentaire en cours est coupé) mais te répond toujours.
- **Mémoire de la conversation :** pendant un jeu, option « Se souvenir des échanges » (historique de la discussion du Pod, sans sa mémoire à long terme). Sinon, et toujours pendant un stream, la discussion passe d'elle-même en « conversation hors mémoire » : le Pod ne retient rien, les échanges restent sur le PC, chiffrés, en texte. Elle garde quand même le fil : les derniers échanges lui sont rappelés (au micro, seulement tes paroles et ses réponses à toi ; un message qui rappelle un commentaire de jeu ou de stream part sans outils).

## Réactions et émotions
- Le visage du personnage réagit aux émotions de ses réponses (joie, surprise, gêne, tristesse, colère…), avec un essai depuis la page Animations. Le sélecteur d'animations gère maintenant des centaines d'animations (recherche, filtres, sélection multiple).

## Compagnon de jeu
- **Profils de jeu :** détectés par le programme au premier plan, avec un rôle pour le personnage, des objectifs, et les applications à lancer (et fermer) avec le jeu.
- **Commentaires automatiques** sur la fenêtre du jeu quand l'image change vraiment, **rappel de pause**, et Ctrl+Alt+G pour qu'elle regarde le jeu tout de suite.
- **Outil « regarder le jeu » pour le Pod :** demande-lui « regarde mon jeu » et elle répond sur ce qu'elle voit.

## Streaming
- **Live gaming :** mélange jeu et chat, priorités, attente maximale, silence pendant les moments intenses. Si tu l'interromps trop souvent, elle finit par le faire remarquer.
- **Ne pas couper un remerciement :** en option, ce que tu dis au micro attend la fin d’un remerciement ou d’une rafale au lieu de l’interrompre.
- **Remerciements :** abonnements, abonnements offerts, bits, raids, Super Chat… avec un seuil par type (ignorer un seul abonnement offert, réagir dès 5), regroupement des rafales et phrase personnalisable.
- **Règles du chat :** répondre seulement quand on la nomme, seulement aux commandes, en choisissant librement, seulement au streamer, ou écouter sans répondre ; délai, priorité au streamer, interventions spontanées.
- **Plateformes (bêta) :** compte bot Twitch pour répondre par écrit dans le chat (interrupteur de sécurité « réponses publiques »), chat YouTube d'un live, chat Kick, et Streamer.bot (qui relaie aussi TikTok LIVE).
- **Source OBS « personnage seul »** sur fond transparent, et **pause automatique** du fond d'écran (plein écran, fenêtre qui le couvre, batterie, charge du GPU, applications choisies), pour toutes les cartes graphiques.

## Prompt Studio et réglages du Pod
- **Prompt Studio :** consigne générale, consignes en privé et en live, rôle du jeu en cours, aperçu de ce que reçoit le Pod.
- **Page Pod :** profils d'IA (ajout, test, choix par fonction), « à propos de moi », langue, comportement proactif complet, alarmes et rappels, mémos, écran et luminosité.
- **Lumières du Pod :** projets avec aperçus, application en un clic, réactions lumineuses pendant un live, et un **éditeur de lumières** (segments, calques, aperçu en direct sur le Pod). Un serveur MCP `codie-lights` permet aussi de les créer avec Claude.

## Intégrations (outils pour le Pod)
- **Serveurs MCP (bêta) :** branche un programme local ou un service web ; choisis outil par outil ce que le Pod peut utiliser (autorisé, demander d'abord, masqué). **Coller une configuration** telle que la donne l'outil (JSON de Claude, Cursor ou VS Code, TOML de Codex, ligne `claude mcp add`, ou une adresse), **test avant l'enregistrement**, **connexion par compte** pour les services en ligne (le navigateur s'ouvre, rien à installer : par exemple Jira et Confluence d'Atlassian), avertissement si Node.js ou uv manque, import depuis Claude Desktop, et suggestion d'un **navigateur web pilotable (Playwright)** quand Chrome, Edge ou Brave est installé. Clés, variables et jetons restent chiffrés sur ce PC.
- **Agents de code (bêta) :** dis « demande à Claude, … », « demande à Codex, … » ou « sur l’ordinateur, … » pour confier une tâche à Claude Code ou Codex dans un dossier autorisé ; chaque tâche est confirmée sur le PC, le résultat est annoncé par le Pod. Si le plugin officiel est en ligne, il garde la main.
- **Règle de sécurité non désactivable :** un message de chat, un événement de stream, une capture du jeu ou de l'écran, une image ne peuvent jamais déclencher un outil. Après un tel contenu, les outils restent bloqués au moins 10 minutes ; pendant un live, serveurs MCP et agents sont hors ligne ; après la lecture d'un mail ou d'une page, toute action est confirmée sur le PC.

## Divers
- Traductions mises à jour (anglais, japonais, chinois, espagnol).
