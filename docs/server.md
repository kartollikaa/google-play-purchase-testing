# The server

It is the same for a native app and the web. The rules here are for a one-time product; [subscriptions.md](subscriptions.md) says what changes for a subscription.

## What the server must do

![The server records the token, asks Google for the state, and grants only a PURCHASED one, once](images/server-flow.svg)

```text
got a token
  → a new token: record it as "received". That is neither an owner nor a grant yet
    a known token: keep the state it already has
  → ask Google for the state
      PENDING    → no grant, no acknowledge, no consume; ask later
      CANCELLED  → no grant; if already granted, revoke once
      PURCHASED  → our product? the right buyer?         no  → refuse this request, no refund, investigate
                 → already granted for this token?        yes → answer "already granted", check that consume or acknowledge succeeded
                 → already consumed, but no grant here?   yes → no grant, reconcile by hand
                 → one transaction: move the token from "received" to "granted";
                   exactly one row moved: credit the product; none: do not
                 → consume, or acknowledge for a permanent product
                 → an error? ask Google for the state again, and if the step is not done, retry after a pause
```

- **Never reset a known token.** The token is a unique key, and it is recorded with `INSERT … ON CONFLICT DO NOTHING`. An upsert that writes `received` again turns a granted
  token back into an ungranted one, and the next request credits the product a second time.
- **Checking and then granting is not enough.** The phone and RTDN arrive at the same time, and both manage to read "not granted yet". A conditional transition inside the transaction settles it:
  `UPDATE … SET state = 'granted' WHERE token = ? AND state = 'received'`, and credit the product only if one row changed. A revoke sets `revoked`, and there is no way
  from it to `granted`: a late grant will credit nothing.
- **A consume may have gone through while the answer got lost.** So before a retry, ask for the state (`consumptionState`, `acknowledgementState`) instead of repeating blindly.
  Retry a temporary error with a growing delay; show a permanent one to a person. The queue of unfinished work lives in the database, not in memory.
