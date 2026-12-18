# Phases 4–6: Location-Based Discovery

## Summary

RideShareX now supports optional nearby shop and vehicle discovery on top of the location foundation in RentalShop. Customers can keep browsing the existing marketplace without location access, enable browser location only on request, search for an address, select a map point, set a radius, and compare vehicles and shops on a synchronized map/list view.

## Architecture

- `RentalShop.latitude` and `longitude` remain nullable. Migration `0008_rentalshop_shop_lat_lon_idx` adds a composite coordinate index for the nearby bounding-box query.
- `apps.accounts.geo` validates geographic query values, narrows candidate shops by latitude/longitude bounds, then applies a Haversine distance calculation using a mean Earth radius of 6,371.0088 km. The bounding box handles longitude wraparound and is intentionally conservative at high latitudes; exact radius membership comes from Haversine distance.
- The existing vehicle list endpoint applies geographic constraints after the existing Django filter backends. It still uses `select_related('shop', 'shop__owner')` and prefetches images. Candidate shop coordinates are fetched in one query; distance values are serialized from a per-request map, with no per-vehicle distance queries.
- The existing public shop-location endpoint accepts the same location parameters and can optionally limit markers to vehicle-result shop IDs. Phase 7 leaves that optional narrowing off in the map experience so customers can explore nearby shops even when current vehicle filters return no results.
- Geocoding reuses `/api/auth/geocode/`. Address requests occur on submit, not on each keystroke. Browser location and manual selections stay in React state and are not stored in the customer account or included in shareable URLs.
- Leaflet and React Leaflet were installed in the previous location-foundation milestone. The map is lazy-loaded so ordinary vehicle browsing does not load Leaflet until the map view is opened.

## API Changes

### `GET /api/vehicles/`

Existing filters remain available and combine with location and rental-date filters:

| Parameter | Behavior |
| --- | --- |
| `latitude`, `longitude` | Required together to enable nearby results. Valid ranges are -90..90 and -180..180. |
| `radius_km` | Optional with coordinates; defaults to 10 km and accepts 1..100 km. The UI offers 5, 10, 20, and 50 km. |
| `sort` | `default`, `nearest`, `price_asc`, `price_desc`, or `relevance`. `nearest` requires coordinates. Omission and `default` preserve the API default ordering. |
| `starts_at`, `ends_at` | Optional ISO 8601 interval; both are required together. Vehicles with overlapping live pending, approved-payment, confirmed, or ongoing bookings are excluded. |
| `include_unavailable=true` | Includes inactive-in-availability but active listings from approved shops. Default public browsing continues to show available vehicles only. |
| `search`, `category`, `brand`, `daily_price__gte`, `daily_price__lte`, `is_available` | Existing search and filter parameters; combined with the new options. Search also checks shop address. |

When coordinates are supplied, each vehicle includes `distance_km`, rounded to one decimal place. Without coordinates, that field is omitted, preserving the original response shape.

### `GET /api/auth/shops/locations/`

Accepts `latitude`, `longitude`, and `radius_km` to return located shops in range and include `distance_km`. The optional `vehicle_shop_ids` comma-separated parameter limits map markers to shops represented in the current filtered vehicle results. Existing requests without these parameters retain their original behavior.

### Existing geocoding API

`GET /api/auth/geocode/?q=...` and `POST /api/auth/geocode/` are reused for address search and reverse geocoding. Provider responses are cached, and the Nominatim request slot is rate-limited through Django's configured cache. Multi-worker deployments should configure shared Redis with `REDIS_URL`.

## Frontend

- `VehicleMarketplace.jsx` now combines the existing search/category/price filters with location, radius, availability, rental dates, and sorting.
- Address search is explicit and allows a selected result to become the temporary search center. Browser geolocation remains user initiated. The map pin can be selected or moved manually.
- The **Vehicles/Map** switch opens ordinary results or a synchronized discovery view. Wide screens show map and vehicle results side by side; smaller screens have a Map/Nearby vehicles toggle.
- Selecting a shop marker highlights its matching vehicle cards. Hovering or focusing a vehicle highlights its shop marker; the “Show shop on map” action centers that marker. Vehicle cards still navigate to the existing detail and booking flow.
- Result counts, distance labels, active filter chips, loading/error feedback, and radius-aware empty states reflect the API results. “Clear all” removes filters and location state.
- Search, category, price, and sort state is reflected in URL query parameters. Precise coordinates are intentionally excluded. Rental dates and customer location remain current-page state.

## Database and Dependencies

- No new models or vehicle/shop records were added.
- Migration `0008_rentalshop_shop_lat_lon_idx` adds a composite B-tree index on the nullable shop coordinate columns.
- No new dependencies were added in this milestone; it reuses the installed Leaflet/React Leaflet packages and the existing `requests` dependency for geocoding.

## Verification

- Applied migrations `0007_rentalshop_latitude_rentalshop_longitude` and `0008_rentalshop_shop_lat_lon_idx` to the running PostgreSQL development database; `showmigrations accounts` confirmed both are applied.
- `manage.py check` passed; `makemigrations --check --dry-run` reported no model changes.
- Three database-free geographic calculation and validation tests passed.
- A PostgreSQL API smoke check inside a rollback-only transaction passed for legacy browsing with unlocated shops, radius filtering, Haversine distance output and nearest ordering, combined keyword/category/price filters, invalid radius rejection, matching shop pins, and booking-date conflicts. A separate rollback-only customer booking request returned HTTP 201.
- Focused Vitest tests passed: 4 tests across geolocation permission/manual selection, map markers and pin dragging, and combined location/radius/search/category/price/sort UI requests.
- The Vite production build passed and Leaflet is emitted as a separate lazy-loaded chunk. Vite still warns that the existing main application bundle is slightly over 500 kB after minification.
- The full frontend suite ran 9 tests: 8 passed and the existing `OwnerBookingManager` test failed because it expects the heading “Awaiting customer payment,” which the current component does not render. This discovery change does not modify the booking manager.
- The Django database-backed test suite could not start because the PostgreSQL role cannot create its temporary test database. The focused API checks above ran against the development database and rolled back their temporary records. No interactive browser was available, so real tile-network rendering and browser-console inspection remain unverified.
