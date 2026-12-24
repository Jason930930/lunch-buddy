// The moment we are deciding in: when, where, and the weather.
import { localDate, meters, TIMEZONE } from "./places.js";

const AREA_RADIUS_M = 3000;
const WEATHER_TIMEOUT_MS = 3000;

async function readWeather(fetchFn, { lat, lon }) {
  try {
    // Two decimals (about 1 km) is enough for weather and keeps the exact place private.
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=temperature_2m,precipitation`;
    const reply = await fetchFn(url, { signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS) });
    if (!reply.ok) return { rain: null, temp: null };
    const { temperature_2m: temp, precipitation } = (await reply.json()).current;
    return {
      rain: Number.isFinite(precipitation) ? precipitation > 0 : null,
      temp: Number.isFinite(temp) ? temp : null,
    };
  } catch {
    return { rain: null, temp: null };
  }
}

/** 12:15 today on the area's clock, so a demo always happens at lunch. */
function demoTime(now, timezone) {
  const noon = new Date(`${localDate(now, timezone)}T12:15:00Z`);
  const shown = new Date(noon.toLocaleString("en-US", { timeZone: timezone }) + " UTC");
  return new Date(noon.getTime() - (shown.getTime() - noon.getTime()));
}

/**
 * :param demoReason: Set it to stay in demo mode without asking where the visitor is.
 */
export async function getContext({ geo, fetchFn, now, area, demoReason = null }) {
  const timezone = area.timezone ?? TIMEZONE;
  let place = null;
  if (!demoReason) {
    try {
      place = await geo();
      if (meters(place, area) > AREA_RADIUS_M) demoReason = "outside_area";
    } catch {
      demoReason = "denied";
    }
  }
  const demo = demoReason !== null;
  const where = demo ? area : place;
  const weather = await readWeather(fetchFn, where);
  return { now: demo ? demoTime(now, timezone) : now, lat: where.lat, lon: where.lon, timezone, ...weather, demo, demoReason };
}
