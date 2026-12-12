# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Priorité : Renaud et ses proches ; ensuite, toute personne qui arrive par un lien. L'application doit se comprendre sans explication de la part de Renaud.

Deux publics : la personne qui publie ses souhaits, et ses proches invités qui consultent et réservent.

## Product Purpose

Une liste de souhaits partagée en lecture seule, où les invités réservent un cadeau en secret pour éviter les doublons.

## Positioning

La personne qui a créé la liste ne voit jamais les réservations : elles ne lui sont même pas envoyées.

## Operating Context

Le lien est envoyé avant une fête ou un anniversaire ; les invités l'ouvrent souvent une seule fois, sur téléphone.

## Capabilities and Constraints

- Souhaits sans catégories (nom, description, prix, lien, image), total, tri, glisser-déposer, présence en direct, aperçu invité, lien d'édition, annulation. Import/export JSON en cours sur la branche `feat/import-export`, pas encore dans `main`.
- PWA. Cloudflare Workers, Durable Objects, R2 ; TypeScript sans framework.
- Deux accès distincts : code (lecture) et clé d'édition (32 caractères, gardée sur l'appareil ; la perdre fait perdre le droit de modifier). La clé n'est jamais diffusée.

## Brand Commitments

- Nom : KesKeJeVoeux.
- Fait partie d'une seule famille douzeEnsemble, reconnaissable d'un produit à l'autre.
- La référence est l'identité actuelle du site douzeensemble.fr (dépôt `Website`) : monogramme, orange de marque, police Bricolage Grotesque auto-hébergée. L'application s'aligne dessus au fil des chantiers ; son apparence actuelle n'est pas forcément conforme.
- Interface en français.

## Evidence on Hand

- Captures dans `Website/realisations/keskejevoeux/`, page de présentation sur douzeensemble.fr.
- Aucun témoignage, chiffre d'usage ou retour utilisateur disponible : ne pas en inventer.

## Product Principles

1. Ne jamais gâcher la surprise.
2. Un invité comprend et réserve sans compte ni explication.
3. La différence entre lecture et édition est toujours évidente.
4. Prévenir avant qu'on perde son accès d'édition.

## Accessibility & Inclusion

Cible : WCAG 2.2 AA. axe-core tourne dans les tests e2e.

Thème Auto / Clair / Sombre et réglages d'accessibilité (texte plus grand, contraste, animations réduites).
