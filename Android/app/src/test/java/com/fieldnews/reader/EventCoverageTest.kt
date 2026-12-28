package com.fieldnews.reader

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.time.Instant

class EventCoverageTest {
    private val now = Instant.parse("2026-12-27T14:00:00Z")
    private val event = "feed-" + "c".repeat(24) // A representative outside this page
    private val followUp = "feed-" + "d".repeat(24)

    private fun story(n: Int, group: String? = event, age: Long = 0): JSONObject {
        val url = "https://newsroom.org/updates/$n"
        return JSONObject().put("url", url).put("id", "feed-" + url.keyDigest().take(24))
            .put("title", "BHV department store closes in Paris $n").put("source", "The Straits Times")
            .put("topic", "国际").put("kind", "media").put("eventID", group)
            .put("publishedAt", now.minusSeconds(age).toString())
            .put("review", JSONObject().put("safety", "passed").put("sourceStatus", "matched"))
    }

    private fun reference(s: JSONObject) = JSONObject(s, arrayOf("url", "source", "title", "publishedAt"))

    @Test fun preserveArticleIDsAndSearchAcrossLanguagesWithoutRepeatingTheStory() {
        val chinese = story(1).put("title", "巴黎百货商店 BHV 永久关门").put("source", "RFI")
        val english = story(2).put("topic", "财经")
        val other = story(3, followUp).put("title", "BHV employees file appeal")
        chinese.put("related", JSONArray().put(reference(english)))
        english.put("related", JSONArray().put(reference(chinese)))
        val source = listOf(chinese, english, other)
        val feed = JSONObject().put("stories", JSONArray(source)).put("updatedAt", now.toString())
            .put("editionOrigin", "live").put("editionStatus", JSONObject().put("lastSuccessAt", now.toString()))
        val rows = JSONObject(feed.toString()).readerStories()
        assertEquals(source.map { it.str("id") }, rows.map { it.str("id") })
        val all = setOf("国际", "财经")
        assertEquals(listOf(rows[0], rows[2]), rows.interestRows(all, "All", "All sources"))
        assertEquals(listOf(rows[1]), rows.interestRows(all, "财经", "Publishers"))
        assertEquals(english.str("url"), rows[0].visibleSources().single().str("url"))
        assertEquals(listOf(rows[0]), rows.discoveryRows(emptySet()) { matches(it, "straits times") && matches(it, "closes") })
        assertTrue(matches(rows[1], "RFI") && matches(rows[1], "百货商店"))
        val dismissed = setOf(chinese.str("id"))
        assertEquals(listOf(rows[2]), rows.interestRows(all, "All", "Publishers", dismissed))
        assertTrue(rows.interestRows(all, "财经", "Publishers", dismissed).isEmpty())
        assertTrue(rows.discoveryRows(dismissed) { it.str("topic") == "财经" }.isEmpty())
        assertTrue(rows.interestRows(all, "财经", "Publishers", setOf(event)).isEmpty())
        assertEquals(listOf(rows[1]), rows.interestRows(all, "财经", "Publishers", emptySet()))
        assertEquals(3, rows.size)
    }

    @Test fun englishAndGlobalRanksKeepTheirOwnLeadAndRefillOnlyFromRankedItems() {
        val rows = listOf(story(1), story(2), story(3, followUp)) + (4..12).map { story(it, null) }
        val global = rows.map { it.str("id") }
        rows[1].put("englishRank", 1).put("ranking", JSONObject().put("version", 3))
        rows[0].put("englishRank", 2)
        assertEquals(listOf(rows[0]) + rows.subList(2, 11), edition(rows, global, false))
        assertEquals(listOf(rows[1]) + rows.subList(2, 11), edition(rows, global, true))
        assertEquals(listOf(rows[1]), edition(rows, global.take(2), true))
    }

