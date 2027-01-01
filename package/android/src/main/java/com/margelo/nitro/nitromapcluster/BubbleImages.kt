package com.margelo.nitro.nitromapcluster

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import android.os.SystemClock
import android.text.Layout
import android.text.TextPaint
import android.text.TextUtils
import android.util.Log
import androidx.annotation.Keep
import com.facebook.cache.common.CacheKey
import com.facebook.common.references.CloseableReference
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.bitmaps.SimpleBitmapReleaser
import com.facebook.imagepipeline.cache.MemoryCache
import com.facebook.imagepipeline.image.CloseableImage
import com.facebook.imagepipeline.image.CloseableStaticBitmap
import com.facebook.imagepipeline.image.ImmutableQualityInfo
import com.facebook.imagepipeline.request.ImageRequestBuilder
import com.facebook.proguard.annotations.DoNotStrip
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.uimanager.PixelUtil
import com.margelo.nitro.NitroModules
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

/**
 * Draws default cluster bubbles into bitmaps and puts them in Fresco's memory
 * cache, the one place `react-native-maps` takes a marker's `image` from
 * without a frame of its default pin: on a hit Fresco delivers during
 * `setImage`, before the marker is on the map.
 *
 * `HybridBubbleImages.cpp` calls it. A Nitro object in Kotlin would need Nitro
 * 0.35, and this library builds with 0.32.
 */
@Keep
@DoNotStrip
object BubbleImages {
  /** `BubbleImage` of `src/specs`. */
  private data class Bubble(
    val label: String,
    val imageSize: Double,
    val haloSize: Double,
    val ringSize: Double,
    val innerSize: Double,
    val color: Int,
    val textColor: Int,
    val fontFamily: String?,
    val fontSize: Double,
    val maxTextScale: Double,
    val letterSpacing: Double,
    val haloOpacity: Double,
  )

  private class Kept(
    val uri: String,
    val key: CacheKey,
    val image: CloseableReference<CloseableImage>,
  ) {
    val bytes = image.get().sizeInBytes
    var usedAt = SystemClock.uptimeMillis()
  }

  // Least recently used first. Fresco never drops an image that is still
  // referenced to make room, so holding one keeps it there between the render
  // that asked for it and the marker that shows it.
  private val kept = LinkedHashMap<Bubble, Kept>(16, 0.75f, true)
  private var keptBytes = 0

  // Until when not to try again after Fresco had no room: drawing a bubble twice
  // costs more than drawing it with views.
  private var refusedUntil = 0L

  // The screen's density and the system text size that the kept images have.
  private var keptDensity = 0f
  private var keptTextScale = 0f

  @Keep
  @DoNotStrip
  @JvmStatic
  @Synchronized
  fun getUri(
    label: String,
    imageSize: Double,
    haloSize: Double,
    ringSize: Double,
    innerSize: Double,
    color: Double,
    textColor: Double,
    fontFamily: String?,
    fontSize: Double,
    maxTextScale: Double,
    letterSpacing: Double,
    haloOpacity: Double,
  ): String? =
    try {
      cachedUri(
        Bubble(
          label,
          imageSize,
          haloSize,
          ringSize,
          innerSize,
          color.toLong().toInt(),
          textColor.toLong().toInt(),
          fontFamily,
          fontSize,
          maxTextScale,
          letterSpacing,
          haloOpacity,
        )
      )
    } catch (error: Exception) {
      Log.w(TAG, "Drawing a cluster bubble into an image failed, so it is drawn with views.", error)
      null
    }

  private fun cachedUri(bubble: Bubble): String? {
    if (!BuildConfig.MAPS_FREES_MARKERS || !Fresco.hasBeenInitialized()) return null

    val density = PixelUtil.getDisplayMetricDensity()
    val textScale = PixelUtil.toPixelFromSP(1f)
    if (density != keptDensity || textScale != keptTextScale) {
      kept.values.forEach { release(it) }
      kept.clear()
      keptDensity = density
      keptTextScale = textScale
    }

    // Most markers ask for an image that is there, on the JS thread and while
    // the map moves, so nothing else is worked out before this.
    val pipeline = Fresco.getImagePipeline()
    val cache = pipeline.bitmapMemoryCache
    val known = kept[bubble]
    if (known != null) {
      known.usedAt = SystemClock.uptimeMillis()
      if (cache.contains(known.key)) return known.uri
    } else if (SystemClock.uptimeMillis() < refusedUntil) {
      return null
    }

    val textSize = ceil(PixelUtil.toPixelFromSP(bubble.fontSize.toFloat(), bubble.maxTextScale.toFloat()))
    // As React Native: the letter spacing scales with the whole system text
    // size, and is a share of the size the text ends up with.
    val letterSpacing = PixelUtil.toPixelFromSP(bubble.letterSpacing) / textSize
    val uri =
      Uri.Builder()
        // A file, as `react-native-maps` takes any other scheme for the name of
        // a drawable. It is never written.
        .scheme("file")
        .authority("")
        .path("/react-native-better-clustering")
        .appendPath("$density,$textSize,$letterSpacing,$bubble")
        .build()
    val request = ImageRequestBuilder.newBuilderWithSource(uri).build()
    val key = pipeline.getCacheKey(request, null) ?: return null

    if (kept.size >= MAX_KEPT || keptBytes >= MAX_KEPT_BYTES) makeRoom(cache)
    val image =
      known?.image?.cloneOrNull()
        ?: CloseableReference.of<CloseableImage>(
          CloseableStaticBitmap.of(
            draw(bubble, density, textSize, letterSpacing),
            SimpleBitmapReleaser.getInstance(),
            ImmutableQualityInfo.FULL_QUALITY,
            0,
          )
        )
    // `null` when the cache is full of images in use.
    val cached =
      image.use {
        cache.cache(key, it) ?: if (makeRoom(cache)) cache.cache(key, it) else null
      }
    if (cached == null) {
      refusedUntil = SystemClock.uptimeMillis() + REFUSED_TIME_MS
      return null
    }
    release(kept.remove(bubble))
    kept[bubble] = Kept(uri.toString(), key, cached).also { keptBytes += it.bytes }
    return uri.toString()
  }

