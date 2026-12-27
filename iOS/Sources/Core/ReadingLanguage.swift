import Foundation
import NaturalLanguage

/// The publisher language applies to the story, never to separately credited
/// excerpts or to a reader's own text. Detection can misidentify proper names.
enum ReadingLanguage {
    static func target(_ preference: String) -> Locale.Language {
        let language = Locale.Language(identifier: preference)
        // Chinese packs are script-specific. A regional subtag (e.g.
        // zh-Hans-CN) is not an additional translation resource.
        if language.languageCode?.identifier == "zh" {
            return Locale.Language(identifier: language.script?.identifier == "Hant" ? "zh-Hant" : "zh-Hans")
        }
        return language
    }

    static func publisherHint(_ story: Story) -> String? {
        guard story.format == nil, story.author == nil, story.submittedBy == nil,
              story.linkShared != true, story.review?.sourceStatus == "matched",
              story.review?.safety == "passed", story.canonical.hasPrefix("feed-") else { return nil }
        return story.language ?? story.ranking?.language
    }

    static func source(for text: String, hint: String?, detected: NLLanguage?) -> Locale.Language? {
        if let hint, Locale.Language(identifier: hint).languageCode == .english {
            // Only trust the feed hint for a predominantly Latin-script text.
            // A publisher can also publish in a different language or script.
            let letters = text.unicodeScalars.filter { CharacterSet.letters.contains($0) }
            let ascii = letters.lazy.filter(\.isASCII).count
            if ascii >= 3, ascii * 5 >= letters.count * 4 {
                return Locale.Language(identifier: "en")
            }
        }
        return detected.map { target($0.rawValue) }
    }
}

/// The wire is screened for English at ingestion. Cache only rendered words
/// for this view and target, never a row index, mutable feed ID or source URL.
struct WireTranslationBuffer {
    static let source = Locale.Language(identifier: "en")
    private static let capacity = 512

    struct Caption {
        let title, brief: String
        let translated: Bool
    }

    struct Batch: Identifiable {
        let id = UUID()
        let target: Locale.Language
        let installed: Bool
        let originals, inputs: [String]
    }

    private(set) var target = source
    private(set) var requested = false
    private(set) var active: Batch?
    private var automatic = false
    private var rendered: [String: String] = [:]
    private var failed: Set<String> = []
    private var recent: [String] = []
    var available: Bool { target.languageCode != .english && target.languageCode != nil }

    mutating func configure(preference: String, automatic: Bool) {
        let language = ReadingLanguage.target(preference)
        let changed = target != language
        guard changed || self.automatic != automatic else { return }
        if changed {
            target = language
            rendered.removeAll()
            recent.removeAll()
        }
        self.automatic = automatic
        setTranslation(automatic)
    }

    mutating func setTranslation(_ enabled: Bool) {
        requested = available && enabled
        active = nil
        failed.removeAll()
    }

    func caption(_ item: WireItem) -> Caption {
        let title = requested ? rendered[item.title] : nil
        let brief = requested ? rendered[item.brief] : nil
        return Caption(title: title ?? item.title, brief: brief ?? item.brief, translated: title != nil || brief != nil)
    }

    func hasFailed(in words: [String]) -> Bool { words.contains(where: failed.contains) }

    func pending(in words: [String]) -> [String] {
        guard requested, active == nil else { return [] }
        var seen = Set<String>(), result = [String](), count = 0
        for word in words where !word.isEmpty && rendered[word] == nil && !failed.contains(word) {
            guard seen.insert(word).inserted else { continue }
            if result.count == 8 || (!result.isEmpty && count + word.utf16.count > 2800) { break }
            count += word.utf16.count
            result.append(word)
        }
        return result
    }

    mutating func start(_ words: [String], installed: Bool) {
        let originals = pending(in: words)
        guard !originals.isEmpty else { return }
        let terms = NewsTerminology(from: Self.source, to: target)
        active = Batch(target: target, installed: installed, originals: originals, inputs: originals.map(terms.input))
    }

    /// Apple may return responses out of order. Ignore missing or unexpected
    /// identifiers and show the exact original for each failed phrase.
    mutating func finish(_ id: UUID, results: [(String?, String)]) {
        guard let batch = active, batch.id == id else { return }
        active = nil
        let terms = NewsTerminology(from: Self.source, to: batch.target)
        for (label, translated) in results {
            guard let label, let index = Int(label), batch.originals.indices.contains(index),
                  String(index) == label, !translated.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  !translated.contains("\u{fffd}") else { continue }
            let original = batch.originals[index]
            rendered[original] = terms.output(translated, for: batch.inputs[index])
        }
        for original in batch.originals {
            if rendered[original] == nil { failed.insert(original) }
            recent.removeAll { $0 == original }
            recent.append(original)
        }
        while recent.count > Self.capacity {
            let old = recent.removeFirst()
            rendered[old] = nil
            failed.remove(old)
        }
    }
}
