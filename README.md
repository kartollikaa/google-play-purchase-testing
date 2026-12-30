# Testing purchases through Google Play

A step-by-step guide to checking in-app purchases on Android **with test cards and no real money**: from an empty Play Console to the clean-up after the trial. It covers native apps and websites inside an app (Trusted Web Activity).

It is written first of all for **AI agents** that need to understand the mechanism, and works just as well for people.

**[Try a test purchase in your browser](https://kartollikaa.github.io/google-play-purchase-testing/)**: pick a test card, tap Buy, and see what the app, Google and the server know. In English and [Russian](https://kartollikaa.github.io/google-play-purchase-testing/?lang=ru).

| You are | Start here |
|---|---|
| An agent | [AGENTS.md](AGENTS.md): facts, what to read for which task, and what you must not do. [llms.txt](llms.txt) has raw links |
| Learning how purchases work | [How it works](docs/how-it-works.md): roles, states, sequence and failures on one page |
| Running a trial | [The trial, step by step](docs/trial.md) |

## Contents

- [Why one successful purchase is not enough](#why-one-successful-purchase-is-not-enough)
- [Three rules](#three-rules)
- [How a purchase goes](#how-a-purchase-goes)
- [Which app do you have](#which-app-do-you-have)
- [What you need](#what-you-need)
- [The trial in six steps](#the-trial-in-six-steps)
- [What you will see on the phone](#what-you-will-see-on-the-phone)
- [Which cases to run](#which-cases-to-run)
- [When something goes wrong](#when-something-goes-wrong)
- [Templates and tools](#templates-and-tools)
- [All files](#all-files)
- [How far to trust this guide](#how-far-to-trust-this-guide)
- [License](#license)

## Why one successful purchase is not enough

Buying once and seeing "success" proves little. Payment bugs hide elsewhere:

- the card delayed the payment, and the app has already given the product away for free;
- the person paid, the app was closed, and the product never came;
- one purchase arrived twice, and the product was credited twice;
- the money was returned, and the product stayed;
- the server did not acknowledge the purchase, and Google returned the money after three days.

This guide has a [table of 18 common cases](docs/cases.md#the-table), with what to do and what to expect in each, plus separate cases for every kind of app.

## Three rules

1. **License testing first, the first payment second.** Without it a tester [pays for real](https://developer.android.com/google/play/billing/test/setup#test-tracks), even in a testing track.
2. **A token is not a payment.** A purchase token also arrives when the money has not been received yet. The server grants the product once Google has answered [`PURCHASED`](https://developer.android.com/google/play/billing/integrate#pending).
3. **Test a decline and a wait as carefully as a success.**

> [!WARNING]
> While the product is on, outsiders can buy it too, for real money. It is safer to run the trial while the app exists only in Internal testing, and to set the switch-off time in advance.
> Read the Google window before every payment: it must say that this is a test order.

## How a purchase goes

![A person taps Buy, the Google Play window opens, the client gets a token. The server asks Google for the state and grants the product only for PURCHASED](docs/images/purchase-flow.svg)

1. **The person taps Buy**, and Google Play shows its own window. Your code does not see what happens inside.
2. **The client gets a token**, or an error if the window was closed or the card declined. A token only means that a purchase has started.
3. **The client sends the token to your server.** The server can also hear about the purchase from Google, through RTDN (real-time developer notifications).
4. **The server asks Google for the state.** `PENDING` means wait, `CANCELLED` means grant nothing, or take back what was granted, `PURCHASED` means grant the product, once.
5. **The purchase is finished**: consume for a product that can be bought again, acknowledge for a permanent one. Otherwise Google returns the money after three days, and for a tester [after three minutes](https://developer.android.com/google/play/billing/test/one-time).

The mechanism with its states and failures is in [how-it-works.md](docs/how-it-works.md). The full algorithm, protection against a double grant, and refunds are in [server.md](docs/server.md).

## Which app do you have

![A native app talks to Google Play through the Billing Library. A page in a TWA goes through Chrome and the app shell. The server is the same for both](docs/images/native-and-twa.svg)

The console, the test cards and the server are the same. The client is not. Find your row.

| What you have | The main difference | Read |
|---|---|---|
| A **native** app, Flutter, React Native | The app itself sees that a payment is pending. The outcome can arrive after the screen is closed | [native.md](docs/native.md) |
| A **website in an app**, through a Trusted Web Activity | The page gets only a token and cannot tell waiting from paid. The server decides everything | [twa.md](docs/twa.md) |
| A website in an app, through a WebView | Native code runs the purchase | [platforms.md](docs/platforms.md#webview-is-not-twa) |
| An ordinary website in a browser | Google Play is not involved, you need another payment provider | [platforms.md](docs/platforms.md#one-product-in-the-app-and-on-the-website) |

Not sure? See the [full comparison](docs/platforms.md). Selling subscriptions? Read [what changes](docs/subscriptions.md) as well.

## What you need

- a Google Play developer account linked to a payments profile;
- an app with Billing in a testing track, best of all Internal testing;
- an Android phone with Google Play and a tester's Google account;
- a server with access to the Google Play Developer API. Without one you can still check the window, a cancel and a decline, but not the grant;
- the account owner's consent to turn the product on for the trial.

## The trial in six steps

![Six steps: agree, console, server, phone, cases, clean up. The product is on only during the cases](docs/images/trial-route.svg)

| Step | What you do | How you know it is done |
|---|---|---|
| [0. Agree](docs/trial.md#0-agree-first) | Decide who does what, which cases you run and when the product goes off | The case table is filled in, the owner agreed |
| [1. Console](docs/play-console.md) | Set up testers, the build, the product and its price. The product is **not** on sale yet | License testing is still there after a reload, the product is a Draft in one country |
| [2. Server](docs/server.md) | Set up the payment check, the grant and the notifications | A test notification reached your code |
| [3. Phone](docs/phone.md) | Install the build from Google Play, check the paying account | The purchase list answers without an error |
| [4. Cases](docs/cases.md) | Turn the product on, go through the table, write down every result | Every case has a result, or "not checked" and a reason |
| [5. Clean up](docs/trial.md#5-clean-up) | Turn the product off, close every purchase, remove the trial page | The console shows Inactive after a reload |

The checklists for all the steps are in [trial.md](docs/trial.md).

## What you will see on the phone

**Test cards.** Once License testing is on, Google Play offers special payment methods. If they are missing, stop: the payment would be real.

<img src="docs/images/google-test-cards.png" width="380" alt="Google Play payment methods: slow test card that approves, test card that always approves, test card that always declines, slow test card that declines">

| Card | What it checks |
|---|---|
| Test card, always approves | Success, consume, buying again |
| Test card, always declines | A decline |
| Slow test card, approves after a few minutes | Waiting, then paid |
| Slow test card, declines after a few minutes | Waiting, then cancelled |
| Test card, approves then charges back | A dispute |

**Play Billing Lab.** Google's own app for testers. It can switch the country and simulate errors that you cannot cause on purpose. Do not turn on real payment methods in it.

<p>
<img src="docs/images/google-billing-lab.png" width="330" alt="Play Billing Lab dashboard with configuration and subscription settings">
<img src="docs/images/google-response-simulator.png" width="250" alt="Response simulator: choose a response code for each Billing Library call">
</p>

<sub>Originals: [test cards](https://developer.android.com/google/play/billing/test/one-time), [Play Billing Lab](https://developer.android.com/google/play/billing/test/setup), [Response Simulator](https://developer.android.com/google/play/billing/test-response-codes). [Credits](#license). Your screens may look different; the chargeback card is not in the first picture.</sub>

## Which cases to run

If time is short, start with these. They cover the most expensive mistakes.

| # | Case | What must happen |
|---|---|---|
| 2 | Close the window | Nothing is granted, you can buy again |
| 3 | Card declined | Nothing is granted, the screen does not say "You cancelled" |
| 4 | Success | The product is granted once, the purchase is finished |
| 7 | Paid, the app is restarted | The purchase is found and finished |
| 9 | Slow card, then paid | Nothing while it waits, then the product arrives by itself |
| 10 | Slow card, then declined | The product is never granted |
| 13 | Refund | The product is taken back once if the refund came with a revoke |
| 15 | The same token twice | One grant |

Then run the [whole table](docs/cases.md#the-table) and the cases of your platform: [N1–N9](docs/native.md#native-only-cases) for native, [T1–T7](docs/twa.md#twa-only-cases) for TWA, [S1–S15](docs/subscriptions.md#cases) for subscriptions.

## When something goes wrong

During a trial, **turn the trial product off first**, then look for the cause. Never turn off a product that was already on sale: ask its owner.

| What you see | Where to look |
|---|---|
| No test cards in the payment window | [License testing](docs/play-console.md#1-license-testing): is this account on the list, was the change saved |
| The product or price is missing | Native: [the checklist](docs/native.md#the-product-is-missing-from-the-answer). TWA: [the link with Chrome](docs/twa.md#check-in-this-order) |
| `clientAppUnavailable` in a TWA | [How Chrome looks for the app](docs/twa.md#clientappunavailable-how-chrome-looks-for-the-app) |
| "Already owned" on a second purchase | The first one was not finished: [case 6](docs/cases.md#the-table) |
| A paid test order was refunded by itself | Nobody acknowledged it within [three minutes](docs/server.md#what-the-server-must-do) |
| A response code you do not know | [Response codes](docs/native.md#response-codes) |
| A cancel and a decline look the same | In a TWA [that is how it works](docs/cases.md#a-page-cannot-tell-a-decline-from-a-cancel) |

## Templates and tools

Take what you need:

- **[Trial log](templates/trial-log.md)**: consent, changes and how to undo them, the case table, the clean-up. Keep the filled-in one private.
- **[PlayBilling.kt](templates/PlayBilling.kt)**: a Kotlin skeleton for buying a one-time product, behind an interface that is easy to fake in tests.
- **[Trial page](templates/trial-page.html)** for a TWA: calls the APIs, prints the answers with times, hides the token and copies only a safe summary.
- **[pay_guard.py](tools/pay_guard.py)**: reads the payment window over `adb` and says STOP if it is not a test order. It never taps, and it [does not replace your own eyes](docs/phone.md#check-before-tapping-buy).

<img src="docs/images/pay-guard.png" width="720" alt="pay_guard.py stops when a real card is visible or the test order notice is missing, and passes a test order with a test card">

<sub>The script's real messages for made-up screens.</sub>

<details>
<summary>What the trial page looks like</summary>

<img src="docs/images/trial-page.png" width="460" alt="Trial page: the price, a token shown only as its length, and the server's answer PENDING, not granted">

<sub>The real page with simulated Google and server answers. The newest answer is at the top. A token came, but the server says `PENDING`, so nothing is granted.</sub>
</details>

## All files

| File | What is inside |
|---|---|
| [AGENTS.md](AGENTS.md) | Entry point for agents: routing, limits, reporting |
| [docs/index.html](docs/index.html), [docs/simulator.js](docs/simulator.js), [docs/ru.js](docs/ru.js) | The site: a purchase simulator and a short introduction. GitHub Pages serves the `docs` folder |
| [docs/how-it-works.md](docs/how-it-works.md) | The mechanism on one page |
| [docs/trial.md](docs/trial.md) | The whole trial with checklists |
| [docs/play-console.md](docs/play-console.md) | Testers, product, price, countries, turning on and off, refunds |
| [docs/cases.md](docs/cases.md) | Test cards and the case table |
| [docs/server.md](docs/server.md) | Checking a payment, granting once, RTDN, automated tests |
| [docs/phone.md](docs/phone.md) | Driving the phone from a computer, the check before Buy |
| [docs/platforms.md](docs/platforms.md) | Native, TWA, WebView and website compared |
| [docs/native.md](docs/native.md) | Setup, response codes, simulated errors, cases N1–N9 |
| [docs/twa.md](docs/twa.md) | The link with Chrome, finding failures, cases T1–T7 |
| [docs/subscriptions.md](docs/subscriptions.md) | What changes for subscriptions, cases S1–S15 |

## How far to trust this guide

| Label | What it means |
|---|---|
| A link to Google, Chrome or a standard | Documented. The pages were read in December 2026 |
| **[Code]** | Read in the open source code of Chrome or Android Browser Helper in December 2026. Code changes |
| **[Observed]** | Seen once on one phone: Android 17, Chrome 158, December 2026. Check it on yours |
| **[Assumed]** | A conclusion nobody has checked |
| No label | Advice on how to organise the work |

**Not tried on a phone:** the native app, subscriptions, the Kotlin skeleton and `pay_guard.py`. The skeleton compiles against Play Billing Library 9.1.0, the script has automated tests, and those sections follow Google's documentation.
If your console or phone shows something else, believe them.

**Not covered:** the App Store, and the **Google Pay API**, which is a different thing: a button for paying with a [saved card](https://developers.google.com/pay/api/web/overview) on a website or in an app.

All examples are invented: the app `com.example.app`, the site `example.com`, the product `credits_pack`. This is not official Google documentation.

Found a mistake, or saw something else on your phone? Open an issue. Do not attach tokens, order numbers or email addresses.

## License

[MIT](LICENSE) for the text, code and diagrams, but not for three screenshots from Android Developers:

| File | Original | Changes |
|---|---|---|
| `docs/images/google-test-cards.png` | [Test one-time products](https://developer.android.com/google/play/billing/test/one-time), figure 2 | none, saved again |
| `docs/images/google-billing-lab.png` | [Set up testing](https://developer.android.com/google/play/billing/test/setup), figure 2 | made smaller |
| `docs/images/google-response-simulator.png` | [Test response codes](https://developer.android.com/google/play/billing/test-response-codes), figure 2 | made smaller |

Portions of this page are reproduced from work created and shared by the [Android Open Source Project](https://source.android.com/) and used according to terms described in the [Creative Commons 2.5 Attribution License](https://creativecommons.org/licenses/by/2.5/). We rely on the site's general [content license](https://developer.android.com/license); those pages name no separate license for the pictures. Google Play is a trademark of Google LLC.
