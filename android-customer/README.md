# OSS Customer Android

Android app for OSS customers. It opens the live OSS website at `https://oss.abhitcare.cloud/login`, so shopping, cart, checkout and orders are the same as on the web.

Build a debug APK with JDK 17 and the Android SDK (API 35):

```powershell
gradlew.bat assembleDebug
```

The deploy workflow builds this app and publishes it as `/downloads/oss-customer.apk` on the website.
