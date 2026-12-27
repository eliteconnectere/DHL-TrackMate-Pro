import { geocodeAddress } from "./geocode.functions";

export interface GeocodeResult {
  display_name: string;
  lat: number;
  lng: number;
}

/**
 * Address lookup for every user, resolved on the server via OpenStreetMap
 * (Nominatim). Calling it from the server rather than the browser avoids mobile
 * networks that rate-limit or block it.
 */
export async function geocode(query: string): Promise<GeocodeResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  try {
    const res = await geocodeAddress({ data: { query: trimmed } });
    if (res.results.length === 0 && res.error) throw new Error(res.error);
    return res.results;
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new Error("Location search failed. Please try a more specific address.");
  }
}
