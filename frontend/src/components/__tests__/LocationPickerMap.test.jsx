import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationPickerMap } from "../LocationPickerMap";
import { STADIA_LOCAL_STREET_URL } from "../../utils/mapTiles";
import {
  clearLocationCaches,
  configureNominatimThrottleForTests,
} from "../../utils/locationSearch";

let latestMarkerHandlers = null;

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children, maxZoom }) => (
    <div data-testid="leaflet-map" data-max-zoom={maxZoom}>
      {children}
    </div>
  ),
  TileLayer: ({ url, attribution, maxZoom, referrerPolicy }) => (
    <div
      data-testid="tile-layer"
      data-url={url}
      data-attribution={attribution}
      data-max-zoom={maxZoom}
      data-referrer-policy={referrerPolicy || ""}
    />
  ),
  Marker: ({ position, eventHandlers }) => {
    latestMarkerHandlers = eventHandlers;
    return (
      <div
        data-testid="map-marker"
        data-lat={position[0]}
        data-lng={position[1]}
      />
    );
  },
  useMap: () => ({
    invalidateSize: vi.fn(),
    flyTo: vi.fn(),
    setMaxZoom: vi.fn(),
  }),
  useMapEvents: () => null,
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
const mockI18n = { language: "en" };

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: mockI18n }),
}));

const LUCKY_BATTAMBANG_RAW = {
  place_id: 524,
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
    country: "Cambodia",
  },
};

const LUCKY_PHNOM_PENH_RAW = {
  place_id: 901,
  name: "Lucky Supermarket",
  lat: "11.5887674",
  lon: "104.9273795",
  display_name: "Lucky Supermarket, 6, Sangkat Chroy Changvar, Phnom Penh, Cambodia",
  address: {
    shop: "Lucky Supermarket",
    road: "6",
    town: "Khan Chroy Changvar",
    state: "Phnom Penh",
    "ISO3166-2-lvl4": "KH-12",
    country: "Cambodia",
  },
};

