# Med spa demo — design brief (2026-12)

Built from scratch. Goal: feel made by a person, read like a calm magazine, one clear action.

## What the 2026 award work has in common
- Art direction first: the page must look good with motion OFF. Motion only paces the reading.
- Confident editorial type, few sizes, lots of air. Structure comes from whitespace and hairlines, not boxes.
- One obvious next action per screen.
- Fast on an average phone: no scroll-jacking, no heavy 3D, no autoplay video.
- Tactile warmth (paper tone, a little grain) instead of slick gloss.

## What reads as "AI-made" (banned here)
- Purple/blue gradients, glow, glassmorphism, drop shadows
- Rows of icon-in-a-rounded-square cards, emoji, Material icons
- Pills everywhere, bento grids with equal tiles
- Invented stats ("10 000+ happy clients"), buzzword copy ("elevate", "transform", "journey")
- Every section centered with the same heading + subtitle + 3 cards rhythm
- Numbered sections ("01 —", "02 —"): now an AI-editorial cliché

## System
- Type: Newsreader (display serif, light, italic accents) + Hanken Grotesk (text). 4 sizes only.
- Colour: paper #F4EFE8, sand #E9E1D6, ink #1F1C19, muted #6B635A, one accent clay #8A573F (never clickable), and a CTA-only colour --cta.
- Grid: 12 columns, asymmetric (labels in col 1–3, content 4–12).
- Rules: 1px hairlines; buttons are rectangles, radius 2px. The CTA is solid clay; everything else is quiet.
- Motion: one reveal (fade + 14px rise, 700ms, ease-out), hero image settles from 1.06 to 1. Respects reduced motion (?motion=1 forces it).

## Règle : chaque élément justifie sa place
Un élément sans fonction précise est retiré. Sa position découle de sa fonction.

| Élément | Fonction | Pourquoi à cet endroit |
|---|---|---|
| Nom + « Médecine esthétique » (en-tête, gauche) | Dire qui et quoi en 1 seconde | Lecture en Z : le regard part du haut à gauche |
| 3 liens (Soins, Questions, Nous trouver) | Aller droit à ce qu'on vient chercher : prix, réponses, adresse | Au centre de l'en-tête, ordinateur seulement. « Première visite » est retiré : c'est une étape de lecture, pas une destination |
| FR / EN | Clinique québécoise, clientèle bilingue | En haut à droite, convention des sites bilingues |
| CTA de l'en-tête | Garder l'action à portée une fois le hero passé | Apparaît seulement après le hero : jamais deux CTA à l'écran en même temps |
| Photo du hero | Montrer le lieu, rassurer avant la 1re visite | Plein écran (règle maison « Classique immersif ») |
| Titre en 3 lignes | La promesse : naturel, pas de transformation | En bas à gauche, hors du sujet de la photo (les fauteuils) |
| Phrase + téléphone + CTA (bas du hero) | Une action principale, une alternative pour ceux qui appellent | Sous la ligne fine, là où la lecture du titre se termine |
| « La clinique » : texte + 1 photo | Qui soigne (infirmières + médecin) et la promesse d'un suivi par une seule personne | Après la promesse, la preuve. La photo est alignée sur la colonne de texte. Retirés : la photo décorative des flacons et la légende (promesse cachée en 14 px, intégrée au texte) |
| Liste des soins (nom, effet, durée, prix) | Répondre à « combien et combien de temps » | Un menu plutôt que des cartes : se compare d'un coup d'œil, prix en chiffres alignés à droite |
| Photo collante des soins | Illustrer le soin qu'on lit | Ordinateur seulement, colonne de gauche (au survol). Absente sur téléphone, où elle allongerait la page |
| Première visite (3 étapes) | Lever la peur de la 1re fois et de la pression de vente | Juste après les prix, au moment où naît l'hésitation |
| Avis (un à la fois, « Avis simulé ») | Preuve sociale | Section foncée : la seule rupture de rythme de la page, pour le témoignage |
| FAQ | Dernières objections (douleur, durée, coût, qui) | Juste avant le contact |
| Pied de page foncé (fusionné avec « Venez nous voir ») | Fermer la page avec tout ce qu'on cherche à la fin | Un seul bloc : pas d'adresse ni d'heures en double. Fond encre pour marquer clairement la fin |
| ↳ Venez nous voir | Téléphone, courriel, adresse + itinéraire, heures, bouton d'appel | En tête du pied de page : c'est la dernière information que l'on vient chercher |
| ↳ Nom + « Médecine esthétique · Montréal » + mention des soins sous supervision médicale | Identité et crédibilité professionnelle | Première colonne, lecture de gauche à droite |
| ↳ Soins / La clinique | Plan du site pour qui arrive en bas, et liens internes utiles au référencement | Colonnes du milieu, du plus consulté au moins consulté |
| ↳ Suivre + langue | Instagram (essentiel en esthétique), Facebook, autre langue | Dernière colonne. Les réseaux sont masqués s'ils ne sont pas fournis par l'ERP |
| ↳ Avertissement | Résultats variables, consultation requise, prix indicatifs : norme des sites médicaux | Sous les liens, en petit |
| ↳ Barre légale | ©, politique de confidentialité (Loi 25 : finalités, droits, responsable PRP), conditions d'utilisation, crédits photo, agence | Tout en bas, convention universelle. Les textes légaux s'ouvrent dans un panneau de la page, pas dans une fenêtre du navigateur |
| Bouton menu flottant (≤ 980 px) | Naviguer | En bas à droite, zone du pouce. Toujours visible ; passe en clair sur les zones foncées. Le menu monte du bas, et le × prend la place du bouton |
| Barre CTA téléphone | L'action principale toujours à portée | En bas, à gauche du bouton menu. Masquée dans le pied de page, qui a son propre bouton d'appel |
| Grain papier (4 %) | Chaleur tactile, signe d'un site fait à la main | Toute la page, presque invisible |

