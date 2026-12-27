import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Info,
  RotateCcw,
  ShieldAlert,
  Siren,
} from 'lucide-react';
import { api } from '../api';
import type { RedFlagAnswer, TriageResult, TriageSchema } from '../types';

interface Props {
  onEmergencyTriggered: (reason: string) => void;
  onRoutineRecommendation: (result: TriageResult) => void;
}

const DEFAULT_RED_FLAGS: Record<string, RedFlagAnswer> = {
  chestPain: 'no',
  breathingDifficulty: 'no',
  heavyBleeding: 'no',
  unconsciousness: 'no',
  strokeSigns: 'no',
};

export function TriageFlow({ onEmergencyTriggered, onRoutineRecommendation }: Props) {
  const [schema, setSchema] = useState<TriageSchema | null>(null);
  const [step, setStep] = useState<'red_flags' | 'details' | 'result'>('red_flags');
  const [redFlags, setRedFlags] = useState<Record<string, RedFlagAnswer>>(DEFAULT_RED_FLAGS);
  const [primaryArea, setPrimaryArea] = useState('fever_stomach_general');
  const [severity, setSeverity] = useState<'mild' | 'moderate' | 'severe' | 'unsure'>('moderate');
  const [duration, setDuration] = useState<'less_than_24h' | '1_to_3_days' | 'more_than_3_days'>('1_to_3_days');
  const [ageGroup, setAgeGroup] = useState<'child_under_12' | 'adult' | 'senior_65_plus'>('adult');
  const [result, setResult] = useState<TriageResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getTriageSchema().then(setSchema).catch(() => setError('Could not load questionnaire rules.'));
  }, []);

  const hasAnyRedFlagOrUnsure = Object.values(redFlags).some((v) => v === 'yes' || v === 'unsure');

  const handleRedFlagChange = async (key: string, value: RedFlagAnswer) => {
    const next = { ...redFlags, [key]: value };
    setRedFlags(next);

    // Spec: Any red-flag answer immediately triggers emergency route without waiting
    if (value === 'yes' || value === 'unsure') {
      setSubmitting(true);
      try {
        const res = await api.evaluateTriage({ redFlags: next });
        setResult(res);
        setStep('result');
        if (res.redFlagTriggered) {
          onEmergencyTriggered(res.redFlagReason || 'Red-flag symptom reported');
        }
      } catch {
        onEmergencyTriggered('Red-flag warning sign reported');
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleSubmitRoutine = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.evaluateTriage({
        redFlags,
        primaryArea,
        severity,
        duration,
        ageGroup,
      });
      setResult(res);
      setStep('result');
      if (res.redFlagTriggered) {
        onEmergencyTriggered(res.redFlagReason || 'Red-flag warning sign');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate questionnaire.');
    } finally {
      setSubmitting(false);
    }
  };

  const reset = () => {
    setRedFlags(DEFAULT_RED_FLAGS);
    setResult(null);
    setStep('red_flags');
    setError(null);
  };

  return (
    <div className="space-y-4">
      {/* Medical safety disclaimer */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <p className="font-semibold">Non-Diagnostic Symptom Guide (Not a Medical Diagnosis)</p>
          <p className="mt-0.5 text-xs text-amber-900">
            {schema?.disclaimer ||
              'Fixed branching questions suggest a specialty and urgency level — never a disease name or medicine. Uncertain answers route to the more urgent level.'}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {step === 'red_flags' && schema && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                <ShieldAlert className="h-3.5 w-3.5" />
                Step 1 of 2 — Safety Check First
              </span>
              <h2 className="mt-1 text-lg font-bold text-slate-900">
                Are any of these emergency warning signs happening right now?
              </h2>
            </div>
            <span className="text-xs text-slate-500">Ruleset {schema.ruleVersion}</span>
          </div>

          <div className="mt-4 space-y-3">
            {schema.redFlagQuestions.map((q) => (
              <div
                key={q.key}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center"
              >
                <p className="text-sm font-medium text-slate-800">{q.label}</p>
                <div className="flex shrink-0 gap-2">
                  {(['no', 'yes', 'unsure'] as RedFlagAnswer[]).map((ans) => {
                    const active = redFlags[q.key] === ans;
                    const styles =
                      ans === 'no'
                        ? active
                          ? 'bg-[#32102F] text-white border-[#32102F]'
                          : 'bg-white text-[#1C1C19] border-[#D1C3CB] hover:bg-[#F0EDE8]'
                        : active
                          ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                          : 'bg-white text-[#B91C1C] border-[#B91C1C]/30 hover:bg-[#FEE2E2]';
                    return (
                      <button
                        key={ans}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleRedFlagChange(q.key, ans)}
                        className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-bold uppercase transition ${styles}`}
                      >
                        {ans === 'unsure' ? 'Not Sure' : ans}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#D1C3CB]/60 pt-4">
            <p className="text-xs text-[#4E444B]">
              Answering <strong>Yes</strong> or <strong>Not Sure</strong> routes straight to 112 / 108 &amp; ambulance dispatch.
            </p>
            <button
              type="button"
              disabled={hasAnyRedFlagOrUnsure || submitting}
              onClick={() => setStep('details')}
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[#32102F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#4A2545] disabled:opacity-50"
            >
              None of these — Continue
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 'details' && schema && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-800">
                <ClipboardCheck className="h-3.5 w-3.5" />
                Step 2 of 2 — Find the Right Specialty
              </span>
              <h2 className="mt-1 text-lg font-bold text-slate-900">
                Tell us briefly what kind of care is needed
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setStep('red_flags')}
              className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              ← Back to Red Flags
            </button>
          </div>

          <div className="mt-4 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-800">
                1. Main symptom area
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                {schema.symptomAreas.map((area) => (
                  <button
                    key={area.value}
                    type="button"
                    onClick={() => setPrimaryArea(area.value)}
                    className={`cursor-pointer rounded-xl border p-3 text-left text-sm transition ${
                      primaryArea === area.value
                        ? 'border-teal-600 bg-teal-50 font-semibold text-teal-900 ring-1 ring-teal-600'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {area.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  2. How severe is it?
                </label>
                <div className="space-y-1.5">
                  {[
                    { v: 'mild', l: 'Mild (manageable)' },
                    { v: 'moderate', l: 'Moderate (disruptive)' },
                    { v: 'severe', l: 'Severe (needs care today)' },
                    { v: 'unsure', l: 'Not sure (safer urgent route)' },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setSeverity(opt.v as typeof severity)}
                      className={`w-full cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                        severity === opt.v
                          ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.l}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  3. How long?
                </label>
                <div className="space-y-1.5">
                  {[
                    { v: 'less_than_24h', l: 'Started today (< 24 hours)' },
                    { v: '1_to_3_days', l: '1 to 3 days' },
                    { v: 'more_than_3_days', l: 'More than 3 days' },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setDuration(opt.v as typeof duration)}
                      className={`w-full cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                        duration === opt.v
                          ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.l}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-800">
                  4. Patient age group
                </label>
                <div className="space-y-1.5">
                  {[
                    { v: 'child_under_12', l: 'Child (under 12)' },
                    { v: 'adult', l: 'Adult (12 – 64)' },
                    { v: 'senior_65_plus', l: 'Senior (65+)' },
                  ].map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setAgeGroup(opt.v as typeof ageGroup)}
                      className={`w-full cursor-pointer rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                        ageGroup === opt.v
                          ? 'border-teal-600 bg-teal-50 text-teal-900 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.l}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex justify-end border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitRoutine}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? 'Evaluating...' : 'Get Suggested Specialty & Ranked Hospitals'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {step === 'result' && result && (
        <div
          className={`rounded-2xl border p-5 shadow-xs ${
            result.redFlagTriggered
              ? 'border-red-300 bg-red-50'
              : 'border-teal-200 bg-white'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {result.redFlagTriggered ? (
                <Siren className="mt-0.5 h-7 w-7 shrink-0 text-red-700" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-teal-700" />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${
                      result.urgency === 'emergency'
                        ? 'bg-red-700 text-white'
                        : result.urgency === 'urgent'
                          ? 'bg-amber-200 text-amber-950'
                          : 'bg-teal-100 text-teal-900'
                    }`}
                  >
                    {result.urgency} priority
                  </span>
                  <span className="text-xs text-slate-500">
                    Rule {result.ruleVersion} · Audit ID {result.triageLogId}
                  </span>
                </div>
                <h3 className="mt-1.5 text-xl font-bold text-slate-900">
                  Suggested Specialty: {result.suggestedSpecialty}
                </h3>
                <p className="mt-1 text-sm text-slate-700">{result.explanation}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={reset}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Start Over
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {result.redFlagTriggered ? (
              <button
                type="button"
                onClick={() => onEmergencyTriggered(result.redFlagReason || 'Red-flag symptom')}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-red-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-red-800"
              >
                <AlertTriangle className="h-4 w-4" />
                Open Emergency Ambulance Dispatch Now
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onRoutineRecommendation(result)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-800"
              >
                View Ranked {result.suggestedSpecialty} Hospitals
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
