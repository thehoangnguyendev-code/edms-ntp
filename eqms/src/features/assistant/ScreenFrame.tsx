import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";
import { SCAN_GLOW_HEX } from "@/styles/tokens";
import { blocksOf, halfWayRound, type Block } from "./scanGeometry";
import { screenRoot } from "./screenText";

/** How the screen is shown being read. The administrator chooses it for everyone (General, Appearance). */
export type ScanStyle = "TRACE" | "RIPPLE" | "COMET" | "FLOW";

const COLOURS = [...SCAN_GLOW_HEX, SCAN_GLOW_HEX[0]].join(", ");
/** How far the light reaches in from an edge, in pixels. */
const DEPTH = 240;
/** Length of one reading, in seconds: a little under the time the panel waits before it reads the screen. */
const RUN = 1.6;
/** A comet is one line drawn several times over, each time shorter and brighter, all ending at the same head. length is a share of its path. */
const TAIL = [{ length: 0.45, width: 2, opacity: 0.25 }, { length: 0.26, width: 3, opacity: 0.5 }, { length: 0.11, width: 4, opacity: 0.8 }, { length: 0.02, width: 7, opacity: 1 }];
/** The comets run this far inside the frame, so that their light is seen whole. */
const INSET = 4;
/** FLOW: one turn of the colours along an edge, in seconds. */
const FLOW_TURN = 5;
/** FLOW: each strip is twice as long as its edge and slides by one edge length, so the loop has no seam and only transforms move. */
const FLOW_KEYFRAMES = "@keyframes assistant-flow-x { from { transform: translate3d(-50%,0,0) } to { transform: translate3d(0,0,0) } } @keyframes assistant-flow-y { from { transform: translate3d(0,-50%,0) } to { transform: translate3d(0,0,0) } }";

const fade = (to: string) => `linear-gradient(to ${to}, #000 0%, rgba(0,0,0,0.66) 18%, rgba(0,0,0,0.38) 38%, rgba(0,0,0,0.18) 60%, rgba(0,0,0,0.06) 80%, transparent 100%)`;

const EDGES = [
  { name: "top", place: "inset-x-0 top-0", across: false, inwards: "bottom", origin: "top", reverse: false },
  { name: "right", place: "inset-y-0 right-0", across: true, inwards: "left", origin: "right", reverse: false },
  { name: "bottom", place: "inset-x-0 bottom-0", across: false, inwards: "top", origin: "bottom", reverse: true },
  { name: "left", place: "inset-y-0 left-0", across: true, inwards: "right", origin: "left", reverse: true },
] as const;

/** Where the ripple starts: the button the person pressed, seen from the frame. */
const originOf = (box: DOMRect) => {
  const button = document.querySelector("[data-scan-button]")?.getBoundingClientRect();
  return button ? { x: button.left + button.width / 2 - box.left, y: button.top + button.height / 2 - box.top } : { x: box.width, y: box.height };
};

/**
 * A soft coloured light round the screen of the function in use. While the screen is being read it moves in the chosen style; afterwards it stays as a faint
 * glow for as long as the assistant is given that screen (still, except in FLOW where the colours go on flowing). It never takes the pointer.
 * With "reduce motion" nothing moves. full: over the whole window.
 */
