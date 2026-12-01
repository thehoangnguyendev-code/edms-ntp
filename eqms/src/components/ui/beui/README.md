Be UI components

Source: https://beui.dev/r/color-picker.json (retrieved 2026-11-29). MIT license included.

Isolated imports and EQMS slate/emerald palette mappings; no global Be UI theme. The ColorPickerInput adapter keeps the existing opaque HEX API, disabled state and portal positioning. The picker body uses only Be UI controls; legacy theme/custom palettes, Edit/Add actions and the native color input were removed at the owner’s request.

Gooey Popover source: https://beui.dev/r/popover.json (retrieved 2026-11-29). The shared EQMS adapter keeps its existing props and forces click mode. Local adaptations: inline trigger semantics, viewport clamping/auto-flip/scroll limits (including visual viewport), raf-batched open-only ancestor scroll observation, accessible label/focus, and opt-in capture-phase Escape ownership before legacy modal listeners. The original Motion-driven gooey morph and reduced-motion fallback are retained.

The color adapter now composes the complete official usage pattern: ColorPickerTrigger + ColorPickerContent, chip-to-area morph, animated format cycler, ColorPickerSwatch and the eight official presets. It does not render a custom trigger, popup header or popup shell. The vendor Content has an opt-in body portal for EQMS overflow-hidden forms; it only sets anchor/viewport coordinates and width, retaining Be UI's natural height, rounded surface and shadow with no max-height, scrolling or duplicate rounded frame. Alpha is disabled to retain EQMS's opaque six-digit HEX contract.
