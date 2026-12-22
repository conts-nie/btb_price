/**
 * Map tile provider configuration for React Leaflet.
 *
 * Reads API keys exclusively from Vite environment variables (never hardcoded):
 *   - VITE_MAPTILER_KEY   (MapTiler Streets v2 + Hybrid Satellite)
 *   - VITE_STADIA_KEY     (Stadia Maps OSM Bright + Alidade Satellite)
 *   - VITE_GEOAPIFY_KEY   (Geoapify OSM Bright street tiles)
 *   - VITE_MAP_TILE_PROVIDER (optional explicit override: maptiler | stadia | geoapify | osm)
 *
 * On localhost / 127.0.0.1 when no API key is configured yet, defaults to Stadia Maps'
 * officially permitted localhost development tier (OSM Bright + Alidade Satellite,
 * single tile layer each, maxZoom 20) so local development and demos do not hit
 * OpenStreetMap's volunteer tile.openstreetmap.org servers.
 */

export const OSM_FALLBACK_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const STADIA_LOCAL_STREET_URL =
  "https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}.png";
export const STADIA_LOCAL_SAT_URL =
  "https://tiles.stadiamaps.com/tiles/alidade_satellite/{z}/{x}/{y}.jpg";

const OSM_COPYRIGHT =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const STADIA_STREET_ATTRIBUTION =
  `&copy; <a href="https://stadiamaps.com/" target="_blank" rel="noreferrer">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">OpenMapTiles</a> ${OSM_COPYRIGHT}`;
const STADIA_SAT_ATTRIBUTION =
  `&copy; CNES, Distribution Airbus DS, &copy; Airbus DS, &copy; PlanetObserver (Contains Copernicus Data) &copy; <a href="https://stadiamaps.com/" target="_blank" rel="noreferrer">Stadia Maps</a> ${OSM_COPYRIGHT}`;

const ESRI_SATELLITE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_SATELLITE_ATTRIBUTION =
  `Tiles &copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a> &mdash; Source: Esri, Maxar, Earthstar Geographics | ${OSM_COPYRIGHT}`;

function readEnv(env, key) {
  const source = env ?? import.meta.env ?? {};
  return String(source[key] || "").trim();
}

