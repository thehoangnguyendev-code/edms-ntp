import React, { useEffect, useRef, useState } from "react";
import { tr } from "@/i18n";

/** **bold** and [[a name shown as the screen shows it]] inside one line. */
const inline = (line: string) =>
  line.split(/(\*\*.+?\*\*|\[\[.+?\]\])/g).map((part, index) => {
    if (index % 2 === 0) return <React.Fragment key={index}>{part}</React.Fragment>;
    const inner = part.slice(2, -2);
    return <b key={index} className="font-semibold text-slate-900">{part.startsWith("[[") ? tr(inner) : inline(inner)}</b>;
  });

type Block = { kind: "p" | "h" | "ul" | "ol"; lines: string[]; start?: number };

/** The few marks the AI service is asked to use: headings, bold, bullet and numbered lines. Everything is rendered as text, never as HTML. */
const blocksOf = (text: string) => {
  const blocks: Block[] = [];
  let open = null as Block | null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const numbered = /^(\d{1,3})[.)]\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line) { open = null; continue; }
    if (heading) { blocks.push({ kind: "h", lines: [heading[1]] }); open = null; continue; }
    const kind = bullet ? "ul" : numbered ? "ol" : "p";
    const content = bullet ? bullet[1] : numbered ? numbered[2] : line;
    if (open?.kind === kind) open.lines.push(content);
    else { open = { kind, lines: [content], start: numbered ? Number(numbered[1]) : undefined }; blocks.push(open); }
  }
  return blocks;
};

export const AssistantText: React.FC<{ text: string; typing?: boolean }> = ({ text, typing }) => {
  // a name that has only half arrived is not shown with its brackets
  const shown = typing ? text.replace(/\[\[[^\]]*\]?$|\[$|\*\*?$/, "") : text;
  return (
    <div className="space-y-2 leading-relaxed text-slate-800 [overflow-wrap:anywhere]" aria-busy={typing || undefined}>
      {blocksOf(shown).map((block, index) => {
        if (block.kind === "h") return <p key={index} className="font-semibold text-slate-900">{inline(block.lines[0])}</p>;
        if (block.kind === "p") return <p key={index}>{block.lines.map((line, i) => <React.Fragment key={i}>{i > 0 && <br />}{inline(line)}</React.Fragment>)}</p>;
        const List = block.kind;
        return (
          <List key={index} start={block.start} className={`space-y-1 pl-4 ${List === "ul" ? "list-disc" : "list-decimal"} marker:text-slate-400`}>
            {block.lines.map((line, i) => <li key={i}>{inline(line)}</li>)}
          </List>
        );
      })}
      {typing && <span aria-hidden="true" className="inline-block h-3 w-1.5 animate-pulse rounded-sm bg-emerald-600 align-middle motion-reduce:animate-none" />}
    </div>
  );
};

/**
 * Brings `text` out letter by letter, faster the further behind it is, so that parts arriving in bursts read as one flow. With animate off it is the text.
 */
export function useTypewriter(text: string, animate: boolean) {
  const [length, setLength] = useState(() => (animate ? 0 : text.length));
  const target = useRef(text.length);
  target.current = text.length;
  const done = !animate || length >= text.length;
  useEffect(() => {
    if (done) return;
    let frame = requestAnimationFrame(function step() {
      setLength((shown) => Math.min(target.current, shown + Math.max(2, Math.ceil((target.current - shown) / 24))));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [done]);
  return { shown: done ? text : text.slice(0, length), done };
}
