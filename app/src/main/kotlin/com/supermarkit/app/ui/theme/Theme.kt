package com.supermarkit.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val LightColors = lightColorScheme(
  primary = Color(0xFF1B6B3A),
  onPrimary = Color.White,
  primaryContainer = Color(0xFFA6F4B5),
  onPrimaryContainer = Color(0xFF00210C),
  secondary = Color(0xFF4F6352),
  onSecondary = Color.White,
  secondaryContainer = Color(0xFFD2E8D3),
  onSecondaryContainer = Color(0xFF0D1F12),
  tertiary = Color(0xFFB45309),
  onTertiary = Color.White,
  tertiaryContainer = Color(0xFFFFDCC2),
  onTertiaryContainer = Color(0xFF2E1500),
  error = Color(0xFFBA1A1A),
  errorContainer = Color(0xFFFFDAD6),
  background = Color(0xFFF6FBF3),
  onBackground = Color(0xFF181D18),
  surface = Color(0xFFF6FBF3),
  onSurface = Color(0xFF181D18),
  surfaceVariant = Color(0xFFDDE5DA),
  onSurfaceVariant = Color(0xFF414941),
  outline = Color(0xFF717970),
  surfaceContainerLowest = Color(0xFFFFFFFF),
  surfaceContainerLow = Color(0xFFF0F5ED),
  surfaceContainer = Color(0xFFEAEFE7),
  surfaceContainerHigh = Color(0xFFE5EAE2),
  surfaceContainerHighest = Color(0xFFDFE4DC),
)

private val DarkColors = darkColorScheme(
  primary = Color(0xFF8BD89B),
  onPrimary = Color(0xFF00391A),
  primaryContainer = Color(0xFF005228),
  onPrimaryContainer = Color(0xFFA6F4B5),
  secondary = Color(0xFFB6CCB8),
  onSecondary = Color(0xFF223526),
  secondaryContainer = Color(0xFF384B3B),
  onSecondaryContainer = Color(0xFFD2E8D3),
  tertiary = Color(0xFFFFB77C),
  onTertiary = Color(0xFF4C2700),
  tertiaryContainer = Color(0xFF6D3A00),
  onTertiaryContainer = Color(0xFFFFDCC2),
  error = Color(0xFFFFB4AB),
  errorContainer = Color(0xFF93000A),
  background = Color(0xFF101510),
  onBackground = Color(0xFFDFE4DC),
  surface = Color(0xFF101510),
  onSurface = Color(0xFFDFE4DC),
  surfaceVariant = Color(0xFF414941),
  onSurfaceVariant = Color(0xFFC1C9BF),
  outline = Color(0xFF8B938A),
  surfaceContainerLowest = Color(0xFF0B0F0B),
  surfaceContainerLow = Color(0xFF181D18),
  surfaceContainer = Color(0xFF1C211C),
  surfaceContainerHigh = Color(0xFF262B26),
  surfaceContainerHighest = Color(0xFF313631),
)

@Composable
fun SuperMarkitTheme(darkTheme: Boolean, content: @Composable () -> Unit) {
  MaterialTheme(
    colorScheme = if (darkTheme) DarkColors else LightColors,
    typography = Typography,
    content = content,
  )
}
