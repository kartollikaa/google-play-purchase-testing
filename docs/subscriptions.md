# Подписки: что меняется

Остальная инструкция — о разовых товарах. Подготовка, тестовые карты и проверка окна те же, а **уборка другая**: [выключить тариф мало](#уборка-после-подписок). Здесь только отличия. **Мы подписки не пробовали**, всё ниже — из [документации](https://developer.android.com/google/play/billing/test/subscriptions).

## Чем подписка отличается

| | Разовый товар | Подписка |
|---|---|---|
| Состояние на сервере | `purchases.productsv2` | [`purchases.subscriptionsv2.get`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2) |
| Завершение | Consume или acknowledge | [`purchases.subscriptions.acknowledge`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptions/acknowledge); consume не бывает |
| Что подтверждать | Каждую покупку | С автопродлением — [первую покупку и смену тарифа](https://developer.android.com/google/play/billing/lifecycle/subscriptions), продления не нужно. Предоплаченный тариф — первую покупку **и каждое пополнение** |
| Право | До consume или навсегда | До `lineItems[].expiryTime`, и это время меняется |
| Событий после покупки | Возврат | Продление, отмена, долг, пауза, смена тарифа, возврат |
| Отказать и вернуть деньги | `orders.refund` с `revoke=true` | [`purchases.subscriptionsv2.revoke`](https://developer.android.com/google/play/billing/integrate#rejected-purchases) |

### Предоплаченный тариф

Пополнение — это новая покупка с новым token; прежний лежит в `linkedPurchaseToken`. На подтверждение дают [три дня](https://developer.android.com/google/play/billing/lifecycle/subscriptions), а если тариф короче недели — половину его срока.
Не подтвердили пополнение — Google отзовёт и его, **и остаток подписки**.

## Время идёт быстрее

У license tester подписка [продлевается не больше шести раз](https://developer.android.com/google/play/billing/test/subscriptions#renewals) и заканчивается сама.

| Настоящий период | В тесте | | Возможность | В тесте |
|---|---|---|---|---|
| 1 неделя, 1 месяц | 5 минут | | Free trial | 3 минуты |
| 3 месяца | 10 минут | | Grace period | 5 минут |
| 6 месяцев | 15 минут | | Account hold | 10 минут |
| 1 год | 30 минут | | Пауза на 1, 2, 3 месяца | 5, 10, 15 минут |

**Осторожно со сроком acknowledge.** На той же странице Google в тексте сказано «3 минуты», а в таблице «5 минут». Рассчитывайте на три.

Ждать не обязательно: Play Billing Lab [переводит подписку](https://developer.android.com/google/play/billing/test/subscriptions#subscription-state-transition) в продление, grace period или account hold по нажатию. Сначала её нужно подтвердить.

## Состояния и право

В ответе у каждого имени приставка `SUBSCRIPTION_STATE_`. Смысл — [у Google](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2). Кроме состояния проверьте, что в `lineItems` **ваш** товар и его `expiryTime` не прошло.

| `subscriptionState` | Давать доступ? |
|---|---|
| `ACTIVE` | Да |
| `IN_GRACE_PERIOD` | Да: оплата не прошла, но доступ сохраняют и просят обновить карту |
| `CANCELED` | **Да, до `expiryTime`.** Отмена значит «не продлевать», а не «отобрать» |
| `ON_HOLD`, `PAUSED` | Нет |
| `EXPIRED` | Нет |
| `PENDING` | По этой покупке ещё нет |
| `PENDING_PURCHASE_CANCELED` | По этой покупке нет. Но если она меняла действующую подписку, [спросите прежнюю](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.subscriptionsv2) по `linkedPurchaseToken`: та могла остаться в силе |

**Не отбирайте доступ по одному token.** Сначала посмотрите, нет ли у человека другой действующей подписки или связанной с этой.

## Случаи

| # | Случай | Чего ждать |
|---|---|---|
| S1 | Купить, дождаться продления | `expiryTime` сдвинулся; второй выдачи и второго acknowledge нет |
| S2 | Дождаться конца после шести продлений | Доступ закрыт |
| S3 | Отменить в Google Play | Доступ до конца периода, потом закрыт |
| S4 | Отменить и вернуть до конца периода | Доступ не прерывался |
| S5 | Продление с отказом карты: grace period, затем account hold | Сначала доступ и просьба обновить карту, потом закрыт |
| S6 | Исправить карту во время account hold | Доступ вернулся |
| S7 | Пауза и возобновление | Закрыт и открыт снова |
| S8 | Free trial, затем первая оплата | Доступ всё время; второй раз пробный период не дают. Для повтора — [Play Billing Lab](https://developer.android.com/google/play/billing/test/subscriptions#trial-offers) |
| S9 | Сменить тариф вверх и вниз | Старый token заменён: в новом есть [`linkedPurchaseToken`](https://developer.android.com/google/play/billing/security#verify). Доступ один, а не два |
| S10 | Возврат с отзывом | Доступ закрыт сразу |
| S11 | Изменить цену **только в Play Billing Lab**: Subscription settings → Manage → тестовая подписка → новая цена → [Apply](https://developer.android.com/google/play/billing/test/subscriptions#price-changes) | Новая цена со следующего продления и только у этого тестировщика. Не согласился, когда согласие нужно, — подписка отменена. **Цену в Play Console не трогать:** её увидят настоящие люди |
| S12 | Предоплаченный тариф медленной картой. Нужна [поддержка в приложении](#отличия-клиентов) | Доступ только после оплаты |
| S13 | Пополнить действующий предоплаченный тариф | Новый token подтверждён, срок прибавился к остатку |
| S14 | Сменить тариф медленной картой, которая потом откажет | Смена отменена, прежняя подписка работает |
| S15 | Купить снова после окончания из Google Play, а не из приложения | Новая покупка найдена и подтверждена |

У тестировщика кнопки «возобновить» и «пауза» [включены всегда](https://developer.android.com/google/play/billing/test/subscriptions), даже если в консоли выключены. Как приложение ведёт себя без них, видно только обычному аккаунту.

## Отличия клиентов

- **Нативное:** тип товара `SUBS`; при оплате передают [offer token](https://developer.android.com/google/play/billing/integrate#launch); приостановленные подписки видны в списке, только если [попросить](https://developer.android.com/google/play/billing/integrate#process), и доступа не дают.
- **TWA:** `sku` тот же, смена тарифа — через [`oldSku` и `purchaseToken`](https://developers.google.com/chromeos/app-development/publish/pwa-play-billing). **[Код]** Если у подписки несколько offers, текущая библиотека
  [берёт первый](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PlayBillingWrapper.java): проверьте, что он тот.
- **Ожидающая оплата предоплаченного тарифа** включается отдельно: [`enablePrepaidPlans()`](https://developer.android.com/reference/com/android/billingclient/api/PendingPurchasesParams.Builder). **[Код]** В TWA текущая библиотека
  [включает только разовые товары](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PlayBillingWrapper.java): без своей доработки оболочки S12 там не проверить.
- **Обоим:** дайте человеку заметный путь к отмене подписки.

## Уборка после подписок

Выключенный base plan закрывает только новые покупки. Купленные подписки [продлеваются, пока их не отменят](https://support.google.com/googleplay/android-developer/answer/140504?hl=en).

- [ ] Выключены все offers и base plans, которые включали для пробы; страница перезагружена.
- [ ] Каждая тестовая подписка отменена в Google Play или отозвана с сервера.
- [ ] Каждая проверена запросом `purchases.subscriptionsv2.get`: `CANCELED` или `EXPIRED`. «Сама закончится» — не проверка.
- [ ] В заказах нет чужих подписок. Если есть, решает владелец: человек будет платить и дальше.
