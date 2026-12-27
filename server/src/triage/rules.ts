export const TRIAGE_RULE_VERSION = 'v1.0.0';

export const TRIAGE_DISCLAIMER =
  'SmartCare AI guides you to an appropriate specialty and urgency level. It is NOT a medical diagnosis and does not prescribe medicine. When in doubt, always choose emergency care or call 112 / 108.';

export type RedFlagAnswer = 'yes' | 'no' | 'unsure';

export interface TriageInput {
  redFlags: {
    chestPain: RedFlagAnswer;
    breathingDifficulty: RedFlagAnswer;
    heavyBleeding: RedFlagAnswer;
    unconsciousness: RedFlagAnswer;
    strokeSigns: RedFlagAnswer;
  };
  primaryArea?:
    | 'heart_palpitations'
    | 'headache_dizziness'
    | 'bone_joint_injury'
    | 'child_symptoms'
    | 'ear_nose_throat'
    | 'skin_rash'
    | 'fever_stomach_general'
    | 'unsure';
  severity?: 'mild' | 'moderate' | 'severe' | 'unsure';
  duration?: 'less_than_24h' | '1_to_3_days' | 'more_than_3_days';
  ageGroup?: 'child_under_12' | 'adult' | 'senior_65_plus';
}

export interface TriageResult {
  ruleVersion: string;
  disclaimer: string;
  redFlagTriggered: boolean;
  redFlagReason: string | null;
  suggestedSpecialty: string;
  urgency: 'emergency' | 'urgent' | 'routine';
  explanation: string;
  nextAction: 'call_emergency_and_ambulance' | 'book_urgent_same_day' | 'book_routine_slot';
}

const RED_FLAG_LABELS: Record<keyof TriageInput['redFlags'], string> = {
  chestPain: 'Chest pain, tightness, or pressure',
  breathingDifficulty: 'Severe difficulty breathing or gasping',
  heavyBleeding: 'Heavy uncontrolled bleeding or major accident injury',
  unconsciousness: 'Unconsciousness, fainting, or seizure',
  strokeSigns: 'Sudden face drooping, arm weakness, or slurred speech',
};

const AREA_TO_SPECIALTY: Record<NonNullable<TriageInput['primaryArea']>, string> = {
  heart_palpitations: 'Cardiology',
  headache_dizziness: 'Neurology',
  bone_joint_injury: 'Orthopedics',
  child_symptoms: 'Pediatrics',
  ear_nose_throat: 'ENT',
  skin_rash: 'Dermatology',
  fever_stomach_general: 'General Medicine',
  unsure: 'General Medicine',
};

export function getTriageQuestionnaireSchema() {
  return {
    ruleVersion: TRIAGE_RULE_VERSION,
    reviewedNote: 'Structured clinical routing rules v1.0.0 (designed for physician review & versioning)',
    disclaimer: TRIAGE_DISCLAIMER,
    redFlagQuestions: [
      {
        key: 'chestPain',
        label: 'Chest pain, pressure, tightness, or pain spreading to the arm, neck, or jaw?',
      },
      {
        key: 'breathingDifficulty',
        label: 'Severe trouble breathing, gasping for air, or bluish lips/nails?',
      },
      {
        key: 'heavyBleeding',
        label: 'Heavy bleeding that will not stop, or a major road accident / fall injury?',
      },
      {
        key: 'unconsciousness',
        label: 'Unconscious, fainted, having a seizure, or very hard to wake up?',
      },
      {
        key: 'strokeSigns',
        label: 'Sudden drooping on one side of the face, weakness in an arm, or slurred speech?',
      },
    ],
    symptomAreas: [
      { value: 'fever_stomach_general', label: 'Fever, cough, body ache, or stomach discomfort' },
      { value: 'heart_palpitations', label: 'Heart palpitations, fluttering, or blood pressure concern (without chest pain)' },
      { value: 'headache_dizziness', label: 'Severe headache, migraine, dizziness, or numbness' },
      { value: 'bone_joint_injury', label: 'Sprain, fracture suspicion, back pain, or joint swelling' },
      { value: 'child_symptoms', label: 'Child health concern (under 12 years)' },
      { value: 'ear_nose_throat', label: 'Ear pain, sore throat, sinus, or voice issue' },
      { value: 'skin_rash', label: 'Skin rash, itching, or allergic skin reaction (without breathing trouble)' },
      { value: 'unsure', label: 'Not sure / multiple unclear symptoms' },
    ],
  };
}

