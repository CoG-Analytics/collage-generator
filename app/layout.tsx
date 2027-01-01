import "@fontsource-variable/dm-sans";
import "./globals.css";
import "./workspace.css";
import "./dialogs.css";
import "./responsive.css";
import "./frames.css";
import "./design.css";
import type { Metadata, Viewport } from "next";
import { ReactNode } from "react";
import brand from "@/lib/brand.json";

export const metadata: Metadata = {
  title: brand.name,
  applicationName: brand.name,
  description: "Make photo collages for print.",
};

export const viewport: Viewport = { themeColor: "#ffffff", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
