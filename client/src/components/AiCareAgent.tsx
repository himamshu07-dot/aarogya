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
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  location: UserLocation;
  onSelectHospitalSpecialty: (specialty: string, triageLogId?: string) => void;
  onTriggerEmergency: (reason: string) => void;
}

export function AiCareAgent({
  language,
  onLanguageChange,
  location,
  onSelectHospitalSpecialty,
  onTriggerEmergency,
}: Props) {
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [benchmark, setBenchmark] = useState<AiBenchmarkSummary | null>(null);
  const [showBenchmark, setShowBenchmark] = useState(false);

  const [turns, setTurns] = useState<TurnItem[]>([
    {
      id: `welcome-${language}`,
      role: 'assistant',
      content: LANG_CONFIG[language].greeting,
      language,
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
    setSpeechNotice(null);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTurns([
      {
        id: `welcome-${language}-${Date.now()}`,
        role: 'assistant',
        content: LANG_CONFIG[language].greeting,
        language,
      },
    ]);
  }, [language]);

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
      // ignore
    }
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
        className="rounded-xl border border-[#D1C3CB] bg-white p-3.5 text-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 font-editorial text-sm font-semibold text-[#1C1C19]">
              <Building2 className="h-4 w-4 text-[#924A31]" />
              {h.name}
            </p>
            <p className="mt-0.5 font-semibold text-[#32102F]">{h.reasonSummary}</p>
          </div>
          <span className="rounded-full bg-[#EEDEE7] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#32102F]">
            Score {Math.round(h.score * 100)}/100
          </span>
        </div>

        {firstDoc && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F6F3EE] px-3 py-2">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-[#32102F]" />
              <div>
                <p className="font-semibold text-[#1C1C19]">{firstDoc.name}</p>
                <p className="font-mono text-[11px] tabular-nums text-[#4E444B]">
                  {firstDoc.specialty} · ₹{firstDoc.consultationFeeInr}
                  {firstDoc.nextSlot ? ` · Next ${firstDoc.nextSlot.label}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectHospitalSpecialty(firstDoc.specialty)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[#32102F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4A2545]"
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
      {/* Editorial Top Control Bar */}
      <div className="rounded-2xl border border-[#D1C3CB] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#32102F] text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-editorial text-xl font-semibold text-[#1C1C19]">
                  Multilingual AI Care Agent
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    aiStatus?.geminiConfigured
                      ? 'bg-[#ECFDF5] text-[#065F46]'
                      : 'bg-[#EEDEE7] text-[#32102F]'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  {aiStatus?.geminiConfigured
                    ? `Google Gemini (${aiStatus.model})`
                    : 'Clinical Engine + Gemini Ready'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#4E444B]">
                Speaks &amp; understands English, हिन्दी (Hindi), and ಕನ್ನಡ (Kannada) · Non-diagnostic intake
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-full border border-[#D1C3CB] bg-[#F6F3EE] p-1">
              <Languages className="ml-2 h-3.5 w-3.5 text-[#4E444B]" />
              {(['en', 'hi', 'kn'] as SupportedLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onLanguageChange(code)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                    language === code
                      ? 'bg-[#32102F] text-white'
                      : 'text-[#4E444B] hover:text-[#1C1C19]'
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
              className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                voiceOutput
                  ? 'border-[#D1C3CB] bg-[#EEDEE7] text-[#32102F]'
                  : 'border-[#D1C3CB] bg-white text-[#4E444B]'
              }`}
            >
              {voiceOutput ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              {voiceOutput ? 'Voice On' : 'Voice Muted'}
            </button>

            {benchmark && (
              <button
                type="button"
                onClick={() => setShowBenchmark((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#ECFDF5] px-3 py-1.5 font-mono text-xs font-semibold tabular-nums text-[#065F46] hover:bg-[#D2EBAE]"
              >
                <Award className="h-3.5 w-3.5" />
                Eval: {benchmark.specialtyAccuracyPct}% ({benchmark.totalCases} cases)
              </button>
            )}
          </div>
        </div>

        {showBenchmark && benchmark && (
          <div className="mt-4 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] p-3.5 text-xs text-[#065F46]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">
                Multilingual Clinical Training &amp; Evaluation Benchmark ({benchmark.totalCases} Cases)
              </p>
              <span className="font-mono font-bold tabular-nums">
                Red-Flag Recall: {benchmark.redFlagRecallPct}% ({benchmark.redFlagCaught}/
                {benchmark.redFlagTotal})
              </span>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-white px-3 py-1.5 font-mono text-[#1C1C19]">
                English: <strong>{benchmark.byLanguage.en.accuracyPct}%</strong> (
                {benchmark.byLanguage.en.passed}/{benchmark.byLanguage.en.total})
              </div>
              <div className="rounded-lg bg-white px-3 py-1.5 font-mono text-[#1C1C19]">
                हिन्दी: <strong>{benchmark.byLanguage.hi.accuracyPct}%</strong> (
                {benchmark.byLanguage.hi.passed}/{benchmark.byLanguage.hi.total})
              </div>
              <div className="rounded-lg bg-white px-3 py-1.5 font-mono text-[#1C1C19]">
                ಕನ್ನಡ: <strong>{benchmark.byLanguage.kn.accuracyPct}%</strong> (
                {benchmark.byLanguage.kn.passed}/{benchmark.byLanguage.kn.total})
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Chat Conversation Surface */}
      <div className="rounded-2xl border border-[#D1C3CB] bg-white">
        <div className="max-h-[460px] space-y-4 overflow-y-auto p-5">
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm sm:max-w-[82%] ${
                  turn.role === 'user'
                    ? 'bg-[#32102F] text-white'
                    : turn.meta?.redFlagTriggered
                      ? 'border-2 border-[#B91C1C] bg-[#FEE2E2] text-[#7F1D1D]'
                      : 'border border-[#D1C3CB]/70 bg-[#F6F3EE] text-[#1C1C19]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="whitespace-pre-wrap leading-relaxed">{turn.content}</p>
                  {turn.role === 'assistant' && (
                    <button
                      type="button"
                      title="Listen aloud"
                      onClick={() => speakText(turn.content, turn.language)}
                      className="mt-0.5 shrink-0 cursor-pointer rounded-md p-1 text-[#4E444B] hover:bg-white hover:text-[#32102F]"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {turn.meta?.redFlagTriggered && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#B91C1C]/30 pt-3">
                    <a
                      href="tel:112"
                      className="inline-flex items-center gap-1 rounded-xl bg-[#B91C1C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#991B1B]"
                    >
                      <PhoneCall className="h-3.5 w-3.5" /> Call 112
                    </a>
                    <a
                      href="tel:108"
                      className="inline-flex items-center gap-1 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#B91C1C] hover:bg-[#FCF9F4]"
                    >
                      <PhoneCall className="h-3.5 w-3.5" /> Call 108
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onTriggerEmergency(turn.meta?.redFlagReason || 'AI Emergency Red Flag')
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#7F1D1D] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
                    >
                      <Siren className="h-3.5 w-3.5" />
                      Dispatch Ambulance Now
                    </button>
                  </div>
                )}

                {turn.meta &&
                  !turn.meta.redFlagTriggered &&
                  turn.meta.suggestedSpecialty &&
                  turn.meta.recommendedHospitals.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-[#D1C3CB]/70 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase text-[#32102F]">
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
                          className="cursor-pointer text-xs font-semibold text-[#924A31] underline hover:text-[#32102F]"
                        >
                          View all ranked &amp; map →
                        </button>
                      </div>
                      {turn.meta.recommendedHospitals.map(renderHospitalCard)}
                    </div>
                  )}

                {turn.meta && turn.meta.followUpSuggestions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {turn.meta.followUpSuggestions.map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={sending}
                        onClick={() => handleSend(s)}
                        className="cursor-pointer rounded-full border border-[#D1C3CB] bg-white px-3 py-1 text-[11px] font-semibold text-[#32102F] hover:bg-[#EEDEE7]"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}

                {turn.meta && (
                  <p className="mt-2.5 flex items-center gap-1 text-[10px] text-[#4E444B]">
                    <ShieldAlert className="h-3 w-3 shrink-0 text-[#924A31]" />
                    {turn.meta.disclaimer}
                  </p>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#4E444B]">
              <Bot className="h-4 w-4 animate-bounce text-[#32102F]" />
              Analyzing symptoms &amp; checking live hospital slots...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Sample Prompts */}
        <div className="border-t border-[#D1C3CB]/60 bg-[#FCF9F4] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#4E444B]">Try asking:</span>
            {LANG_CONFIG[language].samples.map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={sending}
                onClick={() => handleSend(sample)}
                className="cursor-pointer rounded-full border border-[#D1C3CB] bg-white px-3 py-1 text-[11px] font-medium text-[#1C1C19] transition hover:border-[#32102F] hover:bg-[#EEDEE7]"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        {/* Voice Mic + Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="flex items-center gap-2 border-t border-[#D1C3CB] p-3.5"
        >
          <button
            type="button"
            onClick={toggleVoiceInput}
            title={`Speak in ${LANG_CONFIG[language].label}`}
            className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition ${
              listening
                ? 'animate-pulse border-[#B91C1C] bg-[#B91C1C] text-white'
                : 'border-[#D1C3CB] bg-[#F6F3EE] text-[#32102F] hover:bg-[#EEDEE7]'
            }`}
          >
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={LANG_CONFIG[language].placeholder}
            className="flex-1 rounded-xl border border-[#D1C3CB] bg-[#F6F3EE] px-4 py-2.5 text-sm text-[#1C1C19] focus:border-[#32102F] focus:bg-white focus:outline-none"
          />

          <button
            type="button"
            onClick={() => onLanguageChange(language)}
            title="Reset conversation"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#D1C3CB] text-[#4E444B] hover:bg-[#F0EDE8]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#32102F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            Send
          </button>
        </form>

        {speechNotice && (
          <p className="border-t border-[#D1C3CB]/60 bg-[#EEDEE7]/60 px-5 py-2 text-xs font-medium text-[#32102F]">
            {speechNotice}
          </p>
        )}
      </div>
    </div>
  );
}
