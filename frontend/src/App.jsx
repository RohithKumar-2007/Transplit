import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute, PublicOnlyRoute } from './components/RouteGuards';
import Topbar from './components/Topbar';
import { AuthProvider } from './context/AuthContext';
import Account from './pages/Account';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Register from './pages/Register';
import TripDetails from './pages/TripDetails';
import './styles/layout.css';

function App() {
  return (
    <AuthProvider>
      <div className="app-shell">
        <Topbar />

        <div className="main-area">
          <main className="page-content">
            <Routes>
              <Route
                path="/login"
                element={(
                  <PublicOnlyRoute>
                    <Login />
                  </PublicOnlyRoute>
                )}
              />
              <Route
                path="/register"
                element={(
                  <PublicOnlyRoute>
                    <Register />
                  </PublicOnlyRoute>
                )}
              />
              <Route
                path="/"
                element={(
                  <ProtectedRoute>
                    <Dashboard />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/trips/:id"
                element={(
                  <ProtectedRoute>
                    <TripDetails />
                  </ProtectedRoute>
                )}
              />
              <Route
                path="/account"
                element={(
                  <ProtectedRoute>
                    <Account />
                  </ProtectedRoute>
                )}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </div>
    </AuthProvider>
  );
}

export default App;
