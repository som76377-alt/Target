# Target

A lightweight, offline-ready JEE/NEET preparation workspace.

## Stack

- React + TypeScript + Vite
- Custom responsive CSS and Lucide icons
- Progressive Web App support with Workbox
- Vitest for deterministic timer tests
- Local-first session persistence; no backend required for core tools

## Current foundation

- India Standard Time live clock
- Focus timer with 15 / 25 / 45 / 60 minute presets
- Stopwatch with pause, resume, reset and save
- Subject selection and question counter
- Local session history and study-time totals
- PWA service-worker setup for offline app shell

## Development

```sh
npm install
npm run dev
npm test
npm run build
```

All timer controls work without a network connection. Session data is stored in browser local storage on the current device. Cross-device sync, accounts and cloud backup are not part of this foundation yet.
