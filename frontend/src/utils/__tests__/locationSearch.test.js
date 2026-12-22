import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyManualDragToSelection,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPinUrl,
  buildGoogleMapsViewUrl,
  buildReportDirectionsUrl,
  buildReportViewMapUrl,
  clearLocationCaches,
  configureNominatimThrottleForTests,
  createSelectionFromSearchResult,
  extractStructuredLocation,
  formatCoordForBackend,
  isPointInGeoJson,
  rankSearchResults,
  resolveAreaBoundary,
  resolveAreaContext,
  searchPlacesInArea,
  updateSelectionAddress,
  validateCoordinatesForArea,
  waitForNominatimSlot,
} from "../locationSearch";

const LUCKY_PHNOM_PENH = {
  place_id: 101,
  name: "Lucky Supermarket",
  lat: "11.5887674",
  lon: "104.9273795",
  display_name: "Lucky Supermarket, 6, Sangkat Chroy Changvar, Khan Chroy Changvar, Phnom Penh, Cambodia",
  address: {
    shop: "Lucky Supermarket",
    road: "6",
    village: "Sangkat Chroy Changvar",
    town: "Khan Chroy Changvar",
    state: "Phnom Penh",
    "ISO3166-2-lvl4": "KH-12",
    country: "Cambodia",
  },
};

const LUCKY_KANDAL = {
  place_id: 102,
  name: "Lucky Supermarket",
  lat: "11.4931523",
  lon: "104.9437506",
  display_name: "Lucky Supermarket, National Highway 2, Ta Khmau, Kandal, Cambodia",
  address: {
    shop: "Lucky Supermarket",
    road: "National Highway 2",
    village: "Sangkat Chak Angrae Kraom",
    city: "Ta Khmau",
    state: "Kandal",
    "ISO3166-2-lvl4": "KH-8",
    country: "Cambodia",
  },
};

const LUCKY_BATTAMBANG = {
  place_id: 103,
  name: "Lucky Supermarket",
  lat: "13.1070263",
  lon: "103.1967435",
  display_name: "Lucky Supermarket, Street 524, Battambang, 021402, Cambodia",
  address: {
    shop: "Lucky Supermarket",
    road: "Street 524",
    city: "Battambang",
    county: "Battambang",
    state: "Battambang",
    "ISO3166-2-lvl4": "KH-2",
    postcode: "021402",
    country: "Cambodia",
  },
};

