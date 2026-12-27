package com.fieldnews.reader

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Translate
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale

/** Display-only text. Retain the publisher's WireItem for sharing, filtering and alerts. */
internal data class WireLines(val title: String, val brief: String)

internal fun WireItem.originalLines() = WireLines(title, brief.takeUnless { it.equals(title, true) }.orEmpty())

// The collector and parseWireItem accept English bulletins only. One local model
// per language session is enough; never run a language detector for each row.
internal fun wireLanguageCode(language: String): String? =
    language.lowercase(Locale.ROOT).substringBefore('-').takeUnless { it.isBlank() || it == "en" }

/**
 * Bound the cache and model concurrency. Identical text reuses the same result
 * after a filter change or refresh. A corrected title or summary gets a new key
 * even if the feed preserves its ID. Never cache failures as translations.
 */
internal class WireTextCache(val target: String, private val capacity: Int = 240) {
    private val gate = Mutex()
    private val memory = object : LinkedHashMap<WireLines, WireLines>(16, .75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<WireLines, WireLines>) = size > capacity
    }
    fun cached(original: WireLines): WireLines? = synchronized(memory) { memory[original] }

    suspend fun resolve(original: WireLines, translate: suspend (String) -> String): WireLines = gate.withLock {
        cached(original)?.let { return it }
        suspend fun part(line: String): String {
            if (line.none(Char::isLetter)) return line
            val value = if (target == "zh") HeadlineTranslation.translate(line, translate) else translate(line)
            return value.trim().also { check(it.isNotEmpty()) }
        }
        try {
            currentCoroutineContext().ensureActive()
            val result = WireLines(part(original.title), part(original.brief))
            currentCoroutineContext().ensureActive()
            synchronized(memory) { memory[original] = result }
            result
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // A partially failed pair must not mix two languages or hide the headline.
            original
        }
    }
}

internal class WireLanguage(val target: String?, automatic: Boolean, val cache: WireTextCache) {
    val label = target?.let { Locale.forLanguageTag(it).getDisplayLanguage(Locale.ENGLISH) }.orEmpty()
    var enabled by mutableStateOf(automatic && target != null)
    var model by mutableStateOf<Translator?>(null)
    var started by mutableStateOf(false)
    var failed by mutableStateOf(false)
    var attempt by mutableIntStateOf(0)

    fun toggle() {
        if (target == null) return
        if (failed) {
            enabled = true
            failed = false
            attempt++
        } else enabled = !enabled
    }

    fun attribution(item: WireItem, lines: WireLines) = when {
        !enabled -> ""
        lines != item.originalLines() -> "  ·  AI translation · $label"
        else -> "  ·  Original"
    }

    val status get() = when {
        failed -> "Translation unavailable. Showing English."
        !enabled -> "Original English"
        model == null -> "Preparing $label translation. Showing English."
        else -> "Automatic translation · $label"
    }
}

@Composable
internal fun rememberWireLanguage(vm: NewsVM, hasContent: Boolean): WireLanguage {
    val locale = LocalConfiguration.current.locales[0] ?: Locale.getDefault()
    val code = wireLanguageCode(locale.language)
    val automatic = vm.pref("autoTranslate")
    val state = remember(vm.storageKey, code, automatic) {
        val target = code?.let { TranslateLanguage.fromLanguageTag(it) }
        WireLanguage(target, automatic, vm.wireTranslations(target.orEmpty()))
    }
    // Rows may enter and leave composition rapidly. Keep one preparation task
    // alive for this screen; no model work when automatic translation is off.
    SideEffect { if (state.enabled && hasContent) state.started = true }
    LaunchedEffect(state, state.started, state.attempt) {
        if (!state.started) return@LaunchedEffect
        val target = state.target ?: return@LaunchedEffect
        var translator: Translator? = null
        try {
            val options = TranslatorOptions.Builder().setSourceLanguage(TranslateLanguage.ENGLISH)
                .setTargetLanguage(target).build()
            val client = Translation.getClient(options)
            translator = client
            withTimeoutOrNull(120_000L) {
                client.downloadModelIfNeeded().await()
                true
            } ?: error("Model not ready")
            state.model = client
            awaitCancellation()
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            state.failed = true
        } finally {
            state.model = null
            translator?.close()
        }
    }
    return state
}

@Composable
internal fun wireLines(item: WireItem, language: WireLanguage): WireLines {
    val original = remember(item.title, item.summary, item.source, item.topic) { item.originalLines() }
    if (!language.enabled) return original
    val client = language.model ?: return language.cache.cached(original) ?: original
    // Remembered state is bound to immutable source text and target session, not
    // the LazyColumn position. A recycled row can never flash another translation.
    var current by remember(language, original) {
        mutableStateOf(language.cache.cached(original) ?: original)
    }
    LaunchedEffect(language, original, client) {
        language.cache.cached(original)?.let { current = it; return@LaunchedEffect }
        delay(90)
        current = withContext(Dispatchers.Default) {
            language.cache.resolve(original) { line ->
                withTimeoutOrNull(12_000L) { client.translate(line).await() } ?: error("Translation timed out")
            }
        }
    }
    return current
}

@Composable
internal fun WireLanguageButton(language: WireLanguage, modifier: Modifier = Modifier) {
    val label = when {
        language.failed -> "Retry translation"
        language.enabled -> "Show original"
        else -> "Show translation"
    }
    TextButton(onClick = language::toggle, modifier = modifier.testTag("wire.language")
        .semantics { stateDescription = language.status }, contentPadding = PaddingValues(0.dp)) {
        if (language.enabled && language.started && language.model == null && !language.failed)
            CircularProgressIndicator(Modifier.size(15.dp), strokeWidth = 2.dp)
        else Icon(Icons.Outlined.Translate, null, Modifier.size(17.dp))
        Spacer(Modifier.width(5.dp))
        Text(label, fontSize = 13.sp)
    }
}
