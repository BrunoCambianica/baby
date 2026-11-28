#!/usr/bin/env bash
# Compile l'AAB de publication (Play Store), signé avec la clé d'importation, et le copie dans dist/.
# Prérequis : tools/installer-android.sh, tools/creer-cle-aab.sh (une fois), puis npm run build (moteur embarqué à jour).
# Avant : versionCode/versionName dans android/app/build.gradle.kts (chaque envoi à Google exige un versionCode plus grand).
set -euo pipefail
DIR="${SB_TOOLCHAIN:-$HOME/.local/share/superbebe/android}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONF="${SB_KEYSTORE_PROPS:-$HOME/.config/superbebe/keystore.properties}"
[ -f "$CONF" ] || { echo "Clé absente : lancez d'abord bash tools/creer-cle-aab.sh" >&2; exit 1; }
export JAVA_HOME="$DIR/jdk"
export ANDROID_HOME="$DIR/sdk"
echo "sdk.dir=$ANDROID_HOME" > "$ROOT/android/local.properties"
cd "$ROOT/android"
./gradlew --quiet testDebugUnitTest bundleRelease
mkdir -p "$ROOT/build"
cp app/build/outputs/bundle/release/app-release.aab "$ROOT/build/superbebe-release.aab"
"$JAVA_HOME/bin/jarsigner" -verify "$ROOT/build/superbebe-release.aab" | head -1
ls -l "$ROOT/build/superbebe-release.aab"
