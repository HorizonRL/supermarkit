package com.supermarkit.app

import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.supermarkit.app.data.memory.InMemoryAuth
import com.supermarkit.app.data.memory.InMemoryContainer
import com.supermarkit.app.model.AppUser
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Launches the real MainActivity (AppCompat host) and navigates between screens, including back. */
@RunWith(AndroidJUnit4::class)
class MainActivityTest {
  @get:Rule val rule = createEmptyComposeRule()
  private val app = ApplicationProvider.getApplicationContext<SuperMarkitApplication>()

  @After fun reset() { app.containerOverride = null }

  @Test fun realActivityNavigatesAndHandlesBack() {
    app.containerOverride = InMemoryContainer(auth = InMemoryAuth(AppUser("u1", "a@example.com", "A")))
    ActivityScenario.launch(MainActivity::class.java).use { scenario ->
      rule.onNodeWithTag("create_first_list").performClick()
      rule.onNodeWithTag("create_list_button").performClick()
      rule.waitUntil(5000) { rule.onAllNodesWithTagExists("quick_add_field") }
      scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }
      rule.waitUntil(5000) { rule.onAllNodesWithTagExists("new_list_fab") }
      rule.onNodeWithTag("settings_button").performClick()
      rule.waitUntil(5000) { rule.onAllNodesWithTagExists("theme_DARK") }
    }
  }
}

private fun androidx.compose.ui.test.junit4.ComposeTestRule.onAllNodesWithTagExists(tag: String) =
  onAllNodes(androidx.compose.ui.test.hasTestTag(tag), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
