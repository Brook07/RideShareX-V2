# RideShareX Cloud Deployment Guide

This guide describes a Vercel frontend with a Railway Django API and PostgreSQL database. Render is a backend alternative. Deployment configuration is not currently included in this repository, so follow the production prerequisites before accepting real users or payments.

## Recommended hosting layout

| Component | Host | Notes |
| --- | --- | --- |
| React/Vite frontend | Vercel | Build `frontend/` as a static SPA; configure fallback routing. |
| Django REST API | Railway | Python web service with public HTTPS domain. |
| PostgreSQL | Railway | Keep private and connect from the API service over Railway's internal network. |
| Uploaded files | S3-compatible object storage | Vehicle images, profile images, and private shop documents must survive deployments. |

See [Vercel's Vite guide](https://vercel.com/docs/frameworks/frontend/vite), [Railway public networking](https://docs.railway.com/networking/public-networking), and [Railway PostgreSQL](https://docs.railway.com/databases/postgresql).

## Production prerequisites in this repository

Before deploying, make these project changes:

1. Add and pin Gunicorn in `backend/requirements.txt`; the current requirements do not include a production WSGI server.
2. Configure Django static files for production: add WhiteNoise (or another static file host), set `STATIC_ROOT`, and run `collectstatic`. Django admin needs this; Vercel only serves the React frontend.
3. Configure durable object storage for both public `MEDIA_ROOT` uploads and private `PRIVATE_MEDIA_ROOT` uploads. The current filesystem storage is ephemeral on cloud app instances, and `backend/config/urls.py` only serves Django media URLs in debug mode. A `/media/` proxy to the deployed Django app will therefore not serve uploads with `DEBUG=False`; configure storage URLs/backends before relying on media in production. Shop registration documents must remain access controlled. A mounted Railway volume can be a temporary single-instance solution, but it has scaling and redeploy caveats; see [Railway volumes](https://docs.railway.com/volumes).
4. Add a health endpoint (for example `/health/`) for platform health checks.
5. Set production security values: `DEBUG=False`, a strong secret key, exact backend hostname in `ALLOWED_HOSTS`, HTTPS frontend origin in `CORS_ALLOWED_ORIGINS`, and appropriate HTTPS/proxy settings. Do not use `ALLOWED_HOSTS=*`.
6. The React code calls relative `/api/...` and `/media/...` URLs. The Vercel proxy configuration below forwards these to Django. Alternatively, change the client to use a public `VITE_API_BASE_URL` and configure Django CORS/CSRF for the frontend origin. Never put secrets in `VITE_*` variables.

**Database variable note:** `backend/config/settings.py` reads `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, and `DB_PORT`. It does not parse `DATABASE_URL`. Railway exposes both `DATABASE_URL` and `PG*` fields; map the `PG*` values to these `DB_*` names in Railway, or update settings to parse the URL before deployment.

## Deploy the backend and PostgreSQL to Railway

1. Push the repository to GitHub (or another provider Railway supports). Create a Railway project and add a PostgreSQL service.
2. Add a service from the repository for Django. Set **Root Directory** to `/backend`.
3. After adding Gunicorn and static-file configuration, use:

   **Build command**

   ```sh
   pip install -r requirements.txt && python manage.py collectstatic --no-input
   ```

   **Start command**

   ```sh
   python manage.py migrate && gunicorn config.wsgi:application --bind 0.0.0.0:$PORT
   ```

   This migration-at-start command is suitable as an initial single-instance setup. If you scale to multiple instances, run migrations once in a controlled deploy step rather than concurrently in every replica.

4. In the backend service's Variables, map the Railway database service values (replace `Postgres` with its actual service name):

   | Django setting | Railway reference |
   | --- | --- |
   | `DB_NAME` | `${{Postgres.PGDATABASE}}` |
   | `DB_USER` | `${{Postgres.PGUSER}}` |
   | `DB_PASSWORD` | `${{Postgres.PGPASSWORD}}` |
   | `DB_HOST` | `${{Postgres.PGHOST}}` |
   | `DB_PORT` | `${{Postgres.PGPORT}}` |

   Use the private/internal database connection, not a public TCP proxy URL.

5. Add these additional backend variables. Replace placeholders with values from your deployed services and secret providers:

   ```dotenv
   DJANGO_SECRET_KEY=<long-random-secret>
   DEBUG=False
   ALLOWED_HOSTS=<api-hostname>.up.railway.app
   CORS_ALLOWED_ORIGINS=https://<frontend-hostname>
   GOOGLE_OAUTH_CLIENT_ID=<Google-OAuth-client-id>
   EMAIL_HOST_USER=<Gmail-sender-address>
   EMAIL_HOST_PASSWORD=<Google-app-password>
   BACKEND_PUBLIC_URL=https://<api-hostname>.up.railway.app
   FRONTEND_BASE_URL=https://<frontend-hostname>
   GEOCODING_USER_AGENT=RideShareX/1.0 (contact: your-email-or-site)
   REDIS_URL=<optional-shared-Redis-URL>
   ESEWA_PRODUCT_CODE=<sandbox-or-production-merchant-code>
   ESEWA_SECRET_KEY=<backend-only-eSewa-secret>
   ESEWA_FORM_URL=<gateway-form-endpoint>
   ESEWA_STATUS_URL=<gateway-status-endpoint>
   ```

   `ALLOWED_HOSTS` is hostname-only. `CORS_ALLOWED_ORIGINS` includes `https://`. `REDIS_URL` is optional for one instance; use shared Redis when running multiple instances so geocoding caching and provider rate limits are shared. Keep eSewa secret keys on the backend only. Use production gateway details only after merchant onboarding.

6. In Railway service **Settings → Networking**, generate a public domain. Put its exact hostname in `ALLOWED_HOSTS`, then redeploy. Add a custom domain later if desired and update the same values.
7. Configure object storage before accepting uploads. Migrate any bundled seed images you want to retain. Do not expose private documents via a public bucket or static `/media/` route. For a temporary Railway-volume approach, mount it where both media directories can be persisted and configure Django's paths accordingly; understand that a volume is tied to a service instance and is not a backup.
8. Create an admin user from the Railway service shell:

   ```sh
   python manage.py createsuperuser
   ```

## Deploy the frontend to Vercel

1. Import the repository into Vercel and set **Root Directory** to `frontend`.
2. Select the Vite framework preset. Set build command to `npm run build` and output directory to `dist`. Use `npm ci` only if `frontend/package-lock.json` is committed; Vercel's configured root cannot read files outside `frontend/`.
3. Add `frontend/vercel.json`, replacing the backend hostname below with the Railway public domain. Keep the API and media rules before the SPA fallback:

   ```json
   {
     "$schema": "https://openapi.vercel.sh/vercel.json",
     "rewrites": [
       { "source": "/api/(.*)", "destination": "https://YOUR-API.up.railway.app/api/$1" },
       { "source": "/(.*)", "destination": "/index.html" }
     ]
   }
   ```

   The current client uses relative API and media paths, so the API rewrite preserves same-origin browser requests. The app does not currently serve media URLs in production; complete the object-storage integration and return durable URLs from the API before relying on uploads. Test API calls and image loads after that integration.

4. Add Vercel environment variable `VITE_GOOGLE_CLIENT_ID` with the same client ID as Django. Set `VITE_OSM_TILE_URL` and `VITE_MAP_ATTRIBUTION` if using a different map tile provider. Vite exposes these values to browser code; they must not be secret.
5. Deploy and copy the production Vercel URL. Update Railway `CORS_ALLOWED_ORIGINS` and `FRONTEND_BASE_URL` to that exact URL and redeploy the backend. Add the frontend origin to the Google OAuth client's authorized JavaScript origins.
6. For preview deployments, deliberately allow only the preview origins you need. Avoid wildcard CORS.

## Render alternative for the backend

[Render's Django deployment guide](https://render.com/docs/deploy-django) covers a Django web service, PostgreSQL, WhiteNoise, and static-file collection. Adapt it as follows:

- Set the service root directory to `backend`.
- Create PostgreSQL in the same region. Map its connection fields to the existing `DB_*` settings, or update Django to parse `DATABASE_URL`; it will not work with current settings unchanged.
- Build by installing `requirements.txt` and running `collectstatic --no-input` after WhiteNoise is configured.
- Start with `python manage.py migrate && gunicorn config.wsgi:application` for a single instance, or run migrations as a controlled deploy step.
- Set the backend variables from the Railway section, using Render's internal database address.
- Use object storage for uploads. Render web services use ephemeral filesystems by default; a persistent disk is bound to one service instance.

## First deployment checklist

- Homepage loads over HTTPS, and refreshing a nested frontend URL does not return 404.
- `/api/vehicles/` works through the frontend origin.
- Django admin CSS/JavaScript loads.
- OTP email arrives and Google sign-in works for the production frontend origin.
- A vehicle upload survives an API redeploy; unauthorized users cannot fetch private shop documents.
- Test a complete booking and payment flow in sandbox. The project README records that no end-to-end eSewa sandbox transaction has yet been completed, so do not accept real payments until verification is complete.
- Check logs for database, host, CORS, SMTP, storage, and payment errors. Confirm `DEBUG=False` and that secrets are absent from frontend bundles and logs.
- Back up PostgreSQL and rehearse a restore. Database backups do not include uploaded files.

## Common issues

| Symptom | Likely cause |
| --- | --- |
| `DisallowedHost` | API hostname missing from `ALLOWED_HOSTS`. |
| CORS error | Frontend origin missing from `CORS_ALLOWED_ORIGINS`, or the frontend is calling Django directly instead of using the proxy. |
| Refreshing a frontend route returns 404 | SPA fallback rewrite missing. |
| Database connection failure | `DB_*` values are missing or `DATABASE_URL` was provided without adding URL parsing. |
| Django admin has no styling | Static collection/WhiteNoise setup is incomplete. |
| Uploads disappear after redeployment | Media is still stored on ephemeral local disk. |
| OAuth fails | Frontend and backend client IDs or Google authorized origins do not match. |

## Current project limitations

- No Gunicorn, production static-file serving, object-storage integration, health endpoint, or deployment manifests are currently present.
- Booking expiry reconciliation runs when booking APIs are accessed; there is no scheduled worker. Add a scheduled job before relying on timely expiry during quiet periods.
- The payment integration is an eSewa sandbox foundation, not a verified live checkout. Complete sandbox and provider production verification before accepting real payments.
