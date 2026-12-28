package com.fieldnews.reader

import kotlinx.coroutines.runBlocking
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.Base64
import java.util.Locale
import java.util.UUID

class PhotoReportTest {
    private val count: (String) -> Int = { Regex("""\X""").findAll(it).count() }
    private val header = byteArrayOf(-1, -40, 11, 12, -1, -39)
    private val photo = EditorPhoto(header, "Existing caption")
    private val draft = EditorialDraft(
        text = EditorText("Old title", "Existing notes"), country = "JP", dateline = "Osaka",
        photos = listOf(EditorPhoto(byteArrayOf(1), "Cover"), photo), editedAt = 1798341801544L
    )
    private fun response() = JSONObject().put("title", "Trains at the platform")
        .put("body", "Two trains stand at a station.\nTravelers wait near a sign.")
        .put("caption", "Travelers on a platform")
    private fun proposal() = PhotoReport.parse(response(), draft.format, count)

    @Test fun onlyTheReviewedPhotoServiceCanReturnAnInitialSuggestion() {
        fun answer(headers: List<String>, path: String = "editor/photo", status: Int = 200): JSONObject {
            val client = serviceClient().addInterceptor { chain ->
                Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1)
                    .code(status).message("Response")
                    .apply { for (value in headers) addHeader("X-OnAir-Photo-Review", value) }
                    .body(response().toString().toResponseBody()).build()
            }.build()
            return client.executeJSON("https://example.org", path, "POST", JSONObject(), "session")
        }
        for (headers in listOf(emptyList(), listOf("pending"), listOf("visual-v1", "visual-v1"))) {
            assertThrows(PhotoReviewUnavailable::class.java) { answer(headers) }
        }
        assertEquals(422, assertThrows(ServiceError::class.java) { answer(emptyList(), status = 422) }.code)
        assertEquals(proposal(), PhotoReport.parse(answer(listOf("visual-v1")), draft.format, count))
        assertNotNull(answer(emptyList(), "editor/gemma"))
    }

    @Test fun initialPhotoTextRejectsInferenceWithoutRestrictingHumanEdits() {
        val visible = JSONObject().put("title", "地球太空视角插画")
            .put("caption", "地表可见密集的黄色光点。").put("body", "地平线附近有一个橙色圆形光源。")
        val report = PhotoReport.parse(visible, draft.format, count)
        val human = report.copy(text = EditorText("Verified at sunrise", "The reporter confirmed this today."))
        assertEquals(human.text, draft.applyReport(photo.id, human, false, count).text)
        for (field in listOf("caption", "title", "body")) {
            for (inference in listOf("地表灯光闪烁。", "城市燈光閃爍", "这是日出", "可能是巴黎", "他们为了返乡",
                "City lights are flickering", "Sunset in Paris", "Caused by a strike", "They appear to be traveling",
                "She is reportedly the winner", "It happened today", "Due   to a power cut")) {
                val error = assertThrows(ServiceError::class.java) {
                    PhotoReport.parse(response().put(field, inference), draft.format, count)
                }
                assertEquals(422, error.code)
            }
        }
        assertEquals("Old title", draft.text.title)
        assertEquals("Existing caption", draft.photos.last().caption)
    }

    @Test fun oneConsentedPhotoAndTwoOptionsOnly() {
        for (format in StoryTemplate.entries) {
            assertThrows(IllegalArgumentException::class.java) { photoReportPayload(header, format, "en", false) }
            val wire = photoReportPayload(header, format, "zh-Hans", true)
            assertEquals(setOf("image", "consent", "format", "language"), wire.keys().asSequence().toSet())
            assertEquals("zh-Hans", wire.getString("language"))
            assertEquals(format.code, wire.getString("format"))
            assertTrue(wire.getBoolean("consent"))
            assertArrayEquals(header, Base64.getDecoder().decode(wire.getString("image")))
        }
    }

    @Test fun refusesMalformedPayloadAndStripsLanguageExtensions() {
        val lang = reportLanguages(Locale.forLanguageTag("fr-CA-u-hc-h12-x-custom"))
        assertEquals(listOf("en", "zh-Hans", "zh-Hant", "fr"), lang.keys.toList())
        assertFalse(reportLanguages(Locale.ROOT).containsKey("und"))
        for (tag in listOf("en-x-private", "en_US", "en\n", "", "und")) {
            assertThrows(IllegalArgumentException::class.java) { photoReportPayload(header, draft.format, tag, true) }
        }
        for (data in listOf(byteArrayOf(1, 2), header.copyOf(header.size - 1), header + ByteArray(reportPhotoLimit) + header)) {
            assertThrows(IllegalArgumentException::class.java) { photoReportPayload(data, draft.format, "en", true) }
        }
    }

    @Test fun rejectsUntrustedMetadataOrMalformedSuggestions() {
        for ((key, value) in listOf("author" to "Foo", "dateline" to "Bar", "editedAt" to 1234,
            "caption" to true, "title" to JSONObject.NULL, "title" to "Head\nline", "body" to 2,
            "caption" to " ", "caption" to "ABC\u202EXYZ", "caption" to "x".repeat(151),
            "title" to "x".repeat(121), "body" to "x".repeat(301))) {
            assertTrue(runCatching { PhotoReport.parse(response().put(key, value), draft.format, count) }.isFailure)
        }
        for (format in StoryTemplate.entries) {
            val text = "字".repeat(format.limit - 1) + "👩‍🚀"
            val full = PhotoReport.parse(response().put("body", text), format, count)
            assertEquals(text, full.text.body)
            assertFalse(full.copy(text = full.text.copy(body = text + "X")).valid(format, count))
        }
    }

    @Test fun applyOnlySelectedCaptionAndUndoKeepsLaterDatelineChanges() {
        val next = draft.applyReport(photo.id, proposal(), true, count)
        assertEquals(draft.text, next.text)
        assertSame(draft.photos[0], next.photos[0])
        assertSame(photo.jpeg, next.photos[1].jpeg)
        assertEquals(proposal().caption, next.photos[1].caption)
        val history = ToolEdit(draft, next, photo.id)
        assertEquals(draft.copy(dateline = "Kita"), history.undo(next.copy(dateline = "Kita")))
        assertFalse(history.canUndo(next.copy(photos = listOf(next.photos[0]))))
        assertFalse(history.canUndo(next.copy(photos = listOf(next.photos[1].copy(caption = "Later edit")))))
    }

    @Test fun oneUndoRestoresBothTextAndCaptionButCannotOverwriteFreshWork() {
        val next = draft.applyReport(photo.id, proposal(), false, count)
        assertEquals(proposal().text, next.text)
        assertEquals(draft.dateline, next.dateline)
        assertEquals(draft.country, next.country)
        val history = ToolEdit(draft, next, photo.id)
        assertEquals(draft, history.undo(next))
        assertFalse(history.canUndo(next.copy(text = EditorText("Newer title", "Newer text"))))
        assertThrows(IllegalArgumentException::class.java) { draft.applyReport(UUID.randomUUID(), proposal(), false, count) }
        val empty = EditorialDraft(photos = listOf(photo))
        assertEquals(proposal().text, empty.applyReport(photo.id, proposal(), false, count).text)
    }

    @Test fun preservesMetadataAcrossCloudStorageAndLegacyReads() = runBlocking {
        val json = requireNotNull(draft.libraryDocument())
        val saved = json.toEditorialDraft { hash -> draft.photos.first { it.jpeg.libraryHash() == hash }.jpeg }
        assertTrue(saved.libraryDocument().sameDraft(json))
        assertEquals(draft.editedAt, saved.editedAt)
        assertEquals(draft.dateline, saved.dateline)
        assertFalse(json.sameDraft(draft.copy(dateline = "Nara").libraryDocument()))
        assertFalse(json.sameDraft(draft.timestamped(1798341801555).libraryDocument()))
        val old = draft.copy(editedAt = null, dateline = "", photos = emptyList()).libraryDocument()!!
        assertFalse(old.has("editedAt"))
        assertFalse(old.has("dateline"))
        assertNull(old.toEditorialDraft { error("Unexpected attachment") }.editedAt)
        assertTrue(old.sameDraft(JSONObject(old.toString()).put("dateline", "").put("editedAt", JSONObject.NULL)))
    }

    @Test fun localEditAndPublishDoNotTrustAnAuthorFieldOrInventCoordinates() {
        assertTrue("🚉".repeat(80).validDateline(count))
        for (bad in listOf("A\nB", "A\tB", "A\u0000B", "A\u202EB", "Y".repeat(81))) assertFalse(bad.validDateline(count))
        val payload = draft.copy(photos = emptyList(), dateline = "  Osaka ").timestamped(1798341801666).payload()
        assertEquals(1798341801666L, payload.getLong("editedAt"))
        assertEquals("Osaka", payload.getString("dateline"))
        assertFalse(payload.has("author") || payload.has("location") || payload.has("coordinates"))
        assertNull(EditorialDraft().timestamped().editedAt)
        assertFalse(EditorialDraft(dateline = "Osaka").empty)
    }
}
