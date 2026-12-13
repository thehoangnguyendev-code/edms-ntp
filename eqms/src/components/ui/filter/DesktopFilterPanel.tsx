import { observeOverlayPosition } from "@/utils/scroll";
import React from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from "framer-motion";
import { ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import { IconFilter2 } from "@tabler/icons-react";
import { tr } from "@/i18n";

export interface DesktopFilterField {
  id: string;
  label: string;
  render: (
    draft: Record<string, string>,
    change: (key: string, value: string) => void,
    active: boolean,
  ) => React.ReactNode;
}

/** Explicit draft state: no parent callback or URL change before Apply. */
export function DesktopFilterPanel({
  search,
  fields,
  values,
  defaults,
  onApply,
  trailing,
}: {
  search: React.ReactNode;
  fields: DesktopFilterField[];
  values: Record<string, string>;
  defaults: Record<string, string>;
  onApply: (values: Record<string, string>) => void;
  /** Extra control shown on the filter row, to the right of Filter. */
  trailing?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const reducedMotion = useReducedMotion();
  const [draft, setDraft] = React.useState(values);
  const [active, setActive] = React.useState(fields[0]?.id);
  const panelId = React.useId();
  const trigger = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLElement>(null);
  const internalEvents = React.useRef(new WeakSet<Event>());
  const [position, setPosition] = React.useState({
    top: 0,
    left: 0,
    width: 640,
    height: 480,
    // the panel grows out of the Filter button: from its edge, towards the side that has room
    originX: 640,
    below: true,
  });
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const field = fields.find((item) => item.id === active) ?? fields[0];
  // Moving to a field lower in the list slides its values up from below; to one above, down from above.
  const [slide, setSlide] = React.useState<1 | -1>(1);
  const contentRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const pick = (id: string) => {
    const from = fields.findIndex((item) => item.id === field?.id);
    const to = fields.findIndex((item) => item.id === id);
    if (to === from) return;
    setSlide(to < from ? -1 : 1);
    setActive(id);
  };
  React.useLayoutEffect(() => {
    if (reducedMotion || !active) return;
    contentRefs.current[active]?.animate?.(
      [
        { opacity: 0, transform: `translateY(${slide * 16}px)` },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 300, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
    // only a change of field plays it; `slide` is set in the same update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  // Back/Forward or a committed scope change invalidates any unsaved filter draft.
  const committedKey = JSON.stringify(values);
  React.useEffect(() => {
    setOpen(false);
  }, [committedKey]);
  React.useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = trigger.current?.getBoundingClientRect();
      if (!anchor) return;
      if (window.innerWidth < 768) {
        setOpen(false);
        return;
      }
      const width = Math.min(680, window.innerWidth - 32);
      const height = Math.min(480, window.innerHeight - 32);
      const below = window.innerHeight - anchor.bottom - 24;
      const above = anchor.top - 24;
      const opensAbove = below < height && above > below;
      const top = opensAbove ? anchor.top - height - 8 : anchor.bottom + 8;
      const left = Math.max(
        16,
        Math.min(anchor.right - width, window.innerWidth - width - 16),
      );
      setPosition({
        width,
        height,
        originX: Math.max(
          0,
          Math.min(width, anchor.left + anchor.width / 2 - left),
        ),
        below: !opensAbove,
        left,
        top: Math.max(16, Math.min(top, window.innerHeight - height - 16)),
      });
    };
    const outside = (event: MouseEvent) => {
      // React capture follows nested portals (including DateRangePicker); DOM containment does not.
      if (
        !internalEvents.current.has(event) &&
        !trigger.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    place();
    panel.current?.querySelector<HTMLButtonElement>("nav button")?.focus();
    const stopObserving = observeOverlayPosition(() => trigger.current, place);
    document.addEventListener("mousedown", outside);
    return () => {
      stopObserving();
      document.removeEventListener("mousedown", outside);
    };
  }, [open]);
  return (
    <div className="hidden md:block pb-4">
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">{search}</div>
        <Button
          ref={trigger}
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={open}
          aria-controls={panelId}
          aria-haspopup="dialog"
          className="gap-2 text-slate-700 hover:border-emerald-500"
          onClick={() => {
            if (open) close();
            else {
              setDraft({ ...values });
              setActive(fields[0]?.id);
              setOpen(true);
            }
          }}
        >
          <IconFilter2 className="h-4 w-4" />
          {tr("Filter")}
        </Button>
        {trailing}
      </div>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.section
              key="panel"
              ref={panel}
              id={panelId}
              role="dialog"
              aria-label={tr("Advanced filters")}
              initial={{
                opacity: 0,
                y: reducedMotion ? 0 : position.below ? -10 : 10,
                scale: reducedMotion ? 1 : 0.96,
              }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                transition: {
                  duration: reducedMotion ? 0 : 0.32,
                  ease: [0.16, 1, 0.3, 1],
                },
              }}
              exit={{
                opacity: 0,
                y: reducedMotion ? 0 : position.below ? -8 : 8,
                scale: reducedMotion ? 1 : 0.97,
                pointerEvents: "none",
                transition: {
                  duration: reducedMotion ? 0 : 0.2,
                  ease: [0.4, 0, 1, 1],
                },
              }}
              style={{
                position: "fixed",
                top: position.top,
                left: position.left,
                width: position.width,
                height: position.height,
                zIndex: 1000,
                transformOrigin: `${position.originX}px ${position.below ? "0%" : "100%"}`,
              }}
              className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-[0_24px_64px_-12px_rgba(15,23,42,0.28),0_8px_24px_-8px_rgba(15,23,42,0.16)]"
              onMouseDownCapture={(event) =>
                internalEvents.current.add(event.nativeEvent)
              }
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  close();
                }
              }}
            >
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <h3 className="whitespace-nowrap text-sm font-semibold text-slate-900">
                  {tr("Advanced filters")}
                </h3>
                <button
                  type="button"
                  aria-label={tr("Close filters")}
                  onClick={close}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid min-h-0 flex-1 grid-cols-[max-content_minmax(0,1fr)]">
                <nav
                  aria-label={tr("Filter fields")}
                  className="overflow-y-auto border-r border-slate-100 p-2"
                >
                  <LayoutGroup id={panelId}>
                    {fields.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={
                          field?.id === item.id ? "true" : undefined
                        }
                        onClick={() => pick(item.id)}
                        className={`relative flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm transition-colors duration-200 motion-reduce:transition-none ${field?.id === item.id ? "font-medium text-emerald-700" : "text-slate-600 hover:bg-slate-50"}`}
                      >
                        {field?.id === item.id && (
                          <motion.span
                            aria-hidden="true"
                            layoutId={
                              reducedMotion ? undefined : "selected-filter"
                            }
                            className="pointer-events-none absolute inset-0 rounded-lg bg-emerald-50"
                            transition={
                              reducedMotion
                                ? { duration: 0 }
                                : {
                                    type: "spring",
                                    stiffness: 380,
                                    damping: 34,
                                  }
                            }
                          />
                        )}
                        <span className="relative z-10">{tr(item.label)}</span>
                        <motion.span
                          aria-hidden="true"
                          className="relative z-10 shrink-0"
                          animate={{
                            x: !reducedMotion && field?.id === item.id ? 2 : 0,
                          }}
                          transition={{
                            duration: reducedMotion ? 0 : 0.22,
                            ease: "easeOut",
                          }}
                        >
                          <ChevronRight className="h-4 w-4" />
                        </motion.span>
                      </button>
                    ))}
                  </LayoutGroup>
                </nav>
                <div className="flex min-h-0 min-w-0 flex-col">
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
                    {fields.map((item) => (
                      <div
                        key={item.id}
                        ref={(node) => {
                          contentRefs.current[item.id] = node;
                        }}
                        hidden={field?.id !== item.id}
                        className={
                          field?.id === item.id
                            ? "flex min-h-0 flex-1 flex-col"
                            : "hidden"
                        }
                      >
                        {/* Each field owns its scrolling: option lists keep search pinned and scroll values only. */}
                        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                          {item.render(
                            draft,
                            (key, value) =>
                              setDraft((previous) => ({
                                ...previous,
                                [key]: value,
                              })),
                            field?.id === item.id,
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div
                    data-filter-actions
                    className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 p-3"
                  >
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setDraft({ ...defaults })}
                    >
                      {tr("Clear all")}
                    </Button>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={close}
                      >
                        {tr("Cancel")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          onApply(draft);
                          close();
                        }}
                      >
                        {tr("Apply")}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
