/**
 * Importe Google Drive et prépare les fichiers utilisés pour construire le site.
 *
 * 1. Lire la configuration et les anciens index de cache.
 * 2. Parcourir Drive et écrire les documents et leurs images.
 * 3. Nettoyer le cache et préparer .cache/google-drive-build-content/.
 *
 * Ce script s'exécute depuis la racine du dépôt. Les accès Google nécessitent
 * GOOGLE_DRIVE_FOLDER_ID et GOOGLE_SERVICE_ACCOUNT_JSON. Le mode
 * GOOGLE_DRIVE_REPLACE_CONTENT=true reconstruit content/ après sauvegarde
 * des dossiers d'images configurés. Une erreur arrête l'import sans annulation
 * des fichiers déjà écrits. Voir .github/GOOGLE_DRIVE_SETUP.md pour les options.
 */
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { execFile as executeFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import {
  coerceFrontMatterArrays,
  extractLeadingTableFrontMatter,
  moveComponentAfterFirstHeading,
} from "./frontmatter.mjs";
import { connectToGoogleDrive } from "./google-api.mjs";
import { generatedFrontMatter, cleanGoogleMarkdown } from "./document-content.mjs";
import {
  embeddedImageExtension, embeddedImagePath, markdownAltText,
  imageDimensions, responsiveImagePath, imageCachePaths,
} from "./image-metadata.mjs";
import { rewriteEmbeddedImageLinks } from "./image-links.mjs";
import { parseCodeMappings, replaceCodeFenceLanguages } from "./code-fence-mapping.mjs";
import { configList, configValue, connectorConfig, yamlBlock } from "../core/config.mjs";
import { connectorSubmodule } from "../core/modules.mjs";

/**
 * Drive metadata requested by listFolder; optional fields depend on file type.
 * @typedef {Object} DriveFile
 * @property {string} id Stable Drive file identifier.
 * @property {string} name Original Drive entry name before path normalization.
 * @property {string} mimeType MIME type used for visitor dispatch.
 * @property {string} [modifiedTime] RFC 3339 modification timestamp for cache invalidation.
 * @property {string} [md5Checksum] MD5 checksum provided for regular binary files.
 * @property {string} [webViewLink] Browser URL used in generated source metadata.
 */

/**
 * Generated responsive WebP variant stored under the embedded-image cache.
 * @typedef {Object} ImageVariant
 * @property {string} relativePath Forward-slash path beginning with images/.
 * @property {number} width Encoded image width in pixels.
 */

/**
 * Metadata for an original embedded image and its generated variants.
 * @typedef {Object} CachedImage
 * @property {string} digest Full lowercase SHA-256 digest of the original bytes.
 * @property {string} relativePath Content-addressed path relative to the embedded-image cache.
 * @property {string} extension Original normalized extension such as png or jpg.
 * @property {number} [width] Display width in pixels, adjusted for EXIF orientation.
 * @property {number} [height] Display height in pixels, adjusted for EXIF orientation.
 * @property {number} [orientation] JPEG EXIF orientation from 1 to 8, when read.
 * @property {ImageVariant[]} variants Generated responsive variants; may be empty.
 * @property {string} [alt] Cleaned description or title from Google Docs.
 */

/**
 * Cached exported source metadata stored in metadata.json, indexed by Drive ID.
 * The cached payload itself is stored in files/<relativePath>.
 * @typedef {Object} CachedDriveFile
 * @property {string} kind Cache discriminator: "Google Doc" for raw Markdown or "file" for bytes.
 * @property {string} relativePath Output path used to locate the cached payload.
 * @property {string} [md5Checksum] Preferred binary-file freshness discriminator.
 * @property {string} [modifiedTime] Fallback freshness discriminator for Google Docs.
 */

/**
 * Per-document record stored in embedded-images.json, indexed by Drive ID.
 * A hit requires matching version and modifiedTime and every image file present.
 * @typedef {Object} EmbeddedImageRecord
 * @property {number} version Image extraction and rendering contract version.
 * @property {string} [modifiedTime] Owning document modification timestamp.
 * @property {CachedImage[]} images Original images and their generated variants.
 */

/**
 * Front matter accepted from an authored table or optional per-document registry.
 * Additional keys are preserved unless reserved or empty. Values obtained from
 * the table are strings or string lists; this object is not a full YAML schema.
 * @typedef {Object<string, *>} DocumentMetadata
 */

const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
const serviceAccountJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
const replaceContent = process.env.GOOGLE_DRIVE_REPLACE_CONTENT === "true";
const contentDirectory = path.resolve("content");
const googleDriveCacheDirectory = path.resolve(".cache/google-drive");
const cacheDirectory = path.join(googleDriveCacheDirectory, "files");
const folderCacheDirectory = path.join(googleDriveCacheDirectory, "folders");
const fallbackCacheDirectory = path.join(googleDriveCacheDirectory, "content-fallback");
const embeddedImagesDirectory = path.join(googleDriveCacheDirectory, "embedded-images");
const buildContentDirectory = path.resolve(".cache/google-drive-build-content");
const metadataFile = path.resolve(".github/google-drive-content-metadata.json");
const cacheMetadataFile = path.join(googleDriveCacheDirectory, "metadata.json");
const embeddedImagesMetadataFile = path.join(googleDriveCacheDirectory, "embedded-images.json");
const arrayFieldsFile = path.join(googleDriveCacheDirectory, "array-fields.json");
const googleFolderMimeType = "application/vnd.google-apps.folder";
const embeddedImagesMetadataVersion = 14;
const createProcess = promisify(executeFile);
const responsiveImageWidths = Object.freeze([768, 1280]);
const responsiveImageExtensions = new Set(["jpg", "png"]);
const baseUrl = "/alpha.mallouestan.io";
if (!folderId || !serviceAccountJson) {
  throw new Error("GOOGLE_DRIVE_FOLDER_ID and GOOGLE_SERVICE_ACCOUNT_JSON are required.");
}

const { request: driveRequest, listFolder, exportMarkdown, downloadFile } = await connectToGoogleDrive(serviceAccountJson);

/** Un cache absent est normal ; un JSON invalide reste une erreur à corriger. */
async function readOptionalJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

await mkdir(googleDriveCacheDirectory, { recursive: true });

/** @type {Object<string, DocumentMetadata>} */
const contentMetadata = await readOptionalJson(metadataFile, {});

const googleConfig = await connectorConfig("google-drive");
const googleDocsModule = connectorSubmodule("google-drive", "google-docs");
const codeMappings = parseCodeMappings(googleConfig);
const googleDocsEnabled = configValue(
  googleConfig,
  googleDocsModule.configKey,
  String(googleDocsModule.defaultEnabled),
) === "true";
const frontmatterBoardForced = configValue(googleConfig, "frontmatter-table-required") === "true";
const flattenConfig = yamlBlock(googleConfig, "flatten");
const cacheConfig = yamlBlock(googleConfig, "cache");
const excludedFlattenPaths = new Set(configList(flattenConfig, "exclude"));
const cacheFolderPaths = configList(cacheConfig, "folders").map((folder) => {
  const segments = folder.replace(/\\/g, "/").split("/").filter((segment) => segment && segment !== ".");
  if (!segments.length || segments.includes("..")) {
    throw new Error(`Invalid cache folder path: ${folder}`);
  }
  return segments.join("/");
});
const cachedFolders = new Set(cacheFolderPaths);
const cacheAllFiles = true;
const addFlattenFolderTags = /^true\s*(?:#.*)?$/mi.test(
  flattenConfig.match(/^\s*tag-accordingly:\s*(.*)$/mi)?.[1] || "",
);
/** @type {Object<string, CachedDriveFile>} */
const previousCachedFiles = await readOptionalJson(cacheMetadataFile, {});
/** @type {Object<string, CachedDriveFile>} */
const nextCachedFiles = {};
/** @type {Object<string, EmbeddedImageRecord>} */
const previousEmbeddedImages = await readOptionalJson(embeddedImagesMetadataFile, {});
/** @type {Object<string, EmbeddedImageRecord>} */
const nextEmbeddedImages = {};
const learnedArrayFields = await readOptionalJson(arrayFieldsFile, []);
if (!Array.isArray(learnedArrayFields) || learnedArrayFields.some((field) => typeof field !== "string")) {
  throw new Error(`${arrayFieldsFile} must contain a JSON array of field names.`);
}
const arrayFields = new Set(learnedArrayFields);
console.log(`Loaded ${codeMappings.size} code language mapping(s).`);
console.log(`Importing Google Docs: ${googleDocsEnabled}.`);
console.log(`Requiring a leading metadata table: ${frontmatterBoardForced}.`);
console.log(`Keeping ${excludedFlattenPaths.size} path(s) unflattened.`);
console.log(`Caching all files: ${cacheAllFiles}; rclone folders: ${cachedFolders.size}.`);

/** Crée un nom de fichier ou dossier utilisable dans une URL, avec extension si demandé. */
function safeSegment(value, fallback, preserveExtension = false) {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const extension = preserveExtension ? path.extname(normalized) : "";
  const name = extension ? normalized.slice(0, -extension.length) : normalized;
  const slug = name
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug ? `${slug}${extension}` : fallback;
}

/** Aplatit les sous-dossiers en tirets, sauf ceux explicitement exclus. */
function flattenPath(relativePath) {
  const original = relativePath.split(path.sep).join("/");
  if (isFlattenExcluded(original)) return original;

  const [topLevel, ...rest] = original.split("/");
  return rest.length > 1 ? `${topLevel}/${rest.join("-")}` : original;
}

/** Vérifie si le chemin appartient à un dossier dont l'arborescence doit être conservée. */
function isFlattenExcluded(relativePath) {
  return [...excludedFlattenPaths].some((excluded) => {
    const folder = excluded.replace(/^\/+|\/+$/g, "");
    return relativePath === folder || relativePath.startsWith(`${folder}/`);
  });
}

/** Copie un dossier de cache existant. Un dossier absent est simplement ignoré. */
async function copyCachedDirectory(source, destination) {
  await mkdir(destination, { recursive: true });
  const entries = await readdir(source, { withFileTypes: true });
  const writtenNames = new Set();

  for (const entry of entries) {
    const isFile = entry.isFile();
    const safeName = safeSegment(entry.name, entry.name, isFile);
    if (writtenNames.has(safeName)) {
      throw new Error(`Cached entries collide after filename normalization: ${entry.name}`);
    }
    writtenNames.add(safeName);

    const sourcePath = path.join(source, entry.name);
    const destinationPath = path.join(destination, safeName);
    if (entry.isDirectory()) {
      await copyCachedDirectory(sourcePath, destinationPath);
    } else if (isFile) {
      await cp(sourcePath, destinationPath);
    } else {
      throw new Error(`Unsupported cached entry type: ${sourcePath}`);
    }
  }
}

/** Copie uniquement les fichiers manquants depuis la sauvegarde locale. */
async function copyMissingDirectory(source, destination) {
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const safeName = safeSegment(entry.name, entry.name, entry.isFile());
    const sourcePath = path.join(source, entry.name);
    const destinationPath = path.join(destination, safeName);
    if (entry.isDirectory()) {
      await copyMissingDirectory(sourcePath, destinationPath);
      continue;
    }
    if (!entry.isFile()) continue;
    try {
      await stat(destinationPath);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await cp(sourcePath, destinationPath);
    }
  }
}

