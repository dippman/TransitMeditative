"use client";

import { TransitCanvas } from "@/components/TransitCanvas";

export default function VisualizePage() {
  return (
    <main className="w-screen h-screen overflow-hidden">
      <TransitCanvas />
    </main>
  );
}
