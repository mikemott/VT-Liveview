/**
 * Environment variable validation using Zod.
 * Validates and types all environment variables at startup.
 */

import { z } from 'zod';

const envSchema = z.object({
  // Server configuration
  PORT: z
    .string()
    .default('4000')
    .transform((val) => parseInt(val, 10))
    .pipe(z.number().min(1).max(65535)),
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LIVEVIEW_STATE: z.enum(['VT', 'NH']).default('VT'),

  // CORS configuration (production only)
  ALLOWED_ORIGINS: z.string().optional(),
  // Optional exact origin for the stable staging frontend, not all previews.
  STAGING_ORIGIN: z.string().url().optional(),

  // REST rate limit per client IP per minute (GraphQL and /health are exempt).
  // A page load makes ~9 REST calls. The E2E server raises it: parallel test
  // browsers share one IP (VTL-81).
  RATE_LIMIT_MAX: z
    .string()
    .default('300')
    .transform((val) => parseInt(val, 10))
    .pipe(z.number().int().min(1)),

  // Set by Fly.io on its machines. There, the socket IP is Fly's proxy, so the
  // rate limit keys on the Fly-Client-IP header the proxy adds (FINDINGS H3).
  FLY_APP_NAME: z.string().optional(),

  // Admin authentication
  ADMIN_TOKEN: z.string().optional(),

  // NOAA API configuration
  CONTACT_EMAIL: z.string().email().optional(),
  NOAA_CDO_TOKEN: z.string().optional(), // Token for NOAA Climate Data Online API

  // EPA AirNow (air quality, VTL-75). Without it the air quality routes answer 503.
  AIRNOW_API_KEY: z.string().optional(),
  // YouTube Data API v3 key (ski resort cameras, VTL-88): finds a resort's
  // current live stream after it restarts. Optional; without it the check only
  // confirms the configured video still exists.
  YOUTUBE_API_KEY: z.string().optional(),

  // DOE AFDC station locator (EV chargers, VTL-81); an api.data.gov key.
  // Without it the EV charger route uses DEMO_KEY (30 requests/hour per IP).
  AFDC_API_KEY: z.string().optional(),

  // TomTom Routing API v1 ("Check a drive"). Optional; without it /api/route
  // answers { configured: false, route: null }.
  TOMTOM_API_KEY: z.string().optional(),

  // Database configuration
  DATABASE_URL: z.string().url().optional(), // PostgreSQL connection string (Neon/Supabase)
  DATABASE_MODE: z.enum(['postgres', 'timescale']).default('postgres'),
  // History collectors: off unless asked for. Nothing on the site reads the
  // history, and running them kept the database busy around the clock (ADR 0006)
  ENABLE_COLLECTOR: z
    .string()
    .default('false')
    .transform((val) => val === 'true'),

  // Sentry configuration (optional)
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z
    .string()
    .transform((val) => parseFloat(val))
    .pipe(z.number().min(0).max(1))
    .optional(),
  SENTRY_PROFILES_SAMPLE_RATE: z
    .string()
    .transform((val) => parseFloat(val))
    .pipe(z.number().min(0).max(1))
    .optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validates environment variables against the schema.
 * Throws an error with detailed message if validation fails.
 */
export function validateEnv(): Env {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errorMessages = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');

    throw new Error(`Environment validation failed:\n${errorMessages}`);
  }

  return result.data;
}

/**
 * Type-safe access to validated environment variables.
 * Call validateEnv() once at startup, then use getEnv() throughout the app.
 */
let validatedEnv: Env | null = null;

export function getEnv(): Env {
  if (!validatedEnv) {
    validatedEnv = validateEnv();
  }
  return validatedEnv;
}

/**
 * Check if we're in development mode.
 */
export function isDev(): boolean {
  return getEnv().NODE_ENV === 'development';
}

/**
 * Check if we're in production mode.
 */
export function isProd(): boolean {
  return getEnv().NODE_ENV === 'production';
}
