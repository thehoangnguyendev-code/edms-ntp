import { Plus, Save } from "lucide-react";
import { Button } from "@/components/ui/button/Button";
import { ButtonAppearanceProvider } from "@/components/ui/button/ButtonAppearanceContext";
import { Select } from "@/components/ui/select/Select";
import {
  BUTTON_RADII,
  BUTTON_VARIANTS,
  BUTTON_SIZES,
  BUTTON_STYLES,
  isIconButtonSize,
  normalizeButtonAppearance,
  type ButtonAppearance,
  type ButtonVariant,
  type ButtonSize,
} from "@/config/button-appearance";
import { tr } from "@/i18n";

const variantLabels: Record<ButtonVariant, string> = {
  default: "Primary",
  outline: "Outline",
  "outline-emerald": "Outline accent",
  ghost: "Ghost",
  destructive: "Destructive",
  secondary: "Secondary",
  link: "Link",
};
const sizeLabels: Record<ButtonSize, string> = {
  xs: "Extra small",
  sm: "Small",
  default: "Standard",
  lg: "Large",
  xl: "Extra large",
  "icon-sm": "Small icon",
  icon: "Standard icon",
  "icon-lg": "Large icon",
};
const radiusLabels = {
  square: "Square",
  small: "Small",
  standard: "Standard",
  large: "Large",
  pill: "Pill",
};
// No extra green ring below the field. Keyboard users retain a neutral focus outline.
const selectTriggerClass =
  "border-slate-200 ring-0 focus-visible:border-slate-400 focus-visible:ring-2 focus-visible:ring-slate-400";

const styleLabel = (value: string) => (value === "soft" ? "Soft" : value.charAt(0).toUpperCase() + value.slice(1));

export function ButtonAppearanceSection({
  value,
  onChange,
}: {
  value?: ButtonAppearance | null;
  onChange: (value: ButtonAppearance | null) => void;
}) {
  const settings = normalizeButtonAppearance(value);
  const updateMap = (field: "variants" | "sizes", key: string, next: string) => {
    const map = { ...settings[field] } as Record<string, string>;
    if (next === "inherit") delete map[key];
    else map[key] = next;
    onChange({ ...settings, [field]: map });
  };
  const setRadius = (radius: string) => {
    const next = { ...settings };
    if (radius === "inherit") delete next.radius;
    else next.radius = radius as ButtonAppearance["radius"];
    onChange(next);
  };
  const radiusChoices = [{ value: "inherit", label: "Use default" }, ...BUTTON_RADII.map((r) => ({ value: r, label: radiusLabels[r] }))];
  const rowClass = "grid grid-cols-[minmax(0,1fr)_12rem] items-center";
  const columnHead = "px-3 py-2 text-left text-2xs font-semibold uppercase text-slate-500 md:text-xs";
  return (
    <section className="border-t border-slate-200 pt-6" aria-labelledby="button-appearance-title">
      <h3 id="button-appearance-title" className="mb-4 text-sm font-semibold text-slate-900">
        {tr("Buttons")}
      </h3>
      <ButtonAppearanceProvider value={settings}>
        <div className="mb-5">
          <div className="mb-1.5 text-xs font-medium text-slate-700 sm:text-sm">{tr("Border radius")}</div>
          <div role="radiogroup" aria-label={tr("Border radius")} className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
            {radiusChoices.map((choice) => {
              const selected = (settings.radius ?? "inherit") === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setRadius(choice.value)}
                  className={`touch-manipulation rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${selected ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                >
                  {tr(choice.label)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200">
            <div role="table" className="w-full text-sm">
              <div role="rowgroup" className="bg-slate-50">
                <div role="row" className={rowClass}>
                  <div role="columnheader" className={columnHead}>{tr("Button type")}</div>
                  <div role="columnheader" className={columnHead}>{tr("Visual style")}</div>
                </div>
              </div>
              <div role="rowgroup" className="divide-y divide-slate-100">
                {BUTTON_VARIANTS.map((v) => (
                  <div role="row" key={v} className={rowClass}>
                    <div role="cell" className="px-3 py-2">
                      <Button variant={v} size="sm">{tr(variantLabels[v])}</Button>
                    </div>
                    <div role="cell" className="px-3 py-2">
                      <Select
                        triggerClassName={selectTriggerClass}
                        aria-label={`${tr(variantLabels[v])} - ${tr("Visual style")}`}
                        value={settings.variants?.[v] ?? "inherit"}
                        onChange={(next) => updateMap("variants", v, next)}
                        options={[
                          { value: "inherit", label: tr("Use default") },
                          ...BUTTON_STYLES.filter((style) => v !== "destructive" || style !== "link").map((style) => ({ value: style, label: tr(styleLabel(style)) })),
                        ]}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200">
            <div role="table" className="w-full text-sm">
              <div role="rowgroup" className="bg-slate-50">
                <div role="row" className={rowClass}>
                  <div role="columnheader" className={columnHead}>{tr("Original size")}</div>
                  <div role="columnheader" className={columnHead}>{tr("Display as")}</div>
                </div>
              </div>
              <div role="rowgroup" className="divide-y divide-slate-100">
                {BUTTON_SIZES.map((sz) => (
                  <div role="row" key={sz} className={rowClass}>
                    <div role="cell" className="px-3 py-2">
                      <div className="flex items-center gap-3">
                        <Button variant="default" size={sz} aria-label={isIconButtonSize(sz) ? tr(sizeLabels[sz]) : undefined}>
                          {isIconButtonSize(sz) ? <Plus className="h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />}
                          {!isIconButtonSize(sz) && tr("Save")}
                        </Button>
                        <span className="text-xs text-slate-500">{tr(sizeLabels[sz])}</span>
                      </div>
                    </div>
                    <div role="cell" className="px-3 py-2">
                      <Select
                        triggerClassName={selectTriggerClass}
                        aria-label={`${tr(sizeLabels[sz])} - ${tr("Display as")}`}
                        value={settings.sizes?.[sz] ?? "inherit"}
                        onChange={(next) => updateMap("sizes", sz, next)}
                        options={[
                          { value: "inherit", label: tr("Use default") },
                          ...BUTTON_SIZES.filter((o) => isIconButtonSize(o) === isIconButtonSize(sz)).map((o) => ({ value: o, label: tr(sizeLabels[o]) })),
                        ]}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </ButtonAppearanceProvider>
      <p className="mt-3 text-xs text-slate-500">
        {tr("Changes affect the selected button type or size token everywhere. Icon buttons keep their square proportions. Destructive actions stay red.")}
      </p>
    </section>
  );
}