/** Crée les tags à partir des sous-dossiers supprimés par l'aplatissement. */
function flattenFolderTags(relativePath) {
  const parts = relativePath.split(path.sep).join("/").split("/");
  if (!addFlattenFolderTags || isFlattenExcluded(relativePath) || parts.length <= 2) return [];
  return parts.slice(1, -1).map((_, index, folders) => folders.slice(0, index + 1).join("/"));
}

/** Résout un chemin dans content/ et refuse toute sortie de ce dossier. */
function insideContent(relativePath) {
  const destination = path.resolve(contentDirectory, relativePath);
  if (destination !== contentDirectory && !destination.startsWith(`${contentDirectory}${path.sep}`)) {
    throw new Error(`Unsafe Google Drive path: ${relativePath}`);
  }
  return destination;
}

/** Résout un chemin dans le cache des fichiers et refuse toute sortie de ce dossier. */
function insideCache(relativePath) {
  const destination = path.resolve(cacheDirectory, relativePath);
  if (destination !== cacheDirectory && !destination.startsWith(`${cacheDirectory}${path.sep}`)) {
    throw new Error(`Unsafe Google Drive cache path: ${relativePath}`);
  }
  return destination;
}

/** Résout un chemin dans le cache des images et refuse toute sortie de ce dossier. */
function insideEmbeddedImagesCache(relativePath) {
  const destination = path.resolve(embeddedImagesDirectory, relativePath);
  if (destination !== embeddedImagesDirectory && !destination.startsWith(`${embeddedImagesDirectory}${path.sep}`)) {
    throw new Error(`Unsafe embedded image cache path: ${relativePath}`);
  }
  return destination;
}

