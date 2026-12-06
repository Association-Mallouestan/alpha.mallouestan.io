import { lstat, mkdir, readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const configFile = path.resolve(".github/connector-config.yml");
const googleDriveCacheDirectory = path.resolve(".cache/google-drive");
const fileCacheDirectory = path.join(googleDriveCacheDirectory, "files");
const folderCacheDirectory = path.join(googleDriveCacheDirectory, "folders");
const connectorConfig = await readFile(configFile, "utf8");
const cacheConfig = connectorConfig.match(/^cache:\s*\r?\n((?:^[ \t].*(?:\r?\n|$))*)/m)?.[1] || "";

function configList(config, key) {
  const values = [];
  let inList = false;

  for (const line of config.split(/\r?\n/)) {
    if (line.trim() === `${key}:`) {
      inList = true;
    } else if (inList && /^\S/.test(line)) {
      inList = false;
    } else if (inList) {
      const item = line.match(/^\s*-\s*(.*?)\s*$/);
      if (item) values.push(item[1].trim().replace(/^["']|["']$/g, ""));
    }
  }
  return values;
}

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
