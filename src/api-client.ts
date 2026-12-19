export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

type ProblemBody = { code?: string; detail?: string; title?: string; data?: unknown };

/**
 * Calls the API with the HttpOnly session cookie. Resolves to the `data` member of
 * the response, or to undefined for 204 responses. Failures throw ApiError with the
 * server's stable error code so screens can react to specific cases.
 */
export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => ({}))) as ProblemBody;
  if (!response.ok) {
    const retryAfter = response.headers.get("retry-after");
    throw new ApiError(
      body.code ?? "REQUEST_FAILED",
      response.status,
      body.detail ?? body.title ?? "The request could not be completed.",
      retryAfter ? Number(retryAfter) : undefined,
    );
  }
  return (body.data ?? body) as T;
}

export function rupees(minor: number | string | null | undefined): string {
  return `₹${(Number(minor ?? 0) / 100).toFixed(2)}`;
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
