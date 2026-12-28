# Money Planner

A household budget app for the phone. Each income is split across your budget: percentages of all income first (tithe), then fixed bills such as rent, then the rest by percentage. Works in dollars and naira, and offline.

This repository holds only the app. Your amounts, names and email addresses are never stored here. Don't add backup files to it.

## Try it
Serve the folder over HTTPS (GitHub Pages works). With `config.js` empty, the app runs in **trial mode** and keeps entries on that one device.

## Share one budget between two phones
1. **Firebase project.** At https://console.firebase.google.com create a project on the free Spark plan. Analytics is not needed.
2. **Web app settings.** Project settings, Your apps, Web. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `config.js`.
3. **Sign-in.** Authentication, Sign-in method: turn on Google. Then Settings, Authorized domains: add the domain the app is served from, such as `yourname.github.io`.
4. **Database.** Create a Firestore database in production mode. Pick a region near you; it can't be changed later.
5. **Rules.** Paste `firestore.rules` into the Firestore Rules tab, replace the two example addresses with the real Google accounts in lower case, and publish. Do this in the console only.

The Firebase web settings are identifiers, not passwords. The rules are what keep everyone else out.

## Install without the browser badge
- **Android, Chrome:** menu, Add to Home screen, **Install** (not Create shortcut).
- **iPhone, Safari:** Share, Add to Home Screen.

## Files
| File | What it does |
|---|---|
| `index.html` | The whole interface |
| `tools.js` | Bills and repeats, savings goals, Uber earnings, giving record, month review, receipt photos |
| `store.js` | Saving: on the device in trial mode, Firestore once configured |
| `config.js` | Firebase web settings |
| `firestore.rules` | Who may read and write |
| `sw.js` | Opens the app offline. Raise `VERSION` with each release |
| `firebase.js` | Firebase SDK, bundled |

Rebuild `firebase.js` with `npm i firebase esbuild`, an entry file re-exporting the functions `store.js` uses, and `npx esbuild in.js --bundle --format=esm --minify --outfile=firebase.js`.
