#!/usr/bin/env bash
# Crée UNE FOIS la clé d'importation du Play Store, hors du dépôt : ~/.config/superbebe/ (clé + mots de passe).
# À SAUVEGARDER (clé et keystore.properties) ailleurs que sur cet ordinateur : sans elle, impossible de mettre l'app à jour
# autrement que par une demande de réinitialisation à Google. Ne jamais la commiter.
set -euo pipefail
DIR="${SB_TOOLCHAIN:-$HOME/.local/share/superbebe/android}"
CONF="$HOME/.config/superbebe"
KEY="$CONF/superbebe-upload.jks"
if [ -e "$KEY" ]; then echo "La clé existe déjà : $KEY (rien à faire)"; exit 0; fi
mkdir -p "$CONF"; chmod 700 "$CONF"
PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
"$DIR/jdk/bin/keytool" -genkeypair -v -keystore "$KEY" -alias superbebe -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" -dname "CN=Superbébé, O=Superbébé, C=FR" > /dev/null
cat > "$CONF/keystore.properties" <<P
storeFile=$KEY
storePassword=$PASS
keyAlias=superbebe
keyPassword=$PASS
P
chmod 600 "$KEY" "$CONF/keystore.properties"
echo "Clé créée : $KEY"
echo "Sauvegardez le dossier $CONF (clé + mots de passe) hors de cet ordinateur."
