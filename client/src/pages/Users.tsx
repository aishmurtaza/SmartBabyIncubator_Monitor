import React, { useState, useEffect } from 'react';
import type { Doctor } from '../types';

export const Users: React.FC = () => {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchDoctors = async () => {
    try {
      const res = await fetch('/api/users');
      if (res.ok) {
        const data = await res.json();
        setDoctors(data);
      } else {
        console.error('Failed to load clinical accounts');
      }
    } catch (err) {
      console.error('Connection error fetching clinical accounts', err);
    }
  };

  useEffect(() => {
    fetchDoctors();
  }, []);

  const handleEnrollDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password) {
      setError('Please fill in all clinical account fields.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name }),
      });

      if (res.ok) {
        alert('Doctor account registered successfully!');
        setName('');
        setEmail('');
        setPassword('');
        fetchDoctors();
      } else {
        const data = await res.json();
        setError(data.message || 'Failed to register doctor');
      }
    } catch (err) {
      setError('Error connecting to server.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleActive = async (id: number) => {
    try {
      const res = await fetch(`/api/users/${id}/toggle`, {
        method: 'POST',
      });

      if (res.ok) {
        fetchDoctors();
      } else {
        const data = await res.json();
        alert(data.message || 'Failed to toggle doctor status');
      }
    } catch (err) {
      alert('Connection error');
    }
  };

  const handleResetPassword = async (id: number, doctorName: string) => {
    const newPassword = window.prompt(`Enter new password for ${doctorName}:`);
    if (newPassword === null) return; // User cancelled

    if (!newPassword.trim()) {
      alert('Password cannot be empty.');
      return;
    }

    try {
      const res = await fetch(`/api/users/${id}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });

      if (res.ok) {
        alert(`Password for ${doctorName} reset successfully!`);
      } else {
        const data = await res.json();
        alert(data.message || 'Failed to reset password');
      }
    } catch (err) {
      alert('Connection error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">👥 Clinical Accounts Management</h1>
        <span
          className="badge-status status-stable"
          style={{ backgroundColor: '#f1f5f9', color: 'var(--color-offline)', borderColor: '#cbd5e1' }}
        >
          ADMIN PORTAL
        </span>
      </div>

      {error && <div className="login-error" style={{ marginBottom: '24px' }}>{error}</div>}

      <div className="admin-grid">
        {/* Doctors Table List */}
        <div className="card-flat" style={{ padding: '24px' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: 0, marginBottom: '20px', color: 'var(--text-primary)' }}>
            Registered Doctors
          </h3>

          <div style={{ overflowX: 'auto' }}>
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Username / Email</th>
                  <th>Name</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {doctors.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="text-center text-muted py-4" style={{ textAlign: 'center', fontStyle: 'italic', color: 'var(--text-light)' }}>
                      No doctor accounts registered. Use the panel on the right to enroll doctors.
                    </td>
                  </tr>
                ) : (
                  doctors.map((doc) => (
                    <tr key={doc.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{doc.email}</td>
                      <td style={{ fontWeight: 600 }}>{doc.name}</td>
                      <td>
                        <span className={`badge-status ${doc.isActive ? 'status-stable' : 'status-critical'}`}>
                          {doc.isActive ? 'ACTIVE' : 'DISABLED'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '8px' }}>
                          <button
                            className="btn-flat btn-flat-secondary btn-sm"
                            onClick={() => handleResetPassword(doc.id, doc.name)}
                          >
                            Reset Password
                          </button>
                          <button
                            className={`btn-flat ${doc.isActive ? 'btn-flat-danger' : 'btn-flat-success'} btn-sm`}
                            onClick={() => handleToggleActive(doc.id)}
                          >
                            {doc.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Enroll Panel */}
        <div className="card-flat">
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: 0, marginBottom: '20px', color: 'var(--text-primary)' }}>
            Enroll New Doctor
          </h3>
          <form onSubmit={handleEnrollDoctor}>
            <div style={{ marginBottom: '18px' }}>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="form-control-flat"
                placeholder="e.g. Dr. Jane Smith"
                disabled={loading}
                required
              />
            </div>

            <div style={{ marginBottom: '18px' }}>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>
                Username / Email
              </label>
              <input
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="form-control-flat"
                placeholder="e.g. dr_jane"
                disabled={loading}
                required
              />
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>
                Initial Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="form-control-flat"
                placeholder="••••••••"
                disabled={loading}
                required
              />
            </div>

            <button type="submit" className="btn-flat btn-flat-primary w-100" disabled={loading}>
              {loading ? 'Registering...' : 'Create Doctor Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
