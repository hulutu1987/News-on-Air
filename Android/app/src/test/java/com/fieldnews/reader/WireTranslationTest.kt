package com.fieldnews.reader

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class WireTranslationTest {
    private val item = WireItem("feed-x", "Metro opens", "The line is now open.", "社会", "亚洲",
        "City Desk", "https://news.example.com/city", Instant.parse("2026-12-26T15:30:00Z"))
    private val original = item.originalLines()

    @Test fun deviceLanguageAndReaderSwitchOnlyAffectTheDisplayedText() {
        assertEquals("zh", wireLanguageCode("zh-Hans-CN"))
        assertNull(wireLanguageCode("en-US"))
        assertNull(wireLanguageCode(""))
        val language = WireLanguage("zh", false, WireTextCache("zh"))
        assertFalse(language.enabled)
        language.toggle()
        assertTrue(language.enabled)
        assertTrue(language.attribution(item, WireLines("地铁开通", "线路已开放")).contains("Chinese"))
        assertTrue(language.attribution(item, original).contains("Original"))
        language.toggle()
        assertEquals("", language.attribution(item, original))
        val english = WireLanguage(null, true, WireTextCache(""))
        english.toggle()
        assertFalse(english.enabled)
    }

    @Test fun visibleRowsSharePendingWorkAndUseOnlyHeadlineAndSummary() = runBlocking {
        val originalJSON = item.json().toString()
        val cache = WireTextCache("fr")
        val calls = mutableListOf<String>()
        val tasks = List(6) { async {
            cache.resolve(original) { input -> calls += input; delay(5); "fr-$input" }
        } }
        for (task in tasks) {
            assertEquals(WireLines("fr-Metro opens", "fr-The line is now open."), task.await())
        }
        assertEquals(listOf(item.title, item.summary), calls)
        assertEquals(originalJSON, item.json().toString())
        assertEquals("", item.copy(summary = item.title).originalLines().brief)
        assertEquals("", item.copy(summary = "").originalLines().brief)
    }

    @Test fun categoryChangesAndCorrectionsNeverReuseTheWrongTranslation() = runBlocking {
        val cache = WireTextCache("de")
        val corrected = item.copy(summary = "The line opens tomorrow.")
        val other = item.copy(id = "other", title = "Rates rise", topic = "金融")
        val rows = listOf(item, other)
        cache.resolve(original) { "DE $it" }
        val filtered = rows.matchingLiveTopics(setOf("金融")).single().originalLines()
        assertNull(cache.cached(filtered))
        assertEquals("DE Rates rise", cache.resolve(filtered) { "DE $it" }.title)
        val restored = rows.matchingLiveTopics(emptySet()).first().originalLines()
        assertEquals("DE Metro opens", cache.resolve(restored) { error("already translated") }.title)
        assertNull(cache.cached(corrected.originalLines()))
        assertNull(WireTextCache("fr").cached(original))
        assertEquals("DE The line opens tomorrow.", cache.resolve(corrected.originalLines()) { "DE $it" }.brief)
    }

    @Test fun unavailabilityAndCancellationNeverReplaceEnglishOrPoisonRetries() = runBlocking {
        val cache = WireTextCache("fr")
        assertEquals(original, cache.resolve(original) { if (it == original.brief) error("unavailable") else "ok" })
        assertNull(cache.cached(original))
        assertEquals(original, cache.resolve(original) { " " })
        try {
            cache.resolve(original) { throw CancellationException() }
            fail("Cancelled translation must be cancelled")
        } catch (_: CancellationException) {}
        assertNull(cache.cached(original))
        assertEquals("FR Metro opens", cache.resolve(original) { "FR $it" }.title)
    }

    @Test fun boundedCacheReleasesOldRows() = runBlocking {
        val cache = WireTextCache("es", 1)
        cache.resolve(original) { "ES $it" }
        cache.resolve(WireLines("A different item", "")) { "ES $it" }
        assertNull(cache.cached(original))
    }

    @Test fun onlyAReadyAlternateContributesAPublisherOverride() {
        val source = "The Guardian"
        val story = JSONObject().put("id", "feed-a").put("source", "BBC Sport")
            .put("imagePublisher", "Photo Desk").put("readingSource", "Untrusted")
        val report = PublisherArticle("https://www.theguardian.com/sport/2026/dec/26/abc".toHttpUrl(),
            source, setOf("theguardian.com"), "Story", "")
        val body = ArticleText(listOf("Report text"), "Writer")
        for (page in listOf(null, ArticleRead.Unavailable, ArticleRead.Restricted,
            ArticleRead.Loading, ArticleRead.Ready(body))) {
            val target = story.ratingTarget(page)
            assertEquals("BBC Sport", target.publisher)
            assertEquals(page == ArticleRead.Loading, target.loading)
            assertNull(target.readingSource)
            assertEquals(1, ratingBody(8, target.readingSource).length())
        }
        val ready = ArticleRead.Ready(body, report)
        val result = story.ratingTarget(ready)
        assertEquals(source, result.publisher)
        val payload = ratingBody(8, result.readingSource)
        assertEquals(2, payload.length())
        assertEquals(8, payload.getInt("score"))
        assertEquals(source, payload.getString("readingSource"))
        assertEquals(1, ratingBody(8, " ").length())
        assertEquals(RatingTarget(null, null, false), story.put("author", JSONObject()).ratingTarget(ready))
    }
}
