import type { Metadata, Viewport } from "next";
import "@fontsource-variable/anek-latin";
import "@fontsource-variable/anek-devanagari";
import "./globals.css";

const icon = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#1c2c9c"/><path d="M9 6h14v19l-2.3-2-2.4 2-2.3-2-2.3 2-2.4-2L9 25z" fill="#fff"/><path d="M12.5 14.5l2.5 2.5 4.5-5" fill="none" stroke="#1c2c9c" stroke-width="2.2"/></svg>`)}`;

export const metadata: Metadata = {
  title: { default: "Saboot", template: "%s · Saboot" },
  description: "Win the chargeback before it is filed. Saboot tells a shop which proof to collect before an order ships, and only when it pays for itself.",
  icons: { icon },
  robots: { index: false },
};
export const viewport: Viewport = { themeColor: "#1c2c9c", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
