import axios from "axios";

function buildAuthenticateUrl(baseUrl: string): string {
    const trimmed = baseUrl.replace(/\/+$/, "");
    if (/(?:\/|^)api\/authenticate$/i.test(trimmed)) {
        return trimmed;
    }
    return `${trimmed}/api/authenticate`;
}

export default async function authenticate(
    username: string,
    password: string,
    authBaseUrl: string,
    userAgent: string
) {
    const url = buildAuthenticateUrl(authBaseUrl);
    const headers = {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": userAgent,
    };
    const body = { username, password };

    // Avoid throwing on non-2xx so we can surface API-specific errors
    const res = await axios.post(url, body, { headers, validateStatus: () => true });
    const status = res.status;

    if (status === 200) {
        const accessToken = res.data?.accessToken;
        if (!accessToken) {
            throw new Error("Authentication succeeded but no accessToken returned");
        }
        const tokenPreview = `${accessToken.substring(0, 10)}…`;
        console.log(`${new Date().toISOString()}: Received access token (${tokenPreview})`);
        return accessToken;
    }

    const errorMessageByStatus: Record<number, string> = {
        400: "Malformed authentication request (HTTP 400)",
        401: "Invalid username or password (HTTP 401)",
        404: `Authentication URL not found: ${url}`,
        415: "Unsupported media type (HTTP 415) — ensure Content-Type is application/json",
        429: "Too many authentication attempts — wait before retrying (HTTP 429)",
        500: "Authentication service returned an internal error (HTTP 500)",
    };

    const fallbackMessage = `Failed to authenticate user ${username} (HTTP ${status})`;
    const message = errorMessageByStatus[status] ?? fallbackMessage;
    throw new Error(message);
}
