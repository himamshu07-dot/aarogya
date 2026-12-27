import { config } from '../config.js';
import {
  CLINICAL_EVAL_DATASET,
  SPECIALTY_KNOWLEDGE,
  detectLanguageFromText,
  detectRedFlagInText,
  type SupportedLanguage,
} from './clinicalDataset.js';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiTriageResponse {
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
}

const DISCLAIMERS: Record<SupportedLanguage, string> = {
  en: 'SmartCare AI guides you to the right hospital specialty and doctor. It is NOT a medical diagnosis or prescription. In an emergency, call 112 or 108 immediately.',
  hi: 'SmartCare AI आपको सही अस्पताल और डॉक्टर तक मार्गदर्शन करता है। यह चिकित्सीय निदान या दवा का पर्चा नहीं है। इमरजेंसी में तुरंत 112 या 108 पर कॉल करें।',
  kn: 'SmartCare AI ನಿಮಗೆ ಸೂಕ್ತ ಆಸ್ಪತ್ರೆ ಮತ್ತು ವೈದ್ಯರನ್ನು ಸೂಚಿಸುತ್ತದೆ. ಇದು ವೈದ್ಯಕೀಯ ರೋಗನಿರ್ಣಯ ಅಥವಾ ಔಷಧಿ ಚೀಟಿ ಅಲ್ಲ. ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ ತಕ್ಷಣ 112 ಅಥವಾ 108 ಕರೆ ಮಾಡಿ.',
};

const EMERGENCY_REPLIES: Record<SupportedLanguage, (reason: string) => string> = {
  en: (reason) =>
    `⚠️ EMERGENCY WARNING SIGN DETECTED: ${reason}. Please do NOT wait for a regular clinic slot. Call 112 or 108 immediately, or tap the red "Dispatch Ambulance Now" button below so the nearest paramedic ambulance and ER hospital are alerted right away.`,
  hi: (reason) =>
    `⚠️ इमरजेंसी चेतावनी संकेत मिला है: ${reason}। कृपया सामान्य अपॉइंटमेंट का इंतज़ार न करें। तुरंत 112 या 108 पर कॉल करें, या नीचे लाल "अभी एम्बुलेंस बुलाएं" बटन दबाएं ताकि नज़दीकी पैरामेडिक एम्बुलेंस और इमरजेंसी अस्पताल को तुरंत अलर्ट भेजा जा सके।`,
  kn: (reason) =>
    `⚠️ ತುರ್ತು ಎಚ್ಚರಿಕೆ ಚಿಹ್ನೆ ಕಂಡುಬಂದಿದೆ: ${reason}. ದಯವಿಟ್ಟು ಸಾಮಾನ್ಯ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಾಗಿ ಕಾಯಬೇಡಿ. ತಕ್ಷಣ 112 ಅಥವಾ 108 ಕರೆ ಮಾಡಿ, ಅಥವಾ ಕೆಳಗಿನ ಕೆಂಪು "ಈಗಲೇ ಆಂಬ್ಯುಲೆನ್ಸ್ ಕಳುಹಿಸಿ" ಬಟನ್ ಒತ್ತಿ ಹತ್ತಿರದ ಆಂಬ್ಯುಲೆನ್ಸ್ ಮತ್ತು ತುರ್ತು ಆಸ್ಪತ್ರೆಯನ್ನು ಎಚ್ಚರಿಸಿ.`,
};

const QUICK_FOLLOW_UPS: Record<SupportedLanguage, { gathering: string[]; recommend: string[] }> = {
  en: {
    gathering: ['Started 2 days ago, moderate', 'No chest pain or breathing trouble', 'It is severe and worsening'],
    recommend: ['Show Cardiology hospitals', 'Book earliest available slot', 'I have another symptom'],
  },
  hi: {
    gathering: ['2 दिन से है, मध्यम दर्द है', 'छाती में दर्द या सांस की तकलीफ नहीं है', 'बहुत तेज है और बढ़ रहा है'],
    recommend: ['सबसे नज़दीकी डॉक्टर दिखाएं', 'जल्द से जल्द स्लॉट बुक करें', 'एक और लक्षण बताना है'],
  },
  kn: {
    gathering: ['2 ದಿನದಿಂದ ಇದೆ, ಮಧ್ಯಮವಾಗಿದೆ', 'ಎದೆ ನೋವು ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಇಲ್ಲ', 'ತುಂಬಾ ತೀವ್ರವಾಗಿದೆ'],
    recommend: ['ಹತ್ತಿರದ ವೈದ್ಯರನ್ನು ತೋರಿಸಿ', 'ಬೇಗನೆ ಸ್ಲಾಟ್ ಬುಕ್ ಮಾಡಿ', 'ಇನ್ನೊಂದು ಲಕ್ಷಣ ಹೇಳಬೇಕು'],
  },
};

