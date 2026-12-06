import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";

const connectorConfig = await readFile(".github/connector-config.yml", "utf8");
const cacheConfig = connectorConfig.match(/^cache:\s*\r?\n((?:^[ \t].*(?:\r?\n|$))*)/m)?.[1] || "";
const cacheFolders = [];
let inFolderList = false;

for (const line of cacheConfig.split(/\r?\n/)) {
  if (line.trim() === "folders:") {
    inFolderList = true;
  } else if (inFolderList && /^\S/.test(line)) {
    inFolderList = false;
  } else if (inFolderList) {
    const item = line.match(/^\s*-\s*(.*?)\s*$/);
    if (item) cacheFolders.push(item[1].trim().replace(/^["']|["']$/g, ""));
  }
}

function safeFolderPath(folder) {
  const segments = folder.replace(/\\/g, "/").split("/").filter(Boolean);
  if (!segments.length || segments.includes(".") || segments.includes("..")) {
    throw new Error(`Invalid cache folder path: ${folder}`);
  }
  return segments.map((segment) => {
    const slug = segment
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!slug) throw new Error(`Invalid cache folder name: ${segment}`);
    return slug;
  }).join("/");
}

const pathspecs = [
  ":(glob)content/**/*.md",
  ...cacheFolders.map((folder) => `:(exclude,glob)content/${safeFolderPath(folder)}/**`),
];

await new Promise((resolve, reject) => {
  const child = spawn("git", ["add", "--all", "--", ...pathspecs], { stdio: "inherit" });
  child.once("error", reject);
  child.once("close", (code, signal) => {
    if (code === 0) {
      resolve();
    } else {
      const reason = signal ? `signal ${signal}` : `exit code ${code}`;
      reject(new Error(`Unable to stage synchronized Markdown files: git exited with ${reason}.`));
    }
  });
});
