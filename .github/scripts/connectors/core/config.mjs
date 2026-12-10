/** Lit les blocs YAML simples de config/main.yml, sans dépendance externe. */
import { readFile } from "node:fs/promises";

const configFile = "config/main.yml";

/** Compte les espaces en début de ligne pour retrouver les blocs YAML. */
function indentation(line) {
  return line.match(/^\s*/)[0].length;
}

/** Extrait un bloc YAML par son indentation. Ce lecteur couvre la configuration du projet, pas tout YAML. */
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

/** Lit une valeur simple de configuration ; renvoie une chaîne ou la valeur de secours. */
export function configValue(source, key, fallback = "") {
  const pattern = new RegExp(`^\\s*${key}:\\s*(.*?)\\s*(?:#.*)?$`, "mi");
  const match = source.match(pattern);
  if (!match) return fallback;

  const value = match[1].replace(/^["']|["']$/g, "");
  return value || fallback;
}

/** Lit une liste YAML écrite sur plusieurs lignes, dans l'ordre du fichier. */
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

/** Lit config/main.yml et renvoie le bloc du connecteur demandé. */
export async function connectorConfig(name) {
  const main = await readFile(configFile, "utf8");
  return yamlBlock(yamlBlock(main, "connectors"), name);
}
