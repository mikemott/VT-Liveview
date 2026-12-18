# 0006: History collectors off; production runs without a database

- **Date:** 2026-12-18
- **Issue:** none (found when the Dec 18 backend deploy failed its health check)

## Decision
The history collectors (weather observations, alerts, 511 incidents and river
readings, every 2 to 10 minutes) are off unless `ENABLE_COLLECTOR=true` is set.
Production also drops `DATABASE_URL`, so the backend runs without a database:
the history GraphQL queries return nothing and `/health` stops depending on it.

The data already stored stays where it is.

## Why
- Nothing on the site reads the history. Checked Dec 18 2026: the frontend, the
  Pages Function and the workflows never call `weatherHistory`, `alertHistory`,
  `incidentHistory`, `gaugeHistory` or `dailyWeatherStats`, and the "past
  weather" card (`historicalData`) comes from NOAA, not the database.
- Writing every few minutes kept the database awake around the clock. On Dec 18
  the provider refused every connection with "Your account or project has
  exceeded the quota", which turned `/health` into a 503 and made Fly fail the
  deploy, although the new code was running.

## Rejected alternatives
- **Keep collecting, with a retention job and slower collectors.** Worth doing
  once a feature shows history (temperature or river trends on a card). Until
  then it costs quota and upkeep for data nobody sees.
- **Upgrade the database plan.** Same reason.

## To turn history back on
Set `DATABASE_URL` and `ENABLE_COLLECTOR=true` on Fly, add a retention job
(old readings and resolved incidents), and build the feature that reads it.
