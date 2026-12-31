"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { cn } from "@/src/lib/utils";
import { ThankYou1000 } from "@/src/components/ui/thank-you-1000";

export interface ThankYou1000PreviewProps {
  embedded?: boolean;
  className?: string;
}

export function ThankYou1000Preview({
  embedded = true,
  className,
}: ThankYou1000PreviewProps) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? resolvedTheme === "dark" : false;

  return (
    <div
      className={cn(
        "relative w-full h-full flex items-center justify-center select-none overflow-hidden",
        className
      )}
    >
      <ThankYou1000
        embedded={false}
        hideThemeToggle={embedded}
        theme={isDark ? "dark" : "light"}
        className={cn(
          "w-full h-full min-h-0 flex-1",
          embedded && "[&_div.fixed]:hidden"
        )}
      />
    </div>
  );
}

export default ThankYou1000Preview;
