import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Spotlight Africa Hub | Publisher",
  description: "Prepare and publish articles to Spotlight Africa Hub."
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}