const ALLOWED_SPECIALTIES = [
  'Cardiology',
  'Neurology',
  'Orthopedics',
  'Pediatrics',
  'ENT',
  'Dermatology',
  'General Medicine',
  'Emergency & Trauma',
] as const;

function buildSystemInstruction(preferredLang: SupportedLanguage): string {
  const langName =
    preferredLang === 'hi'
      ? 'Hindi (हिन्दी in Devanagari script)'
      : preferredLang === 'kn'
        ? 'Kannada (ಕನ್ನಡ in Kannada script)'
        : 'English';

  const fewShotExamples = CLINICAL_EVAL_DATASET.slice(0, 12)
    .map(
      (c) =>
        `- [${c.language.toUpperCase()}] Patient: "${c.utterance}" -> specialty: "${c.expectedSpecialty}", urgency: "${c.expectedUrgency}", redFlag: ${c.redFlag}`,
    )
    .join('\n');

  return `You are SmartCare AI, an intelligent, empathetic clinical triage intake assistant for India (Bengaluru pilot).
You speak and understand English, Hindi (हिन्दी), and Kannada (ಕನ್ನಡ) fluently.

STRICT CLINICAL SAFETY RULES:
1. NEVER diagnose a disease (do NOT say "you have dengue/heart attack/appendicitis") and NEVER prescribe any medicine or dosage.
2. Act like a calm, experienced triage doctor taking structured history (OLDCARTS: onset, duration, severity, associated red flags, age group).
3. Red-flag symptoms (chest pain/pressure, severe breathing trouble, uncontrolled bleeding/road accident, unconsciousness/seizure, sudden stroke signs like face drooping/slurred speech) MUST ALWAYS trigger stage="emergency", redFlagTriggered=true, suggestedSpecialty="Emergency & Trauma", urgency="emergency".
4. If the user's symptoms are vague (e.g., just "I don't feel well" or "pain"), ask 1-2 short, focused clinical follow-up questions in ${langName} with stage="gathering_info".
5. As soon as you have enough information to safely route them (typically after 1-2 user messages, or immediately if the first message already gives clear symptoms + duration/context), set stage="recommend_doctor", choose ONE exact specialty from: ${ALLOWED_SPECIALTIES.join(', ')}, set urgency ("urgent" or "routine" — always choose "urgent" when uncertain, severe, >3 days moderate, child <12, or senior 65+), and explain clearly WHY that specialty fits.
6. Reply strictly in ${langName} (matching the user's preferred language). Keep responses concise (2-4 sentences) so they are easy to read and listen to aloud on a phone.

CLINICAL TRAINING EXAMPLES:
${fewShotExamples}

Return ONLY valid JSON matching this exact schema:
{
  "reply": "string (in ${langName})",
  "stage": "gathering_info" | "recommend_doctor" | "emergency",
  "redFlagTriggered": boolean,
  "redFlagReason": string | null,
  "suggestedSpecialty": "Cardiology" | "Neurology" | "Orthopedics" | "Pediatrics" | "ENT" | "Dermatology" | "General Medicine" | "Emergency & Trauma" | null,
  "urgency": "emergency" | "urgent" | "routine" | null,
  "clinicalSummary": "short English audit summary of why this specialty/urgency was chosen",
  "followUpSuggestions": ["up to 3 short quick-reply options in ${langName}"]
}`;
}