/** Crée les variantes WebP manquantes avec cwebp ; les images déjà présentes sont réutilisées. */
async function cacheResponsiveImages(image) {
  if (!responsiveImageExtensions.has(image.extension) || !Number.isInteger(image.width)) return [];
  // cwebp has no portable auto-orient option in the CI image. Keep the original
  // JPEG for rotated captures instead of generating a visually incorrect WebP.
  if (image.orientation && image.orientation !== 1) return [];
  const source = insideEmbeddedImagesCache(image.relativePath);
  const widths = responsiveImageWidths.filter((width) => width < image.width);
  const variants = [];
  for (const width of widths) {
    const relativePath = responsiveImagePath(image.relativePath, width);
    const destination = insideEmbeddedImagesCache(relativePath);
    try {
      await stat(destination);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await mkdir(path.dirname(destination), { recursive: true });
      await createProcess("cwebp", ["-quiet", "-resize", String(width), "0", source, "-o", destination]);
    }
    variants.push({ relativePath, width });
  }
  return variants;
}

/** Enregistre l'image, lit ses dimensions puis prépare ses variantes. */
async function cacheEmbeddedImage(content, extension) {
  const image = embeddedImagePath(content, extension);
  const destination = insideEmbeddedImagesCache(image.relativePath);

  try {
    await stat(destination);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await writeContentFile(destination, content);
  }

  const imageWithDimensions = {
    ...image,
    extension,
    ...imageDimensions(content, extension),
  };

  return {
    ...imageWithDimensions,
    variants: await cacheResponsiveImages(imageWithDimensions),
  };
}

