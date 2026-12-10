# TerraProxi — Scénarios de test

Ce document rejoue onze situations réelles, du point de vue d'un client, d'un producteur ou d'un
administrateur : un mot de passe oublié, un remboursement demandé, un panier plus gros que le stock,
une carte refusée… Il complète le [guide utilisateur](guide-utilisateur.md), qui décrit le parcours
normal, et le [plan de tests](tests.md), qui liste les tests automatisés.

> **Comment lire ce document** — chaque scénario donne son **objectif**, ses **préconditions**, ses
> **étapes**, le **résultat attendu** et le **résultat observé**. Le résultat attendu cite le code, les
> specs et les tests sur lesquels il s'appuie. Les numéros orange (①, ②…) sur les captures renvoient
> aux étapes numérotées du texte.

## Campagne du 10 décembre 2026

| Élément | Valeur |
|---|---|
| Site web | `http://localhost:3000`, code identique à `main` (commit `8acfc89`) |
| API | `http://localhost:3002`, version 1.2.0, code identique à `main` |
| Données | base de démo du seed (`pnpm db:seed`) |
| Comptes | `jean@exemple.com` (consommateur), `ferme@exemple.com` (producteur, Ferme des Garrigues), `admin@terraproxi.fr` (administrateur), voir `docs/setup.md` ; **Léa Bernard** (`lea.bernard.recette@exemple.com`), compte consommateur créé pour la campagne et supprimé au scénario 11 |
| Paiement | Stripe **n'est pas configuré** sur ce poste (clés d'exemple) : les étapes de paiement en ligne s'appuient sur les tests d'intégration, où Stripe est simulé |
| Tests automatisés | CI GitHub Actions sur `main`, exécution `48548290768` du 10/12/2026 : 184 tests API réussis, 0 échec |

Les scénarios ont été joués sur le site web, dans un navigateur piloté par Playwright (fenêtre de
1100 × 760). Quand l'application mobile se comporte autrement, le résultat attendu le précise
d'après son code (`apps/mobile/src`).

## Synthèse

| # | Scénario | Profil | Résultat |
|---|---|---|---|
| 1 | Se tromper plusieurs fois de mot de passe | Consommateur | ⚠️ Conforme, avec écarts |
| 2 | Commander plus que le stock disponible | Consommateur | ✅ Conforme, écart mineur |
| 3 | Carte refusée au paiement | Consommateur | ✅ Conforme en CI, non jouable sur ce poste |
| 4 | Demander un remboursement | Consommateur | ⚠️ Pas de demande en libre-service |
| 5 | Écrire à un producteur et être notifié | Consommateur, producteur | ✅ Conforme |
| 6 | Session expirée pendant la navigation | Consommateur | ✅ Conforme, écart mineur |
| 7 | Faire avancer une commande jusqu'à la remise | Producteur | ✅ Conforme |
| 8 | Ouvrir l'espace Administration sans en avoir le rôle | Consommateur | ✅ Conforme |
| 9 | Suspendre puis réactiver un compte | Administrateur | ✅ Conforme, écart à arbitrer |
| 10 | Télécharger ses données | Consommateur | ✅ Conforme |
| 11 | Supprimer son compte avec une commande en cours | Consommateur, producteur | ✅ Conforme |

