import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";

import authenticate from "./authenticate.js";
import extractZoneArchive from "./extract.js";
import { doRequest } from "./http.js";

type Config = {
  "icann.account.username": string;
  "icann.account.password": string;
  "authentication.base.url": string;
  "czds.base.url": string;
  tlds?: string[];
  "working.directory"?: string;
  "user.agent"?: string;
};

interface AppContext {
  username: string;
  password: string;
  authBaseUrl: string;
  czdsBaseUrl: string;
  userAgent: string;
  workingDirectory: string;
  tlds: string[];
}

interface AuthState {
  token: string;
}

function loadConfig(): Config {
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

function requireField<T extends string>(value: T | undefined, name: string) {
  if (!value) {
    console.error(`'${name}' parameter not found in the config.json file`);
    process.exit(1);
  }
  return value;
}

function resolveUserAgent(config: Config): string {
  const candidate =
    config["user.agent"]?.trim() || process.env.CZDS_USER_AGENT?.trim();
  if (candidate) return candidate;
  return "czds-client-typescript/1.0.0 (+https://github.com/blue2cat/czds-api-client-typescript)";
}

function parseFilenameFromContentDisposition(
  header?: string | string[]
): string | null {
  if (!header) return null;
  const value = Array.isArray(header) ? header[0] : header;
  const match = value.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return match?.[1] ?? null;
}

/**
 * Determine a zone file version string from HTTP headers.
 */
function determineZoneVersion(headers: Record<string, string | undefined>) {
  const lastModified = headers["last-modified"];
  if (lastModified) {
    const parsed = new Date(lastModified);
    if (!Number.isNaN(parsed.getTime())) {
      const iso = parsed.toISOString();
      return iso
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}Z$/, "Z")
        .replace(/Z$/, "Z");
    }
  }
  return null;
}

function appendVersionToFilename(filename: string, version: string) {
  if (!version) return filename;

  const normalizedVersion = version.replace(/[^A-Za-z0-9._-]/g, "");
  if (!normalizedVersion) return filename;

  if (filename.includes(normalizedVersion)) {
    return filename;
  }

  const gzMatch = filename.match(/(\.txt)?\.gz$/i);
  if (gzMatch) {
    const suffix = gzMatch[0];
    const base = filename.slice(0, -suffix.length);
    return `${base}-${normalizedVersion}${suffix}`;
  }

  const ext = path.extname(filename);
  if (!ext) {
    return `${filename}-${normalizedVersion}`;
  }

  const base = filename.slice(0, -ext.length);
  return `${base}-${normalizedVersion}${ext}`;
}

function extractTldFromLink(link: string): string | null {
  const lastSegment = link.split("/").pop();
  if (!lastSegment || !/\.zone$/i.test(lastSegment)) {
    return null;
  }
  return lastSegment.replace(/\.zone$/i, "").toLowerCase();
}

function filterLinksByTlds(
  links: string[],
  tlds: string[]
): { matched: string[]; missing: string[] } {
  if (!tlds.length) {
    return { matched: links, missing: [] };
  }

  const wanted = new Map<string, string>();
  for (const tld of tlds) {
    const normalized = tld.replace(/\.zone$/i, "").toLowerCase();
    wanted.set(normalized, tld);
  }

  const matched: string[] = [];
  const seen = new Set<string>();

  for (const link of links) {
    const normalizedLink = extractTldFromLink(link);
    if (normalizedLink && wanted.has(normalizedLink)) {
      matched.push(link);
      seen.add(normalizedLink);
    }
  }

  const missing = Array.from(wanted.entries())
    .filter(([normalized]) => !seen.has(normalized))
    .map(([, original]) => original);

  return { matched, missing };
}

async function fetchZoneLinks(context: AppContext, authState: AuthState) {
  const linksUrl = `${context.czdsBaseUrl.replace(/\/+$/, "")}/czds/downloads/links`;
  const response = await doRequest<string[]>({
    url: linksUrl,
    accessToken: authState.token,
    userAgent: context.userAgent,
  });

  if (response.status === 200) {
    if (!Array.isArray(response.data)) {
      throw new Error(
        "Unexpected payload from CZDS links endpoint (expected array)"
      );
    }
    return response.data;
  }

  if (response.status === 401) {
    console.log(
      "Access token expired when listing zone links. Re-authenticating..."
    );
    authState.token = await authenticate(
      context.username,
      context.password,
      context.authBaseUrl,
      context.userAgent
    );
    return fetchZoneLinks(context, authState);
  }

  if (response.status === 429) {
    throw new Error("Rate limit reached when listing zone links (HTTP 429)");
  }

  if (response.status === 403) {
    throw new Error("Unauthorized to list CZDS zone links (HTTP 403)");
  }

  if (response.status === 500) {
    throw new Error("CZDS zone links endpoint returned HTTP 500");
  }

  throw new Error(
    `Failed to get zone links from ${linksUrl} (HTTP ${response.status})`
  );
}

