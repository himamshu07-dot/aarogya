import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bot,
  Building2,
  Languages,
  Mic,
  MicOff,
  PhoneCall,
  RotateCcw,
  Send,
  ShieldAlert,
  Siren,
  Sparkles,
  Stethoscope,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../api';
import type {
  AiBenchmarkSummary,
  AiChatMessage,
  AiChatResponse,
  AiStatus,
  RankedHospital,
  SupportedLanguage,
  UserLocation,
} from '../types';

interface TurnItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: SupportedLanguage;
  meta?: AiChatResponse;
}

const LANG_CONFIG: Record<
  SupportedLanguage,
  {
    label: string;
    locale: string;
    greeting: string;
    placeholder: string;
    samples: string[];
  }
> = {
  en: {
    label: 'English',
    locale: 'en-IN',
    greeting:
      'Hello! I am the SmartCare AI Care Navigator. Speak or type your symptoms in English, Hindi, or Kannada — I will ask focused doctor-style intake questions and suggest the best nearby hospital and doctor.',
    placeholder: 'Describe symptoms or tap the mic (e.g., fever for 2 days, knee pain)...',
    samples: [
      'I have mild heart palpitations and high blood pressure for 2 days, no chest pain',
      'My 4 year old child has fever and cough since yesterday',
      'I twisted my ankle and have knee pain for 2 days',
    ],
  },
  hi: {
    label: 'हिन्दी (Hindi)',
    locale: 'hi-IN',
    greeting:
      'नमस्ते! मैं SmartCare AI केयर नेविगेटर हूँ। आप हिन्दी, अंग्रेज़ी या कन्नड़ में बोलकर या लिखकर अपने लक्षण बता सकते हैं — मैं डॉक्टर की तरह ज़रूरी सवाल पूछकर सही अस्पताल और डॉक्टर सुझाऊँगा।',
    placeholder: 'अपने लक्षण लिखें या माइक दबाएं (जैसे: बुखार, घुटने में दर्द, धड़कन तेज)...',
    samples: [
      'पिछले दो दिन से दिल की धड़कन तेज चल रही है और बीपी हाई है',
      'मेरे छोटे बच्चे को कल से बुखार और खांसी है',
      'दो दिन से कान में दर्द और गले में खराश है',
    ],
  },
  kn: {
    label: 'ಕನ್ನಡ (Kannada)',
    locale: 'kn-IN',
    greeting:
      'ನಮಸ್ಕಾರ! ನಾನು SmartCare AI ಕೇರ್ ನ್ಯಾವಿಗೇಟರ್. ನೀವು ಕನ್ನಡ, ಹಿಂದಿ ಅಥವಾ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ ನಿಮ್ಮ ಲಕ್ಷಣಗಳನ್ನು ತಿಳಿಸಿ — ನಾನು ವೈದ್ಯರಂತೆ ಪ್ರಶ್ನೆ ಕೇಳಿ ಸೂಕ್ತ ಆಸ್ಪತ್ರೆ ಮತ್ತು ವೈದ್ಯರನ್ನು ಸೂಚಿಸುತ್ತೇನೆ.',
    placeholder: 'ನಿಮ್ಮ ಲಕ್ಷಣಗಳನ್ನು ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮೈಕ್ ಒತ್ತಿ (ಉದಾ: ಜ್ವರ, ಮೊಣಕಾಲು ನೋವು)...',
    samples: [
      'ಎರಡು ದಿನದಿಂದ ಎದೆ ಬಡಿತ ಜಾಸ್ತಿ ಇದೆ ಮತ್ತು ರಕ್ತದೊತ್ತಡ ಹೆಚ್ಚಾಗಿದೆ',
      'ನನ್ನ ಚಿಕ್ಕ ಮಗುವಿಗೆ ನಿನ್ನೆಯಿಂದ ಜ್ವರ ಮತ್ತು ಕೆಮ್ಮು ಇದೆ',
      'ನನಗೆ ಮೊಣಕಾಲು ನೋವು ಮತ್ತು ಬೆನ್ನು ನೋವು ಮೂರು ದಿನದಿಂದ ಇದೆ',
    ],
  },
};

interface Props {
  location: UserLocation;
  onSelectHospitalSpecialty: (specialty: string, triageLogId?: string) => void;
  onTriggerEmergency: (reason: string) => void;
}

