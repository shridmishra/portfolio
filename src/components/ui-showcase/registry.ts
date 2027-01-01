import {
  mediaPlayerCode,
  colorPaletteCode,
  guitarStringCode,
  stampCollectionCode,
  itineraryCarouselCode,
  woodenMatrixClockCode,
  liquidDrainButtonCode,
  fireworkCelebrateCode,
  timeInputCode,
  thankYou1000Code,
  slideInto2027Code,
} from "./code-strings";

export interface PropDefinition {
  prop: string;
  type: string;
  description: string;
}

export interface CreditInfo {
  name: string;
  url: string;
  handle?: string;
  label?: string;
  role?: string;
}

export interface ComponentItem {
  id: string;
  name: string;
  category: "CARDS" | "MEDIA" | "INTERACTIVE";
  tag: string;
  title: string;
  description: string;
  dependencies: string[];
  interactionType: string;
  props: PropDefinition[];
  installCommand: string;
  howToUse?: string;
  sourceCode: string;
  credit?: CreditInfo;
  defaultZoom?: number;
  hidden?: boolean;
  hideCode?: boolean;
}

// Always prepend new components at the top so newest appear first and older ones stay at the bottom.
export const COMPONENTS_REGISTRY: ComponentItem[] = [
  {
    id: "slide-into-2027",
    name: "Slide into 2027",
    category: "INTERACTIVE",
    tag: "3D POP-UP BOOK",
    title: "A Three.js cloth-bound 2027 New Year pop-up book with three distinct seasonal die-cut spreads, swaying meadow grass and wildflowers, realistic once-only pyrotechnic fireworks, and a drag-only slide pill.",
    description: "A Three.js cloth-bound 2027 New Year pop-up book with three distinct seasonal die-cut spreads, swaying meadow grass and wildflowers, realistic once-only pyrotechnic fireworks, and a drag-only slide pill.",
    dependencies: ["three", "motion", "lucide-react"],
    defaultZoom: 1.0,
    interactionType: "Drag the 'Slide into 2027' pill to physically open the indigo gold-foil cover and turn through three seasonal pop-up spreads (Winter Fuji & Fire Goat, Summer Waterfall & Solar Eclipse, Sunrise Meadow & Cranes) with once-only fireworks on first open.",
    props: [
      { prop: "theme?", type: "'light' | 'dark'", description: "Controlled theme mode (showcase displays light mode)." },
      { prop: "initialTheme?", type: "'light' | 'dark'", description: "Initial uncontrolled theme mode (default: 'light')." },
      { prop: "onThemeChange?", type: "(theme: 'light' | 'dark') => void", description: "Callback fired when toggling theme." },
      { prop: "embedded?", type: "boolean", description: "Omit full-viewport height and floating theme toggle (default: false)." },
      { prop: "hideThemeToggle?", type: "boolean", description: "Hide the corner theme toggle button even when standalone (default: false)." },
      { prop: "label?", type: "string", description: "Slide pill prompt text (default: 'Slide into 2027')." },
      { prop: "year?", type: "number | string", description: "Revealed New Year numeral floating in the open sky (default: 2027)." },
      { prop: "greeting?", type: "string", description: "Subtitle beneath the revealed year." },
      { prop: "onComplete?", type: "() => void", description: "Callback fired once the book finishes opening." },
      { prop: "onReplay?", type: "() => void", description: "Callback fired when closing or resetting the book." },
      { prop: "className?", type: "string", description: "Additional classes on the root container." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/slide-into-2027.json",
    howToUse: `import { SlideInto2027 } from "@/components/ui/slide-into-2027";

export function Demo() {
  return <SlideInto2027 theme="light" hideThemeToggle />;
}`,
    sourceCode: slideInto2027Code,
  },
  {
    id: "thank-you-1000",
    name: "Thank you 1000",
    category: "INTERACTIVE",
    tag: "WEBGL MILESTONE",
    title: "A WebGL liquid water and cobalt heart-drop milestone animation where rippling ink drains from Newsreader typography to fill a monumental 1000, then retracts back upward in connected viscous tendrils.",
    description: "A WebGL liquid water and cobalt heart-drop milestone animation where rippling ink drains from Newsreader typography to fill a monumental 1000, then retracts back upward in connected viscous tendrils.",
    dependencies: ["three", "motion", "lucide-react"],
    defaultZoom: 1.0,
    interactionType: "Watch cobalt heart drops fall from 'thank you' to fill '1000' bottom-to-top with live caustics and ripples, then swim up and retract back through interconnected glossy tendrils. Click or drag across the canvas to trigger water ripples and interactive ink drops.",
    props: [
      { prop: "greeting?", type: "string", description: "Left-aligned Newsreader italic heading rendered as rippling water (default: 'thank you')." },
      { prop: "milestoneNumber?", type: "string", description: "Large Geist numeral that fills with cobalt water and hearts (default: '1000')." },
      { prop: "theme?", type: "'light' | 'dark'", description: "Controlled light or dark scene theme." },
      { prop: "initialTheme?", type: "'light' | 'dark'", description: "Initial uncontrolled theme (default: 'light')." },
      { prop: "onThemeChange?", type: "(theme: 'light' | 'dark') => void", description: "Callback fired when toggling theme." },
      { prop: "embedded?", type: "boolean", description: "Renders a static pre-filled card preview without auto-cycling (default: false)." },
      { prop: "hideThemeToggle?", type: "boolean", description: "Hides the built-in top-right theme toggle button (default: false)." },
      { prop: "pullOnly?", type: "boolean", description: "Skips heart drops and loops only the upward ink-pulling retract phase (default: false)." },
      { prop: "pullVariant?", type: "1 | 2", description: "Selects the pulling tendril visual variation (default: 1)." },
      { prop: "compact?", type: "boolean", description: "Uses a shorter fixed height for stacked previews (default: false)." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/thank-you-1000.json",
    howToUse: `import { ThankYou1000 } from "@/components/ui/thank-you-1000";

export function Demo() {
  return <ThankYou1000 greeting="thank you" milestoneNumber="1000" />;
}`,
    sourceCode: thankYou1000Code,
  },
  {
    id: "toy-flip-phone",
    name: "Toy flip phone",
    category: "INTERACTIVE",
    tag: "",
    title: "A nostalgic 2000s pink-and-white Cute Girl 3D toy flip phone with real button audio clips, a braided Verlet lanyard, a removable antenna cap revealing a 5 mm LED, and a removable battery cover with three LR44 cells.",
    description: "A nostalgic 2000s pink-and-white Cute Girl 3D toy flip phone with real button audio clips, a braided Verlet lanyard, a removable antenna cap revealing a 5 mm LED, and a removable battery cover with three LR44 cells.",
    dependencies: ["three", "framer-motion", "lucide-react"],
    defaultZoom: 1.0,
    hideCode: true,
    interactionType: "Click the lid to flip it open and press any keypad button to play real toy-phone clips while the antenna LED flashes. Drag the braided lanyard, pop off the antenna cap, rotate to the back, and open the battery door to remove or re-insert LR44 cells.",
    props: [],
    installCommand: "",
    sourceCode: "",
  },
  {
    id: "liquid-drain-button",
    name: "Liquid drain button",
    category: "INTERACTIVE",
    tag: "WEBGL BUTTON",
    title: "A skeuomorphic concave porcelain sink button filled with real-time WebGL2 water, a reactive rubber duck, and a fixed-pitch steel pull-chain.",
    description: "A skeuomorphic concave porcelain sink button filled with real-time WebGL2 water, a reactive rubber duck, and a fixed-pitch steel pull-chain.",
    dependencies: ["three"],
    defaultZoom: 1.0,
    interactionType: "Hover across the water to push ripples and steer the duck. Click the button or stretch and release the side pull-chain to drain and refill.",
    props: [
      { prop: "label?", type: "string", description: "Carved word rendered inside the basin (default: 'drain')." },
      { prop: "isDark?", type: "boolean", description: "Dark or light basin theme (default: false)." },
      { prop: "shouldReduceMotion?", type: "boolean", description: "Reduce ambient bob and wave tilt motion (default: false)." },
      { prop: "previewScale?", type: "number", description: "Native WebGL/SVG render scale factor (default: 1)." },
      { prop: "sound?", type: "boolean", description: "Controlled sound effects enabled state." },
      { prop: "initialSound?", type: "boolean", description: "Initial uncontrolled sound state (default: true)." },
      { prop: "onSoundChange?", type: "(enabled: boolean) => void", description: "Callback fired when sound state changes." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/liquid-drain-button.json",
    howToUse: `import { LiquidDrainButton } from "@/components/ui/liquid-drain-button";

export function Demo() {
  return <LiquidDrainButton label="drain" previewScale={1.8} />;
}`,
    sourceCode: liquidDrainButtonCode,
  },
  {
    id: "stamp-collection",
    name: "Stamp collection",
    category: "INTERACTIVE",
    tag: "INTERACTIVE FOLDER",
    title: "An archival green postage stamp folder with tactile 3D flap physics, hover peek elevation, and presentation modes.",
    description: "An archival green postage stamp folder with tactile 3D flap physics, hover peek elevation, and presentation modes.",
    dependencies: ["motion"],
    defaultZoom: 0.75,
    interactionType: "Hover to swing open the flaps and peek stamps out of the pocket. Click to present stamps in full view. Hover or click stamps to inspect them.",
    props: [
      { prop: "className?", type: "string", description: "Optional container class name." },
      { prop: "embedded?", type: "boolean", description: "Whether to render in embedded showcase mode." },
      { prop: "defaultScale?", type: "number", description: "Default zoom scale factor (e.g. 0.75)." },
    ],
    credit: {
      name: "Aditya Sur",
      handle: "@AdityaSur11",
      url: "https://x.com/AdityaSur11/status/2098328193660833874",
      label: "Original concept & interaction design on 𝕏",
      role: "concept",
    },
    installCommand: "npx shadcn@latest add https://shrid.site/r/stamp-collection.json",
    howToUse: `import { StampCollectionPreview as StampCollection } from "@/components/ui/stamp-collection";

export function Demo() {
  return <StampCollection />;
}`,
    sourceCode: stampCollectionCode,
  },
  {
    id: "time-input",
    name: "Sand time input",
    category: "INTERACTIVE",
    tag: "WEBGL TIMER",
    title: "A tactile WebGL desert timer input where dragging the sand floor morphs through a sundial, hourglass, armillary sphere, camel caravan, and the Great Pyramids with a full 24-hour sky cycle.",
    description: "A tactile WebGL desert timer input where dragging the sand floor morphs through a sundial, hourglass, armillary sphere, camel caravan, and the Great Pyramids with a full 24-hour sky cycle.",
    dependencies: ["motion", "lucide-react"],
    defaultZoom: 1.0,
    interactionType: "Drag the sand floor left or right from 15 seconds to 24 hours to morph each epoch out of particles, edit the readout directly, click Start to morph the action bar, and Fast-forward through the 24-hour day-to-night cycle.",
    props: [
      { prop: "theme?", type: "'light' | 'dark'", description: "Controlled light or dark card theme override." },
      { prop: "initialTheme?", type: "'light' | 'dark'", description: "Initial uncontrolled theme mode (default: 'light')." },
      { prop: "onThemeChange?", type: "(theme: 'light' | 'dark') => void", description: "Callback when standalone theme toggle changes." },
      { prop: "embedded?", type: "boolean", description: "Hide standalone floating corner theme toggle when embedded." },
      { prop: "initialValue?", type: "number", description: "Starting numeric duration value (default: 5)." },
      { prop: "initialUnit?", type: "'sec' | 'min' | 'hr'", description: "Starting time unit (default: 'min')." },
      { prop: "onStart?", type: "(totalSeconds: number) => void", description: "Callback fired when timer starts." },
      { prop: "onComplete?", type: "() => void", description: "Callback fired when countdown reaches zero." },
      { prop: "onReset?", type: "() => void", description: "Callback fired when timer resets to input mode." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/time-input.json",
    howToUse: `import { TimeInput } from "@/components/ui/time-input";

export function Demo() {
  return <TimeInput embedded initialValue={5} initialUnit="min" />;
}`,
    sourceCode: timeInputCode,
  },
  {
    id: "firework-celebrate",
    name: "Firework bomb box",
    category: "INTERACTIVE",
    tag: "WEBGL FIREWORK",
    title: "A tactile Three.js paper firecracker cake box with a draggable woven visco fuse rope, dynamic mortar holes, and a ballistic Canvas 2D firework engine.",
    description: "A tactile Three.js paper firecracker cake box with a draggable woven visco fuse rope, dynamic mortar holes, and a ballistic Canvas 2D firework engine.",
    dependencies: ["three", "motion", "lucide-react", "radix-ui"],
    defaultZoom: 1.0,
    interactionType: "Drag the hanging braided red fuse cord down to open more mortar holes (1 to 22 bursts). Click Ignite to burn the fuse, dock the box, and fire rapid aerial salvos.",
    props: [
      { prop: "theme?", type: "'light' | 'dark'", description: "Controlled paper wrapper theme (matte red dark, unbleached kraft light)." },
      { prop: "initialTheme?", type: "'light' | 'dark'", description: "Initial uncontrolled theme mode (default: 'dark')." },
      { prop: "intensity?", type: "number", description: "Controlled fuse rope length level from 1 to 16." },
      { prop: "initialIntensity?", type: "number", description: "Initial uncontrolled fuse level (default: 7)." },
      { prop: "buttonLabel?", type: "string", description: "Stamped label printed on the front face (default: 'Ignite')." },
      { prop: "skyMode?", type: "'auto' | 'dark' | 'light'", description: "Firework canvas blending mode (default: 'auto')." },
      { prop: "embedded?", type: "boolean", description: "Omit full-viewport backdrop and theme toggle when embedded." },
      { prop: "sound?", type: "boolean", description: "Controlled sound effects enabled state." },
      { prop: "initialSound?", type: "boolean", description: "Initial uncontrolled sound state (default: true)." },
      { prop: "onSoundChange?", type: "(enabled: boolean) => void", description: "Callback fired when the floating sound toggle changes." },
      { prop: "onLaunch?", type: "(intensity: number, burstCount: number) => void", description: "Callback fired when the fuse finishes burning and launches." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/firework-celebrate.json",
    howToUse: `import { FireworkCelebrate } from "@/components/ui/firework-celebrate";

export function Demo() {
  return <FireworkCelebrate embedded initialIntensity={7} />;
}`,
    sourceCode: fireworkCelebrateCode,
  },
  {
    id: "itinerary-carousel",
    name: "Itinerary carousel",
    category: "CARDS",
    tag: "TRAVEL CARDS",
    title: "A tactile analog travel itinerary carousel with clothesline rope physics, reorderable pegboard cards, 3D card flip reveals, perforated boarding pass tear, and Web Audio haptic acoustics.",
    description: "A tactile analog travel itinerary carousel with clothesline rope physics, reorderable pegboard cards, 3D card flip reveals, perforated boarding pass tear, and Web Audio haptic acoustics.",
    dependencies: ["motion", "lucide-react"],
    defaultZoom: 0.85,
    interactionType: "Swipe or tap the card stack to reveal and peg stops onto the clothesline. Drag pegs to reorder. Tap pegged cards to inspect in 3D. Tear the boarding pass to reset.",
    props: [
      { prop: "embedded?", type: "boolean", description: "Whether to render within an embedded showcase container." },
      { prop: "className?", type: "string", description: "Optional container class name." },
      { prop: "soundEnabled?", type: "boolean", description: "Default audio state (default: true)." },
      { prop: "showHeader?", type: "boolean", description: "Whether to show the section header (default: true)." },
      { prop: "stops?", type: "Stop[]", description: "Custom itinerary stops array." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/itinerary-carousel.json",
    howToUse: `import { ItineraryCarousel } from "@/components/ui/itinerary-carousel";

export function Demo() {
  return <ItineraryCarousel />;
}`,
    sourceCode: itineraryCarouselCode,
  },
  {
    id: "color-palette-showcase",
    name: "Color palette showcase",
    category: "INTERACTIVE",
    tag: "COLOR PALETTE",
    title: "A 3D card-based color palette showcase with hover animations.",
    description: "A 3D card-based color palette showcase with hover animations.",
    dependencies: ["gsap", "next-themes"],
    interactionType: "Hover any card to elevate it and its adjacent neighbors in 3D perspective space with GSAP curves. Drag or swipe horizontally to pan.",
    props: [
      { prop: "isFullscreen?", type: "boolean", description: "Whether the showcase runs in fullscreen mode." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/color-palette-showcase.json",
    howToUse: `import { ColorPalettePreview } from "@/components/ui/color-palette-showcase";

export function Demo() {
  return <ColorPalettePreview />;
}`,
    sourceCode: colorPaletteCode,
  },
  {
    id: "media-player",
    name: "Media player",
    category: "MEDIA",
    tag: "MEDIA PLAYER",
    title: "A minimal, modern media player device with a soft rounded-square shape.",
    description: "A minimal, modern media player device with a soft rounded-square shape.",
    dependencies: ["lucide-react", "react-icons/hi2"],
    interactionType: "Play/pause videos, skip tracks with hardware-style push controls, and toggle the popout playlist drawer.",
    props: [
      { prop: "className?", type: "string", description: "Optional container class name." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/media-player.json",
    howToUse: `import { MediaPlayerPreview as MediaPlayer } from "@/components/ui/media-player";

export function Demo() {
  return <MediaPlayer />;
}`,
    sourceCode: mediaPlayerCode,
  },
  {
    id: "guitar-string",
    hidden: true,
    name: "Guitar string",
    category: "INTERACTIVE",
    tag: "GUITAR STRING",
    title: "A photorealistic roasted maple guitar neck with authentic wood grain, metallic ball-end frets, iridescent abalone inlays, and Web Audio pluck harmonics.",
    description: "A photorealistic roasted maple guitar neck with authentic wood grain, metallic ball-end frets, iridescent abalone inlays, and Web Audio pluck harmonics.",
    dependencies: ["gsap"],
    interactionType: "Hover or drag across strings to deflect and pluck notes with GSAP elastic rebound. Click Strum to play an open chord.",
    props: [
      { prop: "accent?", type: "string", description: "Color theme swatch applied to abalone paua inlays and ambient string glow." },
      { prop: "className?", type: "string", description: "Optional container class name." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/guitar-string.json",
    howToUse: `import { GuitarStringPreview } from "@/components/ui/guitar-string";

export function Demo() {
  return <GuitarStringPreview accent="blue" />;
}`,
    sourceCode: guitarStringCode,
  },
  {
    id: "wooden-matrix-clock",
    hidden: true,
    name: "Wooden matrix clock",
    category: "INTERACTIVE",
    tag: "3D HARDWARE",
    title: "A photorealistic 3D wooden smart clock with a 64x32 LED dot matrix display, authentic weather forecast matching reference hardware, real-time live clock, and interactive orbit controls.",
    description: "A photorealistic 3D wooden smart clock with a 64x32 LED dot matrix display, authentic weather forecast matching reference hardware, real-time live clock, and interactive orbit controls.",
    dependencies: ["three", "motion", "lucide-react"],
    interactionType: "Drag in 3D to orbit and inspect the wooden chassis, scroll to zoom, click the machined brass knob to cycle display modes, and customize wood finish and LED colors.",
    props: [
      { prop: "mode?", type: "'weather' | 'clock' | 'matrix' | 'marquee'", description: "Display screen mode (default: 'weather')." },
      { prop: "finish?", type: "'walnut' | 'oak' | 'mahogany' | 'ash'", description: "Procedural wood chassis finish (default: 'walnut')." },
      { prop: "theme?", type: "'amber' | 'cyan' | 'green' | 'white' | 'orange'", description: "LED dot matrix color palette (default: 'amber')." },
      { prop: "brightness?", type: "number", description: "LED brightness scale (default: 1.0)." },
      { prop: "soundEnabled?", type: "boolean", description: "Synthesized tactile audio clicks (default: true)." },
      { prop: "is24Hour?", type: "boolean", description: "24-hour vs 12-hour clock format (default: false)." },
      { prop: "marqueeText?", type: "string", description: "Custom text message for marquee mode." },
      { prop: "className?", type: "string", description: "Optional container class name." },
    ],
    installCommand: "npx shadcn@latest add https://shrid.site/r/wooden-matrix-clock.json",
    howToUse: `import { WoodenMatrixClock } from "@/components/ui/wooden-matrix-clock";

export function Demo() {
  return <WoodenMatrixClock mode="weather" finish="walnut" theme="amber" />;
}`,
    sourceCode: woodenMatrixClockCode,
  },
];

export const VISIBLE_COMPONENTS = COMPONENTS_REGISTRY.filter((c) => !c.hidden);
