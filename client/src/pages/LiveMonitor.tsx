import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import type { Baby, GestureLog, TelemetryData } from '../types';

interface LiveMonitorProps {
  babies: Baby[];
  sensorData: { [key: number]: TelemetryData };
  onRefresh: () => void;
}

export const LiveMonitor: React.FC<LiveMonitorProps> = ({ babies, sensorData, onRefresh }) => {
  const { id } = useParams<{ id: string }>();
  const [baby, setBaby] = useState<Baby | null>(null);
  const [gestureHistory, setGestureHistory] = useState<GestureLog[]>([]);
  const [webcamUrl, setWebcamUrl] = useState('');
  const [streamError, setStreamError] = useState(false);
  const [streamLoading, setStreamLoading] = useState(true);

  // Determine which baby to monitor
  const babyId = id ? parseInt(id, 10) : (babies.length > 0 ? babies[0].id : null);
  const selectedBaby = babies.find((b) => b.id === babyId) || null;

  // Sync state monitoring and details
  useEffect(() => {
    if (selectedBaby) {
      setBaby(selectedBaby);
      setWebcamUrl(selectedBaby.incubatorIp);
      fetchHistory(selectedBaby.id);
      
      // Let the background service know this is the active baby being monitored
      fetch(`/api/babies/${selectedBaby.id}/active`, { method: 'POST' }).catch(console.error);
    }
  }, [selectedBaby, id]);

  // Fetch recent gesture logs
  const fetchHistory = async (id: number) => {
    try {
      const res = await fetch(`/api/babies/${id}/gestures?count=10`);
      if (res.ok) {
        const data = await res.json();
        setGestureHistory(data);
      }
    } catch (err) {
      console.error('Failed to fetch gesture logs', err);
    }
  };

  // Re-fetch history when the live sensor data updates (gesture changes)
  const liveData = babyId ? sensorData[babyId] : null;
  const liveGesture = liveData?.gesture;
  useEffect(() => {
    if (babyId) {
      fetchHistory(babyId);
    }
  }, [liveGesture, babyId]);

  const handleApplyUrl = async () => {
    if (!baby) return;
    try {
      const res = await fetch(`/api/babies/${baby.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: baby.name, ip: webcamUrl }),
      });

      if (res.ok) {
        alert('Webcam source updated successfully!');
        onRefresh();
        setStreamError(false);
        setStreamLoading(true);
      } else {
        const data = await res.json();
        alert(data.message || 'Failed to update webcam URL');
      }
    } catch (err) {
      alert('Connection error');
    }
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

  if (!baby) {
    return (
      <div className="card-flat text-center py-5">
        <h3 style={{ color: 'var(--text-secondary)' }}>No Patients Registered</h3>
        <p style={{ marginTop: '10px' }}>Please register a baby under the Babies page first.</p>
        <Link to="/babies" className="btn-flat btn-flat-primary btn-sm" style={{ marginTop: '16px' }}>
          Go to Babies
        </Link>
      </div>
    );
  }

  // Check if camera source is offline or invalid
  const hasValidIp = baby.incubatorIp && baby.incubatorIp !== 'localhost:5000' && baby.incubatorIp !== '127.0.0.1:5000';
  const isCameraOffline = (liveData?.cameraState || baby.cameraState) === 'OFFLINE' || streamError;

  return (
    <div>
      <div>
        <Link to="/" className="back-btn" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)', fontWeight: 600, marginBottom: '16px' }}>
          ← Back to central monitor
        </Link>
      </div>

      <div className="page-header" style={{ marginBottom: '24px' }}>
        <h1 className="page-title" style={{ margin: 0 }}>📺 Live Telemetry Console</h1>
        <span
          className="badge-status status-stable"
          style={{ backgroundColor: '#e0f2fe', color: 'var(--color-primary)', borderColor: '#bae6fd' }}
        >
          ● LIVE MONITORING
        </span>
      </div>

      <div className="layout-grid" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '24px' }}>
        {/* Left Column: Camera Feed */}
        <div className="card-flat" style={{ padding: '20px' }}>
          <div className="video-wrapper">
            {hasValidIp ? (
              <>
                {/* Fallback Connecting Panel */}
                {streamLoading && !isCameraOffline && (
                  <div className="video-error-placeholder">
                    <span style={{ fontSize: '2.5rem', marginBottom: '10px' }}>📹</span>
                    <h5 style={{ margin: 0, color: 'var(--text-primary)', fontWeight: 700 }}>Connecting to Camera Feed...</h5>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '8px', maxWidth: '320px' }}>
                      Verifying stream connection to sidecar server at <strong>{baby.incubatorIp}</strong>.
                    </p>
                  </div>
                )}

                {/* Camera Offline Warning Overlay */}
                {isCameraOffline && (
                  <div className="video-offline-overlay">
                    <span style={{ fontSize: '2.5rem', marginBottom: '10px', color: 'var(--color-offline)' }}>🔌</span>
                    <h5 style={{ margin: 0, color: 'var(--text-primary)', fontWeight: 700 }}>CAMERA OFFLINE</h5>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '8px', maxWidth: '320px' }}>
                      The camera at <strong>{baby.incubatorIp}</strong> is currently unreachable. AI inference and telemetry updates are suspended.
                    </p>
                  </div>
                )}

                {/* MJPEG Stream Image */}
                {!isCameraOffline && (
                  <img
                    src={`http://localhost:5000/video_feed?ip_cam=${encodeURIComponent(baby.incubatorIp.trim())}`}
                    alt="Webcam stream"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    onLoad={() => {
                      setStreamLoading(false);
                      setStreamError(false);
                    }}
                    onError={() => {
                      setStreamError(true);
                      setStreamLoading(false);
                    }}
                  />
                )}
              </>
            ) : (
              /* No Camera URL Configured */
              <div className="video-error-placeholder" style={{ display: 'flex' }}>
                <span style={{ fontSize: '2.5rem', marginBottom: '10px' }}>🚫</span>
                <h5 style={{ margin: 0, color: 'var(--text-secondary)', fontWeight: 700 }}>No Camera Configured</h5>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '8px', maxWidth: '320px' }}>
                  Please enter your incubator's mobile webcam URL below and click "Apply".
                </p>
              </div>
            )}
          </div>

          {/* Webcam URL inputs */}
          <div className="ip-editor">
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', minWidth: '90px' }}>
              Webcam URL:
            </span>
            <input
              type="text"
              value={webcamUrl}
              onChange={(e) => setWebcamUrl(e.target.value)}
              className="form-control-flat"
              placeholder="e.g. http://192.168.1.50:8080/video"
            />
            <button className="btn-flat btn-flat-primary btn-sm" onClick={handleApplyUrl}>
              Apply
            </button>
          </div>
        </div>

        {/* Right Column: Live Data and History */}
        <div className="card-flat" style={{ padding: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
            <span style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              👶 Infant: {baby.name}
            </span>
            <span className={`badge-status status-${(liveData?.status || baby.status).toLowerCase()}`}>
              {liveData?.status || baby.status}
            </span>
          </div>

          {/* Telemetry Metrics */}
          <div className="baby-card-details" style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingBottom: '20px', borderBottom: '1px solid var(--border-color)', marginBottom: '20px' }}>
            <div className="baby-detail-row" style={{ fontSize: '0.9rem' }}>
              <span>AI Classification:</span>
              <span style={{ fontWeight: 700, color: 'var(--color-primary)' }}>
                {(() => {
                  const gesture = liveData?.gesture || 'Waiting for data...';
                  const details = getGestureDetails(gesture);
                  return gesture === 'Waiting for data...'
                    ? gesture
                    : `${details.icon} ${details.text.toUpperCase()}`;
                })()}
              </span>
            </div>
            <div className="baby-detail-row" style={{ fontSize: '0.9rem' }}>
              <span>Model Confidence:</span>
              <span style={{ fontWeight: 700 }}>
                {liveData?.confidence !== undefined
                  ? `${(liveData.confidence * 100).toFixed(1)}%`
                  : 'Waiting for data...'}
              </span>
            </div>
            <div className="baby-detail-row" style={{ fontSize: '0.9rem' }}>
              <span>Camera Connection:</span>
              <span
                style={{
                  fontWeight: 700,
                  color:
                    (liveData?.cameraState || baby.cameraState) === 'ONLINE'
                      ? 'var(--color-success)'
                      : (liveData?.cameraState || baby.cameraState) === 'DEGRADED'
                      ? 'var(--color-warning)'
                      : 'var(--color-offline)',
                }}
              >
                {liveData?.cameraState || baby.cameraState}
              </span>
            </div>
          </div>

          {/* Gesture Logs History */}
          <h4 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '12px', color: 'var(--text-primary)' }}>
            Recent Gesture Timeline
          </h4>
          <div className="timeline-container">
            {gestureHistory.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--text-light)', fontSize: '0.85rem', fontStyle: 'italic', paddingTop: '40px' }}>
                No telemetry logs recorded.
              </div>
            ) : (
              <table className="timeline-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    <th style={{ paddingBottom: '8px' }}>Timestamp</th>
                    <th style={{ paddingBottom: '8px' }}>Gesture</th>
                  </tr>
                </thead>
                <tbody>
                  {gestureHistory.map((log, index) => {
                    const details = getGestureDetails(log.gesture);
                    return (
                      <tr key={index} style={{ borderBottom: '1px solid #f1f5f9', fontSize: '0.85rem' }}>
                        <td style={{ padding: '8px 0', color: 'var(--text-secondary)', fontWeight: 600 }}>
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </td>
                        <td style={{ padding: '8px 0', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {details.icon} {details.text.toUpperCase()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
