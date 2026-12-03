import { useEffect, useRef } from 'react';
import { vibrate } from '../services/sfx';

/**
 * Raspadinha: uma camada prateada por cima da foto, que o jogador raspa com o dedo.
 * `onProgress` recebe o % raspado (0–100), medido numa grade grossa.
 */
export default function ScratchCard({ image, disabled = false, onProgress, credit }: {
  image: string;
  disabled?: boolean;
  onProgress: (pct: number) => void;
  credit?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const lastBuzz = useRef(0);

  // pinta a camada prateada
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(rect.width * dpr);
    c.height = Math.round(rect.height * dpr);
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, '#b8bcc8');
    grad.addColorStop(0.45, '#eef0f5');
    grad.addColorStop(0.55, '#c9ccd6');
    grad.addColorStop(1, '#8e93a3');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    // brilho e textura
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.25})`;
      g.fillRect(Math.random() * c.width, Math.random() * c.height, 2 * dpr, 2 * dpr);
    }
    g.fillStyle = 'rgba(40,40,70,0.55)';
    g.font = `bold ${Math.round(c.height * 0.13)}px Fredoka, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('RASPE AQUI', c.width / 2, c.height / 2 - c.height * 0.06);
    g.font = `${Math.round(c.height * 0.12)}px sans-serif`;
    g.fillText('🪙 👆 🪙', c.width / 2, c.height / 2 + c.height * 0.12);
    onProgress(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image]);

  const measure = () => {
    const c = canvas.current;
    if (!c) return;
    const g = c.getContext('2d')!;
    const { data } = g.getImageData(0, 0, c.width, c.height);
    const stepX = Math.max(1, Math.floor(c.width / 40));
    const stepY = Math.max(1, Math.floor(c.height / 24));
    let clear = 0, total = 0;
    for (let y = stepY / 2; y < c.height; y += stepY) {
      for (let x = stepX / 2; x < c.width; x += stepX) {
        total++;
        if (data[(Math.floor(y) * c.width + Math.floor(x)) * 4 + 3] < 128) clear++;
      }
    }
    onProgress(Math.round((clear / total) * 100));
  };

  const scratchAt = (clientX: number, clientY: number) => {
    const c = canvas.current;
    if (!c || disabled) return;
    const rect = c.getBoundingClientRect();
    const sx = c.width / rect.width;
    const x = (clientX - rect.left) * sx;
    const y = (clientY - rect.top) * sx;
    const g = c.getContext('2d')!;
    g.globalCompositeOperation = 'destination-out';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = c.width * 0.075;
    g.beginPath();
    const from = last.current ?? { x, y };
    g.moveTo(from.x, from.y);
    g.lineTo(x, y);
    g.stroke();
    last.current = { x, y };
    const now = performance.now();
    if (now - lastBuzz.current > 120) { lastBuzz.current = now; vibrate(4); }
  };

  return (
    <div className="relative w-full h-full overflow-hidden">
      <img src={image} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" />
      <canvas ref={canvas}
        className={`absolute inset-0 w-full h-full touch-none ${disabled ? 'opacity-0 transition-opacity duration-700' : 'cursor-crosshair'}`}
        onPointerDown={(e) => { drawing.current = true; last.current = null; (e.target as HTMLElement).setPointerCapture(e.pointerId); scratchAt(e.clientX, e.clientY); }}
        onPointerMove={(e) => { if (drawing.current) scratchAt(e.clientX, e.clientY); }}
        onPointerUp={() => { drawing.current = false; last.current = null; measure(); }}
        onPointerCancel={() => { drawing.current = false; last.current = null; measure(); }} />
      {credit && (
        <span className="absolute left-2 bottom-2 text-[10px] text-white/70 bg-black/50 px-2 py-0.5 rounded pointer-events-none">{credit}</span>
      )}
    </div>
  );
}
