# Architecture

```mermaid
flowchart LR
  Desk[Ops browser] -->|password header| API[Node HTTP server]
  Chat[Customer browser] -->|private conversation URL| API
  Eval[Isolated evaluator] -->|optional| API
  API --> Rules[Local language and safety rules]
  Rules -->|Approved keywords only| Classifier[Optional intent model]
  Worker[Background polling] --> Client
  Worker --> API
  API --> State[(JSON snapshot)]
  API --> Client[Paced TMS client]
  Client --> TMS[Sandbox]
  TMS -->|optional webhook| API
```

## State and boundaries

One process owns one tenant and one writable volume. Conversations keyed by UUID contain an NDR snapshot, messages, language, proposal, takeover and outcome timestamps. Timelines use the shipment AWB. Suppression also uses a digest of the last ten phone digits when available. This is pseudonymous data and requires protection. Write reservations use AWB plus action and retain the payload, idempotency key and completion state. An atomic rename replaces the snapshot. This avoids partial JSON reads but rewrites the full history and provides no multi-process lock.

The ops browser refreshes every minute. Server credentials enable a worker that consumes open pages, saves each batch and greets new AWBs. Authenticated webhooks enter the same ingest function. Browser-key mode uses an on-demand two-minute cache. A 2,000-row cold read takes 40 pages at 50 per page and at least 82 seconds with pacing. Check proxy timeouts. Move the in-process worker and snapshot persistence to a durable queue and indexed database before scaling.

## Decisions and recovery

Language-specific rules produce a clarification, proposal or safety response. Confirmation triggers serviceability checks where needed and a durable reservation before a write. The client spaces starts by 2.1 seconds per key and retries network failures, 429 and 5xx up to four total attempts with a stable key. Conflicting payloads require review. Check pending writes in the TMS before retrying. Reconcile failed opt-outs manually. The server restores active reminder timers from creation time.

Raw text stays local to the app and its TMS. Unknown turns can use a restricted keyword classifier. Each chat serializes turns. Session-only keys are omitted from disk. The volume contains sensitive plaintext including transcripts and addresses. Restrict and encrypt storage and backups. URLs grant chat access and should be redacted from proxy logs. Browser-supplied keys live in session storage and process memory. After restart those conversations require operator intervention. Server-key conversations depend on the same configured tenant. Use separate volumes for demo, evaluation and each tenant. A production rollout needs scoped staff identities, expiring chat access, verified contact identity, rate limits and a retention policy.

### Browser voice

The authenticated desk posts an audio offer under /api/conversations/{id}/voice. The customer uses the private /api/chat/{id}/voice endpoint to answer or decline. The Node process keeps SDP in a short-lived map and signs neither side into another service. Peers exchange audio directly and may learn each other’s network address. The journal stores attempt status and timeline events only. The one-attempt flag shares the JSON store’s durability limits. Browser CI uses fake microphones and two pages.
