/**
 * npm run check-totals -- [path/to/workbook1.xlsx] [path/to/workbook2.xlsx] [--json public/data/sales.json.gz]
 *
 * Re-parses the source .xlsx workbooks, loads the converted JSON/JSON.gz dataset,
 * and prints the full Source -> JSON -> Dashboard engine -> Level totals reconciliation.
 */
import { resolve } from 'node:path';
import { checkTotals, loadJsonDataset, printReport } from './totals-check';
import { DEFAULT_INPUTS, DEFAULT_OUTPUT, readWorkbooks } from './workbooks';

function args() {
  const a = process.argv.slice(2);
  const inputs: string[] = [];
  let jsonPath = DEFAULT_OUTPUT;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === '--json' || a[i] === '-j') {
      jsonPath = a[++i];
    } else if (!a[i].startsWith('-')) {
      inputs.push(a[i]);
    }
  }
  const resolvedInputs = (inputs.length > 0 ? inputs : DEFAULT_INPUTS).map((f) => resolve(f));
  return { inputs: resolvedInputs, jsonPath: resolve(jsonPath) };
}

async function main() {
  const { inputs, jsonPath } = args();
  console.log(`Checking totals against ${inputs.length} source workbook(s):`);
  for (const input of inputs) {
    console.log(`  - ${input}`);
  }
  console.log(`JSON dataset: ${jsonPath}\n`);

  const source = await readWorkbooks(inputs);
  const json = await loadJsonDataset(jsonPath);
  const report = checkTotals(source, json);
  printReport(report);

  if (!report.ok) {
    console.error('\nTotals check FAILED — investigate before using the new data.');
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(
    e instanceof Error ? `${e.name}: ${e.message}\n${(e as { details?: string[] }).details?.join('\n') ?? ''}` : e,
  );
  process.exit(1);
});
