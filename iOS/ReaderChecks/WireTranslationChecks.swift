import Foundation

extension ReaderChecks {
    static func checkWireTranslation() {
        func row(_ title: String, _ summary: String) -> WireItem {
            WireItem(id: "unchanged-id", title: title, summary: summary, topic: "金融", region: "全球",
                     source: "BBC News", url: "https://www.bbc.com/news/item", publishedAt: "2026-12-26T01:00:00.000Z",
                     platform: nil, handle: nil, language: "en")
        }

        let first = row("Federal Reserve meeting minutes", "Bond yields rose 20 basis points.")
        let revised = row("New market data", first.summary)
        let words = [first.title, first.brief, first.title, ""]
        var buffer = WireTranslationBuffer()
        buffer.configure(preference: "en-US", automatic: true)
        buffer.start(words, installed: true)
        precondition(!buffer.available && !buffer.requested && buffer.active == nil)
        buffer.configure(preference: "zh-Hans-CN", automatic: false)
        precondition(buffer.available && !buffer.requested && buffer.pending(in: words).isEmpty)
        buffer.setTranslation(true)
        buffer.start(words, installed: true)
        let active = buffer.active!
        precondition(active.originals == [first.title, first.brief] && buffer.pending(in: words).isEmpty)
        buffer.start([revised.title], installed: true)
        precondition(buffer.active?.id == active.id)
        buffer.finish(active.id, results: [("1", "债券收益率上升20个基础点。"), (nil, "Unknown"),
                                           ("0", "美国联邦储备委员会会议记录"), ("2", "Unknown")])
        let shown = buffer.caption(first)
        precondition(shown.title.contains("美联储") && shown.title.contains("会议纪要") && shown.brief.contains("基点"))
        precondition(shown.translated && buffer.pending(in: words).isEmpty)
        let changed = buffer.caption(revised)
        precondition(changed.title == revised.title && changed.brief == shown.brief)
        precondition(buffer.pending(in: [revised.title, first.title, revised.brief]) == [revised.title])
        precondition(first.title == words[0] && first.byline == "BBC News" && first.source == "BBC News")
        buffer.setTranslation(false)
        let original = buffer.caption(first)
        precondition(!original.translated && original.title == first.title && original.brief == first.brief)
        buffer.setTranslation(true)
        precondition(buffer.caption(first).title == shown.title && buffer.pending(in: words).isEmpty)
        print("Passed Live automatic and manual settings, terminology, reversed response IDs, deduplication and same-ID edits.")

        buffer.start([revised.title], installed: true)
        let stale = buffer.active!
        buffer.configure(preference: "zh-Hant-TW", automatic: true)
        precondition(buffer.target.script?.identifier == "Hant" && !buffer.caption(first).translated)
        buffer.start(words, installed: false)
        let current = buffer.active!
        buffer.finish(stale.id, results: [("0", "stale")])
        precondition(buffer.active?.id == current.id && buffer.caption(first).title == first.title)
        buffer.finish(current.id, results: [("0", ""), ("1", "債券收益率上升20個基點。")])
        precondition(buffer.caption(first).title == first.title && buffer.caption(first).brief.contains("基點"))
        precondition(buffer.hasFailed(in: words) && buffer.pending(in: words).isEmpty)
        buffer.setTranslation(true)
        precondition(buffer.pending(in: words) == [first.title])
        buffer.start(words, installed: true)
        let old = buffer.active!
        buffer.configure(preference: "zh-Hant-TW", automatic: false)
        buffer.finish(old.id, results: [("0", "stale")])
        precondition(buffer.active == nil && !buffer.requested && buffer.caption(first).title == first.title)
        buffer.configure(preference: "es", automatic: true)
        let titleOnly = row(first.title, first.title)
        precondition(titleOnly.brief.isEmpty && !buffer.caption(titleOnly).translated)
        buffer.start([titleOnly.title, titleOnly.brief], installed: true)
        let one = buffer.active!
        precondition(one.originals.count == 1)
        buffer.finish(one.id, results: [])
        precondition(!buffer.caption(titleOnly).translated && buffer.caption(titleOnly).title == first.title)
        precondition(buffer.pending(in: [revised.title, first.title]) == [revised.title])
        precondition(buffer.pending(in: (1...20).map { "Update \($0)" }).count == 8)
        let long = String(repeating: "A", count: 2_799)
        precondition(buffer.pending(in: [long, "Next"]) == [long])
        print("Passed Live locale changes, stale result isolation, failure fallback, explicit retry and bounded batches.")
    }
}
