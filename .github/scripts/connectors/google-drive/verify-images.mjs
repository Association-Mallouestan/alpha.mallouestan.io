/**
 * Vérifie les images référencées dans le contenu et dans le site généré.
 * Arguments : dossier du contenu, dossier du site, préfixe public facultatif.
 * Une image absente ou un préfixe incorrect provoque une erreur de build.
 */
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const [contentArgument, siteArgument, basePathArgument] = process.argv.slice(2);
const contentDirectory = path.resolve(contentArgument || ".cache/google-drive-build-content");
const siteDirectory = path.resolve(siteArgument || "_site");
const basePath = (basePathArgument || "").replace(/\/+$/, "");
const embeddedAssetPattern = /\/assets\/images\/((?:[a-z0-9-]+-)?[a-f0-9]{64}(?:-\d+w)?\.(?:avif|gif|jpe?g|png|svg|webp))/gi;

/** Liste récursivement les fichiers ordinaires ; ne suit pas les liens symboliques. */
async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return filesIn(entryPath);
    return entry.isFile() ? [entryPath] : [];
  }));
  return nested.flat();
}

/** Vérifie qu'un chemin existe ; les erreurs autres qu'un fichier absent sont remontées. */
async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

const markdownFiles = (await filesIn(contentDirectory)).filter((file) => file.endsWith(".md"));
const referencedImages = new Set();
for (const markdownFile of markdownFiles) {
  const markdown = await readFile(markdownFile, "utf8");
  for (const match of markdown.matchAll(embeddedAssetPattern)) referencedImages.add(match[1]);
}

const missing = [];
for (const imageName of referencedImages) {
  for (const [location, file] of [
    ["build content", path.join(contentDirectory, "images", imageName)],
    ["published site", path.join(siteDirectory, "assets", "images", imageName)],
  ]) {
    if (!await exists(file)) missing.push(`${location}: ${file}`);
  }
}

if (basePath && referencedImages.size) {
  const imageNames = [...referencedImages].map((name) => name.replace(/[.*+?^$()|[\]\\]/g, "\\$&"));
  const rootImageUrl = new RegExp(`(?:^|[\\s,])\\/assets\\/images\\/(?:${imageNames.join("|")})(?=\\s|,|$)`, "gi");
  const htmlFiles = (await filesIn(siteDirectory)).filter((file) => file.endsWith(".html"));
  for (const htmlFile of htmlFiles) {
    const html = await readFile(htmlFile, "utf8");
    const imageAttributes = [...html.matchAll(/\b(?:src|href|srcset)=(["'])(.*?)\1/gi)].map((match) => match[2]);
    if (imageAttributes.some((value) => value.split(/[\s,]+/).some((url) => url.startsWith(`${basePath}${basePath}/`)))) {
      missing.push(`site base path duplicated in image URL: ${htmlFile}`);
    }
    if (imageAttributes.some((value) => {
      rootImageUrl.lastIndex = 0;
      return rootImageUrl.test(value);
    })) {
      missing.push(`site base path missing from embedded image URL: ${htmlFile}`);
    }
  }
}

if (missing.length) {
  throw new Error(`Embedded Google Drive image verification failed:\n${missing.join("\n")}`);
}

console.log(`Verified ${referencedImages.size} content-addressed Google Drive image(s) in the final site.`);
