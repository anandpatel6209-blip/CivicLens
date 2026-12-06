import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingState from './LoadingState';

export default function ProtectedRoute({ children, requireStaff = false }) {
  const { isAuthenticated, isStaff, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <LoadingState label="Verifying your CivicLens session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to={requireStaff ? '/staff/login' : '/login'}
        state={{ from: location.pathname }}
        replace
      />
    );
  }

  if (requireStaff && !isStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}