describe("LocationPickerMap", () => {
  beforeEach(() => {
    latestMarkerHandlers = null;
    clearLocationCaches();
    configureNominatimThrottleForTests(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    configureNominatimThrottleForTests();
  });

  it("renders configured MapTiler street & satellite tiles with provider attribution, maxZoom, and no referrerPolicy suppression", async () => {
    const user = userEvent.setup();
    render(
      <LocationPickerMap
        latitude=""
        longitude=""
        address=""
        selectedAreaName="Battambang City"
        onChange={vi.fn()}
        tileEnv={{ VITE_MAPTILER_KEY: "demo-key" }}
      />
    );

    const tile = screen.getByTestId("tile-layer");
    expect(tile).toHaveAttribute(
      "data-url",
      "https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=demo-key"
    );
    expect(tile.getAttribute("data-attribution")).toContain("MapTiler");
    expect(tile.getAttribute("data-attribution")).toContain("OpenStreetMap");
    expect(tile).toHaveAttribute("data-max-zoom", "20");
    expect(tile).toHaveAttribute("data-referrer-policy", "");

    await user.click(screen.getByRole("button", { name: /submit\.mapLayerSatellite/ }));
    const satLayers = screen.getAllByTestId("tile-layer");
    expect(satLayers).toHaveLength(1);
    expect(satLayers[0]).toHaveAttribute(
      "data-url",
      "https://api.maptiler.com/maps/hybrid/256/{z}/{x}/{y}.jpg?key=demo-key"
    );
  });

  it("uses Stadia Maps localhost tiles (avoiding volunteer OSM tiles) when running on localhost without keys", () => {
    render(
      <LocationPickerMap
        latitude=""
        longitude=""
        address=""
        selectedAreaName="Battambang City"
        onChange={vi.fn()}
        tileEnv={{}}
      />
    );
    const tile = screen.getByTestId("tile-layer");
    expect(tile).toHaveAttribute("data-url", STADIA_LOCAL_STREET_URL);
    expect(tile.getAttribute("data-attribution")).toContain("Stadia Maps");
    expect(tile.getAttribute("data-attribution")).toContain("OpenStreetMap");
    expect(tile).toHaveAttribute("data-max-zoom", "20");
  });

  it("does not spam Nominatim while typing, searches Lucky Supermarket in Battambang without auto-selecting, and saves full-precision coordinates on click", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [LUCKY_PHNOM_PENH_RAW, LUCKY_BATTAMBANG_RAW],
    });

    const handleChange = vi.fn();
    const user = userEvent.setup();

    render(
      <LocationPickerMap
        latitude=""
        longitude=""
        address=""
        selectedAreaName="Battambang City"
        onChange={handleChange}
        tileEnv={{}}
      />
    );

    await user.type(screen.getByLabelText(/submit\.mapSectionLabel/), "Lucky Supermarket");
    // Zero request storms while typing in default Nominatim mode.
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "common.search" }));

    const options = await screen.findAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("Lucky Supermarket");
    expect(options[0]).toHaveTextContent("Street 524");
    expect(options[0]).toHaveTextContent("Battambang");
    expect(options[0]).toHaveTextContent("Cambodia");
    expect(options[0]).toHaveTextContent("13.1070263");
    expect(options[0]).toHaveTextContent("103.1967435");

    // Must never auto-select before user clicks.
    expect(handleChange).not.toHaveBeenCalled();

    await user.click(options[0]);

    await waitFor(() =>
      expect(handleChange).toHaveBeenCalledWith(
        expect.objectContaining({
          latitude: "13.1070263",
          longitude: "103.1967435",
          address: "Lucky Supermarket, Street 524, Battambang, Cambodia",
          selection: expect.objectContaining({
            name: "Lucky Supermarket",
            street: "Street 524",
            city: "Battambang",
            province: "Battambang",
            country: "Cambodia",
            lat: 13.1070263,
            lng: 103.1967435,
            source: "search",
            manuallyAdjusted: false,
          }),
        })
      )
    );
  });

  it("shows outside-area fallback banner and badges when no match exists in Battambang, and warns on selecting Phnom Penh", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [LUCKY_PHNOM_PENH_RAW] });

    const handleChange = vi.fn();
    const user = userEvent.setup();

    render(
      <LocationPickerMap
        latitude=""
        longitude=""
        address=""
        selectedAreaName="Battambang City"
        onChange={handleChange}
        tileEnv={{}}
      />
    );

    await user.type(screen.getByLabelText(/submit\.mapSectionLabel/), "Chroy Changvar");
    await user.click(screen.getByRole("button", { name: "common.search" }));

    expect(
      await screen.findByText(/submit\.mapNoLocalShowingElsewhere/)
    ).toBeInTheDocument();
    const option = await screen.findByRole("option");
    expect(option).toHaveTextContent(/submit\.mapOutsideBadge/);
    expect(handleChange).not.toHaveBeenCalled();

    await user.click(option);

    expect(
      await screen.findByText(/submit\.mapOutsideAreaDetected/)
    ).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /submit\.mapAdjustLocation/ })
    ).toBeInTheDocument();
  });

  it("updates coordinates on marker drag, marks Adjusted manually, does NOT reverse-geocode or overwrite address, and lets user edit address text", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [LUCKY_BATTAMBANG_RAW],
    });

    const handleChange = vi.fn();
    const user = userEvent.setup();

    render(
      <LocationPickerMap
        latitude=""
        longitude=""
        address=""
        selectedAreaName="Battambang City"
        onChange={handleChange}
        tileEnv={{}}
      />
    );

    await user.type(screen.getByLabelText(/submit\.mapSectionLabel/), "Lucky Supermarket");
    await user.click(screen.getByRole("button", { name: "common.search" }));
    await user.click(await screen.findByRole("option"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(latestMarkerHandlers?.dragend).toBeTypeOf("function");

    // Simulate dragging the marker slightly onto the shop entrance.
    act(() => {
      latestMarkerHandlers.dragend({
        target: {
          getLatLng: () => ({ lat: 13.1071542, lng: 103.1968891 }),
        },
      });
    });

    // Must NOT fire any reverse-geocoding request on drag.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("submit.mapAdjustedManually")).toBeInTheDocument();

    const addressInput = screen.getByLabelText("submit.mapAddressLabel");
    expect(addressInput).toHaveValue(
      "Lucky Supermarket, Street 524, Battambang, Cambodia"
    );

    // Coordinates updated at full precision.
    expect(screen.getByText("13.1071542")).toBeInTheDocument();
    expect(screen.getByText("103.1968891")).toBeInTheDocument();

    // User can edit the address text cleanly.
    await user.clear(addressInput);
    await user.type(addressInput, "Lucky Supermarket, Entrance B, Street 524");
    expect(handleChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        latitude: "13.1071542",
        longitude: "103.1968891",
        address: "Lucky Supermarket, Entrance B, Street 524",
      })
    );
  });

  it("debounces input by >= 500ms when autoSearchOnType is enabled", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [LUCKY_BATTAMBANG_RAW],
    });

    render(
      <LocationPickerMap
        latitude=""
        longitude=""
        address=""
        selectedAreaName="Battambang City"
        onChange={vi.fn()}
        autoSearchOnType
        tileEnv={{}}
      />
    );

    const input = screen.getByLabelText(/submit\.mapSectionLabel/);
    fireEvent.change(input, { target: { value: "Luc" } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.change(input, { target: { value: "Lucky Supermarket" } });
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(100);
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("links View on Map and Get Directions to exact saved coordinates for an initial props-only selection", () => {
    render(
      <LocationPickerMap
        latitude="13.1070263"
        longitude="103.1967435"
        address="Lucky Supermarket, Street 524, Battambang, Cambodia"
        selectedAreaName="Battambang City"
        onChange={vi.fn()}
        tileEnv={{}}
      />
    );

    expect(screen.getByRole("link", { name: /manage\.review\.viewOnMap/ })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=13.1070263,103.1967435"
    );
    expect(screen.getByRole("link", { name: /itemDetail\.directions/ })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.1070263,103.1967435"
    );
  });

  it("uses a name-based View on Map link after search selection, switches to coordinates after marker drag, and keeps Directions on coordinates", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [LUCKY_BATTAMBANG_RAW],
    });

    const user = userEvent.setup();
    render(
      <LocationPickerMap
        latitude=""
        longitude=""
        address=""
        selectedAreaName="Battambang City"
        onChange={vi.fn()}
        tileEnv={{}}
      />
    );

    await user.type(screen.getByLabelText(/submit\.mapSectionLabel/), "Lucky Supermarket");
    await user.click(screen.getByRole("button", { name: "common.search" }));
    await user.click(await screen.findByRole("option"));

    const viewOnMapLink = screen.getByRole("link", { name: /manage\.review\.viewOnMap/ });
    const directionsLink = screen.getByRole("link", { name: /itemDetail\.directions/ });

    // Unadjusted search result: View on Map uses name + city centered on coordinates (no street address).
    expect(viewOnMapLink).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/Lucky+Supermarket+Battambang/@13.1070263,103.1967435,18z"
    );
    expect(viewOnMapLink.getAttribute("href")).not.toContain("524");
    expect(viewOnMapLink).toHaveAttribute("target", "_blank");
    expect(viewOnMapLink).toHaveAttribute("rel", "noreferrer");

    // Directions always stays coordinate-only.
    expect(directionsLink).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.1070263,103.1967435"
    );

    // After dragging the marker, View on Map switches back to exact coordinates and Directions updates to the new coordinates.
    act(() => {
      latestMarkerHandlers.dragend({
        target: {
          getLatLng: () => ({ lat: 13.1071542, lng: 103.1968891 }),
        },
      });
    });

    expect(screen.getByRole("link", { name: /manage\.review\.viewOnMap/ })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=13.1071542,103.1968891"
    );
    expect(screen.getByRole("link", { name: /itemDetail\.directions/ })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.1071542,103.1968891"
    );
  });

  describe("paste Google Maps link", () => {
    const FOREST_URL =
      "https://www.google.com/maps/place/Forest+Coffee+and+Bakery/@13.1029258,103.2011856,53m/data=!3m1!1e3!4m12!1m5!3m4!2zMTPCsDA2JzEwLjUiTiAxMDPCsDEyJzA0LjMiRQ!8m2!3d13.1029121!4d103.2011916!3m5!1s0x3105498b8ea01335:0xebb35291dd1ac921!8m2!3d13.1028399!4d103.2013424!16s%2Fg%2F11f4qy01z8?entry=ttu&g_ep=abc";

    it("moves the pin to Google's business pin, keeps the chosen address, and switches to satellite", async () => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => [] });
      const handleChange = vi.fn();
      const user = userEvent.setup();
      render(
        <LocationPickerMap
          latitude="13.102912"
          longitude="103.201192"
          address="Forest, Street 159D, Battambang, Cambodia"
          selectedAreaName="Battambang City"
          onChange={handleChange}
          tileEnv={{ VITE_MAPTILER_KEY: "demo-key" }}
        />
      );

      // One input event: typing 330 characters key by key can exceed the 5s test timeout.
      fireEvent.change(screen.getByLabelText(/submit\.mapPasteLabel/), {
        target: { value: FOREST_URL },
      });
      await user.click(screen.getByRole("button", { name: /submit\.mapPasteApply/ }));

      expect(handleChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          latitude: "13.1028399",
          longitude: "103.2013424",
          address: "Forest, Street 159D, Battambang, Cambodia",
        })
      );
      expect(screen.getByTestId("tile-layer")).toHaveAttribute(
        "data-url",
        "https://api.maptiler.com/maps/hybrid/256/{z}/{x}/{y}.jpg?key=demo-key"
      );
      expect(
        screen.getByRole("link", { name: /manage\.review\.viewOnMap/ })
      ).toHaveAttribute(
        "href",
        "https://www.google.com/maps/search/?api=1&query=13.1028399,103.2013424"
      );
    });

    it("rejects a viewport-only link instead of saving the map center", async () => {
      const handleChange = vi.fn();
      const user = userEvent.setup();
      render(
        <LocationPickerMap
          latitude=""
          longitude=""
          address=""
          selectedAreaName="Battambang City"
          onChange={handleChange}
          tileEnv={{}}
        />
      );
      await user.type(
        screen.getByLabelText(/submit\.mapPasteLabel/),
        "https://www.google.com/maps/@13.1069,103.1967,17z"
      );
      await user.click(screen.getByRole("button", { name: /submit\.mapPasteApply/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/submit\.mapPasteViewportOnly/);
      expect(handleChange).not.toHaveBeenCalled();
    });

    it("explains short links and non-Google text without changing the pin", async () => {
      const handleChange = vi.fn();
      const user = userEvent.setup();
      render(
        <LocationPickerMap
          latitude=""
          longitude=""
          address=""
          selectedAreaName="Battambang City"
          onChange={handleChange}
          tileEnv={{}}
        />
      );
      const input = screen.getByLabelText(/submit\.mapPasteLabel/);
      await user.type(input, "https://maps.app.goo.gl/abc123");
      await user.click(screen.getByRole("button", { name: /submit\.mapPasteApply/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/submit\.mapPasteShortLink/);

      await user.clear(input);
      await user.type(input, "hello");
      await user.click(screen.getByRole("button", { name: /submit\.mapPasteApply/ }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/submit\.mapPasteNotGoogle/);
      expect(handleChange).not.toHaveBeenCalled();
    });
  });
});