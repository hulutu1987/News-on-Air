package com.fieldnews.reader

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.ExifInterface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.ByteArrayOutputStream
import java.io.File

// Standalone phone tests use only generated pixels and the local Compose
// host. They never read a creator draft, call the service, or publish.
@RunWith(AndroidJUnit4::class)
class PhotoReportFlowTest {
    @get:Rule val ui = createComposeRule()

    private fun jpeg(width: Int = 90): ByteArray {
        val pixels = Bitmap.createBitmap(width, width / 2, Bitmap.Config.ARGB_8888)
        return try {
            val out = ByteArrayOutputStream()
            assertTrue(pixels.compress(Bitmap.CompressFormat.JPEG, 96, out))
            out.toByteArray()
        } finally { pixels.recycle() }
    }

    @Test fun smallAndLargePhotosNeverForwardExifOrTheOriginalBytes() {
        val files = InstrumentationRegistry.getInstrumentation().targetContext.cacheDir
        for (width in listOf(260, 2800)) {
            val f = File.createTempFile("news-desk", ".jpg", files)
            try {
                f.writeBytes(jpeg(width))
                ExifInterface(f).apply {
                    setAttribute(ExifInterface.TAG_ARTIST, "Private photographer")
                    setAttribute(ExifInterface.TAG_GPS_LATITUDE, "1/1,2/1,3/1")
                    saveAttributes()
                }
                assertEquals("Private photographer", ExifInterface(f).getAttribute(ExifInterface.TAG_ARTIST))
                val source = EditorPhoto(f.readBytes())
                val result = source.recodedForReport()
                assertFalse(result.contentEquals(source.jpeg))
                assertTrue(result.size <= reportPhotoLimit)
                val exif = ExifInterface(result.inputStream())
                assertNull(exif.getAttribute(ExifInterface.TAG_ARTIST))
                assertNull(exif.getAttribute(ExifInterface.TAG_GPS_LATITUDE))
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(result, 0, result.size, bounds)
                assertEquals(minOf(width, 1280), bounds.outWidth)
                assertEquals(bounds.outWidth / 2, bounds.outHeight)
            } finally { f.delete() }
        }
    }

    @Test fun requiresConsentAndReplacementConfirmationAndBlocksAStaleResult() {
        val current = mutableStateOf(true)
        val draft = EditorialDraft(text = EditorText("Old", "Draft"), photos = listOf(EditorPhoto(jpeg()), EditorPhoto(jpeg())))
        var requests = 0
        var applied = false
        ui.setContent {
            PhotoReportDialog(draft, "Test reporter", current.value, true, send = { photo, language ->
                requests++
                assertEquals(draft.photos[1].id, photo.id)
                assertEquals("en", language)
                PhotoReport(EditorText("New", "Revised"), "Photo")
            }, discard = {}, apply = { _, _, _ -> applied = true })
        }
        ui.onNodeWithContentDescription("Photo 2").performScrollTo().performClick()
        ui.runOnIdle { assertEquals(0, requests) }
        ui.onNodeWithTag("composer.report.send").performClick()
        ui.onNodeWithText("Use report").performClick()
        ui.onNodeWithText("Replace and apply").assertExists()
        ui.onNodeWithText("Go back").performClick()
        ui.runOnIdle {
            assertEquals(1, requests)
            assertFalse(applied)
            current.value = false
        }
        ui.onNodeWithText("Use report").assertDoesNotExist()
        ui.onNodeWithText("Your draft or account changed.", substring = true).assertExists()
        ui.runOnIdle { assertFalse(applied) }
    }
}
