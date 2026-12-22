import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Compass,
  ExternalLink,
  Layers,
  Link2,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  applyManualDragToSelection,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsViewUrl,
  createSelectionFromManualPin,
  createSelectionFromSearchResult,
  formatFullPrecisionCoord,
  resolveAreaContext,
  reverseGeocodePoint,
  SEARCH_DEBOUNCE_MS,
  searchPlacesInArea,
  updateSelectionAddress,
  validateCoordinatesForArea,
} from "@/utils/locationSearch";
import { parseGoogleMapsUrl } from "@/utils/googleMapsLink";
import {
  getConfiguredGeocoder,
  getTileConfig,
  OSM_FALLBACK_TILE_URL,
} from "@/utils/mapTiles";

const SELECTED_ZOOM = 18;
// A pasted Google pin within this distance of the current selection is treated as a
// correction of the same shop (keep name/address); farther away it is a different place.
const SAME_PLACE_METERS = 300;

function distanceMeters(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
}

export const OSM_TILE_URL = OSM_FALLBACK_TILE_URL;

const pinIcon = L.icon({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function buildInitialSelection(
  latitude,
  longitude,
  address,
  { name = "", areaName = "", source = "initial" } = {}
) {
  const latStr = formatFullPrecisionCoord(latitude);
  const lngStr = formatFullPrecisionCoord(longitude);
  const latNum = Number(latStr);
  const lngNum = Number(lngStr);
  if (!latStr || !lngStr || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
    return null;
  }
  const cleanName = String(name || "").trim();
  const cleanArea = cleanName ? String(areaName || "").trim() : "";
  const resolvedArea = cleanArea ? resolveAreaContext(cleanArea) : null;
  return {
    name: cleanName,
    street: "",
    district: "",
    city: resolvedArea?.city || "",
    province: resolvedArea?.province || "",
    cityProvince: cleanArea,
    country: "",
    isoState: "",
    lat: latNum,
    lng: lngNum,
    latitude: latStr,
    longitude: lngStr,
    address: String(address || ""),
    source,
    manuallyAdjusted: false,
  };
}

function MapTileLayers({ layer, tileEnv }) {
  const config = useMemo(() => getTileConfig(layer, tileEnv), [layer, tileEnv]);

  return (
    <TileLayer
      key={`${config.provider}-${config.layer}`}
      attribution={config.attribution}
      url={config.url}
      maxZoom={config.maxZoom}
      maxNativeZoom={config.maxNativeZoom}
      updateWhenIdle
      keepBuffer={1}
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

function MapViewportSync({ targetView, maxZoom }) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 180);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (Number.isFinite(maxZoom) && typeof map.setMaxZoom === "function") {
      map.setMaxZoom(maxZoom);
    }
  }, [map, maxZoom]);

  useEffect(() => {
    if (!targetView) return;
    const clampedZoom = Number.isFinite(maxZoom)
      ? Math.min(targetView.zoom, maxZoom)
      : targetView.zoom;
    map.flyTo([targetView.lat, targetView.lng], clampedZoom, {
      duration: 0.6,
    });
  }, [map, maxZoom, targetView]);

  return null;
}

