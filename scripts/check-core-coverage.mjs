#!/usr/bin/env bun
/**
 * Per-area coverage floors for the app's core logic.
 *
 * Vitest's native `coverage.thresholds` only apply globally - there is no
 * per-glob threshold support - so the well-covered core (stores, util, the
 * wasm boundary, analysis modules, ...) is protected here instead, while the
 * global floor in vitest.config.ts covers the component-heavy remainder.
 *
 * Runs after `vitest run --coverage` (wired into the `test:coverage` npm
 * script and CI). Reads coverage/coverage-summary.json, which requires the
 * 'json-summary' reporter in vitest.config.ts.
 *
 * Floors are set slightly below current actuals so the gate is enforceable
 * on day one; raise them in the same PR as the tests that earn them.
 *
 * Plain JavaScript on purpose (no type annotations) so it runs under bun,
 * node, and CI without a transform step.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Each area: a path prefix (or exact file path, relative to the repo root),
// a display label, and per-metric minimum percentages.
const AREAS = [
  {
    path: 'src/app/stores/',
    label: 'stores',
    statements: 85,
    lines: 85,
    functions: 90,
    branches: 60,
  },
  {
    path: 'src/app/util.ts',
    label: 'util.ts',
    statements: 95,
    lines: 95,
    functions: 95,
    branches: 80,
  },
  { path: 'src/app/util/', label: 'util/', statements: 90, lines: 90, functions: 90, branches: 90 },
  {
    path: 'src/app/utils/',
    label: 'utils/',
    statements: 95,
    lines: 95,
    functions: 90,
    branches: 75,
  },
  { path: 'src/app/perf/', label: 'perf', statements: 95, lines: 95, functions: 95, branches: 80 },
  {
    path: 'src/app/maths.ts',
    label: 'maths.ts',
    statements: 95,
    lines: 95,
    functions: 95,
    branches: 70,
  },
  {
    path: 'src/app/wasmEngine.ts',
    label: 'wasmEngine.ts',
    statements: 90,
    lines: 90,
    functions: 90,
    branches: 70,
  },
  {
    path: 'src/app/wasmMath.ts',
    label: 'wasmMath.ts',
    statements: 95,
    lines: 95,
    functions: 95,
    branches: 70,
  },
  {
    path: 'src/app/analysis/',
    label: 'analysis',
    statements: 95,
    lines: 95,
    functions: 95,
    branches: 80,
  },
  {
    path: 'src/app/backtest/',
    label: 'backtest',
    statements: 90,
    lines: 90,
    functions: 95,
    branches: 80,
  },
  {
    path: 'src/app/matchup/',
    label: 'matchup',
    statements: 95,
    lines: 95,
    functions: 95,
    branches: 85,
  },
  { path: 'src/app/data/', label: 'data', statements: 95, lines: 95, functions: 95, branches: 90 },
  {
    path: 'src/app/devTiming/',
    label: 'devTiming',
    // Floors are low because the devTiming hooks are thinly tested; ratchet
    // these up as tests land, same as the global floor in vitest.config.ts.
    statements: 60,
    lines: 60,
    functions: 55,
    branches: 55,
  },
];

const METRICS = ['statements', 'lines', 'branches', 'functions'];

function main() {
  const summaryPath = resolve(process.cwd(), 'coverage/coverage-summary.json');

  let summary;
  try {
    summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
  } catch {
    console.error(
      `check-core-coverage: cannot read ${summaryPath}. Run 'vitest run --coverage' first (the 'json-summary' reporter must be enabled).`,
    );
    process.exit(1);
  }

  // coverage-summary.json keys are absolute file paths; reduce them to
  // repo-relative paths so the area prefixes match on any machine.
  const relFiles = [];
  for (const [key, value] of Object.entries(summary)) {
    if (key === 'total') {
      continue;
    }
    const srcIndex = key.indexOf('/src/');
    const rel = srcIndex === -1 ? key : key.slice(srcIndex + 1);
    relFiles.push({ rel, metrics: value });
  }

  const failures = [];
  const rows = [];

  for (const area of AREAS) {
    const files = relFiles.filter(entry => entry.rel.startsWith(area.path));
    if (files.length === 0) {
      failures.push(`${area.label}: no files matched '${area.path}' (area moved or renamed?)`);
      continue;
    }

    const cells = [];
    for (const metric of METRICS) {
      const floor = area[metric];
      if (floor === undefined) {
        continue;
      }
      let total = 0;
      let covered = 0;
      for (const entry of files) {
        const metricData = entry.metrics[metric];
        if (!metricData) {
          continue;
        }
        total += metricData.total;
        covered += metricData.covered;
      }
      const pct = total === 0 ? 100 : (100 * covered) / total;
      const ok = pct + 1e-9 >= floor;
      cells.push(`${metric.slice(0, 4)} ${pct.toFixed(1)}/${floor} ${ok ? 'ok' : 'FAIL'}`);
      if (!ok) {
        failures.push(
          `${area.label} (${area.path}): ${metric} ${pct.toFixed(2)}% < floor ${floor}%`,
        );
      }
    }
    rows.push(`  ${area.label.padEnd(14)} ${cells.join(' | ')}`);
  }

  console.log('Core coverage floors:');
  console.log(rows.join('\n'));

  if (failures.length > 0) {
    console.error('\ncheck-core-coverage: FAILED');
    for (const failure of failures) {
      console.error(`  - ${failure}`);
    }
    console.error(
      '\nEither add tests for the regressed area, or (rarely) lower a floor in scripts/check-core-coverage.mjs with justification.',
    );
    process.exit(1);
  }

  console.log('\ncheck-core-coverage: all areas at or above their floors.');
}

main();
