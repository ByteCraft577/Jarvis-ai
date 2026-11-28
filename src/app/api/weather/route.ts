import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const WEATHER_CODES: Record<number, string> = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Rime fog", 51: "Light drizzle", 53: "Drizzle",
  55: "Dense drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 80: "Rain showers",
  81: "Rain showers", 82: "Violent rain showers", 95: "Thunderstorm",
  96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
};

/** GET ?city= — live weather for the HUD widget (Open-Meteo, keyless). */
export async function GET(req: Request) {
  try {
    const city =
      new URL(req.url).searchParams.get("city")?.trim() || "Mumbai";
    const geo = (await (
      await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          city
        )}&count=1&language=en&format=json`,
        { signal: AbortSignal.timeout(10_000), cache: "no-store" }
      )
    ).json()) as any;
    const place = geo?.results?.[0];
    if (!place) {
      return NextResponse.json(
        { ok: false, error: `Location "${city}" not found.` },
        { status: 404 }
      );
    }
    const wx = (await (
      await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
          `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`,
        { signal: AbortSignal.timeout(10_000), cache: "no-store" }
      )
    ).json()) as any;
    return NextResponse.json({
      ok: true,
      city: place.name,
      country: place.country || "",
      temp: Math.round(wx.current.temperature_2m),
      condition: WEATHER_CODES[wx.current.weather_code] || "Unknown",
      humidity: wx.current.relative_humidity_2m,
      wind: Math.round(wx.current.wind_speed_10m),
    });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: (e as Error).message },
      { status: 500 }
    );
  }
}
