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

## Compte cloud : mot de passe oublié
1. Écran de connexion > « Mot de passe oublié ? » : Supabase envoie un lien par email (`resetPasswordForEmail`).
2. Le lien ouvre l'application, connecte l'utilisateur et affiche `NewPasswordScreen` (événement `PASSWORD_RECOVERY`). Un lien expiré ou déjà utilisé ramène à la demande de lien (`src/lib/authLink.ts`).
3. L'adresse de l'application doit être acceptée par Supabase (Authentication > URL Configuration). `localhost` l'est déjà ; une version en ligne doit y être ajoutée, sinon le lien n'y revient pas.
4. Sans serveur d'envoi (SMTP) à soi, Supabase n'écrit qu'aux membres de l'équipe du projet et limite fortement le nombre d'emails par heure.

## Exigences de code
- Utiliser les types TypeScript pour chaque table.
- Créer un fichier `src/db/schema.ts` pour centraliser la configuration de Dexie.