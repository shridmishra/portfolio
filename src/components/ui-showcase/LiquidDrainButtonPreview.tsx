"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useReducedMotion } from "motion/react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { Button } from "@/src/components/ui/button";
import { LiquidDrainButton } from "@/src/components/ui/liquid-drain-button";

export interface LiquidDrainButtonPreviewProps {
  embedded?: boolean;
  className?: string;
}

export function LiquidDrainButtonPreview({
  embedded = true,
  className,
}: LiquidDrainButtonPreviewProps) {
  const { resolvedTheme } = useTheme();
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [mounted, setMounted] = React.useState(false);
  const [soundEnabled, setSoundEnabled] = React.useState(true);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme === "dark" : false;

  return (
    <div
      className={cn(
        "relative w-full h-full flex items-center justify-center select-none overflow-visible",
        embedded ? "p-4 sm:p-6" : "min-h-dvh p-6",
        className
      )}
    >
      <LiquidDrainButton
        label="drain"
        isDark={isDark}
        shouldReduceMotion={shouldReduceMotion}
        previewScale={1.8}
        sound={soundEnabled}
        onSoundChange={setSoundEnabled}
      />

      {embedded && (
        <Button
          type="button"
          variant="unstyled"
          onClick={() => setSoundEnabled((prev) => !prev)}
          aria-label={soundEnabled ? "Mute liquid drain sound effects" : "Unmute liquid drain sound effects"}
          className={cn(
            "absolute bottom-5 right-5 z-40 flex size-8 items-center justify-center rounded-full backdrop-blur-md cursor-pointer",
            "transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
            isDark
              ? "bg-white/12 border border-white/18 text-white hover:bg-white/20"
              : "bg-zinc-900/6 border border-zinc-900/12 text-zinc-900 hover:bg-zinc-900/10"
          )}
        >
          <span className="relative inline-grid size-3.5 place-items-center">
            <Volume2
              aria-hidden="true"
              strokeWidth={1.9}
              className={cn(
                "col-start-1 row-start-1 size-3.5 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                soundEnabled ? "opacity-100 scale-100" : "opacity-0 scale-75"
              )}
            />
            <VolumeX
              aria-hidden="true"
              strokeWidth={1.9}
              className={cn(
                "col-start-1 row-start-1 size-3.5 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                soundEnabled ? "opacity-0 scale-75" : "opacity-100 scale-100"
              )}
            />
          </span>
        </Button>
      )}
    </div>
  );
}

export default LiquidDrainButtonPreview;
