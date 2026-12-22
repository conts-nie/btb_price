import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DestinationDetailPage } from "../DestinationDetailPage";

const mockGetDestinationDetail = vi.fn();
const mockGetDestinationDrivers = vi.fn();
const mockCreateBooking = vi.fn();
let mockAuth = { isAuthenticated: true, canBookDrivers: true, isModerator: false };

vi.mock("@/api/bookings", () => ({
  getDestinationDetail: (...args) => mockGetDestinationDetail(...args),
  getDestinationDrivers: (...args) => mockGetDestinationDrivers(...args),
  createBooking: (...args) => mockCreateBooking(...args),
}));

vi.mock("@/api/catalog", () => ({
  getAreas: vi.fn(() => Promise.resolve([{ id: 1, name: "Battambang City" }])),
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockAuth,
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({ pickName: (o, en) => o?.[en] || "" }),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

describe("DestinationDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth = { isAuthenticated: true, canBookDrivers: true, isModerator: false };
    mockGetDestinationDetail.mockResolvedValue({
      id: 1,
      name_en: "Bamboo Train",
      name_km: "ឡូរីឬស្សី",
      description_en: "Fun ride",
      area_name: "Battambang City",
      estimated_duration_minutes: 120,
      suggested_fare_riel: 40000,
    });
    mockGetDestinationDrivers.mockImplementation((_id, params) => {
      if (params?.date && params?.time) {
        return Promise.resolve([
          { id: 10, display_name: "Dara", vehicle_type: "tuk_tuk", vehicle_plate: "1A-1111", max_passengers: 4, default_fare_riel: 42000, is_available: true, busy_reason: "" },
          { id: 11, display_name: "Sok", vehicle_type: "tuk_tuk", vehicle_plate: "1A-2222", max_passengers: 4, default_fare_riel: 40000, is_available: false, busy_reason: "booked" },
        ]);
      }
      return Promise.resolve([
        { id: 10, display_name: "Dara", vehicle_type: "tuk_tuk", vehicle_plate: "1A-1111", max_passengers: 4, default_fare_riel: 42000, is_available: null, busy_reason: "" },
        { id: 11, display_name: "Sok", vehicle_type: "tuk_tuk", vehicle_plate: "1A-2222", max_passengers: 4, default_fare_riel: 40000, is_available: null, busy_reason: "" },
      ]);
    });
    mockCreateBooking.mockResolvedValue({ id: 77, driver_name: "Dara", status: "pending" });
  });

  it("disables booking until date/time picked, blocks booked driver, and submits request for available driver", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/destinations/1"]}>
        <Routes>
          <Route path="/destinations/:id" element={<DestinationDetailPage />} />
          <Route path="/login" element={<div data-testid="login">Login</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Dara")).toBeInTheDocument();
    const initialButtons = screen.getAllByRole("button", { name: "bookings.requestBookingBtn" });
    expect(initialButtons[0]).toBeDisabled();
    expect(initialButtons[1]).toBeDisabled();

    fireEvent.change(screen.getByLabelText("bookings.travelDate"), { target: { value: "2026-12-25" } });
    fireEvent.change(screen.getByLabelText("bookings.pickupTime"), { target: { value: "09:00" } });

    expect(await screen.findByTestId("driver-avail-10")).toBeInTheDocument();
    expect(screen.getByTestId("driver-busy-11")).toBeInTheDocument();

    const buttons = screen.getAllByRole("button", { name: "bookings.requestBookingBtn" });
    expect(buttons[0]).not.toBeDisabled();
    expect(buttons[1]).toBeDisabled();

    await user.click(buttons[0]);
    const pickupInput = await screen.findByLabelText(/bookings\.pickupLocation/);

    // Empty pickup triggers an inline field error beside the input.
    await user.click(screen.getByRole("button", { name: /bookings\.sendRequestBtn/ }));
    expect(await screen.findByText("bookings.pickupRequired")).toBeInTheDocument();
    expect(pickupInput).toHaveAttribute("aria-invalid", "true");

    await user.type(pickupInput, "Classy Hotel");
    await user.click(screen.getByRole("button", { name: /bookings\.sendRequestBtn/ }));

    await waitFor(() =>
      expect(mockCreateBooking).toHaveBeenCalledWith(
        expect.objectContaining({
          driver: 10,
          destination: 1,
          pickup_location: "Classy Hotel",
          travel_date: "2026-12-25",
          pickup_time: "09:00",
        })
      )
    );
    expect(await screen.findByText(/bookings\.requestSentBanner/)).toBeInTheDocument();
  });
});