/** Vérifie que chaque image du cache et chacune de ses variantes existent encore. */
async function cachedImagesAreAvailable(images) {
  const available = await Promise.all(images.flatMap(image => imageCachePaths(image)).map(async (relativePath) => {
    try {
      await stat(insideEmbeddedImagesCache(relativePath));
      return true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return false;
    }
  }));
  return available.every(Boolean);
}

/** Parcourt le contenu Google Docs, y compris les tableaux, pour retrouver les images intégrées. */
function inlineObjectIds(content = []) {
  const ids = [];
  for (const element of content) {
    for (const part of element.paragraph?.elements || []) {
      if (part.inlineObjectElement?.inlineObjectId) ids.push(part.inlineObjectElement.inlineObjectId);
    }
    for (const row of element.table?.tableRows || []) {
      for (const cell of row.tableCells || []) ids.push(...inlineObjectIds(cell.content));
    }
    if (element.tableOfContents?.content) ids.push(...inlineObjectIds(element.tableOfContents.content));
  }
  return ids;
}

/** Lit les onglets Google Docs ; accepte aussi l'ancien format sans onglets. */
function documentTabs(document) {
  const tabs = (document.tabs || [])
    .map((tab) => tab.documentTab)
    .filter(Boolean);
  // `tabs` is returned only when includeTabsContent=true. Retain the legacy
  // top-level shape for older Google Docs responses.
  return tabs.length ? tabs : [document];
}

/** Supprime les doublons d'images entre les groupes en conservant leur premier ordre d'apparition. */
function uniqueEmbeddedObjects(...groups) {
  const seenObjects = new Set();
  return groups.flat().filter((embeddedObject) => {
    const contentUri = embeddedObject?.imageProperties?.contentUri;
    if (!contentUri || seenObjects.has(embeddedObject)) return false;
    seenObjects.add(embeddedObject);
    return true;
  });
}

