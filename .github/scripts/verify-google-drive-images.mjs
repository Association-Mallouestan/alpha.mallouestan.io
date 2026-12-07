import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const [contentArgument, siteArgument] = process.argv.slice(2);
const contentDirectory = path.resolve(contentArgument || ".cache/google-drive-build-content");
const siteDirectory = path.resolve(siteArgument || "_site");
const embeddedAssetPattern = /\/assets\/images\/([a-z0-9-]+-[a-f0-9]{64}\.(?:avif|gif|jpe?g|png|svg|webp))/gi;

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return filesIn(entryPath);
    return entry.isFile() ? [entryPath] : [];
  }));
  return nested.flat();
}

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

if (missing.length) {
  throw new Error(`Embedded Google Drive image verification failed:\n${missing.join("\n")}`);
}

console.log(`Verified ${referencedImages.size} content-addressed Google Drive image(s) in the final site.`);