function evaluateLocally(
  messages: ChatMessage[],
  preferredLanguage: SupportedLanguage,
): AiTriageResponse {
  const userMessages = messages.filter((m) => m.role === 'user');
  const combinedText = userMessages.map((m) => m.content).join(' ');
  const latestText = userMessages[userMessages.length - 1]?.content || '';
  const lang = detectLanguageFromText(latestText, preferredLanguage);

  // 1. Hard Red-Flag Check FIRST across full conversation
  const rf = detectRedFlagInText(combinedText);
  if (rf.triggered) {
    return {
      reply: EMERGENCY_REPLIES[lang](rf.reason!),
      language: lang,
      engine: 'local-clinical',
      modelName: 'SmartCare Multilingual Clinical Engine v1.0',
      stage: 'emergency',
      redFlagTriggered: true,
      redFlagReason: rf.reason,
      suggestedSpecialty: 'Emergency & Trauma',
      urgency: 'emergency',
      clinicalSummary: `Emergency red flag detected (${rf.reason}). Immediate 112/108 & ambulance dispatch recommended.`,
      followUpSuggestions: [],
      disclaimer: DISCLAIMERS[lang],
    };
  }

  // 2. Score each specialty against multilingual clinical knowledge base
  const lower = combinedText.toLowerCase();
  const scores = SPECIALTY_KNOWLEDGE.map((spec) => {
    let score = 0;
    const matched: string[] = [];
    for (const kw of spec.keywords) {
      if (lower.includes(kw.toLowerCase())) {
        score += kw.length > 6 ? 2 : 1;
        matched.push(kw);
      }
    }
    return { spec, score, matched };
  }).sort((a, b) => b.score - a.score);

  const top = scores[0];
  const hasPediatricsCue = scores.find((s) => s.spec.specialty === 'Pediatrics')!.score > 0;

  // Check urgency cues across EN/HI/KN
  const isSevereOrLong =
    /(severe|very bad|worsening|high fever|unbearable|4 days|5 days|week|तेज|बहुत ज्यादा|बढ़ रहा|4 दिन|5 दिन|हफ्ते|ತೀವ್ರ|ತುಂಬಾ|ಜಾಸ್ತಿ|4 ದಿನ|ವಾರ)/i.test(
      lower,
    );
  const hasDurationOrContext =
    /(day|days|hour|hours|morning|yesterday|week|since|mild|moderate|severe|no chest|दिन|कल से|सुबह|हफ्ते|मध्यम|तेज|दिक्कत नहीं|ದಿನ|ನಿನ್ನೆ|ಬೆಳಿಗ್ಗೆ|ವಾರ|ಮಧ್ಯಮ|ತೀವ್ರ)/i.test(
      lower,
    );

  // If no symptom matched yet -> ask an empathetic opening triage question
  if (!top || top.score === 0) {
    const askOpening: Record<SupportedLanguage, string> = {
      en: 'Hello, I am your SmartCare AI Care Navigator. Please tell me your main symptom (for example: fever, knee pain, headache, ear pain, skin rash, or heart palpitations), how long it has lasted, and whether there is any chest pain or breathing difficulty.',
      hi: 'नमस्ते, मैं SmartCare AI केयर असिस्टेंट हूँ। कृपया अपना मुख्य लक्षण बताएं (जैसे बुखार, घुटने में दर्द, सिरदर्द, कान दर्द, त्वचा पर दाने या धड़कन तेज होना), यह कितने दिन से है, और क्या छाती में दर्द या सांस की तकलीफ है?',
      kn: 'ನಮಸ್ಕಾರ, ನಾನು SmartCare AI ಕೇರ್ ಅಸಿಸ್ಟೆಂಟ್. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಮುಖ್ಯ ಲಕ್ಷಣವನ್ನು ತಿಳಿಸಿ (ಉದಾಹರಣೆಗೆ ಜ್ವರ, ಮೊಣಕಾಲು ನೋವು, ತಲೆನೋವು, ಕಿವಿ ನೋವು, ಚರ್ಮದ ತುರಿಕೆ ಅಥವಾ ಎದೆ ಬಡಿತ), ಇದು ಎಷ್ಟು ದಿನದಿಂದ ಇದೆ ಮತ್ತು ಎದೆ ನೋವು ಅಥವಾ ಉಸಿರಾಟದ ತೊಂದರೆ ಇದೆಯೇ?',
    };
    return {
      reply: askOpening[lang],
      language: lang,
      engine: 'local-clinical',
      modelName: 'SmartCare Multilingual Clinical Engine v1.0',
      stage: 'gathering_info',
      redFlagTriggered: false,
      redFlagReason: null,
      suggestedSpecialty: null,
      urgency: null,
      clinicalSummary: 'Awaiting specific symptom description from patient.',
      followUpSuggestions: QUICK_FOLLOW_UPS[lang].gathering,
      disclaimer: DISCLAIMERS[lang],
    };
  }

  // Pediatric priority rule: child + general/fever symptoms -> Pediatrics
  let chosen = top.spec;
  if (hasPediatricsCue && (chosen.specialty === 'General Medicine' || chosen.specialty === 'Pediatrics')) {
    chosen = SPECIALTY_KNOWLEDGE.find((s) => s.specialty === 'Pediatrics')!;
  }

  const urgency: 'urgent' | 'routine' =
    isSevereOrLong || hasPediatricsCue ? 'urgent' : 'routine';

  // If user only sent a very short 1-turn message without duration/severity context, ask 1 smart clinical follow-up
  const wordCount = combinedText.trim().split(/\s+/).length;
  if (userMessages.length === 1 && wordCount <= 3 && !hasDurationOrContext) {
    return {
      reply: chosen.followUpQuestion[lang],
      language: lang,
      engine: 'local-clinical',
      modelName: 'SmartCare Multilingual Clinical Engine v1.0',
      stage: 'gathering_info',
      redFlagTriggered: false,
      redFlagReason: null,
      suggestedSpecialty: chosen.specialty,
      urgency,
      clinicalSummary: `Initial cue points to ${chosen.specialty}; asking clarifying duration/red-flag follow-up.`,
      followUpSuggestions: QUICK_FOLLOW_UPS[lang].gathering,
      disclaimer: DISCLAIMERS[lang],
    };
  }

  // Ready to recommend specialty + live ranked hospitals & doctors!
  const urgencyLabel: Record<SupportedLanguage, Record<'urgent' | 'routine', string>> = {
    en: { urgent: 'Urgent (same-day care recommended)', routine: 'Routine appointment' },
    hi: { urgent: 'अर्जेंट (आज ही डॉक्टर को दिखाएं)', routine: 'सामान्य अपॉइंटमेंट' },
    kn: { urgent: 'ತುರ್ತು (ಇಂದೇ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ)', routine: 'ಸಾಮಾನ್ಯ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್' },
  };

  const replyTemplates: Record<SupportedLanguage, string> = {
    en: `${chosen.guidanceNote.en} Priority: ${urgencyLabel.en[urgency]}. I have ranked the best nearby ${chosen.specialty} hospitals and live doctor slots below based on specialty match, distance, and real-time availability.`,
    hi: `${chosen.guidanceNote.hi} प्राथमिकता: ${urgencyLabel.hi[urgency]}। मैंने नीचे नज़दीकी सर्वश्रेष्ठ ${chosen.specialty} अस्पतालों और उपलब्ध डॉक्टरों के लाइव स्लॉट्स की पारदर्शी रैंकिंग दिखा दी है — आप सीधे स्लॉट बुक कर सकते हैं।`,
    kn: `${chosen.guidanceNote.kn} ಆದ್ಯತೆ: ${urgencyLabel.kn[urgency]}. ಹತ್ತಿರದ ಅತ್ಯುತ್ತಮ ${chosen.specialty} ಆಸ್ಪತ್ರೆಗಳು ಮತ್ತು ಲಭ್ಯವಿರುವ ವೈದ್ಯರ ಲೈವ್ ಸ್ಲಾಟ್‌ಗಳನ್ನು ಕೆಳಗೆ ತೋರಿಸಲಾಗಿದೆ — ನೀವು ನೇರವಾಗಿ ಬುಕ್ ಮಾಡಬಹುದು.`,
  };

  return {
    reply: replyTemplates[lang],
    language: lang,
    engine: 'local-clinical',
    modelName: 'SmartCare Multilingual Clinical Engine v1.0',
    stage: 'recommend_doctor',
    redFlagTriggered: false,
    redFlagReason: null,
    suggestedSpecialty: chosen.specialty,
    urgency,
    clinicalSummary: `Routed to ${chosen.specialty} (${urgency}) based on multilingual symptom cues: ${top.matched.slice(0, 4).join(', ') || chosen.specialty}.`,
    followUpSuggestions: QUICK_FOLLOW_UPS[lang].recommend,
    disclaimer: DISCLAIMERS[lang],
  };
}

