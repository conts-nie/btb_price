import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ManageCatalogPage } from "../ManageCatalogPage";
import {
  clearLocationCaches,
  configureNominatimThrottleForTests,
} from "../../../utils/locationSearch";

const manageMocks = vi.hoisted(() => ({
  listCatalogResource: vi.fn(),
  createCatalogResource: vi.fn(),
  updateCatalogResource: vi.fn(),
  deleteCatalogResource: vi.fn(),
}));

vi.mock("../../../api/manage", () => manageMocks);

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children, maxZoom }) => (
    <div data-testid="leaflet-map" data-max-zoom={maxZoom}>
      {children}
    </div>
  ),
  TileLayer: ({ url, attribution, maxZoom }) => (
    <div
      data-testid="tile-layer"
      data-url={url}
      data-attribution={attribution}
      data-max-zoom={maxZoom}
    />
  ),
  Marker: ({ position }) => (
    <div data-testid="map-marker" data-lat={position[0]} data-lng={position[1]} />
  ),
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

const AREAS = [
  { id: 1, name: "Battambang City", type: "city" },
  { id: 2, name: "Psar Nath area", type: "market_area" },
  { id: 3, name: "Phnom Penh", type: "city" },
];

const SAVED_FOREST = {
  id: 42,
  name: "Forest Coffee and Bakery",
  address: "Forest, Street 159D, Battambang, Cambodia",
  area: 1,
  area_name: "Battambang City",
  latitude: "13.1028399",
  longitude: "103.2013424",
  is_approved: true,
};

const SAVED_PSAR_NATH = {
  id: 43,
  name: "Psar Nath Noodle Stall",
  address: "Psar Nath, Battambang, Cambodia",
  area: 2,
  area_name: "Psar Nath area",
  latitude: "13.102100",
  longitude: "103.198500",
  is_approved: true,
};

const SAVED_UNNAMED = {
  id: 44,
  name: "",
  address: "",
  area: 1,
  area_name: "Battambang City",
  latitude: "13.105000",
  longitude: "103.199000",
  is_approved: true,
};

const FOREST_NOMINATIM_RAW = {
  place_id: 777,
  name: "Forest",
  lat: "13.1029121",
  lon: "103.2011916",
  display_name: "Forest, Street 159D, Battambang, Cambodia",
  address: {
    amenity: "Forest",
    road: "Street 159D",
    city: "Battambang",
    state: "Battambang",
    "ISO3166-2-lvl4": "KH-2",
    country: "Cambodia",
  },
};

const PHNOM_PENH_NOMINATIM_RAW = {
  place_id: 888,
  name: "AEON Mall",
  lat: "11.5477912",
  lon: "104.9332004",
  display_name: "AEON Mall, Samdech Sothearos Blvd, Phnom Penh, Cambodia",
  address: {
    shop: "AEON Mall",
    road: "Samdech Sothearos Blvd",
    city: "Phnom Penh",
    state: "Phnom Penh",
    "ISO3166-2-lvl4": "KH-12",
    country: "Cambodia",
  },
};

async function openLocationsTab(user) {
  render(<ManageCatalogPage tileEnv={{ VITE_MAPTILER_KEY: "admin-key" }} />);
  const locationsTab = await screen.findByRole("button", {
    name: "manage.catalog.tabs.locations",
  });
  await user.click(locationsTab);
  await screen.findByText("Forest Coffee and Bakery");
}

