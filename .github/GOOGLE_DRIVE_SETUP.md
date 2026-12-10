# Synchroniser un dossier Google Drive

Le workflow **Publish Google Drive content to GitHub Pages** récupère
temporairement le contenu depuis Google Drive, construit le site avec une image
Benchpress compilée depuis ses sources, puis le publie sur GitHub
Pages. Les fichiers Markdown générés ne sont pas commités dans `content/` ; le
contenu de publication est construit dans le cache temporaire. Le dossier Drive
fourni doit reproduire l'arborescence attendue, par exemple :

```text
content/
├── articles/
├── images/
└── pages/
```

L'option `connectors.google-drive.frontmatter-table-required` dans
`config/main.yml` est
désactivée par défaut. Si elle vaut `true`, seuls les Google Docs qui commencent
par un tableau de métadonnées sont importés ; les autres sont ignorés et ne
sont ni commités dans `content/`, ni publiés.

`connectors.google-drive.documents` active les Google Docs (par défaut).

L'action exporte les Google Docs en Markdown et télécharge les fichiers
ordinaires (WebP, PNG, PDF, etc.) dans l'espace de travail temporaire du build.
Elle ne crée aucun commit dans le dépôt.

## Connexion sécurisée

GitHub Actions ne peut pas ouvrir une fenêtre « Connect to Google » pendant une
exécution. Le connecteur utilise donc un compte de service en lecture seule :

1. Dans Google Cloud, activer les **Google Drive API** et **Google Docs API**
   et créer un compte de service.
2. Créer une clé JSON pour ce compte de service.
3. Partager le dossier Google Drive avec l'adresse e-mail du compte de service,
   avec le rôle **Lecteur**.
4. Dans GitHub, créer le secret de dépôt `GOOGLE_SERVICE_ACCOUNT_JSON` et y
   coller le contenu complet de la clé JSON.
5. Dans GitHub, créer le secret de dépôt `GOOGLE_DRIVE_CONTENT_FOLDER_ID`
   avec l'identifiant du dossier `content` dans Drive : c'est la partie de son
   URL située après `/folders/`.
6. Ouvrir **Actions → Publish Google Drive content to GitHub Pages → Run
   workflow** pour lancer la publication.

Le connecteur utilise directement cette clé JSON pour demander un jeton OAuth
temporaire : aucun secret `GOOGLE_ACCESS_TOKEN` ni rôle IAM Token Creator n'est
nécessaire.

La clé JSON est un secret : ne jamais la mettre dans un fichier du dépôt ou
dans une page publiée. Une fédération d'identité GitHub/Google est préférable
pour supprimer cette clé longue durée, mais demande une configuration Google
Cloud supplémentaire.

## Build GitHub Pages

