"use client";

import * as React from "react";
import { MediaPlayerPreview } from "@/src/components/ui-showcase/MediaPlayerPreview";
import { ColorPalettePreview } from "@/src/components/ui-showcase/ColorPalettePreview";
import { GuitarStringPreview } from "@/src/components/ui-showcase/GuitarStringPreview";
import { StampCollectionPreview } from "@/src/components/ui-showcase/StampCollectionPreview";
import { ItineraryCarousel } from "@/src/components/ui/itinerary-carousel";
import { WoodenMatrixClock } from "@/src/components/ui/wooden-matrix-clock";
import { LiquidDrainButton } from "@/src/components/ui/liquid-drain-button";
import { FireworkCelebrate } from "@/src/components/ui/firework-celebrate";
import { TimeInput } from "@/src/components/ui/time-input";
import { ThankYou1000 } from "@/src/components/ui/thank-you-1000";
import { SlideInto2027 } from "@/src/components/ui/slide-into-2027";
import { cn } from "@/src/lib/utils";

interface OgLayoutConfig {
  lines: string[];
  titleSizeClass?: string;
  stageClassName?: string;
  rightZoneClassName?: string;
}

const OG_LAYOUTS: Record<string, OgLayoutConfig> = {
  "slide-into-2027": {
    lines: ["Slide into", "2027"],
    titleSizeClass: "text-[60px]",
    rightZoneClassName: "w-[740px] pr-6",
  },
  "thank-you-1000": {
    lines: ["Thank you", "1000"],
    titleSizeClass: "text-[60px]",
    rightZoneClassName: "w-[740px] pr-6",
  },
  "toy-flip-phone": {
    lines: ["Toy flip", "phone"],
    titleSizeClass: "text-[62px]",
    rightZoneClassName: "w-[740px] pr-6",
  },
  "liquid-drain-button": {
    lines: ["Liquid drain", "button"],
    titleSizeClass: "text-[58px]",
    rightZoneClassName: "w-[760px] pr-6",
  },
  "firework-celebrate": {
    lines: ["Firework", "bomb box"],
    titleSizeClass: "text-[60px]",
    rightZoneClassName: "w-[760px] pr-6",
  },
  "time-input": {
    lines: ["Sand time", "input"],
    titleSizeClass: "text-[60px]",
    rightZoneClassName: "w-[760px] pr-8",
  },
  "wooden-matrix-clock": {
    lines: ["Wooden", "matrix clock"],
    titleSizeClass: "text-[56px]",
    rightZoneClassName: "w-[760px]",
  },
  "media-player": {
    lines: ["Media", "player"],
    titleSizeClass: "text-[66px]",
    rightZoneClassName: "w-[720px] pr-6",
  },
  "color-palette-showcase": {
    lines: ["Color palette", "showcase"],
    titleSizeClass: "text-[54px]",
    rightZoneClassName: "w-[780px] pr-0 overflow-hidden",
  },
  "guitar-string": {
    lines: ["Guitar", "string"],
    titleSizeClass: "text-[66px]",
    rightZoneClassName: "w-[750px] pr-7",
  },
  "stamp-collection": {
    lines: ["Stamp", "collection"],
    titleSizeClass: "text-[62px]",
    rightZoneClassName: "w-[760px] pr-4",
  },
  "itinerary-carousel": {
    lines: ["Itinerary", "carousel"],
    titleSizeClass: "text-[62px]",
    rightZoneClassName: "w-[760px] pr-6",
  },
};

