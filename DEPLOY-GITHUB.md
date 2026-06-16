# ☁️ Déploiement 24h/24 GRATUIT avec GitHub Actions

Cette méthode fait tourner la surveillance **toutes les 10 minutes, gratuitement,
sans garder ton PC allumé et sans carte bancaire**. GitHub exécute le script à ta
place et t'envoie un email/Telegram dès qu'un logement apparaît.

> Le code local (`git`) est **déjà prêt et commité**. Il te reste à : créer le dépôt
> sur GitHub, pousser le code, ajouter tes secrets, et activer le workflow.

---

## 🧭 Vue d'ensemble (5 étapes)

1. Créer un dépôt **public** sur GitHub
2. Pousser le code (3 commandes)
3. Ajouter tes **secrets** (Gmail)
4. Lancer un test manuel
5. Vérifier la réception → c'est tout, ça tourne !

---

## 1️⃣ Créer le dépôt sur GitHub

1. Va sur <https://github.com/new>
2. **Repository name** : `crous-watcher`
3. Choisis **Public**
   - ✅ *Pourquoi public ?* GitHub offre des **minutes illimitées** aux dépôts publics
     (un dépôt privé est limité à 2000 min/mois, insuffisant pour une vérif toutes les 10 min).
   - 🔒 *Est-ce risqué ?* Non : **aucun mot de passe n'est dans le code**. Tes identifiants
     Gmail sont stockés séparément dans les **Secrets** GitHub (chiffrés, invisibles).
4. **Ne coche rien** (pas de README, pas de .gitignore — le projet en a déjà).
5. Clique **Create repository**.

GitHub affiche alors l'adresse de ton dépôt, du type :
`https://github.com/TON-PSEUDO/crous-watcher.git`

---

## 2️⃣ Pousser le code

Dans PowerShell, dans le dossier du projet (remplace `TON-PSEUDO`) :

```powershell
cd "$env:USERPROFILE\Desktop\crous-watcher"
git remote add origin https://github.com/TON-PSEUDO/crous-watcher.git
git push -u origin main
```

Une fenêtre de connexion GitHub peut s'ouvrir : connecte-toi (navigateur).
Rafraîchis la page du dépôt : tes fichiers doivent apparaître. ✅

> ⚠️ Vérifie qu'il n'y a **PAS** de fichier `.env` dans la liste sur GitHub
> (il est volontairement exclu — tes mots de passe restent sur ton PC).

---

## 3️⃣ Ajouter tes secrets (Gmail)

Sur la page du dépôt :
**Settings** (onglet en haut) → menu de gauche **Secrets and variables** → **Actions**
→ bouton **New repository secret**.

Ajoute ces **4 secrets** (un par un), avec exactement ces noms :

| Name (nom du secret) | Value (valeur) |
|---|---|
| `SMTP_USER` | ton adresse Gmail (ex : `prenom@gmail.com`) |
| `SMTP_PASS` | ton **mot de passe d'application** Google (16 caractères) |
| `MAIL_FROM` | `CROUS Watcher <prenom@gmail.com>` |
| `NOTIFY_EMAIL` | l'adresse qui **reçoit** les alertes (ton Gmail) |

**Telegram (optionnel)** — ajoute aussi :

| Name | Value |
|---|---|
| `TELEGRAM_BOT_TOKEN` | le token de ton bot |
| `TELEGRAM_CHAT_ID` | ton chat id |

> Les réglages **non sensibles** (serveur Gmail, port) sont déjà dans le workflow :
> tu n'as pas à les remettre.

---

## 4️⃣ Activer et tester

1. Va dans l'onglet **Actions** du dépôt.
2. Si GitHub demande d'activer les workflows, clique **« I understand my workflows, go ahead and enable them »**.
3. Dans la liste de gauche, clique sur **CROUS Watch**.
4. Bouton **Run workflow** (à droite) → **Run workflow**.
5. Attends ~1 min, clique sur l'exécution pour voir les **logs**. Tu dois lire :
   ```
   toolId CROUS = 42
   0 logement(s) dans la zone, 0 correspondant(s).
   Aucune nouveaute a notifier.
   ```
   (0 logement = **normal** avant le 7 juillet : ça prouve juste que tout fonctionne.)

À partir de là, GitHub relance **automatiquement** le script **toutes les 10 minutes**.
Tu n'as plus rien à faire. 🎉

---

## ⏰ À propos de la fréquence et du jour J

- Le cron tourne en **UTC**. La France est à **UTC+2** en été : un `*/10` toutes les 10 min
  ne dépend pas du fuseau, donc rien à changer.
- GitHub peut parfois **retarder** une exécution de quelques minutes en cas de forte charge.
  Pour un suivi de logements, c'est sans conséquence.
- **Le 7 juillet**, si tu veux vérifier **toutes les 5 minutes** (max autorisé) : édite
  le fichier `.github/workflows/watch.yml`, remplace `*/10` par `*/5`, puis :
  ```powershell
  git add .github/workflows/watch.yml
  git commit -m "verif toutes les 5 min"
  git push
  ```
- ⚠️ Un dépôt public voit ses workflows planifiés **désactivés après 60 jours sans activité**.
  Comme tu viens de le créer, aucun souci pour juillet.

---

## 🔧 Modifier la zone ou les mots-clés

Édite `cloud.config.json` (ville, bounds, mots-clés, loyer max), puis pousse :

```powershell
git add cloud.config.json
git commit -m "maj criteres"
git push
```

Exemple pour limiter à 400 €/mois :
```json
{
  "cityLabel": "Nancy + Vandœuvre-lès-Nancy",
  "bounds": [6.05, 48.75, 6.30, 48.60],
  "keywords": ["nancy", "vandoeuvre", "vandœuvre", "crous"],
  "maxPrice": 400,
  "toolId": "auto"
}
```

---

## 🧠 Comment l'anti-doublon survit dans le cloud

À chaque exécution, le script relit/écrit `state/seen.json`, et le workflow **re-commite**
ce fichier dans le dépôt. Ainsi, d'une exécution à l'autre, GitHub se « souvient » des
logements déjà notifiés → **tu n'es jamais alerté deux fois** pour la même annonce active.
Tu verras donc apparaître des petits commits automatiques `chore: maj etat surveillance`
quand des logements seront détectés : c'est normal.

---

## 🆘 Dépannage

| Symptôme | Cause / Solution |
|---|---|
| L'onglet Actions est vide | Active les workflows (bouton vert dans Actions). |
| `Run workflow` absent | Vérifie que `.github/workflows/watch.yml` est bien sur la branche `main`. |
| Pas d'email lors d'un vrai logement | Vérifie les 4 secrets (surtout `SMTP_PASS` = mot de passe d'application). Regarde les logs de l'exécution. |
| `push` refusé | Reconnecte-toi à GitHub, ou crée un *Personal Access Token*. |
| Trop de commits d'état | Normal en période active ; sans conséquence. |

---

## 🔁 Local **ou** cloud ?

- **Local** (`npm start`) : jolie interface, idéal pour configurer/tester, mais ne tourne que
  PC allumé.
- **Cloud** (ce guide) : pas d'interface, mais tourne **24h/24 tout seul**.

Les deux utilisent le **même cœur** et le **même Gmail**. Tu peux faire les réglages en local
avec l'interface, puis laisser le cloud surveiller en continu. *(Évite de lancer les deux en
même temps pour ne pas recevoir l'alerte en double.)*
