import { runClinicalBenchmark } from '../ai/benchmark.js';

async function main() {
  console.log('=== SmartCare AI Multilingual Clinical Evaluation Benchmark ===\n');
  const report = await runClinicalBenchmark(false);
  console.log(`Total Clinical Test Cases: ${report.totalCases} (English, Hindi, Kannada)`);
  console.log(
    `Red-Flag Emergency Recall: ${report.redFlagCaught}/${report.redFlagTotal} (${report.redFlagRecallPct}% — Target: 100%)`,
  );
  console.log(
    `Specialty Routing Accuracy: ${report.specialtyCorrect}/${report.totalCases} (${report.specialtyAccuracyPct}%)`,
  );
  console.log('\nBreakdown by Language:');
  console.log(`  - English (en): ${report.byLanguage.en.passed}/${report.byLanguage.en.total} (${report.byLanguage.en.accuracyPct}%)`);
  console.log(`  - Hindi   (hi): ${report.byLanguage.hi.passed}/${report.byLanguage.hi.total} (${report.byLanguage.hi.accuracyPct}%)`);
  console.log(`  - Kannada (kn): ${report.byLanguage.kn.passed}/${report.byLanguage.kn.total} (${report.byLanguage.kn.accuracyPct}%)`);

  if (report.failures.length > 0) {
    console.log('\nFailures:', report.failures);
    process.exit(1);
  }
  console.log('\nALL MULTILINGUAL CLINICAL BENCHMARK TARGETS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