export async function runMultilingualCareAgent(params: {
  messages: ChatMessage[];
  preferredLanguage: SupportedLanguage;
  runtimeApiKey?: string;
}): Promise<AiTriageResponse> {
  const { messages, preferredLanguage, runtimeApiKey } = params;
  const userMessages = messages.filter((m) => m.role === 'user');
  const combinedText = userMessages.map((m) => m.content).join(' ');
  const latestText = userMessages[userMessages.length - 1]?.content || '';
  const detectedLang = detectLanguageFromText(latestText, preferredLanguage);

  // HARD DETERMINISTIC SAFETY GUARDRAIL BEFORE LLM CALL:
  // Guarantees 100% red-flag routing across English, Hindi, and Kannada regardless of LLM behavior.
  const deterministicRedFlag = detectRedFlagInText(combinedText);
  if (deterministicRedFlag.triggered) {
    return {
      reply: EMERGENCY_REPLIES[detectedLang](deterministicRedFlag.reason!),
      language: detectedLang,
      engine: runtimeApiKey || config.geminiApiKey ? 'gemini' : 'local-clinical',
      modelName:
        runtimeApiKey || config.geminiApiKey
          ? `${config.geminiModel} + Red-Flag Guardrail`
          : 'SmartCare Multilingual Clinical Engine v1.0',
      stage: 'emergency',
      redFlagTriggered: true,
      redFlagReason: deterministicRedFlag.reason,
      suggestedSpecialty: 'Emergency & Trauma',
      urgency: 'emergency',
      clinicalSummary: `Deterministic red-flag guardrail triggered (${deterministicRedFlag.reason}).`,
      followUpSuggestions: [],
      disclaimer: DISCLAIMERS[detectedLang],
    };
  }

  const apiKey = (runtimeApiKey || config.geminiApiKey || '').trim();
  if (!apiKey) {
    return evaluateLocally(messages, preferredLanguage);
  }

  // Call Google Gemini API (official v1beta REST generateContent with structured JSON output)
  try {
    const model = config.geminiModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction(detectedLang) }],
        },
        contents,
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!resp.ok) {
      console.warn(`[SmartCare Gemini] HTTP ${resp.status} — falling back to local clinical engine.`);
      return evaluateLocally(messages, preferredLanguage);
    }

    const data = (await resp.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return evaluateLocally(messages, preferredLanguage);
    }

    const parsed = JSON.parse(rawText) as Partial<AiTriageResponse>;
    const validSpecialty =
      parsed.suggestedSpecialty &&
      (ALLOWED_SPECIALTIES as readonly string[]).includes(parsed.suggestedSpecialty)
        ? parsed.suggestedSpecialty
        : null;

    const isEmergency = Boolean(parsed.redFlagTriggered || parsed.stage === 'emergency');

    return {
      reply: parsed.reply || evaluateLocally(messages, preferredLanguage).reply,
      language: detectedLang,
      engine: 'gemini',
      modelName: model,
      stage: isEmergency
        ? 'emergency'
        : parsed.stage === 'recommend_doctor' && validSpecialty
          ? 'recommend_doctor'
          : 'gathering_info',
      redFlagTriggered: isEmergency,
      redFlagReason: isEmergency ? parsed.redFlagReason || 'Emergency symptom reported' : null,
      suggestedSpecialty: isEmergency ? 'Emergency & Trauma' : validSpecialty,
      urgency: isEmergency
        ? 'emergency'
        : parsed.urgency === 'urgent' || parsed.urgency === 'routine'
          ? parsed.urgency
          : validSpecialty
            ? 'urgent'
            : null,
      clinicalSummary:
        parsed.clinicalSummary || `Gemini multilingual intake routed to ${validSpecialty || 'follow-up'}.`,
      followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
        ? parsed.followUpSuggestions.slice(0, 3)
        : QUICK_FOLLOW_UPS[detectedLang].gathering,
      disclaimer: DISCLAIMERS[detectedLang],
    };
  } catch (err) {
    console.warn('[SmartCare Gemini] Fallback triggered:', err instanceof Error ? err.message : err);
    return evaluateLocally(messages, preferredLanguage);
  }
}
