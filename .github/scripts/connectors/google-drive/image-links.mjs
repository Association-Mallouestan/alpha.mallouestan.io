/** Résout les images après création du front matter.
 * L'en-tête reçoit une URL ; le corps reçoit une insertion Markdown.
 * Une couverture seule n'est pas ajoutée une deuxième fois dans le corps.
 */
export function rewriteEmbeddedImageLinks(markdown, images, { imageUrl, basePath = "" }) {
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
  const usedImagePaths = new Set();
  const resolvedReferences = new Set();
  const sources = new Map();
  for (const match of markdown.matchAll(/^\s*\[image(\d+)\]:\s*<?(https?:\/\/[^\s>]+)>?\s*$/gim)) {
    if (images[Number(match[1]) - 1]) sources.set(match[2], images[Number(match[1]) - 1]);
  }
  const inlineSources = new Map();
  const replaceImages = (source, inFrontMatter) => {
    const render = (original, alt, image) => {
      if (!image) return original;
      usedImagePaths.add(image.relativePath);
      // Le thème ajoute lui-même le préfixe du site aux URL de l'en-tête.
      return inFrontMatter ? `/assets/${image.relativePath}` : renderImage(image, alt);
    };
    let rewritten = source.replace(/!\[([^\]]*)\]\[([^\]]+)\]/g, (original, alt, reference) => {
      const match = reference.trim().match(/^image(\d+)$/i);
      const image = match ? images[Number(match[1]) - 1] : null;
      if (image) resolvedReferences.add(Number(match[1]));
      return render(original, alt, image);
    });
    rewritten = rewritten.replace(/!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+\\?["'][\s\S]*?\\?["'])?\s*\)/g, (original, alt, url) => {
      let host;
      try {
        host = new URL(url).hostname;
      } catch {
        return inFrontMatter ? url : original;
      }
      if (host !== "googleusercontent.com" && !host.endsWith(".googleusercontent.com")) return inFrontMatter ? url : original;
      let image = sources.get(url) || inlineSources.get(url);
      if (!image) {
        image = images.find(({ relativePath }) => !usedImagePaths.has(relativePath));
      }
      if (image) inlineSources.set(url, image);
      return render(original, alt, image);
    });
    return rewritten;
  };

  const frontMatter = markdown.match(/^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/)?.[0] || "";
  const header = replaceImages(frontMatter, true).replace(/^(cover-picture|cover-image):[ \t]*(.*)$/gm, (_, key, scalar) => {
    let value = scalar.trim();
    if (value.startsWith('"') && value.endsWith('"')) value = JSON.parse(value);
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1).replace(/''/g, "'");
    // La couverture accepte aussi un lien Markdown ordinaire vers une image.
    const link = value.match(/^!?\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^"']*["'])?\s*\)$/);
    if (link) value = link[1];
    const prefix = basePath.replace(/\/+$/, "");
    // Retirer les préfixes locaux déjà présents, sans modifier les URL externes.
    while (prefix && value.startsWith(`${prefix}/`)) value = value.slice(prefix.length);
    return `cover-picture: ${JSON.stringify(value)}`;
  });
  let rewritten = header + replaceImages(markdown.slice(frontMatter.length), false);
  // Garder les références non résolues pour ne pas casser les images d'origine.
  rewritten = rewritten.replace(/^[ \t]*\[image(\d+)\]:[^\r\n]*$/gim, (line, number) => (
    resolvedReferences.has(Number(number)) ? "" : line
  ));
  const unused = images.filter(({ relativePath }) => !usedImagePaths.has(relativePath));
  if (!unused.length) return rewritten;
  return `${rewritten.trimEnd()}\n\n${unused.map((image) => renderImage(image, image.alt)).join("\n\n")}\n`;
}
