import type { Metadata, Viewport } from "next";
import { Oswald, Inter, IBM_Plex_Mono, Bebas_Neue, Barlow_Condensed, Barlow, IBM_Plex_Sans_Condensed, League_Gothic } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const oswald = Oswald({ subsets: ["latin"], variable: "--f-oswald", weight: ["400", "500", "600", "700"] });
const inter = Inter({ subsets: ["latin"], variable: "--f-inter" });
const plex = IBM_Plex_Mono({ subsets: ["latin"], variable: "--f-plex", weight: ["400", "500", "600"] });
const bebas = Bebas_Neue({ subsets: ["latin"], variable: "--f-bebas", weight: "400" });
const barlowc = Barlow_Condensed({ subsets: ["latin"], variable: "--f-barlowc", weight: ["500", "600", "700"] });
const barlow = Barlow({ subsets: ["latin"], variable: "--f-barlow", weight: ["400", "500", "600"] });
const plexcond = IBM_Plex_Sans_Condensed({ subsets: ["latin"], variable: "--f-plexcond", weight: ["500", "600", "700"] });
const league = League_Gothic({ subsets: ["latin"], variable: "--f-league" });
// relógio de sete segmentos (DSEG7 Classic, SIL Open Font License; ver src/fonts/DSEG-LICENSE.txt)
const dseg = localFont({ src: "../fonts/DSEG7Classic-Bold.woff2", variable: "--f-dseg", display: "swap" });

export const metadata: Metadata = {
  title: "MIRAVISION",
  description: "Seu dia a dia filmado e gravado na frente de uma audiência ao vivo.",
  applicationName: "MIRAVISION",
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.ico?v=3", sizes: "16x16 32x32 48x48 64x64" },
      { url: "/icon.svg?v=3", type: "image/svg+xml" },
      { url: "/icons/icon-16.png?v=3", sizes: "16x16", type: "image/png" },
      { url: "/icons/icon-32.png?v=3", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192.png?v=3", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png?v=3", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: "MIRAVISION", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const vars = [oswald, inter, plex, bebas, barlowc, barlow, plexcond, league, dseg].map((f) => f.variable).join(" ");
  return (
    <html lang="pt-BR" className={vars} data-font="redacao" data-bg="preto" data-fx="medio" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
