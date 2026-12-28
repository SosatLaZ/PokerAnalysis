# Poker Analysis — la table de décision

Savoir si un coup se joue, au Texas Hold'em No Limit : ton **équité** contre la
range adverse, la **cote du pot**, et le **verdict** (suivre, se coucher, tapis).
Puis, après la session, **détecter** où part l'argent dans ton historique de mains.

## Installer l’application Windows x64

Clone ce dépôt avec Git, puis double-clique sur **Installer.cmd** à la racine.
Pour mettre à jour, ferme Poker Analysis, exécute `git pull` et relance le même fichier.
Windows doit disposer de WinGet et de .NET Framework 4.8. L’installation récupère
PowerShell 7 et WebView2 si nécessaire, vérifie le SDK WebView2 de Microsoft,
compile PokerAnalysis.exe et teste une main avant de créer les raccourcis.
Elle réutilise Ollama ou lance son installation via WinGet et télécharge
Qwen3-VL 2B Instruct si absent. Prévois plusieurs Go et une connexion Internet.

Dans **Écran → Modèle de vision local**, le bouton de vérification installe
`qwen3-vl:2b-instruct` si nécessaire et vérifie que le modèle accepte des images.
La variante standard `qwen3-vl:2b` est distincte et reste intacte.

L’application Windows embarque l’interface dans WebView2 et fonctionne sans
Chrome ni serveur Node. Les profils et historiques Windows sont séparés de
ceux du navigateur. La désinstallation depuis les paramètres Windows conserve
les données locales, Ollama et les modèles.

**Épingler** garde la fenêtre Windows au premier plan jusqu’au prochain clic ou à la fermeture.

**Twister direct sous Windows.** Dans Écran, partage de préférence la fenêtre du jeu.
Le lecteur repère une paire de cartes claires en bas et les cartes communes
au-dessus. Windows lit les textes français ou anglais dans la zone de jeu.
Il faut un pot, des jetons entiers et des boutons alignés. Les cartes superposées,
les sommes en devise ou en BB, les pots annexes et les dispositions non reconnues
peuvent empêcher le calcul. Deux lectures concordantes précèdent le conseil.
Le contrôle de mouvement écarte les changements pendant l’OCR. Ce filtre peut
aussi écarter des animations. Les tests Twister utilisent des images synthétiques.

La décision préflop spécialisée exige des blindes, une position, une profondeur
effective et une séquence de mises reconnues. Sinon, comparaison simple entre
payer et passer ou entre parole et mise. Si le nombre de joueurs est ambigu,
le choix doit concorder contre un et deux adversaires. La lecture des délais
par le liseré de siège est spécifique à Poker Master. Les temps de traitement
de l’image ne mesurent pas la réflexion d’un joueur.

**Twister en saisie rapide.** Choisis trois joueurs ou le duel, règle les blindes
et le tapis effectif, puis clique les cartes. En duel, la petite blinde a le bouton.
Le modèle préflop gère notamment l’ouverture, la défense, le limp et le tapis.
Après le flop, indique le pot incluant la mise et le prix à payer. Vérifie les
hypothèses de la première décision de rue. La stratégie utilise des heuristiques,
sans garantie de gain, et ne modélise pas les pots annexes.

**Poker Master solo à quatre sièges.** Choisis le mode local. Python embarqué
vérifie la segmentation des chiffres. Seul le mode avec pseudos IA envoie
les bandeaux à Ollama local. Vision IA pour une autre table transmet la surface
partagée à Ollama. Le second avis est distinct et facultatif. Il choisit des
points à examiner à partir de données structurées sans pseudo ni image.
Les chiffres affichés viennent toujours du calcul local.

Partage la fenêtre ou l’écran entier. Garde visibles le tapis, les trois sièges
adverses, les cartes blanches (au moins 56 pixels de large) et les boutons.
Deux images concordantes sont nécessaires. La forme du symbole distingue les quatre familles, même si les teintes changent. La lecture suppose une seule table, des jetons
entiers et la disposition de bureau. Un changement de thème, de zoom ou de
disposition peut empêcher la lecture ou provoquer une erreur. Vérifie le résumé.
Les scénarios à 12 % et 45 % servent à comparer les hypothèses de range.

**Autres interfaces, vision expérimentale.** Sur une GTX 1650 de 4 Go, une capture de test a pris
41 s au démarrage et le modèle a mal identifié les cartes et le tour. Les lectures
de plus de 15 s ne déclenchent aucun conseil. Vérifie les données ou utilise la
saisie manuelle. Le calcul d’équité et l’entraînement fonctionnent sans modèle.

