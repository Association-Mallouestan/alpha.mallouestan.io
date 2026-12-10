/**
 * Transforme le tableau Google Docs en métadonnées et conserve le corps Markdown.
 * Les fonctions de ce fichier ne font ni accès réseau ni lecture de fichiers.
 * Les listes utilisent les virgules, points-virgules et retours à la ligne.
 * Les noms de champs sont normalisés ; leurs valeurs restent du texte ici.
 */
/** Uniformise les noms de champs : minuscules, sans accents, mots séparés par des tirets. */
function normalizeKey(value) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ _]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

/** Lit une cellule : retire les espaces extérieurs et convertit les retours à la ligne HTML. */
function cellValue(value) {
  return value
    .trim()
    .replace(/\\\|/g, "|")
    .replace(/<br\s*\/?>/gi, "\n");
}

/** Lit les deux cellules d'une ligne de tableau. Renvoie null si le format ne correspond pas. */
function tableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return null;

  // Markdown permits the outer pipes to be omitted. Google Docs exports have
  // used both forms, so accept `tags | foo,bar` as well as `| tags | foo,bar |`.
  const row = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells = row.split("|").map(cellValue);
  return cells.length === 2 ? cells : null;
}

/** Reconnaît la ligne de séparation Markdown, par exemple | --- | --- |. */
function isSeparatorRow(cells) {
  return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** Sépare les éléments d'une liste écrite avec des virgules, points-virgules ou retours à la ligne. */
function tagsFrom(value) {
  return value
    .split(/[\n,;]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** Retire les guillemets d'une valeur YAML ; les chaînes doubles utilisent les échappements JSON. */
export function yamlScalarValue(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) return JSON.parse(trimmed);
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

/** Convertit seulement les champs configurés en listes YAML. Le corps du document reste intact. */
export function coerceFrontMatterArrays(markdown, fields) {
  const arrayFields = new Set([...fields].map(normalizeKey));
  const lines = markdown.split(/\r?\n/);
  const frontMatterEnd = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (lines[0]?.trim() !== "---" || frontMatterEnd < 0) {
    return { markdown, convertedFields: [] };
  }

  const convertedFields = new Set();
  const frontMatter = [];
  for (let index = 0; index < frontMatterEnd; index += 1) {
    const line = lines[index];
    const field = line.match(/^(\s*)([^:#][^:]*):\s*(.*?)\s*$/);
    if (!field || !arrayFields.has(normalizeKey(field[2]))) {
      frontMatter.push(line);
      continue;
    }

    const value = field[3].trim();
    const nextLineIsListItem = /^\s+-\s/.test(lines[index + 1] || "");
    if ((!value && nextLineIsListItem) || value.startsWith("[")) {
      frontMatter.push(line);
      continue;
    }

    const items = value ? tagsFrom(yamlScalarValue(value)) : [];
    frontMatter.push(`${field[1]}${field[2]}:`);
    frontMatter.push(...items.map((item) => `${field[1]}  - ${JSON.stringify(item)}`));
    convertedFields.add(normalizeKey(field[2]));
  }

  return {
    markdown: [...frontMatter, ...lines.slice(frontMatterEnd)].join("\n"),
    convertedFields: [...convertedFields],
  };
}

/** Cherche un tableau au début du document, avant tout autre texte. */
function leadingTableStart(lines, hasLetters) {
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (!trimmed || !hasLetters.test(trimmed)) continue;
    return tableCells(trimmed) ? index : -1;
  }
  return -1;
}

/** Repère le séparateur éventuel qui entoure le tableau de métadonnées. */
function wrapperMarkerBefore(lines, start, hasLetters, wrapperPattern) {
  return lines
    .slice(0, start)
    .map((line) => line.trim())
    .find((line) => !hasLetters.test(line) && wrapperPattern.test(line));
}

/** Récupère les lignes consécutives du tableau et l'indice de la première ligne suivante. */
function leadingTableRows(lines, start) {
  const tableTail = lines.slice(start);
  const nextNonRow = tableTail.findIndex((line) => !tableCells(line));
  const end = nextNonRow < 0 ? lines.length : start + nextNonRow;
  return { end, rows: lines.slice(start, end).map(tableCells) };
}

/** Transforme les lignes du tableau en champs ; la dernière valeur d'une même clé l'emporte. */
function tableMetadata(rows, knownArrayFields) {
  const metadata = {};
  for (const row of rows) {
    if (isSeparatorRow(row)) continue;

    const [key, value] = row;
    const plainKey = key.trim().replace(/^\*\*(.*)\*\*$/, "$1");
    const normalizedKey = normalizeKey(plainKey.replace(/\[\]$/, ""));
    const isArray = /\[\]$/.test(plainKey)
      || normalizedKey === "folders"
      || knownArrayFields.has(normalizedKey);

    let fieldKey = normalizedKey;
    if (fieldKey === "titre") fieldKey = "title";
    fieldKey = fieldKey.replace(/^(start|end)-?date$/, "$1Date");
    fieldKey = fieldKey.replace(/^(start|end)-?time$/, "$1Time");
    if (!fieldKey || fieldKey === "key" || fieldKey === "field") continue;

    metadata[fieldKey] = isArray ? tagsFrom(value) : value;
  }
  return metadata;
}

/** Retire le séparateur de fin du tableau en modifiant le tableau de lignes reçu. */
function removeClosingWrapper(bodyLines, wrapperMarker) {
  const lastContentLine = bodyLines.findLastIndex((line) => line.trim() !== "");
  if (wrapperMarker && bodyLines[lastContentLine]?.trim() === wrapperMarker) bodyLines.splice(lastContentLine);
  return bodyLines;
}

/** Extrait le tableau d'en-tête et renvoie ses métadonnées avec le reste du Markdown. */
export function extractLeadingTableFrontMatter(markdown, arrayFields = new Set()) {
  const knownArrayFields = new Set([...arrayFields].map(normalizeKey));
  const lines = markdown.replace(/^\uFEFF/, "").split(/\r?\n/);
  const hasLetters = /\p{L}/u;
  const wrapperPattern = /^(?:###|.*---.*)$/;
  const start = leadingTableStart(lines, hasLetters);
  if (start < 0) return null;

  const wrapperMarker = wrapperMarkerBefore(lines, start, hasLetters, wrapperPattern);
  const { end, rows } = leadingTableRows(lines, start);

  if (rows.length < 2 || !rows.some(isSeparatorRow)) return null;

  const values = tableMetadata(rows, knownArrayFields);

  if (Object.keys(values).length === 0) return null;
  if (typeof values.tags === "string") values.tags = tagsFrom(values.tags);

  const bodyLines = removeClosingWrapper(lines.slice(end), wrapperMarker);

  return {
    metadata: values,
    markdown: bodyLines.join("\n").replace(/^\s*\n/, ""),
  };
}

/** Trouve le bloc de code du composant demandé, avec ses lignes d'ouverture et de fermeture. */
function componentRange(lines, componentName) {
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() !== "```component") continue;
    const end = lines.findIndex((line, candidate) => candidate > index && line.trim() === "```");
    if (end < 0) continue;
    const containsComponent = lines.slice(index + 1, end).some((line) => (
      line.match(/^\s*name:\s*["']?([a-z0-9-]+)["']?\s*$/)?.[1] === componentName
    ));
    if (containsComponent) return [index, end];
    index = end;
  }
  return null;
}

/** Cherche le premier titre situé hors d'un bloc de code. */
function firstHeadingOutsideFence(lines) {
  let fenceCharacter = "";
  let fenceLength = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = line.match(/^\s*(`{3,}|~{3,})/);
    if (!fenceCharacter && fence) {
      fenceCharacter = fence[1][0];
      fenceLength = fence[1].length;
      continue;
    }
    if (fenceCharacter) {
      const closingFence = line.trim();
      if (
        closingFence.length >= fenceLength &&
        [...closingFence].every((character) => character === fenceCharacter)
      ) {
        fenceCharacter = "";
        fenceLength = 0;
      }
      continue;
    }
    if (/^#\s+\S/.test(line)) return index;
  }
  return -1;
}

/** Déplace le composant après le premier titre, sans changer le contenu de son bloc. */
export function moveComponentAfterFirstHeading(markdown, componentName) {
  const lines = markdown.split(/\r?\n/);
  const range = componentRange(lines, componentName);
  if (!range) return markdown;

  const [componentStart, componentEnd] = range;
  const component = lines.slice(componentStart, componentEnd + 1);
  const body = [...lines.slice(0, componentStart), ...lines.slice(componentEnd + 1)];
  const headingIndex = firstHeadingOutsideFence(body);

  if (headingIndex < 0) return markdown;
  const before = body.slice(0, headingIndex + 1).join("\n").trimEnd();
  const after = body.slice(headingIndex + 1).join("\n").trimStart();
  return `${before}\n\n${component.join("\n").trim()}\n\n${after}`.trimEnd();
}
