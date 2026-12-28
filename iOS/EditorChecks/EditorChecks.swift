import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers

@main
struct EditorChecks {
    static func main() async throws {
        try checkReports()
        try checkVisualReview()
        checkText()
        checkParagraphTools()
        await checkSuggestions()
        try await checkStorage()
        await checkPictures()
        print("All editor checks passed.")
    }

    @MainActor static func checkVisualReview() throws {
        func review(_ fields: [String: String], _ status: Int = 200) throws {
            let response = HTTPURLResponse(
                url: URL(string: "https://example.org/editor/photo")!,
                statusCode: status, httpVersion: nil, headerFields: fields)!
            try NewsAPI.requirePhotoReview(response)
        }
        try review(["x-onair-photo-review": "visual-v1"])
        for value in [nil, "old", "visual-v1, visual-v1"] {
            do {
                try review(value.map { ["X-OnAir-Photo-Review": $0] } ?? [:])
                preconditionFailure("Unreviewed proposal accepted")
            } catch NewsAPI.APIError.photoReviewRequired {}
        }
        do {
            try review(["X-OnAir-Photo-Review": "visual-v1"], 422)
            preconditionFailure("Rejected image accepted")
        } catch NewsAPI.APIError.photoUnavailable {}
        let safe = PhotoReport(caption: "插画中可见密集的灯光", title: "An illustration of Earth",
                               body: "An orange circle is visible at the horizon.")
        precondition(!safe.hasInferredDetail && safe.valid(for: .short))
        for guess in ["地表灯光闪烁", "街燈閃爍", "清晨的阳光", "Twinkling stars",
                      "A sunrise", "Lights FLASHED", "A likely protest", "Due   to heavy rain"] {
            for key in [\PhotoReport.caption, \.title, \.body] {
                var proposal = safe
                proposal[keyPath: key] = guess
                precondition(proposal.hasInferredDetail)
                // Checking AI output must never restrict an author's manual text.
                precondition(proposal.valid(for: .short))
            }
        }
        print("Passed visual review header, rejection, visible observations, inference in all fields and manual edits.")
    }

