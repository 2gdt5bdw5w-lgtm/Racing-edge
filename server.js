require("dotenv").config();
const express = require("express");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const API = "https://api.sportstatsapi.com/api/v1";

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));
app.use("/api/", rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false
}));

app.use(express.static(path.join(__dirname, "public")));

app.get("/", (_req, res) =>
  res.sendFile(path.join(__dirname, "index.html"))
);
app.get("/styles.css", (_req, res) =>
  res.sendFile(path.join(__dirname, "styles.css"))
);
app.get("/app.js", (_req, res) =>
  res.sendFile(path.join(__dirname, "app.js"))
);

function apiReady() {
  return Boolean(process.env.SPORTSTATS_KEY);
}

function getDate(day) {
  const date = new Date();
  if (day === "tomorrow") date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

async function getRaces(date, region) {
  async function request(endpoint) {
    const url = new URL(API + endpoint);
    url.searchParams.set("date", date);
    url.searchParams.set("region", region);
    url.searchParams.set(
  "limit",
  endpoint.endsWith("/runners") ? "1000" : "100"
);

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${process.env.SPORTSTATS_KEY}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(25000)
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `SportStatsAPI returned ${response.status}: ${detail.slice(0, 200)}`
      );
    }

    const result = await response.json();
    if (result.success === false) {
      throw new Error("SportStatsAPI could not return the data.");
    }
    return result.data || [];
  }

 const results = await Promise.all(
  races.map(async race => {
    const response = await fetch(
      `${API}/horse-racing/races/${race.id}/runners`,
      {
        headers: {
          Authorization: `Bearer ${process.env.SPORTSTATS_KEY}`,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(25000)
      }
    );

    if (!response.ok) {
      throw new Error(`Could not load runners for race ${race.id}`);
    }

    const result = await response.json();

    return {
      ...race,
      runners: result.data || []
    };
  })
);

return results;

  return races.map(race => ({
    ...race,
    runners: runnersByRace[String(race.id)] || race.runners || []
  }));
}

function getName(value) {
  if (typeof value === "string") return value;
  return value?.name || "";
}

function getForm(value) {
  if (typeof value === "string") return value;
  if (typeof value?.form === "string") return value.form;
  return "";
}

function transformRace(race, region) {
  const meeting = race.meeting || {};

  const runners = (race.runners || []).map(runner => ({
    horse: runner.horse_name || "Unknown",
    number: runner.number ?? "",
    form: getForm(runner.recent_form),
    ofr: runner.rating ?? "",
    jockey: getName(runner.jockey),
    trainer: getName(runner.trainer),
    status: runner.status || ""
  }));

  return {
    course: meeting.name || "Unknown course",
    off_time: race.start_time || race.start_utc || "",
    race_name: race.race_name || "",
    type: race.race_type?.label || race.race_type?.kind || "",
    distance_round: race.distance || "",
    going: meeting.going || "",
    region: region === "uk" ? "UK" : "Ireland",
    runners
  };
}

function addIndicativeScores(race) {
  const runners = (race.runners || []).filter(
    runner => !/non.?runner|withdrawn/i.test(runner.status)
  );

  const ratings = runners.map(runner => {
    const rating = Number(runner.ofr);
    return Number.isFinite(rating) ? rating : 0;
  });

  if (!runners.length) return race;

  const max = Math.max(...ratings);
  const weights = ratings.map(rating => Math.exp((rating - max) / 10));
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  return {
    ...race,
    runners: runners.map((runner, index) => ({
      ...runner,
      _indicativeWin: total
        ? Math.round((weights[index] / total) * 1000) / 10
        : null,
      _indicativePlace: null
    }))
  };
}

app.get("/api/status", (_req, res) => {
  res.json({
    configured: apiReady(),
    provider: "SportStatsAPI",
    tier: "Free",
    capabilities: {
      racecards: "Today's and upcoming racecards",
      regions: ["UK", "Ireland"],
      averageOdds: false
    }
  });
});

app.get("/api/racecards", async (req, res) => {
  if (!apiReady()) {
    return res.status(503).json({
      message: "SportStatsAPI key has not been configured in Render."
    });
  }

  const region = String(req.query.region || "both").toLowerCase();
  const day = String(req.query.day || "today").toLowerCase();

  if (!["uk", "ire", "both"].includes(region)) {
    return res.status(400).json({ message: "Invalid region selected." });
  }

  if (!["today", "tomorrow"].includes(day)) {
    return res.status(400).json({ message: "Choose today or tomorrow." });
  }

  const date = getDate(day);
  const regions = region === "both"
    ? ["uk", "ie"]
    : [region === "ire" ? "ie" : "uk"];

  try {
    const races = [];

    for (let i = 0; i < regions.length; i++) {
      if (i > 0) {
        await new Promise(resolve => setTimeout(resolve, 1200));
      }

      const regionRaces = await getRaces(date, regions[i]);
      races.push(
        ...regionRaces.map(race =>
          addIndicativeScores(transformRace(race, regions[i]))
        )
      );
    }

    res.json({
      date,
      races,
      updatedAt: new Date().toISOString(),
      dataNotes: [
        "Racecard data supplied by SportStatsAPI.",
        "Average bookmaker odds are not included in the free feed.",
        "Indicative win percentages are rough comparisons based on official ratings, not proven predictions.",
        "Place estimates are not available."
      ]
    });
  } catch (error) {
    console.error(error.message);
    res.status(502).json({
      message: "Unable to retrieve racecards: " + error.message
    });
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`Racing Edge running on port ${port}`);
});
