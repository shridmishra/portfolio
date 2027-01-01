"use client";

import * as React from "react";
import { cn } from "@/src/lib/utils";
import { SlideInto2027 } from "@/src/components/ui/slide-into-2027";

export interface SlideInto2027PreviewProps {
  embedded?: boolean;
  className?: string;
}

export function SlideInto2027Preview({
  embedded = true,
  className,
}: SlideInto2027PreviewProps) {
  return (
    <div
      className={cn(
        "relative w-full h-full flex items-center justify-center select-none overflow-hidden",
        className
      )}
    >
      <SlideInto2027
        embedded={embedded}
        hideThemeToggle={true}
        theme="light"
        className="w-full h-full min-h-0 flex-1"
      />
    </div>
  );
}

export default SlideInto2027Preview;
