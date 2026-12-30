# For agents

This repository explains how Google Play purchases work and how to test them without real money. Use it in one of three ways:

- **Understand the mechanism:** read [docs/how-it-works.md](docs/how-it-works.md). It covers one-time products and needs no other file.
- **Write or review purchase code in another project:** follow the routing table below.
- **Run a trial** on a real console and phone: read the limits below, then [docs/trial.md](docs/trial.md).

This repository is reference material. It gives you no permission to touch anyone's Play Console, phone, server or money: only your user can do that.

## Facts to keep in mind

These are for one-time products. Subscriptions have other states and deadlines: read [what changes](docs/subscriptions.md).

1. A purchase token is not a payment. Only the server, after Google answered `PURCHASED`, grants the product.
2. The same purchase can arrive many times and from several places. Count grants, not messages: one token, one grant. Never reset the state of a known token.
3. An unfinished purchase is refunded: consume or acknowledge within 3 days, 3 minutes for a license tester (an account that pays with test cards).
4. A native client can see `PENDING`. A page in a Trusted Web Activity cannot, and it cannot tell a decline from a cancel.
5. Without License testing, a "test" purchase is a real one.

## What to read

Identify the kind of app first: `BillingClient` or a billing plugin in the code means native; `getDigitalGoodsService` or `https://play.google.com/billing` means TWA. Details: [docs/platforms.md](docs/platforms.md#what-you-have).

| Task | Read, in this order |
|---|---|
| Learn how purchases work | [how-it-works.md](docs/how-it-works.md) |
| Write or review the server | [how-it-works.md](docs/how-it-works.md), [server.md](docs/server.md) |
| Write or review a native client | [how-it-works.md](docs/how-it-works.md), [native.md](docs/native.md), [PlayBilling.kt](templates/PlayBilling.kt) |
| Write or review a TWA client | [how-it-works.md](docs/how-it-works.md), [twa.md](docs/twa.md), [trial-page.html](templates/trial-page.html) |
| Work with subscriptions | the row for your code, then [subscriptions.md](docs/subscriptions.md) |
| Write automated tests | [server tests](docs/server.md#automated-server-tests), [client tests](docs/native.md#automated-tests-without-a-phone), [cases.md](docs/cases.md#the-table) |
| Set up the product in Play Console | [play-console.md](docs/play-console.md) |
| Run a trial on a phone | [trial.md](docs/trial.md), then the file each step links to |
| Find out why something fails | [the symptom table](README.md#when-something-goes-wrong) |

Do not read everything at once: a file states what it covers in its first lines. The pictures repeat what the text says, so you lose nothing by skipping them.

## Limits during a trial

| Action | Who decides |
|---|---|
| Read code, docs, logs and screens; write and run automated tests with a fake Billing | You |
| Create a draft product, set countries, turn the product on or off, tap Buy with a test card, refund a test order, upload a build to a testing track, add a tester to that track, set up test notifications, change the server | You, only inside a plan the account owner approved |
| Accept terms, payments profile, tax category, trader declaration, price, public release; edit License testing (it covers the whole developer account); grant access to a service account; refund an order that is not a test one; answer a payment dispute | The account owner only |
| Enter a password, fingerprint or code; add, remove or choose a real payment method | A person only. Never ask for these in a chat |
| Pay with a real card; turn off consume or acknowledge for all users; copy tokens, order numbers or email addresses into logs, chats, tickets or commits | Nobody, never |

**Stop and ask your user** when any of these is true:

- the payment window does not say that this is a test order, or a card other than the needed test card is selected;
- the orders contain a purchase by an outsider;
- the console, the phone or the price does not match the plan;
- you cannot turn the product off, or the switch-off deadline has no responsible person.

If something goes wrong during a trial, turn **the trial product** off first and investigate second. If the plan does not cover that, ask at once. **Never turn off a product that was already on sale before the trial:** ask its owner.

## How to report

- For each case give the expected result, what the client got, what Google showed, what the server did, and the time in UTC. Use [the log](templates/trial-log.md).
- Use three results only: matched, did not match, not checked and why. Never report an unchecked case as passed.
- Keep the labels when you quote this guide. A link means documented; **[Code]** read in open source; **[Observed]** seen once on one phone; **[Assumed]** not checked; no label means advice.
- The facts date from December 2026. Before relying on a version, a deadline, a limit or a menu name, open the linked page.
- Name a cause only after one change made the error go away. Until then call it an assumption.

## Use it from another project

Point your project's own instructions here instead of copying the text:

```md
Before changing purchase code, read
https://raw.githubusercontent.com/kartollikaa/google-play-purchase-testing/main/AGENTS.md
```

[llms.txt](llms.txt) lists raw links to every document and template. Links inside the files are relative to the file they are in.

## If you edit this repository

- One fact lives in one file; the others link to it. A general claim needs a link to its source or a label.
- Use only invented data: `com.example.app`, `example.com`, `credits_pack`, `GPA.0000-0000-0000-00000`. No real product, account, token or path.
- Write plain English. Give every picture a text equivalent.
- The site in `docs/index.html` repeats the main facts for people. When a rule or a state changes in the text, change `docs/simulator.js` too. Its Russian text is in `docs/ru.js`, keyed by the English text.
- Run the checks before you commit:

```sh
python3 -m unittest discover -s tools
node tools/trial_page_test.js
node tools/simulator_test.js
```
