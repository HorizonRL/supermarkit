package com.supermarkit.app.ui

import androidx.compose.runtime.LaunchedEffect
import com.supermarkit.app.data.VoiceInboxProcessor
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.ui.Modifier
import androidx.navigation3.runtime.NavKey
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberNavBackStack
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.ui.NavDisplay
import androidx.lifecycle.viewmodel.navigation3.rememberViewModelStoreNavEntryDecorator
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.model.AppSettings
import com.supermarkit.app.model.ThemeMode
import com.supermarkit.app.ui.common.LocalAppContainer
import com.supermarkit.app.ui.home.HomeScreen
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.supermarkit.app.ui.main.MainTab
import com.supermarkit.app.ui.main.MainTabs
import com.supermarkit.app.ui.spending.SpendingScreen
import com.supermarkit.app.ui.trips.TripsScreen
import com.supermarkit.app.ui.list.ListEditorScreen
import com.supermarkit.app.ui.session.HistoryScreen
import com.supermarkit.app.ui.session.SessionScreen
import com.supermarkit.app.ui.settings.SettingsScreen
import com.supermarkit.app.ui.signin.SignInScreen
import com.supermarkit.app.ui.stores.StoreEditorScreen
import com.supermarkit.app.ui.stores.StoresScreen
import com.supermarkit.app.ui.theme.SuperMarkitTheme
import kotlinx.serialization.Serializable

@Serializable data object HomeKey : NavKey
@Serializable data class ListKey(val listId: String) : NavKey
@Serializable data class SessionKey(val listId: String, val sessionId: String) : NavKey
@Serializable data class HistoryKey(val listId: String) : NavKey
@Serializable data object StoresKey : NavKey
@Serializable data class StoreEditKey(val storeId: String = "") : NavKey
@Serializable data object SettingsKey : NavKey

@Composable
fun SuperMarkitRoot(container: AppContainer) {
  val settings by container.settings.settings.collectAsState(initial = AppSettings())
  val user by container.auth.currentUser.collectAsState()
  val dark = when (settings.theme) {
    ThemeMode.SYSTEM -> isSystemInDarkTheme()
    ThemeMode.LIGHT -> false
    ThemeMode.DARK -> true
  }
  CompositionLocalProvider(LocalAppContainer provides container) {
    val view = LocalView.current
    SideEffect {
      // Keep status/navigation bar icons readable for the chosen theme (not just the system one).
      view.context.findActivity()?.window?.let { w ->
        WindowCompat.getInsetsController(w, view).apply {
          isAppearanceLightStatusBars = !dark
          isAppearanceLightNavigationBars = !dark
        }
      }
    }
    SuperMarkitTheme(darkTheme = dark) {
      Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        val current = user
        if (current == null) {
          SignInScreen()
        } else {
          key(current.uid) {
            // Items said to a Google Home speaker arrive via the Keep bridge; add them while the app is open.
            LaunchedEffect(Unit) { VoiceInboxProcessor(container.repo).run() }
            MainNavigation()
          }
        }
      }
    }
  }
}

@Composable
private fun MainNavigation() {
  val backStack = rememberNavBackStack(HomeKey)
  fun go(key: NavKey) { backStack.add(key) }
  fun back() { if (backStack.size > 1) backStack.removeAt(backStack.lastIndex) }

  NavDisplay(
    backStack = backStack,
    onBack = { back() },
    entryDecorators = listOf(
      rememberSaveableStateHolderNavEntryDecorator(),
      rememberViewModelStoreNavEntryDecorator(),
    ),
    entryProvider = entryProvider {
      entry<HomeKey> {
        var tab by rememberSaveable { mutableStateOf(MainTab.LISTS) }
        MainTabs(tab, onTab = { tab = it }) { t ->
          when (t) {
            MainTab.LISTS -> HomeScreen(
              onOpenList = { go(ListKey(it)) },
              onOpenSession = { l, s -> go(SessionKey(l, s)) },
              onSettings = { go(SettingsKey) },
            )
            MainTab.TRIPS -> TripsScreen(onSettings = { go(SettingsKey) })
            MainTab.STORES -> StoresScreen(
              onBack = null,
              onEdit = { go(StoreEditKey(it)) },
              onNew = { go(StoreEditKey()) },
              onSettings = { go(SettingsKey) },
            )
            MainTab.SPENDING -> SpendingScreen(onSettings = { go(SettingsKey) })
          }
        }
      }
      entry<ListKey> { key ->
        ListEditorScreen(
          listId = key.listId,
          onBack = { back() },
          onOpenSession = { go(SessionKey(key.listId, it)) },
          onHistory = { go(HistoryKey(key.listId)) },
          onManageStores = { go(StoresKey) },
          onOpenList = { back(); go(ListKey(it)) },
        )
      }
      entry<SessionKey> { key ->
        SessionScreen(
          listId = key.listId,
          sessionId = key.sessionId,
          onBack = { back() },
          onFinished = {
            back()
            go(HistoryKey(key.listId))
          },
        )
      }
      entry<HistoryKey> { key -> HistoryScreen(listId = key.listId, onBack = { back() }) }
      entry<StoresKey> {
        StoresScreen(onBack = { back() }, onEdit = { go(StoreEditKey(it)) }, onNew = { go(StoreEditKey()) })
      }
      entry<StoreEditKey> { key -> StoreEditorScreen(storeId = key.storeId, onDone = { back() }) }
      entry<SettingsKey> { SettingsScreen(onBack = { back() }) }
    },
  )
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
  is Activity -> this
  is ContextWrapper -> baseContext.findActivity()
  else -> null
}
