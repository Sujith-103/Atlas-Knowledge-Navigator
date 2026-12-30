import React from "react";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { Navbar } from "@/components/layout/Navbar";
import { GlobalHeroBackground } from "@/components/3d/GlobalHeroBackground";
import { Hero } from "@/components/sections/Hero";
import { Features } from "@/components/sections/Features";
import { GraphShowcase } from "@/components/sections/GraphShowcase";
import { Technology } from "@/components/sections/Technology";
import { FinalCTA } from "@/components/sections/FinalCTA";
import { Footer } from "@/components/layout/Footer";

export default function HomePage() {
  return (
    <>
      <LoadingScreen />
      <GlobalHeroBackground />
      <Navbar />
      <main className="relative z-10 flex min-h-screen flex-col bg-transparent">
        <Hero />
        <Features />
        <GraphShowcase />
        <Technology />
        <FinalCTA />
      </main>
      <div className="relative z-10">
        <Footer />
      </div>
    </>
  );
}
