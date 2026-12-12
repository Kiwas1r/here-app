const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const WIDGET_VOICE_ACTIVITY_KT = `package com.hereapp.notes

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class WidgetVoiceActivity : Activity() {
    private var speechRecognizer: SpeechRecognizer? = null
    private var recognizedText: String = ""
    private var isSaved = false
    private lateinit var previewText: TextView
    private val waveBars = mutableListOf<View>()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pulseTick = 0

    private val pulseRunnable = object : Runnable {
        override fun run() {
            pulseTick++
            waveBars.forEachIndexed { idx, bar ->
                val base = 10 + ((idx * 7 + pulseTick * 5) % 18)
                val lp = bar.layoutParams
                lp.height = dp(base)
                bar.layoutParams = lp
            }
            mainHandler.postDelayed(this, 130)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setupOverlayUi()

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), 401)
            return
        }
        startListening()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 401 && grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startListening()
        } else {
            Toast.makeText(applicationContext, "Нужен доступ к микрофону", Toast.LENGTH_SHORT).show()
            finishSilently()
        }
    }

    private fun setupOverlayUi() {
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setOnClickListener { finishAndSave() }
        }

        val pill = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(20), dp(16), dp(20), dp(16))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#EE141413"))
                cornerRadius = dp(24).toFloat()
            }
            setOnClickListener { finishAndSave() }
        }

        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val waveRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        val barHeights = listOf(12, 22, 28, 16, 26, 14, 22, 12)
        barHeights.forEach { h ->
            val bar = View(this).apply {
                background = GradientDrawable().apply {
                    setColor(Color.parseColor("#2D5BFF"))
                    cornerRadius = dp(3).toFloat()
                }
            }
            val lp = LinearLayout.LayoutParams(dp(4), dp(h)).apply {
                rightMargin = dp(5)
            }
            waveRow.addView(bar, lp)
            waveBars.add(bar)
        }

        val stopBadge = TextView(this).apply {
            text = "Готово"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(12), dp(6), dp(12), dp(6))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E11D48"))
                cornerRadius = dp(14).toFloat()
            }
            setOnClickListener { finishAndSave() }
        }

        topRow.addView(waveRow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(30)).apply {
            rightMargin = dp(14)
        })
        topRow.addView(stopBadge)

        previewText = TextView(this).apply {
            text = "Говорите… (нажмите, чтобы сохранить)"
            setTextColor(Color.parseColor("#E5E5E0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
            maxLines = 3
            setPadding(0, dp(10), 0, 0)
        }

        pill.addView(topRow)
        pill.addView(previewText)

        val pillLp = FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.CENTER
            leftMargin = dp(24)
            rightMargin = dp(24)
        }
        root.addView(pill, pillLp)
        setContentView(root)
        mainHandler.post(pulseRunnable)
    }

    private fun startListening() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            Toast.makeText(applicationContext, "Распознавание речи недоступно", Toast.LENGTH_SHORT).show()
            finishSilently()
            return
        }

        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {
                    val scale = (rmsdB.coerceIn(0f, 10f) / 10f)
                    waveBars.forEachIndexed { idx, bar ->
                        val h = (10 + (scale * 20) + ((idx % 3) * 3)).toInt().coerceIn(8, 30)
                        val lp = bar.layoutParams
                        lp.height = dp(h)
                        bar.layoutParams = lp
                    }
                }
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onError(error: Int) {
                    finishAndSave()
                }
                override fun onResults(results: Bundle?) {
                    val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val txt = list?.firstOrNull()?.trim() ?: ""
                    if (txt.isNotEmpty()) {
                        recognizedText = txt
                        previewText.text = txt
                    }
                    finishAndSave()
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val list = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val txt = list?.firstOrNull()?.trim() ?: ""
                    if (txt.isNotEmpty()) {
                        recognizedText = txt
                        previewText.text = txt
                    }
                }
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
        }

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ru-RU")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        speechRecognizer?.startListening(intent)
    }

    private fun finishAndSave() {
        if (isSaved) return
        isSaved = true
        mainHandler.removeCallbacks(pulseRunnable)
        try {
            speechRecognizer?.stopListening()
            speechRecognizer?.destroy()
        } catch (_: Throwable) {}

        val clean = recognizedText.trim()
        if (clean.isNotEmpty()) {
            val words = clean.split(Regex("\\\\s+")).filter { it.isNotEmpty() }
            val twoWordsTitle = if (words.isNotEmpty()) words.take(2).joinToString(" ") else "Голосовая мысль"

            val entry = JSONObject().apply {
                put("id", "nb-voice-\${System.currentTimeMillis()}")
                put("title", twoWordsTitle)
                put("body", clean)
                put("createdAt", System.currentTimeMillis())
            }

            val queueFile = File(filesDir, "here_pending_notebook_notes.json")
            val queue = try {
                if (queueFile.exists()) JSONArray(queueFile.readText(Charsets.UTF_8)) else JSONArray()
            } catch (_: Throwable) {
                JSONArray()
            }
            queue.put(entry)
            queueFile.writeText(queue.toString(), Charsets.UTF_8)
            Toast.makeText(applicationContext, "Сохранено: \$twoWordsTitle", Toast.LENGTH_SHORT).show()
        }
        finishSilently()
    }

    private fun finishSilently() {
        mainHandler.removeCallbacks(pulseRunnable)
        finish()
        @Suppress("DEPRECATION")
        overridePendingTransition(0, 0)
    }

    override fun onDestroy() {
        mainHandler.removeCallbacks(pulseRunnable)
        try { speechRecognizer?.destroy() } catch (_: Throwable) {}
        super.onDestroy()
    }

    private fun dp(v: Int): Int {
        return TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()
    }
}
`;

module.exports = function withWidgetVoiceActivity(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.activity = app.activity || [];
    const exists = app.activity.some((a) => a.$['android:name'] === '.WidgetVoiceActivity');
    if (!exists) {
      app.activity.push({
        $: {
          'android:name': '.WidgetVoiceActivity',
          'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
          'android:exported': 'true',
          'android:excludeFromRecents': 'true',
          'android:noHistory': 'true',
          'android:taskAffinity': '',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
            category: [
              { $: { 'android:name': 'android.intent.category.DEFAULT' } },
              { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
            ],
            data: [{ $: { 'android:scheme': 'hereapp', 'android:host': 'widget-voice' } }],
          },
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
      fs.writeFileSync(path.join(pkgDir, 'WidgetVoiceActivity.kt'), WIDGET_VOICE_ACTIVITY_KT, 'utf8');
      return cfg;
    },
  ]);

  return config;
};
