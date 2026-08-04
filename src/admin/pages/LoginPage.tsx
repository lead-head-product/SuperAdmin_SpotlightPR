import { FormEvent, useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { api, ApiError } from "../lib/api";

export function LoginPage() {
  const { user, loading, login, setUser } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showBootstrap, setShowBootstrap] = useState(false);
  const [name, setName] = useState("");
  const [bootstrapSecret, setBootstrapSecret] = useState("");

  if (!loading && user) return <Navigate to="/" replace />;

  const onLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  const onBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.bootstrap({
        name: name.trim(),
        email: email.trim(),
        password,
        bootstrapSecret,
      });
      setUser(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Bootstrap failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>SpotlightPR CMS</h1>
        <p className="subtitle">Sign in to manage blog articles.</p>

        {error && <div className="alert alert-error">{error}</div>}

        {!showBootstrap ? (
          <form onSubmit={onLogin}>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                className="input"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                className="input"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <button className="btn" type="submit" disabled={busy} style={{ width: "100%" }}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <p className="muted" style={{ marginTop: "1rem", fontSize: "0.85rem" }}>
              First deploy?{" "}
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: 0, color: "var(--primary)", fontWeight: 600 }}
                onClick={() => setShowBootstrap(true)}
              >
                Create first admin
              </button>
            </p>
          </form>
        ) : (
          <form onSubmit={onBootstrap}>
            <div className="alert alert-info">
              Creates the first administrator when no users exist yet. Requires the{" "}
              <code>BOOTSTRAP_SECRET</code> from your environment.
            </div>
            <div className="field">
              <label htmlFor="name">Name</label>
              <input
                id="name"
                className="input"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="email2">Email</label>
              <input
                id="email2"
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="password2">Password (min 10 characters)</label>
              <input
                id="password2"
                className="input"
                type="password"
                minLength={10}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="secret">Bootstrap secret</label>
              <input
                id="secret"
                className="input"
                type="password"
                required
                value={bootstrapSecret}
                onChange={(e) => setBootstrapSecret(e.target.value)}
              />
            </div>
            <button className="btn" type="submit" disabled={busy} style={{ width: "100%" }}>
              {busy ? "Creating…" : "Create admin"}
            </button>
            <p className="muted" style={{ marginTop: "1rem", fontSize: "0.85rem" }}>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: 0, color: "var(--primary)", fontWeight: 600 }}
                onClick={() => setShowBootstrap(false)}
              >
                Back to login
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
