plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.oss.customer"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.oss.customer"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.4"
        buildConfigField("String", "OSS_API_BASE_URL", "\"https://oss.abhitcare.cloud/api/v1/\"")
        buildConfigField("String", "OSS_WEB_ORIGIN", "\"https://oss.abhitcare.cloud\"")
        buildConfigField("String", "OSS_START_PATH", "\"/login\"")
        buildConfigField("String", "OSS_WEB_ORIGIN", "\"https://oss.abhitcare.cloud\"")
        buildConfigField("String", "OSS_START_PATH", "\"/login\"")
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("com.squareup.retrofit2:retrofit:2.11.0")
    implementation("com.squareup.retrofit2:converter-moshi:2.11.0")
    implementation("com.squareup.moshi:moshi-kotlin:1.15.2")
    implementation("com.squareup.okhttp3:logging-interceptor:4.12.0")
}
