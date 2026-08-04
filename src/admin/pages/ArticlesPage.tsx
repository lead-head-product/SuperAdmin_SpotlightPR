import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../lib/format";
import type { ArticleListItem } from "@shared/types";
import {
  canDeleteArticle,
  canEditArticle,
  canPublishArticle,
  canSubmitForPublishing,
  canUnpublishArticle,
} from "@shared/permissions";

export function ArticlesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<ArticleListItem[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listArticles({
        q: q || undefined,
        status: status || undefined,
        limit: 50,
      });
      setItems(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load articles");
    } finally {
      setLoading(false);
    }
  }, [q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user) return null;

  const act = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <header className="topbar">
        <h1>Articles</h1>
        <Link to="/articles/new" className="btn">
          New Article
        </Link>
      </header>

      <div className="content">
        {error && <div className="alert alert-error">{error}</div>}

        <div className="toolbar">
          <div className="filters">
            <input
              className="input"
              placeholder="Search title, slug…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select className="select" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="ready">Ready</option>
              <option value="published">Published</option>
            </select>
          </div>
        </div>

        <div className="card">
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Author</th>
                  <th>Created</th>
                  <th>Updated</th>
                  <th>Published</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="empty">
                      Loading…
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="empty">
                      No articles found.
                    </td>
                  </tr>
                ) : (
                  items.map((a) => {
                    const ctx = { status: a.status, createdBy: a.authorId };
                    const canEdit = canEditArticle(user, ctx);
                    const canDel = canDeleteArticle(user);
                    const canPub = canPublishArticle(user);
                    const canUnpub = canUnpublishArticle(user);
                    const canSubmit = canSubmitForPublishing(user, ctx);

                    return (
                      <tr key={a.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{a.title}</div>
                          <div className="muted" style={{ fontSize: "0.75rem" }}>
                            /{a.slug}
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={a.status} />
                        </td>
                        <td>{a.authorName}</td>
                        <td>{formatDate(a.createdAt)}</td>
                        <td>{formatDate(a.updatedAt)}</td>
                        <td>{formatDate(a.publishedAt)}</td>
                        <td>
                          <div className="actions-row">
                            {canEdit && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => navigate(`/articles/${a.id}`)}
                              >
                                Edit
                              </button>
                            )}
                            {!canEdit && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => navigate(`/articles/${a.id}`)}
                              >
                                View
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => navigate(`/articles/${a.id}/preview`)}
                            >
                              Preview
                            </button>
                            {canSubmit && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busyId === a.id}
                                onClick={() =>
                                  void act(a.id, async () => {
                                    await api.setArticleStatus(a.id, "ready");
                                  })
                                }
                              >
                                Submit
                              </button>
                            )}
                            {canPub && a.status !== "published" && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={busyId === a.id}
                                onClick={() =>
                                  void act(a.id, async () => {
                                    await api.setArticleStatus(a.id, "published");
                                  })
                                }
                              >
                                Publish
                              </button>
                            )}
                            {canUnpub && a.status === "published" && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busyId === a.id}
                                onClick={() =>
                                  void act(a.id, async () => {
                                    await api.setArticleStatus(a.id, "draft");
                                  })
                                }
                              >
                                Unpublish
                              </button>
                            )}
                            {canPub && a.status === "ready" && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                disabled={busyId === a.id}
                                onClick={() =>
                                  void act(a.id, async () => {
                                    await api.setArticleStatus(a.id, "draft");
                                  })
                                }
                              >
                                Return draft
                              </button>
                            )}
                            {canDel && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={busyId === a.id}
                                onClick={() => {
                                  if (!window.confirm(`Delete “${a.title}”? This cannot be undone.`)) return;
                                  void act(a.id, async () => {
                                    await api.deleteArticle(a.id);
                                  });
                                }}
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
