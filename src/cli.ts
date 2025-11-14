#!/usr/bin/env node
import run from "./index.js";

run().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`CZDS downloader failed: ${message}`);
  process.exitCode = 1;
});
