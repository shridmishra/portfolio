'use client'

import { useEffect, useRef, useState } from 'react';

interface Heart {
  id: number;
  x: number;
  y: number;
  size: 'small' | 'large';
}

const SPRITE_SETS: Record<string, [number, number][]> = {
  idle: [[-3, -3]],
  alert: [[-7, -3]],
  scratchSelf: [[-5, 0], [-6, 0], [-7, 0]],
  scratchWallN: [[0, 0], [0, -1]],
  scratchWallS: [[-7, -1], [-6, -2]],
  scratchWallE: [[-2, -2], [-2, -3]],
  scratchWallW: [[-4, 0], [-4, -1]],
  tired: [[-3, -2]],
  sleeping: [[-2, 0], [-2, -1]],
  eating: [[-3, -2], [-3, -3], [-3, -2], [-2, 0]],
  N: [[-1, -2], [-1, -3]],
  NE: [[0, -2], [0, -3]],
  E: [[-3, 0], [-3, -1]],
  SE: [[-5, -1], [-5, -2]],
  S: [[-6, -3], [-7, -2]],
  SW: [[-5, -3], [-6, -1]],
  W: [[-4, -2], [-4, -3]],
  NW: [[-1, 0], [-1, -1]],
};

const NEKO_SPEED = 10;
const HEART_MASK =
  'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'black\'%3E%3Cpath d=\'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z\'/%3E%3C/svg%3E")';

