import type { Metadata, Viewport } from "next";
import { JetBrains_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Transit Pulse",
  description:
    "A meditative, real-time visualization of Chicago's CTA rail system.",
};

// Disable browser pinch-zoom and double-tap-zoom so our in-canvas pan/zoom
// gestures aren't intercepted. The visualization provides its own zoom UI.
// `viewportFit: cover` lets us read env(safe-area-inset-bottom) so bottom
// controls clear the iOS toolbar / home-indicator area.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={jetbrainsMono.variable}>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
