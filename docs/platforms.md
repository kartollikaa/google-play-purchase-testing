# Нативное приложение и web-приложение: в чём разница

Play Console, тестовые карты, заказы и правила сервера у всех одинаковые. Различается то, **как клиент говорит с Google Play и что он при этом узнаёт**.

## Что у вас

| Как устроено | Чем продавать цифровой товар | Куда читать |
|---|---|---|
| Android-приложение на Kotlin или Java | Play Billing Library | [native.md](native.md) |
| Flutter, React Native, Capacitor и подобное | Та же библиотека через plugin | [native.md](native.md), затем [особенности plugin](native.md#если-покупки-идут-через-plugin) |
| Сайт в приложении из Google Play, открыт через **Trusted Web Activity** | Digital Goods API и Payment Request API в Chrome | [twa.md](twa.md) |
| Сайт в приложении, открыт через **WebView** | Play Billing Library в нативной части и свой мост к странице | [native.md](native.md), затем [WebView](#webview--это-не-twa) |
| Обычный сайт или PWA, открытые в браузере | **Google Play тут не участвует.** Нужен свой платёжный сервис, и проверяют его по его правилам | [Один товар в двух местах](#один-товар-в-приложении-и-на-сайте) |

Внутри приложения из Google Play цифровой товар [обязаны продавать через Google Play](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en), кроме исключений и программ для отдельных стран.
Физические товары и услуги через него, наоборот, не продают. Что подходит вам, решает владелец по тексту правил.

## Сравнение

| | Нативное приложение | Web в Trusted Web Activity |
|---|---|---|
| API | [`BillingClient`](https://developer.android.com/google/play/billing/integrate) | [Digital Goods и Payment Request](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing) |
| Кто между вами и Google Play | Только библиотека | Chrome и Android Browser Helper: больше мест, где может сломаться |
| Цена | `queryProductDetailsAsync()`, готовая строка `formattedPrice` | `getDetails()`, число и валюта; строку делает `Intl.NumberFormat` |
| Почему товар не найден | [`unfetchedProductList`](https://developer.android.com/google/play/billing/integrate#process-the-result) с причиной | Товара просто нет в ответе |
| Запуск оплаты | `launchBillingFlow()`, нужна открытая Activity | `PaymentRequest.show()` |
| Где итог оплаты | Отдельно, в `PurchasesUpdatedListener`; может прийти и без нажатия «Купить» | В ответе того же `show()` |
| **Ожидающая оплата** | Видна: [`getPurchaseState()`](https://developer.android.com/google/play/billing/integrate#pending) | **Не видна:** есть только token. Состояние знает лишь сервер |
| Человек закрыл окно | [`USER_CANCELED`](https://developer.android.com/google/play/billing/errors) | `AbortError` |
| Карта отклонена | Отдельного кода [документация не называет](native.md#коды-ответа). Уточнение вроде «не хватило денег» приходит [лишь иногда](https://developer.android.com/google/play/billing/release-notes) | **[Наблюдение]** Тот же `AbortError`, что и при отмене |
| Уже куплено | `ITEM_ALREADY_OWNED` | **[Код]** Тот же общий отказ |
| Список покупок | `queryPurchasesAsync()`: token, состояние, acknowledged | `listPurchases()`: [только товар и token](https://wicg.github.io/digital-goods/) |
| Ожидающая оплата прошла, пока приложение открыто | Listener [вызовут ещё раз, если есть соединение](https://developer.android.com/google/play/billing/integrate#pending) | Ничего не придёт: спрашивать свой сервер |
| Consume и acknowledge | На сервере; можно и в приложении | На сервере; у страницы есть только `consume()` |
| Привязка к вашему пользователю | `setObfuscatedAccountId()` | `data.obfuscatedAccountId`, если его умеет [ваша версия](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/MethodData.java) библиотеки **[Код]** |
| Сборка не из Google Play | [Можно](https://developer.android.com/google/play/billing/test/setup#license-testers) у license tester, даже с debug-подписью | Нужен [flag в Chrome](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing) и отпечаток этой подписи в `assetlinks.json` |
| Подмена ошибок Google | [Response Simulator](native.md#подменить-ответы-google) | Официального способа для страницы не нашли |
| Обновить логику покупки | Новая версия приложения | Сразу, вместе с сайтом; оболочку — через Google Play |
| Типичная поломка | Потерян итог, пришедший без экрана; забыт `PENDING` | `clientAppUnavailable`: Chrome не нашёл приложение |

## Что из этого следует для пробы

- **Нативное:** больше внимания событиям без вашего участия. Покупка может прийти при старте, после сна, с другого устройства. Проверяйте перезапуск, поворот экрана и оплату, которая прошла в фоне.
- **TWA:** больше внимания связи Chrome с приложением и серверу. Клиент знает мало, поэтому без работающего сервера проверить можно только окно.
- **Обоим:** случаи 1–18 из [таблицы](cases.md#таблица). У каждой платформы есть ещё свои: [N1–N9](native.md#случаи-только-для-нативного), [T1–T7](twa.md#случаи-только-для-twa).

Если продаёте в двух видах приложения сразу, проба нужна каждому: совпадают только консоль и сервер.

## WebView — это не TWA

Снаружи они похожи: сайт внутри приложения. Но TWA показывает Chrome, а WebView — часть самого приложения. **[Код]** Chrome даёт Digital Goods API
[только странице в TWA](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/digitalgoods/DigitalGoodsFactoryImpl.java), поэтому в WebView
покупку ведёт нативный код, а страница просит его через мост. Мост — это дверь, проверьте её отдельно:

- [ ] он отвечает только страницам вашего origin, а чужая страница и iframe до него не дотягиваются;
- [ ] страница передаёт product ID, а не цену; неизвестный товар приложение не продаёт;
- [ ] страницу перезагрузили во время оплаты: покупка не потерялась, её закончил нативный код;
- [ ] token идёт на сервер из нативной части. Если через страницу — он не попадает в адрес, лог и аналитику.

## Один товар в приложении и на сайте

Человек купил в приложении и открыл сайт — право должно быть и там. Поэтому право хранит **ваш сервер**, привязывая к вашему аккаунту, а Google Play — только один из источников оплаты.

| Проверить | Ожидание |
|---|---|
| Купил в приложении, открыл сайт в браузере | Право есть, второй раз платить не предлагают |
| Открыл тот же сайт в обычном Chrome | Оплаты через Google Play [нет](https://developers.google.com/chromeos/app-development/publish/pwa-play-billing). Страница показывает другой способ или говорит, где купить, а не падает |
| Купил на сайте через другой сервис, открыл приложение | Право есть, хотя список покупок Google пуст |
| Вернули деньги в Google Play **с отзывом права** | Право исчезло и на сайте, если его не даёт другая действующая покупка. [Возврат без отзыва](play-console.md) право сам не отнимает |
| Вышел и вошёл другим аккаунтом | Чужого права не видно |
