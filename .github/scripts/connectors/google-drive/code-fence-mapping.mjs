/** Lit et applique les correspondances de langages des blocs Markdown. */
/** Retire le commentaire de fin de ligne et les guillemets d'une valeur de configuration. */
function yamlScalar(value) {
  const trimmed = value.trim().replace(/\s+#.*$/, "").trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/** Accepte un nom de langage ou une liste de noms entre crochets. */
function sourceLanguages(value) {
  const scalar = yamlScalar(value);
  const values = scalar.startsWith("[") && scalar.endsWith("]")
    ? scalar.slice(1, -1).split(",")
    : [scalar];
  return values.map(yamlScalar).map((language) => language.trim()).filter(Boolean);
}

/** Lit code-mapping sans dépendance externe : source, sources et target seulement. */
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

/** Change le langage des blocs de code configurés, en conservant leur contenu. */
export function replaceCodeFenceLanguages(markdown, mappings) {
  return markdown.replace(
    /^(`{3,})([^\r\n`]+)\r?\n([\s\S]*?)^\1[ \t]*$/gm,
    (block, fence, language, code) => {
      const target = mappings.get(language.trim().toLowerCase());
      return target ? `${fence}${target}\n${code}${fence}` : block;
    },
  );
}
