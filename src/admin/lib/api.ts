import type { ArticleDetail, ArticleListItem, MediaItem, PublicUser } from "@shared/types";

export class ApiError extends Error {
  status: number;
  code: string;
  fields?: Record<string, string>;

  constructor(message: string, status: number, code: string, fields?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  headers.set("Accept", "application/json");

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = data as { error?: { message?: string; code?: string; fields?: Record<string, string> } } | null;
    throw new ApiError(
      err?.error?.message || `Request failed (${res.status})`,
      res.status,
      err?.error?.code || "REQUEST_FAILED",
      err?.error?.fields,
    );
  }

  return data as T;
}

export const api = {
  me: () => request<{ data: PublicUser }>("/api/auth/me"),
  login: (email: string, password: string) =>
    request<{ data: PublicUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request<{ data: { ok: boolean } }>("/api/auth/logout", { method: "POST" }),
  bootstrap: (payload: { name: string; email: string; password: string; bootstrapSecret: string }) =>
    request<{ data: PublicUser }>("/api/auth/bootstrap", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listArticles: (params: Record<string, string | number | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
    const q = qs.toString();
    return request<{
      data: ArticleListItem[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/admin/articles${q ? `?${q}` : ""}`);
  },
  getArticle: (id: string) => request<{ data: ArticleDetail }>(`/api/admin/articles/${id}`),
  createArticle: (body: unknown) =>
    request<{ data: ArticleDetail }>("/api/admin/articles", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateArticle: (id: string, body: unknown) =>
    request<{ data: ArticleDetail }>(`/api/admin/articles/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  setArticleStatus: (id: string, status: "draft" | "ready" | "published") =>
    request<{ data: ArticleDetail }>(`/api/admin/articles/${id}/status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),
  deleteArticle: (id: string) =>
    request<{ data: { ok: boolean } }>(`/api/admin/articles/${id}`, { method: "DELETE" }),

  listMedia: () => request<{ data: MediaItem[] }>("/api/admin/media"),
  uploadMedia: (file: File, alt?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (alt) form.append("alt", alt);
    return request<{ data: MediaItem }>("/api/admin/media/upload", {
      method: "POST",
      body: form,
    });
  },
  deleteMedia: (id: string) =>
    request<{ data: { ok: boolean } }>(`/api/admin/media/${id}`, { method: "DELETE" }),

  listUsers: () => request<{ data: PublicUser[] }>("/api/admin/users"),
  createUser: (body: { name: string; email: string; password: string; role: "admin" | "author" }) =>
    request<{ data: PublicUser }>("/api/admin/users", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateUser: (
    id: string,
    body: Partial<{ name: string; email: string; password: string; role: "admin" | "author"; active: boolean }>,
  ) =>
    request<{ data: PublicUser }>(`/api/admin/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};
