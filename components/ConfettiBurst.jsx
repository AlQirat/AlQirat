"use client";

import { useEffect, useRef } from "react";

const COLORS = ["#C99A4B", "#E8BD6D", "#2F5D3A", "#8FAE7E", "#B4313F", "#F4D9A0"];
const DURATION = 2800;
const FADE = 700;
const GRAVITY = 1100;

// One-off confetti thrown up from both bottom corners. Purely decorative: it never blocks clicks and
// is skipped for visitors who ask for reduced motion. Remount (change `key`) to play it again.
export default function ConfettiBurst() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!context || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const scale = window.devicePixelRatio || 1;
    canvas.width = width * scale;
    canvas.height = height * scale;
    context.scale(scale, scale);

    const count = width < 640 ? 110 : 200;
    const pieces = Array.from({ length: count }, (_, index) => {
      const side = index % 2 === 0 ? 1 : -1; // 1: from the left corner, -1: from the right corner
      return {
        x: side === 1 ? 0 : width,
        y: height * 0.85,
        vx: side * (0.1 + Math.random() * 0.9) * width * 0.75,
        vy: -(0.45 + Math.random() * 0.55) * Math.sqrt(2 * GRAVITY * height * 0.8),
        size: 6 + Math.random() * 7,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 12,
        color: COLORS[Math.floor(index / 2) % COLORS.length], // by pair, so both sides get every colour
      };
    });

    let frame = 0;
    let start = 0;
    let previous = 0;
    const draw = (now) => {
      if (!start) start = previous = now;
      const elapsed = now - start;
      const step = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      context.clearRect(0, 0, width, height);
      if (elapsed >= DURATION) return;
      context.globalAlpha = Math.min(1, (DURATION - elapsed) / FADE);
      const drag = Math.pow(0.3, step);
      for (const piece of pieces) {
        piece.vx *= drag;
        piece.vy = piece.vy * drag + GRAVITY * step;
        piece.x += piece.vx * step;
        piece.y += piece.vy * step;
        piece.angle += piece.spin * step;
        context.save();
        context.translate(piece.x, piece.y);
        context.rotate(piece.angle);
        context.fillStyle = piece.color;
        context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, (piece.size / 2) * Math.abs(Math.cos(piece.angle * 1.7)) + 1);
        context.restore();
      }
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(frame);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] h-full w-full" />;
}
