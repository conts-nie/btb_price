/**
 * Area-aware geocoding (Nominatim + optional Geoapify), cached area bbox/polygon
 * resolution, 1 req/sec Nominatim rate limiting, multi-factor ranking, unified
 * selection state, boundary validation, and coordinate-only Google Maps URLs.
 */

export const BATTAMBANG_DEFAULT_CENTER = [13.1023, 103.1982];
export const BATTAMBANG_BOUNDS = {
  minLat: 12.5,
  maxLat: 13.55,
  minLng: 102.6,
  maxLng: 103.65,
};

export const SEARCH_DEBOUNCE_MS = 500;
export const NOMINATIM_MIN_INTERVAL_MS = 1050;

// Hardcoded bboxes for supported Cambodian areas so lookup is instant and cached.
const AREA_PROFILES = [
  {
    key: "psar-nath",
    matchers: ["psar nath", "phsar nat", "phsar nath", "ផ្សារណាត់"],
    label: "Psar Nath area, Battambang",
    city: "Battambang",
    province: "Battambang",
    searchRegion: "Battambang",
    aliases: ["battambang", "krong battambang", "បាត់ដំបង", "kh-2"],
    center: [13.1021, 103.1985],
    zoom: 16,
    bounds: BATTAMBANG_BOUNDS,
  },
  {
    key: "old-market",
    matchers: ["old market", "psar chas", "ផ្សារចាស់"],
    label: "Old Market area, Battambang",
    city: "Battambang",
    province: "Battambang",
    searchRegion: "Battambang",
    aliases: ["battambang", "krong battambang", "បាត់ដំបង", "kh-2"],
    center: [13.1012, 103.1995],
    zoom: 16,
    bounds: BATTAMBANG_BOUNDS,
  },
  {
    key: "riverside",
    matchers: ["riverside", "sangkae", "មាត់ស្ទឹង"],
    label: "Riverside area, Battambang",
    city: "Battambang",
    province: "Battambang",
    searchRegion: "Battambang",
    aliases: ["battambang", "krong battambang", "បាត់ដំបង", "kh-2"],
    center: [13.1025, 103.2015],
    zoom: 15,
    bounds: BATTAMBANG_BOUNDS,
  },
  {
    key: "battambang",
    matchers: ["battambang", "បាត់ដំបង"],
    label: "Battambang",
    city: "Battambang",
    province: "Battambang",
    searchRegion: "Battambang",
    aliases: ["battambang", "krong battambang", "បាត់ដំបង", "kh-2"],
    center: BATTAMBANG_DEFAULT_CENTER,
    zoom: 14,
    bounds: BATTAMBANG_BOUNDS,
  },
  {
    key: "phnom-penh",
    matchers: ["phnom penh", "ភ្នំពេញ"],
    label: "Phnom Penh",
    city: "Phnom Penh",
    province: "Phnom Penh",
    searchRegion: "Phnom Penh",
    aliases: ["phnom penh", "ភ្នំពេញ", "kh-12"],
    center: [11.5564, 104.9282],
    zoom: 13,
    bounds: { minLat: 11.42, maxLat: 11.74, minLng: 104.76, maxLng: 105.05 },
  },
  {
    key: "siem-reap",
    matchers: ["siem reap", "សៀមរាប"],
    label: "Siem Reap",
    city: "Siem Reap",
    province: "Siem Reap",
    searchRegion: "Siem Reap",
    aliases: ["siem reap", "សៀមរាប", "kh-17"],
    center: [13.3633, 103.8564],
    zoom: 13,
    bounds: { minLat: 13.0, maxLat: 14.0, minLng: 103.4, maxLng: 104.4 },
  },
  {
    key: "kandal",
    matchers: ["kandal", "ta khmau", "កណ្តាល", "កណ្ដាល"],
    label: "Kandal",
    city: "Ta Khmau",
    province: "Kandal",
    searchRegion: "Kandal",
    aliases: ["kandal", "ta khmau", "កណ្តាល", "កណ្ដាល", "kh-8"],
    center: [11.4833, 104.95],
    zoom: 12,
    bounds: { minLat: 10.9, maxLat: 11.95, minLng: 104.65, maxLng: 105.35 },
  },
  {
    key: "banteay-meanchey",
    matchers: ["banteay meanchey", "sisophon", "poipet", "បន្ទាយមានជ័យ"],
    label: "Banteay Meanchey",
    city: "Sisophon",
    province: "Banteay Meanchey",
    searchRegion: "Banteay Meanchey",
    aliases: ["banteay meanchey", "sisophon", "serei saophoan", "បន្ទាយមានជ័យ", "kh-1"],
    center: [13.5859, 102.9737],
    zoom: 12,
    bounds: { minLat: 13.3, maxLat: 14.2, minLng: 102.35, maxLng: 103.4 },
  },
  {
    key: "pursat",
    matchers: ["pursat", "ពោធិ៍សាត់"],
    label: "Pursat",
    city: "Pursat",
    province: "Pursat",
    searchRegion: "Pursat",
    aliases: ["pursat", "ពោធិ៍សាត់", "kh-15"],
    center: [12.5388, 103.9192],
    zoom: 12,
    bounds: { minLat: 11.95, maxLat: 13.0, minLng: 102.7, maxLng: 104.45 },
  },
  {
    key: "pailin",
    matchers: ["pailin", "ប៉ៃលិន"],
    label: "Pailin",
    city: "Pailin",
    province: "Pailin",
    searchRegion: "Pailin",
    aliases: ["pailin", "ប៉ៃលិន", "kh-24"],
    center: [12.8489, 102.6093],
    zoom: 13,
    bounds: { minLat: 12.65, maxLat: 13.15, minLng: 102.4, maxLng: 102.85 },
  },
];

