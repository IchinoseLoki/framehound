const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {parse, analyze, sample, peaks} = require('./engine.js');
const {render, summary} = require('./report.js');

test('handles a BOM, metadata, quotes, embedded commas and escaped quotes', () => {
  const result = parse('\uFEFFSystem,OS\r\nDemo,Linux\r\nApplication,"Frame Time (ms)"\r\n' +
    '"My ""Game"", Inc.",10.5\r\n"My ""Game"", Inc.",12.7\r\n');
  assert.deepEqual(result.streams, [{name: 'My "Game", Inc.', times: [10.5, 12.7]}]);
  assert.equal(result.skipped, 0);
});

test('separates processes and swap chains even when rows are interleaved', () => {
  const log = parse([
    'Application,ProcessID,SwapChainAddress,MsBetweenPresents,MsBetweenAppStart',
    'game,3,X,10,999', 'game,3,Y,88,999', 'game,4,X,14,999', 'game,3,X,11,999',
    'game,4,X,15,999', 'chat,7,X,19,999', 'game,4,X,16,999', 'chat,7,X,22,999'
  ].join('\n'));
  assert.deepEqual(log.streams.map(s => s.times), [[14,15,16], [10,11], [19,22]]);
  assert.equal(log.singletons, 1);
  assert.equal(log.metric, 'MsBetweenPresents');
});

test('reads semicolon and tab logs with decimal commas', () => {
  for (const sep of [';', '\t']) {
    const log = parse(['id','MsBetweenAppStart'].join(sep) + '\n1' + sep + '8,2\n2' + sep + '7,9');
    assert.deepEqual(log.streams[0].times, [8.2,7.9]);
  }
});

test('counts invalid rows and ignores blank lines', () => {
  const log = parse('fps,frametime\n1,0\n1,NaN\n1,1.0e1\n1,-1\n\n1,\n1,"bad\n1,10ms\n1,8,9\n1,.5');
  assert.equal(log.skipped, 7);
  assert.deepEqual(log.streams[0].times, [10,.5]);
});

test('rejects ambiguous headers, FPS only, binary data and unusable streams', () => {
  assert.throws(() => parse('FPS\n100\n99'), /No frame times/);
  assert.throws(() => parse('FrameTime,frame_time\n1,1'), /same timing/);
  assert.throws(() => parse('frametime_ms\n3\0'), /UTF-8/);
  assert.throws(() => parse('Application,frametime\na,10\nb,10'), /two positive/);
  assert.throws(() => parse('frametime_ms\n0\n-3\n2e500'), /two positive/);
  assert.throws(() => parse('frametime_ms\n' + '8\n'.repeat(300001)), /300,000/);
});

test('derives average FPS from total time and preserves chronological order', () => {
  const times = [5,15,10];
  const r = analyze(times, 100);
  assert.equal(r.avg, 100);
  assert.equal(r.total, 30);
  assert.deepEqual([...r.starts], [0,5,20]);
  assert.equal(r.worst, 1);
  assert.equal(r.over, 1);
  assert.deepEqual(times, [5,15,10]);
});

test('P99 uses nearest rank while 1% low averages the slowest durations', () => {
  const r = analyze([...Array(100).fill(8), 40, 60]);
  assert.equal(r.tail, 2);
  assert.equal(r.low, 20);
  assert.equal(r.p99, 40);
  const exact = analyze([...Array(99).fill(8), 50]);
  assert.equal(exact.p99, 8);
  assert.equal(exact.low, 20);
});

test('groups adjacent hitches, excludes the exact limit and sorts by peak', () => {
  const times = [10,20,21,25,20,42,9,24];
  const r = analyze(times, 100);
  assert.equal(r.slow, 4);
  assert.deepEqual(r.marks, [
    {index: 5, start: 96, peak: 42, duration: 42, frames: 1},
    {index: 2, start: 30, peak: 25, duration: 46, frames: 2},
    {index: 7, start: 147, peak: 24, duration: 24, frames: 1}
  ]);
  assert.equal(analyze(times, 30).marks.length, 0);
});

test('invalid intervals and targets fail early', () => {
  for (const bad of [NaN, Infinity, -1, 0]) {
    assert.throws(() => analyze([8, bad]));
    assert.throws(() => analyze([8, 9], bad));
  }
  assert.throws(() => analyze([12]));
  assert.throws(() => render(analyze([8,9]), analyze([8,9],60)), /same target/);
});

test('downsampling preserves a spike on a shared time axis', () => {
  const times = Array(5000).fill(7);
  times[3456] = 88;
  const r = analyze(times);
  const buckets = peaks(r, r.total * 2, 100);
  assert.equal(Math.max(...buckets.map(b => b[1])), 88);
  assert.ok(buckets.every(([t]) => t < 50));
});

test('exports contain computed metrics and leave out raw labels', () => {
  const log = parse('Application,FrameTimeMs\n<private>,8\n<private>,10');
  const a = analyze(log.streams[0].times);
  const svg = render(a);
  assert.doesNotMatch(svg, /private|script|SIMULATED DATA|Run B|NaN|Infinity|undefined/);
  assert.match(svg, /111.1/);
  assert.match(svg, /18 ms/);
  assert.match(summary(a,a), /same/);
  assert.match(summary(a,analyze([20,30])), /lower/);
});

test('the README chart is reproducible from the simulated runs', () => {
  const [a,b] = [false,true].map(which => analyze(sample(which).streams[0].times));
  assert.equal(a.marks.length, 10);
  assert.equal(b.marks.length, 4);
  assert.equal(a.marks[0].peak, 57.06);
  assert.match(summary(a,b), /67.6% higher/);
  const svg = render(a,b,true);
  assert.match(svg, /SIMULATED DATA/);
  const preview = fs.readFileSync(path.join(__dirname, 'preview.svg'), 'utf8');
  assert.equal(preview.replace(/\r?\n$/, '') === svg, true, 'Regenerate preview.svg from the demo');
});
