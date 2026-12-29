require("dotenv").config();
const express = require("express");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }));
app.use(express.static(path.join(__dirname, "public")));
app.get("/", (_req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/styles.css", (_req, res) => res.sendFile(path.join(__dirname, "styles.css")));
app.get("/app.js", (_req, res) => res.sendFile(path.join(__dirname, "app.js")));
const API = "https://api.theracingapi.com/v1";
const validRegions = new Set(["gb", "ire"]);

function apiReady() {
  return Boolean(process.env.RACING_API_USERNAME && process.env.RACING_API_PASSWORD);
}

async function racingApi(endpoint, params = {}) {
  const url = new URL(API + endpoint);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
  }
  const auth = Buffer.from(`${process.env.RACING_API_USERNAME}:${process.env.RACING_API_PASSWORD}`).toString("base64");
  const response = await fetch(url, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) {
    const detail = await response.text();
    const error = new Error(`Racing data provider returned ${response.status}: ${detail.slice(0, 250)}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function ukDate(date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function dateOffset(day) {
  const d = new Date();
  if (day === "tomorrow") d.setDate(d.getDate() + 1);
  return ukDate(d);
}

// Transparent, deliberately conservative first-pass score.
// This is NOT a trained or validated betting model; probabilities are
// only indicative until a properly licensed historical dataset is added.
function formScore(form) {
  if (!form || typeof form !== "string") return 0;
  const chars = form.toUpperCase().replace(/[^0-9PUF]/g, "").slice(-5);
  if (!chars) return 0;
  const points = { "1": 5, "2": 3.2, "3": 2.1, "4": 1.2, "5": 0.5, "6": 0.1, "7": -0.5, "8": -0.8, "9": -1, "0": -1.2, "P": -2, "U": -2, "F": -2 };
  return [...chars].reduce((sum, c, i) => sum + (points[c] ?? 0) * (0.75 + i * 0.12), 0);
}
function num(v) {
  const n = Number(String(v ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : null;
}
function scoreRunner(r) {
  const ofr = num(r.ofr);
  const days = num(r.last_run);
  // Ratings are relative within a race; missing values are ignored.
  return formScore(r.form) + (ofr === null ? 0 : ofr / 35) +
    (days === null ? 0 : days <= 35 ? 0.6 : days > 180 ? -0.8 : 0);
}
function addIndicativeProbabilities(race) {
  const runners = (race.runners || []).filter(r => !/non.?runner|withdrawn/i.test(r.status || ""));
  if (!runners.length) return race;
  const scores = runners.map(scoreRunner);
  const max = Math.max(...scores);
  const raw = scores.map(s => Math.exp((s - max) / 2.7));
  const total = raw.reduce((a, b) => a + b, 0);
  const win = raw.map(v => v / total);
  const nPlaces = runners.length <= 4 ? 2 : runners.length <= 7 ? 2 : 3;
  // Harville approximation from the indicative win distribution.
  const place = win.map((p, i) => {
    let pPlace = p;
    for (let k = 1; k < nPlaces; k++) {
      let next = 0;
      for (let j = 0; j < win.length; j++) {
        if (j === i || win[j] >= 1) continue;
        next += win[j] * (p / Math.max(1e-9, 1 - win[j]));
      }
      pPlace = Math.min(1, pPlace + next);
      break;
    }
    return Math.min(0.99, pPlace);
  });
  return {
    ...race,
    _placesAssumed: nPlaces,
    runners: runners.map((r, i) => ({
      ...r,
      _indicativeWin: Math.round(win[i] * 1000) / 10,
      _indicativePlace: Math.round(place[i] * 1000) / 10,
      _score: Math.round(scores[i] * 100) / 100
    }))
  };
}

app.get("/api/status", (_req, res) => {
  res.json({
    configured: apiReady(),
    provider: "The Racing API",
    tier: "Free",
    capabilities: {
      racecards: "Today and tomorrow, basic fields",
      regions: ["UK", "Ireland"],
      averageOdds: false,
      historicalFormDatabase: false
    }
  });
});

app.get("/api/racecards", async (req, res) => {
  if (!apiReady()) return res.status(503).json({
    error: "Data connection not configured",
    message: "Add your free The Racing API username and password to the server environment."
  });

  const region = String(req.query.region || "both").toLowerCase();
  const day = String(req.query.day || "today").toLowerCase();
  if (!["uk", "ire", "both"].includes(region)) return res.status(400).json({ error: "Invalid region" });
  if (!["today", "tomorrow"].includes(day)) return res.status(400).json({
    error: "Free data plan limitation",
    message: "The free provider endpoint currently supports today and tomorrow only. Historical and arbitrary future dates need another authorised feed or a paid tier."
  });

  const regions = region === "both" ? ["gb", "ire"] : [region === "uk" ? "gb" : "ire"];
  try {
    const responses = [];
    // Free plan is limited to one request per second; sequential calls respect that.
    for (const code of regions) {
      if (responses.length) await new Promise(r => setTimeout(r, 1100));
      const data = await racingApi("/racecards/free", { day, region_codes: code, limit: 500 });
      responses.push(...(data.racecards || []));
    }
    const races = responses.map(addIndicativeProbabilities);
    res.json({
      requestedDay: day,
      date: dateOffset(day),
      region,
      races,
      dataNotes: [
        "Free feed supplies basic racecard fields only.",
        "Average bookmaker odds are unavailable on this free feed and are not fabricated.",
        "Win/place figures are uncalibrated indicative estimates based on limited card data, not validated predictions.",
        "Place terms are approximated; actual bookmaker place terms can differ."
      ],
      updatedAt: new Date().toISOString()
    });
  } catch (e) {
    console.error(e.message);
    res.status(e.status || 502).json({ error: "Unable to retrieve racecards", message: e.message });
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Racing Edge running on http://localhost:${port}`));
