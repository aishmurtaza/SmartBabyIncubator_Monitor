import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Baby, TelemetryData } from '../types';

interface DashboardProps {
  babies: Baby[];
  sidecarOnline: boolean;
  connectionStatus: string;
  sensorData: { [key: number]: TelemetryData };
  activeBabyId: number;
  setActiveBabyId: (id: number) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  babies,
  sidecarOnline,
  connectionStatus,
  sensorData,
  activeBabyId,
  setActiveBabyId,
}) => {
  const navigate = useNavigate();

  // Find active baby details
  const activeBaby = babies.find((b) => b.id === activeBabyId) || babies[0];

  useEffect(() => {
    // If we have babies but no activeBabyId, set to first baby
    if (babies.length > 0 && !activeBabyId) {
      setActiveBabyId(babies[0].id);
    }
  }, [babies, activeBabyId, setActiveBabyId]);

  const selectBaby = async (id: number) => {
    try {
      setActiveBabyId(id);
      await fetch(`/api/babies/${id}/active`, { method: 'POST' });
    } catch (err) {
      console.error('Failed to set active baby in background', err);
    }
  };

  // Helper to resolve current telemetry for a baby card
  const getBabyTelemetry = (baby: Baby) => {
    const live = sensorData[baby.id];
    return {
      status: live?.status || baby.status,
      cameraState: live?.cameraState || baby.cameraState,
      gesture: live?.gesture || 'Waiting for data...',
      confidence: live ? live.confidence : null,
      timestamp: live?.timestamp || 'Waiting for data...',
    };
  };

  const getGestureDetails = (gesture: string) => {
    let icon = '💤';
    let text = gesture;

    if (gesture === 'happy') {
      icon = '😊';
    } else if (gesture === 'sleepy') {
      icon = '🥱';
    } else if (gesture === 'nervous') {
      icon = '⚠️';
    } else if (gesture === 'sleep') {
      icon = '😴';
    } else if (gesture === 'no_hand') {
      icon = '🚫';
      text = 'no hand detected';
    } else if (gesture === 'camera_offline' || gesture === 'offline') {
      icon = '🔌';
      text = 'Camera Offline';
    } else if (gesture === 'model_error') {
      icon = '❌';
      text = 'Model Error';
    }
    return { icon, text };
  };

  const getStatusClass = (status: string) => {
    if (status === 'Stable') return 'text-success';
    if (status === 'Observation') return 'text-warning';
    if (status === 'Critical') return 'text-danger';
    return 'text-secondary';
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '10px' }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>🏥 Patient Central Monitor</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '4px' }}>
            St. Mary's Pediatric Clinic • Live Telemetry Stream
          </p>
        </div>
      </div>

      {/* Diagnostics Grid */}
      <div className="dashboard-grid" style={{ marginTop: '24px' }}>
        <div className="card-flat diagnostic-card">
          <span className="diagnostic-icon">📊</span>
          <div className="diagnostic-info">
            <span className="diagnostic-label">Registered Infants</span>
            <span className="diagnostic-value">{babies.length} Patients</span>
          </div>
        
        </div>

      </div>

      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '14px', letterSpacing: '0.5px' }}>
        Incubator Status Cards
      </div>

      {/* Baby cards grid */}
      <div className="baby-grid">
        {babies.length === 0 ? (
          <div className="card-flat text-center w-100 py-4" style={{ gridColumn: '1 / -1', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
            No infants registered. Please enroll patients in the Babies panel.
          </div>
        ) : (
          babies.map((baby) => {
            const telemetry = getBabyTelemetry(baby);
            const isSelected = activeBaby && activeBaby.id === baby.id;

            return (
              <div
                key={baby.id}
                className={`card-flat baby-card ${isSelected ? 'active' : ''} ${
                  telemetry.cameraState === 'OFFLINE' ? 'offline-card' : ''
                } status-${telemetry.status.toLowerCase()}`}
                onClick={() => selectBaby(baby.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                  <span className="baby-card-title">👶 Baby {baby.name}</span>
                  <span className={`badge-status status-${telemetry.status.toLowerCase()}`}>{telemetry.status}</span>
                </div>

                <div className="baby-card-details">
                  <div className="baby-detail-row">
                    <span>Connection Status:</span>
                    <span
                      style={{
                        fontWeight: 600,
                        color:
                          telemetry.cameraState === 'ONLINE'
                            ? 'var(--color-success)'
                            : telemetry.cameraState === 'DEGRADED'
                            ? 'var(--color-warning)'
                            : 'var(--color-offline)',
                      }}
                    >
                      {telemetry.cameraState}
                    </span>
                  </div>
                  <div className="baby-detail-row">
                    <span>AI Classification:</span>
                    <span style={{ fontWeight: 600 }}>
                      {telemetry.gesture === 'Waiting for data...'
                        ? telemetry.gesture
                        : telemetry.gesture.toUpperCase()}
                    </span>
                  </div>
                  <div className="baby-detail-row">
                    <span>Confidence Score:</span>
                    <span style={{ fontWeight: 600 }}>
                      {telemetry.confidence !== null ? `${(telemetry.confidence * 100).toFixed(1)}%` : 'Waiting for data...'}
                    </span>
                  </div>
                  <div className="baby-detail-row">
                    <span>Last Detection:</span>
                    <span style={{ fontWeight: 600 }}>{telemetry.timestamp}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Central monitor for selected baby */}
      {activeBaby && (
        <div className="live-monitor-container">
          <div className="monitor-box">
            <div className="monitor-header">
              <div className="monitor-title">
                <span>
                  📺 Incubator Monitor:{' '}
                  <span id="current-baby-name" style={{ color: 'var(--color-primary)' }}>
                    {activeBaby.name}
                  </span>
                </span>
              </div>
              <div>
                <button
                  onClick={() => navigate(`/monitor/${activeBaby.id}`)}
                  className="btn-flat btn-flat-primary btn-sm"
                >
                  Detailed Camera Feed
                </button>
              </div>
            </div>

            {(() => {
              const live = getBabyTelemetry(activeBaby);
              const gestureDetails = getGestureDetails(live.gesture);
              return (
                <div className="monitor-grid">
                  <div className="metric-card">
                    <div className="metric-label">🤖 Current Gesture State</div>
                    <div className="metric-value">
                      {live.gesture === 'Waiting for data...'
                        ? live.gesture
                        : `${gestureDetails.icon} ${gestureDetails.text.toUpperCase()}`}
                    </div>
                  </div>

                  <div className="metric-card">
                    <div className="metric-label">📊 Model Confidence</div>
                    <div className="metric-value">
                      {live.confidence !== null ? `${(live.confidence * 100).toFixed(1)}%` : 'Waiting for data...'}
                    </div>
                  </div>

                  <div className="metric-card">
                    <div className="metric-label">❤️ Health Status</div>
                    <div className={`metric-value ${getStatusClass(live.status)}`}>
                      {live.status.toUpperCase()}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
