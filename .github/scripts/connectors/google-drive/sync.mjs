/**
 * Domain: Google Drive.
 * Imports Drive entries, converts Google Docs, and prepares build content.
 *
 * Run from the repository root with GOOGLE_DRIVE_FOLDER_ID and
 * GOOGLE_SERVICE_ACCOUNT_JSON set. GOOGLE_DRIVE_REPLACE_CONTENT=true deletes
 * and rebuilds content/ after preserving configured image-folder fallbacks.
 * Reads config/main.yml and optional .github/google-drive-content-metadata.json.
 * Writes content/, .cache/google-drive/ and .cache/google-drive-build-content/;
 * removes stale cache files and rebuilds the build-content directory on success.
 * Requires network access to Google APIs and cwebp on PATH for resized images.
 * Top-level failures terminate execution; earlier writes are not rolled back.
 * Importing this module executes synchronization, so it is a CLI entry point.
 *
 * Execution stages: authenticate; load configuration and previous metadata;
 * optionally preserve fallback folders and clear content/; traverse Drive;
 * prune stale file and image caches; persist cache indices; recreate the build
 * tree; merge rclone folders and fallback files; copy embedded images; remove
 * temporary fallback data. Failure may leave an intermediate stage on disk.
 *
 * Configuration under connectors.google-drive:
 * - documents: exact string "true" enables native Docs, default true.
 * - frontmatter-table-required: exact "true" requires a leading metadata table.
 * - code-mapping: supported source/sources-to-target language mappings.
 * - flatten.exclude: folders whose output nesting must be preserved.
 * - flatten.tag-accordingly: derives cumulative tags from removed folders.
 * - cache.folders: original Drive folder paths managed separately by rclone.
 * The enabled flag is enforced by core/sync.mjs, not by this direct entry point.
 *
 * Cache layout beneath .cache/google-drive/:
 * - files/: raw exported Markdown and ordinary downloaded bytes.
 * - metadata.json: Drive ID to CachedDriveFile index.
 * - embedded-images/: content-addressed originals and resized WebP variants.
 * - embedded-images.json: Drive ID to EmbeddedImageRecord index.
 * - folders/: original-named directories synchronized by cache.mjs.
 * - content-fallback/: temporary copies preserved before content replacement.
 * - array-fields.json: optional string list read for metadata-list coercion;
 *   this script reads that list but does not update or write it.
 * Missing optional JSON files mean empty defaults; malformed JSON fails fast.
 * Raw cache hits still pass through current mappings and metadata generation.
 *
 * @example
 * // With repository secrets already exported in the shell environment:
 * // GOOGLE_DRIVE_REPLACE_CONTENT=true node .github/scripts/connectors/google-drive/sync.mjs
 */
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { execFile as executeFile } from "node:child_process";
import { createHash, createSign } from "node:crypto";
import { promisify } from "node:util";
import path from "node:path";
import {
  coerceFrontMatterArrays,
  extractLeadingTableFrontMatter,
  moveComponentAfterFirstHeading,
} from "./frontmatter.mjs";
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
 * Google service-account fields consumed by the OAuth JWT exchange.
 * @typedef {Object} ServiceAccountCredentials
 * @property {string} client_email Service-account identity used as JWT issuer.
 * @property {string} private_key PEM-encoded RSA private key used for RS256 signing.
 * @property {string} token_uri OAuth endpoint used as both audience and POST URL.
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
const embeddedImagesMetadataVersion = 13;
const createProcess = promisify(executeFile);
const responsiveImageWidths = Object.freeze([768, 1280]);
const responsiveImageExtensions = new Set(["jpg", "png"]);
const baseUrl = "alpha.mallouestan.io/";
if (!folderId || !serviceAccountJson) {
  throw new Error("GOOGLE_DRIVE_FOLDER_ID and GOOGLE_SERVICE_ACCOUNT_JSON are required.");
}

/**
 * Encodes a value with the URL-safe Base64 alphabet.
 *
 * @param {(string|Buffer)} value Value to encode.
 * @returns {string} URL-safe Base64 text without padding.
 */
function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

/**
 * Exchanges a signed service-account assertion for an OAuth access token.
 *
 * Reads GOOGLE_SERVICE_ACCOUNT_JSON from module state and signs an RS256 JWT with a one-hour
 * lifetime. Requests read-only Drive and Docs scopes. Performs an HTTPS POST to
 * credentials.token_uri; the token is retained by the module for subsequent requests, with no
 * automatic refresh.
 *
 * @returns {Promise<string>} Resolves to the access_token field from the OAuth JSON response.
 * @throws {Error} Credentials are invalid JSON, signing fails, the request fails, OAuth returns a non-success status, or response decoding fails.
 */
