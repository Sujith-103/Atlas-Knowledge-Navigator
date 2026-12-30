import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { CustomCursor } from "@/components/ui/CustomCursor";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ATLAS — Navigate the Universe of Knowledge",
  description:
    "Transform scattered information into an intelligent universe of connected knowledge. Discover relationships, explore ideas and uncover what you didn't know you were missing.",
  keywords: [
    "Atlas",
    "AI Knowledge Graph",
    "Knowledge Discovery",
    "Semantic Search",
    "Neural Network",
    "RAG",
  ],
  openGraph: {
    title: "ATLAS — Navigate the Universe of Knowledge",
    description:
      "AI-powered knowledge discovery platform with interactive knowledge graphs and semantic intelligence.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#050711",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} dark`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-[#050711] text-[#F8FAFC] antialiased overflow-x-clip">
        <div className="atlas-noise" aria-hidden="true" />
        <SmoothScrollProvider>
          <CustomCursor />
          {children}
        </SmoothScrollProvider>
      </body>
    </html>
  );
}
