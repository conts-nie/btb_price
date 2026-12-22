# Diagrams index

PNG exports live in `png/`; editable sources are in `src/*.mmd` (Mermaid) and `roadmap/roadmap.html`.

| # | Image | Status |
|---|---|---|
| 01-05 | Flowcharts: overall, registration, submit price, moderation, manage items | unchanged |
| 06 | Context diagram | **updated** (driver destination requests, booking flows) |
| 07 | DFD level 1 | **updated** (adds 6.0 Destinations and Driver Requests, 7.0 Bookings) |
| 08-10 | DFD level 2: users, price submissions, items | unchanged |
| 11 | ERD: users, catalog, price submissions | unchanged |
| 12 | ERD: destinations, drivers, bookings | **new** |
| 13 | Flowchart: driver destination request lifecycle | **new** |
| 14 | DFD level 2: destinations and driver requests | **new** |
| 15 | Roadmap: how the project works for user, driver and moderator | **new** |

## What changed in the code since the first diagrams
- `DestinationRequest` model: drivers suggest destinations and moderators approve (create new or link existing) or reject.
- `Destination` gains `address`, `latitude`, `longitude` and `updated_at`, plus case-insensitive unique names.
- `DriverDestination` gains `estimated_duration_minutes`. `DriverProfile` gains `destinations_version`, which makes a stale route save return 409.
- New endpoints: `/api/bookings/driver/destination-requests/[<id>/]` and `/api/manage/destination-requests/[<id>/][approve|reject]/`.
- New notification kinds: `destination_requested` and `destination_request_reviewed`.
- Settings: `destination_request` throttle (10/hour), `DESTINATION_REQUEST_MAX_PENDING_PER_DRIVER = 5`, and CORS exposes `X-Destinations-Version`.
- Web: `ApprovedDriverRoute`, `/driver/destination-requests`, the moderator "Requests" tab, and a dashboard badge. The navbar search box was removed and item cards were redesigned.
- Mobile driver app: English/Khmer localization with Noto Sans Khmer, and destination requests.
- CI workflow added in `.github/workflows/ci.yml`.

To re-render a Mermaid diagram, run `mmdc -i src/<file>.mmd -o png/<file>.png -p puppeteer.json -c mermaid.json -b white -s 2`.
