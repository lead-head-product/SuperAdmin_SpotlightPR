interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ASSETS?: Fetcher;
  SESSION_SECRET: string;
  BOOTSTRAP_SECRET: string;
  PUBLIC_SITE_ORIGIN: string;
  ADMIN_ORIGIN: string;
  MEDIA_PUBLIC_BASE: string;
}