  /**
   * Takes the images that no new marker needs out of Fresco's cache. A marker
   * of `react-native-maps` copies its image at once, but holds a reference to it
   * until it is garbage collected, so left alone they would fill the places that
   * the app's other images need. One that was asked for just now stays: its
   * marker may not be there yet.
   */
  private fun makeRoom(cache: MemoryCache<CacheKey, CloseableImage>): Boolean {
    val old = SystemClock.uptimeMillis() - MOUNT_TIME_MS
    val dropped = HashSet<CacheKey>()
    val oldest = kept.values.iterator()
    while (oldest.hasNext()) {
      val next = oldest.next()
      if (next.usedAt > old) break
      oldest.remove()
      release(next)
      dropped.add(next.key)
    }
    return dropped.isNotEmpty() && cache.removeAll { it in dropped } > 0
  }

  private fun release(dropped: Kept?) {
    if (dropped == null) return
    keptBytes -= dropped.bytes
    dropped.image.close()
  }

  private const val TAG = "BetterClustering"
  // Fresco's cache has 256 places, for all images of the app.
  private const val MAX_KEPT = 64
  private const val MAX_KEPT_BYTES = 8 * 1024 * 1024
  // The longest a render waits for its markers, on a phone with a busy UI thread.
  private const val MOUNT_TIME_MS = 5000
  private const val REFUSED_TIME_MS = 1000

  /** The views of `ClusterMarker`, as React Native lays them out and draws them. */
  private fun draw(bubble: Bubble, density: Float, textSize: Float, letterSpacing: Float): Bitmap {
    fun px(dp: Double) = (dp * density).roundToInt()

    val size = px(bubble.imageSize)
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)

    // Yoga snaps a view's place in its parent and its edges on the screen to
    // whole pixels, each on its own. The corner radius stays as it is.
    fun sizeOf(diameter: Double) =
      px((bubble.imageSize + diameter) / 2) - px((bubble.imageSize - diameter) / 2)

    fun circle(start: Int, diameter: Double, color: Int) {
      val end = (start + sizeOf(diameter)).toFloat()
      val radius = (diameter / 2 * density).toFloat()
      paint.color = color
      canvas.drawRoundRect(start.toFloat(), start.toFloat(), end, end, radius, radius, paint)
    }

    val color = bubble.color
    val haloAlpha = (Color.alpha(color) * bubble.haloOpacity).roundToInt()
    val haloStart = px((bubble.imageSize - bubble.haloSize) / 2)
    val ringStart = px((bubble.imageSize - bubble.ringSize) / 2)
    val innerStart = ringStart + px((bubble.ringSize - bubble.innerSize) / 2)
    circle(haloStart, bubble.haloSize, (color and 0x00FFFFFF) or (haloAlpha shl 24))
    circle(ringStart, bubble.ringSize, Color.WHITE)
    circle(innerStart, bubble.innerSize, color)

    val text = TextPaint(Paint.ANTI_ALIAS_FLAG)
    text.color = bubble.textColor
    text.textSize = textSize
    text.letterSpacing = letterSpacing
    text.isSubpixelText = true
    text.typeface = boldTypeface(bubble.fontFamily)
    val innerWidth = (bubble.innerSize * density).toFloat()
    // One line, cut like `numberOfLines={1}` when a wide font does not fit.
    val label = TextUtils.ellipsize(bubble.label, text, innerWidth, TextUtils.TruncateAt.END)
    val metrics = text.fontMetricsInt
    val textWidth = ceil(Layout.getDesiredWidth(label, text))
    val left = innerStart + floor((innerWidth - textWidth) / 2)
    val top = innerStart + floor((innerWidth - (metrics.descent - metrics.ascent)) / 2f)
    canvas.drawText(label, 0, label.length, left, top - metrics.ascent, text)
    return bitmap
  }

  private fun boldTypeface(family: String?): Typeface {
    val bold = ReactFontManager.TypefaceStyle(ReactFontManager.TypefaceStyle.BOLD, false)
    if (family.isNullOrEmpty()) return bold.apply(Typeface.DEFAULT)
    val assets = NitroModules.applicationContext?.assets
    return ReactFontManager.getInstance().getTypeface(family, bold, assets)
  }
}
