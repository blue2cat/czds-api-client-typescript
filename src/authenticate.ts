import axios from "axios";

import { AppContext } from "./custom-types.js";
import { resolve } from "path";

/**
 * Authenticate against the CZDS API and return an access token.
 */
export async function authenticate(context: AppContext) {
  const url = buildAuthenticateUrl(context.authBaseUrl);
  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    "User-Agent": context.userAgent,
  };
  const body = { username: context.username, password: context.password };

  // Avoid throwing on non-2xx so we can surface API-specific errors
  const res = await axios.post(url, body, { headers });
  const status = res.status;

  if (status === 200) {
    const accessToken = res.data?.accessToken;
    if (!accessToken) {
      throw new Error("Authentication succeeded but no accessToken returned");
    }

    console.log(`${new Date().toISOString()}: Received access token`);
    return accessToken;
  }

  const errorMsgs: Record<number, string> = {
    400: "Malformed authentication request (HTTP 400)",
    401: "Invalid username or password (HTTP 401)",
    404: `Authentication URL not found: ${url}`,
    415: "Unsupported media type (HTTP 415) — ensure Content-Type is application/json",
    429: "Too many authentication attempts — wait before retrying (HTTP 429)",
    500: "Authentication service returned an internal error (HTTP 500)",
  };

  const fallbackMessage = `Failed to authenticate user ${context.username} (HTTP ${status})`;
  const message = errorMsgs[status] ?? fallbackMessage;
  throw new Error(message);
}

function buildAuthenticateUrl(baseUrl: string) {
  const trimmed = baseUrl.replace(/\/+$/, "");
  if (/(?:\/|^)api\/authenticate$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/api/authenticate`;
}
