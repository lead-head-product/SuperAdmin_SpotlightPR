import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { RichTextEditor } from "../components/RichTextEditor";
import { StatusBadge } from "../components/StatusBadge";
import { slugify } from "@shared/slug";
import {
  canEditArticle,
  canPublishArticle,
  canSubmitForPublishing,
} from "@shared/permissions";
import type { ArticleStatus } from "@shared/types";

const emptyDoc = { type: "doc", content: [{ type: "paragraph" }] };

export function ArticleEditorPage() {
  const { id } = useParams();
  const isNew = !id || id === "new";
  const { user } = useAuth();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [excerpt, setExcerpt] = useState("");
  const [category, setCategory] = useState("Blog");
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [coverImageAlt, setCoverImageAlt] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [contentJson, setContentJson] = useState<unknown>(emptyDoc);
  const [contentHtml, setContentHtml] = useState("");
  const [status, setStatus] = useState<ArticleStatus>("draft");
  const [authorId, setAuthorId] = useState("");
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [articleId, setArticleId] = useState<string | null>(isNew ? null : id!);

  useEffect(() => {
    if (isNew || !id) return;
    void (async () => {
      setLoading(true);
      try {
        const res = await api.getArticle(id);
        const a = res.data;
        setTitle(a.title);
        setSlug(a.slug);
        setSlugTouched(true);
        setExcerpt(a.excerpt);
        setCategory(a.category || "Blog");
        setCoverImageUrl(a.coverImageUrl);
        setCoverImageAlt(a.coverImageAlt || "");
        setSeoTitle(a.seoTitle || "");
        setSeoDescription(a.seoDescription || "");
        setContentJson(a.contentJson || emptyDoc);
        setContentHtml(a.contentHtml || "");
        setStatus(a.status);
        setAuthorId(a.authorId);
        setArticleId(a.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load article");
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isNew]);

  const editable = useMemo(() => {
    if (!user) return false;
    if (isNew) return true;
    return canEditArticle(user, { status, createdBy: authorId || user.id });
  }, [user, isNew, status, authorId]);

  const onTitleChange = (value: string) => {
    setTitle(value);
    if (!slugTouched) setSlug(slugify(value));
  };

  const payload = () => ({
    title: title.trim(),
    slug: slug.trim().toLowerCase(),
    excerpt: excerpt.trim(),
    category: category.trim() || "Blog",
    coverImageUrl,
    coverImageAlt: coverImageAlt.trim() || null,
    seoTitle: seoTitle.trim() || null,
    seoDescription: seoDescription.trim() || null,
    contentJson,
    contentHtml,
  });

  const save = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!user || !editable) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (!articleId) {
        const res = await api.createArticle(payload());
        setArticleId(res.data.id);
        setStatus(res.data.status);
        setAuthorId(res.data.authorId);
        setMessage("Draft created");
        navigate(`/articles/${res.data.id}`, { replace: true });
      } else {
        const res = await api.updateArticle(articleId, payload());
        setStatus(res.data.status);
        setMessage("Saved");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (next: ArticleStatus) => {
    if (!articleId || !user) return;
    // Save content first if editable
    if (editable) {
      await save();
    }
    setSaving(true);
    setError(null);
    try {
      const res = await api.setArticleStatus(articleId, next);
      setStatus(res.data.status);
      setMessage(`Status set to ${next}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Status change failed");
    } finally {
      setSaving(false);
    }
  };

  const uploadCover = async (file: File) => {
    try {
      const res = await api.uploadMedia(file, coverImageAlt || title);
      setCoverImageUrl(res.data.url);
      if (!coverImageAlt) setCoverImageAlt(res.data.alt || title);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Cover upload failed");
    }
  };

  if (!user) return null;
  if (loading) {
    return (
      <div className="content">
        <p className="muted">Loading article…</p>
      </div>
    );
  }

  const ctx = { status, createdBy: authorId || user.id };

  return (
    <>
      <header className="topbar">
        <div>
          <h1>{isNew ? "New article" : editable ? "Edit article" : "View article"}</h1>
          <div style={{ marginTop: "0.35rem", display: "flex", gap: "0.5rem", alignItems: "center" }}>
            <StatusBadge status={status} />
            {!editable && (
              <span className="muted" style={{ fontSize: "0.85rem" }}>
                Read-only for your role/status
              </span>
            )}
          </div>
        </div>
        <div className="actions-row">
          {articleId && (
            <Link to={`/articles/${articleId}/preview`} className="btn btn-secondary">
              Preview
            </Link>
          )}
          {editable && (
            <button type="button" className="btn" disabled={saving || !title.trim()} onClick={() => void save()}>
              {saving ? "Saving…" : "Save draft"}
            </button>
          )}
          {articleId && canSubmitForPublishing(user, ctx) && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => void changeStatus("ready")}
            >
              Submit for publishing
            </button>
          )}
          {articleId && canPublishArticle(user) && status !== "published" && (
            <button
              type="button"
              className="btn"
              disabled={saving}
              onClick={() => void changeStatus("published")}
            >
              Publish
            </button>
          )}
          {articleId && canPublishArticle(user) && status === "published" && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={() => void changeStatus("draft")}
            >
              Unpublish
            </button>
          )}
          {articleId && canPublishArticle(user) && status === "ready" && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={saving}
              onClick={() => void changeStatus("draft")}
            >
              Return to draft
            </button>
          )}
        </div>
      </header>

      <div className="content">
        {error && <div className="alert alert-error">{error}</div>}
        {message && <div className="alert alert-success">{message}</div>}

        <form onSubmit={(e) => void save(e)}>
          <div className="grid-2">
            <div className="card card-body">
              <div className="field">
                <label htmlFor="title">Title</label>
                <input
                  id="title"
                  className="input"
                  value={title}
                  disabled={!editable}
                  onChange={(e) => onTitleChange(e.target.value)}
                  required
                  maxLength={200}
                />
              </div>
              <div className="field">
                <label htmlFor="slug">Slug</label>
                <input
                  id="slug"
                  className="input"
                  value={slug}
                  disabled={!editable}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value);
                  }}
                  maxLength={120}
                />
                <span className="hint">
                  Public URL: spotlightpr.io/blog/{slug || "…"} — do not include /blog/
                </span>
              </div>
              <div className="field">
                <label htmlFor="excerpt">Excerpt</label>
                <textarea
                  id="excerpt"
                  className="textarea"
                  value={excerpt}
                  disabled={!editable}
                  onChange={(e) => setExcerpt(e.target.value)}
                  maxLength={500}
                />
              </div>
              <div className="field">
                <label htmlFor="category">Category</label>
                <input
                  id="category"
                  className="input"
                  value={category}
                  disabled={!editable}
                  onChange={(e) => setCategory(e.target.value)}
                  maxLength={80}
                />
              </div>
            </div>

            <div className="card card-body">
              <div className="field">
                <label>Cover image</label>
                {editable && (
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadCover(f);
                    }}
                  />
                )}
                {coverImageUrl && (
                  <img className="cover-preview" src={coverImageUrl} alt={coverImageAlt || title} />
                )}
                {coverImageUrl && editable && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ marginTop: "0.5rem" }}
                    onClick={() => setCoverImageUrl(null)}
                  >
                    Remove cover
                  </button>
                )}
              </div>
              <div className="field">
                <label htmlFor="coverAlt">Cover image alt text</label>
                <input
                  id="coverAlt"
                  className="input"
                  value={coverImageAlt}
                  disabled={!editable}
                  onChange={(e) => setCoverImageAlt(e.target.value)}
                  maxLength={300}
                />
              </div>
              <div className="field">
                <label htmlFor="seoTitle">
                  SEO title <span className="hint">({seoTitle.length}/60)</span>
                </label>
                <input
                  id="seoTitle"
                  className="input"
                  value={seoTitle}
                  disabled={!editable}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  maxLength={60}
                />
              </div>
              <div className="field">
                <label htmlFor="seoDescription">
                  SEO description <span className="hint">({seoDescription.length}/160)</span>
                </label>
                <textarea
                  id="seoDescription"
                  className="textarea"
                  value={seoDescription}
                  disabled={!editable}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  maxLength={160}
                />
              </div>
            </div>
          </div>

          <div className="card" style={{ marginTop: "1rem" }}>
            <div className="card-body" style={{ borderBottom: "1px solid var(--border)" }}>
              <strong>Body</strong>
              <span className="muted" style={{ marginLeft: "0.75rem", fontSize: "0.85rem" }}>
                TipTap editor — images can be inserted between any paragraphs
              </span>
            </div>
            <div style={{ padding: "0.75rem" }}>
              <RichTextEditor
                key={articleId || "new"}
                value={contentJson}
                editable={editable}
                onChange={(json, html) => {
                  setContentJson(json);
                  setContentHtml(html);
                }}
                onUploadError={(msg) => setError(msg)}
              />
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
