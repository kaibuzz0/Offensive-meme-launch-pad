#!/usr/bin/env node
// QA-only: summarize browser frame samples; does not claim physical-device evidence.
import { createReadStream, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';

export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position);
  const fraction = position - lower;
  return sorted[lower] + (sorted[Math.ceil(position)] - sorted[lower]) * fraction;
}
export function summarize(records) {
  const frames = [];
  let interactionSamples = 0;
  let invalid = 0;
  let maxStall = null;
  const devices = new Set();
  for (const sample of records) {
    if (!sample || typeof sample !== 'object' || !Number.isFinite(sample.frameMs) ||
        sample.frameMs <= 0 || sample.frameMs > 60000 ||
        !['physical-android', 'emulated-mobile', 'desktop'].includes(sample.deviceClass)) {
      invalid++;
      continue;
    }
    frames.push(sample.frameMs);
    devices.add(sample.deviceClass);
    if (Number.isFinite(sample.interactionStallMs) && sample.interactionStallMs >= 0) {
      interactionSamples++;
      maxStall = maxStall === null ? sample.interactionStallMs : Math.max(maxStall, sample.interactionStallMs);
    }
  }
  // Sort once: three percentile calls previously copied and sorted the full recording independently.
  // Frame values are owned by this summary; sort in place to avoid a second large recording buffer.
  frames.sort((a, b) => a - b);
  const sortedFrames = frames;
  const quantile = p => {
    if (!sortedFrames.length) return null;
    const position = (sortedFrames.length - 1) * p;
    const lower = Math.floor(position);
    const fraction = position - lower;
    return sortedFrames[lower] + (sortedFrames[Math.ceil(position)] - sortedFrames[lower]) * fraction;
  };
  const p95 = quantile(.95);
  // A handful of frames cannot establish a representative percentile.
  const minimumFrameSamples = 120;
  return {
    samples: frames.length, invalid, interactionSamples, deviceClasses: [...devices].sort(),
    frameMs: { p50: quantile(.5), p95, p99: quantile(.99) },
    maxInteractionStallMs: maxStall,
    provisionalBudgets: { frameP95Ms: 33.3, interactionStallMs: 200, minimumFrameSamples },
    budgetResult: !frames.length ? 'no-evidence' :
      (invalid || frames.length < minimumFrameSamples || interactionSamples !== frames.length || devices.size !== 1 ? 'incomplete-evidence' :
      (p95 <= 33.3 && maxStall <= 200 ? 'within-provisional-budget' : 'exceeds-provisional-budget')),
    note: 'Only measures supplied samples; deviceClass is self-reported, not hardware-attested. Fewer than 120 frames, missing interaction stalls, invalid samples or mixed device classes cannot yield a pass. No Android hardware, GPU memory, download size, or real gameplay is inferred.'
  };
}
async function mainJsonl() {
  const filename = process.argv[2];
  if (!filename) throw new Error('Usage: node scripts/qa-frame-budget.mjs samples.jsonl');
  // Read incrementally to avoid simultaneously retaining the complete text and split lines.
  // Percentile calculation still retains parsed samples until summarization.
  const records = [];
  let lineNumber = 0;
  const reader = createInterface({ input: createReadStream(filename, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of reader) {
    lineNumber++;
    if (!line.trim()) continue;
    try { records.push(JSON.parse(line)); }
    catch { throw new Error(`Invalid JSON at line ${lineNumber}`); }
  }
  const result = summarize(records);
  console.log(JSON.stringify(result, null, 2));
  if (!result.samples) process.exitCode = 2;
  else if (result.budgetResult !== 'within-provisional-budget') process.exitCode = 1;
}

// Preserve the independent provenance-aware JSON capture interface from PR #225.
function mainCapture() {
  const path=process.argv[2];
  if (!path) { console.error('Usage: node scripts/qa-frame-budget.mjs <measurement.json>'); process.exit(2); }
  let data;
  try { data=JSON.parse(readFileSync(path,'utf8')); }
  catch(error) { console.error('Cannot read measurement:',error.message); process.exit(2); }
  const frames=data.frameIntervalsMs;
  const finiteNonnegative=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  if (!Array.isArray(frames)||frames.length<120||!frames.every(n=>finiteNonnegative(n)&&n>0)) {
   console.error('Expected >=120 positive finite frame intervals in frameIntervalsMs; no result inferred.');
   process.exit(2);
  }
  for (const field of ['source','device','renderer','route']) {
   if (typeof data[field]!=='string'||!data[field].trim()) {
    console.error('Missing measurement provenance:',field);process.exit(2);
   }
  }
  if (data.source!=='physical-android'&&data.source!=='emulated-chromium'&&data.source!=='desktop') {
   console.error('source must distinguish physical-android, emulated-chromium, desktop');process.exit(2);
  }
  for(const field of ['startupMs','transferBytes']) {
   if(data[field]!==undefined&&!finiteNonnegative(data[field])) {console.error('Invalid',field);process.exit(2);}
  }
  if(data.longTasksMs!==undefined&&(!Array.isArray(data.longTasksMs)||!data.longTasksMs.every(finiteNonnegative))) {
   console.error('Invalid longTasksMs');process.exit(2);
  }
  const sorted=[...frames].sort((a,b)=>a-b);
  const percentile=p=>sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)];
  const sum=frames.reduce((a,b)=>a+b,0);
  const result={
   provenance:{source:data.source,device:data.device,renderer:data.renderer,route:data.route,commit:data.commit??null},
   frames:frames.length,durationSeconds:sum/1000,
   fpsMean:1000*frames.length/sum,
   frameMs:{p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:sorted.at(-1)},
   stallsOver100Ms:frames.filter(n=>n>100).length,
   startupMs:data.startupMs??null,transferBytes:data.transferBytes??null,
   longTaskCount:data.longTasksMs?.length??null,
   longTaskMaxMs:data.longTasksMs?.length?data.longTasksMs.reduce((max,n)=>Math.max(max,n),0):null
  };
  console.log(JSON.stringify(result,null,2));
  // Diagnostic only: thresholds are provisional, not measured release budgets.
  if(process.argv.includes('--gate')) {
   // A missing measurement is not a passing release gate. Diagnostics may omit it.
   for (const field of ['startupMs','transferBytes']) {
    if (data[field]===undefined || data[field]===null) {
     console.error('Gate requires measured field:',field);
     process.exitCode=2;
    }
   }
   if (process.exitCode===2) process.exit();
   const fail=result.frameMs.p95>50||result.stallsOver100Ms>0||(result.startupMs!==null&&result.startupMs>10000);
   if(fail) {console.error('Provisional mobile frame/startup budget exceeded.');process.exitCode=1;}
  }
  
}

// Both historical CLIs are supported. Importing this module never executes either CLI.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const filename = process.argv[2];
  if (!filename || process.argv.includes('--gate') || /\.json$/i.test(filename)) mainCapture();
  else mainJsonl().catch(error => { console.error(error.message); process.exitCode = 2; });
}
