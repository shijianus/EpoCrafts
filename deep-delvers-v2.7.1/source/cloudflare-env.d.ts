declare namespace Cloudflare {
  interface Env {
    ASSETS?: Fetcher;
    DB?: D1Database;
    BUCKET?: R2Bucket;
    RELEASE_UPLOAD_TOKEN?: string;
  }
}
