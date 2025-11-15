export type Config = {
  "icann.account.username": string;
  "icann.account.password": string;
  "authentication.base.url": string;
  "czds.base.url": string;
  tlds?: string[];
  "working.directory"?: string;
  "user.agent"?: string;
};

export interface AppContext {
  username: string;
  password: string;
  authBaseUrl: string;
  czdsBaseUrl: string;
  userAgent: string;
  workingDirectory: string;
  tlds: string[];
}

export interface AuthState {
  token: string;
}
