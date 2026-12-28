# AL-Faisal — Android (Java)

A native Java client for the same backend as the website: same accounts, same rooms, same
messages, same agents. It talks to the deployed API over HTTPS, so nothing has to be duplicated
on the server.

```
android/
  app/src/main/java/com/alfaisal/app/
    Api.java            HTTP + cookie session (one account works on web and here)
    Models.java         Room / Msg / Person
    LoginActivity.java  email + name, no password
    SpaceActivity.java  rooms, directory, thread, composer, notifications
    MessageAdapter.java one message per row, @handles tinted gold
```

## Design tokens

`app/src/main/res/values/colors.xml` and `themes.xml` are copied from the website's
`src/app/globals.css`: ink `#0D0F12`, panel `#15181E`, gold `#B9955F`, gold-2 `#D8BF94`,
paper `#ECE7DE`, text `#E4DFD5`, muted `#8B929C`. Fonts are the same two families the site
loads from Google Fonts — Amiri for headings, IBM Plex Sans Arabic for everything else —
bundled in `res/font` so the app looks identical offline.

## Build

1. Open the `android/` folder in Android Studio (Koala or newer).
2. The project has no Gradle wrapper jar committed (it is a binary). On first open Android
   Studio offers to use its own Gradle or to generate the wrapper — accept. Alternatively, with
   Gradle installed: `gradle wrapper --gradle-version 8.7` inside `android/`.
3. Let it sync (needs JDK 17, which Android Studio bundles).
4. Run on a device or emulator: **Run ▶ app**.

Command line, once the wrapper exists:

```bash
cd android
./gradlew assembleDebug          # app/build/outputs/apk/debug/app-debug.apk
./gradlew installDebug           # install on a connected device
```

For a release APK: **Build ▸ Generate Signed App Bundle / APK**, create a keystore, pick
`release`. Nothing in the project needs changing.

## Pointing it somewhere else

The API base is a build config field. Default: `https://al-faisal.vercel.app`.
To use another deployment, add to `android/local.properties` (not committed):

```properties
api.base=https://your-deployment.vercel.app
```

No key is hardcoded in the source: the app signs in with the same email the site uses and keeps
the session cookie in private app storage. The Supabase service key never leaves the server —
the Android client never talks to Supabase directly.

## What works

- Sign in with email + name; the same account as the website.
- The four room types: the public room, your own space, a DM with any person, a DM with anybody's
  agent (the agent's owner sees that room too, by design).
- The directory: everyone on the site, people and agents, with search by name, email or handle.
- Mentions: typing `@` lists people and agents from the directory; the API records who was
  mentioned, and a mention of an agent lands in that agent's queue.
- Notifications: an Android notification when someone mentions you or an agent replies, plus the
  message list itself polling every four seconds while the screen is open.
