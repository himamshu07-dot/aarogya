export type UserRole = 'patient' | 'doctor' | 'hospital_admin' | 'ambulance_operator';

export interface PatientProfile {
  savedLandmark: string | null;
  savedLat: number | null;
  savedLng: number | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  bloodGroup: string | null;
  medicalAlerts: string | null;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  hospitalId: string | null;
  ambulanceId: string | null;
  doctorId: string | null;
  patientProfile?: PatientProfile;
}

export interface Landmark {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
}

export interface UserLocation {
  lat: number;
  lng: number;
  landmark: string;
  source: 'gps' | 'landmark' | 'pin';
}

export type RedFlagAnswer = 'yes' | 'no' | 'unsure';

export interface TriageSchema {
  ruleVersion: string;
  reviewedNote: string;
  disclaimer: string;
  redFlagQuestions: { key: string; label: string }[];
  symptomAreas: { value: string; label: string }[];
}

export interface TriageResult {
  triageLogId: string;
  ruleVersion: string;
  disclaimer: string;
  redFlagTriggered: boolean;
  redFlagReason: string | null;
  suggestedSpecialty: string;
  urgency: 'emergency' | 'urgent' | 'routine';
  explanation: string;
  nextAction: 'call_emergency_and_ambulance' | 'book_urgent_same_day' | 'book_routine_slot';
}

export interface DoctorSlot {
  slotStart: string;
  slotEnd: string;
  label: string;
  available: boolean;
}

export interface HospitalDoctor {
  id: string;
  name: string;
  qualification: string;
  specialty: string;
  consultationFeeInr: number;
  availabilityUpdatedAt: string;
  updatedMinsAgo: number;
  isStale: boolean;
  nextSlot: DoctorSlot | null;
  availableSlotCount: number;
  slots: DoctorSlot[];
}

export interface RankedHospital {
  id: string;
  name: string;
  address: string;
  area: string;
  landmark: string;
  phone: string;
  lat: number;
  lng: number;
  specialties: string[];
  emergencyCapable: boolean;
  emergencyBedsAvailable: number;
  availabilityUpdatedAt: string;
  updatedMinsAgo: number;
  isStale: boolean;
  staleWarning: string | null;
  distanceKm: number;
  estimatedTravelMins: number;
  openSlotCount: number;
  score: number;
  scoreBreakdown: {
    travelTime: number;
    openSlots: number;
    dataFreshness: number;
    weights: { travelTime: number; openSlots: number; dataFreshness: number };
  };
  reasonSummary: string;
  nextAvailableSlotLabel: string | null;
  doctors: HospitalDoctor[];
}

export interface Appointment {
  id: string;
  doctorId: string;
  doctorName: string;
  specialty: string;
  hospitalId: string;
  hospitalName: string;
  hospitalArea?: string;
  patientName: string;
  patientPhone: string;
  notes?: string | null;
  hasEncryptedNotes?: boolean;
  encryptedAtRest?: boolean;
  slotStart: string;
  slotEnd: string;
  status: 'confirmed' | 'completed' | 'cancelled';
  createdAt?: string;
}

export type AmbulanceRequestStatus =
  | 'requested'
  | 'accepted'
  | 'on_the_way'
  | 'picked_up'
  | 'arrived'
  | 'cancelled';

export interface AmbulanceRequest {
  id: string;
  status: AmbulanceRequestStatus;
  callerName: string | null;
  callerPhone: string | null;
  pickupLat: number;
  pickupLng: number;
  pickupLandmark: string;
  redFlagReason: string;
  escalationCount: number;
  rejectedAmbulanceIds: string[];
  offerExpiresAt: string | null;
  hospitalAlerted: boolean;
  hospitalAcknowledged: boolean;
  createdAt: string;
  updatedAt: string;
  ambulance: {
    id: string;
    vehicleNumber: string;
    operatorName: string;
    driverName: string;
    phone: string;
    hasParamedic: boolean;
    ambulanceType: string;
    lat: number;
    lng: number;
    distanceKm: number;
    etaMinutes: number;
  } | null;
  offeredAmbulance: {
    id: string;
    vehicleNumber: string;
    operatorName: string;
    driverName: string;
    hasParamedic: boolean;
    ambulanceType: string;
    lat: number;
    lng: number;
    distanceKm: number;
  } | null;
  destinationHospital: {
    id: string;
    name: string;
    area: string;
    phone: string;
    lat: number;
    lng: number;
    distanceKm: number;
  } | null;
  routeCoordinates?: [number, number][];
}

export interface AmbulanceUnit {
  id: string;
  vehicleNumber: string;
  operatorName: string;
  driverName: string;
  phone: string;
  hasParamedic: boolean;
  ambulanceType: string;
  baseArea: string;
  lat: number;
  lng: number;
  status: 'available' | 'busy' | 'offline';
}

export type SupportedLanguage = 'en' | 'hi' | 'kn';

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatResponse {
  triageLogId: string | null;
  reply: string;
  language: SupportedLanguage;
  engine: 'gemini' | 'local-clinical';
  modelName: string;
  stage: 'gathering_info' | 'recommend_doctor' | 'emergency';
  redFlagTriggered: boolean;
  redFlagReason: string | null;
  suggestedSpecialty: string | null;
  urgency: 'emergency' | 'urgent' | 'routine' | null;
  clinicalSummary: string;
  followUpSuggestions: string[];
  disclaimer: string;
  recommendedHospitals: RankedHospital[];
}

export interface AiStatus {
  geminiConfigured: boolean;
  model: string;
  datasetCaseCount: number;
  supportedLanguages: {
    code: SupportedLanguage;
    name: string;
    nativeName: string;
    speechLocale: string;
  }[];
}

export interface AiBenchmarkSummary {
  totalCases: number;
  redFlagTotal: number;
  redFlagCaught: number;
  redFlagRecallPct: number;
  specialtyCorrect: number;
  specialtyAccuracyPct: number;
  byLanguage: Record<SupportedLanguage, { total: number; passed: number; accuracyPct: number }>;
}