/** Réutilise les images à jour ou les télécharge depuis Google Docs, puis actualise leur index. */
async function documentInlineImages(file, documentPath) {
  const existing = previousEmbeddedImages[file.id];
  if (
    existing?.version === embeddedImagesMetadataVersion
    && existing.modifiedTime === file.modifiedTime
    && Array.isArray(existing.images)
  ) {
    if (await cachedImagesAreAvailable(existing.images)) {
      nextEmbeddedImages[file.id] = existing;
      return existing.images;
    }
  }

  const response = await driveRequest(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(file.id)}?includeTabsContent=true`,
  );
  const document = await response.json();
  const tabs = documentTabs(document);
  const inlineObjects = tabs.flatMap((tab) => inlineObjectIds(tab.body?.content)
    .map((objectId) => tab.inlineObjects?.[objectId]?.inlineObjectProperties?.embeddedObject));
  // Images with a text-wrapping layout are positioned objects rather than
  // inline objects. Google Markdown can omit their reference entirely.
  const positionedObjects = tabs.flatMap((tab) => Object.values(tab.positionedObjects || {})
    .map((object) => object.positionedObjectProperties?.embeddedObject));
  // Header/footer images are not part of body.content. Keep them as a final
  // fallback too, so fixed or anchored images can never disappear from export.
  const auxiliaryInlineObjects = tabs.flatMap((tab) => Object.values(tab.inlineObjects || {})
    .map((object) => object.inlineObjectProperties?.embeddedObject));
  const embeddedObjects = uniqueEmbeddedObjects(inlineObjects, positionedObjects, auxiliaryInlineObjects);
  console.log(`Found ${inlineObjects.length} inline, ${positionedObjects.length} positioned, and ${auxiliaryInlineObjects.length} auxiliary image object(s) in ${file.name}.`);
  const images = [];

  for (const embeddedObject of embeddedObjects) {
    const contentUri = embeddedObject?.imageProperties?.contentUri;
    if (!contentUri) continue;
    const imageResponse = await driveRequest(contentUri);
    const extension = embeddedImageExtension(imageResponse.headers.get("content-type"));
    const image = await cacheEmbeddedImage(
      Buffer.from(await imageResponse.arrayBuffer()),
      extension
    );
    images.push({
      ...image,
      alt: markdownAltText(embeddedObject.description || embeddedObject.title),
    });
  }

  nextEmbeddedImages[file.id] = { version: embeddedImagesMetadataVersion, modifiedTime: file.modifiedTime, images };
  return images;
}

/** Supprime les fichiers image qui ne sont plus référencés par les documents synchronisés. */
async function removeUnusedEmbeddedImages(directory, activePaths) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    const destination = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await removeUnusedEmbeddedImages(destination, activePaths);
      continue;
    }
    if (!entry.isFile()) continue;
    const relativePath = path.relative(embeddedImagesDirectory, destination).split(path.sep).join("/");
    if (!activePaths.has(relativePath)) await rm(destination, { force: true });
  }
}

/** Conserve l'en-tête YAML existant ou en crée un depuis le tableau du document. */
function withFrontMatter(document, markdown, folderTags = []) {
  markdown = markdown.trimStart();
  const tableFrontMatter = extractLeadingTableFrontMatter(markdown, arrayFields);
  if (frontmatterBoardForced && !tableFrontMatter) return null;

  // A table deliberately authored in the document is authoritative. The
  // repository registry is only a fallback for documents without front matter.
  const metadata = tableFrontMatter?.metadata || contentMetadata[document.id] || {};
  const body = tableFrontMatter?.markdown || markdown;
  return `${generatedFrontMatter(document, metadata, folderTags)}${body.trimEnd()}`;
}

/** Crée le dossier parent si besoin, puis écrit le contenu du fichier. */
async function writeContentFile(destination, nextContent) {
  const nextBuffer = Buffer.isBuffer(nextContent) ? nextContent : Buffer.from(nextContent);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, nextBuffer);
  console.log(`Wrote ${destination}`);

}

/** Réutilise le cache si la date ou le checksum correspond ; télécharge sinon et met à jour l'index. */
async function getCachedDriveContent(file, relativePath, kind, fetchContent) {
  const cachedFile = previousCachedFiles[file.id];
  const cacheIsCurrent = file.md5Checksum
    ? cachedFile?.md5Checksum === file.md5Checksum
    : file.modifiedTime && cachedFile?.modifiedTime === file.modifiedTime;
  let content;

  if (
    cacheIsCurrent &&
    cachedFile.relativePath === relativePath &&
    cachedFile.kind === kind
  ) {
    try {
      content = kind !== "file"
        ? await readFile(insideCache(relativePath), "utf8")
        : await readFile(insideCache(relativePath));
      console.log(`Reused cached ${kind} ${relativePath}`);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  if (content === undefined) content = await fetchContent();
  await writeContentFile(insideCache(relativePath), content);
  nextCachedFiles[file.id] = {
    kind,
    md5Checksum: file.md5Checksum,
    modifiedTime: file.modifiedTime,
    relativePath,
  };
  return content;
}

/** Réserve un nom de fichier ; utilise le nom de secours si le premier est déjà pris. */
function unusedPath(relativePath, fallbackPath, usedPaths) {
  const pathToUse = usedPaths.has(relativePath) ? fallbackPath : relativePath;
  usedPaths.add(pathToUse);
  return pathToUse;
}

/** Exporte un Google Doc, prépare ses métadonnées et ses images, puis écrit le Markdown. */
async function syncWorkspaceDocument(file, relativeDirectory, safeName, usedPaths) {
  const sourceRelativePath = path.join(relativeDirectory, `${safeName}.md`);
  const relativePath = unusedPath(
    flattenPath(sourceRelativePath),
    path.join(relativeDirectory, `${safeName}-${file.id.slice(-8)}.md`),
    usedPaths,
  );
  const embeddedImages = await documentInlineImages(file, relativePath);
  const sourceMarkdown = await getCachedDriveContent(file, relativePath, "Google Doc", () => exportMarkdown(file.id));
  const mappedMarkdown = replaceCodeFenceLanguages(cleanGoogleMarkdown(sourceMarkdown), codeMappings);
  const markdown = withFrontMatter(
    file,
    moveComponentAfterFirstHeading(mappedMarkdown, "three-shader-card"),
    flattenFolderTags(sourceRelativePath),
  );
  if (markdown === null) return console.log(`Ignored ${relativePath}: no leading metadata table.`);
  const content = rewriteEmbeddedImageLinks(markdown, embeddedImages, {
    imageUrl: (image) => `${baseUrl}/assets/${image.relativePath}`,
    basePath: baseUrl,
  });
  await writeContentFile(insideContent(relativePath), content);
}

/** Télécharge ou réutilise un fichier Drive ordinaire, puis le copie dans content/. */
async function syncRegularFile(file, relativeDirectory, safeName, usedPaths) {
  const relativePath = unusedPath(
    flattenPath(path.join(relativeDirectory, safeName)),
    path.join(relativeDirectory, `${file.id.slice(-8)}-${safeName}`),
    usedPaths,
  );
  const content = await getCachedDriveContent(file, relativePath, "file", () => downloadFile(file.id));
  await writeContentFile(insideContent(relativePath), content);
}

/** Classe l'entrée Drive pour choisir le traitement adapté à son type MIME. */
function driveEntryKind(file) {
  if (file.mimeType === googleFolderMimeType) return "folder";
  if (googleDocsEnabled && file.mimeType === googleDocsModule.mimeType) return "document";
  return file.mimeType?.startsWith("application/vnd.google-apps.") ? "workspace" : "file";
}

/** Entre dans un dossier Drive, sauf s'il est déjà géré séparément par rclone. */
async function visitDriveFolder({ file, relativeDirectory, safeName, usedPaths, sourceDirectory }) {
  const folderPath = path.join(relativeDirectory, safeName).split(path.sep).join("/");
  const sourceFolderPath = path.posix.join(sourceDirectory, file.name);
  if (cachedFolders.has(sourceFolderPath)) {
    console.log(`Skipping content sync for rclone-cached folder ${folderPath}`);
    return;
  }
  await syncFolder(file.id, folderPath, usedPaths, sourceFolderPath);
}

const driveEntryVisitors = Object.freeze({
  folder: visitDriveFolder,
  document: ({ file, relativeDirectory, safeName, usedPaths }) => syncWorkspaceDocument(file, relativeDirectory, safeName, usedPaths),
  workspace: ({ file }) => console.warn(`Skipped unsupported Google Workspace file: ${file.name} (${file.mimeType})`),
  file: ({ file, relativeDirectory, safeName, usedPaths }) => syncRegularFile(file, relativeDirectory, safeName, usedPaths),
});

/** Parcourt les enfants du dossier dans l'ordre, puis traite chaque fichier ou sous-dossier. */
async function syncFolder(currentFolderId, relativeDirectory, usedPaths, sourceDirectory = "") {
  for (const file of await listFolder(currentFolderId)) {
    const kind = driveEntryKind(file);
    const isRegularFile = kind === "file";
    const safeName = safeSegment(file.name, file.id, isRegularFile);
    await driveEntryVisitors[kind]({ file, relativeDirectory, safeName, usedPaths, sourceDirectory });
  }
}

/** Sauvegarde les images locales avant de reconstruire content/ si ce mode est actif. */
async function prepareContentDirectory() {
  if (replaceContent) {
    await rm(fallbackCacheDirectory, { recursive: true, force: true });
    await mkdir(fallbackCacheDirectory, { recursive: true });
    for (const folder of cacheFolderPaths) {
      const source = insideContent(folder);
      try {
        await cp(source, path.join(fallbackCacheDirectory, ...folder.split("/")), { recursive: true });
        console.log(`Preserved ${folder} as an image-cache fallback.`);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    console.log("Replacing the temporary content directory from Google Drive.");
    await rm(contentDirectory, { recursive: true, force: true });
  }
}

/** Retire les anciens fichiers du cache et enregistre son nouvel index. */
async function saveFileCache() {
  const currentCachePaths = new Set(
    Object.values(nextCachedFiles).map(({ relativePath }) => relativePath),
  );
  for (const cachedFile of Object.values(previousCachedFiles)) {
    if (cachedFile.relativePath && !currentCachePaths.has(cachedFile.relativePath)) {
      await rm(insideCache(cachedFile.relativePath), { force: true });
    }
  }
  await mkdir(cacheDirectory, { recursive: true });
  await writeFile(cacheMetadataFile, JSON.stringify(nextCachedFiles, null, 2));
}

/** Nettoie les images inutilisées puis enregistre leur index. */
async function saveImageCache() {
  await mkdir(embeddedImagesDirectory, { recursive: true });
  await removeUnusedEmbeddedImages(
    embeddedImagesDirectory,
    new Set(Object.values(nextEmbeddedImages).flatMap(({ images = [] }) => images.flatMap(imageCachePaths))),
  );
  await writeFile(embeddedImagesMetadataFile, JSON.stringify(nextEmbeddedImages, null, 2));
}

/** Assemble les documents, les dossiers rclone et les images pour le build. */
async function prepareBuildContent() {
  await rm(buildContentDirectory, { recursive: true, force: true });
  await mkdir(buildContentDirectory, { recursive: true });
  await cp(contentDirectory, buildContentDirectory, { recursive: true });
  for (const folder of cacheFolderPaths) {
    const source = path.resolve(folderCacheDirectory, ...folder.split("/"));
    const destinationPath = folder.split("/").map((segment) => safeSegment(segment)).join(path.sep);
    const destination = path.resolve(buildContentDirectory, destinationPath);
    if (!destination.startsWith(`${buildContentDirectory}${path.sep}`)) {
      throw new Error(`Unsafe Google Drive build path: ${folder}`);
    }
    await rm(destination, { recursive: true, force: true });
    await mkdir(path.dirname(destination), { recursive: true });
    await copyCachedDirectory(source, destination);
    const fallback = path.resolve(fallbackCacheDirectory, ...folder.split("/"));
    try {
      await copyMissingDirectory(fallback, destination);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  // Embedded image paths already begin with "images/" so that Markdown can use
  // /assets/images/… after the normal content mapping.  Copying into the build
  // root avoids accidentally producing content/images/images/… .
  await copyCachedDirectory(embeddedImagesDirectory, buildContentDirectory);
  await rm(fallbackCacheDirectory, { recursive: true, force: true });
}

/** Point d'entrée : les étapes sont exécutées dans cet ordre, une seule fois. */
async function main() {
  await prepareContentDirectory();
  await mkdir(contentDirectory, { recursive: true });
  await syncFolder(folderId, "", new Set());
  await saveFileCache();
  await saveImageCache();
  await prepareBuildContent();
  console.log("Google Drive content synchronization complete.");
}

await main();