### Lire le bilan après le partage

Dans **Écran**, le bouton unique de fin de main de Poker Master retire le conseil.
Le lecteur reste actif pour la distribution suivante. Le journal IndexedDB conserve les événements
sur cet appareil sans purge par ancienneté, sous réserve d’espace disponible.
L’aperçu actif conserve 500 événements récents. L’export reprend la session entière.
Les archives locales antérieures sont importées si elles existent. Les événements
déjà supprimés et les anciens liens anonymes ne peuvent pas être reconstitués.
Sous Mémoire, ouvre Historique et scores pour consulter les actions par pseudo
et par rue. Oublier un profil retire le lien avec son nom dans le format courant.
Supprimer un bilan efface les événements archivés de la session. Les agrégats
d’entraînement restent gérés séparément par les commandes des profils. **Exporter le rapport JSON** donne les cartes visibles, le pot, les
choix proposés, les scénarios, les délais et les observations adverses.
Les pseudonymes sont remplacés par des identifiants propres à chaque session.
Les dates et les cartes restent présentes. Aucun rapport n’est envoyé automatiquement.
Un conseil ne renseigne ni sur l’action réellement jouée ni sur le gain du joueur.

Le format automatique traite Poker Master solo comme une table libre.
Sur les autres interfaces, vérifie le format annoncé par le modèle.
Les profils sont séparés par format. Le cash game accepte un rake sans
plafond. En tournoi et en Twister, le calcul reste en jetons. La profondeur
saisie sert à signaler les situations de tapis court. Les paliers de gains,
les primes et l’ICM ne sont pas modélisés.

Sur Poker Master, corrige au besoin les trois pseudos dans l’ordre gauche,
haut, droite. Le chronomètre exige un changement de siège surligné puis
une action lisible sur la même rue. Une interruption de plus de 850 ms
annule la mesure. Chaque profil conserve les 300 dernières actions retenues,
au maximum une par rue et par main. Un worker estime les fréquences de
retrait, de parole ou suivi, et d’agression avec un lissage de Laplace.
Il faut 12 observations sur la rue pour afficher une tendance. Si 12 délais
atteignent la durée en cours, la fréquence est conditionnée sur ce groupe.
Le score rétrospectif utilise uniquement les observations antérieures à
chaque essai. Ces fréquences décrivent des actions visibles et ne donnent
pas la probabilité de bluff. Seule l’adaptation préflop après 20 observations
modifie les ranges du calcul d’équité.

## Ce que ça fait

| Outil | Question | Comment |
|---|---|---|
| **Entraînement** | « Est-ce que je joue bien, et est-ce que je fais n'importe quoi ? » | Une table Spin & Rush (3 joueurs, 500 jetons, blindes qui montent), tête-à-tête ou cash 6-max contre des bots à 4 profils. Chaque décision est chronométrée et jugée par les 4 profils : bon, choix de style, erreur, n'importe quoi. Bilan : score de discipline, temps de décision, style le plus proche, tilt. |
| **Suivre ou pas** | « Je paie 6 dans un pot de 12 avec A♥K♥ sur Q♥7♥2♣, c'est rentable ? » | Équité exacte (ou Monte-Carlo) contre une range, comparée à la cote du pot ; EV du call, rake et gains implicites compris. |
| **Tapis ou pas** | « 10 bb en petite blinde avec A7o, je pousse ? » | Probabilité que tout le monde se couche, équité quand on est suivi, espérance du tapis. Fait pour les tournois et les Twister. |
| **Suivi** | « Combien je gagne vraiment, où, et contre qui ? » | Comme PokerTracker : base de mains sans doublon, courbe de gains et d'all-in EV, résultats par jour, limite et position, filtres (cartes, position, tapis, abattage, adversaire…), rejeu coup par coup, stats de chaque adversaire. |
| **Analyse de session** | « Je perds parce que je joue mal ou parce que je n'ai pas de chance ? » | VPIP, PFR, agression, abattages, résultats par position ; fuites détectées ; chance sur les tapis (attendu contre réel) ; calls et abandons contraires à la cote. |

## Démarrer

```bash
npm test
npm run web              # la page sur http://localhost:8080 (ta base de mains est gardée dans data/)
node bin/poker.js aide   # la ligne de commande
```

### La page

