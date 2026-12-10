/**
 * Domain: Google Drive.
 * Converts leading Docs tables and Markdown metadata into site front matter.
 *
 * Pure text helpers with no filesystem, network or environment access.
 * Most helpers return new strings or arrays. removeClosingWrapper deliberately
 * mutates its bodyLines argument; caller-provided field iterables are not mutated.
 * Parsing supports the project’s Markdown/YAML conventions rather than complete
 * specifications. Table rows must split into exactly two pipe-delimited cells:
 * escaped pipe characters still participate in splitting before cell decoding.
 * Metadata keys are normalized; titre becomes title, folders and []-suffixed
 * keys become lists, and tags are split on commas, semicolons or line breaks.
 * Duplicate normalized keys keep their final value. Arbitrary table field names
 * are retained except blank keys and the placeholder keys key and field.
 *
 * @typedef {Object} LeadingTableResult
 * @property {Object<string, (string|string[])>} metadata Parsed normalized fields.
 * @property {string} markdown Body after removal of the metadata table and wrapper.
 *
 * @typedef {Object} ArrayCoercionResult
 * @property {string} markdown Source with selected front-matter scalars converted.
 * @property {string[]} convertedFields Normalized names changed during this call.
 */
/**
 * Normalizes a metadata key to a lowercase ASCII identifier.
 *
 * @param {string} value Source value.
 * @returns {string} Trimmed lowercase key with accents removed, spaces and underscores replaced by hyphens, and other punctuation stripped.
 *
 * @example
 * normalizeKey("  Image de couverture  ");
 * // => "image-de-couverture"
 */
function normalizeKey(value) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ _]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

/**
 * Unescapes a Markdown table cell and converts HTML line breaks.
 *
 * @param {string} value Source value.
 * @returns {string} Trimmed cell text with escaped pipes decoded and HTML br elements replaced by LF.
 */
function cellValue(value) {
  return value
    .trim()
    .replace(/\\\|/g, "|")
    .replace(/<br\s*\/?>/gi, "\n");
}

/**
 * Reads a two-column Markdown row, or returns null for other lines.
 *
 * @param {string} line Source line.
 * @returns {?string[]} Exactly two decoded cells, or null when the row has no pipe or a different number of cells.
 */
function tableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return null;

  // Markdown permits the outer pipes to be omitted. Google Docs exports have
  // used both forms, so accept `tags | foo,bar` as well as `| tags | foo,bar |`.
  const row = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells = row.split("|").map(cellValue);
  return cells.length === 2 ? cells : null;
}

/**
 * Checks whether every cell is a Markdown table separator.
 *
 * @param {string[]} cells Parsed table cells.
 * @returns {boolean} True when every cell matches an optional-colon, three-or-more-hyphen separator.
 */
