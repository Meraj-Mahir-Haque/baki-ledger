const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const USE_MOCKS = process.env.NEXT_PUBLIC_USE_MOCKS !== "false";

const TOKEN_KEY = "baki_ledger_token";
const USER_KEY = "baki_ledger_user";

export interface AuthUser {
  id: string;
  shop_id: string;
  shop_name: string;
  full_name: string;
  email: string;
  role: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: "CONFLICT" | "UNAUTHORIZED" | "VALIDATION"
  ) {
    super(message);
  }
}

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: TokenResponse): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, session.access_token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(session.user));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const authToken = token ?? getStoredToken() ?? undefined;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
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
    const detail = Array.isArray(body.detail)
      ? body.detail.map((d: { msg?: string }) => d.msg ?? "Invalid input").join(", ")
      : body.detail;
    throw new ApiError(
      res.status,
      detail ?? `Request failed (${res.status})`,
      res.status === 401
        ? "UNAUTHORIZED"
        : res.status === 422
          ? "VALIDATION"
          : undefined
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

export async function registerShop(input: {
  shop_name: string;
  full_name: string;
  email: string;
  password: string;
}): Promise<TokenResponse> {
  const session = await apiFetch<TokenResponse>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
  saveAuthSession(session);
  return session;
}

export async function loginShop(input: {
  email: string;
  password: string;
}): Promise<TokenResponse> {
  const session = await apiFetch<TokenResponse>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
  saveAuthSession(session);
  return session;
}

export async function fetchMe(token?: string): Promise<AuthUser> {
  return apiFetch<AuthUser>("/api/v1/auth/me", {}, token);
}