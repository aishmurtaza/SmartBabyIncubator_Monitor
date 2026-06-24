import React, { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { HubConnectionBuilder } from '@microsoft/signalr';
import type { Baby, Alert, TelemetryData, UserSession } from './types';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Babies } from './pages/Babies';
import { Alerts } from './pages/Alerts';
import { LiveMonitor } from './pages/LiveMonitor';
import { Users } from './pages/Users';

interface Toast {
  id: number;
  message: string;
}

export const App: React.FC = () => {
  const [user, setUser] = useState<UserSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [babies, setBabies] = useState<Baby[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [activeBabyId, setActiveBabyId] = useState<number>(0);
  const [sensorData, setSensorData] = useState<{ [key: number]: TelemetryData }>({});
  const [sidecarOnline, setSidecarOnline] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('DISCONNECTED');
  const [toasts, setToasts] = useState<Toast[]>([]);

  // 1. Authenticate session on mount
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth/current');
        if (res.ok) {
          const data = await res.json();
          setUser(data);
        }
      } catch (err) {
        console.error('Failed to restore session', err);
      } finally {
        setLoading(false);
      }
    };
    checkAuth();
  }, []);

  // 2. Fetch babies and alerts list if logged in
  const fetchData = async () => {
    if (!user) return;
    try {
      if (user.role === 'Doctor') {
        const babiesRes = await fetch('/api/babies');
        if (babiesRes.ok) {
          const babiesData = await babiesRes.json();
          setBabies(babiesData);
          if (babiesData.length > 0 && activeBabyId === 0) {
            setActiveBabyId(babiesData[0].id);
          }
        }

        const alertsRes = await fetch('/api/alerts');
        if (alertsRes.ok) {
          const alertsData = await alertsRes.json();
          setAlerts(alertsData);
        }
      }
    } catch (err) {
      console.error('Error fetching clinical data', err);
    }
  };

  useEffect(() => {
    fetchData();
  }, [user]);

  // 3. Establish SignalR connection for doctors
  useEffect(() => {
    if (!user || user.role !== 'Doctor') return;

    const connection = new HubConnectionBuilder()
      .withUrl('/incubatorHub')
      .withAutomaticReconnect()
      .build();

    // Event listeners
    connection.on('ReceiveSensorData', (data: TelemetryData) => {
      setSensorData((prev) => ({
        ...prev,
        [data.babyId]: data,
      }));
    });

    connection.on('ReceiveAlert', (alert: Alert) => {
      setAlerts((prev) => {
        const index = prev.findIndex((a) => a.id === alert.id);
        if (index > -1) {
          const copy = [...prev];
          copy[index] = alert;
          return copy;
        } else {
          return [alert, ...prev];
        }
      });

      // Display warning toasts for new alerts
      if (!alert.isResolved && alert.state === 'NEW') {
        const toastId = Date.now();
        setToasts((prev) => [...prev, { id: toastId, message: alert.message }]);

        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== toastId));
        }, 6000);
      }
    });

    connection.on('ReceiveSystemStatus', (status: { sidecarOnline: boolean }) => {
      setSidecarOnline(status.sidecarOnline);
    });

    // Start connection
    const startConnection = async () => {
      setConnectionStatus('CONNECTING...');
      try {
        await connection.start();
        setConnectionStatus('CONNECTED');
        
        // Trigger health check status from sidecar
        fetch('/api/babies').catch(console.error); // Simple call to check sidecar connectivity
      } catch (err) {
        console.error('SignalR start failed', err);
        setConnectionStatus('CONNECTION FAILED');
      }
    };

    startConnection();

    connection.onreconnecting(() => setConnectionStatus('RECONNECTING...'));
    connection.onreconnected(() => setConnectionStatus('CONNECTED'));
    connection.onclose(() => setConnectionStatus('DISCONNECTED'));

    return () => {
      connection.stop().catch(console.error);
    };
  }, [user]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      setUser(null);
      setBabies([]);
      setAlerts([]);
      setSensorData({});
      setActiveBabyId(0);
      setConnectionStatus('DISCONNECTED');
    } catch (err) {
      console.error('Failed to log out', err);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', gap: '15px', backgroundColor: '#0f172a', color: '#ffffff', fontFamily: 'sans-serif' }}>
        <span style={{ fontSize: '2.5rem' }}>🏥</span>
        <h3 style={{ margin: 0, fontWeight: 600 }}>Loading Clinical Portal...</h3>
      </div>
    );
  }

  // Count active alerts
  const activeAlertCount = alerts.filter((a) => !a.isResolved).length;

  return (
    <BrowserRouter>
      {/* Toast Notifications */}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className="custom-toast">
            🚨 <span>{t.message}</span>
          </div>
        ))}
      </div>

      <Routes>
        {/* Unauthenticated routes */}
        <Route
          path="/login"
          element={user ? <Navigate to="/" replace /> : <Login onLoginSuccess={setUser} />}
        />

        {/* Authenticated Layout */}
        <Route
          path="/*"
          element={
            user ? (
              <div className="app-container">
                {/* Left Sidebar */}
                <aside className="app-sidebar">
                  <div className="sidebar-header">
                    <span className="hospital-icon">🏥</span>
                    <span className="hospital-name">Smart Incubator</span>
                  </div>
                  <nav className="sidebar-menu">
                    {user.role === 'Admin' ? (
                      <NavLink
                        to="/users"
                        className={({ isActive }) => `menu-link ${isActive ? 'active' : ''}`}
                      >
                        <span className="menu-icon">👥</span> Manage Doctors
                      </NavLink>
                    ) : (
                      <>
                        <NavLink
                          to="/"
                          className={({ isActive }) => `menu-link ${isActive ? 'active' : ''}`}
                        >
                          <span className="menu-icon">📊</span> Dashboard
                        </NavLink>
                        <NavLink
                          to="/babies"
                          className={({ isActive }) => `menu-link ${isActive ? 'active' : ''}`}
                        >
                          <span className="menu-icon">👶</span> Babies
                        </NavLink>
                        <NavLink
                          to="/alerts"
                          className={({ isActive }) => `menu-link ${isActive ? 'active' : ''}`}
                        >
                          <span className="menu-icon">🚨</span> Alerts
                          {activeAlertCount > 0 && (
                            <span className="pill-count danger" style={{ marginLeft: 'auto' }}>
                              {activeAlertCount}
                            </span>
                          )}
                        </NavLink>
                        <NavLink
                          to={`/monitor${activeBabyId ? `/${activeBabyId}` : ''}`}
                          className={({ isActive }) => `menu-link ${isActive ? 'active' : ''}`}
                        >
                          <span className="menu-icon">📺</span> Live Monitor
                        </NavLink>
                      </>
                    )}
                  </nav>
                  <div className="sidebar-footer">
                    <button onClick={handleLogout} className="logout-link">
                      🚪 Logout
                    </button>
                  </div>
                </aside>

                {/* Main Content Area */}
                <div className="app-main">
                  {/* Top header bar */}
                  <header className="app-topbar">
                    <div className="topbar-title">St. Mary's Pediatric Clinic</div>
                    <div className="topbar-doctor">
                      <span className="doctor-badge">
                        👨‍⚕️ {user.name} ({user.role})
                      </span>
                    </div>
                  </header>

                  {/* Route components content */}
                  <main className="app-content">
                    <Routes>
                      {user.role === 'Admin' ? (
                        <>
                          <Route path="/users" element={<Users />} />
                          <Route path="*" element={<Navigate to="/users" replace />} />
                        </>
                      ) : (
                        <>
                          <Route
                            path="/"
                            element={
                              <Dashboard
                                babies={babies}
                                sidecarOnline={sidecarOnline}
                                connectionStatus={connectionStatus}
                                sensorData={sensorData}
                                activeBabyId={activeBabyId}
                                setActiveBabyId={setActiveBabyId}
                              />
                            }
                          />
                          <Route
                            path="/babies"
                            element={<Babies babies={babies} onRefresh={fetchData} />}
                          />
                          <Route
                            path="/alerts"
                            element={<Alerts alerts={alerts} onRefresh={fetchData} />}
                          />
                          <Route
                            path="/monitor"
                            element={
                              <LiveMonitor
                                babies={babies}
                                sensorData={sensorData}
                                onRefresh={fetchData}
                              />
                            }
                          />
                          <Route
                            path="/monitor/:id"
                            element={
                              <LiveMonitor
                                babies={babies}
                                sensorData={sensorData}
                                onRefresh={fetchData}
                              />
                            }
                          />
                          <Route path="*" element={<Navigate to="/" replace />} />
                        </>
                      )}
                    </Routes>
                  </main>
                </div>
              </div>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
