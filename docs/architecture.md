# Architecture

```
 Buyer page   Courier page   Shop dashboard        Razorpay
      \            |              /                    |
       \           |             /              signed webhook
        +---- Next.js on a Worker ----+                |
              |        |        |     +---- /api/webhooks/razorpay
              |        |        |                      |
             D1   Durable Object |               D1 event row
                   (record)      |                      |
                            Workers AI  <----  Queue consumer ---> dead-letter queue
```

## Taking in a dispute

The webhook route checks the HMAC signature over the raw body, stores the event, queues its id and answers. The queue consumer does the slow work.

- **Duplicates.** Events are keyed by `x-razorpay-event-id`, and a processed event is skipped.
- **Wrong order.** If "won" arrives before "created", the dispute is created as won and the late "created" does not reopen it.
- **Failures.** Five retries, then the dead-letter consumer marks the event as failed and the Connect page shows it.
- **Missing alerts.** Razorpay's Test Mode never sends `payment.dispute.created`, and any webhook can be lost, so a daily job also fetches the full list of disputes.

## Sending a reply

This is the only path that moves money.

1. The approver sends their name and a hash of the exact case they read. If the case changed, the hash no longer fits and they must read it again.
2. One atomic update moves the dispute from `drafted` to `sending`. A second click finds nothing to claim.
3. If Razorpay clearly refuses, the dispute goes back. If there is **no answer**, it stays in `sending`, because we cannot know. The daily job asks Razorpay, and only hands it back if Razorpay still shows it open.

## The sealed record

Each entry's hash covers its content and the previous hash. A Durable Object per shop is the only writer, so two requests can never fork the chain. The check runs in the visitor's browser.

A hash chain alone does not stop its owner from rebuilding all of it. So every evidence page carries the record's current fingerprint. Once a bank holds that page, a rebuilt record no longer matches.

## Security

- Sessions: random 256-bit cookie, HttpOnly, SameSite; only its hash is stored.
- Every query is scoped to the shop in the session. The end-to-end test tries to cross shops and must get 404.
- Door codes: five tries, counted in the same statement that reads the code, so parallel guesses cannot beat the counter.
- The courier page never contains the code.
- AI output is untrusted. A fact needs a word-for-word quote, and "it arrived" with a negation in the quote is dropped.
- Live Razorpay keys are refused in code.
- Secrets live in Workers secrets, never in this repository.
