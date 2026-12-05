import { trFormat as __ariaTrFormat } from "@/i18n";
import { displayText } from '@/utils/machineText';
import { observeOverlayPosition, preferredScrollBehavior } from "@/utils/scroll";
import React, { useState, useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { ChevronDown, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/components/ui/utils';
import { InlineLoading } from '@/components/ui/loading/Loading';
import { Button } from '@/components/ui/button/Button';
import { Checkbox } from '@/components/ui/checkbox/Checkbox';
import { Popover } from '@/components/ui/popover/Popover';
import { useDebounce } from '@/hooks/useDebounce';
import { SEARCH_DEBOUNCE_MS } from "@/config/search";
import { tr, trFormat } from "@/i18n";

export interface MultiSelectOption {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
}

export interface MultiSelectProps {
  label?: string;
  value: (string | number)[];
  onChange: (values: (string | number)[]) => void;
  options: MultiSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  className?: string;
  triggerClassName?: string;
  enableSearch?: boolean;
  disabled?: boolean;
  maxVisibleRows?: number;
  rowHeight?: number;
  maxVisibleTags?: number;
  isLoading?: boolean;
  loadingText?: string;
  /** Async search function - called (debounced) when user types, instead of client-side filtering. */
  onSearch?: (query: string) => Promise<MultiSelectOption[]>;
  /** With `onSearch`: gives every option there is, so that "Select all" selects all the data and not only what the last search returned. Without it "Select all" is not offered. */
  onLoadAll?: () => Promise<MultiSelectOption[]>;
  /** Debounce delay for async search (ms) */
  debounceMs?: number;
  /** Minimum characters before triggering search */
  minSearchLength?: number;
}

export const MultiSelect: React.FC<MultiSelectProps> = ({
  label,
  value,
  onChange,
  options,
  placeholder = "Select...",
  searchPlaceholder = "Search...",
  className,
  triggerClassName,
  enableSearch = true,
  disabled = false,
  maxVisibleRows = 5,
  rowHeight = 36,
  maxVisibleTags = 2,
  isLoading = false,
  loadingText = "Loading options...",
  onSearch,
  onLoadAll,
  debounceMs = SEARCH_DEBOUNCE_MS,
  minSearchLength = 0,
}) => {
  const selectId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedLocalQuery = useDebounce(onSearch ? "" : searchQuery, debounceMs);
  const localQuery = searchQuery ? debouncedLocalQuery : "";
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0, showAbove: false });
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [asyncOptions, setAsyncOptions] = useState<MultiSelectOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  // every option there is, once "Select all" loaded it (only with onSearch + onLoadAll)
  const [allLoaded, setAllLoaded] = useState<MultiSelectOption[]>();
  const [loadingAll, setLoadingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const debounceTimerRef = useRef<NodeJS.Timeout | undefined>(undefined);
  // Callers very often pass onSearch as a fresh inline arrow function on every render (it
  // legitimately needs to close over current form state, e.g. to exclude the already-picked
  // Author from the Co-Author search). Depending on that unstable reference directly in the
  // debounce effect below would re-run — and reset asyncOptions/isSearching, flashing the
  // dropdown back to "Searching..." — on every parent re-render, including the one caused by
  // ticking a checkbox here (onChange -> parent state update -> new onSearch identity). Route
  // through a ref instead so only an actual searchQuery/isOpen change re-triggers the search.
  const onSearchRef = useRef(onSearch);
  useEffect(() => {
    onSearchRef.current = onSearch;
  }, [onSearch]);

  const safeOptions = options.filter(Boolean) as MultiSelectOption[];

  // When onSearch is provided, options come from the server (already filtered) — merge in
  // whatever's currently selected so previously-picked tags/checkboxes stay visible even if
  // they've scrolled out of the latest search result page.
  const displayOptions = onSearch
    ? (() => {
        const merged = new Map<string | number, MultiSelectOption>();
        for (const opt of asyncOptions) merged.set(opt.value, opt);
        for (const opt of [...safeOptions, ...(allLoaded ?? [])]) {
          if (value.includes(opt.value) && !merged.has(opt.value)) merged.set(opt.value, opt);
        }
        return Array.from(merged.values());
      })()
    : safeOptions;

  const filteredOptions = enableSearch && !onSearch
    ? displayOptions.filter((opt) =>
      opt.label.toLowerCase().includes(localQuery.toLowerCase())
    )
    : displayOptions;

  // Debounced async search
  useEffect(() => {
    if (!onSearch || !isOpen) return;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (searchQuery.length < minSearchLength) {
      setAsyncOptions([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);

    debounceTimerRef.current = setTimeout(async () => {
      try {
        const results = await onSearchRef.current!(searchQuery);
        setAsyncOptions(results);
      } catch (error) {
        console.error('Search failed:', error);
        setAsyncOptions([]);
      } finally {
        setIsSearching(false);
      }
    }, debounceMs);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onSearch intentionally excluded, see onSearchRef above
  }, [searchQuery, debounceMs, minSearchLength, isOpen]);

  const selectedOptions = displayOptions.filter((opt) => value.includes(opt.value));
  const visibleTags = selectedOptions.slice(0, maxVisibleTags);
  const remainingCount = selectedOptions.length - maxVisibleTags;
  const remainingOptions = selectedOptions.slice(maxVisibleTags);

  // Calculate dropdown position
  const updatePosition = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const spaceBelow = viewportHeight - rect.bottom;
      const spaceAbove = rect.top;
      const dropdownHeight = Math.min(maxVisibleRows * rowHeight + 100, 400); // Estimate dropdown height

      // Show above if not enough space below and more space above
      const showAbove = spaceBelow < dropdownHeight && spaceAbove > spaceBelow;

      setPosition({
        top: showAbove ? rect.top - 4 : rect.bottom + 4,
        left: rect.left,
        width: rect.width,
        showAbove,
      });
    }
  };

  // Handle open/close
  const handleOpen = () => {
    if (disabled) return;
    updatePosition();
    setIsOpen(true);
    setSearchQuery("");
    setFocusedIndex(-1);
  };

  const handleClose = () => {
    setIsOpen(false);
    setSearchQuery("");
    setFocusedIndex(-1);
  };

  const handleToggleOption = (optionValue: string | number) => {
    if (disabled) return;
    if (value.includes(optionValue)) {
      onChange(value.filter(v => v !== optionValue));
    } else {
      onChange([...value, optionValue]);
    }
  };

  const handleRemoveTag = (optionValue: string | number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    onChange(value.filter(v => v !== optionValue));
  };

  const handleClearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    onChange([]);
  };

  // "Select all" / "Deselect all" act on ALL the data, not on what is listed or searched now. With the options given to the component that is every option; with a search that asks the server the
  // component does not hold the data, so the caller gives `onLoadAll` (every record), and without it the button is not offered (a part of the data must not look like all of it).
  const canSelectAll = !onSearch || !!onLoadAll;
  const universe = onSearch ? allLoaded : safeOptions;
  const isAllSelected = !!universe && universe.length > 0 && universe.every(opt => value.includes(opt.value));
  const handleSelectAll = async () => {
    if (disabled || loadingAll) return;
    if (isAllSelected && universe) {
      onChange(value.filter(v => !universe.some(opt => opt.value === v)));
      return;
    }
    let all = universe ?? [];
    if (onSearch && onLoadAll) {
      setLoadingAll(true);
      try {
        all = await onLoadAll();
        setAllLoaded(all);
      } catch (error) {
        console.error('Loading all the options failed:', error);
        return;
      } finally {
        setLoadingAll(false);
      }
    }
    onChange([...value, ...all.map(opt => opt.value).filter(v => !value.includes(v))]);
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('select-open', { detail: { id: selectId } }));
        handleOpen();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setFocusedIndex(prev =>
          prev < filteredOptions.length - 1 ? prev + 1 : prev
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setFocusedIndex(prev => prev > 0 ? prev - 1 : prev);
        break;
      case 'Home':
        e.preventDefault();
        setFocusedIndex(0);
        break;
      case 'End':
        e.preventDefault();
        setFocusedIndex(filteredOptions.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < filteredOptions.length) {
          handleToggleOption(filteredOptions[focusedIndex].value);
        }
        break;
      case 'Escape':
        e.preventDefault();
        handleClose();
        triggerRef.current?.focus();
        break;
      case 'Tab':
        handleClose();
        break;
    }
  };

  // Scroll focused option into view
  useEffect(() => {
    if (focusedIndex >= 0 && optionRefs.current[focusedIndex]) {
      optionRefs.current[focusedIndex]?.scrollIntoView({
        block: 'nearest',
        behavior: preferredScrollBehavior()
      });
    }
  }, [focusedIndex]);

  // Close on click outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      handleClose();
    };

    // Delay to avoid catching the opening click
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 10);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Focus search input when opened
  useEffect(() => {
    if (isOpen && enableSearch && searchInputRef.current) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen, enableSearch]);

  // Update position on scroll/resize
  useEffect(() => {
    if (!isOpen) return;

    const handleScrollOrResize = () => {
      updatePosition();
    };

    return observeOverlayPosition(() => triggerRef.current, handleScrollOrResize);
  }, [isOpen]);

  // Close other dropdowns
  useEffect(() => {
    const handleCloseOthers = (e: CustomEvent<{ id: string }>) => {
      if (e.detail.id !== selectId && isOpen) {
        handleClose();
      }
    };
    window.addEventListener('select-open' as any, handleCloseOthers);
    return () => window.removeEventListener('select-open' as any, handleCloseOthers);
  }, [selectId, isOpen]);

  const handleTriggerClick = () => {
    if (disabled) return;
    if (isOpen) {
      handleClose();
    } else {
      window.dispatchEvent(new CustomEvent('select-open', { detail: { id: selectId } }));
      handleOpen();
    }
  };

  const searchHeight = enableSearch ? 62 : 0;
  const footerHeight = 56;
  const dropdownMaxHeight = maxVisibleRows * rowHeight + searchHeight + footerHeight + 10;

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      {label && (
        <label htmlFor={`${selectId}-trigger`} className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize">
          {label}
        </label>
      )}

      {/* Trigger */}
      <div
        ref={triggerRef}
        id={`${selectId}-trigger`}
        role="combobox"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={`${selectId}-listbox`}
        aria-activedescendant={isOpen && focusedIndex >= 0 ? `${selectId}-opt-${focusedIndex}` : undefined}
        aria-disabled={disabled || undefined}
        onClick={handleTriggerClick}
        onKeyDown={handleKeyDown}
        className={cn(
          "flex w-full items-center justify-between rounded-lg border bg-white px-3 text-sm transition-colors focus:outline-none",
          "h-9",
          disabled
            ? CONTROL_STATE_CLASSES.readonlyContainer
            : isOpen
              ? "border-emerald-500 ring-1 ring-emerald-500"
              : "border-slate-200 hover:border-slate-300 focus-visible:ring-1 focus-visible:ring-emerald-500 focus-visible:border-emerald-500",
          triggerClassName
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
          {selectedOptions.length === 0 ? (
            <span className="text-slate-400 text-left truncate">{placeholder}</span>
          ) : (
            <>
              {visibleTags.map((option) => (
                <span
                  key={option.value}
                  className={cn(
                    "inline-flex min-w-0 max-w-full shrink items-center gap-1 rounded-xl py-0 pl-1.5 pr-0.5 text-[10px]",
                    disabled
                      ? "bg-slate-100 text-slate-600 border border-slate-200"
                      : "bg-emerald-50 text-emerald-700 border border-emerald-100"
                  )}
                >
                  <span className="truncate">{displayText(option.label)}</span>
                  <button
                    type="button"
                    onClick={(e) => handleRemoveTag(option.value, e)}
                    className={cn(
                      "rounded-md p-0.5 flex items-center justify-center transition-colors",
                      disabled
                        ? "hover:bg-slate-200/70 text-slate-500"
                        : "hover:bg-emerald-200/50"
                    )}
                    aria-label={__ariaTrFormat("Remove {v1}", { v1: displayText(option.label) })}
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </>
          )}
        </div>
        <div className="ml-1 flex shrink-0 items-center gap-1.5">
          {remainingCount > 0 && (
            <Popover
              title={tr("Selected")}
              placement="top"
              triggerAriaLabel={trFormat("View {count} more selected items", { count: remainingCount })}
              trigger={<span className="text-[10px] font-medium">+{remainingCount}</span>}
              triggerClassName="inline-flex items-center rounded-lg bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-slate-500 hover:bg-slate-200"
              contentClassName="min-w-[180px] max-w-[280px]"
              content={
                <div className="space-y-0.5">
                  {remainingOptions.map(opt => (
                    <div key={opt.value} className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-slate-50">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                      <span className="truncate pr-2 text-xs font-medium text-slate-700">{displayText(opt.label)}</span>
                    </div>
                  ))}
                </div>
              }
            />
          )}

          {selectedOptions.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              aria-label={tr("Clear all selections")}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-slate-400 transition-transform",
              isOpen && "rotate-180"
            )}
          />
        </div>
      </div>

      {/* Dropdown */}
      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
              ref={dropdownRef}
              className="fixed overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_20px_60px_rgba(15,23,42,0.14)]"
              role="listbox"
              aria-multiselectable="true"
              id={`${selectId}-listbox`}
              onKeyDown={handleKeyDown}
              initial={{ opacity: 0, y: position.showAbove ? 10 : -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: position.showAbove ? 10 : -10, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.85 }}
              style={{
                top: position.showAbove ? 'auto' : position.top,
                bottom: position.showAbove ? `${window.innerHeight - position.top}px` : 'auto',
                left: position.left,
                width: position.width,
                zIndex: 50,
                maxHeight: dropdownMaxHeight,
                transformOrigin: position.showAbove ? 'bottom center' : 'top center',
              }}
            >
              {/* Search */}
              {enableSearch && (
                <div className="border-b border-slate-200 bg-slate-50 px-3 py-2.5">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={searchPlaceholder}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[16px] outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 sm:text-sm"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                    />
                  </div>
                </div>
              )}

              {/* Options */}
              <div
                className="custom-scrollbar overflow-y-auto overscroll-contain p-2"
                style={{ maxHeight: maxVisibleRows * rowHeight }}
              >
                {isLoading || isSearching ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-2">
                    <InlineLoading size="sm" />
                    <span className="text-sm text-slate-500">
                      {isSearching ? tr("Searching...") : loadingText}
                    </span>
                  </div>
                ) : filteredOptions.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500">
                    {tr("No results found")}
                  </div>
                ) : (
                  <>
                    {/* Options List */}
                    {filteredOptions.map((option, index) => {
                      const isSelected = value.includes(option.value);
                      const isFocused = index === focusedIndex;
                      return (
                        <button
                          key={option.value}
                          ref={el => { optionRefs.current[index] = el; }}
                          id={`${selectId}-opt-${index}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleToggleOption(option.value)}
                          className={cn(
                            "mb-0.5 flex w-full items-center gap-1.5 rounded-lg px-2.5 text-sm transition-colors last:mb-0",
                            "min-h-[44px] sm:min-h-[36px] hover:bg-slate-100 active:bg-slate-200/70",
                            isSelected && "bg-emerald-50 text-emerald-700",
                            isFocused && "bg-slate-100 ring-1 ring-inset ring-slate-300"
                          )}
                          style={window.innerWidth >= 640 ? { height: rowHeight } : undefined}
                        >
                          <Checkbox checked={isSelected} className="min-h-0 shrink-0 pointer-events-none" />
                          {option.icon && <span className="shrink-0 text-slate-500">{option.icon}</span>}
                          <span className="flex-1 text-left font-medium text-slate-700">{displayText(option.label)}</span>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClearAll}
                  disabled={value.length === 0}
                  className="h-8 px-3"
                >
                  {tr("Reset")}
                </Button>

                {canSelectAll && (
                  <Button
                    type="button"
                    variant={isAllSelected ? 'outline-emerald' : 'default'}
                    size="sm"
                    onClick={() => void handleSelectAll()}
                    disabled={loadingAll || (!onSearch && safeOptions.length === 0)}
                    className="h-8 px-3"
                  >
                    {loadingAll ? tr("Loading…") : isAllSelected ? tr("Deselect all") : tr("Select all")}
                  </Button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
};
