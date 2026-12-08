/**
 * Domain: Google Drive.
 * Parses and applies configured Markdown code-fence language mappings.
 */
/**
 * Removes trailing YAML comments and surrounding string quotes.
 *
 * @param {string} value Source value.
 * @returns {string} Trimmed scalar without a trailing whitespace-prefixed comment or matching surrounding quotes.
 */
function yamlScalar(value) {
  const trimmed = value.trim().replace(/\s+#.*$/, "").trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Reads a scalar or inline list of source code languages.
 *
 * @param {string} value Source value.
 * @returns {string[]} Nonempty language names from a scalar or comma-separated inline list; case is preserved.
 */
function sourceLanguages(value) {
  const scalar = yamlScalar(value);
  const values = scalar.startsWith("[") && scalar.endsWith("]")
    ? scalar.slice(1, -1).split(",")
    : [scalar];
  return values.map(yamlScalar).map((language) => language.trim()).filter(Boolean);
}

/**
 * Parses the deliberately small `code-mapping` YAML subset used by the Drive
 * connector. Keeping this dependency-free lets the sync script run before the
 * site image installs its npm dependencies.
 *
 * Parses only the project code-mapping block and performs no filesystem access. Supports source,
 * sources and target scalars and inline source lists. Does not parse arbitrary YAML.
 *
 * @param {string} config Connector YAML configuration.
 * @returns {Map<string, string>} Map from lowercase source language to configured target; later entries replace earlier entries.
 * @throws {Error} A mapping entry is missing its target or has no source languages.
 *
 * @example
 * const mappings = parseCodeMappings(
 *   "code-mapping:\n  - sources: [js, javascript]\n    target: component",
 * );
 * // mappings.get("javascript") => "component"
 */
export function parseCodeMappings(config) {
  const mappings = [];
  let inCodeMappings = false;
  let current;

  /**
   * Validates and records the pending mapping, then resets it.
   * @returns {void}
   */
  const saveCurrent = () => {
    if (!current) return;
    if (!current.target || current.sources.length === 0) {
      throw new Error("Every code-mapping entry requires source (or sources) and target.");
    }
    for (const source of current.sources) mappings.push([source.toLowerCase(), current.target]);
    current = undefined;
  };

  for (const line of config.split(/\r?\n/)) {
    if (/^code-mapping:\s*$/.test(line)) {
      inCodeMappings = true;
      continue;
    }
    if (!inCodeMappings) continue;
    if (/^\S/.test(line) && line.trim() !== "") {
      saveCurrent();
      inCodeMappings = false;
      continue;
    }

    const item = line.match(/^\s*-\s*(source|sources|target):\s*(.*?)\s*$/);
    if (item) {
      saveCurrent();
      current = { sources: [], target: "" };
      if (item[1] === "target") current.target = yamlScalar(item[2]);
      else current.sources = sourceLanguages(item[2]);
      continue;
    }

    const property = line.match(/^\s+(source|sources|target):\s*(.*?)\s*$/);
    if (!property || !current) continue;
    if (property[1] === "target") current.target = yamlScalar(property[2]);
    else current.sources = sourceLanguages(property[2]);
  }
  if (inCodeMappings) saveCurrent();

  return new Map(mappings);
}

/**
 * Rewrites mapped code-fence languages while preserving their content.
 *
 * @param {string} markdown Source Markdown.
 * @param {Map<string, string>} mappings Source-to-target language mappings.
 * @returns {string} Markdown with mapped backtick-fence labels replaced; unmatched blocks retain their original text.
 *
 * @example
 * replaceCodeFenceLanguages(
 *   "```js\nname: demo\n```", new Map([["js", "component"]]),
 * );
 * // => "```component\nname: demo\n```"
 */
export function replaceCodeFenceLanguages(markdown, mappings) {
  return markdown.replace(
    /^(`{3,})([^\r\n`]+)\r?\n([\s\S]*?)^\1[ \t]*$/gm,
    (block, fence, language, code) => {
      const target = mappings.get(language.trim().toLowerCase());
      return target ? `${fence}${target}\n${code}${fence}` : block;
    },
  );
}

