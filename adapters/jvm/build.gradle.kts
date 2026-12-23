plugins {
    kotlin("jvm") version "2.4.10"
    application
}

repositories {
    mavenCentral()
}

dependencies {
    // The two tools, each built with its author's own build file.
    implementation(fileTree("libs") { include("*.jar"); exclude("*-sources.jar") })
    // What they need, in the versions that their build files name.
    implementation("org.jetbrains.kotlinx:kotlinx-datetime:0.8.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
}

application {
    mainClass = "verbatimsms.RunnerKt"
}