export default function OnekoCat() {
  const nekoRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nekoPosRef = useRef({ x: 32, y: 32 });
  const mousePosRef = useRef({ x: 0, y: 0 });
  const foodPosRef = useRef({ x: 100, y: 100 });
  const isEatingTargetRef = useRef(false);
  const frameCountRef = useRef(0);
  const idleTimeRef = useRef(0);
  const idleAnimationRef = useRef<string | null>(null);
  const idleAnimationFrameRef = useRef(0);
  const lastFrameTimestamp = useRef<number | null>(null);
  const animationFrameId = useRef<number | null>(null);

  const [isEatingTarget, setIsEatingTarget] = useState(false);
  const [hearts, setHearts] = useState<Heart[]>([]);

  const setSprite = (name: string, frame: number) => {
    const el = nekoRef.current;
    if (!el || !SPRITE_SETS[name]) return;
    const sprite = SPRITE_SETS[name][frame % SPRITE_SETS[name].length];
    el.style.backgroundPosition = `${sprite[0] * 32}px ${sprite[1] * 32}px`;
  };

  const applyPosition = () => {
    const el = nekoRef.current;
    if (!el) return;
    const { x, y } = nekoPosRef.current;
    el.style.transform = `translate3d(${x - 16}px, ${y - 16}px, 0)`;
  };

  const playMeow = () => {
    if (!audioRef.current) {
      const audio = new Audio('/meow.wav');
      audio.volume = 0.5;
      audioRef.current = audio;
    }
    audioRef.current.currentTime = 0;
    audioRef.current.play().catch(() => {});
  };

  const handleNekoClick = () => {
    const timestamp = Date.now();
    const { x, y } = nekoPosRef.current;
    const newHearts: Heart[] = [
      { id: timestamp, x: x - 10, y: y - 30, size: 'large' },
      { id: timestamp + 1, x: x + 15, y: y - 45, size: 'small' },
    ];
    setHearts((prev) => [...prev, ...newHearts]);
    playMeow();
    window.setTimeout(() => {
      setHearts((prev) => prev.filter((h) => h.id !== timestamp && h.id !== timestamp + 1));
    }, 1000);
  };

  const toggleEatingTarget = () => {
    const next = !isEatingTargetRef.current;
    isEatingTargetRef.current = next;
    setIsEatingTarget(next);
    setSprite('alert', 0);
    idleTimeRef.current = 5;
    playMeow();
  };

  useEffect(() => {
    const updateFoodPos = () => {
      foodPosRef.current = {
        x: window.innerWidth - 65,
        y: window.innerHeight - 45,
      };
    };
    updateFoodPos();
    applyPosition();

    const isReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReducedMotion) {
      window.addEventListener('resize', updateFoodPos, { passive: true });
      return () => window.removeEventListener('resize', updateFoodPos);
    }

    const resetIdleAnimation = () => {
      idleAnimationRef.current = null;
      idleAnimationFrameRef.current = 0;
    };

    const handleIdle = () => {
      idleTimeRef.current += 1;
      const idleTime = idleTimeRef.current;
      const pos = nekoPosRef.current;

      if (idleTime > 10 && Math.floor(Math.random() * 200) === 0 && !idleAnimationRef.current) {
        const choices = ['sleeping', 'scratchSelf'];
        if (pos.x < 32) choices.push('scratchWallW');
        if (pos.y < 32) choices.push('scratchWallN');
        if (pos.x > window.innerWidth - 32) choices.push('scratchWallE');
        if (pos.y > window.innerHeight - 32) choices.push('scratchWallS');
        idleAnimationRef.current = choices[Math.floor(Math.random() * choices.length)];
      }

      const anim = idleAnimationRef.current;
      const animFrame = idleAnimationFrameRef.current;

      switch (anim) {
        case 'sleeping':
          if (animFrame < 8) {
            setSprite('tired', 0);
            break;
          }
          setSprite('sleeping', Math.floor(animFrame / 4));
          if (animFrame > 192) resetIdleAnimation();
          break;
        case 'scratchWallN':
        case 'scratchWallS':
        case 'scratchWallE':
        case 'scratchWallW':
        case 'scratchSelf':
          setSprite(anim, animFrame);
          if (animFrame > 9) resetIdleAnimation();
          break;
        default:
          setSprite('idle', 0);
          return;
      }
      idleAnimationFrameRef.current += 1;
    };

    const handleFrame = () => {
      if (!nekoRef.current) return;
      frameCountRef.current += 1;
      const frame = frameCountRef.current;
      const eating = isEatingTargetRef.current;
      const target = eating ? foodPosRef.current : mousePosRef.current;
      const pos = nekoPosRef.current;

      const diffX = pos.x - target.x;
      const diffY = pos.y - target.y;
      const distance = Math.sqrt(diffX ** 2 + diffY ** 2);
      const speed = eating ? 25 : NEKO_SPEED;

      if (distance < speed || distance < 40) {
        if (eating) {
          setSprite('eating', Math.floor(frame / 3));
          return;
        }
        handleIdle();
        return;
      }

      idleAnimationRef.current = null;
      idleAnimationFrameRef.current = 0;

      if (idleTimeRef.current > 1) {
        setSprite('alert', 0);
        idleTimeRef.current = Math.max(idleTimeRef.current - 1, 0);
        return;
      }

      let direction = '';
      direction += diffY / distance > 0.5 ? 'N' : '';
      direction += diffY / distance < -0.5 ? 'S' : '';
      direction += diffX / distance > 0.5 ? 'W' : '';
      direction += diffX / distance < -0.5 ? 'E' : '';
      setSprite(direction, frame);

      nekoPosRef.current = {
        x: Math.min(Math.max(16, pos.x - (diffX / distance) * speed), window.innerWidth - 16),
        y: Math.min(Math.max(16, pos.y - (diffY / distance) * speed), window.innerHeight - 16),
      };
      applyPosition();
    };

    const handleMouseMove = (event: MouseEvent) => {
      mousePosRef.current = { x: event.clientX, y: event.clientY };
    };

    const animate = (timestamp: number) => {
      if (!lastFrameTimestamp.current) {
        lastFrameTimestamp.current = timestamp;
      }
      if (timestamp - lastFrameTimestamp.current > 100) {
        lastFrameTimestamp.current = timestamp;
        handleFrame();
      }
      animationFrameId.current = requestAnimationFrame(animate);
    };

    window.addEventListener('resize', updateFoodPos, { passive: true });
    document.addEventListener('mousemove', handleMouseMove, { passive: true });
    animationFrameId.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('resize', updateFoodPos);
      document.removeEventListener('mousemove', handleMouseMove);
      if (animationFrameId.current !== null) {
        cancelAnimationFrame(animationFrameId.current);
      }
    };
  }, []);

  return (
    <>
      {hearts.map((heart) => (
        <div
          key={heart.id}
          className="heart-animation"
          style={{
            position: 'fixed',
            left: `${heart.x}px`,
            top: `${heart.y}px`,
            pointerEvents: 'none',
            zIndex: 2147483646,
            transform: 'translate(-50%, -50%)',
            width: heart.size === 'large' ? '24px' : '12px',
            height: heart.size === 'large' ? '24px' : '12px',
          }}
        >
          <div
            className="w-full h-full bg-pink-200/80 backdrop-blur-md shadow-lg"
            style={{
              maskImage: HEART_MASK,
              maskSize: 'contain',
              maskRepeat: 'no-repeat',
              maskPosition: 'center',
              WebkitMaskImage: HEART_MASK,
              WebkitMaskSize: 'contain',
              WebkitMaskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
            }}
          />
        </div>
      ))}

      <div className="fixed bottom-5 right-5 z-[2147483646] group">
        <div className="absolute bottom-full right-0 mb-2.5 opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none translate-y-1 group-hover:translate-y-0 px-3 py-1.5 rounded-xl bg-background/95 border border-border/80 shadow-lg backdrop-blur-md text-[11px] font-medium text-foreground/90 whitespace-nowrap">
          <span>{isEatingTarget ? 'Cat is eating! Click to wake up' : 'Feed food to stop cat chase!'}</span>
          <div className="absolute top-full right-5 -mt-[5px] w-2.5 h-2.5 bg-background/95 border-r border-b border-border/80 rotate-45" />
        </div>

        <button
          onClick={toggleEatingTarget}
          aria-label={isEatingTarget ? 'Click to make cat follow again' : 'Click to feed the cat'}
          className="cursor-pointer bg-transparent border-0 p-1.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center outline-none transition-transform duration-200 hover:scale-110 active:scale-95 flex-shrink-0"
        >
          <img
            src="/food.png"
            alt="Cat Food Plate"
            className={`w-12 h-12 sm:w-14 sm:h-14 object-contain transition-transform duration-300 ${isEatingTarget ? 'scale-110' : 'group-hover:rotate-12'}`}
            style={{ imageRendering: 'pixelated' }}
          />
        </button>
      </div>

      <div
        ref={nekoRef}
        onClick={handleNekoClick}
        aria-hidden="true"
        style={{
          width: '32px',
          height: '32px',
          position: 'fixed',
          left: 0,
          top: 0,
          transform: 'translate3d(16px, 16px, 0)',
          willChange: 'transform',
          pointerEvents: 'auto',
          imageRendering: 'pixelated',
          zIndex: 2147483647,
          backgroundImage: 'url(/oneko.gif)',
          cursor: 'pointer',
          filter: 'contrast(0.7) brightness(1) sepia(1) hue-rotate(290deg) saturate(3)',
        }}
      />
    </>
  );
}
