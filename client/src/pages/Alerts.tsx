import React, { useState } from 'react';
import type { Alert } from '../types';

interface AlertsProps {
  alerts: Alert[];
  onRefresh: () => void;
}

export const Alerts: React.FC<AlertsProps> = ({ alerts, onRefresh }) => {
  const [activeTab, setActiveTab] = useState<'active' | 'history'>('active');

  const activeAlerts = alerts.filter((a) => !a.isResolved);
  const resolvedAlerts = alerts.filter((a) => a.isResolved);

  const resolveAlert = async (id: number) => {
    try {
      const response = await fetch(`/api/alerts/${id}/resolve`, {
        method: 'POST',
      });

      if (response.ok) {
        onRefresh();
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to update alert state');
      }
    } catch (err) {
      alert('Connection error');
    }
  };

  const getSeverityClass = (severity: string) => {
    if (severity === 'Critical') return 'status-critical';
    return 'status-observation';
  };

  const getAlertStateClass = (state: string) => {
    if (state === 'ACTIVE') return 'bg-danger';
    if (state === 'ACKNOWLEDGED') return 'bg-success';
    return 'bg-warning text-dark';
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">🚨 System Alerts</h1>
      </div>

      {/* Tabs */}
      <div className="tabs-container">
        <button
          className={`tab-btn ${activeTab === 'active' ? 'active' : ''}`}
          onClick={() => setActiveTab('active')}
        >
          Active Alerts{' '}
          <span className={`pill-count ${activeAlerts.length > 0 ? 'danger' : ''}`}>
            {activeAlerts.length}
          </span>
        </button>
        <button
          className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          Resolved History{' '}
          <span className="pill-count" style={{ backgroundColor: '#e2e8f0', color: '#475569' }}>
            {resolvedAlerts.length}
          </span>
        </button>
      </div>

      {/* Tab Contents */}
      {activeTab === 'active' ? (
        <div id="active-alert-list">
          {activeAlerts.length === 0 ? (
            <div className="card-flat text-center text-muted py-5" style={{ backgroundColor: '#ffffff' }}>
              <span style={{ fontSize: '2.5rem', display: 'block', marginBottom: '16px' }}>✅</span>
              <strong style={{ color: '#0f172a', fontSize: '1.15rem' }}>All Systems Stable</strong>
              <div style={{ fontSize: '0.9rem', marginTop: '6px', color: 'var(--text-secondary)' }}>
                There are no unresolved incubator alerts at this time.
              </div>
            </div>
          ) : (
            activeAlerts.map((alert) => (
              <div
                key={alert.id}
                className={`card-flat alert-card severity-${alert.severity.toLowerCase()}`}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                    <span className={`badge-status ${getSeverityClass(alert.severity)}`}>
                      {alert.severity}
                    </span>
                    <span style={{ fontWeight: 700, color: '#0f172a' }}>Baby {alert.babyName}</span>
                    <span
                      className={`badge rounded-pill ms-2 ${getAlertStateClass(alert.state)}`}
                      style={{ fontSize: '0.7rem', padding: '3px 8px' }}
                    >
                      {alert.state}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.98rem', color: '#1e293b', marginTop: '6px' }}>
                    {alert.message}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '8px' }}>
                    Triggered: {new Date(alert.timestamp).toLocaleString()}
                  </div>
                </div>

                <div style={{ marginLeft: '20px' }}>
                  <button
                    className={`btn-flat ${
                      alert.state === 'ACKNOWLEDGED' ? 'btn-flat-success' : 'btn-flat-primary'
                    } btn-sm`}
                    onClick={() => resolveAlert(alert.id)}
                  >
                    {alert.state === 'ACKNOWLEDGED' ? 'Resolve' : 'Acknowledge'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div id="resolved-alert-list">
          {resolvedAlerts.length === 0 ? (
            <div className="card-flat text-center text-muted py-5" style={{ backgroundColor: '#ffffff' }}>
              <strong style={{ color: '#0f172a', fontSize: '1.1rem' }}>No Resolved History</strong>
              <div style={{ fontSize: '0.9rem', marginTop: '6px', color: 'var(--text-secondary)' }}>
                Resolved alerts will be archived in this section.
              </div>
            </div>
          ) : (
            resolvedAlerts.map((alert) => (
              <div
                key={alert.id}
                className="card-flat alert-card severity-resolved"
                style={{ backgroundColor: '#f8fafc' }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
                    <span
                      className="badge-status status-stable"
                      style={{ backgroundColor: '#e2e8f0', color: '#475569', borderColor: '#cbd5e1' }}
                    >
                      RESOLVED
                    </span>
                    <span style={{ fontWeight: 700, color: '#475569' }}>Baby {alert.babyName}</span>
                  </div>
                  <div style={{ fontSize: '0.95rem', color: '#475569', marginTop: '6px' }}>
                    {alert.message}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '8px' }}>
                    Triggered: {new Date(alert.timestamp).toLocaleString()}
                  </div>
                </div>

                <div className="text-end" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginLeft: '20px' }}>
                  <div style={{ fontWeight: 600 }}>Signed Off By:</div>
                  <div style={{ color: '#0f172a', fontWeight: 700, marginTop: '4px' }}>
                    👨‍⚕️ {alert.acknowledgedBy || 'Doctor'}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
