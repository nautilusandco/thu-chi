export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  /** "development" bật đăng nhập giả (chỉ đặt trong .dev.vars trên máy). Mặc định: production. */
  APP_ENV: string;
  /** Cloudflare Access: tên miền team, ví dụ "nautilus.cloudflareaccess.com". */
  ACCESS_TEAM_DOMAIN: string;
  /** Cloudflare Access: Application Audience (AUD) tag. */
  ACCESS_AUD: string;
}
