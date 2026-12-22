import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HomePage } from "../HomePage";

const mockGetHomeSummary = vi.fn();

vi.mock("@/api/catalog", () => ({
  getHomeSummary: (...args) => mockGetHomeSummary(...args),
  rateItem: vi.fn(),
  removeItemRating: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ isAuthenticated: false }),
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    pickName: (obj, enKey) => obj?.[enKey] || "",
  }),
}));

const mockT = (key, opts) => (opts?.count !== undefined ? `${key}:${opts.count}` : key);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

function RouteSentinel() {
  const loc = useLocation();
  return <div data-testid="route-sentinel">{`${loc.pathname}${loc.search}`}</div>;
}

describe("HomePage search and price guide UX", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetHomeSummary.mockResolvedValue({
      stats: { prices: 120, items: 25, places: 18, contributors: 14 },
      banners: [],
      categories: [
        { id: 1, name_en: "Food", name_km: "ម្ហូប", item_count: 10 },
      ],
      popular_items: [],
      top_rated_items: [],
      latest_prices: [],
    });
  });

  it("renders primary hero search, explains cheap/normal/overpriced, and navigates on submit", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<RouteSentinel />} />
          <Route path="/browse" element={<RouteSentinel />} />
        </Routes>
      </MemoryRouter>
    );

    // Plain-language cheap / normal / overpriced guide is visible right on the homepage.
    expect(screen.getByText("home.verdictGuide.title")).toBeInTheDocument();
    expect(screen.getByText("home.verdictGuide.cheapDesc")).toBeInTheDocument();
    expect(screen.getByText("home.verdictGuide.normalDesc")).toBeInTheDocument();
    expect(screen.getByText("home.verdictGuide.overpricedDesc")).toBeInTheDocument();

    // Categories render once home summary loads.
    expect(await screen.findByText("Food")).toBeInTheDocument();

    const searchInput = screen.getByLabelText("home.heroSearchLabel");
    await user.type(searchInput, "Fried rice");
    await user.click(screen.getByRole("button", { name: /common\.search/ }));

    expect(await screen.findByTestId("route-sentinel")).toHaveTextContent("/search?q=Fried%20rice");
  });
});
