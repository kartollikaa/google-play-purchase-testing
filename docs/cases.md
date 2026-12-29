# Cases

These cases apply to everyone. [Native apps](native.md#native-only-cases), [TWA](twa.md#twa-only-cases) and [subscriptions](subscriptions.md) have their own as well.

An empty table to fill in is in the [log](../templates/trial-log.md). This page says what to do and what to expect.

## Test cards

A license tester sees special payment methods in the payment window. [Google describes](https://developer.android.com/google/play/billing/test/one-time) how they behave;
the names in the window may differ slightly ("Test card…" or "Test instrument…").

<img src="images/google-test-cards.png" width="380" alt="Google Play payment methods with four test cards">

<sub>[Original](https://developer.android.com/google/play/billing/test/one-time), Android Open Source Project, [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/). [Credits](../README.md#license).</sub>

| Card | What it is for |
|---|---|
| Test card, always approves | Success, consume, buying again |
| Test card, always declines | A decline by the bank |
| Slow test card, approves after a few minutes | `PENDING`, then `PURCHASED` |
| Slow test card, declines after a few minutes | `PENDING`, then cancelled |
| Test card, approves then charges back | A payment, then a dispute |

## The main lesson: a token is not a payment

**[Observed]** With a slow card, a page in a TWA got an ordinary successful response **with a purchase token** four seconds after the tap. The word "pending" was nowhere
in it. At that moment the order in the console was still waiting for payment.

**[Code]** There is an explanation. On `OK`, the billing module of Android Browser Helper
[gives the page only the token](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PaymentActivity.java),
without the state. `listPurchases()` does not help either: by the [specification](https://wicg.github.io/digital-goods/) it returns only `itemId` and `purchaseToken`.

A native app can see the state: [`getPurchaseState()`](https://developer.android.com/google/play/billing/integrate#pending). It is still better to let the server grant the product.

So the server decides. What it has to be able to do is in [server.md](server.md).

## The table

"What to expect" comes from the documentation unless stated otherwise. "Client" means the app or the page.

| # | Case and steps | Card | What to expect | What the server must do |
|---|---|---|---|---|
| 1 | **Read the price** | — | The price from the console, in the Play account's currency | — |
| 2 | **Close the window** without paying | any | Android: [`USER_CANCELED`](https://developer.android.com/google/play/billing/errors). Web: [`AbortError`](https://www.w3.org/TR/payment-request/#user-aborts-the-payment-request-algorithm). **[Observed]** TWA: "Payment app returned RESULT_CANCELED code…" | Grant nothing |
| 3 | **Card declined** | always declines | No product. **[Observed]** The window said "Error, Declined by always denied test instrument" with a "Got it" button; the page got **the same** `AbortError` as in case 2; there was no order in the console | Grant nothing |
| 4 | **Success** | always approves | A token; `PURCHASED`. The purchase is in the list before consume and gone after it. **[Observed]** Just so in a TWA; `consume()` resolved without a value, and the order stayed paid | Grant once, consume |
| 5 | **Buy again after consume** | always approves | [The new purchase goes through](https://developer.android.com/google/play/billing/test/one-time) with a different token. **[Observed]** The same | Grant the new purchase |
| 6 | **Buy again without consume** ([how to hold it back](#how-to-hold-back-consume)); finish within 3 minutes | always approves | Android: [`ITEM_ALREADY_OWNED`](https://developer.android.com/google/play/billing/errors). Web: an error. **[Observed]** The window said "Error, You already own this item."; the page got the same `AbortError` as in case 2 | Finish the old purchase, do not invent a second one |
| 7 | **Paid, not consumed, restart**; finish within 3 minutes | always approves | The purchase list [returns it](https://developer.android.com/google/play/billing/integrate#process) with the same token | Find it by token and finish it |
| 8 | **Do not acknowledge for more than 3 minutes** | always approves | [A refund and an email to the tester](https://developer.android.com/google/play/billing/test/one-time), a refund in the orders. **[Observed]** At the next look, five minutes later, the list was empty and the order refunded. Second run: grant but do not acknowledge | Not granted: nothing; granted: revoke |
| 9 | **Slow card, then paid.** Look at the console at once, then restart | slow, approves | First `PENDING`, [a couple of minutes later](https://developer.android.com/google/play/billing/test/one-time) `PURCHASED`. **[Observed]** The token came at once, see above; the console showed the order pending for about a minute, then paid, and then consume worked | Do not grant while it waits; then grant with no human action |
| 10 | **Slow card, then declined.** Restart while it waits and after | slow, declines | First `PENDING`, then cancelled. **[Observed]** The token came at once and the purchase was in `listPurchases()` like a paid one; about 75 seconds after buying the list was empty and the order cancelled. RTDN [`ONE_TIME_PRODUCT_CANCELED`](https://developer.android.com/google/play/billing/lifecycle/one-time) | Never grant |
| 11 | **Ask your own server to grant the product while the payment is pending** | slow, approves | The server refuses. Do not try consume at Google itself: acknowledging a pending purchase is [not allowed](https://developer.android.com/google/play/billing/integrate#pending). **[Observed]** `consume()` from a page was refused with `OperationError` "error" while the console showed the order pending | Do not grant and do not call consume |
| 12 | **Payment dispute** | approves then charges back | [`PendingRefundReviewNotification`](https://developer.android.com/google/play/billing/test/one-time) soon after the purchase. This is a **request for review**, not a refund: [you are asked to answer within 24 hours](https://developer.android.com/google/play/billing/rtdn-reference) | Do not revoke on the request; revoke once when the refund is confirmed |
| 13 | **Refund by the owner**, with and without revoke: two separate purchases. Make sure the order is a test one first | always approves | [Different consequences](play-console.md#5-orders) | With revoke: take it back once; without: no notification comes, `refundableQuantity` shows it |
| 14 | **The network drops or the app is killed** between the payment and the response | always approves | On the next start the purchase [is in the list](https://developer.android.com/google/play/billing/integrate#process), unless the server has already consumed it | Grant once, whether it heard from the phone or from RTDN |
| 15 | **The same token twice**: at once from the client and from RTDN; after consume; after a lost response; after a revoke | — | — | One grant; after a revoke, none |
| 16 | **Another account of your service** on the same phone | always approves | The purchase belongs to the Google account, so Play shows it to both **[Assumed]** | Do not give away someone else's purchase: check the buyer |
| 17 | **A real token that belongs to someone else; and a made-up one** | — | Google confirms the first and rejects the second | Grant for neither. Your server must detect the first and refuse it without a refund |
| 18 | **A permanent product** (non-consumable), if you sell one: buy, reinstall the app, buy again | always approves | After the reinstall it is [in the list](https://developer.android.com/google/play/billing/integrate#process), and a second purchase [does not go through](https://developer.android.com/google/play/billing/test/one-time#non-consumable). To repeat the trial, refund with revoke | Acknowledge, not consume; restore the right after a reinstall |

Cases 6 and 7 race the clock: you have three minutes for everything. Prepare the next step before you pay. In case 9 the same three minutes start when the slow card pays:
if the server cannot consume yet, the order refunds itself, and that is not a bug.

Run **one case at a time, and start each one with an empty purchase list**: otherwise you cannot tell which purchase an answer belongs to. In cases 9 and 10 use **one slow card at a time** and set a limit for the wait, for example 15 minutes. If you did not see the pending state, or the limit passed, write "not checked", not "matched": a token seen only after the payment proves nothing about the wait.

### How to hold back consume

Cases 6–8 need a purchase that is paid but not acknowledged. **Do not turn off consume or acknowledge for the whole server:** real purchases would go unacknowledged too, and be refunded.
You may hold it back only if all of this is true:

- the buyer is on the allow-list **and** Google's answer has a [`testPurchaseContext`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2) of type `TEST`;
- the mode has an end time, after which it turns itself off;
- the log says how to lift it, and the clean-up checked that it is lifted.

If you cannot do it this way, mark cases 6–8 "not checked".

## A page cannot tell a decline from a cancel

**[Code]** In a TWA every unsuccessful outcome comes back as `RESULT_CANCELED`: the person closed the window, the card was declined, the product was not found or is already owned. The reason
[goes to the phone's log](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PaymentResult.java).

**[Observed]** Four endings reached the page as the same `AbortError`: a closed window, a declined card, a product already owned and an inactive product (the window said "Item not available"). Only Google's window named the reason.

So:

- do not write "You cancelled the purchase" on the screen. "The purchase was not completed" is true either way;
- after any `AbortError`, ask for the purchase list: there may be an unfinished one;
- in analytics this is "not completed", not "changed their mind".

## Write it down at once

For every case: the time in UTC, the card, the client's answer (without the token and order number), what the window showed, the order state, what the server did. Order numbers and tokens
do not go into documents: tell purchases apart as "purchase 1", "purchase 2".
