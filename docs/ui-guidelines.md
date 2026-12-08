# Règles d’interface

Référence pour tout ce qui informe le joueur ou lui permet d’agir : HUD, menus,
documents, objets interactifs, sons d’état. Elle applique le pilier « le monde est
l’interface » de la [direction artistique](art-direction.md). Les composants actuels se
voient sur la page **Écrans intégrés** du site. Les éléments marqués **à venir**
sont décidés mais pas encore en jeu.

## Principe : le monde avant le HUD

Pour chaque information, se poser la question dans cet ordre et retenir le premier
niveau qui suffit :

1. **Dans le monde** : un objet, une animation ou un son la montre (voile gonflée,
   moteur qui tousse, caisse de munitions qui se vide, hélice qui ralentit).
2. **Sur un document** : elle apparaît quand le joueur agit, sur un objet qui sort du
   monde (le solde sur le bon de commande au moment d’acheter).
3. **Dans le HUD** : uniquement si les deux premiers niveaux échouent, de façon
   discrète et temporaire si possible.

Contrainte acceptée : une information du monde demande parfois d’aller la voir ; c’est
voulu, tant que l’information vitale reste accessible quand on en a besoin.

### HUD permanent

Seul le **viseur** est permanent. Tout le reste doit justifier sa présence à l’écran.

Exception demandée : le **compteur d’images par seconde**, en haut à droite, outil de diagnostic. Il donne aussi la charge du processeur : le temps que le fil principal passe à calculer une image, en pourcentage d’une image à 60 Hz (1/60 s), moyenné sur une demi-seconde ; le travail de la carte graphique n’y est pas compté. Il est dessiné dans le canvas du jeu (`src/engine/render/fps-counter.ts`), pas dans le HTML, discret (texte papier sur fond sombre translucide).

### Pistes par information

| Information             | Pistes dans le monde ou sur un document                                           |
| ----------------------- | --------------------------------------------------------------------------------- |
| Vague, compte à rebours | Aiguille d’une horloge murale, affiche ou planning au mur, sirène.                |
| Argent (caisse commune) | Tas de pièces ou de billets dans la base ; solde sur le bon de commande.          |
| Munitions               | Son du tir qui change en fin de bande ; caisses ou bandes visibles qui se vident. |
| Carburant               | Moteur qui tousse ou ratés ; jauge au tableau de bord en vue cockpit.             |
| Dégâts                  | Fumée, trous, pièces qui pendent, bruits de moteur ; jamais une simple barre.     |
| Infestation, poubelle   | Insectes visibles sur la poubelle, couvercle qui se soulève, bruit de nuée.       |
| Poste libre ou occupé   | Personnage visible à son poste ; contour au survol ; tableau des fiches en T.     |

Ces pistes s’évaluent au cas par cas ; une bonne idée nouvelle s’ajoute ici.

## Menus : des documents qui sortent du monde

Les menus sont des **objets** (formulaires, dossiers, bons de commande, registres) qui
sortent d’une machine, d’un guichet ou d’un bureau et viennent devant la caméra, à la
manière d’_Astroneer_. Ils parlent la langue de l’administration militaire : champs à
remplir, signatures, tampons, cachets « APPROUVÉ ».

- Un menu s’ouvre en interagissant avec l’objet qui le porte, pas depuis un bouton
  flottant ; une touche de raccourci peut l’ouvrir s’il existe un objet cohérent.
- Il se ferme toujours par **Échap** et par le même geste qu’à l’ouverture.
- Il ne masque pas plus de scène que nécessaire ; le jeu continue derrière lui.
- Un seul style de document pour tout le jeu (papier, typographie, tampons), défini par
  les jetons de l’interface.
- Un document **tient entier à l’écran** : jamais de barre de défilement, il se compacte
  sur les petits écrans. Il **ne grise pas** la scène derrière lui.
- **Rien ne ressemble à un formulaire HTML** : pas de case, bouton radio ni bouton
  système visibles.
- **Cocher** se fait au clic et laisse une coche manuscrite, au crayon ou au stylo,
  légèrement irrégulière. Aucune case n’est cochée d’office ; un formulaire peut exiger
  une ou plusieurs coches avant signature.
