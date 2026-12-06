import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { configValue, connectorConfig } from "./connector-config.mjs";

const name = process.argv[2];
if (!new Set(["git", "github"]).has(name)) throw new Error("Expected git or github connector.");

const config = await connectorConfig(name);
if (configValue(config, "enabled") !== "true") process.exit(0);
const repository = configValue(config, "repository");
const branch = configValue(config, "branch", "main");
const source = relative(configValue(config, "source", "content"));
const destination = relative(configValue(config, "destination", "content"));

function relative(value) {
  const normalized = value.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!normalized || normalized.split("/").includes("..")) throw new Error(`Invalid repository path: ${value}`);
  return normalized;
}

function command(args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, { stdio: "inherit", env });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`git exited with ${code}.`)));
  });
}

const url = name === "git" ? repository : githubUrl(repository);
if (name === "git" && (!repository.startsWith("git@") || !process.env.SSH_AUTH_SOCK)) {
  throw new Error("Git connector requires an SSH repository and GIT_CONNECTOR_SSH_PRIVATE_KEY.");
}

function githubUrl(repo) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("GitHub repository must be owner/repository.");
  const token = process.env.GITHUB_CONNECTOR_TOKEN?.trim();
  if (!token) throw new Error("Missing GITHUB_CONNECTOR_TOKEN.");
  return `https://x-access-token:${encodeURIComponent(token)}@github.com/${repo}.git`;
}

const temporary = await mkdtemp(path.join(os.tmpdir(), "benchpress-content-"));
try {
  const checkout = path.join(temporary, "checkout");
  await command(["clone", "--depth", "1", "--branch", branch, url, checkout], { ...process.env, GIT_TERMINAL_PROMPT: "0" });
  const content = path.join(checkout, source);
  for (const root of [".", ".cache/google-drive-build-content"]) {
    const target = path.join(root, destination);
    await mkdir(target, { recursive: true });
    await cp(content, target, { recursive: true, force: true });
  }
  console.log(`Imported ${source} from ${name} into ${destination}.`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
