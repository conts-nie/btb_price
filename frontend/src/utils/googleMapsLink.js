// Extracts coordinates from a Google Maps URL that a user pastes into the picker.
//
// Why: the "@lat,lng" part of a Google place URL is only the map viewport center.
// The real business pin is stored in the data= part as "!3d<lat>!4d<lng>".
//
// Returns:
//   { ok: true, lat, lng, latStr, lngStr, source: "place" | "pin" | "coords" | "viewport" }
//   "place" = a listed business's own pin (best), "pin" = a dropped pin.
//   { ok: false, reason: "not-google" | "short-link" | "no-coordinates" | "out-of-range" }
//
// "viewport" results are low confidence: the caller should ask the user to confirm
// or adjust the marker instead of trusting them.

const GOOGLE_HOST = /(^|\.)google\.[a-z.]+$/i;
const SHORT_HOSTS = new Set(["maps.app.goo.gl", "goo.gl"]);
const NUM = "-?\\d{1,3}(?:\\.\\d+)?";

function build(latStr, lngStr, source) {
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, reason: "no-coordinates" };
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { ok: false, reason: "out-of-range" };
  }
  // Keep the original strings so no precision is lost when saving.
  return { ok: true, lat, lng, latStr, lngStr, source };
}

export function parseGoogleMapsUrl(input) {
  let url;
  try {
    url = new URL(String(input || "").trim());
  } catch {
    return { ok: false, reason: "not-google" };
  }

  const host = url.hostname.toLowerCase();
  if (SHORT_HOSTS.has(host)) {
    // Needs a server-side redirect lookup (browsers block this with CORS).
    return { ok: false, reason: "short-link" };
  }
  const isMapsPath = url.pathname.startsWith("/maps") || host.startsWith("maps.google.");
  if (!GOOGLE_HOST.test(host) || !isMapsPath) {
    return { ok: false, reason: "not-google" };
  }

  const full = decodeURIComponent(url.pathname + url.search + url.hash);

  // 1a) A business page: the pair that follows Google's place id (!1s0x...:0x...).
  // A URL can also carry an earlier searched coordinate, so this pair wins.
  const placeRe = new RegExp(
    `!1s0x[0-9a-f]+:0x[0-9a-f]+(?:![^!]*){0,3}?!3d(${NUM})!4d(${NUM})`,
    "i"
  );
  const place = full.match(placeRe);
  if (place) return build(place[1], place[2], "place");

  // 1b) Otherwise a dropped pin: take the LAST !3d..!4d.. pair in the data param.
  const pinRe = new RegExp(`!3d(${NUM})!4d(${NUM})`, "g");
  let pin = null;
  for (const m of full.matchAll(pinRe)) pin = m;
  if (pin) return build(pin[1], pin[2], "pin");

  // 2) Explicit coordinates in the query: ?q= / ?query= / ?ll= / ?destination=
  for (const key of ["q", "query", "ll", "destination"]) {
    const v = url.searchParams.get(key);
    const m = v && v.trim().match(new RegExp(`^(${NUM})\\s*,\\s*(${NUM})$`));
    if (m) return build(m[1], m[2], "coords");
  }

  // 3) /maps/place/<lat>,<lng>
  const placeCoords = url.pathname.match(new RegExp(`/maps/place/(${NUM}),(${NUM})(?:/|$)`));
  if (placeCoords) return build(placeCoords[1], placeCoords[2], "coords");

  // 4) Viewport center fallback: NOT the shop pin.
  const at = url.pathname.match(new RegExp(`@(${NUM}),(${NUM})`));
  if (at) return build(at[1], at[2], "viewport");

  return { ok: false, reason: "no-coordinates" };
}
