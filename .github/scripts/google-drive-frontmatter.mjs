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

/**
 * Reads a leading two-column Markdown table as document front matter.
 *
 * Google Docs exports its tables before the document body. A table such as
 * `| title | My article |` and `| tags | web, shaders |` is consequently a
 * convenient editable front-matter format for Drive authors.
 */
export function extractLeadingTableFrontMatter(markdown) {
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
        const isArray = /\[\]$/.test(plainKey);
        const normalizedKey = normalizeKey(plainKey.replace(/\[\]$/, ""));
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