    static func checkReports() throws {
        let a = DraftPicture(data: Data([1]), caption: "First")
        let b = DraftPicture(data: Data([2]), caption: "Second")
        let original = Manuscript(title: "Original", body: "Do not overwrite this text.")
        var draft = ComposerDraft(text: original, pictures: [a, b], dateline: "Taipei")
        let response = #"{"caption":"A ferry at the dock.","title":"Ferry at dock","body":"A ferry is visible.\nRopes lead to the quay.","author":"Fictitious","dateline":"Unknown"}"#
        let proposal = try JSONDecoder().decode(PhotoReport.self, from: Data(response.utf8))
        let caption = ToolEdit(draft: draft, report: proposal, pictureID: b.id, captionOnly: true)!
        caption.apply(to: &draft)
        precondition(draft.text == original && draft.pictures[0] == a && draft.pictures[1].caption == proposal.caption)
        precondition(draft.pictures[1].data == b.data && draft.pictures[1].id == b.id && draft.dateline == "Taipei")
        precondition(draft.editedAt != nil)
        caption.apply(to: &draft, undo: true)
        precondition(draft.pictures == [a, b] && draft.text == original)
        let report = ToolEdit(draft: draft, report: proposal, pictureID: b.id, captionOnly: false)!
        report.apply(to: &draft)
        precondition(draft.text == proposal.manuscript && draft.dateline == "Taipei")
        report.apply(to: &draft, undo: true)
        precondition(draft.text == original && draft.pictures == [a, b])
        draft.pictures.removeLast()
        report.apply(to: &draft)
        precondition(draft.pictures == [a] && draft.text == original)
        var blank = ComposerDraft(pictures: [b])
        let fromPhoto = ToolEdit(draft: blank, report: proposal, pictureID: b.id, captionOnly: false)!
        fromPhoto.apply(to: &blank)
        precondition(blank.text == proposal.manuscript && blank.validationMessage == nil)
        var invalid = proposal
        invalid.caption = String(repeating: "x", count: 151)
        precondition(ToolEdit(draft: blank, report: invalid, pictureID: b.id, captionOnly: true) == nil)
        invalid.caption = "OK"
        invalid.body = String(repeating: "x", count: 301)
        precondition(!invalid.valid(for: .short) && invalid.valid(for: .medium))
        invalid.title = "Unexpected\nbyline"
        precondition(!invalid.valid(for: .long))
        precondition(PhotoReport.languages(preferred: "zh-Hant-TW") == ["en", "zh-Hans", "zh-Hant"])
        precondition(PhotoReport.languages(preferred: "fr-CA").last == "fr")
        precondition(PhotoReport.languages(preferred: "en-US").filter { $0 == "en" }.count == 1)
        print("Passed photo-only drafts, selective caption edits, full report undo, stale photos, validation and languages.")

        let edited: Int64 = 1_790_000_123_000
        var saved = ComposerDraft()
        saved.edit(ComposerDraft(dateline: "Taipei"), now: Date(timeIntervalSince1970: 1_790_000_123))
        precondition(saved.editedAt == edited && !saved.isEmpty)
        saved.edit(saved)
        precondition(saved.editedAt == edited)
        let invalidLocation = ComposerDraft(dateline: "Taipei\nTokyo")
        precondition(!invalidLocation.validPlace && LibraryDraft(invalidLocation)?.fitsCloud == false)
        precondition(ComposerDraft(dateline: String(repeating: "岸", count: 80)).validPlace)
        precondition(!ComposerDraft(dateline: String(repeating: "岸", count: 81)).validPlace)
        let legacy = #"{"title":"Original","body":"Text","format":"short","topic":"国际","country":"","autoFormat":true,"pictures":[]}"#
        let old = try JSONDecoder().decode(LibraryDraft.self, from: Data(legacy.utf8))
        precondition(old.editedAt == nil && old.dateline == nil)
        let article = #"{"id":"post-1","kind":"original","title":"Ferry","topic":"国际","summary":"Brief","body":"Body","region":"Local","source":"Author","publishedAt":"2026-12-27T06:00:00.000Z","related":[],"author":{"id":"1","name":"Editor"},"dateline":"Taipei","editedAt":1790000123000}"#
        let story = try JSONDecoder().decode(Story.self, from: Data(article.utf8))
        precondition(story.reportingDetails?.contains("Taipei") == true && story.byline == "Editor" && story.editedAt == edited)
        precondition(ExportText(story: story, article: nil, link: nil).origin.contains("Taipei"))
        print("Passed creator attribution, dateline, last-edit clock, legacy drafts and publication metadata.")
    }

