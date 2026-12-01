import type { RoundConfig } from '../types';

/**
 * Imagem da rodada, com os efeitos de cada tipo:
 * - zoom: começa colada no ponto de foco e abre até 80% do tempo;
 * - flash: some quando `hidden` (o servidor avisa);
 * - crédito da foto no canto, quando houver.
 */
export default function RoundImage({
  round, timeRemaining, hidden = false, className = '', fit = 'cover',
}: {
  round: RoundConfig;
  timeRemaining: number;
  hidden?: boolean;
  className?: string;
  fit?: 'cover' | 'contain';
}) {
  if (hidden) {
    return (
      <div className={`w-full h-full bg-black flex items-center justify-center ${className}`}>
        <p className="text-white/30 text-2xl font-display">Imagem oculta! 🙈</p>
      </div>
    );
  }

  let style: React.CSSProperties | undefined;
  if (round.type === 'zoom' && round.zoom) {
    const progress = round.timeLimit > 0 ? 1 - Math.max(0, timeRemaining) / round.timeLimit : 1;
    const t = Math.min(1, progress / 0.8);
    const scale = round.zoom.from - (round.zoom.from - 1) * t;
    style = {
      transform: `scale(${scale})`,
      transformOrigin: `${round.zoom.x * 100}% ${round.zoom.y * 100}%`,
      transition: 'transform 1s linear',
    };
  }

  return (
    <div className={`w-full h-full relative overflow-hidden ${className}`}>
      <img src={round.image} alt="" draggable={false}
        className={`w-full h-full ${fit === 'cover' ? 'object-cover' : 'object-contain bg-black'}`} style={style} />
      {round.credit && (
        <span className="absolute left-2 bottom-2 text-[10px] md:text-xs text-white/70 bg-black/50 px-2 py-0.5 rounded">
          {round.credit}
        </span>
      )}
    </div>
  );
}
