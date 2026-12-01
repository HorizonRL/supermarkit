import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
  alias(libs.plugins.kotlin.serialization)
}

// Firebase configuration. Copy firebase.properties.example to firebase.properties and fill in a
// real project to use production Firebase. Without it the app targets the local Firebase Emulator Suite.
val firebaseProps = Properties().apply {
  val f = rootProject.file("firebase.properties")
  if (f.exists()) f.inputStream().use { load(it) }
}
fun fb(key: String, default: String): String = firebaseProps.getProperty(key, default)

android {
  namespace = "com.supermarkit.app"
  compileSdk = 36
  defaultConfig {
    applicationId = "com.supermarkit.app"
    minSdk = 26
    targetSdk = 36
    versionCode = 5
    versionName = "1.1.3"
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

    buildConfigField("String", "FIREBASE_PROJECT_ID", "\"${fb("projectId", "demo-supermarkit")}\"")
    buildConfigField("String", "FIREBASE_APP_ID", "\"${fb("appId", "1:000000000000:android:0000000000000000")}\"")
    buildConfigField("String", "FIREBASE_API_KEY", "\"${fb("apiKey", "demo-api-key")}\"")
    buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"${fb("webClientId", "")}\"")
    buildConfigField("boolean", "USE_FIREBASE_EMULATOR", fb("useEmulator", "true"))
    buildConfigField("String", "EMULATOR_HOST", "\"${fb("emulatorHost", "10.0.2.2")}\"")
  }

  androidResources {
    generateLocaleConfig = true
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      // No release keystore yet: sign with the debug key, whose SHA-1 is registered in Firebase,
      // so Google sign-in works. Switch to a dedicated release key before publishing to Play.
      signingConfig = signingConfigs.getByName("debug")
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  buildFeatures {
    compose = true
    aidl = false
    buildConfig = true
    shaders = false
  }
  testOptions {
    unitTests.isReturnDefaultValues = true
  }

  packaging {
    resources {
      excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
  }
}

dependencies {
  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)
  androidTestImplementation(composeBom)

  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.appcompat)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.androidx.activity.compose)
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)
  implementation(libs.androidx.datastore.preferences)

  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  implementation(libs.androidx.compose.material.icons.extended)
  debugImplementation(libs.androidx.compose.ui.tooling)
  debugImplementation(libs.androidx.compose.ui.test.manifest)

  implementation(libs.androidx.navigation3.ui)
  implementation(libs.androidx.navigation3.runtime)
  implementation(libs.androidx.lifecycle.viewmodel.navigation3)

  implementation(platform(libs.firebase.bom))
  implementation(libs.firebase.auth)
  implementation(libs.firebase.firestore)
  implementation(libs.kotlinx.coroutines.play.services)
  implementation(libs.androidx.credentials)
  implementation(libs.androidx.credentials.play)
  implementation(libs.googleid)

  implementation(libs.coil.compose)
  implementation(libs.coil.network.okhttp)
  implementation(libs.okhttp)

  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)
  testImplementation(libs.org.json)

  androidTestImplementation(libs.androidx.compose.ui.test.junit4)
  androidTestImplementation(libs.androidx.test.core)
  androidTestImplementation(libs.androidx.test.ext.junit)
  androidTestImplementation(libs.androidx.test.runner)
  androidTestImplementation(libs.androidx.test.espresso.core)
  androidTestImplementation(libs.kotlinx.coroutines.test)
}
