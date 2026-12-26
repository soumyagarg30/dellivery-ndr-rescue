# Dellivery NDR rescue

A multilingual operations inbox and customer web chat for failed deliveries. Runs on Node.js 20+ with no package dependencies.

[Discovery](docs/discovery.md) · [Architecture](ARCHITECTURE.md) · [Deploy with Render](https://render.com/deploy?repo=https://github.com/soumyagarg30/dellivery-ndr-rescue)

## Local demo

Run `npm start` and open http://127.0.0.1:3000. With no keys there is no login and the inbox shows five synthetic shipments. Select **Start chat**, open **Customer chat**, send “tomorrow evening” on the first shipment and confirm the proposed slot. Refresh the desk to inspect the timeline. Try STOP on another shipment. Use a new data directory for a clean run.

For a password-protected test run `OPS_PASSWORD=local-only npm start` and enter `local-only` in connection settings. Never reuse this example on a public service.

## Configuration

Export variables before startup or run `node --env-file=.env src/server.js` on Node 24. Keep secrets out of Git.

| Variable | Behavior |
|---|---|
| HOST, PORT | Defaults to 127.0.0.1 and 3000. Docker binds all interfaces. |
| NODE_ENV, OPS_PASSWORD | Production refuses to start without the password. Ops API uses X-Ops-Password. |
| TMS_BASE_URL, TMS_API_KEY | Defaults to the pilot sandbox. No key simulates actions locally. Use a stable server key for persistence. |
| WEBHOOK_SECRET | Enables POST /api/webhooks/tms with X-Webhook-Secret. |
| DATA_DIR | Defaults to ./data. Mount persistent writable storage for a single instance. |
| EVAL_ENABLED | Defaults to false. Enable only on a separate evaluator instance. |
| REMINDER_DELAY_MS | 14400000 by default. Negative disables reminders. |
| COST_PER_RESCUE_INR | Manual estimate, defaults to zero. |

## Verification

```sh
npm test
node scripts/smoke.js
unzip -p /path/to/pilot.zip sample_conversations.jsonl | npm run eval -- -
```

The v1.1 sample scored 300/300 on final action labels. The harness counts proposals and infers silence from empty turns. It does not verify every field, delivery or TMS acceptance. Smoke tests use ports 3197 and a random loopback port, temporary storage and a local TMS substitute.

With evaluation enabled, POST JSON `{"awb":"…","tms_api_key":"…"}` to `/api/eval/conversations`, then POST `{"text":"…"}` to `/api/eval/conversations/{conversation_id}/messages`. These routes bypass ops authentication and can write to the supplied tenant.

Optional `node scripts/sandbox.js` creates a disposable tenant and checks two pages, a lookup and a repeated opt-out with one idempotency key. Tenant creation returned HTTP 500 during verification. Live writes remain unverified.

## Deployment and scope

The Render Blueprint requests a paid Starter service and 1 GB disk. Review charges before applying. Retrieve the generated ops password from the service environment. Check /health, authenticated inbox access and state after a restart. Start with synthetic data. Keep HTTPS enabled and protect private chat links. Docker users can build with `docker build -t ndr .` and run with `docker run --rm -p 127.0.0.1:3000:3000 -e OPS_PASSWORD -v ndr-data:/app/data ndr` after exporting a strong password.

English, Hindi, Hinglish and Tamil rules cover scheduling, addresses, prepaid requests, returns and safety intents. The desk supports takeover, a timeline and one reminder. STOP suppression is shipment-scoped. Chat links are shared manually. No external messaging provider or unattended contact SLA is implemented. Rescue metrics count positive actions, including simulated ones. Final delivery and actual cost require reconciliation.

## AI usage log

Codex assisted with implementation, Tamil parsing diagnosis, server safeguards, regression tests, documentation and deployment configuration. Verification used synthetic pilot examples and local HTTP fixtures. The running agent uses deterministic rules and sends no messages to an LLM.

## Chatbot walkthrough

Select **Try chatbot ↗** in the demo inbox for a fresh synthetic shipment. Use a suggested reply or type a request, then choose **Change** or **Yes**. For multilingual examples use **Start chat** on a Hindi, Hinglish or Tamil shipment and open **Customer chat ↗**. The chat follows the shipment preference and detects script changes. Select **Talk to a person** to flag the conversation for the desk. Open it in the inbox to reply. Both active views check for new messages every three seconds. STOP closes the chat silently. Demo sessions persist and count towards demo metrics.

CI uses Chrome and a test-only Playwright package for a narrow-screen walkthrough of corrections, confirmation, human handoff and STOP.
