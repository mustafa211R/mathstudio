# بناء تطبيق أندرويد — Math Studio 45

## المتطلبات
- Node.js 24 أو أحدث
- JDK 21
- Android Studio (أحدث إصدار) مع Android SDK 37
- الحد الأدنى للهاتف: أندرويد 8.0 (API 26)

## الخطوات
```bash
npm install
# لتفعيل التعرف على المعادلات المكتوبة (الماسح والقلم): ضع ملفات النموذج ثم
npm run setup:model        # راجع MODEL_SETUP_AR.md
npm run build
npx cap sync android
npx cap open android       # ثم Build ▸ Build APK(s)
```
أو من الطرفية: `cd android && ./gradlew assembleDebug`
(على ويندوز: `gradlew.bat assembleDebug`). الناتج: `android/app/build/outputs/apk/debug/app-debug.apk`

## بناء APK دون Android Studio
ارفع المشروع إلى GitHub، ثم من تبويب Actions شغّل **Android APK** ونزّل الملف الناتج.
ملفات النموذج مستثناة من Git بسبب حجمها، لذلك يُبنى هذا الملف دون التعرف على المعادلات.
لم يُجرَّب هذا المسار بعد.

## الأذونات (في AndroidManifest.xml)
| الإذن | السبب |
|---|---|
| INTERNET | تنزيل ملفات `fileURL="https://…"` |
| CAMERA | زر «التقاط صورة» في الماسح (الكاميرا ليست شرطاً للتثبيت) |
| READ/WRITE_EXTERNAL_STORAGE | حفظ الملفات على الإصدارات القديمة فقط |

## النشر في المتجر
ملف debug للتجربة فقط. للنشر: Build ▸ Generate Signed App Bundle مع مفتاح توقيع خاص بك تحتفظ به.

## للتجربة على الهاتف
الكاميرا، اختيار الملفات، حفظ الملفات ومشاركتها، الطباعة، زر الرجوع، والتعرف على المعادلات.
