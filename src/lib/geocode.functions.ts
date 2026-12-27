import { createServerFn } from "@tanstack/react-start";

export interface GeocodeHit {
  display_name: string;
  lat: number;
  lng: number;
}

export interface GeocodeResponse {
  results: GeocodeHit[];
  provider: "nominatim" | "none";
  error?: string;
}

async function nominatimGeocode(query: string): Promise<GeocodeHit[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "dhl-trackmate/1.0 (shipment tracking)" },
  });
  if (!res.ok) throw new Error(`Location search failed (${res.status})`);
  const data = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  return data
    .map((d) => ({ display_name: d.display_name, lat: parseFloat(d.lat), lng: parseFloat(d.lon) }))
    .filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lng));
}

/**
 * Server-side address lookup using OpenStreetMap (Nominatim) — free, no API key.
 * Runs from the server so results don't depend on the phone or carrier network.
 */
export const geocodeAddress = createServerFn({ method: "POST" })
  .inputValidator((data: { query: string }) => ({ query: String(data?.query ?? "") }))
  .handler(async ({ data }): Promise<GeocodeResponse> => {
    const query = data.query.trim();
    if (!query) return { results: [], provider: "none" };

    try {
      const results = await nominatimGeocode(query);
      console.log(`[geocode] nominatim "${query}" -> ${results.length} result(s)`);
      return { results, provider: results.length ? "nominatim" : "none" };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Location search failed";
      console.error(`[geocode] nominatim failed for "${query}": ${message}`);
      return { results: [], provider: "none", error: message };
    }
  });