export const ScreenFrame: React.FC<{ scanning: boolean; full?: boolean; style?: ScanStyle }> = ({ scanning, full, style = "TRACE" }) => {
  const still = prefersReducedMotion();
  const layer = useRef<HTMLDivElement>(null);
  const measureBox = () => (full ? new DOMRect(0, 0, window.innerWidth, window.innerHeight) : screenRoot().getBoundingClientRect());
  const [box, setBox] = useState(measureBox);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const moving = scanning && !still;
  const flowing = style === "FLOW" && !still;

  useEffect(() => {
    const root = screenRoot();
    const measure = () => setBox(measureBox());
    measure();
    window.addEventListener("resize", measure);
    // the page column changes its width while the assistant slides in
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(root);
    return () => { window.removeEventListener("resize", measure); observer?.disconnect(); };
  }, [full]);

  // the blocks in view are measured once, when a reading starts
  useEffect(() => { setBlocks(moving && style === "TRACE" ? blocksOf(screenRoot(), measureBox()) : []); }, [moving, style]);

  useGSAP(() => {
    const frame = layer.current;
    if (!frame) return;
    const all = gsap.utils.selector(frame);
    const edges = all("[data-edge]");
    if (!moving) {
      gsap.to(edges, { opacity: 0.34, scaleX: (_, el) => (el.dataset.across === "1" ? 0.5 : 1), scaleY: (_, el) => (el.dataset.across === "1" ? 1 : 0.5), duration: still ? 0 : 0.8, ease: "power3.out" });
      return;
    }
    const { width, height } = box;

    if (style === "FLOW") {
      gsap.to(edges, { opacity: 0.45, scaleX: 1, scaleY: 1, duration: 0.9, ease: "power3.out" });
      // a band of the same colours passes from bottom to top
      gsap.fromTo(all("[data-wave]"), { y: height, opacity: 0 }, { y: -height * 0.6, duration: RUN, ease: "power2.inOut", keyframes: { opacity: [0, 0.24, 0.24, 0] } });
      return;
    }

    if (style === "TRACE") {
      gsap.set(edges, { opacity: 0.16, scaleX: (_, el) => (el.dataset.across === "1" ? 0.3 : 1), scaleY: (_, el) => (el.dataset.across === "1" ? 1 : 0.3) });
      gsap.fromTo(all("[data-line]"), { y: -4, opacity: 0 }, { y: height, duration: RUN, ease: "sine.inOut", keyframes: { opacity: [0, 1, 1, 1, 0] } });
      all("[data-block]").forEach((mark) => {
        // the block lights as the line reaches it
        const at = (Number(mark.dataset.top) / Math.max(height, 1)) * RUN * 0.9;
        gsap.timeline({ delay: at })
          .fromTo(mark, { opacity: 0, scale: 0.985 }, { opacity: 1, scale: 1, duration: 0.18, ease: "power2.out" })
          .to(mark, { opacity: 0, duration: 0.5, ease: "power1.in" }, "+=0.12");
      });
      return;
    }

    if (style === "RIPPLE") {
      const from = originOf(box);
      const reach = Math.max(...[[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => Math.hypot(x - from.x, y - from.y)));
      const rings = all("[data-ring]");
      gsap.set(rings, { width: reach * 2, height: reach * 2, x: from.x - reach, y: from.y - reach });
      gsap.fromTo(rings, { scale: 0.04, opacity: 0.85 }, { scale: 1.08, opacity: 0, duration: RUN * 0.85, ease: "power1.out", stagger: 0.22 });
      // each edge lights when the wave gets there
      const distance: Record<string, number> = { top: Math.hypot(width / 2 - from.x, from.y), right: Math.hypot(width - from.x, height / 2 - from.y), bottom: Math.hypot(width / 2 - from.x, height - from.y), left: Math.hypot(from.x, height / 2 - from.y) };
      gsap.fromTo(edges, { opacity: 0, scaleX: 1, scaleY: 1 }, { opacity: 0.3, duration: 0.45, ease: "power2.out", delay: (_, el) => (distance[el.dataset.edge] / Math.max(reach, 1)) * RUN * 0.6 });
      return;
    }

    // COMET: two lights leave the middle of the top edge, go round opposite ways and meet at the bottom
    gsap.set(edges, { opacity: 0.12, scaleX: (_, el) => (el.dataset.across === "1" ? 0.22 : 1), scaleY: (_, el) => (el.dataset.across === "1" ? 1 : 0.22) });
    const lines = all("[data-tail]");
    // the head is at 0 first and then past the end, so that the tail runs into the meeting point
    gsap.timeline()
      .fromTo(lines, { attr: { "stroke-dashoffset": (_: number, el: Element) => Number(el.getAttribute("data-tail")) } },
        { attr: { "stroke-dashoffset": (_: number, el: Element) => Number(el.getAttribute("data-tail")) - 1.45 }, duration: RUN, ease: "power1.inOut" })
      .fromTo(edges, { opacity: 0.12 }, { opacity: 0.6, scaleX: 1, scaleY: 1, duration: 0.25, ease: "power2.out" }, RUN * 0.72);
  }, { scope: layer, dependencies: [moving, style, box, blocks] });

  return createPortal(
    <motion.div data-assistant-skip data-testid="screen-frame" data-style={style} aria-hidden="true" initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }}
      exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: "easeOut" }}
      className={`pointer-events-none fixed overflow-hidden ${full ? "inset-0 z-[70]" : "z-40"}`}
      style={full ? undefined : { top: box.top, left: box.left, width: box.width, height: box.height }}>
      <div ref={layer} className="absolute inset-0">
        {flowing && <style>{FLOW_KEYFRAMES}</style>}
        {EDGES.map((edge, index) => {
          const colours = `linear-gradient(${edge.across ? 180 : 90}deg, ${COLOURS})`;
          return (
            <div key={edge.name} data-edge={edge.name} data-across={edge.across ? "1" : "0"} className={`absolute overflow-hidden opacity-0 ${edge.place}`}
              style={{
                ...(edge.across ? { width: DEPTH } : { height: DEPTH }), transformOrigin: edge.origin, maskImage: fade(edge.inwards), WebkitMaskImage: fade(edge.inwards),
                backgroundImage: flowing ? undefined : colours,
              }}>
              {flowing && (
                <div data-flow className={`absolute left-0 top-0 ${edge.across ? "h-[200%] w-full" : "h-full w-[200%]"}`}
                  style={{
                    backgroundImage: colours, backgroundSize: edge.across ? "100% 50%" : "50% 100%", willChange: "transform",
                    animation: `${edge.across ? "assistant-flow-y" : "assistant-flow-x"} ${FLOW_TURN}s linear ${-(index * FLOW_TURN) / EDGES.length}s infinite ${edge.reverse ? "reverse" : "normal"}`,
                  }} />
              )}
            </div>
          );
        })}

        {moving && style === "FLOW" && (
          <div data-wave className="absolute -left-1/4 top-0 h-4/5 w-[150%] -rotate-6 opacity-0"
            style={{ maskImage: "linear-gradient(to bottom, transparent, #000 55%, transparent)", WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 55%, transparent)", backgroundImage: `linear-gradient(90deg, ${COLOURS})` }} />
        )}

        {moving && style === "TRACE" && (
          <>
            {blocks.map((block, index) => (
              <div key={index} data-block data-top={block.top} className="absolute rounded-lg border-2 opacity-0"
                style={{ top: block.top, left: block.left, width: block.width, height: block.height, borderColor: SCAN_GLOW_HEX[index % SCAN_GLOW_HEX.length], boxShadow: `0 0 12px ${SCAN_GLOW_HEX[index % SCAN_GLOW_HEX.length]}55` }} />
            ))}
            <div data-line className="absolute inset-x-0 top-0 h-0.5 opacity-0" style={{ backgroundImage: `linear-gradient(90deg, ${COLOURS})` }}>
              <div className="absolute inset-x-0 bottom-0.5 h-28 opacity-25"
                style={{ backgroundImage: `linear-gradient(90deg, ${COLOURS})`, maskImage: fade("top"), WebkitMaskImage: fade("top") }} />
            </div>
          </>
        )}

        {moving && style === "RIPPLE" && [SCAN_GLOW_HEX[0], SCAN_GLOW_HEX[2], SCAN_GLOW_HEX[4]].map((colour) => (
          <div key={colour} data-ring className="absolute left-0 top-0 rounded-full opacity-0"
            style={{ backgroundImage: `radial-gradient(closest-side, transparent 82%, ${colour}00 84%, ${colour}cc 94%, ${colour}26 98%, transparent 100%)` }} />
        ))}

        {moving && style === "COMET" && (
          <svg className="absolute inset-0" width={box.width} height={box.height} fill="none">
            {([1, -1] as const).map((way) => {
              const colour = SCAN_GLOW_HEX[way === 1 ? 0 : 2];
              return TAIL.map((part) => (
                <path key={`${way}-${part.length}`} data-tail={part.length} d={halfWayRound(way, box.width, box.height, INSET)} pathLength={1} stroke={colour} strokeWidth={part.width}
                  strokeOpacity={part.opacity} strokeLinecap="round" strokeDasharray={`${part.length} 2`} strokeDashoffset={part.length} style={{ filter: `drop-shadow(0 0 6px ${colour})` }} />
              ));
            })}
          </svg>
        )}
      </div>
    </motion.div>,
    document.body,
  );
};
