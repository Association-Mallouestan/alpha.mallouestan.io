/** Lance les connecteurs activés, un par un, depuis la racine du projet. */
import { spawn } from "node:child_process";
import { configValue, connectorConfig } from "./config.mjs";
import { connectorArguments, connectorModule, connectorNames } from "./modules.mjs";

/** Lance le connecteur avec Node et attend sa fin. Le premier échec arrête la synchronisation. */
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
