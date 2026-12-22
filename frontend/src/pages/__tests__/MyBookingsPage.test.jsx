import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MyBookingsPage } from "../MyBookingsPage";

const mockGetMyBookings = vi.fn();
const mockConfirmBooking = vi.fn();
const mockCancelBooking = vi.fn();

vi.mock("@/api/bookings", () => ({
  getMyBookings: (...args) => mockGetMyBookings(...args),
  confirmBooking: (...args) => mockConfirmBooking(...args),
  cancelBooking: (...args) => mockCancelBooking(...args),
}));

vi.mock("@/hooks/useLanguage", () => ({
  useLanguage: () => ({ pickName: (o, en) => o?.[en] || "" }),
}));

const mockT = (key, opts) => (opts ? `${key}:${JSON.stringify(opts)}` : key);
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: "en" } }),
}));

describe("MyBookingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMyBookings.mockResolvedValue({
      results: [
        {
          id: 41,
          status: "accepted",
          destination: 1,
          destination_name_en: "Bamboo Train",
          driver_name: "Dara",
          driver_vehicle_type: "tuk_tuk",
          driver_vehicle_plate: "1A-1111",
          pickup_location: "Classy Hotel",
          travel_date: "2026-12-25",
          pickup_time: "09:00:00",
          duration_minutes: 120,
          passenger_count: 2,
          quoted_fare_riel: 45000,
          driver_phone: "",
          expires_at: "2026-12-25T08:00:00Z",
        },
        {
          id: 42,
          status: "confirmed",
          destination: 2,
          destination_name_en: "Wat Banan",
          driver_name: "Sok",
          driver_vehicle_type: "tuk_tuk",
          driver_vehicle_plate: "1A-2222",
          pickup_location: "Old Market",
          travel_date: "2026-12-26",
          pickup_time: "10:00:00",
          duration_minutes: 180,
          passenger_count: 1,
          agreed_fare_riel: 70000,
          driver_phone: "+85512999888",
        },
      ],
    });
    mockConfirmBooking.mockResolvedValue({ id: 41, status: "confirmed" });
    mockCancelBooking.mockResolvedValue({ id: 41, status: "cancelled" });
  });

  it("confirms an accepted booking and only shows driver phone on confirmed booking", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Bamboo Train")).toBeInTheDocument();
    expect(screen.queryByTestId("confirmed-driver-phone-41")).not.toBeInTheDocument();
    expect(screen.getByTestId("confirmed-driver-phone-42")).toHaveTextContent("+85512999888");

    await user.click(screen.getByRole("button", { name: /bookings\.confirmBookingBtn/ }));
    await waitFor(() => expect(mockConfirmBooking).toHaveBeenCalledWith(41));
    expect(await screen.findByText(/bookings\.confirmedMsg/)).toBeInTheDocument();
  });

  it("clearly explains next steps, deadlines, cancellations, rejections, and expired requests", async () => {
    const futureIso = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    mockGetMyBookings.mockResolvedValue({
      results: [
        {
          id: 51,
          status: "pending",
          destination: 1,
          destination_name_en: "Bamboo Train",
          driver_name: "Dara",
          driver_vehicle_type: "tuk_tuk",
          driver_vehicle_plate: "1A-1111",
          pickup_location: "Classy Hotel",
          travel_date: "2026-12-25",
          pickup_time: "09:00:00",
          duration_minutes: 120,
          passenger_count: 2,
          expires_at: futureIso,
        },
        {
          id: 52,
          status: "expired",
          destination: 2,
          destination_name_en: "Phnom Sampeau",
          driver_name: "Sok",
          driver_vehicle_type: "tuk_tuk",
          driver_vehicle_plate: "1A-2222",
          pickup_location: "Old Market",
          travel_date: "2026-12-26",
          pickup_time: "14:00:00",
          duration_minutes: 180,
          passenger_count: 2,
        },
        {
          id: 53,
          status: "cancelled",
          destination: 3,
          destination_name_en: "Wat Banan",
          driver_name: "Vanna",
          driver_vehicle_type: "tuk_tuk",
          driver_vehicle_plate: "1A-3333",
          pickup_location: "Riverside",
          travel_date: "2026-12-27",
          pickup_time: "08:00:00",
          duration_minutes: 180,
          passenger_count: 1,
          cancelled_by_role: "driver",
          cancellation_reason: "Flat tire",
        },
      ],
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MyBookingsPage />
      </MemoryRouter>
    );

    // Active tab shows pending next-step guidance and remaining time.
    expect(await screen.findByText("bookings.nextStepPendingTitle")).toBeInTheDocument();
    expect(screen.getByText(/bookings\.minutesLeft/)).toBeInTheDocument();

    // Past tab clearly explains expired and cancelled bookings (including who cancelled).
    await user.click(screen.getByRole("tab", { name: /bookings\.tabs\.past/ }));
    expect(screen.getByText("bookings.expiredSummary")).toBeInTheDocument();
    expect(screen.getByText("bookings.nextStepExpiredDesc")).toBeInTheDocument();
    expect(screen.getByText(/bookings\.cancelledBySummary/)).toBeInTheDocument();
    expect(screen.getByText(/Flat tire/)).toBeInTheDocument();
  });
});
