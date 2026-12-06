# Connecteurs de contenu

Le comportement des connecteurs est défini dans `config/main.yml`, sous
`connectors`. Les secrets restent exclusivement dans GitHub Actions.

| Connecteur | Activation | Secret GitHub Actions | Usage |
| --- | --- | --- | --- |
| Google Drive/Docs | `connectors.google-drive.enabled` | `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_DRIVE_CONTENT_FOLDER_ID` | Compte de service partagé en lecture sur le dossier Drive. |
| Git SSH | `connectors.git.enabled` | `GIT_CONNECTOR_SSH_PRIVATE_KEY` | Clé privée de lecture du dépôt SSH. |
| GitHub | `connectors.github.enabled` | `GITHUB_CONNECTOR_TOKEN` (optionnel) | PAT classique ou fine-grained avec permission **Contents: Read**. Sans ce secret, `github.token` est utilisé pour le dépôt courant. |

Le connecteur GitHub attend `repository` sous la forme `owner/repository`. Les
connecteurs Git et GitHub utilisent le même importeur et copient `source` vers
`destination`. Ils sont désactivés par défaut.

`priority` est un nombre : les connecteurs actifs sont exécutés du plus petit
au plus grand. Cela permet par exemple d'importer `source: content/event` vers
`destination: content/event` avant le contenu général. En cas d'écriture sur
le même fichier, le connecteur avec la priorité la plus élevée l'emporte.

Ne placez jamais de valeurs de secrets, clés privées ou tokens dans
`config/main.yml`.
