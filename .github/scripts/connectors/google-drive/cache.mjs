/**
 * Domain: Google Drive.
 * Synchronizes explicitly configured Drive folders into the local build cache.
 *
 * CLI entry point executed from the repository root. Reads
 * connectors.google-drive.cache.folders in config/main.yml. Each path refers
 * to original names relative to the gdrive remote root, not normalized slugs.
 * Requires rclone on PATH and RCLONE_CONFIG_GDRIVE_* credentials in the
 * environment. For each folder, removes its eligible legacy cache directory
 * and runs checksum-based rclone sync into .cache/google-drive/folders/.
 * Sync may delete local cached files removed remotely. No folders means no
 * rclone process is started. Errors abort the remaining sequential folders;
 * completed filesystem changes are retained.
 */
import { lstat, mkdir, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { configList, connectorConfig, yamlBlock } from "../core/config.mjs";

const googleDriveCacheDirectory = path.resolve(".cache/google-drive");
const fileCacheDirectory = path.join(googleDriveCacheDirectory, "files");
const folderCacheDirectory = path.join(googleDriveCacheDirectory, "folders");
const cacheConfig = yamlBlock(await connectorConfig("google-drive"), "cache");

/**
 * Normalizes a cache folder and rejects empty or parent paths.
 *
 * Accepts Drive-relative folder paths, converts backslashes, and rejects any parent-directory
 * segment. It does not check whether the remote folder exists.
 *
 * @param {string} folder Folder path relative to the configured Drive root; use original Drive names.
 * @returns {string} Forward-slash-separated nonempty segments with empty and dot segments removed.
 * @throws {Error} Path has no usable segments or contains a parent-directory segment.
 *
 * @example
 * normalizeFolder("images/./articles/");
 * // => "images/articles"
 */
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

/**
 * Runs rclone and rejects on a nonzero exit or termination signal.
 *
 * Requires rclone on PATH and its gdrive remote configured through the environment. The caller
 * supplies sync arguments; rclone may create, overwrite or delete destination files. Standard
 * streams and environment are inherited.
 *
 * @param {string[]} args Command-line arguments.
 * @returns {Promise<void>} Resolves on exit code zero; rejects on spawn failure, a signal or a nonzero exit code.
 * @throws {Error} rclone cannot start or terminates with a signal or nonzero exit code.
 */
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

/**
 * Removes a legacy cache folder without touching protected cache roots.
 *
 * Deletes directories recursively under the legacy cache layout. Overlaps with files/ and
 * folders/ are protected in both ancestor and descendant directions; symlinks are inspected with
 * lstat and are not traversed here.
 *
 * @param {string} folder Folder path relative to the configured Drive root; use original Drive names.
 * @returns {Promise<void>} Resolves after removal or when the path is missing, protected, or not a directory.
 * @throws {Error} Filesystem inspection or removal fails for a reason other than ENOENT.
 */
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

