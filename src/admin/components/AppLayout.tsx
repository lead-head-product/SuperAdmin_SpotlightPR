import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">SP</div>
          <div>
            <strong>SpotlightPR</strong>
            <span>Admin CMS</span>
          </div>
        </div>

        <nav className="nav">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/articles">Articles</NavLink>
          <NavLink to="/media">Media</NavLink>
          {user?.role === "admin" && <NavLink to="/users">Users</NavLink>}
        </nav>

        <div className="sidebar-footer">
          <div className="user-name">{user?.name}</div>
          <div className="user-meta">
            {user?.email} · {user?.role}
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: "100%" }}
            onClick={async () => {
              await logout();
              navigate("/login");
            }}
          >
            Log out
          </button>
        </div>
      </aside>

      <div className="main">
        <Outlet />
      </div>
    </div>
  );
}
