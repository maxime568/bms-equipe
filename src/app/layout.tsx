import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bricolage-grotesque/standard.css";
import "@fontsource-variable/instrument-sans";
import "./globals.css";

// Étoile du logo BMS, servie par le site bms-inter.com comme pour son propre onglet.
const ICON = "https://bms-inter.com/cdn/shop/files/BMS-Logo_Star-only_ff708f11-b058-4c43-a596-fdc20b356fdb.png?crop=center&v=1739971738";

export const metadata: Metadata = {
  icons: { icon: [{ url: `${ICON}&height=64&width=64`, type: "image/png" }], apple: `${ICON}&height=180&width=180` },
  // Adresse publique de l'outil : elle sert à construire le lien de l'image d'aperçu (Slack, WhatsApp…).
  metadataBase: new URL(process.env.NEXTAUTH_URL ?? "http://localhost:3000"),
  title: "BMS Team",
  description: "Congés, équipe et vie d'équipe de BMS International",
  openGraph: { title: "BMS Team", description: "Congés, équipe et vie d'équipe de BMS International", siteName: "BMS Team", locale: "fr_FR", type: "website" },
  twitter: { card: "summary_large_image" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#4a2260" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
