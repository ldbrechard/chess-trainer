# Spécifications : Stockage Local (Dexie.js)

## Objectif
Permettre une utilisation "Offline-first". Toutes les modifications sont d'abord enregistrées dans le navigateur de l'utilisateur via IndexedDB.

## Schéma Dexie.js
L'application utilisera une base de données nommée `ChessTrainerDB`.

### Table `repertoires`
- `++id`: ID auto-incrémenté.
- `title`: Nom du répertoire (ex: "E4 White Repertoire").
- `side`: 'white' | 'black'.
- `createdAt`: Timestamp.

### Table `moves`
C'est la table cruciale pour l'arbre d'ouvertures.
- `++id`: ID auto-incrémenté.
- `repertoireId`: Clé étrangère vers `repertoires.id`.
- `parentId`: ID du coup précédent (null pour le premier coup).
- `fen`: La position après le coup (utilisée pour détecter les transpositions).
- `notation`: Notation SAN (ex: "e4", "Nf3").
- `comment`: Texte libre pour les annotations.
- `eval`: Score Stockfish (optionnel).

## Logique de synchronisation (Architecture cible)
1. L'application lit/écrit toujours dans Dexie.
2. Un "hook" de synchronisation surveille les changements et les pousse vers Supabase quand le réseau est disponible.

### Règles de `src/sync/repertoireSync.ts`
1. Une seule synchronisation à la fois : suppressions en attente, puis lecture du cloud, puis envoi des modifications (`dirty`).
2. Un coup pas encore envoyé n'est jamais écrasé ni effacé par la version du cloud, et un coup ou un répertoire supprimé ici ne revient pas (`mergeRemoteMoves`, `pendingDeleteSubtrees`).
3. Une modification faite pendant l'envoi reste `dirty` : elle part à la synchronisation suivante.
4. Chaque synchronisation est annoncée (`subscribeRepertoireSync`) : l'accueil et le répertoire ouvert se mettent à jour, sauf pendant une session d'entraînement (à la fin ou à la pause).
5. Un échec s'affiche (« Non synchronisé », détail dans le profil) jusqu'à la prochaine réussite. Hors ligne ou déconnecté, rien n'est signalé.

## Compte cloud : se connecter ou créer un compte
1. Hors connexion au compte, un bouton « Connexion » est visible en haut de chaque page. L'app reste utilisable sans compte.
2. Un seul écran (`AuthScreen`), sans choix entre connexion et inscription : Google, ou email et mot de passe avec un bouton « Continuer ».
3. Par email, `continueWithEmail` (`src/lib/emailSignIn.ts`) tente la connexion, puis crée le compte si l'adresse n'en a pas. Un mauvais mot de passe sur un compte existant est signalé, sans rien créer.
4. Supabase demande de confirmer l'adresse (« Confirm email ») : le lien reçu crée le compte, connecte et ferme l'écran resté ouvert dans l'autre onglet. À garder activé : sans confirmation, quelqu'un pourrait créer un compte avec l'adresse d'un autre, qui y serait rattaché en se connectant avec Google.
5. Pour l'ouvrir à tous, il manque encore (décembre 2026) :
   - Google : publier l'app dans Google Cloud (Audience > Publish app), une fois `public/confidentialite.html` en ligne et son adresse donnée dans Branding. Jusque-là, seuls les comptes de test ajoutés à la main sont acceptés.
   - Email : un serveur d'envoi (SMTP) dans Supabase. Jusque-là, seuls les membres de l'équipe du projet reçoivent le lien.

## Confidentialité
`public/confidentialite.html` (français et anglais) décrit les données enregistrées et les services contactés. À mettre à jour, avec sa date, dès que l'un des deux change.

## Compte cloud : mot de passe oublié
1. Écran de connexion > « Mot de passe oublié ? » : Supabase envoie un lien par email (`resetPasswordForEmail`).
2. Le lien ouvre l'application, connecte l'utilisateur et affiche `NewPasswordScreen` (événement `PASSWORD_RECOVERY`). Un lien expiré ou déjà utilisé ramène à la demande de lien (`src/lib/authLink.ts`).
3. L'adresse de l'application doit être acceptée par Supabase (Authentication > URL Configuration). Site URL : la version en ligne. Redirect URLs : la version en ligne et `http://localhost:5173/**`. Depuis une autre adresse, le lien ramène à la version en ligne.
4. Sans serveur d'envoi (SMTP) à soi, Supabase n'écrit qu'aux membres de l'équipe du projet et limite fortement le nombre d'emails par heure.

## Compte cloud : Google
1. Le bouton n'apparaît que si Google est activé dans Supabase (`/auth/v1/settings`, lu par `src/lib/googleSignIn.ts`). L'activer suffit : pas de nouvelle version à mettre en ligne.
2. `signInWithOAuth` ouvre la page de Google, puis revient à la page d'où l'on est parti. Au retour, une annulation ou un échec rouvre l'écran de connexion avec un message (`readAuthLink`).
3. Même adresse email vérifiée = même compte Supabase, donc mêmes répertoires.
4. À créer une fois : un client OAuth de type « Web application » dans Google Cloud (gratuit), avec l'URI de redirection `https://<projet>.supabase.co/auth/v1/callback`. Coller son identifiant et son secret dans Supabase (Authentication > Sign In / Providers > Google).

## Exigences de code
- Utiliser les types TypeScript pour chaque table.
- Créer un fichier `src/db/schema.ts` pour centraliser la configuration de Dexie.