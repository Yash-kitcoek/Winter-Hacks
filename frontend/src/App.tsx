import { useEffect } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './lib/AuthProvider';
import { ProtectedRoute } from './components/ProtectedRoute';
import Login from './features/auth/Login';
import Landing from './features/landing/Landing';
import Dashboard from './features/dashboard/Dashboard';
import Inventory from './features/inventory/Inventory';
import InventoryNew from './features/inventory/InventoryNew';
import InventoryMatches from './features/matching/InventoryMatches';
import Requests from './features/requests/Requests';
import RequestsNew from './features/requests/RequestsNew';
import Deliveries from './features/deliveries/Deliveries';
import DeliveryDetail from './features/deliveries/DeliveryDetail';
import ColdWaveRadar from './features/coldwave/ColdWaveRadar';
import LiveDispatchMap from './features/dispatch/LiveDispatchMap';
import EmergencySimulator from './features/simulator/EmergencySimulator';

// React Router keeps the old scroll position; start each page at the top.
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function App() {
  return (
    <Router>
      <ScrollToTop />
      <ErrorBoundary>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory"
            element={
              <ProtectedRoute>
                <Inventory />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory/new"
            element={
              <ProtectedRoute>
                <InventoryNew />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory/:id/matches"
            element={
              <ProtectedRoute>
                <InventoryMatches />
              </ProtectedRoute>
            }
          />
          <Route
            path="/requests"
            element={
              <ProtectedRoute>
                <Requests />
              </ProtectedRoute>
            }
          />
          <Route
            path="/requests/new"
            element={
              <ProtectedRoute>
                <RequestsNew />
              </ProtectedRoute>
            }
          />
          <Route
            path="/deliveries"
            element={
              <ProtectedRoute>
                <Deliveries />
              </ProtectedRoute>
            }
          />
          <Route
            path="/deliveries/:id"
            element={
              <ProtectedRoute>
                <DeliveryDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/coldwave"
            element={
              <ProtectedRoute>
                <ColdWaveRadar />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dispatch"
            element={
              <ProtectedRoute>
                <LiveDispatchMap />
              </ProtectedRoute>
            }
          />
          <Route
            path="/simulator"
            element={
              <ProtectedRoute>
                <EmergencySimulator />
              </ProtectedRoute>
            }
          />
          <Route path="/" element={<Landing />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
      </ErrorBoundary>
    </Router>
  );
}

export default App;