export function OgCardClient({ id, name }: { id: string; name: string }) {
  const [ready, setReady] = React.useState(false);

  React.useLayoutEffect(() => {
    document.documentElement.classList.remove("dark");
    document.documentElement.style.colorScheme = "light";
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const wait = async () => {
      try {
        await document.fonts.ready;
      } catch {
        // Ignore font readiness failure
      }
      if (!cancelled) {
        setReady(true);
      }
    };
    wait();
    return () => {
      cancelled = true;
    };
  }, []);

  const layout = OG_LAYOUTS[id] ?? {
    lines: [name],
    titleSizeClass: "text-[58px]",
    rightZoneClassName: "w-[740px]",
  };

  const renderPreview = () => {
    switch (id) {
      case "slide-into-2027":
        return (
          <div className="w-[700px] h-[490px] rounded-[24px] overflow-hidden ring-1 ring-black/6 shadow-sm">
            <SlideInto2027
              embedded={true}
              hideThemeToggle={true}
              theme="light"
              className="w-full h-full min-h-0"
            />
          </div>
        );
      case "thank-you-1000":
        return (
          <div className="w-[700px] h-[490px] rounded-[24px] overflow-hidden ring-1 ring-black/6 shadow-sm">
            <ThankYou1000
              embedded={true}
              hideThemeToggle={true}
              theme="light"
              className="w-full h-full min-h-0"
            />
          </div>
        );
      case "toy-flip-phone":
        return (
          <div className="flex items-center justify-center w-[640px] h-[590px]">
            <img
              src="/models/toy-flip-phone-preview.webp"
              alt="Toy flip phone preview"
              draggable={false}
              className="h-[540px] w-auto object-contain drop-shadow-[0_24px_38px_rgba(45,24,38,0.22)]"
            />
          </div>
        );
      case "liquid-drain-button":
        return (
          <div className="flex items-center justify-center translate-x-2">
            <LiquidDrainButton
              label="drain"
              isDark={false}
              shouldReduceMotion={true}
              previewScale={3.0}
            />
          </div>
        );
      case "firework-celebrate":
        return (
          <div className="flex items-center justify-center w-[420px] h-[440px] scale-[1.58] origin-center -translate-y-3">
            <FireworkCelebrate
              embedded={true}
              theme="dark"
              initialIntensity={7}
              skyMode="light"
            />
          </div>
        );
      case "time-input":
        return (
          <div className="w-[620px] scale-[1.06] origin-center flex items-center justify-center">
            <TimeInput
              embedded={true}
              theme="light"
              initialValue={24}
              initialUnit="hr"
            />
          </div>
        );
      case "wooden-matrix-clock":
        return (
          <div className="w-[740px] h-[600px] flex items-center justify-center">
            <WoodenMatrixClock
              mode="weather"
              finish="walnut"
              theme="amber"
              isPowerOn={true}
              soundEnabled={false}
              className="w-full h-full [&_span]:hidden"
            />
          </div>
        );
      case "media-player":
        return (
          <div className="scale-[1.32] origin-center flex items-center justify-center">
            <MediaPlayerPreview />
          </div>
        );
      case "color-palette-showcase":
        return (
          <div className="w-[780px] h-[630px] flex items-center justify-center overflow-hidden [&_iframe]:rounded-none">
            <ColorPalettePreview isSidebarOpen={false} scale={0.78} />
          </div>
        );
      case "guitar-string":
        return (
          <div className="w-[720px] flex items-center justify-center">
            <GuitarStringPreview className="p-0 [&>div:first-child]:hidden [&>p:last-child]:hidden [&>div]:shadow-xl" />
          </div>
        );
      case "stamp-collection":
        return (
          <div className="scale-[0.86] origin-center flex items-center justify-center">
            <StampCollectionPreview embedded />
          </div>
        );
      case "itinerary-carousel":
        return (
          <div className="w-[656px] h-[528px] rounded-[28px] overflow-hidden shadow-2xl ring-1 ring-black/10 relative">
            <div className="w-[820px] h-[660px] origin-top-left scale-[0.8]">
              <ItineraryCarousel
                embedded={true}
                showHeader={false}
                soundEnabled={false}
              />
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      id="og-canvas"
      data-og-ready={ready ? "true" : "false"}
      className="relative w-[1200px] h-[630px] bg-white text-neutral-950 overflow-hidden font-sans select-none"
    >
      {/* Top-left Brand Lockup: Cat Circle + shridmishra Wordmark */}
      <div className="absolute top-[56px] left-[68px] z-30 flex items-center gap-3">
        <img
          src="/favicon/android-chrome-512x512.png"
          alt="Shrid Mishra"
          width={40}
          height={40}
          className="size-[40px] rounded-full shrink-0 ring-1 ring-black/10"
        />
        <span className="font-sans text-[22px] font-bold tracking-[-0.03em] text-neutral-950 leading-none">
          shridmishra
        </span>
      </div>

      {/* Left Component Title (vertically centered to clear social card overlays) */}
      <div className="absolute top-1/2 -translate-y-1/2 left-[68px] z-30 max-w-[390px]">
        <h1
          className={cn(
            "font-sans font-bold leading-[1.02] tracking-[-0.038em] text-neutral-950",
            layout.titleSizeClass
          )}
        >
          {layout.lines.map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
        </h1>
      </div>

      {/* Right Component Showcase Zone */}
      <div
        className={cn(
          "absolute inset-y-0 right-0 flex items-center justify-center z-10",
          layout.rightZoneClassName,
          layout.stageClassName
        )}
      >
        {renderPreview()}
      </div>
    </div>
  );
}
