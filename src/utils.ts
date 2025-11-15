import { Config } from "./custom-types.js";

export const defaultUserAgent =
  "czds-client-typescript/1.0.0 (+https://github.com/blue2cat/czds-api-client-typescript)";

export function resolveUserAgent(config: Config) {
  return (
    config["user.agent"]?.trim() ||
    process.env.CZDS_USER_AGENT?.trim() ||
    defaultUserAgent
  );
}
