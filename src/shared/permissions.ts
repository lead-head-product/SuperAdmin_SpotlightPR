import type { ArticleStatus, UserRole } from "./types";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
}

export interface ArticlePermissionContext {
  status: ArticleStatus;
  createdBy: string;
}

export function canManageUsers(user: AuthUser): boolean {
  return user.role === "admin" && user.active;
}

export function canViewAllArticles(user: AuthUser): boolean {
  return user.role === "admin" && user.active;
}

export function canCreateArticle(user: AuthUser): boolean {
  return user.active && (user.role === "admin" || user.role === "author");
}

export function canEditArticle(user: AuthUser, article: ArticlePermissionContext): boolean {
  if (!user.active) return false;
  if (user.role === "admin") return true;
  if (user.role !== "author") return false;
  if (article.createdBy !== user.id) return false;
  // Authors may only edit their own drafts
  return article.status === "draft";
}

export function canDeleteArticle(user: AuthUser): boolean {
  return user.role === "admin" && user.active;
}

export function canPublishArticle(user: AuthUser): boolean {
  return user.role === "admin" && user.active;
}

export function canUnpublishArticle(user: AuthUser): boolean {
  return user.role === "admin" && user.active;
}

export function canSubmitForPublishing(
  user: AuthUser,
  article: ArticlePermissionContext,
): boolean {
  if (!user.active) return false;
  if (user.role === "admin") return article.status === "draft";
  if (user.role !== "author") return false;
  return article.createdBy === user.id && article.status === "draft";
}

export function canReturnToDraft(user: AuthUser, article: ArticlePermissionContext): boolean {
  return user.role === "admin" && user.active && article.status === "ready";
}

export function canUploadMedia(user: AuthUser): boolean {
  return user.active && (user.role === "admin" || user.role === "author");
}

export function canManageMedia(user: AuthUser): boolean {
  return user.active && (user.role === "admin" || user.role === "author");
}

export function canPreviewArticle(user: AuthUser, article: ArticlePermissionContext): boolean {
  if (!user.active) return false;
  if (user.role === "admin") return true;
  return article.createdBy === user.id;
}

/** Allowed status transitions enforced server-side. */
export function allowedStatusTransition(
  user: AuthUser,
  article: ArticlePermissionContext,
  next: ArticleStatus,
): boolean {
  if (!user.active) return false;
  const current = article.status;

  if (user.role === "admin") {
    if (current === next) return true;
    if (current === "draft" && (next === "ready" || next === "published")) return true;
    if (current === "ready" && (next === "draft" || next === "published")) return true;
    if (current === "published" && (next === "draft" || next === "ready")) return true;
    return false;
  }

  if (user.role === "author") {
    // Authors can only move their own draft → ready
    if (article.createdBy !== user.id) return false;
    return current === "draft" && next === "ready";
  }

  return false;
}
