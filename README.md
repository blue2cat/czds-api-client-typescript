# CZDS API Client (TypeScript)

Command line helper for pulling the zone files you are authorized to access from the ICANN Centralized Zone Data Service (CZDS) REST API v1.0.9. It is published as an npm package so it can be used as a CLI (`czds-client`) or imported as a library.

## Prerequisites

- Node.js 18 or newer (fetch, streams, and native gzip support are required).
- Valid CZDS credentials with at least one approved TLD.

## Configuration

Place a `config.json` beside `package.json`, or expose the same payload through the `CZDS_CONFIG` environment variable. All fields mirror the API specification:

```json
{
  "icann.account.username": "user@example.com",
  "icann.account.password": "your-password",
  "authentication.base.url": "https://account-api.icann.org",
  "czds.base.url": "https://czds-api.icann.org",
  "tlds": ["example", "example2"],
  "working.directory": "./data",
  "user.agent": "czds-client-typescript/1.0.0 (+https://example.com/contact)"
}
```

- `tlds` (optional) limits downloads to the listed suffixes; leave it empty to fetch everything you are authorized to access.
- `working.directory` (optional) defaults to the current working directory; a `zonefiles/` folder is created inside it.
- `user.agent` (optional) overrides the default `czds-client-typescript/1.0.0`; you can also supply `CZDS_USER_AGENT`.

You can keep secrets out of source control by exporting `CZDS_CONFIG` before running the client:

```powershell
$env:CZDS_CONFIG = Get-Content ./config.json -Raw
npm run start
```

## Usage

```powershell
npm install czds-client
npx czds-client
```

You can also install it globally if preferred:

```powershell
npm install -g czds-client
czds-client
```

The workflow is:

1. Authenticate with `POST <authentication.base.url>/api/authenticate`, providing the required `User-Agent`, `Content-Type`, and `Accept` headers.
2. List authorized download links via `GET <czds.base.url>/czds/downloads/links`.
3. Re-authenticate automatically if a 401 (expired token) is returned; surface other documented status codes (403, 409, 429, 500) with clear console guidance.
4. Stream each zone file to `zonefiles/<tld>.txt.gz`, then decompress it in place to `zonefiles/<tld>.txt`.

The downloader guards against directory traversal in filenames returned by the API and logs any TLDs requested but not authorized.

### Library usage

```ts
import { run } from "czds-client";

await run();
```

The behavior is the same as the CLI: configuration is resolved from `config.json`, `CZDS_CONFIG`, and `CZDS_USER_AGENT`.

## Troubleshooting

- `HTTP 401` during authentication: double-check the username/password and that your IP is not rate-limited (the API allows eight attempts in five minutes).
- `HTTP 403` or missing TLDs: verify that the requesting account has approved access for the requested zone and has accepted the latest Terms & Conditions in the CZDS portal.
- `Unsupported media type (415)`: ensure the request body is JSON (`Content-Type: application/json`).

Run `npm run build` to type-check without executing downloads. When you are ready to publish a new version run `npm version <patch|minor|major>` followed by `npm publish`.