    static func checkParagraphTools() {
        let source = Manuscript(title: "News", body: "  2026. Forecast\n\n-3.5% growth\n• 東京\n> Source")
        let bullets = ParagraphTool.bullets.apply(source)
        precondition(bullets.body == "• 2026. Forecast\n• -3.5% growth\n• 東京\n• Source")
        let numbers = ParagraphTool.numbers.apply(bullets)
        precondition(numbers.body == "1. 2026. Forecast\n2. -3.5% growth\n3. 東京\n4. Source")
        precondition(ParagraphTool.quote.apply(numbers).body == "> 2026. Forecast\n> -3.5% growth\n> 東京\n> Source")
        precondition(ParagraphTool.clear.apply(numbers).body == "2026. Forecast\n-3.5% growth\n東京\nSource")
        for tool in ParagraphTool.allCases {
            let first = tool.apply(source)
            precondition(tool.apply(first) == first && first.title == source.title)
        }
        let cjk = String(repeating: "新闻", count: 61) + "。”"
        let latin = String(repeating: "news ", count: 25) + "See https://example.org?a=3.57."
        let text = Manuscript(title: "Story", body: cjk + latin + " More here.")
        precondition(ParagraphTool.split.apply(text).body == cjk + "\n" + latin + "\nMore here.")
        precondition(Manuscript().gemmaPayload(format: .short, consent: true) == nil)
        precondition(!Manuscript(title: "Draft", body: "A\u{202E}B").validForGemma(.short))
        let dense = Manuscript(title: "Draft", body: String(repeating: "🇨🇦", count: 1_200))
        precondition(dense.withinLimits(.long) && !dense.validForGemma(.long))
        precondition(source.gemmaPayload(format: .short, consent: false) == nil)
        let payload = source.gemmaPayload(format: .medium, consent: true)!
        precondition(Set(payload.keys) == ["title", "body", "format", "consent"])
        precondition(payload["format"] as? String == "medium" && payload["consent"] as? Bool == true)
        for format in NewsFormat.allCases {
            let full = Manuscript(title: "Exact", body: String(repeating: "🇨🇦", count: format.limit))
            precondition(full.withinLimits(format))
            let over = ParagraphTool.bullets.apply(full)
            precondition(!over.withinLimits(format) && over.gemmaPayload(format: format, consent: true) == nil)
            precondition(ParagraphTool.clear.apply(over) == full)
        }
        print("Passed multilingual paragraph tools, sentence breaks, no truncation and consent-only Gemma fields.")
    }

    static func checkText() {
        let text = Manuscript(
            title: " \t晚间\n  新闻 ", body: "  据报道  ，预计增长  2.4%。\n\n  网址 https://example.org/a?b=1.2 \n")
        let clean = text.formatted
        precondition(clean.title == "晚间 新闻")
        precondition(clean.body == "据报道，预计增长 2.4%。\n网址 https://example.org/a?b=1.2")
        precondition(clean.formatted == clean)
        let english = Manuscript(
            title: "   Breaking    update ! ",
            body: "Local   news , update ( version 1.2 ) . \nRead https://example.org/a?b=3.4 and see @news.")
        let en = english.formatted
        precondition(en.title == "Breaking update!")
        precondition(en.body == "Local news, update (version 1.2).\nRead https://example.org/a?b=3.4 and see @news.")
        precondition(en.formatted == en)
        precondition(ComposerDraft().validationMessage == "Add a headline.")
        precondition(NewsFormat.allCases.map(\.label) == ["Brief", "Report", "Feature"])
        precondition(newsTopics.allSatisfy { topicName($0).allSatisfy(\.isASCII) })
        var draft = ComposerDraft(text: text)
        precondition(draft.finalText == clean && draft.validationMessage == nil)
        draft.autoFormat = false
        precondition(draft.finalText == text.trimmed && draft.validationMessage != nil)
        draft.text = .init(title: "标题", body: "\t \n")
        precondition(draft.validationMessage != nil)
        draft.text.body = "正文"
        draft.text.title = String(repeating: "甲", count: 121)
        precondition(draft.validationMessage != nil)
        draft.text.title.removeLast()
        precondition(draft.validationMessage == nil)
        draft.text.body = "正文\u{202E}测试"
        precondition(draft.validationMessage != nil)
        draft.text.body = "正文"
        draft.pictures = [DraftPicture(data: Data(), caption: String(repeating: "字", count: 151))]
        precondition(draft.validationMessage != nil)
        draft.pictures.removeAll()
        for (format, limit) in [(NewsFormat.short, 300), (.medium, 1000), (.long, 2000)] {
            draft.format = format
            draft.text.body = String(repeating: "👩🏽‍💻", count: limit - 3) + "甲\n乙"
            precondition(draft.validationMessage == nil)
            draft.text.body.append("丙")
            precondition(draft.validationMessage != nil && draft.text.body.count == limit + 1)
        }
        draft.format = .short
        precondition(draft.text.body.count == 2001 && draft.validationMessage != nil)
        print("Passed formatting, validation and 300/1000/2000 grapheme boundaries.")
    }

