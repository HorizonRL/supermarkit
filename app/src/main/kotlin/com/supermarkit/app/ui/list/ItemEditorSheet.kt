@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package com.supermarkit.app.ui.list

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.HideImage
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.supermarkit.app.R
import com.supermarkit.app.data.ImageCompressor
import com.supermarkit.app.data.ImageSuggestion
import com.supermarkit.app.domain.CategoryGuesser
import com.supermarkit.app.domain.stepFor
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.GroceryItem
import com.supermarkit.app.model.QtyUnit
import com.supermarkit.app.ui.common.ItemThumbnail
import com.supermarkit.app.ui.common.QtyStepper
import com.supermarkit.app.ui.common.categoryLabel
import com.supermarkit.app.ui.common.unitLabel
import androidx.compose.foundation.text.KeyboardOptions
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun ItemEditorSheet(
  initial: GroceryItem,
  onDismiss: () -> Unit,
  onSave: (GroceryItem) -> Unit,
  onDelete: (GroceryItem) -> Unit,
  searchImages: suspend (GroceryItem) -> List<ImageSuggestion>,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
  var item by remember { mutableStateOf(initial) }
  var categoryTouched by remember { mutableStateOf(false) }
  var showUrl by remember { mutableStateOf(false) }
  var results by remember { mutableStateOf<List<ImageSuggestion>?>(null) }
  var searchToken by remember { mutableIntStateOf(0) }

  // Auto-suggest pictures from the web for the item name.
  LaunchedEffect(searchToken) {
    results = null
    results = searchImages(item)
  }

  val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
    if (uri != null) scope.launch {
      val data = withContext(Dispatchers.IO) { ImageCompressor.toDataUri(context, uri) }
      if (data != null) item = item.copy(picture = data)
    }
  }

  ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState) {
    Column(
      Modifier
        .fillMaxWidth()
        .verticalScroll(rememberScrollState())
        .padding(horizontal = 20.dp)
        .navigationBarsPadding()
        .imePadding(),
      verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
      Row(verticalAlignment = Alignment.CenterVertically) {
        ItemThumbnail(item.picture, item.category, size = 88.dp, modifier = Modifier.testTag("item_picture"))
        Spacer(Modifier.width(14.dp))
        OutlinedTextField(
          value = item.name,
          onValueChange = { n ->
            item = item.copy(name = n, category = if (categoryTouched) item.category else CategoryGuesser.guess(n))
          },
          label = { Text(stringResource(R.string.name)) },
          singleLine = true,
          modifier = Modifier.weight(1f).testTag("item_name_field"),
        )
      }

      // Picture sources: upload, URL, web suggestions.
      FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        AssistChip(
          onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
          label = { Text(stringResource(R.string.upload_photo)) },
          leadingIcon = { Icon(Icons.Default.PhotoLibrary, null) },
          modifier = Modifier.testTag("upload_photo"),
        )
        AssistChip(
          onClick = { showUrl = true },
          label = { Text(stringResource(R.string.image_url)) },
          leadingIcon = { Icon(Icons.Default.Link, null) },
          modifier = Modifier.testTag("image_url"),
        )
        if (item.picture != null) {
          AssistChip(
            onClick = { item = item.copy(picture = null) },
            label = { Text(stringResource(R.string.remove_photo)) },
            leadingIcon = { Icon(Icons.Default.HideImage, null) },
          )
        }
      }
      Row(verticalAlignment = Alignment.CenterVertically) {
        Text(stringResource(R.string.suggested_pictures), style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
        IconButton(onClick = { searchToken++ }) { Icon(Icons.Default.Refresh, stringResource(R.string.search_again)) }
      }
      val r = results
      when {
        r == null -> Box(Modifier.fillMaxWidth().height(84.dp), contentAlignment = Alignment.Center) {
          CircularProgressIndicator(Modifier.size(28.dp))
        }
        r.isEmpty() -> Text(
          stringResource(R.string.no_pictures_found),
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        else -> LazyRow(
          horizontalArrangement = Arrangement.spacedBy(8.dp),
          contentPadding = PaddingValues(end = 8.dp),
          modifier = Modifier.testTag("picture_suggestions"),
        ) {
          items(r, key = { it.thumbUrl }) { s ->
            val selected = item.picture == s.thumbUrl
            AsyncImage(
              model = s.thumbUrl,
              contentDescription = s.source,
              contentScale = ContentScale.Crop,
              modifier = Modifier
                .size(84.dp)
                .clip(RoundedCornerShape(12.dp))
                .then(
                  if (selected) Modifier.border(3.dp, MaterialTheme.colorScheme.primary, RoundedCornerShape(12.dp))
                  else Modifier
                )
                .clickable { item = item.copy(picture = s.thumbUrl) }
                .testTag("picture_option"),
            )
          }
        }
      }

      Text(stringResource(R.string.type), style = MaterialTheme.typography.labelLarge)
      FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Category.entries.forEach { c ->
          FilterChip(
            selected = item.category == c,
            onClick = { item = item.copy(category = c); categoryTouched = true },
            label = { Text("${c.emoji} ${categoryLabel(c)}") },
            modifier = Modifier.testTag("category_${c.key}"),
          )
        }
      }

      Text(stringResource(R.string.amount), style = MaterialTheme.typography.labelLarge)
      QtyStepper(
        item.quantity, item.unit,
        onMinus = { val q = item.quantity - stepFor(item.unit); if (q > 0) item = item.copy(quantity = q) },
        onPlus = { item = item.copy(quantity = item.quantity + stepFor(item.unit)) },
        tagPrefix = "sheet_",
      )
      FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        QtyUnit.entries.forEach { u ->
          FilterChip(
            selected = item.unit == u,
            onClick = {
              val q = when {
                u == QtyUnit.G || u == QtyUnit.ML -> if (item.unit == u) item.quantity else 500.0
                item.unit == QtyUnit.G || item.unit == QtyUnit.ML -> 1.0
                else -> item.quantity
              }
              item = item.copy(unit = u, quantity = q)
            },
            label = { Text(unitLabel(u)) },
            modifier = Modifier.testTag("unit_${u.key}"),
          )
        }
      }

      Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        if (initial.id.isNotEmpty()) {
          TextButton(onClick = { onDelete(initial) }, modifier = Modifier.testTag("delete_item")) {
            Icon(Icons.Default.Delete, null, tint = MaterialTheme.colorScheme.error)
            Spacer(Modifier.width(6.dp))
            Text(stringResource(R.string.delete), color = MaterialTheme.colorScheme.error)
          }
        }
        Spacer(Modifier.weight(1f))
        Button(
          onClick = { onSave(item.copy(name = item.name.trim())) },
          enabled = item.name.isNotBlank(),
          modifier = Modifier.testTag("save_item"),
        ) { Text(stringResource(R.string.save)) }
      }
      Spacer(Modifier.height(16.dp))
    }
  }

  if (showUrl) {
    var url by remember { mutableStateOf(item.picture?.takeIf { it.startsWith("http") } ?: "") }
    AlertDialog(
      onDismissRequest = { showUrl = false },
      title = { Text(stringResource(R.string.image_url)) },
      text = {
        OutlinedTextField(
          url, { url = it },
          placeholder = { Text("https://…") },
          singleLine = true,
          keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
          modifier = Modifier.testTag("image_url_field"),
        )
      },
      confirmButton = {
        TextButton(
          enabled = url.trim().startsWith("http"),
          onClick = { item = item.copy(picture = url.trim()); showUrl = false },
          modifier = Modifier.testTag("image_url_confirm"),
        ) { Text(stringResource(R.string.use_picture)) }
      },
      dismissButton = { TextButton(onClick = { showUrl = false }) { Text(stringResource(R.string.cancel)) } },
    )
  }
}
