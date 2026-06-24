export interface Baby {
  id: number;
  name: string;
  status: string; // Stable, Observation, Critical
  birthDate: string;
  incubatorIp: string;
  cameraState: string; // ONLINE, OFFLINE, DEGRADED
  // UI helper fields
  gesture?: string;
  confidence?: number;
  lastDetectionTime?: string;
}

export interface Alert {
  id: number;
  babyId: number;
  babyName: string;
  message: string;
  timestamp: string;
  isResolved: boolean;
  severity: string; // Critical, Warning
  acknowledgedBy?: string;
  state: string; // NEW, ACTIVE, ACKNOWLEDGED, RESOLVED
}

export interface Doctor {
  id: number;
  email: string;
  name: string;
  role: string; // Admin, Doctor
  isActive: boolean;
}

export interface GestureLog {
  gesture: string;
  timestamp: string;
}

export interface TelemetryData {
  babyId: number;
  babyName: string;
  gesture: string;
  status: string;
  cameraState: string;
  confidence: number;
  timestamp: string;
}

export interface UserSession {
  email: string;
  name: string;
  role: string;
}
