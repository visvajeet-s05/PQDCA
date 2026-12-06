import fs from 'node:fs';
import path from 'node:path';
import { runAllExperiments } from '../src/research/experiments.ts';

const report = runAllExperiments([2026, 2027, 2028, 2029, 2030]);
const outPath = path.resolve(process.cwd(), 'docs/research/experiment_results.json');
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), 'utf-8');

console.log('Experiments A-H completed and saved to', outPath);
console.log(JSON.stringify(report, null, 2));