    @Test fun onlyVerifiedNewsroomPostsCanJoinPublisherEventsWithoutChangingAttribution() {
        val localized = story(1).put("title", "古共中央机关报确认哈瓦那港遭美军袭击")
        for ((source, actor) in mapOf("Reuters" to "reuters.com", "AP" to "apnews.com", "The Guardian" to "theguardian.com")) {
            val headline = "Cuban state media confirms US strikes on Havana port"
            val post = "https://bsky.app/profile/$actor/post/3n5pxa66j6q2o"
            val article = "https://www.$actor/world/news/havana-port"
            fun ref() = JSONObject().put("source", source).put("url", article).put("title", headline).put("original", true)
            fun newsroom(url: String = post) = story(2).put("url", url).put("id", "feed-" + url.keyDigest().take(24))
                .put("title", headline).put("source", source).put("platform", "Bluesky").put("handle", "@$actor")
                .put("related", JSONArray().put(ref()))
            val report = newsroom()
            val rows = listOf(report, localized)
            assertEquals(event, report.publisherEventID())
            assertEquals(listOf(report), rows.discoveryRows(emptySet()) { true })
            assertEquals(listOf(localized), rows.reversed().discoveryRows(emptySet()) { true })
            assertTrue(rows.discoveryRows(setOf(report.str("id"))) { true }.isEmpty())
            assertTrue(report.isSocial())
            assertEquals(post, report.str("url"))
            assertEquals(article, report.visibleSources().single().str("url"))
            for (rejected in listOf(
                newsroom().put("eventID", "invalid"), newsroom().put("related", JSONArray()),
                newsroom().put("related", JSONArray().put(ref()).put(ref())),
                newsroom().put("related", JSONArray().put(ref().put("original", false))),
                newsroom().put("related", JSONArray().put(ref().put("url", "https://$actor.invalid/world/news"))),
                newsroom().put("handle", "@other"), newsroom().put("platform", "X"),
                newsroom().put("source", "Other"), newsroom().put("title", "Unrelated story"),
                newsroom().put("linkShared", true), newsroom().put("author", JSONObject().put("id", "user")),
                newsroom().put("id", event), newsroom("$post/more"),
                newsroom().apply { getJSONObject("review").put("sourceStatus", "unknown") },
                newsroom().apply { getJSONObject("review").put("safety", "failed") },
                newsroom().apply { getJSONObject("review").put("status", "flagged") }
            )) {
                assertNull(rejected.publisherEventID())
                assertEquals(2, listOf(localized, rejected).discoveryRows(emptySet()) { true }.size)
            }
        }
    }

    @Test fun noFuzzyClientGuessAndNoMergingCreatorsRepostsOrSocialPosts() {
        val examples = listOf(story(3, "feed-123"), story(4, null), story(5, null),
            story(6).put("platform", "Bluesky"), story(7).put("forwardedBy", JSONObject().put("id", "reader")),
            story(8).put("kind", "original").put("id", "post-creator"), story(9).put("linkShared", true),
            story(10).put("review", JSONObject().put("safety", "passed").put("sourceStatus", "unknown")))
        for (item in examples) {
            item.put("title", "Identical headline")
            assertNull(item.publisherEventID())
        }
        assertEquals(examples, examples.discoveryRows(emptySet()) { true })
    }

    @Test fun wireGroupsAfterFilteringKeepsOriginalTargetsAndExpiresUrgency() {
        val latest = story(1, age = 8)
        val older = story(2, age = 5399).put("topic", "财经").put("priority", "breaking")
            .put("title", latest.str("title"))
        val follow = story(3, followUp, age = 3).put("title", latest.str("title"))
        val post = story(4, age = 2).put("platform", "Bluesky")
        val rows = listOf(latest, older, follow, post).map { requireNotNull(parseWireItem(it, false)) }
        val cached = requireNotNull(JSONObject().put("wire", rows.cacheWire()).wireItems())
        assertEquals(rows, cached)
        assertNull(cached.last().eventID)
        val timeline = wireEdition(cached, emptyList(), now)
        val grouped = timeline.matchingLiveTopics(emptySet())
        assertEquals(listOf(post,follow,latest).map { it.str("id") }, grouped.map { it.id })
        assertEquals(WirePriority.Breaking, grouped.last().priority)
        assertEquals(WirePriority.Normal, timeline.matchingLiveTopics(setOf("国际")).last().priority)
        assertEquals(older.str("id"), timeline.matchingLiveTopics(setOf("财经")).single().id)
        assertEquals(4, timeline.size)
        assertEquals(WirePriority.Important, wireEdition(cached, emptyList(), now.plusSeconds(1))
            .matchingLiveTopics(emptySet()).last().priority)
    }
}
