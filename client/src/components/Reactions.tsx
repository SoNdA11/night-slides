import { motion, AnimatePresence } from 'framer-motion';
import { REACTIONS, type Reaction } from '../types';
import { Emoji } from './Fx';

/** Camada da TV: as reações sobem pela tela. */
export function ReactionLayer({ reactions }: { reactions: Reaction[] }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      <AnimatePresence>
        {reactions.map(r => (
          <motion.div key={r.key} className="absolute bottom-0 flex flex-col items-center"
            style={{ left: `${r.x}%` }}
            initial={{ y: 40, opacity: 0, scale: 0.6 }}
            animate={{ y: -520, opacity: [0, 1, 1, 0], scale: 1.1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 3, ease: 'easeOut' }}>
            <Emoji e={r.emoji} size={84} className="drop-shadow-xl" />
            <span className="text-sm text-white/70 font-display bg-black/40 rounded-full px-2">{r.avatar} {r.name}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Barra do celular: manda uma reação para a TV. */
export function ReactionBar({ onReact }: { onReact: (emoji: string) => void }) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-30 px-3 pb-3 pt-2 bg-gradient-to-t from-black/70 to-transparent">
      <div className="flex justify-between gap-1 max-w-md mx-auto">
        {REACTIONS.map(e => (
          <motion.button key={e} whileTap={{ scale: 1.6, rotate: 12 }} onClick={() => { try { navigator.vibrate?.(15); } catch { /* */ } onReact(e); }}
            className="text-2xl glass rounded-xl w-10 h-10 flex items-center justify-center active:bg-white/20">{e}</motion.button>
        ))}
      </div>
    </div>
  );
}
