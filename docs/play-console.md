# Play Console: тестировщики, товар, страны

Названия пунктов меню — на декабрь 2026, они меняются. Изменения в Google Play [доходят не сразу](https://support.google.com/googleplay/android-developer/answer/6334373?hl=en),
иногда через несколько часов: прежде чем искать ошибку, посмотрите, сколько прошло времени.

## 1. License testing

Manage account → Play apps settings → Monetization settings → **License testing**
([справка](https://support.google.com/googleplay/android-developer/answer/6062777?hl=en)).

- [ ] Выбран список адресов или Google Group, нажато **Save changes**.
- [ ] Страница перезагружена, выбор сохранился.
- [ ] В списке именно тот Google-аккаунт, который будет платить.

Что важно знать:

- Список общий для аккаунта разработчика, а не для одного приложения: в справке он живёт в настройках аккаунта. Подумайте, кого вы добавляете.
- Аккаунт, которым публикуют приложения, [всегда считается тестировщиком](https://support.google.com/googleplay/android-developer/answer/6062777?hl=en).
- **Участник testing track и license tester — разные роли.** Первый без второй
  [платит за покупки в приложении](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en).

## 2. Testing track

- [ ] Сборка выложена в Internal testing, тестировщик добавлен и открыл ссылку-приглашение.
- [ ] Приложение установлено по ней из Google Play.

В первый раз ссылка [может заработать через несколько часов](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en).
У неопубликованных приложений есть [ограничения](https://developer.android.com/google/play/billing/test/setup#spend-limits) на число и сумму покупок за сутки.
Тогда ошибка появляется прямо в окне оплаты, и ваш код ни при чём.

## 3. Товар

Monetize with Play → Products → **One-time products** ([справка](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en)).
У товара есть одна или несколько **purchase options**: цена, страны и состояние Draft, Active или Inactive принадлежат им.

- [ ] **Product ID нейтральный**, без цены и количества: `credits_pack`, а не `credits_100_for_2`. Его
  [нельзя ни изменить, ни использовать снова](https://support.google.com/googleplay/android-developer/answer/1153481?hl=en).
- [ ] Purchase option ID такой же нейтральный, например `buy`.
- [ ] Налоговую категорию подтвердил владелец.
- [ ] Покупка нескольких штук выключена, если сервер не читает `quantity`: иначе он [выдаст одну вместо нескольких](https://developer.android.com/google/play/billing/integrate#mq).

### Цена

Google один раз [пересчитывает цену](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en) в валюты стран с учётом налога и местных правил.
Поэтому в странах с одной валютой, например евро, цены могут различаться, пока не заданы вручную. Отсюда два следствия:

- приложение показывает цену, полученную от Google Play, и не хранит свою;
- у двух товаров после пересчёта может оказаться одинаковая видимая цена. Проверьте, что экран это выдерживает.

### Страны

По умолчанию purchase option [доступна во всех странах](https://support.google.com/googleplay/android-developer/answer/16430488?hl=en). До активации:

- [ ] оставлена одна страна — страна **Play-аккаунта** тестировщика;
- [ ] New countries/regions тоже выключены;
- [ ] страница перезагружена, число доступных стран проверено.

Страна покупателя — это [страна его аккаунта Google Play](https://support.google.com/googleplay/answer/7431675?hl=en), а не место, где он сейчас.
Поменять её можно не чаще раза в 90 дней, так что не меняйте её ради пробы: license tester может временно подставить другую страну в
[Play Billing Lab](https://developer.android.com/google/play/billing/test/regions-and-promos#regions).

**В Play Billing Lab не включайте настоящие способы оплаты.** Этот режим [отключает всё, что даёт License testing](https://developer.android.com/google/play/billing/test/regions-and-promos#real-fop-testing), и деньги спишут.

**[Наблюдение]** Совсем без стран консоль сохранить не дала: одна должна остаться.

## Что видно снаружи

**[Наблюдение]** Товар с ценой, ещё **Draft**, уже добавил на публичную страницу приложения строку «In-app purchases» и цену. В справке
этого не нашли, поэтому не рассчитывайте ни на то, что черновик невидим, ни на то, что он всегда виден.

- [ ] Согласие владельца получено до создания товара с ценой.
- [ ] Публичная страница открыта без входа в аккаунт, до и после, в нескольких странах:
  `https://play.google.com/store/apps/details?id=com.example.app&hl=en&gl=US`, затем другие значения `gl`.
- [ ] Рядом тем же способом открыто приложение, которое точно продаёт. Если строки нет и у него, сломан ваш способ проверки, а «ничего не видно» ничего не значит.

`gl` задаёт страну витрины; это распространённый приём, а не документированный интерфейс **[Предположение]**.

## 4. Включить и выключить

**Активация — это продажа всем**, а не только тестировщикам: купить сможет любой, у кого страна подходит и установленная версия даёт до оплаты дойти.

Самый безопасный вариант — приложение, которого нет нигде, кроме Internal testing: покупателей там не больше, чем приглашённых. Если приложение уже публичное:

- [ ] владелец письменно согласился на риск настоящих продаж и решил, что делать с такой покупкой: выдать или вернуть деньги;
- [ ] проверены все пути к покупке в публичной версии. Скрытая кнопка и allow-list на сервере **не мешают Google взять деньги**: они лишь не дают выдать товар.
  Сам Google Play тоже может [предложить товар вне приложения](https://support.google.com/googleplay/android-developer/answer/1153481?hl=en).

Затем в любом случае:

- [ ] Назначен тот, кто выключит, и напоминание уже стоит.
- [ ] **Activate**. Время в UTC и крайний срок выключения записаны.
- [ ] После пробы или её обрыва — **Deactivate**, перезагрузка, состояние Inactive.

Снять приложение с публикации недостаточно: активный товар [остаётся доступен для покупки](https://support.google.com/googleplay/android-developer/answer/1153481?hl=en).
Медленная оплата могла начаться до выключения, поэтому сервер продолжает следить за начатыми покупками и после него.

## 5. Заказы

Manage account → **Play apps order management** ([справка](https://support.google.com/googleplay/android-developer/answer/2741495?hl=en)). Здесь видно состояние заказа
и делают возврат. Он бывает двух видов, и разница важна:

| Возврат через API | Деньги | Право на товар | Уведомление |
|---|---|---|---|
| [`orders.refund`](https://developers.google.com/android-publisher/api-ref/rest/v3/orders/refund) с `revoke=true` | Возвращены | Отозвано | [Приходит](https://developer.android.com/google/play/billing/integrate#rejected-purchases) `VoidedPurchaseNotification` |
| Без `revoke` | Возвращены | **Остаётся** | [Не приходит](https://developer.android.com/google/play/billing/integrate#rejected-purchases) |

Уже потраченный (consumed) товар Google не отнимет: [это дело вашего сервера](https://developers.google.com/android-publisher/api-ref/rest/v3/orders/refund).

На странице заказов есть личные данные покупателей. Скриншоты с неё в документы не кладут.
