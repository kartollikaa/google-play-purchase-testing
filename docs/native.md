# Покупки в нативном Android-приложении

Для Kotlin и Java, а также для Flutter, React Native и подобных: под их plugin та же библиотека. Чем это отличается от web — в [сравнении](platforms.md).

Эти случаи **не пробовали на телефоне**: наблюдения в инструкции получены в Trusted Web Activity. Здесь — документация Google и советы.

## Подготовить приложение

- [ ] **Версия Play Billing Library** принимается магазином. Каждая живёт [около двух лет](https://developer.android.com/google/play/billing/deprecation-faq): новые версии приложения с Library 7 не принимают с 31 августа 2026
  (по запросу — с 1 ноября), с Library 8 — с 31 августа 2027.
- [ ] **Application ID тот же**, что в консоли. `com.example.app.debug` — другое приложение, и товаров у него нет.
- [ ] **Ожидающие оплаты включены:** [`enablePendingPurchases(…enableOneTimeProducts()…)`](https://developer.android.com/google/play/billing/integrate#pending). Для разовых товаров это обязательно.
- [ ] **Один `BillingClient`** [на всё приложение](https://developer.android.com/google/play/billing/integrate#initialize). Два соединения — два сообщения об одной покупке.
- [ ] **Переподключение:** включён [`enableAutoServiceReconnection()`](https://developer.android.com/google/play/billing/integrate#automatic-service-reconnection) или написан свой повтор.
- [ ] **Покупки спрашивают** сразу после подключения и при каждом возвращении в приложение: [`queryPurchasesAsync()`](https://developer.android.com/google/play/billing/integrate#process).
- [ ] **Запросы ждут подключения.** До его конца библиотеку [вызывать нельзя](https://developer.android.com/reference/com/android/billingclient/api/BillingClient), а первый `onResume()` часто случается раньше.
- [ ] **Цена свежая.** Товар запрашивают при каждом открытии экрана продажи: с устаревшим объектом оплата [может не открыться](https://developer.android.com/google/play/billing/integrate).
- [ ] **`setObfuscatedAccountId()`** передаётся при оплате ([зачем](server.md#что-обязан-сервер)).

Каркас, который это делает: [templates/PlayBilling.kt](../templates/PlayBilling.kt). Он рассчитан на один товар с одной purchase option;
для нескольких нужно [выбрать предложение и передать его offer token](https://developer.android.com/google/play/billing/one-time-product-multi-purchase-options-offers). Он компилируется с Library 9.1.0, но на телефоне его не запускали. В 9.2.1 `purchase.products`
[заменили](https://developer.android.com/google/play/billing/release-notes) на `getProductsList()`; старое имя устарело, но осталось.

## Как проходит покупка

```text
подключиться → спросить незаконченные покупки → спросить товар и цену
  → launchBillingFlow()   вернул OK: окно ОТКРЫЛОСЬ, ещё ничего не куплено
  → onPurchasesUpdated()  вот итог, и он бывает не один
       PENDING   → «ждём оплату», token отправить серверу, товар не давать
       PURCHASED → token отправить серверу, показать товар после его ответа
```

Три частые ошибки:

1. **Считать `OK` от `launchBillingFlow()` покупкой.** Это только открытое окно.
2. **Слушать итог на экране покупки.** Экран закрыли, а покупка пришла позже, и её никто не принял. Слушатель живёт столько же, сколько приложение.
3. **Ждать итог только после нажатия.** Он приходит и сам: ожидающая оплата прошла, товар получен по promo code, куплено на другом устройстве.

## Быстрый круг без Google Play

License tester может поставить сборку прямо с компьютера, [даже с debug-подписью](https://developer.android.com/google/play/billing/test/setup#license-testers), если application ID совпадает. Загружать каждую правку в консоль не нужно.

```sh
adb install -r app-release.apk
adb shell dumpsys package com.example.app | grep -E 'versionName|installerPackageName'
```

- [ ] Настоящая сборка из Google Play с другой подписью поверх не встанет: её придётся удалить вместе с данными. Если данные нужны, возьмите другой телефон.
- [ ] Последний прогон — всё равно на сборке **из Google Play**: только он проверяет настоящую подпись, сжатие кода и доставку.

## Коды ответа

Полный список и советы — [у Google](https://developer.android.com/google/play/billing/errors).

| Код | Что значит | Что делать приложению |
|---|---|---|
| `OK` (0) | Запрос выполнен | Смотреть состояние каждой покупки |
| `USER_CANCELED` (1) | Человек закрыл окно | Ничего, это не ошибка |
| `ITEM_ALREADY_OWNED` (7) | Уже куплено и не consumed | Спросить список покупок и доделать старую |
| `ITEM_NOT_OWNED` (8) | Consume того, чего нет | Обновить список; возможно, уже погашено |
| `ITEM_UNAVAILABLE` (4) | Товар этому человеку недоступен | Проверить, что он Active, страна подходит, а приложение опубликовано; [подождать](https://developer.android.com/google/play/billing/errors#item_unavailable) |
| `BILLING_UNAVAILABLE` (3) | Старый Play Store, страна, запрет администратора, не прошёл способ оплаты | Объяснить и дать кнопку «Повторить» |
| `NETWORK_ERROR` (12), `SERVICE_UNAVAILABLE` (2), `SERVICE_DISCONNECTED` (−1) | Временное | При человеке — пара быстрых попыток, в фоне — с растущей паузой |
| `ERROR` (6) | Сбой внутри Google Play | Как временное, но с пределом попыток |
| `DEVELOPER_ERROR` (5) | Неверный вызов | Чинить код: читать `debugMessage` |
| `FEATURE_NOT_SUPPORTED` (−2) | Телефон этого не умеет; одна из причин — старый Play Store | Не предлагать эту возможность |

Код отказа тестовой карты в документации не назван. Запишите, какой увидите, вместе с [дополнительным кодом](https://developer.android.com/reference/com/android/billingclient/api/BillingResult), и не показывайте человеку «Вы отменили».

После ошибки сети при оплате **сначала спросите список покупок**, а потом предлагайте повтор: деньги могли уйти.

### Товара нет в ответе

- [ ] `unfetchedProductList` прочитан: там [причина по каждому товару](https://developer.android.com/google/play/billing/integrate#process-the-result).
- [ ] Purchase option Active, страна Play-аккаунта в списке доступных.
- [ ] Product ID и тип совпадают: `INAPP` для разового, `SUBS` для подписки.
- [ ] Application ID совпадает с консолью, приложение есть хотя бы в testing track.
- [ ] После активации прошло время: Google предупреждает о [задержке](https://developer.android.com/google/play/billing/errors#item_unavailable).

## Подменить ответы Google

Сбой сети у Google по заказу не случится, поэтому есть [Response Simulator](https://developer.android.com/google/play/billing/test-response-codes) в приложении Play Billing Lab: он подставляет выбранный код в любой вызов библиотеки. Нужна Library 7.1.1 или новее.

- [ ] В manifest **отдельной тестовой сборки** добавлены два тега:

  ```xml
  <meta-data android:name="com.google.android.play.largest_release_audience.NONPRODUCTION" android:value="" />
  <meta-data android:name="com.google.android.play.billingclient.enableBillingOverridesTesting" android:value="true" />
  ```

- [ ] Первый тег не даёт случайно выпустить такую сборку. Из production manifest оба убраны.
- [ ] Сначала открыт Play Billing Lab, потом ваше приложение.
- [ ] Пройдены: сбой подключения, `NETWORK_ERROR` при запросе цены, `ITEM_ALREADY_OWNED` при оплате, ошибка consume, если его делает приложение.
- [ ] После проверки подмена выключена.

В том же приложении можно [сменить страну](https://developer.android.com/google/play/billing/test/regions-and-promos#regions): настройка держится [два часа](https://developer.android.com/google/play/billing/test/setup#play-billing-lab).
**Настоящие способы оплаты там не включайте** ([почему](play-console.md#страны)).

## Автотесты без телефона

Прячем библиотеку за интерфейсом (в каркасе это `Store`) и подставляем свой. Проверьте:

- [ ] оплачено → token ушёл серверу; пришёл трижды — выдача одна; товар показан после ответа сервера;
- [ ] `PENDING` → товара нет, экран говорит «ждём оплату»; потом `PURCHASED` → товар появился;
- [ ] запрос сделан до конца подключения → выполнен после него, а при неудаче экран об этом узнал;
- [ ] «покупок нет» и «не удалось спросить» — разные экраны;
- [ ] итог пришёл, когда экран покупки уже закрыт;
- [ ] пока покупают один товар, пришла старая ожидавшая покупка: они не перепутались;
- [ ] старт с незаконченной покупкой → доделана без участия человека;
- [ ] чужие и незнакомые товары в списке не тронуты;
- [ ] `ITEM_ALREADY_OWNED` → спрошен список, старая покупка доделана;
- [ ] каждый код ответа ведёт к своему тексту на экране;
- [ ] цены не пришли → кнопки «Купить» нет, а не кнопка без цены;
- [ ] сервер недоступен → token сохранён и отправлен позже;
- [ ] два быстрых нажатия «Купить» → одно окно;
- [ ] у двух товаров одинаковая цена после пересчёта валют → экран выдержал.

Debug-сборке с другим application ID дайте подставной `Store`: экран можно смотреть и показывать без денег. Проверьте, что в release его нет.

## Случаи только для нативного

В дополнение к [общей таблице](cases.md#таблица). Всё это — ожидания.

Библиотека не обещает прислать покупку ровно один раз. Поэтому считают не сообщения, а **выдачи: она одна**. Если оплату прервали, сначала выясните у сервера и в заказах, чем она кончилась:

- **не оплачено** — в списке пусто, товара нет, купить можно снова;
- **оплачено, не завершено** — покупка есть в `queryPurchasesAsync()`, приложение отдаёт token серверу;
- **сервер уже сделал consume** — в списке пусто, но товар выдан. Это успех, а не потеря.

| # | Случай | Чего ждать |
|---|---|---|
| N1 | Повернуть экран или сменить тему, пока открыто окно оплаты | Один из трёх исходов выше, выдача не больше одной |
| N2 | Свернуть приложение во время оплаты, вернуться из списка недавних | Один из трёх исходов выше; экран показывает верный |
| N3 | Процесс убит во время оплаты: свернуть и выполнить `adb shell am kill com.example.app` | То же при следующем старте. «Don't keep activities» [проверяет другое](https://developer.android.com/studio/debug/dev-options): уничтожает экраны, а процесс живёт. Пройдите и так |
| N4 | Медленная карта: приложение **открыто и подключено**, когда оплата прошла | [Listener вызван ещё раз](https://developer.android.com/google/play/billing/integrate#pending) с `PURCHASED` |
| N5 | Медленная карта: приложение **закрыто**, когда оплата прошла | Найдена при старте. Если сервер узнал из RTDN раньше и сделал consume — список пуст, а товар выдан |
| N6 | Два телефона, на обоих один Google-аккаунт **и один аккаунт вашего приложения**: купить на одном, открыть другое | Право есть на обоих, выдача одна |
| N7 | [Promo code](https://developer.android.com/google/play/billing/test/regions-and-promos#promo), активированный в Google Play, а не в приложении | Покупка пришла сама; номера заказа [может не быть](https://developer.android.com/google/play/billing/security#verify), привязки к пользователю тоже |
| N8 | Обновить приложение, пока оплата ждёт | Новая версия её доделала |
| N9 | Телефон без Google Play или с устаревшим | Понятный отказ, остальное приложение работает |

Для N7 решите заранее, кому достаётся такая покупка: Google советует [отдать вошедшему человеку или спросить](https://developer.android.com/google/play/billing/integrate#granting-entitlement).

## Если покупки идут через plugin

- [ ] Известна версия Play Billing Library **внутри** plugin, срок её жизни проверен по [таблице](https://developer.android.com/google/play/billing/deprecation-faq).
- [ ] Plugin отдаёт состояние `PENDING` отдельно. Если он сообщает просто «success», проверяйте только на сервере.
- [ ] Понятно, **кто делает acknowledge**. Многие plugin подтверждают покупку сами, иногда до ответа вашего сервера **[Предположение]**: проверьте свой. Тогда товар мог не дойти, а Google деньги уже не вернёт.
- [ ] Незаконченные покупки спрашиваются при старте, а не только кнопкой «Восстановить».
- [ ] Для iOS нужна отдельная проба: там другой магазин и другие правила.

## Перед выпуском

- [ ] В release нет подставного Billing и тегов Response Simulator.
- [ ] Token не пишется в лог, в отчёты о сбоях и в аналитику.
- [ ] Сборка со сжатием кода куплена и проверена целиком, а не только debug.
- [ ] Пройден хотя бы случай 4 на сборке из Google Play.
