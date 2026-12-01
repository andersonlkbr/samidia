package com.samidia.player

import android.content.Context
import android.os.StatFs
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

class MediaCacheManager(context: Context) {

    private val cacheDir = File(context.filesDir, "media_cache").apply { mkdirs() }
    private val playlistFile = File(context.filesDir, "playlist_active.json")
    private val popQueueFile = File(context.filesDir, "pop_queue.json")

    fun getLocalFileForUrl(fullUrl: String): File {
        val hash = sha256Hex(fullUrl.toByteArray()).substring(0, 24)
        val ext = fullUrl.substringBefore("?").substringAfterLast('.', "bin").take(5)
        return File(cacheDir, "$hash.$ext")
    }

    fun getAvailableBytes(): Long {
        return try {
            val stat = StatFs(cacheDir.path)
            stat.availableBlocksLong * stat.blockSizeLong
        } catch (_: Exception) {
            -1L
        }
    }

    fun getTotalBytes(): Long {
        return try {
            val stat = StatFs(cacheDir.path)
            stat.blockCountLong * stat.blockSizeLong
        } catch (_: Exception) {
            -1L
        }
    }

    fun downloadIfNeeded(fullUrl: String, expectedSha256: String?): File? {
        val dest = getLocalFileForUrl(fullUrl)
        if (dest.exists() && dest.length() > 0) {
            if (expectedSha256.isNullOrEmpty() || verifyFileSha256(dest, expectedSha256)) {
                return dest
            }
            dest.delete()
        }

        // Proteção contra disco cheio (mínimo 50 MB livres)
        val free = getAvailableBytes()
        if (free in 0 until (50L * 1024L * 1024L)) {
            return null
        }

        val tmpFile = File(cacheDir, "${dest.name}.tmp")
        for (attempt in 1..3) {
            try {
                val conn = URL(fullUrl).openConnection() as HttpURLConnection
                conn.connectTimeout = 15000
                conn.readTimeout = 30000
                conn.requestMethod = "GET"
                if (conn.responseCode in 200..299) {
                    conn.inputStream.use { input ->
                        FileOutputStream(tmpFile).use { output ->
                            val buf = ByteArray(16 * 1024)
                            var read: Int
                            while (input.read(buf).also { read = it } != -1) {
                                output.write(buf, 0, read)
                            }
                        }
                    }
                    conn.disconnect()
                    if (tmpFile.length() > 0) {
                        if (!expectedSha256.isNullOrEmpty() && !verifyFileSha256(tmpFile, expectedSha256)) {
                            tmpFile.delete()
                            continue
                        }
                        if (dest.exists()) dest.delete()
                        tmpFile.renameTo(dest)
                        return dest
                    }
                } else {
                    conn.disconnect()
                }
            } catch (_: Exception) {
                tmpFile.delete()
            }
            try { Thread.sleep(1500L * attempt) } catch (_: Exception) {}
        }
        return null
    }

    fun cleanupOrphans(activeFullUrls: Set<String>) {
        val keepNames = activeFullUrls.map { getLocalFileForUrl(it).name }.toSet()
        cacheDir.listFiles()?.forEach { f ->
            if (f.isFile && !keepNames.contains(f.name)) {
                f.delete()
            }
        }
    }

    fun clearAllMedia() {
        cacheDir.listFiles()?.forEach { it.delete() }
        playlistFile.delete()
    }

    fun saveActiveManifest(jsonStr: String) {
        val tmp = File(playlistFile.parentFile, "playlist_active.json.tmp")
        tmp.writeText(jsonStr)
        tmp.renameTo(playlistFile)
    }

    fun loadActiveManifest(): JSONObject? {
        return try {
            if (!playlistFile.exists()) return null
            JSONObject(playlistFile.readText())
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized
    fun enqueuePoP(event: JSONObject) {
        val arr = loadPoPQueue()
        arr.put(event)
        val trimmed = JSONArray()
        val start = if (arr.length() > 300) arr.length() - 300 else 0
        for (i in start until arr.length()) trimmed.put(arr.get(i))
        popQueueFile.writeText(trimmed.toString())
    }

    @Synchronized
    fun loadPoPQueue(): JSONArray {
        return try {
            if (!popQueueFile.exists()) JSONArray() else JSONArray(popQueueFile.readText())
        } catch (_: Exception) {
            JSONArray()
        }
    }

    @Synchronized
    fun removePoPPrefix(count: Int) {
        val arr = loadPoPQueue()
        val rest = JSONArray()
        for (i in count until arr.length()) rest.put(arr.get(i))
        popQueueFile.writeText(rest.toString())
    }

    private fun verifyFileSha256(file: File, expected: String): Boolean {
        return try {
            val md = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { fis ->
                val buf = ByteArray(16 * 1024)
                var r: Int
                while (fis.read(buf).also { r = it } != -1) md.update(buf, 0, r)
            }
            val hex = md.digest().joinToString("") { "%02x".format(it) }
            hex.equals(expected, ignoreCase = true)
        } catch (_: Exception) {
            false
        }
    }

    private fun sha256Hex(bytes: ByteArray): String {
        val md = MessageDigest.getInstance("SHA-256")
        return md.digest(bytes).joinToString("") { "%02x".format(it) }
    }
}
