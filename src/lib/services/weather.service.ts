import { resolveCityCoords } from "@/lib/domain/types";

export interface WeatherContext {
  city: string;
  temperatureC: number;
  condition: "rainy" | "hot" | "cool" | "pleasant";
  summary: string;
  source: "open-meteo" | "fallback";
}

interface CachedWeather {
  value: WeatherContext;
  expiresAt: number;
}

const WEATHER_TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, CachedWeather>();

function classifyWmo(code: number, tempC: number): {
  condition: WeatherContext["condition"];
  label: string;
} {
  if (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 95 && code <= 99)
  ) {
    return { condition: "rainy", label: "Rainy" };
  }
  if (tempC >= 31) return { condition: "hot", label: "Warm" };
  if (tempC <= 21) return { condition: "cool", label: "Cool breeze" };
  if (code >= 1 && code <= 3) return { condition: "pleasant", label: "Partly cloudy" };
  return { condition: "pleasant", label: "Clear" };
}

export async function getCityWeather(
  city: string,
  lat?: number,
  lng?: number,
): Promise<WeatherContext> {
  const key = city.trim().toLowerCase();
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const coords = resolveCityCoords(city);
  const targetLat = lat ?? coords.lat;
  const targetLng = lng ?? coords.lng;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${targetLat}&longitude=${targetLng}&current=temperature_2m,weather_code`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const temp = Math.round(data.current?.temperature_2m ?? 26);
    const code = Number(data.current?.weather_code ?? 0);
    const { condition, label } = classifyWmo(code, temp);
    const value: WeatherContext = {
      city,
      temperatureC: temp,
      condition,
      summary: `${temp}°C · ${label} in ${city}`,
      source: "open-meteo",
    };
    cache.set(key, { value, expiresAt: Date.now() + WEATHER_TTL_MS });
    return value;
  } catch {
    const fallback: WeatherContext = {
      city,
      temperatureC: 26,
      condition: "pleasant",
      summary: `26°C · Pleasant in ${city}`,
      source: "fallback",
    };
    cache.set(key, { value: fallback, expiresAt: Date.now() + 60_000 });
    return fallback;
  }
}

export function getWeatherSuggestionChip(weather: WeatherContext): {
  label: string;
  prompt: string;
  kind: "weather";
} {
  switch (weather.condition) {
    case "rainy":
      return {
        label: `Rainy craving (${weather.temperatureC}°C)`,
        prompt: "It's rainy outside — order hot spicy street food or crispy pakoras under ₹300",
        kind: "weather",
      };
    case "hot":
      return {
        label: `Beat the heat (${weather.temperatureC}°C)`,
        prompt: "It's warm today — suggest a light healthy bowl or cool dessert under ₹300",
        kind: "weather",
      };
    case "cool":
      return {
        label: `Cozy comfort (${weather.temperatureC}°C)`,
        prompt: "It's cool right now — find hot comforting North Indian or biryani under ₹350",
        kind: "weather",
      };
    default:
      return {
        label: `${weather.temperatureC}°C in ${weather.city}`,
        prompt: "Suggest a popular top-rated dish near me under ₹300",
        kind: "weather",
      };
  }
}
