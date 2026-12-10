/** Resolve Google Docs images after metadata serialization.
 * Metadata receives URLs; body images use plain Markdown. Images used
 * only by metadata are not appended to the body as missing illustrations.
 */
export function rewriteEmbeddedImageLinks(markdown, images, { imageUrl }) {
  images = Array.isArray(images) ? images : [];
  const renderImage = (image, alt) => {
    const caption = String(alt || image.alt || "Illustration")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\\/g, "\\\\")
      .replace(/[\[\]]/g, "\\$&")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    return `![${caption}](${imageUrl(image)})`;
  };
  const usedPaths = new Set();
  const resolvedReferences = new Set();
  const sources = new Map();
  for (const match of markdown.matchAll(/^\s*\[image(\d+)\]:\s*<?(https?:\/\/[^\s>]+)>?\s*$/gim)) {
    if (images[Number(match[1]) - 1]) sources.set(match[2], images[Number(match[1]) - 1]);
  }
  const inlineSources = new Map();
  const rewrite = (source, metadata) => {
    const render = (original, alt, image) => {
      if (!image) return original;
      usedPaths.add(image.relativePath);
      return metadata ? imageUrl(image) : renderImage(image, alt);
    };
    let rewritten = source.replace(/!\[([^\]]*)\]\[([^\]]+)\]/g, (original, alt, reference) => {
      const match = reference.trim().match(/^image(\d+)$/i);
      const image = match ? images[Number(match[1]) - 1] : null;
      if (image) resolvedReferences.add(Number(match[1]));
      return render(original, alt, image);
    });
    rewritten = rewritten.replace(/!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+\\?["'][\s\S]*?\\?["'])?\s*\)/g, (original, alt, url) => {
      let host;
      try { host = new URL(url).hostname; } catch { return metadata ? url : original; }
      if (host !== "googleusercontent.com" && !host.endsWith(".googleusercontent.com")) return metadata ? url : original;
      const image = sources.get(url) || inlineSources.get(url)
        || images.find(({ relativePath }) => !usedPaths.has(relativePath));
      if (image) inlineSources.set(url, image);
      return render(original, alt, image);
    });
    return rewritten;
  };

  const frontMatter = markdown.match(/^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/)?.[0] || "";
  let rewritten = rewrite(frontMatter, true) + rewrite(markdown.slice(frontMatter.length), false);
  // Keep unresolved definitions so a failed resolution does not break authored images.
  rewritten = rewritten.replace(/^[ \t]*\[image(\d+)\]:[^\r\n]*$/gim, (line, number) => (
    resolvedReferences.has(Number(number)) ? "" : line
  ));
  const unused = images.filter(({ relativePath }) => !usedPaths.has(relativePath));
  if (!unused.length) return rewritten;
  return `${rewritten.trimEnd()}\n\n${unused.map((image) => renderImage(image, image.alt)).join("\n\n")}\n`;
}
