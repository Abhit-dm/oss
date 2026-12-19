# OSS Business Owner Android

This is a native Kotlin/Jetpack Compose app scaffold for the OSS Business Owner role.

## Technology

- Kotlin.
- Jetpack Compose.
- Retrofit/Moshi/OkHttp.
- AndroidX Security encrypted session storage.
- Min SDK 26.

## Backend

Set `OSS_API_BASE_URL` in `app/build.gradle.kts` to the HTTPS `/api` origin before release. The app uses centralized OSS APIs; it does not contain a separate database or authentication system.

The OTP and refresh/session behavior must use the existing `/api/v1/auth/*` endpoints. The current UI scaffold does not claim a completed OTP or APK build.

## Build requirements

Install Android Studio with SDK 35 and JDK 17, open `android-business-owner`, and run:

```powershell
gradlew.bat assembleDebug
```

APK generation and emulator testing cannot be claimed until the Android SDK and Java/Gradle tools are available.
