import { useEffect, useRef, useState } from 'react';
import type { RoundConfig } from '../types';
import { useRoundProgress } from './useRoundClock';

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/**
 * Imagem da rodada, com os efeitos de cada tipo, animados a cada quadro:
 * - zoom: começa colada no ponto de foco e abre até 85% do tempo;
 * - blur: começa embaçada e entra em foco até 85% do tempo;
 * - flash: some quando `hidden` (o servidor avisa);
 * - crédito da foto no canto, quando houver.
 *
 * Usada na TV, no painel do host e no celular, então todos veem o mesmo efeito.
 */
export default function RoundImage({
  round, hidden = false, className = '', fit = 'cover', playing = true,
}: {
  round: RoundConfig;
  hidden?: boolean;
  className?: string;
  fit?: 'cover' | 'contain';
  /** false = mostra a foto inteira e nítida (ex.: depois da revelação) */
  playing?: boolean;
}) {
  const animated = playing && (round.type === 'zoom' || round.type === 'blur');
  const { progress } = useRoundProgress(animated);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { setLoaded(false); }, [round.image]);

  if (hidden) {
    return (
      <div className={`w-full h-full bg-black flex flex-col items-center justify-center gap-2 ${className}`}>
        <span className="text-5xl">🙈</span>
        <p className="text-white/40 text-xl font-display">A imagem sumiu!</p>
      </div>
    );
  }

  const e = easeInOut(Math.min(1, progress / 0.85));
  let style: React.CSSProperties = {};
  if (animated && round.type === 'zoom' && round.zoom) {
    // escala exponencial: a abertura parece ter velocidade constante
    const scale = Math.pow(round.zoom.from, 1 - e);
    style = { transform: `scale(${scale})`, transformOrigin: `${round.zoom.x * 100}% ${round.zoom.y * 100}%` };
  } else if (animated && round.type === 'blur') {
    const px = Math.pow(1 - e, 1.4) * Math.max(12, width * 0.035);
    // scale esconde a borda clara que o blur cria
    style = { filter: `blur(${px.toFixed(1)}px) saturate(${1 + (1 - e) * 0.4})`, transform: `scale(${1 + (1 - e) * 0.08})` };
  }

  return (
    <div ref={box} className={`w-full h-full relative overflow-hidden bg-black/40 ${className}`}>
      <img src={round.image} alt="" draggable={false} onLoad={() => setLoaded(true)}
        className={`w-full h-full will-change-transform transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'} ${fit === 'cover' ? 'object-cover' : 'object-contain bg-black'}`}
        style={style} />
      {!loaded && <div className="absolute inset-0 shimmer" />}
      {round.credit && (
        <span className="absolute left-2 bottom-2 text-[10px] md:text-xs text-white/70 bg-black/50 px-2 py-0.5 rounded">
          {round.credit}
        </span>
      )}
    </div>
  );
}
