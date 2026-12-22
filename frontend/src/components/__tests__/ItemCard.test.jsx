import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ItemCard } from "../ItemCard";

const mockAuthState = { isAuthenticated: true };
const mockRateItem = vi.fn();
const mockRemoveItemRating = vi.fn();

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockAuthState,
}));

vi.mock("@/api/catalog", () => ({
  rateItem: (...args) => mockRateItem(...args),
  removeItemRating: (...args) => mockRemoveItemRating(...args),
}));

const mockT = (key, opts) => {
  if (!opts) return key;
  return `${key}:${JSON.stringify(opts)}`;
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({
    language: "en",
    pickName: (obj, enKey) => obj?.[enKey] || "",
  }),
}));

const BASE_ITEM = {
  id: 1,
  name_en: "Fried rice",
  name_km: "បាយឆា",
  category_name: "Food",
  category_name_km: "ម្ហូប",
  unit_name: "plate",
  unit_name_km: "ចាន",
  min_price: 5000,
  max_price: 7000,
  average_price: 6000,
  latest_photo: null,
  rating_avg: 4.0,
  rating_count: 2,
  my_rating: null,
  is_top_rated: false,
};

function LoginSentinel() {
  const location = useLocation();
  return <div data-testid="login-sentinel">Login from:{location.state?.from}</div>;
}

