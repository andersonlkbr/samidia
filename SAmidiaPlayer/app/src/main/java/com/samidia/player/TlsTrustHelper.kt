package com.samidia.player

import android.content.Context
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/**
 * Garante confiança nos certificados raiz oficiais da Let's Encrypt (ISRG Root X1 e X2)
 * em Android 5.0–7.0 e TV Boxes / MediaBoxes com repositório de CAs desatualizado,
 * mantendo verificação TLS completa (nunca desabilita validação de certificado).
 */
object TlsTrustHelper {
    @Volatile
    private var installed = false

    fun installIfNeeded(context: Context) {
        if (installed) return
        synchronized(this) {
            if (installed) return
            try {
                // 1. TrustManager padrão do sistema Android
                val sysTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
                sysTmf.init(null as KeyStore?)
                val systemTm = sysTmf.trustManagers.filterIsInstance<X509TrustManager>().first()

                // 2. TrustManager adicional com ISRG Root X1 e X2 embutidos em res/raw
                val cf = CertificateFactory.getInstance("X.509")
                val extraKs = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null, null) }

                val rawCerts = listOf(
                    "isrg_root_x1" to R.raw.isrg_root_x1,
                    "isrg_root_x2" to R.raw.isrg_root_x2
                )
                for ((alias, resId) in rawCerts) {
                    context.resources.openRawResource(resId).use { input ->
                        val cert = cf.generateCertificate(input)
                        extraKs.setCertificateEntry(alias, cert)
                    }
                }

                val extraTmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
                extraTmf.init(extraKs)
                val extraTm = extraTmf.trustManagers.filterIsInstance<X509TrustManager>().first()

                val compositeTm = object : X509TrustManager {
                    override fun checkClientTrusted(chain: Array<out X509Certificate>, authType: String) {
                        try {
                            systemTm.checkClientTrusted(chain, authType)
                        } catch (_: Exception) {
                            extraTm.checkClientTrusted(chain, authType)
                        }
                    }

                    override fun checkServerTrusted(chain: Array<out X509Certificate>, authType: String) {
                        try {
                            systemTm.checkServerTrusted(chain, authType)
                        } catch (_: Exception) {
                            extraTm.checkServerTrusted(chain, authType)
                        }
                    }

                    override fun getAcceptedIssuers(): Array<X509Certificate> {
                        return systemTm.acceptedIssuers + extraTm.acceptedIssuers
                    }
                }

                val sslContext = SSLContext.getInstance("TLS")
                sslContext.init(null, arrayOf(compositeTm), null)
                HttpsURLConnection.setDefaultSSLSocketFactory(sslContext.socketFactory)
                installed = true
            } catch (_: Exception) {
                // Em caso de falha inesperada, mantém o TrustManager padrão do sistema
            }
        }
    }
}
