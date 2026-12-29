package com.example.app

import android.app.Activity
import android.content.Context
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

/** Интерфейс, который в автотестах и debug-сборке заменяют подставным. */
interface Store {
    fun refresh()
    fun loadPrice(onPrice: (String?) -> Unit)

    /** true значит «окно открылось», а не «куплено»: итог придёт в [Events]. */
    fun buy(activity: Activity, obfuscatedAccountId: String): Boolean

    interface Events {
        /** Может прийти несколько раз, в том числе без нажатия на «Купить». Отправить token серверу. */
        fun onPurchase(token: String, isPending: Boolean)
        fun onNotCompleted(responseCode: Int)
    }
}

/** Каркас для разового товара. Выдача, consume и acknowledge — на сервере. */
class PlayBilling(context: Context, private val productId: String, private val events: Store.Events) : Store {
    private var product: ProductDetails? = null

    private val client = BillingClient.newBuilder(context)
        .setListener { result, purchases ->
            if (result.responseCode == BillingResponseCode.OK) {
                purchases.orEmpty().forEach(::report)
            } else {
                events.onNotCompleted(result.responseCode)
                if (result.responseCode == BillingResponseCode.ITEM_ALREADY_OWNED) refresh()
            }
        }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()

    /** Один раз, при старте приложения. */
    fun connect() {
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingResponseCode.OK) refresh()
            }

            override fun onBillingServiceDisconnected() = Unit // переподключается сама
        })
    }

    /** Ещё и в onResume: находит оплаченное, пока приложение было закрыто. */
    override fun refresh() {
        val params = QueryPurchasesParams.newBuilder().setProductType(ProductType.INAPP).build()
        client.queryPurchasesAsync(params) { result, purchases ->
            if (result.responseCode == BillingResponseCode.OK) purchases.forEach(::report)
        }
    }

    override fun loadPrice(onPrice: (String?) -> Unit) {
        val wanted = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(productId)
            .setProductType(ProductType.INAPP)
            .build()
        val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(wanted)).build()
        client.queryProductDetailsAsync(params) { _, result ->
            product = result.productDetailsList.firstOrNull()
            onPrice(product?.oneTimePurchaseOfferDetails?.formattedPrice)
        }
    }

    /** Из главного потока. */
    override fun buy(activity: Activity, obfuscatedAccountId: String): Boolean {
        val details = product ?: return false
        val item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details).build()
        val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(item))
            .setObfuscatedAccountId(obfuscatedAccountId)
            .build()
        return client.launchBillingFlow(activity, params).responseCode == BillingResponseCode.OK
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
