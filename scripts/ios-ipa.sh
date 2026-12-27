#!/usr/bin/env bash
# Exports MathStudio to an .ipa from the command line (macOS + Xcode tools; the Xcode window is never opened).
#   Unsigned (for Sideloadly / AltStore):   npm run ios:ipa
#   Signed (paid Apple Developer account):  TEAM_ID=XXXXXXXXXX npm run ios:ipa
# Optional for signed builds: ASC_KEY_PATH, ASC_KEY_ID, ASC_ISSUER_ID (App Store Connect API key),
# EXPORT_METHOD=debugging | release-testing | app-store-connect
set -euo pipefail
cd "$(dirname "$0")/.."

[[ "$(uname)" == "Darwin" ]] || { echo "iOS apps can only be built on macOS. Use the GitHub Actions workflow instead (see BUILD_IOS_AR.md)."; exit 1; }

npm run build
npx cap sync ios

out="$PWD/build/ios"
rm -rf "$out"
mkdir -p "$out"
common=(-project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -derivedDataPath "$out/derived")

if [[ -z "${TEAM_ID:-}" ]]; then
  xcodebuild "${common[@]}" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
  mkdir -p "$out/Payload"
  cp -R "$out/derived/Build/Products/Release-iphoneos/App.app" "$out/Payload/"
  (cd "$out" && zip -qry MathStudio-unsigned.ipa Payload && rm -rf Payload)
  echo "Done: build/ios/MathStudio-unsigned.ipa (sign it with Sideloadly or AltStore before installing)"
else
  auth=(-allowProvisioningUpdates)
  if [[ -n "${ASC_KEY_PATH:-}" ]]; then
    auth+=(-authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
  fi
  xcodebuild "${common[@]}" -archivePath "$out/MathStudio.xcarchive" "${auth[@]}" DEVELOPMENT_TEAM="$TEAM_ID" archive
  cat > "$out/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>${EXPORT_METHOD:-debugging}</string>
  <key>teamID</key><string>${TEAM_ID}</string>
  <key>signingStyle</key><string>automatic</string>
</dict></plist>
PLIST
  xcodebuild -exportArchive -archivePath "$out/MathStudio.xcarchive" -exportPath "$out/signed" -exportOptionsPlist "$out/ExportOptions.plist" "${auth[@]}"
  echo "Done: build/ios/signed/"
fi