- **Google will not tell you who the buyer is.** It confirms another person's real token as readily as yours. Pass
  [`obfuscatedAccountId`](https://developer.android.com/google/play/billing/security#verify) with the payment: not an email address or an open id, but an irreversible value. The server gets it back with the purchase and compares.
  Store the value next to the user **before** the payment: when only RTDN arrives, nobody is signed in, and the server finds the user by this value. If there is none, the token stays `received` until someone claims it.
  If it was not passed with the payment, [it will not be in the answer](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2).
- **Wrong buyer: refuse this request only.** Do not refund, consume or revoke. The token may belong to a real buyer who will still claim it, and an automatic refund would let anyone with a stolen token cancel their purchase.
- **The token is the key against repeats.** It is [globally unique](https://developer.android.com/google/play/billing/security#verify). Google explicitly asks you not to look for duplicates by `orderId`:
  not every purchase has one.
- **The state comes only from Google**: `purchaseStateContext.purchaseState` in [`ProductPurchaseV2`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2).
  The same answer has `testPurchaseContext`, the mark of a test purchase. Decide in advance what production does with it.
- **Careful with the old method.** In [`purchases.products`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products) the number `0` means "paid" and `2` means "pending".
  A check like `if (purchaseState)` treats a paid purchase as unpaid and a pending one as paid. `if (!purchaseState)` is wrong too: it is also true when the field is missing or the answer is an error.
  Require a successful answer and an exact value. Anything unknown means no grant.
- **Three days.** Google [refunds and revokes](https://developer.android.com/google/play/billing/integrate#process) a purchase that is not acknowledged. Consume counts as acknowledge.
  For a delayed payment the clock [starts at the move to `PURCHASED`](https://developer.android.com/google/play/billing/integrate#pending). For a license tester it is
  [three minutes](https://developer.android.com/google/play/billing/test/one-time) instead of three days.
  **[Observed]** An order with a slow card became paid in the console a little over a minute after the purchase. Nobody acknowledged it, and at the next look, less than
  six minutes later, it was already refunded, although nobody had pressed refund. That fits three minutes, but the exact moment was not measured.
  The lesson: once granted, consume or acknowledge right away.
- **The phone may disappear.** There are two sources: the client itself on every start, and [RTDN](https://developer.android.com/google/play/billing/lifecycle/one-time) to the server. For one-time products
  RTDN are enabled separately. A notification is a reason to ask Google, not a proof. Test purchases
  [can have a separate topic](https://developer.android.com/google/play/billing/getting-ready#test-topic-routing).
- **RTDN are not the only way to follow a pending purchase.** If the client sent the token at once, a scheduled job can ask Google about every unfinished one, grant it when it is paid and repeat a failed consume. Run it often enough for several tries within three days, or within three minutes in a trial.
  The job needs no Pub/Sub, but it cannot know a token the client never delivered. RTDN cover that gap.
- **Keep what the purchase is for.** If a product goes to something other than the buyer, such as a team or a project, a notification will not name it: Google returns the token and `obfuscatedAccountId`, not your context. Store the target and the offer on the server before the payment, and again with the token.
- **The target is gone** (the team was deleted while the payment was pending): nothing is granted, so **do not consume**. A consumed purchase with no grant is money taken for nothing. Let the buyer choose another target, or return the money.
- **Find out about refunds yourself**: through RTDN and the [Voided Purchases API](https://developers.google.com/android-publisher/voided-purchases). It shows the last 30 days and only
  refunds with revoke. A refund with revoke can overtake a grant: remember an unknown token, so that a late grant sees it.
- **A refund without revoke** returns the money, [keeps the entitlement and sends no notification](https://developer.android.com/google/play/billing/integrate#rejected-purchases). Google does not say which state such a purchase shows. It may still read `PURCHASED` **[Assumed]**:
  look at `refundableQuantity` before granting, and decide in advance whether you grant a purchase whose money was returned.
- **To refuse a paid purchase of your own buyer** means to [return the money yourself](https://developer.android.com/google/play/billing/integrate#rejected-purchases) through `orders.refund` with `revoke=true`, not to wait three days.
- **Several items in one purchase.** It is simpler not to enable multi-quantity: then `quantity` is always 1. If you do enable it, "revoked" is a number, not a flag: out of three items one may be refunded,
  and later [another](https://developer.android.com/google/play/billing/rtdn-reference). Store how many were granted and how many revoked, and compare with `refundableQuantity`. The Voided Purchases API shows such refunds
  only with [`includeQuantityBasedPartialRefund=true`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.voidedpurchases/list).
- **The token is a secret.** Do not write it to logs in full.

## Access to Google

- [ ] The Google Play Developer API is enabled in Google Cloud, a service account is created, and Play Console [gives it permissions](https://developer.android.com/google/play/billing/getting-ready#dev-api) for this app only: [View financial data, orders, and cancellation survey responses, and Manage orders and subscriptions](https://developers.google.com/android-publisher/getting_started).
- [ ] The key is stored as a secret, not in the repository and not in the app.
- [ ] **Before the product is turned on**, everything that works without a purchase is checked: the service account gets an access token, a request with a made-up purchase token fails because of the token and not because of permissions,
  a test RTDN arrived, fake answers are handled.
- [ ] **On the first test purchase**, a request with a real token is checked. There is no earlier source of one. If it fails, turn the product off and investigate.

| What you need | Method |
|---|---|
| The state of a purchase | [`purchases.productsv2.getproductpurchasev2`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2/getproductpurchasev2) |
| Consume a consumable | [`purchases.products.consume`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products/consume) |
| Acknowledge a permanent product | [`purchases.products.acknowledge`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products/acknowledge) |
| Return the money and take the product back | [`orders.refund`](https://developers.google.com/android-publisher/api-ref/rest/v3/orders/refund) with `revoke=true`; takes the order ID, not the token |
| Answer a payment dispute | [`orders.reviewrefund`](https://developers.google.com/android-publisher/api-ref/rest/v3/orders/reviewrefund); it says whether you want the refund granted, so the owner decides |
| Find revoked purchases | [`purchases.voidedpurchases.list`](https://developers.google.com/android-publisher/voided-purchases) |

To look at the state by hand when the answers disagree:

```sh
python3 - <<'EOF'
import getpass, json, urllib.parse, urllib.request
access = getpass.getpass("Access token: ")
token = urllib.parse.quote(getpass.getpass("Purchase token: "), safe="")
url = ("https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"
       "com.example.app/purchases/productsv2/tokens/" + token)
request = urllib.request.Request(url, headers={"Authorization": "Bearer " + access})
answer = json.load(urllib.request.urlopen(request))
print(answer.get("purchaseStateContext"), answer.get("acknowledgementState"))
print("test purchase:", "testPurchaseContext" in answer)
for item in answer.get("productLineItem", []):
    offer = item.get("productOfferDetails", {})
    print(item.get("productId"), offer.get("quantity"), offer.get("consumptionState"))
EOF
```

Both tokens are typed without being shown. Do not put them into a `curl` command: process arguments [are visible in `ps`](https://curl.se/docs/faq.html). The full answer is not printed on purpose: it contains the order number.

| Field in the answer | What it tells you |
|---|---|
| `purchaseStateContext.purchaseState` | `PENDING`, `PURCHASED`, `CANCELLED` |
| `testPurchaseContext` | Present only for a test purchase |
| `acknowledgementState` | Whether it is acknowledged |
| `productLineItem[].productOfferDetails.consumptionState` | Whether it is consumed |
| `productLineItem[].productId` | What was bought |
| `productLineItem[].productOfferDetails.quantity`, `refundableQuantity` | How many were bought and how many are not refunded yet |
| `obfuscatedExternalAccountId` | For whom, if you passed it with the payment |
| `purchaseCompletionTime` | When it was paid; a pending one has none |

## RTDN notifications

Real-time developer notifications (RTDN) are set up [once per app](https://developer.android.com/google/play/billing/getting-ready#configure-rtdn): a Pub/Sub topic, the publish right for Google Play, the topic address in the console (Monetize with Play → Monetization setup).

- [ ] **Subscriptions, voided purchases, and all one-time products** is selected. With the other option you [will not be told](https://developer.android.com/google/play/billing/getting-ready#enable-rtdn) about one-time purchases.
- [ ] Test purchases have a [separate topic](https://developer.android.com/google/play/billing/getting-ready#test-topic-routing).
- [ ] **Send test notification** was pressed, and the message reached your code, not only Pub/Sub.
- [ ] The endpoint checks that the message comes from your Pub/Sub subscription and does not trust its content: it takes the token and asks Google.
- [ ] A repeat of the same `messageId` [changes nothing](https://developer.android.com/google/play/billing/lifecycle).
- [ ] A processing error does not lose the message: success is reported after the write to the database.

| Notification | When | What to do |
|---|---|---|
| `ONE_TIME_PRODUCT_PURCHASED` | [Paid](https://developer.android.com/google/play/billing/lifecycle/one-time), also after a wait | Ask Google, grant |
| `ONE_TIME_PRODUCT_CANCELED` | The wait did not end in a payment, or the purchase was revoked | Ask Google; if granted, revoke |
| `ONE_TIME_PRODUCT_REWARDED` | The product was given through [Play Games Rewards](https://developer.android.com/google/play/billing/lifecycle/one-time) | Ask Google, grant and finish as usual; it has no order ID |
| `voidedPurchaseNotification` | [Refund with revoke, chargeback](https://developer.android.com/google/play/billing/rtdn-reference) | Revoke once. With `refundType` = 2 some of the items were refunded: revoke that many, and such a notification can come again |
| `pendingRefundReviewNotification` | The person disputed the payment | [Answer within 24 hours](https://developer.android.com/google/play/billing/rtdn-reference) through `orders.reviewrefund`, do not take the product back yet |
| `testNotification` | The test button was pressed | Record that it arrived |
| Any other type | Google added a new one | Record it, do not fail |

## Automated server tests

Replace Google with a fake answer. No real card is needed for this.

- [ ] `PENDING` → no grant, no consume; then `PURCHASED` → granted.
- [ ] `PENDING`, then `CANCELLED` → never granted.
- [ ] Two simultaneous requests with one token → one credit. Test against a real database, not a fake one.
- [ ] The same token arrives again after the grant and before consume → no second credit.
- [ ] A revoke arrives before the grant → no grant.
- [ ] Consume went through, the answer got lost → the retry broke nothing.
- [ ] Google answered with an error or not at all → no grant, the task stays in the queue.
- [ ] Someone else's `obfuscatedExternalAccountId`, another product, another app → refused, and nothing is refunded or consumed.
- [ ] Google's answer has no state, or an unknown one → no grant.
- [ ] A purchase already consumed but missing from the database → reconciled by hand.
- [ ] `quantity` above one → that many granted, or an honest refusal.
- [ ] Of three items one was refunded, then another → two revoked; a repeated notification changes nothing.
- [ ] A test purchase in production → whatever you decided in advance.
- [ ] The target of the purchase is gone → no grant and no consume.
- [ ] The buyer's account is deleted → their purchase records are handled by your deletion rules, and a late token does not grant again.
- [ ] The token appears in no log.

## What to watch after launch

- paid but not granted for longer than a few minutes;
- granted but not acknowledged: in three days Google returns the money;
- the share of refunds and cancellations. Google links a rise in cancellations to [granting in `PENDING`](https://developer.android.com/google/play/billing/security#verify);
- RTDN are silent while purchases are happening.