async function googleAccessToken() {
  /** @type {ServiceAccountCredentials} */
  const credentials = JSON.parse(serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(JSON.stringify({
    iss: credentials.client_email,
    scope: "https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/documents.readonly",
    aud: credentials.token_uri,
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const assertion = `${header}.${claim}.${signer.sign(credentials.private_key, "base64url")}`;
  const response = await fetch(credentials.token_uri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`Google OAuth returned ${response.status}: ${await response.text()}`);
  return (await response.json()).access_token;
}

const accessToken = await googleAccessToken();

await mkdir(googleDriveCacheDirectory, { recursive: true });

/** @type {Object<string, DocumentMetadata>} */
let contentMetadata = {};
try {
  contentMetadata = JSON.parse(await readFile(metadataFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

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
let previousCachedFiles = {};
try {
  previousCachedFiles = JSON.parse(await readFile(cacheMetadataFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
/** @type {Object<string, CachedDriveFile>} */
const nextCachedFiles = {};
/** @type {Object<string, EmbeddedImageRecord>} */
let previousEmbeddedImages = {};
try {
  previousEmbeddedImages = JSON.parse(await readFile(embeddedImagesMetadataFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
/** @type {Object<string, EmbeddedImageRecord>} */
const nextEmbeddedImages = {};
let learnedArrayFields = [];
try {
  learnedArrayFields = JSON.parse(await readFile(arrayFieldsFile, "utf8"));
  if (!Array.isArray(learnedArrayFields) || learnedArrayFields.some((field) => typeof field !== "string")) {
    throw new Error(`${arrayFieldsFile} must contain a JSON array of field names.`);
  }
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const arrayFields = new Set(learnedArrayFields);
console.log(`Loaded ${codeMappings.size} code language mapping(s).`);
console.log(`Importing Google Docs: ${googleDocsEnabled}.`);
console.log(`Requiring a leading metadata table: ${frontmatterBoardForced}.`);
console.log(`Keeping ${excludedFlattenPaths.size} path(s) unflattened.`);
console.log(`Caching all files: ${cacheAllFiles}; rclone folders: ${cachedFolders.size}.`);

/**
 * Creates a safe lowercase path segment, preserving its extension when requested.
 *
 * @param {string} value Source value.
 * @param {string} fallback Value used when the result is empty or absent.
 * @param {boolean} [preserveExtension=false] Whether to retain the file extension.
 * @returns {string} ASCII slug with an optional original extension; fallback is returned verbatim when the slug is empty.
 *
 * @example
 * safeSegment("Été 2026.JPG", "fallback", true);
 * // => "ete-2026.jpg"
 */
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

/**
 * Flattens nested paths unless their folder is excluded.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @returns {string} Slash-normalized path; nested segments below the first folder are joined with hyphens unless excluded.
 */
function flattenPath(relativePath) {
  const original = relativePath.split(path.sep).join("/");
  if (isFlattenExcluded(original)) return original;

  const [topLevel, ...rest] = original.split("/");
  return rest.length > 1 ? `${topLevel}/${rest.join("-")}` : original;
}

/**
 * Checks whether a path belongs to an excluded folder.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @returns {boolean} True for an excluded folder itself or any descendant, using normalized forward-slash folder prefixes.
 */
function isFlattenExcluded(relativePath) {
  return [...excludedFlattenPaths].some((excluded) => {
    const folder = excluded.replace(/^\/+|\/+$/g, "");
    return relativePath === folder || relativePath.startsWith(`${folder}/`);
  });
}

/**
 * Reports whether Drive file caching is enabled.
 *
 * @returns {boolean} The module-level cacheAllFiles flag, currently always true.
 */
function isCachedPath() {
  return cacheAllFiles;
}

/**
 * Copies cached entries with normalized names; rejects collisions and unsupported entries.
 *
 * Creates destination directories recursively, normalizes each entry name and rejects sibling
 * filename collisions after normalization. Rejects symlinks and other unsupported entries.
 * Earlier writes remain if a later entry fails.
 *
 * @param {string} source Source directory on the local filesystem.
 * @param {string} destination Destination directory to create or populate.
 * @returns {Promise<void>} Resolves when all regular files have been copied with normalized names; existing files may be overwritten.
 * @throws {Error} Directory access or copying fails, normalized siblings collide, or an unsupported entry is encountered.
 */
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

/**
 * Copies fallback files only when their destination does not exist.
 *
 * Creates destination directories recursively and fills only absent paths from the fallback
 * source. Ignores nonregular, nondirectory source entries. Does not compare bytes or timestamps
 * of existing destinations.
 *
 * @param {string} source Source directory on the local filesystem.
 * @param {string} destination Destination directory to create or populate.
 * @returns {Promise<void>} Resolves after absent regular files are copied; existing destinations are preserved.
 * @throws {Error} Filesystem reading, inspection, directory creation or copying fails.
 */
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

/**
 * Derives cumulative tags from the folders removed by flattening.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @returns {string[]} Cumulative removed-folder paths, or an empty array when tagging is disabled, flattening is excluded, or no folders are removed.
 */
function flattenFolderTags(relativePath) {
  const parts = relativePath.split(path.sep).join("/").split("/");
  if (!addFlattenFolderTags || isFlattenExcluded(relativePath) || parts.length <= 2) return [];
  return parts.slice(1, -1).map((_, index, folders) => folders.slice(0, index + 1).join("/"));
}

/**
 * Escapes a value for a double-quoted YAML string.
 *
 * @param {*} value Value to escape.
 * @returns {string} String-coerced value with backslashes, double quotes and newlines escaped for YAML.
 */
function yamlString(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, "\\n");
}

/**
 * Normalizes a date-time string while preserving other values.
 *
 * @param {*} value Date value to normalize when it is a string.
 * @returns {*} ISO-style date-time string for recognized inputs; the original value otherwise, including nonstring values.
 *
 * @example
 * normalizeDate("2026-12-08 19:30 +0100");
 * // => "2026-12-08T19:30+01:00"
 */
function normalizeDate(value) {
  if (typeof value !== "string") return value;

  const match = value.trim().match(
    /^(\d{4}-\d{2}-\d{2})[ \t]+(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/i,
  );
  if (!match) return value;

  const timezone = match[3]?.replace(/^([+-]\d{2})(\d{2})$/, "$1:$2").toUpperCase() || "";
  return `${match[1]}T${match[2]}${timezone}`;
}

/**
 * Serializes a metadata field as YAML lines.
 *
 * @param {string} key Configuration or metadata key.
 * @param {*} value Scalar or list to serialize.
 * @returns {string[]} YAML scalar or block-list lines; falsy array items are omitted.
 */
function yamlField(key, value) {
  if (Array.isArray(value)) {
    return [
      `${key}:`,
      ...value.filter(Boolean).map((item) => `  - "${yamlString(item)}"`),
    ];
  }
  return [`${key}: "${yamlString(value)}"`];
}

/**
 * Resolves a content path and rejects traversal outside the content directory.
 *
 * Checks lexical containment with path.resolve; does not inspect existing symlinks or create the
 * path.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @returns {string} Absolute lexically validated path inside contentDirectory, including the root itself.
 * @throws {Error} Resolved path lies outside the content root.
 */
function insideContent(relativePath) {
  const destination = path.resolve(contentDirectory, relativePath);
  if (destination !== contentDirectory && !destination.startsWith(`${contentDirectory}${path.sep}`)) {
    throw new Error(`Unsafe Google Drive path: ${relativePath}`);
  }
  return destination;
}

/**
 * Resolves a file-cache path and rejects traversal outside the cache directory.
 *
 * Checks lexical containment with path.resolve; does not inspect existing symlinks or create the
 * path.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @returns {string} Absolute lexically validated path inside cacheDirectory, including the root itself.
 * @throws {Error} Resolved path lies outside the file-cache root.
 */
function insideCache(relativePath) {
  const destination = path.resolve(cacheDirectory, relativePath);
  if (destination !== cacheDirectory && !destination.startsWith(`${cacheDirectory}${path.sep}`)) {
    throw new Error(`Unsafe Google Drive cache path: ${relativePath}`);
  }
  return destination;
}

/**
 * Resolves an image-cache path and rejects traversal outside its directory.
 *
 * Checks lexical containment with path.resolve; does not inspect existing symlinks or create the
 * path.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @returns {string} Absolute lexically validated path inside embeddedImagesDirectory, including the root itself.
 * @throws {Error} Resolved path lies outside the embedded-image root.
 */
function insideEmbeddedImagesCache(relativePath) {
  const destination = path.resolve(embeddedImagesDirectory, relativePath);
  if (destination !== embeddedImagesDirectory && !destination.startsWith(`${embeddedImagesDirectory}${path.sep}`)) {
    throw new Error(`Unsafe embedded image cache path: ${relativePath}`);
  }
  return destination;
}

/**
 * Fetches a Google resource with authentication and rejects failed responses.
 *
 * Uses the module-level bearer token for one GET request. Does not retry, refresh credentials or
 * restrict the destination host. On HTTP failure, includes at most 500 response-body characters
 * in the error.
 *
 * @param {string} url Google resource URL.
 * @returns {Promise<Response>} Successful fetch response with an unread body; the caller must consume it.
 * @throws {Error} Network request or response reading fails, or the API returns a non-success status.
 */
async function driveRequest(url) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Google Drive API returned ${response.status}: ${body.slice(0, 500)}`);
  }

  return response;
}

/**
 * Lists all children of a Drive folder across pagination.
 *
 * Requests up to 1000 entries per page, ordered by folder and name. Each page is fetched
 * sequentially until nextPageToken is absent; the function does not recurse into child folders.
 *
 * @param {string} folder Google Drive ID of the parent folder, not a filesystem path.
 * @returns {Promise<DriveFile[]>} All nontrashed children, including shared-drive entries, with id, name, mimeType and available cache metadata.
 * @throws {Error} A paginated API request or JSON response decoding fails.
 */
async function listFolder(folder) {
  const files = [];
  let pageToken;

  do {
    const parameters = new URLSearchParams({
      q: `'${folder.replace(/'/g, "\\'")}' in parents and trashed = false`,
      fields: "nextPageToken,files(id,name,mimeType,modifiedTime,md5Checksum,webViewLink)",
      orderBy: "folder,name",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) parameters.set("pageToken", pageToken);

    const response = await driveRequest(`https://www.googleapis.com/drive/v3/files?${parameters}`);
    const payload = await response.json();
    files.push(...(payload.files || []));
    pageToken = payload.nextPageToken;
  } while (pageToken);

  return files;
}

/**
 * Exports a Google Doc as Markdown.
 *
 * @param {string} fileId Drive file identifier.
 * @returns {Promise<string>} Raw text/markdown export before cleanup, front matter or image rewriting.
 * @throws {Error} Drive export request or response-body reading fails.
 */
async function exportMarkdown(fileId) {
  const parameters = new URLSearchParams({ mimeType: "text/markdown" });
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?${parameters}`,
  );
  return response.text();
}

/**
 * Downloads the binary content of a regular Drive file.
 *
 * @param {string} fileId Drive file identifier.
 * @returns {Promise<Buffer>} Downloaded binary file bytes.
 * @throws {Error} Drive download request or response-body reading fails.
 */
async function downloadFile(fileId) {
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
  );
  return Buffer.from(await response.arrayBuffer());
}

/**
 * Maps an image content type to an extension, defaulting to PNG.
 *
 * @param {(string|null)} contentType Response Content-Type header.
 * @returns {string} Supported normalized extension, or png when the header is absent or unrecognized.
 */
function embeddedImageExtension(contentType) {
  const mimeType = contentType?.split(";", 1)[0].toLowerCase();
  return {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
  }[mimeType] || "png";
}

/**
 * Builds a content-addressed image path from its document path and SHA-256 digest.
 *
 * @param {Buffer} content Binary image content.
 * @param {string} extension Image file extension.
 * @returns {{digest: string, relativePath: string}} Full SHA-256 digest and images/<flattened-document>-<digest>.<extension> path using forward slashes.
 */
function embeddedImagePath(content, extension) {
  const digest = createHash("sha256").update(content).digest("hex");
  
  return {
    digest,
    relativePath: path.posix.join("images", `${digest}.${extension}`),
  };
}

/**
 * Builds a public URL for a cached embedded image.
 *
 * @param {string} relativePath
 * @returns {string}
 */
function embeddedImageUrl(relativePath) {
  return `${baseUrl}/${relativePath.replace(/^\/+/, "")}`;
}

/**
 * Applies the configured base URL to local Markdown images.
 *
 * @param {string} markdown Source Markdown.
 * @returns {string} Markdown with normalized image URLs.
 */
function rewriteMarkdownImageUrls(markdown) {
  return markdown.replace(
    /(!\[[^\]]*\]\(\s*<?)\/assets\/([^\s)>]+)/g,
    (match, prefix, relativePath) => {
      return `${prefix}${embeddedImageUrl(relativePath)}`;
    }
  );
}


/**
 * Normalizes image alternative text for Markdown.
 *
 * @param {*} value Alternative text to normalize.
 * @returns {string} Single-line text with brackets removed and whitespace collapsed; empty for a falsy input.
 */
function markdownAltText(value) {
  return String(value || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reads supported image dimensions, accounting for JPEG EXIF orientation.
 *
 * Reads binary PNG, GIF or JPEG headers directly. JPEG dimensions are swapped for EXIF
 * orientations 5 through 8. This is a header reader, not a full image validator.
 *
 * @param {Buffer} content Binary image content.
 * @param {string} extension Image file extension.
 * @returns {{width?: number, height?: number, orientation?: number}} Width and height when readable, plus orientation for JPEG; empty object for unsupported or unrecognized data.
 * @throws {Error} Malformed binary offsets cause a Buffer bounds error.
 */
function imageDimensions(content, extension) {
  if (extension === "png" && content.subarray(1, 4).toString() === "PNG" && content.length >= 24) {
    return { width: content.readUInt32BE(16), height: content.readUInt32BE(20) };
  }
  if (extension === "gif" && content.subarray(0, 3).toString() === "GIF" && content.length >= 10) {
    return { width: content.readUInt16LE(6), height: content.readUInt16LE(8) };
  }
  if (extension === "jpg") {
    for (let offset = 2; offset + 9 < content.length;) {
      if (content[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = content[offset + 1];
      const length = content.readUInt16BE(offset + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        const height = content.readUInt16BE(offset + 5);
        const width = content.readUInt16BE(offset + 7);
        const orientation = jpegExifOrientation(content);
        // Browsers honour EXIF orientation for the original JPEG. Mirror that
        // geometry in markup so a portrait photo never reserves a landscape box.
        return orientation >= 5 && orientation <= 8
          ? { width: height, height: width, orientation }
          : { width, height, orientation };
      }
      offset += length + 2;
    }
  }
  return {};
}

/**
 * Reads JPEG EXIF orientation, defaulting to the normal orientation.
 *
 * Walks JPEG segments and the first matching EXIF orientation entry using the TIFF byte order.
 * Does not rotate or modify the original buffer.
 *
 * @param {Buffer} content Binary image content.
 * @returns {number} EXIF orientation from 1 through 8, or 1 when absent or invalid.
 * @throws {Error} Malformed EXIF offsets cause a Buffer bounds error.
 */
function jpegExifOrientation(content) {
  if (content.length < 12 || content.readUInt16BE(0) !== 0xffd8) return 1;
  for (let offset = 2; offset + 10 < content.length;) {
    if (content[offset] !== 0xff) { offset += 1; continue; }
    const marker = content[offset + 1];
    const length = content.readUInt16BE(offset + 2);
    if (length < 2 || offset + length + 2 > content.length) break;
    if (marker === 0xe1 && content.subarray(offset + 4, offset + 10).toString() === "Exif\0\0") {
      const tiff = offset + 10;
      const littleEndian = content.subarray(tiff, tiff + 2).toString() === "II";
      /**
       * Reads an unsigned 16-bit TIFF value with the declared byte order.
       * @param {number} position Byte offset in the JPEG buffer.
       * @returns {number} Decoded integer.
       */
      const read16 = (position) => littleEndian ? content.readUInt16LE(position) : content.readUInt16BE(position);
      /**
       * Reads an unsigned 32-bit TIFF value with the declared byte order.
       * @param {number} position Byte offset in the JPEG buffer.
       * @returns {number} Decoded integer.
       */
      const read32 = (position) => littleEndian ? content.readUInt32LE(position) : content.readUInt32BE(position);
      const ifd = tiff + read32(tiff + 4);
      if (ifd + 2 > content.length) return 1;
      const entries = read16(ifd);
      for (let index = 0; index < entries; index += 1) {
        const entry = ifd + 2 + index * 12;
        if (entry + 12 > content.length) return 1;
        if (read16(entry) === 0x0112 && read16(entry + 2) === 3 && read32(entry + 4) === 1) {
          const orientation = read16(entry + 8);
          return orientation >= 1 && orientation <= 8 ? orientation : 1;
        }
      }
    }
    offset += length + 2;
  }
  return 1;
}

/**
 * Escapes a value for use in a double-quoted HTML attribute.
 *
 * @param {*} value Value to escape.
 * @returns {string} String with ampersands, quotes and angle brackets HTML-escaped; empty for a falsy input.
 */
function htmlAttribute(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Builds srcset and sizes attributes from image variants.
 *
 * @param {ImageVariant[]} [variants=[]] Resized images with relativePath and width properties.
 * @returns {string} HTML attribute fragment beginning with a space, or an empty string when there are no variants.
 */
function responsiveImageAttributes(variants = []) {
  if (!variants.length) return "";
  const sources = variants
    .toSorted((left, right) => left.width - right.width)
    .map(({ relativePath, width }) => `/assets/${relativePath} ${width}w`)
    .join(", ");
  return ` srcset="${sources}" sizes="(max-width: 768px) 100vw, 1280px"`;
}

/**
 * Builds a figure with a zoom button, caption and responsive image.
 *
 * @param {Object} image Image metadata.
 * @param {string} image.relativePath Path relative to the relevant content or cache root.
 * @param {number} [image.width] Original rendered width in pixels.
 * @param {number} [image.height] Original rendered height in pixels.
 * @param {Object[]} [image.variants] Resized images with relativePath and width properties.
 * @param {string} alt Image alternative text and caption.
 * @returns {string} HTML figure referencing /assets/<relativePath>, with optional dimensions, responsive sources and escaped caption.
 */
function embeddedImageMarkup({ relativePath, width, height, variants }, alt) {
  const caption = htmlAttribute(alt || "Illustration");
  const source = `/assets/${relativePath}`;
  const dimensions = Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0
    ? ` width="${width}" height="${height}"`
    : "";
  const responsive = responsiveImageAttributes(variants);
  return [
    `<figure class="article-figure">`,
    `<button class="article-figure-zoom" type="button" data-image-zoom data-image-caption="${caption}" data-image-source="${source}" aria-label="Agrandir l’illustration : ${caption}">`,
    `<img src="${source}" alt="${caption}"${dimensions}${responsive} loading="lazy" decoding="async">`,
    `</button>`,
    `<figcaption>${caption}<a href="${source}" target="_blank" rel="noopener noreferrer">Ouvrir l’original</a></figcaption>`,
    `</figure>`,
  ].join("");
}

/**
 * Builds the WebP path for a resized image.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @param {number} width Target width in pixels.
 * @returns {string} Path whose JPEG or PNG extension is replaced by -<width>w.webp; unchanged for other extensions.
 *
 * @example
 * responsiveImagePath("images/article-hash.png", 768);
 * // => "images/article-hash-768w.webp"
 */
function responsiveImagePath(relativePath, width) {
  return relativePath.replace(/\.(?:jpe?g|png)$/i, `-${width}w.webp`);
}

/**
 * Creates missing WebP variants for supported, unrotated images.
 *
 * Reads module-level resize widths and image-cache paths. Invokes cwebp only for missing
 * variants smaller than the original. Existing variant files are reused without content
 * validation; JPEG images with nonnormal orientation are skipped.
 *
 * @param {CachedImage} image Original image metadata and optional resized variants.
 * @returns {Promise<ImageVariant[]>} Variant paths and widths, or an empty array for unsupported extensions, missing widths or rotated images.
 * @throws {Error} Path validation, filesystem access or the cwebp child process fails.
 */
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

/**
 * Caches image bytes, dimensions and responsive variants.
 *
 * Writes missing content-addressed image bytes, then derives dimensions and responsive variants.
 * Existing originals are reused. Files created before an encoder failure remain in the cache.
 *
 * @param {Buffer} content Binary image content.
 * @param {string} extension Image file extension.
 * @returns {Promise<CachedImage>} Image digest, relative path, extension, available dimensions and cached WebP variants.
 * @throws {Error} Cache writing, binary header reading or responsive encoding fails.
 */
async function cacheEmbeddedImage(content, extension) {
  const image = embeddedImagePath(content, extension);
  const destination = insideEmbeddedImagesCache(image.relativePath);

  try {
    await stat(destination);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await writeTheFile(destination, content);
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

/**
 * Lists the original and variant paths belonging to a cached image.
 *
 * @param {CachedImage} image Original image metadata and optional resized variants.
 * @returns {string[]} Original relative path followed by variant relative paths; no deduplication is performed.
 */
function imageCachePaths(image) {
  return [image.relativePath, ...(image.variants || []).map(({ relativePath }) => relativePath)];
}

/**
 * Checks that every original image and variant exists in the cache.
 *
 * @param {CachedImage[]} images Cached image metadata entries.
 * @returns {Promise<boolean>} Resolves true when every original and variant can be stat-ed, including an empty input; false for missing files.
 * @throws {Error} An image path is unsafe or filesystem inspection fails for a reason other than ENOENT.
 */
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

/**
 * Recursively collects inline image object IDs from Google Docs content.
 *
 * @param {Object[]} [content=[]] Google Docs structural elements to traverse.
 * @returns {string[]} Inline-object IDs in traversal order, including nested tables and table-of-contents content; duplicates remain.
 */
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

/**
 * Reads document tabs with a fallback to the legacy document shape.
 *
 * @param {Object} document Google Docs document or Drive metadata.
 * @returns {Object[]} Direct documentTab objects, or a one-element array containing the legacy document object.
 */
function documentTabs(document) {
  const tabs = (document.tabs || [])
    .map((tab) => tab.documentTab)
    .filter(Boolean);
  // `tabs` is returned only when includeTabsContent=true. Retain the legacy
  // top-level shape for older Google Docs responses.
  return tabs.length ? tabs : [document];
}

/**
 * Deduplicates embedded objects by reference and discards objects without image URLs.
 *
 * @param {...Object[]} groups Groups of embedded objects to merge.
 * @returns {Object[]} Objects with image content URIs, deduplicated by object identity rather than URI string.
 */
function uniqueEmbeddedObjects(...groups) {
  const seenObjects = new Set();
  return groups.flat().filter((embeddedObject) => {
    const contentUri = embeddedObject?.imageProperties?.contentUri;
    if (!contentUri || seenObjects.has(embeddedObject)) return false;
    seenObjects.add(embeddedObject);
    return true;
  });
}

/**
 * Downloads and caches document images, reusing current cached metadata.
 *
 * Checks cache version, document modification time and image-file availability before reuse.
 * Fetches the Docs API and embedded image URLs on a miss. Updates nextEmbeddedImages for the
 * current run and writes image files and variants.
 *
 * @param {DriveFile} file Drive file metadata.
 * @param {string} documentPath Relative Markdown path of the owning document.
 * @returns {Promise<CachedImage[]>} Image metadata in extraction order, reused from a current complete cache or downloaded and recorded for this run.
 * @throws {Error} Docs/API access, image downloading, cache operations or image encoding fails.
 */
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
      extension,
      documentPath,
    );
    images.push({
      ...image,
      alt: markdownAltText(embeddedObject.description || embeddedObject.title),
    });
  }

  nextEmbeddedImages[file.id] = { version: embeddedImagesMetadataVersion, modifiedTime: file.modifiedTime, images };
  return images;
}

/**
 * Replaces exported image references with local markup and appends omitted images.
 *
 * @param {string} markdown Source Markdown.
 * @param {CachedImage[]} images Cached image metadata entries.
 * @returns {string} Markdown with local figure markup and unused images appended; malformed nonarray images are treated as empty.
 */
function rewriteEmbeddedImageLinks(markdown, images) {

  markdown = rewriteMarkdownImageUrls(markdown);
  // A previous cache may predate the array-backed image metadata. The caller
  // normally refreshes it, but never let a malformed cache abort publication.
  images = Array.isArray(images) ? images : [];
  let imageIndex = 0;
  const usedImagePaths = new Set();
  const imageMarkdown = (image, alt, sourceImage) => {
    if (!sourceImage) return image;
    usedImagePaths.add(sourceImage.relativePath);
    return embeddedImageMarkup(sourceImage, markdownAltText(alt) || sourceImage.alt);
  };

  // Docs' Markdown export uses reference images (`![][image1]`) rather than
  // inline URLs. Resolve the numbered label directly against the same ordered
  // inline-object list obtained from the Docs API.
  let rewritten = markdown.replace(/!\[([^\]]*)\]\[([^\]]+)\]/g, (image, alt, reference) => {
    const match = reference.trim().match(/^image(\d+)$/i);
    return imageMarkdown(image, alt, match ? images[Number(match[1]) - 1] : null);
  });

  rewritten = rewritten.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g, (image, alt, url) => {
    if (!/googleusercontent\.com/i.test(url) || imageIndex >= images.length) return image;
    return imageMarkdown(image, alt, images[imageIndex++]);
  });

  // The definitions are no longer needed after their image references have
  // been made inline. Google Docs may embed their source as a data URI.
  rewritten = rewritten.replace(/^\s*\[image\d+\]:\s*<?(?:https?:\/\/\S+|data:image\/\S+)>?\s*$/gim, "");

  // Some Google Docs image layouts have no Markdown reference in the export.
  // Preserve them at the end of the document rather than silently losing them.
  const unreferencedImages = images.filter(({ relativePath }) => !usedImagePaths.has(relativePath));
  if (!unreferencedImages.length) return rewritten;

  const fallbackImages = unreferencedImages
    .map((image) => embeddedImageMarkup(image, image.alt))
    .join("\n\n");
  return `${rewritten.trimEnd()}\n\n${fallbackImages}\n`;
}

/**
 * Recursively removes cached images absent from the active path set.
 *
 * Mutates the embedded-image cache by deleting inactive regular files only. Keeps directories
 * and other entry kinds. Active paths must be relative to embeddedImagesDirectory with forward
 * slashes.
 *
 * @param {string} directory Directory to inspect.
 * @param {Set<string>} activePaths Relative image paths to retain.
 * @returns {Promise<void>} Resolves after inactive regular files are removed recursively; missing directories are ignored.
 * @throws {Error} Directory reading or file removal fails for a reason other than an absent directory.
 */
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

/**
 * Normalizes Google Docs control characters and line separators.
 *
 * @param {string} markdown Source Markdown.
 * @returns {string} Markdown with supported control characters removed and Unicode line separators converted to LF.
 */
function cleanGoogleMarkdown(markdown) {
  return markdown
    // Google Docs may export line breaks in component YAML as vertical tabs.
    .replace(/[\u000B\u000C\u0085\u2028\u2029]/g, "\n")
    .replace(/[\u0000-\u0008\u000E-\u001F\u007F]/g, "");
}

/**
 * Extracts the URL from a Markdown cover image, preserving other values.
 *
 * @param {*} value Cover metadata value.
 * @returns {*} URL captured from a complete Markdown image expression; original input for other strings or nonstring values.
 */
function coverPictureSource(value) {
  if (typeof value !== "string") return value;
  // A Google Docs metadata table can contain a Markdown image. The theme's
  // img element needs the URL itself, not the `![alt](url)` expression.
  const markdownImage = value.trim().match(/^!\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)$/);
  return markdownImage ? markdownImage[1] : value;
}

const reservedFrontMatterFields = new Set([
  "title",
  "date",
  "eyebrow",
  "cover-picture",
  "cover-image",
  "tags",
  "author",
  "description",
  "layout",
  "google-drive-id",
  "source-url",
]);

/**
 * Serializes nonreserved, nonempty metadata fields.
 *
 * @param {Object<string, *>} metadata Document metadata fields.
 * @returns {string[]} YAML lines for fields outside the reserved set, excluding undefined, null and empty-string values.
 */
function additionalFrontMatterFields(metadata) {
  return Object.entries(metadata)
    .filter(([key, value]) => !reservedFrontMatterFields.has(key) && value !== undefined && value !== null && value !== "")
    .flatMap(([key, value]) => yamlField(key, value));
}

/**
 * Builds YAML front matter from document metadata and folder tags.
 *
 * @param {Object} document Google Docs document or Drive metadata.
 * @param {Object<string, *>} metadata Document metadata fields.
 * @param {string[]} folderTags Tags derived from flattened folders.
 * @returns {string} Complete YAML front matter with delimiters, source URL, Drive ID and a trailing blank line.
 */
function generatedFrontMatter(document, metadata, folderTags) {
  const coverPicture = coverPictureSource(metadata["cover-picture"] || metadata["cover-image"]);
  const tags = [...new Set([...(Array.isArray(metadata.tags) ? metadata.tags : []), ...folderTags])];
  const date = normalizeDate(
    metadata.date || document.modifiedTime?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  );
  
  const startDate = normalizeDate(metadata.startDate || new Date().toISOString().slice(0, 10));
  if (startDate) metadata.startDate = startDate;
  const endDate = normalizeDate(metadata.endDate || new Date().toISOString().slice(0, 10));
  if (endDate) metadata.endDate = endDate;

  const sourceUrl = document.webViewLink || `https://docs.google.com/document/d/${document.id}/edit`;
  const frontMatterLines = [
    "---",
    `title: "${yamlString(metadata.title || document.name)}"`,
    `date: "${yamlString(date)}"`,
    ...(metadata.eyebrow ? [`eyebrow: "${yamlString(metadata.eyebrow)}"`] : []),
    ...(coverPicture ? [`cover-picture: "${yamlString(coverPicture)}"`] : []),
    ...(tags.length
      ? ["tags:", ...tags.map((tag) => `  - "${yamlString(tag)}"`)]
      : ["tags: []"]),
    ...(metadata.author ? [`author: "${yamlString(metadata.author)}"`] : []),
    ...(metadata.description ? [`description: "${yamlString(metadata.description)}"`] : []),
    ...(metadata.layout ? [`layout: "${yamlString(metadata.layout)}"`] : []),
    ...additionalFrontMatterFields(metadata),
    `google-drive-id: "${yamlString(document.id)}"`,
    `source-url: "${yamlString(sourceUrl)}"`,
    "---",
    "",
  ].join("\n");

  
  return frontMatterLines;
}

/**
 * Preserves existing front matter or generates it; returns null when a required table is absent.
 *
 * Reads module metadata and frontmatter-table-required. Uses the shared arrayFields set to
 * interpret list-valued metadata. An authored table takes precedence over fallback metadata;
 * existing YAML front matter is retained after list coercion.
 *
 * @param {Object} document Google Docs document or Drive metadata.
 * @param {string} markdown Source Markdown.
 * @param {string[]} [folderTags=[]] Tags derived from flattened folders.
 * @returns {?string} Trimmed Markdown with preserved or generated front matter, or null when a leading table is required but absent.
 */
function withFrontMatter(document, markdown, folderTags = []) {
  markdown = markdown.trimStart();
  const tableFrontMatter = extractLeadingTableFrontMatter(markdown, arrayFields);
  if (frontmatterBoardForced && !tableFrontMatter) return null;

  if (/^---\r?\n/.test(markdown)) {
    return coerceFrontMatterArrays(markdown, arrayFields).markdown.trimEnd();
  }

  // A table deliberately authored in the document is authoritative. The
  // repository registry is only a fallback for documents without front matter.
  const metadata = tableFrontMatter?.metadata || contentMetadata[document.id] || {};
  const body = tableFrontMatter?.markdown || markdown;
  return `${generatedFrontMatter(document, metadata, folderTags)}${body.trimEnd()}`;
}

/**
 * Creates parent directories and writes content to a destination file.
 *
 * Creates parent directories recursively and overwrites the destination unconditionally. Emits a
 * Wrote log line; writes are not atomic and partial effects are not rolled back.
 *
 * @param {string} destination Destination path.
 * @param {(string|Buffer)} nextContent Content to write.
 * @returns {Promise<void>} Resolves after writing; does not report whether bytes changed or return a change flag.
 * @throws {Error} Buffer conversion, directory creation or file writing fails.
 */
async function writeTheFile(destination, nextContent) {
  const nextBuffer = Buffer.isBuffer(nextContent) ? nextContent : Buffer.from(nextContent);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, nextBuffer);
  console.log(`Wrote ${destination}`);

}

/**
 * Reuses current cached content or fetches it, then records cache metadata.
 *
 * Matches cache by MD5 when present, otherwise modifiedTime, and also requires matching path and
 * kind. Reads and rewrites cached bytes and records nextCachedFiles. Missing cache files trigger
 * a refetch; other filesystem failures propagate.
 *
 * @param {DriveFile} file Drive file metadata.
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @param {string} kind Cache content kind.
 * @param {function(): Promise<(string|Buffer)>} fetchContent Downloads content when no current cache entry exists.
 * @returns {Promise<(string|Buffer)>} Resolves to UTF-8 text for document cache hits or Buffer for regular file hits; cache misses return the fetcher result.
 * @throws {Error} The fetcher rejects, cache path validation fails or cache reading/writing fails.
 */
async function getCachedDriveContent(file, relativePath, kind, fetchContent) {
  if (!isCachedPath()) return fetchContent();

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
  await writeTheFile(insideCache(relativePath), content);
  nextCachedFiles[file.id] = {
    kind,
    md5Checksum: file.md5Checksum,
    modifiedTime: file.modifiedTime,
    relativePath,
  };
  return content;
}

/**
 * Reserves the requested path, using the fallback when it is already taken.
 *
 * Mutates the supplied set. The fallback is used verbatim and is not checked for a second
 * collision; callers must supply a unique fallback.
 *
 * @param {string} relativePath Path relative to the relevant content or cache root.
 * @param {string} fallbackPath Alternative path used on collision.
 * @param {Set<string>} usedPaths Mutable set of reserved output paths.
 * @returns {string} Requested path if unused, otherwise fallbackPath; the chosen path is added to usedPaths.
 *
 * @example
 * const used = new Set(["articles/note.md"]);
 * unusedPath("articles/note.md", "articles/note-12345678.md", used);
 * // => "articles/note-12345678.md"; used now contains both paths.
 */
function unusedPath(relativePath, fallbackPath, usedPaths) {
  const pathToUse = usedPaths.has(relativePath) ? fallbackPath : relativePath;
  usedPaths.add(pathToUse);
  return pathToUse;
}

/**
 * Exports a Google Doc with local images and front matter into build content.
 *
 * Reserves an output path, caches images and source Markdown, applies code mappings, rewrites
 * images, moves the named component and applies front matter. Missing required metadata skips
 * the final write, although cache and path-reservation effects may already have occurred.
 *
 * @param {DriveFile} file Drive file metadata.
 * @param {string} relativeDirectory Relative output directory.
 * @param {string} safeName Normalized entry name.
 * @param {Set<string>} usedPaths Mutable set of reserved output paths.
 * @returns {Promise<void>} Resolves after writing the document or skipping it for a missing required table; no change flag is returned.
 * @throws {Error} Image processing, Markdown export, front-matter parsing, path validation or file writing fails.
 */
async function syncWorkspaceDocument(file, relativeDirectory, safeName, usedPaths) {
  const sourceRelativePath = path.join(relativeDirectory, `${safeName}.md`);
  const relativePath = unusedPath(
    flattenPath(sourceRelativePath),
    path.join(relativeDirectory, `${safeName}-${file.id.slice(-8)}.md`),
    usedPaths,
  );
  const embeddedImages = await documentInlineImages(file, relativePath);
  const sourceMarkdown = await getCachedDriveContent(file, relativePath, "Google Doc", () => exportMarkdown(file.id));
  const mappedMarkdown = rewriteEmbeddedImageLinks(
    replaceCodeFenceLanguages(cleanGoogleMarkdown(sourceMarkdown), codeMappings),
    embeddedImages,
  );
  const content = withFrontMatter(
    file,
    moveComponentAfterFirstHeading(mappedMarkdown, "three-shader-card"),
    flattenFolderTags(sourceRelativePath),
  );
  
  if (content === null) return console.log(`Ignored ${relativePath}: no leading metadata table.`);
  const changed = await writeTheFile(insideContent(relativePath), content);
  console.log(`${changed ? "Updated" : "Unchanged"} ${relativePath}`);
}

/**
 * Downloads or reuses a regular Drive file and writes it into build content.
 *
 * Reserves an output path using flattened directory rules and a Drive-ID suffix on collision.
 * Updates file-cache metadata, writes output bytes and logs the result.
 *
 * @param {DriveFile} file Drive file metadata.
 * @param {string} relativeDirectory Relative output directory.
 * @param {string} safeName Normalized entry name.
 * @param {Set<string>} usedPaths Mutable set of reserved output paths.
 * @returns {Promise<void>} Resolves after writing cached or downloaded bytes; no change flag is returned.
 * @throws {Error} Drive download, cache access, path validation or file writing fails.
 */
async function syncRegularFile(file, relativeDirectory, safeName, usedPaths) {
  const relativePath = unusedPath(
    flattenPath(path.join(relativeDirectory, safeName)),
    path.join(relativeDirectory, `${file.id.slice(-8)}-${safeName}`),
    usedPaths,
  );
  const content = await getCachedDriveContent(file, relativePath, "file", () => downloadFile(file.id));
  const changed = await writeTheFile(insideContent(relativePath), content);
  console.log(`${changed ? "Updated" : "Unchanged"} ${relativePath}`);
}

/**
 * Classifies a Drive entry for the synchronization dispatcher.
 *
 * @param {DriveFile} file Drive file metadata.
 * @returns {string} One of folder, document, workspace or file; unsupported native Workspace formats are classified as workspace.
 */
function driveEntryKind(file) {
  if (file.mimeType === googleFolderMimeType) return "folder";
  if (googleDocsEnabled && file.mimeType === googleDocsModule.mimeType) return "document";
  return file.mimeType?.startsWith("application/vnd.google-apps.") ? "workspace" : "file";
}

/**
 * Visits a Drive subfolder unless rclone manages its cache.
 *
 * Compares cache exclusions using the original Drive names in sourceDirectory, while output
 * traversal uses normalized names. Reuses the shared usedPaths set during recursion.
 *
 * @param {Object} entry Drive folder traversal context.
 * @param {DriveFile} entry.file Drive file metadata.
 * @param {string} entry.relativeDirectory Relative output directory.
 * @param {string} entry.safeName Normalized entry name.
 * @param {Set<string>} entry.usedPaths Mutable set of reserved output paths.
 * @param {string} entry.sourceDirectory Original Drive folder path.
 * @returns {Promise<void>} Resolves after recursive traversal or immediately when rclone handles the original folder path.
 * @throws {Error} Recursive folder synchronization fails.
 */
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

/**
 * Recursively synchronizes the entries of a Drive folder.
 *
 * Lists children, normalizes each name, and dispatches by MIME type. Unsupported native
 * Workspace files are logged and skipped. Mutates output directories, caches and usedPaths
 * through the visitors; no rollback is performed.
 *
 * @param {string} currentFolderId Identifier of the Drive folder to synchronize.
 * @param {string} relativeDirectory Relative output directory.
 * @param {Set<string>} usedPaths Mutable set of reserved output paths.
 * @param {string} [sourceDirectory=""] Original Drive folder path.
 * @returns {Promise<void>} Resolves when every child visitor and recursive folder traversal has completed sequentially.
 * @throws {Error} Drive listing or a dispatched visitor fails.
 */
async function syncFolder(currentFolderId, relativeDirectory, usedPaths, sourceDirectory = "") {
  for (const file of await listFolder(currentFolderId)) {
    const kind = driveEntryKind(file);
    const isRegularFile = kind === "file";
    const safeName = safeSegment(file.name, file.id, isRegularFile);
    await driveEntryVisitors[kind]({ file, relativeDirectory, safeName, usedPaths, sourceDirectory });
  }
}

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

await mkdir(contentDirectory, { recursive: true });
await syncFolder(folderId, "", new Set());
if (cacheAllFiles || Object.keys(previousCachedFiles).length > 0) {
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

await mkdir(embeddedImagesDirectory, { recursive: true });
await removeUnusedEmbeddedImages(
  embeddedImagesDirectory,
  new Set(Object.values(nextEmbeddedImages).flatMap(({ images = [] }) => images.flatMap(imageCachePaths))),
);
await writeFile(embeddedImagesMetadataFile, JSON.stringify(nextEmbeddedImages, null, 2));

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
console.log("Google Drive content synchronization complete.");

