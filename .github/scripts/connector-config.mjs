import { readFile } from "node:fs/promises";

const configFile = "config/main.yml";

function indentation(line) {
  return line.match(/^\s*/)[0].length;
}

export function yamlBlock(source, key) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^(\\s*)${key}:\\s*$`).test(line));
  if (start < 0) return "";

  const base = indentation(lines[start]);
  const block = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() && indentation(line) <= base) break;
    block.push(line.slice(Math.min(line.length, base + 2)));
  }
  return block.join("\n");
}

export function configValue(source, key, fallback = "") {
  return source.match(new RegExp(`^\\s*${key}:\\s*(.*?)\\s*(?:#.*)?$`, "mi"))?.[1]
    ?.replace(/^["']|["']$/g, "") || fallback;
}

export function configList(source, key) {
  const values = [];
  let inList = false;
  for (const line of source.split(/\r?\n/)) {
    if (line.trim() === `${key}:`) {
      inList = true;
    } else if (inList && line.trim() && indentation(line) === 0) {
      break;
    } else if (inList) {
      const item = line.match(/^\s*-\s*(.*?)\s*$/);
      if (item) values.push(item[1].replace(/^["']|["']$/g, ""));
    }
  }
  return values;
}

export async function connectorConfig(name) {
  const main = await readFile(configFile, "utf8");
  return yamlBlock(yamlBlock(main, "connectors"), name);
}
