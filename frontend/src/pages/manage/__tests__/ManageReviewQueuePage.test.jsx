import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ManageReviewQueuePage } from "../ManageReviewQueuePage";
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsViewUrl,
} from "../../../utils/locationSearch";

const manageMocks = vi.hoisted(() => ({
  approveSubmission: vi.fn(),
  editSubmission: vi.fn(),
  getManageDashboard: vi.fn(),
  getReviewQueue: vi.fn(),
  listCatalogResource: vi.fn(),
  rejectSubmission: vi.fn(),
}));

const catalogMocks = vi.hoisted(() => ({
  getCategories: vi.fn(),
  getUnits: vi.fn(),
}));

vi.mock("../../../api/manage", () => manageMocks);
vi.mock("../../../api/catalog", () => catalogMocks);

vi.mock("react-leaflet", () => ({
  MapContainer: ({ children }) => <div data-testid="leaflet-map">{children}</div>,
  TileLayer: ({ url }) => <div data-testid="tile-layer" data-url={url} />,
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

const FOREST_CARD_51 = {
  id: 51,
  status: "pending",
  item: 16,
  item_name: "Latte",
  category: 1,
  category_name: "Food",
  location: 17,
  location_name: "Forest Coffee and Bakery",
  location_area_name: "Battambang City",
  location_address: "Forest, Street 159D, Battambang, Cambodia",
  location_latitude: "13.102912",
  location_longitude: "103.201192",
  location_approved: true,
  price_riel: 8000,
  price_date: "2026-12-10",
  submitted_by: "niesa",
  is_outlier: false,
  is_duplicate: false,
  flag_note: "",
  photos: [],
};

const SPACE_COFFEE_CARD_50 = {
  id: 50,
  status: "pending",
  item: 12,
  item_name: "Pork",
  category: 3,
  category_name: "Groceries",
  location: 16,
  location_name: "Space Coffee",
  location_area_name: "Battambang City",
  location_address: "Space Coffee, Street 110, Battambang, Cambodia",
  location_latitude: "13.100425",
  location_longitude: "103.197778",
  location_approved: true,
  price_riel: 1200,
  price_date: "2026-12-10",
  submitted_by: "niesa",
  is_outlier: true,
  is_duplicate: false,
  flag_note: "Far below usual range.",
  photos: [],
};

describe("ManageReviewQueuePage View on Map and Directions links", () => {
  beforeEach(() => {
    catalogMocks.getCategories.mockResolvedValue([{ id: 1, name_en: "Food" }]);
    catalogMocks.getUnits.mockResolvedValue([{ id: 1, name_en: "cup" }]);
    manageMocks.listCatalogResource.mockResolvedValue({
      results: [{ id: 16, name_en: "Latte", unit_name: "cup" }],
      next: null,
    });
    manageMocks.getManageDashboard.mockResolvedValue({
      queue_counts: { all: 2, flagged: 1, outlier: 1, duplicate: 0, item: 0, place: 0 },
    });
    manageMocks.getReviewQueue.mockImplementation(async ({ status }) => ({
      count: 2,
      next: null,
      previous: null,
      results: [
        { ...FOREST_CARD_51, status: status || "pending" },
        { ...SPACE_COFFEE_CARD_50, status: status || "pending" },
      ],
    }));
  });

  it("matches Catalog Locations list View on Map URL and coordinate Directions URL for cards #51 and #50 (card + edit dialog)", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/manage/review"]}>
        <ManageReviewQueuePage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Forest Coffee and Bakery/)).toBeInTheDocument();
    expect(screen.getByText(/Space Coffee ·/)).toBeInTheDocument();

    const expectedForestView = buildGoogleMapsViewUrl({
      name: "Forest Coffee and Bakery",
      areaName: "Battambang City",
      address: "Forest, Street 159D, Battambang, Cambodia",
      latitude: "13.102912",
      longitude: "103.201192",
    });
    const expectedSpaceView = buildGoogleMapsViewUrl({
      name: "Space Coffee",
      areaName: "Battambang City",
      address: "Space Coffee, Street 110, Battambang, Cambodia",
      latitude: "13.100425",
      longitude: "103.197778",
    });
    const expectedForestDir = buildGoogleMapsDirectionsUrl("13.102912", "103.201192");
    const expectedSpaceDir = buildGoogleMapsDirectionsUrl("13.100425", "103.197778");

    const viewLinks = screen.getAllByRole("link", { name: /manage\.review\.viewOnMap/ });
    const dirLinks = screen.getAllByRole("link", { name: /itemDetail\.directions/ });

    // Card #51 (Forest Coffee and Bakery)
    expect(viewLinks[0]).toHaveAttribute("href", expectedForestView);
    expect(viewLinks[0]).toHaveAttribute("target", "_blank");
    expect(viewLinks[0]).toHaveAttribute("rel", "noreferrer");
    expect(dirLinks[0]).toHaveAttribute("href", expectedForestDir);

    // Card #50 (Space Coffee)
    expect(viewLinks[1]).toHaveAttribute("href", expectedSpaceView);
    expect(viewLinks[1]).toHaveAttribute("target", "_blank");
    expect(viewLinks[1]).toHaveAttribute("rel", "noreferrer");
    expect(dirLinks[1]).toHaveAttribute("href", expectedSpaceDir);

    // Edit / link item dialog for card #51
    const editButtons = screen.getAllByRole("button", { name: /manage\.review\.editLinkItem/ });
    await user.click(editButtons[0]);
    const dialog = await screen.findByRole("dialog");

    expect(
      within(dialog).getByRole("link", { name: /manage\.review\.viewOnMap/ })
    ).toHaveAttribute("href", expectedForestView);
    expect(
      within(dialog).getByRole("link", { name: /itemDetail\.directions/ })
    ).toHaveAttribute("href", expectedForestDir);
  });

  it("falls back to report-level values when a report has no linked location data", async () => {
    manageMocks.getReviewQueue.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 99,
          status: "pending",
          item: 16,
          item_name: "Iced Coffee",
          category: 1,
          category_name: "Food",
          location: null,
          location_name: "",
          location_area_name: "",
          location_address: "",
          location_latitude: null,
          location_longitude: null,
          location_approved: false,
          new_place_name: "Corner Coffee Cart",
          area_name: "Battambang City",
          latitude: "13.104500",
          longitude: "103.198100",
          price_riel: 5000,
          price_date: "2026-12-10",
          submitted_by: "niesa",
          is_outlier: false,
          is_duplicate: false,
          flag_note: "",
          photos: [],
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/manage/review"]}>
        <ManageReviewQueuePage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Iced Coffee/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /manage\.review\.viewOnMap/ })
    ).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/Corner+Coffee+Cart+Battambang+City/@13.104500,103.198100,18z"
    );
    expect(
      screen.getByRole("link", { name: /itemDetail\.directions/ })
    ).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.104500,103.198100"
    );
  });

  it("uses the name-based View on Map link on approved/rejected review cards as well", async () => {
    render(
      <MemoryRouter initialEntries={["/manage/review?status=approved"]}>
        <ManageReviewQueuePage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Forest Coffee and Bakery/)).toBeInTheDocument();
    const viewLinks = screen.getAllByRole("link", { name: /manage\.review\.viewOnMap/ });
    const dirLinks = screen.getAllByRole("link", { name: /itemDetail\.directions/ });

    expect(viewLinks[0]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang+City/@13.102912,103.201192,18z"
    );
    expect(dirLinks[0]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.102912,103.201192"
    );
    expect(viewLinks[1]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/Space+Coffee+Battambang+City/@13.100425,103.197778,18z"
    );
    expect(dirLinks[1]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.100425,103.197778"
    );
  });

  it("shows Hidden by user badge when an approved submission is hidden by its owner", async () => {
    manageMocks.getReviewQueue.mockResolvedValueOnce({
      count: 1,
      next: null,
      previous: null,
      results: [{ ...FOREST_CARD_51, status: "approved", is_hidden_by_owner: true }],
    });

    render(
      <MemoryRouter initialEntries={["/manage/review?status=approved"]}>
        <ManageReviewQueuePage />
      </MemoryRouter>
    );

    expect(await screen.findByText("manage.review.hiddenByUserBadge")).toBeInTheDocument();
  });

  it("shows description next to photo on review cards and lets moderators edit description in the edit dialog", async () => {
    const rowWithDesc = {
      ...FOREST_CARD_51,
      photos: ["http://localhost:8000/media/receipts/forest.jpg"],
      description: "<b>hi</b> Morning coffee promo",
    };
    manageMocks.getReviewQueue.mockResolvedValue({
      count: 1,
      next: null,
      previous: null,
      results: [rowWithDesc],
    });
    manageMocks.editSubmission.mockResolvedValueOnce({
      ...rowWithDesc,
      description: "Updated coffee note",
    });

    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={["/manage/review"]}>
        <ManageReviewQueuePage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Forest Coffee and Bakery/)).toBeInTheDocument();
    const mediaDesc = screen.getByTestId("review-media-desc");
    expect(mediaDesc.className).toContain("sm:flex-row");
    expect(within(mediaDesc).getByRole("img")).toHaveAttribute(
      "src",
      "http://localhost:8000/media/receipts/forest.jpg"
    );
    expect(within(mediaDesc).getByText("<b>hi</b> Morning coffee promo")).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();

    // Open Edit / Link Item dialog and update description
    await user.click(screen.getByRole("button", { name: /manage\.review\.editLinkItem/ }));
    const dialog = await screen.findByRole("dialog");
    const editMediaDesc = within(dialog).getByTestId("edit-dialog-media-desc");
    expect(within(editMediaDesc).getByRole("img")).toHaveAttribute(
      "src",
      "http://localhost:8000/media/receipts/forest.jpg"
    );
    const textarea = within(dialog).getByLabelText(/submit\.descriptionLabel/);
    expect(textarea).toHaveValue("<b>hi</b> Morning coffee promo");

    await user.clear(textarea);
    await user.type(textarea, "Updated coffee note");
    await user.click(within(dialog).getByRole("button", { name: /common\.saveChanges/ }));

    expect(manageMocks.editSubmission).toHaveBeenCalledWith(
      51,
      expect.objectContaining({
        description: "Updated coffee note",
      })
    );
  });
});
