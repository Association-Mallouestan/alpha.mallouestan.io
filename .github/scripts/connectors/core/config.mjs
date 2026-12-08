/**
 * Domain: connector core.
 * Reads the minimal YAML fragments used by connector modules.
 */
import { readFile } from "node:fs/promises";

const configFile = "config/main.yml";

/**
 * Counts the leading whitespace characters in a YAML line.
 *
 * @param {string} line Source line.
 * @returns {number} Number of leading whitespace characters, including tabs; zero for an unindented line.
 */
function indentation(line) {
  return line.match(/^\s*/)[0].length;
}

/**
 * Extracts and unindents a YAML block, or returns an empty string.
 *
 * Supports only the project’s indentation-based YAML subset. The key is inserted into a regular
 * expression without escaping; callers must use trusted literal keys. Stops at the next nonblank
 * line at or above the parent indentation.
 *
 * @param {string} source YAML fragment to inspect; nested blocks should first be extracted with yamlBlock.
 * @param {string} key Trusted literal YAML key to locate.
 * @returns {string} Block content with up to two indentation characters beyond the parent removed, joined with LF; empty when absent.
 * @throws {Error} The supplied key produces an invalid regular expression.
 *
 * @example
 * yamlBlock("google-drive:\n  enabled: true", "google-drive");
 * // => "enabled: true"
 */
export function yamlBlock(source, key) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^(\\s*)${key}:\\s*$`).test(line));
  if (start < 0) return "";

  const base = indentation(lines[start]);
  const block = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() && indentation(line) <= base) break;
    block.push(line.slice(Math.min(line.length, base + 2)));
  }
  return block.join("\n");
}

/**
 * Reads an unquoted YAML scalar, using the fallback when absent.
 *
 * Uses a case-insensitive, first-match regular expression rather than a complete YAML parser.
 * Values remain strings: true, false and numbers are not coerced. Keys must be trusted literal
 * identifiers because they are interpolated into a regular expression.
 *
 * @param {string} source YAML fragment to inspect; nested blocks should first be extracted with yamlBlock.
 * @param {string} key Trusted literal YAML key to locate.
 * @param {string} [fallback=""] Value used when the result is empty or absent.
 * @returns {string} First matching scalar with surrounding quotes removed, or fallback for a missing or empty value.
 * @throws {Error} The supplied key produces an invalid regular expression.
 *
 * @example
 * configValue('enabled: "true"', "enabled", "false");
 * // => "true" (a string, not a boolean)
 */
export function configValue(source, key, fallback = "") {
  return source.match(new RegExp(`^\\s*${key}:\\s*(.*?)\\s*(?:#.*)?$`, "mi"))?.[1]
    ?.replace(/^["']|["']$/g, "") || fallback;
}

/**
 * Reads the string items of a YAML list.
 *
 * Supports block sequences of scalars only, not inline lists or YAML objects. Parsing ends at
 * the next nonblank unindented line. Duplicate values are preserved.
 *
 * @param {string} source YAML fragment to inspect; nested blocks should first be extracted with yamlBlock.
 * @param {string} key Trusted literal YAML key to locate.
 * @returns {string[]} List values in source order with surrounding quotes removed; an empty array when no list matches.
 *
 * @example
 * configList("folders:\n  - images/\n  - files/", "folders");
 * // => ["images/", "files/"]
 */
export function configList(source, key) {
  const values = [];
  let inList = false;
  for (const line of source.split(/\r?\n/)) {
    if (line.trim() === `${key}:`) {
      inList = true;
    } else if (inList && line.trim() && indentation(line) === 0) {
      break;
    } else if (inList) {
      const item = line.match(/^\s*-\s*(.*?)\s*$/);
      if (item) values.push(item[1].replace(/^["']|["']$/g, ""));
    }
  }
  return values;
}

/**
 * Reads a connector block from config/main.yml.
 *
 * Reads UTF-8 configuration relative to the process working directory on every call; it does not
 * cache or modify configuration.
 *
 * @param {string} name Connector identifier.
 * @returns {Promise<string>} Resolves to the unindented connectors.<name> block, or an empty string when either block is absent.
 * @throws {Error} Configuration file cannot be read, or a supplied key cannot form a regular expression.
 *
 * @example
 * const googleDrive = await connectorConfig("google-drive");
 * const enabled = configValue(googleDrive, "enabled", "false") === "true";
 */
export async function connectorConfig(name) {
  const main = await readFile(configFile, "utf8");
  return yamlBlock(yamlBlock(main, "connectors"), name);
}
