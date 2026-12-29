# Racing Edge — first working starter

A mobile-friendly, public-facing web app starter for UK and Irish racecards.

## Important data limitations (free tier)

This starter uses **The Racing API** free plan:
- `/v1/racecards/free` provides basic racecards for **today and tomorrow**.
- It supports `gb` and `ire` region filters.
- The free plan does **not** provide bookmaker odds, historical horse-form endpoints, or the full advanced ratings set.
- Therefore average odds are explicitly displayed as unavailable. No odds are guessed or scraped.
- The app's win/place percentages are a transparent first-pass heuristic from the limited card fields. They are **not calibrated, back-tested or suitable as a proven betting edge**.

The free API's own docs and plan endpoints:
- https://www.theracingapi.com/documentation
- https://www.theracingapi.com/

The Racing API credentials are server-side only. Never put them in `public/app.js` or browser code.

## Run locally

Requires Node.js 20+.

```bash
npm install
cp .env.example .env
```

Create a free account with The Racing API, then add the API username and password to `.env`:

```env
RACING_API_USERNAME=your_username
RACING_API_PASSWORD=your_password
PORT=3000
```

Start:

```bash
npm start
```

Open http://localhost:3000

## Deploy publicly

Deploy this Node app to a Node-compatible host (for example Render, Railway, Fly.io or another host you trust). Set `RACING_API_USERNAME` and `RACING_API_PASSWORD` as **server environment secrets** in the host dashboard. Do not commit `.env`.

Before opening the site to the public:
1. Add persistent caching (so all visitors share one upstream refresh rather than consuming the free API quota).
2. Add authentication or stronger abuse protection if needed.
3. Confirm The Racing API's terms permit your intended public display and traffic volume.
4. Add privacy, terms, responsible-gambling and data attribution pages.
5. Confirm the licence for any additional odds, historical form or ratings provider.

The starter includes basic IP rate limiting but is not a fully hardened public production service.

## Roadmap for accurate probabilities

1. Obtain a licensed historical dataset with UK **and Republic of Ireland** coverage.
2. Store pre-race features and outcomes in a database, with strict timestamp cut-offs to prevent data leakage.
3. Build separate Flat, all-weather and jumps models.
4. Use time-based out-of-sample validation and probability calibration (Brier score / log loss).
5. Derive place probabilities using field size and actual place terms; validate them separately.
6. Add average odds only from a provider whose API and licence permit public display.
7. Store every prediction before the off and publish long-run ROI, strike rate, calibration and sample size.

## Current interface features

- UK / Ireland / Both toggle
- Today / Tomorrow selector
- Racecard list and runner tables
- Indicative win/place estimates
- Average odds shown honestly as unavailable on free data
- Server-side API credentials and basic request rate limiting