export function LocationPickerMap({
  latitude,
  longitude,
  address,
  selectedAreaName = "",
  initialName = "",
  initialSource = "initial",
  onChange,
  onAreaValidationChange,
  error,
  required = true,
  mapClassName = "",
  autoSearchOnType,
  tileEnv,
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";

  const areaContext = useMemo(
    () => resolveAreaContext(selectedAreaName),
    [selectedAreaName]
  );

  const geocoder = useMemo(() => getConfiguredGeocoder(tileEnv), [tileEnv]);
  const enableAutoSearch =
    typeof autoSearchOnType === "boolean" ? autoSearchOnType : geocoder === "geoapify";

  // Unified selection object: address and coordinates ALWAYS come from this single object.
  const [selection, setSelection] = useState(() =>
    buildInitialSelection(latitude, longitude, address, {
      name: initialName,
      areaName: selectedAreaName,
      source: initialSource,
    })
  );
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [outsideResults, setOutsideResults] = useState([]);
  const [showingOutsideFallback, setShowingOutsideFallback] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState("");
  const [searchError, setSearchError] = useState("");

  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");

  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [addressFallback, setAddressFallback] = useState(false);
  const [outsideConfirmed, setOutsideConfirmed] = useState(false);
  const [targetView, setTargetView] = useState(null);
  const [mapLayer, setMapLayer] = useState("street");
  const [pasteLink, setPasteLink] = useState("");
  const [pasteMessage, setPasteMessage] = useState({ kind: "", text: "" });

  const tileConfig = useMemo(() => getTileConfig(mapLayer, tileEnv), [mapLayer, tileEnv]);

  const reverseSeqRef = useRef(0);
  const reverseAbortRef = useRef(null);
  const searchAbortRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const prevAreaKeyRef = useRef(areaContext.key);
  const userEditedAddressRef = useRef(false);

  // Sync external prop changes (e.g. parent clearing or loading a different record).
  useEffect(() => {
    const propLat = formatFullPrecisionCoord(latitude);
    const propLng = formatFullPrecisionCoord(longitude);
    const current = selectionRef.current;

    if (!propLat || !propLng) {
      if (current) {
        setSelection(null);
      }
      return;
    }

    const propAddr = String(address || "");
    const propName = String(initialName || "").trim();
    const propArea = propName ? String(selectedAreaName || "").trim() : "";

    if (
      !current ||
      current.latitude !== propLat ||
      current.longitude !== propLng ||
      current.address !== propAddr ||
      (current.source === "saved" &&
        !current.manuallyAdjusted &&
        (current.name !== propName || current.cityProvince !== propArea))
    ) {
      setSelection((prev) => {
        if (prev && prev.latitude === propLat && prev.longitude === propLng) {
          if (prev.source === "saved" && !prev.manuallyAdjusted) {
            const resolvedArea = propArea ? resolveAreaContext(propArea) : null;
            return {
              ...prev,
              address: propAddr,
              name: propName,
              city: resolvedArea?.city || "",
              province: resolvedArea?.province || "",
              cityProvince: propArea,
            };
          }
          return { ...prev, address: propAddr };
        }
        return buildInitialSelection(propLat, propLng, propAddr, {
          name: initialName,
          areaName: selectedAreaName,
          source: initialSource,
        });
      });
    }
  }, [latitude, longitude, address, initialName, initialSource, selectedAreaName]);

  const emitSelection = useCallback(
    (next) => {
      selectionRef.current = next;
      setSelection(next);
      if (!next) {
        onChange({ latitude: "", longitude: "", address: "", selection: null });
      } else {
        onChange({
          latitude: next.latitude,
          longitude: next.longitude,
          address: next.address,
          selection: next,
        });
      }
    },
    [onChange]
  );

  const hasSelection = Boolean(
    selection && Number.isFinite(selection.lat) && Number.isFinite(selection.lng)
  );

  const areaValidation = useMemo(() => {
    if (!hasSelection) {
      return { valid: true, outsideArea: false, detectedArea: "" };
    }
    return validateCoordinatesForArea(
      {
        latitude: selection.lat,
        longitude: selection.lng,
        structured: selection,
      },
      areaContext
    );
  }, [areaContext, hasSelection, selection]);

  useEffect(() => {
    onAreaValidationChange?.({
      outsideArea: areaValidation.outsideArea,
      confirmed: outsideConfirmed,
      detectedArea: areaValidation.detectedArea,
      areaLabel: areaContext.areaName,
    });
  }, [
    areaContext.areaName,
    areaValidation.detectedArea,
    areaValidation.outsideArea,
    onAreaValidationChange,
    outsideConfirmed,
  ]);

  useEffect(() => {
    if (prevAreaKeyRef.current !== areaContext.key) {
      prevAreaKeyRef.current = areaContext.key;
      searchAbortRef.current?.abort();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setSearching(false);
      setSearchResults([]);
      setOutsideResults([]);
      setShowingOutsideFallback(false);
      setSearchMessage("");
      setOutsideConfirmed(false);
      if (!hasSelection) {
        setTargetView({
          lat: areaContext.center[0],
          lng: areaContext.center[1],
          zoom: areaContext.zoom,
          seq: Date.now(),
        });
      }
    }
  }, [areaContext.center, areaContext.key, areaContext.zoom, hasSelection]);

  useEffect(() => {
    return () => {
      reverseAbortRef.current?.abort();
      searchAbortRef.current?.abort();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const populateInitialPinAddress = useCallback(
    async (lat, lng, source) => {
      const seq = ++reverseSeqRef.current;
      reverseAbortRef.current?.abort();
      const controller = new AbortController();
      reverseAbortRef.current = controller;

      setResolvingAddress(true);
      setAddressFallback(false);

      try {
        const structured = await reverseGeocodePoint(lat, lng, {
          lang,
          signal: controller.signal,
        });
        if (seq !== reverseSeqRef.current) return;
        // Never overwrite if the user already dragged the pin or edited the address text.
        if (selectionRef.current?.manuallyAdjusted || userEditedAddressRef.current) {
          return;
        }
        const resolvedAddress =
          structured.formattedAddress || structured.displayName || "";
        const nextSelection = createSelectionFromManualPin({
          lat,
          lng,
          source,
          structured,
          address: resolvedAddress,
        });
        setAddressFallback(!resolvedAddress);
        emitSelection(nextSelection);
      } catch (err) {
        if (err?.name === "AbortError") return;
        if (seq !== reverseSeqRef.current) return;
        setAddressFallback(true);
      } finally {
        if (seq === reverseSeqRef.current) {
          setResolvingAddress(false);
        }
      }
    },
    [emitSelection, lang]
  );

  const handleManualPick = useCallback(
    (lat, lng, { flyTo = false, source = "map_click" } = {}) => {
      setGeoError("");
      setSearchError("");
      setOutsideConfirmed(false);
      userEditedAddressRef.current = false;

      if (flyTo) {
        setTargetView({
          lat: Number(lat),
          lng: Number(lng),
          zoom: SELECTED_ZOOM,
          seq: Date.now(),
        });
      }

      const initialSelection = createSelectionFromManualPin({
        lat,
        lng,
        source,
      });
      emitSelection(initialSelection);
      populateInitialPinAddress(lat, lng, source);
    },
    [emitSelection, populateInitialPinAddress]
  );

  /**
   * Drag handler: updates ONLY lat/lng at full precision and marks the address
   * as "Adjusted manually". Never fires reverse geocoding and never overwrites
   * the chosen business name or address.
   */
  const handleMarkerDragEnd = useCallback(
    (nextLat, nextLng) => {
      reverseSeqRef.current += 1;
      reverseAbortRef.current?.abort();
      setResolvingAddress(false);
      setGeoError("");
      setSearchError("");
      setOutsideConfirmed(false);

      const updated = applyManualDragToSelection(
        selectionRef.current,
        nextLat,
        nextLng
      );
      emitSelection(updated);
    },
    [emitSelection]
  );

  const executeSearch = useCallback(
    async (rawQuery) => {
      const trimmed = String(rawQuery ?? "").trim();
      if (!trimmed) {
        searchAbortRef.current?.abort();
        setSearchResults([]);
        setOutsideResults([]);
        setShowingOutsideFallback(false);
        setSearchMessage("");
        setSearchError("");
        setSearching(false);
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
        const outcome = await searchPlacesInArea({
          query: trimmed,
          areaName: selectedAreaName,
          lang,
          signal: controller.signal,
          env: tileEnv,
        });
        if (controller.signal.aborted) return;

        // Never auto-select any search result — user must explicitly click one.
        if (outcome.results.length > 0) {
          setSearchResults(outcome.results);
          setOutsideResults([]);
          setShowingOutsideFallback(false);
          setSearchMessage("");
        } else if (outcome.showingOutsideFallback && outcome.outsideResults.length > 0) {
          setSearchResults([]);
          setOutsideResults(outcome.outsideResults);
          setShowingOutsideFallback(true);
          setSearchMessage(
            t("submit.mapNoLocalShowingElsewhere", { area: areaContext.areaName })
          );
        } else {
          setSearchResults([]);
          setOutsideResults([]);
          setShowingOutsideFallback(false);
          setSearchMessage(
            t("submit.mapNoLocalResults", { area: areaContext.areaName })
          );
        }
      } catch (err) {
        if (err?.name === "AbortError") return;
        setSearchResults([]);
        setOutsideResults([]);
        setShowingOutsideFallback(false);
        setSearchError(t("submit.mapSearchError"));
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    },
    [areaContext.areaName, lang, selectedAreaName, t, tileEnv]
  );

  const handleSearch = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    executeSearch(searchQuery);
  }, [executeSearch, searchQuery]);

  const handleSearchInputChange = (e) => {
    const nextValue = e.target.value;
    setSearchQuery(nextValue);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (!nextValue.trim()) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setOutsideResults([]);
      setShowingOutsideFallback(false);
      setSearchMessage("");
      setSearchError("");
      setSearching(false);
      return;
    }

    // Only auto-search on type (with >= 500ms debounce) when enabled (e.g. Geoapify);
    // Nominatim forbids client-side autocomplete spamming, so default mode waits for
    // explicit Search click or Enter.
    if (enableAutoSearch && nextValue.trim().length >= 3) {
      debounceTimerRef.current = setTimeout(() => {
        executeSearch(nextValue);
      }, SEARCH_DEBOUNCE_MS);
    }
  };

  const handleSelectSearchResult = (item) => {
    if (!Number.isFinite(item.latNum) || !Number.isFinite(item.lngNum)) return;

    reverseSeqRef.current += 1;
    reverseAbortRef.current?.abort();
    setResolvingAddress(false);
    setAddressFallback(false);
    setGeoError("");
    setSearchError("");
    setOutsideConfirmed(false);
    userEditedAddressRef.current = false;

    setSearchResults([]);
    setOutsideResults([]);
    setShowingOutsideFallback(false);
    setSearchMessage("");
    setSearchQuery(item.businessName || item.formattedAddress || "");

    const nextSelection = createSelectionFromSearchResult(item);
    setTargetView({
      lat: nextSelection.lat,
      lng: nextSelection.lng,
      zoom: SELECTED_ZOOM,
      seq: Date.now(),
    });
    emitSelection(nextSelection);
  };

  /**
   * Apply a pasted Google Maps place link. Uses Google's own business pin (!3d/!4d),
   * never the "@lat,lng" viewport center. Network-free: only parses the URL text.
   */
  const handleApplyGoogleLink = () => {
    const parsed = parseGoogleMapsUrl(pasteLink);

    if (!parsed.ok) {
      const messages = {
        "short-link": t("submit.mapPasteShortLink", {
          defaultValue:
            "Short links can't be read. Open the link in your browser and paste the full address-bar URL.",
        }),
        "not-google": t("submit.mapPasteNotGoogle", {
          defaultValue: "That doesn't look like a Google Maps link.",
        }),
      };
      setPasteMessage({
        kind: "error",
        text:
          messages[parsed.reason] ||
          t("submit.mapPasteNoCoords", {
            defaultValue: "No location found in that link.",
          }),
      });
      return;
    }

    if (parsed.source === "viewport") {
      // "@lat,lng" is only the map center, not the shop. Refuse instead of saving a wrong pin.
      setPasteMessage({
        kind: "error",
        text: t("submit.mapPasteViewportOnly", {
          defaultValue:
            "This link only has the map center. In Google Maps click the shop itself, then copy the URL again.",
        }),
      });
      return;
    }

    reverseSeqRef.current += 1;
    reverseAbortRef.current?.abort();
    setResolvingAddress(false);
    setGeoError("");
    setSearchError("");
    setOutsideConfirmed(false);
    setMapLayer("satellite"); // so the user can verify the pin sits on the building
    setTargetView({
      lat: parsed.lat,
      lng: parsed.lng,
      zoom: SELECTED_ZOOM,
      seq: Date.now(),
    });

    const current = selectionRef.current;
    const isSamePlace =
      current &&
      Number.isFinite(current.lat) &&
      Number.isFinite(current.lng) &&
      distanceMeters(current.lat, current.lng, parsed.lat, parsed.lng) <= SAME_PLACE_METERS;

    if (isSamePlace) {
      // Correcting the pin of the shop already chosen: keep its name and address.
      emitSelection(applyManualDragToSelection(current, parsed.lat, parsed.lng));
    } else {
      // A different place: start a fresh selection so name/address match the new pin.
      handleManualPick(parsed.lat, parsed.lng, {
        flyTo: false,
        source: "google_link",
      });
    }

    setPasteLink("");
    setPasteMessage({
      kind: "success",
      text: t("submit.mapPasteApplied", {
        defaultValue: "Pin moved to the Google Maps location. Check it on the satellite view.",
      }),
    });
  };

  const handleAddressTextChange = (e) => {
    if (!selectionRef.current) return;
    userEditedAddressRef.current = true;
    const updated = updateSelectionAddress(selectionRef.current, e.target.value);
    emitSelection(updated);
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
        handleManualPick(position.coords.latitude, position.coords.longitude, {
          flyTo: true,
          source: "gps",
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

  const handleRecenterToArea = () => {
    setTargetView({
      lat: areaContext.center[0],
      lng: areaContext.center[1],
      zoom: areaContext.zoom,
      seq: Date.now(),
    });
  };

  const handleClearSelection = () => {
    reverseSeqRef.current += 1;
    reverseAbortRef.current?.abort();
    setResolvingAddress(false);
    setAddressFallback(false);
    setOutsideConfirmed(false);
    userEditedAddressRef.current = false;
    emitSelection(null);
  };

  const markerEventHandlers = useMemo(
    () => ({
      dragend(event) {
        const nextPos = event.target.getLatLng();
        handleMarkerDragEnd(nextPos.lat, nextPos.lng);
      },
    }),
    [handleMarkerDragEnd]
  );

  const displayedResults =
    searchResults.length > 0 ? searchResults : outsideResults;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor="map-place-search">
            {t("submit.mapSectionLabel")} {required && "*"}
          </Label>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            <Compass size={11} strokeWidth={2} aria-hidden="true" />
            {t("submit.mapSearchScope", { area: areaContext.areaName })}
          </span>
        </div>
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
              onChange={handleSearchInputChange}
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
                  if (debounceTimerRef.current) {
                    clearTimeout(debounceTimerRef.current);
                    debounceTimerRef.current = null;
                  }
                  searchAbortRef.current?.abort();
                  setSearchQuery("");
                  setSearchResults([]);
                  setOutsideResults([]);
                  setShowingOutsideFallback(false);
                  setSearchMessage("");
                  setSearchError("");
                  setSearching(false);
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

        {/* Paste a Google Maps place link to use Google's exact shop pin */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Link2
              size={16}
              strokeWidth={2}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="map-paste-link"
              type="text"
              value={pasteLink}
              onChange={(e) => {
                setPasteLink(e.target.value);
                if (pasteMessage.text) setPasteMessage({ kind: "", text: "" });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (pasteLink.trim()) handleApplyGoogleLink();
                }
              }}
              aria-label={t("submit.mapPasteLabel", {
                defaultValue: "Paste Google Maps link",
              })}
              placeholder={t("submit.mapPastePlaceholder", {
                defaultValue: "Or paste a Google Maps link of the shop",
              })}
              className="pl-9"
              autoComplete="off"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 sm:flex-initial"
            onClick={handleApplyGoogleLink}
            disabled={!pasteLink.trim()}
          >
            {t("submit.mapPasteApply", { defaultValue: "Use link" })}
          </Button>
        </div>
        {pasteMessage.text && (
          <p
            role={pasteMessage.kind === "error" ? "alert" : "status"}
            className={cn(
              "text-xs",
              pasteMessage.kind === "error" ? "text-destructive" : "text-emerald-700"
            )}
          >
            {pasteMessage.text}
          </p>
        )}

        {searchMessage && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/75 px-3 py-2 text-xs text-amber-950"
          >
            <AlertTriangle size={15} strokeWidth={2} className="mt-0.5 shrink-0 text-amber-700" />
            <span>{searchMessage}</span>
          </div>
        )}

        {/* Ranked, area-aware search results dropdown */}
        {displayedResults.length > 0 && (
          <div
            role="listbox"
            aria-label={t("submit.mapSearchResultsLabel")}
            className="max-h-72 overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-md divide-y divide-border"
          >
            {displayedResults.map((item) => (
              <button
                key={`${item.placeId}-${item.latitude}-${item.longitude}`}
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => handleSelectSearchResult(item)}
                className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left text-sm transition-colors hover:bg-accent cursor-pointer"
              >
                <MapPin
                  size={16}
                  strokeWidth={2}
                  className={cn(
                    "mt-0.5 shrink-0",
                    item.outsideSelectedArea || showingOutsideFallback
                      ? "text-amber-700"
                      : "text-emerald-600"
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {item.businessName}
                      </p>
                      {(item.outsideSelectedArea || showingOutsideFallback) && (
                        <span className="shrink-0 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                          {t("submit.mapOutsideBadge", { area: areaContext.areaName })}
                        </span>
                      )}
                    </div>
                    {Number.isFinite(item.distanceKm) && (
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                        {item.distanceKm < 1
                          ? `${Math.round(item.distanceKm * 1000)} m`
                          : `${item.distanceKm.toFixed(1)} km`}
                      </span>
                    )}
                  </div>

                  <dl className="grid grid-cols-1 gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground sm:grid-cols-2">
                    <div>
                      <dt className="inline font-medium text-foreground/80">
                        {t("submit.mapFieldStreet")}:{" "}
                      </dt>
                      <dd className="inline">{item.street || "—"}</dd>
                    </div>
                    <div>
                      <dt className="inline font-medium text-foreground/80">
                        {t("submit.mapFieldDistrict")}:{" "}
                      </dt>
                      <dd className="inline">{item.district || "—"}</dd>
                    </div>
                    <div>
                      <dt className="inline font-medium text-foreground/80">
                        {t("submit.mapFieldCityProvince")}:{" "}
                      </dt>
                      <dd className="inline">{item.cityProvince || "—"}</dd>
                    </div>
                    <div>
                      <dt className="inline font-medium text-foreground/80">
                        {t("submit.mapFieldCountry")}:{" "}
                      </dt>
                      <dd className="inline">{item.country || "—"}</dd>
                    </div>
                  </dl>

                  <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {t("submit.mapLatitudeLabel")}: {item.latitude} ·{" "}
                    {t("submit.mapLongitudeLabel")}: {item.longitude}
                  </p>
                </div>
              </button>
            ))}
          </div>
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

      {/* Interactive Map */}
      <div
        className={cn(
          "relative z-0 isolate overflow-hidden rounded-lg border bg-muted/30 transition-colors",
          error ? "border-destructive ring-1 ring-destructive/30" : "border-border"
        )}
      >
        <MapContainer
          center={hasSelection ? [selection.lat, selection.lng] : areaContext.center}
          zoom={hasSelection ? Math.min(SELECTED_ZOOM, tileConfig.maxZoom) : areaContext.zoom}
          maxZoom={tileConfig.maxZoom}
          scrollWheelZoom
          className={cn("h-[280px] w-full sm:h-[340px] md:h-[380px]", mapClassName)}
        >
          <MapTileLayers layer={mapLayer} tileEnv={tileEnv} />
          <MapEventsHandler
            onPick={(lat, lng) => handleManualPick(lat, lng, { flyTo: false, source: "map_click" })}
          />
          <MapViewportSync targetView={targetView} maxZoom={tileConfig.maxZoom} />
          {hasSelection && (
            <Marker
              position={[selection.lat, selection.lng]}
              draggable
              icon={pinIcon}
              eventHandlers={markerEventHandlers}
            />
          )}
        </MapContainer>
        <MapLayerToggle layer={mapLayer} onChange={setMapLayer} t={t} />
      </div>

      {/* Outside-selected-area validation warning with Confirm & Adjust options */}
      {hasSelection && areaValidation.outsideArea && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950 space-y-2.5"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-amber-700" />
            <p className="leading-relaxed">
              {areaValidation.detectedArea
                ? t("submit.mapOutsideAreaDetected", {
                    area: areaContext.areaName,
                    detected: areaValidation.detectedArea,
                  })
                : t("submit.mapOutsideAreaGeneric", { area: areaContext.areaName })}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <label className="inline-flex items-center gap-2 font-medium text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-amber-400 accent-zinc-900"
                checked={outsideConfirmed}
                onChange={(e) => setOutsideConfirmed(e.target.checked)}
              />
              <span>{t("submit.mapConfirmOutsideLabel")}</span>
            </label>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 bg-background text-xs text-foreground"
              onClick={handleRecenterToArea}
            >
              <Compass size={13} strokeWidth={2} />
              {t("submit.mapAdjustLocation", { area: areaContext.areaName })}
            </Button>
          </div>
        </div>
      )}

      {/* Selected Location Summary below the map (single unified selection object) */}
      {hasSelection ? (
        <div className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 size={15} strokeWidth={2} aria-hidden="true" />
                <span>{t("submit.mapSelectedTitle")}</span>
              </div>
              {selection.manuallyAdjusted && (
                <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                  {t("submit.mapAdjustedManually")}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={buildGoogleMapsViewUrl(selection)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4 hover:text-amber-700"
              >
                <ExternalLink size={12} strokeWidth={2} />
                {t("manage.review.viewOnMap")}
              </a>
              <a
                href={buildGoogleMapsDirectionsUrl(selection.latitude, selection.longitude)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4 hover:text-amber-700"
              >
                <Navigation size={12} strokeWidth={2} />
                {t("itemDetail.directions")}
              </a>
              <button
                type="button"
                onClick={handleClearSelection}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X size={13} strokeWidth={2} />
                {t("submit.mapClearPin")}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 text-sm text-foreground">
            <MapPin
              size={16}
              strokeWidth={2}
              className="mt-1 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label
                htmlFor="map-selected-address"
                className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
              >
                {t("submit.mapAddressLabel")}
              </Label>

              {resolvingAddress ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 size={13} strokeWidth={2} className="animate-spin" />
                  {t("submit.mapResolvingAddress")}
                </span>
              ) : (
                <Input
                  id="map-selected-address"
                  type="text"
                  maxLength={255}
                  value={selection.address}
                  onChange={handleAddressTextChange}
                  placeholder={
                    addressFallback
                      ? t("submit.mapAddressUnavailable")
                      : t("submit.mapAddressEditablePlaceholder")
                  }
                  className="h-8 bg-background text-xs"
                />
              )}

              {!resolvingAddress &&
                (selection.name ||
                  selection.street ||
                  selection.district ||
                  selection.cityProvince ||
                  selection.country) && (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    {selection.name && (
                      <span>
                        <strong>{t("common.name")}:</strong> {selection.name}
                      </span>
                    )}
                    {selection.street && (
                      <span>
                        <strong>{t("submit.mapFieldStreet")}:</strong> {selection.street}
                      </span>
                    )}
                    {selection.district && (
                      <span>
                        <strong>{t("submit.mapFieldDistrict")}:</strong> {selection.district}
                      </span>
                    )}
                    {selection.cityProvince && (
                      <span>
                        <strong>{t("submit.mapFieldCityProvince")}:</strong>{" "}
                        {selection.cityProvince}
                      </span>
                    )}
                    {selection.country && (
                      <span>
                        <strong>{t("submit.mapFieldCountry")}:</strong> {selection.country}
                      </span>
                    )}
                  </div>
                )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <div className="rounded-md border border-border bg-background px-3 py-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                {t("submit.mapLatitudeLabel")}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                {selection.latitude}
              </span>
            </div>
            <div className="rounded-md border border-border bg-background px-3 py-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                {t("submit.mapLongitudeLabel")}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                {selection.longitude}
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

export function LocationPreviewMap({ latitude, longitude, className, tileEnv }) {
  const { t } = useTranslation();
  const [mapLayer, setMapLayer] = useState("street");
  const tileConfig = useMemo(() => getTileConfig(mapLayer, tileEnv), [mapLayer, tileEnv]);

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
        zoom={Math.min(SELECTED_ZOOM, tileConfig.maxZoom)}
        maxZoom={tileConfig.maxZoom}
        scrollWheelZoom={false}
        className="h-[180px] w-full"
      >
        <MapTileLayers layer={mapLayer} tileEnv={tileEnv} />
        <MapViewportSync targetView={null} maxZoom={tileConfig.maxZoom} />
        <Marker position={[lat, lng]} icon={pinIcon} />
      </MapContainer>
      <MapLayerToggle layer={mapLayer} onChange={setMapLayer} t={t} />
    </div>
  );
}
