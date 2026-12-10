/**
 * Domain: Google Drive.
 * Ensures each generated image reference exists in build content and the site.
 *
 * Read-only CLI entry point. Positional arguments:
 * 1. Build-content directory, default .cache/google-drive-build-content.
 * 2. Published site directory, default _site.
 * 3. Optional site base path, such as /alpha.mallouestan.io.
 * All filesystem paths resolve against the current working directory.
 *
 * Scans .md files for /assets/images/ names ending in a 64-digit SHA-256 digest
 * and an optional responsive-width suffix. Deduplicates references and checks
 * their existence in both content/images/ and site/assets/images/.
 * When a nonempty base path is supplied and references exist, also scans .html
 * src, href and srcset attributes for these images using an unprefixed root URL.
 * This detects missing prefixes; it does not prove that the correct prefix was
 * used, parse HTML fully, validate image bytes, or verify every ordinary image.
 * stat checks existence, including symlink targets, rather than file kind.
 *
 * Missing images and missing URL prefixes are reported together in one error.
 * Filesystem failures abort immediately. Success prints the unique image count
 * and exits normally; failures reject the top-level module with nonzero exit.
 * No output files are created or changed. Importing executes the checks.
 *
 * @example
 * // node .github/scripts/connectors/google-drive/verify-images.mjs .cache/google-drive-build-content _site /alpha.mallouestan.io
 */
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const [contentArgument, siteArgument, basePathArgument] = process.argv.slice(2);
const contentDirectory = path.resolve(contentArgument || ".cache/google-drive-build-content");
const siteDirectory = path.resolve(siteArgument || "_site");
const basePath = (basePathArgument || "").replace(/\/+$/, "");
const embeddedAssetPattern = /\/assets\/images\/((?:[a-z0-9-]+-)?[a-f0-9]{64}(?:-\d+w)?\.(?:avif|gif|jpe?g|png|svg|webp))/gi;

/**
 * Recursively lists files in a directory.
 *
 * Recursively traverses directories with readdir. Symlinks and other nonregular entries are
 * omitted; file order follows filesystem enumeration.
 *
 * @param {string} directory Directory to inspect.
 * @returns {Promise<string[]>} Absolute or relative file paths matching the input directory form; directories and nonregular entries are omitted.
 * @throws {Error} A directory cannot be read.
 */
async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return filesIn(entryPath);
    return entry.isFile() ? [entryPath] : [];
  }));
  return nested.flat();
}

/**
 * Checks whether a path exists; propagates errors other than ENOENT.
 *
 * Uses stat, so symlinks are followed. Permission and other I/O errors reject rather than being
 * treated as a missing file.
 *
 * @param {string} file Filesystem path to check.
 * @returns {Promise<boolean>} Resolves to false only for ENOENT, and true when stat succeeds.
 * @throws {Error} stat fails for a reason other than ENOENT.
 */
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
