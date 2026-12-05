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
  let start = 0;
  while (start < lines.length && lines[start].trim() === "") start += 1;

  const firstRow = tableCells(lines[start] || "");
  if (!firstRow || firstRow.length !== 2) return null;

  const rows = [];
  let end = start;
  while (end < lines.length) {
    const cells = tableCells(lines[end]);
    if (!cells || cells.length !== 2) break;
    rows.push(cells);
    end += 1;
  }

  if (rows.length < 2 || !rows.some(isSeparatorRow)) return null;

  const values = {};
  for (const [key, value] of rows) {
    if (isSeparatorRow([key, value])) continue;
    const normalizedKey = normalizeKey(key);
    if (!normalizedKey || normalizedKey === "key" || normalizedKey === "field") continue;
    values[normalizedKey === "titre" ? "title" : normalizedKey] = value;
  }

  if (Object.keys(values).length === 0) return null;
  if (typeof values.tags === "string") values.tags = tagsFrom(values.tags);

  return {
    metadata: values,
    markdown: [...lines.slice(0, start), ...lines.slice(end)].join("\n").replace(/^\s*\n/, ""),
  };
}
