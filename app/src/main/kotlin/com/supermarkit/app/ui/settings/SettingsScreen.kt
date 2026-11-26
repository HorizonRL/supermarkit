@file:OptIn(ExperimentalMaterial3Api::class)

package com.supermarkit.app.ui.settings

import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.TextButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.AlertDialog
import androidx.appcompat.app.AppCompatDelegate
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.os.LocaleListCompat
import com.supermarkit.app.R
import com.supermarkit.app.model.AppSettings
import com.supermarkit.app.model.ThemeMode
import com.supermarkit.app.ui.common.Avatar
import com.supermarkit.app.ui.common.LocalAppContainer
import com.supermarkit.app.ui.common.isHebrewUi
import kotlinx.coroutines.launch

object Language {
  fun set(tag: String) = AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(tag))
}

@Composable
fun SettingsScreen(onBack: () -> Unit) {
  val container = LocalAppContainer.current
  val settings by container.settings.settings.collectAsState(initial = AppSettings())
  val user by container.auth.currentUser.collectAsState()
  val scope = rememberCoroutineScope()
  val hebrew = isHebrewUi()

  Scaffold(
    topBar = {
      TopAppBar(
        navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back)) } },
        title = { Text(stringResource(R.string.settings)) },
      )
    },
  ) { pad ->
    Column(
      Modifier.fillMaxSize().padding(pad).verticalScroll(rememberScrollState()).padding(16.dp),
      verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
      Section(stringResource(R.string.theme))
      val themes = listOf(ThemeMode.LIGHT to R.string.theme_light, ThemeMode.DARK to R.string.theme_dark, ThemeMode.SYSTEM to R.string.theme_system)
      SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
        themes.forEachIndexed { i, (mode, label) ->
          SegmentedButton(
            selected = settings.theme == mode,
            onClick = { scope.launch { container.settings.setTheme(mode) } },
            shape = SegmentedButtonDefaults.itemShape(i, themes.size),
            modifier = Modifier.testTag("theme_${mode.name}"),
          ) { Text(stringResource(label)) }
        }
      }

      Section(stringResource(R.string.language))
      SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
        SegmentedButton(
          selected = !hebrew, onClick = { Language.set("en") },
          shape = SegmentedButtonDefaults.itemShape(0, 2), modifier = Modifier.testTag("lang_en"),
        ) { Text("English") }
        SegmentedButton(
          selected = hebrew, onClick = { Language.set("he") },
          shape = SegmentedButtonDefaults.itemShape(1, 2), modifier = Modifier.testTag("lang_he"),
        ) { Text("עברית") }
      }

      Section(stringResource(R.string.session_settings))
      Row(
        Modifier.fillMaxWidth().clickable { scope.launch { container.settings.setHidePicked(!settings.hidePickedItems) } }
          .testTag("hide_picked_setting"),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Checkbox(
          checked = settings.hidePickedItems,
          onCheckedChange = { v -> scope.launch { container.settings.setHidePicked(v) } },
          modifier = Modifier.testTag("hide_picked_checkbox"),
        )
        Column {
          Text(stringResource(R.string.hide_picked_items))
          Text(
            stringResource(R.string.hide_picked_explain),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        }
      }

      Row(
        Modifier.fillMaxWidth().clickable { scope.launch { container.settings.setShowStopwatch(!settings.showStopwatch) } }
          .testTag("stopwatch_setting"),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Checkbox(
          checked = settings.showStopwatch,
          onCheckedChange = { v -> scope.launch { container.settings.setShowStopwatch(v) } },
          modifier = Modifier.testTag("stopwatch_checkbox"),
        )
        Column {
          Text(stringResource(R.string.show_stopwatch))
          Text(
            stringResource(R.string.show_stopwatch_explain),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        }
      }

      HorizontalDivider()
      Section(stringResource(R.string.google_home))
      VoiceListSetting()

      HorizontalDivider()
      Section(stringResource(R.string.account))
      user?.let { u ->
        Row(verticalAlignment = Alignment.CenterVertically) {
          Avatar(u.displayName, 40.dp)
          Column(Modifier.padding(horizontal = 12.dp)) {
            Text(u.displayName, style = MaterialTheme.typography.titleSmall)
            Text(u.email, style = MaterialTheme.typography.bodySmall, modifier = Modifier.testTag("account_email"))
          }
        }
      }
      OutlinedButton(onClick = { container.auth.signOut() }, modifier = Modifier.testTag("sign_out")) {
        Icon(Icons.AutoMirrored.Filled.Logout, null)
        Text(stringResource(R.string.sign_out), Modifier.padding(start = 8.dp))
      }
      if (container.isEmulatorMode) {
        Text(
          stringResource(R.string.emulator_mode_label),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
  }
}

@Composable
private fun Section(title: String) {
  Text(title, style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
}

/** Which list "Hey Google, add … to my shopping list" fills (via Google Keep and the Keep bridge). */
@Composable
private fun VoiceListSetting() {
  val container = LocalAppContainer.current
  val scope = rememberCoroutineScope()
  val lists by container.repo.observeLists().collectAsState(initial = emptyList())
  val voiceListId by container.repo.observeVoiceListId().collectAsState(initial = null)
  var picking by remember { mutableStateOf(false) }
  val current = lists.firstOrNull { it.id == voiceListId }

  Row(
    Modifier.fillMaxWidth().clickable { picking = true }.padding(vertical = 8.dp).testTag("voice_list_setting"),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(Icons.Default.Mic, null, Modifier.padding(horizontal = 12.dp))
    Column(Modifier.weight(1f)) {
      Text(stringResource(R.string.voice_list))
      Text(
        stringResource(R.string.voice_list_explain),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
    Text(
      current?.let { "${it.emoji} ${it.name}" } ?: stringResource(R.string.voice_list_off),
      style = MaterialTheme.typography.labelLarge,
      color = MaterialTheme.colorScheme.primary,
      modifier = Modifier.padding(start = 8.dp).testTag("voice_list_value"),
    )
  }

  if (picking) {
    AlertDialog(
      onDismissRequest = { picking = false },
      title = { Text(stringResource(R.string.voice_list)) },
      text = {
        Column {
          fun pick(id: String?) { picking = false; scope.launch { container.repo.setVoiceListId(id) } }
          Row(
            Modifier.fillMaxWidth().clickable { pick(null) }.testTag("voice_option_off"),
            verticalAlignment = Alignment.CenterVertically,
          ) {
            RadioButton(selected = current == null, onClick = { pick(null) })
            Text(stringResource(R.string.voice_list_off))
          }
          lists.sortedBy { it.name.lowercase() }.forEach { l ->
            Row(
              Modifier.fillMaxWidth().clickable { pick(l.id) }.testTag("voice_option_${l.name}"),
              verticalAlignment = Alignment.CenterVertically,
            ) {
              RadioButton(selected = l.id == current?.id, onClick = { pick(l.id) })
              Text("${l.emoji} ${l.name}")
            }
          }
        }
      },
      confirmButton = { TextButton(onClick = { picking = false }) { Text(stringResource(R.string.close)) } },
    )
  }
}
