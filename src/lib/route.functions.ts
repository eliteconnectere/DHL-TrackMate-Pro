import { createServerFn } from "@tanstack/react-start";
import { haversineMeters, simplifyPoints, type LatLngPoint } from "./route.server";

export type RouteMode = "road" | "flight";

export interface ShipmentRoutePath {
  mode: RouteMode;
  points: LatLngPoint[];
  reason?: string;
}

interface RouteInput {
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
}

/**
 * Resolves the real transport path between two coordinates.
 * Returns a road polyline when a drivable connection exists; otherwise
 * returns mode "flight" with no points so the client draws a geodesic arc.
 */
export const getShipmentRoute = createServerFn({ method: "POST" })
  .inputValidator((data: RouteInput) => {
    const nums = [data?.fromLat, data?.fromLng, data?.toLat, data?.toLng];
    if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) {
      throw new Error("Invalid coordinates");
    }
    if (Math.abs(data.fromLat) > 90 || Math.abs(data.toLat) > 90) throw new Error("Invalid latitude");
    if (Math.abs(data.fromLng) > 180 || Math.abs(data.toLng) > 180) throw new Error("Invalid longitude");
    return {
      fromLat: data.fromLat,
      fromLng: data.fromLng,
      toLat: data.toLat,
      toLng: data.toLng,
    };
  })
  .handler(async ({ data }): Promise<ShipmentRoutePath> => {
    // Free road routing from OpenStreetMap data (OSRM) — no API key or billing needed.
    const url =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${data.fromLng},${data.fromLat};${data.toLng},${data.toLat}` +
      `?overview=full&geometries=geojson&steps=true`;

    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "dhl-trackmate/1.0 (shipment tracking)" },
      });
      if (!res.ok) {
        console.error(`OSRM route failed [${res.status}]: ${await res.text()}`);
        return { mode: "flight", points: [], reason: `osrm-${res.status}` };
      }

      const json = (await res.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          geometry?: { coordinates?: [number, number][] };
          legs?: Array<{ steps?: Array<{ mode?: string }> }>;
        }>;
      };
      const route = json.code === "Ok" ? json.routes?.[0] : undefined;
      const coords = route?.geometry?.coordinates;
      // No drivable connection (e.g. across an ocean).
      if (!route || !coords || coords.length < 2) {
        return { mode: "flight", points: [], reason: "no-road-route" };
      }

      // A route that needs a ferry means the points aren't connected by land.
      const usesFerry = route.legs?.some((leg) => leg.steps?.some((step) => step.mode === "ferry"));
      if (usesFerry) return { mode: "flight", points: [], reason: "ferry-required" };

      // Absurd detour ratio => no sensible land connection, fly instead.
      const straight = haversineMeters(data.fromLat, data.fromLng, data.toLat, data.toLng);
      const roadMeters = route.distance ?? 0;
      if (straight > 1000 && roadMeters > straight * 4) {
        return { mode: "flight", points: [], reason: "detour-ratio" };
      }

      const points = simplifyPoints(coords.map(([lng, lat]) => ({ lat, lng })));
      if (points.length < 2) return { mode: "flight", points: [], reason: "empty-road-route" };
      return { mode: "road", points };
    } catch (error) {
      console.error("OSRM route request error", error);
      return { mode: "flight", points: [], reason: "route-error" };
    }
  });
