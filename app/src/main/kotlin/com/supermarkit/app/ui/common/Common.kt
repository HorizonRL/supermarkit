package com.supermarkit.app.ui.common

import kotlinx.coroutines.delay
import com.supermarkit.app.domain.SessionLogic
import com.supermarkit.app.model.ShoppingSession
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.material3.Surface
import androidx.compose.material.icons.filled.Timer
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.supermarkit.app.R
import com.supermarkit.app.data.AppContainer
import com.supermarkit.app.data.ImageCompressor
import com.supermarkit.app.domain.formatQuantity
import com.supermarkit.app.model.Category
import com.supermarkit.app.model.QtyUnit

val LocalAppContainer = staticCompositionLocalOf<AppContainer> { error("No AppContainer provided") }

/** Live shopping-time readout; ticks every second while the trip is in the shopping state. */
@Composable
fun StopwatchBadge(session: ShoppingSession, modifier: Modifier = Modifier) {
  var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
  LaunchedEffect(session.shoppingStartedAt) {
    while (session.shoppingStartedAt != null) {
      now = System.currentTimeMillis()
      delay(1_000)
    }
  }
  val running = session.shoppingStartedAt != null
  val label = stringResource(R.string.shopping_time)
  Surface(
    shape = CircleShape,
    color = if (running) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
    contentColor = if (running) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
    modifier = modifier.semantics(mergeDescendants = true) { contentDescription = label }.testTag("stopwatch"),
  ) {
    Row(Modifier.padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
      Icon(Icons.Default.Timer, null, Modifier.size(18.dp))
      Spacer(Modifier.width(4.dp))
      Text(
        SessionLogic.formatStopwatch(SessionLogic.shoppingElapsedMs(session, now)),
        style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
      )
    }
  }
}

@Composable
fun isHebrewUi(): Boolean {
  val lang = LocalConfiguration.current.locales[0].language
  return lang == "iw" || lang == "he"
}

fun containsHebrew(s: String) = s.any { it in '֐'..'׿' }

@Composable
fun categoryLabel(c: Category): String = stringResource(
  when (c) {
    Category.PRODUCE -> R.string.cat_produce
    Category.DAIRY -> R.string.cat_dairy
    Category.MEAT -> R.string.cat_meat
    Category.BAKERY -> R.string.cat_bakery
    Category.PANTRY -> R.string.cat_pantry
    Category.SPICES -> R.string.cat_spices
    Category.FROZEN -> R.string.cat_frozen
    Category.DRINKS -> R.string.cat_drinks
    Category.SNACKS -> R.string.cat_snacks
    Category.BREAKFAST -> R.string.cat_breakfast
    Category.HOUSEHOLD -> R.string.cat_household
    Category.PERSONAL -> R.string.cat_personal
    Category.BABY -> R.string.cat_baby
    Category.PETS -> R.string.cat_pets
    Category.OTHER -> R.string.cat_other
  }
)

@Composable
fun unitLabel(u: QtyUnit): String = stringResource(
  when (u) {
    QtyUnit.UNIT -> R.string.unit_unit
    QtyUnit.KG -> R.string.unit_kg
    QtyUnit.G -> R.string.unit_g
    QtyUnit.L -> R.string.unit_l
    QtyUnit.ML -> R.string.unit_ml
    QtyUnit.PACK -> R.string.unit_pack
  }
)

@Composable
fun amountText(quantity: Double, unit: QtyUnit): String =
  if (unit == QtyUnit.UNIT) "× ${formatQuantity(quantity)}" else "${formatQuantity(quantity)} ${unitLabel(unit)}"

/** Item picture, or the type emoji when there is none. */
@Composable
fun ItemThumbnail(picture: String?, category: Category, size: Dp = 48.dp, modifier: Modifier = Modifier) {
  val model: Any? = remember(picture) {
    when {
      picture.isNullOrBlank() -> null
      picture.startsWith("data:") -> ImageCompressor.decodeDataUri(picture)
      else -> picture
    }
  }
  Box(
    modifier
      .size(size)
      .clip(RoundedCornerShape(12.dp))
      .background(MaterialTheme.colorScheme.secondaryContainer),
    contentAlignment = Alignment.Center,
  ) {
    Text(category.emoji, fontSize = (size.value * 0.45f).sp)
    if (model != null) {
      AsyncImage(
        model = model,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = Modifier.size(size).background(MaterialTheme.colorScheme.surfaceContainerLowest),
      )
    }
  }
}

@Composable
fun QtyStepper(
  quantity: Double,
  unit: QtyUnit,
  onMinus: () -> Unit,
  onPlus: () -> Unit,
  modifier: Modifier = Modifier,
  tagPrefix: String = "",
) {
  Row(modifier, verticalAlignment = Alignment.CenterVertically) {
    FilledTonalIconButton(onClick = onMinus, modifier = Modifier.size(32.dp).testTag("${tagPrefix}minus")) {
      Icon(Icons.Default.Remove, contentDescription = stringResource(R.string.decrease), modifier = Modifier.size(16.dp))
    }
    Text(
      amountText(quantity, unit),
      modifier = Modifier.widthIn(min = 44.dp).padding(horizontal = 6.dp).testTag("${tagPrefix}qty"),
      textAlign = TextAlign.Center,
      style = MaterialTheme.typography.labelLarge,
    )
    FilledTonalIconButton(onClick = onPlus, modifier = Modifier.size(32.dp).testTag("${tagPrefix}plus")) {
      Icon(Icons.Default.Add, contentDescription = stringResource(R.string.increase), modifier = Modifier.size(16.dp))
    }
  }
}

@Composable
fun EmptyState(emoji: String, title: String, body: String, modifier: Modifier = Modifier, action: @Composable () -> Unit = {}) {
  Column(
    modifier.fillMaxWidth().padding(32.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(12.dp),
  ) {
    Box(
      Modifier.size(96.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primaryContainer),
      contentAlignment = Alignment.Center,
    ) { Text(emoji, fontSize = 44.sp) }
    Text(title, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
    Text(body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
    action()
  }
}

@Composable
fun CategoryHeader(category: Category, count: Int, modifier: Modifier = Modifier) {
  Row(
    modifier.fillMaxWidth().background(MaterialTheme.colorScheme.background).padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(category.emoji, fontSize = 18.sp)
    Text(
      categoryLabel(category),
      style = MaterialTheme.typography.titleSmall,
      color = MaterialTheme.colorScheme.primary,
      modifier = Modifier.padding(horizontal = 8.dp).weight(1f),
    )
    Text("$count", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
  }
}

@Composable
fun Avatar(name: String, size: Dp = 28.dp, modifier: Modifier = Modifier) {
  Box(
    modifier.size(size).clip(CircleShape).background(MaterialTheme.colorScheme.tertiaryContainer),
    contentAlignment = Alignment.Center,
  ) {
    Text(
      name.trim().firstOrNull()?.uppercase() ?: "?",
      color = MaterialTheme.colorScheme.onTertiaryContainer,
      style = MaterialTheme.typography.labelMedium,
    )
  }
}