- **Signer** se fait à la souris, en traçant sa signature (mécanisme existant :
  [signatures](logistics-contracts.md#signer)) ; c’est le geste qui valide, à
  la place d’un bouton.

Tous les documents du jeu sont en papier :

| Document                                             | Case à cocher (jamais d’office)                                              |
| ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| Bon de commande de l’atelier                         | un motif, `purchaseMotives()`                                                |
| Prospectus de la banque, après le choix de l’offre   | la reconnaissance de dette, `loanConsent(waves)`                             |
| Coupe-file VIP du purgatoire (vigile)                | aucune (signature seule, paiement)                                           |
| Ordre de refonte d’une tourelle auto                 | une variante, `UpgradeUI` (`src/mechanics/auto-turret/client/upgrade.ui.ts`) |
| Dossiers de prise de poste et de retour, lit, autres | aucune (signature seule)                                                     |

Seul le **bon de commande** demande un motif. Chaque commande tire trois motifs au hasard
dans `PURCHASE_MOTIVE_POOL`, puis propose toujours « Convenance personnelle
(systématiquement refusé) » : le formulaire annonce qu’il la refusera et la propose quand
même. Cochée, elle est **réellement refusée** : tampon « REFUSÉ », rien n’est envoyé au
serveur, le document se ferme et il faut recommencer depuis l’atelier. La banque ne demande
pas de motif (elle ne juge pas, elle prélève) : une seule case reconnaît que l’emprunt pèse
sur l’équipe pendant ses vagues. L’**ordre de refonte** d’une tourelle propose une case par variante de son arbre ; signé sans assez d’argent dans la caisse, il reçoit le tampon « REFUSÉ » et rien n’est envoyé. Les autres documents se signent tels quels. Une signature
acceptée reçoit le tampon « APPROUVÉ » sur la feuille, qui s’efface pendant que la partie
reprend.
Composant partagé : `src/mechanics/paperwork/client/paper-form.ui.ts` (cases, coche au crayon, tampons). `BedUI`
(`src/mechanics/bed/client/bed.ui.ts`, contrat du lit) sert de base au bon de commande (`src/mechanics/shop/client/purchase.ui.ts`),
au coupe-file VIP (`src/mechanics/purgatory-queue/client/vip-pass.ui.ts`) et à l'ordre de refonte (`src/mechanics/auto-turret/client/upgrade.ui.ts`) ;
ces formulaires sont montés ensemble dans `src/mechanics/paperwork/client/paper-forms.frame.ts` (souris libérée et
boutique masquée à l'ouverture) ; le dossier est rendu par `renderPaper`
(`src/mechanics/shop/client/economy.frame.ts`) et le prospectus bancaire par `src/mechanics/bank/client/bank.ui.ts` (coupons cochés au crayon,
tampons « SIGNÉ » et « PAYÉ » sur le contrat et ses échéances). Le banquier s’ouvre à
distance (touche N, « ligne directe ») ; un guichet visable dans le bureau viendra avec les
autres objets. Jetons (`--paper`, `--ink`, `--pencil`, `--stamp-ink`, `--typewriter`) et
styles `.paperPanel` / `.paperDoc` dans `src/index.html`.

L’interface HTML actuelle (panneaux vert sombre génériques) est héritée ; chaque
reprise d’un écran va vers ce modèle.

## Monter dans un engin : viser le poste

On monte en **visant le poste lui-même** (verrière du pilote, tourelle, trappe), pas un
rond au sol : seul un objet réel est interactif, et l’engin s’aborde par tous les côtés.

- **Survol** : le poste visé prend un contour **bleu signal** s’il est libre ; s’il est
  occupé, un contour neutre et le nom de l’occupant.
- **Clic** : le formulaire de prise de poste s’ouvre ; sa signature fait monter.
- Une seule manière d’atteindre un poste : on vise ce poste. Viser le reste de
  l’appareil ne fait rien (piste écartée pour l’instant).
- **Zones de visée généreuses**, plus grandes que le maillage, pour les postes difficiles
  à viser (ventral, queue) ; une **portée** limitée oblige à s’approcher de l’engin.
- **Aucun indice permanent** : pas de clignotement ni de reflet ; le survol suffit.
- **Aucun rond au sol ni pictogramme de rôle** : le nom du poste s’écrit en toutes lettres
  dans les documents (« Mitrailleur ventral »).
- Les **installations** suivent le même principe : DCA fixes, canon anti-matériel et lits
  s’utilisent en les visant ; l’objet entier prend le contour.

En jeu sur **tous les engins** : postes et zones de visée dans la partie `seating` de la recette de chaque engin (`posts`, `src/mechanics/seating/seat-posts.rules.ts` ; un poste
par siège, posé sur la vraie pièce : verrière, trappe du conducteur, tourelle ; la cabine du
Castor volant donne la première des trois places passagers libre), contour dans
`src/mechanics/seating/post-highlight.view.ts`. Le rayon retient d’abord la pièce réellement touchée (la
mitrailleuse sur le toit plutôt que la tourelle qui l’entoure) ; les sphères de visée
ajoutent de la marge autour des petites pièces, sauf si l’engin les cache. Le contour est
tracé à l’écran, par-dessus l’image, autour de la silhouette du poste : aucun volume n’est ajouté au modèle. Ce tracé
cherche, pour chaque pixel, le masque dans un disque de la largeur du trait : il ne couvre
donc que le rectangle d’écran des pièces surlignées, élargi du trait (`selectionRect`), et
non tout l’écran, coûteux en haute résolution. Un modèle animé par squelette (le vigile du
purgatoire) a un masque sur le même squelette : le contour suit son animation.
Le clic gauche, ou la touche d’interaction, sur le poste visé ouvre son dossier (ou le contrat
du lit) ; le serveur vérifie seulement que le joueur se tient près de l’engin ou de
l’installation, de n’importe quel côté.

## Équipage : les fiches en T (à venir)

Le panneau qui liste l’équipage d’un engin devient un **planning à fiches en T**, comme
dans l’industrie : une fente par poste, au nom du poste, et une fiche au nom de chaque
membre d’équipage.

- Le tableau sort **à la demande**, en bas de l’écran, quand on est dans un engin.
- Une fente vide est un poste libre ; on lit d’un coup d’œil qui est où.
- **Changer de poste** : déplacer sa fiche vers une fente libre.
- Déposer sa fiche sur une fente occupée **demande un échange**, que l’autre accepte
  d’un geste.
- **Retirer sa fiche et la lâcher fait sauter de l’engin** ; la touche de parachute
  reste disponible.

## Jetons visuels

Couleurs, polices, tailles, espacements et rayons se définissent **une seule fois** en
variables CSS (`:root` de `src/index.html`) et se réutilisent partout, y compris dans le
JavaScript. État hérité à résorber : quelques centaines de couleurs écrites
en dur dans `src/`, de nombreuses tailles de texte et des rayons de 3 à 12 px.
Une nouvelle couleur ou taille écrite en dur n’est pas acceptée ; toute reprise d’écran
migre ses valeurs vers les jetons. Le **bleu signal `#2ec4d6`** est le jeton partagé par
l’interface et le monde 3D pour tout ce qui s’utilise ([couleurs](art-direction.md#couleurs)).

## Interactions

- **Échap** ferme le document ou menu ouvert ; sinon il libère le curseur.
- Un raccourci clavier est affiché sur l’objet ou le document qu’il ouvre, pas dans une
  légende permanente.
- Toute action qui coûte (achat, signature) se confirme par un geste explicite (signer,
  tamponner) et donne un retour visible et sonore.
- Le focus clavier est toujours visible dans les documents.
- Commandes détaillées et prise du pointeur : [commandes](controls.md).

## Accueil du nouveau joueur

Chantier ouvert, plus large que le design : un joueur qui arrive ne sait pas quoi faire
ni quand (préparation, début de vague, mort, retour). Principe retenu : le monde montre
ce qui attend le joueur (ce qui s’allume, sonne ou l’attend) plutôt qu’un tutoriel en
texte ; les étapes restent à concevoir.

## Vérifier un écran ou une information

- Peut-elle passer par le monde ou le son plutôt que par le HUD ?
- Le menu est-il un document qui sort d’un objet, et se ferme-t-il avec Échap ?
- Utilise-t-il uniquement les jetons visuels ?
- Ce qui s’utilise est-il un objet réel, signalé au survol par le bleu signal ?
- Le texte suit-il le [ton des textes](art-direction.md#ton-des-textes) ?

## Viseurs et traçantes

Le cercle et le point central du viseur des canons et de la consigne souris sont
blancs opaques avec un liseré sombre ; aucun réglage en jeu. Les traçantes ont un
cœur ambre/orange et un contour brun sombre en mélange normal, dessinés dans cet
ordre (contour puis cœur), y compris en rendu instancié. La largeur projetée du
cœur vise au moins 2 pixels ; seule la largeur change, jamais la trajectoire ni
les collisions. Brouillard et obstacles masquent toujours les tirs.
