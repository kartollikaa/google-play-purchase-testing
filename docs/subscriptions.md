# Subscriptions: what changes

The rest of the guide is about one-time products. Preparation, test cards and the window check are the same, but **the clean-up is different**: [turning the plan off is not enough](#clean-up-after-subscriptions). Only the differences are here. **We have not tried subscriptions**; everything below comes from the [documentation](https://developer.android.com/google/play/billing/test/subscriptions).

## How a subscription differs

| | One-time product | Subscription |
|---|---|---|
| State on the server | `purchases.productsv2` | [`purchases.subscriptionsv2.get`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2) |
| Finishing | Consume or acknowledge | [`purchases.subscriptions.acknowledge`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptions/acknowledge); there is no consume |
| What to acknowledge | Every purchase | Auto-renewing: [the first purchase and a plan change](https://developer.android.com/google/play/billing/lifecycle/subscriptions), renewals need none. Prepaid: the first purchase **and every top-up** |
| Access lasts | Until consume, or forever | Until `lineItems[].expiryTime`, and that time changes |
| Events after the purchase | A refund | Renewal, cancellation, payment problem, pause, plan change, refund |
| Refuse and return the money | `orders.refund` with `revoke=true` | [`purchases.subscriptionsv2.revoke`](https://developer.android.com/google/play/billing/integrate#rejected-purchases) |

### Prepaid plans

A top-up is a new purchase with a new token; the previous one is in `linkedPurchaseToken`. You have [three days](https://developer.android.com/google/play/billing/lifecycle/subscriptions) to acknowledge it, or half the plan's length if the plan is shorter than a week.
If you do not acknowledge a top-up, Google revokes it **and the rest of the subscription**.

## Time runs faster

For a license tester a subscription [renews at most six times](https://developer.android.com/google/play/billing/test/subscriptions#renewals) and then ends by itself.

| Real period | In a test | | Feature | In a test |
|---|---|---|---|---|
| 1 week, 1 month | 5 minutes | | Free trial | 3 minutes |
| 3 months | 10 minutes | | Grace period | 5 minutes |
| 6 months | 15 minutes | | Account hold | 10 minutes |
| 1 year | 30 minutes | | Pause of 1, 2, 3 months | 5, 10, 15 minutes |

**Careful with the acknowledge deadline.** On the same Google page the text says "3 minutes" and the table says "5 minutes". Plan for three.

You do not have to wait: Play Billing Lab [moves the subscription](https://developer.android.com/google/play/billing/test/subscriptions#subscription-state-transition) to renewal, grace period or account hold at a tap. Acknowledge it first.

## States and access

In the answer every name starts with `SUBSCRIPTION_STATE_`. The meanings are [at Google](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2). Besides the state, check that `lineItems` has **your** product and that its `expiryTime` has not passed.

| `subscriptionState` | Give access? |
|---|---|
| `ACTIVE` | Yes |
| `IN_GRACE_PERIOD` | Yes: the payment failed, but access stays while the person is asked to update the card |
| `CANCELED` | **Yes, until `expiryTime`.** Cancelling means "do not renew", not "take away" |
| `ON_HOLD`, `PAUSED` | No |
| `EXPIRED` | No |
| `PENDING` | Not yet for this purchase |
| `PENDING_PURCHASE_CANCELED` | Not for this purchase. But if it was changing an active subscription, [ask about the previous one](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2) by `linkedPurchaseToken`: it may still be in force |

**Do not take access away because of one token.** First check whether the person has another active subscription or one linked to this.

## Cases

| # | Case | What to expect |
|---|---|---|
| S1 | Buy, wait for a renewal | `expiryTime` moved; there is no second grant and no second acknowledge |
| S2 | Wait for the end after six renewals | Access is closed |
| S3 | Cancel in Google Play | Access until the end of the period, then closed |
| S4 | Cancel and restore before the end of the period | Access was never interrupted |
| S5 | A renewal with a declined card: grace period, then account hold | First access and a request to update the card, then closed |
| S6 | Fix the card during account hold | Access is back |
| S7 | Pause and resume | Closed and open again |
| S8 | Free trial, then the first payment | Access all along; no second free trial is given. To repeat it, use [Play Billing Lab](https://developer.android.com/google/play/billing/test/subscriptions#trial-offers) |
| S9 | Change the plan up and down | The old token is replaced: the new one has [`linkedPurchaseToken`](https://developer.android.com/google/play/billing/security#verify). There is one access, not two |
| S10 | Refund with revoke | Access is closed at once |
| S11 | Change the price **only in Play Billing Lab**: Subscription settings → Manage → the test subscription → the new price → [Apply](https://developer.android.com/google/play/billing/test/subscriptions#price-changes) | The new price from the next renewal, for this tester only. If consent is needed and not given, the subscription is cancelled. **Do not touch the price in Play Console:** real people will see it |
| S12 | A prepaid plan with a slow card. Needs [support in the app](#differences-between-clients) | Access only after the payment |
| S13 | Top up an active prepaid plan | The new token is acknowledged, the time is added to what was left |
| S14 | Change the plan with a slow card that later declines | The change is cancelled, the previous subscription works |
| S15 | Buy again after the end from Google Play, not from the app | The new purchase is found and acknowledged |

For a tester the "resubscribe" and "pause" buttons are [always on](https://developer.android.com/google/play/billing/test/subscriptions), even if they are off in the console. Only an ordinary account shows how the app behaves without them.

## Differences between clients

- **Native:** the product type is `SUBS`; the payment takes an [offer token](https://developer.android.com/google/play/billing/integrate#launch); suspended subscriptions appear in the list only if you [ask for them](https://developer.android.com/google/play/billing/integrate#process), and give no access.
- **TWA:** the same `sku`; a plan change goes through [`oldSku` and `purchaseToken`](https://developers.google.com/chromeos/app-development/publish/pwa-play-billing). **[Code]** If a subscription has several offers, the current library
  [takes the first](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PlayBillingWrapper.java): check that it is the right one.
- **Pending payment for a prepaid plan** is enabled separately: [`enablePrepaidPlans()`](https://developer.android.com/reference/com/android/billingclient/api/PendingPurchasesParams.Builder). **[Code]** In a TWA the current library
  [enables only one-time products](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PlayBillingWrapper.java): S12 cannot be tested there without changing the shell yourself.
- **Both:** give the person a visible way to cancel the subscription.

## Clean up after subscriptions

Turning a base plan off only stops new purchases. Subscriptions already bought [keep renewing until they are cancelled](https://support.google.com/googleplay/android-developer/answer/140504?hl=en).

- [ ] All offers and base plans turned on for the trial are off; the page has been reloaded.
- [ ] Every **auto-renewing** test subscription is cancelled in Google Play or revoked from the server.
- [ ] Each one is checked with `purchases.subscriptionsv2.get`: `CANCELED` or `EXPIRED`. "It will end by itself" is not a check.
- [ ] A **prepaid** plan does not renew and [cannot be cancelled](https://developer.android.com/google/play/billing/lifecycle/subscriptions). Wait for `EXPIRED`, or revoke it if the plan for the trial allows that.
- [ ] After a cancelled plan change, the previous subscription is checked as well: it may still be active.
- [ ] There are no subscriptions by outsiders in the orders. If there are, the owner decides: that person will keep paying.
