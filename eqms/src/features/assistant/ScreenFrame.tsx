import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import { SCAN_GLOW_HEX } from "@/styles/tokens";
import { screenRoot } from "./screenText";

const COLOURS = [...SCAN_GLOW_HEX, SCAN_GLOW_HEX[0]].join(", ");
const EASE = [0.22, 1, 0.36, 1] as const;
/** How far the light reaches in from an edge while the screen is being read, in pixels. */
const DEPTH = 150;
/** One turn of the colours along an edge, in seconds. */
const FLOW = 5;

const fade = (to: string) => `linear-gradient(to ${to}, #000 0%, rgba(0,0,0,0.5) 30%, rgba(0,0,0,0.12) 65%, transparent 100%)`;

/**
 * The four edges. The colours run round the screen: right along the top, down the right side, back along the bottom, up the left. Each strip is twice as long
 * as its edge and slides by one edge length, so the loop has no seam, and only transforms move (no repainting).
 */
const EDGES = [
  { name: "top", place: "inset-x-0 top-0", across: false, inwards: "bottom", origin: "top", reverse: false },
  { name: "right", place: "inset-y-0 right-0", across: true, inwards: "left", origin: "right", reverse: false },
  { name: "bottom", place: "inset-x-0 bottom-0", across: false, inwards: "top", origin: "bottom", reverse: true },
  { name: "left", place: "inset-y-0 left-0", across: true, inwards: "right", origin: "left", reverse: true },
] as const;

/**
 * A soft coloured light round the screen of the function in use, as "circle to search" does on a phone: while the screen is being read it reaches far in and
 * a wave passes from bottom to top; then it draws back to a faint glow that stays as long as the assistant is given that screen. It never takes the pointer.
 * full: over the whole window.
 */
export const ScreenFrame: React.FC<{ scanning: boolean; full?: boolean }> = ({ scanning, full }) => {
  const still = useReducedMotion();
  const [box, setBox] = useState(() => screenRoot().getBoundingClientRect());

  useEffect(() => {
    if (full) return;
    const root = screenRoot();
    const measure = () => setBox(root.getBoundingClientRect());
    measure();
    window.addEventListener("resize", measure);
    // the page column changes its width while the assistant slides in
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(root);
    return () => { window.removeEventListener("resize", measure); observer?.disconnect(); };
  }, [full]);

  return createPortal(
    <motion.div data-assistant-skip data-testid="screen-frame" aria-hidden="true" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }}
      exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: "easeOut" }}
      className={`pointer-events-none fixed overflow-hidden ${full ? "inset-0 z-[70]" : "z-40 rounded-xl"}`}
      style={full ? undefined : { top: box.top, left: box.left, width: box.width, height: box.height }}>
      <style>{"@keyframes assistant-flow-x { from { transform: translate3d(-50%,0,0) } to { transform: translate3d(0,0,0) } } @keyframes assistant-flow-y { from { transform: translate3d(0,-50%,0) } to { transform: translate3d(0,0,0) } }"}</style>

      {EDGES.map((edge, index) => {
        const reach = scanning ? 1 : 0.28;
        const size = edge.across ? { scaleX: reach } : { scaleY: reach };
        return (
          <motion.div key={edge.name} className={`absolute overflow-hidden ${edge.place}`}
            style={{ ...(edge.across ? { width: DEPTH } : { height: DEPTH }), transformOrigin: edge.origin, maskImage: fade(edge.inwards), WebkitMaskImage: fade(edge.inwards) }}
            initial={still ? false : { opacity: 0, ...(edge.across ? { scaleX: 0 } : { scaleY: 0 }) }}
            animate={{ opacity: scanning ? 0.7 : 0.55, ...size }} transition={{ duration: still ? 0 : 0.9, ease: EASE }}>
            <div className={`absolute left-0 top-0 ${edge.across ? "h-[200%] w-full" : "h-full w-[200%]"}`}
              style={{
                backgroundImage: `linear-gradient(${edge.across ? 180 : 90}deg, ${COLOURS})`,
                backgroundSize: edge.across ? "100% 50%" : "50% 100%",
                animation: still ? undefined : `${edge.across ? "assistant-flow-y" : "assistant-flow-x"} ${FLOW}s linear ${-(index * FLOW) / EDGES.length}s infinite ${edge.reverse ? "reverse" : "normal"}`,
                willChange: "transform",
              }} />
          </motion.div>
        );
      })}

      {scanning && !still && (
        <motion.div className="absolute -left-1/4 h-3/5 w-[150%] -rotate-6"
          style={{ maskImage: "linear-gradient(to bottom, transparent, #000 55%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 55%, transparent)" }}
          initial={{ top: "100%", opacity: 0 }} animate={{ top: "-60%", opacity: [0, 0.34, 0.34, 0] }}
          transition={{ duration: 1.6, ease: [0.4, 0, 0.2, 1], opacity: { duration: 1.6, times: [0, 0.2, 0.75, 1] } }}>
          <div className="h-full w-full" style={{ backgroundImage: `linear-gradient(90deg, ${COLOURS})` }} />
        </motion.div>
      )}
    </motion.div>,
    document.body,
  );
};
