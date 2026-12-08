import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const PHNOM_PENH_CENTER = [11.5564, 104.9282];
const DEFAULT_ZOOM = 13;
const SELECTED_ZOOM = 18;
const MAX_MAP_ZOOM = 19;

const OSM_TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const SAT_TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const SAT_LABELS_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
const SAT_ATTRIBUTION =
  "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics";

const pinIcon = L.icon({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function formatCoord(value) {
  return Number(value).toFixed(6);
}

function MapTileLayers({ layer }) {
  if (layer === "satellite") {
    return (
      <>
        <TileLayer
          key="sat-imagery"
          attribution={SAT_ATTRIBUTION}
          url={SAT_TILE_URL}
          maxZoom={MAX_MAP_ZOOM}
          maxNativeZoom={18}
        />
        <TileLayer
          key="sat-labels"
          url={SAT_LABELS_URL}
          maxZoom={MAX_MAP_ZOOM}
          maxNativeZoom={18}
          opacity={0.9}
        />
      </>
    );
  }
  return (
    <TileLayer
      key="osm-street"
      attribution={OSM_ATTRIBUTION}
      url={OSM_TILE_URL}
      maxZoom={MAX_MAP_ZOOM}
      maxNativeZoom={19}
    />
  );
}

function MapLayerToggle({ layer, onChange, t }) {
  return (
    <div
      className="absolute right-2.5 top-2.5 z-[1000] inline-flex rounded-md border border-border bg-background/95 p-0.5 shadow-sm backdrop-blur-xs"
      role="group"
      aria-label={t("submit.mapLayerSwitchAria")}
    >
      <button
        type="button"
        onClick={() => onChange("street")}
        className={cn(
          "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition cursor-pointer",
          layer === "street"
            ? "bg-primary text-primary-foreground shadow-xs"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <MapIcon size={13} strokeWidth={2} aria-hidden="true" />
        {t("submit.mapLayerStreet")}
      </button>
      <button
        type="button"
        onClick={() => onChange("satellite")}
        className={cn(
          "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition cursor-pointer",
          layer === "satellite"
            ? "bg-primary text-primary-foreground shadow-xs"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        <Layers size={13} strokeWidth={2} aria-hidden="true" />
        {t("submit.mapLayerSatellite")}
      </button>
    </div>
  );
}

function MapEventsHandler({ onPick }) {
  useMapEvents({
    click(event) {
      onPick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

function MapViewportSync({ targetView }) {
  const map = useMap();

  useEffect(() => {
    const t1 = window.setTimeout(() => map.invalidateSize(), 120);
    const t2 = window.setTimeout(() => map.invalidateSize(), 320);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [map]);

  useEffect(() => {
    if (!targetView) return;
    map.flyTo([targetView.lat, targetView.lng], targetView.zoom, {
      duration: 0.6,
    });
  }, [map, targetView]);

  return null;
}

async function queryNominatim(query, lang, restrictToCambodia, signal) {
  const params = new URLSearchParams({
    format: "jsonv2",
    q: query,
    limit: "5",
    addressdetails: "1",
    "accept-language": lang === "km" ? "km,en" : "en",
  });
  if (restrictToCambodia) {
    params.set("countrycodes", "kh");
  }
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params.toString()}`,
    { headers: { Accept: "application/json" }, signal }
  );
  if (!res.ok) {
    throw new Error(`Nominatim search failed (${res.status})`);
  }
  return res.json();
}

export function LocationPickerMap({
  latitude,
  longitude,
  address,
  onChange,
  error,
  required = true,
  mapClassName = "",
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState("");
  const [searchError, setSearchError] = useState("");

  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");

  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [addressFallback, setAddressFallback] = useState(false);
  const [targetView, setTargetView] = useState(null);
  const [mapLayer, setMapLayer] = useState("street");

  const reverseSeqRef = useRef(0);
  const reverseAbortRef = useRef(null);
  const searchAbortRef = useRef(null);

  const parsedLat = Number(latitude);
  const parsedLng = Number(longitude);
  const hasSelection =
    latitude !== "" &&
    longitude !== "" &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng);

  useEffect(() => {
    return () => {
      reverseAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  const reverseGeocode = async (lat, lng) => {
    const seq = ++reverseSeqRef.current;
    reverseAbortRef.current?.abort();
    const controller = new AbortController();
    reverseAbortRef.current = controller;

    const latStr = formatCoord(lat);
    const lngStr = formatCoord(lng);

    setResolvingAddress(true);
    setAddressFallback(false);

    try {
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
          signal: controller.signal,
        }
      );
      if (!res.ok) throw new Error(`Reverse geocode failed (${res.status})`);
      const data = await res.json();
      if (seq !== reverseSeqRef.current) return;

      const resolvedAddress = (data?.display_name || "").trim();
      if (resolvedAddress) {
        setAddressFallback(false);
        onChange({ latitude: latStr, longitude: lngStr, address: resolvedAddress });
      } else {
        setAddressFallback(true);
        onChange({ latitude: latStr, longitude: lngStr, address: "" });
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (seq !== reverseSeqRef.current) return;
      setAddressFallback(true);
      onChange({ latitude: latStr, longitude: lngStr, address: "" });
    } finally {
      if (seq === reverseSeqRef.current) {
        setResolvingAddress(false);
      }
    }
  };

  const selectCoordinates = (lat, lng, options = {}) => {
    const latStr = formatCoord(lat);
    const lngStr = formatCoord(lng);
    setGeoError("");
    setSearchError("");

    if (options.flyTo) {
      setTargetView({
        lat: Number(latStr),
        lng: Number(lngStr),
        zoom: SELECTED_ZOOM,
        seq: Date.now(),
      });
    }

    if (typeof options.knownAddress === "string" && options.knownAddress.trim()) {
      reverseSeqRef.current += 1;
      reverseAbortRef.current?.abort();
      setResolvingAddress(false);
      setAddressFallback(false);
      onChange({
        latitude: latStr,
        longitude: lngStr,
        address: options.knownAddress.trim(),
      });
    } else {
      onChange({ latitude: latStr, longitude: lngStr, address: "" });
      reverseGeocode(lat, lng);
    }
  };

  const handleSearch = async () => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchMessage("");
      setSearchError("");
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearching(true);
    setSearchError("");
    setSearchMessage("");
    setGeoError("");

    try {
      let data = await queryNominatim(trimmed, lang, true, controller.signal);
      if (controller.signal.aborted) return;

      if (!Array.isArray(data) || data.length === 0) {
        data = await queryNominatim(trimmed, lang, false, controller.signal);
        if (controller.signal.aborted) return;
      }

      if (!Array.isArray(data) || data.length === 0) {
        setSearchResults([]);
        setSearchMessage(t("submit.mapNoResults"));
      } else {
        setSearchResults(data);
      }
    } catch (err) {
      if (err?.name === "AbortError") return;
      setSearchResults([]);
      setSearchError(t("submit.mapSearchError"));
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
      }
    }
  };

  const handleSelectSearchResult = (item) => {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    setSearchResults([]);
    setSearchMessage("");
    setSearchQuery(item.name || item.display_name?.split(",")[0] || "");
    selectCoordinates(lat, lng, {
      flyTo: true,
      knownAddress: item.display_name || "",
    });
  };

  const handleUseCurrentLocation = () => {
    setGeoError("");
    setSearchError("");

    if (!navigator.geolocation) {
      setGeoError(t("submit.mapGeoUnsupported"));
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        selectCoordinates(position.coords.latitude, position.coords.longitude, {
          flyTo: true,
        });
      },
      (err) => {
        setLocating(false);
        if (err.code === 1) {
          setGeoError(t("submit.mapGeoDenied"));
        } else if (err.code === 2) {
          setGeoError(t("submit.mapGeoUnavailable"));
        } else if (err.code === 3) {
          setGeoError(t("submit.mapGeoTimeout"));
        } else {
          setGeoError(t("submit.mapGeoError"));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  };

  const handleClearSelection = () => {
    reverseSeqRef.current += 1;
    reverseAbortRef.current?.abort();
    setResolvingAddress(false);
    setAddressFallback(false);
    onChange({ latitude: "", longitude: "", address: "" });
  };

  const markerEventHandlers = useMemo(
    () => ({
      dragend(event) {
        const nextPos = event.target.getLatLng();
        selectCoordinates(nextPos.lat, nextPos.lng, { flyTo: false });
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, onChange]
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <Label htmlFor="map-place-search">
          {t("submit.mapSectionLabel")} {required && "*"}
        </Label>
        <span className="text-xs text-muted-foreground">
          {t("submit.mapHelperHint")}
        </span>
      </div>

      {/* Search bar + Use My Current Location */}
      <div className="relative z-20 space-y-2">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search
              size={16}
              strokeWidth={2}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="map-place-search"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setSearchResults([]);
                  setSearchMessage("");
                  setSearchError("");
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSearch();
                }
              }}
              placeholder={t("submit.mapSearchPlaceholder")}
              className="pl-9 pr-8"
              autoComplete="off"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchResults([]);
                  setSearchMessage("");
                  setSearchError("");
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={t("submit.mapClearPin")}
              >
                <X size={14} strokeWidth={2} />
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 flex-1 sm:flex-initial"
              onClick={handleSearch}
              disabled={searching || !searchQuery.trim()}
            >
              {searching ? (
                <Loader2 size={15} strokeWidth={2} className="animate-spin" />
              ) : (
                <Search size={15} strokeWidth={2} />
              )}
              {searching ? t("submit.mapSearching") : t("common.search")}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 flex-1 sm:flex-initial"
              onClick={handleUseCurrentLocation}
              disabled={locating}
            >
              {locating ? (
                <Loader2 size={15} strokeWidth={2} className="animate-spin" />
              ) : (
                <LocateFixed size={15} strokeWidth={2} />
              )}
              {locating ? t("submit.mapLocating") : t("submit.useMyLocation")}
            </Button>
          </div>
        </div>

        {/* Search results dropdown */}
        {searchResults.length > 0 && (
          <div
            role="listbox"
            aria-label={t("submit.mapSearchResultsLabel")}
            className="max-h-56 overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-md divide-y divide-border"
          >
            {searchResults.map((item) => (
              <button
                key={`${item.place_id}-${item.lat}-${item.lon}`}
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => handleSelectSearchResult(item)}
                className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent cursor-pointer"
              >
                <MapPin
                  size={16}
                  strokeWidth={2}
                  className="mt-0.5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">
                    {item.name || item.display_name?.split(",")[0]}
                  </p>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {item.display_name}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {searchMessage && (
          <p className="text-xs text-muted-foreground">{searchMessage}</p>
        )}

        {(searchError || geoError) && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
          >
            <AlertCircle size={15} strokeWidth={2} className="mt-0.5 shrink-0" />
            <span>{geoError || searchError}</span>
          </div>
        )}
      </div>

      {/* Interactive OpenStreetMap */}
      <div
        className={cn(
          "relative z-0 isolate overflow-hidden rounded-lg border bg-muted/30 transition-colors",
          error ? "border-destructive ring-1 ring-destructive/30" : "border-border"
        )}
      >
        <MapContainer
          center={hasSelection ? [parsedLat, parsedLng] : PHNOM_PENH_CENTER}
          zoom={hasSelection ? SELECTED_ZOOM : DEFAULT_ZOOM}
          maxZoom={MAX_MAP_ZOOM}
          scrollWheelZoom
          className={cn("h-[280px] w-full sm:h-[340px] md:h-[380px]", mapClassName)}
        >
          <MapTileLayers layer={mapLayer} />
          <MapEventsHandler
            onPick={(lat, lng) => selectCoordinates(lat, lng, { flyTo: false })}
          />
          <MapViewportSync targetView={targetView} />
          {hasSelection && (
            <Marker
              position={[parsedLat, parsedLng]}
              draggable
              icon={pinIcon}
              eventHandlers={markerEventHandlers}
            />
          )}
        </MapContainer>
        <MapLayerToggle layer={mapLayer} onChange={setMapLayer} t={t} />
      </div>

      {/* Selected Location Summary below the map */}
      {hasSelection ? (
        <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t("submit.mapSelectedTitle")}</span>
            </div>
            <button
              type="button"
              onClick={handleClearSelection}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X size={13} strokeWidth={2} />
              {t("submit.mapClearPin")}
            </button>
          </div>

          <div className="flex items-start gap-2 text-sm text-foreground">
            <MapPin
              size={16}
              strokeWidth={2}
              className="mt-0.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <span className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                {t("submit.mapAddressLabel")}
              </span>
              {resolvingAddress ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 size={13} strokeWidth={2} className="animate-spin" />
                  {t("submit.mapResolvingAddress")}
                </span>
              ) : address ? (
                <p className="text-xs leading-relaxed text-foreground break-words">
                  {address}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {addressFallback
                    ? t("submit.mapAddressUnavailable")
                    : t("submit.mapAddressNotFound")}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <div className="rounded-md border border-border bg-background px-3 py-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                {t("submit.mapLatitudeLabel")}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                {latitude}
              </span>
            </div>
            <div className="rounded-md border border-border bg-background px-3 py-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                {t("submit.mapLongitudeLabel")}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                {longitude}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "flex items-center gap-2 rounded-lg border border-dashed px-3.5 py-2.5 text-xs",
            error
              ? "border-destructive bg-destructive/5 text-destructive"
              : "border-border bg-muted/20 text-muted-foreground"
          )}
        >
          {error ? (
            <AlertCircle size={15} strokeWidth={2} className="shrink-0" />
          ) : (
            <MapPin size={15} strokeWidth={2} className="shrink-0" />
          )}
          <span>{error || t("submit.mapNoPinSelected")}</span>
        </div>
      )}

      {error && hasSelection && (
        <p className="text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}

export function LocationPreviewMap({ latitude, longitude, className }) {
  const { t } = useTranslation();
  const [mapLayer, setMapLayer] = useState("street");
  const lat = Number(latitude);
  const lng = Number(longitude);
  const valid =
    latitude !== "" &&
    latitude != null &&
    longitude !== "" &&
    longitude != null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng);

  if (!valid) return null;

  return (
    <div
      className={cn(
        "relative z-0 isolate overflow-hidden rounded-lg border border-border bg-muted/30",
        className
      )}
    >
      <MapContainer
        key={`${lat}-${lng}`}
        center={[lat, lng]}
        zoom={SELECTED_ZOOM}
        maxZoom={MAX_MAP_ZOOM}
        scrollWheelZoom={false}
        className="h-[180px] w-full"
      >
        <MapTileLayers layer={mapLayer} />
        <MapViewportSync targetView={null} />
        <Marker position={[lat, lng]} icon={pinIcon} />
      </MapContainer>
      <MapLayerToggle layer={mapLayer} onChange={setMapLayer} t={t} />
    </div>
  );
}
