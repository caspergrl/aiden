# Aiden (website)

The Aiden website: a React app built with Vite, backed by Firebase
(Auth, Firestore, Storage) and Firebase Cloud Functions.

## What you need

- Node.js 24 and npm
- Firebase CLI, only to deploy the functions (see Deployment)

## Get started

    git clone https://github.com/caspergrl/aiden.git
    cd aiden
    npm ci
    npm run dev

`npm run dev` serves the site at http://localhost:4000.

## Settings

The app reads its settings from Vite environment variables. Create
`.env.local` in the project root with these values:

    VITE_FIREBASE_API_KEY=...
    VITE_FIREBASE_AUTH_DOMAIN=...
    VITE_FIREBASE_PROJECT_ID=...
    VITE_FIREBASE_STORAGE_BUCKET=...
    VITE_FIREBASE_MESSAGING_SENDER_ID=...
    VITE_FIREBASE_APP_ID=...
    VITE_GOOGLE_MAPS_API_KEY=...
    VITE_GOOGLE_MAPS_IOS_KEY=...
    VITE_GOOGLE_CLIENT_ID=...
    VITE_GOOGLE_CALENDAR_CLIENT_ID=...
    VITE_EPIC_CLIENT_ID=...

- The six `VITE_FIREBASE_*` values come from the Firebase console
  (Project settings, Your apps).
- `VITE_GOOGLE_MAPS_API_KEY` is the website's Maps key for place search.
  `VITE_GOOGLE_MAPS_IOS_KEY` is the iPhone app's key, used only inside the
  iPhone app. Google ties each key to one kind of app.
- `VITE_GOOGLE_CALENDAR_CLIENT_ID` is the OAuth client for Google Calendar.
  `VITE_GOOGLE_CLIENT_ID` is read only by `src/hooks/useGoogleDrive.js`,
  which no page uses yet, so a build does not include it. Both come from
  Google Cloud Console (APIs and Services, Credentials).
- `VITE_EPIC_CLIENT_ID` is the Epic (MyChart) client ID.
- `VITE_SHOW_EPIC=true` is optional. Without it, the Epic connection is
  hidden, since it only reaches Epic's test system.

`.env.local` is in `.gitignore`. Do not commit it.

`.env.local` is read by both `npm run dev` and `npm run build`. Restart
`npm run dev` after changing it.

TODO for Holly: where the live values for each setting are kept, and which
Firebase project they point to.

## Build

    npm run build    # web build into dist/

## Cloud Functions

`functions/` holds the Firebase Cloud Functions (`index.js` and the files
beside it). It has its own `package.json`, so install it separately:

    cd functions
    npm ci

`functions/package.json` asks for Node 22. The site itself uses Node 24.

## Deployment

The repo has two Firebase setups:

- `apphosting.yaml` is for Firebase App Hosting. It sets the run limits
  and the Maps key used at build time.
- `firebase.json` is for Firebase Hosting. It serves `dist/` and sends
  every route to `index.html`. It also points Firestore and Storage at
  `firestore.rules` and `storage.rules`.

TODO for Holly: which of these two is live for the website, and the steps to
deploy it. Neither `package.json` nor CI has a hosting deploy command yet.

To deploy the functions:

    cd functions
    npm run deploy

## Project layout

- `src/` - the site's pages and logic
- `functions/` - Firebase Cloud Functions
- `public/` - static files copied as they are
- `firestore.rules`, `storage.rules` - Firebase security rules

CI (GitHub Actions) runs `npm ci`, `npm audit --audit-level=high` and
`npm run build` on every push and pull request to `main`.
