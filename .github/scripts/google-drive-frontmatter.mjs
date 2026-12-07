function normalizeKey(value) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ _]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

function cellValue(value) {
  return value
    .trim()
    .replace(/\\\|/g, "|")
    .replace(/<br\s*\/?>/gi, "\n");
}

function tableCells(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return null;

  // Markdown permits the outer pipes to be omitted. Google Docs exports have
  // used both forms, so accept `tags | foo,bar` as well as `| tags | foo,bar |`.
  const row = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells = row.split("|").map(cellValue);
  return cells.length === 2 ? cells : null;
}

function isSeparatorRow(cells) {
  return cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function tagsFrom(value) {
  return value
    .split(/[\n,;]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function yamlScalarValue(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) return JSON.parse(trimmed);
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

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
 * Reads a leading two-column Markdown table as document front matter.
 *
 * Google Docs exports its tables before the document body. A table such as
 * `| title | My article |` and `| tags | web, shaders |` is consequently a
 * convenient editable front-matter format for Drive authors.
 */
export function extractLeadingTableFrontMatter(markdown, arrayFields = new Set()) {
  const knownArrayFields = new Set([...arrayFields].map(normalizeKey));
  const lines = markdown.replace(/^\uFEFF/, "").split(/\r?\n/);
  const hasLetters = /\p{L}/u;
  const wrapperPattern = /^(?:###|.*---.*)$/;
  let stoppedAtText = false;
  const start = lines.findIndex((line) => {
    const trimmed = line.trim();
    if (!trimmed || !hasLetters.test(trimmed)) return false;
    stoppedAtText = !tableCells(trimmed);
    return true;
  });
  if (start < 0 || stoppedAtText) return null;

  const wrapperMarker = lines
    .slice(0, start)
    .map((line) => line.trim())
    .find((line) => !hasLetters.test(line) && wrapperPattern.test(line));
  const tableTail = lines.slice(start);
  const nextNonRow = tableTail.findIndex((line) => !tableCells(line));
  const end = nextNonRow < 0 ? lines.length : start + nextNonRow;
  const rows = lines.slice(start, end).map(tableCells);

  if (rows.length < 2 || !rows.some(isSeparatorRow)) return null;

  const values = Object.fromEntries(
    rows
      .filter((row) => !isSeparatorRow(row))
      .map(([key, value]) => {
        const plainKey = key.trim().replace(/^\*\*(.*)\*\*$/, "$1");
        const keyWithoutArrayMarker = plainKey.replace(/\[\]$/, "");
        const normalizedKey = normalizeKey(keyWithoutArrayMarker);
        const isArray =
          /\[\]$/.test(plainKey) ||
          normalizedKey === "folders" ||
          knownArrayFields.has(normalizedKey);
        const normalizedValue = isArray ? tagsFrom(value) : value;
        return [normalizedKey === "titre" ? "title" : normalizedKey, normalizedValue];
      })
      .filter(([key]) => key && key !== "key" && key !== "field"),
  );

  if (Object.keys(values).length === 0) return null;
  if (typeof values.tags === "string") values.tags = tagsFrom(values.tags);

  const bodyLines = lines.slice(end);
  const lastContentLine = bodyLines.findLastIndex((line) => line.trim() !== "");
  if (wrapperMarker && bodyLines[lastContentLine]?.trim() === wrapperMarker) bodyLines.splice(lastContentLine);

  return {
    metadata: values,
    markdown: bodyLines.join("\n").replace(/^\s*\n/, ""),
  };
}

export function moveComponentAfterFirstHeading(markdown, componentName) {
  const lines = markdown.split(/\r?\n/);
  let componentStart = -1;
  let componentEnd = -1;

  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].trim() !== "```component") continue;
    const end = lines.findIndex((line, candidate) => candidate > index && line.trim() === "```");
    if (end < 0) continue;
    const containsComponent = lines.slice(index + 1, end).some((line) => (
      line.match(/^\s*name:\s*["']?([a-z0-9-]+)["']?\s*$/)?.[1] === componentName
    ));
    if (containsComponent) {
      componentStart = index;
      componentEnd = end;
      break;
    }
    index = end;
  }

  if (componentStart < 0) return markdown;

  const component = lines.slice(componentStart, componentEnd + 1);
  const body = [...lines.slice(0, componentStart), ...lines.slice(componentEnd + 1)];
  let fenceCharacter = "";
  let fenceLength = 0;
  let headingIndex = -1;

  for (let index = 0; index < body.length; index += 1) {
    const line = body[index];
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
    if (/^#\s+\S/.test(line)) {
      headingIndex = index;
      break;
    }
  }

  if (headingIndex < 0) return markdown;
  const before = body.slice(0, headingIndex + 1).join("\n").trimEnd();
  const after = body.slice(headingIndex + 1).join("\n").trimStart();
  return `${before}\n\n${component.join("\n").trim()}\n\n${after}`.trimEnd();
}

