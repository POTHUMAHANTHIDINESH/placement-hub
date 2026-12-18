import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { useOnline } from './live';
import AuthPage from './pages/Auth';
import Dashboard from './pages/Dashboard';
import Experiences from './pages/Experiences';
import Interviews from './pages/Interviews';
import Tracker from './pages/Tracker';

function Shell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const online = useOnline();
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">Placement Hub</Link>
          <nav aria-label="Main">
            <NavLink to="/" end>Today</NavLink>
            <NavLink to="/tracker">DSA tracker</NavLink>
            <NavLink to="/interviews">Mock interviews</NavLink>
            <NavLink to="/experiences">Experiences</NavLink>
          </nav>
          <div className="topbar-right">
            <span className="online" title="Students connected right now">
              <i className="pulse" /> {online} online
            </span>
            <span className="who">{user?.name}</span>
            <button className="link" onClick={logout}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="boot">Loading…</div>;
  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<AuthPage />} />
      </Routes>
    );
  }
  return (
    <Shell>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/tracker" element={<Tracker />} />
        <Route path="/interviews" element={<Interviews />} />
        <Route path="/experiences" element={<Experiences />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Shell>
  );
}
