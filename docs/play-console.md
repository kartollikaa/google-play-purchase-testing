# Play Console: testers, product, countries

Menu names are as of December 2026 and do change. Changes in Google Play [take time to go live](https://support.google.com/googleplay/android-developer/answer/6334373?hl=en),
sometimes several hours: before you look for a bug, check how long ago you made the change.

## 1. License testing

Manage account → Play apps settings → Monetization settings → **License testing**
([help](https://support.google.com/googleplay/android-developer/answer/6062777?hl=en)).

- [ ] A list of addresses or a Google Group is selected, and **Save changes** is pressed.
- [ ] The page has been reloaded and the selection is still there.
- [ ] The list contains the exact Google account that will pay.

Good to know:

- The list belongs to the developer account, not to one app: the help page places it in the account settings. Think about who you add.
- The account that publishes the apps [always counts as a tester](https://support.google.com/googleplay/android-developer/answer/6062777?hl=en).
- **A testing track member and a license tester are different roles.** The first without the second
  [pays for in-app purchases](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en).

## 2. Testing track

- [ ] The build is in Internal testing; the tester has been added and has opened the invitation link.
- [ ] The app has been installed from Google Play through that link.

**[Observed]** An update on this track was offered on the phone about ten minutes after it was published.

The first time, the link [may take several hours to start working](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en).
Unpublished apps have [limits](https://developer.android.com/google/play/billing/test/setup#spend-limits) on the number and total of purchases per day.
When you hit one, the error appears right in the payment window, and your code is not to blame.

If a build tool uploads through the API:

- [ ] the service account has the [permission to release to testing tracks](https://support.google.com/googleplay/android-developer/answer/9844686?hl=en) **for this very app**;
- [ ] the console shows the new version on the track. **[Observed]** After Google had refused the commit, the tool treated the upload as done. Trust the console, not the exit code.

## 3. The product

Monetize with Play → Products → **One-time products** ([help](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en)).
A product has one or more **purchase options**. The price, the countries and the Draft, Active or Inactive state belong to them.

- [ ] **The product ID is neutral**, with no price or quantity: `credits_pack`, not `credits_100_for_2`. It
  [can be neither changed nor reused](https://support.google.com/googleplay/android-developer/answer/1153481?hl=en).
- [ ] The purchase option ID is just as neutral, for example `buy`.
- [ ] The owner has confirmed the tax category.
- [ ] Buying several at once is off unless the server reads `quantity`: otherwise it will [grant one instead of several](https://developer.android.com/google/play/billing/integrate#mq).

### Price

Google [converts the price once](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en) into local currencies, taking tax and local rules into account.
So prices can differ between countries that share a currency, such as the euro, until you set them by hand. Two things follow:

- the app shows the price it got from Google Play and does not keep its own;
- two products can end up with the same visible price after conversion. Check that the screen copes with it.

### Countries

By default a purchase option is [available in every country](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en). Before activation:

- [ ] one country is left: the country of the tester's **Play account**;
- [ ] New countries/regions is off as well;
- [ ] the page has been reloaded and the number of available countries checked.

The buyer's country is [the country of their Google Play account](https://support.google.com/googleplay/answer/7431675?hl=en), not where they are now.
It can be changed at most once every 90 days, so do not change it for a trial: a license tester can temporarily switch the country in
[Play Billing Lab](https://developer.android.com/google/play/billing/test/regions-and-promos#regions).

**Do not turn on real payment methods in Play Billing Lab.** That mode [switches off everything License testing gives you](https://developer.android.com/google/play/billing/test/regions-and-promos#real-fop-testing), and real money will be charged.

**[Observed]** The console refused to save with no countries at all: one has to stay.

## What outsiders can see

**[Observed]** A product with a price, still a **Draft**, already added an "In-app purchases" line and a price to the app's public page. We did not find this
in the help pages, so do not count on a draft being invisible, or on it always being visible.

- [ ] The owner agreed before a product with a price was created.
- [ ] The public page was opened signed out, before and after, for several countries:
  `https://play.google.com/store/apps/details?id=com.example.app&hl=en&gl=US`, then other `gl` values.
- [ ] An app that definitely sells something was opened the same way. If the line is missing there too, your method is broken, and "nothing is visible" means nothing.

`gl` sets the storefront country. It is a common trick, not a documented interface **[Assumed]**.

## 4. Turn the product on and off

**Activating means selling to everyone**, not only to testers: anyone can buy if their country fits and their installed version lets them reach the payment.

The safest case is an app that exists only in Internal testing: it has no more buyers than invited people. If the app is already public:

- [ ] the owner has accepted the risk of real sales in writing and decided what to do with such a purchase: grant it or refund it;
- [ ] every path to the purchase in the public version has been checked. A hidden button and a server allow-list **do not stop Google from taking the money**: they only stop you from granting the product.
  Google Play itself can also [offer the product outside the app](https://support.google.com/googleplay/android-developer/answer/1153481?hl=en).

Then, in either case:

- [ ] Someone is assigned to turn it off, and the reminder is already set.
- [ ] **Activate**. The time in UTC and the switch-off deadline are written down.
- [ ] After the trial, or if it breaks off: **Deactivate**, reload, state is Inactive.

**A price does not prove that the product can be bought.** **[Observed]** `getDetails()` still returned the price about 50 minutes after the option was turned off, while a payment ended with "Item not available". So check the switch-off in the console, not by the price.

Unpublishing the app is not enough: an active product [can still be bought](https://support.google.com/googleplay/android-developer/answer/1153481?hl=en).
A slow payment may have started before you turned the product off, so the server keeps following started purchases afterwards.

## 5. Orders

Manage account → **Play apps order management** ([help](https://support.google.com/googleplay/android-developer/answer/2741495?hl=en)). This is where you see the order state
and issue refunds. There are two kinds of refund, and the difference matters:

| Refund through the API | Money | Product | Notification |
|---|---|---|---|
| [`orders.refund`](https://developers.google.com/android-publisher/api-ref/rest/v3/orders/refund) with `revoke=true` | Returned | Revoked | `VoidedPurchaseNotification` [arrives](https://developer.android.com/google/play/billing/integrate#rejected-purchases) |
| Without `revoke` | Returned | **Stays** | [Does not arrive](https://developer.android.com/google/play/billing/integrate#rejected-purchases) |

Google will not take back a product that has already been consumed: [that is your server's job](https://developers.google.com/android-publisher/api-ref/rest/v3/orders/refund).

The orders page shows buyers' personal data. Do not put screenshots of it into documents.