// In-memory caches: area boundaries (bbox + optional GeoJSON polygon) and recent searches.
const areaBoundaryCache = new Map();
const searchResultCache = new Map();
const MAX_SEARCH_CACHE_ENTRIES = 60;

// Client-side Nominatim rate limiter (enforces <= 1 request / second).
let nominatimMinIntervalMs = NOMINATIM_MIN_INTERVAL_MS;
let lastNominatimRequestAt = 0;
let nominatimQueue = Promise.resolve();

export function configureNominatimThrottleForTests(intervalMs = NOMINATIM_MIN_INTERVAL_MS) {
  nominatimMinIntervalMs = intervalMs;
  lastNominatimRequestAt = 0;
  nominatimQueue = Promise.resolve();
}

export function clearLocationCaches() {
  areaBoundaryCache.clear();
  searchResultCache.clear();
  lastNominatimRequestAt = 0;
  nominatimQueue = Promise.resolve();
}

function createAbortError() {
  if (typeof DOMException === "function") {
    return new DOMException("The operation was aborted.", "AbortError");
  }
  const err = new Error("The operation was aborted.");
  err.name = "AbortError";
  return err;
}

function waitAbortable(ms, signal) {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(createAbortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function waitForNominatimSlot(signal) {
  if (signal?.aborted) return Promise.reject(createAbortError());
  const next = nominatimQueue
    .catch(() => {})
    .then(async () => {
      if (signal?.aborted) throw createAbortError();
      const now = Date.now();
      const waitMs = Math.max(0, lastNominatimRequestAt + nominatimMinIntervalMs - now);
      if (waitMs > 0) {
        await waitAbortable(waitMs, signal);
      }
      if (signal?.aborted) throw createAbortError();
      lastNominatimRequestAt = Date.now();
    });
  nominatimQueue = next.catch(() => {});
  return next;
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Preserves full coordinate precision (6+ decimals) without prematurely rounding.
 * - If given a string with 6+ decimal digits (e.g., "13.1070263"), returns it verbatim.
 * - If given a number, preserves up to 7 decimals (sub-2cm accuracy) with at least 6 decimals.
 */
export function formatFullPrecisionCoord(value) {
  if (value === "" || value == null) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "";
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return "";
    const decimalPart = trimmed.split(".")[1] || "";
    if (/^-?\d+(\.\d+)?$/.test(trimmed) && decimalPart.length >= 6) {
      return trimmed;
    }
    return parsed.toFixed(6);
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  // Avoid IEEE-754 trailing noise like 13.107026300000001 while retaining 6-7+ decimals.
  const rounded7 = num.toFixed(7);
  if (rounded7.endsWith("0")) {
    return num.toFixed(6);
  }
  return rounded7;
}

/**
 * Formats coordinates strictly to 6 decimal places ONLY at the backend submission
 * boundary (Django's existing DecimalField(max_digits=9, decimal_places=6)).
 */
export function formatCoordForBackend(value) {
  if (value === "" || value == null) return "";
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return num.toFixed(6);
}

export function resolveAreaContext(areaName) {
  const raw = String(areaName || "").trim();
  const normalized = normalizeText(raw);

  if (normalized && areaBoundaryCache.has(normalized)) {
    return areaBoundaryCache.get(normalized);
  }

  if (normalized) {
    const matched = AREA_PROFILES.find((profile) =>
      profile.matchers.some((m) => normalized.includes(m))
    );
    if (matched) {
      return {
        ...matched,
        areaName: raw,
        geojson: null,
        hasExplicitArea: true,
        isKnownProfile: true,
      };
    }
    return {
      key: `custom-${normalized}`,
      areaName: raw,
      label: raw,
      city: "Battambang",
      province: "Battambang",
      searchRegion: `${raw}, Battambang`,
      aliases: [normalized, "battambang", "krong battambang", "បាត់ដំបង", "kh-2"],
      center: BATTAMBANG_DEFAULT_CENTER,
      zoom: 14,
      bounds: BATTAMBANG_BOUNDS,
      geojson: null,
      hasExplicitArea: true,
      isKnownProfile: false,
    };
  }

  return {
    key: "battambang-default",
    areaName: "Battambang",
    label: "Battambang",
    city: "Battambang",
    province: "Battambang",
    searchRegion: "Battambang",
    aliases: ["battambang", "krong battambang", "បាត់ដំបង", "kh-2"],
    center: BATTAMBANG_DEFAULT_CENTER,
    zoom: 13,
    bounds: BATTAMBANG_BOUNDS,
    geojson: null,
    hasExplicitArea: false,
    isKnownProfile: true,
  };
}

/**
 * Resolves the selected Area/City to a bounding box (and optional GeoJSON boundary
 * polygon) once and caches it. Known Cambodian areas resolve synchronously from the
 * hardcoded bbox table without extra network traffic; unknown areas (or explicit
 * `fetchPolygon: true`) query Nominatim once with `polygon_geojson=1` and cache.
 */
export async function resolveAreaBoundary(
  areaName,
  { lang = "en", signal, fetchPolygon = false } = {}
) {
  const raw = String(areaName || "").trim();
  const normalized = normalizeText(raw);
  const base = resolveAreaContext(raw);

  if (!normalized) return base;
  if (areaBoundaryCache.has(normalized)) {
    return areaBoundaryCache.get(normalized);
  }

  if (base.isKnownProfile && !fetchPolygon) {
    areaBoundaryCache.set(normalized, base);
    return base;
  }

  try {
    const acceptLang = lang === "km" ? "km,en" : "en";
    const rows = await fetchNominatimSearch(
      {
        format: "jsonv2",
        q: `${raw}, Cambodia`,
        countrycodes: "kh",
        polygon_geojson: "1",
        addressdetails: "1",
        limit: "1",
        "accept-language": acceptLang,
      },
      signal
    );
    const hit = rows[0];
    if (hit && Array.isArray(hit.boundingbox) && hit.boundingbox.length === 4) {
      const [south, north, west, east] = hit.boundingbox.map(Number);
      if ([south, north, west, east].every(Number.isFinite)) {
        const lat = Number(hit.lat);
        const lng = Number(hit.lon);
        const geojson =
          hit.geojson && (hit.geojson.type === "Polygon" || hit.geojson.type === "MultiPolygon")
            ? hit.geojson
            : null;
        const resolved = {
          ...base,
          bounds: { minLat: south, maxLat: north, minLng: west, maxLng: east },
          center:
            Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : base.center,
          geojson,
        };
        areaBoundaryCache.set(normalized, resolved);
        return resolved;
      }
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
  }

  areaBoundaryCache.set(normalized, base);
  return base;
}

export function boundsToNominatimViewbox(bounds) {
  // Nominatim expects: left(minLng), top(maxLat), right(maxLng), bottom(minLat)
  return `${bounds.minLng},${bounds.maxLat},${bounds.maxLng},${bounds.minLat}`;
}

export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isPointInBounds(lat, lng, bounds) {
  if (!bounds || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return (
    lat >= bounds.minLat &&
    lat <= bounds.maxLat &&
    lng >= bounds.minLng &&
    lng <= bounds.maxLng
  );
}

function isPointInRing(lat, lng, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; // GeoJSON is [lng, lat]
    const [xj, yj] = ring[j];
    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function isPointInPolygonCoords(lat, lng, rings) {
  if (!Array.isArray(rings) || rings.length === 0) return false;
  if (!isPointInRing(lat, lng, rings[0])) return false;
  for (let i = 1; i < rings.length; i += 1) {
    if (isPointInRing(lat, lng, rings[i])) return false; // inside a hole
  }
  return true;
}

export function isPointInGeoJson(lat, lng, geojson) {
  if (!geojson || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (geojson.type === "Polygon") {
    return isPointInPolygonCoords(lat, lng, geojson.coordinates);
  }
  if (geojson.type === "MultiPolygon") {
    return (geojson.coordinates || []).some((poly) =>
      isPointInPolygonCoords(lat, lng, poly)
    );
  }
  return false;
}

export function isPointInAreaGeometry(lat, lng, areaContext) {
  if (!areaContext || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (areaContext.geojson) {
    return isPointInGeoJson(lat, lng, areaContext.geojson);
  }
  return isPointInBounds(lat, lng, areaContext.bounds);
}

function dedupeParts(parts) {
  const seen = new Set();
  const output = [];
  for (const part of parts) {
    const cleaned = String(part || "").trim();
    if (!cleaned) continue;
    const key = normalizeText(cleaned);
    if (!seen.has(key)) {
      seen.add(key);
      output.push(cleaned);
    }
  }
  return output;
}

export function extractStructuredLocation(raw) {
  const addr = raw?.address || {};
  const lat = Number(raw?.lat);
  const lng = Number(raw?.lon);
  const latitude = formatFullPrecisionCoord(raw?.lat);
  const longitude = formatFullPrecisionCoord(raw?.lon);

  const businessName = (
    raw?.name ||
    addr.shop ||
    addr.amenity ||
    addr.tourism ||
    addr.leisure ||
    addr.office ||
    addr.building ||
    raw?.display_name?.split(",")[0] ||
    ""
  ).trim();

  const street = dedupeParts([
    addr.house_number && (addr.road || addr.pedestrian)
      ? `${addr.house_number} ${addr.road || addr.pedestrian}`
      : addr.road || addr.pedestrian || addr.footway || addr.path || "",
    !addr.road && !addr.pedestrian ? addr.neighbourhood : "",
  ]).join(", ");

  const city = (addr.city || addr.municipality || "").trim();
  const province = (addr.state || addr.province || "").trim();
  const cityProvince = dedupeParts([city, province]).join(", ");

  const districtCandidates = dedupeParts([
    addr.city_district,
    addr.suburb,
    addr.quarter,
    addr.town,
    addr.village,
    addr.county,
  ]).filter((d) => {
    const key = normalizeText(d);
    return key !== normalizeText(city) && key !== normalizeText(province);
  });
  const district = districtCandidates.slice(0, 2).join(", ");

  const country = (addr.country || "").trim();
  const isoState = (addr["ISO3166-2-lvl4"] || "").trim();

  const formattedParts = dedupeParts([
    businessName,
    street,
    district,
    cityProvince,
    country,
  ]);
  const formattedAddress = formattedParts.join(", ") || (raw?.display_name || "").trim();

  return {
    placeId: raw?.place_id ?? `${latitude}-${longitude}`,
    name: businessName,
    businessName,
    street,
    district,
    city,
    province,
    cityProvince,
    country,
    isoState,
    displayName: (raw?.display_name || formattedAddress).trim(),
    formattedAddress,
    lat,
    lng,
    latitude,
    longitude,
    latNum: lat,
    lngNum: lng,
    rawAddress: addr,
  };
}

/**
 * Unified selection object helpers: address text and coordinates always come
 * from the SAME object (`{ name, street, district, city, province, country, lat, lng, source }`).
 */
export function createSelectionFromSearchResult(item) {
  return {
    name: item.name || item.businessName || "",
    street: item.street || "",
    district: item.district || "",
    city: item.city || "",
    province: item.province || "",
    cityProvince: item.cityProvince || dedupeParts([item.city, item.province]).join(", "),
    country: item.country || "",
    isoState: item.isoState || "",
    lat: Number(item.lat ?? item.latNum),
    lng: Number(item.lng ?? item.lngNum),
    latitude: formatFullPrecisionCoord(item.latitude ?? item.lat ?? item.latNum),
    longitude: formatFullPrecisionCoord(item.longitude ?? item.lng ?? item.lngNum),
    address: item.formattedAddress || item.displayName || "",
    source: "search",
    manuallyAdjusted: false,
  };
}

export function createSelectionFromManualPin({
  lat,
  lng,
  source = "map_click",
  structured = null,
  address = "",
}) {
  const latitude = formatFullPrecisionCoord(lat);
  const longitude = formatFullPrecisionCoord(lng);
  const latNum = Number(lat);
  const lngNum = Number(lng);

  return {
    name: structured?.name || structured?.businessName || "",
    street: structured?.street || "",
    district: structured?.district || "",
    city: structured?.city || "",
    province: structured?.province || "",
    cityProvince:
      structured?.cityProvince ||
      dedupeParts([structured?.city, structured?.province]).join(", "),
    country: structured?.country || "",
    isoState: structured?.isoState || "",
    lat: latNum,
    lng: lngNum,
    latitude,
    longitude,
    address: address || structured?.formattedAddress || structured?.displayName || "",
    source,
    manuallyAdjusted: false,
  };
}

/**
 * After dragging the marker, updates lat/lng at full precision and marks the
 * selection as manually adjusted WITHOUT replacing the name or address.
 */
export function applyManualDragToSelection(currentSelection, nextLat, nextLng) {
  const latitude = formatFullPrecisionCoord(nextLat);
  const longitude = formatFullPrecisionCoord(nextLng);
  const base = currentSelection || {
    name: "",
    street: "",
    district: "",
    city: "",
    province: "",
    cityProvince: "",
    country: "",
    isoState: "",
    address: "",
    source: "map_click",
  };
  return {
    ...base,
    lat: Number(nextLat),
    lng: Number(nextLng),
    latitude,
    longitude,
    manuallyAdjusted: true,
  };
}

export function updateSelectionAddress(currentSelection, nextAddress) {
  if (!currentSelection) return null;
  return {
    ...currentSelection,
    address: nextAddress,
  };
}

export function matchesAreaMetadata(location, areaContext) {
  if (!areaContext || !location) return true;
  const haystacks = [
    location.cityProvince,
    location.city,
    location.province,
    location.district,
    location.isoState,
    location.displayName,
    location.rawAddress?.city,
    location.rawAddress?.state,
    location.rawAddress?.province,
    location.rawAddress?.county,
  ]
    .map(normalizeText)
    .filter(Boolean);

  if (haystacks.length === 0) return true;

  return areaContext.aliases.some((alias) =>
    haystacks.some((text) => text.includes(alias))
  );
}

export function isWithinSelectedArea(location, areaContext) {
  if (!areaContext) return true;
  const lat = Number(location.lat ?? location.latNum);
  const lng = Number(location.lng ?? location.lngNum);
  const inGeometry = isPointInAreaGeometry(lat, lng, areaContext);
  const hasMetadata = Boolean(
    location.cityProvince ||
      location.city ||
      location.province ||
      location.isoState ||
      location.displayName
  );
  if (!hasMetadata) return inGeometry;
  const metaMatches = matchesAreaMetadata(location, areaContext);
  return inGeometry && metaMatches;
}

function businessNameScore(businessName, query) {
  const name = normalizeText(businessName);
  const q = normalizeText(query);
  if (!name || !q) return 0;
  if (name === q) return 3;
  if (name.startsWith(q)) return 2;
  if (name.includes(q)) return 1;
  return 0;
}

function addressMatchScore(location, query) {
  const tokens = normalizeText(query)
    .split(" ")
    .filter((token) => token.length >= 2);
  const addressBlob = normalizeText(
    `${location.street} ${location.district} ${location.cityProvince} ${location.displayName}`
  );
  let score = 0;
  for (const token of tokens) {
    if (addressBlob.includes(token)) score += 2;
  }
  if (location.street) score += 1;
  if (location.district) score += 0.5;
  return score;
}

/**
 * Rank structured search results strictly by:
 * 1. Exact business name match
 * 2. Match with selected city/province
 * 3. Match with address text
 * 4. Geographic distance from the selected area center
 */
export function rankSearchResults(rawResults, query, areaContext) {
  const deduped = new Map();

  for (const raw of rawResults || []) {
    const loc = extractStructuredLocation(raw);
    if (!Number.isFinite(loc.latNum) || !Number.isFinite(loc.lngNum)) continue;
    const dedupeKey = `${normalizeText(loc.businessName)}|${loc.latNum.toFixed(5)}|${loc.lngNum.toFixed(5)}`;
    if (deduped.has(dedupeKey)) continue;

    const distanceKm = haversineDistanceKm(
      areaContext.center[0],
      areaContext.center[1],
      loc.latNum,
      loc.lngNum
    );
    const inSelectedArea = isWithinSelectedArea(loc, areaContext);

    deduped.set(dedupeKey, {
      ...loc,
      distanceKm,
      inSelectedArea,
      outsideSelectedArea: !inSelectedArea,
      _nameScore: businessNameScore(loc.businessName, query),
      _areaScore: inSelectedArea ? 2 : matchesAreaMetadata(loc, areaContext) ? 1 : 0,
      _addrScore: addressMatchScore(loc, query),
    });
  }

  return Array.from(deduped.values()).sort((a, b) => {
    if (b._nameScore !== a._nameScore) return b._nameScore - a._nameScore;
    if (b._areaScore !== a._areaScore) return b._areaScore - a._areaScore;
    if (b._addrScore !== a._addrScore) return b._addrScore - a._addrScore;
    return a.distanceKm - b.distanceKm;
  });
}

export function validateCoordinatesForArea({ latitude, longitude, structured }, areaContext) {
  const lat = Number(latitude ?? structured?.lat);
  const lng = Number(longitude ?? structured?.lng);
  if (!areaContext || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: true, outsideArea: false, detectedArea: "" };
  }

  const inGeometry = isPointInAreaGeometry(lat, lng, areaContext);
  const detectedArea =
    structured?.cityProvince ||
    dedupeParts([structured?.city, structured?.province]).join(", ") ||
    structured?.district ||
    "";
  const hasGeoMeta = Boolean(
    structured?.cityProvince ||
      structured?.city ||
      structured?.province ||
      structured?.isoState
  );
  // If user manually dragged the pin into the selected area geometry, trust the new coordinates.
  const metaMismatch =
    !structured?.manuallyAdjusted && hasGeoMeta && !matchesAreaMetadata(structured, areaContext);
  const outsideArea = !inGeometry || metaMismatch;

  return {
    valid: !outsideArea,
    outsideArea,
    detectedArea: outsideArea ? detectedArea : "",
    distanceKm: haversineDistanceKm(areaContext.center[0], areaContext.center[1], lat, lng),
  };
}

/**
 * Exact coordinate-only Google Maps URLs (never includes business name or address).
 */
export function buildGoogleMapsPinUrl(latitude, longitude) {
  const latStr = latitude == null ? "" : String(latitude).trim();
  const lngStr = longitude == null ? "" : String(longitude).trim();
  if (!latStr || !lngStr || !Number.isFinite(Number(latStr)) || !Number.isFinite(Number(lngStr))) {
    return "";
  }
  return `https://www.google.com/maps/search/?api=1&query=${latStr},${lngStr}`;
}

export function buildGoogleMapsDirectionsUrl(latitude, longitude) {
  const latStr = latitude == null ? "" : String(latitude).trim();
  const lngStr = longitude == null ? "" : String(longitude).trim();
  if (!latStr || !lngStr || !Number.isFinite(Number(latStr)) || !Number.isFinite(Number(lngStr))) {
    return "";
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${latStr},${lngStr}`;
}

const COORD_ONLY_TEXT_RE = /^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/;

/**
 * Builds the "View on Map" Google Maps link for either a live picker selection
 * or a saved record (`{ name, areaName, address, latitude, longitude, manuallyAdjusted? }`):
 * - If latitude/longitude are missing or not finite: returns "".
 * - If name is non-empty, `manuallyAdjusted` is not `true`, and the pin was not
 *   explicitly placed as a raw map click or GPS pin: opens a Google search for
 *   `<name> <areaName>` (falling back to the saved `address` if area/city/province
 *   is empty on a saved record), centered on the saved coordinates at zoom 18.
 *   Never puts latitude/longitude in the query text.
 * - Otherwise: returns the exact coordinate-only link from buildGoogleMapsPinUrl.
 */
export function buildGoogleMapsViewUrl(selection) {
  if (!selection || typeof selection !== "object") return "";

  const rawLat = selection.latitude ?? selection.lat;
  const rawLng = selection.longitude ?? selection.lng;
  const latStr = rawLat == null ? "" : String(rawLat).trim();
  const lngStr = rawLng == null ? "" : String(rawLng).trim();
  const lat = Number(latStr);
  const lng = Number(lngStr);

  if (!latStr || !lngStr || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return "";
  }

  const name = String(selection.name || "").trim();
  const isManualPinSource =
    selection.source === "map_click" || selection.source === "gps";
  const isAdjusted = selection.manuallyAdjusted === true;

  if (name && !isAdjusted && !isManualPinSource && !COORD_ONLY_TEXT_RE.test(name)) {
    let secondary = String(
      selection.areaName ||
        selection.cityProvince ||
        selection.city ||
        selection.province ||
        ""
    ).trim();

    if (!secondary && selection.source !== "search" && selection.source !== "google_link") {
      const addrText = String(selection.address || "").trim();
      if (addrText && !COORD_ONLY_TEXT_RE.test(addrText)) {
        secondary = addrText;
      }
    }

    const queryText = secondary ? `${name} ${secondary}` : name;
    const encodedQuery = encodeURIComponent(queryText).replace(/%20/g, "+");
    return `https://www.google.com/maps/search/${encodedQuery}/@${latStr},${lngStr},18z`;
  }

  return buildGoogleMapsPinUrl(latStr, lngStr);
}

function hasValidCoordPair(latitude, longitude) {
  const latStr = latitude == null ? "" : String(latitude).trim();
  const lngStr = longitude == null ? "" : String(longitude).trim();
  if (!latStr || !lngStr) return false;
  return Number.isFinite(Number(latStr)) && Number.isFinite(Number(lngStr));
}

/**
 * Resolves map-link location data for a submitted price report.
 * Strictly prefers linked catalog Location data when available (either a nested
 * `report.location` object or linked `location_*` serializer fields), falling back
 * to report-level values only when no linked location data is present.
 */
export function resolveReportLocation(report) {
  if (!report || typeof report !== "object") {
    return { name: "", areaName: "", address: "", latitude: "", longitude: "" };
  }

  const linkedObj =
    report.location && typeof report.location === "object" ? report.location : null;

  if (linkedObj && hasValidCoordPair(linkedObj.latitude ?? linkedObj.lat, linkedObj.longitude ?? linkedObj.lng)) {
    return {
      name: String(linkedObj.name || "").trim(),
      areaName: String(
        linkedObj.area_name || linkedObj.areaName || linkedObj.area?.name || ""
      ).trim(),
      address: String(linkedObj.address || "").trim(),
      latitude: linkedObj.latitude ?? linkedObj.lat,
      longitude: linkedObj.longitude ?? linkedObj.lng,
    };
  }

  if (hasValidCoordPair(report.location_latitude, report.location_longitude)) {
    return {
      name: String(report.location_name || linkedObj?.name || "").trim(),
      areaName: String(
        report.location_area_name ||
          linkedObj?.area_name ||
          linkedObj?.area?.name ||
          report.area_name ||
          ""
      ).trim(),
      address: String(report.location_address || linkedObj?.address || "").trim(),
      latitude: report.location_latitude,
      longitude: report.location_longitude,
    };
  }

  return {
    name: String(
      report.name || report.new_place_name || report.location_name || ""
    ).trim(),
    areaName: String(
      report.areaName || report.area_name || report.location_area_name || ""
    ).trim(),
    address: String(
      report.address || report.new_place_address || report.location_address || ""
    ).trim(),
    latitude: report.latitude ?? report.lat ?? "",
    longitude: report.longitude ?? report.lng ?? "",
  };
}

export function buildReportViewMapUrl(report) {
  return buildGoogleMapsViewUrl(resolveReportLocation(report));
}

export function buildReportDirectionsUrl(report) {
  const resolved = resolveReportLocation(report);
  if (!hasValidCoordPair(resolved.latitude, resolved.longitude)) return "";
  return buildGoogleMapsDirectionsUrl(resolved.latitude, resolved.longitude);
}

async function fetchNominatimSearch(paramsObj, signal) {
  await waitForNominatimSlot(signal);
  const params = new URLSearchParams(paramsObj);
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
    {
      headers: { Accept: "application/json" },
      signal,
    }
  );
  if (!res.ok) {
    throw new Error(`Nominatim search failed (${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

function geoapifyFeatureToNominatimShape(feature) {
  const p = feature?.properties || {};
  return {
    place_id: p.place_id || `${p.lat}-${p.lon}`,
    name: p.name || p.address_line1 || "",
    lat: String(p.lat ?? ""),
    lon: String(p.lon ?? ""),
    display_name: p.formatted || "",
    address: {
      house_number: p.housenumber || "",
      road: p.street || "",
      suburb: p.suburb || p.district || "",
      city_district: p.district || "",
      county: p.county || "",
      city: p.city || "",
      state: p.state || "",
      country: p.country || "",
    },
  };
}

async function fetchGeoapifySearch({ query, bounds, bounded, center, lang, apiKey }, signal) {
  const params = new URLSearchParams({
    text: query,
    limit: "10",
    lang: lang === "km" ? "km" : "en",
    apiKey,
  });
  if (bounded && bounds) {
    params.set(
      "filter",
      `rect:${bounds.minLng},${bounds.minLat},${bounds.maxLng},${bounds.maxLat}`
    );
  } else {
    params.set("filter", "countrycode:kh");
  }
  if (center) {
    params.set("bias", `proximity:${center[1]},${center[0]}`);
  }
  const res = await fetch(
    `https://api.geoapify.com/v1/geocode/search?${params.toString()}`,
    { headers: { Accept: "application/json" }, signal }
  );
  if (!res.ok) {
    throw new Error(`Geoapify search failed (${res.status})`);
  }
  const data = await res.json();
  return (data?.features || []).map(geoapifyFeatureToNominatimShape);
}

export async function reverseGeocodePoint(lat, lng, { lang = "en", signal } = {}) {
  const latStr = formatFullPrecisionCoord(lat);
  const lngStr = formatFullPrecisionCoord(lng);
  await waitForNominatimSlot(signal);
  const params = new URLSearchParams({
    format: "jsonv2",
    lat: latStr,
    lon: lngStr,
    zoom: "18",
    addressdetails: "1",
    "accept-language": lang === "km" ? "km,en" : "en",
  });
  const res = await fetch(
    `https://nominatim.openstreetmap.org/reverse?${params.toString()}`,
    {
      headers: { Accept: "application/json" },
      signal,
    }
  );
  if (!res.ok) {
    throw new Error(`Reverse geocode failed (${res.status})`);
  }
  const data = await res.json();
  return extractStructuredLocation({
    ...data,
    lat: latStr,
    lon: lngStr,
  });
}

function storeSearchCache(key, value) {
  if (searchResultCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
    const oldestKey = searchResultCache.keys().next().value;
    searchResultCache.delete(oldestKey);
  }
  searchResultCache.set(key, value);
}

/**
 * Area-aware geocoding search:
 * 1. Resolves (and caches) the selected Area/City bounding box / polygon.
 * 2. Runs a bounded query (`countrycodes=kh`, `addressdetails=1`, `limit=10`,
 *    `viewbox=<city bbox>`, `bounded=1`).
 * 3. Only if bounded results contain no local match, runs a second UNBOUNDED
 *    query (respecting Nominatim's 1 req/sec throttle) and marks out-of-area
 *    results with `outsideSelectedArea: true` so the UI displays
 *    "No match found in <City>. Showing results elsewhere" and never presents
 *    them as local matches.
 */
export async function searchPlacesInArea({
  query,
  areaName,
  lang = "en",
  signal,
  env,
}) {
  const trimmed = String(query || "").trim();
  const areaContext = await resolveAreaBoundary(areaName, { lang, signal });
  if (!trimmed) {
    return {
      results: [],
      outsideResults: [],
      areaContext,
      noLocalMatch: false,
      showingOutsideFallback: false,
    };
  }

  const envSource = env ?? import.meta.env ?? {};
  const geoapifyKey = String(envSource.VITE_GEOAPIFY_KEY || "").trim();
  const provider = geoapifyKey ? "geoapify" : "nominatim";
  const cacheKey = `${provider}|${areaContext.key}|${lang}|${normalizeText(trimmed)}`;
  if (searchResultCache.has(cacheKey)) {
    return searchResultCache.get(cacheKey);
  }

  const acceptLang = lang === "km" ? "km,en" : "en";
  const viewbox = boundsToNominatimViewbox(areaContext.bounds);

  // Pass 1: Bounded search strictly inside the selected area's bounding box.
  const boundedRaw = geoapifyKey
    ? await fetchGeoapifySearch(
        {
          query: trimmed,
          bounds: areaContext.bounds,
          bounded: true,
          center: areaContext.center,
          lang,
          apiKey: geoapifyKey,
        },
        signal
      )
    : await fetchNominatimSearch(
        {
          format: "jsonv2",
          q: trimmed,
          limit: "10",
          addressdetails: "1",
          countrycodes: "kh",
          viewbox,
          bounded: "1",
          "accept-language": acceptLang,
        },
        signal
      );

  const boundedRanked = rankSearchResults(boundedRaw, trimmed, areaContext);
  const localOnly = boundedRanked.filter((item) => item.inSelectedArea);

  if (localOnly.length > 0) {
    const outcome = {
      results: localOnly,
      outsideResults: [],
      areaContext,
      noLocalMatch: false,
      showingOutsideFallback: false,
    };
    storeSearchCache(cacheKey, outcome);
    return outcome;
  }

  // Pass 2: Unbounded fallback (throttled to <= 1 req/sec on Nominatim).
  const unboundedRaw = geoapifyKey
    ? await fetchGeoapifySearch(
        {
          query: trimmed,
          bounds: areaContext.bounds,
          bounded: false,
          center: areaContext.center,
          lang,
          apiKey: geoapifyKey,
        },
        signal
      )
    : await fetchNominatimSearch(
        {
          format: "jsonv2",
          q: trimmed,
          limit: "10",
          addressdetails: "1",
          countrycodes: "kh",
          "accept-language": acceptLang,
        },
        signal
      );

  const unboundedRanked = rankSearchResults(unboundedRaw, trimmed, areaContext);
  const fallbackLocal = unboundedRanked.filter((item) => item.inSelectedArea);
  if (fallbackLocal.length > 0) {
    const outcome = {
      results: fallbackLocal,
      outsideResults: [],
      areaContext,
      noLocalMatch: false,
      showingOutsideFallback: false,
    };
    storeSearchCache(cacheKey, outcome);
    return outcome;
  }

  const outsideResults = unboundedRanked.map((item) => ({
    ...item,
    inSelectedArea: false,
    outsideSelectedArea: true,
  }));

  const outcome = {
    results: [],
    outsideResults,
    areaContext,
    noLocalMatch: true,
    showingOutsideFallback: outsideResults.length > 0,
  };
  storeSearchCache(cacheKey, outcome);
  return outcome;
}
