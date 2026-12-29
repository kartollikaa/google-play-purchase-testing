# Purchases in a native Android app

For Kotlin and Java, and also for Flutter, React Native and the like: their plugins use the same library. How this differs from the web is in the [comparison](platforms.md).

These cases have **not been tried on a phone**: the observations in this guide come from a Trusted Web Activity. This page is Google's documentation plus advice.

## Prepare the app

- [ ] **The Play Billing Library version** is accepted by the store. Each one lives [about two years](https://developer.android.com/google/play/billing/deprecation-faq): new app versions with Library 7 are not accepted after August 31, 2026
  (November 1 with an extension), with Library 8 after August 31, 2027.
- [ ] **The application ID is the same** as in the console. `com.example.app.debug` is a different app and has no products.
- [ ] **Pending purchases are enabled:** [`enablePendingPurchases(…enableOneTimeProducts()…)`](https://developer.android.com/google/play/billing/integrate#pending). This is required for one-time products.
- [ ] **One `BillingClient`** [for the whole app](https://developer.android.com/google/play/billing/integrate#initialize). Two connections mean two messages about one purchase.
- [ ] **Reconnection:** [`enableAutoServiceReconnection()`](https://developer.android.com/google/play/billing/integrate#automatic-service-reconnection) is on, or you wrote your own retry.
- [ ] **Purchases are queried** right after connecting and on every return to the app: [`queryPurchasesAsync()`](https://developer.android.com/google/play/billing/integrate#process).
- [ ] **Requests wait for the connection.** You [must not call](https://developer.android.com/reference/com/android/billingclient/api/BillingClient) the library before it is ready, and the first `onResume()` often comes earlier.
- [ ] **The price is fresh.** The product is queried every time the sales screen opens: with a stale object the payment [may fail to open](https://developer.android.com/google/play/billing/integrate).
- [ ] **`setObfuscatedAccountId()`** is passed with the payment ([why](server.md#what-the-server-must-do)).

A skeleton that does this: [templates/PlayBilling.kt](../templates/PlayBilling.kt). It is made for one product with one purchase option;
for several you need to [choose an offer and pass its offer token](https://developer.android.com/google/play/billing/one-time-product-multi-purchase-options-offers). It compiles against Library 9.1.0 but has not been run on a phone. In 9.2.1 `purchase.products`
[was replaced](https://developer.android.com/google/play/billing/release-notes) by `getProductsList()`; the old name is deprecated but still there.

## How a purchase goes

![The app connects, asks for unfinished purchases and the price, opens the window, and later receives PENDING or PURCHASED](images/native-flow.svg)

```text
connect → ask for unfinished purchases → ask for the product and price
  → launchBillingFlow()   returned OK: the window OPENED, nothing is bought yet
  → onPurchasesUpdated()  this is the outcome, and there can be more than one
       PENDING   → "waiting for payment", send the token to the server, do not grant
       PURCHASED → send the token to the server, show the product after its answer
```

Three common mistakes:

1. **Treating `OK` from `launchBillingFlow()` as a purchase.** It only means the window opened.
2. **Listening for the outcome on the purchase screen.** The screen was closed, the purchase came later, and nobody received it. The listener must live as long as the app.
3. **Expecting an outcome only after a tap.** It also comes by itself: a pending payment cleared, a promo code was redeemed, something was bought on another device.

## A fast loop without Google Play

A license tester can install a build straight from a computer, [even with a debug signature](https://developer.android.com/google/play/billing/test/setup#license-testers), if the application ID matches. There is no need to upload every change to the console.

```sh
adb install -r app-release.apk
adb shell dumpsys package com.example.app | grep -E 'versionName|installerPackageName'
```

- [ ] A real build from Google Play with a different signature will not install over it: you have to remove the app together with its data. If you need the data, use another phone.
- [ ] The final run still uses a build **from Google Play**: only that checks the real signature, code shrinking and delivery.

## Response codes

The full list and advice are [at Google](https://developer.android.com/google/play/billing/errors).

| Code | What it means | What the app should do |
|---|---|---|
| `OK` (0) | The request succeeded | Look at the state of each purchase |
| `USER_CANCELED` (1) | The person closed the window | Nothing, this is not an error |
| `ITEM_ALREADY_OWNED` (7) | Already bought and not consumed | Ask for the purchase list and finish the old one |
| `ITEM_NOT_OWNED` (8) | Consume of something not owned | Refresh the list; it may already be consumed |
| `ITEM_UNAVAILABLE` (4) | The product is not available to this person | Check that it is Active, the country fits and the app is published; [wait](https://developer.android.com/google/play/billing/errors#item_unavailable) |
| `BILLING_UNAVAILABLE` (3) | An old Play Store, the country, an administrator's ban, a failed payment method | Explain and offer a "Try again" button |
| `NETWORK_ERROR` (12), `SERVICE_UNAVAILABLE` (2), `SERVICE_DISCONNECTED` (−1) | Temporary | With a person waiting, a couple of quick retries; in the background, retries with a growing delay |
| `ERROR` (6) | A failure inside Google Play | Treat as temporary, but limit the retries |
| `DEVELOPER_ERROR` (5) | A wrong call | Fix the code: read `debugMessage` |
| `FEATURE_NOT_SUPPORTED` (−2) | The phone cannot do this; an old Play Store is one possible reason | Do not offer the feature |

The documentation does not name the code for a declined test card. Write down the one you see, together with the [sub-response code](https://developer.android.com/reference/com/android/billingclient/api/BillingResult), and do not tell the person "You cancelled".

After a network error during a payment, **ask for the purchase list first** and offer a retry second: the money may already be gone.

### The product is missing from the answer

- [ ] You have read `unfetchedProductList`: it has [a reason for each product](https://developer.android.com/google/play/billing/integrate#process-the-result).
- [ ] The purchase option is Active, and the Play account's country is among the available ones.
- [ ] The product ID and type match: `INAPP` for a one-time product, `SUBS` for a subscription.
- [ ] The application ID matches the console, and the app is at least in a testing track.
- [ ] Some time has passed since activation: Google warns about a [delay](https://developer.android.com/google/play/billing/errors#item_unavailable).

## Simulate Google's answers

A network failure at Google will not happen on request, so there is a [Response Simulator](https://developer.android.com/google/play/billing/test-response-codes) in the Play Billing Lab app: it puts the code you choose into any library call. It needs Library 7.1.1 or newer.

<img src="images/google-response-simulator.png" width="250" alt="Response simulator: choose a response code for each Billing Library call">

<sub>[Original](https://developer.android.com/google/play/billing/test-response-codes), Android Open Source Project, [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/). [Credits](../README.md#license).</sub>

- [ ] Two tags are added to the manifest of a **separate test build**:

  ```xml
  <meta-data android:name="com.google.android.play.largest_release_audience.NONPRODUCTION" android:value="" />
  <meta-data android:name="com.google.android.play.billingclient.enableBillingOverridesTesting" android:value="true" />
  ```

- [ ] The first tag keeps you from releasing such a build by accident. Both are absent from the production manifest.
- [ ] Play Billing Lab is opened first, your app second.
- [ ] You have gone through: a failed connection, `NETWORK_ERROR` on the price request, `ITEM_ALREADY_OWNED` on payment, a consume error if the app does the consume.
- [ ] The simulation is turned off afterwards.

The same app can [change the country](https://developer.android.com/google/play/billing/test/regions-and-promos#regions): the setting lasts [two hours](https://developer.android.com/google/play/billing/test/setup#play-billing-lab).
**Do not turn on real payment methods there** ([why](play-console.md#countries)).

## Automated tests without a phone

Hide the library behind an interface (`Store` in the skeleton) and plug in your own. Check:

- [ ] paid → the token went to the server; it arrived three times → one grant; the product is shown after the server's answer;
- [ ] `PENDING` → no product, the screen says "waiting for payment"; then `PURCHASED` → the product appears;
- [ ] a request made before the connection is ready → runs after it, and on failure the screen is told;
- [ ] "no purchases" and "could not ask" are different screens;
- [ ] two price requests answered in reverse order → the person buys exactly the offer they see;
- [ ] the outcome arrives when the purchase screen is already closed;
- [ ] while one product is being bought, an old pending purchase arrives: they are not mixed up;
- [ ] start with an unfinished purchase → it is finished without human action;
- [ ] other and unknown products in the list are left alone;
- [ ] `ITEM_ALREADY_OWNED` → the list is queried, the old purchase finished;
- [ ] every response code leads to its own text on the screen;
- [ ] prices did not arrive → there is no Buy button, rather than a button without a price;
- [ ] the server is down → the token is saved and sent later;
- [ ] two quick taps on Buy → one window;
- [ ] two products have the same price after currency conversion → the screen copes.

Give a debug build with another application ID a fake `Store`: you can look at the screen and show it without money. Check that the release build does not contain it.

## Native-only cases

In addition to the [common table](cases.md#the-table). All of these are expectations.

The library does not promise to deliver a purchase exactly once. So count **grants, not messages: there is one**. If a payment was interrupted, first find out from the server and the orders how it ended:

- **not paid**: the list is empty, there is no product, you can buy again;
- **paid, not finished**: the purchase is in `queryPurchasesAsync()`, and the app hands the token to the server;
- **the server has already consumed it**: the list is empty, but the product is granted. That is success, not a loss.

| # | Case | What to expect |
|---|---|---|
| N1 | Rotate the screen or switch the theme while the payment window is open | One of the three outcomes above, at most one grant |
| N2 | Send the app to the background during a payment, come back from recents | One of the three outcomes above; the screen shows the right one |
| N3 | The process is killed during a payment: go to the background and run `adb shell am kill com.example.app` | One of the three outcomes above, on the next start. "Don't keep activities" [checks something else](https://developer.android.com/studio/debug/dev-options): it destroys screens while the process lives on. Try that too |
| N4 | A slow card: the app is **open and connected** when the payment clears | [The listener is called again](https://developer.android.com/google/play/billing/integrate#pending) with `PURCHASED` |
| N5 | A slow card: the app is **closed** when the payment clears | Found on start. If the server heard from RTDN first and consumed it, the list is empty and the product is granted |
| N6 | Two phones, both with the same Google account **and the same account in your app**: buy on one, open the other | The right is on both, one grant |
| N7 | A [promo code](https://developer.android.com/google/play/billing/test/regions-and-promos#promo) redeemed in Google Play, not in the app | The purchase arrives by itself; it [may have no order number](https://developer.android.com/google/play/billing/security#verify), and no link to a user either |
| N8 | Update the app while a payment is pending | The new version finished it |
| N9 | A phone without Google Play or with an outdated one | A clear refusal, the rest of the app works |

For N7, decide in advance who gets such a purchase: Google advises to [give it to the signed-in person or ask](https://developer.android.com/google/play/billing/integrate#granting-entitlement).

## If purchases go through a plugin

- [ ] You know the Play Billing Library version **inside** the plugin and have checked its lifetime in the [table](https://developer.android.com/google/play/billing/deprecation-faq).
- [ ] The plugin reports the `PENDING` state separately. If it only says "success", check on the server alone.
- [ ] It is clear **who acknowledges**. Many plugins acknowledge by themselves, sometimes before your server's answer **[Assumed]**: check yours. Then the product may never have arrived, and Google will no longer return the money.
- [ ] Unfinished purchases are queried on start, not only by a "Restore" button.
- [ ] iOS needs a separate trial: it has another store and other rules.

## Before release

- [ ] The release build has no fake Billing and no Response Simulator tags.
- [ ] The token is not written to logs, crash reports or analytics.
- [ ] A build with code shrinking has gone through a whole purchase, not only a debug one.
- [ ] At least case 4 has passed on a build from Google Play.