export function isLocalhostOrigin(hostname) {
  const host =
    typeof hostname === "string"
      ? hostname
      : typeof window !== "undefined"
        ? window.location?.hostname || ""
        : "";
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export function getConfiguredTileProvider(env, hostname) {
  const explicit = readEnv(env, "VITE_MAP_TILE_PROVIDER").toLowerCase();
  const maptilerKey = readEnv(env, "VITE_MAPTILER_KEY");
  const stadiaKey = readEnv(env, "VITE_STADIA_KEY");
  const geoapifyKey = readEnv(env, "VITE_GEOAPIFY_KEY");

  if (explicit === "maptiler" && maptilerKey) return "maptiler";
  if (explicit === "stadia" && (stadiaKey || isLocalhostOrigin(hostname))) return "stadia";
  if (explicit === "geoapify" && geoapifyKey) return "geoapify";
  if (explicit === "osm") return "osm-fallback";

  if (maptilerKey) return "maptiler";
  if (stadiaKey) return "stadia";
  if (geoapifyKey) return "geoapify";
  if (isLocalhostOrigin(hostname)) return "stadia-local";
  return "osm-fallback";
}

export function getConfiguredGeocoder(env) {
  return readEnv(env, "VITE_GEOAPIFY_KEY") ? "geoapify" : "nominatim";
}

export function getTileConfig(layer = "street", env, hostname) {
  const mode = layer === "satellite" ? "satellite" : "street";
  const provider = getConfiguredTileProvider(env, hostname);
  const maptilerKey = readEnv(env, "VITE_MAPTILER_KEY");
  const stadiaKey = readEnv(env, "VITE_STADIA_KEY");
  const geoapifyKey = readEnv(env, "VITE_GEOAPIFY_KEY");

  if (mode === "satellite") {
    if (maptilerKey && (provider === "maptiler" || provider === "geoapify")) {
      return {
        provider: "maptiler",
        providerLabel: "MapTiler",
        layer: "satellite",
        url: `https://api.maptiler.com/maps/hybrid/256/{z}/{x}/{y}.jpg?key=${encodeURIComponent(maptilerKey)}`,
        attribution: `&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">MapTiler</a> ${OSM_COPYRIGHT}`,
        maxZoom: 20,
        maxNativeZoom: 20,
        isUsingFallback: false,
      };
    }

    if (stadiaKey && (provider === "stadia" || provider === "geoapify")) {
      return {
        provider: "stadia",
        providerLabel: "Stadia Maps",
        layer: "satellite",
        url: `${STADIA_LOCAL_SAT_URL}?api_key=${encodeURIComponent(stadiaKey)}`,
        attribution: STADIA_SAT_ATTRIBUTION,
        maxZoom: 20,
        maxNativeZoom: 20,
        isUsingFallback: false,
      };
    }

    if (provider === "stadia-local" || (provider === "stadia" && isLocalhostOrigin(hostname))) {
      return {
        provider: "stadia-local",
        providerLabel: "Stadia Maps",
        layer: "satellite",
        url: STADIA_LOCAL_SAT_URL,
        attribution: STADIA_SAT_ATTRIBUTION,
        maxZoom: 20,
        maxNativeZoom: 20,
        isUsingFallback: false,
      };
    }

    return {
      provider: "esri-satellite",
      providerLabel: "Esri World Imagery",
      layer: "satellite",
      url: ESRI_SATELLITE_URL,
      attribution: ESRI_SATELLITE_ATTRIBUTION,
      maxZoom: 18,
      maxNativeZoom: 18,
      isUsingFallback: provider === "osm-fallback",
    };
  }

  if (provider === "maptiler" && maptilerKey) {
    return {
      provider: "maptiler",
      providerLabel: "MapTiler",
      layer: "street",
      url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${encodeURIComponent(maptilerKey)}`,
      attribution: `&copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">MapTiler</a> ${OSM_COPYRIGHT}`,
      maxZoom: 20,
      maxNativeZoom: 20,
      isUsingFallback: false,
    };
  }

  if (provider === "stadia" && stadiaKey) {
    return {
      provider: "stadia",
      providerLabel: "Stadia Maps",
      layer: "street",
      url: `${STADIA_LOCAL_STREET_URL}?api_key=${encodeURIComponent(stadiaKey)}`,
      attribution: STADIA_STREET_ATTRIBUTION,
      maxZoom: 20,
      maxNativeZoom: 20,
      isUsingFallback: false,
    };
  }

  if (provider === "stadia-local" || (provider === "stadia" && isLocalhostOrigin(hostname))) {
    return {
      provider: "stadia-local",
      providerLabel: "Stadia Maps",
      layer: "street",
      url: STADIA_LOCAL_STREET_URL,
      attribution: STADIA_STREET_ATTRIBUTION,
      maxZoom: 20,
      maxNativeZoom: 20,
      isUsingFallback: false,
    };
  }

  if (provider === "geoapify" && geoapifyKey) {
    return {
      provider: "geoapify",
      providerLabel: "Geoapify",
      layer: "street",
      url: `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(geoapifyKey)}`,
      attribution: `Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> | ${OSM_COPYRIGHT}`,
      maxZoom: 20,
      maxNativeZoom: 20,
      isUsingFallback: false,
    };
  }

  return {
    provider: "osm-fallback",
    providerLabel: "OpenStreetMap",
    layer: "street",
    url: OSM_FALLBACK_TILE_URL,
    attribution: OSM_COPYRIGHT,
    maxZoom: 19,
    maxNativeZoom: 19,
    isUsingFallback: true,
  };
}
