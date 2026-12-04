import type { Metadata } from "next";
import {
  JetBrains_Mono,
  Playfair_Display,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";

const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono-code",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Secret Santa Atelier — Give Without Giving Away",
  description:
    "Private Secret Santa circles with zero-peek one-way anonymity, constraint-safe random draws, direct store wishlists, and anonymous Elf chat.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${playfairDisplay.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen font-body text-frost-ink overflow-x-clip relative bg-frost-canvas selection:bg-cranberry/15 selection:text-cranberry antialiased">
        {/* Sunlit Snowy Alpine Backdrop (Unified Grade) */}
        <div
          className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden"
          aria-hidden="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/snow-christmas-bg.jpg"
            alt=""
            className="w-full h-full object-cover object-center scale-[1.02] saturate-[0.94] contrast-[1.03]"
          />
          {/* Crisp alpine atmosphere wash for readable foreground luminance */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(105deg, rgba(247, 250, 253, 0.90) 0%, rgba(244, 248, 252, 0.78) 48%, rgba(238, 245, 251, 0.56) 100%)",
            }}
          />
        </div>

        {children}
      </body>
    </html>
  );
}
