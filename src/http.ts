import axios, { AxiosRequestConfig, AxiosResponse } from "axios";

type HttpMethod = "GET" | "HEAD";

export interface RequestOptions {
  url: string;
  accessToken: string;
  userAgent: string;
  method?: HttpMethod;
  accept?: string;
  addContentTypeHeader?: boolean;
  responseType?: AxiosRequestConfig["responseType"];
}

/**
 * Perform an HTTP request against the CZDS API with the mandatory headers.
 */
export async function doRequest<T = unknown>(options: RequestOptions) {
  const {
    url,
    accessToken,
    userAgent,
    method = "GET",
    accept,
    addContentTypeHeader = method === "GET",
    responseType,
  } = options;

  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "User-Agent": userAgent,
  };

  if (accept) {
    headers.Accept = accept;
  } else if (method === "GET") {
    headers.Accept = "application/json";
  }

  if (addContentTypeHeader) {
    headers["Content-Type"] = "application/json";
  }

  const config: AxiosRequestConfig = {
    url,
    method,
    headers,
    responseType,
    validateStatus: () => true,
  };

  return axios.request<T>(config);
}
