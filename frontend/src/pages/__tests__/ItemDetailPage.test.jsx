import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ItemDetailPage } from "../ItemDetailPage";

const mockGetAreas = vi.fn();
const mockGetLocations = vi.fn();
const mockGetItemDetail = vi.fn();
const mockCheckFairPrice = vi.fn();
const mockGetPriceComments = vi.fn();
const mockRateItem = vi.fn();
const mockRemoveItemRating = vi.fn();
const mockConfirmPrice = vi.fn();
const mockSubmitPrice = vi.fn();
const mockAuthState = { isAuthenticated: false, isModerator: false, canSubmitPrices: false };

vi.mock("@/api/catalog", () => ({
  getAreas: (...args) => mockGetAreas(...args),
  getLocations: (...args) => mockGetLocations(...args),
  getItemDetail: (...args) => mockGetItemDetail(...args),
  rateItem: (...args) => mockRateItem(...args),
  removeItemRating: (...args) => mockRemoveItemRating(...args),
}));

vi.mock("@/api/prices", () => ({
  checkFairPrice: (...args) => mockCheckFairPrice(...args),
  confirmPrice: (...args) => mockConfirmPrice(...args),
  createPriceComment: vi.fn(),
  deletePriceComment: vi.fn(),
  getPriceComments: (...args) => mockGetPriceComments(...args),
  submitPrice: (...args) => mockSubmitPrice(...args),
  togglePriceLike: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockAuthState,
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    pickName: (obj, enKey) => obj?.[enKey] || "",
  }),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
const mockI18n = { language: "en" };

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: mockI18n }),
}));

