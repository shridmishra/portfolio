"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { cn } from "@/src/lib/utils";
import { ToyFlipPhone } from "@/src/components/ui/toy-flip-phone";

export interface ToyFlipPhonePreviewProps {
  embedded?: boolean;
  className?: string;
}

export function ToyFlipPhonePreview({
  embedded = true,
  className,
}: ToyFlipPhonePreviewProps) {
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
      <ToyFlipPhone
        embedded={embedded}
        theme={isDark ? "dark" : "light"}
        className="w-full h-full"
      />
    </div>
  );
}

export default ToyFlipPhonePreview;