describe("Area-aware location search, ranking, and validation", () => {
  beforeEach(() => {
    clearLocationCaches();
    configureNominatimThrottleForTests(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    configureNominatimThrottleForTests();
  });

  it("extracts structured fields with full 6+ decimal precision and prioritizes Battambang over Phnom Penh and Kandal", () => {
    const areaContext = resolveAreaContext("Battambang City");
    const ranked = rankSearchResults(
      [LUCKY_PHNOM_PENH, LUCKY_KANDAL, LUCKY_BATTAMBANG],
      "Lucky Supermarket",
      areaContext
    );

    expect(ranked[0].placeId).toBe(103);
    expect(ranked[0].name).toBe("Lucky Supermarket");
    expect(ranked[0].street).toBe("Street 524");
    expect(ranked[0].city).toBe("Battambang");
    expect(ranked[0].province).toBe("Battambang");
    expect(ranked[0].cityProvince).toBe("Battambang");
    expect(ranked[0].country).toBe("Cambodia");
    // Preserves full 7-decimal precision from Nominatim (does not prematurely round).
    expect(ranked[0].latitude).toBe("13.1070263");
    expect(ranked[0].longitude).toBe("103.1967435");
    expect(ranked[0].lat).toBe(13.1070263);
    expect(ranked[0].lng).toBe(103.1967435);
    expect(ranked[0].inSelectedArea).toBe(true);
    expect(ranked[1].inSelectedArea).toBe(false);
    expect(ranked[2].inSelectedArea).toBe(false);
    // Backend save helper adapts to Django's 6-decimal field only at submission time.
    expect(formatCoordForBackend("13.1070263")).toBe("13.107026");
  });

  it("searchPlacesInArea uses bounded Battambang viewbox and excludes unrelated provinces when local match exists", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [LUCKY_PHNOM_PENH, LUCKY_KANDAL, LUCKY_BATTAMBANG],
    });

    const outcome = await searchPlacesInArea({
      query: "Lucky Supermarket",
      areaName: "Battambang City",
      lang: "en",
      env: {},
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = fetchMock.mock.calls[0][0];
    expect(calledUrl).toContain("countrycodes=kh");
    expect(calledUrl).toContain("addressdetails=1");
    expect(calledUrl).toContain("limit=10");
    expect(calledUrl).toContain("bounded=1");
    expect(calledUrl).toContain("viewbox=102.6%2C13.55%2C103.65%2C12.5");
    expect(outcome.noLocalMatch).toBe(false);
    expect(outcome.showingOutsideFallback).toBe(false);
    expect(outcome.results).toHaveLength(1);
    expect(outcome.outsideResults).toEqual([]);
    expect(outcome.results[0].cityProvince).toBe("Battambang");
    expect(outcome.results[0].street).toBe("Street 524");
  });

  it("runs an unbounded fallback and labels results outside the selected area when bounded query has no local match", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [],
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [LUCKY_PHNOM_PENH, LUCKY_KANDAL],
      });

    const outcome = await searchPlacesInArea({
      query: "AEON Mall Sen Sok",
      areaName: "Battambang City",
      lang: "en",
      env: {},
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain("bounded=1");
    expect(fetchMock.mock.calls[1][0]).not.toContain("bounded=1");
    expect(fetchMock.mock.calls[1][0]).not.toContain("viewbox=");
    expect(outcome.noLocalMatch).toBe(true);
    expect(outcome.showingOutsideFallback).toBe(true);
    expect(outcome.results).toEqual([]);
    expect(outcome.outsideResults).toHaveLength(2);
    expect(outcome.outsideResults.every((r) => r.outsideSelectedArea === true)).toBe(true);
    expect(outcome.outsideResults.every((r) => r.inSelectedArea === false)).toBe(true);
  });

  it("ranks strictly by exact name > city/province > address match > geographic distance", () => {
    const areaContext = resolveAreaContext("Battambang City");
    const partialClose = {
      ...LUCKY_BATTAMBANG,
      place_id: 201,
      name: "Lucky Supermarket Express",
      lat: "13.1023000",
      lon: "103.1982000",
    };
    const exactMatch = {
      ...LUCKY_BATTAMBANG,
      place_id: 202,
      name: "Lucky Supermarket",
    };

    const ranked = rankSearchResults(
      [partialClose, exactMatch, LUCKY_PHNOM_PENH],
      "Lucky Supermarket",
      areaContext
    );
    expect(ranked[0].placeId).toBe(202);
    expect(ranked[1].placeId).toBe(101);
    expect(ranked[2].placeId).toBe(201);

    // Among two equally-named in-area places, closer distance wins.
    const furtherExact = {
      ...LUCKY_BATTAMBANG,
      place_id: 203,
      lat: "13.2000000",
      lon: "103.3000000",
      address: { ...LUCKY_BATTAMBANG.address, road: "Street 524" },
    };
    const distanceRanked = rankSearchResults(
      [furtherExact, exactMatch],
      "Lucky Supermarket",
      areaContext
    );
    expect(distanceRanked[0].placeId).toBe(202);
  });

  it("caches custom city boundary polygon from Nominatim and validates points with GeoJSON polygon geometry", async () => {
    const squarePolygon = {
      type: "Polygon",
      coordinates: [
        [
          [103.15, 13.05],
          [103.25, 13.05],
          [103.25, 13.15],
          [103.15, 13.15],
          [103.15, 13.05],
        ],
      ],
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [
        {
          lat: "13.10",
          lon: "103.20",
          boundingbox: ["13.05", "13.15", "103.15", "103.25"],
          geojson: squarePolygon,
        },
      ],
    });

    const first = await resolveAreaBoundary("Moung Ruessei District");
    const second = await resolveAreaBoundary("Moung Ruessei District");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("polygon_geojson=1");
    expect(second).toBe(first);

    expect(isPointInGeoJson(13.1, 103.2, squarePolygon)).toBe(true);
    expect(isPointInGeoJson(13.2, 103.2, squarePolygon)).toBe(false);

    expect(
      validateCoordinatesForArea({ latitude: 13.1, longitude: 103.2 }, first).outsideArea
    ).toBe(false);
    expect(
      validateCoordinatesForArea({ latitude: 13.2, longitude: 103.2 }, first).outsideArea
    ).toBe(true);
  });

  it("keeps address and coordinates in one unified selection object and preserves address on manual drag", () => {
    const areaContext = resolveAreaContext("Battambang City");
    const btb = extractStructuredLocation(LUCKY_BATTAMBANG);
    const selected = createSelectionFromSearchResult(btb);

    expect(selected).toMatchObject({
      name: "Lucky Supermarket",
      street: "Street 524",
      city: "Battambang",
      province: "Battambang",
      country: "Cambodia",
      lat: 13.1070263,
      lng: 103.1967435,
      source: "search",
      manuallyAdjusted: false,
    });

    // Dragging updates lat/lng and sets manuallyAdjusted=true without erasing name or address.
    const dragged = applyManualDragToSelection(selected, 13.1071542, 103.1969128);
    expect(dragged.name).toBe("Lucky Supermarket");
    expect(dragged.address).toBe(selected.address);
    expect(dragged.street).toBe("Street 524");
    expect(dragged.latitude).toBe("13.1071542");
    expect(dragged.longitude).toBe("103.1969128");
    expect(dragged.manuallyAdjusted).toBe(true);

    // User can edit the address text cleanly inside the same object.
    const edited = updateSelectionAddress(dragged, "Lucky Supermarket, Front Entrance, St 524");
    expect(edited.address).toBe("Lucky Supermarket, Front Entrance, St 524");
    expect(edited.latitude).toBe("13.1071542");

    // Dragging the marker outside Battambang triggers outsideArea warning.
    const draggedOutside = applyManualDragToSelection(selected, 11.5564, 104.9282);
    expect(
      validateCoordinatesForArea(
        { latitude: draggedOutside.lat, longitude: draggedOutside.lng, structured: draggedOutside },
        areaContext
      ).outsideArea
    ).toBe(true);

    // Dragging an initially Phnom Penh pin INTO Battambang clears the outside warning.
    const ppSelection = createSelectionFromSearchResult(
      extractStructuredLocation(LUCKY_PHNOM_PENH)
    );
    expect(
      validateCoordinatesForArea(
        { latitude: ppSelection.lat, longitude: ppSelection.lng, structured: ppSelection },
        areaContext
      ).outsideArea
    ).toBe(true);
    const draggedIntoBattambang = applyManualDragToSelection(ppSelection, 13.107, 103.1967);
    expect(
      validateCoordinatesForArea(
        {
          latitude: draggedIntoBattambang.lat,
          longitude: draggedIntoBattambang.lng,
          structured: draggedIntoBattambang,
        },
        areaContext
      ).outsideArea
    ).toBe(false);
  });

  it("enforces Nominatim throttle interval and aborts cleanly when cancelled", async () => {
    configureNominatimThrottleForTests(40);
    const start = Date.now();
    await waitForNominatimSlot();
    await waitForNominatimSlot();
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(30);

    const controller = new AbortController();
    controller.abort();
    await expect(waitForNominatimSlot(controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("builds exact coordinate-only Google Maps pin and directions URLs without name or address", () => {
    expect(buildGoogleMapsPinUrl("13.1070263", "103.1967435")).toBe(
      "https://www.google.com/maps/search/?api=1&query=13.1070263,103.1967435"
    );
    expect(buildGoogleMapsDirectionsUrl("13.1070263", "103.1967435")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=13.1070263,103.1967435"
    );
    expect(buildGoogleMapsPinUrl("", "")).toBe("");
    expect(buildGoogleMapsPinUrl(null, null)).toBe("");
    expect(buildGoogleMapsDirectionsUrl("", "")).toBe("");
    expect(buildGoogleMapsDirectionsUrl("   ", "103.1967435")).toBe("");
    expect(buildGoogleMapsDirectionsUrl(null, undefined)).toBe("");
  });

  describe("buildGoogleMapsViewUrl", () => {
    const FOREST_SEARCH_SELECTION = {
      name: "Forest",
      street: "Street 159D",
      district: "Sangkat Svay Pao",
      city: "Battambang",
      province: "Battambang",
      cityProvince: "Battambang",
      country: "Cambodia",
      lat: 13.1029121,
      lng: 103.2011916,
      latitude: "13.1029121",
      longitude: "103.2011916",
      address: "Forest, Street 159D, Sangkat Svay Pao, Battambang, Cambodia",
      source: "search",
      manuallyAdjusted: false,
    };

    it("builds a name + city/province viewport URL for an unadjusted search result with no street address", () => {
      const url = buildGoogleMapsViewUrl(FOREST_SEARCH_SELECTION);
      expect(url).toBe(
        "https://www.google.com/maps/search/Forest+Battambang/@13.1029121,103.2011916,18z"
      );
      expect(url).toContain("Forest");
      expect(url).toContain("Battambang");
      expect(url).toContain("13.1029121,103.2011916");
      expect(url).not.toContain("159D");
      expect(url).not.toContain("Svay");

      // Also supports source: "google_link" and "saved" when named and not manually adjusted.
      expect(
        buildGoogleMapsViewUrl({
          ...FOREST_SEARCH_SELECTION,
          name: "Forest Coffee and Bakery",
          source: "google_link",
        })
      ).toBe(
        "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang/@13.1029121,103.2011916,18z"
      );

      expect(
        buildGoogleMapsViewUrl({
          name: "Forest Coffee and Bakery",
          cityProvince: "Battambang City",
          latitude: "13.102840",
          longitude: "103.201342",
          source: "saved",
          manuallyAdjusted: false,
        })
      ).toBe(
        "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang+City/@13.102840,103.201342,18z"
      );

      // Saved location with empty name falls back to coordinate-only link.
      expect(
        buildGoogleMapsViewUrl({
          name: "",
          cityProvince: "Battambang City",
          latitude: "13.102840",
          longitude: "103.201342",
          source: "saved",
          manuallyAdjusted: false,
        })
      ).toBe("https://www.google.com/maps/search/?api=1&query=13.102840,103.201342");
    });

    it("falls back to the exact coordinate-only URL when manuallyAdjusted is true", () => {
      const url = buildGoogleMapsViewUrl({
        ...FOREST_SEARCH_SELECTION,
        manuallyAdjusted: true,
      });
      expect(url).toBe(
        buildGoogleMapsPinUrl("13.1029121", "103.2011916")
      );
    });

    it("returns the coordinate-only URL for map_click, gps, or empty-name records", () => {
      expect(
        buildGoogleMapsViewUrl({
          name: "",
          cityProvince: "Battambang",
          latitude: "13.1029121",
          longitude: "103.2011916",
          source: "map_click",
          manuallyAdjusted: false,
        })
      ).toBe("https://www.google.com/maps/search/?api=1&query=13.1029121,103.2011916");

      expect(
        buildGoogleMapsViewUrl({
          name: "",
          cityProvince: "Battambang",
          latitude: "13.1029121",
          longitude: "103.2011916",
          source: "gps",
          manuallyAdjusted: false,
        })
      ).toBe("https://www.google.com/maps/search/?api=1&query=13.1029121,103.2011916");

      // Empty name on a saved record falls back to the coordinate-only URL.
      expect(
        buildGoogleMapsViewUrl({
          name: "",
          areaName: "Battambang City",
          address: "Street 1, Battambang",
          latitude: "13.100425",
          longitude: "103.197778",
        })
      ).toBe("https://www.google.com/maps/search/?api=1&query=13.100425,103.197778");
    });

    it("builds a name-based link for saved records (treating omitted manuallyAdjusted as not adjusted) and falls back to saved address when areaName is empty", () => {
      expect(
        buildGoogleMapsViewUrl({
          name: "Space Coffee",
          areaName: "Battambang City",
          address: "Street 1, Battambang, Cambodia",
          latitude: "13.100425",
          longitude: "103.197778",
        })
      ).toBe(
        "https://www.google.com/maps/search/Space+Coffee+Battambang+City/@13.100425,103.197778,18z"
      );

      // When areaName is empty, falls back to saved address text.
      expect(
        buildGoogleMapsViewUrl({
          name: "Space Coffee",
          areaName: "",
          address: "Battambang, Cambodia",
          latitude: "13.100425",
          longitude: "103.197778",
        })
      ).toBe(
        "https://www.google.com/maps/search/Space+Coffee+Battambang%2C+Cambodia/@13.100425,103.197778,18z"
      );

      // Never puts raw coordinates from address text into the search query.
      expect(
        buildGoogleMapsViewUrl({
          name: "Space Coffee",
          areaName: "",
          address: "13.100425, 103.197778",
          latitude: "13.100425",
          longitude: "103.197778",
        })
      ).toBe(
        "https://www.google.com/maps/search/Space+Coffee/@13.100425,103.197778,18z"
      );
    });

    it("encodes special characters in business names cleanly with spaces as +", () => {
      const url = buildGoogleMapsViewUrl({
        ...FOREST_SEARCH_SELECTION,
        name: "Café & Bakery #1",
        cityProvince: "",
        city: "Battambang",
      });
      expect(url).toBe(
        "https://www.google.com/maps/search/Caf%C3%A9+%26+Bakery+%231+Battambang/@13.1029121,103.2011916,18z"
      );
    });

    it("returns empty string for missing or non-finite coordinates", () => {
      expect(buildGoogleMapsViewUrl(null)).toBe("");
      expect(buildGoogleMapsViewUrl({})).toBe("");
      expect(
        buildGoogleMapsViewUrl({
          ...FOREST_SEARCH_SELECTION,
          lat: NaN,
          lng: NaN,
          latitude: "",
          longitude: "",
        })
      ).toBe("");
      expect(
        buildGoogleMapsViewUrl({
          ...FOREST_SEARCH_SELECTION,
          lat: Infinity,
          latitude: "not-a-number",
          longitude: "103.2011916",
        })
      ).toBe("");
    });
  });

  describe("buildReportViewMapUrl and buildReportDirectionsUrl", () => {
    it("matches the Catalog Locations list URL for cards #51 (Forest Coffee and Bakery) and #50 (Space Coffee)", () => {
      const catalogForest = {
        id: 17,
        name: "Forest Coffee and Bakery",
        area_name: "Battambang City",
        address: "Forest, Street 159D, Battambang, Cambodia",
        latitude: "13.102912",
        longitude: "103.201192",
      };
      const queueCard51 = {
        id: 51,
        item_name: "Latte",
        location: 17,
        location_name: "Forest Coffee and Bakery",
        location_area_name: "Battambang City",
        location_address: "Forest, Street 159D, Battambang, Cambodia",
        location_latitude: "13.102912",
        location_longitude: "103.201192",
      };

      const catalogSpace = {
        id: 16,
        name: "Space Coffee",
        area_name: "Battambang City",
        address: "Space Coffee, Street 110, Battambang, Cambodia",
        latitude: "13.100425",
        longitude: "103.197778",
      };
      const queueCard50 = {
        id: 50,
        item_name: "Pork",
        location: 16,
        location_name: "Space Coffee",
        location_area_name: "Battambang City",
        location_address: "Space Coffee, Street 110, Battambang, Cambodia",
        location_latitude: "13.100425",
        location_longitude: "103.197778",
      };

      const expectedForestView = buildGoogleMapsViewUrl({
        name: catalogForest.name,
        areaName: catalogForest.area_name,
        address: catalogForest.address,
        latitude: catalogForest.latitude,
        longitude: catalogForest.longitude,
      });
      const expectedSpaceView = buildGoogleMapsViewUrl({
        name: catalogSpace.name,
        areaName: catalogSpace.area_name,
        address: catalogSpace.address,
        latitude: catalogSpace.latitude,
        longitude: catalogSpace.longitude,
      });

      expect(buildReportViewMapUrl(queueCard51)).toBe(expectedForestView);
      expect(buildReportViewMapUrl(queueCard51)).toBe(
        "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang+City/@13.102912,103.201192,18z"
      );
      expect(buildReportDirectionsUrl(queueCard51)).toBe(
        "https://www.google.com/maps/dir/?api=1&destination=13.102912,103.201192"
      );

      expect(buildReportViewMapUrl(queueCard50)).toBe(expectedSpaceView);
      expect(buildReportViewMapUrl(queueCard50)).toBe(
        "https://www.google.com/maps/search/Space+Coffee+Battambang+City/@13.100425,103.197778,18z"
      );
      expect(buildReportDirectionsUrl(queueCard50)).toBe(
        "https://www.google.com/maps/dir/?api=1&destination=13.100425,103.197778"
      );
    });

    it("prefers the linked catalog location record over report-level fields when both exist", () => {
      const reportWithNestedLocation = {
        id: 51,
        name: "Old Submit Name",
        area_name: "Old Area",
        latitude: "13.102912",
        longitude: "103.201192",
        location: {
          id: 17,
          name: "Forest Coffee and Bakery",
          area_name: "Battambang City",
          address: "Forest, Street 159D, Battambang, Cambodia",
          latitude: "13.102840",
          longitude: "103.201342",
        },
      };

      expect(buildReportViewMapUrl(reportWithNestedLocation)).toBe(
        "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang+City/@13.102840,103.201342,18z"
      );
      expect(buildReportDirectionsUrl(reportWithNestedLocation)).toBe(
        "https://www.google.com/maps/dir/?api=1&destination=13.102840,103.201342"
      );
    });

    it("falls back to the report's own values when no linked catalog location data is available", () => {
      const unlinkedReport = {
        id: 99,
        location: null,
        location_latitude: null,
        location_longitude: null,
        new_place_name: "Riverside Noodle Stall",
        area_name: "Riverside area",
        new_place_address: "Street 1, Battambang",
        latitude: "13.102500",
        longitude: "103.201500",
      };

      expect(buildReportViewMapUrl(unlinkedReport)).toBe(
        "https://www.google.com/maps/search/Riverside+Noodle+Stall+Riverside+area/@13.102500,103.201500,18z"
      );
      expect(buildReportDirectionsUrl(unlinkedReport)).toBe(
        "https://www.google.com/maps/dir/?api=1&destination=13.102500,103.201500"
      );
    });

    it("returns empty string for reports with no coordinates", () => {
      const unpinnedReport = {
        id: 52,
        location_name: "Unpinned Stall",
        area_name: "Battambang City",
        location_latitude: null,
        location_longitude: null,
      };
      expect(buildReportViewMapUrl(unpinnedReport)).toBe("");
      expect(buildReportDirectionsUrl(unpinnedReport)).toBe("");
    });
  });
});
