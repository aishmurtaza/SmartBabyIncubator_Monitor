import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Baby } from '../types';

interface BabiesProps {
  babies: Baby[];
  onRefresh: () => void;
}

interface EditState {
  [key: number]: {
    name: string;
    ip: string;
  };
}

export const Babies: React.FC<BabiesProps> = ({ babies, onRefresh }) => {
  const navigate = useNavigate();
  const [newName, setNewName] = useState('');
  const [newIp, setNewIp] = useState('');
  const [editStates, setEditStates] = useState<EditState>({});
  const [error, setError] = useState<string | null>(null);

  const handleAddBaby = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName) {
      setError('Baby name is required');
      return;
    }

    try {
      const response = await fetch('/api/babies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName, ip: newIp }),
      });

      const data = await response.json();
      if (response.ok) {
        setNewName('');
        setNewIp('');
        setError(null);
        onRefresh();
      } else {
        setError(data.message || 'Failed to add baby');
      }
    } catch (err) {
      setError('Connection error');
    }
  };

  const startEdit = (baby: Baby) => {
    setEditStates({
      ...editStates,
      [baby.id]: { name: baby.name, ip: baby.incubatorIp },
    });
  };

  const cancelEdit = (id: number) => {
    const copy = { ...editStates };
    delete copy[id];
    setEditStates(copy);
  };

  const handleEditChange = (id: number, field: 'name' | 'ip', value: string) => {
    setEditStates({
      ...editStates,
      [id]: {
        ...editStates[id],
        [field]: value,
      },
    });
  };

  const saveEdit = async (id: number) => {
    const edits = editStates[id];
    if (!edits.name) {
      alert('Name is required');
      return;
    }

    try {
      const response = await fetch(`/api/babies/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: edits.name, ip: edits.ip }),
      });

      if (response.ok) {
        cancelEdit(id);
        onRefresh();
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to update baby record');
      }
    } catch (err) {
      alert('Connection error');
    }
  };

  const deleteBaby = async (id: number) => {
    if (!window.confirm('Are you sure you want to delete this baby? All associated telemetry and alerts will be removed.')) {
      return;
    }

    try {
      const response = await fetch(`/api/babies/${id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        onRefresh();
      } else {
        const data = await response.json();
        alert(data.message || 'Failed to delete baby record');
      }
    } catch (err) {
      alert('Connection error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">👶 Baby Records</h1>
      </div>

      {error && <div className="login-error" style={{ marginBottom: '20px' }}>{error}</div>}

      <div id="list">
        {babies.length === 0 ? (
          <div className="card-flat text-center text-muted py-4" style={{ fontStyle: 'italic' }}>
            No infants registered. Please enroll patients using the form below.
          </div>
        ) : (
          babies.map((baby) => {
            const isEditing = !!editStates[baby.id];
            const edits = editStates[baby.id];

            return (
              <div
                key={baby.id}
                className="card-flat"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderLeft: '4px solid var(--border-color)',
                  padding: '16px 20px',
                }}
              >
                <div className="name-container" style={{ flexGrow: 1 }}>
                  {isEditing ? (
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <input
                        type="text"
                        value={edits.name}
                        onChange={(e) => handleEditChange(baby.id, 'name', e.target.value)}
                        className="form-control-flat"
                        style={{ width: '180px', display: 'inline-block', padding: '6px 12px' }}
                        placeholder="Baby Name"
                      />
                      <input
                        type="text"
                        value={edits.ip}
                        onChange={(e) => handleEditChange(baby.id, 'ip', e.target.value)}
                        className="form-control-flat"
                        style={{ width: '220px', display: 'inline-block', padding: '6px 12px' }}
                        placeholder="IP Camera Source"
                      />
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '1.1rem', fontWeight: 700 }}>{baby.name}</span>
                        <span className={`badge-status status-${baby.status.toLowerCase()}`}>{baby.status}</span>
                      </div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                        IP Camera: <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{baby.incubatorIp}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '8px', marginLeft: '16px' }}>
                  {isEditing ? (
                    <>
                      <button className="btn-flat btn-flat-success btn-sm" onClick={() => saveEdit(baby.id)}>
                        Save
                      </button>
                      <button className="btn-flat btn-flat-secondary btn-sm" onClick={() => cancelEdit(baby.id)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="btn-flat btn-flat-secondary btn-sm" onClick={() => startEdit(baby)}>
                        Edit
                      </button>
                      <button className="btn-flat btn-flat-danger btn-sm" onClick={() => deleteBaby(baby.id)}>
                        Delete
                      </button>
                      <button className="btn-flat btn-flat-primary btn-sm" onClick={() => navigate(`/monitor/${baby.id}`)}>
                        Monitor
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add New Baby Form */}
      <div className="card-flat" style={{ marginTop: '32px' }}>
        <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 0, marginBottom: '20px', color: 'var(--text-primary)' }}>
          Enroll New Baby
        </h3>
        <form onSubmit={handleAddBaby}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '16px', alignItems: 'end' }}>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>
                Infant Name
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="form-control-flat"
                placeholder="e.g. Liam"
                required
              />
            </div>
            <div>
              <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', marginBottom: '6px', display: 'block' }}>
                IP Camera URL / Source
              </label>
              <input
                type="text"
                value={newIp}
                onChange={(e) => setNewIp(e.target.value)}
                className="form-control-flat"
                placeholder="e.g. localhost:5000 or 192.168.1.50:8080"
              />
            </div>
            <button type="submit" className="btn-flat btn-flat-primary" style={{ padding: '12px 24px' }}>
              + Add Baby
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
