package com.supermarkit.app.ui.signin

import android.content.Context
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.supermarkit.app.R
import com.supermarkit.app.data.isValidEmail
import com.supermarkit.app.ui.common.LocalAppContainer
import kotlinx.coroutines.launch

/** Token format accepted by the Firebase Auth emulator for Google sign-in. */
fun emulatorGoogleToken(name: String, email: String): String {
  val sub = "test-" + email.trim().lowercase().replace(Regex("[^a-z0-9]"), "-")
  fun esc(s: String) = s.replace("\\", "\\\\").replace("\"", "\\\"")
  return """{"sub":"${esc(sub)}","email":"${esc(email.trim().lowercase())}","email_verified":true,"name":"${esc(name.trim())}"}"""
}

private suspend fun googleIdToken(context: Context, serverClientId: String): String {
  val option = GetSignInWithGoogleOption.Builder(serverClientId).build()
  val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
  val result = CredentialManager.create(context).getCredential(context, request)
  val cred = result.credential
  if (cred is CustomCredential && cred.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
    return GoogleIdTokenCredential.createFrom(cred.data).idToken
  }
  error("Unexpected credential type")
}

@Composable
fun SignInScreen() {
  val container = LocalAppContainer.current
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var busy by remember { mutableStateOf(false) }
  var error by remember { mutableStateOf<String?>(null) }
  var showTestDialog by remember { mutableStateOf(false) }
  val useTestAccounts = container.isEmulatorMode || container.googleWebClientId.isBlank()

  Column(
    Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.Center,
  ) {
    Image(
      painter = painterResource(R.drawable.ic_logo),
      contentDescription = null,
      modifier = Modifier.size(120.dp).testTag("app_logo"),
    )
    Spacer(Modifier.height(20.dp))
    Text(
      stringResource(R.string.app_name),
      style = MaterialTheme.typography.headlineLarge,
      fontWeight = FontWeight.Bold,
      color = MaterialTheme.colorScheme.primary,
    )
    Spacer(Modifier.height(8.dp))
    Text(
      stringResource(R.string.signin_tagline),
      style = MaterialTheme.typography.bodyLarge,
      textAlign = TextAlign.Center,
      color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    Spacer(Modifier.height(32.dp))
    Button(
      onClick = {
        error = null
        if (useTestAccounts) {
          showTestDialog = true
        } else {
          busy = true
          scope.launch {
            runCatching {
              container.auth.signInWithGoogleIdToken(googleIdToken(context, container.googleWebClientId))
            }.onFailure { error = it.message ?: it.javaClass.simpleName }
            busy = false
          }
        }
      },
      enabled = !busy,
      modifier = Modifier.fillMaxWidth().height(56.dp).testTag("google_sign_in"),
    ) {
      Text("G", fontSize = 20.sp, modifier = Modifier.padding(end = 12.dp))
      Text(stringResource(R.string.signin_google))
    }
    if (busy) CircularProgressIndicator(Modifier.padding(16.dp))
    error?.let {
      Text(
        stringResource(R.string.signin_failed, it),
        color = MaterialTheme.colorScheme.error,
        textAlign = TextAlign.Center,
        modifier = Modifier.padding(top = 12.dp),
      )
    }
    if (useTestAccounts) {
      Text(
        stringResource(R.string.signin_emulator_note),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
        modifier = Modifier.padding(top = 16.dp),
      )
    }
  }

  if (showTestDialog) {
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    AlertDialog(
      onDismissRequest = { showTestDialog = false },
      title = { Text(stringResource(R.string.signin_test_title)) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.name)) }, singleLine = true,
            modifier = Modifier.testTag("test_name"))
          OutlinedTextField(email, { email = it }, label = { Text(stringResource(R.string.email)) }, singleLine = true,
            modifier = Modifier.testTag("test_email"))
        }
      },
      confirmButton = {
        TextButton(
          enabled = isValidEmail(email),
          modifier = Modifier.testTag("test_sign_in_confirm"),
          onClick = {
            showTestDialog = false
            busy = true
            scope.launch {
              runCatching {
                container.auth.signInWithGoogleIdToken(emulatorGoogleToken(name.ifBlank { email.substringBefore('@') }, email))
              }.onFailure { error = it.message ?: it.javaClass.simpleName }
              busy = false
            }
          },
        ) { Text(stringResource(R.string.signin_continue)) }
      },
      dismissButton = { TextButton(onClick = { showTestDialog = false }) { Text(stringResource(R.string.cancel)) } },
    )
  }
}
