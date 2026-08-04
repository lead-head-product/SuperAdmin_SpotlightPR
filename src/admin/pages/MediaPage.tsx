import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatDate } from "../lib/format";
import type { MediaItem } from "@shared/types";

export function MediaPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<MediaItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.listMedia();
      setItems(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load media");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onUpload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        await api.uploadMedia(file);
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const onDelete = async (id: string) => {
    if (!window.confirm("Delete this media file?")) return;
    try {
      await api.deleteMedia(id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed");
    }
  };

  return (
    <>
      <header className="topbar">
        <h1>Media</h1>
        <label className="btn" style={{ cursor: "pointer" }}>
          {uploading ? "Uploading…" : "Upload images"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            hidden
            disabled={uploading}
            onChange={(e) => void onUpload(e.target.files)}
          />
        </label>
      </header>

      <div className="content">
        {error && <div className="alert alert-error">{error}</div>}
        <p className="muted" style={{ marginBottom: "1rem" }}>
          Images are stored in Cloudflare R2 and served via <code>/media/…</code>. JPEG, PNG, WebP,
          GIF up to 5&nbsp;MB.
        </p>

        {items.length === 0 ? (
          <div className="card empty">No media uploaded yet.</div>
        ) : (
          <div className="media-grid">
            {items.map((m) => (
              <div key={m.id} className="media-card">
                <img src={m.url} alt={m.alt || m.filename} />
                <div className="meta">
                  <div>{m.filename}</div>
                  <div>{formatDate(m.createdAt)}</div>
                  <div style={{ marginTop: "0.35rem" }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(m.url);
                      }}
                    >
                      Copy URL
                    </button>
                    {user?.role === "admin" && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void onDelete(m.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
