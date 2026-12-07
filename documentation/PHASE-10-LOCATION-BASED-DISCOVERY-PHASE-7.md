# Location-Based Discovery: Phase 7

Phase 7 completes the location discovery experience added in the earlier [Phases 1–6 guide](PHASE-09-LOCATION-BASED-DISCOVERY.md). It builds on the existing shop coordinates, nearby vehicle API, map, and temporary customer location state.

## Recommendations

`frontend/src/pages/locationRecommendations.js` ranks the current filtered vehicle results with a small deterministic score. It uses distance, daily price, category match, and the current search term. The vehicle API has already applied the selected search, category, price, availability, rental-date, and radius filters, so recommendations do not fetch or expose a broader result set. Three non-overlapping groups are derived: recommended vehicles, lower-price available vehicles, and remaining nearby available vehicles. Unavailable listings are excluded from recommendation groups even when the marketplace is set to include unavailable vehicles. Without coordinates, ranking falls back to price and matching search/category preferences.

No AI service, recommendation API, customer profile, or persisted preference was introduced.

## Shop discovery

Selecting a map marker or a vehicle's shop action opens the shop information section. It shows the shop name, saved address, distance when the customer has selected a location, public contact number, vehicle categories, and public vehicle listings. The selected shop's vehicles are fetched using the existing `GET /api/vehicles/?shop_id=<id>&include_unavailable=true` endpoint parameters; the response remains within the approved-shop public listing scope. Each listing links to the existing vehicle details and booking flow. Closing the section returns the user to nearby shop discovery.

The API validates `shop_id` as a positive integer. Invalid values return HTTP 400. No model or migration was needed. Vehicle-list responses are not paginated by the current project configuration; this change preserves the existing list response format used by marketplace clients.

The map shows all located, approved shops (not only shops in the current filtered vehicle results) and provides a short list of them, sorted by distance when a customer location is active. This allows shop discovery even when the selected vehicle filters return no vehicles. Marker selection and directions actions remain available. Existing aggregate available-vehicle counts and query prefetching are reused.

## Directions and location quality

Shop markers and shop details link to OpenStreetMap directions with the shop's saved destination coordinates and no customer origin parameter. If only a shop address is available to the directions helper, it links to an OpenStreetMap address search instead. The URL pattern uses OpenStreetMap's `from`/`to` direction fields (see the [OpenStreetMap routing URL example](https://lists.openstreetmap.org/pipermail/rails-dev/2024-August/033471.html)).

The UI calls coordinates a rental-partner map pin and asks customers to confirm the pickup point with the shop. The application has no location verification workflow, so it does not label owner-supplied coordinates as verified. Shops without saved coordinates remain absent from map markers and are reported through the existing missing-location message; ordinary browsing remains available.

Distance labels use metres below 1 km and one decimal kilometre at or above 1 km. The location toolbar shows the current temporary location and provides Change and Clear actions. Address lookup is still explicit-submit, with a button-level spinner and existing provider error/empty states. Explicit-submit avoids a request per keystroke and complies with the configured geocoder's request policy.

## Privacy and provider configuration

- Browser geolocation is only requested after the customer activates the location control. Permission denied, unavailable services, and timeout feedback remains in place.
- Customer coordinates live only in marketplace React state and are sent to RideShareX's vehicle and shop discovery endpoints when location filtering is active. They are not stored in the account, written into URLs, or sent to the directions link.
- Directions links contain only the public shop destination. No customer origin is included.
- Address search sends the entered address to the configured geocoding provider. Geocoding URLs and user-agent are configured by `GEOCODING_SEARCH_URL`, `GEOCODING_REVERSE_URL`, and `GEOCODING_USER_AGENT` in the backend environment. Tile URL and attribution are configured with `VITE_OSM_TILE_URL` and `VITE_MAP_ATTRIBUTION`.
- Geocoding responses are cached. A cache request slot limits public Nominatim traffic to one request per second across workers when the configured cache is shared; configure `REDIS_URL` for a multi-worker deployment. Use a hosted provider with appropriate limits and contact identity for production.
- The application does not add location-specific logging. Operators should also avoid logging discovery query strings at a proxy or analytics layer if precise coordinates must not be retained.

## Performance and security

- Nearby queries retain the coordinate bounding-box prefilter, exact Haversine check, and composite shop latitude/longitude index from Phase 4–6.
- Vehicle discovery keeps `select_related` for shop/owner and prefetches images; the shop map endpoint computes available counts with a filtered aggregate.
- Shop vehicle requests are issued only after a shop is selected. AbortController cancels stale requests when selection changes or the component unmounts.
- Recommendation ranking runs over the already loaded results in memory and does not issue extra requests.
- Map tiles remain lazy loaded for regular list browsing. Existing Leaflet event hooks clean up through React Leaflet, while `ResizeObserver` invalidates the map when its container changes size.
- Shop-location mutation remains behind the existing authenticated owner endpoint and shop-owner permission check. The public `shop_id` vehicle filter only narrows the public queryset; it cannot grant access to unapproved or inactive listings for normal customers.
- No database schema change, dependency, paid provider, or backend geocoding call was added for Phase 7.

## Verification

Checks executed in this workspace:

- Django `manage.py check`: passed.
- Django `makemigrations --check --dry-run`: passed with no model changes (the environment emitted a warning because the database connection was unavailable while checking migration history).
- Database-free Django geographic tests: 3 passed.
- Focused location frontend tests: 8 passed across map rendering/directions, selected shop details and vehicle loading, geolocation/manual selection, recommendation ranking, distance formatting, and discovery filters.
- Frontend lint exits successfully. It reports existing project warnings in customer/shop dashboards and the landing page; the new location helpers and components add no lint warnings.
- Vite production build passed; the existing main bundle remains above the 500 kB advisory threshold and the Leaflet map remains a separate lazy-loaded chunk.
- Full frontend suite: 12 passed, 1 failed. The unrelated `OwnerBookingManager` test expects an “Awaiting customer payment” heading that the current component does not render.
- The database-backed shop-filter API test could not run because this environment could not connect to PostgreSQL/create its temporary test database. The new API filter is covered by that test in source but does not count as runtime-verified here.
- No interactive browser was available, so live OpenStreetMap tile display, external navigation launch, and device-specific mobile behavior remain unverified.

Authentication, shop approval, booking creation, owner approval/rejection, payment, eSewa, and notifications were not modified by Phase 7. Existing booking and payment end-to-end behavior was not retested here.
