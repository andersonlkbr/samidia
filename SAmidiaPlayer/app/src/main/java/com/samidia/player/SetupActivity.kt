package com.samidia.player

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

class SetupActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private var smartCode: String? = null
    private var pollingActive = false

    private lateinit var tvSmartCode: TextView
    private lateinit var tvSmartStatus: TextView
    private lateinit var etServerUrl: EditText
    private lateinit var etPin: EditText

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        TlsTrustHelper.installIfNeeded(applicationContext)

        val prefs = getSharedPreferences("SAmidiaPrefs", Context.MODE_PRIVATE)
        if (!prefs.getString("serverUrl", "").isNullOrEmpty() && !prefs.getString("tvId", "").isNullOrEmpty()) {
            startPlayer()
            return
        }

        setContentView(R.layout.activity_setup)

        tvSmartCode = findViewById(R.id.tvSmartCode)
        tvSmartStatus = findViewById(R.id.tvSmartStatus)
        etServerUrl = findViewById(R.id.etServerUrl)
        etPin = findViewById(R.id.etPin)
        val btnParear = findViewById<Button>(R.id.btnParear)
        val btnNovoCodigo = findViewById<Button>(R.id.btnNovoCodigo)
        val btnResetar = findViewById<TextView>(R.id.btnResetar)

        val savedServer = prefs.getString("lastServerUrl", "https://samidia.studiosn.com.br")
        etServerUrl.setText(savedServer)

        btnParear.setOnClickListener {
            val serverUrl = normalizeServerUrl(etServerUrl.text.toString())
            val pin = etPin.text.toString().trim()
            if (serverUrl.isEmpty() || pin.length < 4) {
                Toast.makeText(this, "Informe o servidor e o PIN de 6 dígitos", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            pairByPin(serverUrl, pin, btnParear)
        }

        btnNovoCodigo.setOnClickListener {
            requestSmartPairingCode()
        }

        btnResetar.setOnClickListener {
            prefs.edit().clear().apply()
            etPin.setText("")
            Toast.makeText(this, "Configuração resetada", Toast.LENGTH_SHORT).show()
            requestSmartPairingCode()
        }

        requestSmartPairingCode()
    }

    private fun normalizeServerUrl(raw: String): String {
        return raw.trim().trimEnd('/')
    }

    private fun requestSmartPairingCode() {
        pollingActive = false
        handler.removeCallbacksAndMessages(null)
        val serverUrl = normalizeServerUrl(etServerUrl.text.toString())
        if (serverUrl.isEmpty()) return

        tvSmartCode.text = "......"
        tvSmartStatus.text = "Solicitando código temporário..."

        thread {
            try {
                val conn = URL("$serverUrl/api/pairing/init").openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                conn.setRequestProperty("Content-Type", "application/json")
                conn.doOutput = true

                val body = JSONObject().apply {
                    put("versao_android", "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
                    put("versao_player", "3.2.7-android-${BuildConfig.PLAYER_TIER}")
                    put("navegador", "Android Native (${Build.MODEL})")
                }
                OutputStreamWriter(conn.outputStream).use { it.write(body.toString()) }

                if (conn.responseCode == 201 || conn.responseCode == 200) {
                    val resp = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    val code = resp.optString("code", "")
                    if (code.length == 6) {
                        smartCode = code
                        pollingActive = true
                        runOnUiThread {
                            tvSmartCode.text = code
                            tvSmartStatus.text = "Código válido por 10 min • Aguardando vinculação no painel..."
                            schedulePoll(serverUrl)
                        }
                        return@thread
                    }
                }
                runOnUiThread {
                    tvSmartCode.text = "OFFLINE"
                    tvSmartStatus.text = "Não foi possível conectar ao servidor. Tente novamente."
                }
            } catch (e: Exception) {
                runOnUiThread {
                    tvSmartCode.text = "OFFLINE"
                    tvSmartStatus.text = "Erro de conexão: ${e.message}"
                }
            }
        }
    }

    private fun schedulePoll(serverUrl: String) {
        if (!pollingActive || smartCode.isNullOrEmpty()) return
        handler.postDelayed({
            val code = smartCode ?: return@postDelayed
            thread {
                try {
                    val conn = URL("$serverUrl/api/pairing/status/$code").openConnection() as HttpURLConnection
                    conn.connectTimeout = 8000
                    conn.readTimeout = 8000
                    val status = conn.responseCode
                    if (status == 200) {
                        val resp = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                        if (resp.optString("status") == "pareado") {
                            val tvId = resp.optString("tv_id")
                            val token = resp.optString("device_token", "")
                            if (tvId.isNotEmpty()) {
                                saveAndLaunch(serverUrl, tvId, token)
                                return@thread
                            }
                        }
                    } else if (status == 410 || status == 404) {
                        runOnUiThread { requestSmartPairingCode() }
                        return@thread
                    }
                } catch (_: Exception) {}
                runOnUiThread { schedulePoll(serverUrl) }
            }
        }, 4000)
    }

    private fun pairByPin(serverUrl: String, pin: String, btnParear: Button) {
        btnParear.isEnabled = false
        btnParear.text = "Pareando..."
        thread {
            try {
                val conn = URL("$serverUrl/api/tv/parear").openConnection() as HttpURLConnection
                conn.requestMethod = "POST"
                conn.connectTimeout = 10000
                conn.readTimeout = 10000
                conn.setRequestProperty("Content-Type", "application/json")
                conn.doOutput = true
                OutputStreamWriter(conn.outputStream).use {
                    it.write(JSONObject().put("pin", pin).toString())
                }
                if (conn.responseCode == 200) {
                    val resp = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                    val tvId = resp.optString("id", resp.optString("tvId", ""))
                    val token = resp.optString("device_token", "")
                    if (tvId.isNotEmpty()) {
                        saveAndLaunch(serverUrl, tvId, token)
                        return@thread
                    }
                }
                runOnUiThread {
                    Toast.makeText(this, "PIN inválido ou não encontrado", Toast.LENGTH_LONG).show()
                    btnParear.isEnabled = true
                    btnParear.text = "Parear por PIN"
                }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this, "Erro de conexão: ${e.message}", Toast.LENGTH_LONG).show()
                    btnParear.isEnabled = true
                    btnParear.text = "Parear por PIN"
                }
            }
        }
    }

    private fun saveAndLaunch(serverUrl: String, tvId: String, token: String) {
        pollingActive = false
        val prefs = getSharedPreferences("SAmidiaPrefs", Context.MODE_PRIVATE)
        prefs.edit()
            .putString("serverUrl", serverUrl)
            .putString("lastServerUrl", serverUrl)
            .putString("tvId", tvId)
            .putString("deviceToken", token)
            .apply()
        runOnUiThread { startPlayer() }
    }

    private fun startPlayer() {
        startActivity(Intent(this, PlayerActivity::class.java))
        finish()
    }

    override fun onDestroy() {
        pollingActive = false
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }
}
