"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
import { Button } from "@/src/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/src/components/ui/tooltip";
import { Icons } from "@/src/components/ui/icons";
import { ThemeToggle } from "@/src/components/ui/theme-toggle";
import { cn } from "@/src/lib/utils";

import { VISIBLE_COMPONENTS } from "@/src/components/ui-showcase/registry";

import { MangoCardsPreview } from "@/src/components/ui-showcase/MangoCardsPreview";
import { MediaPlayerPreview } from "@/src/components/ui-showcase/MediaPlayerPreview";
import { ColorPalettePreview } from "@/src/components/ui-showcase/ColorPalettePreview";
import { GuitarStringPreview } from "@/src/components/ui-showcase/GuitarStringPreview";
import { StampCollectionPreview } from "@/src/components/ui-showcase/StampCollectionPreview";
import { FabricButtonSwitchPreview } from "@/src/components/ui-showcase/FabricButtonSwitchPreview";
import { ItineraryCarouselPreview } from "@/src/components/ui-showcase/ItineraryCarouselPreview";
import { WoodenMatrixClockPreview } from "@/src/components/ui-showcase/WoodenMatrixClockPreview";
import { LiquidDrainButtonPreview } from "@/src/components/ui-showcase/LiquidDrainButtonPreview";
import { FireworkCelebratePreview } from "@/src/components/ui-showcase/FireworkCelebratePreview";
import { TimeInputPreview } from "@/src/components/ui-showcase/TimeInputPreview";
import { CodeDrawer } from "@/src/components/ui-showcase/CodeDrawer";

const CATEGORIES = ["CARDS", "MEDIA", "INTERACTIVE"] as const;

export const DEFAULT_COMPONENT = "stamp-collection";

interface ShowcaseClientProps {
  initialId?: string;
}

export function ShowcaseClient({ initialId = DEFAULT_COMPONENT }: ShowcaseClientProps) {
  return (
    <React.Suspense fallback={<div className="h-screen w-screen bg-stage-slab" />}>
      <ShowcaseContent initialId={initialId} />
    </React.Suspense>
  );
}

