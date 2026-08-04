import type { ArticleDetail, ArticleListItem, MediaItem, PublicUser } from "../../shared/types";

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "admin" | "author";
  active: number;
  created_at: string;
  updated_at: string;
}

export interface ArticleRow {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  content_json: string;
  content_html: string;
  seo_title: string | null;
  seo_description: string | null;
  category: string;
  status: "draft" | "ready" | "published";
  created_by: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  author_name?: string;
  author_email?: string;
}

export interface MediaRow {
  id: string;
  key: string;
  url: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  uploaded_by: string;
  created_at: string;
}

export function mapUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    active: row.active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapArticleList(row: ArticleRow): ArticleListItem {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    coverImageUrl: row.cover_image_url,
    coverImageAlt: row.cover_image_alt,
    category: row.category,
    status: row.status,
    authorId: row.created_by,
    authorName: row.author_name || "Unknown",
    authorEmail: row.author_email || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
  };
}

export function mapArticleDetail(row: ArticleRow): ArticleDetail {
  let contentJson: unknown = {};
  try {
    contentJson = JSON.parse(row.content_json || "{}");
  } catch {
    contentJson = { type: "doc", content: [] };
  }
  return {
    ...mapArticleList(row),
    contentJson,
    contentHtml: row.content_html,
  };
}

export function mapMedia(row: MediaRow): MediaItem {
  return {
    id: row.id,
    key: row.key,
    url: row.url,
    filename: row.filename,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    alt: row.alt,
    uploadedBy: row.uploaded_by,
    createdAt: row.created_at,
  };
}

export const ARTICLE_SELECT = `
  a.id, a.title, a.slug, a.excerpt, a.cover_image_url, a.cover_image_alt,
  a.content_json, a.content_html, a.seo_title, a.seo_description, a.category,
  a.status, a.created_by, a.created_at, a.updated_at, a.published_at,
  u.name AS author_name, u.email AS author_email
`;
