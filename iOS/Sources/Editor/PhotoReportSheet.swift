import SwiftUI

/// One photo, one explicit request. Consent and the proposal live only in
/// this sheet. Applying an edit goes through the composer's undo history.
struct PhotoReportSheet: View {
    @Environment(NewsStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @Binding private var draft: ComposerDraft
    @State private var original: ComposerDraft
    @State private var remoteChange: Int
    @State private var selected = 0
    @State private var language = "en"
    @State private var request: Task<Void, Never>?
    @State private var suggestion: PhotoReport?
    @State private var failure: String?
    @State private var confirm: Choice?
    private let apply: (ToolEdit) -> Void

    private enum Choice: String, Identifiable {
        case caption = "Use caption"
        case report = "Use report"
        var id: String { rawValue }
    }

    init(draft: Binding<ComposerDraft>, remoteChange: Int, apply: @escaping (ToolEdit) -> Void) {
        _draft = draft
        _original = State(initialValue: draft.wrappedValue)
        _remoteChange = State(initialValue: remoteChange)
        self.apply = apply
    }

    private var current: Bool {
        draft == original && remoteChange == store.library?.remoteChange
    }

    private var available: Bool {
        store.syncKey != nil && store.online == true && store.library?.photoEditorEnabled == true
    }

    private var photo: DraftPicture? {
        original.pictures.indices.contains(selected) ? original.pictures[selected] : nil
    }

    var body: some View {
        NavigationStack {
            Form {
                if !current {
                    Text("This draft changed. Close the sheet and review the latest version.")
                } else if let photo {
                    Section {
                        image(photo)
                        if let report = Binding($suggestion) {
                            Text("Check each detail against the image. Add verified context yourself.")
                                .font(.footnote).foregroundStyle(.secondary)
                            TextField("Photo caption", text: report.caption, axis: .vertical)
                                .accessibilityIdentifier("report.caption")
                            counter(report.wrappedValue.cleanCaption.count, ComposerDraft.maximumCaption)
                        } else if original.pictures.count > 1 {
                            thumbnails
                        }
                    } header: {
                        Text(suggestion == nil ? "Selected photo" : "Photo caption")
                    }
                    if let report = Binding($suggestion) {
                        review(report)
                    } else {
                        consent
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(suggestion == nil ? "AI report" : "Review AI report")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(suggestion == nil ? "Cancel" : "Discard") { request?.cancel(); dismiss() }
                }
            }
            .confirmationDialog(
                confirm == .report ? "Replace the headline, story and selected photo caption?"
                    : "Replace the selected photo caption?",
                isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } }),
                titleVisibility: .visible, presenting: confirm
            ) { choice in
                Button(choice == .caption ? "Replace caption" : "Replace and use report") { accept(choice) }
                Button("Cancel", role: .cancel) {}
            }
        }
        .onDisappear { request?.cancel() }
        .onChange(of: current) { if !current { request?.cancel() } }
        .onChange(of: store.syncKey) { request?.cancel(); dismiss() }
        .onChange(of: ObjectIdentifier(store.api)) { request?.cancel(); dismiss() }
    }

    @ViewBuilder private func image(_ photo: DraftPicture) -> some View {
        if let preview = UIImage(data: photo.data) {
            Image(uiImage: preview).resizable().scaledToFit()
                .frame(maxWidth: .infinity, maxHeight: 230)
                .accessibilityLabel("Selected photo \(selected + 1) of \(original.pictures.count)")
        }
    }

    private var thumbnails: some View {
        HStack(spacing: 10) {
            ForEach(Array(original.pictures.enumerated()), id: \.element.id) { index, picture in
                Button {
                    selected = index
                    failure = nil
                } label: {
                    DraftThumbnail(picture: picture)
                        .frame(maxWidth: 65)
                        .overlay(RoundedRectangle(cornerRadius: 6).stroke(index == selected ? Color.accentColor : .clear, lineWidth: 2))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Choose photo \(index + 1)")
                .accessibilityAddTraits(index == selected ? .isSelected : [])
            }
        }.disabled(request != nil)
    }

    private var consent: some View {
        Section {
            Picker("Write in", selection: $language) {
                ForEach(PhotoReport.languages(preferred: Locale.preferredLanguages.first), id: \.self) { code in
                    Text(Locale(identifier: "en").localizedString(forIdentifier: code) ?? code).tag(code)
                }
            }.disabled(request != nil)
            Text("Draft a caption, headline and \(original.format.label.lowercased()) of up to \(original.format.limit) characters from what’s visible.")
            Text("Describe visible details only. Do not infer who, where, when, why or what happened.")
                .font(.footnote).foregroundStyle(.secondary)
            Text("Send a compressed copy of this photo to Google Gemma on Cloudflare with the language and format? The AI request excludes location metadata, your other photos, draft text and account details.")
            Text("Avoid private images. You can review and edit everything before use.")
                .font(.footnote).foregroundStyle(.secondary)
            if let failure { Text(failure).foregroundStyle(.red) }
            if request != nil {
                ProgressView("Reading photo…")
            } else if available {
                Button("Send photo to Gemma", action: send)
                    .accessibilityIdentifier("report.send")
            } else {
                Text("Reconnect to use AI report. Your draft is unchanged.").foregroundStyle(.secondary)
            }
        }
    }

    @ViewBuilder private func review(_ report: Binding<PhotoReport>) -> some View {
        let proposal = report.wrappedValue
        Section("Headline") {
            TextField("Headline", text: report.title, axis: .vertical)
                .font(.headline).accessibilityIdentifier("report.title")
            counter(proposal.manuscript.title.count, ComposerDraft.maximumTitle)
        }
        Section("Lead and details") {
            TextField("Story", text: report.body, axis: .vertical).lineSpacing(5)
                .accessibilityIdentifier("report.body")
            counter(proposal.manuscript.body.count, original.format.limit)
        }
        Section {
            if !proposal.valid(for: original.format) {
                Text("Check the caption, headline and story limits. Use one line for the headline.")
                    .font(.footnote).foregroundStyle(.red)
            }
            Button("Use report") { choose(.report) }
                .disabled(change(.report) == nil)
                .accessibilityIdentifier("report.apply")
            Button("Use caption") { choose(.caption) }
                .disabled(change(.caption) == nil)
                .accessibilityIdentifier("report.captionOnly")
        } footer: {
            Text("Use report applies all three fields. Use caption keeps your headline and story. Nothing is published here.")
        }
    }

    private func counter(_ count: Int, _ limit: Int) -> some View {
        Text("\(count) / \(limit)").font(.caption.monospacedDigit())
            .foregroundStyle((1...limit).contains(count) ? Color.secondary : Color.red)
    }

    private func change(_ choice: Choice) -> ToolEdit? {
        guard current, let photo, let suggestion else { return nil }
        return ToolEdit(draft: original, report: suggestion, pictureID: photo.id, captionOnly: choice == .caption)
    }

    private func choose(_ choice: Choice) {
        guard let photo, let suggestion else { return }
        let overwritesCaption = !photo.caption.isEmpty && photo.caption != suggestion.cleanCaption
        let overwritesText = choice == .report && !original.text.isEmpty && original.text != suggestion.manuscript
        if overwritesCaption || overwritesText { confirm = choice }
        else { accept(choice) }
    }

    private func accept(_ choice: Choice) {
        guard let change = change(choice) else { return }
        apply(change)
        dismiss()
    }

    private func send() {
        guard available, current, let photo, request == nil, let account = store.syncKey else { return }
        let client = store.api
        failure = nil
        request = Task { @MainActor in
            defer { request = nil }
            do {
                guard let input = await PhotoProcessor.shared.reportPayload(
                    photo, format: original.format, language: language, consent: true
                ) else {
                    if !Task.isCancelled { failure = "Unable to prepare this photo. Try another image." }
                    return
                }
                try Task.checkCancellation()
                guard available, current, client === store.api, store.syncKey == account else { return }
                let output: PhotoReport = try await client.call("editor/photo", "POST", input)
                try Task.checkCancellation()
                guard current, client === store.api, store.syncKey == account else { return }
                guard output.valid(for: original.format) else { throw URLError(.cannotParseResponse) }
                guard !output.hasInferredDetail else { throw NewsAPI.APIError.photoUnavailable }
                suggestion = output
            } catch NewsAPI.APIError.photoReviewRequired {
                failure = NewsAPI.APIError.photoReviewRequired.localizedDescription
            } catch NewsAPI.APIError.photoUnavailable {
                failure = NewsAPI.APIError.photoUnavailable.localizedDescription
            } catch NewsAPI.APIError.editorLimit {
                failure = NewsAPI.APIError.editorLimit.localizedDescription
            } catch {
                if !Task.isCancelled { failure = "Gemma couldn’t prepare a report. Your draft is unchanged." }
            }
        }
    }
}
