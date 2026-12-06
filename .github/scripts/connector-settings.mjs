import { configValue, connectorConfig } from "./connector-config.mjs";

for (const name of ["google-drive", "git", "github"]) {
  const config = await connectorConfig(name);
  console.log(`${name.replace(/-/g, "_")}=${configValue(config, "enabled") === "true"}`);
}
