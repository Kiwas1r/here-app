const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const SILENT_SHARE_ACTIVITY_KT = `package com.hereapp.notes

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import android.widget.Toast
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class SilentShareActivity : Activity() {
    companion object {
        private val queueLock = Any()
        private val urlRegex = Regex("""https?://[^\\s<>"']+""", RegexOption.IGNORE_CASE)
        private fun extractNormUrl(s: String): String {
            return urlRegex.find(s)?.value?.trimEnd('.', ',', ';', ')', ']')?.lowercase() ?: ""
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        try {
            handleIncomingIntent(intent)
        } catch (_: Throwable) {
            Toast.makeText(applicationContext, "Не удалось сохранить в Here!", Toast.LENGTH_SHORT).show()
        } finally {
            finish()
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
        }
    }

    private fun handleIncomingIntent(incoming: Intent?) {
        if (incoming == null) return
        val action = incoming.action ?: return

        var text = ""
        var subject = ""
        val files = JSONArray()

        if (action == Intent.ACTION_SEND) {
            text = (incoming.getStringExtra(Intent.EXTRA_TEXT)
                ?: incoming.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
                ?: "").trim()
            subject = (incoming.getStringExtra(Intent.EXTRA_SUBJECT) ?: "").trim()

            val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                incoming.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                incoming.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            if (uri != null) {
                copyUriToAppStorage(uri, incoming.type, 0)?.let { files.put(it) }
            }
        } else if (action == Intent.ACTION_SEND_MULTIPLE) {
            text = (incoming.getStringExtra(Intent.EXTRA_TEXT)
                ?: incoming.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
                ?: "").trim()
            subject = (incoming.getStringExtra(Intent.EXTRA_SUBJECT) ?: "").trim()

            val uris: ArrayList<Uri>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                incoming.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                incoming.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
            }
            uris?.forEachIndexed { idx, uri ->
                copyUriToAppStorage(uri, incoming.type, idx)?.let { files.put(it) }
            }
        }

        if (text.isEmpty() && subject.isEmpty() && files.length() == 0) {
            Toast.makeText(applicationContext, "Нет данных для сохранения", Toast.LENGTH_SHORT).show()
            return
        }

        val entry = JSONObject().apply {
            put("id", "native-\${System.currentTimeMillis()}-\${(100..999).random()}")
            put("text", text)
            put("subject", subject)
            put("files", files)
            put("createdAt", System.currentTimeMillis())
        }

        val normUrl = extractNormUrl(text)
        val firstFileName = if (files.length() > 0) files.getJSONObject(0).optString("fileName", "") else ""
        val firstFileSize = if (files.length() > 0) files.getJSONObject(0).optLong("size", -1L) else -1L
        val nowMs = System.currentTimeMillis()

        var savedNew = true
        synchronized(queueLock) {
            val queueFile = File(filesDir, "here_pending_shares.json")
            val queue = try {
                if (queueFile.exists()) JSONArray(queueFile.readText(Charsets.UTF_8)) else JSONArray()
            } catch (_: Throwable) {
                JSONArray()
            }
            var isDup = false
            for (i in 0 until queue.length()) {
                val prev = queue.optJSONObject(i) ?: continue
                if (kotlin.math.abs(nowMs - prev.optLong("createdAt", 0L)) < 5000L) {
                    val prevText = prev.optString("text", "")
                    val prevUrl = extractNormUrl(prevText)
                    val pFiles = prev.optJSONArray("files")
                    val pName = if (pFiles != null && pFiles.length() > 0) pFiles.getJSONObject(0).optString("fileName", "") else ""
                    val pSize = if (pFiles != null && pFiles.length() > 0) pFiles.getJSONObject(0).optLong("size", -1L) else -1L
                    val sameUrl = normUrl.isNotEmpty() && normUrl == prevUrl
                    val sameContent = prevText == text && pName == firstFileName && pSize == firstFileSize
                    if (sameUrl || sameContent) {
                        isDup = true
                        break
                    }
                }
            }
            if (!isDup) {
                queue.put(entry)
                queueFile.writeText(queue.toString(), Charsets.UTF_8)
            }
            savedNew = !isDup
        }

        Toast.makeText(
            applicationContext,
            if (savedNew) "Сохранено в Here!" else "Уже в Here!",
            Toast.LENGTH_SHORT
        ).show()
    }

    private fun copyUriToAppStorage(uri: Uri, fallbackMime: String?, index: Int): JSONObject? {
        return try {
            val resolver = applicationContext.contentResolver
            val mime = resolver.getType(uri) ?: fallbackMime ?: "application/octet-stream"
            val displayName = queryDisplayName(uri)
            val extFromName = displayName?.substringAfterLast('.', "")?.lowercase()
            val extFromMime = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime)?.lowercase()
            val ext = when {
                !extFromName.isNullOrBlank() && extFromName.length <= 6 -> extFromName
                !extFromMime.isNullOrBlank() -> extFromMime
                mime.startsWith("image/") -> "jpg"
                mime.startsWith("video/") -> "mp4"
                mime.startsWith("audio/") -> "m4a"
                else -> "bin"
            }

            val destFile = File(filesDir, "here-share-\${System.currentTimeMillis()}-\$index.\$ext")
            var copiedBytes = 0L
            resolver.openInputStream(uri)?.use { input ->
                FileOutputStream(destFile).use { output ->
                    copiedBytes = input.copyTo(output)
                }
            } ?: return null

            JSONObject().apply {
                put("path", "file://\${destFile.absolutePath}")
                put("mimeType", mime)
                put("fileName", displayName ?: destFile.name)
                put("size", copiedBytes)
            }
        } catch (_: Throwable) {
            null
        }
    }

    private fun queryDisplayName(uri: Uri): String? {
        return try {
            applicationContext.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) cursor.getString(idx) else null
                } else null
            }
        } catch (_: Throwable) {
            null
        }
    }
}
`;

