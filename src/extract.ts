import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

/**
 * Extracts a gzip-compressed zone archive, returning the path of the unpacked file.
 * Deletes the original archive once extraction succeeds.
 */
export default async function extractZoneArchive(archivePath: string) {
  if (!archivePath.toLowerCase().endsWith(".gz")) return null;

  const outputPath = archivePath.replace(/\.gz$/i, "");
  await pipeline(
    fs.createReadStream(archivePath),
    createGunzip(),
    fs.createWriteStream(outputPath)
  );

  try {
    await fs.promises.unlink(archivePath);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`Failed to delete archive ${archivePath}: ${message}`);
  }

  return outputPath;
}
