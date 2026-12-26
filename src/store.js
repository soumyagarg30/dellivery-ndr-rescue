const fs = require('node:fs');
const path = require('node:path');

const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const statePath = path.join(dataDir, 'state.json');
const state = { conversations: {}, optOuts: {}, timelines: {}, writeReservations: {} };

function load() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(statePath)) return;
  const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  Object.assign(state, saved);
}

let batching = false;
function batch(fn) {
  batching = true;
  try { fn(); } finally { batching = false; save(); }
}

function save() {
  if (batching) return;
  fs.mkdirSync(dataDir, { recursive: true });
  const tempPath = `${statePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, (key, value) => key === 'tms_api_key' ? undefined : value), { mode: 0o600 });
  fs.renameSync(tempPath, statePath);
}

function addTimeline(awb, type, details = {}) {
  const timeline = state.timelines[awb] || (state.timelines[awb] = []);
  timeline.push({ at: new Date().toISOString(), type, ...details });
  save();
}

load();

module.exports = { state, save, addTimeline, batch };
