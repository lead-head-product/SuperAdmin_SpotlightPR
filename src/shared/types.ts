export type UserRole = "admin" | "author";
export type ArticleStatus = "draft" | "ready" | "published";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ArticleListItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  category: string;
  status: ArticleStatus;
  authorId: string;
  authorName: string;
  authorEmail: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
}

export interface ArticleDetail extends ArticleListItem {
  contentJson: unknown;
  contentHtml: string;
}

export interface MediaItem {
  id: string;
  key: string;
  url: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  uploadedBy: string;
  createdAt: string;
}

/** Public website API shape (compatible with spotlightpr.io consumer). */
export interface PublicArticleSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  author: string;
  category: string;
  featuredImage: { url: string; alt: string } | null;
  coverImage: { url: string; alt: string } | null;
  publishedAt: string;
  updatedAt: string | null;
}

export interface PublicArticleDetail extends PublicArticleSummary {
  contentHtml: string;
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  socialImage: { url: string; alt: string } | null;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}
