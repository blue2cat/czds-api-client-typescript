import path from "node:path";
import fs from "node:fs";

import { Config } from "./custom-types.js";

export function loadConfig(): Config {
  try {
    if (process.env.CZDS_CONFIG) {
      return JSON.parse(process.env.CZDS_CONFIG);
    }
    const cfgPath = path.resolve(process.cwd(), "config.json");
    const raw = fs.readFileSync(cfgPath, "utf8");
    return JSON.parse(raw);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Error loading config.json file: ${message}`);
    process.exit(1);
  }
}

export function requireField<T extends string>(
  value: T | undefined,
  name: string
) {
  if (!value) {
    console.error(`'${name}' parameter not found in the config.json file`);
    process.exit(1);
  }
  return value;
}
