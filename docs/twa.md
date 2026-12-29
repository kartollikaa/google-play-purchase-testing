# Покупки в Trusted Web Activity

Trusted Web Activity (TWA) — это ваш сайт, который Chrome показывает внутри Android-приложения. Покупку ведут
[два web API](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing):

- **Digital Goods API** — цены и список покупок: `getDetails`, `listPurchases`, `consume`;
- **Payment Request API** с методом `https://play.google.com/billing` — сама оплата.

Если у вас нативное приложение, вам нужен [native.md](native.md). Разница между ними — в [сравнении](platforms.md).

## Это два разных пути, и ломаются они порознь

**[Наблюдение]** `getDigitalGoodsService()` вернул объект, `canMakePayment()` ответил `true`, окно оплаты работало, а `getDetails` и `listPurchases` падали с
`OperationError: clientAppUnavailable`.

**[Код]** Так и должно быть. `getDigitalGoodsService()` проверяет, что страница открыта в TWA и просит Google Play, но
[магазин при этом не спрашивает](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/digitalgoods/DigitalGoodsFactoryImpl.java).
Цены и список идут через TWA service приложения, а оплата — через отдельную activity.

Поэтому готовность проверяют настоящими запросами:

1. до включения товара — `listPurchases()` ответил без ошибки, пусть и пустым списком;
2. сразу после включения, до первой оплаты — `getDetails(['credits_pack'])` вернул товар с ценой.

Без этого не платите и товар включённым не оставляйте: незаконченную покупку будет нечем восстановить на клиенте.

## `clientAppUnavailable`: как Chrome ищет приложение