describe("ManageCatalogPage Locations tab", () => {
  beforeEach(() => {
    clearLocationCaches();
    configureNominatimThrottleForTests(0);
    manageMocks.listCatalogResource.mockImplementation(async (resource) => {
      if (resource === "areas") return AREAS;
      if (resource === "categories") return [];
      if (resource === "units") return [];
      if (resource === "items") return { count: 0, results: [], next: null, previous: null };
      if (resource === "locations") {
        return {
          count: 3,
          results: [SAVED_FOREST, SAVED_PSAR_NATH, SAVED_UNNAMED],
          next: null,
          previous: null,
        };
      }
      return [];
    });
    manageMocks.createCatalogResource.mockResolvedValue({ id: 99 });
    manageMocks.updateCatalogResource.mockResolvedValue({ id: 42 });
    manageMocks.deleteCatalogResource.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    configureNominatimThrottleForTests();
  });

  it("renders LocationPickerMap scoped to the selected Area, clears stale results on area change, and uses configured tile provider", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [FOREST_NOMINATIM_RAW],
    });

    const user = userEvent.setup();
    await openLocationsTab(user);

    await user.click(screen.getByRole("button", { name: /manage\.catalog\.addResource/ }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByText(/submit\.mapSearchScope.*"Battambang City"/)).toBeInTheDocument();
    expect(within(dialog).getByTestId("tile-layer")).toHaveAttribute(
      "data-url",
      "https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=admin-key"
    );

    // Search in Battambang City shows ranked result (no auto-select).
    await user.type(within(dialog).getByLabelText(/submit\.mapSectionLabel/), "Forest");
    await user.click(within(dialog).getByRole("button", { name: "common.search" }));
    const listbox = await within(dialog).findByRole("listbox", {
      name: "submit.mapSearchResultsLabel",
    });
    expect(within(listbox).getByRole("option")).toHaveTextContent("Forest");

    // Switching Area updates scope and clears stale search results.
    await user.selectOptions(within(dialog).getByLabelText(/common\.area/), "3");
    expect(within(dialog).getByText(/submit\.mapSearchScope.*"Phnom Penh"/)).toBeInTheDocument();
    expect(
      within(dialog).queryByRole("listbox", { name: "submit.mapSearchResultsLabel" })
    ).not.toBeInTheDocument();
  });

  it("shows existing pin & address when editing and saves untouched coordinates at full precision", async () => {
    const user = userEvent.setup();
    await openLocationsTab(user);

    const forestRow = screen.getByText("Forest Coffee and Bakery").closest("tr");
    await user.click(within(forestRow).getByRole("button", { name: "common.edit" }));

    const dialog = await screen.findByRole("dialog");
    const marker = within(dialog).getByTestId("map-marker");
    expect(marker).toHaveAttribute("data-lat", "13.1028399");
    expect(marker).toHaveAttribute("data-lng", "103.2013424");
    expect(within(dialog).getByLabelText("manage.catalog.address")).toHaveValue(
      "Forest, Street 159D, Battambang, Cambodia"
    );

    // Saving untouched preserves full-precision coordinates and address without mutating them.
    await user.click(within(dialog).getByRole("button", { name: "common.save" }));

    await waitFor(() =>
      expect(manageMocks.updateCatalogResource).toHaveBeenCalledWith(
        "locations",
        42,
        expect.objectContaining({
          name: "Forest Coffee and Bakery",
          address: "Forest, Street 159D, Battambang, Cambodia",
          latitude: "13.1028399",
          longitude: "103.2013424",
        })
      )
    );

    // Sub-area saved record (Psar Nath area) opens cleanly without false outside-area warnings.
    const psarRow = screen.getByText("Psar Nath Noodle Stall").closest("tr");
    await user.click(within(psarRow).getByRole("button", { name: "common.edit" }));
    const psarDialog = await screen.findByRole("dialog");
    expect(within(psarDialog).queryByText(/submit\.mapOutsideArea/)).not.toBeInTheDocument();
  });

  it("updates form values when selecting a search result and formats modified coordinates on save", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => [FOREST_NOMINATIM_RAW],
    });

    const user = userEvent.setup();
    await openLocationsTab(user);

    await user.click(screen.getByRole("button", { name: /manage\.catalog\.addResource/ }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText(/manage\.catalog\.placeName/), "Forest Coffee");
    await user.type(within(dialog).getByLabelText(/submit\.mapSectionLabel/), "Forest");
    await user.click(within(dialog).getByRole("button", { name: "common.search" }));
    const listbox = await within(dialog).findByRole("listbox", {
      name: "submit.mapSearchResultsLabel",
    });
    await user.click(within(listbox).getByRole("option"));

    expect(within(dialog).getByLabelText("manage.catalog.address")).toHaveValue(
      "Forest, Street 159D, Battambang, Cambodia"
    );

    await user.click(within(dialog).getByRole("button", { name: "common.save" }));

    await waitFor(() =>
      expect(manageMocks.createCatalogResource).toHaveBeenCalledWith(
        "locations",
        expect.objectContaining({
          name: "Forest Coffee",
          area: 1,
          address: "Forest, Street 159D, Battambang, Cambodia",
          latitude: "13.102912",
          longitude: "103.201192",
        })
      )
    );
  });

  it("blocks saving when a pin is outside the selected Area until the admin confirms it", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({ ok: true, json: async () => [] })
      .mockResolvedValueOnce({ ok: true, json: async () => [PHNOM_PENH_NOMINATIM_RAW] });

    const user = userEvent.setup();
    await openLocationsTab(user);

    await user.click(screen.getByRole("button", { name: /manage\.catalog\.addResource/ }));
    const dialog = await screen.findByRole("dialog");

    await user.type(within(dialog).getByLabelText(/manage\.catalog\.placeName/), "AEON Mall");
    await user.type(within(dialog).getByLabelText(/submit\.mapSectionLabel/), "AEON Mall");
    await user.click(within(dialog).getByRole("button", { name: "common.search" }));
    const listbox = await within(dialog).findByRole("listbox", {
      name: "submit.mapSearchResultsLabel",
    });
    await user.click(within(listbox).getByRole("option"));

    // Outside-area warning is visible.
    expect(within(dialog).getByText(/submit\.mapOutsideAreaDetected/)).toBeInTheDocument();

    // Attempting to save without confirmation is blocked.
    await user.click(within(dialog).getByRole("button", { name: "common.save" }));
    expect(manageMocks.createCatalogResource).not.toHaveBeenCalled();
    expect(
      within(dialog).getAllByText(/submit\.mapOutsideConfirmRequired/).length
    ).toBeGreaterThan(0);

    // Ticking the confirmation checkbox allows saving.
    await user.click(within(dialog).getByLabelText("submit.mapConfirmOutsideLabel"));
    await user.click(within(dialog).getByRole("button", { name: "common.save" }));

    await waitFor(() =>
      expect(manageMocks.createCatalogResource).toHaveBeenCalledWith(
        "locations",
        expect.objectContaining({
          name: "AEON Mall",
          latitude: "11.547791",
          longitude: "104.933200",
        })
      )
    );
  });

  it("uses name-plus-area View on Map links (with coordinate fallback when unnamed) and coordinate-only Directions in both list and edit dialog", async () => {
    const user = userEvent.setup();
    await openLocationsTab(user);

    // 1. Named row in the Locations table.
    const forestRow = screen.getByText("Forest Coffee and Bakery").closest("tr");
    const rowViewLink = within(forestRow).getByRole("link", {
      name: "manage.review.viewOnMap",
    });
    const rowDirLink = within(forestRow).getByRole("link", {
      name: "itemDetail.directions",
    });
    expect(rowViewLink).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang+City/@13.1028399,103.2013424,18z"
    );
    expect(rowViewLink).toHaveAttribute("target", "_blank");
    expect(rowViewLink).toHaveAttribute("rel", "noreferrer");
    expect(rowDirLink).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.1028399,103.2013424"
    );

    // 2. Unnamed row in the Locations table falls back to coordinates only.
    const allRows = screen.getAllByRole("row");
    const unnamedRow = allRows[3]; // header + 3 data rows
    expect(
      within(unnamedRow).getByRole("link", { name: "manage.review.viewOnMap" })
    ).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=13.105000,103.199000"
    );

    // 3. Reopening the named row in the Edit dialog shows name-plus-area View on Map and coordinate-only Directions.
    await user.click(within(forestRow).getByRole("button", { name: "common.edit" }));
    const dialog = await screen.findByRole("dialog");

    expect(
      within(dialog).getByRole("link", { name: /manage\.review\.viewOnMap/ })
    ).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang+City/@13.1028399,103.2013424,18z"
    );
    expect(
      within(dialog).getByRole("link", { name: /itemDetail\.directions/ })
    ).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.1028399,103.2013424"
    );
  });
});
