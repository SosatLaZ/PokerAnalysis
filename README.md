# Poker Analysis en direct

L’application ouvre directement le partage d’écran. Elle affiche la recommandation,
les cartes, le prix, le pot et les hypothèses du calcul pour les parties privées et
les entraînements où l’assistance est autorisée. Elle ne joue aucune action.
Le [règlement de Betclic](https://dam.begmedia.com/account/terms-and-conditions/BetclicFr/Fr/TermsAndConditions.html)
interdit notamment l’assistance en temps réel et les HUD tiers.

## Installer l’application Windows x64

Clone ce dépôt avec Git, puis double-clique sur **Installer.cmd** à la racine.
Pour mettre à jour, ferme Poker Analysis, exécute `git pull` et relance le même fichier.
Windows doit disposer de WinGet et de .NET Framework 4.8. L’installation récupère
PowerShell 7 et WebView2 si nécessaire, vérifie le SDK WebView2 de Microsoft,
compile PokerAnalysis.exe et teste une main avant de créer les raccourcis.
Elle réutilise Ollama ou lance son installation via WinGet et télécharge
Qwen3-VL 2B Instruct si absent. Prévois plusieurs Go et une connexion Internet.

Dans **Réglages IA · Ollama**, le bouton de vérification installe
`qwen3-vl:2b-instruct` si nécessaire et vérifie que le modèle accepte des images.
La variante standard `qwen3-vl:2b` est distincte et reste intacte.

L’application Windows embarque l’interface dans WebView2 et fonctionne sans
Chrome ni serveur Node. Les profils et historiques Windows sont séparés de
ceux du navigateur. La désinstallation depuis les paramètres Windows conserve
les données locales, Ollama et les modèles.

**Épingler** garde la fenêtre Windows au premier plan jusqu’au prochain clic ou à la fermeture.

## Partager une table

Choisis **Twister direct** sous Windows, clique sur **Partager mon écran** et
sélectionne une fenêtre avec une seule table. Laisse visibles les cartes, le pot
en jetons entiers et la totalité des boutons. Clique sur **Épingler** pour garder
le conseil au-dessus des autres fenêtres. **Arrêter le partage** libère le flux.

Le lecteur examine les deux cartes droites ou inclinées et superposées, ainsi que
les cartes communes droites. Il distingue les familles par la forme des symboles.
Il reconnaît aussi les coins rapprochés pendant le tour adverse, la distribution
d'une seule carte par siège et les deux cartes jointes à l'abattage. Ces phases
suspendent la recommandation. Les cartes peuvent rester visibles.
La couleur du rang et celle du petit symbole sont contrôlées séparément.
Sur un jeu à quatre couleurs corroboré, elles peuvent compléter un signe
ambigu. Les jeux bicolores ou inversés restent tributaires des formes.
Sur les cartes en éventail ou avec deux symboles, il isole le petit signe du coin
et sépare le grand dessin. Le Python intégré compare les contours à plusieurs
seuils de contraste sur cet appareil. Il peut compléter un signe manquant si le
rang est lisible et les formes concordent. Un désaccord suspend la décision.
L’affichage utilise le vert pour ♣, le bleu pour ♦, le rouge pour ♥ et le noir pour ♠.
Un autre thème peut modifier la géométrie des coins et empêcher la lecture.

Windows lit les textes en français et en anglais. Le prix et le pot peuvent figurer
sous leur libellé. Le lecteur compare les centres des boutons, y compris quand
un seul porte un prix. Si un chiffre manque sous un libellé reconnu, il agrandit
localement la zone et compare trois variantes de contraste. Deux lectures
concordantes au minimum sont nécessaires, sans montant concurrent.
Sur le flop et les rues suivantes, le pot peut aussi être identifié par une pile
de jetons juste au-dessus du tableau. Un bouton « Fold » grisé est écarté si
« Check » et « Bet » sont clairement actifs. En cas de doute, le lecteur attend.
Le calibrage local conserve les décalages entre les libellés et les nombres
après deux lectures directes concordantes. Seule la géométrie est enregistrée.
Les annonces de blindes à venir sont écartées. La lecture
locale attend deux images concordantes avant la première recommandation.
Deux paires de dos roses avec séparateur visible peuvent confirmer deux
adversaires actifs sur le thème compatible. Un siège masqué reste inconnu.
En cas de doute sur le prix, les cartes peuvent rester visibles sans conseil.
Deux images identiques confirmées évitent de relancer inutilement la reconnaissance
pendant 1,2 seconde. Le décompte reconnu dans l’en-tête est exclu de la
comparaison. La vidéo figée fait expirer l’action après 2,2 secondes.
Le diagnostic reste affiché pendant la vérification de la deuxième image.
Une fin de main reconnue retire le résultat et réinitialise le suivi du coup.

Après détection, la recherche commence autour des cartes et revient à toute la
surface partagée si la table bouge ou change de taille. Le fil du coup indique
le dernier pot confirmé par rue. Une régression du tableau ou du pot interrompt
le conseil. En cas de coupure, la reprise reste automatique tant que le partage
est actif. Le lecteur ne peut pas retrouver les actions qui se sont déroulées
hors champ.

## Style et résultats

Le calcul local fonctionne sans requête à Ollama en mode Twister. Le bouton
de second avis reste facultatif. Les cinq styles modifient la marge exigée
pour suivre et le seuil utilisé pour envisager une mise de valeur. Les
probabilités, le prix et l'espérance en jetons restent les mêmes. Ces
réglages sont des heuristiques. Une ligne préflop spécialisée reste prioritaire.

**Mes sessions** ouvre le journal local. Chaque partage crée une session.
Utilise **Nouvelle session en direct** pour en distinguer deux sans couper
le partage. Les observations et recommandations confirmées sont enregistrées
dans IndexedDB. Une main hors champ peut manquer et deux distributions
identiques sans transition visible peuvent être regroupées.

Les montants des sessions se saisissent en euros. Le net correspond au total
encaissé moins les entrées, les recaves et les frais séparés. Le rendement
rapporte le net aux sommes engagées. Les résultats manquants sont exclus du
calcul. Le journal affiche jusqu'aux 50 derniers événements de la session
sélectionnée. L'export JSON contient toutes les sessions enregistrées et
leurs événements. L'espace disponible dépend du stockage de l'appareil.

Le fichier `windows/profils.json` contient les profils médians des symboles,
sans capture. Pour les recalibrer, exécuter `python scripts/ajuster_symboles.py exemples.json windows/profils.json`
avec une liste de couples `[famille, masque]`. La famille est une lettre de
`cdhs` et le masque une chaîne de 480 chiffres binaires, 20 colonnes sur
24 lignes. Utiliser des exemples étiquetés et vérifier sur des mains distinctes.

Préflop, le modèle Twister spécialisé exige des blindes, une position, un tapis
effectif et une séquence de mises reconnus. Sinon le moteur compare le prix
à l’équité estimée ou évalue une mise de valeur. Si le nombre de joueurs est
incertain, le choix doit concorder contre un et deux adversaires. Les pots
annexes, les primes et les paliers de gains restent hors calcul.

**Local · Poker Master** lit les cartes et les mises sur l’appareil.
**Local + pseudos IA** envoie uniquement les bandeaux à Ollama local.
**Vision IA · Autre table** soumet toute la surface partagée au modèle local.
Une image modifiée ou vieille de plus de 2,2 secondes est écartée. Ce délai
peut empêcher toute réponse sur une petite configuration. Le bouton
**Demander un second avis** fonctionne indépendamment du lecteur local
et transmet à Ollama les chiffres du coup sans image ni pseudo.

Les profils utilisés en direct restent sur cet appareil. Le retrait des onglets
de bilan ne supprime pas les anciennes données. La nouvelle interface
n’ajoute plus de sessions au journal. Aucun écran n’est enregistré sur disque.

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

## Démarrer en développement

Exécute `npm test` pour les tests du moteur et `npm run web` pour la page
locale sur http://localhost:8080. Les pages `/test/eventails.html` et
`/test/cartes-visuelles.html` vérifient les symboles sur des images synthétiques.
Le navigateur seul ne possède pas le moteur OCR de l’application Windows.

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
n'est pas lu (la commande liste les mains ignorées et pourquoi),
ajoute quelques mains anonymisées dans `exemples/` : l'adaptation tient dans
`src/analyse/historique.js`.

## Organisation

```
src/moteur/     cartes, évaluateur, ranges, équité
src/strategie/  décision (cote, tapis), lecture du coup, profils, bot
src/jeu/        la table d'entraînement et les bots qui y jouent
src/analyse/    historiques, détection, rythme et tilt, adversaires, entraînement
bin/poker.js  la ligne de commande
index.html    interface en direct et modules web/
scripts/      serveur local, génération du classement
exemples/     une session fictive pour essayer l'analyse
test/         node --test et python -I test/test_lecture.py
```
