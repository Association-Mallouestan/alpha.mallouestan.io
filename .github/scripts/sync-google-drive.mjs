import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  coerceFrontMatterArrays,
  extractLeadingTableFrontMatter,
} from "./google-drive-frontmatter.mjs";
import { parseCodeMappings, replaceCodeFenceLanguages } from "./code-fence-mapping.mjs";

const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
const accessToken = process.env.GOOGLE_ACCESS_TOKEN?.trim();
const replaceContent = process.env.GOOGLE_DRIVE_REPLACE_CONTENT === "true";
const contentDirectory = path.resolve("content");
const googleDriveCacheDirectory = path.resolve(".cache/google-drive");
const cacheDirectory = path.join(googleDriveCacheDirectory, "files");
const folderCacheDirectory = path.join(googleDriveCacheDirectory, "folders");
const buildContentDirectory = path.resolve(".cache/google-drive-build-content");
const metadataFile = path.resolve(".github/google-drive-content-metadata.json");
const cacheMetadataFile = path.join(googleDriveCacheDirectory, "metadata.json");
const arrayFieldsFile = path.join(googleDriveCacheDirectory, "array-fields.json");
const connectorConfigFile = path.resolve(".github/connector-config.yml");
const googleDocumentMimeType = "application/vnd.google-apps.document";
const googleFolderMimeType = "application/vnd.google-apps.folder";

if (!folderId || !accessToken) {
  throw new Error("GOOGLE_DRIVE_FOLDER_ID and GOOGLE_ACCESS_TOKEN are required.");
}

await mkdir(googleDriveCacheDirectory, { recursive: true });

