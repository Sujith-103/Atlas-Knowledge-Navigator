import React from "react";
import { LoadingScreen } from "@/components/ui/LoadingScreen";
import { Navbar } from "@/components/layout/Navbar";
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
      <Navbar />
      <main className="relative flex min-h-screen flex-col bg-[#050711]">
        <Hero />
        <Features />
        <GraphShowcase />
        <Technology />
        <FinalCTA />
      </main>
      <Footer />
    </>
  );
}
