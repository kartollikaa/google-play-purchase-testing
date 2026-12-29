# Случаи

Пустая таблица для заполнения — в [журнале](../templates/trial-log.md). Здесь — что делать и чего ждать.

## Тестовые карты

License tester видит в окне оплаты особые способы платежа. Их поведение описано [у Google](https://developer.android.com/google/play/billing/test/one-time);
названия в окне могут немного отличаться («Test card…» или «Test instrument…»).

| Карта | Для чего |
|---|---|
| Test card, always approves | Успех, consume, повторная покупка |
| Test card, always declines | Отказ банка |
| Slow test card, approves after a few minutes | `PENDING`, затем `PURCHASED` |
| Slow test card, declines after a few minutes | `PENDING`, затем отмена |
| Test card, approves then charges back | Оплата, затем спор о платеже |

## Главный урок: token — не оплата

**[Наблюдение]** С медленной картой страница в TWA получила обычный успешный ответ **с purchase token** через четыре секунды после нажатия. Слова «pending» в нём
не было. В консоли заказ в это время ещё ждал оплаты (в русской — «На рассмотрении»).

**[Код]** Это объяснимо. Billing-модуль Android Browser Helper при ответе `OK`
[отдаёт странице только token](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PaymentActivity.java),
без состояния. `listPurchases()` тоже не поможет: по [спецификации](https://wicg.github.io/digital-goods/) в ответе только `itemId` и `purchaseToken`.

В Android-приложении состояние видно: [`getPurchaseState()`](https://developer.android.com/google/play/billing/integrate#pending). Но выдавать товар всё равно лучше серверу.

## Что обязан сервер

```text
получил token
  → записать его как «получен». Это ещё не владелец и не выдача
  → спросить у Google состояние
      PENDING    → не выдавать, не acknowledge, не consume; спросить позже
      CANCELLED  → не выдавать; если уже выдано — отозвать один раз
      PURCHASED  → товар наш? покупатель тот?          нет → не выдавать, разобраться
                 → уже выдано по этому token?          да  → ответить «уже выдано», проверить последний шаг
                 → уже consumed, а выдачи у нас нет?   да  → не выдавать, на ручную сверку
                 → одна транзакция: перевести token «получен» → «выдан»;
                   перевелась ровно одна запись — начислить, ни одной — не начислять
                 → consume, а для вечного товара acknowledge
                 → ошибка? снова спросить состояние у Google, и если шаг не сделан — повторить с паузой
```

- **Проверить, а потом выдать — мало.** Телефон и RTDN приходят одновременно, и оба успевают прочитать «ещё не выдано». Решает условный переход внутри транзакции:
  `UPDATE … SET state = 'granted' WHERE token = ? AND state = 'received'`, начисление только если изменилась одна строка. Отзыв ставит `revoked`, и из него
  в `granted` пути нет: запоздалая выдача ничего не начислит.
- **Consume мог пройти, а ответ потеряться.** Поэтому перед повтором спрашивают состояние (`consumptionState`, `acknowledgementState`), а не бьют вслепую.
  Временную ошибку повторяют с растущей паузой, постоянную показывают человеку. Очередь незаконченного хранится в базе, а не в памяти.
- **Кто покупатель, Google сам не скажет.** Настоящий token другого человека он подтвердит так же охотно, как ваш. Передавайте в оплату
  [`obfuscatedAccountId`](https://developer.android.com/google/play/billing/security#verify): не почту и не открытый id, а необратимое значение. Сервер получит его вместе с покупкой и сверит.
  Не передали при оплате — [в ответе его не будет](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2).
- **Token — ключ от повторов.** Он [уникален во всём мире](https://developer.android.com/google/play/billing/security#verify). Google прямо просит не искать повторы по `orderId`:
  он есть не у каждой покупки.
- **Состояние — только от Google**: `purchaseStateContext.purchaseState` в [`ProductPurchaseV2`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2).
  Там же `testPurchaseContext` — признак тестовой покупки. Решите заранее, что production с ней делает.
- **Осторожно со старым методом.** В [`purchases.products`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products) число `0` значит «оплачено», `2` — «ждёт».
  Проверка вида `if (purchaseState)` поймёт всё наоборот.
- **Три дня.** Покупку без acknowledge Google [возвращает и отзывает](https://developer.android.com/google/play/billing/integrate#process). Consume тоже считается за acknowledge.
  Для отложенной оплаты срок [идёт с перехода в `PURCHASED`](https://developer.android.com/google/play/billing/integrate#pending). У license tester вместо трёх дней
  [три минуты](https://developer.android.com/google/play/billing/test/one-time).
  **[Наблюдение]** Заказ с медленной картой стал в консоли оплаченным чуть больше чем через минуту. Его никто не подтвердил, и при следующем взгляде, меньше чем
  через шесть минут, он был уже возвращён, хотя возврат никто не нажимал. Это согласуется с тремя минутами, но точный момент не измеряли.
  Вывод: выдал — сразу consume или acknowledge.
- **Телефон может пропасть.** Источников два: сам клиент при каждом старте и [уведомления RTDN](https://developer.android.com/google/play/billing/lifecycle/one-time) на сервер. Для разовых товаров
  RTDN включают отдельно. Уведомление — повод спросить Google, а не доказательство. Для тестовых покупок
  [можно завести отдельный topic](https://developer.android.com/google/play/billing/getting-ready#test-topic-routing).
- **Возвраты узнают сами**: через RTDN и [Voided Purchases API](https://developers.google.com/android-publisher/voided-purchases). Он показывает последние 30 дней и только
  возвраты с отзывом права. Возврат может обогнать выдачу: неизвестный token надо запомнить, чтобы запоздалая выдача его увидела.
- **Отказать в оплаченной покупке** — значит [вернуть деньги самому](https://developer.android.com/google/play/billing/integrate#rejected-purchases) через `orders.refund` с `revoke=true`, а не ждать трёх дней.
- **Token — секрет.** Не пишите его в лог целиком.

## Таблица

В графе «Чего ждать» — документация, если не указано иное. «Клиент» — приложение или страница.

| # | Случай и шаги | Карта | Чего ждать | Что должен сервер |
|---|---|---|---|---|
| 1 | **Прочитать цену** | — | Цена из консоли в валюте Play-аккаунта | — |
| 2 | **Закрыть окно**, не платя | любая | Android: [`USER_CANCELED`](https://developer.android.com/google/play/billing/errors). Web: [`AbortError`](https://www.w3.org/TR/payment-request/#user-aborts-the-payment-request-algorithm). **[Наблюдение]** TWA: «Payment app returned RESULT_CANCELED code…» | Ничего не выдавать |
| 3 | **Отказ карты** | always declines | Товара нет. **[Наблюдение]** Окно: «Error, Declined by always denied test instrument», кнопка «Got it»; страница получила **тот же** `AbortError`, что в случае 2; заказа в консоли не было | Ничего не выдавать |
| 4 | **Успех** | always approves | Token; `PURCHASED`. В списке покупок она есть до consume и исчезает после | Выдать один раз, consume |
| 5 | **Купить снова после consume** | always approves | [Новая покупка проходит](https://developer.android.com/google/play/billing/test/one-time), token другой | Выдать второй раз |
| 6 | **Купить снова без consume** ([как его придержать](#как-придержать-consume)); уложиться в 3 минуты | always approves | Android: [`ITEM_ALREADY_OWNED`](https://developer.android.com/google/play/billing/errors). Web: ошибка | Доделать старую покупку, вторую не выдумывать |
| 7 | **Оплачено, consume не было, перезапуск**; уложиться в 3 минуты | always approves | Список покупок [возвращает её](https://developer.android.com/google/play/billing/integrate#process) с тем же token | Найти по token и доделать |
| 8 | **Не подтверждать больше 3 минут** | always approves | [Возврат, письмо тестировщику](https://developer.android.com/google/play/billing/test/one-time), возврат в заказах. Вторая проба: выдать, но не подтвердить | Не выдавал — ничего; выдал — отозвать |
| 9 | **Медленная, потом оплачена.** Сразу смотреть консоль, потом перезапустить | slow, approves | Сначала `PENDING`, [через пару минут](https://developer.android.com/google/play/billing/test/one-time) `PURCHASED`. **[Наблюдение]** Token пришёл сразу, см. выше | Пока ждёт — не выдавать; потом выдать без участия человека |
| 10 | **Медленная, потом отказ.** Перезапустить во время ожидания и после | slow, declines | Сначала `PENDING`, затем отмена; RTDN [`ONE_TIME_PRODUCT_CANCELED`](https://developer.android.com/google/play/billing/lifecycle/one-time) | Не выдать ни разу |
| 11 | **Попросить свой сервер выдать товар, пока оплата ждёт** | slow, approves | Сервер отказывает. Сам consume у Google не пробовать: acknowledge ожидающей покупки [запрещён](https://developer.android.com/google/play/billing/integrate#pending) | Не выдать и не вызвать consume |
| 12 | **Спор о платеже** | approves then charges back | [`PendingRefundReviewNotification`](https://developer.android.com/google/play/billing/test/one-time) вскоре после покупки. Это **просьба рассмотреть**, а не возврат: [ответить просят за 24 часа](https://developer.android.com/google/play/billing/rtdn-reference) | По просьбе право не отзывать; отозвать один раз, когда возврат подтверждён |
| 13 | **Возврат владельцем**, с отзывом и без: две разные покупки. Перед возвратом убедиться, что заказ тестовый | always approves | [Разные последствия](play-console.md#5-заказы) | С отзывом — забрать один раз; без — ничего не узнает само |
| 14 | **Сеть пропала или приложение убито** между оплатой и ответом | always approves | При следующем старте покупка [есть в списке](https://developer.android.com/google/play/billing/integrate#process), если сервер ещё не сделал consume | Выдать один раз, узнал он от телефона или из RTDN |
| 15 | **Тот же token дважды**: одновременно от клиента и из RTDN; после consume; после потерянного ответа; после отзыва | — | — | Выдача одна; после отзыва — ни одной |
| 16 | **Другой аккаунт вашего сервиса** на том же телефоне | always approves | Покупка принадлежит Google-аккаунту, Play её покажет обоим **[Предположение]** | Не отдать чужую покупку: сверить покупателя |
| 17 | **Настоящий token, но чужой; и выдуманный** | — | Чужой Google подтвердит, выдуманный — нет | Не выдать ни по тому, ни по другому. Чужой отсеять самому |
| 18 | **Вечный товар** (non-consumable), если такой продаёте: купить, переустановить приложение, купить ещё раз | always approves | После переустановки он [в списке](https://developer.android.com/google/play/billing/integrate#process), вторая покупка [не проходит](https://developer.android.com/google/play/billing/test/one-time#non-consumable). Чтобы повторить пробу, сделать возврат с отзывом | Acknowledge, а не consume; право вернуть после переустановки |

Случаи 6 и 7 спорят со временем: на всё три минуты. Подготовьте следующий шаг до оплаты. В случае 9 те же три минуты начинаются, когда медленная карта заплатила:
если сервер ещё не умеет consume, заказ вернётся сам, и это не поломка.

### Как придержать consume

Случаям 6–8 нужна оплаченная, но не подтверждённая покупка. **Не выключайте consume или acknowledge на всём сервере:** настоящие покупки тоже останутся без подтверждения и вернутся.
Придерживать можно, только если верно всё сразу:

- покупатель в allow-list, **и** в ответе Google есть [`testPurchaseContext`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2) с типом `TEST`;
- у режима есть время окончания, после которого он выключается сам;
- в журнале записано, как его снять, а при уборке проверено, что он снят.

Так сделать не получается — отметьте случаи 6–8 «не проверяли».

## Отказ и отмена неразличимы для страницы

**[Код]** В TWA любой неудачный исход возвращается как `RESULT_CANCELED`: человек закрыл окно, карта отклонена, товар не найден или уже куплен. Причина
[пишется в лог телефона](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/PaymentResult.java).
Поэтому:

- не пишите на экране «Вы отменили покупку». Верно в обоих случаях: «Покупка не завершена»;
- после любого `AbortError` спросите список покупок: вдруг там есть незаконченная;
- в аналитике это «не завершено», а не «передумал».

## Записывать сразу

Для каждого случая: время в UTC, карта, ответ клиента (без token и номера заказа), что было в окне, состояние заказа, что сделал сервер. Номер заказа и token
в документы не идут: различайте покупки как «покупка 1», «покупка 2».