function ShowcaseContent({ initialId }: { initialId: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();

  const activeId = searchParams.get("c") ?? initialId;

  const setActiveId = React.useCallback(
    (id: string) => {
      router.replace(`/ui?c=${id}`, { scroll: false });
    },
    [router]
  );

  const [isSidebarOpen, setIsSidebarOpen] = React.useState(true);
  const [isCodeDrawerOpen, setIsCodeDrawerOpen] = React.useState(false);
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);

  const activeComponent = React.useMemo(() => {
    return (
      VISIBLE_COMPONENTS.find((c) => c.id === activeId) ??
      VISIBLE_COMPONENTS[0]
    );
  }, [activeId]);

  const renderActivePreview = () => {
    switch (activeComponent.id) {
      case "mango-cards":
        return <MangoCardsPreview />;
      case "media-player":
        return <MediaPlayerPreview />;
      case "color-palette-showcase":
        return (
          <ColorPalettePreview
            isSidebarOpen={isSidebarOpen}
            scale={activeComponent.defaultZoom ?? 1.0}
          />
        );
      case "guitar-string":
        return <GuitarStringPreview />;
      case "stamp-collection":
        return <StampCollectionPreview embedded />;
      case "fabric-button-switch":
        return <FabricButtonSwitchPreview embedded />;
      case "itinerary-carousel":
        return <ItineraryCarouselPreview embedded />;
      case "wooden-matrix-clock":
        return <WoodenMatrixClockPreview embedded />;
      case "liquid-drain-button":
        return <LiquidDrainButtonPreview embedded />;
      case "firework-celebrate":
        return <FireworkCelebratePreview embedded />;
      case "time-input":
        return <TimeInputPreview embedded />;
      default:
        return <MangoCardsPreview />;
    }
  };

  return (
    <div className="h-screen w-screen bg-stage-slab text-foreground flex overflow-hidden font-sans select-none p-3 sm:p-4 md:p-5 lg:p-6 relative">
      {/* 0. Persistent Sidebar Toggle Button - stays locked to top-left corner */}
      <div className="absolute top-0 left-0 p-3 sm:p-4 md:p-5 lg:p-6 pointer-events-none z-30">
        <div className="pt-[17px] pl-[17px]">
          <div className="pointer-events-auto">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                  className={cn(
                    "size-8 rounded-lg text-foreground p-0 transition-all duration-200 flex items-center justify-center cursor-pointer",
                    isSidebarOpen
                      ? "hover:bg-muted"
                      : "bg-stage-card/95 backdrop-blur-md border border-border/50 shadow-xs hover:bg-muted"
                  )}
                  aria-label={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                >
                  <Icons.Sidebar size={22} className="size-5.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right" className="text-xs">
                {isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>

      {/* 1. Left Sidebar Card */}
      <AnimatePresence initial={false}>
        {isSidebarOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0, marginRight: 0 }}
            animate={{ width: 236, opacity: 1, marginRight: 16 }}
            exit={{ width: 0, opacity: 0, marginRight: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="h-full flex flex-col shrink-0 select-none pt-4 pr-3 pb-4 pl-4 rounded-[28px] md:rounded-[32px] bg-stage-card border border-border/35 overflow-hidden z-20"
          >
            {/* Top Toggle Button Placeholder (preserves exact spacing for Components heading) */}
            <div className="shrink-0">
              <div className="size-8" aria-hidden="true" />
            </div>

            {/* Components Heading & Navigation - Scrollable independently */}
            <div className="mt-6 space-y-6 flex-1 relative overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden w-[204px] shrink-0">
              <span className="text-[15px] font-semibold tracking-tight text-foreground block">
                Components
              </span>

              {CATEGORIES.map((category) => {
                const items = VISIBLE_COMPONENTS.filter(
                  (c) => c.category === category
                );
                if (items.length === 0) return null;

                const activeIndex = items.findIndex((item) => item.id === activeId);
                const hoveredIndex = items.findIndex((item) => item.id === hoveredId);
                const hasActiveItem = activeIndex !== -1;
                const hasHoveredItem = hoveredIndex !== -1 && hoveredIndex !== activeIndex;

                const activeY = hasActiveItem ? activeIndex * 28 + 14 : 0;
                const hoveredY = hasHoveredItem ? hoveredIndex * 28 + 14 : 0;

                const getHoveredPath = () => {
                  if (!hasHoveredItem) return "";
                  if (hasActiveItem && hoveredIndex > activeIndex) {
                    return `M 4 ${activeY} V ${Math.max(activeY, hoveredY - 5)} Q 4 ${hoveredY} 9 ${hoveredY} H 15`;
                  }
                  return `M 4 0 V ${Math.max(0, hoveredY - 5)} Q 4 ${hoveredY} 9 ${hoveredY} H 15`;
                };

                return (
                  <div key={category} className="space-y-1.5 relative">
                    <span className="text-[12.5px] tracking-wider text-muted-foreground uppercase block font-semibold">
                      {category}
                    </span>

                    <div className="relative">
                      {/* Dotted Tree Branch Indicators (Active Orange + Hover Grey) */}
                      {(hasActiveItem || hasHoveredItem) && (
                        <svg
                          className="absolute left-0 top-0 w-6 h-full pointer-events-none z-10 overflow-visible"
                          viewBox={`0 0 24 ${items.length * 28}`}
                          fill="none"
                        >
                          {/* Grey Dotted Hover Branch Indicator */}
                          <AnimatePresence>
                            {hasHoveredItem && (
                              <motion.path
                                key="hover-path"
                                d={getHoveredPath()}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1, d: getHoveredPath() }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.15 }}
                                stroke="currentColor"
                                className="text-muted-foreground/45 dark:text-muted-foreground/55"
                                strokeWidth="1.25"
                                strokeDasharray="2 2"
                                strokeLinecap="round"
                                fill="none"
                              />
                            )}
                          </AnimatePresence>

                          {/* Dotted App UI Active Tree Branch Indicator - Fixed to App UI Accent */}
                          {hasActiveItem && (
                            <motion.path
                              d={`M 4 0 V ${Math.max(0, activeY - 5)} Q 4 ${activeY} 9 ${activeY} H 15`}
                              stroke="var(--color-app-accent)"
                              strokeWidth="1.25"
                              strokeDasharray="2 2"
                              strokeLinecap="round"
                              fill="none"
                              initial={false}
                              animate={{
                                d: `M 4 0 V ${Math.max(0, activeY - 5)} Q 4 ${activeY} 9 ${activeY} H 15`,
                              }}
                              transition={{
                                type: "spring",
                                stiffness: 420,
                                damping: 28,
                              }}
                            />
                          )}
                        </svg>
                      )}

                      <div
                        className="space-y-0"
                        onMouseLeave={() => setHoveredId(null)}
                      >
                        {items.map((item) => {
                          const isActive = item.id === activeId;
                          const isHovered = item.id === hoveredId;

                          return (
                            <div
                              key={item.id}
                              onClick={() => {
                                setActiveId(item.id);
                              }}
                              onMouseEnter={() => setHoveredId(item.id)}
                              className={cn(
                                "group relative flex items-center h-[28px] text-[13.5px] cursor-pointer transition-colors duration-150 pl-6 rounded-md",
                                isActive
                                  ? "text-foreground font-medium"
                                  : isHovered
                                  ? "text-foreground"
                                  : "text-muted-foreground hover:text-foreground"
                              )}
                            >
                              <span className="truncate">{item.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 2. Center Stage: Full Height White Rounded Card */}
      <main className="flex-1 h-full flex items-center justify-center min-w-0 relative">
        <div
          className={cn(
            "relative w-full h-full rounded-[28px] md:rounded-[32px] bg-stage-card border border-border/35 flex flex-col items-center justify-center transition-all duration-300 overflow-hidden",
            activeComponent.id === "wooden-matrix-clock" ||
              activeComponent.id === "color-palette-showcase" ||
              activeComponent.id === "itinerary-carousel" ||
              activeComponent.id === "firework-celebrate"
              ? "p-0"
              : "p-4 sm:p-6 md:p-8"
          )}
        >
          {/* Floating Action Island (Anchored inside the Center Stage) */}
          <div className="absolute top-5 right-5 z-30 select-none">
            <div className="flex items-center gap-1.5 p-1 rounded-full bg-stage-action-pill/95 backdrop-blur-md border border-border/60 shadow-xs">
              {/* Home Link */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    asChild
                    className="rounded-full text-muted-foreground hover:text-foreground hover:bg-muted size-7 p-0 cursor-pointer"
                  >
                    <Link href="/" aria-label="Home">
                      <Icons.Home className="size-3.5" />
                    </Link>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">
                  Home
                </TooltipContent>
              </Tooltip>

              {/* Code & Usage Drawer Toggle */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setIsCodeDrawerOpen(!isCodeDrawerOpen)}
                    className={cn(
                      "rounded-full size-7 p-0 cursor-pointer transition-colors",
                      isCodeDrawerOpen
                        ? "text-foreground bg-muted/80"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted"
                    )}
                    aria-label="Code and usage"
                  >
                    <Icons.Code className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">
                  Code &amp; usage
                </TooltipContent>
              </Tooltip>

              {/* Theme Toggle Button */}
              <ThemeToggle
                size="icon-xs"
                iconSize={15}
                className="rounded-full text-foreground hover:text-foreground hover:bg-muted size-7 flex items-center justify-center p-0 cursor-pointer"
              />
            </div>
          </div>

          {/* Live Component Preview Centered inside */}
          <div
            className={cn(
              "w-full h-full flex-1 flex items-center justify-center relative z-10",
              (activeComponent.id === "color-palette-showcase" ||
                activeComponent.id === "itinerary-carousel" ||
                activeComponent.id === "wooden-matrix-clock" ||
                activeComponent.id === "firework-celebrate") &&
                "absolute inset-0"
            )}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={activeComponent.id}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.2 }}
                className="w-full h-full flex items-center justify-center"
              >
                {/* Scale wrapper — uses component defaultZoom declarative prop (color-palette and itinerary-carousel manage full inset) */}
                <motion.div
                  animate={{
                    scale:
                      activeComponent.id === "color-palette-showcase" ||
                      activeComponent.id === "itinerary-carousel" ||
                      activeComponent.id === "wooden-matrix-clock" ||
                      activeComponent.id === "firework-celebrate"
                        ? 1
                        : (activeComponent.defaultZoom ?? 1),
                  }}
                  transition={{ type: "spring", stiffness: 320, damping: 28 }}
                  className="w-full h-full flex items-center justify-center"
                >
                  {renderActivePreview()}
                </motion.div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Bottom Left Author/Inspiration Pill */}
          <AnimatePresence>
            {activeComponent.credit && (
              <motion.div
                key={`credit-${activeComponent.id}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.2 }}
                className="absolute bottom-5 left-5 z-20 select-none"
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <a
                      href={activeComponent.credit.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stage-action-pill/95 hover:bg-muted/80 backdrop-blur-md border border-border/60 text-xs shadow-xs hover:border-border transition-all duration-200 group cursor-pointer"
                    >
                      <span className="text-muted-foreground font-normal text-[11.5px] leading-none">
                        Inspired by
                      </span>
                      <span className="font-medium text-foreground group-hover:text-primary transition-colors text-[11.5px] leading-none">
                        {activeComponent.credit.name}
                      </span>
                      <svg
                        className="size-3 text-muted-foreground/60 group-hover:text-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ml-0.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M7 17l10-10M7 7h10v10" />
                      </svg>
                    </a>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    View on 𝕏 {activeComponent.credit.handle ? `(${activeComponent.credit.handle})` : ""}
                  </TooltipContent>
                </Tooltip>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Right Code & Usage Drawer */}
      <CodeDrawer
        isOpen={isCodeDrawerOpen}
        onClose={() => setIsCodeDrawerOpen(false)}
        component={activeComponent}
      />
    </div>
  );
}
