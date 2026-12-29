import { useLayoutEffect, useRef, useState } from 'react';
import './HyperspaceExit.css';

const DURATION = 600;

export function HyperspaceExit() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [finished, setFinished] = useState(false);

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!element || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = element.getContext('2d');
    if (!ctx) {
      setFinished(true);
      return;
    }

    const { clientWidth: width, clientHeight: height } = element;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    element.width = width * density;
    element.height = height * density;
    ctx.scale(density, density);
    ctx.translate(width / 2, height / 2);
    const radius = Math.hypot(width, height) / 2;
    const stars = Array.from({ length: 520 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const depth = .2 + Math.random() * 1.8;
      const distance = radius * Math.sqrt(Math.random()) * 1.6;
      return {
        x: Math.cos(angle) * distance * depth,
        y: Math.sin(angle) * distance * depth,
        depth,
        brightness: .25 + Math.random() * .75,
      };
    });

    // Project the same stars at two instants to simulate exposure during braking.
    const travel = (time: number) => 1.5 * Math.max(0, 1 - time / .75) ** 3;
    const start = performance.now();
    let frame: number;
    const draw = (now: number) => {
      const time = Math.max(0, (now - start) / DURATION);
      if (time >= 1) {
        setFinished(true);
        return;
      }
      const fade = Math.max(0, (time - .42) / .58);
      element.style.opacity = String(1 - fade * fade * (3 - 2 * fade));
      const remaining = travel(time);
      const previous = travel(time - .15);
      ctx.clearRect(-width / 2, -height / 2, width, height);
      ctx.lineCap = 'round';
      ctx.globalCompositeOperation = 'lighter';
      for (const star of stars) {
        const z = star.depth + remaining;
        const x = star.x / z;
        const y = star.y / z;
        const tail = z / (star.depth + previous);
        if (Math.abs(x * tail) > width / 2 || Math.abs(y * tail) > height / 2) continue;
        const size = Math.min(2.2, .4 + star.brightness / z);
        ctx.globalAlpha = star.brightness;
        if ((1 - tail) * Math.hypot(x, y) > 1) {
          const streak = ctx.createLinearGradient(x * tail, y * tail, x, y);
          streak.addColorStop(0, 'transparent');
          streak.addColorStop(.45, '#206cff80');
          streak.addColorStop(.88, '#79dfff');
          streak.addColorStop(1, '#f3ffff');
          ctx.strokeStyle = streak;
          ctx.beginPath();
          ctx.moveTo(x * tail, y * tail);
          ctx.lineTo(x, y);
          ctx.lineWidth = size * 4;
          ctx.globalAlpha *= .14;
          ctx.stroke();
          ctx.lineWidth = size;
          ctx.globalAlpha = star.brightness;
          ctx.stroke();
        }
        ctx.fillStyle = '#e6faff';
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
      ctx.globalAlpha = Math.exp(-(((time - .36) / .16) ** 2));
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * .65);
      glow.addColorStop(0, '#d7faff');
      glow.addColorStop(.08, '#55cbff');
      glow.addColorStop(.38, '#1555cd66');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(-width / 2, -height / 2, width, height);
      frame = requestAnimationFrame(draw);
    };
    draw(start);
    return () => cancelAnimationFrame(frame);
  }, []);

  if (finished) return null;
  return (
    <canvas ref={canvas} aria-hidden="true"
      className="hyperspace-exit absolute inset-0 z-30 h-full w-full pointer-events-none" />
  );
}
