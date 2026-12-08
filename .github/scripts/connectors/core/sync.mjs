/**
 * Domain: connector core.
 * Runs every enabled connector from the central module registry.
 *
 * CLI entry point executed from the repository root. Reads config/main.yml
 * through connectorConfig; only the exact enabled scalar "true" selects a
 * connector. Selection finishes before any child is started. Children then
 * execute sequentially in registry order and inherit all environment variables,
 * including credentials supplied by the workflow. Disabled connectors are
 * skipped. The first configuration or child-process error aborts execution;
 * completed connector effects are not rolled back. Importing runs this CLI.
 */
import { spawn } from "node:child_process";
import { configValue, connectorConfig } from "./config.mjs";
import { connectorArguments, connectorModule, connectorNames } from "./modules.mjs";

/**
 * Runs a connector script and rejects if it fails.
 *
 * Launches the current Node executable with inherited environment, working directory and
 * standard streams. Script paths are resolved relative to this module. The orchestrator awaits
 * each enabled connector in registry order and stops on the first failure.
 *
 * @param {string} name Connector identifier.
 * @returns {Promise<void>} Resolves only after the child exits with code zero; rejects on spawn failure, signal termination or nonzero exit.
 * @throws {Error} Connector lookup fails, the child cannot be started, or it terminates without exit code zero.
 */
function run(name) {
  const module = connectorModule(name);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [new URL(module.syncScript, import.meta.url).pathname, ...connectorArguments(name)], { stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`${module.syncScript} exited with ${code}.`)));
  });
}

const enabled = [];
for (const name of connectorNames()) {
  const config = await connectorConfig(name);
  if (configValue(config, "enabled") === "true") {
    enabled.push(name);
  }
}

for (const name of enabled) {
  console.log(`Synchronizing ${name}.`);
  await run(name);
}
