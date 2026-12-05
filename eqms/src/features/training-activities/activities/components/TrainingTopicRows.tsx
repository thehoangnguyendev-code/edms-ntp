import { useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { Input } from "@/components/training/trainingFields";
import { tr } from "@/i18n";

/**
 * The further topics of one session, one input a row. A row that is added slides down into place; a row that is removed parts to the two sides (the input to the left,
 * the button to the right) and then closes up. With "reduce motion" set on the device nothing moves.
 */
export function TrainingTopicRows({ topics, onChange }: { topics: string[]; onChange: (topics: string[]) => void }) {
  const still = useReducedMotion();
  // a key that stays with its row: with the position as the key, removing a middle row would animate the last one away
  const keys = useRef<number[]>([]);
  const next = useRef(0);
  while (keys.current.length < topics.length) keys.current.push(next.current++);
  keys.current.length = topics.length;

  const remove = (index: number) => {
    keys.current.splice(index, 1);
    onChange(topics.filter((_, i) => i !== index));
  };
  const time = (seconds: number) => (still ? 0 : seconds);

  return (
    <div className="!mt-0">
      <AnimatePresence initial={false}>
        {topics.map((topic, index) => (
          <motion.div
            key={keys.current[index]}
            className="-mx-1 overflow-hidden px-1"
            initial="hidden"
            animate="shown"
            exit="gone"
            variants={{
              hidden: { height: 0, opacity: 0 },
              shown: { height: "auto", opacity: 1, transition: { duration: time(0.25), ease: "easeOut" } },
              gone: { height: 0, opacity: 0, transition: { duration: time(0.2), delay: time(0.18), ease: "easeIn" } },
            }}
          >
            <div className="flex items-center gap-2 pb-0.5 pt-2">
              <motion.div className="min-w-0 flex-1" variants={{ hidden: { y: still ? 0 : -14 }, shown: { x: 0, y: 0, transition: { duration: time(0.25), ease: "easeOut" } }, gone: { x: still ? 0 : -80, opacity: 0, transition: { duration: time(0.22), ease: "easeIn" } } }}>
                <Input value={topic} maxLength={500} placeholder={tr("Another topic of the same session")} onChange={(e) => onChange(topics.map((t, i) => (i === index ? e.target.value : t)))} />
              </motion.div>
              <motion.button type="button" aria-label={tr("Remove topic")} onClick={() => remove(index)} className="flex-shrink-0 rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100"
                variants={{ hidden: { y: still ? 0 : -14 }, shown: { x: 0, y: 0 }, gone: { x: still ? 0 : 48, opacity: 0, transition: { duration: time(0.22), ease: "easeIn" } } }}>
                <X className="h-4 w-4" />
              </motion.button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
