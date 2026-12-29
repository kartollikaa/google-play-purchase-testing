# Purchases in a Trusted Web Activity

A Trusted Web Activity (TWA) is your website, shown by Chrome inside an Android app. Two
[web APIs](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing) handle the purchase:

- **Digital Goods API**: prices and the purchase list (`getDetails`, `listPurchases`, `consume`);
- **Payment Request API** with the method `https://play.google.com/billing`: the payment itself.

If your app is native, you need [native.md](native.md). The difference between them is in the [comparison](platforms.md).

## These are two separate paths, and they break separately

**[Observed]** `getDigitalGoodsService()` returned an object, `canMakePayment()` answered `true`, the payment window worked, and yet `getDetails` and `listPurchases` failed with
`OperationError: clientAppUnavailable`.

**[Code]** That is by design. `getDigitalGoodsService()` checks that the page is open in a TWA and asks for Google Play, but
[does not contact the store](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/digitalgoods/DigitalGoodsFactoryImpl.java).
Prices and the list go through the app's TWA service, while the payment goes through a separate activity.

So check readiness with real requests:

1. before turning the product on: `listPurchases()` answered without an error, even if with an empty list;
2. right after turning it on, before the first payment: `getDetails(['credits_pack'])` returned the product with a price.

Without both, do not pay and do not leave the product on: the client would have no way to recover an unfinished purchase.

## `clientAppUnavailable`: how Chrome looks for the app

