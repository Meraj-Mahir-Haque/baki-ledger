const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const USE_MOCKS = process.env.NEXT_PUBLIC_USE_MOCKS !== "false";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: "CONFLICT" | "UNAUTHORIZED" | "VALIDATION"
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (res.status === 409) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      409,
      body.detail ?? "Stock changed from another counter. Refresh and retry.",
      "CONFLICT"
    );
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      body.detail ?? `Request failed (${res.status})`,
      res.status === 401 ? "UNAUTHORIZED" : undefined
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}