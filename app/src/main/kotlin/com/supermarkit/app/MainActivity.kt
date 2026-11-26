package com.supermarkit.app

import android.app.Application
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.navigationevent.compose.LocalNavigationEventDispatcherOwner
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.data.FirebaseContainer
import com.supermarkit.app.data.Http
import com.supermarkit.app.ui.SuperMarkitRoot

class SuperMarkitApplication : Application(), SingletonImageLoader.Factory {
  /** Tests may replace this before the activity starts. */
  var containerOverride: AppContainer? = null
  private val firebaseContainer by lazy { FirebaseContainer(this) }
  val container: AppContainer get() = containerOverride ?: firebaseContainer

  override fun newImageLoader(context: PlatformContext): ImageLoader =
    ImageLoader.Builder(context)
      .components { add(OkHttpNetworkFetcherFactory(callFactory = { Http.client })) }
      .crossfade(true)
      .build()
}

// AppCompatActivity is required for per-app language switching (Hebrew / English) on all API levels.
class MainActivity : AppCompatActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge()
    val container = (application as SuperMarkitApplication).container
    setContent {
      // AppCompatActivity doesn't publish the NavigationEventDispatcher to the view tree; Navigation 3 needs it.
      CompositionLocalProvider(LocalNavigationEventDispatcherOwner provides this) { SuperMarkitRoot(container) }
    }
  }
}
