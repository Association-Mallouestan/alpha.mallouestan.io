/** Prépare le texte et le front matter ; les dates sont lues par JavaScript. */

function yamlString(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, "\\n");
}

function yamlField(key, value) {
  if (Array.isArray(value)) {
    return [
      `${key}:`,
      ...value.filter(Boolean).map((item) => `  - "${yamlString(item)}"`),
    ];
  }
  // Les guillemets protègent les caractères spéciaux dans les valeurs YAML.
  return [`${key}: "${yamlString(value)}"`];
}

export function cleanGoogleMarkdown(markdown) {
  return markdown
    // Google Docs may export line breaks in component YAML as vertical tabs.
    .replace(/[\u000B\u000C\u0085\u2028\u2029]/g, "\n")
    .replace(/[\u0000-\u0008\u000E-\u001F\u007F]/g, "");
}

const reservedFrontMatterFields = new Set([
  "title",
  "date",
  "eyebrow",
  "cover-picture",
  "cover-image",
  "tags",
  "author",
  "description",
  "layout",
  "google-drive-id",
  "source-url",
]);

function additionalFrontMatterFields(metadata) {
  return Object.entries(metadata)
    .filter(([key, value]) => !reservedFrontMatterFields.has(key) && value !== undefined && value !== null && value !== "")
    .flatMap(([key, value]) => yamlField(key, value));
}

export function generatedFrontMatter(document, metadata, folderTags) {
  // Copier les métadonnées pour ne pas modifier celles fournies par l'appelant.
  metadata = { ...metadata };
  metadata.date = metadata.date || document.modifiedTime;
  for (const field of ["date", "startDate", "endDate"]) {
    const value = metadata[field];
    if (value !== undefined && value !== null && value !== "") {
      metadata[field] = new Date(value).toISOString();
    }
  }
  const coverPicture = metadata["cover-picture"] || metadata["cover-image"];
  const tags = [...new Set([...(Array.isArray(metadata.tags) ? metadata.tags : []), ...folderTags])];
  
  const sourceUrl = document.webViewLink || `https://docs.google.com/document/d/${document.id}/edit`;
  const frontMatterLines = [
    "---",
    `title: "${yamlString(metadata.title || document.name)}"`,
    `date: "${yamlString(new Date(metadata.date).toISOString())}"`,
    ...(metadata.eyebrow ? [`eyebrow: "${yamlString(metadata.eyebrow)}"`] : []),
    ...(coverPicture ? [`cover-picture: "${yamlString(coverPicture)}"`] : []),
    ...(tags.length
      ? ["tags:", ...tags.map((tag) => `  - "${yamlString(tag)}"`)]
      : ["tags: []"]),
    ...(metadata.author ? [`author: "${yamlString(metadata.author)}"`] : []),
    ...(metadata.description ? [`description: "${yamlString(metadata.description)}"`] : []),
    ...(metadata.layout ? [`layout: "${yamlString(metadata.layout)}"`] : []),
    ...additionalFrontMatterFields(metadata),
    `google-drive-id: "${yamlString(document.id)}"`,
    `source-url: "${yamlString(sourceUrl)}"`,
    "---",
    "",
  ].join("\n");

  console.log(`Generated front matter for ${document.name}:\n${frontMatterLines}`);
  return frontMatterLines;
}
