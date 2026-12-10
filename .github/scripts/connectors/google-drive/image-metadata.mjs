/** Lit les propriétés des fichiers image sans les télécharger ni les modifier. */
import { createHash } from "node:crypto";
import path from "node:path";

export function embeddedImageExtension(contentType) {
  const mimeType = contentType?.split(";", 1)[0].toLowerCase();
  return {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
  }[mimeType] || "png";
}

export function embeddedImagePath(content, extension) {
  const digest = createHash("sha256").update(content).digest("hex");
  
  return {
    digest,
    relativePath: path.posix.join("images", `${digest}.${extension}`),
  };
}

export function markdownAltText(value) {
  return String(value || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/[\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function imageDimensions(content, extension) {
  if (extension === "png" && content.subarray(1, 4).toString() === "PNG" && content.length >= 24) {
    return { width: content.readUInt32BE(16), height: content.readUInt32BE(20) };
  }
  if (extension === "gif" && content.subarray(0, 3).toString() === "GIF" && content.length >= 10) {
    return { width: content.readUInt16LE(6), height: content.readUInt16LE(8) };
  }
  if (extension === "jpg") {
    for (let offset = 2; offset + 9 < content.length;) {
      if (content[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = content[offset + 1];
      const length = content.readUInt16BE(offset + 2);
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        const height = content.readUInt16BE(offset + 5);
        const width = content.readUInt16BE(offset + 7);
        const orientation = jpegExifOrientation(content);
        // Browsers honour EXIF orientation for the original JPEG. Mirror that
        // geometry in markup so a portrait photo never reserves a landscape box.
        return orientation >= 5 && orientation <= 8
          ? { width: height, height: width, orientation }
          : { width, height, orientation };
      }
      offset += length + 2;
    }
  }
  return {};
}

function jpegExifOrientation(content) {
  if (content.length < 12 || content.readUInt16BE(0) !== 0xffd8) return 1;
  for (let offset = 2; offset + 10 < content.length;) {
    if (content[offset] !== 0xff) { offset += 1; continue; }
    const marker = content[offset + 1];
    const length = content.readUInt16BE(offset + 2);
    if (length < 2 || offset + length + 2 > content.length) break;
    if (marker === 0xe1 && content.subarray(offset + 4, offset + 10).toString() === "Exif\0\0") {
      const tiff = offset + 10;
      const littleEndian = content.subarray(tiff, tiff + 2).toString() === "II";
      /**
       * Reads an unsigned 16-bit TIFF value with the declared byte order.
       * @param {number} position Byte offset in the JPEG buffer.
       * @returns {number} Decoded integer.
       */
      const read16 = (position) => littleEndian ? content.readUInt16LE(position) : content.readUInt16BE(position);
      /**
       * Reads an unsigned 32-bit TIFF value with the declared byte order.
       * @param {number} position Byte offset in the JPEG buffer.
       * @returns {number} Decoded integer.
       */
      const read32 = (position) => littleEndian ? content.readUInt32LE(position) : content.readUInt32BE(position);
      const ifd = tiff + read32(tiff + 4);
      if (ifd + 2 > content.length) return 1;
      const entries = read16(ifd);
      for (let index = 0; index < entries; index += 1) {
        const entry = ifd + 2 + index * 12;
        if (entry + 12 > content.length) return 1;
        if (read16(entry) === 0x0112 && read16(entry + 2) === 3 && read32(entry + 4) === 1) {
          const orientation = read16(entry + 8);
          return orientation >= 1 && orientation <= 8 ? orientation : 1;
        }
      }
    }
    offset += length + 2;
  }
  return 1;
}

export function responsiveImagePath(relativePath, width) {
  return relativePath.replace(/\.(?:jpe?g|png)$/i, `-${width}w.webp`);
}

export function imageCachePaths(image) {
  return [image.relativePath, ...(image.variants || []).map(({ relativePath }) => relativePath)];
}
