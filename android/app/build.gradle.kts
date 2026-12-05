plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.naagency.naina"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.naagency.naina"
        minSdk = 26
        targetSdk = 35
        versionCode = 19
        versionName = "19"
        // Sirf aaj ke phones (APK chhoti rahe)
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }

    // Har APK ek hi sign (digital mohar) se — taaki naya version purane app ke upar seedha install ho.
    // Chaabi (naina-sign.jks) sirf is private repo mein hai; ise kabhi badalna/khona nahi, warna update nahi chadhega.
    signingConfigs {
        create("naina") {
            storeFile = file("naina-sign.jks")
            storePassword = "NainaNA-7eHLtrfAihW3i0"
            keyAlias = "naina"
            keyPassword = "NainaNA-7eHLtrfAihW3i0"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("naina")
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("naina")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // "Naina" naam phone par hi pehchaanne ke liye (offline, Apache 2.0)
    implementation("com.alphacephei:vosk-android:0.3.47@aar")
    implementation("net.java.dev.jna:jna:5.13.0@aar")
}
