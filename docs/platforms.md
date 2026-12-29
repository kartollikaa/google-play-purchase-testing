# Native app and web app: what is different

Play Console, test cards, orders and server rules are the same for everyone. What differs is **how the client talks to Google Play and what it learns from it**.

## What you have

| How it is built | How to sell a digital product | Where to read |
|---|---|---|
| An Android app in Kotlin or Java | Play Billing Library | [native.md](native.md) |
| Flutter, React Native, Capacitor and the like | The same library through a plugin | [native.md](native.md), then [plugin specifics](native.md#if-purchases-go-through-a-plugin) |
| A website in an app from Google Play, opened through a **Trusted Web Activity** | Digital Goods API and Payment Request API in Chrome | [twa.md](twa.md) |
| A website in an app, opened through a **WebView** | Play Billing Library in the native part and your own bridge to the page | [native.md](native.md), then [WebView](#webview-is-not-twa) |
| An ordinary website or PWA, opened in a browser | **Google Play is not involved.** You need your own payment provider, tested by its rules | [One product in two places](#one-product-in-the-app-and-on-the-website) |

Inside an app from Google Play, a digital product [must be sold through Google Play](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en), apart from exceptions and programs for particular countries.
Physical goods and services, on the contrary, are not sold through it. The owner decides which applies, by the text of the policy.

## Comparison

![A native app talks to Google Play through the Billing Library, a TWA page through Chrome and the app shell](images/native-and-twa.svg)

| | Native app | Web in a Trusted Web Activity |
|---|---|---|
| API | [`BillingClient`](https://developer.android.com/google/play/billing/integrate) | [Digital Goods and Payment Request](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing) |
| Who stands between you and Google Play | Only the library | Chrome and Android Browser Helper: more places to break |
| Price | `queryProductDetailsAsync()`, a ready `formattedPrice` string | `getDetails()`, a number and a currency; `Intl.NumberFormat` makes the string |
| Why a product was not found | [`unfetchedProductList`](https://developer.android.com/google/play/billing/integrate#process-the-result) with a reason | The product is simply missing from the answer |
| Starting a payment | `launchBillingFlow()`, needs an open Activity | `PaymentRequest.show()` |
| Where the outcome arrives | Separately, in `PurchasesUpdatedListener`; it can come without a tap on Buy | In the answer of the same `show()` |
| **Pending payment** | Visible: [`getPurchaseState()`](https://developer.android.com/google/play/billing/integrate#pending) | **Not visible:** there is only a token. Only the server knows the state |
| The person closed the window | [`USER_CANCELED`](https://developer.android.com/google/play/billing/errors) | `AbortError` |
| Card declined | The documentation [names no specific code](native.md#response-codes). A detail such as "insufficient funds" comes [only sometimes](https://developer.android.com/google/play/billing/release-notes) | **[Observed]** The same `AbortError` as for a cancel |
| Already owned | `ITEM_ALREADY_OWNED` | **[Code]** The same general failure |
| Purchase list | `queryPurchasesAsync()`: token, state, acknowledged | `listPurchases()`: [only the product and the token](https://wicg.github.io/digital-goods/) |
| A pending payment clears while the app is open | The listener [is called again if there is a connection](https://developer.android.com/google/play/billing/integrate#pending) | Nothing arrives: ask your own server |
| Consume and acknowledge | On the server; the app can do it too | On the server; the page has only `consume()` |
| Link to your user | `setObfuscatedAccountId()` | `data.obfuscatedAccountId`, if [your version](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/MethodData.java) of the library supports it **[Code]** |
| A build not from Google Play | [Works](https://developer.android.com/google/play/billing/test/setup#license-testers) for a license tester, even with a debug signature | Needs a [Chrome flag](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing) and the fingerprint of that signature in `assetlinks.json` |
| Simulating Google's errors | [Response Simulator](native.md#simulate-googles-answers) | We found no official way for a page |
| Updating the purchase logic | A new app version | At once, together with the site; the shell goes through Google Play |
| Typical failure | An outcome that arrived without a screen is lost; `PENDING` is forgotten | `clientAppUnavailable`: Chrome did not find the app |

## What this means for the trial

- **Native:** pay more attention to events you did not cause. A purchase can arrive on start, after sleep, from another device. Test a restart, a screen rotation and a payment that cleared in the background.
- **TWA:** pay more attention to the link between Chrome and the app, and to the server. The client knows little, so without a working server you can only test the window.
- **Both:** cases 1–18 from the [table](cases.md#the-table). Each platform also has its own: [N1–N9](native.md#native-only-cases), [T1–T7](twa.md#twa-only-cases).

If you sell in two kinds of app at once, each needs its own trial: only the console and the server are shared.

## WebView is not TWA

From the outside they look alike: a website inside an app. But a TWA is shown by Chrome, while a WebView is part of the app itself. **[Code]** Chrome gives the Digital Goods API
[only to a page in a TWA](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/digitalgoods/DigitalGoodsFactoryImpl.java), so in a WebView
native code runs the purchase and the page asks for it through a bridge. A bridge is a door; check it separately:

- [ ] it answers only pages of your origin, and other pages and iframes cannot reach it;
- [ ] the page passes a product ID, not a price; the app does not sell an unknown product;
- [ ] the page was reloaded during a payment: the purchase is not lost, native code finished it;
- [ ] the token goes to the server from the native part. If it goes through the page, it does not get into the address, logs or analytics.

## One product in the app and on the website

A person bought in the app and opened the website: the product must be there too. So **your server** stores what the person owns, linked to their account in your service, and Google Play is only one of the payment sources.

| Check | Expectation |
|---|---|
| Bought in the app, opened the site in a browser | The product is there, no offer to pay a second time |
| Opened the same site in ordinary Chrome | There is [no payment through Google Play](https://developers.google.com/chromeos/app-development/publish/pwa-play-billing). The page shows another way or says where to buy, and does not crash |
| Bought on the site through another provider, opened the app | The product is there, although Google's purchase list is empty |
| Refunded in Google Play **with revoke** | The product is gone on the site too, unless another valid purchase gives it. [A refund without revoke](play-console.md#5-orders) does not take it away by itself |
| Signed out and signed in with another account | Someone else's product is not visible |
