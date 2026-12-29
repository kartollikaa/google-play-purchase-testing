# How a Google Play purchase works

The whole mechanism in one page: who takes part, what they exchange, which states a purchase goes through, and what can go wrong between them. It covers one-time products; [subscriptions](subscriptions.md) differ in the parts named there.

## Who takes part

| Part | What it does | What it does not know |
|---|---|---|
| **Client**: your native app, or your page in a TWA | Shows the price, opens the payment window, passes the token to the server | Whether the server has granted the product. A page also does not know whether the money arrived |
| **Google Play on the phone** | Shows the window, takes the payment, keeps the purchase list of the Google account | Which user of your service is signed in, unless you pass `obfuscatedAccountId` |
| **Your server** | Asks Google for the state, grants, finishes, revokes | Anything about the purchase until a token or a notification arrives |
| **Google Play Developer API** | Answers the server: state, `obfuscatedAccountId`, quantity, test or not | Whether you granted the product |
| **RTDN** (notifications through Pub/Sub) | Tells the server that something changed | It is a hint, not a proof: the server still asks the API |
| **Play Console** | Holds the product, price, countries, testers and orders | |

## What they exchange

| Thing | What it is | Rule |
|---|---|---|
| Product ID | The name of the product, `credits_pack` | [Cannot be changed or reused](https://support.google.com/googleplay/android-developer/answer/1153481?hl=en) |
| Purchase option | The price, countries and state of a product | The app gets only an [Active](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en) one |
| Purchase token | The key of one purchase | [Globally unique](https://developer.android.com/google/play/billing/security#verify). A secret. Not a payment |
| Order ID | The number of an order, `GPA.…` | [Not every purchase has one](https://developer.android.com/google/play/billing/security#verify). Do not use it as a key |
| `obfuscatedAccountId` | Your mark of the buyer, passed with the payment | Comes back [from the API](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2) as `obfuscatedExternalAccountId` |

## Two independent states

Mixing these up causes most bugs. Google tracks the **payment**; you track the **grant**.

**Google's state of a purchase**, from [`purchases.productsv2`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2):

| From | Event | To |
|---|---|---|
| — | paid at once | `PURCHASED` |
| — | the payment is not finished yet, for example a slow payment method | `PENDING` |
| `PENDING` | the money arrived | `PURCHASED` |
| `PENDING` | the payment failed or ran out of time | `CANCELLED` |
| `PURCHASED` | nobody consumed or acknowledged it in time, or it was fully [refunded with revoke](https://developer.android.com/google/play/billing/lifecycle/one-time) | `CANCELLED` |
| `PURCHASED` | refunded without revoke | The money is back, [the entitlement stays, no notification comes](https://developer.android.com/google/play/billing/integrate#rejected-purchases). The state is not documented |

A window that was closed or a card that was declined at once leaves no token. **An error on the client does not prove that this is what happened:** ask for the purchase list before you offer another payment.

**Your state of the same token**, in your database, for a purchase of one item:

| From | Condition | To | Side effect |
|---|---|---|---|
| — | a token arrived from the client or a notification | `received` | none. If the token is already known, its state does not change |
| `received` | Google says `PURCHASED`; the product and buyer match; it is not consumed yet | `granted` | credit the product, in the same transaction |
| `granted` | consume or acknowledge succeeded | `granted`, finished | the person can buy a consumable again |
| `received` | Google says `CANCELLED` | `revoked` | none |
| `granted` | a full refund with revoke is confirmed: the state is `CANCELLED`, or the Voided Purchases API lists it | `revoked` | take the product back once |

A refund without revoke and a payment dispute change nothing here. If you sell several items in one purchase, count granted and revoked items instead of using one flag ([how](server.md#what-the-server-must-do)).

There is no way from `revoked` to `granted`. The transition to `granted` is one conditional update, so two simultaneous requests credit once. The full algorithm is in [server.md](server.md#what-the-server-must-do).

## The normal sequence

1. The client connects and asks Google Play for unfinished purchases and for the price.
2. The person taps Buy. The client opens the payment window and passes `obfuscatedAccountId`.
3. Google Play takes the payment. The client gets a token, for a pending payment too.
4. The client sends the product ID and the token to the server. It does not grant anything itself.
5. The server records the token, asks the API and, for `PURCHASED`, grants once.
6. The server [consumes or acknowledges](https://developer.android.com/google/play/billing/integrate#process) and answers the client.
7. The client shows what the server answered.

**Without a server.** If a purchase gives nothing that can be stolen or lost, such as a tip, a native app may consume it by itself: only when it is `PURCHASED`, and again on every start for the ones left over. As soon as the purchase unlocks something, use the server:
Google [recommends checking there](https://developer.android.com/google/play/billing/security#verify).

Consume finishes a product that can be bought again. Acknowledge finishes a permanent one. One of them is enough: [consume counts as acknowledge](https://developer.android.com/google/play/billing/integrate#process).

## What breaks the sequence, and what repairs it

| What happens | What repairs it |
|---|---|
| The payment is `PENDING` | Grant nothing. RTDN report the outcome to the server, or [a job asks Google](server.md#what-the-server-must-do). The client checks again when it next starts |
| The app closed between steps 3 and 4 | On the next start the purchase is in the list, and the client sends its token. RTDN can tell the server earlier; if the server has already consumed the purchase, the list is empty and the product is granted |
| Only RTDN arrives, nobody is signed in | Find the user by `obfuscatedExternalAccountId`; if there is none, keep `received` until someone claims it |
| The client and RTDN arrive together | The conditional update: only one of them moves `received` to `granted` |
| The server granted, but consume failed or its answer was lost | Ask for the state, then repeat consume if it is not done |
| A full refund with revoke arrives before the grant | Remember the token as `revoked`, so that the late grant fails |
| Someone sends another person's real token | Compare `obfuscatedExternalAccountId` with the signed-in user. Refuse the request; do not refund the real buyer |
| The person bought outside the app, for example with a promo code | The purchase appears in the list with no `obfuscatedAccountId`. Decide in advance who gets it |

## Clocks

| What | Real purchase | License tester |
|---|---|---|
| Time to consume or acknowledge, counted from `PURCHASED` | [3 days](https://developer.android.com/google/play/billing/integrate#process) | [3 minutes](https://developer.android.com/google/play/billing/test/one-time) |
| A slow test card is decided | — | [after a few minutes](https://developer.android.com/google/play/billing/test/one-time) |
| Answer to a payment dispute | [24 hours](https://developer.android.com/google/play/billing/rtdn-reference) | A test card [triggers the same request](https://developer.android.com/google/play/billing/test/one-time) |
| Voided Purchases API looks back | [30 days](https://developers.google.com/android-publisher/voided-purchases) | not checked |

## What a native app and a TWA learn differently

| Question | Native app | Page in a TWA |
|---|---|---|
| Is the payment pending? | Yes, it can see that | It cannot tell |
| Was it a cancel or a decline? | Different response codes are possible | **[Observed]** The same `AbortError`, [also for two other endings](cases.md#a-page-cannot-tell-a-decline-from-a-cancel) |
| Did a pending payment clear while the app was open? | The listener is called again [if there is a connection](https://developer.android.com/google/play/billing/integrate#pending) | Nothing arrives; ask your server |

The rest of the comparison is in [platforms.md](platforms.md#comparison).

## Words

- **License tester**: a Google account from the License testing list. It pays with test cards.
- **Testing track**: a way to deliver a build to invited people. It does not make purchases free.
- **Consumable**: a product that can be bought again after consume, such as a pack of credits.
- **Permanent product** (non-consumable): bought once, acknowledged, never consumed.
- **Consume**: tells Google that a consumable was delivered and can be bought again. **Acknowledge**: tells Google that a purchase was delivered, without making it available again.
- **Grant**: your server gives the product to the person. **Revoke**: it takes the product back.
- **TWA**: Trusted Web Activity, a website that Chrome shows inside an Android app.
- **RTDN**: Real-time developer notifications, Google's messages to your server.
