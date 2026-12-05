import { trFormat as __ariaTrFormat } from "@/i18n";
import { observeOverlayPosition } from "@/utils/scroll";
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { CONTROL_STATE_CLASSES } from "@/components/ui/controlState";
import { ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { IconCalendarWeek } from '@tabler/icons-react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '@/components/ui/utils';
import { Button } from '@/components/ui/button/Button';
import { tr } from "@/i18n";

/**
 * DateTimePicker component with calendar interface
 *
 * @example
 * ```tsx
 * <DateTimePicker
 *   label="Effective Date"
 *   value={effectiveDate}
 *   onChange={setEffectiveDate}
 * />
 * ```
 */
export interface DateTimePickerProps {
  /** Label displayed above picker */
  label?: React.ReactNode;
  /** Current date value (dd/MM/yyyy format; also accepts ISO strings) */
  value: string;
  /** Callback when date changes */
  onChange: (value: string) => void;
  /** Placeholder text */
  placeholder?: string;
  /** Disabled state */
  disabled?: boolean;
  /** Show time picker (hours and minutes) */
  showTime?: boolean;
  /** Validation error message shown below the picker */
  error?: string;
  /** Pick a month only: opens on the 12 months, shows MM/yyyy, and gives the first day of the month (01/MM/yyyy). */
  monthOnly?: boolean;
  /** monthOnly: first and last month that can be chosen, as yyyy-MM. */
  minMonth?: string;
  maxMonth?: string;
}

// Pure helper — no component dependencies, stable across renders
function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  // Match DD/MM/YYYY HH:mm or just DD/MM/YYYY
  const dateTimeMatch = dateStr.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2}))?$/);
  if (dateTimeMatch) {
    const [, day, month, year, hours, minutes] = dateTimeMatch;
    const date = new Date(
      parseInt(year),
      parseInt(month) - 1,
      parseInt(day),
      hours ? parseInt(hours) : 0,
      minutes ? parseInt(minutes) : 0
    );
    return isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(dateStr);
  return isNaN(date.getTime()) ? null : date;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  label,
  value,
  onChange,
  placeholder = tr("Select date"),
  disabled = false,
  showTime = false,
  error,
  monthOnly = false,
  minMonth,
  maxMonth,
}) => {
  const pickerIdRef = useRef(`date-time-picker-${Math.random().toString(36).slice(2, 11)}`);
  const pickerId = pickerIdRef.current;
  const [isOpen, setIsOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'calendar' | 'month' | 'year'>('calendar');

  const [selectedDate, setSelectedDate] = useState<Date | null>(() =>
    value ? parseDate(value) : null
  );
  const [viewDate, setViewDate] = useState<Date>(() =>
    value ? parseDate(value) || new Date() : new Date()
  );

  const [hours, setHours] = useState<number>(() => {
    const d = value ? parseDate(value) : null;
    return d ? d.getHours() : 0;
  });
  const [minutes, setMinutes] = useState<number>(() => {
    const d = value ? parseDate(value) : null;
    return d ? d.getMinutes() : 0;
  });

  // Roving tabIndex: which day number has tabIndex=0 in the grid
  const [focusedDay, setFocusedDay] = useState<number>(1);
  // Set to true by arrow-key handler so the next effect imperatively focuses the button
  const shouldFocusDayRef = useRef(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });

  // Live region text for screen reader month/year announcements
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // Refs so the "on open" effect can read current state without stale closure issues
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const viewDateRef = useRef(viewDate);
  viewDateRef.current = viewDate;

  // ── Close sibling dropdowns ──────────────────────────────────────────────────
  useEffect(() => {
    const handleCloseOthers = (event: CustomEvent<{ openId: string }>) => {
      if (event.detail.openId !== pickerId && isOpen) setIsOpen(false);
    };
    window.addEventListener('select-dropdown-open' as any, handleCloseOthers);
    return () => window.removeEventListener('select-dropdown-open' as any, handleCloseOthers);
  }, [pickerId, isOpen]);

  // ── Popover positioning (no rAF — useLayoutEffect runs before paint) ─────────
  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return;
    const updatePosition = (reveal: boolean) => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const { innerWidth: sw, innerHeight: sh } = window;
      const popoverWidth = 280;
      const popoverHeight = popoverRef.current?.offsetHeight || 370;
      // `visibility`, not `opacity` -- framer-motion's own `animate={{ opacity: 1 }}` on the dialog
      // (see the entrance fade below) drives that property directly every frame and would
      // fight/override a plain inline `opacity`, defeating this hide-until-positioned trick.
      const visibility: React.CSSProperties['visibility'] = reveal ? 'visible' : 'hidden';

      // On narrow viewports (mobile/tablet, e.g. inside FilterDrawer) an anchored popover can run
      // off-screen or get clipped by a scrolling ancestor. Center it on the viewport instead, same
      // as DateRangePicker already does.
      if (sw < 1024) {
        setPopoverStyle({
          position: 'fixed',
          zIndex: 9999,
          visibility,
          left: Math.max(16, Math.round((sw - popoverWidth) / 2)),
          top: Math.max(16, Math.round((sh - popoverHeight) / 2)),
          right: 'auto',
          bottom: 'auto',
        });
        return;
      }

      let left = rect.left;
      if (left + popoverWidth > sw - 20) left = sw - popoverWidth - 20;
      if (left < 20) left = 20;
      const spaceBelow = sh - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      const style: React.CSSProperties = { position: 'fixed', zIndex: 9999, visibility, left };
      if (spaceBelow < popoverHeight && spaceAbove > spaceBelow) {
        style.bottom = sh - rect.top + 8;
        style.top = 'auto';
      } else {
        style.top = rect.bottom + 8;
        style.bottom = 'auto';
      }
      setPopoverStyle(style);
    };
    // The popover hasn't committed to the DOM in this same synchronous pass yet, so the first call
    // always falls back to the guessed popoverHeight instead of the real one -- stay hidden for
    // that first, only-estimated pass, and only reveal on the second pass (next frame), once the
    // real height is measurable -- otherwise the popover flashes at the wrong spot for a frame
    // before jumping to the correct one.
    updatePosition(false);
    const raf = requestAnimationFrame(() => updatePosition(true));
    const onReposition = () => updatePosition(true);
    const stopObserving = observeOverlayPosition(() => triggerRef.current, onReposition);
    return () => {
      cancelAnimationFrame(raf);
      stopObserving();
    };
  }, [isOpen, viewMode, viewDate]);

  // ── Focus management: move focus INTO dialog when it opens ───────────────────
  useEffect(() => {
    if (isOpen) {
      // setTimeout so positioning has been applied before focus (avoids scroll jump)
      const id = setTimeout(() => popoverRef.current?.focus(), 0);
      return () => clearTimeout(id);
    }
  }, [isOpen]);

  // ── Click-outside + Escape ───────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        popoverRef.current && !popoverRef.current.contains(e.target as Node) &&
        triggerRef.current && !triggerRef.current.contains(e.target as Node)
      ) setIsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setIsOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // ── Sync external value ──────────────────────────────────────────────────────
  useEffect(() => {
    if (value) {
      const d = parseDate(value);
      if (d) {
        setSelectedDate(d);
        setViewDate(d);
        setHours(d.getHours());
        setMinutes(d.getMinutes());
      }
    } else {
      setSelectedDate(null);
    }
  }, [value]);

  // ── Reset state on open ──────────────────────────────────────────────────────
  useEffect(() => {
    if (isOpen) {
      setViewMode(monthOnly ? 'month' : 'calendar');
      const sd = selectedDateRef.current;
      const vd = viewDateRef.current;
      const sameMY = sd &&
        sd.getMonth() === vd.getMonth() &&
        sd.getFullYear() === vd.getFullYear();
      setFocusedDay(sameMY ? sd!.getDate() : 1);
    }
  }, [isOpen]);

  // ── Screen reader: announce month/year on calendar navigation ────────────────
  useEffect(() => {
    if (isOpen && viewMode === 'calendar') {
      setLiveAnnouncement(`${tr(MONTH_NAMES[viewDate.getMonth()])} ${viewDate.getFullYear()}`);
    }
  }, [viewDate, isOpen, viewMode]);

  // ── Imperatively focus a day button after arrow-key navigation ───────────────
  useEffect(() => {
    if (!shouldFocusDayRef.current) return;
    shouldFocusDayRef.current = false;
    const btn = gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focusedDay}"]`);
    btn?.focus();
  }, [focusedDay, viewDate]);

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const closeAndReturn = () => { setIsOpen(false); triggerRef.current?.focus(); };

  const navigateMonth = (dir: 'prev' | 'next') => {
    setViewDate(d => { const nd = new Date(d); nd.setDate(1); nd.setMonth(nd.getMonth() + (dir === 'next' ? 1 : -1)); return nd; });
    setFocusedDay(1);
  };

  const navigateYearRange = (dir: 'prev' | 'next') => {
    setViewDate(d => { const nd = new Date(d); nd.setFullYear(nd.getFullYear() + (dir === 'next' ? 12 : -12)); return nd; });
  };

  const handleDateClick = (day: number) => {
    const nd = new Date(viewDate); nd.setDate(day);
    setSelectedDate(nd);
    setFocusedDay(day);
  };

  const handleMonthSelect = (monthIndex: number) => {
    setViewDate(d => { const nd = new Date(d); nd.setDate(1); nd.setMonth(monthIndex); return nd; });
    setViewMode('calendar');
  };

  const handleYearSelect = (year: number) => {
    setViewDate(d => { const nd = new Date(d); nd.setFullYear(year); return nd; });
    setViewMode(monthOnly ? 'month' : 'calendar');
  };

  const navigateYear = (dir: 'prev' | 'next') => {
    setViewDate(d => { const nd = new Date(d); nd.setDate(1); nd.setFullYear(nd.getFullYear() + (dir === 'next' ? 1 : -1)); return nd; });
  };

  const monthKey = (year: number, idx: number) => year * 12 + idx;
  const keyOf = (ym?: string) => {
    const m = ym?.match(/^(\d{4})-(\d{2})/);
    return m ? monthKey(parseInt(m[1]), parseInt(m[2]) - 1) : null;
  };
  const isMonthDisabled = (idx: number) => {
    const k = monthKey(viewDate.getFullYear(), idx);
    const lo = keyOf(minMonth);
    const hi = keyOf(maxMonth);
    return (lo !== null && k < lo) || (hi !== null && k > hi);
  };

  const handleMonthOnlySelect = (idx: number) => {
    const year = viewDate.getFullYear();
    setSelectedDate(new Date(year, idx, 1));
    onChange(`01/${String(idx + 1).padStart(2, '0')}/${year}`);
    closeAndReturn();
  };

  const handleApply = () => {
    if (selectedDate) {
      const finalDate = new Date(selectedDate);
      if (showTime) {
        finalDate.setHours(hours);
        finalDate.setMinutes(minutes);
      } else {
        finalDate.setHours(0, 0, 0, 0);
      }

      const day = String(finalDate.getDate()).padStart(2, '0');
      const month = String(finalDate.getMonth() + 1).padStart(2, '0');
      const year = finalDate.getFullYear();

      let formatted = `${day}/${month}/${year}`;
      if (showTime) {
        const hh = String(finalDate.getHours()).padStart(2, '0');
        const mm = String(finalDate.getMinutes()).padStart(2, '0');
        formatted += ` ${hh}:${mm}`;
      }
      onChange(formatted);
    }
    closeAndReturn();
  };

  const handleClear = () => { onChange(''); setSelectedDate(null); closeAndReturn(); };

  // ── Keyboard navigation within the day grid ──────────────────────────────────
  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    let newDay = focusedDay;
    let newViewDate: Date | null = null;

    switch (e.key) {
      case 'ArrowRight':
        e.preventDefault();
        newDay = Math.min(focusedDay + 1, daysInMonth);
        break;
      case 'ArrowLeft':
        e.preventDefault();
        newDay = Math.max(focusedDay - 1, 1);
        break;
      case 'ArrowDown':
        e.preventDefault();
        newDay = Math.min(focusedDay + 7, daysInMonth);
        break;
      case 'ArrowUp':
        e.preventDefault();
        newDay = Math.max(focusedDay - 7, 1);
        break;
      case 'Home':
        e.preventDefault();
        newDay = 1;
        break;
      case 'End':
        e.preventDefault();
        newDay = daysInMonth;
        break;
      case 'PageUp':
        e.preventDefault();
        newViewDate = new Date(year, month - 1, 1);
        newDay = Math.min(focusedDay, new Date(year, month, 0).getDate());
        break;
      case 'PageDown':
        e.preventDefault();
        newViewDate = new Date(year, month + 1, 1);
        newDay = Math.min(focusedDay, new Date(year, month + 2, 0).getDate());
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        handleDateClick(focusedDay);
        return;
      default:
        return;
    }
    shouldFocusDayRef.current = true;
    if (newViewDate) setViewDate(newViewDate);
    setFocusedDay(newDay);
  };

  // ── Sub-views ────────────────────────────────────────────────────────────────
  const renderMonthView = () => (
    <div className="p-3">
      <div className="flex items-center justify-between mb-2 px-1">
        {monthOnly ? (
          <>
            <button
              type="button"
              onClick={() => navigateYear('prev')}
              aria-label={tr("Previous year")}
              className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500 min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <ChevronLeft className="h-4 w-4 block shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('year')}
              aria-label={__ariaTrFormat("Select year, currently {v1}", { v1: viewDate.getFullYear() })}
              className="font-semibold text-slate-900 text-sm hover:bg-slate-100 px-1.5 py-0.5 rounded transition-colors"
              id={`${pickerId}-month-heading`}
            >
              {viewDate.getFullYear()}
            </button>
            <button
              type="button"
              onClick={() => navigateYear('next')}
              aria-label={tr("Next year")}
              className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500 min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <ChevronRight className="h-4 w-4 block shrink-0" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              aria-label={tr("Back to calendar")}
              className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500 min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <ChevronLeft className="h-4 w-4 block shrink-0" />
            </button>
            <span className="font-semibold text-slate-900 text-sm" id={`${pickerId}-month-heading`}>
              {tr("Select Month")}
            </span>
            <div className="w-9" />
          </>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-labelledby={`${pickerId}-month-heading`}>
        {MONTH_NAMES.map((m, idx) => {
          const chosen = monthOnly
            ? !!selectedDate && selectedDate.getMonth() === idx && selectedDate.getFullYear() === viewDate.getFullYear()
            : viewDate.getMonth() === idx;
          return (
            <button
              key={m}
              type="button"
              disabled={monthOnly && isMonthDisabled(idx)}
              onClick={() => (monthOnly ? handleMonthOnlySelect(idx) : handleMonthSelect(idx))}
              aria-label={tr(MONTH_NAMES[idx])}
              aria-pressed={chosen}
              className={cn(
                "h-10 rounded-lg text-xs font-medium hover:bg-slate-100 transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                "disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent",
                chosen ? (monthOnly ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-emerald-50 text-emerald-600") : "text-slate-700"
              )}
            >
              {tr(m)}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderYearView = () => {
    const currentYear = viewDate.getFullYear();
    const startYear = Math.floor(currentYear / 12) * 12;
    const years = Array.from({ length: 12 }, (_, i) => startYear + i);
    return (
      <div className="p-3">
        <div className="flex items-center justify-between mb-2 px-1">
          <button
            type="button"
            onClick={() => navigateYearRange('prev')}
            aria-label={tr("Previous 12 years")}
            className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500 min-w-[36px] min-h-[36px] flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4 block shrink-0" />
          </button>
          <span className="font-semibold text-slate-900 text-sm" id={`${pickerId}-year-heading`}>
            {startYear} – {startYear + 11}
          </span>
          <button
            type="button"
            onClick={() => navigateYearRange('next')}
            aria-label={tr("Next 12 years")}
            className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500 min-w-[36px] min-h-[36px] flex items-center justify-center"
          >
            <ChevronRight className="h-4 w-4 block shrink-0" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-labelledby={`${pickerId}-year-heading`}>
          {years.map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => handleYearSelect(y)}
              aria-pressed={viewDate.getFullYear() === y}
              className={cn(
                "h-10 rounded-lg text-xs font-medium hover:bg-slate-100 transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                viewDate.getFullYear() === y ? "bg-emerald-50 text-emerald-600" : "text-slate-700"
              )}
            >
              {y}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const renderCalendar = () => {
    if (viewMode === 'month') return renderMonthView();
    if (viewMode === 'year') return renderYearView();

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const today = new Date();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startDayOfWeek = new Date(year, month, 1).getDay();

    const cells: React.ReactNode[] = [];
    for (let i = 0; i < startDayOfWeek; i++) {
      cells.push(<div key={`e${i}`} aria-hidden="true" />);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const isSelected = !!(
        selectedDate &&
        selectedDate.getDate() === day &&
        selectedDate.getMonth() === month &&
        selectedDate.getFullYear() === year
      );
      const isToday =
        today.getDate() === day &&
        today.getMonth() === month &&
        today.getFullYear() === year;
      const isFocusTarget = focusedDay === day;
      const fullLabel = `${String(day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`;

      cells.push(
        <button
          key={day}
          type="button"
          data-day={day}
          onClick={() => handleDateClick(day)}
          tabIndex={isFocusTarget ? 0 : -1}
          aria-selected={isSelected}
          aria-label={fullLabel}
          aria-current={isToday ? 'date' : undefined}
          className={cn(
            "h-9 w-9 rounded-full text-xs flex items-center justify-center transition-colors",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1",
            isSelected
              ? 'bg-emerald-600 text-white font-semibold shadow-sm hover:bg-emerald-700'
              : isToday
                ? 'text-emerald-600 font-bold bg-emerald-50 hover:bg-emerald-100'
                : 'text-slate-700 hover:bg-slate-100'
          )}
        >
          {day}
        </button>
      );
    }

    return (
      <div className="p-3">
        <div className="flex items-center justify-between mb-2 px-1">
          <button
            type="button"
            onClick={() => navigateMonth('prev')}
            aria-label={tr("Previous month")}
            className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
          >
            <ChevronLeft className="h-4 w-4 block shrink-0" />
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setViewMode('month')}
              aria-label={__ariaTrFormat("Select month, currently {v1}", { v1: tr(MONTH_NAMES[month]) })}
              className="font-semibold text-slate-900 text-sm hover:bg-slate-100 px-1.5 py-0.5 rounded transition-colors"
            >
              {tr(MONTH_NAMES[month])}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('year')}
              aria-label={__ariaTrFormat("Select year, currently {v1}", { v1: year })}
              className="font-semibold text-slate-900 text-sm hover:bg-slate-100 px-1.5 py-0.5 rounded transition-colors"
            >
              {year}
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigateMonth('next')}
            aria-label={tr("Next month")}
            className="p-1.5 hover:bg-slate-100 rounded-full text-slate-500 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
          >
            <ChevronRight className="h-4 w-4 block shrink-0" />
          </button>
        </div>

        {/* Day-of-week headers */}
        <div className="grid grid-cols-7 mb-1">
          {DAY_NAMES.map((d, i) => (
            <div
              key={i}
              role="columnheader"
              aria-label={tr(DAY_FULL[i])}
              className="h-6 flex items-center justify-center text-xs font-medium text-slate-400"
            >
              {tr(d)}
            </div>
          ))}
        </div>

        {/* Day grid — roving tabIndex + arrow-key navigation */}
        <div
          ref={gridRef}
          role="grid"
          aria-label={`${tr(MONTH_NAMES[month])} ${year}`}
          aria-multiselectable="false"
          className="grid grid-cols-7 gap-y-0.5"
          onKeyDown={handleGridKeyDown}
        >
          {cells}
        </div>
      </div>
    );
  };

  const renderTimePicker = () => {
    if (!showTime || viewMode !== 'calendar') return null;

    const handleHourChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      let val = e.target.value.replace(/\D/g, '').slice(0, 2);
      if (val === '') {
        setHours(0);
        return;
      }
      let h = parseInt(val);
      if (h > 23) h = 23;
      setHours(h);
    };

    const handleMinuteChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      let val = e.target.value.replace(/\D/g, '').slice(0, 2);
      if (val === '') {
        setMinutes(0);
        return;
      }
      let m = parseInt(val);
      if (m > 59) m = 59;
      setMinutes(m);
    };

    return (
      <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/30">
        <div className="flex items-center gap-2">
          {/* Hours Input */}
          <div className="flex-1 relative group">
            <input
              type="text"
              inputMode="numeric"
              maxLength={2}
              value={String(hours).padStart(2, '0')}
              onChange={handleHourChange}
              onFocus={(e) => e.target.select()}
              className="w-full h-9 text-center border border-slate-200 rounded-lg text-sm font-medium text-slate-700 bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-all shadow-sm group-hover:border-slate-300"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 font-bold pointer-events-none uppercase">H</span>
          </div>

          <span className="text-slate-500 font-bold">:</span>

          {/* Minutes Input */}
          <div className="flex-1 relative group">
            <input
              type="text"
              inputMode="numeric"
              maxLength={2}
              value={String(minutes).padStart(2, '0')}
              onChange={handleMinuteChange}
              onFocus={(e) => e.target.select()}
              className="w-full h-9 text-center border border-slate-200 rounded-lg text-sm font-medium text-slate-700 bg-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-all shadow-sm group-hover:border-slate-300"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[9px] text-slate-400 font-bold pointer-events-none uppercase">M</span>
          </div>
        </div>
      </div>
    );
  };

  const formatDisplayValue = () => {
    if (!value) return placeholder;
    const d = parseDate(value);
    if (!d) return placeholder;

    if (monthOnly) return `${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    let formatted = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    if (showTime) {
      formatted += ` ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    return formatted;
  };

  return (
    <div className="relative w-full">
      {/* Visually hidden live region — announces month/year changes to screen readers */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      {label && (
        <label
          htmlFor={`${pickerId}-trigger`}
          className="text-xs sm:text-sm font-medium text-slate-700 mb-1.5 block capitalize"
        >
          {typeof label === "string" && /\*\s*$/.test(label) ? (
            <>
              {label.replace(/\s*\*\s*$/, "")} <span className="text-red-500">*</span>
            </>
          ) : (
            label
          )}
        </label>
      )}

      <button
        ref={triggerRef}
        id={`${pickerId}-trigger`}
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={() => {
          if (disabled) return;
          if (!isOpen) {
            window.dispatchEvent(new CustomEvent('select-dropdown-open', { detail: { openId: pickerId } }));
          }
          setIsOpen(prev => !prev);
        }}
        disabled={disabled}
        className={cn(
          'flex items-center justify-between gap-2 w-full px-3 py-2 h-9 rounded-lg text-sm transition-colors focus:outline-none',
          'border bg-white',
          disabled
            ? CONTROL_STATE_CLASSES.readonlyField
            : isOpen
              ? 'ring-1 ring-emerald-500 border-emerald-500'
              : error
                ? 'border-red-400 hover:border-red-400 focus-visible:ring-1 focus-visible:ring-red-400'
                : 'border-slate-200 hover:border-slate-300 focus-visible:ring-1 focus-visible:ring-emerald-500 focus-visible:border-emerald-500'
        )}
      >
        <div className="flex items-center gap-2 min-w-0 truncate">
          <IconCalendarWeek className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className={cn("truncate", !value ? "text-slate-400" : (disabled ? "text-slate-600" : "text-slate-700"))}>
            {formatDisplayValue()}
          </span>
        </div>
        <ChevronDown className={cn(
          'h-4 w-4 text-slate-400 shrink-0 motion-safe:transition-transform motion-safe:duration-200',
          isOpen && 'rotate-180'
        )} />
      </button>

      {error && (
        <p className="mt-1 text-xs text-red-500">{error}</p>
      )}

      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
              ref={popoverRef}
              role="dialog"
              aria-modal="true"
              aria-label={monthOnly ? tr("Choose month") : tr("Choose date")}
              tabIndex={-1}
              initial={{ opacity: 0, y: popoverStyle.top === 'auto' ? 10 : -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: popoverStyle.top === 'auto' ? 10 : -10, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.85 }}
              style={popoverStyle}
              className="bg-white rounded-xl shadow-[0_20px_60px_rgba(15,23,42,0.14)] border border-slate-200 overflow-hidden flex flex-col w-[280px] max-w-[calc(100vw-2rem)] focus:outline-none"
            >
              {renderCalendar()}
              {renderTimePicker()}

              <div className="border-t border-slate-200 p-2 px-3 bg-slate-50/50">
                <div className="flex items-center justify-between gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleClear}
                    className="text-slate-500 hover:text-slate-700 hover:bg-slate-100"
                  >
                    {tr("Clear")}
                  </Button>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={closeAndReturn}
                    >
                      {tr("Cancel")}
                    </Button>
                    {!monthOnly && (
                      <Button
                        size="sm"
                        onClick={handleApply}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        disabled={!selectedDate}
                      >
                        {tr("Apply")}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
};