let contentMetadata = {};
try {
  contentMetadata = JSON.parse(await readFile(metadataFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

let connectorConfig = "";
try {
  connectorConfig = await readFile(connectorConfigFile, "utf8");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const codeMappings = parseCodeMappings(connectorConfig);
const frontmatterBoardForcedMatch = connectorConfig.match(
  /^frontbatter-board-forced:\s*(true|false)\s*(?:#.*)?$/mi,
);
if (/^frontbatter-board-forced:/mi.test(connectorConfig) && !frontmatterBoardForcedMatch) {
  throw new Error("frontbatter-board-forced must be true or false.");
}
const frontmatterBoardForced = frontmatterBoardForcedMatch?.[1].toLowerCase() === "true";
const flattenConfig = connectorConfig.match(/^flatten:\s*\r?\n((?:^[ \t].*(?:\r?\n|$))*)/m)?.[1] || "";
const cacheConfig = connectorConfig.match(/^cache:\s*\r?\n((?:^[ \t].*(?:\r?\n|$))*)/m)?.[1] || "";
const excludedFlattenPaths = new Set(configList(flattenConfig, "exclude"));
const cacheFolderPaths = configList(cacheConfig, "folders").map((folder) => {
  const segments = folder.replace(/\\/g, "/").split("/").filter((segment) => segment && segment !== ".");
  if (!segments.length || segments.includes("..")) {
    throw new Error(`Invalid cache folder path: ${folder}`);
  }
  return segments.join("/");
});
const cachedFolders = new Set(cacheFolderPaths);
const cacheAllFiles = /^true\s*(?:#.*)?$/mi.test(
  cacheConfig.match(/^\s*all-files:\s*(.*)$/mi)?.[1] || "",
);
const addFlattenFolderTags = /^true\s*(?:#.*)?$/mi.test(
  flattenConfig.match(/^\s*tag-accordingly:\s*(.*)$/mi)?.[1] || "",
);
let previousCachedFiles = {};
try {
  previousCachedFiles = JSON.parse(await readFile(cacheMetadataFile, "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const nextCachedFiles = {};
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
console.log(`Requiring a leading metadata table: ${frontmatterBoardForced}.`);
console.log(`Keeping ${excludedFlattenPaths.size} path(s) unflattened.`);
console.log(`Caching all files: ${cacheAllFiles}; rclone folders: ${cachedFolders.size}.`);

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

function configList(config, key) {
  const lines = config.split(/\r?\n/);
  const values = [];
  let inList = false;

  for (const line of lines) {
    if (line.trim() === `${key}:`) {
      inList = true;
      continue;
    }
    if (!inList) continue;
    if (line.trim().startsWith("#") || line.trim() === "") continue;
    if (/^\S/.test(line)) break;
    const item = line.match(/^\s*-\s*(.*?)\s*$/);
    if (item) values.push(item[1].trim().replace(/^["']|["']$/g, ""));
  }
  return values;
}

function flattenPath(relativePath) {
  const original = relativePath.split(path.sep).join("/");
  if (isFlattenExcluded(original)) return original;

  const [topLevel, ...rest] = original.split("/");
  return rest.length > 1 ? `${topLevel}/${rest.join("-")}` : original;
}

function isFlattenExcluded(relativePath) {
  return [...excludedFlattenPaths].some((excluded) => {
    const folder = excluded.replace(/^\/+|\/+$/g, "");
    return relativePath === folder || relativePath.startsWith(`${folder}/`);
  });
}

function isCachedPath() {
  return cacheAllFiles;
}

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

function flattenFolderTags(relativePath) {
  const parts = relativePath.split(path.sep).join("/").split("/");
  if (!addFlattenFolderTags || isFlattenExcluded(relativePath) || parts.length <= 2) return [];
  return parts.slice(1, -1).map((_, index, folders) => folders.slice(0, index + 1).join("/"));
}

function yamlString(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, "\\n");
}

function normalizeDate(value) {
  if (typeof value !== "string") return value;

  const match = value.trim().match(
    /^(\d{4}-\d{2}-\d{2})[ \t]+(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:\s*(Z|[+-]\d{2}:?\d{2}))?$/i,
  );
  if (!match) return value;

  const timezone = match[3]?.replace(/^([+-]\d{2})(\d{2})$/, "$1:$2").toUpperCase() || "";
  return `${match[1]}T${match[2]}${timezone}`;
}

function yamlField(key, value) {
  if (Array.isArray(value)) {
    return [
      `${key}:`,
      ...value.filter(Boolean).map((item) => `  - "${yamlString(item)}"`),
    ];
  }
  return [`${key}: "${yamlString(value)}"`];
}

function insideContent(relativePath) {
  const destination = path.resolve(contentDirectory, relativePath);
  if (destination !== contentDirectory && !destination.startsWith(`${contentDirectory}${path.sep}`)) {
    throw new Error(`Unsafe Google Drive path: ${relativePath}`);
  }
  return destination;
}

function insideCache(relativePath) {
  const destination = path.resolve(cacheDirectory, relativePath);
  if (destination !== cacheDirectory && !destination.startsWith(`${cacheDirectory}${path.sep}`)) {
    throw new Error(`Unsafe Google Drive cache path: ${relativePath}`);
  }
  return destination;
}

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

async function exportMarkdown(fileId) {
  const parameters = new URLSearchParams({ mimeType: "text/markdown" });
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?${parameters}`,
  );
  return response.text();
}

async function downloadFile(fileId) {
  const response = await driveRequest(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
  );
  return Buffer.from(await response.arrayBuffer());
}

function cleanGoogleMarkdown(markdown) {
  return markdown
    // Google Docs may export line breaks in component YAML as vertical tabs.
    .replace(/[\u000B\u000C\u0085\u2028\u2029]/g, "\n")
    .replace(/[\u0000-\u0008\u000E-\u001F\u007F]/g, "");
}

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
  const tags = [...new Set([...(Array.isArray(metadata.tags) ? metadata.tags : []), ...folderTags])];
  const body = tableFrontMatter?.markdown || markdown;
  const date = normalizeDate(
    metadata.date || document.modifiedTime?.slice(0, 10) || new Date().toISOString().slice(0, 10),
  );
  const sourceUrl = document.webViewLink || `https://docs.google.com/document/d/${document.id}/edit`;
  const reservedFields = new Set([
    "title",
    "date",
    "eyebrow",
    "cover-picture",
    "tags",
    "google-drive-id",
    "source-url",
  ]);
  const additionalFields = Object.entries(metadata)
    .filter(([key, value]) => !reservedFields.has(key) && value !== undefined && value !== null && value !== "")
    .flatMap(([key, value]) => yamlField(key, value));
  const frontMatter = [
    "---",
    `title: "${yamlString(metadata.title || document.name)}"`,
    `date: "${yamlString(date)}"`,
    ...(metadata.eyebrow ? [`eyebrow: "${yamlString(metadata.eyebrow)}"`] : []),
    ...(metadata["cover-picture"] ? [`cover-picture: "${yamlString(metadata["cover-picture"])}"`] : []),
    ...(tags.length
      ? ["tags:", ...tags.map((tag) => `  - "${yamlString(tag)}"`)]
      : ["tags: []"]),
    ...additionalFields,
    `google-drive-id: "${yamlString(document.id)}"`,
    `source-url: "${yamlString(sourceUrl)}"`,
    "---",
    "",
  ].join("\n");
  return `${frontMatter}${body.trimEnd()}`;
}

async function writeTheFile(destination, nextContent) {
  const nextBuffer = Buffer.isBuffer(nextContent) ? nextContent : Buffer.from(nextContent);
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, nextBuffer);
  console.log(`Wrote ${destination}`);

}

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
    (!cachedFile.kind || cachedFile.kind === kind)
  ) {
    try {
      content = kind === "Google Doc"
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

async function syncFolder(currentFolderId, relativeDirectory, usedPaths, sourceDirectory = "") {
  const files = await listFolder(currentFolderId);

  for (const file of files) {
    const isRegularFile =
      file.mimeType !== googleFolderMimeType && file.mimeType !== googleDocumentMimeType;
    const safeName = safeSegment(file.name, file.id, isRegularFile);
    if (file.mimeType === googleFolderMimeType) {
      const folderPath = path.join(relativeDirectory, safeName).split(path.sep).join("/");
      const sourceFolderPath = path.posix.join(sourceDirectory, file.name);
      if (cachedFolders.has(sourceFolderPath)) {
        console.log(`Skipping content sync for rclone-cached folder ${folderPath}`);
      } else {
        await syncFolder(file.id, folderPath, usedPaths, sourceFolderPath);
      }
      continue;
    }

    if (file.mimeType === googleDocumentMimeType) {
      const sourceRelativePath = path.join(relativeDirectory, `${safeName}.md`);
      let relativePath = flattenPath(sourceRelativePath);
      if (usedPaths.has(relativePath)) relativePath = path.join(relativeDirectory, `${safeName}-${file.id.slice(-8)}.md`);
      usedPaths.add(relativePath);

      const sourceMarkdown = await getCachedDriveContent(
        file,
        relativePath,
        "Google Doc",
        () => exportMarkdown(file.id),
      );
      const content = withFrontMatter(
        file,
        replaceCodeFenceLanguages(cleanGoogleMarkdown(sourceMarkdown), codeMappings),
        flattenFolderTags(sourceRelativePath),
      );
      if (content === null) {
        console.log(`Ignored ${relativePath}: no leading metadata table.`);
      } else {
        const changed = await writeTheFile(insideContent(relativePath), content);
        console.log(`${changed ? "Updated" : "Unchanged"} ${relativePath}`);
      }
      continue;
    }

    if (file.mimeType?.startsWith("application/vnd.google-apps.")) {
      console.warn(`Skipped unsupported Google Workspace file: ${file.name} (${file.mimeType})`);
      continue;
    }

    let relativePath = flattenPath(path.join(relativeDirectory, safeName));
    if (usedPaths.has(relativePath)) relativePath = path.join(relativeDirectory, `${file.id.slice(-8)}-${safeName}`);
    usedPaths.add(relativePath);

    const content = await getCachedDriveContent(
      file,
      relativePath,
      "file",
      () => downloadFile(file.id),
    );
    const changed = await writeTheFile(insideContent(relativePath), content);
    console.log(`${changed ? "Updated" : "Unchanged"} ${relativePath}`);
  }
}

if (replaceContent) {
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
}
console.log("Google Drive content synchronization complete.");
