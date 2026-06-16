# 🏠 CROUS Watcher — Surveillance des logements étudiants CROUS

Petit outil **local** (Node.js) qui surveille les logements étudiants CROUS
disponibles sur [trouverunlogement.lescrous.fr](https://trouverunlogement.lescrous.fr)
pour une zone donnée (par défaut **Nancy / Vandœuvre-lès-Nancy**) et vous
**prévient immédiatement** dès qu'un logement correspondant à vos critères apparaît :

- 📧 **Email** (Gmail / SMTP via Nodemailer)
- 💬 **Telegram** (optionnel)
- 🔔 **Notification navigateur** (optionnel, temps réel)

> Objectif : **être alerté vite** pour aller faire votre demande **vous-même** sur le site officiel.
> Cet outil **ne réserve rien**, **n'utilise jamais vos identifiants CROUS**, et **ne contourne aucune protection**.

---

## ✨ Fonctionnement (en bref)

Le site CROUS expose une **API de recherche publique** (la même que la carte du site).
L'outil envoie **une seule requête** par vérification sur la zone choisie, compare les
résultats avec ceux déjà vus, et notifie **uniquement les nouveautés** (ou les logements
qui **redeviennent disponibles**). Aucune connexion n'est nécessaire pour consulter les annonces.

```
Boucle toutes les N minutes :
   1. POST https://trouverunlogement.lescrous.fr/api/fr/search/<toolId>  (zone = bounding box)
   2. Filtre par mots-clés / prix max
   3. Compare avec l'historique local (data/store.json)
   4. Si nouveau OU redevenu disponible -> Email + Telegram + Notif navigateur
```

---

## 📦 Installation

Prérequis : **Node.js 18 ou supérieur** ([télécharger ici](https://nodejs.org)).
Vérifiez avec :

```powershell
node --version
```

Puis, dans le dossier du projet (PowerShell) :

```powershell
cd "$env:USERPROFILE\Desktop\crous-watcher"
npm install
```

---

## ⚙️ Configuration du `.env`

Copiez le modèle puis éditez-le :

```powershell
copy .env.example .env
notepad .env
```

### Email (recommandé — exemple Gmail)

1. Activez la **validation en 2 étapes** sur votre compte Google.
2. Créez un **mot de passe d'application** : <https://myaccount.google.com/apppasswords>
3. Renseignez dans `.env` :

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=votre.adresse@gmail.com
SMTP_PASS=le_mot_de_passe_application_16_caracteres
MAIL_FROM=CROUS Watcher <votre.adresse@gmail.com>
NOTIFY_EMAIL=votre.adresse@gmail.com
```

> ⚠️ N'utilisez **pas** votre mot de passe Gmail habituel : il faut un **mot de passe d'application**.

### Telegram (optionnel)

1. Sur Telegram, parlez à **@BotFather** → `/newbot` → récupérez le **token**.
2. Écrivez un message à votre nouveau bot.
3. Ouvrez `https://api.telegram.org/bot<TOKEN>/getUpdates` et copiez votre **chat id**.
4. Dans `.env` :

```env
TELEGRAM_BOT_TOKEN=123456:ABC-...
TELEGRAM_CHAT_ID=123456789
```

> Les notifications navigateur ne nécessitent **aucune** configuration : il suffit de cliquer
> sur **« Activer notifications navigateur »** dans l'interface (et laisser l'onglet ouvert).

---

## 🚀 Lancement

```powershell
npm start
```

Puis ouvrez **<http://localhost:4000>** dans votre navigateur.

Dans l'interface :

1. Choisissez la **ville/zone** (par défaut : *Nancy + Vandœuvre-lès-Nancy*).
2. Ajustez les **mots-clés** (ex : `Nancy, Vandœuvre, CROUS, résidence`).
3. Réglez la **fréquence** (5 à 10 min recommandé).
4. Saisissez votre **email** de notification.
5. Cliquez sur **« Tester l'email »** pour vérifier la réception.
6. Cliquez sur **« Démarrer la surveillance »**.

Vous pouvez fermer l'onglet : le serveur continue de tourner tant que la fenêtre
PowerShell `npm start` reste ouverte. (Les notifications **navigateur** nécessitent par
contre l'onglet ouvert ; l'**email** et **Telegram** fonctionnent même onglet fermé.)

---

## 🖥️ Aperçu de l'interface

- **Configuration** : ville, mots-clés, fréquence, loyer max, email.
- **Boutons** : Enregistrer · Démarrer · Arrêter · Vérifier maintenant · Tester l'email · Activer notifications.
- **Statistiques** : état, dernière vérification, nb de logements dans la zone, notifs envoyées.
- **Tableau** : logements détectés (date, type, ville/résidence, loyer, surface, état, lien direct).

---

## 🔁 Reprise automatique

L'état est sauvegardé dans `data/store.json`. Si la surveillance était **active** et que
vous redémarrez `npm start`, elle **reprend automatiquement**. Pratique si votre PC redémarre.

---

## 🧠 Anti-doublon

Chaque logement est identifié par son `id` CROUS. Un email n'est envoyé que si :

- le logement est **nouveau** (jamais vu), **ou**
- il **redevient disponible** après avoir été indisponible.

L'historique (`data/store.json`) garde : logements vus, logements déjà notifiés,
date de dernière vérification et statut de la surveillance.

---

## 🔒 Sécurité

- ❌ **Aucun identifiant CROUS** n'est demandé ni stocké.
- 🔑 Les clés/SMTP/Telegram sont dans `.env` (ignoré par git) — **jamais exposés au navigateur**.
- ✅ Validation des saisies (email, zone, fréquence, prix).
- 🛟 Gestion d'erreurs : une panne réseau ou un email en échec **n'arrête pas** la surveillance.
- 🐢 Fréquence minimale **imposée côté serveur** (5 min par défaut) pour rester respectueux.

---

## ⚠️ Limites de la solution

- L'outil dépend de l'**API publique du site CROUS**. Si le site change son format,
  il faudra adapter `src/crousClient.js`. L'identifiant de campagne (`toolId`) est
  **auto-détecté** pour limiter ce risque.
- Il détecte les annonces **publiées** dans la recherche : il ne « devine » pas un logement
  avant sa mise en ligne.
- Les notifications **navigateur** nécessitent l'onglet ouvert. Pour une alerte fiable
  même PC fermé/onglet fermé, privilégiez **l'email** ou **Telegram**.
- Ce n'est **pas** un outil de réservation : vous devez **faire la demande vous-même**,
  rapidement, via le lien fourni.
- Pensez à laisser la fenêtre `npm start` ouverte (ou configurez un démarrage automatique).

---

## 📅 Conseils d'utilisation à partir du 7 juillet

Pour un étudiant étranger dont l'accès ouvre **le 7 juillet** :

1. **Avant le 7 juillet** : installez, configurez `.env`, faites un **« Tester l'email »**,
   et lancez la surveillance pour vérifier que tout tourne (la zone Nancy renverra
   probablement 0 logement, c'est normal tant que la campagne n'est pas ouverte).
2. **Le 7 juillet au matin** : assurez-vous que `npm start` tourne. Mettez la fréquence
   à **5 minutes** ce jour-là (les premières heures sont décisives).
3. **Préparez votre dossier CROUS à l'avance** (compte créé, pièces justificatives prêtes)
   pour pouvoir **valider une demande en quelques minutes** dès l'alerte.
4. Gardez le **téléphone à portée** : activez Telegram pour être notifié même loin du PC.
5. À la réception d'un email : **cliquez immédiatement** sur le lien et faites votre demande.
   Les logements partent **très vite**.
6. Après quelques jours, repassez la fréquence à **10 minutes** pour rester respectueux.

> Astuce : gardez une session connectée à votre compte CROUS **dans votre navigateur**
> (manuellement). Ainsi, dès l'alerte, le lien s'ouvre déjà connecté et vous gagnez de précieuses minutes.

---

## 🗂️ Architecture du projet

```
crous-watcher/
├─ src/
│  ├─ server.js        # Serveur Express : API, SSE, fichiers statiques
│  ├─ monitor.js       # Boucle de surveillance + anti-doublon + dispatch notifs
│  ├─ crousClient.js   # Appel API CROUS + auto-détection toolId + normalisation
│  ├─ store.js         # Persistance JSON (data/store.json), écriture atomique
│  ├─ config.js        # Lecture .env (secrets côté serveur)
│  ├─ geo.js           # Presets de zones (bounding box) + validation
│  ├─ logger.js        # Logs horodatés et lisibles
│  └─ notify/
│     ├─ email.js      # Nodemailer (SMTP)
│     └─ telegram.js   # API Bot Telegram
├─ public/             # Interface web (HTML / CSS / JS)
│  ├─ index.html
│  ├─ styles.css
│  └─ app.js
├─ data/               # store.json (généré au lancement)
├─ .env.example        # Modèle de configuration (à copier en .env)
├─ package.json
└─ README.md
```

---

## 🧰 Dépannage

| Problème | Solution |
|---|---|
| `npm install` échoue | Vérifiez Node ≥ 18 (`node --version`). |
| Email non reçu | Bouton **« Tester l'email »** ; vérifiez le **mot de passe d'application** Gmail et les spams. |
| Toujours 0 logement | Normal avant l'ouverture de la campagne (zone Nancy = 0 actuellement). |
| Port déjà utilisé | Changez `PORT` dans `.env`. |
| `toolId` introuvable | Le site est peut-être indisponible ; réessayez, ou fixez `CROUS_TOOL_ID` dans `.env`. |

---

## ⚖️ Usage responsable

Outil **personnel** destiné à un usage **raisonnable** : une requête par vérification,
fréquence bridée, pas de réservation automatique, pas de contournement de protection,
pas d'utilisation de vos identifiants. Respectez les conditions d'utilisation du site CROUS.
