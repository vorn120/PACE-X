# PACE X v5 — iOS & Android mobile starter

PACE X v5 is a React Native + Expo mobile prototype with a premium dark / gold design.

## Included in this starter

- Native iOS and Android app structure
- Home dashboard and local activity feed
- GPS activity recording for outdoor running, walking, cycling and hiking
- Route map and distance / duration / pace / miles
- Sports selector
- Local activity history and personal profile
- Medal cabinet and streak overview UI
- Challenge cards
- Club directory with local join/leave state
- Community feed, likes and local follow state
- Leaderboard preview
- Group chat UI preview
- Notifications permission request and local notification list
- Privacy settings and hide-route preference
- Smartwatch / health integration placeholder
- Route discovery and weather integration placeholders

## Important prototype limits

This is a mobile app starter, not a production social network yet.

- Profile, activities, likes, follows, clubs and settings are stored on the device with AsyncStorage.
- There is no real secure login or password storage. Do not use this prototype to store passwords or sensitive personal information.
- Different phones do not share accounts, posts, messages or club membership yet. A secure backend, authentication provider, database, access rules and moderation tools are required.
- Feed profiles, leaderboard scores and challenge progress are sample/demo data.
- Weather and public route discovery need a weather / route data service.
- Messaging currently demonstrates local UI only; real-time chat needs a backend.
- Smartwatch and Apple Health / Android Health Connect support need additional native integration.
- Google Maps API keys must be added for the native map provider where required. The live route map is shown only after GPS recording begins.
- GPS accuracy depends on device, permissions, network and surroundings. Always follow local safety rules.

## Run on Mac with VS Code

1. Install Node.js LTS and VS Code.
2. Extract the ZIP and open `PACE_X_v5_Mobile` in VS Code.
3. In the VS Code terminal, run:

   ```bash
   npm install
   npx expo install --fix
   npx expo start
   ```

4. Install **Expo Go** on your iPhone or Android phone and scan the QR code for a quick development preview.
5. For native builds, use an EAS Build workflow after testing and configuring app identifiers and credentials.

## Google Maps configuration

Open `app.json` and replace `ADD_YOUR_GOOGLE_MAPS_ANDROID_API_KEY` with your own Android Maps SDK key. Configure the iOS Maps SDK key through the relevant native build configuration before shipping. Keep API keys restricted by app identifier and platform.

## Suggested production architecture

- Authentication: managed auth (for example, Firebase Auth or Supabase Auth)
- Database: PostgreSQL / Firestore with per-user access rules
- Storage: profile photos and activity images
- Realtime: chat, likes, follows, club updates and notifications
- Server-side validation: medal awards, leaderboards and challenge completion
- Privacy: private profiles, route privacy zones, blocking, reporting and account deletion

## Project structure

```text
PACE_X_v5_Mobile/
  App.js
  app.json
  package.json
  README.md
  src/
    data.js
    storage.js
```
