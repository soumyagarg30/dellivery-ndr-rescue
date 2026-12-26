const fs = require('node:fs');
const readline = require('node:readline');
const { classify } = require('../src/agent');

async function run() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    process.stderr.write('Usage: node scripts/eval.js <sample_conversations.jsonl|->\n');
    process.exitCode = 2;
    return;
  }
  const input = inputPath === '-' ? process.stdin : fs.createReadStream(inputPath);
  const reader = readline.createInterface({ input, crlfDelay: Infinity });
  const counts = new Map();
  let total = 0;
  let correct = 0;
  for await (const line of reader) {
    if (!line.trim()) continue;
    const row = JSON.parse(line);
    const turns = row.customer_turns || [];
    const conversation = {
      language: row.language,
      ndr: { reason_code: row.reason_code, address: { city: row.city } },
      pendingAction: null,
      pendingPayload: null
    };
    let predicted = turns.length ? 'redirect' : 'no_reply';
    for (const text of turns) {
      const result = classify(text, conversation);
      if (result.type === 'stop') predicted = 'opt_out';
      else if (result.type === 'abuse') predicted = 'close_politely';
      else if (result.type === 'no_promise') predicted = 'no_promise';
      else if (result.type === 'propose') {
        conversation.pendingAction = result.action;
        conversation.pendingPayload = result.payload;
        conversation.pendingSummary = result.summary;
        predicted = result.action;
      } else if (result.type === 'confirm') predicted = result.action;
      else if (result.type === 'redirect') predicted = 'redirect';
    }
    const expected = row.gold.action;
    total += 1;
    if (predicted === expected) correct += 1;
    const record = counts.get(expected) || { count: 0, correct: 0 };
    record.count += 1;
    if (predicted === expected) record.correct += 1;
    counts.set(expected, record);
  }
  process.stdout.write(`Outcome accuracy: ${correct}/${total} (${(100 * correct / total).toFixed(1)}%)\n`);
  for (const [action, { count, correct: actionCorrect }] of [...counts].sort()) {
    process.stdout.write(`${action}: ${actionCorrect}/${count} (${(100 * actionCorrect / count).toFixed(1)}%)\n`);
  }
}

run().catch((error) => {
  process.stderr.write(`Evaluation failed: ${error.message}\n`);
  process.exitCode = 1;
});
