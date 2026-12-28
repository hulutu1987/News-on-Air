package com.fieldnews.reader

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Place
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.time.Instant
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun ReportMetadata(place: String, editedAt: Long?, author: String? = null) {
    if (author == null && place.isBlank() && editedAt == null) return
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (author != null) {
            Text(if (author.isBlank()) "Byline from your verified profile" else "By $author",
                color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        }
        if (place.isNotBlank()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Place, null, Modifier.size(16.dp), tint = Signal)
                Spacer(Modifier.width(4.dp))
                Text(place.trim(), fontSize = 14.sp, color = Ink)
            }
        }
        if (editedAt != null) SmallNote("Edited " + Instant.ofEpochMilli(editedAt).formatLocal("MMM d, yyyy · HH:mm z"))
    }
}

@Composable
private fun ReportField(label: String, value: String, limit: Int, lines: Int = 1, onEdit: (String) -> Unit) {
    val count = remember(value) { value.editorCount() }
    OutlinedTextField(value, onEdit, Modifier.fillMaxWidth(), label = { Text(label) },
        singleLine = lines == 1, minLines = lines, maxLines = if (lines == 1) 1 else 12,
        isError = count > limit || value.isBlank(),
        supportingText = { Text("$count / $limit") })
}

@Composable
internal fun PhotoReportDialog(
    draft: EditorialDraft, author: String, current: Boolean, available: Boolean,
    send: suspend (EditorPhoto, String) -> PhotoReport, discard: () -> Unit,
    apply: (EditorPhoto, PhotoReport, Boolean) -> Unit
) {
    val scope = rememberCoroutineScope()
    val languages = remember { reportLanguages(Locale.getDefault()) }
    // Consent and proposed edits live only inside this dialog. A recreated
    // screen cannot resend a photo or apply an abandoned result.
    var language by remember { mutableStateOf("en") }
    var index by remember { mutableIntStateOf(0) }
    val photo = draft.photos[index]
    var result by remember { mutableStateOf<PhotoReport?>(null) }
    var working by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }
    var confirmCaptionOnly by remember { mutableStateOf<Boolean?>(null) }
    val proposal = result
    val issue = when {
        !current -> "Your draft or account changed. Close this window and review the latest draft."
        !available -> "AI report needs an active connection. Your draft is unchanged."
        else -> failure
    }
    fun accept(captionOnly: Boolean) {
        val next = proposal ?: return
        if (issue != null || working) return
        val replaceText = !captionOnly && !draft.text.blank && draft.text != next.text
        val replaceCaption = photo.caption.isNotBlank() && photo.caption != next.caption
        if (replaceText || replaceCaption) confirmCaptionOnly = captionOnly
        else apply(photo, next, captionOnly)
    }
    Dialog(onDismissRequest = discard, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(Modifier.widthIn(max = 570.dp).fillMaxWidth().imePadding().padding(14.dp),
            shape = RoundedCornerShape(22.dp), color = Color.White) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.AutoAwesome, null, Modifier.size(21.dp), tint = Signal)
                    Spacer(Modifier.width(8.dp))
                    Text(if (proposal == null) "AI report" else "Review report",
                        Modifier.weight(1f), fontWeight = FontWeight.Bold, fontSize = 19.sp, color = Ink)
                    IconButton(onClick = discard) { Icon(Icons.Default.Close, "Discard and close") }
                }
                Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (current) {
                        key(photo.id) {
                            DraftImage(photo, Modifier.fillMaxWidth().height(158.dp)
                                .clip(RoundedCornerShape(12.dp)).background(Paper), ContentScale.Fit)
                        }
                    }
                    when {
                        issue != null -> Text(issue, color = Signal)
                        working -> {
                            LinearProgressIndicator(Modifier.fillMaxWidth(), color = Signal)
                            Text("Reviewing photo and drafting a ${draft.format.label.lowercase()}…", color = Ink)
                            SmallNote("Closing this window discards the result.")
                        }
                        proposal == null -> {
                            if (draft.photos.size > 1) {
                                Text("Select one photo", fontWeight = FontWeight.SemiBold)
                                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    draft.photos.forEachIndexed { n, item ->
                                        val shape = RoundedCornerShape(9.dp)
                                        DraftImage(item, Modifier.size(60.dp).clip(shape)
                                            .border(2.dp, if (n == index) Signal else Color.Transparent, shape)
                                            .semantics { selected = n == index; contentDescription = "Photo ${n + 1}" }
                                            .clickable(role = Role.RadioButton) { index = n }, ContentScale.Crop)
                                    }
                                }
                            }
                            Text("${draft.format.label} · up to ${draft.format.limit} characters",
                                fontWeight = FontWeight.SemiBold, color = Ink)
                            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                for ((code, label) in languages) {
                                    FilterChip(selected = language == code, onClick = { language = code }, label = { Text(label) })
                                }
                            }
                            Text("Send a compressed copy of this photo, the format and language to Cloudflare Workers AI for Google Gemma to suggest a caption, headline and story?", color = Ink)
                            SmallNote("Describe visible details only. Do not infer who, where, when, why or what happened.")
                            SmallNote("Image metadata is stripped. This request excludes your text, byline and location. Normal draft sync is separate. Check for sensitive details visible in the photo.")
                        }
                        else -> {
                            Text("Check each detail against the image. Add verified context yourself.",
                                fontSize = 14.sp, lineHeight = 20.sp, color = Ink)
                            ReportMetadata(draft.dateline, draft.editedAt, author)
                            ReportField("Photo caption", proposal.caption, 150, 2) {
                                result = proposal.copy(caption = it.replace(Regex("[\r\n\t\u0085\u2028\u2029]+"), " "))
                            }
                            ReportField("Headline", proposal.text.title, 120, 2) {
                                result = proposal.copy(text = proposal.text.copy(title = it.replace(Regex("[\r\n\t\u0085\u2028\u2029]+"), " ")))
                            }
                            ReportField("Story", proposal.text.body, draft.format.limit, 5) {
                                result = proposal.copy(text = proposal.text.copy(body = it))
                            }
                            SmallNote("Use report applies the headline, story and selected caption. You can undo this in the editor.")
                        }
                    }
                    Spacer(Modifier.height(2.dp))
                }
                if (issue != null || working) {
                    TextButton(onClick = discard, modifier = Modifier.align(Alignment.End)) {
                        Text(if (working) "Cancel" else "Close")
                    }
                } else if (proposal == null) {
                    Button(
                        onClick = {
                            if (working) return@Button
                            working = true
                            scope.launch {
                                try { result = send(photo, language) }
                                catch (e: CancellationException) { throw e }
                                catch (e: Exception) {
                                    failure = if (e is PhotoReviewUnavailable) e.message else when ((e as? ServiceError)?.code) {
                                        413 -> "This photo is too large. Try cropping it."
                                        422 -> "The photo didn’t pass safety review or the visible details couldn’t be verified. Your draft is unchanged."
                                        429 -> "The AI report limit was reached. Please try later."
                                        else -> "No usable report was returned. Your draft is unchanged."
                                    }
                                } finally { working = false }
                            }
                        }, colors = ButtonDefaults.buttonColors(containerColor = Signal),
                        modifier = Modifier.fillMaxWidth().testTag("composer.report.send")
                    ) { Text("Send selected photo") }
                } else {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        TextButton(onClick = { accept(true) }, enabled = proposal.validCaption(), modifier = Modifier.weight(1f)) {
                            Text("Use caption")
                        }
                        Button(onClick = { accept(false) }, enabled = proposal.valid(draft.format),
                            colors = ButtonDefaults.buttonColors(containerColor = Signal), modifier = Modifier.weight(1f)) {
                            Text("Use report")
                        }
                    }
                }
            }
        }
    }
    if (issue == null && proposal != null) confirmCaptionOnly?.let { only ->
        AlertDialog(onDismissRequest = { confirmCaptionOnly = null },
            title = { Text(if (only) "Replace the caption?" else "Replace existing content?") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(if (only) "This changes only the selected caption." else "This replaces the headline, story and selected caption. Other fields stay unchanged.")
                    Text("Current version", fontWeight = FontWeight.SemiBold)
                    if (!only && !draft.text.blank) Text(listOf(draft.text.title, draft.text.body).joinToString("\n"))
                    if (photo.caption.isNotBlank()) Text(photo.caption)
                }
            },
            dismissButton = { TextButton(onClick = { confirmCaptionOnly = null }) { Text("Go back") } },
            confirmButton = { TextButton(onClick = { confirmCaptionOnly = null; apply(photo, proposal, only) }) {
                Text(if (only) "Replace caption" else "Replace and apply", color = Signal)
            } })
    }
}
