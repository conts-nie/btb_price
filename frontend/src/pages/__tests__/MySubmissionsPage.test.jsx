import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySubmissionsPage } from "../MySubmissionsPage";

const mockGetMySubmissions = vi.fn();
const mockSetMySubmissionVisibility = vi.fn();

vi.mock("@/api/prices", () => ({
  getMySubmissions: (...args) => mockGetMySubmissions(...args),
  setMySubmissionVisibility: (...args) => mockSetMySubmissionVisibility(...args),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT }),
}));

const SAMPLE_SUBMISSIONS = [
  {
    id: 101,
    item: 16,
    item_name: "Latte",
    category_name: "Drinks",
    location_name: "Forest Coffee and Bakery",
    price_riel: 8000,
    price_date: "2026-12-10",
    status: "approved",
    is_hidden_by_owner: false,
    photos: [],
  },
  {
    id: 102,
    item: 12,
    item_name: "Pork",
    category_name: "Groceries",
    location_name: "Space Coffee",
    price_riel: 25000,
    price_date: "2026-12-09",
    status: "approved",
    is_hidden_by_owner: true,
    photos: [],
  },
  {
    id: 103,
    item: null,
    item_name: "Pending Tea",
    category_name: "Drinks",
    location_name: "Old Market",
    price_riel: 4000,
    price_date: "2026-12-08",
    status: "pending",
    is_hidden_by_owner: false,
    photos: [],
  },
  {
    id: 104,
    item: 16,
    item_name: "Rejected Coffee",
    category_name: "Drinks",
    location_name: "Old Market",
    price_riel: 99000,
    price_date: "2026-12-07",
    status: "rejected",
    is_hidden_by_owner: false,
    review_reason: "Typo",
    photos: [],
  },
];

describe("MySubmissionsPage owner hide/unhide controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMySubmissions.mockResolvedValue({
      count: SAMPLE_SUBMISSIONS.length,
      next: null,
      previous: null,
      results: SAMPLE_SUBMISSIONS,
    });
  });

  it("shows Hide/Show buttons only on approved rows and updates optimistically on success", async () => {
    mockSetMySubmissionVisibility
      .mockResolvedValueOnce({ ...SAMPLE_SUBMISSIONS[0], is_hidden_by_owner: true })
      .mockResolvedValueOnce({ ...SAMPLE_SUBMISSIONS[1], is_hidden_by_owner: false });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/my-prices"]}>
        <MySubmissionsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Latte")).toBeInTheDocument();

    const approvedVisibleRow = screen.getByText("Latte").closest("tr");
    const approvedHiddenRow = screen.getByText("Pork").closest("tr");
    const pendingRow = screen.getByText("Pending Tea").closest("tr");
    const rejectedRow = screen.getByText("Rejected Coffee").closest("tr");

    // Approved visible row: Hide button, no Hidden badge
    expect(within(approvedVisibleRow).getByRole("button", { name: "myPrices.hideBtn" })).toBeInTheDocument();
    expect(within(approvedVisibleRow).queryByText("myPrices.hiddenBadge")).not.toBeInTheDocument();

    // Approved hidden row: Hidden badge + Show button
    expect(within(approvedHiddenRow).getByText("myPrices.hiddenBadge")).toBeInTheDocument();
    expect(within(approvedHiddenRow).getByRole("button", { name: "myPrices.showBtn" })).toBeInTheDocument();

    // Pending & rejected rows: no Hide or Show button
    expect(within(pendingRow).queryByRole("button", { name: /myPrices\.(hide|show)Btn/ })).not.toBeInTheDocument();
    expect(within(rejectedRow).queryByRole("button", { name: /myPrices\.(hide|show)Btn/ })).not.toBeInTheDocument();

    // Click Hide on Latte -> switches to Show + Hidden badge
    await user.click(within(approvedVisibleRow).getByRole("button", { name: "myPrices.hideBtn" }));
    expect(mockSetMySubmissionVisibility).toHaveBeenCalledWith(101, true);
    expect(await within(approvedVisibleRow).findByText("myPrices.hiddenBadge")).toBeInTheDocument();
    expect(within(approvedVisibleRow).getByRole("button", { name: "myPrices.showBtn" })).toBeInTheDocument();

    // Click Show on Pork -> switches to Hide and removes Hidden badge
    await user.click(within(approvedHiddenRow).getByRole("button", { name: "myPrices.showBtn" }));
    expect(mockSetMySubmissionVisibility).toHaveBeenCalledWith(102, false);
    await waitFor(() =>
      expect(within(approvedHiddenRow).queryByText("myPrices.hiddenBadge")).not.toBeInTheDocument()
    );
    expect(within(approvedHiddenRow).getByRole("button", { name: "myPrices.hideBtn" })).toBeInTheDocument();
  });

  it("rolls back optimistic state and shows an error message when the visibility request fails", async () => {
    mockSetMySubmissionVisibility.mockRejectedValueOnce({
      response: { data: { detail: "Server error saving visibility" } },
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/my-prices"]}>
        <MySubmissionsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Latte")).toBeInTheDocument();
    const latteRow = screen.getByText("Latte").closest("tr");

    await user.click(within(latteRow).getByRole("button", { name: "myPrices.hideBtn" }));

    expect(await screen.findByText("Server error saving visibility")).toBeInTheDocument();
    // Rolled back to Hide button with no Hidden badge
    expect(within(latteRow).getByRole("button", { name: "myPrices.hideBtn" })).toBeInTheDocument();
    expect(within(latteRow).queryByText("myPrices.hiddenBadge")).not.toBeInTheDocument();
  });

  it("displays description next to photo when present, without empty photo box when photo is absent, and leaves empty rows unchanged", async () => {
    mockGetMySubmissions.mockResolvedValueOnce({
      count: 3,
      next: null,
      previous: null,
      results: [
        {
          ...SAMPLE_SUBMISSIONS[0],
          photos: ["http://localhost:8000/media/receipts/latte.jpg"],
          description: "<b>hi</b> Fresh iced latte",
        },
        {
          ...SAMPLE_SUBMISSIONS[1],
          photos: [],
          description: "Bought in the morning market",
        },
        {
          ...SAMPLE_SUBMISSIONS[2],
          photos: [],
          description: "",
        },
      ],
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/my-prices"]}>
        <MySubmissionsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Latte")).toBeInTheDocument();

    const latteRow = screen.getByText("Latte").closest("tr");
    const mediaDesc = within(latteRow).getByTestId("my-price-media-desc");
    expect(mediaDesc.className).toContain("sm:flex-row");
    expect(within(mediaDesc).getByRole("img")).toHaveAttribute(
      "src",
      "http://localhost:8000/media/receipts/latte.jpg"
    );
    expect(within(mediaDesc).getByText("<b>hi</b> Fresh iced latte")).toBeInTheDocument();
    expect(container.querySelector("b")).toBeNull();

    const porkRow = screen.getByText("Pork").closest("tr");
    expect(within(porkRow).getByText("Bought in the morning market")).toBeInTheDocument();
    expect(within(porkRow).queryByRole("img")).not.toBeInTheDocument();

    const pendingRow = screen.getByText("Pending Tea").closest("tr");
    expect(within(pendingRow).queryByTestId("price-description")).not.toBeInTheDocument();
  });
});
