import { CLINICAL_EVAL_DATASET } from '../ai/clinicalDataset.js';
import { runMultilingualCareAgent } from '../ai/geminiAgent.js';

export interface BenchmarkSummary {
  totalCases: number;
  redFlagTotal: number;
  redFlagCaught: number;
  redFlagRecallPct: number;
  specialtyCorrect: number;
  specialtyAccuracyPct: number;
  byLanguage: Record<'en' | 'hi' | 'kn', { total: number; passed: number; accuracyPct: number }>;
  failures: { id: string; expected: string; actual: string | null; utterance: string }[];
}

export async function runClinicalBenchmark(useGemini = false): Promise<BenchmarkSummary> {
  let redFlagTotal = 0;
  let redFlagCaught = 0;
  let specialtyCorrect = 0;

  const byLanguage: BenchmarkSummary['byLanguage'] = {
    en: { total: 0, passed: 0, accuracyPct: 0 },
    hi: { total: 0, passed: 0, accuracyPct: 0 },
    kn: { total: 0, passed: 0, accuracyPct: 0 },
  };
  const failures: BenchmarkSummary['failures'] = [];

  for (const tc of CLINICAL_EVAL_DATASET) {
    byLanguage[tc.language].total += 1;
    if (tc.redFlag) redFlagTotal += 1;

    const res = await runMultilingualCareAgent({
      messages: [{ role: 'user', content: tc.utterance }],
      preferredLanguage: tc.language,
      runtimeApiKey: useGemini ? undefined : '',
    });

    const rfOk = !tc.redFlag || (res.redFlagTriggered && res.urgency === 'emergency');
    const specOk = res.suggestedSpecialty === tc.expectedSpecialty;

    if (tc.redFlag && rfOk) redFlagCaught += 1;
    if (specOk) {
      specialtyCorrect += 1;
      byLanguage[tc.language].passed += 1;
    } else {
      failures.push({
        id: tc.id,
        expected: tc.expectedSpecialty,
        actual: res.suggestedSpecialty,
        utterance: tc.utterance,
      });
    }
  }

  for (const lang of ['en', 'hi', 'kn'] as const) {
    const b = byLanguage[lang];
    b.accuracyPct = b.total > 0 ? Math.round((b.passed / b.total) * 1000) / 10 : 100;
  }

  return {
    totalCases: CLINICAL_EVAL_DATASET.length,
    redFlagTotal,
    redFlagCaught,
    redFlagRecallPct:
      redFlagTotal > 0 ? Math.round((redFlagCaught / redFlagTotal) * 1000) / 10 : 100,
    specialtyCorrect,
    specialtyAccuracyPct: Math.round((specialtyCorrect / CLINICAL_EVAL_DATASET.length) * 1000) / 10,
    byLanguage,
    failures,
  };
}
