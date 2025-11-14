import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

/**
 * Extracts a gzip-compressed zone archive, returning the path of the unpacked file.
 */
export default async function extractZoneArchive(archivePath: string) {
    if (!archivePath.toLowerCase().endsWith(".gz")) return null;
    const outputPath = archivePath.replace(/\.gz$/i, "");
    await pipeline(
        fs.createReadStream(archivePath),
        createGunzip(),
        fs.createWriteStream(outputPath)
    );
    return outputPath;
}
