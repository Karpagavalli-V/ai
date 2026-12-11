import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingState } from '../common/UiStates.jsx';
import { useAppContext } from '../../context/AppContext.jsx';

export function ProtectedRoute() {
  const { auth } = useAppContext();
  const location = useLocation();

  if (auth.loading) {
    return <LoadingState message="Verifying operator session..." />;
  }

  if (!auth.user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}