function isSeparatorRow(cells) {
  return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/**
 * Splits a metadata list on commas, semicolons and line breaks.
 *
 * @param {string} value Source value.
 * @returns {string[]} Trimmed, nonempty values in original order; duplicates are preserved.
 */
function tagsFrom(value) {
  return value
    .split(/[\n,;]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/**
 * Removes YAML string quotes and decodes escaped quoted values.
 *
 * @param {string} value Source value.
 * @returns {string} Decoded double-quoted JSON string, unescaped single-quoted string, or trimmed source text.
 * @throws {Error} Double-quoted scalar is not a valid JSON string.
 */
function yamlScalarValue(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) return JSON.parse(trimmed);
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

/** Normalize ISO or French numeric dates, preserving the authored time and offset.
 * Unrecognized or invalid values are returned unchanged; no host timezone is inferred.
 */
export function normalizeDate(value) {
  if (typeof value !== "string") return value;
  const match = value.trim().match(
    /^(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\/(\d{1,2})\/(\d{4}))(?:[T\s]+(?:à\s*)?(\d{1,2})(?::|h)(\d{2})(?::(\d{2})(\.\d+)?)?(?:\s*(Z|[+-]\d{2}:?\d{2}))?)?$/i,
  );
  if (!match) return value;
  const [, isoYear, isoMonth, isoDay, frDay, frMonth, frYear, hour, minute, second, fraction, offset] = match;
  const year = Number(isoYear || frYear);
  const month = Number(isoMonth || frMonth);
  const day = Number(isoDay || frDay);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1]
    || Number(hour || 0) > 23 || Number(minute || 0) > 59 || Number(second || 0) > 59) return value;
  if (offset && offset.toUpperCase() !== "Z") {
    const digits = offset.replace(/[^0-9]/g, "");
    if (Number(digits.slice(0, 2)) > 23 || Number(digits.slice(2)) > 59) return value;
  }
  const pad = (part) => String(part || 0).padStart(2, "0");
  const timezone = (offset || "").replace(/^([+-]\d{2})(\d{2})$/, "$1:$2").toUpperCase();
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}${fraction || ""}${timezone}`;
}

/** Use the event field names consumed by the site mappings and templates. */
export function normalizeMetadataDates(metadata) {
  const result = { ...metadata };
  if (result.date) result.date = normalizeDate(result.date);
  for (const key of ["startDate", "endDate"]) {
    const lower = key.toLowerCase();
    const hyphenated = key.replace("Date", "-date");
    const value = result[key] || result[lower] || result[hyphenated];
    delete result[lower];
    delete result[hyphenated];
    const timeKey = key.replace("Date", "Time");
    const time = result[timeKey] || result[timeKey.toLowerCase()] || result[timeKey.replace("Time", "-time")];
    delete result[timeKey.toLowerCase()];
    delete result[timeKey.replace("Time", "-time")];
    if (time) result[timeKey] = time;
    if (value) {
      const normalized = normalizeDate(value);
      const parts = typeof normalized === "string" && normalized.match(/^(\d{4}-\d{2}-\d{2})T(.+)$/);
      result[key] = parts ? parts[1] : normalized;
      // Separate authored hours for the existing theme; preserve explicit time fields.
      const hasTime = typeof value === "string" && /[T\s](?:à\s*)?\d{1,2}[:h]\d{2}/i.test(value);
      if (parts && hasTime && !time) result[timeKey] = parts[2];
    }
  }
  return result;
}

/** Normalize date scalars in authored YAML without touching the Markdown body. */
export function normalizeFrontMatterDates(markdown) {
  return markdown.replace(/^(---\r?\n)([\s\S]*?)(\r?\n---(?=\r?\n|$))/, (_, start, fields, end) => {
    const normalized = fields.replace(/^(date|startdate|enddate|startDate|endDate|start-date|end-date):[ \t]*(.*)$/gm, (line, key, scalar) => {
      const value = yamlScalarValue(scalar);
      const canonicalKey = key.replace(/-/g, "").toLowerCase().replace(/^(start|end)date$/, "$1Date");
      const metadata = normalizeMetadataDates({ [canonicalKey]: value });
      const date = metadata[canonicalKey];
      const timeKey = canonicalKey.replace("Date", "Time");
      const hasTimeField = new RegExp(`^${timeKey}:`, "m").test(fields);
      const timeLine = metadata[timeKey] && timeKey !== canonicalKey && !hasTimeField
        ? `\n${timeKey}: ${JSON.stringify(metadata[timeKey])}` : "";
      if (date === value) return line.replace(key, canonicalKey);
      return `${canonicalKey}: ${JSON.stringify(date)}${timeLine}`;
    });
    return start + normalized + end;
  });
}

/**
 * Converts configured scalar front-matter fields into YAML lists.
 *
 * Only processes a document beginning with a YAML front-matter delimiter. Does not mutate
 * fields. Already inline-array or block-list fields are preserved; quoted scalar decoding
 * follows yamlScalarValue.
 *
 * @param {string} markdown Source Markdown.
 * @param {Iterable<string>} fields Fields that must be serialized as lists.
 * @returns {ArrayCoercionResult} Updated Markdown and normalized names of converted fields; unchanged Markdown and no fields when front matter is absent.
 * @throws {Error} A quoted scalar requiring conversion cannot be decoded.
 *
 * @example
 * coerceFrontMatterArrays(
 *   "---\ntags: web, notes\n---\nBody", new Set(["tags"]),
 * );
 * // => { markdown: '---\ntags:\n  - "web"\n  - "notes"\n---\nBody',
 * //      convertedFields: ["tags"] }
 */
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

/**
 * Finds the leading metadata table, or returns -1 if absent.
 *
 * @param {string[]} lines Source lines.
 * @param {RegExp} hasLetters Pattern identifying textual content.
 * @returns {number} First meaningful line index when that line is a two-column table row; otherwise -1.
 */
function leadingTableStart(lines, hasLetters) {
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (!trimmed || !hasLetters.test(trimmed)) continue;
    return tableCells(trimmed) ? index : -1;
  }
  return -1;
}

/**
 * Finds an optional wrapper marker preceding a metadata table.
 *
 * @param {string[]} lines Source lines.
 * @param {number} start Index of the first table row.
 * @param {RegExp} hasLetters Pattern identifying textual content.
 * @param {RegExp} wrapperPattern Pattern identifying wrapper markers.
 * @returns {(string|undefined)} First matching nontextual wrapper before the table, or undefined when no wrapper is found.
 */
function wrapperMarkerBefore(lines, start, hasLetters, wrapperPattern) {
  return lines
    .slice(0, start)
    .map((line) => line.trim())
    .find((line) => !hasLetters.test(line) && wrapperPattern.test(line));
}

/**
 * Collects consecutive table rows and their exclusive end index.
 *
 * @param {string[]} lines Source lines.
 * @param {number} start Index of the first table row.
 * @returns {{end: number, rows: string[][]}} Exclusive end index and decoded rows beginning at start and stopping at the first nonrow.
 */
function leadingTableRows(lines, start) {
  const tableTail = lines.slice(start);
  const nextNonRow = tableTail.findIndex((line) => !tableCells(line));
  const end = nextNonRow < 0 ? lines.length : start + nextNonRow;
  return { end, rows: lines.slice(start, end).map(tableCells) };
}

/**
 * Converts metadata rows into normalized fields and lists.
 *
 * @param {string[][]} rows Two-column metadata rows.
 * @param {Set<string>} knownArrayFields Metadata fields interpreted as lists.
 * @returns {Object<string, (string|string[])>} Normalized field names mapped to strings or lists; repeated keys keep the last value.
 */
function tableMetadata(rows, knownArrayFields) {
  return Object.fromEntries(
    rows
      .filter((row) => !isSeparatorRow(row))
      .map(([key, value]) => {
        const plainKey = key.trim().replace(/^\*\*(.*)\*\*$/, "$1");
        const normalizedKey = normalizeKey(plainKey.replace(/\[\]$/, ""));
        const isArray = /\[\]$/.test(plainKey)
          || normalizedKey === "folders"
          || knownArrayFields.has(normalizedKey);
        return [normalizedKey === "titre" ? "title" : normalizedKey, isArray ? tagsFrom(value) : value];
      })
      .filter(([key]) => key && key !== "key" && key !== "field"),
  );
}

/**
 * Removes a matching closing wrapper by mutating the body lines.
 *
 * @param {string[]} bodyLines Mutable document body lines.
 * @param {(string|undefined)} wrapperMarker Opening wrapper to match at the end of the body.
 * @returns {string[]} The same bodyLines array after any matching closing wrapper and following blank lines are removed.
 */
function removeClosingWrapper(bodyLines, wrapperMarker) {
  const lastContentLine = bodyLines.findLastIndex((line) => line.trim() !== "");
  if (wrapperMarker && bodyLines[lastContentLine]?.trim() === wrapperMarker) bodyLines.splice(lastContentLine);
  return bodyLines;
}

/**
 * Reads a leading two-column Markdown table as document front matter.
 *
 * Google Docs exports its tables before the document body. A table such as
 * `| title | My article |` and `| tags | web, shaders |` is consequently a
 * convenient editable front-matter format for Drive authors.
 *
 * Requires at least two rows and a Markdown separator. Recognizes title aliases and list-valued
 * fields. Does not mutate the provided arrayFields iterable; callers manage learned field names
 * separately.
 *
 * @param {string} markdown Source Markdown.
 * @param {Iterable<string>} [arrayFields=new Set()] Known metadata fields containing lists.
 * @returns {?LeadingTableResult} Extracted metadata and body without the table and optional wrapper, or null for a missing or invalid table.
 *
 * @example
 * const result = extractLeadingTableFrontMatter(
 *   "| titre | Journal |\n| --- | --- |\n| tags | web, notes |\n\n# Bonjour",
 * );
 * // result.metadata => { title: "Journal", tags: ["web", "notes"] }
 * // result.markdown => "# Bonjour"
 */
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
    metadata: normalizeMetadataDates(values),
    markdown: bodyLines.join("\n").replace(/^\s*\n/, ""),
  };
}

/**
 * Finds the inclusive line range of a named fenced component.
 *
 * Recognizes fenced blocks opened by the exact trimmed line ```component and closed by ```.
 * Reads a name field inside the block; does not parse component YAML.
 *
 * @param {string[]} lines Source lines.
 * @param {string} componentName Component name to locate.
 * @returns {?number[]} Inclusive opening and closing fence indices for the first matching component, or null.
 */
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

/**
 * Finds the first level-one heading outside code fences, or returns -1.
 *
 * @param {string[]} lines Source lines.
 * @returns {number} Zero-based index of the first ATX level-one heading outside backtick or tilde fences, or -1.
 */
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

/**
 * Moves a named component after the first level-one heading when both exist.
 *
 * @param {string} markdown Source Markdown.
 * @param {string} componentName Component name to locate.
 * @returns {string} Reordered Markdown; original input when the component or heading is absent.
 *
 * @example
 * moveComponentAfterFirstHeading(
 *   "```component\nname: gallery\n```\n# Title\nText", "gallery",
 * );
 * // => "# Title\n\n```component\nname: gallery\n```\n\nText"
 */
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

