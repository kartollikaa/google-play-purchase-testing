# Сервер

Одинаков для нативного приложения и web. Правила здесь — для разового товара; что меняется у подписки, сказано в [subscriptions.md](subscriptions.md).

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
- **Несколько штук в одной покупке.** Проще не включать multi-quantity: тогда `quantity` всегда 1. Если включили, «отозвано» — это число, а не флаг: из трёх штук могут вернуть одну,
  потом [ещё одну](https://developer.android.com/google/play/billing/rtdn-reference). Храните, сколько выдано и сколько отозвано, и сверяйте с `refundableQuantity`. Voided Purchases API покажет такие возвраты
  только с [`includeQuantityBasedPartialRefund=true`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.voidedpurchases/list).
- **Token — секрет.** Не пишите его в лог целиком.

## Доступ к Google

- [ ] В Google Cloud включён Google Play Developer API, создан service account, в Play Console ему [даны права](https://developer.android.com/google/play/billing/getting-ready#dev-api) — только на это приложение: [View financial data, orders, and cancellation survey responses и Manage orders and subscriptions](https://developers.google.com/android-publisher/getting_started).
- [ ] Ключ хранится как секрет, а не в репозитории и не в приложении.
- [ ] **До включения товара** проверено то, что можно без покупки: service account получает access token, запрос с выдуманным purchase token отвечает ошибкой про token, а не про права,
  пробное RTDN дошло, подставные ответы обработаны.
- [ ] **На первой тестовой покупке** проверен запрос с настоящим token. Раньше его взять негде. Не прошёл — выключить товар и разбираться.

| Что нужно | Метод |
|---|---|
| Узнать состояние покупки | [`purchases.productsv2.getproductpurchasev2`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2/getproductpurchasev2) |
| Погасить consumable | [`purchases.products.consume`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products/consume) |
| Подтвердить вечный товар | [`purchases.products.acknowledge`](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products/acknowledge) |
| Вернуть деньги и отозвать право | [`orders.refund`](https://developers.google.com/android-publisher/api-ref/rest/v3/orders/refund) с `revoke=true` |
| Найти отозванные покупки | [`purchases.voidedpurchases.list`](https://developers.google.com/android-publisher/voided-purchases) |

Посмотреть состояние руками, когда ответы расходятся:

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

Оба token вводят скрыто. Не подставляйте их в команду `curl`: аргументы процесса [видны в `ps`](https://curl.se/docs/faq.html). Полный ответ не печатается нарочно, в нём номер заказа.

| Поле ответа | О чём говорит |
|---|---|
| `purchaseStateContext.purchaseState` | `PENDING`, `PURCHASED`, `CANCELLED` |
| `testPurchaseContext` | Есть только у тестовой покупки |
| `acknowledgementState` | Подтверждена ли |
| `productLineItem[].productOfferDetails.consumptionState` | Погашена ли |
| `productLineItem[].productId` | Что куплено |
| `productLineItem[].productOfferDetails.quantity`, `refundableQuantity` | Сколько куплено и сколько ещё не возвращено |
| `obfuscatedExternalAccountId` | Кому, если передали при оплате |
| `purchaseCompletionTime` | Когда оплачена; у ожидающей его нет |

## Уведомления RTDN

Настраиваются [один раз на приложение](https://developer.android.com/google/play/billing/getting-ready#configure-rtdn): topic в Pub/Sub, право публикации для Google Play, адрес topic в консоли (Monetize with Play → Monetization setup).

- [ ] Выбрано **Subscriptions, voided purchases, and all one-time products**. С другим вариантом о разовых покупках [не сообщат](https://developer.android.com/google/play/billing/getting-ready#enable-rtdn).
- [ ] Для тестовых покупок указан [отдельный topic](https://developer.android.com/google/play/billing/getting-ready#test-topic-routing).
- [ ] **Send test notification** нажат, сообщение дошло до вашего кода, а не только до Pub/Sub.
- [ ] Endpoint проверяет, что сообщение от вашей подписки Pub/Sub, и не верит его содержанию: берёт token и спрашивает Google.
- [ ] Повтор того же `messageId` [ничего не меняет](https://developer.android.com/google/play/billing/lifecycle).
- [ ] Ошибка обработки не теряет сообщение: ответ об успехе отправлен после записи в базу.

| Уведомление | Когда | Что сделать |
|---|---|---|
| `ONE_TIME_PRODUCT_PURCHASED` | [Оплачено](https://developer.android.com/google/play/billing/lifecycle/one-time), в том числе после ожидания | Спросить Google, выдать |
| `ONE_TIME_PRODUCT_CANCELED` | Ожидание не закончилось оплатой либо покупку отозвали | Спросить Google; если выдано — отозвать |
| `voidedPurchaseNotification` | [Возврат с отзывом, chargeback](https://developer.android.com/google/play/billing/rtdn-reference) | Отозвать один раз. При `refundType` = 2 вернули часть штук: отозвать столько же, и такое уведомление может прийти снова |
| `pendingRefundReviewNotification` | Человек оспорил платёж | [Ответить за 24 часа](https://developer.android.com/google/play/billing/rtdn-reference), право пока не трогать |
| `testNotification` | Нажали кнопку проверки | Записать, что дошло |

## Автотесты сервера

Google заменяем подставным ответом. Настоящая карта для этого не нужна.

- [ ] `PENDING` → не выдано, consume не вызван; затем `PURCHASED` → выдано.
- [ ] `PENDING`, затем `CANCELLED` → не выдано ни разу.
- [ ] Два одновременных запроса с одним token → одно начисление. Проверять на настоящей базе, а не на подставной.
- [ ] Отзыв пришёл раньше выдачи → выдачи нет.
- [ ] Consume прошёл, ответ потерялся → повтор ничего не испортил.
- [ ] Google ответил ошибкой или не ответил → не выдано, задача осталась в очереди.
- [ ] Чужой `obfuscatedExternalAccountId`, другой товар, другое приложение → отказ.
- [ ] Уже погашенная покупка, которой нет в базе → на ручную сверку.
- [ ] `quantity` больше единицы → выдано столько же или честный отказ.
- [ ] Из трёх штук вернули одну, потом ещё одну → отозвано две; повтор уведомления ничего не меняет.
- [ ] Тестовая покупка в production → то, что вы решили заранее.
- [ ] Token не появился ни в одном логе.

## За чем следить после запуска

- оплачено, но не выдано дольше нескольких минут;
- выдано, но не подтверждено: через три дня Google вернёт деньги;
- доля возвратов и отмен. Рост отмен Google связывает с [выдачей товара в `PENDING`](https://developer.android.com/google/play/billing/security#verify);
- RTDN молчат, хотя покупки идут.
