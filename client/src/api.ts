import type {
  AiBenchmarkSummary,
  AiChatMessage,
  AiChatResponse,
  AiStatus,
  AmbulanceRequest,
  AmbulanceUnit,
  Appointment,
  AuthUser,
  DoctorSlot,
  Landmark,
  RankedHospital,
  SupportedLanguage,
  TriageResult,
  TriageSchema,
} from './types';

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(res.status, String(data.error || `Request failed (${res.status})`), data);
  }
  return data as T;
}

export const api = {
  getLandmarks: () => request<{ landmarks: Landmark[] }>('/api/landmarks'),
  getAiStatus: () => request<AiStatus>('/api/ai/status'),
  getAiBenchmark: () => request<AiBenchmarkSummary>('/api/ai/benchmark'),
  sendAiChat: (payload: {
    language: SupportedLanguage;
    lat: number;
    lng: number;
    messages: AiChatMessage[];
  }) =>
    request<AiChatResponse>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTriageSchema: () => request<TriageSchema>('/api/triage/schema'),
  evaluateTriage: (payload: Record<string, unknown>) =>
    request<TriageResult>('/api/triage/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getHospitals: (params: { specialty?: string; lat: number; lng: number; includeStale?: boolean }) => {
    const q = new URLSearchParams();
    if (params.specialty) q.set('specialty', params.specialty);
    q.set('lat', String(params.lat));
    q.set('lng', String(params.lng));
    q.set('includeStale', String(params.includeStale ?? true));
    return request<{
      formula: string;
      paidPlacementUsed: boolean;
      hospitals: RankedHospital[];
    }>(`/api/hospitals?${q.toString()}`);
  },
  getDoctorSlots: (doctorId: string) =>
    request<{ doctorId: string; slots: DoctorSlot[] }>(`/api/doctors/${doctorId}/slots`),
  createAppointment: (payload: {
    doctorId: string;
    slotStart: string;
    patientName: string;
    patientPhone: string;
    notes?: string;
    triageLogId?: string;
    consentGiven: true;
  }) =>
    request<{ booking: Appointment }>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAppointments: (
    params: { phone?: string; hospitalId?: string; doctorId?: string },
    token?: string | null,
  ) => {
    const q = new URLSearchParams();
    if (params.phone) q.set('phone', params.phone);
    if (params.hospitalId) q.set('hospitalId', params.hospitalId);
    if (params.doctorId) q.set('doctorId', params.doctorId);
    return request<{ appointments: Appointment[] }>(`/api/appointments?${q.toString()}`, {}, token);
  },
  cancelAppointment: (id: string) =>
    request<{ ok: boolean }>(`/api/appointments/${id}/cancel`, { method: 'POST' }),
  completeAppointment: (id: string, token: string) =>
    request<{ ok: boolean }>(`/api/appointments/${id}/complete`, { method: 'POST' }, token),

  // Emergency Ambulance (zero login required to request or track)
  createAmbulanceRequest: (payload: {
    pickupLat: number;
    pickupLng: number;
    pickupLandmark: string;
    callerName?: string;
    callerPhone?: string;
    redFlagReason?: string;
    destinationHospitalId?: string;
    autoAssign?: boolean;
  }) =>
    request<{ request: AmbulanceRequest; emergencyNumbers: string[]; note: string }>(
      '/api/ambulance/requests',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),
  getAmbulanceRequest: (id: string) =>
    request<{ request: AmbulanceRequest }>(`/api/ambulance/requests/${id}`),
  listAmbulanceRequests: (params?: { ambulanceId?: string; hospitalId?: string; activeOnly?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.ambulanceId) q.set('ambulanceId', params.ambulanceId);
    if (params?.hospitalId) q.set('hospitalId', params.hospitalId);
    if (params?.activeOnly) q.set('activeOnly', 'true');
    return request<{ requests: AmbulanceRequest[] }>(`/api/ambulance/requests?${q.toString()}`);
  },
  getAmbulances: () => request<{ ambulances: AmbulanceUnit[] }>('/api/ambulances'),
  acceptAmbulanceRequest: (id: string, token: string, ambulanceId?: string) =>
    request<{ request: AmbulanceRequest }>(
      `/api/ambulance/requests/${id}/accept`,
      {
        method: 'POST',
        body: JSON.stringify(ambulanceId ? { ambulanceId } : {}),
      },
      token,
    ),
  declineAmbulanceRequest: (id: string, token: string) =>
    request<{ request: AmbulanceRequest }>(
      `/api/ambulance/requests/${id}/decline`,
      { method: 'POST' },
      token,
    ),
  updateAmbulanceStatus: (id: string, status: string, token: string) =>
    request<{ request: AmbulanceRequest }>(
      `/api/ambulance/requests/${id}/status`,
      { method: 'POST', body: JSON.stringify({ status }) },
      token,
    ),
  freeAmbulanceRequest: (id: string, token: string) =>
    request<{ request: AmbulanceRequest }>(
      `/api/ambulance/requests/${id}/free`,
      { method: 'POST' },
      token,
    ),
  cancelAmbulanceRequest: (id: string) =>
    request<{ request: AmbulanceRequest }>(`/api/ambulance/requests/${id}/cancel`, {
      method: 'POST',
    }),
  acknowledgeHospitalAlert: (id: string, token: string) =>
    request<{ request: AmbulanceRequest }>(
      `/api/ambulance/requests/${id}/acknowledge`,
      { method: 'POST' },
      token,
    ),
  refreshHospitalAvailability: (token: string, emergencyBedsAvailable?: number) =>
    request<{ ok: boolean; updatedAt: string }>(
      '/api/hospital/refresh-availability',
      {
        method: 'POST',
        body: JSON.stringify(
          emergencyBedsAvailable !== undefined ? { emergencyBedsAvailable } : {},
        ),
      },
      token,
    ),

  // Auth
  getDemoAccounts: () => request<{ accounts: AuthUser[] }>('/api/auth/demo-accounts'),
  getMe: (token: string) => request<{ user: AuthUser }>('/api/auth/me', {}, token),
  demoSwitch: (userId: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/demo-switch', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),
  login: (identifier: string, password: string) =>
    request<{ token: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  registerPatient: (payload: {
    name: string;
    phone: string;
    email: string;
    password: string;
    savedLandmark?: string;
    savedLat?: number;
    savedLng?: number;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    bloodGroup?: string;
    medicalAlerts?: string;
    consentGiven: true;
  }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/register-patient', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePatientProfile: (
    token: string,
    payload: {
      name?: string;
      phone?: string;
      savedLandmark?: string;
      savedLat?: number;
      savedLng?: number;
      emergencyContactName?: string | null;
      emergencyContactPhone?: string | null;
      bloodGroup?: string | null;
      medicalAlerts?: string | null;
    },
  ) =>
    request<{ token: string; user: AuthUser }>(
      '/api/patient/profile',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),
};
