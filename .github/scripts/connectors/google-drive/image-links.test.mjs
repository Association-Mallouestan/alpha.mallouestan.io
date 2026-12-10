import assert from "node:assert/strict";
import test from "node:test";
import { rewriteEmbeddedImageLinks } from "./image-links.mjs";

const basePath = "/alpha.mallouestan.io";
const image = { relativePath: "images/04ee09b2758f9f941a17f80a49eee31e87a66b5ffa210a61fb5bf45b25390706.jpg" };
const asset = `/assets/${image.relativePath}`;
const options = { basePath, imageUrl: (image) => `${basePath}/assets/${image.relativePath}` };

test("embedded cover is root-relative while body images remain prefixed Markdown", () => {
  const result = rewriteEmbeddedImageLinks('---\ncover-picture: "![][image1]"\n---\n![Photo][image1]\n[image1]: data:image/jpeg;base64,abc', [image], options);
  assert.match(result, new RegExp(`cover-picture: "${asset}"`));
  assert.ok(result.includes(`![Photo](${basePath}${asset})`));
  assert.ok(!result.includes(`${basePath}${basePath}`));
  assert.ok(!result.includes("<img"));
});

test("a cover-only file is not duplicated in the body", () => {
  const result = rewriteEmbeddedImageLinks('---\ncover-picture: "![][image1]"\n---\nBody', [image], options);
  assert.equal(result, `---\ncover-picture: "${asset}"\n---\nBody`);
});

test("inline Google cover image resolves to a root-relative cached file", () => {
  const result = rewriteEmbeddedImageLinks('---\ncover-picture: "![Photo](https://lh3.googleusercontent.com/photo)"\n---\nBody', [image], options);
  assert.equal(result, `---\ncover-picture: "${asset}"\n---\nBody`);
});

test("previously prefixed cover paths are repaired", () => {
  for (const prefix of [basePath, `${basePath}${basePath}`]) {
    const result = rewriteEmbeddedImageLinks(`---\ncover-picture: "${prefix}${asset}"\n---\nBody`, [], options);
    assert.equal(result, `---\ncover-picture: "${asset}"\n---\nBody`);
  }
});

test("linked or inserted external cover images become plain URLs", () => {
  for (const value of ['[Photo](https://example.com/photo.jpg)', '![Photo](https://example.com/photo.jpg)', 'https://example.com/photo.jpg']) {
    const result = rewriteEmbeddedImageLinks(`---\ncover-picture: ${JSON.stringify(value)}\n---\nBody`, [], options);
    assert.equal(result, '---\ncover-picture: "https://example.com/photo.jpg"\n---\nBody');
  }
});

test("cover-image alias and local linked file are supported", () => {
  const result = rewriteEmbeddedImageLinks(`---\ncover-image: "[Photo](${basePath}${asset})"\n---\nBody`, [], options);
  assert.equal(result, `---\ncover-picture: "${asset}"\n---\nBody`);
});
