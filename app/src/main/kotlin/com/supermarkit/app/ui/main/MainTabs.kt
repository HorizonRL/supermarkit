package com.supermarkit.app.ui.main

import androidx.activity.compose.BackHandler
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.Insights
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import com.supermarkit.app.R

enum class MainTab(val tag: String, @StringRes val label: Int, val icon: ImageVector) {
  LISTS("tab_lists", R.string.tab_lists, Icons.Default.ShoppingCart),
  TRIPS("tab_trips", R.string.tab_trips, Icons.AutoMirrored.Filled.ReceiptLong),
  STORES("tab_stores", R.string.stores, Icons.Default.Storefront),
  SPENDING("tab_spending", R.string.tab_spending, Icons.Default.Insights),
}

/** The app's top level: a bottom navigation bar over the Lists, Trips, Stores and Spending tabs. */
@Composable
fun MainTabs(tab: MainTab, onTab: (MainTab) -> Unit, content: @Composable (MainTab) -> Unit) {
  // Back from another tab returns to Lists before leaving the app.
  BackHandler(enabled = tab != MainTab.LISTS) { onTab(MainTab.LISTS) }
  Scaffold(
    contentWindowInsets = WindowInsets(0),
    bottomBar = {
      NavigationBar {
        MainTab.entries.forEach { t ->
          NavigationBarItem(
            selected = t == tab,
            onClick = { onTab(t) },
            icon = { Icon(t.icon, null) },
            label = { Text(stringResource(t.label)) },
            modifier = Modifier.testTag(t.tag),
          )
        }
      }
    },
  ) { pad ->
    // Each tab is a full screen with its own top bar; the bar's bottom inset is already handled here.
    Box(Modifier.fillMaxSize().padding(pad).consumeWindowInsets(pad)) { content(tab) }
  }
}
