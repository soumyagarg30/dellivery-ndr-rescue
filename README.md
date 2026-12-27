# Dellivery NDR rescue

A multilingual operations inbox and customer web chat for failed deliveries. Runs on Node.js 20+ with no package dependencies.

[Discovery](docs/discovery.md) · [Architecture](ARCHITECTURE.md) · [Deploy with Render](https://render.com/deploy?repo=https://github.com/soumyagarg30/dellivery-ndr-rescue)

## One-minute walkthrough

1. Open the [public dashboard](https://dellivery-ndr-rescue-h81r.onrender.com/) and choose **Try this chat ↗**. No login is needed. The five visitor shipments are fictional and isolated from official TMS data.
2. Send “tomorrow morning”, then “actually evening”. Check the date and the revised window. Only confirm after reviewing the change.
3. Return to the inbox and open **Performance**. Refresh if needed. Expand the shipment timeline to inspect the simulated write. Select **New demo** to start again.

To test ambiguity, send “tomorrow morning or evening?” before confirming. The agent should ask for one window. Try “do not return” to check that the agent does not propose a return.

## Feature status

The hosted pilot supports multilingual scheduling, address edits, prepaid links, returns, opt-out, human takeover and supervised browser calls. The evaluator endpoints use the supplied official sandbox key. The public demo simulates writes. The hosted assistant uses local rules and a lightweight classifier. Whisper Small handles speech recognition in the browser. External telephone dialing and durable cloud storage are outside this deployment.

Performance counts each COD tracking number with a confirmed positive change once for the savings scenario. The range assumes every such change prevents a return at ₹150–₹200 each. Actual savings require delivery and return records plus a comparison group. A payment link alone does not prove payment.

## Hosted pilot

[Explore the dashboard without signing in](https://dellivery-ndr-rescue-h81r.onrender.com/). With PUBLIC_DEMO and an operator password configured, the root creates a visitor inbox with five fictional shipments. Open Customer chat to reply in a second tab. Filters, test calls, takeover and metrics use this inbox. Changes are simulated. Reloading the same tab reuses its demo until expiry or a server reset. New demo starts over. Only share the root link, as individual chat URLs give access to that conversation.

[Start the desk with automatic connection checks](https://soumyagarg30.github.io/dellivery-ndr-rescue/desk.html). This independent page checks only public readiness, retries while the free instance wakes, and opens the visitor dashboard when the server responds. The direct link can still show an upstream error when Render is unavailable.

For a backup, sign in to the managed desk, open Settings → Recover chats on this device → Save copy. After a restart wait for the first full sync, then choose Restore from that same browser. This is manual. Keep the same TMS key and ops password. Clearing browser storage removes the copy. Only untouched matching shipments can receive saved conversations. Unfinished chats go to the human queue, previous approvals are dropped and opt-outs are merged. No customer messages or writes are replayed. The snapshot is limited to 900 KB encoded and excludes credentials, demo and eval chats. Use only on a trusted device.

Compatible browsers with an already-installed LanguageModel can suggest a window from allowlisted time clues. No automatic model downloads. The server uses suggestions only for unresolved scheduling language and requires separate confirmation. Tests use a simulated browser model. Web voice calls include microphone mute and an incoming tab title. The customer page must remain open and background polling depends on the browser.

[Customer chat](https://dellivery-ndr-rescue-h81r.onrender.com/chat.html) · [Protected operations desk](https://dellivery-ndr-rescue-h81r.onrender.com/ops) · [Health](https://dellivery-ndr-rescue-h81r.onrender.com/health)

The Render sandbox uses fictional test shipments and a lightweight nearest-neighbour intent classifier with local rules. It can infer a time from phrases such as “after breakfast” after a day has been chosen. Ambiguous changes need a separate confirmation. The free server has no Qwen process or paid model key. Free instances may take a minute to wake and lose local data on restart. Only use fictional details. The generated OPS_PASSWORD is in the service environment on Render. Use Settings in the desk to sign in.

[Try an address correction](https://dellivery-ndr-rescue-h81r.onrender.com/chat.html?reason=ADDRESS_ISSUE&language=en). Use the two menus to start a new scenario or change the starting language. Try sending “police chowki”, “why?”, “560001” and “12 MG Road” separately. Check the summary before confirming. If three consecutive messages cannot be understood, the server queues the conversation for a human. The public demo has no dedicated staff.

The demo keeps up to 80 messages from the most recent fictional chat in session storage for this tab. If the server loses that chat, reopening the same URL in that tab displays a read-only copy. Closing the tab or starting another demo can remove it. Sandbox and pilot conversations are excluded. This does not preserve server-side actions or opt-outs across a free hosting restart.

PUBLIC_DEMO=true lets anyone create a synthetic chat. With TMS_API_KEY configured, automatic intake populates the protected inbox from the official sandbox. Public demos have no TMS credentials and are excluded from that inbox and its metrics. Evaluation sessions use their own supplied key. EVAL_ENABLED=true enables both grading hooks. EVAL_AI defaults to false, leaving rules and the built-in classifier available without paid requests. Use `node scripts/public-check.cjs` to run a small hosted smoke test with fictional data. It creates several demo conversations and verifies the API and operator access checks.

## [Try the chat in your browser](https://soumyagarg30.github.io/dellivery-ndr-rescue/)

Type your own message or pick a delivery window. Choose **New chat** to reset. This public practice page runs the local rules entirely in your browser. It cannot contact a courier, a human operator or the TMS. Use fictional details. Run `node scripts/build-chat.cjs` to open `dist/index.html` offline.

In local pilot mode, `/chat.html` lists open shipments from the supplied pack. Search by tracking number, brand or city, then filter by issue and language. In the desk, **Try chatbot ↗** opens the selected shipment. Only the five-row demo mode creates synthetic chats. A private `?id=…` link opens the corresponding existing conversation.

## Run the supplied 2,000-event pilot

```sh
unzip -p /path/to/pilot.zip ndr_events.jsonl | node scripts/local-pilot.cjs -
```

Open http://127.0.0.1:3194. This loopback simulator serves the supplied events over HTTP in 50-row pages. Allow about 90 seconds for ingestion and refresh the inbox. Open a shipment and select **Customer chat ↗**. Type your own messages there. Operators can observe, then take over to reply. No customer turns are preloaded. The journal in `data/local-pilot/sandbox.jsonl` records simulated writes. This simulator checks PIN format only. It ignores external credentials and never sends external messages. Optional Ollama inference runs locally. Use a fresh PILOT_DIR for a separate run.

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
| COST_PER_RESCUE_INR | Optional manual override. Unknown costs display a dash. |
| AUTO_INGEST, POLL_INTERVAL_MS | A server TMS key starts polling unless explicitly disabled with false. Default pause after a pass is 120000 ms. |
| OPENAI_API_KEY, OPENAI_MODEL | Optional server-side classifier for unclear non-eval messages. Default model is gpt-4.1-mini. |
| BRAND_POLICIES | JSON keyed by exact brand name. Example below. |
| DEMO_INTAKE | Set true to open all five local demo chats automatically. |

Example policy for a test brand
```json
{"Example":{"tone":"friendly","languages":["en","hi"],"actions":["reattempt","address_update"]}}
```

Unsupported actions and languages route to staff. STOP remains available. Cost per confirmed positive change divides fixed pilot costs plus outbound message charges and recorded model token charges by confirmed positive changes. Set PILOT_FIXED_COST_INR, CHANNEL_COST_INR, INPUT_INR_PER_MILLION and OUTPUT_INR_PER_MILLION to your actual rates. This estimate excludes unrecorded provider usage and needs final delivery reconciliation.

## Verification

```sh
npm test
node scripts/smoke.js
node scripts/pilot.cjs
unzip -p /path/to/pilot.zip sample_conversations.jsonl | node scripts/replay.cjs -
unzip -p /path/to/pilot.zip sample_conversations.jsonl | npm run eval -- -
```

The HTTP replay exercises both exact hooks with a stub transport and in-memory store, including confirmation, payload fields, reminder escalation and silent STOP. The pilot integration suite separately tests pagination, duplicate webhooks and a lost acknowledgement.

The v1.1 sample scored 300/300 on final action labels. The harness counts proposals and infers silence from empty turns. It does not verify every field, delivery or TMS acceptance. Smoke tests use ports 3197 and a random loopback port, temporary storage and a local TMS substitute.

With evaluation enabled, POST JSON `{"awb":"…","tms_api_key":"…"}` to `/api/eval/conversations`, then POST `{"text":"…"}` to `/api/eval/conversations/{conversation_id}/messages`. These routes bypass ops authentication and can write to the supplied tenant.

Optional `node scripts/sandbox.js` creates a disposable tenant and checks two pages, a lookup and a repeated opt-out with one idempotency key.

## Deployment and scope

The Render Blueprint uses a free web service with ephemeral local storage. Restarts can clear history, write reservations and opt-outs. Use only sandbox shipments and synthetic details. The public demo and eval endpoints are enabled on this isolated service. Retrieve the generated ops password from the service environment. Check /health, authenticated inbox access and state after a restart. Start with synthetic data. Keep HTTPS enabled and protect private chat links. Docker users can build with `docker build -t ndr .` and run with `docker run --rm -p 127.0.0.1:3000:3000 -e OPS_PASSWORD -v ndr-data:/app/data ndr` after exporting a strong password.

English, Hindi, Hinglish and Tamil rules cover scheduling, addresses, prepaid requests, returns and safety intents. The desk supports takeover, a timeline and one reminder. STOP suppresses the shipment and matching phone numbers in this store. The sample asks for an acknowledgement but the brief prohibits post-STOP messaging, so the customer sees a closed chat without a new message. Chat links are shared manually. No external messaging provider or unattended contact SLA is implemented. Rescue metrics count positive actions, including simulated ones. Final delivery and actual cost require reconciliation.

## AI usage log

Codex assisted with implementation, Tamil parsing diagnosis, server safeguards, regression tests, documentation and deployment configuration. Verification used synthetic pilot examples and local HTTP fixtures. Deterministic rules own all writes. The optional OpenAI Responses classifier receives allowlisted words and bounded context for ambiguous messages. It cannot write, confirm or generate customer-visible text. Number-bearing messages, address drafts, address approvals and safety actions bypass external inference. Evaluation skips external inference by default. Only stubbed responses have been tested. No model key is bundled.

## Chatbot walkthrough

Select **Try chatbot ↗** in the demo inbox for a fresh synthetic shipment. Use a suggested reply or type a request, then choose **Change** or **Yes**. For multilingual examples use **Start chat** on a Hindi, Hinglish or Tamil shipment and open **Customer chat ↗**. The chat follows the shipment preference and detects script changes. Select **Talk to a person** to flag the conversation for the desk. Open it in the inbox to reply. Both active views check for new messages every three seconds. STOP closes the chat silently. Demo sessions persist and count towards demo metrics.

CI uses Chrome and a test-only Playwright package for a narrow-screen walkthrough of corrections, confirmation, human handoff and STOP.

## Run model-assisted chat on a Mac with Ollama

With Ollama serving an installed qwen2.5:7b on loopback, run the following from the repository. Use an unused port and a separate directory for each concurrent instance.

```sh
unzip -p /path/to/pilot.zip ndr_events.jsonl | OLLAMA_MODEL=qwen2.5:7b PILOT_PORT=3196 PILOT_DIR=data/qwen-pilot node scripts/local-pilot.cjs -
```

Open http://127.0.0.1:3196/chat.html to type a new message. Qwen interprets ambiguous messages using allowlisted vocabulary, up to three prior customer turns reduced to keywords, and the day/time fields already collected. It also writes follow-up questions from a bounded task and language. The model label appears only on a successful generation. The local rules interpret delivery details, confirm changes and handle safety. The model receives no raw transcript or shipment identifiers. Unavailable models and rejected outputs fall back to local copy. The pilot runs a simulated shipping service. Run `node scripts/check-chat.cjs` against this local instance to check a correction and simulated write. This resolves one previously untouched English missed delivery in the local simulator. Use a separate PILOT_DIR for verification. GitHub Pages remains an independent browser-only practice page.

## Official sandbox

Run `node scripts/tenant.cjs` once to request a dedicated key. If successful, it writes a private ignored file under data. For a server with this key use `DATA_DIR=data/official PORT=3198 OLLAMA_MODEL=qwen2.5:7b node --env-file=data/sandbox.env src/server.js`. Keep the tenant separate from practice sessions. Open http://127.0.0.1:3198, select an open shipment and click **Customer chat ↗**. Confirmations change this sandbox tenant.

On 26 December 2026 the hosted evaluation routes passed five official sandbox checks. Two pages yielded 100 distinct shipments. The TMS recorded one event each for a reschedule, address correction, payment link, return and opt-out. Repeated confirmations produced no duplicate events. A payment link does not establish payment. Lost acknowledgements were tested separately with the local simulator.

To repeat with a fresh disposable tenant, stop other polling on that key and run `node --env-file=data/sandbox.env scripts/check-official-host.cjs`. This sends the disposable key to the hosted Render evaluation service and modifies five sandbox shipments. Never use a production key.

## Voice follow-up and postal codes

Select an open shipment and open **Customer chat ↗**. Return to the desk and choose **Voice call** beside that link. On the official sandbox or local simulator you can confirm an immediate test call without waiting for the four-hour reminder. Allow microphone access and switch to the customer tab to answer or decline. Use headphones. The status strip shows the countdown, call eligibility and sandbox availability. A normal follow-up becomes available in **Needs help** after the unanswered reminder. Sandbox tests are separately logged and do not consume the follow-up.

Tap the microphone, speak for up to 30 seconds and stop. Whisper Small runs in a browser worker. Its first use downloads the quantized multilingual model and runtime (roughly 270 MB, cached when possible). The microphone uses the chat language by default. Select English, Hindi / Hinglish, Tamil or automatic detection before recording. Changing the selector during review transcribes the same clip again, replacing any edits. Your choice lasts until you reload the page. Mixed speech may appear in Devanagari. Review the transcript and choose **Send transcript**. Only the reviewed text enters the normal chat timeline. When a human has taken over, the transcript goes to support until the operator resumes the assistant. A spoken approval repeats the proposal. Tap Yes or type a separate confirmation to commit a delivery change. STOP still takes effect immediately when submitted.

The browser can read replies aloud using installed offline voices. Use **Listen** to replay or turn off automatic speech. Recognition quality varies by language and noise. When the worker cannot load, type in the review box. The hosted practice page supports transcription, but an offline file cannot download the model. The browser integration test uses a synthetic English recording in tests/fixtures/delivery.wav, generated locally for this project. It also compares Tiny and Small with synthetic Indian English, Hindi with an English loanword, and Tamil clips generated with the Rishi, Lekha and Vani voices. Run `node scripts/browser-speech.cjs` with Chrome, Playwright Core and a network connection.

**Send audio to desk** explicitly shares a recording for human review on managed and visitor shipments. This separate path does not authorize delivery changes. Audio expires after 30 minutes or earlier on STOP or restart. The instance allows four notes per conversation and sixty total. Use fictional details.

After takeover the operator can choose **Resume AI assistant**. A recent explicit delivery time or address can be proposed again for fresh confirmation. Closed chats and opted-out customers cannot be resumed.

This operator-initiated WebRTC call uses the open web chat. It requires HTTPS or localhost, microphone permission and direct connectivity. Test on the same network. There is no TURN relay, external phone dialing, background push, recording or automated voice agent. Calls ring for 45 seconds and last at most ten minutes. A customer text, opt-out or takeover ends the call. A second normal follow-up is blocked for that saved conversation. Free hosting restarts can erase this history. Calls cannot authorize shipment updates.

The address parser accepts Hindi and Tamil numerals and spaced six-digit postal codes. The official TMS checks serviceability before an address write. The desk timeline displays the result. Local simulated checks only validate the format.
