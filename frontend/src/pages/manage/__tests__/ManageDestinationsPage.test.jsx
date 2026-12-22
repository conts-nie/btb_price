import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ManageDestinationsPage } from "../ManageDestinationsPage";

const mockGetDestinations = vi.fn();
const mockCreateDestination = vi.fn();
const mockDeleteDestination = vi.fn();

vi.mock("@/api/manage", () => ({
  getManageDestinations: (...args) => mockGetDestinations(...args),
  createManageDestination: (...args) => mockCreateDestination(...args),
  updateManageDestination: vi.fn(),
  deleteManageDestination: (...args) => mockDeleteDestination(...args),
}));

vi.mock("@/api/catalog", () => ({
  getAreas: vi.fn(() => Promise.resolve([{ id: 1, name: "Battambang City" }])),
  getLocations: vi.fn(() => Promise.resolve([{ id: 5, name: "City Center" }])),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

describe("ManageDestinationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDestinations.mockResolvedValue([
      {
        id: 1,
        name_en: "Bamboo Train",
        name_km: "ឡូរីឬស្សី",
        area: 1,
        estimated_duration_minutes: 120,
        suggested_fare_riel: 40000,
        is_active: true,
      },
    ]);
    mockCreateDestination.mockResolvedValue({ id: 2, name_en: "Wat Banan" });
    mockDeleteDestination.mockResolvedValue(undefined);
  });

  it("lists, creates, and deletes destinations", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ManageDestinationsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Bamboo Train")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /manage\.destinations\.addBtn/ }));
    await user.type(await screen.findByLabelText("manage.destinations.nameEn"), "Wat Banan");
    await user.click(screen.getByRole("button", { name: /common\.saveChanges/ }));

    await waitFor(() => expect(mockCreateDestination).toHaveBeenCalledTimes(1));
    const fd = mockCreateDestination.mock.calls[0][0];
    expect(fd.get("name_en")).toBe("Wat Banan");
    expect(fd.get("area")).toBe("1");

    await user.click(screen.getByRole("button", { name: "manage.destinations.deleteBtn" }));
    await waitFor(() => expect(mockDeleteDestination).toHaveBeenCalledWith(1));
  });
});