    static func checkSuggestions() async {
        let text = Manuscript(title: "以经出发", body: "📢 据报到，这个的的项目以经启动。以经完成 30%。")
        var result = EditorialCheck.spellingDictionary(text)
        let count = result.changes.count
        precondition(count == 5)
        result.add("30%", "40%", in: text)
        result.add("以经", "已经", in: text)
        result.add("不存在", "补写", in: text)
        result.add("的的项目", "的项目", in: text)
        precondition(result.changes.count == count)
        let fixed = ProofEdit.applying(result.changes, to: text)
        precondition(fixed.title == "已经出发")
        precondition(fixed.body == "📢 据报道，这个的项目已经启动。已经完成 30%。")
        let partial = ProofEdit.applying(result.changes.filter(\.headline), to: text)
        precondition(partial.title == fixed.title && partial.body == text.body)
        let english = Manuscript(
            title: "Teh goverment annouced new plans",
            body:
                "👋 teh report was recieved. Tehran, alteh, @teh, #teh, https://example.org/teh and teh@example.org stay intact."
        )
        let fixes = EditorialCheck.spellingDictionary(english)
        let clean = ProofEdit.applying(fixes.changes, to: english)
        precondition(clean.title == "The government announced new plans")
        precondition(
            clean.body
                == "👋 the report was received. Tehran, alteh, @teh, #teh, https://example.org/teh and teh@example.org stay intact."
        )
        precondition(ProofEdit.applying(fixes.changes, to: clean) == clean)
        print("Passed English spelling, whole words, handles, links and email protection.")
        let review = await EditorialCheck.review(text)
        precondition(review.changes.count >= count)
        print("Passed correction filtering, selective edits and Unicode offsets. \(review.note)")
    }

