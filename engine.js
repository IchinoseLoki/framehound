// Framehound uses intervals in milliseconds, in the order they appear in the log.
const Framehound = (() => {
  'use strict';
  const maxBytes = 16 * 1024 * 1024;
  const columns = ['msbetweenpresents', 'msbetweenappstart', 'frametimems', 'frametime'];
  const key = s => s.trim().toLowerCase().replace(/[ _()\[\].-]/g, '');

  // Each record must occupy a single line. Quotes may contain separators or "".
  function fields(line, sep) {
    const cells = [];
    let value = '', quoted = false, closed = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quoted) {
        if (c !== '"') value += c;
        else if (line[i + 1] === '"') { value += c; i++; }
        else { quoted = false; closed = true; }
      } else if (c === sep) {
        cells.push(value.trim()); value = ''; closed = false;
        if (cells.length > 256) return null;
      } else if (closed) {
        if (c !== ' ' && c !== '\t') return null;
      } else if (c === '"') {
        if (value.trim()) return null;
        quoted = true; value = '';
      } else value += c;
    }
    if (quoted) return null;
    cells.push(value.trim());
    return cells;
  }

  function findHeader(lines) {
    for (let i = 0; i < Math.min(40, lines.length); i++) {
      for (const sep of [',', ';', '\t']) {
        const cells = fields(lines[i], sep);
        if (!cells) continue;
        const keys = cells.map(key);
        const column = columns.find(c => keys.includes(c));
        if (!column) continue;
        if (keys.indexOf(column) !== keys.lastIndexOf(column))
          throw Error('Two columns have the same timing header. Keep one and try again.');
        const id = ['application', 'processid', 'swapchainaddress'].map(k => keys.indexOf(k)).filter(j => j >= 0);
        const time = keys.indexOf(column);
        return {i, sep, id, time, label: cells[time], size: cells.length, column};
      }
    }
    throw Error('No frame times found. Use a timing column such as MsBetweenPresents or frametime_ms. FPS alone is not enough.');
  }

  function parse(text) {
    if (typeof text !== 'string' || text.length > maxBytes) throw Error('Use a CSV file up to 16 MiB.');
    if (text.includes('\0')) throw Error('Save the file as UTF-8 CSV and try again.');
    const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/, 300042);
    if (lines.length > 300041) throw Error('Use a shorter capture of up to 300,000 rows.');
    if (lines.some(line => line.length > 65536)) throw Error('One row is too long for a frame log.');
    const h = findHeader(lines);
    const rows = lines.length - h.i - 1 - (lines[lines.length - 1] === '' ? 1 : 0);
    if (rows > 300000) throw Error('Use a shorter capture of up to 300,000 rows.');
    const streams = new Map();
    let skipped = 0;
    for (let i = h.i + 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const row = fields(lines[i], h.sep);
      if (!row || row.length !== h.size) { skipped++; continue; }
      const cell = h.sep === ',' ? row[h.time] : row[h.time].replace(',', '.');
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(cell)) { skipped++; continue; }
      const ms = Number(cell);
      if (!Number.isFinite(ms) || ms < 0.001 || ms > 3600000) { skipped++; continue; }
      const parts = h.id.map(j => row[j]);
      const stream = JSON.stringify(parts);
      if (!streams.has(stream)) {
        if (streams.size >= 512) throw Error('Too many streams. Export just the game process.');
        streams.set(stream, {name: parts.map(x => x || '?').join(' / ') || 'Single stream', times: []});
      }
      streams.get(stream).times.push(ms);
    }
    const usable = [...streams.values()].filter(s => s.times.length >= 2).sort((a, b) => b.times.length - a.times.length);
    if (!usable.length) throw Error('Need at least two positive frame times from the same stream. Check the units and delimiter.');
    return {streams: usable, skipped, singletons: streams.size - usable.length,
            metric: h.label, column: h.column, sample: false};
  }

  function analyze(times, fps = 120) {
    if (!Number.isFinite(fps) || fps < 1 || fps > 1000) throw Error('Invalid frame rate target.');
    if (times.length < 2 || times.some(x => !Number.isFinite(x) || x <= 0))
      throw Error('Frame durations must be positive finite numbers.');
    const sorted = [...times].sort((a,b) => a-b);
    const n = sorted.length;
    const tail = Math.ceil(n / 100);
    const low = 1000 * tail / sorted.slice(-tail).reduce((a,b) => a+b, 0);
    const budget = 1000 / fps;
    const marks = [], starts = new Float64Array(n);
    let total = 0, over = 0, slow = 0, worst = 0, current = null;
    for (let i = 0; i < n; i++) {
      const ms = times[i];
      starts[i] = total;
      if (ms > times[worst]) worst = i;
      if (ms > budget) over++;
      if (ms > 2 * budget) {
        slow++;
        if (!current) {
          current = {index: i, start: total, peak: ms, frames: 0, duration: 0};
          marks.push(current);
        }
        current.frames++;
        current.peak = Math.max(ms, current.peak);
        current.duration += ms;
      } else current = null;
      total += ms;
    }
    marks.sort((a,b) => b.peak - a.peak || a.index - b.index);
    return {times, starts, n, total, fps, budget, avg: 1000*n/total, low, tail,
      p99: sorted[Math.ceil(n*.99)-1], worst, over, slow, marks};
  }

  // Use the maximum within each time bucket so a single slow frame survives
  // downsampling. Both lines use the same absolute time scale.
  function peaks(run, end, width) {
    const points = new Map();
    for (let i=0; i<run.n; i++) {
      const bucket = Math.min(width-1, Math.floor(run.starts[i]*width/end));
      points.set(bucket, Math.max(points.get(bucket) || 0, run.times[i]));
    }
    return [...points];
  }

  function sample(second) {
    let seed = second ? 709 : 103;
    const rand = () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const times=[];
    const bursts=second ? [1321,3277,4922,6170] : [635,1280,2231,3128,3980,4170,4890,5312,6033,6501];
    const amplitudes=second ? [17,12,20,15] : [22,38,17,48,21,27,13,32,20,39];
    for(let i=0;i<7200;i++){
      let value=(second?7.95:7.8) + .44*Math.sin(i*.005) + .32*Math.cos(i*.018) + (rand()-.5)*(second?1.4:2.6);
      if(rand()<.014) value+=rand()*(second?4:7);
      for(let j=0;j<bursts.length;j++){
        const delta=i-bursts[j];
        if(delta>=0 && delta<8) value+=amplitudes[j]*Math.exp(-delta*.33);
      }
      times.push(Math.round(value*100)/100);
    }
    return {streams:[{times,name:'Single stream'}], skipped:0, singletons:0, metric:'frametime_ms',column:'frametimems',sample:true};
  }
  return {analyze, parse, sample, peaks, maxBytes};
})();
if (typeof module !== 'undefined') module.exports = Framehound;
