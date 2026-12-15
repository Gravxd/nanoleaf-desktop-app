import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import type { CornerCalibration } from '../types/lighting';
import { getLedPerimeterCoords } from '../engine/layout';

export interface StripPreviewHandle {
  draw: (frameRgb: Uint8Array, power: boolean, brightness: number) => void;
}

interface StripPreviewProps {
  ledCount: number;
  power: boolean;
  brightness: number;
  corners: CornerCalibration;
  highlightCorner?: keyof Pick<
    CornerCalibration,
    'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'
  > | null;
}

const LOGICAL_W = 640;
const LOGICAL_H = 196;
const SCALE = 2; // 2x backing resolution for razor-sharp rendering on HiDPI screens
const PAD_X = 96;
const PAD_Y = 24;
const MON_W = 448;
const MON_H = 140;

export const StripPreview = forwardRef<StripPreviewHandle, StripPreviewProps>(
  ({ ledCount, power, brightness, corners, highlightCorner = null }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const coords = useMemo(
      () => getLedPerimeterCoords(ledCount, corners),
      [ledCount, corners]
    );

    const highlightIdx = highlightCorner ? corners[highlightCorner] : -1;

    useImperativeHandle(
      ref,
      () => ({
        draw(frameRgb: Uint8Array, isPowerOn: boolean, brightPct: number) {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          ctx.save();
          ctx.scale(SCALE, SCALE);
          ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

          // Soft ambient backlight glow
          if (isPowerOn && brightPct > 0) {
            const haloAlpha = 0.2 * (brightPct / 100);
            for (let i = 0; i < coords.length; i += 2) {
              const r = frameRgb[i * 3] ?? 0;
              const g = frameRgb[i * 3 + 1] ?? 0;
              const b = frameRgb[i * 3 + 2] ?? 0;
              if (r + g + b < 10) continue;
              const px = PAD_X + coords[i].x * MON_W;
              const py = PAD_Y + coords[i].y * MON_H;
              const grad = ctx.createRadialGradient(px, py, 2, px, py, 24);
              grad.addColorStop(0, `rgba(${r},${g},${b},${haloAlpha})`);
              grad.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.arc(px, py, 24, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Monitor stand
          ctx.fillStyle = '#181e2c';
          ctx.beginPath();
          ctx.moveTo(298, 166);
          ctx.lineTo(342, 166);
          ctx.lineTo(350, 184);
          ctx.lineTo(290, 184);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#222b3d';
          ctx.beginPath();
          ctx.roundRect(262, 183, 116, 6, 3);
          ctx.fill();

          // Monitor bezel
          ctx.fillStyle = '#0a0d14';
          ctx.strokeStyle = 'rgba(255,255,255,0.14)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(PAD_X + 7, PAD_Y + 7, MON_W - 14, MON_H - 14, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = 'rgba(255,255,255,0.18)';
          ctx.font = '900 13px "Satoshi", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('MONITOR BACKLIGHT', LOGICAL_W / 2, PAD_Y + MON_H / 2 + 5);

          // LED beads
          for (let i = 0; i < coords.length; i++) {
            const px = PAD_X + coords[i].x * MON_W;
            const py = PAD_Y + coords[i].y * MON_H;
            const isHi =
              highlightIdx >= 0 &&
              Math.min(Math.abs(i - highlightIdx), ledCount - Math.abs(i - highlightIdx)) <= 1;

            const r = isPowerOn ? frameRgb[i * 3] ?? 0 : 22;
            const g = isPowerOn ? frameRgb[i * 3 + 1] ?? 0 : 26;
            const b = isPowerOn ? frameRgb[i * 3 + 2] ?? 0 : 36;

            ctx.beginPath();
            ctx.arc(px, py, isHi ? 5.6 : 3.6, 0, Math.PI * 2);
            ctx.fillStyle = isHi ? '#22c55e' : `rgb(${r},${g},${b})`;
            ctx.fill();

            if (isHi) {
              ctx.lineWidth = 1.6;
              ctx.strokeStyle = '#ffffff';
              ctx.stroke();
            }
          }

          ctx.restore();
        },
      }),
      [coords, highlightIdx, ledCount]
    );

    return (
      <div className="relative rounded-2xl theme-card p-3.5 shadow-inner overflow-hidden">
        <div className="flex items-center justify-between mb-1 px-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            Live Strip Preview • {ledCount} LEDs
          </span>
          <span className="text-xs font-medium text-zinc-400">
            {power ? `Active • ${brightness}% Brightness` : 'Power Off'}
          </span>
        </div>

        <canvas
          ref={canvasRef}
          width={LOGICAL_W * SCALE}
          height={LOGICAL_H * SCALE}
          className="w-full h-[152px] block"
        />
      </div>
    );
  }
);
