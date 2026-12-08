/**
 * Domain: connector core.
 * Exposes enabled connector flags as GitHub Actions step outputs.
 *
 * CLI entry point: run from the repository root with Node.js. Reads
 * config/main.yml and emits one settingsOutput=true|false line per registry
 * entry to stdout, in registry order. Only the exact scalar "true" enables
 * a connector; absent or empty values produce false.
 * Redirect stdout to "$GITHUB_OUTPUT" in Actions. This module does not write
 * that file itself, start synchronization, or read service-account secrets.
 * Configuration read errors abort execution and reject the top-level module.
 *
 * @example
 * // GitHub Actions shell step:
 * // node .github/scripts/connectors/core/settings.mjs >> "$GITHUB_OUTPUT"
 */
import { configValue, connectorConfig } from "./config.mjs";
import { connectorModule, connectorNames } from "./modules.mjs";

for (const name of connectorNames()) {
  const config = await connectorConfig(name);
  console.log(`${connectorModule(name).settingsOutput}=${configValue(config, "enabled") === "true"}`);
}
