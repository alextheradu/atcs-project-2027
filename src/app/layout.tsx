import type { Metadata, Viewport } from "next";
import { fontVariables } from "./fonts";
import "./globals.css";
import { HydrationMark } from "@/components/hydration-mark";
import { PwaRegister } from "@/components/pwa-register";
import { DEFAULT_THEME, THEME_SCRIPT } from "@/lib/theme";

export const metadata: Metadata = {
  title: "Pascack Course Planner",
  description: "Unofficial student tool for planning high school courses. Not affiliated with the school district.",
  appleWebApp: { capable: true, title: "Course Planner", statusBarStyle: "black" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#161616" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script sets the saved theme on <html> before the first paint, so the attribute may differ from the server's.
    <html lang="en" data-theme={DEFAULT_THEME} suppressHydrationWarning className={`${fontVariables} antialiased`}>
      <body className="min-h-screen"><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />{children}<PwaRegister /><HydrationMark /></body>
    </html>
  );
}