describe("ItemDetailPage reliability and stale verdict handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.isAuthenticated = false;
    mockAuthState.isModerator = false;
    mockAuthState.canSubmitPrices = false;
    mockGetAreas.mockResolvedValue([{ id: 1, name: "Battambang City" }]);
    mockGetLocations.mockResolvedValue([{ id: 10, name: "Old Market", area: 1 }]);
  });

  it("shows stale summary warning, prefilled submit link, and non-dependable verdict for stale data", async () => {
    mockGetItemDetail.mockResolvedValue({
      id: 7,
      name_en: "Iced Coffee",
      name_km: "កាហ្វេទឹកកក",
      category: 2,
      category_name: "Drinks",
      category_name_km: "ភេសជ្ជៈ",
      unit: 1,
      unit_name: "cup",
      unit_name_km: "កែវ",
      window_days: 90,
      summary: {
        count: 4,
        min: 4000,
        max: 6000,
        average: 5000,
        median: 5000,
        latest_price_date: "2026-10-20",
        days_since_latest: 50,
        is_stale: true,
        reliable: false,
        min_reports: 3,
      },
      recent_prices: [],
    });

    mockCheckFairPrice.mockResolvedValue({
      item: 7,
      quoted_price: 9000,
      label: "unknown",
      reliable: false,
      count: 4,
      min_reports: 3,
      median: 5000,
      normal_range: { low: 4500, high: 5500 },
      latest_price_date: "2026-10-20",
      days_since_latest: 50,
      is_stale: true,
      reason: "Newest report is 50 days old.",
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/items/7?area=1&location=10"]}>
        <Routes>
          <Route path="/items/:id" element={<ItemDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Iced Coffee")).toBeInTheDocument();
    expect(screen.getByText(/itemDetail\.staleWarning/)).toBeInTheDocument();

    // Update CTA preserves item and selected location filters.
    const updateLinks = screen.getAllByRole("link", { name: /itemDetail\.submitUpdatedPrice/ });
    expect(updateLinks[0]).toHaveAttribute("href", "/submit?item=7&location=10");

    // Checking a quoted price against stale reports shows an unknown (non-dependable) verdict.
    await user.type(screen.getByLabelText("itemDetail.quotedPrice"), "9000");
    await user.click(screen.getByRole("button", { name: /itemDetail\.checkFairPrice/ }));

    expect(await screen.findByText(/itemDetail\.verdictStaleReason/)).toBeInTheDocument();
    expect(screen.getByText("itemDetail.olderReferenceRange")).toBeInTheDocument();
    expect(screen.queryByText(/itemDetail\.vsMedian/)).not.toBeInTheDocument();
  });

  it("renders View on Map next to Directions when coordinates exist, omits it when missing, and prevents sibling card stretching when comments open", async () => {
    mockGetItemDetail.mockResolvedValue({
      id: 7,
      name_en: "Latte",
      name_km: "ឡាតេ",
      category: 2,
      category_name: "Drinks",
      category_name_km: "ភេសជ្ជៈ",
      unit: 1,
      unit_name: "cup",
      unit_name_km: "កែវ",
      window_days: 90,
      summary: {
        count: 2,
        min: 7000,
        max: 8000,
        average: 7500,
        median: 7500,
        latest_price_date: "2026-12-10",
        days_since_latest: 0,
        is_stale: false,
        reliable: false,
        min_reports: 3,
      },
      recent_prices: [
        {
          id: 51,
          price_riel: 8000,
          price_date: "2026-12-10",
          source: "community",
          location: 17,
          location_name: "Forest Coffee and Bakery",
          area_name: "Battambang City",
          location_address: "Forest, Street 159D, Battambang, Cambodia",
          location_latitude: "13.102912",
          location_longitude: "103.201192",
          directions_url: "https://www.google.com/maps/dir/?api=1&destination=13.102912,103.201192",
          photos: [],
          like_count: 1,
          comment_count: 4,
          liked_by_me: false,
        },
        {
          id: 52,
          price_riel: 7000,
          price_date: "2026-12-09",
          source: "community",
          location: 18,
          location_name: "Unpinned Stall",
          area_name: "Battambang City",
          location_address: "",
          location_latitude: null,
          location_longitude: null,
          directions_url: "",
          photos: [],
          like_count: 0,
          comment_count: 0,
          liked_by_me: false,
        },
      ],
    });

    mockGetPriceComments.mockResolvedValue([
      { id: 1, author_name: "alice", is_mine: false, text: "Great latte", created_at: "2026-12-10T09:00:00Z" },
      { id: 2, author_name: "bob", is_mine: false, text: "Freshly roasted", created_at: "2026-12-10T09:05:00Z" },
    ]);

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/items/7"]}>
        <Routes>
          <Route path="/items/:id" element={<ItemDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Forest Coffee and Bakery")).toBeInTheDocument();

    // Only the card with coordinates gets View on Map + Directions.
    const viewLinks = screen.getAllByRole("link", { name: /manage\.review\.viewOnMap/ });
    expect(viewLinks).toHaveLength(1);
    expect(viewLinks[0]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/Forest+Coffee+and+Bakery+Battambang+City/@13.102912,103.201192,18z"
    );
    expect(viewLinks[0]).toHaveAttribute("target", "_blank");
    expect(viewLinks[0]).toHaveAttribute("rel", "noreferrer");

    const dirLinks = screen.getAllByRole("link", { name: /itemDetail\.directions/ });
    expect(dirLinks).toHaveLength(1);
    expect(dirLinks[0]).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=13.102912,103.201192"
    );

    // Grid aligns cards to start so opening comments does not stretch sibling cards.
    const forestCard = screen.getByText("Forest Coffee and Bakery").closest(".self-start");
    expect(forestCard).not.toBeNull();
    expect(forestCard.parentElement.className).toContain("items-start");

    // Open comments and check scrollable max-height list.
    await user.click(screen.getByRole("button", { name: /itemDetail\.commentsCount.*"count":4/ }));
    expect(await screen.findByText("Great latte")).toBeInTheDocument();
    const list = screen.getByTestId("comments-list");
    expect(list.className).toContain("max-h-64");
    expect(list.className).toContain("overflow-y-auto");
  });

  it("shows full plain-text description next to the photo on detail cards and keeps cards without description unchanged", async () => {
    mockGetItemDetail.mockResolvedValue({
      id: 7,
      name_en: "Latte",
      name_km: "ឡាតេ",
      category: 2,
      category_name: "Drinks",
      category_name_km: "ភេសជ្ជៈ",
      unit: 1,
      unit_name: "cup",
      unit_name_km: "កែវ",
      window_days: 90,
      summary: {
        count: 2,
        min: 7000,
        max: 8000,
        average: 7500,
        median: 7500,
        latest_price_date: "2026-12-10",
        days_since_latest: 0,
        is_stale: false,
        reliable: false,
        min_reports: 3,
      },
      recent_prices: [
        {
          id: 61,
          price_riel: 8000,
          price_date: "2026-12-10",
          description: "<b>hi</b> Iced latte with oat milk\nLine 2\nLine 3\nLine 4",
          source: "community",
          location: 17,
          location_name: "Forest Coffee and Bakery",
          area_name: "Battambang City",
          location_latitude: "13.102912",
          location_longitude: "103.201192",
          photos: ["http://localhost:8000/media/receipts/latte.jpg"],
          like_count: 0,
          comment_count: 0,
          liked_by_me: false,
        },
        {
          id: 62,
          price_riel: 7000,
          price_date: "2026-12-09",
          description: "",
          source: "community",
          location: 18,
          location_name: "Plain Coffee Shop",
          area_name: "Battambang City",
          location_latitude: null,
          location_longitude: null,
          photos: [],
          like_count: 0,
          comment_count: 0,
          liked_by_me: false,
        },
      ],
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/items/7"]}>
        <Routes>
          <Route path="/items/:id" element={<ItemDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Forest Coffee and Bakery")).toBeInTheDocument();
    const mediaDesc = screen.getByTestId("price-media-desc");
    expect(mediaDesc.className).toContain("sm:flex-row");
    expect(mediaDesc.querySelector("img")).toHaveAttribute(
      "src",
      "http://localhost:8000/media/receipts/latte.jpg"
    );
    const descP = mediaDesc.querySelector('[data-testid="price-description"] p');
    expect(descP).toHaveTextContent("<b>hi</b> Iced latte with oat milk");
    // Detail page shows full text without clamping
    expect(descP.className).not.toContain("line-clamp-3");
    expect(descP.className).toContain("whitespace-pre-line");
    expect(container.querySelector("b")).toBeNull();

    // Only one price-description exists (card #62 has no description)
    expect(screen.getAllByTestId("price-description")).toHaveLength(1);
  });

  it("renders interactive rating widget and breakdown, updates on rate/clear, and redirects guests to login", async () => {
    const detailPayload = {
      id: 7,
      name_en: "Latte",
      name_km: "ឡាតេ",
      category: 2,
      category_name: "Drinks",
      category_name_km: "ភេសជ្ជៈ",
      unit: 1,
      unit_name: "cup",
      unit_name_km: "កែវ",
      window_days: 90,
      summary: { count: 0, min: null, max: null, average: null, median: null, reliable: false },
      recent_prices: [],
      rating_avg: 4.0,
      rating_count: 2,
      my_rating: null,
      is_top_rated: false,
      rating_breakdown: { "5": 1, "4": 0, "3": 1, "2": 0, "1": 0 },
    };

    function LoginCheck() {
      const loc = useLocation();
      return <div data-testid="detail-login">From:{loc.state?.from}</div>;
    }

    mockGetItemDetail.mockResolvedValue(detailPayload);
    mockAuthState.isAuthenticated = false;

    const user = userEvent.setup();
    const { unmount } = render(
      <MemoryRouter initialEntries={["/items/7"]}>
        <Routes>
          <Route path="/items/:id" element={<ItemDetailPage />} />
          <Route path="/login" element={<LoginCheck />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("4.0")).toBeInTheDocument();
    expect(screen.getByTestId("rating-breakdown")).toBeInTheDocument();
    expect(screen.getByText("rating.loginToRate")).toBeInTheDocument();

    await user.click(screen.getAllByRole("radio")[4]);
    expect(screen.getByTestId("detail-login")).toHaveTextContent("From:/items/7");
    unmount();

    // Authenticated flow: rate 5 -> breakdown & aggregate update -> remove rating
    mockAuthState.isAuthenticated = true;
    mockRateItem.mockResolvedValue({
      my_rating: 5,
      rating_avg: 4.3,
      rating_count: 3,
      is_top_rated: true,
    });
    mockRemoveItemRating.mockResolvedValue({
      my_rating: null,
      rating_avg: 4.0,
      rating_count: 2,
      is_top_rated: false,
    });

    render(
      <MemoryRouter initialEntries={["/items/7"]}>
        <Routes>
          <Route path="/items/:id" element={<ItemDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("4.0")).toBeInTheDocument();
    await user.click(screen.getAllByRole("radio")[4]);

    expect(mockRateItem).toHaveBeenCalledWith(7, 5);
    await waitFor(() => expect(screen.getByText("4.3")).toBeInTheDocument());
    expect(screen.getByText("rating.topRated")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "rating.remove" }));
    expect(mockRemoveItemRating).toHaveBeenCalledWith(7);
    await waitFor(() => expect(screen.getByText("4.0")).toBeInTheDocument());
  });

  it("displays current verified price, freshness badge, confirmations, price change modal, and expandable history", async () => {
    const historyRows = [
      { id: 101, item: 7, location: 10, location_name: "Old Market", area_name: "City", price_riel: 6500, price_date: "2026-12-10", verified_at: "2026-12-10T08:00:00Z", price_status: "current", freshness: { status: "recently_verified", label: "Recently verified", days_since_verified: 6 } },
      { id: 102, item: 7, location: 10, location_name: "Old Market", area_name: "City", price_riel: 6000, price_date: "2026-10-01", verified_at: "2026-10-01T08:00:00Z", price_status: "outdated", freshness: { status: "getting_old", label: "Verification getting old", days_since_verified: 76 } },
      { id: 103, item: 7, location: 10, location_name: "Old Market", area_name: "City", price_riel: 5500, price_date: "2026-08-01", verified_at: "2026-08-01T08:00:00Z", price_status: "outdated", freshness: { status: "needs_rechecking", label: "Needs rechecking", days_since_verified: 137 } },
      { id: 104, item: 7, location: 10, location_name: "Old Market", area_name: "City", price_riel: 5000, price_date: "2026-06-01", verified_at: "2026-06-01T08:00:00Z", price_status: "outdated", freshness: { status: "possibly_outdated", label: "Possibly outdated", days_since_verified: 198 } },
      { id: 105, item: 7, location: 10, location_name: "Old Market", area_name: "City", price_riel: 4500, price_date: "2026-04-01", verified_at: "2026-04-01T08:00:00Z", price_status: "outdated", freshness: { status: "possibly_outdated", label: "Possibly outdated", days_since_verified: 259 } },
      { id: 106, item: 7, location: 10, location_name: "Old Market", area_name: "City", price_riel: 4000, price_date: "2026-02-01", verified_at: "2026-02-01T08:00:00Z", price_status: "outdated", freshness: { status: "possibly_outdated", label: "Possibly outdated", days_since_verified: 318 } },
    ];
    const current = {
      ...historyRows[0],
      confirmation_count: 1,
      confirmed_by_me: false,
      last_confirmed_at: "2026-12-11T08:00:00Z",
    };

    mockGetItemDetail.mockResolvedValue({
      id: 7,
      name_en: "Iced Coffee",
      name_km: "កាហ្វេទឹកកក",
      category: 2,
      category_name: "Drinks",
      category_name_km: "ភេសជ្ជៈ",
      unit: 1,
      unit_name: "cup",
      unit_name_km: "កែវ",
      window_days: 90,
      summary: { count: 0, min: null, max: null, average: null, median: null, reliable: false },
      current_price: current,
      current_prices: [current],
      price_history_records: historyRows,
      price_history_count: 6,
      recent_prices: [],
    });

    mockAuthState.isAuthenticated = true;
    mockAuthState.canSubmitPrices = true;
    mockConfirmPrice.mockResolvedValue({
      confirmed: true,
      confirmed_by_me: true,
      confirmation_count: 2,
      last_confirmed_at: "2026-12-16T01:00:00Z",
    });
    mockSubmitPrice.mockResolvedValue({ id: 200, status: "pending", price_status: "pending" });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/items/7"]}>
        <Routes>
          <Route path="/items/:id" element={<ItemDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId("current-price-card")).toBeInTheDocument();
    expect(screen.getAllByTestId("freshness-badge-recently_verified").length).toBeGreaterThanOrEqual(1);

    // Confirm price updates local count and disables button.
    const confirmBtn = screen.getByRole("button", { name: /priceHistory\.confirmStillCorrect/ });
    await user.click(confirmBtn);
    await waitFor(() => expect(mockConfirmPrice).toHaveBeenCalledWith(101));
    expect(await screen.findByText("priceHistory.confirmThanks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /priceHistory\.confirmedBtn/ })).toBeDisabled();

    // Open "Price has changed." modal and submit a new price -> sent to /api/prices/submit/ as pending.
    await user.click(screen.getByRole("button", { name: /priceHistory\.priceHasChanged/ }));
    await user.type(await screen.findByLabelText("priceHistory.newPriceLabel"), "7000");
    await user.click(screen.getByRole("button", { name: /priceHistory\.submitForReview/ }));
    await waitFor(() => expect(mockSubmitPrice).toHaveBeenCalledTimes(1));
    const sent = mockSubmitPrice.mock.calls[0][0];
    expect(sent.get("item")).toBe("7");
    expect(sent.get("location")).toBe("10");
    expect(sent.get("price")).toBe("7000");
    expect(await screen.findByText("priceHistory.changeSubmittedBanner")).toBeInTheDocument();

    // Price history shows 5 rows initially and expands to 6 on Show all.
    expect(screen.queryByText("4,000៛")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /priceHistory\.showAll/ }));
    expect(screen.getByText("4,000៛")).toBeInTheDocument();
  });
});