`npm run web`, puis http://localhost:8080. Parmi les outils disponibles : *Suivre ou pas*,
*Tapis ou pas*, *Analyse de session*. Tout se recalcule dès qu'une carte ou un
montant change. Les modules ES ne se chargent pas en ouvrant `index.html`
directement depuis le disque : passe par le serveur.

### Version web et lecture de table

Lance `npm run web`, ouvre [Écran](http://localhost:8080/#ecran) dans Chrome ou Edge
et clique sur **Installer l’application**. Après le premier chargement, l’interface
peut démarrer depuis le cache. Relance le serveur pour les mises à jour et pour
accéder aux historiques du dossier data/. Hors connexion, Suivi utilise une base
distincte dans le navigateur. Garde le même navigateur, le même hôte et le même port.

1. Installe [Ollama](https://ollama.com/download), lance-le et exécute
   `ollama pull qwen3-vl:2b-instruct`. Le modèle nécessite plusieurs Go. Aucune clé API.
2. Clique sur **Partager mon écran**, choisis l’écran entier ou une fenêtre et
   laisse une seule table visible. Masque les informations privées. Utilise cette
   fonction uniquement pour l’entraînement ou si le règlement le permet.
3. Vérifie l’heure, les cartes, le pot et la mise. **Corriger** coupe le partage
   et ouvre le calculateur avec la range commune. Sortir de l’onglet coupe aussi le flux.

Chaque lecture envoie une image JPEG au modèle sur 127.0.0.1:11434. Aucun son,
aucune sauvegarde d’image par l’app. Une nouvelle lecture commence 1,5 s après
la précédente. Les images de plus de 15 s sont écartées. La vitesse dépend du PC.
Une lecture erronée ou un changement de tour peut rendre un conseil caduc.
Le moteur estime le call face au fold ou une mise de valeur face au check,
sans modéliser les relances, les pots annexes ou toutes les actions futures.

Les pseudos et compteurs restent dans le stockage local du navigateur. Les deux
cartes privées servent à distinguer les mains successives. Deux distributions
identiques peuvent se confondre. Les pseudos identiques entre salles aussi.
Seule la première action lisible par rue est comptée. La fraction de calls et
relances parmi les folds, calls et relances préflop observés sert à ajuster une
range en pourcentage après 20 observations, de 10 points au maximum. Cette
estimation partielle ne remplace pas le VPIP des historiques dans Suivi.
Décoche l’adaptation pour conserver la range saisie. Arrête le partage avant
d’effacer les profils pour éviter leur réapparition à la capture suivante.

### La ligne de commande

```bash
# Équité : un joueur est une main (« Ah Kh ») ou une range (« QQ+,AK », « 20% », « aléatoire »)
node bin/poker.js equite "Ah Kh" "QQ+,AK" --tableau "Qh 7h 2c"

# Suivre ou se coucher (le pot compte la mise adverse)
node bin/poker.js decision "Ah Kh" --contre "25%" --tableau "Qh 7h 2c" --pot 12 --a-suivre 6
node bin/poker.js decision "9h 8h" --contre "30%" --adversaires 2 --tableau "Ah 7h 2c" --pot 8 --a-suivre 4 --rake 0.05 --plafond-rake 3

# Tapis ou se coucher (petite blinde, 10 bb, contre une grosse blinde qui suit 25 % des mains)
node bin/poker.js tapis "A7o" --pot 1.5 --poste 0.5 --poste-adverse 1 --tapis 9.5 --tapis-adverse 19 --appel "25%"

# Détection sur un historique de mains
node bin/poker.js analyser exemples/session-exemple.txt
node bin/poker.js analyser mes-mains.txt --hero MonPseudo --range-adverse "25%" --json
```

## Le bot, quatre profils

| Profil | Risque | Caractère |
|---|---|---|
| Prudent | 1/4 | Ne met son tapis qu'avec le meilleur jeu ; exige 5 points d'équité au-dessus de la cote. |
| Solide | 2/4 | Régulier serré et agressif : peu de mains, jouées fort. |
| Agressif | 3/4 | Ouvre large, relance beaucoup, semi-bluffe ses tirages. |
| Sans peur | 4/4 | Croit à la fold equity, n'a jamais peur d'engager son tapis quand la cote est bonne, gros bluffs. |

Chaque bot ne voit que ce qu'un joueur voit : il estime la range de chaque
adversaire d'après ses actions, calcule son équité et décide selon ses seuils
(`src/strategie/`). Il explique chaque décision. Il ne joue que dans cet
outil : il ne se branche sur aucun logiciel de poker.

## La notation des ranges

| Écriture | Contenu |
|---|---|
| `AA`, `AKs`, `AKo`, `AK` | une classe (`AK` = assorties et dépareillées) |
| `77+` | 77, 88, …, AA |
| `A2s+`, `KTo+` | A2s à AKs ; KTo, KJo, KQo |
| `QQ-88`, `A5s-A2s` | un intervalle |
| `AhKh` | une combinaison précise |
| `15%` | les 15 % meilleures mains (classement contre une main au hasard) |
| `aléatoire` ou `*` | les 1 326 combinaisons |

Les morceaux se séparent par des virgules : `22+, A2s+, KTo+`.

## Comment c'est calculé

- **Évaluateur** (`src/evaluateur.js`) : 5 à 7 cartes, par masques de bits,
  environ 10 millions de mains par seconde. Vérifié sur les 2 598 960 mains de
  5 cartes (test) et les 133 784 560 mains de 7 cartes : les fréquences de
  chaque catégorie sont exactement les fréquences théoriques.
- **Équité** (`src/equite.js`) : énumération exacte de toutes les
  distributions quand il y en a moins de 2 millions (AA contre KK avant le
  flop : 1 712 304 tableaux, 0,4 s), sinon Monte-Carlo avec l'erreur type.
  AsAh contre KdKc donne 81,06 % de victoires et 0,38 % de partages, la valeur
  publiée par PokerStove.
- **Classement des 169 mains** (`src/classement.js`) : équité contre une main
  au hasard, 400 000 tirages par main. Se régénère avec `npm run classement`.
- **Décision** (`src/decision.js`) : équité requise = mise à suivre ÷ (pot +
  mise à suivre − rake + gains implicites). Le calcul s'arrête à la mise en
  cours : il ne voit pas les mises des rues suivantes, et le verdict le dit.
- **Tapis** : EV = P(tous se couchent) × pot + P(suivi) × (équité × pot final
  − ce que tu risques). Hypothèses affichées : chaque adversaire décide seul,
  un seul suit au plus.

## La détection

`src/analyse/historique.js` lit le format texte « à la PokerStars », que suivent
Winamax et la plupart des convertisseurs, ainsi que ses équivalents en
français (« se couche », « suit », « relance … à … »). Une main illisible
n'est jamais avalée : elle est listée avec sa raison.

`src/detection.js` en tire :

1. **Les statistiques et les fuites**, contre les repères d'un joueur gagnant
   en 6-max (VPIP 15–32 %, PFR au moins 60 % du VPIP, agression 1,5–5,
   abattage sous 33 %, gagné à l'abattage au-dessus de 45 %). Sous 300 mains,
   le rapport prévient que les chiffres bougent encore.
2. **La chance sur les tapis** : pour chaque tapis montré avant la rivière,
   l'équité au moment où l'argent est entré donne ce que tu *devais* gagner ;
   l'écart avec ce que tu as gagné, c'est la chance.
3. **Les décisions contraires à la cote** : quand tu as payé sans l'équité
   requise, ou jeté une main qui l'avait, de plus de 10 points, contre une
   range supposée (30 % par défaut, réglable). Seuls sont jugés les coups après
   le flop et les appels qui closent les mises, là où ce calcul a un sens.

### Betclic

Le format d'export des mains de Betclic n'a pas pu être vérifié : aucune
spécification publique, et aucun fichier réel dans ce dépôt. Si ton export
n'est pas lu (la page et la commande listent les mains ignorées et pourquoi),
ajoute quelques mains anonymisées dans `exemples/` : l'adaptation tient dans
`src/analyse/historique.js`.

## Ce que l'outil ne fait pas

Il ne lit pas l'écran ni le logiciel de Betclic, et ne joue pas à ta place.
Les salles régulées interdisent en général les logiciels d'aide pendant le
jeu, sous peine de fermeture du compte : vérifie le règlement de Betclic.
C'est un outil d'étude, pour préparer ses décisions et relire ses sessions.

## Organisation

```
src/moteur/     cartes, évaluateur, ranges, équité
src/strategie/  décision (cote, tapis), lecture du coup, profils, bot
src/jeu/        la table d'entraînement et les bots qui y jouent
src/analyse/    historiques, détection, rythme et tilt, adversaires, entraînement
bin/poker.js  la ligne de commande
index.html    la page ; web/ (app.js, entrainement.js, ui.js) la branche sur le moteur
scripts/      serveur local, génération du classement
exemples/     une session fictive pour essayer l'analyse
test/         node --test
```
