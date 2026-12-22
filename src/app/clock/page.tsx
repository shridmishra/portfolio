import * as React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { WoodenMatrixClockPreview } from "@/src/components/ui-showcase/WoodenMatrixClockPreview";
import { Button } from "@/src/components/ui/button";

export const metadata: Metadata = {
  title: "Wooden Frame Dot Matrix Clock — 3D Three.js Smart Display",
  description:
    "A photorealistic 3D wooden smart clock with a 64x32 LED dot matrix display, weather forecast from reference hardware, live clock, and orbit controls built with Three.js.",
};

export default function ClockPage() {
  return (
    <main className="min-h-screen w-full bg-background text-foreground flex flex-col items-center justify-between p-4 md:p-8 font-sans">
      {/* Header bar */}
      <header className="w-full max-w-5xl flex items-center justify-between mb-4">
        <Button variant="ghost" size="sm" asChild className="rounded-full">
          <Link href="/ui?c=wooden-matrix-clock" className="flex items-center gap-1.5">
            <ArrowLeft className="size-4" />
            <span>Showcase</span>
          </Link>
        </Button>
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-semibold tracking-wider uppercase text-muted-foreground">
            3D WebGL • Three.js • Dot Matrix
          </span>
        </div>
      </header>

      {/* Main 3D Clock Container */}
      <section className="w-full max-w-5xl flex-1 flex flex-col items-center justify-center">
        <WoodenMatrixClockPreview />
      </section>

      {/* Footer info */}
      <footer className="w-full max-w-5xl flex items-center justify-between mt-4 text-xs text-muted-foreground font-mono">
        <span>Hardware Ref: Tidbyt Retro LED Display</span>
        <span>Interactive 3D Engine</span>
      </footer>
    </main>
  );
}
