# Architecture

```mermaid
flowchart LR
  Desk[Ops browser] -->|password header| API[Node HTTP server]
  Chat[Customer browser] -->|private conversation URL| API
  Eval[Isolated evaluator] -->|optional| API
  API --> Rules[Language and intent rules]
  API --> State[(JSON snapshot)]
  API --> Client[Paced TMS client]
  Client --> TMS[Sandbox]
  TMS -->|optional webhook| API
```

## State and boundaries

One process owns one tenant and one writable volume. Conversations keyed by UUID contain an NDR snapshot, messages, language, proposal, takeover and outcome timestamps. Timelines and opt-outs use the shipment AWB. Write reservations use AWB plus action and retain the payload, idempotency key and completion state. An atomic rename replaces the snapshot. This avoids partial JSON reads but rewrites the full history and provides no multi-process lock.

The ops browser refreshes every minute. A two-minute feed cache reduces TMS load. Webhooks record receipt and invalidate the cache. There is no background outreach worker. A 2,000-row cold read takes 40 pages at 50 per page and at least 82 seconds with pacing. Check proxy timeouts. Move ingestion to a worker and indexed database before scaling.

## Decisions and recovery

Language-specific rules produce a clarification, proposal or safety response. Confirmation triggers serviceability checks where needed and a durable reservation before a write. The client spaces starts by 2.1 seconds per key and retries network failures, 429 and 5xx up to four total attempts with a stable key. Conflicting payloads require review. Check pending writes in the TMS before retrying. Reconcile failed opt-outs manually. The server restores active reminder timers from creation time.

Runtime rules keep text local. The volume contains sensitive plaintext including transcripts and addresses. Restrict and encrypt storage and backups. URLs grant chat access and should be redacted from proxy logs. Browser-supplied keys live in session storage and process memory. After restart those conversations require operator intervention. Server-key conversations depend on the same configured tenant. Use separate volumes for demo, evaluation and each tenant. A production rollout needs scoped staff identities, expiring chat access, customer-wide suppression, rate limits and a retention policy.