✅ conforme au résultat attendu · ⚠️ conforme au code, mais une fonction attendue par l'utilisateur
manque. Les écarts sont repris dans le [tableau final](#écarts-relevés).

---

## Pour les consommateurs

### Scénario 1 — Se tromper plusieurs fois de mot de passe

**Objectif** — Vérifier qu'un compte résiste à une série de mauvais mots de passe, et voir ce que
l'utilisateur légitime rencontre ensuite.

**Préconditions** — Compte `jean@exemple.com` du seed. Aucun échec de connexion récent pour ce compte
depuis ce poste.

**Étapes**

<p align="center"><img src="images/scenarios-de-test/s01-mot-de-passe-incorrect.png" alt="Page Connexion avec le message Email ou mot de passe incorrect" width="100%"></p>

1. Sur **Connexion**, saisir `jean@exemple.com` et un mauvais mot de passe, puis cliquer **Se connecter** ①.
2. Recommencer jusqu'à cinq échecs.

<p align="center"><img src="images/scenarios-de-test/s01-connexion-bloquee.png" alt="Page Connexion avec le message Trop de tentatives de connexion, réessayez dans 15 min" width="100%"></p>

3. Faire une sixième tentative, puis une septième avec le **bon** mot de passe ②.
4. Depuis le même poste, se connecter avec un autre compte (`ferme@exemple.com`).

**Résultat attendu**

- Échecs 1 à 5 : refus « Email ou mot de passe incorrect » (401). Le message est le même si l'email
  n'existe pas, et la réponse prend le même temps : on ne peut pas deviner les comptes inscrits
  (`apps/api/src/routes/auth.routes.ts`, route `POST /auth/login`).
- À partir de la sixième tentative, **même avec le bon mot de passe** : refus 429 « Trop de tentatives de
  connexion. Réessayez dans quelques minutes. » avec l'en-tête `Retry-After`. Le site ajoute le délai
  calculé à partir de cet en-tête (`apps/web/src/services/api.ts`, `apiErrorMessage`).
- Le blocage dure 15 minutes et vise le couple adresse IP + email. Au-delà de 30 échecs depuis une même
  IP, tous les comptes sont bloqués depuis cette IP (`apps/api/src/utils/rate-limit.ts`).
- Une connexion réussie avant le blocage remet le compteur du compte à zéro.
- Sur mobile, une alerte « Trop de tentatives » affiche le message de l'API, sans le délai précis
  (`apps/mobile/src/services/api.ts`, `authErrorTitle`).
- Specs : `specs/features/auth.feature`, « Force brute sur un compte » et « Une connexion réussie remet
  le compteur à zéro ». Tests : `admin-security.test.ts`, « force brute : 5 échecs puis 429 avec
  Retry-After, même avec le bon mot de passe ».

**Résultat observé** — ⚠️ Conforme, avec écarts.

- Tentatives 1 à 5 : « Email ou mot de passe incorrect » ①.
- Tentatives 6 et 7, bon mot de passe compris : « Trop de tentatives de connexion. Réessayez dans
  quelques minutes. Réessayez dans 15 min. » ②. L'API répond 429 avec `Retry-After: 895` (secondes).
- `ferme@exemple.com` se connecte normalement depuis le même poste : seul le compte visé est bloqué.
- Écarts :
  - **Aucun parcours « mot de passe oublié »** : ni lien sur la page de connexion, ni route dans l'API.
    Un utilisateur qui a vraiment oublié son mot de passe ne peut pas le réinitialiser seul.
  - Le titulaire du compte n'est prévenu ni par email ni par notification des tentatives échouées.
  - Le message répète « Réessayez » : la phrase de l'API, puis le délai ajouté par le site.
  - Les compteurs sont gardés en mémoire : ils repartent à zéro au redémarrage de l'API et ne sont pas
    partagés entre plusieurs instances (limite indiquée dans `rate-limit.ts`).

### Scénario 2 — Commander plus que le stock disponible

**Objectif** — Un client veut 25 boîtes d'œufs alors que le producteur n'en a que 24 : vérifier que la
commande est refusée proprement et qu'aucun stock n'est perdu.

**Préconditions** — Compte `jean@exemple.com`. Produit **Œufs Plein Air** de la Ferme des Garrigues,
24 en stock (seed). Panier vide.

**Étapes**

1. Ouvrir la fiche **Œufs Plein Air**, saisir 30 dans **Quantité** puis cliquer **Ajouter au panier**.
2. Dans **Mon panier**, cliquer **+** pour passer à 25 boîtes ①.
3. Cliquer **Commander** ②.

<p align="center"><img src="images/scenarios-de-test/s02-stock-insuffisant.png" alt="Panier avec 25 boîtes d'œufs et le message Stock insuffisant pour Œufs Plein Air" width="100%"></p>

**Résultat attendu**

- Sur la fiche produit, la quantité est plafonnée au stock affiché (`apps/web/src/pages/public/ProductDetailPage.tsx`).
- Le panier ne connaît pas le stock : **+** va jusqu'à 999 (`apps/web/src/contexts/CartContext.tsx`).
- À la commande, l'API réserve le stock par une mise à jour conditionnelle, dans une transaction. Si le
  stock manque, elle répond 400 « Stock insuffisant pour Œufs Plein Air » et ne décrémente rien
  (`apps/api/src/routes/orders.routes.ts`, `POST /orders`).
- Le panier affiche « Ferme des Garrigues : Stock insuffisant pour Œufs Plein Air » et garde les produits
  (`apps/web/src/pages/consumer/CartPage.tsx`). Avec plusieurs producteurs, les autres commandes sont
  créées et le message le signale. Sur mobile, une alerte « Commande incomplète » liste les refus
  (`apps/mobile/src/screens/CartScreen.tsx`).
- Deux commandes simultanées ne vendent jamais la même unité.
- Specs : `specs/features/cart-orders.feature`, « Stock insuffisant » et « Commandes simultanées ».
  Tests : `orders.test.ts`, « stock insuffisant → 400, rien n'est décrémenté » et « commandes
  simultanées : jamais de survente ».

**Résultat observé** — ✅ Conforme, écart mineur.

- Saisir 30 sur la fiche donne 24. Dans le panier, **+** passe à 25 ①.
- **Commander** affiche « Ferme des Garrigues : Stock insuffisant pour Œufs Plein Air » ② ; le panier est
  conservé et le stock reste à 24.
- Écart mineur : le panier laisse dépasser le stock, l'erreur n'arrive qu'à la commande et n'indique pas
  combien d'unités restent disponibles.

### Scénario 3 — Carte refusée au paiement

**Objectif** — La banque refuse la carte du client : vérifier qu'il est prévenu, que sa commande reste
payable, puis qu'elle est libérée s'il ne paie jamais.

**Préconditions** — Compte `jean@exemple.com`. Pour le paiement réel : clés Stripe de test sur le serveur
et `stripe listen` pour recevoir les webhooks (`docs/tests.md`, §3).

**Étapes**

1. Ajouter 2 **Tomates Anciennes** au panier puis cliquer **Commander** : la page **Paiement** s'ouvre ①.
2. Payer avec la carte de test refusée de Stripe `4000 0000 0000 0002`.
3. Ouvrir **Notifications**.
4. Ne pas repayer pendant plus d'une heure.

<p align="center"><img src="images/scenarios-de-test/s03-paiement-indisponible.png" alt="Page Paiement avec le message Le paiement en ligne n'est pas encore disponible sur ce site" width="100%"></p>

**Résultat attendu**

- La commande est créée « En attente de paiement » et le stock est réservé.
- Stripe refuse la carte dans le formulaire : son message d'erreur s'affiche sous le formulaire et le
  bouton **Payer** redevient actif (`apps/web/src/pages/consumer/CheckoutPage.tsx`). Sur mobile, une
  alerte « Paiement refusé » reprend le message de Stripe (`apps/mobile/src/screens/CheckoutScreen.tsx`).
  TerraProxi ne voit jamais la carte.
- Le webhook `payment_intent.payment_failed` crée la notification « Paiement refusé — Le paiement de votre
  commande n'a pas abouti. Vous pouvez réessayer depuis vos commandes. ». La commande reste payable
  (`apps/api/src/routes/stripe.routes.ts`).
- Sans paiement, la tâche de maintenance (toutes les 5 minutes) annule la commande au bout de 60 minutes,
  remet le stock et envoie « Commande expirée — Votre commande chez … n'a pas été payée à temps : elle est
  annulée. » (`apps/api/src/services/order-lifecycle.service.ts`, `maintenance.service.ts`).
- Specs : `specs/features/notifications.feature`, « Paiement refusé » ; `cart-orders.feature`,
  « Commande jamais payée ». Tests : `payments.test.ts`, « paiement refusé : le client est prévenu, la
  commande reste payable » et « commande jamais payée : expirée après le délai, stock libéré, client notifié ».

**Résultat observé** — ✅ Conforme en CI, non jouable sur ce poste.

- Étape 1 : la commande est créée et le stock passe de 48 à 46. Sans clé Stripe, la page affiche « Le
  paiement en ligne n'est pas encore disponible sur ce site. Votre commande est enregistrée : vous pourrez
  la régler depuis son détail dès son ouverture, ou l'annuler si besoin. » ① ; l'API répond 503
  « Paiement indisponible : Stripe n'est pas configuré ».
- Étapes 2 et 3 : non jouées ici. Les deux tests d'intégration ci-dessus sont réussis en CI.
- Étape 4 : constatée en conditions réelles sur la base de démo. Une commande non payée, passée à 12 h 13
  chez la Boucherie des Terroirs, a été annulée à 13 h 13 avec la notification « Commande expirée » (capture
  du scénario 5, encadré ⑥).

### Scénario 4 — Demander un remboursement

**Objectif** — Un client ne veut plus de sa commande et demande à être remboursé : vérifier ce que la
plateforme lui permet, avant et après le paiement.

**Préconditions** — Compte `jean@exemple.com` avec la commande non payée du scénario 3, et une commande
**Prête** de 15,50 € à la Ferme des Garrigues (2 Tomates Anciennes et 1 boîte d'œufs, en livraison).

**Étapes**

<p align="center"><img src="images/scenarios-de-test/s04-annulation-avant-paiement.png" alt="Détail d'une commande annulée par le client, avec le message de remise en stock" width="100%"></p>

1. **Commandes** → commande non payée → **Annuler la commande**, puis confirmer « Annuler cette commande ? ».
   Le statut ① et la frise ② changent.

<p align="center"><img src="images/scenarios-de-test/s04-commande-prete.png" alt="Détail d'une commande prête côté client, sans bouton d'annulation ni de remboursement" width="100%"></p>

2. Ouvrir la commande **Prête** ③ et chercher une action d'annulation ou de remboursement ④.
3. Écrire au producteur pour demander le remboursement (scénario 5).

**Résultat attendu**

- **Avant paiement**, le client annule seul : rien n'est débité, le stock est remis et, si un paiement était
  commencé, il est annulé chez Stripe. Si le paiement vient d'être validé, l'annulation est refusée (409)
  (`apps/api/src/services/order-status.ts`, `order-lifecycle.service.ts`).
- **Après paiement**, le client ne peut plus annuler : le bouton disparaît
  (`apps/web/src/pages/orders/OrderDetailPage.tsx`) et l'API répond 409. Aucun écran ni aucune route ne
  permet de demander un remboursement.
- Seul le producteur peut annuler une commande **Payée** ou **En préparation**. Le client est alors remboursé
  intégralement par Stripe, le stock est remis et le client reçoit « Commande annulée — … a annulé votre
  commande. Vous êtes remboursé de 15,50 €. ».
- Une commande **Prête** ou **Terminée** ne peut plus être annulée, ni par le client, ni par le producteur.
- Si Stripe confirme un paiement pour une commande annulée entre-temps, il est remboursé automatiquement
  (« Paiement remboursé »). Le remboursement porte toujours sur le montant total.
- Specs : `specs/features/cart-orders.feature`, « Le client annule une commande non payée », « Le client
  ne peut plus annuler une commande payée », « Le producteur annule une commande payée ». Tests :
  `orders.test.ts`, « annulation par le client : remet le stock ; impossible une fois payée » ;
  `payments.test.ts`, « le producteur annule une commande payée : remboursement intégral et stock remis ».

**Résultat observé** — ⚠️ Conforme au code, mais pas de demande de remboursement en libre-service.

- Étape 1 : statut **Annulée** ① et message « Cette commande a été annulée ; les quantités ont été remises
  en stock. » ② ; le stock des tomates revient de 46 à 48.
- Étape 2 : commande **Prête** ③, aucun bouton dans l'encadré ④. Par l'API, l'annulation est refusée au
  client comme au producteur : 409 « Transition READY → CANCELLED non autorisée ».
- Remboursement d'une commande payée par le producteur : test d'intégration réussi en CI, non jouable ici
  sans Stripe.
- Écarts :
  - **Pas de demande de remboursement en libre-service** : le client doit écrire au producteur, et rien ne
    trace sa demande.
  - **Aucun remboursement possible une fois la commande prête**, même pour un produit abîmé ou une livraison
    manquée : ni le producteur ni l'administrateur n'ont d'outil pour cela.
  - Pas de remboursement partiel (un article manquant dans une commande).

### Scénario 5 — Écrire à un producteur et être notifié

**Objectif** — Le client du scénario 4 écrit au producteur pour demander l'annulation de sa commande :
vérifier l'acheminement des messages, les non-lus et les notifications des deux côtés.

**Préconditions** — Comptes `jean@exemple.com` et `ferme@exemple.com`, connectés dans deux navigateurs.

**Étapes**

<p align="center"><img src="images/scenarios-de-test/s05-message-client.png" alt="Conversation du client avec la Ferme des Garrigues et champ de saisie" width="100%"></p>

1. Jean ouvre la fiche de la Ferme des Garrigues, clique **💬 Contacter le producteur**, écrit sa demande
   puis clique **Envoyer** ① ; il envoie un second message. Les deux messages apparaissent dans le fil ②.

<p align="center"><img src="images/scenarios-de-test/s05-messagerie-producteur.png" alt="Messagerie du producteur avec le badge de messages non lus" width="100%"></p>

2. Côté producteur, le menu **Messages** porte un badge ③ et la conversation avec Jean Dupont indique ses
   messages non lus ④.
3. Le producteur ouvre la conversation et répond.

<p align="center"><img src="images/scenarios-de-test/s05-notifications-client.png" alt="Page Notifications du client avec la réponse du producteur et une commande expirée" width="100%"></p>

4. Jean ouvre **Notifications** ⑤.

**Résultat attendu**

- Les messages sont enregistrés sans les espaces en bord. La boîte de réception compte une conversation par
  interlocuteur, avec le dernier message et le nombre de non-lus ; ouvrir le fil les marque comme lus
  (`apps/api/src/routes/messages.routes.ts`).
- Le destinataire reçoit **une seule** notification « Nouveau message de … » avec l'aperçu du premier
  message (120 caractères) tant qu'il ne l'a pas lue : pas de rafale pendant une discussion.
- Le client voit le nom de l'exploitation (« Ferme des Garrigues »), le producteur celui du client.
- La messagerie relie un client et un producteur : un client qui écrit à un autre client est refusé (403).
- Specs : `specs/features/messaging.feature` ; `notifications.feature`, « Nouveau message sans rafale
  (NOTIF-3) ». Tests : `rgpd-messages.test.ts`, « envoi, boîte de réception, non-lus puis lecture » ;
  `notifications.test.ts`, « nouveau message : une seule notification tant que la précédente n'est pas
  lue » ; `admin-security.test.ts`, « messagerie : deux clients ne peuvent pas s'écrire ».

**Résultat observé** — ✅ Conforme.

- Fil du client ② ; côté producteur, badge **Messages 2** ③ et conversation « Jean Dupont » avec 2 non-lus ④.
- Pour ces deux messages, le producteur n'a qu'une notification non lue : « Nouveau message de Jean Dupont »,
  avec l'aperçu du premier message coupé à 120 caractères.
- Jean reçoit « Nouveau message de Ferme des Garrigues » avec l'aperçu de la réponse ⑤.
- Léa Bernard (cliente) écrivant à Jean (client) par l'API : 403 « La messagerie relie un client et un
  producteur ».
- ⑥ : notification « Commande expirée » constatée au scénario 3.

### Scénario 6 — Session expirée pendant la navigation

**Objectif** — Le jeton de connexion expire pendant que le client navigue, puis la session ne peut plus être
renouvelée (sept jours sans visite, mot de passe changé, compte suspendu) : vérifier ce qu'il voit.

**Préconditions** — `jean@exemple.com` connecté sur le site, page **Mes commandes**.

**Étapes**

1. Le jeton d'accès expire. Pour le simuler, on remplace sa valeur dans le stockage du navigateur : l'API
   répond exactement comme pour un jeton expiré (401 « Token invalide ou expiré »).
2. Recharger la page.
3. Le jeton de renouvellement devient invalide à son tour (simulé de la même façon).
4. Rouvrir **Mes commandes** ①.

<p align="center"><img src="images/scenarios-de-test/s06-session-expiree.png" alt="Page Connexion affichée après la perte de la session, sans message d'explication" width="100%"></p>

**Résultat attendu**

- Le jeton d'accès vit 15 minutes, le jeton de renouvellement 7 jours ; ce dernier ne sert qu'une fois et
  seule son empreinte est stockée (`apps/api/src/utils/tokens.ts`, `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`).
- Sur une réponse 401, le site échange une fois le jeton de renouvellement et rejoue la requête, sans rien
  montrer à l'utilisateur (`apps/web/src/services/api.ts`) ; le mobile fait de même (`apps/mobile/src/services/api.ts`).
- Si le renouvellement est refusé, le site efface la session et renvoie vers **Connexion**. Le mobile affiche
  l'alerte « Session expirée — Veuillez vous reconnecter pour continuer. » (`apps/mobile/src/store/auth.store.ts`).
- Specs : `specs/features/auth.feature`, « Le refresh token est à usage unique » et « Route protégée sans
  jeton ou avec un jeton invalide ». Tests : `auth.test.ts`, « refresh token : usage unique puis rejet ;
  logout le révoque ».

**Résultat observé** — ✅ Conforme, écart mineur.

- Étape 2 : la page s'affiche normalement avec les 9 commandes de Jean. Le site a appelé une fois
  `/auth/refresh` et a remplacé le jeton de renouvellement.
- Étape 4 : retour à **Connexion** ①, session effacée du navigateur.
- Écart mineur : le site n'affiche aucun message (le mobile, lui, prévient). Après reconnexion, le client
  revient à l'accueil et non à la page qu'il consultait, car la redirection ne la mémorise pas.

---

## Pour les producteurs (site web)

### Scénario 7 — Faire avancer une commande jusqu'à la remise

**Objectif** — Le producteur remet une commande prête : vérifier les transitions permises, les refus et les
notifications du client.

**Préconditions** — Compte `ferme@exemple.com` ; commande de Jean **Prête** (15,50 €, livraison). Une commande
ne passe en **Payée** que par le webhook Stripe : le début du parcours (Payée → En préparation → Prête)
s'appuie sur les tests d'intégration.

**Étapes**

<p align="center"><img src="images/scenarios-de-test/s07-commande-prete-producteur.png" alt="Détail d'une commande prête côté producteur avec le bouton Marquer comme remise" width="100%"></p>

1. **Commandes reçues** → **Détail** de la commande : la frise **Avancement** montre **Prête** ①.
2. Cliquer **Marquer comme remise** ②.

**Résultat attendu**

- Le producteur fait passer la commande de **Payée** à **En préparation**, **Prête** puis **Terminée**. Il peut
  l'annuler, avec remboursement, tant qu'elle est **Payée** ou **En préparation**, mais plus une fois **Prête**.
  Toute autre transition est refusée : 409 « Transition … non autorisée » (`apps/api/src/services/order-status.ts`).
- Le site n'affiche que les actions permises (`apps/web/src/components/orders/ProducerOrderActions.tsx`).
- Le client reçoit « Commande en préparation », puis « Commande prête » : « … est prête et va vous être
  livrée. » en livraison, « … vous pouvez venir la retirer. » en retrait. La remise ne déclenche pas de
  notification (`order-lifecycle.service.ts`, `statusNotification`).
- Specs : `specs/features/cart-orders.feature`, « Le producteur fait avancer une commande payée » ;
  `notifications.feature`, « Commande prête (NOTIF-2) ». Tests : `orders.test.ts`, « parcours complet PAID →
  PREPARING → READY → COMPLETED par le producteur » ; `notifications.test.ts`, « commande prête : le client
  est notifié selon le mode de remise ».

**Résultat observé** — ✅ Conforme.

- Sur la commande prête, la seule action proposée est **Marquer comme remise** ② ; pas de bouton d'annulation.
- Après le clic : statut **Terminée**, plus aucune action ; Jean ne reçoit pas de notification.
- Annulation forcée par l'API : 409 « Transition READY → CANCELLED non autorisée ».
- Notifications « en préparation » et « prête » : test d'intégration réussi en CI ; non rejouées ici, la
  commande étant déjà prête au début de la campagne.
- Écart de documentation : le guide utilisateur indique « Le client est prévenu à chaque étape », alors que
  la remise ne notifie pas (comportement voulu par la spec NOTIF-2).

---

## Pour les administrateurs et la sécurité

### Scénario 8 — Ouvrir l'espace Administration sans en avoir le rôle

**Objectif** — Un client curieux tape l'adresse de l'espace Administration : vérifier qu'il n'accède ni à
l'écran ni aux données.

**Préconditions** — `jean@exemple.com` connecté sur le site.

**Étapes**

1. Saisir `/admin` dans la barre d'adresse.
2. Avec un outil technique, appeler `GET /api/admin/stats` avec le jeton de Jean, puis sans jeton.

<p align="center"><img src="images/scenarios-de-test/s08-admin-redirection.png" alt="Accueil du site affiché après la saisie de /admin par un consommateur, menu sans lien Administration" width="100%"></p>

**Résultat attendu**

- Le site renvoie vers l'accueil du rôle (l'accueil pour un client), sans afficher l'espace
  (`apps/web/src/App.tsx`, `RequireAuth.tsx`, `utils/redirect.ts`). Le menu ne propose pas **Administration**.
- L'API relit le rôle en base à chaque requête : 403 « Accès non autorisé pour ce rôle » avec le jeton d'un
  client, 401 « Token manquant » sans jeton (`apps/api/src/middlewares/auth.middleware.ts`, `admin.routes.ts`).
- Le rôle administrateur ne s'obtient pas à l'inscription (seuls Consommateur et Producteur sont acceptés).
- Specs : `specs/features/admin.feature`, « Accès réservé » ; `auth.feature`, « Rôle insuffisant ». Tests :
  `admin-security.test.ts`, « réservé au rôle ADMIN ».

**Résultat observé** — ✅ Conforme.

- `/admin` affiche l'accueil, menu sans **Administration** ①.
- API : 403 « Accès non autorisé pour ce rôle » avec le jeton de Jean, 401 « Token manquant » sans jeton.

### Scénario 9 — Suspendre puis réactiver un compte

**Objectif** — Un administrateur suspend un compte (fraude, abus) : vérifier que l'accès est coupé tout de
suite, puis rendu à la réactivation.

**Préconditions** — `admin@terraproxi.fr` ; Léa Bernard connectée dans un autre navigateur.

**Étapes**

<p align="center"><img src="images/scenarios-de-test/s09-compte-suspendu.png" alt="Liste des comptes de l'administration avec Léa Bernard suspendue et le bouton Réactiver" width="100%"></p>

1. **Administration** → rechercher « lea.bernard » ① → **Chercher**.
2. Cliquer **Suspendre** et confirmer : l'état passe à **Suspendu** ②.
3. Côté Léa : ouvrir **Mes commandes**, puis essayer de se reconnecter.
4. Cliquer **Réactiver** ③ et confirmer ; Léa se reconnecte.

**Résultat attendu**

- La suspension révoque toutes les sessions du compte. Le jeton d'accès est refusé dès la requête suivante,
  sans attendre son expiration : 401 « Compte désactivé ou supprimé » (`apps/api/src/routes/admin.routes.ts`,
  `middlewares/auth.middleware.ts`).
- La connexion d'un compte suspendu est refusée avec le message générique « Email ou mot de passe incorrect »
  (`auth.routes.ts`).
- Un administrateur ne peut pas suspendre son propre compte (400). Après réactivation, la connexion refonctionne.
- Specs : `specs/features/admin.feature`, « Suspension d'un compte » ; `auth.feature`, « Compte suspendu ou
  supprimé ». Tests : `admin-security.test.ts`, « suspension : accès coupé immédiatement, sessions révoquées,
  réactivation possible ».

**Résultat observé** — ✅ Conforme, écart à arbitrer.

- Confirmations : « Suspendre le compte de Léa Bernard ? Ses sessions seront coupées immédiatement. », puis
  « Réactiver le compte de Léa Bernard ? ». États **Suspendu** ② puis **Actif**.
- Le jeton de Léa est refusé (401 « Compte désactivé ou supprimé ») ; son navigateur revient à **Connexion**
  et sa tentative affiche « Email ou mot de passe incorrect ». Après réactivation, elle se reconnecte.
- Écart à arbitrer : Léa ne sait pas que son compte est suspendu. Elle voit le même message qu'après une
  erreur de mot de passe et ne reçoit ni motif ni contact.

---

## Données personnelles & RGPD

### Scénario 10 — Télécharger ses données

**Objectif** — Un client exerce son droit d'accès et de portabilité.

**Préconditions** — `jean@exemple.com` connecté.

**Étapes**

1. **Mon compte** → **Mes données personnelles** → **Télécharger mes données (JSON)** ①.
2. Ouvrir le fichier téléchargé.

<p align="center"><img src="images/scenarios-de-test/s10-export-donnees.png" alt="Page Mon compte avec le bouton Télécharger mes données (JSON)" width="100%"></p>

**Résultat attendu**

- Un fichier `terraproxi-mes-donnees.json` contenant : date de l'export, profil (avec la date du consentement
  RGPD), fiche producteur (`null` pour un client), commandes avec leurs lignes, messages envoyés et reçus,
  notifications, agenda, newsletters et photos. Aucun mot de passe, même chiffré
  (`apps/api/src/routes/users.routes.ts`, `GET /users/me/export`). Sur mobile : **Exporter mes données**.
