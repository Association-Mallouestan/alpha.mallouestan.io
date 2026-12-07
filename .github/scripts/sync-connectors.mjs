import { spawn } from "node:child_process";
import { configValue, connectorConfig } from "./connector-config.mjs";

const connectors = [
  ["google-drive", "sync-google-drive.mjs"],
  ["git", "sync-repository-content.mjs"],
  ["github", "sync-repository-content.mjs"],
];

function run(script, name) {
  return new Promise((resolve, reject) => {
    const child = spawn("node", [new URL(script, import.meta.url).pathname, name], { stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve() : reject(new Error(`${script} exited with ${code}.`)));
  });
}

const enabled = [];
for (const [name, script] of connectors) {
  const config = await connectorConfig(name);
  if (configValue(config, "enabled") === "true") {
    enabled.push({ name, script });
  }
}

for (const connector of enabled) {
  console.log(`Synchronizing ${connector.name} (priority ${connector.priority}).`);
  await run(connector.script, connector.name);
}
