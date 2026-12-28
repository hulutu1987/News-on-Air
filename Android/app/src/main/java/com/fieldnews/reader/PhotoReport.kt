package com.fieldnews.reader

import org.json.JSONObject
import java.util.Base64
import java.util.Locale
import java.util.UUID

private val hidden = Regex("""[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]""")
private val languageTag = Regex("""[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?""")
private fun String.singleLine() = none { it in "\r\n\t\u0085\u2028\u2029" } && !hidden.containsMatchIn(this)
internal fun String.validDateline(count: (String) -> Int = String::editorCount) = singleLine() && count(this) <= 80

internal fun JSONObject.editTimestamp(): Long? =
    (opt("editedAt") as? Number)?.toLong()?.takeIf { it in 1..253402300799999L }

internal fun JSONObject.putReportDetails(dateline: String, editedAt: Long?): JSONObject = apply {
    // Keep old manuscripts round-trippable, even with no recorded edit time.
    if (dateline.isNotEmpty()) put("dateline", dateline)
    if (editedAt != null) put("editedAt", editedAt)
}

// Omit region, private-use tags and language extensions on the wire.
internal fun reportLanguages(locale: Locale): Map<String, String> {
    val choices = linkedMapOf("en" to "English", "zh-Hans" to "简体中文", "zh-Hant" to "繁體中文")
    val code = locale.language + locale.script.takeIf { it.isNotEmpty() }?.let { "-$it" }.orEmpty()
    if (!choices.containsKey(locale.language) && locale.language != "zh" && code != "und" && code.matches(languageTag)) {
        choices.putIfAbsent(code, locale.getDisplayLanguage(locale))
    }
    return choices
}

internal const val reportPhotoLimit = 768 * 1024

// Apply this secondary check only when receiving a model suggestion. Reporters
// can still add independently verified context when editing their own copy.
private val speculativeEnglish = Regex(
    """(?i)\b(?:flicker(?:s|ed|ing)?|twinkl(?:e[sd]?|ing)|blink(?:s|ed|ing)?|flash(?:es|ed|ing)|sunrise|sunset|dawn|dusk|likely|presumably|probably|apparently|reportedly|suggests?|because|therefore|yesterday|tomorrow|today|tonight)\b|\b(?:due to|caused by|in order to|appears? to be|seems? to be|rising sun|setting sun)\b"""
)
private val speculativeChinese = Regex(
    """闪烁|閃爍|闪耀|閃耀|闪动|閃動|明灭|明滅|忽明忽暗|日出|日落|夕阳|夕陽|朝阳|朝陽|旭日|黎明|黄昏|黃昏|清晨|傍晚|正在升起|正在落下|可能|推测|推測|疑似|似乎|显然|顯然|据说|據說|据称|據稱|据报道|據報道|由于|由於|因为|因為|导致|導致|为了|為了|引发|引發|今天|昨天|明天|今晚"""
)

private fun visibleDescription(text: String): Boolean {
    val words = text.replace(Regex("""\s+"""), " ")
    return !speculativeEnglish.containsMatchIn(words) && !speculativeChinese.containsMatchIn(words)
}

// Only the re-encoded bitmap reaches this serializer. Captions, draft text,
// byline, date, location and other images never form part of the model input.
internal fun photoReportPayload(jpeg: ByteArray, format: StoryTemplate, language: String, consent: Boolean): JSONObject {
    require(consent && language.matches(languageTag) && language != "und")
    require(jpeg.size in 4..reportPhotoLimit && jpeg[0] == 0xff.toByte() && jpeg[1] == 0xd8.toByte()
        && jpeg[jpeg.lastIndex-1] == 0xff.toByte() && jpeg.last() == 0xd9.toByte())
    return JSONObject().put("image", Base64.getEncoder().encodeToString(jpeg))
        .put("format", format.code).put("language", language).put("consent", true)
}

internal data class PhotoReport(val text: EditorText, val caption: String) {
    fun validCaption(count: (String) -> Int = String::editorCount) =
        caption.isNotBlank() && caption.singleLine() && count(caption) <= 150

    fun valid(format: StoryTemplate, count: (String) -> Int = String::editorCount) =
        validCaption(count) && text.title.isNotBlank() && text.title.singleLine() &&
            text.body.isNotBlank() && !hidden.containsMatchIn(text.body) && text.fits(format, count)

    companion object {
        fun parse(value: JSONObject, format: StoryTemplate, count: (String) -> Int = String::editorCount): PhotoReport {
            require(value.length() == 3)
            fun read(key: String) = (value.opt(key) as? String)?.trim() ?: error("Missing photo report field")
            val report = PhotoReport(EditorText(read("title"), read("body")), read("caption"))
            require(report.valid(format, count))
            if (!listOf(report.text.title, report.text.body, report.caption).all(::visibleDescription))
                throw ServiceError(422, "The photo does not confirm these details. Your draft is unchanged.")
            return report
        }
    }
}

internal fun EditorialDraft.applyReport(id: UUID, report: PhotoReport, captionOnly: Boolean,
                                       count: (String) -> Int = String::editorCount): EditorialDraft {
    require(photos.count { it.id == id } == 1)
    require(if (captionOnly) report.validCaption(count) else report.valid(format, count))
    return copy(text = if (captionOnly) text else report.text,
        photos = photos.map { if (it.id == id) it.copy(caption = report.caption) else it })
}

// Undo the text and the single changed caption together without retaining
// image buffers in history or restoring unrelated metadata or cloud edits.
internal class ToolEdit(before: EditorialDraft, after: EditorialDraft, private val photoID: UUID? = null) {
    private val oldText = before.text
    private val newText = after.text
    private val oldCaption = before.photos.firstOrNull { it.id == photoID }?.caption
    private val newCaption = after.photos.firstOrNull { it.id == photoID }?.caption

    fun canUndo(draft: EditorialDraft) = draft.text == newText &&
        (photoID == null || draft.photos.any { it.id == photoID && it.caption == newCaption })

    fun undo(draft: EditorialDraft): EditorialDraft {
        require(canUndo(draft))
        return draft.copy(text = oldText, photos = if (photoID == null) draft.photos else draft.photos.map {
            if (it.id == photoID) it.copy(caption = requireNotNull(oldCaption)) else it
        })
    }
}
