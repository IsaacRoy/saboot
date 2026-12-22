/// <reference path="./worker-configuration.d.ts" />
// Secrets are optional: without them Saboot runs as a demo and never contacts Razorpay.
interface Env {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  SHOP_ACCESS_CODE?: string;
}
declare namespace Cloudflare {
  interface Env {
    RAZORPAY_KEY_ID?: string;
    RAZORPAY_KEY_SECRET?: string;
    RAZORPAY_WEBHOOK_SECRET?: string;
    SHOP_ACCESS_CODE?: string;
  }
}
declare module "*.css";
declare module "@fontsource-variable/*";
