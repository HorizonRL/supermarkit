package com.supermarkit.app.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.supermarkit.app.BuildConfig
import com.supermarkit.app.data.firebase.FirebaseAuthRepository
import com.supermarkit.app.data.firebase.FirestoreShoppingRepository
import com.supermarkit.app.model.AppSettings
import com.supermarkit.app.model.ThemeMode
import java.io.ByteArrayOutputStream
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject

private val Context.dataStore by preferencesDataStore("settings")

class DataStoreSettingsRepository(private val context: Context) : SettingsRepository {
  private val themeKey = stringPreferencesKey("theme")
  private val hidePickedKey = booleanPreferencesKey("hide_picked")
  private val stopwatchKey = booleanPreferencesKey("show_stopwatch")

  override val settings: Flow<AppSettings> = context.dataStore.data.map { p ->
    AppSettings(
      theme = runCatching { ThemeMode.valueOf(p[themeKey] ?: "") }.getOrDefault(ThemeMode.SYSTEM),
      hidePickedItems = p[hidePickedKey] ?: false,
      showStopwatch = p[stopwatchKey] ?: true,
    )
  }

  override suspend fun setTheme(mode: ThemeMode) { context.dataStore.edit { it[themeKey] = mode.name } }
  override suspend fun setHidePicked(hide: Boolean) { context.dataStore.edit { it[hidePickedKey] = hide } }
  override suspend fun setShowStopwatch(show: Boolean) { context.dataStore.edit { it[stopwatchKey] = show } }
}

object Http {
  const val USER_AGENT = "SuperMarkit/1.0 (Android grocery list app)"
  val client: OkHttpClient by lazy {
    OkHttpClient.Builder()
      .connectTimeout(8, TimeUnit.SECONDS)
      .readTimeout(10, TimeUnit.SECONDS)
      .addInterceptor { chain -> chain.proceed(chain.request().newBuilder().header("User-Agent", USER_AGENT).build()) }
      .build()
  }
}

/** Free, key-less picture suggestions: Wikimedia Commons (generic photos) + Open Food Facts (products). */
class WebImageSearchService(private val client: OkHttpClient = Http.client) : ImageSearchService {
  override suspend fun search(query: String): List<ImageSuggestion> = withContext(Dispatchers.IO) {
    val q = query.trim()
    if (q.isEmpty()) return@withContext emptyList()
    coroutineScope {
      val wiki = async { runCatching { fetch(wikimediaUrl(q))?.let(::parseWikimedia) }.getOrNull().orEmpty() }
      val off = async { runCatching { fetch(openFoodFactsUrl(q))?.let(::parseOpenFoodFacts) }.getOrNull().orEmpty() }
      interleave(wiki.await(), off.await()).distinctBy { it.thumbUrl }.take(18)
    }
  }

  private fun fetch(url: String): String? =
    client.newCall(Request.Builder().url(url).build()).execute().use { r -> if (r.isSuccessful) r.body?.string() else null }

  companion object {
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    fun wikimediaUrl(q: String) =
      "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search" +
        "&gsrsearch=${enc("$q filetype:bitmap")}&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url&iiurlwidth=320"

    fun openFoodFactsUrl(q: String) =
      "https://world.openfoodfacts.org/cgi/search.pl?search_terms=${enc(q)}&search_simple=1&action=process&json=1" +
        "&page_size=10&fields=product_name,image_front_small_url,image_front_url"

    fun parseWikimedia(json: String): List<ImageSuggestion> {
      val pages = JSONObject(json).optJSONObject("query")?.optJSONObject("pages") ?: return emptyList()
      val out = mutableListOf<Pair<Int, ImageSuggestion>>()
      pages.keys().forEach { k ->
        val p = pages.getJSONObject(k)
        val info = p.optJSONArray("imageinfo")?.optJSONObject(0) ?: return@forEach
        val thumb = info.optString("thumburl").ifEmpty { info.optString("url") }
        val full = info.optString("url")
        if (thumb.isNotEmpty() && Regex("\\.(jpe?g|png|webp)", RegexOption.IGNORE_CASE).containsMatchIn(full)) {
          out += p.optInt("index", 99) to ImageSuggestion(thumb, thumb, "Wikimedia Commons")
        }
      }
      return out.sortedBy { it.first }.map { it.second }
    }

    fun parseOpenFoodFacts(json: String): List<ImageSuggestion> {
      val products = JSONObject(json).optJSONArray("products") ?: return emptyList()
      return (0 until products.length()).mapNotNull { i ->
        val p = products.getJSONObject(i)
        val small = p.optString("image_front_small_url")
        val full = p.optString("image_front_url").ifEmpty { small }
        if (small.startsWith("http")) ImageSuggestion(small, full, "Open Food Facts") else null
      }
    }

    fun <T> interleave(a: List<T>, b: List<T>): List<T> {
      val out = ArrayList<T>(a.size + b.size)
      for (i in 0 until maxOf(a.size, b.size)) {
        if (i < a.size) out += a[i]
        if (i < b.size) out += b[i]
      }
      return out
    }
  }
}

/** Uploaded photos are downscaled and stored inline (data URI) so lists stay self-contained. */
object ImageCompressor {
  fun toDataUri(context: Context, uri: Uri, maxSide: Int = 384): String? = runCatching {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= maxSide && bounds.outHeight / (sample * 2) >= maxSide) sample *= 2
    val bmp = context.contentResolver.openInputStream(uri)?.use {
      BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: return null
    val scale = maxSide.toFloat() / maxOf(bmp.width, bmp.height)
    val scaled = if (scale < 1f) Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true) else bmp
    val out = ByteArrayOutputStream()
    scaled.compress(Bitmap.CompressFormat.JPEG, 72, out)
    "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
  }.getOrNull()

  fun decodeDataUri(data: String): ByteArray? =
    if (data.startsWith("data:")) runCatching { Base64.decode(data.substringAfter(","), Base64.DEFAULT) }.getOrNull() else null
}

class FirebaseContainer(context: Context) : AppContainer {
  override val isEmulatorMode: Boolean = BuildConfig.USE_FIREBASE_EMULATOR
  override val googleWebClientId: String = BuildConfig.GOOGLE_WEB_CLIENT_ID
  private val app: FirebaseApp = initFirebase(context)
  private val firebaseAuth = FirebaseAuth.getInstance(app)
  private val firestore = FirebaseFirestore.getInstance(app)

  init {
    if (isEmulatorMode) {
      runCatching { firebaseAuth.useEmulator(BuildConfig.EMULATOR_HOST, 9099) }
      runCatching { firestore.useEmulator(BuildConfig.EMULATOR_HOST, 8080) }
    }
  }

  override val auth: AuthRepository = FirebaseAuthRepository(firebaseAuth)
  override val repo: FirestoreShoppingRepository = FirestoreShoppingRepository(firestore, auth)
  override val settings: SettingsRepository = DataStoreSettingsRepository(context.applicationContext)
  override val images: ImageSearchService = WebImageSearchService()

  companion object {
    fun options(): FirebaseOptions = FirebaseOptions.Builder()
      .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
      .setApplicationId(BuildConfig.FIREBASE_APP_ID)
      .setApiKey(BuildConfig.FIREBASE_API_KEY)
      .build()

    fun initFirebase(context: Context): FirebaseApp =
      FirebaseApp.getApps(context).firstOrNull { it.name == FirebaseApp.DEFAULT_APP_NAME }
        ?: FirebaseApp.initializeApp(context.applicationContext, options())
  }
}
