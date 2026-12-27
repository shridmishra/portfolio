"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { cn } from "@/src/lib/utils";
import { FireworkCelebrate } from "@/src/components/ui/firework-celebrate";

export interface FireworkCelebratePreviewProps {
  embedded?: boolean;
  className?: string;
}

export function FireworkCelebratePreview({
  embedded = true,
  className,
}: FireworkCelebratePreviewProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme === "dark" : false;

  return (
    <div
      className={cn(
        "relative w-full h-full flex items-end justify-center select-none overflow-hidden",
        embedded ? "bg-transparent" : "min-h-dvh bg-black",
        className
      )}
    >
      <FireworkCelebrate
        embedded={embedded}
        theme={isDark ? "dark" : "light"}
        skyMode="auto"
        className="w-full h-full"
      />
    </div>
  );
}

export default FireworkCelebratePreview;
