package com.example.app

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClient.ProductType
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams

/** Интерфейс, который в автотестах и debug-сборке заменяют подставным. Все вызовы и ответы — в главном потоке. */
interface Store {
    /** false значит «не удалось спросить», а не «покупок нет». Сами покупки приходят в [Events]. */
    fun refresh(onDone: (Boolean) -> Unit = {})

    /** Звать при каждом открытии экрана продажи. null — цены нет, кнопку «Купить» не показывать. */
    fun loadPrice(onPrice: (String?) -> Unit)

    /** true значит «окно открылось», а не «куплено»: итог придёт в [Events]. */
    fun buy(activity: Activity, obfuscatedAccountId: String): Boolean

    interface Events {
        /** Может прийти несколько раз, в том числе без нажатия на «Купить». Отправить token серверу. */
        fun onPurchase(token: String, isPending: Boolean)

        /** [detail] уточняет причину отказа, но приходит не всегда. */
        fun onNotCompleted(responseCode: Int, detail: Int)
    }
}

/**
 * Каркас для разового товара с одной purchase option. Выдача, consume и acknowledge — на сервере.
 * Один экземпляр на приложение: создать в Application, refresh() звать при старте и в каждом onResume.
 */
class PlayBilling(context: Context, private val productId: String, private val events: Store.Events) : Store {
    private enum class Connection { NONE, CONNECTING, READY }

    private val main = Handler(Looper.getMainLooper())
    private var connection = Connection.NONE
    private val waiting = mutableListOf<(Boolean) -> Unit>()
    private var product: ProductDetails? = null

    private val client = BillingClient.newBuilder(context.applicationContext)
        .setListener { result, purchases -> main.post { onUpdated(result, purchases.orEmpty()) } }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()

    override fun refresh(onDone: (Boolean) -> Unit) = whenConnected { connected ->
        if (!connected) return@whenConnected onDone(false)
        val params = QueryPurchasesParams.newBuilder().setProductType(ProductType.INAPP).build()
        client.queryPurchasesAsync(params) { result, purchases ->
            main.post {
                val ok = result.responseCode == BillingResponseCode.OK
                if (ok) purchases.forEach(::report)
                onDone(ok)
            }
        }
    }

    override fun loadPrice(onPrice: (String?) -> Unit) {
        product = null
        whenConnected { connected ->
            if (!connected) return@whenConnected onPrice(null)
            val wanted = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(productId)
                .setProductType(ProductType.INAPP)
                .build()
            val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(wanted)).build()
            client.queryProductDetailsAsync(params) { result, found ->
                main.post {
                    val ok = result.responseCode == BillingResponseCode.OK
                    // Нет цены — нет и товара: buy() без показанной цены не сработает.
                    product = found.productDetailsList.firstOrNull { ok && it.oneTimePurchaseOfferDetails != null }
                    onPrice(product?.oneTimePurchaseOfferDetails?.formattedPrice)
                }
            }
        }
    }

    override fun buy(activity: Activity, obfuscatedAccountId: String): Boolean {
        val details = product ?: return false
        val item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details).build()
        val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(item))
            .setObfuscatedAccountId(obfuscatedAccountId)
            .build()
        return client.launchBillingFlow(activity, params).responseCode == BillingResponseCode.OK
    }

    /** Подключается один раз; запросы, пришедшие раньше, ждут. После неудачи следующий запрос пробует снова. */
    private fun whenConnected(action: (Boolean) -> Unit) {
        if (connection == Connection.READY) return action(true)
        waiting += action
        if (connection == Connection.CONNECTING) return
        connection = Connection.CONNECTING
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                main.post {
                    val ok = result.responseCode == BillingResponseCode.OK
                    connection = if (ok) Connection.READY else Connection.NONE
                    val actions = waiting.toList()
                    waiting.clear()
                    actions.forEach { it(ok) }
                }
            }

            // Готовое соединение библиотека восстанавливает сама. Оборвалось до готовности — отпустить ждущих.
            override fun onBillingServiceDisconnected() {
                main.post {
                    if (connection != Connection.CONNECTING) return@post
                    connection = Connection.NONE
                    val actions = waiting.toList()
                    waiting.clear()
                    actions.forEach { it(false) }
                }
            }
        })
    }

    private fun onUpdated(result: BillingResult, purchases: List<Purchase>) {
        if (result.responseCode == BillingResponseCode.OK) return purchases.forEach(::report)
        events.onNotCompleted(result.responseCode, result.onPurchasesUpdatedSubResponseCode)
        if (result.responseCode == BillingResponseCode.ITEM_ALREADY_OWNED) refresh()
    }

    private fun report(purchase: Purchase) {
        if (productId !in purchase.products) return
        when (purchase.purchaseState) {
            Purchase.PurchaseState.PURCHASED -> events.onPurchase(purchase.purchaseToken, isPending = false)
            Purchase.PurchaseState.PENDING -> events.onPurchase(purchase.purchaseToken, isPending = true)
            else -> Unit
        }
    }
}
