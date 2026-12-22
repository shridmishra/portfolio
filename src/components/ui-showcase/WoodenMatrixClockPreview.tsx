"use client";

import * as React from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Sun,
  Clock,
  Terminal,
  Type,
  Volume2,
  VolumeX,
  Power,
  RotateCcw,
  Camera,
  Sliders,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import { Button } from "@/src/components/ui/button";
import { Input } from "@/src/components/ui/input";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/src/components/ui/tooltip";
import {
  WoodenMatrixClock,
  WoodFinish,
  ClockMode,
  LedTheme,
  LED_PALETTES,
} from "@/src/components/ui/wooden-matrix-clock";

export interface WoodenMatrixClockPreviewProps {
  embedded?: boolean;
  className?: string;
}

const WOOD_FINISHES: {
  id: WoodFinish;
  label: string;
  dotClass: string;
}[] = [
  { id: "walnut", label: "American Walnut", dotClass: "bg-clock-walnut" },
  { id: "oak", label: "Golden Oak", dotClass: "bg-clock-oak" },
  { id: "mahogany", label: "Deep Mahogany", dotClass: "bg-clock-mahogany" },
  { id: "ash", label: "Smoked Ash", dotClass: "bg-clock-ash" },
];

const LED_THEMES: {
  id: LedTheme;
  label: string;
}[] = [
  { id: "amber", label: "Amber Gold" },
  { id: "cyan", label: "Cyber Cyan" },
  { id: "green", label: "Matrix Green" },
  { id: "white", label: "Polar White" },
  { id: "orange", label: "Sunset Orange" },
];

