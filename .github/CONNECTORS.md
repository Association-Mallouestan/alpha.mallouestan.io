# Connecteur Google Docs

Le seul connecteur de contenu est Google Docs, via Google Drive. Sa configuration
se trouve dans `config/main.yml`, sous `connectors.google-drive`.

- `enabled: true` active la synchronisation.
- `documents: true` active l’import Google Docs (valeur par défaut).
- Les images et fichiers ordinaires du dossier Drive sont aussi récupérés.

Le registre `.github/scripts/connectors/core/modules.mjs` déclare le connecteur,
et `.github/scripts/connectors/google-drive/modules.mjs` son module Google Docs.
Le workflow `.github/workflows/sync-google-drive.yml` utilise
`core/settings.mjs` puis `core/sync.mjs` pour publier le contenu.

Les secrets GitHub Actions requis sont `GOOGLE_SERVICE_ACCOUNT_JSON` et
`GOOGLE_DRIVE_CONTENT_FOLDER_ID`. Ne jamais les placer dans `config/main.yml`.
Voir [la configuration Google Drive](GOOGLE_DRIVE_SETUP.md).

Si le dépôt Benchpress est privé, ajouter `BENCHPRESS_REPOSITORY_TOKEN` :
un fine-grained PAT avec **Contents: Read** sur
`Association-Mallouestan/benchpress` suffit pour le cloner pendant le build.
