<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/da4c7e51-6120-4172-9eaa-7ee3815a24ea

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Build An Android APK

This project now includes a Capacitor Android wrapper, so you can package the Vite app as an APK.

1. Build and sync the web app into Android:
   `npm run android:prepare`
2. Install Android Studio and Android SDK if they are not already installed.
3. Use JDK 17 or newer for the Android build.
4. Open the Android project:
   `npm run android:open`
5. In Android Studio, wait for Gradle sync to finish, then choose:
   `Build > Build Bundle(s) / APK(s) > Build APK(s)`

For a debug APK, Android Studio will usually place it here:
`android/app/build/outputs/apk/debug/app-debug.apk`