export function WoodenMatrixClockPreview({
  embedded = false,
  className,
}: WoodenMatrixClockPreviewProps) {
  // State
  const [mode, setMode] = React.useState<ClockMode>("weather");
  const [finish, setFinish] = React.useState<WoodFinish>("walnut");
  const [theme, setTheme] = React.useState<LedTheme>("amber");
  const [brightness, setBrightness] = React.useState<number>(1.0);
  const [soundEnabled, setSoundEnabled] = React.useState<boolean>(true);
  const [isPowerOn, setIsPowerOn] = React.useState<boolean>(true);
  const [is24Hour, setIs24Hour] = React.useState<boolean>(false);
  const [marqueeText, setMarqueeText] = React.useState<string>(
    "SHRID MISHRA • DOT MATRIX SMART CLOCK • 64x32 RETRO DISPLAY"
  );
  const [cameraPreset, setCameraPreset] = React.useState<
    "front" | "perspective" | "top"
  >("perspective");
  const [showSettingsDrawer, setShowSettingsDrawer] =
    React.useState<boolean>(false);

  return (
    <div
      className={cn(
        "relative w-full h-full flex flex-col items-center justify-between overflow-hidden select-none transition-colors",
        embedded
          ? "p-4 md:p-6 bg-transparent border-0 rounded-[32px] md:rounded-[36px]"
          : "min-h-[560px] p-6 md:p-10 rounded-3xl bg-card border border-border/60",
        className
      )}
    >
      {/* Top Floating Bar: Status Badge, Sound & Power */}
      <div
        className={cn(
          "w-full flex items-center justify-between gap-3 z-20",
          embedded && "pr-32 sm:pr-36"
        )}
      >
        <div className="flex items-center gap-2">
          <span className="flex size-2 rounded-full bg-clock-amber animate-pulse" />
          <span className="text-xs font-mono font-medium tracking-wide uppercase text-foreground/80">
            Tidbyt-Style 64x32 Hardware LED
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 md:gap-2">
          {/* Sound Toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={soundEnabled ? "secondary" : "outline"}
                size="icon-sm"
                onClick={() => setSoundEnabled((prev) => !prev)}
                className="rounded-full shadow-sm"
              >
                {soundEnabled ? (
                  <Volume2 className="size-4" />
                ) : (
                  <VolumeX className="size-4 text-muted-foreground" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {soundEnabled ? "Mute Tactile Audio" : "Enable Tactile Audio"}
            </TooltipContent>
          </Tooltip>

          {/* Camera Perspective Reset */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => {
                  setCameraPreset("perspective");
                }}
                className="rounded-full shadow-sm"
              >
                <Camera className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Reset 3D Perspective</TooltipContent>
          </Tooltip>

          {/* Settings Drawer Toggle */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={showSettingsDrawer ? "default" : "outline"}
                size="icon-sm"
                onClick={() => setShowSettingsDrawer((prev) => !prev)}
                className="rounded-full shadow-sm"
              >
                <Sliders className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Display & Finish Settings</TooltipContent>
          </Tooltip>

          {/* Power Switch */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={isPowerOn ? "default" : "secondary"}
                size="icon-sm"
                onClick={() => setIsPowerOn((prev) => !prev)}
                className="rounded-full shadow-sm"
              >
                <Power
                  className={cn(
                    "size-4 transition-colors",
                    isPowerOn ? "text-clock-amber" : "text-muted-foreground"
                  )}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {isPowerOn ? "Turn Display Off" : "Turn Display On"}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Center 3D Three.js Clock Viewport */}
      <div className="relative w-full flex-1 flex items-center justify-center my-auto min-h-[360px] md:min-h-[460px]">
        <WoodenMatrixClock
          mode={mode}
          finish={finish}
          theme={theme}
          brightness={brightness}
          soundEnabled={soundEnabled}
          isPowerOn={isPowerOn}
          marqueeText={marqueeText}
          is24Hour={is24Hour}
          cameraPreset={cameraPreset}
          onModeChange={setMode}
          onFinishChange={setFinish}
          onThemeChange={setTheme}
        />
      </div>

      {/* Bottom Floating Control Dock */}
      <div className="w-full max-w-2xl flex flex-col items-center gap-3 z-20">
        {/* Mode Selector Pill Group */}
        <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-secondary/80 backdrop-blur-md border border-border/80 shadow-md">
          {/* Weather Mode (Photo Match) */}
          <Button
            variant={mode === "weather" ? "default" : "ghost"}
            size="sm"
            onClick={() => setMode("weather")}
            className="rounded-full text-xs font-medium gap-1.5"
          >
            <Sun className="size-3.5" />
            <span>Weather (Photo)</span>
          </Button>

          {/* Live Clock Mode */}
          <Button
            variant={mode === "clock" ? "default" : "ghost"}
            size="sm"
            onClick={() => setMode("clock")}
            className="rounded-full text-xs font-medium gap-1.5"
          >
            <Clock className="size-3.5" />
            <span>Live Clock</span>
          </Button>

          {/* Matrix Rain Mode */}
          <Button
            variant={mode === "matrix" ? "default" : "ghost"}
            size="sm"
            onClick={() => setMode("matrix")}
            className="rounded-full text-xs font-medium gap-1.5"
          >
            <Terminal className="size-3.5" />
            <span>Matrix & EQ</span>
          </Button>

          {/* Custom Marquee Mode */}
          <Button
            variant={mode === "marquee" ? "default" : "ghost"}
            size="sm"
            onClick={() => setMode("marquee")}
            className="rounded-full text-xs font-medium gap-1.5"
          >
            <Type className="size-3.5" />
            <span>Marquee</span>
          </Button>
        </div>

        {/* Marquee input field if active */}
        {mode === "marquee" && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-md flex items-center gap-2"
          >
            <Input
              value={marqueeText}
              onChange={(e) => setMarqueeText(e.target.value)}
              placeholder="Enter marquee message..."
              className="rounded-full h-9 text-xs"
            />
          </motion.div>
        )}
      </div>

      {/* Expandable Settings & Customization Panel */}
      <AnimatePresence>
        {showSettingsDrawer && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -10 }}
            transition={{ duration: 0.2 }}
            className="absolute top-16 right-4 md:right-8 z-30 w-80 rounded-2xl bg-card/95 backdrop-blur-xl border border-border p-4 shadow-xl flex flex-col gap-4 font-sans text-xs"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border/50 pb-2">
              <span className="font-semibold text-foreground tracking-tight">
                Clock Customization
              </span>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setShowSettingsDrawer(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                Close
              </Button>
            </div>

            {/* Wood Finish Selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-muted-foreground font-medium text-[11px] uppercase tracking-wider">
                Chassis Wood Finish
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {WOOD_FINISHES.map((w) => (
                  <Button
                    key={w.id}
                    variant={finish === w.id ? "default" : "outline"}
                    size="xs"
                    onClick={() => setFinish(w.id)}
                    className="justify-start gap-2 h-8 rounded-lg"
                  >
                    <span
                      className={cn(
                        "size-3 rounded-full border border-border/60 shrink-0",
                        w.dotClass
                      )}
                    />
                    <span className="truncate">{w.label}</span>
                  </Button>
                ))}
              </div>
            </div>

            {/* LED Palette Selector */}
            <div className="flex flex-col gap-1.5">
              <span className="text-muted-foreground font-medium text-[11px] uppercase tracking-wider">
                LED Phosphor Color
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {LED_THEMES.map((t) => (
                  <Button
                    key={t.id}
                    variant={theme === t.id ? "default" : "outline"}
                    size="xs"
                    onClick={() => setTheme(t.id)}
                    className="h-8 rounded-lg text-[11px]"
                  >
                    {t.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Camera View Angle Presets */}
            <div className="flex flex-col gap-1.5">
              <span className="text-muted-foreground font-medium text-[11px] uppercase tracking-wider">
                Camera Angle Presets
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <Button
                  variant={cameraPreset === "front" ? "default" : "outline"}
                  size="xs"
                  onClick={() => setCameraPreset("front")}
                  className="h-8 rounded-lg text-[11px]"
                >
                  Front
                </Button>
                <Button
                  variant={
                    cameraPreset === "perspective" ? "default" : "outline"
                  }
                  size="xs"
                  onClick={() => setCameraPreset("perspective")}
                  className="h-8 rounded-lg text-[11px]"
                >
                  3/4 Angle
                </Button>
                <Button
                  variant={cameraPreset === "top" ? "default" : "outline"}
                  size="xs"
                  onClick={() => setCameraPreset("top")}
                  className="h-8 rounded-lg text-[11px]"
                >
                  Overhead
                </Button>
              </div>
            </div>

            {/* Brightness & Time Options */}
            <div className="flex items-center justify-between pt-1 border-t border-border/40">
              <span className="text-muted-foreground text-[11px]">
                24-Hour Format
              </span>
              <Button
                variant={is24Hour ? "default" : "outline"}
                size="xs"
                onClick={() => setIs24Hour((prev) => !prev)}
                className="h-6 px-2 rounded-md"
              >
                {is24Hour ? "24H" : "12H"}
              </Button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-muted-foreground text-[11px]">
                LED Intensity
              </span>
              <div className="flex items-center gap-1">
                {[0.6, 1.0, 1.3].map((val) => (
                  <Button
                    key={val}
                    variant={brightness === val ? "default" : "outline"}
                    size="xs"
                    onClick={() => setBrightness(val)}
                    className="h-6 px-2 rounded-md text-[10px]"
                  >
                    {val === 0.6 ? "Dim" : val === 1.0 ? "Norm" : "High"}
                  </Button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
