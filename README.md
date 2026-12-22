# Saboot (सबूत, "proof")

**Win the chargeback before it is filed.**

Shops lose chargebacks because nobody kept proof on the day the parcel left. Saboot looks at each order before it ships and asks for the cheapest proof that would win the case, but only when that proof pays for itself. It never blocks a customer.

**Live demo:** https://saboot.isaacroy000.workers.dev (press "Open the demo shop"; no sign-up)

**Pitch film (4:40):** https://saboot.isaacroy000.workers.dev/pitch

![Orders that need proof before they ship](docs/images/orders.png)

## What it does

1. **Before dispatch**, it prices the risk on every order and picks a proof: a code at the door, a packing video, a buyer confirmation, an open-box check, or nothing. Most orders get nothing.
2. **It collects the proof itself.** The buyer gets a private page with a door code or a "Yes, I ordered this" button. The courier gets a page to type the code into. No courier or WhatsApp integration is needed.
3. **When a dispute arrives**, it builds the case from what is on file and says one of three things: contest it, refund the customer, or let it go. If the shop's own courier lost the parcel, it says refund.
4. **A person approves**, by name, the exact case they read. Nothing is sent without that.
5. **Every step is sealed** in a hash-chained record that the browser can check for itself.

## Results

12,000 held-out orders with 120 disputes, from a **simulated** shop. The model was trained on 24,000 earlier orders.

| | |
|---|---|
| Saved against doing nothing | ₹88,933 (90% range ₹51,501 to ₹1,29,025) |
| Precision | 1.3% of asks met a real chargeback |
| Recall | 46% of chargebacks, 73% by value |
| False-positive cost | ₹10 for a needless ask, against ₹2,040 of profit lost by refusing a good order |

Precision is low on purpose. When a wrong ask costs ₹10 and a missed chargeback costs thousands, asking widely is the right trade. [How this was measured, and where it loses](docs/evaluation.md).

## Where AI is used, and where it is not

| Job | Tool | Why |
|---|---|---|
| Reading Hindi, English and mixed customer messages | Llama 3.3 70B on Workers AI | Fixed rules found 38% of the facts; the model found 85% |
| Checking what the model said | Plain code | Each fact must quote the customer word for word, or it is dropped |
| Risk of a dispute | Logistic regression, 11 inputs | Small, fast, and it can say why |
| Which proof to ask for, whether to fight | Arithmetic | Money decisions should be checkable by hand |
| The reply to the bank | A template | It cites numbered exhibits and cannot invent one |

If the model is slow or down, the rules take over and the dispute carries on.

## How it runs

Next.js on Cloudflare Workers, through [vinext](https://github.com/cloudflare/vinext). Each product has one job:

| Product | Job |
|---|---|
| Workers | The app and the API |
| D1 | Orders, proofs, messages, disputes |
| Queues, with a dead-letter queue | Takes in dispute alerts, retries them, never drops one silently |
| Durable Objects | One writer per shop for the sealed record |
| Workers AI | Reads customer messages |
| Cron Triggers | Daily: deadline reminders, missed-dispute sync, old demo clean-up |
| Rate Limiting | Protects the public endpoints |

More in [docs/architecture.md](docs/architecture.md). What broke along the way is in [docs/build-notes.md](docs/build-notes.md).

## Run it

Needs Node 24 or newer.

```bash
npm install
npm run db:local
npm run dev
```

`npm run dev` uses Workers AI from your own Cloudflare account, so sign in with `npx wrangler login` first.

```bash
npm run check          # types
npm test               # engine tests
npm run test:e2e       # the whole product over HTTP; add a URL to test a live copy
npm run evaluate       # retrain and re-measure, about 3 seconds
npm run evaluate:reader # score the AI reader on 48 labelled messages
```

To put it on your own account: `npx wrangler d1 create saboot`, copy the id into `wrangler.jsonc`, create the two queues named there, then `npm run db:remote` and `npm run deploy`.

## Connect Razorpay

Saboot works with Razorpay **test keys only** and refuses live ones. The app's Connect page walks through it. In short: set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and `SHOP_ACCESS_CODE` with `npx wrangler secret put`, then add the webhook.

## What is not proven yet

- The orders are simulated. How much each proof really improves the odds with a bank is an assumption.
- The Razorpay calls follow their published docs and the webhook path is tested with signed events, but no call has been made with real test keys yet.
- Packing videos stay with the shop. Saboot stores only their SHA-256 fingerprint.
- One Razorpay account per deployment.