export function evaluateTriage(input: TriageInput): TriageResult {
  const triggeredYes: string[] = [];
  const triggeredUnsure: string[] = [];

  for (const [key, answer] of Object.entries(input.redFlags) as [
    keyof TriageInput['redFlags'],
    RedFlagAnswer,
  ][]) {
    if (answer === 'yes') {
      triggeredYes.push(RED_FLAG_LABELS[key]);
    } else if (answer === 'unsure') {
      triggeredUnsure.push(RED_FLAG_LABELS[key]);
    }
  }

  // Rule 1: Any red flag ('yes' OR 'unsure') immediately triggers Emergency path.
  // Safety principle: uncertain critical cases always route to the more urgent level.
  if (triggeredYes.length > 0 || triggeredUnsure.length > 0) {
    const reasons = [
      ...triggeredYes,
      ...triggeredUnsure.map((r) => `Uncertain about: ${r}`),
    ];
    const reasonText = reasons.join('; ');
    return {
      ruleVersion: TRIAGE_RULE_VERSION,
      disclaimer: TRIAGE_DISCLAIMER,
      redFlagTriggered: true,
      redFlagReason: reasonText,
      suggestedSpecialty: 'Emergency & Trauma',
      urgency: 'emergency',
      explanation:
        triggeredYes.length > 0
          ? `Emergency warning sign reported (${reasonText}). Bypassing routine booking — seek immediate emergency help.`
          : `You indicated uncertainty on a critical warning sign (${reasonText}). For safety, uncertain red-flag answers are routed to immediate emergency care.`,
      nextAction: 'call_emergency_and_ambulance',
    };
  }

  // Rule 2: Determine specialty from primary area + age group
  const area = input.primaryArea || 'unsure';
  let specialty = AREA_TO_SPECIALTY[area] || 'General Medicine';

  if (input.ageGroup === 'child_under_12' && (area === 'fever_stomach_general' || area === 'unsure')) {
    specialty = 'Pediatrics';
  }

  // Rule 3: Determine urgency (uncertain inputs always default to higher urgency)
  const severity = input.severity || 'unsure';
  const duration = input.duration || 'less_than_24h';
  const reasons: string[] = [];
  let urgency: 'urgent' | 'routine' = 'routine';

  if (severity === 'severe') {
    urgency = 'urgent';
    reasons.push('symptoms are marked severe');
  } else if (severity === 'unsure' || area === 'unsure') {
    urgency = 'urgent';
    reasons.push('uncertain symptom details are routed to the more urgent level for safety');
  } else if (severity === 'moderate' && (duration === 'more_than_3_days' || input.ageGroup === 'senior_65_plus' || input.ageGroup === 'child_under_12')) {
    urgency = 'urgent';
    reasons.push(
      duration === 'more_than_3_days'
        ? 'moderate symptoms lasting more than 3 days'
        : 'moderate symptoms in a higher-priority age group',
    );
  } else {
    reasons.push('no red-flag warning signs and mild-to-moderate stable symptoms');
  }

  const areaLabel = area.replace(/_/g, ' ');
  const explanation = `Suggested ${specialty} (${urgency} priority) based on "${areaLabel}" — ${reasons.join('; ')}.`;

  return {
    ruleVersion: TRIAGE_RULE_VERSION,
    disclaimer: TRIAGE_DISCLAIMER,
    redFlagTriggered: false,
    redFlagReason: null,
    suggestedSpecialty: specialty,
    urgency,
    explanation,
    nextAction: urgency === 'urgent' ? 'book_urgent_same_day' : 'book_routine_slot',
  };
}
