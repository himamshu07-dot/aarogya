# SmartCare AI

Hospital discovery, non-diagnostic symptom routing, database-guaranteed doctor booking, and emergency ambulance coordination platform (India context — Bengaluru pilot dataset).

## Core Capabilities

1. **Zero-Friction Emergency Path**: Persistent top bar with direct **112** and **108** buttons (stays visible even offline/on weak networks) and 1-tap ambulance dispatch — never blocked by login, questionnaire, or payment.
2. **Non-Diagnostic Symptom Questionnaire (`v1.0.0`)**: Fixed, versioned, logged branching questions with red-flag checks first. Any red-flag `Yes` or `Not Sure` immediately routes to emergency care; uncertain routine inputs safely escalate to higher urgency. Never diagnoses a disease or prescribes medicine.
3. **Transparent Hospital Ranking**: Filters by specialty, then scores openly with **zero paid placement**:
   ```
   Score = 0.5 × specialty match + 0.3 × proximity + 0.2 × doctor availability
   ```
   Displays plain-English ranking reasons, flags stale availability (>30 mins), and supports GPS + interactive Leaflet map pin drop + Bengaluru landmark fallbacks.
4. **PostgreSQL-Enforced Atomic Booking**: Enforces `CREATE UNIQUE INDEX one_active_booking_per_slot ON appointments (doctor_id, slot_start) WHERE status <> 'cancelled';` in embedded PostgreSQL (PGlite). Simultaneous conflicting requests receive `409 Conflict` plus the next free slot.
5. **Emergency Ambulance Coordination & Auto-Escalation**: Enforces one active request per ambulance at the database level (`one_active_request_per_ambulance`), runs `requested → accepted → on_the_way → picked_up → arrived`, auto-escalates after 30 seconds of non-acceptance, and pre-alerts the receiving hospital ER in real time via SSE.
6. **DPDP Act 2023 Privacy**: Minimal data collection, explicit booking consent, AES-256-GCM encryption for health notes at rest, and role-based access control across Patient, Hospital Admin, and Ambulance Operator portals.

## Quick Start

```bash
# 1. Start both API (http://127.0.0.1:4000) and Web App (http://127.0.0.1:5173)
npm run dev

# 2. Run automated test suite (red-flags, ranking, concurrency, privacy, escalation)
npm test

# 3. Run standalone concurrency load test (30 simultaneous bookings + dispatch race)
npm run load-test

# 4. Run 34-case multilingual (English, Hindi, Kannada) clinical evaluation benchmark
npm run eval-ai
```

## Linking Google Gemini API (Optional — Live LLM Upgrade)

The **Multilingual AI Care Agent** works immediately out of the box in English, हिन्दी (Hindi), and ಕನ್ನಡ (Kannada) with voice input/output and a deterministic clinical safety guardrail. To enable **Google Gemini 2.5 Flash** for full natural-language medical intake conversations:

1. Copy `server/.env.example` to `server/.env`.
2. Add your Google AI Studio key: `GEMINI_API_KEY=your_key_here`
3. Restart `npm run dev` — the UI badge automatically switches to **Google Gemini (gemini-2.5-flash)** while preserving the 100% deterministic red-flag guardrail.

## Demo Accounts (Password: `demo1234`)

Use **Patient Login**, the **Demo Role Switcher** in the header, or **Staff Sign In**:
- **Patient Phone Accounts** (sign in with mobile number or email, or register a new account):
  - Aarav Sharma: `+91-99001-12233` / `patient@smartcare.in` (Koramangala, Blood `O+`, ICE contact saved)
  - Kavya Nair: `+91-98450-55667` / `kavya@smartcare.in` (Indiranagar, Blood `B+`, ICE contact saved)
- **Hospital Admin (Fresh)**: `hospital@manipal.smartcare.in`
- **Hospital Admin (Stale Data Demo)**: `hospital@fortis.smartcare.in`
- **Ambulance Operator 1 (ALS Paramedic)**: `driver1@smartcare.in`
- **Ambulance Operator 2 (ALS Paramedic)**: `driver2@smartcare.in`
- **Guest Patient**: Emergency SOS, 112/108, triage, hospital discovery, and booking still work with zero login.