async function downloadOneZone(
  url: string,
  context: AppContext,
  authState: AuthState,
  outputDirectory: string
) {
  console.log(`${new Date().toISOString()}: Downloading zone file from ${url}`);
  const response = await doRequest<Readable>({
    url,
    accessToken: authState.token,
    userAgent: context.userAgent,
    responseType: "stream",
    accept: "text/dns",
    addContentTypeHeader: false,
  });

  if (response.status === 200) {
    const contentDisposition = response.headers["content-disposition"];
    let filename = parseFilenameFromContentDisposition(contentDisposition);

    if (!filename) {
      const lastSegment = url.split("/").pop() ?? "downloaded.zone";
      const baseName = lastSegment.replace(/\.zone$/i, "");
      filename = `${baseName}.txt.gz`;
    }

    const version = determineZoneVersion(
      response.headers as Record<string, string | undefined>
    );
    if (version) {
      filename = appendVersionToFilename(filename, version);
    }

    filename = path.basename(filename);

    const outPath = path.join(outputDirectory, filename);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    const stream = response.data as Readable;
    if (!stream || typeof stream.pipe !== "function") {
      throw new Error("Expected stream response when downloading zone file");
    }

    await pipeline(stream, fs.createWriteStream(outPath));
    console.log(
      `${new Date().toISOString()}: Completed downloading zone to file ${outPath}`
    );

    try {
      const extractedPath = await extractZoneArchive(outPath);
      if (extractedPath) {
        console.log(
          `${new Date().toISOString()}: Extracted zone archive to ${extractedPath}`
        );
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Failed to extract archive ${outPath}: ${message}`);
    }
    return;
  }

  if (response.status === 401) {
    console.log(
      "Access token expired while downloading zone. Re-authenticating..."
    );
    authState.token = await authenticate(
      context.username,
      context.password,
      context.authBaseUrl,
      context.userAgent
    );
    await downloadOneZone(url, context, authState, outputDirectory);
    return;
  }

  if (response.status === 403) {
    console.warn(`Forbidden from downloading zone ${url} (HTTP 403)`);
    return;
  }

  if (response.status === 404) {
    console.warn(`Zone ${url} not found (HTTP 404)`);
    return;
  }

  if (response.status === 409) {
    console.warn(
      `Terms and Conditions not accepted for zone ${url} (HTTP 409)`
    );
    return;
  }

  if (response.status === 429) {
    console.warn(`Rate limited when downloading zone ${url} (HTTP 429)`);
    return;
  }

  console.error(
    `Failed to download zone from ${url} (HTTP ${response.status})`
  );
}

async function downloadZoneFiles(
  links: string[],
  context: AppContext,
  authState: AuthState
) {
  if (!links.length) {
    console.log("No zone download links available.");
    return;
  }

  const outputDirectory = path.resolve(context.workingDirectory, "zonefiles");
  fs.mkdirSync(outputDirectory, { recursive: true });

  for (const link of links) {
    try {
      await downloadOneZone(link, context, authState, outputDirectory);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Unexpected error while downloading ${link}: ${message}`);
    }
  }
}

export async function run(): Promise<void> {
  const config = loadConfig();
  const username = requireField(
    config["icann.account.username"],
    "icann.account.username"
  );
  const password = requireField(
    config["icann.account.password"],
    "icann.account.password"
  );
  const authBaseUrl = requireField(
    config["authentication.base.url"],
    "authentication.base.url"
  );
  const czdsBaseUrl = requireField(config["czds.base.url"], "czds.base.url");
  const tlds = config.tlds ? [...config.tlds] : [];
  const workingDirectory = config["working.directory"]
    ? path.resolve(config["working.directory"]!)
    : process.cwd();
  const userAgent = resolveUserAgent(config);

  const context: AppContext = {
    username,
    password,
    authBaseUrl,
    czdsBaseUrl,
    userAgent,
    workingDirectory,
    tlds,
  };

  console.log(`Authenticating CZDS user ${username}`);
  const token = await authenticate(username, password, authBaseUrl, userAgent);
  const authState: AuthState = { token };

  const zoneLinks = await fetchZoneLinks(context, authState);
  const { matched, missing } = filterLinksByTlds(zoneLinks, tlds);

  if (missing.length) {
    console.warn(
      `Requested TLDs not authorized or missing: ${missing.join(", ")}`
    );
  }

  console.log(
    `${new Date().toISOString()}: ${matched.length} zone download link(s) will be processed.`
  );
  const start = Date.now();
  await downloadZoneFiles(matched, context, authState);
  const durationSeconds = ((Date.now() - start) / 1000).toFixed(2);
  console.log(
    `${new Date().toISOString()}: Completed processing zone downloads in ${durationSeconds}s.`
  );
}

export default run;