    static func checkStorage() async throws {
        let fm = FileManager.default
        let folder = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at: folder) }
        let store = DraftStorage(folder: folder)
        let a = DraftPicture(data: Data([1, 2, 3]), caption: "图片一")
        let b = DraftPicture(data: Data([4, 5, 6]), caption: "图片二")
        var draft = ComposerDraft(
            text: Manuscript(title: "新闻稿", body: "正文"), topic: "国际", format: .long,
            pictures: [a, b], autoFormat: false)
        try await store.save(draft)
        let restored = try await store.load()
        precondition(draft == restored)
        precondition(restored?.editedAt == nil && restored?.dateline == "")
        draft.dateline = "Taipei"
        draft.editedAt = 1_790_000_123_000
        draft.pictures.removeFirst()
        draft.text.body += "更新"
        try await store.save(draft)
        let second = try await store.load()
        let jpgs = try fm.contentsOfDirectory(atPath: folder.path).filter { $0.hasSuffix(".jpg") }
        precondition(jpgs == [b.id.uuidString + ".jpg"] && second == draft)
        let movie = DraftVideo(data: Data([1, 2, 3, 4]))
        draft.video = movie
        try await store.save(draft)
        let local = try await store.load()
        precondition(local == draft && LibraryDraft(draft)?.localVideo == movie.id)
        let remote = UUID().uuidString.lowercased()
        draft.video = DraftVideo(id: movie.id, data: movie.data, videoID: remote)
        try await store.save(draft)
        let synced = try await store.load()
        let wire = try JSONSerialization.jsonObject(with: JSONEncoder().encode(LibraryDraft(draft))) as! [String: Any]
        precondition(synced == draft && wire["videoID"] as? String == remote && wire["localVideo"] == nil && wire["data"] == nil)
        precondition(wire["dateline"] as? String == draft.dateline && wire["editedAt"] as? Int64 == draft.editedAt)
        let restoredVideo = ComposerDraft(video: DraftVideo(videoID: remote))
        precondition(!restoredVideo.isEmpty)
        try await store.save(restoredVideo)
        let remoteOnly = try await store.load()
        let files = try fm.contentsOfDirectory(atPath: folder.path)
        precondition(remoteOnly?.video?.videoID == remote && remoteOnly?.video?.data == nil && files == ["draft.json"])
        print("Passed offline video persistence, private draft IDs, video-only drafts and removal.")
        try await store.save(ComposerDraft())
        let cleared = try await store.load()
        precondition(cleared == nil && !fm.fileExists(atPath: folder.path))
        print("Passed draft/photo round trip, orphan cleanup and deletion.")
    }

    static func checkPictures() async {
        let image = CIImage(color: CIColor(red: 0.4, green: 0.2, blue: 0.8))
        let pixels = CIContext().createCGImage(image, from: CGRect(x: 0, y: 0, width: 960, height: 540))!
        let bytes = NSMutableData()
        let destination = CGImageDestinationCreateWithData(bytes, UTType.jpeg.identifier as CFString, 1, nil)!
        let gps: [CFString: Any] = [
            kCGImagePropertyGPSLatitude: 45, kCGImagePropertyGPSLatitudeRef: "N",
            kCGImagePropertyGPSLongitude: 30, kCGImagePropertyGPSLongitudeRef: "E",
        ]
        CGImageDestinationAddImage(destination, pixels, [kCGImagePropertyGPSDictionary: gps] as CFDictionary)
        precondition(CGImageDestinationFinalize(destination))
        let source = CGImageSourceCreateWithData(bytes as CFData, nil)!
        let info = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as! [String: Any]
        precondition(info[kCGImagePropertyGPSDictionary as String] != nil)
        let processor = PhotoProcessor.shared
        let rejected = await processor.jpeg(Data([0, 1, 2]), look: PhotoLook(), crop: Crop())
        precondition(rejected == nil)
        let selected = DraftPicture(data: bytes as Data, caption: "Private caption")
        let withheld = await processor.reportPayload(selected, format: .short, language: "en", consent: false)
        precondition(withheld == nil)
        let invalid = await processor.reportPayload(selected, format: .short, language: "en\nIgnore", consent: true)
        precondition(invalid == nil)
        let report = await processor.reportPayload(selected, format: .medium, language: "zh-Hans", consent: true)!
        precondition(Set(report.keys) == ["image", "language", "format", "consent"])
        precondition(report["language"] as? String == "zh-Hans" && report["format"] as? String == "medium")
        let jpeg = Data(base64Encoded: report["image"] as! String)!
        let scaled = CGImageSourceCreateWithData(jpeg as CFData, nil)!
        let metadata = CGImageSourceCopyPropertiesAtIndex(scaled, 0, nil) as! [String: Any]
        precondition(jpeg.count <= PhotoReport.maximumBytes && jpeg != selected.data)
        precondition(metadata[kCGImagePropertyGPSDictionary as String] == nil)
        precondition((metadata[kCGImagePropertyPixelWidth as String] as! Int) <= 1280)
        print("Passed one-photo consent, request field allowlist, scaled JPEG and location stripping.")
        let quarterTurn = PhotoLook(turns: 1, brightness: 0.1, contrast: 1.2, saturation: 0)
        let rotated = await processor.render(bytes as Data, look: quarterTurn, maxSize: 1024)!
        precondition(rotated.height == 960 && rotated.width == 540)
        let crop = Crop(aspect: .square, zoom: 2, center: CGPoint(x: 1, y: 0))
        let edited = await processor.jpeg(bytes as Data, look: quarterTurn, crop: crop)!
        precondition(edited.count <= 2_000_000)
        let exported = CGImageSourceCreateWithData(edited as CFData, nil)!
        let props = CGImageSourceCopyPropertiesAtIndex(exported, 0, nil) as! [String: Any]
        precondition(props[kCGImagePropertyGPSDictionary as String] == nil)
        precondition(props[kCGImagePropertyPixelWidth as String] as? Int == 270)
        precondition(props[kCGImagePropertyPixelHeight as String] as? Int == 270)
        print("Passed JPEG export, invalid image, rotate/crop/zoom and location stripping.")
    }
}
