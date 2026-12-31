# دليل تجهيز ونشر تطبيق «ترجمان للعربي» على App Store و Google Play

هذا الدليل يشرح بخطوات بسيطة كيفية تحويل المشروع بعد تصديره إلى **GitHub** إلى تطبيق رسمي على **iPhone (App Store)** و **Android (Google Play)**، مع الاستفادة من ملف `capacitor.config.ts` وأيقونات التطبيق الجاهزة داخل المجلد `public/`.

---

## الخطوة 1: تصدير المشروع إلى GitHub
1. اضغط على زر **GitHub** الظاهر في المحادثة لحفظ المشروع بالكامل في مستودع خاص بك.
2. على جهاز الكمبيوتر (يفضل Mac للنشر على App Store)، انسخ المشروع:
   ```bash
   git clone <رابط-مستودعك-على-GitHub>
   cd <اسم-المجلد>
   npm install
   ```

---

## الخطوة 2: نشر السيرفر الخلفي (Backend)
تطبيق «ترجمان للعربي» يعتمد على سيرفر آمن (`server.ts`) لتشغيل الترجمة الفورية والمكالمات الصوتية وحماية مفتاح الذكاء الاصطناعي:
1. ارفع نفس المستودع على خدمة استضافة Node.js (مثل Cloud Run أو Render أو Railway).
2. أضف متغيّر البيئة `GEMINI_API_KEY` في إعدادات الاستضافة (لا تضعه أبداً داخل كود التطبيق).
3. تأكد أن رابط السيرفر يعمل عبر `HTTPS` ويدعم `WSS` للمكالمات الصوتية المباشرة، مثلاً:
   `https://api.yourdomain.com/api/health`

---

## الخطوة 3: تغليف التطبيق للهواتف (Capacitor)
1. ثبّت حزم Capacitor وبنِ الواجهة:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
   npm run build
   ```
2. أنشئ مشروعي iOS و Android:
   ```bash
   npx cap add ios
   npx cap add android
   npx cap sync
   ```
3. لتوجيه التطبيق نحو رابط السيرفر المنشور، يمكنك ضبط `server.url` في `capacitor.config.ts` أو ربط مسارات `/api` و `/ws` بنطاقك الآمن.

---

## الخطوة 4: النشر على متجر Apple (App Store)
1. افتح مشروع iOS في **Xcode**:
   ```bash
   npx cap open ios
   ```
2. في إعدادات التطبيق داخل Xcode:
   - تأكد من أن اسم التطبيق الظاهر هو **ترجمان للعربي** والمعرّف هو `app.tarjuman.alarabi` (أو معرّفك الخاص).
   - أضف أذونات الكاميرا والميكروفون في `Info.plist`:
     - `NSMicrophoneUsageDescription`: لاستخدام الترجمة الصوتية ومكالمة «ترجمان الذكي».
     - `NSCameraUsageDescription`: لتصوير المستندات وترجمتها.
   - أضف أيقونة التطبيق الجاهزة من `public/pwa-512x512.png` (أو نسخة 1024×1024).
   - فعّل **In-App Purchases** لباقتي الاشتراك (8 يورو الأساسية و 15 يورو بلس) عبر StoreKit أو RevenueCat.
3. اختر **Product → Archive** ثم ارفع النسخة إلى **App Store Connect** وأرسلها للمراجعة.

---

## الخطوة 5: النشر على متجر Google Play
1. افتح مشروع Android في **Android Studio**:
   ```bash
   npx cap open android
   ```
2. تأكد من وجود أذونات `RECORD_AUDIO` و `CAMERA` و `INTERNET` في `AndroidManifest.xml`.
3. فعّل **Google Play Billing** لباقتي الاشتراك (8 يورو و 15 يورو).
4. اختر **Build → Generate Signed Bundle / APK (AAB)** وارفع ملف `.aab` في **Google Play Console**.

---

## ملاحظة مهمة للاستخدام الفوري اليوم
حتى قبل إتمام مراجعة المتاجر، يمكن لأي مستخدم فتح التطبيق من متصفح الهاتف (Safari أو Chrome) والضغط على **«تثبيت التطبيق على الهاتف»** ليظهر مباشرة على الشاشة الرئيسية بأيقونة **ترجمان للعربي** ويعمل بملء الشاشة مثل التطبيقات الأصلية.