describe("ItemCard reliability and freshness display", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.isAuthenticated = true;
  });
  it("shows reliable badge and freshness date for fresh items with enough reports", () => {
    render(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 5,
            reliable: true,
            is_stale: false,
            latest_price_date: "2026-12-08",
            days_since_latest: 1,
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("itemCard.reliable")).toBeInTheDocument();
    expect(screen.getByText(/itemCard\.updatedMeta/)).toBeInTheDocument();
    expect(screen.queryByText("itemCard.olderData")).not.toBeInTheDocument();
  });

  it("shows Older data badge instead of Reliable when reports are stale", () => {
    render(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 4,
            reliable: false,
            is_stale: true,
            latest_price_date: "2026-10-20",
            days_since_latest: 50,
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("itemCard.olderData")).toBeInTheDocument();
    expect(screen.queryByText("itemCard.reliable")).not.toBeInTheDocument();
  });

  it("shows Few reports badge when below minimum report threshold", () => {
    render(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 2,
            reliable: false,
            is_stale: false,
            latest_price_date: "2026-12-09",
            days_since_latest: 0,
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("itemCard.fewReports")).toBeInTheDocument();
    expect(screen.queryByText("itemCard.reliable")).not.toBeInTheDocument();
  });

  it("shows description next to the photo, toggles Show more/Show less, and renders HTML tags literally", async () => {
    const user = userEvent.setup();
    const longDesc =
      "<b>hi</b> Freshly cooked plate with extra beef.\nLine 2 with herbs.\nLine 3 with soup.\nLine 4 extra detail that exceeds three lines and triggers clamping cleanly.";

    const { container } = render(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 5,
            reliable: true,
            is_stale: false,
            latest_photo: "http://localhost:8000/media/receipts/sample.jpg",
            description: longDesc,
          }}
        />
      </MemoryRouter>
    );

    const mediaDesc = screen.getByTestId("item-card-media-desc");
    expect(mediaDesc.className).toContain("flex-row");
    expect(within(mediaDesc).getByRole("img", { name: "Fried rice" })).toBeInTheDocument();

    const descBlock = within(mediaDesc).getByTestId("price-description");
    const paragraph = descBlock.querySelector("p");
    expect(paragraph).toHaveTextContent("<b>hi</b> Freshly cooked plate", { normalizeWhitespace: true });
    expect(paragraph.className).toContain("whitespace-pre-line");
    expect(paragraph.className).toContain("line-clamp-3");
    // Plain text only: <b> must NOT be rendered as an HTML bold tag
    expect(container.querySelector("b")).toBeNull();

    // Show more / Show less toggle
    const showMoreBtn = within(descBlock).getByRole("button", { name: "common.showMore" });
    await user.click(showMoreBtn);
    expect(paragraph.className).not.toContain("line-clamp-3");
    const showLessBtn = within(descBlock).getByRole("button", { name: "common.showLess" });
    await user.click(showLessBtn);
    expect(paragraph.className).toContain("line-clamp-3");
  });

  it("uses identical compact left-image and right-description layout across all photo/description combinations", () => {
    const { rerender } = render(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 3,
            reliable: true,
            latest_photo: "http://localhost:8000/media/receipts/sample.jpg",
            description: "Homemade broth with fresh noodles",
          }}
        />
      </MemoryRouter>
    );

    const expectedMediaClass = screen.getByTestId("item-card-media").className;
    const expectedSlotClass = screen.getByTestId("item-card-description-slot").className;
    expect(expectedMediaClass).not.toContain("aspect-[16/10]");
    expect(expectedMediaClass).toContain("h-20");
    expect(expectedMediaClass).toContain("w-20");

    // Photo without description: same fixed image container and subtle placeholder text
    rerender(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 3,
            reliable: true,
            latest_photo: "http://localhost:8000/media/receipts/sample.jpg",
            description: "",
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId("item-card-media-desc").className).toContain("flex-row");
    expect(screen.getByTestId("item-card-media").className).toBe(expectedMediaClass);
    expect(screen.getByTestId("item-card-description-slot").className).toBe(expectedSlotClass);
    expect(screen.getByRole("img", { name: "Fried rice" })).toBeInTheDocument();
    expect(screen.getByTestId("item-card-no-description")).toHaveTextContent("itemCard.noDescription");

    // Description without photo: keeps same fixed placeholder media box on the left
    rerender(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 3,
            reliable: true,
            latest_photo: null,
            description: "Homemade broth with fresh noodles",
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId("item-card-media-desc").className).toContain("flex-row");
    expect(screen.getByTestId("item-card-media").className).toBe(expectedMediaClass);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText("Homemade broth with fresh noodles")).toBeInTheDocument();

    // Neither photo nor description: still keeps exact same compact layout
    rerender(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 3,
            reliable: true,
            latest_photo: null,
            description: "",
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByTestId("item-card-media").className).toBe(expectedMediaClass);
    expect(screen.getByTestId("item-card-no-description")).toHaveTextContent("itemCard.noDescription");
  });

  it("rates an item directly on the card without navigating to item detail", async () => {
    const user = userEvent.setup();
    const onRated = vi.fn();
    mockRateItem.mockResolvedValue({
      my_rating: 5,
      rating_avg: 4.3,
      rating_count: 3,
      is_top_rated: true,
    });

    render(
      <MemoryRouter initialEntries={["/browse"]}>
        <Routes>
          <Route
            path="/browse"
            element={<ItemCard item={{ ...BASE_ITEM, report_count: 3, reliable: true }} onRated={onRated} />}
          />
          <Route path="/items/:id" element={<div>Item Detail Sentinel</div>} />
        </Routes>
      </MemoryRouter>
    );

    const radios = screen.getAllByRole("radio");
    await user.click(radios[4]);

    expect(mockRateItem).toHaveBeenCalledWith(1, 5);
    await waitFor(() => expect(screen.getByText("4.3")).toBeInTheDocument());
    expect(screen.getByText("(3)")).toBeInTheDocument();
    expect(screen.getByText("rating.topRated")).toBeInTheDocument();
    expect(onRated).toHaveBeenCalledWith(1, {
      my_rating: 5,
      rating_avg: 4.3,
      rating_count: 3,
      is_top_rated: true,
    });
    expect(screen.queryByText("Item Detail Sentinel")).not.toBeInTheDocument();
  });

  it("redirects unauthenticated users to /login with state.from when clicking a star", async () => {
    const user = userEvent.setup();
    mockAuthState.isAuthenticated = false;

    render(
      <MemoryRouter initialEntries={["/browse?category=1"]}>
        <Routes>
          <Route
            path="/browse"
            element={<ItemCard item={{ ...BASE_ITEM, report_count: 3, reliable: true }} />}
          />
          <Route path="/login" element={<LoginSentinel />} />
        </Routes>
      </MemoryRouter>
    );

    await user.click(screen.getAllByRole("radio")[3]);
    expect(mockRateItem).not.toHaveBeenCalled();
    expect(screen.getByTestId("login-sentinel")).toHaveTextContent("Login from:/browse?category=1");
  });

  it("shows Top rated badge when item.is_top_rated is true", () => {
    render(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 3,
            reliable: true,
            rating_avg: 4.6,
            rating_count: 5,
            is_top_rated: true,
          }}
        />
      </MemoryRouter>
    );

    expect(screen.getByText("rating.topRated")).toBeInTheDocument();
    expect(screen.getByText("4.6")).toBeInTheDocument();
    expect(screen.getByText("(5)")).toBeInTheDocument();
  });

  it("rolls back optimistic rating and shows an inline error when rateItem fails", async () => {
    const user = userEvent.setup();
    mockRateItem.mockRejectedValue(new Error("Network failure"));

    render(
      <MemoryRouter>
        <ItemCard
          item={{
            ...BASE_ITEM,
            report_count: 3,
            reliable: true,
            rating_avg: 4.0,
            rating_count: 2,
            my_rating: null,
            is_top_rated: false,
          }}
        />
      </MemoryRouter>
    );

    await user.click(screen.getAllByRole("radio")[0]);

    await waitFor(() => expect(screen.getByText("rating.saveError")).toBeInTheDocument());
    expect(screen.getByText("4.0")).toBeInTheDocument();
    expect(screen.getByText("(2)")).toBeInTheDocument();
    expect(screen.queryByText(/rating\.yourRating/)).not.toBeInTheDocument();
  });
});
