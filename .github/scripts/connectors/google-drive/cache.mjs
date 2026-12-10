/** Synchronise les dossiers Drive configurés dans le cache local avec rclone. */
import { lstat, mkdir, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { configList, connectorConfig, yamlBlock } from "../core/config.mjs";

const googleDriveCacheDirectory = path.resolve(".cache/google-drive");
const fileCacheDirectory = path.join(googleDriveCacheDirectory, "files");
const folderCacheDirectory = path.join(googleDriveCacheDirectory, "folders");
const cacheConfig = yamlBlock(await connectorConfig("google-drive"), "cache");

/** Nettoie un chemin de dossier Drive et refuse les chemins vides ou contenant '..'. */
function normalizeFolder(folder) {
  const segments = folder
    .replace(/\\/g, "/")
    .split("/")
    .filter((segment) => segment && segment !== ".");
  if (!segments.length || segments.includes("..")) {
    throw new Error(`Invalid cache folder path: ${folder}`);
  }
  return segments.join("/");
}

/** Lance rclone avec les arguments reçus et signale tout échec du processus. */
function runRclone(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("rclone", args, { stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        const reason = signal ? `signal ${signal}` : `exit code ${code}`;
        reject(new Error(`rclone sync failed with ${reason}.`));
      }
    });
  });
}

/** Retire un ancien dossier de cache sans toucher aux répertoires de cache protégés. */
async function removeLegacyCache(folder) {
  const legacyPath = path.resolve(googleDriveCacheDirectory, ...folder.split("/"));
  const protectedRoots = [fileCacheDirectory, folderCacheDirectory];
  if (
    protectedRoots.some((root) =>
      legacyPath === root ||
      legacyPath.startsWith(`${root}${path.sep}`) ||
      root.startsWith(`${legacyPath}${path.sep}`)
    )
  ) {
    return;
  }

  try {
    if ((await lstat(legacyPath)).isDirectory()) {
      await rm(legacyPath, { recursive: true, force: true });
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

const folders = configList(cacheConfig, "folders").map(normalizeFolder);
if (folders.length === 0) {
  console.log("No cache.folders configured; skipping rclone sync.");
} else {
  for (const folder of folders) {
    const destination = path.resolve(folderCacheDirectory, ...folder.split("/"));
    if (!destination.startsWith(`${folderCacheDirectory}${path.sep}`)) {
      throw new Error(`Unsafe Google Drive cache path: ${folder}`);
    }
    await removeLegacyCache(folder);
    await mkdir(destination, { recursive: true });
    console.log(`Syncing Google Drive folder ${folder} with rclone.`);
    await runRclone([
      "sync",
      `gdrive:${folder}`,
      destination,
      "--checksum",
      "--fast-list",
      "--transfers=16",
      "--checkers=32",
      "--stats=10s",
    ]);
  }
}