export function AiCareAgent({
  location,
  onSelectHospitalSpecialty,
  onTriggerEmergency,
}: Props) {
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [benchmark, setBenchmark] = useState<AiBenchmarkSummary | null>(null);
  const [showBenchmark, setShowBenchmark] = useState(false);

  const [turns, setTurns] = useState<TurnItem[]>([
    {
      id: 'welcome-en',
      role: 'assistant',
      content: LANG_CONFIG.en.greeting,
      language: 'en',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(true);
  const [listening, setListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api.getAiStatus().then(setAiStatus).catch(() => {});
    api.getAiBenchmark().then(setBenchmark).catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [turns]);

  const speakText = (text: string, lang: SupportedLanguage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const cleaned = text.replace(/[⚠️🏥🚑]/g, '').trim();
      const utter = new SpeechSynthesisUtterance(cleaned);
      const targetLocale = LANG_CONFIG[lang].locale;
      utter.lang = targetLocale;
      const voices = window.speechSynthesis.getVoices();
      const matched =
        voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(lang));
      if (matched) utter.voice = matched;
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors on restricted browsers
    }
  };

  const handleLanguageChange = (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    setSpeechNotice(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTurns([
      {
        id: `welcome-${nextLang}-${Date.now()}`,
        role: 'assistant',
        content: LANG_CONFIG[nextLang].greeting,
        language: nextLang,
      },
    ]);
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;

    const userTurn: TurnItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      language,
    };

    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setInput('');
    setSending(true);
    setSpeechNotice(null);

    try {
      const apiMessages: AiChatMessage[] = nextTurns
        .filter((t) => !t.id.startsWith('welcome-'))
        .map((t) => ({ role: t.role, content: t.content }));

      const res = await api.sendAiChat({
        language,
        lat: location.lat,
        lng: location.lng,
        messages: apiMessages,
      });

      const assistantTurn: TurnItem = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        language: res.language,
        meta: res,
      };
      setTurns((prev) => [...prev, assistantTurn]);

      if (voiceOutput) {
        speakText(res.reply, res.language);
      }
    } catch (err) {
      setTurns((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content:
            err instanceof Error
              ? `Could not reach SmartCare AI right now (${err.message}). For urgent help, call 112 or 108.`
              : 'Network issue. For urgent help, call 112 or 108.',
          language,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null;
        onerror: ((e: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null;
        onerror: ((e: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setSpeechNotice(
        'Voice microphone is not supported in this browser (try Chrome/Edge). You can type in English, Hindi, or Kannada below.',
      );
      return;
    }

    try {
      const rec = new SR();
      rec.lang = LANG_CONFIG[language].locale;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript;
        if (transcript) {
          setInput(transcript);
          void handleSend(transcript);
        }
      };
      rec.onerror = (ev) => {
        setSpeechNotice(`Mic error (${ev.error}). You can type your symptoms instead.`);
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      setSpeechNotice(`Listening in ${LANG_CONFIG[language].label}... speak now.`);
      rec.start();
    } catch {
      setListening(false);
      setSpeechNotice('Unable to access microphone. Please type your symptoms.');
    }
  };

  const renderHospitalCard = (h: RankedHospital) => {
    const firstDoc = h.doctors[0];
    return (
      <div
        key={h.id}
        className="rounded-xl border border-teal-200 bg-white p-3 text-xs shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <Building2 className="h-4 w-4 text-teal-700" />
              {h.name}
            </p>
            <p className="mt-0.5 font-semibold text-teal-800">{h.reasonSummary}</p>
          </div>
          <span className="rounded-full bg-teal-50 px-2 py-0.5 font-bold text-teal-800 ring-1 ring-teal-200">
            Score {Math.round(h.score * 100)}/100
          </span>
        </div>

        {firstDoc && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-teal-700" />
              <div>
                <p className="font-bold text-slate-900">{firstDoc.name}</p>
                <p className="text-[11px] text-slate-600">
                  {firstDoc.specialty} · ₹{firstDoc.consultationFeeInr}
                  {firstDoc.nextSlot ? ` · Next slot ${firstDoc.nextSlot.label}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectHospitalSpecialty(firstDoc.specialty)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
            >
              Book Slot
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Control Bar: Languages + Voice + Gemini/Benchmark Status */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 className="flex flex-wrap items-center gap-2 text-base font-extrabold text-slate-900">
                SmartCare Multilingual AI Doctor Assistant
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    aiStatus?.geminiConfigured
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  {aiStatus?.geminiConfigured
                    ? `Google Gemini (${aiStatus.model})`
                    : 'Clinical Engine + Gemini Ready'}
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Speaks &amp; understands English, हिन्दी (Hindi), and ಕನ್ನಡ (Kannada) · Non-diagnostic clinical intake
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Selector */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <Languages className="ml-1.5 h-3.5 w-3.5 text-slate-500" />
              {(['en', 'hi', 'kn'] as SupportedLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLanguageChange(code)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    language === code
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {code === 'en' ? 'English' : code === 'hi' ? 'हिन्दी' : 'ಕನ್ನಡ'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setVoiceOutput((v) => !v);
                if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                }
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                voiceOutput
                  ? 'border-teal-200 bg-teal-50 text-teal-900'
                  : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {voiceOutput ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {voiceOutput ? 'Voice On' : 'Voice Muted'}
            </button>

            {benchmark && (
              <button
                type="button"
                onClick={() => setShowBenchmark((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
              >
                <Award className="h-3.5 w-3.5" />
                Eval: {benchmark.specialtyAccuracyPct}% ({benchmark.totalCases} cases)
              </button>
            )}
          </div>
        </div>

        {showBenchmark && benchmark && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">
                Multilingual Clinical Training &amp; Evaluation Benchmark ({benchmark.totalCases} Cases)
              </p>
              <span className="font-bold text-emerald-800">
                Red-Flag Recall: {benchmark.redFlagRecallPct}% ({benchmark.redFlagCaught}/
                {benchmark.redFlagTotal})
              </span>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-white px-2.5 py-1.5">
                English: <strong>{benchmark.byLanguage.en.accuracyPct}%</strong> (
                {benchmark.byLanguage.en.passed}/{benchmark.byLanguage.en.total})
              </div>
              <div className="rounded-lg bg-white px-2.5 py-1.5">
                हिन्दी (Hindi): <strong>{benchmark.byLanguage.hi.accuracyPct}%</strong> (
                {benchmark.byLanguage.hi.passed}/{benchmark.byLanguage.hi.total})
              </div>
              <div className="rounded-lg bg-white px-2.5 py-1.5">
                ಕನ್ನಡ (Kannada): <strong>{benchmark.byLanguage.kn.accuracyPct}%</strong> (
                {benchmark.byLanguage.kn.passed}/{benchmark.byLanguage.kn.total})
              </div>
            </div>
            {!aiStatus?.geminiConfigured && (
              <p className="mt-2 text-[11px] text-slate-600">
                To link live Google Gemini 2.5 Flash LLM responses, add your free{' '}
                <code>GEMINI_API_KEY</code> to <code>server/.env</code> and restart — the deterministic red-flag safety guardrail remains active in both modes.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Chat Conversation Window */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="max-h-[460px] space-y-4 overflow-y-auto p-4">
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm sm:max-w-[82%] ${
                  turn.role === 'user'
                    ? 'bg-teal-700 text-white'
                    : turn.meta?.redFlagTriggered
                      ? 'border-2 border-red-400 bg-red-50 text-red-950'
                      : 'border border-slate-200 bg-slate-50 text-slate-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="whitespace-pre-wrap leading-relaxed">{turn.content}</p>
                  {turn.role === 'assistant' && (
                    <button
                      type="button"
                      title="Listen aloud"
                      onClick={() => speakText(turn.content, turn.language)}
                      className="mt-0.5 shrink-0 cursor-pointer rounded-md p-1 text-slate-500 hover:bg-white hover:text-teal-700"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Emergency Action Card inside chat */}
                {turn.meta?.redFlagTriggered && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-red-200 pt-3">
                    <a
                      href="tel:112"
                      className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-800"
                    >
                      <PhoneCall className="h-3.5 w-3.5" /> Call 112
                    </a>
                    <a
                      href="tel:108"
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-200"
                    >
                      <PhoneCall className="h-3.5 w-3.5" /> Call 108
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onTriggerEmergency(turn.meta?.redFlagReason || 'AI Emergency Red Flag')
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-red-900 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-red-950"
                    >
                      <Siren className="h-3.5 w-3.5" />
                      Dispatch Ambulance Now
                    </button>
                  </div>
                )}

                {/* Live Recommended Hospitals & Doctors inside chat */}
                {turn.meta &&
                  !turn.meta.redFlagTriggered &&
                  turn.meta.suggestedSpecialty &&
                  turn.meta.recommendedHospitals.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold uppercase text-teal-900">
                          Recommended {turn.meta.suggestedSpecialty} Hospitals ({turn.meta.urgency})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onSelectHospitalSpecialty(
                              turn.meta!.suggestedSpecialty!,
                              turn.meta!.triageLogId || undefined,
                            )
                          }
                          className="cursor-pointer text-xs font-bold text-teal-700 underline hover:text-teal-900"
                        >
                          View all ranked &amp; map →
                        </button>
                      </div>
                      {turn.meta.recommendedHospitals.map(renderHospitalCard)}
                    </div>
                  )}

                {/* Quick follow-up chips */}
                {turn.meta && turn.meta.followUpSuggestions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {turn.meta.followUpSuggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={sending}
                        onClick={() => handleSend(s)}
                        className="cursor-pointer rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-50"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                {turn.meta && (
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
                    <ShieldAlert className="h-3 w-3 shrink-0" />
                    {turn.meta.disclaimer}
                  </p>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <Bot className="h-4 w-4 animate-bounce text-indigo-600" />
              Analyzing symptoms &amp; checking live hospital slots...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Sample Symptom Prompts for current language */}
        <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500">Try asking:</span>
            {LANG_CONFIG[language].samples.map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={sending}
                onClick={() => handleSend(sample)}
                className="cursor-pointer rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-teal-400 hover:bg-teal-50"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        {/* Input & Voice Mic Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="flex items-center gap-2 border-t border-slate-200 p-3"
        >
          <button
            type="button"
            onClick={toggleVoiceInput}
            title={`Speak in ${LANG_CONFIG[language].label}`}
            className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition ${
              listening
                ? 'animate-pulse border-red-600 bg-red-600 text-white'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-teal-50 hover:text-teal-800'
            }`}
          >
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={LANG_CONFIG[language].placeholder}
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-600 focus:outline-none"
          />

          <button
            type="button"
            onClick={() => handleLanguageChange(language)}
            title="Reset conversation"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>

        {speechNotice && (
          <p className="border-t border-slate-100 bg-indigo-50 px-4 py-1.5 text-xs font-medium text-indigo-900">
            {speechNotice}
          </p>
        )}
      </div>
    </div>
  );
}
