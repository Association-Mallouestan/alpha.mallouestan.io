/**
 * Domain: connector core.
 * Registry of connector modules; add or remove entries here to change both
 * workflow settings export and synchronization orchestration.
 */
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

/**
 * Lists the registered content connectors.
 *
 * @returns {string[]} A new array of registry keys in insertion order; includes disabled connectors.
 */
export function connectorNames() {
  return Object.keys(connectorModules);
}

/**
 * Resolves a connector definition; throws for an unknown name.
 *
 * @param {string} name Connector identifier.
 * @returns {Readonly<ConnectorModule>} The shared frozen registry entry; no copy is created.
 * @throws {Error} Unknown connector registry key.
 */
export function connectorModule(name) {
  const module = connectorModules[name];
  if (!module) throw new Error(`Unknown connector module: ${name}.`);
  return module;
}

/**
 * Resolves the command-line arguments for a connector.
 *
 * @param {string} name Connector identifier.
 * @returns {string[]} A new argument array with each literal $connector replaced by name.
 * @throws {Error} Unknown connector registry key.
 *
 * @example
 * connectorArguments("google-drive");
 * // => []
 */
export function connectorArguments(name) {
  return connectorModule(name).arguments.map((argument) => argument === "$connector" ? name : argument);
}
/**
 * Resolves a connector submodule; throws if it is unknown.
 *
 * @param {string} connectorName Parent connector identifier.
 * @param {string} moduleName Submodule identifier.
 * @returns {Readonly<WorkspaceModule>} The shared frozen submodule definition belonging to the parent connector.
 * @throws {Error} Unknown parent connector or missing submodule.
 *
 * @example
 * connectorSubmodule("google-drive", "google-docs").mimeType;
 * // => "application/vnd.google-apps.document"
 */
export function connectorSubmodule(connectorName, moduleName) {
  const module = connectorModule(connectorName).modules?.[moduleName];
  if (!module) throw new Error(`Unknown ${connectorName} module: ${moduleName}.`);
  return module;
}