**[Код]** Когда готового соединения с приложением нет, Chrome проходит [три шага](https://github.com/androidx/androidx/blob/androidx-main/browser/browser/src/main/java/androidx/browser/trusted/TrustedWebActivityServiceConnectionPool.java):

1. берёт приложения, которые уже подтверждены для этого origin;
2. ищет среди них то, у которого есть activity для `VIEW` с адресом страницы;
3. ищет в нём service с action `android.support.customtabs.trusted.TRUSTED_WEB_ACTIVITY_SERVICE`.

Не вышло на любом шаге или сорвалось само [подключение к service](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/TrustedWebActivityClient.java) — страница видит одну и ту же ошибку.

**[Наблюдение]** Причиной был шаг 2: intent filter приложения покрывал один путь сайта, а не весь сайт. В текущем коде Chrome подставляет
[полный адрес открытой страницы](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/android/java/src/org/chromium/chrome/browser/browserservices/digitalgoods/DigitalGoodsImpl.java),
так что при узком filter часть страниц может работать, а часть нет **[Предположение]**. Надёжнее filter на весь host:

```xml
<intent-filter android:autoVerify="true">
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="https" android:host="example.com" />
</intent-filter>
```

Цена решения: приложение начнёт открывать все ссылки сайта. Если это нежелательно, решайте вместе с владельцем продукта. Полный рабочий пример manifest —
[демо Android Browser Helper](https://github.com/GoogleChrome/android-browser-helper/blob/main/demos/twa-play-billing/src/main/AndroidManifest.xml).

### Проверка по порядку

- [ ] **Лог Chrome.** Повторите ошибку и читайте его первым: страница причины не знает.

  ```sh
  adb logcat -v time | grep -iE 'DigitalGoods|TWAClient|TWAConnectionPool|TrustedWebActivity|OriginVerifier|digital_asset_links'
  ```

  | В логе | С чего начать |
  |---|---|
  | `No TWA candidates for … have been registered` | Ни одно подтверждённое приложение не открывает этот адрес: intent filter, затем `assetlinks.json` и подпись |
  | `Could not find TWAService for …` | Service в manifest собранного приложения |
  | Нет ни того ни другого, только `Unable to execute …` | Origin не подтверждён (`assetlinks.json`) или к service не удалось подключиться |

  Тексты взяты из кода **[Код]** и могут измениться. Строка сужает поиск, но причину доказывает только [исправление](#доказать-причину).
- [ ] **`https://example.com/.well-known/assetlinks.json`** содержит отпечаток сертификата, которым подписана **установленная** сборка. С Play App Signing это
  [не ваш локальный ключ](https://developer.android.com/training/app-links/configure-assetlinks), а App signing key из консоли. Если консоль показывает несколько отпечатков, внесите все.
  Файл отдаётся без перенаправления.
- [ ] **Нет адресной строки** на той самой странице, которая продаёт. Если она видна, [связь с приложением не подтверждена](https://developer.chrome.com/docs/android/trusted-web-activity/integration-guide).
  Следите за `www.example.com` и `example.com`: это разные origin.
- [ ] **Service и activity** из библиотеки есть в собранном приложении, а не только в исходном manifest.
- [ ] После правки приложение переустановлено из Google Play. Помните, что Chrome мог запомнить старую проверку.

Похожие жалобы с другими причинами есть в Android Browser Helper: [#431](https://github.com/GoogleChrome/android-browser-helper/issues/431),
[#631](https://github.com/GoogleChrome/android-browser-helper/issues/631). Одно сообщение об ошибке — не один диагноз.

### Доказать причину

**[Наблюдение]** Первая догадка была другой: мешает тот же сайт, установленный из браузера отдельным приложением. Его удалили — ошибка осталась, догадка неверна. Настоящую
причину назвал лог.

Порядок такой: предположение → одно изменение → ошибка ушла → по возможности вернуть как было и увидеть её снова. До этого в журнале стоит «предполагаем», а не «причина».

## Случаи только для TWA

В дополнение к [общей таблице](cases.md#таблица). Всё это — ожидания, кроме T1.

| # | Случай | Чего ждать |
|---|---|---|
| T1 | Оплата работает, а цена или список покупок — нет | Страница не продаёт. **[Наблюдение]** Так бывает, см. выше |
| T2 | Открыть ту же страницу в обычном Chrome | `getDigitalGoodsService()` [отказал](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing); показан другой путь, а не пустой экран |
| T3 | Открыть продающую страницу по каждому из её адресов: с главной, по ссылке из письма, после входа | Цена читается везде: Chrome ищет приложение по адресу страницы |
| T4 | Перезагрузить страницу или уйти с неё, пока открыто окно оплаты | Ответ `show()` потерян. Не оплачено — купить можно снова. Оплачено — покупка есть в `listPurchases()`, либо сервер уже выдал её по RTDN и погасил. Выдача не больше одной |
| T5 | Медленная карта, страница открыта всё время | Сама страница ничего не узнает. Она спрашивает ваш сервер и показывает «ждём оплату» |
| T6 | Другой браузер по умолчанию на телефоне | Приложение может открыться не в Chrome. Покупка либо работает, либо её не предлагают |
| T7 | Сайт обновился, приложение старое | Старая оболочка продаёт или честно просит обновиться |

## Что ещё мешает

- **CSP.** Если у сайта есть `connect-src`, проверьте на пробной странице, что политика не блокирует `https://play.google.com/billing`: Chrome может сверять с ней платёжный метод **[Предположение]**.
- **Permissions Policy.** Digital Goods API требует [разрешения `payment`](https://wicg.github.io/digital-goods/). Заголовок `Permissions-Policy: payment=()` его отключит.
- **HTTPS.** По HTTP Digital Goods API [недоступен](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing).
- **Сборка не из Google Play.** Тогда нужен flag Chrome [`#enable-debug-for-store-billing`](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing).
- **Token в логах.** **[Код]** Библиотека [пишет token в logcat](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/digitalgoods/Logging.java)
  при consume и acknowledge. Не прикладывайте сырой лог к задачам, а из release-сборки эти строки уберите.
- **`response.complete()`** лишь закрывает окно и [сообщает браузеру исход](https://www.w3.org/TR/payment-request/#complete-method). Это не acknowledge. `success` говорят после ответа сервера, `unknown` — пока исход неизвестен.
- **Сумма в `PaymentRequest`** обязательна, но Google Play её [не использует](https://developer.chrome.com/docs/android/trusted-web-activity/receive-payments-play-billing): цену берут из консоли.

## Пробная страница

[templates/trial-page.html](../templates/trial-page.html) показывает сырой ответ каждого вызова с временем UTC и прячет token. Сама она ничего не выдаёт и не умеет consume. У неё два режима:

| Режим | Настройка | Что можно проверить |
|---|---|---|
| Диагностика | `SERVER` пустой | Что отвечают Chrome и Google: случаи 1–3 и ответ клиента в остальных. Страница ничего не выдаёт |
| Вместе с сервером | `SERVER` — адрес вашего endpoint, `ACCOUNT` заполнен | Всё остальное |

В режиме диагностики оплаченное вернётся само, **только если покупку никто не подтвердил**. Пустой `SERVER` не останавливает RTDN: сервер, который на них подписан, может выдать и погасить покупку без страницы.
До пробы выясните, есть ли такой обработчик, и направьте тестовые покупки в [отдельный topic](https://developer.android.com/google/play/billing/getting-ready#test-topic-routing).

Во втором режиме страница отправляет token из ответа оплаты и из `listPurchases()` на сервер и печатает его ответ. Без этого сервер не узнает об ожидающей покупке: RTDN о разовой покупке
[приходит, когда она оплачена](https://developer.android.com/google/play/billing/integrate#pending).

Замените `credits_pack` и положите страницу за allow-list:

- [ ] проверка на сервере, по аккаунту; остальным и без входа — 404, а не 403, чтобы не выдавать, что страница есть;
- [ ] заголовки `Cache-Control: no-store` и `X-Robots-Tag: noindex`;
- [ ] если CSP запрещает inline script, вынесите его в файл за той же проверкой;
- [ ] endpoint `SERVER` принимает `{ productId, purchaseToken }` только от вошедшего человека из allow-list, не пишет token в лог и отвечает без него;
- [ ] до включения товара [пробное уведомление RTDN](https://developer.android.com/google/play/billing/getting-ready#verify-rtdn) дошло до сервера;
- [ ] `ACCOUNT` подставляет сервер: это `obfuscatedAccountId` вошедшего человека ([зачем](server.md#что-обязан-сервер)). Android Browser Helper передаёт его в Google **[Код]**
  в [текущей версии](https://github.com/GoogleChrome/android-browser-helper/blob/main/playbilling/src/main/java/com/google/androidbrowserhelper/playbilling/provider/MethodData.java); что он дошёл, проверьте в ответе Developer API;
- [ ] consume для случаев 5 и 7 [делает сервер](https://developer.android.com/google/play/billing/security#verify) после своей проверки. Кнопки на странице нет нарочно: `listPurchases()` отдаёт и другие
  покупки человека, и ещё не оплаченные, и такая кнопка могла бы их погасить;
- [ ] после пробы страница и allow-list удалены.