function hasShareAction(filter) {
  const actions = filter?.action || [];
  return actions.some((a) => {
    const name = a?.$?.['android:name'];
    return (
      name === 'android.intent.action.SEND' ||
      name === 'android.intent.action.SEND_MULTIPLE' ||
      name === 'android.intent.action.PROCESS_TEXT'
    );
  });
}

module.exports = function withSilentShareActivity(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.activity = app.activity || [];

    // Strip SEND / SEND_MULTIPLE from MainActivity so Android only shows one Here! target (SilentShareActivity)
    app.activity.forEach((act) => {
      const actName = act.$['android:name'] || '';
      if ((actName === '.MainActivity' || actName.endsWith('.MainActivity')) && Array.isArray(act['intent-filter'])) {
        act['intent-filter'] = act['intent-filter'].filter((f) => !hasShareAction(f));
      }
    });

    const exists = app.activity.some((a) => a.$['android:name'] === '.SilentShareActivity');
    if (!exists) {
      app.activity.push({
        $: {
          'android:name': '.SilentShareActivity',
          'android:label': 'Here!',
          'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
          'android:exported': 'true',
          'android:excludeFromRecents': 'true',
          'android:noHistory': 'true',
          'android:taskAffinity': '',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
            data: [
              { $: { 'android:mimeType': 'text/*' } },
              { $: { 'android:mimeType': 'image/*' } },
              { $: { 'android:mimeType': 'video/*' } },
              { $: { 'android:mimeType': '*/*' } },
            ],
          },
          {
            action: [{ $: { 'android:name': 'android.intent.action.SEND_MULTIPLE' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
            data: [
              { $: { 'android:mimeType': 'image/*' } },
              { $: { 'android:mimeType': 'video/*' } },
              { $: { 'android:mimeType': '*/*' } },
            ],
          }
        ],
      });
    }

    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const pkgDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java/com/hereapp/notes'
      );
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.writeFileSync(path.join(pkgDir, 'SilentShareActivity.kt'), SILENT_SHARE_ACTIVITY_KT, 'utf8');
      return cfg;
    },
  ]);

  return config;
};
