# Plan — Module Marketing de Quasar (V1, version 2)

*Réécrit le 2026-12-07, complété le 2026-12-08 (onglet « Créer » : production en lot). Il remplace le plan du 2026-12-03, gardé dans `.claude/backups/plan-marketing/`.*

## 1. Objectif

Le module **Marketing** de l'ERP fait venir des prospects grâce au contenu. Il complète la prospection sortante (recherche de prospects, campagnes, démos).

Le module contient trois outils qui partagent la même bibliothèque, les mêmes garde-fous et le même budget :

| Outil | À quoi il sert | État |
|---|---|---|
| **Créer** (porte d'entrée) | Bouton « Nouveau contenu » : type (mème, image, vidéo, texte) → plateforme (Facebook, Instagram, YouTube) → l'IA propose des idées → Benjamin coche → production en lot avec titre, description et hashtags faits pour la plateforme → répartition sur N jours dans le calendrier. Ex. : 30 mèmes Facebook sur 30 jours. | ✅ Déployé le 2026-12-08 |
| **Studio** | Contenu rapide en discutant avec l'IA : mèmes, courtes vidéos animées sans voix, publications. Pour Quasar ou pour un client. | ✅ Codé (voir §3) |
| **Niches** | Pour chaque niche (1 fonction × 1 industrie × 1 ville × 1 langue) : une vidéo éducative 9:16 de 40 à 50 s avec voix off et sous-titres, le texte de la publication et une page dédiée sur solutionsquasar.ca. | Gabarit prêt en local, le reste est à faire |

En V1, **l'IA prépare et Benjamin approuve**. Rien n'est publié automatiquement : **Benjamin publie lui-même** (décision du 2026-12-08), à partir du calendrier et du ZIP du lot (images + tableau pour Meta Business Suite).

## 2. Règles non négociables

| Règle | Application dans le module |
|---|---|
| Aucune affirmation invérifiable | Pas de statistique inventée, pas de vitesse mesurée, pas de volume de recherche. Uniquement ce que le prospect peut constater ou un chiffre donné par Benjamin. Contrôlé dans le prompt **et** par `guard.js`. |
| Pas de jargon | Vocabulaire du client final. Mots bannis (SEO, Core Web Vitals, backlinks, CTA…) à l'écran, dans la voix et dans la publication. |
| Prospects américains | Anglais + espagnol, jamais de français. |
| Production sur clic seulement | Aucune vidéo narrée générée sans un clic de Benjamin, ou sans une file qu'il a approuvée. |
| Rien de faux présenté comme réel | Pas de faux témoignage, cabinets fictifs, numéros en 555, avis jamais présentés comme réels. |
| Budget plafonné | Plafonds mensuel et quotidien dans les réglages. Au-delà, l'IA et la file de rendu s'arrêtent. |
| Région Firestore | Déclencheurs et files en `northamerica-northeast1`. |
| Pas de boîte de dialogue navigateur | `window.erpConfirm` ou une interface dans la page. |
| Séparation des messageries | Le module ne touche ni à la boîte privée Quasar ni à la plateforme de messagerie des clients (`/api/mp`). |
| Tests | `node --test --test-force-exit` uniquement : le `server.js` local fait tourner les vrais workers (vrais SMS, vrais courriels). Aucun déploiement Firebase sans accord explicite. |

## 3. Ce qui existe déjà

### 3.1 Studio (codé)

| Élément | Fichier |
|---|---|
| Routes `/api/marketing/*` (équipe seulement) : assistant, image IA, téléversement, bibliothèque | `erp/backend/marketing/index.js`, monté dans `server.js` |
| Assistant GPT-5.5 avec schéma JSON strict : `meme` (5 gabarits), `video` (scènes hook / bullets / stat / compare / quote / cta), `post` | idem |
| Images de fond `gpt-image-1` stockées dans `marketing/images/<mois>/` | idem |
| Bibliothèque `marketing_content/{id}` { kind, title, spec } | idem |
| Écran du Studio : discussion à gauche, éditeur en direct à droite, export PNG (mèmes) et vidéo enregistrée depuis le canvas (MP4 ou WebM) | `erp/js/modules/marketing.js`, `marketing_render.js`, route `#marketing` dans `app.js` |

**Ce qui manque au Studio :**
- aucun contrôle automatique : la scène `stat` accepte n'importe quel chiffre ;
- règle américaine incomplète : le prompt dit « anglais si on vise les États-Unis », sans espagnol ;
- pas de statut (brouillon / approuvé / publié), pas de calendrier ;
- pas de suivi des coûts ni de plafond ;
- déploiement en production à vérifier.

### 3.1b Créer : production en lot (codé le 2026-12-08)

| Étape | Ce qui se passe | Code |
|---|---|---|
| 1. Type | Mème, Image (image IA + titre court, gabarit `photo`), Vidéo (motion graphic vertical), Texte | `marketing_create.js` |
| 2. Plateforme | Facebook (tous les types), Instagram (pas de texte seul), YouTube (vidéo seulement). La plateforme fixe le format (mème FB carré, Instagram 4:5, Reels/Shorts 9:16) et les règles d'écriture | `batch.js` `PLATFORMS` |
| 3. Idées | L'IA propose 5 à 40 idées courtes (en français pour Benjamin). Il coche, réécrit, ajoute les siennes, redemande des idées sans doublons. Choix des langues (États-Unis : EN/ES seulement), images IA oui/non pour les mèmes. Coût estimé et plafond restant affichés avant de lancer | `POST /ideas`, `POST /batches` |
| 4. Production | Un contenu par (idée × langue), 3 à la fois, dans l'onglet ouvert : un appel IA pour le texte, un pour l'image. Chaque contenu arrive en brouillon dans la bibliothèque avec son contrôle. Arrêt propre au plafond, « Reprendre », erreurs à relancer | `POST /batches/:id/produce`, `/image`, `/retry` |
| 5. Programmer | Premier jour, rythme (1, 2, 3 ou 7 jours), heure, sans les fins de semaine. Les langues d'une même idée partagent le jour. « Approuver tout ce qui est sans alerte » (les alertes passent « À revoir », les erreurs restent bloquées). ZIP du lot : images JPEG + `publications.csv` (date, heure, titre, description, hashtags) | `POST /batches/:id/schedule`, `/approve` |

Titres et descriptions par plateforme : Facebook (accroche dans les 80 premiers caractères, question ou appel à l'action, 1 à 3 hashtags), Instagram (accroche dans les 125 premiers caractères, 3 à 5 hashtags précis), YouTube (titre de 40 à 70 caractères avec les mots cherchés au début, contrôlé par `guard.js` comme le reste).

Données : `marketing_batches/{id}` (idées, une tâche par idée × langue, plan) ; chaque contenu porte `batchId`, `channel` et `schedule { date, time, channel }`. Le calendrier montre maintenant tout ce qui est planifié (sauf rejeté), coloré par statut.

**Vidéo voix off** (codée le 2026-12-08) : 6 à 8 scènes, 45 à 75 s, vertical, **anglais seulement** (voix Katie de Telnyx, la même que les vidéos de démo). Histoire : situation concrète d'une PME → conséquence → « voici ce qui change » → la solution concrète → résultat constatable → appel à l'action. Chaque scène a sa narration (contrôlée par `guard.js` comme le texte à l'écran), son MP3 (`marketing/voice.js`, `marketing/audio/<mois>/`) dont la durée fixe celle de la scène, et une illustration IA facultative. Sous-titres incrustés, calés sur la voix. Le Studio permet d'écouter, de modifier une narration et de refaire sa voix, de changer l'image d'une scène ; l'export MP4 contient le son (H.264 + AAC). Coût estimé : ~0,10 $ sans images, ~0,54 $ avec 7 images.

Limites connues : la production tourne dans l'onglet du navigateur (il faut le garder ouvert, la reprise est possible) ; les vidéos d'un lot s'exportent une par une depuis le Studio (enregistrement en temps réel) ; pas de carrousel en V1.

### 3.2 Niches : briques déjà prêtes

| Besoin | Existant |
|---|---|
| Gabarit paramétrable « Expérience mobile » | `.agent/skills/motion-explainer-video/templates/mobile-experience/` (`index.html`, `template.json`, `niches/`), construit par `engine/build-niche.js`. Testé le 2026-12-03 sur avocats Miami EN/ES et dentistes Houston EN. Temps calculés depuis la durée réelle de la voix. |
| Moteur de rendu | `engine/engine.js`, `art-premium.js`, `captions.js`, `render.js`, `mix.js` |
| File de rendu lourde | `renderDemoVideoQueue` (Cloud Tasks, 8 Go, 4 vCPU, 2 en parallèle) dans `erp/backend/index.js` |
| Suivi d'une tâche + progression en direct | `erp/backend/demos/video-job.js`, `video-render.js` |
| Navigateur sans fenêtre + ffmpeg | `@sparticuz/chromium`, `playwright-core`, `ffmpeg-static` (déjà dans `package.json`) |
| Voix | Telnyx TTS (voix « Katie » des démos). En local, le skill utilise edge-tts : sur le serveur, ce sera Telnyx. |
| Script IA avec schéma strict | `erp/backend/demos/video-script.js` |
| Coût réel par tâche | `erp/backend/demos/cost.js` (`track()`, `addTts()`, temps serveur) |
| Arrivée des leads | Pipeline actuel : statut « à qualifier », classement par `reply-intent.js` |

## 4. Architecture cible

### 4.1 Backend : `erp/backend/marketing/`

| Fichier | Rôle | Statut |
|---|---|---|
| `index.js` | Routes du Studio + montage des routes Niches | ✅ existe, à découper si trop long |
| `guard.js` | Contrôle commun à **tous** les contenus : mots interdits, chiffres et %, longueur des textes à l'écran, langue attendue | à faire |
| `budget.js` | Coût par appel (IA, image, voix, rendu) et refus au-delà des plafonds | à faire |
| `library.js` | Bibliothèque unique, statuts, approbation, calendrier | à faire |
| `niches.js` | Grille des niches, propositions de l'IA | à faire |
| `script.js` | Narration + textes à l'écran + publication + page pour un gabarit et une niche (schéma tiré de `template.json`) | à faire |
| `render.js` + `job.js` | Voix Telnyx → durées → minutage → sous-titres → rendu image par image → mixage → MP4 + VTT + miniature ; progression, coût, reprise | à faire |
| `page.js` | Données de la page publique de niche | à faire |

Nouvelle Cloud Function `renderMarketingVideoQueue`, avec les mêmes réglages que `renderDemoVideoQueue`. Les gabarits du skill sont copiés dans `erp/backend/marketing/templates/`, et c'est le skill qui reste la source.

### 4.2 Données Firestore

On **garde `marketing_content`** comme bibliothèque unique pour le Studio et les Niches, au lieu de créer `marketing_items`. On y ajoute des champs :

```
marketing_content/{id}
  kind: 'meme' | 'video' | 'post' | 'niche-video'
  title, spec                                  // Studio : spec dessinée dans le navigateur
  brand { name, accent }                       // Quasar ou un client
  lang: 'fr' | 'en' | 'es'
  status: 'draft' | 'review' | 'approved' | 'rejected' | 'published'
  guard { ok, issues[] }
  cost { usd, openaiUsd, imageUsd, ttsUsd, serverUsd }
  schedule { date, channel }                   // calendrier (publication manuelle en V1)
  approvedBy, approvedAt, rejectReason
  // niche-video seulement :
  nicheId, template, script { lines[], screen{} }, video { url, vtt, thumb, seconds }, page { slug, url }

marketing_niches/{id}
  fn: 'mobile' | 'seo-local' | 'reviews' | 'ai-assistant' | 'booking' | 'bilingual' | 'erp-followup' | 'invoices'
  industry, city, state, lang: 'en' | 'es' | 'fr'
  status: 'idea' | 'planned' | 'done' | 'dropped'
  source: 'benjamin' | 'ai', reason

marketing_jobs/{jobId}       // rendu d'une vidéo de niche : { step, pct }, erreurs, tentative
marketing_settings/main      // monthlyBudgetUsd, dailyBudgetUsd, voices { en, es, fr }, ctaUrl, bannedWords[]
```

Les contenus déjà enregistrés sans `status` sont lus comme `draft`.

Stockage : `marketing/images/…` (déjà utilisé), `marketing/video/<id>/final.mp4`, `final.vtt`, `thumb.jpg`.

### 4.3 Interface ERP (`#marketing`), en onglets

1. **Studio** : l'écran actuel, plus les alertes du contrôle et un bouton « Envoyer en revue ».
2. **Niches** : grille fonction × industrie, filtre ville et langue, statut de chaque case. Boutons « Proposer des niches » (IA) et « Générer la vidéo » (sur clic).
3. **Bibliothèque** : tous les contenus par statut. Pour chacun : aperçu, alertes du contrôle, *Approuver*, *Rejeter (raison)*, *Télécharger*, *Copier la publication*, *Marquer publié*.
4. **Calendrier** : contenus approuvés placés par date et par réseau. En V1, il sert de liste de publication manuelle.
5. **Coûts** : coût par contenu, total du jour et du mois, plafond restant.

### 4.4 Pages publiques de niche

- URL : `solutionsquasar.ca/n/<slug>` (ex. `/n/miami-lawyers-mobile`), même mécanisme que les pages de démo `/d/<slug>`.
- Contenu : vidéo + sous-titres + transcription, 3 paragraphes simples, formulaire « Book your strategy call ».
- Chaque lead porte sa source (`marketing:<id>`) et entre au statut « à qualifier », jamais « intéressé » d'office.

## 5. Les gabarits de vidéo de niche

Un gabarit (modèle : `mobile-experience`) doit :
1. lire ses variables depuis `window.NICHE` (métier, client type, ville, entreprise fictive, titres EN/ES, 3 défauts, slogan, URL de l'appel à l'action) ;
2. calculer ses temps depuis la durée réelle de la voix, jamais à la main ;
3. déclarer sa fiche `template.json` (phrases par scène, longueurs maximales, icônes par industrie), qui sert de schéma à l'IA ;
4. être testé sur 3 niches très différentes, avec planches de contrôle, avant d'entrer en production.

Créer un gabarit est un travail ponctuel, fait avec Claude ou Antigravity et le skill. Ensuite, l'ERP remplit le gabarit pour quelques cents par vidéo.

## 6. Rôle de l'IA en V1

| Tâche | Modèle | Garde-fou |
|---|---|---|
| Studio : mèmes, vidéos animées, publications | GPT-5.5 + `gpt-image-1` | `guard.js` + statut « à revoir » |
| Proposer des niches | GPT-5.5 | Appuyé seulement sur les données internes (clients, leads, démos par industrie et ville). Benjamin accepte ou rejette. |
| Script, publication et page d'une niche | GPT-5.5, schéma du gabarit | `guard.js` + relecture de Benjamin |
| Publier | — | **Interdit en V1** |

## 7. Coûts attendus (à confirmer avec `cost.js`)

| Poste | Coût estimé |
|---|---|
| Message à l'assistant du Studio | ~0,01 à 0,03 $ |
| Image de fond IA (qualité moyenne) | ~0,04 à 0,06 $ |
| Vidéo de niche : voix Telnyx (~700 caractères) | ~0,02 $ |
| Vidéo de niche : script + publication + page | ~0,03 à 0,06 $ |
| Vidéo de niche : rendu (~5 min, 4 vCPU / 8 Go) | ~0,03 $ |
| **Vidéo de niche, total** | **~0,08 à 0,11 $** |

## 8. Étapes de réalisation

| # | Étape | Terminé quand |
|---|---|---|
| 0 | ✅ **Studio** : assistant, mèmes, vidéos animées, publications, export dans le navigateur, bibliothèque | Fait. Reste à vérifier qu'il tourne en production. |
| 0b | ✅ **Gabarit « Expérience mobile »** paramétrable dans le skill | Fait le 2026-12-03 (avocats Miami EN/ES, dentistes Houston EN) |
| 1 | ✅ *(déployé le 2026-12-07)* **Garde-fous communs** : `guard.js` branché sur le Studio, prompt corrigé (EN + ES pour les États-Unis, scène `stat` limitée aux chiffres donnés), `budget.js` + coûts enregistrés | Un mème avec « 73 % » inventé ou le mot « SEO » ressort en alerte ; un appel au-delà du plafond est refusé ; tests `node --test` verts |
| 2 | ✅ *(déployé le 2026-12-07)* **Bibliothèque avec statuts + calendrier + coûts** (onglets 3, 4 et 5) | Benjamin approuve ou rejette un contenu du Studio, le place au calendrier et voit son coût |
| 2b | ✅ *(déployé le 2026-12-08)* **Créer : idées → lot → calendrier** (§3.1b) | 30 mèmes Facebook produits, répartis sur 30 jours, approuvés en un clic, ZIP téléchargé (vérifié sur un banc d'essai, IA simulée) |
| 2c | ✅ *(déployé le 2026-12-08)* **Vidéo voix off** dans Créer et le Studio (§3.1b) | Un lot de vidéos narrées produit (voix + images), écouté et exporté en MP4 avec son (vérifié sur banc d'essai, voix simulée) |
| 2d | 🟡 *(prêt, pas déployé)* **Vidéo personnages** (série animée) dans Créer et le Studio : un patron par famille de métiers (Dave, Dr. Priya, Maggie, Chef Marco, Linda, Ray, Walter), Q et Ringo dans chaque épisode ; scènes mises en scène (accroche, débordé, appels manqués, Q à la rescousse, calendrier, fin, dialogue) ; une voix Telnyx par personnage (`cartoon.js`), bruitages et musique synthétisés (`marketing_sound.js`), export MP4 avec son ; scène « Vrai appel » avec un enregistrement téléversé (accord obligatoire, contrôlé par `guard.js`) ; tout reste dans la zone visible de Reels ; anglais seulement | Un lot d'épisodes produit, voix écoutées, exporté en MP4 avec son et publié à la main |
| 2e | 🟡 *(prêt, pas déployé)* **Conversation SMS** dans Créer et le Studio : l’écran d’un téléphone, un client écrit à une entreprise et Q répond (prix, heures, rendez-vous, urgence, adresse, assurances…), « écrit… » avant chaque réponse, sons d’envoi et de réception, fin avec le site ; deux cas : un client écrit à une entreprise, ou un propriétaire écrit à Quasar (« pourquoi vous ? », « je peux faire mon site avec l’IA », « trop cher »…) ; mention « Exemple de conversation » ; FR, EN et ES ; jamais de prix inventé (`sms.js`, `marketing_sms.js`, contrôlé texto par texto par `guard.js`) | Un lot de conversations produit, relu et exporté en MP4 avec son |
| 2f | 🟡 *(prêt, pas déployé)* **Industries visées (É.-U.)** pour les vidéos personnages et les conversations SMS : avocats (Linda), med spas et esthétique (Nina), immobilier (Tony), mortgage loan officers (Marcus), contracteurs (Dave), dentistes esthétiques (Dr. Priya), CPA et impôts (Frank), chacun avec sa voix. Les règles de publicité de chaque industrie sont dans `industries.js` (consignes de l’IA + contrôle) : aucun taux ni mensualité, aucune garantie de résultat, Fair Housing, « Attorney Advertising. », « NMLS #____ · Equal Housing Opportunity » à remplir, pas de vrai appel pour la santé, le droit et la finance. Maggie, Chef Marco, Ray et Walter sont retirés (les anciens épisodes jouent encore) | Un épisode par industrie produit et relu |
| 2g | 🟡 *(prêt, pas déployé)* **Vidéo pixel art** dans Créer et le Studio : un niveau de jeu de plateforme rétro à nous (rue, ville, sprites et sons 8-bit originaux, jamais un jeu existant). Ouverture sur un menu de choix du héros (les sept patrons défilent, nom et métier exact). Le décor suit le métier (toit, pick-up ou voiture sur la route, chantier, quartier, bureau, palais de justice, med spa, clinique dentaire) : l’IA choisit un lieu par segment parmi ceux de l’industrie. Le patron de l’industrie affronte ses défis quotidiens (téléphone, paperasse, texto à 23 h, no-show, concurrent, gros boss), perd des vies, puis Q arrive en power-up : les appels deviennent des rendez-vous (pièces), drapeau « WEEKEND » avec le site. Jour ou nuit, FR, EN et ES, texte à l’écran sans voix, musique chiptune et bruitages dans l’export (`pixel.js`, `marketing_pixel.js`, règles des industries et `guard.js`) | Un niveau par industrie produit et exporté |
| 2h | 🟡 *(prêt, pas déployé)* **Illustrations animées et export fluide** : les vidéos motion graphic ont une illustration animée par scène (téléphone qui sonne, appels manqués, horloge, agenda qui se remplit, Q qui répond, avis, site, carte, paperasse, concurrent, contrat signé…), dessinée en code (gratuit) et choisie par l’IA, ou par le bouton « Illustrer automatiquement » d’après le texte de la scène. L’export MP4 se fait image par image à 30 images/s (WebCodecs) : plus de saccades, plus rapide que le temps réel, l’onglet peut être caché ; ancien enregistrement en temps réel seulement si le navigateur ne sait pas faire (`marketing_art.js`, `marketing_mp4.js`) | Une vidéo exportée lue sans saccade sur un téléphone |
| 3 | **Rendu serveur des vidéos de niche** : `render.js`, `job.js`, `renderMarketingVideoQueue`, voix Telnyx EN/ES | Un rendu sur Cloud Functions identique au rendu local, coût enregistré |
| 4 | **Niches : données + script IA + onglet Niches** | Créer une niche → script → contrôle OK → rendu → « à revoir » dans la bibliothèque, tout depuis l'ERP |
| 5 | **Pages `/n/<slug>` + source des leads** | Une page en ligne ; un lead de test arrive « à qualifier » avec sa source |
| 6 | **Propositions de niches par l'IA** | L'IA propose 10 niches justifiées par les données internes |
| 7 | **Gabarits suivants** : SEO local, avis Google, assistant IA 24/7 | Chacun validé comme l'étape 0b |

Les étapes 1 et 2 rendent le Studio utilisable tout de suite. Les étapes 3 à 7 ajoutent les Niches.

## 9. Après la V1

- **V2 — Publication automatique** des contenus approuvés :
  - Facebook / Instagram par l'API Meta : vérifier si `pages_manage_posts` et `instagram_content_publish` demandent une nouvelle App Review (Tech Provider approuvé le 2026-12-02). Ne pas toucher au projet de test « Meta review ».
  - YouTube Shorts par l'API YouTube Data (validation Google requise pour publier en public).
  - TikTok : l'API de publication exige un audit. À faire en dernier.
- **Voix off dans le Studio** : ajouter la voix Telnyx aux vidéos animées, avec le même mixage que les niches.
- **V3 — Boucle de performance** : vues, clics et leads par contenu reviennent dans l'ERP ; l'IA propose quelles niches étendre ou arrêter. Toute dépense publicitaire reste soumise à l'accord de Benjamin.
- **Offre client** : le Studio est déjà prévu pour un client (marque, couleur). Une fois rodé sur Quasar, il devient un service vendu en plus du site.

## 10. Décisions à prendre par Benjamin

1. **Ordre** : commencer par les étapes 1-2 (Studio solide), ou passer d'abord au rendu des niches (étape 3).
2. **Plafonds de budget** mensuel et quotidien du module. Valeurs provisoires dans le code : 25 $/mois, 3 $/jour (modifiables dans l'onglet Coûts).
3. **Numéro américain** pour les appels à l'action (le 506 est canadien), ou appel à l'action par le site seulement.
4. **Voix** : « Katie » (Telnyx) partout, ou une voix masculine pour certaines industries ; quelle voix espagnole.
5. **Premières villes et industries** à couvrir, et **ordre des gabarits** après « Expérience mobile ».