- Specs : `specs/features/rgpd.feature`, « Export de mes données ». Tests : `rgpd-messages.test.ts`, « export :
  toutes mes données, en pièce jointe JSON ».

**Résultat observé** — ✅ Conforme.

- Fichier `terraproxi-mes-donnees.json` : profil (identifiant, email, prénom, nom, rôle, téléphone, avatar,
  consentement aux newsletters, date d'inscription, consentement RGPD et sa date, dernière mise à jour),
  fiche producteur `null`, 9 commandes, 9 messages, 3 notifications, agenda, newsletters et photos vides.
- Aucun champ de mot de passe dans le fichier.

### Scénario 11 — Supprimer son compte avec une commande en cours

**Objectif** — Vérifier le droit à l'oubli quand une commande est en cours : client avec une commande non
payée, producteur avec une commande payée non remise.

**Préconditions** — Léa Bernard (réactivée au scénario 9) avec une commande non payée de 3 Tomates Anciennes
(13,50 €) à la Ferme des Garrigues. Compte `ferme@exemple.com` avec la commande **Prête** de Jean, avant sa
remise au scénario 7.

**Étapes**

1. Léa : **Mon compte** → **Supprimer mon compte**, puis confirmer.

<p align="center"><img src="images/scenarios-de-test/s11-commande-client-supprime.png" alt="Commandes reçues du producteur : commande d'un client supprimé, annulée" width="100%"></p>

2. Producteur : **Commandes reçues** ①.
3. Léa essaie de se reconnecter.

<p align="center"><img src="images/scenarios-de-test/s11-suppression-producteur-refusee.png" alt="Page Mon compte du producteur avec le refus de suppression du compte" width="100%"></p>

4. Producteur : **Mon compte** → **Supprimer mon compte** ②, puis confirmer. Lire le message ③.

**Résultat attendu**

- Client : les commandes non payées sont annulées (stock remis, paiement bloqué chez Stripe). Le compte, les
  messages, les notifications, les photos et les sessions sont supprimés. Les commandes passées sont
  conservées sans le client, au nom de « Client supprimé » (`apps/api/src/routes/users.routes.ts`,
  `DELETE /users/me` ; `order-lifecycle.service.ts`, `closeOrdersBeforeAccountDeletion` ; ADR 0003).
- Le site déconnecte l'utilisateur et revient à l'accueil ; la connexion devient impossible.
- Producteur avec une commande **Payée**, **En préparation** ou **Prête** : refus 409 « Des commandes payées sont
  en cours : remettez-les ou annulez-les avant de supprimer le compte ». Le compte est conservé.
- Specs : `specs/features/rgpd.feature`, « Droit à l'oubli d'un consommateur », « Producteur avec des commandes
  payées », « Commandes non payées ». Tests : `admin-security.test.ts`, « un producteur avec une commande payée
  non remise ne peut pas supprimer son compte » et « les commandes non payées du compte supprimé sont annulées
  et le stock remis » ; `rgpd-messages.test.ts`, « droit à l'oubli : compte, messages et sessions supprimés,
  commandes anonymisées ».

**Résultat observé** — ✅ Conforme.

- Confirmation : « Supprimer définitivement votre compte ? Vos messages et votre fiche producteur seront
  effacés ; vos commandes passées sont conservées de façon anonyme pour la comptabilité. ».
- Léa revient à l'accueil, déconnectée. Sa commande apparaît chez le producteur au nom de « Client supprimé »,
  **Annulée**, 3 × Tomates Anciennes, 13,50 € ① ; le stock des tomates revient de 45 à 48.
- Sa tentative de reconnexion affiche « Email ou mot de passe incorrect ».
- Producteur : « Des commandes payées sont en cours : remettez-les ou annulez-les avant de supprimer le
  compte » ③ ; le compte est conservé.

---

## Écarts relevés

| # | Écart | Scénario | Impact | Piste |
|---|---|---|---|---|
| 1 | Pas de parcours « mot de passe oublié » | 1 | Majeur : un client qui oublie son mot de passe ne récupère pas son compte seul | Réinitialisation par lien envoyé par email (spec, route, pages web et mobile) |
| 2 | Pas de demande de remboursement en libre-service ; la demande passe par la messagerie, sans trace | 4 | Majeur pour le service client | Bouton « Demander l'annulation » qui notifie le producteur et garde l'historique |
| 3 | Aucun remboursement après « Prête », ni partiel, ni par l'administrateur | 4 | Majeur en cas de litige (produit abîmé, livraison manquée) | Remboursement total ou partiel par le producteur ou l'administrateur |
| 4 | Le titulaire n'est pas prévenu des tentatives de connexion échouées | 1 | Mineur | Notification ou email au blocage du compte |
| 5 | Message de blocage redondant (« Réessayez… Réessayez dans 15 min. ») ; délai absent sur mobile | 1 | Mineur | Un seul délai, calculé à partir de `Retry-After`, sur le site et le mobile |
| 6 | Compteurs anti-force brute en mémoire | 1 | Mineur tant que l'API tourne en une seule instance | Compteurs partagés (Redis ou PostgreSQL) si l'API passe à plusieurs instances |
| 7 | Le panier laisse dépasser le stock ; l'erreur n'indique pas la quantité restante | 2 | Mineur | Limiter **+** au stock connu et indiquer la quantité disponible |
| 8 | Session perdue sur le site : aucun message, page consultée non mémorisée | 6 | Mineur | Afficher « Session expirée, reconnectez-vous » et revenir à la page demandée |
| 9 | Compte suspendu : message « Email ou mot de passe incorrect » | 9 | À arbitrer (discrétion contre clarté) | Message dédié avec un contact du support |
| 10 | Guide utilisateur : « Le client est prévenu à chaque étape », alors que la remise ne notifie pas | 7 | Documentation | Préciser le guide |

Le scénario 3 n'a pas pu être joué de bout en bout sur ce poste faute de clés Stripe de test : c'est une limite
de l'environnement, pas un écart du produit. Il est à rejouer avec la recette Stripe de `docs/tests.md` (§3).
