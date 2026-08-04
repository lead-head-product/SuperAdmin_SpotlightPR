import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { StatusBadge } from "../components/StatusBadge";
import { formatDate } from "../lib/format";
import type { ArticleListItem } from "@shared/types";

export function DashboardPage() {
  const { user } = useAuth();
  const [articles, setArticles] = useState<ArticleListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await api.listArticles({ limit: 8, page: 1 });
        setArticles(res.data);
        setTotal(res.meta.total);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load");
      }
    })();
  }, []);

  const counts = {
    draft: articles.filter((a) => a.status === "draft").length,
    ready: articles.filter((a) => a.status === "ready").length,
    published: articles.filter((a) => a.status === "published").length,
  };

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Dashboard</h1>
          <p className="muted" style={{ fontSize: "0.9rem" }}>
            Welcome back, {user?.name}
          </p>
        </div>
        <Link to="/articles/new" className="btn">
          New Article
        </Link>
      </header>

      <div className="content">
        {error && <div className="alert alert-error">{error}</div>}

        <div className="stats">
          <div className="stat">
            <div className="label">Articles (loaded)</div>
            <div className="value">{total}</div>
          </div>
          <div className="stat">
            <div className="label">Drafts (sample)</div>
            <div className="value">{counts.draft}</div>
          </div>
          <div className="stat">
            <div className="label">Ready (sample)</div>
            <div className="value">{counts.ready}</div>
          </div>
          <div className="stat">
            <div className="label">Published (sample)</div>
            <div className="value">{counts.published}</div>
          </div>
        </div>

        <div className="card">
          <div className="card-body" style={{ borderBottom: "1px solid var(--border)" }}>
            <strong>Recent articles</strong>
          </div>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Author</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {articles.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="empty">
                      No articles yet.{" "}
                      <Link to="/articles/new" style={{ color: "var(--primary)" }}>
                        Create one
                      </Link>
                    </td>
                  </tr>
                ) : (
                  articles.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <Link to={`/articles/${a.id}`} style={{ fontWeight: 600 }}>
                          {a.title}
                        </Link>
                      </td>
                      <td>
                        <StatusBadge status={a.status} />
                      </td>
                      <td>{a.authorName}</td>
                      <td>{formatDate(a.updatedAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