**[Code]** When there is no ready connection to the app, Chrome goes through [three steps](https://github.com/androidx/androidx/blob/androidx-main/browser/browser/src/main/java/androidx/browser/trusted/TrustedWebActivityServiceConnectionPool.java):

1. it takes the apps already verified for this origin;
2. among them it looks for one with an activity for `VIEW` with the page's address;
3. in that app it looks for a service with the action `android.support.customtabs.trusted.TRUSTED_WEB_ACTIVITY_SERVICE`.

If any step fails, or the [connection to the service](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/TrustedWebActivityClient.java) itself breaks, the page sees the same error.

**[Code]** Step 1 has a condition too: Chrome remembers a verified app only if the app has a [`BROWSABLE` filter for the page it opened](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/permissiondelegation/PermissionUpdater.java).
In step 2 the current Chrome code passes
[the full address of the open page](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/digitalgoods/DigitalGoodsImpl.java).
So a filter for one path of the site is not enough: it must match every page that sells.

**[Observed]** An app whose filter named one path got the error on every store call. With the filter below, for the whole host, `getDetails` and `listPurchases` answered on the same phone, and ordinary links still opened in the browser.

### The intent filter

Add this filter to the launcher activity, next to the ones it already has:

```xml
<!-- No DEFAULT category on purpose: Chrome finds the app, ordinary links stay in the browser. -->
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="https" android:host="example.com" />
</intent-filter>
```

The `DEFAULT` category decides whether a tapped link can open in the app: Android [looks only at filters that have it](https://developer.android.com/guide/components/intents-filters#CategoryTest).

| Filter for the whole host | Chrome finds the app | A tap on a link to the site |
|---|---|---|
| Without `DEFAULT` | Only a recent Chrome. **[Code]** The lookup is in the [`androidx.browser`](https://developer.android.com/jetpack/androidx/releases/browser) library: 1.10.0 sees such a filter, 1.9.0 does not | Stays in the browser, sign-in and email links too |
| With `DEFAULT` and `autoVerify`, as in the [Android Browser Helper demo](https://github.com/GoogleChrome/android-browser-helper/blob/main/demos/twa-play-billing/src/main/AndroidManifest.xml) | An old Chrome too | Opens in the app, whatever the link is |

If some links should open in the app, give those paths a second filter with `DEFAULT` and `autoVerify`. In an old Chrome the first variant still ends in `clientAppUnavailable` (**[Observed]** in version 133), so the page must cope with a store that does not answer.

Two tests of the merged manifest, for example with Robolectric, keep this from breaking:

- [ ] a `VIEW` query for every page that sells finds the app **without** `MATCH_DEFAULT_ONLY`;
- [ ] the same query **with** `MATCH_DEFAULT_ONLY` does not find it for a link that must stay in the browser.

### The payment activity and the services

Copy their declarations from the [demo manifest](https://github.com/GoogleChrome/android-browser-helper/blob/main/demos/twa-play-billing/src/main/AndroidManifest.xml) and keep two things:

- **The long `configChanges` list of `PaymentActivity`.** **[Code]** A recreated activity [gives the purchase up](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PaymentActivity.java):
  without the list, turning the phone during a payment makes the page see a failure.
- **`exported="true"`.** Chrome is another app and must reach them. **[Code]** The library itself checks who is calling. Keep that check, and test that an app other than the browser showing your site gets neither prices nor a payment.

### Check in this order

- [ ] **The Chrome log.** Repeat the error and read the log first: the page does not know the reason.

  ```sh
  adb logcat -d -v time | grep -iE 'DigitalGoods|TWAClient|TWAConnectionPool|TrustedWebActivity|OriginVerifier|digital_asset_links'
  ```

  | In the log | Where to start |
  |---|---|
  | `No TWA candidates for … have been registered` | No verified app opens this address: the intent filter, then `assetlinks.json` and the signature |
  | `Could not find TWAService for …` | The service in the manifest of the built app |
  | Neither of these, only `Unable to execute …` | The origin is not verified (`assetlinks.json`), or the connection to the service failed |

  The texts come from the code **[Code]** and may change. A line narrows the search, but only a [fix](#prove-the-cause) proves the cause.
- [ ] **`https://example.com/.well-known/assetlinks.json`** contains the fingerprint of the certificate that signed the **installed** build. With Play App Signing this is
  [not your local key](https://developer.android.com/training/app-links/configure-assetlinks) but the App signing key from the console. If the console shows several fingerprints, add them all.
  The file is served without a redirect.
- [ ] **There is no address bar** on the very page that sells. If you can see one, [the link with the app is not verified](https://developer.chrome.com/docs/android/trusted-web-activity/integration-guide).
  Watch out for `www.example.com` and `example.com`: these are different origins.
- [ ] **The service and the activity** from the library are in the built app, not only in the source manifest.
- [ ] **Chrome is up to date**: an old one does not see [a filter without `DEFAULT`](#the-intent-filter).
- [ ] After a fix, the app has been updated from Google Play and Chrome has been stopped once (Settings → Apps → Chrome → Force stop): it keeps its decision about the app while it runs. **[Observed]** The store answered after both steps; whether the update alone is enough is not known.

Android Browser Helper has similar reports with other causes: [#431](https://github.com/GoogleChrome/android-browser-helper/issues/431),
[#631](https://github.com/GoogleChrome/android-browser-helper/issues/631). One error message does not mean one diagnosis.

### Prove the cause

**[Observed]** The first guess was different: that the same site, installed from the browser as a separate app, was in the way. It was removed, the error stayed, so the guess was wrong. The log
pointed at the [intent filter](#the-intent-filter), and after that one fix the error was gone.

The order is: an assumption → one change → the error is gone → if possible, put it back and see the error again. Until then the log says "we assume", not "the cause".

## TWA-only cases

In addition to the [common table](cases.md#the-table). All of these are expectations, except T1.

| # | Case | What to expect |
|---|---|---|
| T1 | Payment works, but the price or the purchase list does not | The page does not sell. **[Observed]** This happens, see above |
| T2 | Open the same page in ordinary Chrome | `getDigitalGoodsService()` [refused](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing); another way is shown, not an empty screen |
| T3 | Open the selling page through each of its addresses: from the home page, from an email link, after signing in | The price can be read everywhere: Chrome looks for the app by the page's address |
| T4 | Reload the page or leave it while the payment window is open | The `show()` answer is lost. If not paid, you can buy again. If paid, the purchase is in `listPurchases()`, or the server has already granted it through RTDN and consumed it. At most one grant |
| T5 | A slow card, with the page open the whole time | The page itself learns nothing. It asks your server and shows "waiting for payment" |
| T6 | Another default browser on the phone | The app may open in something other than Chrome. The purchase either works or is not offered |
| T7 | The site was updated, the app is old | The old shell sells, or honestly asks for an update |

## What else gets in the way

- **CSP.** If the site has `connect-src`, add `https://play.google.com/billing` to it. **[Code]** Chrome [checks the payment method against this directive](https://github.com/chromium/chromium/blob/main/third_party/blink/renderer/modules/payments/payment_request.cc).
  A policy in report-only mode blocks nothing, so the trial passes and the payment breaks on the day the policy is enforced.
- **Permissions Policy.** The Digital Goods API needs the [`payment` permission](https://wicg.github.io/digital-goods/). The header `Permissions-Policy: payment=()` turns it off.
- **HTTPS.** Over HTTP the Digital Goods API is [unavailable](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing).
- **A build not from Google Play.** Then you need the Chrome flag [`#enable-debug-for-store-billing`](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing).
- **Tokens in logs.** **[Code]** The library [writes the token to logcat](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/digitalgoods/Logging.java)
  on consume and acknowledge. Do not attach raw logs to tickets, and strip these lines from the release build.
- **`response.complete()`** only closes the window and [tells the browser the outcome](https://www.w3.org/TR/payment-request/#complete-method). It is not an acknowledge. Say `success` after the server's answer and `unknown` while the outcome is unknown.
- **The amount in `PaymentRequest`** is required, but Google Play [does not use it](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing): the price comes from the console.

## The trial page

[templates/trial-page.html](../templates/trial-page.html) shows the raw answer of every call with a UTC time and hides the token. It grants nothing and cannot consume. It has two modes:

| Mode | Setting | What you can check |
|---|---|---|
| Diagnostics | `SERVER` is empty | What Chrome and Google answer: cases 1–3, and the client's answer in the others. The page grants nothing |
| With a server | `SERVER` is your endpoint, `ACCOUNT` is filled in | Everything else |

<img src="images/trial-page.png" width="460" alt="Trial page: a token came, the server answered PENDING, not granted">

<sub>The real page with simulated Google and server answers.</sub>

In diagnostics mode a paid purchase is refunded by itself **only if nobody has acknowledged it**. An empty `SERVER` does not stop RTDN: a server that subscribes to them can grant and consume the purchase without the page.
Before the trial, find out whether there is such a handler, and route test purchases to a [separate topic](https://developer.android.com/google/play/billing/getting-ready#test-topic-routing).

**Buy** unlocks only after `getDetails` returned a price and `listPurchases` answered. **Send unfinished to the server** passes purchases from the list, for cases 7 and 9. **Copy safe summary** copies only times, states and codes;
the screen itself shows raw answers, so do not paste it.

In the second mode the page sends the token from the payment response to the server and prints its answer. Without that the server would not learn about a pending purchase: RTDN for a one-time purchase
[arrives when it is paid](https://developer.android.com/google/play/billing/integrate#pending).

Replace `credits_pack` and put the page behind an allow-list:

- [ ] the check runs on the server, by account; everyone else and signed-out requests get a 404, not a 403, so as not to reveal that the page exists;
- [ ] the headers `Cache-Control: no-store` and `X-Robots-Tag: noindex` are set;
- [ ] if CSP forbids inline scripts, move the script to a file behind the same check;
- [ ] the `SERVER` endpoint accepts `{ productId, purchaseToken }` only from a signed-in person on the allow-list, does not log the token and answers `{ state, granted }` without it;
- [ ] **before changing anything, `SERVER` asks Google and refuses a purchase without `testPurchaseContext` of type `TEST`:** the purchase list can hold a real earlier purchase of the same product, and that one belongs to your normal handler;
- [ ] before the product is turned on, a [test RTDN](https://developer.android.com/google/play/billing/getting-ready#verify-rtdn) has reached the server;
- [ ] the server fills in `ACCOUNT`: it is the `obfuscatedAccountId` of the signed-in person ([why](server.md#what-the-server-must-do)). Android Browser Helper passes it to Google **[Code]**
  in the [current version](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/MethodData.java); check in the Developer API answer that it arrived;
- [ ] for cases 5 and 7, [the server does the consume](https://developer.android.com/google/play/billing/security#verify) after its own check. The page has no such button on purpose: `listPurchases()` also returns the person's other
  purchases, including unpaid ones, and the button could consume them;
- [ ] after the trial, the page and the allow-list are removed.
