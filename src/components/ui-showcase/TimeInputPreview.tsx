"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { cn } from "@/src/lib/utils";
import { TimeInput } from "@/src/components/ui/time-input";

export interface TimeInputPreviewProps {
  embedded?: boolean;
  className?: string;
}

export function TimeInputPreview({
  embedded = true,
  className,
}: TimeInputPreviewProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const activeTheme = mounted && resolvedTheme === "dark" ? "dark" : "light";

  return (
    <div
      className={cn(
        "relative w-full h-full flex items-center justify-center select-none",
        embedded ? "bg-transparent" : "min-h-dvh bg-white p-6",
        className
      )}
    >
      <TimeInput
        embedded={embedded}
        theme={activeTheme}
        initialValue={5}
        initialUnit="min"
        className="w-full max-w-[620px]"
      />
    </div>
  );
}

export default TimeInputPreview;
