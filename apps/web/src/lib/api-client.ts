export interface ApiRequestOptions<TBody = unknown>
  extends Omit<RequestInit, "body" | "credentials"> {
  body?: TBody | BodyInit;
  expectedStatus?: number;
  expectNoContent?: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class ApiConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiConfigurationError";
  }
}

function getApiBaseUrl(): string {
  const configuredUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();

  if (!configuredUrl) {
    throw new ApiConfigurationError(
      "NEXT_PUBLIC_API_BASE_URL must be configured before making API requests.",
    );
  }

  if (configuredUrl === "/api") {
    return configuredUrl;
  }

  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new ApiConfigurationError(
      "NEXT_PUBLIC_API_BASE_URL must be a valid HTTP origin.",
    );
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !["/", "/api"].includes(url.pathname) ||
    url.search ||
    url.hash
  ) {
    throw new ApiConfigurationError(
      "NEXT_PUBLIC_API_BASE_URL must be an HTTP origin or the /api proxy path.",
    );
  }

  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new ApiConfigurationError(
      "NEXT_PUBLIC_API_BASE_URL must use HTTPS in production.",
    );
  }

  return `${url.origin}${url.pathname === "/" ? "" : url.pathname}`;
}

async function createApiError(response: Response): Promise<ApiError> {
  let code = "HTTP_ERROR";
  let message = `The request failed with status ${response.status}.`;

  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body) {
      const error = body.error;
      if (typeof error === "object" && error !== null) {
        if ("code" in error && typeof error.code === "string") {
          code = error.code;
        }
        if ("message" in error && typeof error.message === "string") {
          message = error.message;
        }
      }
    }
  } catch {
    // Keep the HTTP status as the reliable error when an error body is not JSON.
  }

  return new ApiError(response.status, code, message);
}

export function apiRequest(
  path: string,
  options: ApiRequestOptions & { expectNoContent: true },
): Promise<void>;
export function apiRequest<TResponse>(
  path: string,
  options?: ApiRequestOptions & { expectNoContent?: false },
): Promise<TResponse>;
export async function apiRequest<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TResponse | void> {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new TypeError("API paths must be root-relative paths.");
  }

  const {
    body,
    expectedStatus,
    expectNoContent = false,
    ...requestOptions
  } = options;
  const headers = new Headers(requestOptions.headers);
  let serializedBody: string | undefined;

  let requestBody: BodyInit | undefined;
  if (body instanceof FormData) {
    requestBody = body;
  } else if (body !== undefined) {
    serializedBody = JSON.stringify(body);
    if (serializedBody === undefined) {
      throw new TypeError("The API request body must be JSON serializable.");
    }
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    requestBody = serializedBody;
  }

  const apiBaseUrl = getApiBaseUrl();
  const parsedApiBaseUrl = new URL(apiBaseUrl, "https://afterhours.invalid");
  const apiBasePath =
    parsedApiBaseUrl.pathname === "/" ? "" : parsedApiBaseUrl.pathname;
  const parsedRequestUrl = new URL(
    `${apiBasePath}${path}`,
    parsedApiBaseUrl.origin,
  );
  if (
    parsedRequestUrl.origin !== parsedApiBaseUrl.origin ||
    (apiBasePath &&
      parsedRequestUrl.pathname !== apiBasePath &&
      !parsedRequestUrl.pathname.startsWith(`${apiBasePath}/`)) ||
    (!apiBasePath && parsedRequestUrl.pathname.startsWith("//"))
  ) {
    throw new TypeError("API requests must remain within the configured API path.");
  }
  const requestUrl = apiBaseUrl.startsWith("/")
    ? `${parsedRequestUrl.pathname}${parsedRequestUrl.search}`
    : parsedRequestUrl.href;

  const response = await fetch(requestUrl, {
    ...requestOptions,
    body: requestBody,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    throw await createApiError(response);
  }

  if (expectedStatus !== undefined && response.status !== expectedStatus) {
    throw new ApiError(
      response.status,
      "UNEXPECTED_STATUS",
      "The server returned an unexpected response.",
    );
  }

  if (response.status === 204) {
    if (expectNoContent) {
      return;
    }
    throw new ApiError(
      response.status,
      "UNEXPECTED_EMPTY_RESPONSE",
      "The server returned an empty response.",
    );
  }

  if (expectNoContent) {
    throw new ApiError(
      response.status,
      "UNEXPECTED_RESPONSE",
      "The server returned an unexpected response.",
    );
  }

  return (await response.json()) as TResponse;
}
