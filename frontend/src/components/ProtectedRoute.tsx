import { Navigate, useLocation } from 'react-router-dom';
import { canAccess } from '../lib/roles';
import { useAuth } from '../lib/auth';
import { ReactNode } from 'react';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50" role="status">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-sky-500" />
        <span className="sr-only">Loading</span>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Typed a page this role can't use: send them home instead of showing a failing page.
  if (!canAccess(pathname, user.roles ?? [])) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
