import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val stormSigningProps = Properties().apply {
    val propsPath = System.getenv("STORM_SIGNING_PROPS")
        ?: (project.findProperty("STORM_SIGNING_PROPS") as? String)
        ?: (project.findProperty("stormSigningProps") as? String)
    if (!propsPath.isNullOrBlank()) {
        val secretsFile = file(propsPath)
        if (secretsFile.exists()) {
            FileInputStream(secretsFile).use { load(it) }
        }
    }
}

android {
    namespace = "com.storm.reader"
    compileSdk = 36

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        applicationId = "com.storm.reader"
        minSdk = 24
        targetSdk = 36
        versionCode = 10030
        versionName = "1.0.30"
        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    signingConfigs {
        create("stormUnifiedRelease") {
            val certPath = stormSigningProps.getProperty("STORM_CERT_FILE") ?: System.getenv("STORM_CERT_FILE")
            if (!certPath.isNullOrBlank() && file(certPath).exists()) {
                storeFile = file(certPath)
                storePassword = stormSigningProps.getProperty("STORM_CERT_PASSWORD") ?: System.getenv("STORM_CERT_PASSWORD")
                keyAlias = stormSigningProps.getProperty("STORM_KEY_ALIAS") ?: System.getenv("STORM_KEY_ALIAS")
                keyPassword = stormSigningProps.getProperty("STORM_KEY_PASSWORD") ?: System.getenv("STORM_KEY_PASSWORD")
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = signingConfigs.getByName("stormUnifiedRelease")
        }
        debug {
            val relSigning = signingConfigs.getByName("stormUnifiedRelease")
            if (relSigning.storeFile?.exists() == true) {
                signingConfig = relSigning
            }
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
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
}

val sanctuaryAssetsDir = layout.buildDirectory.dir("generated/sanctuaryAssets")
val syncSanctuaryAssets = tasks.register<Sync>("syncSanctuaryAssets") {
    from(rootProject.file("../assets/sanctuary"))
    into(sanctuaryAssetsDir.map { it.dir("sanctuary") })
}
tasks.named("preBuild") {
    dependsOn(syncSanctuaryAssets)
}

android.sourceSets["main"].assets.srcDir(sanctuaryAssetsDir)
