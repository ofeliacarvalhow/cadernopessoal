import type { Metadata, Viewport } from "next";
import { Oswald, Inter, IBM_Plex_Mono, Bebas_Neue, Barlow_Condensed, Barlow, IBM_Plex_Sans_Condensed } from "next/font/google";
import "./globals.css";

const oswald = Oswald({ subsets: ["latin"], variable: "--f-oswald", weight: ["400", "500", "600", "700"] });
const inter = Inter({ subsets: ["latin"], variable: "--f-inter" });
const plex = IBM_Plex_Mono({ subsets: ["latin"], variable: "--f-plex", weight: ["400", "500", "600"] });
const bebas = Bebas_Neue({ subsets: ["latin"], variable: "--f-bebas", weight: "400" });
const barlowc = Barlow_Condensed({ subsets: ["latin"], variable: "--f-barlowc", weight: ["500", "600", "700"] });
const barlow = Barlow({ subsets: ["latin"], variable: "--f-barlow", weight: ["400", "500", "600"] });
const plexcond = IBM_Plex_Sans_Condensed({ subsets: ["latin"], variable: "--f-plexcond", weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: "Horário Nobre",
  description: "Agenda pessoal · sala de controle",
  robots: { index: false, follow: false },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const vars = [oswald, inter, plex, bebas, barlowc, barlow, plexcond].map((f) => f.variable).join(" ");
  return (
    <html lang="pt-BR" className={vars} data-font="redacao" data-bg="preto" data-fx="medio" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
