# The trial, step by step

From an empty console to the clean-up. An agent reads [its limits](../AGENTS.md#limits-during-a-trial) first. The overview and the file map are in the [README](../README.md).

## What to check without a phone

A trial on a phone is slow and answers one question: how the real Google Play behaves. Check everything else earlier.

| Level | What it checks | What it does not prove |
|---|---|---|
| Automated tests with a fake Billing | The `PURCHASED`, `PENDING` and decline branches, a repeated token, a failed consume, recovery on start | That your idea of Google is right |
| License tester and test cards | The real window, the token, states and orders. No money is taken | A real card and taxes: test purchases [are not taxed](https://developer.android.com/google/play/billing/test/setup#license-testers) |
| An ordinary account | That the app does not rely on tester behaviour. Google [recommends](https://developer.android.com/google/play/billing/test/setup#license-testers) this check too | This is real money: only the account owner, outside this trial |

What exactly to cover with automated tests: [the server](server.md#automated-server-tests), [the native client](native.md#automated-tests-without-a-phone).

To make the first level possible, hide Billing behind a narrow interface: prices, starting a payment, the purchase list, consume, the stream
of updates. A build with another application ID (`com.example.app.debug`) does not sell the products of `com.example.app`: the package name
[must match](https://developer.android.com/google/play/billing/test/setup#license-testers) the app in the console. Give such a build a fake Billing.

## Steps

![Six steps: agree, console, server, phone, cases, clean up](images/trial-route.svg)

Copy the [log](../templates/trial-log.md) to a private place and fill it in as you go. Write down every change to a live system together with
how to undo it.

### 0. Agree first

- [ ] You have what you need to start ([Google's full list](https://developer.android.com/google/play/billing/getting-ready)): the developer account is linked to a payments profile, the build includes
  Billing, the server has access to the Google Play Developer API.
- [ ] The account owner knows that a product with a price may become visible in the store, and agrees ([why](play-console.md#what-outsiders-can-see)).
- [ ] **The owner has separately agreed to turning the product on:** while it is on, outsiders can buy it for real money too
  ([why](play-console.md#4-turn-the-product-on-and-off)). It is safer to run the trial while the app exists only in Internal testing.
- [ ] It is settled who does what: the owner, a person at the phone, and an agent have [different limits](../AGENTS.md#limits-during-a-trial). The plan names every action an agent may take.
- [ ] The trial uses **its own new product**. If the app already sells something, that product is not touched.
- [ ] The case table is filled in before the trial: the common cases and [those of your platform](platforms.md#what-this-means-for-the-trial), with steps and expectations. Results go in right after each case.
- [ ] There is a switch-off deadline and a person who will turn the product off if the trial breaks down.

### 1. Prepare the console

Details: [docs/play-console.md](play-console.md). The order matters.

- [ ] License testing is on, the page has been reloaded, the list is in place.
- [ ] The build is in a testing track, and the tester has accepted the invitation.
- [ ] The app's public page has been captured "before" in several countries. If the app is not public, write "no page" and test the method on another app that sells something.
- [ ] The product and the purchase option are created as Draft, one country is available (the country of the tester's Play account), "new countries" is off.
- [ ] The public page has been captured "after" and compared.

### 2. Prepare the server

- [ ] The server asks [`purchases.productsv2.getproductpurchasev2`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2/getproductpurchasev2)
  and decides for itself. [What it must do](server.md#what-the-server-must-do).
- [ ] The place for the trial is hidden: it answers only allow-listed accounts and gives everyone else a 404. For a TWA there is a [ready-made page](../templates/trial-page.html); in a native app it is a hidden screen, and the server decides whether to show it.
- [ ] Every answer is printed with a time in UTC. The token appears only as "present, N characters" and the order number is not printed: they do not get into the log, screenshots or chat.
- [ ] You have checked that another account and a signed-out request get a 404.
- [ ] The client sends the token to the server at once, a pending one too; the server has answered. For a TWA this is the [mode with a server](twa.md#the-trial-page).
- [ ] [Access to Google](server.md#access-to-google) has been checked without a purchase. A request with a real token is first checked on the first test purchase.
- [ ] The server can consume or acknowledge. If it cannot yet, you may start the trial, but every paid tester purchase will be refunded by itself
  [after three minutes](server.md#what-the-server-must-do), and the cases that need a grant stay "not checked".

### 3. Prepare the phone

Details: [docs/phone.md](phone.md).

- [ ] The app was installed from Google Play. A license tester [may install their own build](https://developer.android.com/google/play/billing/test/setup#license-testers),
  but a trial on a build from Play also checks the signature, and for a TWA that [makes all the difference](twa.md#check-in-this-order).
- [ ] You know which account will pay. If there are several, Play takes the one that [downloaded the app](https://developer.android.com/google/play/billing/test/setup#license-testers),
  and if none did, the first one on the phone. Before the first payment, expand the Google window and see whose account it is.
- [ ] The purchase list answers without an error. Only read it: it can hold real earlier purchases, and the trial server must refuse any purchase without `testPurchaseContext`. There is no price yet: a Draft [is not returned](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en) to the app.

### 4. Turn the product on and go through the cases

- [ ] The switch-off reminder is **already set**. Only then is the purchase option activated and the time written down.
- [ ] The price can be read. It may take a while to appear; if it is not there by the time you set, turn the product off and investigate without hurry.
  Do not pay without a price and a purchase list, even if the payment window opens.
- [ ] If anything goes wrong, **turn the trial product off first**, then look for the cause.
- [ ] **Before every payment** the Google window has been read. Go on only if both are true:
  1. it says that this is a test order and no money will be taken ("This is a test order, you will not be charged"; the exact text depends on language and version);
  2. the selected card is the very test card this case needs.

  If either is wrong, close the window, turn the product off and check License testing. Never use a real card.
- [ ] If a password or fingerprint is requested, a person provides it.
- [ ] Each purchase has **three pieces of evidence**: the answer to the app or page, the Google Play window, the order in the console. The fourth,
  if the server is ready, is the state from the Play Developer API.
- [ ] For a slow card, the console is opened **at once**, while the payment is still pending: a few minutes later that state is gone.
- [ ] The orders stay open next to the phone for the whole run. Read both at the same moments, best with a small script that prints the time in UTC: a state you did not time is hard to match later.
- [ ] The product is turned off **right after the last case**, before the results are written up.

Start with closing the window and with the card that always declines: you will see the payment window and the answers before anything is bought.

### 5. Clean up

- [ ] **All** purchase options you turned on are off; the time is written down, the page has been reloaded and shows Inactive.
- [ ] Every started purchase has a known end: consumed, acknowledged (a permanent product), cancelled or refunded. None are pending.
- [ ] The orders for the trial period contain no purchases by outsiders. If they do, tell the owner: that is real money.
- [ ] If you tried subscriptions, you have done [their clean-up](subscriptions.md#clean-up-after-subscriptions): turning a plan off does not stop subscriptions already bought.
- [ ] If you held back consume, that mode is lifted and the server finishes purchases by itself again.
- [ ] The trial page and the allow-list are removed. You have checked that the tester gets a 404 as well.
- [ ] What was left on purpose is written down: License testing, a product with no active options, the purchases line on the public page.
- [ ] Mistakes in the log are corrected openly: "it said A before, that is wrong because of B".

A trial that was cut short ends with the same list.

## The trial is finished when

- every case has a result and a time, or an honest "not checked" and a reason;
- for every case you know what the server did, not only what the phone showed;
- the product is off, and the console shows it after a reload;
- observations are not presented as rules, and the cause of every failure is proven: one thing was changed and the error went away.
