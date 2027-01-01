"use client";

import * as React from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Button } from "@/src/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/src/components/ui/tooltip";
import { ThemeToggle } from "@/src/components/ui/theme-toggle";
import {
  BookOpenIcon,
  CodeWindowIcon,
  ContrastCircleIcon,
  FirecrackerBoxIcon,
  FlipPhoneIcon,
  HourglassIcon,
  HouseIcon,
  MediaDeviceIcon,
  PaletteIcon,
  SidebarLeftIcon,
  StampFolderIcon,
  TicketIcon,
  WaterDropIcon,
  type DuotoneIconProps,
} from "@/src/components/icons";
import { cn } from "@/src/lib/utils";

import {
  COMPONENTS_REGISTRY,
  VISIBLE_COMPONENTS,
} from "@/src/components/ui-showcase/registry";

import { MediaPlayerPreview } from "@/src/components/ui-showcase/MediaPlayerPreview";
import { ColorPalettePreview } from "@/src/components/ui-showcase/ColorPalettePreview";
import { GuitarStringPreview } from "@/src/components/ui-showcase/GuitarStringPreview";
import { StampCollectionPreview } from "@/src/components/ui-showcase/StampCollectionPreview";
import { ItineraryCarouselPreview } from "@/src/components/ui-showcase/ItineraryCarouselPreview";
import { WoodenMatrixClockPreview } from "@/src/components/ui-showcase/WoodenMatrixClockPreview";
import { LiquidDrainButtonPreview } from "@/src/components/ui-showcase/LiquidDrainButtonPreview";
import { FireworkCelebratePreview } from "@/src/components/ui-showcase/FireworkCelebratePreview";
import { TimeInputPreview } from "@/src/components/ui-showcase/TimeInputPreview";
import { ToyFlipPhonePreview } from "@/src/components/ui-showcase/ToyFlipPhonePreview";
import { ThankYou1000Preview } from "@/src/components/ui-showcase/ThankYou1000Preview";
import { SlideInto2027Preview } from "@/src/components/ui-showcase/SlideInto2027Preview";
import { CodeDrawer } from "@/src/components/ui-showcase/CodeDrawer";

export const DEFAULT_COMPONENT = "toy-flip-phone";

const COMPONENT_ICON_MAP: Record<
  string,
  React.ForwardRefExoticComponent<DuotoneIconProps & React.RefAttributes<SVGSVGElement>>
> = {
  "slide-into-2027": BookOpenIcon,
  "thank-you-1000": WaterDropIcon,
  "toy-flip-phone": FlipPhoneIcon,
  "media-player": MediaDeviceIcon,
  "color-palette-showcase": PaletteIcon,
  "stamp-collection": StampFolderIcon,
  "itinerary-carousel": TicketIcon,
  "liquid-drain-button": WaterDropIcon,
  "firework-celebrate": FirecrackerBoxIcon,
  "time-input": HourglassIcon,
  "wooden-matrix-clock": HourglassIcon,
  "guitar-string": MediaDeviceIcon,
};

interface ShowcaseClientProps {
  initialId?: string;
}

