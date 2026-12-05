import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { tr } from "@/i18n";
import { SPRING_SWAP } from "@/components/ui/beui/lib/ease";
import {
  ColorPicker, ColorPickerTrigger, ColorPickerContent, ColorPickerArea,
  ColorPickerHue, ColorPickerEyeDropper, ColorPickerHexInput, ColorPickerChannels,
  ColorPickerSwatch, ColorPickerPresets, ColorPickerPreset, colorPickerMessages,
} from "@/components/ui/beui/components/motion/color-picker";

interface ColorPickerInputProps {
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
  label?: string;
}

const FORMATS = ["hex", "rgb", "hsl"] as const;
// Presets from the official Be UI usage example, rendered by its own primitives.
const PRESETS = [
  { value: "#3478f6", label: "Blue" }, { value: "#3fb1d8", label: "Cyan" },
  { value: "#e66aa4", label: "Pink" }, { value: "#e55656", label: "Red" },
  { value: "#ed9141", label: "Orange" }, { value: "#e5b63c", label: "Amber" },
  { value: "#65a65a", label: "Green" }, { value: "#169d83", label: "Teal" },
];
const isValidHex = (value: string) => /^#[0-9A-Fa-f]{6}$/.test(value);
const normalizeHex = (value: string): string => {
  const cleaned = value.startsWith("#") ? value : `#${value}`;
  return isValidHex(cleaned) ? cleaned.toUpperCase() : "";
};

/** EQMS value adapter; all color-picker UI and motion come from Be UI. */
export const ColorPickerInput: React.FC<ColorPickerInputProps> = ({ value, onChange, disabled = false, label }) => {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<(typeof FORMATS)[number]>("hex");
  const reduce = useReducedMotion();
  const next = FORMATS[(FORMATS.indexOf(format) + 1) % FORMATS.length];
  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);

  return (
    <div className="flex flex-col gap-1">
      {label && <span className="text-xs font-medium text-slate-700 sm:text-sm">{tr(label)}</span>}
      <ColorPicker value={isValidHex(value) ? value : "#000000"} alpha={false} disabled={disabled}
        open={open} onOpenChange={(nextOpen) => setOpen(!disabled && nextOpen)}
        aria-label={label ? tr(label) : tr("Color Picker")}
        labels={Object.fromEntries(Object.entries(colorPickerMessages).map(([key, message]) => [key, tr(message)]))}
        onValueChange={(color) => { const normalized = normalizeHex(color); if (!disabled && normalized) onChange(normalized); }}>
        <ColorPickerTrigger aria-label={label ? tr(label) : tr("Color Picker")} />
        <ColorPickerContent portal aria-label={tr("Color Picker")}>
          <ColorPickerArea />
          <div className="flex items-center gap-3"><ColorPickerEyeDropper /><div className="flex flex-1 flex-col gap-3"><ColorPickerHue /></div></div>
          <div className="flex items-start gap-1.5">
            <button type="button" onClick={() => setFormat(next)}
              aria-label={`Format ${format.toUpperCase()}, switch to ${next.toUpperCase()}`}
              className="relative inline-flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white text-xs font-medium text-slate-500 outline-none transition-colors hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-emerald-500">
              <AnimatePresence mode="popLayout" initial={false}><motion.span key={format}
                initial={{ opacity: 0, y: reduce ? 0 : 10 }} animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduce ? 0 : -10 }} transition={SPRING_SWAP}>{format.toUpperCase()}</motion.span></AnimatePresence>
            </button>
            {format === "hex" ? <ColorPickerHexInput /> : <ColorPickerChannels format={format} />}
            {format === "hex" && <ColorPickerSwatch />}
          </div>
          <ColorPickerPresets aria-label="Presets" className="justify-between px-0.5 pt-1">
            {PRESETS.map((preset) => <ColorPickerPreset key={preset.value} value={preset.value} label={tr(preset.label)} />)}
          </ColorPickerPresets>
        </ColorPickerContent>
      </ColorPicker>
    </div>
  );
};
