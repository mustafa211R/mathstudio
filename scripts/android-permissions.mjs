import { readFileSync, writeFileSync } from 'node:fs';
const file = 'android/app/src/main/AndroidManifest.xml';
let xml = readFileSync(file, 'utf8');
for (const [name, max] of [['READ_EXTERNAL_STORAGE', 32], ['WRITE_EXTERNAL_STORAGE', 29]]) {
  if (!xml.includes(name)) xml = xml.replace('</manifest>', `    <uses-permission android:name="android.permission.${name}" android:maxSdkVersion="${max}" />\n</manifest>`);
}
if (!xml.includes('requestLegacyExternalStorage')) xml = xml.replace('<application', '<application\n        android:requestLegacyExternalStorage="true"');
if (!xml.includes('android.permission.CAMERA')) {
  xml = xml.replace('</manifest>', '    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>');
}
writeFileSync(file, xml);
console.log('Storage and camera permissions added.');