Le workflow de déploiement clone
[`Association-Mallouestan/benchpress`](https://github.com/Association-Mallouestan/benchpress),
construit l'image localement avec le cache Docker GitHub Actions, puis y monte
le contenu Drive en lecture seule.
Le thème et la configuration restent ceux du dépôt GitHub et sont montés dans
le conteneur ; l'image sert uniquement d'environnement de construction et exécute
`npm run build`. Le répertoire `_site` généré est ensuite publié. Cette
opération n'écrit ni dans le dépôt ni sur votre machine.
Les secrets `GOOGLE_SERVICE_ACCOUNT_JSON` et
`GOOGLE_DRIVE_CONTENT_FOLDER_ID` sont requis lorsque ce connecteur est activé.
La liste complète des secrets est documentée dans
[`CONNECTORS.md`](CONNECTORS.md).

## Périmètre de l'import

- Les Google Docs du dossier choisi et de ses sous-dossiers sont exportés en
  Markdown. Un front matter est créé si le document n'en contient pas déjà.
  Un tableau à deux colonnes placé tout au début d'un Google Doc est interprété
  comme son front matter : la première colonne contient les clés (`title`,
  `tags`, `cover-picture`, `author`, `description`, `date`, `layout`), la
  seconde leurs valeurs. Pour les tags, séparer les valeurs par des virgules,
  des points-virgules ou des retours à la ligne. Les champs sont publiés dans
  cet ordre : `title`, `date`, `cover-picture`, `tags`, `author`,
  `description`, `layout`. Une table doit donc comporter deux colonnes :

  ```text
  | title | Mon article |
  | --- | --- |
  | tags | webgl, journal |
  | author | Cyprien |
  | description | Une introduction courte. |
  | layout | article |
  ```

  `cover-picture` est la clé canonique. `cover-image` est accepté à l'import
  pour compatibilité et est réécrit sous `cover-picture`.
  Une image insérée dans le tableau de métadonnées est publiée sous forme
  d'URL locale dans le front matter, sans HTML ni duplication dans le corps.
  Les couvertures utilisent `/assets/images/...` sans le préfixe du site :
  le thème l'ajoute lors du rendu. Un lien Markdown `[Photo](URL)` vers une
  image est également accepté comme valeur de couverture.
  Les champs `date`, `startDate` et `endDate` acceptent les dates ISO et les
  dates françaises numériques, avec une heure facultative : `2026-12-20 09:30`,
  `20/12/2026 9h30` ou `20/12/2026 à 09:30:45 +0100`.
  Les champs `date`, `startDate` et `endDate` sont normalisés en ISO en
  conservant l'heure dans la valeur : `2026-11-28 02:00:00` devient
  `2026-11-28T02:00:00`. L'heure n'est ni déplacée vers un autre champ ni
  convertie dans un autre fuseau. Sans heure explicite, `T00:00:00` est ajouté.
  Aucun fuseau n'est ajouté implicitement.
  Les variantes `startdate` / `enddate` et `start-date` / `end-date` sont
  réécrites en `startDate` / `endDate`, comme attendu par le thème.
  Cette normalisation s'applique aussi au front matter YAML déjà présent.
  Sa valeur peut être un chemin d'image publié (`/assets/images/...`), une URL
  d'image HTTPS ou un lien de partage Google Drive vers un fichier image
  (`https://drive.google.com/file/d/<id>/view`). Ce dernier est converti en
  URL d'aperçu pour devenir la première page du livre.
  Pour créer une liste dans le front matter, ajouter `[]` à la clé, par exemple
  `files[]` avec les valeurs séparées par des virgules. Le champ `folders` est
  également interprété comme une liste. Le tableau est retiré du contenu publié.
- Les blocs de code avec langage sont normalisés via
  `connectors.google-drive.code-mapping` dans `config/main.yml`. Chaque entrée remplace le
  langage de tous les blocs correspondants exportés depuis Drive, par exemple
  `textporotype` vers `component`. Le code entre les fences n'est pas modifié.
- Les caractères de contrôle exportés par Google Docs sont nettoyés avant la
  construction. Les séparateurs de ligne non imprimables sont convertis en
  retours à la ligne, ce qui conserve les blocs YAML `component` valides.
- Les sous-dossiers Drive sont aplatis sous leur premier dossier :
  `articles/philosophie/vegan.md` devient
  `articles/philosophie-vegan.md`, y compris à plus grande profondeur. Pour
  conserver un chemin, l'ajouter à `connectors.google-drive.flatten.exclude`
  dans `config/main.yml`, par exemple `images/`. Une exclusion de
  dossier conserve toute son arborescence : `images/icons/logo.svg` reste donc
  à ce chemin, ce qui préserve notamment les chemins `cover-picture`.
- Avec `flatten.tag-accordingly: true`, les dossiers supprimés du chemin deviennent
  des tags. Par exemple, `articles/camping/sortie1.md` est exporté en
  `articles/camping-sortie1.md` avec le tag `camping`. À plusieurs niveaux,
  les tags sont cumulatifs : `articles/philosophie/cadre/boo.md` reçoit
  `philosophie` et `philosophie/cadre`.
- Le connecteur n'ajoute pas de tag `google-drive` par défaut. Un document sans
  tag est exporté avec `tags: []`.
- Sans front matter dans le document, les titres, images de couverture et tags
  peuvent être définis dans `.github/google-drive-content-metadata.json`, par
  identifiant de Google Doc. S'il n'y a ni titre dans le tableau ni métadonnée
  associée, le nom du document Drive devient le titre. Ainsi, un tableau qui ne
  contient que `tags` conserve bien le nom du document comme titre.
- Les fichiers ordinaires sont téléchargés à l'emplacement correspondant dans
  `content/` : une image placée dans `content/images/articles/` sur Drive sera
  récupérée dans ce même dossier du dépôt. Les noms de fichiers et de dossiers
  sont mis en minuscules, les accents sont retirés et les caractères spéciaux
  ou espaces sont remplacés par des tirets ; l'extension des fichiers est
  conservée. Les dossiers indiqués sous `connectors.google-drive.cache.folders`
  dans `config/main.yml` (chemins relatifs au dossier racine Drive,
  avec les noms tels qu'ils existent dans Drive, par exemple `images/`) sont
  synchronisés avec rclone dans le cache GitHub Actions, puis exclus de
  `content/`. Ils sont ajoutés au contenu de construction afin que les mappings
  (par exemple `images` vers `/assets/images`) continuent de fonctionner.
  Rclone compare les checksums pour éviter de retélécharger les fichiers
  inchangés et supprime du cache les fichiers retirés de Drive. Les autres
  fichiers restent synchronisés dans `content/`. Les exports Markdown de tous
  les articles et les fichiers Drive sont aussi mis en cache par défaut ; ils
  ne sont re-téléchargés que si leur checksum ou leur date de modification
  change.
- Chaque publication repart d'un dossier `content/` temporaire et vide : un
  élément supprimé de Drive disparaît donc de la publication suivante, sans
  modifier l'historique Git.
- Les images intégrées dans un Google Doc sont téléchargées sous un nom basé
  sur leur SHA-256 complet (64 caractères), par exemple
  `images/<sha256-complet>.png`. Les références Markdown de Google Docs,
  y compris `![][image1]`, deviennent des insertions Markdown ordinaires :
  `![Description](/alpha.mallouestan.io/assets/images/<sha256-complet>.png)`.
  Le connecteur ne génère aucune balise HTML pour ces insertions. Le build
  vérifie ensuite que chaque image référencée existe dans le site final. La
  Google Docs API doit être activée dans le projet Google Cloud, en plus de la
  Google Drive API. Les dimensions et variantes WebP sont conservées dans le
  cache ; les insertions Markdown utilisent le fichier d'origine.
  Les images positionnées, fixes, avec habillage de texte ou situées dans un
  en-tête/pied de page, que l'export Markdown de Google peut omettre, sont
  ajoutées à la fin de l'article afin de ne pas être perdues.
