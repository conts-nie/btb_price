import { describe, expect, it } from "vitest";
import {
  getConfiguredGeocoder,
  getConfiguredTileProvider,
  getTileConfig,
  OSM_FALLBACK_TILE_URL,
  STADIA_LOCAL_SAT_URL,
  STADIA_LOCAL_STREET_URL,
} from "../mapTiles";

describe("mapTiles provider configuration", () => {
  it("uses MapTiler street and hybrid satellite tiles when VITE_MAPTILER_KEY is configured", () => {
    const env = { VITE_MAPTILER_KEY: "test-maptiler-key" };

    expect(getConfiguredTileProvider(env, "btbprice.example.com")).toBe("maptiler");

    const street = getTileConfig("street", env, "btbprice.example.com");
    expect(street.provider).toBe("maptiler");
    expect(street.url).toBe(
      "https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=test-maptiler-key"
    );
    expect(street.maxZoom).toBe(20);
    expect(street.attribution).toContain("MapTiler");
    expect(street.attribution).toContain("OpenStreetMap");
    expect(street.isUsingFallback).toBe(false);

    const sat = getTileConfig("satellite", env, "btbprice.example.com");
    expect(sat.provider).toBe("maptiler");
    expect(sat.url).toBe(
      "https://api.maptiler.com/maps/hybrid/256/{z}/{x}/{y}.jpg?key=test-maptiler-key"
    );
    expect(sat.maxZoom).toBe(20);
    expect(sat.attribution).toContain("MapTiler");
    expect(sat.attribution).toContain("OpenStreetMap");
    expect(sat.isUsingFallback).toBe(false);
  });

  it("uses Stadia Maps street and satellite tiles when VITE_STADIA_KEY is configured", () => {
    const env = { VITE_STADIA_KEY: "test-stadia-key" };

    expect(getConfiguredTileProvider(env, "btbprice.example.com")).toBe("stadia");

    const street = getTileConfig("street", env, "btbprice.example.com");
    expect(street.url).toContain("tiles.stadiamaps.com/tiles/osm_bright/");
    expect(street.url).toContain("api_key=test-stadia-key");
    expect(street.maxZoom).toBe(20);
    expect(street.attribution).toContain("Stadia Maps");
    expect(street.attribution).toContain("OpenStreetMap");

    const sat = getTileConfig("satellite", env, "btbprice.example.com");
    expect(sat.url).toContain("tiles.stadiamaps.com/tiles/alidade_satellite/");
    expect(sat.url).toContain("api_key=test-stadia-key");
    expect(sat.maxZoom).toBe(20);
    expect(sat.attribution).toContain("Stadia Maps");
    expect(sat.attribution).toContain("OpenStreetMap");
  });

  it("uses Geoapify street tiles and Geoapify geocoder when VITE_GEOAPIFY_KEY is configured", () => {
    const env = { VITE_GEOAPIFY_KEY: "test-geo-key" };

    expect(getConfiguredTileProvider(env, "btbprice.example.com")).toBe("geoapify");
    expect(getConfiguredGeocoder(env)).toBe("geoapify");

    const street = getTileConfig("street", env, "btbprice.example.com");
    expect(street.url).toBe(
      "https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=test-geo-key"
    );
    expect(street.maxZoom).toBe(20);
    expect(street.attribution).toContain("Geoapify");
    expect(street.attribution).toContain("OpenStreetMap");
  });

  it("respects explicit VITE_MAP_TILE_PROVIDER override when multiple keys are present", () => {
    const env = {
      VITE_MAPTILER_KEY: "mt-key",
      VITE_STADIA_KEY: "st-key",
      VITE_MAP_TILE_PROVIDER: "stadia",
    };

    expect(getConfiguredTileProvider(env, "btbprice.example.com")).toBe("stadia");
    expect(getTileConfig("street", env, "btbprice.example.com").provider).toBe("stadia");
  });

  it("uses Stadia Maps localhost dev tier without volunteer OSM tiles when running on localhost without keys", () => {
    const env = {};

    expect(getConfiguredTileProvider(env, "localhost")).toBe("stadia-local");
    expect(getConfiguredTileProvider(env, "127.0.0.1")).toBe("stadia-local");

    const street = getTileConfig("street", env, "localhost");
    expect(street.url).toBe(STADIA_LOCAL_STREET_URL);
    expect(street.maxZoom).toBe(20);
    expect(street.attribution).toContain("Stadia Maps");
    expect(street.attribution).toContain("OpenStreetMap");

    const sat = getTileConfig("satellite", env, "localhost");
    expect(sat.url).toBe(STADIA_LOCAL_SAT_URL);
    expect(sat.maxZoom).toBe(20);
    expect(sat.attribution).toContain("Stadia Maps");
  });

  it("falls back cleanly with proper attribution on non-localhost origins when no API key is configured", () => {
    const env = {};

    expect(getConfiguredTileProvider(env, "btbprice.example.com")).toBe("osm-fallback");
    expect(getConfiguredGeocoder(env)).toBe("nominatim");

    const street = getTileConfig("street", env, "btbprice.example.com");
    expect(street.url).toBe(OSM_FALLBACK_TILE_URL);
    expect(street.maxZoom).toBe(19);
    expect(street.attribution).toContain("OpenStreetMap");
    expect(street.isUsingFallback).toBe(true);

    const sat = getTileConfig("satellite", env, "btbprice.example.com");
    expect(sat.url).toContain("World_Imagery");
    expect(sat.maxZoom).toBe(18);
    expect(sat.attribution).toContain("Esri");
    expect(sat.attribution).toContain("OpenStreetMap");
  });
});
