# Trial log: `<app>`, `<date>`

> Keep the filled-in log in a private place. No tokens, order numbers, email addresses, phone serials or payment screenshots.

**Who:** runs the trial: ____; account owner: ____.
**Start (UTC):** ____. **Turn the product off no later than (UTC):** ____. **Who turns it off if the trial breaks off:** ____.
**Phone:** Android ____, Chrome ____, Play Store ____, app ____, installed from ____.

## The owner's consent

| What | Yes or no | When |
|---|---|---|
| A product with a price may become visible on the public page | | |
| While the product is on, outsiders can buy it for real money; what to do with such a purchase: ____ | | |
| Terms, payments profile, tax category | | |

## Before turning the product on

- [ ] License testing is saved, checked after a reload
- [ ] The paying account is on the tester list
- [ ] One country is available, new ones are off, checked after a reload
- [ ] The public page was captured before and after, or there is none; the selling app used for comparison did show the line
- [ ] Another account and a signed-out request get a 404 at the trial location
- [ ] The purchase list can be read without an error
- [ ] The switch-off reminder is set, the responsible person assigned

## After turning it on, before the first payment

- [ ] The price can be read
- [ ] The expanded Google window shows the tester's account
- [ ] The window check refused a wrong card

## Changes to live systems

| Time (UTC) | Where | What changed | How to undo | Undone (UTC) |
|---|---|---|---|---|
| | License testing | | | |
| | Product, countries | | | |
| | Product turned on | | Deactivate | |
| | Server: allow-list, page | | | |

## Cases

Kind of app: native / TWA / WebView / through a plugin. Steps and expectations are in the [case table](../docs/cases.md#the-table). Copy them here **before** the trial. Before every payment: test order, yes; the right card, yes.

| # | Case | Steps | Card | Expected | What the client got | What Google showed: window and order | What the server must do | What the server did | Result | Time (UTC) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Read the price | | — | | | | | | | |
| 2 | Close the window | | | | | | | | | |
| 3 | Card declined | | always declines | | | | | | | |
| 4 | Success | | always approves | | | | | | | |
| 5 | Buy again after consume | | always approves | | | | | | | |
| 6 | Buy again without consume | | always approves | | | | | | | |
| 7 | Paid, not consumed, restart | | always approves | | | | | | | |
| 8 | Do not acknowledge for more than 3 minutes | | always approves | | | | | | | |
| 9 | Slow card, then paid | | slow, approves | | | | | | | |
| 10 | Slow card, then declined | | slow, declines | | | | | | | |
| 11 | Ask for a grant while the payment is pending | | slow, approves | | | | | | | |
| 12 | Payment dispute | | approves, charges back | | | | | | | |
| 13 | Refund by the owner | | always approves | | | | | | | |
| 14 | The network drops or the app is killed | | always approves | | | | | | | |
| 15 | The same token twice | | — | | | | | | | |
| 16 | Another account on the same phone | | always approves | | | | | | | |
| 17 | Someone else's real token and a made-up one | | — | | | | | | | |
| 18 | A permanent product, if you sell one | | always approves | | | | | | | |
| | Cases of your platform: [N1–N9](../docs/native.md#native-only-cases), [T1–T7](../docs/twa.md#twa-only-cases), [S1–S15](../docs/subscriptions.md#cases) | | | | | | | | | |

Result: **matched**, **did not match**, or **not checked** and why.

## Failures

| What we saw | Assumption | One change | Did the error go away? | Proven? |
|---|---|---|---|---|
| | | | | |

## Corrections to this log

- ____ (UTC): it said "____" before; that is wrong because ____.

## Clean-up

- [ ] The product is off, Inactive after a reload. Time (UTC): ____
- [ ] Every purchase has a known end, none are pending
- [ ] There are no orders by outsiders for the trial period, or the owner knows about them
- [ ] The "hold back consume" mode is lifted, the server finishes purchases by itself
- [ ] The page and the allow-list are removed, the tester gets a 404
- [ ] Screenshots, dumps and logs are deleted
- [ ] Left on purpose: ____
