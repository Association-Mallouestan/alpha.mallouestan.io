/** Déclare les connecteurs disponibles et leurs options de lancement. */
import { googleDriveModules } from "../google-drive/modules.mjs";
/**
 * Read-only contract for a Google Workspace content submodule.
 * @typedef {Object} WorkspaceModule
 * @property {string} configKey Boolean configuration key within the connector block.
 * @property {boolean} defaultEnabled Activation used when the configuration key is absent.
 * @property {string} mimeType Native Google Workspace MIME type accepted by this module.
 * @property {string} apiScope Read-only OAuth scope associated with this content type.
 */

/**
 * Connector registry entry consumed by settings export and synchronization.
 * @typedef {Object} ConnectorModule
 * @property {string} settingsOutput GitHub Actions output key, such as google_drive.
 * @property {string} syncScript Script path resolved relative to core/sync.mjs.
 * @property {ReadonlyArray<string>} arguments Child-process arguments; $connector expands to the registry key.
 * @property {Readonly<Object<string, Readonly<WorkspaceModule>>>} [modules] Named content submodules.
 */

/** @type {Readonly<Object<string, Readonly<ConnectorModule>>>} */
export const connectorModules = Object.freeze({
  "google-drive": Object.freeze({
    settingsOutput: "google_drive",
    syncScript: "../google-drive/sync.mjs",
    arguments: Object.freeze([]),
    modules: googleDriveModules,
  }),
});

/** Liste les connecteurs déclarés, y compris ceux désactivés dans la configuration. */
export function connectorNames() {
  return Object.keys(connectorModules);
}

/** Retrouve un connecteur déclaré ; une faute dans son nom provoque une erreur. */
export function connectorModule(name) {
  const module = connectorModules[name];
  if (!module) throw new Error(`Unknown connector module: ${name}.`);
  return module;
}

/** Prépare les arguments de lancement et remplace le marqueur $connector par son nom. */
export function connectorArguments(name) {
  return connectorModule(name).arguments.map((argument) => argument === "$connector" ? name : argument);
}
/** Retrouve un sous-module du connecteur, par exemple Google Docs. */
export function connectorSubmodule(connectorName, moduleName) {
  const module = connectorModule(connectorName).modules?.[moduleName];
  if (!module) throw new Error(`Unknown ${connectorName} module: ${moduleName}.`);
  return module;
}
