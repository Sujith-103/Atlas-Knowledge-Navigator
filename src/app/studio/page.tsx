import type { Metadata } from "next";
import { StudioClient } from "@/components/studio/StudioClient";

export const metadata: Metadata = {
  title: "ATLAS v2.0 Studio — Knowledge Discovery Workspace",
  description:
    "Explore verified relationships, cluster communities, detect knowledge gaps, resolve duplicate entities, and manage source collections.",
};

export default function StudioPage() {
  return <StudioClient />;
}
