"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useReducedMotion } from "motion/react";
import { cn } from "@/src/lib/utils";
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

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme === "dark" : false;

  return (
    <div
      className={cn(
        "w-full h-full flex items-center justify-center select-none overflow-visible",
        embedded ? "p-4 sm:p-6" : "min-h-dvh p-6",
        className
      )}
    >
      <LiquidDrainButton
        label="drain"
        isDark={isDark}
        shouldReduceMotion={shouldReduceMotion}
        previewScale={1.8}
      />
    </div>
  );
}

export default LiquidDrainButtonPreview;