## CTA
- Plein, libellé « Prendre rendez-vous », texte encre en gras.
- **Couleur réservée `--cta`** : utilisée uniquement pour les boutons d'action, jamais pour du texte, une icône ou un accent. Ainsi, « cette couleur = je peux réserver » se comprend d'un coup d'œil. L'argile reste pour les accents non cliquables, la crème pour le texte sur fond foncé.
- Teinte moyenne avec texte encre : 4,5:1 pour le libellé, et 3,2 à 3,6:1 contre le papier, l'encre et la photo du hero. La même couleur marche partout, sans inversion.
- **Choisi : corail #D46249** (survol #DE765E), le 2026-12-12. `lagune` #4B9184 et `rose` #C56778 restent disponibles comme réglage par démo (`ctaColor`, aperçu avec `?ctac=`).
- Chaque CTA (et chaque ligne de soin, avec ce soin présélectionné) ouvre le panneau de réservation. Si le client a son propre outil (`bookingUrl`), les CTA y mènent à la place.
- Une animation discrète, seulement sur le CTA visible : `ctaAnim` = `a` souffle (anneau qui respire), `b` reflet (lumière qui traverse), `c` élan (la flèche avance). **Choisi : A, souffle** (2026-12-12). B et C restent disponibles comme réglage par démo (`?cta=b|c` pour les voir).
- Respecte « réduire les animations » du système (forcer avec `?motion=1`).

All copy lives in `CONTENT` (FR + EN) in index.html so the ERP can fill it later.

## Option dans l'ERP (en test)

- Choix manuel par démo : ERP › Démos › Design › « Modèle de site » › « Médecine esthétique (option en test) », champ `siteDesign: 'medspa'`. Le défaut reste « Classique immersif ».
- `/d/<slug>` (template-loader.js) renvoie vers `/demo/medspa/?id=…`, qui remet l'adresse `/d/<slug>`. Visite du prospect suivie comme les autres démos (`?staff=1` pour l'équipe).
- La page prend de la démo : nom, téléphone, courriel, adresse, horaires, titre et texte du hero, texte « À propos », soins (titre, description, prix, photo), photos, avis (« Avis simulé » seulement si `sample`), réseaux sociaux, réglages de réservation.
- Retirés pour une démo, car ce seraient des affirmations sur la clinique : qui fait les soins, consultation gratuite, suivi sans frais, mention du médecin.
- Langues : français + anglais si la seconde langue est le français ; anglais seulement si c'est l'espagnol ou le coréen (textes fixes de la page pas encore traduits).
- Pas encore sur cette page : logo, couleurs de la démo, agent IA, prix Quasar, sections personnalisées, pages secondaires.

## Réservation

- Panneau `<dialog>` sur la page (aucune boîte de dialogue du navigateur) : prénom, nom, téléphone, courriel, soin, créneau, précision facultative. Le message dit de ne pas écrire de détails médicaux (Loi 25 : on ne recueille que le nécessaire), avec un lien vers la politique de confidentialité.
- Même logique que les autres démos (`/demo/booking.js` + `template-loader.js`) : créneaux libres, puis la demande et la plage réservée écrites ensemble dans `demos/{id}` (deux visiteurs n'obtiennent jamais la même plage), puis le courriel de confirmation (`/api/demos/{id}/mockup-email`). Les demandes arrivent dans l'ERP comme pour les autres démos.
- Démo liée par `?id=` ou `CONTENT.demoId` : les réglages de réservation de l'ERP décident (désactivée = simple demande, sans créneaux).
- Sans démo liée : aperçu, avec les créneaux de `CONTENT.booking`, et rien n'est envoyé (la confirmation le dit).
- Créneau choisi en encre (un état), bouton d'envoi en corail (l'action).

## Photos
Free-licence Unsplash photos, hotlinked from images.unsplash.com (sized with ?w=…&auto=format), credited in the footer.
Picked for one warm, low-key mood: brown, bronze, skin tones, soft directional light. No blue gloves, no clinical white, no syringes.
- Hero + intro lounge: Sherzod Gulomov (same interior set)
- Facial, microneedling, peel: kimia kazemi (same shoot)
- Portraits: Fleur Kaan, Eze Joseph, Alef Morais
Phone hero focus: `--hero-focus-m` (default 78% 50%, on the armchairs).

## Typography details
- Hero headline: three short lines, one thought each, kept left so the photo's subject stays clear.
- Headings balanced (`text-wrap: balance`), paragraphs `pretty`.
- French follows Quebec (OQLF) usage: no space before ? and !, « » with non-breaking spaces, "10 h" never split.
- Prices in tabular figures so the column lines up.
