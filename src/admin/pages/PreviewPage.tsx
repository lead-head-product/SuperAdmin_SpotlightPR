import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../lib/format";
import type { ArticleDetail } from "@shared/types";

export function PreviewPage() {
  const { id } = useParams();
  const [article, setArticle] = useState<ArticleDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      try {
        const res = await api.getArticle(id);
        setArticle(res.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load preview");
      }
    })();
  }, [id]);

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Preview</h1>
          {article && (
            <div style={{ marginTop: "0.35rem" }}>
              <StatusBadge status={article.status} />
              <span className="muted" style={{ marginLeft: "0.5rem", fontSize: "0.85rem" }}>
                Not publicly accessible unless published
              </span>
            </div>
          )}
        </div>
        <div className="actions-row">
          {id && (
            <Link to={`/articles/${id}`} className="btn btn-secondary">
              Back to editor
            </Link>
          )}
        </div>
      </header>

      <div className="content">
        {error && <div className="alert alert-error">{error}</div>}
        {!article && !error && <p className="muted">Loading preview…</p>}
        {article && (
          <article className="preview-article">
            {article.coverImageUrl && (
              <img
                className="cover"
                src={article.coverImageUrl}
                alt={article.coverImageAlt || article.title}
              />
            )}
            <h1 style={{ fontSize: "2rem", marginBottom: "0.75rem" }}>{article.title}</h1>
            <div className="meta">
              By {article.authorName} · {article.category} · Updated {formatDate(article.updatedAt)}
              {article.publishedAt ? ` · Published ${formatDate(article.publishedAt)}` : ""}
            </div>
            {article.excerpt && (
              <p style={{ fontSize: "1.1rem", color: "#475569", marginBottom: "1.5rem" }}>
                {article.excerpt}
              </p>
            )}
            <div
              className="blog-article"
              dangerouslySetInnerHTML={{ __html: article.contentHtml }}
            />
          </article>
        )}
      </div>
    </>
  );
}
