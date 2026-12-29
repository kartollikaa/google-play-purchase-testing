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

/** Replace this interface with a fake in automated tests and debug builds. All calls and answers are on the main thread. */
interface Store {
    /** false means "could not ask", not "no purchases". The purchases themselves arrive in [Events]. */
    fun refresh(onDone: (Boolean) -> Unit = {})

    /** What the screen shows and what [buy] sells: the same object, so the price cannot be mixed up. */
    interface Offer {
        val price: String
    }

    /** Call every time the sales screen opens. null means there is no price: do not show the Buy button. */
    fun loadOffer(onOffer: (Offer?) -> Unit)

    /** true means "the window opened", not "bought": the outcome arrives in [Events]. */
    fun buy(activity: Activity, offer: Offer, obfuscatedAccountId: String): Boolean

    interface Events {
        /** Can arrive several times, also without a tap on Buy. Send the token to the server. */
        fun onPurchase(token: String, isPending: Boolean)

        /** [detail] narrows down the reason, but does not always come. */
        fun onNotCompleted(responseCode: Int, detail: Int)
    }
}

/**
 * A skeleton for a one-time product with one purchase option. The server grants, consumes and acknowledges.
 * One instance per app: create it in Application, call refresh() on start and in every onResume.
 */
class PlayBilling(context: Context, private val productId: String, private val events: Store.Events) : Store {
    private enum class Connection { NONE, CONNECTING, READY }

    private class PlayOffer(override val price: String, val details: ProductDetails) : Store.Offer

    private val main = Handler(Looper.getMainLooper())
    private var connection = Connection.NONE
    private val waiting = mutableListOf<(Boolean) -> Unit>()
    private var attempt = 0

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

    override fun loadOffer(onOffer: (Store.Offer?) -> Unit) {
        whenConnected { connected ->
            if (!connected) return@whenConnected onOffer(null)
            val wanted = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(productId)
                .setProductType(ProductType.INAPP)
                .build()
            val params = QueryProductDetailsParams.newBuilder().setProductList(listOf(wanted)).build()
            client.queryProductDetailsAsync(params) { result, found ->
                main.post {
                    val ok = result.responseCode == BillingResponseCode.OK
                    val details = found.productDetailsList.firstOrNull { ok }
                    val price = details?.oneTimePurchaseOfferDetails?.formattedPrice
                    onOffer(if (details != null && price != null) PlayOffer(price, details) else null)
                }
            }
        }
    }

    override fun buy(activity: Activity, offer: Store.Offer, obfuscatedAccountId: String): Boolean {
        val details = (offer as? PlayOffer)?.details ?: return false
        val item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details).build()
        val params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(item))
            .setObfuscatedAccountId(obfuscatedAccountId)
            .build()
        return client.launchBillingFlow(activity, params).responseCode == BillingResponseCode.OK
    }

    /** Connects once; earlier requests wait. After a failure the next request tries again. */
    private fun whenConnected(action: (Boolean) -> Unit) {
        if (connection == Connection.READY) return action(true)
        waiting += action
        if (connection == Connection.CONNECTING) return
        connection = Connection.CONNECTING
        val current = ++attempt
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                main.post { finishConnecting(current, result.responseCode == BillingResponseCode.OK) }
            }

            // The library restores a ready connection by itself. If it broke before that, release those who wait.
            override fun onBillingServiceDisconnected() {
                main.post { finishConnecting(current, false) }
            }
        })
    }

    /** A late answer to an earlier attempt must not finish the current one. */
    private fun finishConnecting(finished: Int, ok: Boolean) {
        if (finished != attempt || connection != Connection.CONNECTING) return
        connection = if (ok) Connection.READY else Connection.NONE
        val actions = waiting.toList()
        waiting.clear()
        actions.forEach { it(ok) }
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