export function ShowcaseClient({ initialId = DEFAULT_COMPONENT }: ShowcaseClientProps) {
  const [activeId, setActiveIdState] = React.useState(initialId);

  // Support legacy /ui?c=<id> links client-side without sacrificing static rendering on /ui
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const legacyId = new URLSearchParams(window.location.search).get("c");
    if (!legacyId) return;
    const match = COMPONENTS_REGISTRY.find((c) => c.id === legacyId);
    if (!match) return;
    setActiveIdState(match.id);
    window.history.replaceState(null, "", `/ui/${match.id}`);
    document.title = `${match.name} · Shrid UI`;
  }, []);

  const setActiveId = React.useCallback((id: string) => {
    const match = COMPONENTS_REGISTRY.find((c) => c.id === id);
    if (!match) return;
    setActiveIdState(id);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `/ui/${id}`);
      document.title = `${match.name} · Shrid UI`;
    }
  }, []);

  const [isSidebarOpen, setIsSidebarOpen] = React.useState(true);
  const [isCodeDrawerOpen, setIsCodeDrawerOpen] = React.useState(false);

  const activeComponent = React.useMemo(() => {
    return (
      COMPONENTS_REGISTRY.find((c) => c.id === activeId) ??
      VISIBLE_COMPONENTS[0]
    );
  }, [activeId]);

  React.useEffect(() => {
    if (activeComponent.hideCode && isCodeDrawerOpen) {
      setIsCodeDrawerOpen(false);
    }
  }, [activeComponent.hideCode, isCodeDrawerOpen]);

  const renderActivePreview = () => {
    switch (activeComponent.id) {
      case "slide-into-2027":
        return <SlideInto2027Preview embedded />;
      case "thank-you-1000":
        return <ThankYou1000Preview embedded />;
      case "toy-flip-phone":
        return <ToyFlipPhonePreview embedded />;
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
        return <LiquidDrainButtonPreview embedded />;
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
                  <SidebarLeftIcon size={20} className="size-5" aria-hidden="true" />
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
            animate={{ width: 244, opacity: 1, marginRight: 16 }}
            exit={{ width: 0, opacity: 0, marginRight: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="h-full flex flex-col shrink-0 select-none pt-4 pr-3 pb-4 pl-3 rounded-[28px] md:rounded-[32px] bg-stage-card border border-border/35 overflow-hidden z-20"
          >
            {/* Top Toggle Button Placeholder (preserves exact spacing for Components heading) */}
            <div className="shrink-0 pl-1">
              <div className="size-8" aria-hidden="true" />
            </div>

            {/* Components Heading & Flat Navigation */}
            <div className="mt-6 flex-1 relative overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden w-[220px] shrink-0">
              <span className="text-[15px] font-semibold tracking-tight text-foreground block px-2.5 mb-3">
                Components
              </span>

              <nav aria-label="Components" className="flex flex-col gap-0.5">
                {VISIBLE_COMPONENTS.map((item) => {
                  const isActive = item.id === activeId;
                  const Icon = COMPONENT_ICON_MAP[item.id] ?? MediaDeviceIcon;

                  return (
                    <Button
                      key={item.id}
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setActiveId(item.id)}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "group relative w-full h-9 justify-start gap-2.5 px-2.5 rounded-xl text-[13.5px] font-normal cursor-pointer transition-colors duration-150 shadow-none",
                        isActive
                          ? "text-foreground font-medium hover:bg-transparent"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/45"
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active-item"
                          className="absolute inset-0 rounded-xl bg-muted/80"
                          transition={{
                            type: "spring",
                            stiffness: 420,
                            damping: 32,
                          }}
                          aria-hidden="true"
                        />
                      )}
                      <Icon
                        size={16}
                        aria-hidden="true"
                        className={cn(
                          "relative z-10 size-4 shrink-0 transition-colors duration-150",
                          isActive
                            ? "text-app-accent"
                            : "text-muted-foreground group-hover:text-foreground"
                        )}
                      />
                      <span className="relative z-10 truncate">{item.name}</span>
                    </Button>
                  );
                })}
              </nav>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 2. Center Stage: Full Height White Rounded Card */}
      <main className="flex-1 h-full flex items-center justify-center min-w-0 relative">
        <div
          className={cn(
            "relative w-full h-full rounded-[28px] md:rounded-[32px] bg-stage-card border border-border/35 flex flex-col items-center justify-center transition-all duration-300 overflow-hidden",
            activeComponent.id === "slide-into-2027" ||
              activeComponent.id === "thank-you-1000" ||
              activeComponent.id === "toy-flip-phone" ||
              activeComponent.id === "wooden-matrix-clock" ||
              activeComponent.id === "color-palette-showcase" ||
              activeComponent.id === "itinerary-carousel" ||
              activeComponent.id === "firework-celebrate" ||
              activeComponent.id === "liquid-drain-button"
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
                      <HouseIcon size={16} className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs">
                  Home
                </TooltipContent>
              </Tooltip>

              {/* Code & Usage Drawer Toggle */}
              {!activeComponent.hideCode && (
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
                      <CodeWindowIcon size={16} className="size-4" aria-hidden="true" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="text-xs">
                    Code &amp; usage
                  </TooltipContent>
                </Tooltip>
              )}

              {/* Theme Toggle Button */}
              <ThemeToggle
                size="icon-xs"
                iconSize={16}
                icon={
                  <ContrastCircleIcon
                    size={16}
                    className="size-4 text-foreground shrink-0 transition-transform duration-300 active:scale-90"
                    aria-hidden="true"
                  />
                }
                className="rounded-full text-foreground hover:text-foreground hover:bg-muted size-7 flex items-center justify-center p-0 cursor-pointer"
              />
            </div>
          </div>

          {/* Live Component Preview Centered inside */}
          <div
            className={cn(
              "w-full h-full flex-1 flex items-center justify-center relative z-10",
              (activeComponent.id === "slide-into-2027" ||
                activeComponent.id === "thank-you-1000" ||
                activeComponent.id === "toy-flip-phone" ||
                activeComponent.id === "color-palette-showcase" ||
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
                      activeComponent.id === "slide-into-2027" ||
                      activeComponent.id === "thank-you-1000" ||
                      activeComponent.id === "toy-flip-phone" ||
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
      {!activeComponent.hideCode && (
        <CodeDrawer
          isOpen={isCodeDrawerOpen}
          onClose={() => setIsCodeDrawerOpen(false)}
          component={activeComponent}
        />
      )}
    </div>
  );
}
