import { trFormat as __ariaTrFormat } from "@/i18n";
import React from 'react';
import { AnimatePresence, Reorder, motion, useDragControls } from 'framer-motion';
import { ArrowDown, ArrowUp, Film, GripVertical, ImagePlus, RefreshCw, VideoOff } from 'lucide-react';
import { IconAlertTriangle, IconChevronDown, IconTrash } from '@tabler/icons-react';
import { EXPAND_CONTENT_MOTION, useExpandTransition } from '@/components/ui/table/expandMotion';
import { Button } from '@/components/ui/button/Button';
import { useToast } from '@/components/ui/toast/Toast';
import { adminSlideVideo, LOGIN_CAROUSEL_LIMITS, LOGIN_CAROUSEL_TRANSITIONS, slideTexts, uploadSlideVideo, type LoginCarouselConfig, type LoginCarouselSlide, type LoginCarouselTransition, type LoginPanelSide, type LoginSplitFrame } from '@/api/branding';
import { Select } from '@/components/ui/select/Select';
import { Slider } from '@/components/ui/slider/Slider';
import { TabNav } from '@/components/ui/tabs/TabNav';
import { readSlideImage, readVideoFirstFrame, SLIDE_MAX_UPLOAD, SLIDE_VIDEO_EXTENSIONS, SLIDE_VIDEO_MAX_UPLOAD } from './readSlideImage';
import { rememberSlideVideo } from '@/components/auth/LoginCarousel';
import { LoginScreenPreview } from './LoginScreenPreview';
import { tr, trFormat, useLanguage } from "@/i18n";

/** Line breaks and tabs become one space: the texts of a slide are single lines. */
const SINGLE_LINE = /[\r\n\t]+/g;

interface LoginCarouselEditorProps {
  value?: LoginCarouselConfig | null;
  onChange: (value: LoginCarouselConfig | null) => void;
  /** The logo of the system, drawn in the preview. */
  logo?: string;
  /** Where the picture panel stands, so the preview shows it there. */
  panelSide?: LoginPanelSide;
  /** Full window or card, so the preview shows the frame chosen. */
  splitFrame?: LoginSplitFrame;
}

const fieldClass = 'w-full px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500';
const { maxSlides, minSeconds, maxSeconds, defaultSeconds, maxTitle, maxSubtitle, maxLabel } = LOGIN_CAROUSEL_LIMITS;
/** English uses the plain fields (title, subtitle, label), Vietnamese the *Vi fields. */
const LANGUAGES = [{ id: 'en', suffix: '', name: 'English' }, { id: 'vi', suffix: 'Vi', name: 'Tiếng Việt' }] as const;
/** The labels of the transition styles; the values are the machine values the server checks. */
const TRANSITION_LABELS: Record<LoginCarouselTransition, string> = {
  KEN_BURNS: 'Fade with slow zoom',
  FADE: 'Fade',
  SLIDE: 'Slide sideways',
  ZOOM: 'Zoom in',
};

let nextId = 0;
const newId = () => `slide-${(nextId += 1)}`;

interface SlideRowProps {
  id: string;
  index: number;
  count: number;
  slide: LoginCarouselSlide;
  busy: boolean;
  collapsed: boolean;
  onToggle: () => void;
  onPatch: (change: Partial<LoginCarouselSlide>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  onReplace: () => void;
  /** The video of this slide is being optimized by the server. */
  processing: boolean;
  onVideo: () => void;
  onRemoveVideo: () => void;
}

/**
 * One slide of the list, drawn as the questions of the Training Test Library: a card whose header (chevron, "Slide n" and, when closed, a short summary)
 * opens and closes the body with the same motion (EXPAND_CONTENT_MOTION, useExpandTransition). It is dragged by its handle, so the fields and the buttons
 * keep working as usual.
 */
const SlideRow: React.FC<SlideRowProps> = ({ id, index, count, slide, busy, collapsed, onToggle, onPatch, onMove, onRemove, onReplace, processing, onVideo, onRemoveVideo }) => {
  const controls = useDragControls();
  const expandTransition = useExpandTransition();
  const { language: screenLanguage } = useLanguage();
  const [language, setLanguage] = React.useState<'en' | 'vi'>('en');
  const missing = LANGUAGES.filter((l) => !String(slide[l.suffix ? 'titleVi' : 'title'] ?? '').trim());
  const summary = slideTexts(slide, screenLanguage);
  const bodyId = `login-slide-body-${id}`;
  return (
    <Reorder.Item
      as="li"
      value={id}
      dragListener={false}
      dragControls={controls}
      whileDrag={{ scale: 1.01, boxShadow: '0 10px 30px rgba(15,23,42,0.15)' }}
      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5"
      aria-label={trFormat("Slide {number}", { number: index + 1 })}
    >
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <IconChevronDown
            className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-[400ms] ease-[cubic-bezier(0.4,0,0.2,1)] ${collapsed ? "-rotate-90" : ""}`}
          />
          <h4 className="shrink-0 text-sm font-semibold text-slate-900">{trFormat("Slide {number}", { number: index + 1 })}</h4>
          {collapsed && (
            <span className="flex min-w-0 flex-1 items-center gap-2 text-xs text-slate-500">
              <span className="relative shrink-0">
                <img src={slide.image} alt="" draggable={false} className="h-7 w-10 rounded object-cover" />
                {slide.video && <Film className="absolute bottom-0.5 right-0.5 h-3 w-3 text-white drop-shadow" aria-label={tr("Video")} />}
              </span>
              {summary.label && <span className="hidden shrink-0 sm:inline">{summary.label} ·</span>}
              <span className={`truncate ${summary.title ? "text-slate-700" : "italic"}`}>{summary.title || tr("No text yet")}</span>
              {missing.length > 0 && (
                <IconAlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-label={tr("Not filled in yet")} />
              )}
            </span>
          )}
        </button>
        {!collapsed && (
          <div className="order-last basis-full sm:order-none sm:mr-1 sm:basis-auto">
            {/* the texts in the two languages of the application, one language at a time (as the wording of a notification); the sign-in screen shows the
                language the person chose, and an empty one shows the other. A dot on a language says its title is still empty. */}
            <TabNav
              tabs={LANGUAGES.map((l) => ({ id: l.id, label: l.name, dot: missing.includes(l), dotLabel: tr("Not filled in yet") }))}
              activeTab={language}
              onChange={(next) => setLanguage(next as 'en' | 'vi')}
              variant="pill"
              ariaLabel={__ariaTrFormat("Language of the texts of slide {v1}", { v1: index + 1 })}
              className="w-full sm:w-56"
            />
          </div>
        )}
        <div className="flex shrink-0 items-center gap-1">
          {count > 1 && (
            <button
              type="button"
              aria-label={__ariaTrFormat("Drag slide {v1} to change its place", { v1: index + 1 })}
              title={tr("Drag to change the order")}
              onPointerDown={(event) => controls.start(event)}
              className="flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <Button type="button" size="sm" variant="destructive" onClick={onRemove}>
            <IconTrash className="mr-1 h-4 w-4" aria-hidden="true" />
            {tr("Remove")}
          </Button>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div key="body" {...EXPAND_CONTENT_MOTION} transition={expandTransition} className="-mx-1.5 -mb-1.5 overflow-hidden px-1.5 pb-1.5">
            <div id={bodyId} className="flex flex-col gap-3 pt-3 sm:flex-row">
              <div className="relative w-full shrink-0 self-start overflow-hidden rounded-lg bg-slate-100 sm:w-44">
                <img src={slide.image} alt={`Slide ${index + 1}`} draggable={false} className="aspect-[4/3] w-full object-cover" />
                {slide.video && (
                  <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-2xs font-medium text-white">
                    <Film className="h-3 w-3" aria-hidden="true" />{tr("Video")}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                {(() => {
                  const suffix = language === 'vi' ? 'Vi' : '';
                  const key = (field: 'label' | 'title' | 'subtitle') => (suffix ? `${field}${suffix}` : field) as keyof LoginCarouselSlide;
                  const read = (field: 'label' | 'title' | 'subtitle') => String(slide[key(field)] ?? '');
                  const write = (field: 'label' | 'title' | 'subtitle', text: string, max: number) => onPatch({ [key(field)]: text.replace(SINGLE_LINE, ' ').slice(0, max) });
                  const fid = (field: string) => `login-slide-${field}${suffix ? '-vi' : ''}-${id}`;
                  return (
                    <div key={language} className="space-y-2">
                      <div>
                        <label htmlFor={fid('label')} className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Label")}</label>
                        <input id={fid('label')} type="text" value={read('label')} maxLength={maxLabel} onChange={(e) => write('label', e.target.value, maxLabel)}
                          className={`${fieldClass} h-9`} placeholder={tr("For example: Document Control")} />
                      </div>
                      <div>
                        <label htmlFor={fid('title')} className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Title")}</label>
                        <input id={fid('title')} type="text" value={read('title')} maxLength={maxTitle} onChange={(e) => write('title', e.target.value, maxTitle)}
                          className={`${fieldClass} h-9`} placeholder={tr("Keep your quality processes under control.")} />
                      </div>
                      <div>
                        <label htmlFor={fid('subtitle')} className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5 capitalize">{tr("Subtitle")}</label>
                        <textarea id={fid('subtitle')} value={read('subtitle')} maxLength={maxSubtitle} rows={3} onChange={(e) => write('subtitle', e.target.value, maxSubtitle)}
                          className={`${fieldClass} resize-none py-2`} placeholder={tr("One short sentence under the title.")} />
                        <p className="mt-0.5 text-right text-2xs tabular-nums text-slate-400">{read('label').length}/{maxLabel} · {read('title').length}/{maxTitle} · {read('subtitle').length}/{maxSubtitle}</p>
                      </div>
                    </div>
                  );
                })()}
                <div className="flex flex-wrap items-center gap-2">
                  {!slide.video && (
                    <Button type="button" size="sm" variant="outline-emerald" disabled={busy} onClick={onReplace}>
                      <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      {tr("Change picture")}
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="outline-emerald" disabled={busy && !processing} loading={processing} loadingText={tr("Processing video...")} onClick={onVideo}>
                    <Film className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    {slide.video ? tr("Change video") : tr("Add video")}
                  </Button>
                  {slide.video && (
                    <Button type="button" size="sm" variant="outline-emerald" disabled={busy} onClick={onRemoveVideo}>
                      <VideoOff className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      {tr("Remove video")}
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="ghost" aria-label={__ariaTrFormat("Move slide {v1} up", { v1: index + 1 })} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp className="h-4 w-4" aria-hidden="true" /></Button>
                  <Button type="button" size="sm" variant="ghost" aria-label={__ariaTrFormat("Move slide {v1} down", { v1: index + 1 })} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown className="h-4 w-4" aria-hidden="true" /></Button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Reorder.Item>
  );
};

/**
 * The pictures, titles, subtitles and speed of the right-hand panel of the Split sign-in screen. Every slide has a picture from the moment it exists
 * (the picture is what the slide is made of), so the list can always be saved. With no slides the sign-in screen draws its product preview. Beside the list
 * the sign-in screen is drawn as it would be with the slides as they are now, saved or not. The slides are put in order by dragging a handle, or with the arrows.
 */
export const LoginCarouselEditor: React.FC<LoginCarouselEditorProps> = ({ value, onChange, logo, panelSide, splitFrame }) => {
  const { showToast } = useToast();
  const slides = value?.slides ?? [];
  const seconds = value?.intervalSeconds ?? defaultSeconds;
  const transition: LoginCarouselTransition = value?.transition ?? 'KEN_BURNS';
  const addInput = React.useRef<HTMLInputElement>(null);
  const replaceInput = React.useRef<HTMLInputElement>(null);
  const replaceIndex = React.useRef(0);
  const [busy, setBusy] = React.useState(false);
  const videoInput = React.useRef<HTMLInputElement>(null);
  // the slide whose video is being optimized (-1: a new slide)
  const videoIndex = React.useRef(-1);
  const [processing, setProcessing] = React.useState<number>();
  // the slides that are closed, by their stable id (all open at first, as the questions of a test)
  const [collapsed, setCollapsed] = React.useState<Set<string>>(() => new Set());
  const toggle = (id: string) => setCollapsed((now) => { const next = new Set(now); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  // a stable id for each slide, so a slide keeps its place in the list (and its focus) while the list is reordered
  const ids = React.useRef<string[]>([]);
  if (ids.current.length !== slides.length) ids.current = slides.map((_, i) => ids.current[i] ?? newId());

  const commit = (nextSlides: LoginCarouselSlide[], nextSeconds = seconds, nextTransition = transition) =>
    onChange(nextSlides.length === 0 ? null : { intervalSeconds: nextSeconds, transition: nextTransition, slides: nextSlides });
  const patch = (index: number, change: Partial<LoginCarouselSlide>) => commit(slides.map((slide, i) => (i === index ? { ...slide, ...change } : slide)));
  const reorder = (order: string[]) => {
    const previous = ids.current;
    ids.current = order;
    commit(order.map((id) => slides[previous.indexOf(id)]));
  };
  const move = (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= slides.length) return;
    const order = ids.current.slice();
    [order[index], order[target]] = [order[target], order[index]];
    reorder(order);
  };
  const remove = (index: number) => {
    ids.current = ids.current.filter((_, i) => i !== index);
    commit(slides.filter((_, i) => i !== index));
  };

  const pick = async (file: File | undefined, apply: (image: string) => void) => {
    if (!file) return;
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.type === 'image/gif') {
      showToast({ type: 'error', title: tr('Invalid file'), message: 'Choose a PNG, JPG or WebP picture.' });
      return;
    }
    if (file.size > SLIDE_MAX_UPLOAD) {
      showToast({ type: 'error', title: tr('File too large'), message: `The picture must be smaller than ${Math.round(SLIDE_MAX_UPLOAD / 1024 / 1024)} MB.` });
      return;
    }
    setBusy(true);
    try {
      apply(await readSlideImage(file));
    } catch {
      showToast({ type: 'error', title: tr('Picture not used'), message: 'The picture could not be read or made small enough. Try another one.' });
    } finally {
      setBusy(false);
    }
  };

  /**
   * A video is sent to the server, which optimizes it (H.264 at constant quality, no sound, at most 1920 pixels); its first frame becomes the picture of the
   * slide, drawn at once on the sign-in screen while the video loads. index -1 adds a new slide.
   */
  const pickVideo = async (file: File | undefined, index: number) => {
    if (!file) return;
    if (!SLIDE_VIDEO_EXTENSIONS.test(file.name)) {
      showToast({ type: 'error', title: tr('Invalid file'), message: tr('Choose an MP4, MOV, M4V, 3GP, WebM, MKV, AVI, WMV, FLV, MPG, TS or OGV video.') });
      return;
    }
    if (file.size > SLIDE_VIDEO_MAX_UPLOAD) {
      showToast({ type: 'error', title: tr('File too large'), message: tr('The video must be smaller than 30 MB.') });
      return;
    }
    setBusy(true);
    setProcessing(index);
    try {
      const video = await uploadSlideVideo(file);
      const blob = await adminSlideVideo(video);
      const image = await readVideoFirstFrame(blob);
      rememberSlideVideo(video, blob);
      if (index < 0) {
        ids.current = [...ids.current, newId()];
        commit([...slides, { title: '', subtitle: '', image, video }]);
      } else {
        patch(index, { image, video });
      }
      showToast({ type: 'success', title: tr('Success'), message: trFormat('The video was optimized ({size} MB). It plays on the sign-in screen once you save.', { size: (blob.size / 1024 / 1024).toFixed(1) }) });
    } catch {
      showToast({ type: 'error', title: tr('Video not used'), message: tr('The video could not be processed. It must be at most 30 seconds long and stay under 12 MB once optimized; try a shorter or smaller video.') });
    } finally {
      setBusy(false);
      setProcessing(undefined);
    }
  };

  return (
    <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,540px)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-800">{tr("Right-hand panel slides")}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {trFormat("Pictures or videos with a title and a subtitle that change by themselves on the sign-in screens. Up to {count} slides. PNG, JPG or WebP pictures are reduced to fit automatically; videos (up to 30 MB and 30 seconds) are optimized without visible loss of quality and play without sound. With no slides the screen shows the product preview.", { count: maxSlides })}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {slides.length > 1 && (
              <Button type="button" size="sm" variant="outline-emerald" className="whitespace-nowrap"
                onClick={() => setCollapsed(collapsed.size < slides.length ? new Set(ids.current) : new Set())}>
                {collapsed.size < slides.length ? tr("Collapse all") : tr("Expand all")}
              </Button>
            )}
            <Button type="button" size="sm" variant="outline-emerald" disabled={busy || slides.length >= maxSlides} onClick={() => addInput.current?.click()}>
              <ImagePlus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {tr("Add slide")}
            </Button>
            <Button type="button" size="sm" variant="outline-emerald" disabled={(busy && processing !== -1) || slides.length >= maxSlides} loading={processing === -1} loadingText={tr("Processing video...")}
              onClick={() => { videoIndex.current = -1; videoInput.current?.click(); }}>
              <Film className="mr-1.5 h-4 w-4" aria-hidden="true" />
              {tr("Add video slide")}
            </Button>
          </div>
        </div>

        <input
          ref={addInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = '';
            void pick(file, (image) => {
              ids.current = [...ids.current, newId()];
              commit([...slides, { title: '', subtitle: '', image }]);
            });
          }}
        />
        <input
          ref={videoInput}
          type="file"
          aria-label={tr("Slide video")}
          accept=".mp4,.mov,.m4v,.3gp,.webm,.mkv,.avi,.wmv,.asf,.flv,.mpg,.mpeg,.ts,.mts,.ogv,.ogg,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = '';
            void pickVideo(file, videoIndex.current);
          }}
        />
        <input
          ref={replaceInput}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = '';
            const index = replaceIndex.current;
            void pick(file, (image) => patch(index, { image }));
          }}
        />

        {/* the speed and the transition side by side */}
        <div className="mt-4 grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-2">
          <div className="min-w-0">
            <div className="flex items-center justify-between">
              <span id="login-carousel-seconds-label" className="text-xs sm:text-sm font-medium text-slate-700">{tr("Time per slide")}</span>
              <span className="text-sm font-medium text-slate-800">{seconds} {tr("s")}</span>
            </div>
            {/* the animated slider of Animate UI (React Aria), shared by the other settings screens */}
            <Slider
              id="login-carousel-seconds"
              label={tr("Time per slide")}
              min={minSeconds}
              max={maxSeconds}
              value={seconds}
              disabled={slides.length < 2}
              onChange={(value) => commit(slides, value)}
              className="mt-0.5"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              {slides.length < 2
                ? tr("Add a second slide to set the speed.")
                : tr("Each slide stays {seconds} seconds ({min} to {max}). It rests while someone points at it.")
                    .replace("{seconds}", String(seconds)).replace("{min}", String(minSeconds)).replace("{max}", String(maxSeconds))}
            </p>
          </div>
          <div className="min-w-0">
            <Select
              label={tr("Slide transition")}
              value={transition}
              enableSearch={false}
              disabled={slides.length < 2}
              onChange={(val) => commit(slides, seconds, val as LoginCarouselTransition)}
              options={LOGIN_CAROUSEL_TRANSITIONS.map((t) => ({ label: tr(TRANSITION_LABELS[t]), value: t }))}
            />
            <p className="mt-1.5 text-xs text-slate-500">{slides.length < 2 ? tr("Add a second slide to choose how the slides change.") : tr("The preview shows the transition you choose. With \"reduce motion\" on, the slides only fade.")}</p>
          </div>
        </div>

        {slides.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
            {tr("No slides yet. Use “Add slide” to choose the first picture.")}
          </div>
        ) : (
          <Reorder.Group as="ol" axis="y" values={ids.current} onReorder={reorder} className="mt-4 space-y-3">
            {ids.current.map((id, index) => (
              <SlideRow
                key={id}
                id={id}
                index={index}
                count={slides.length}
                slide={slides[index]}
                busy={busy}
                collapsed={collapsed.has(id)}
                onToggle={() => toggle(id)}
                onPatch={(change) => patch(index, change)}
                onMove={(by) => move(index, by)}
                onRemove={() => remove(index)}
                onReplace={() => { replaceIndex.current = index; replaceInput.current?.click(); }}
                processing={processing === index}
                onVideo={() => { videoIndex.current = index; videoInput.current?.click(); }}
                onRemoveVideo={() => patch(index, { video: undefined })}
              />
            ))}
          </Reorder.Group>
        )}
      </div>

      <div className="min-w-0">
        <div className="xl:sticky xl:top-4">
          <p className="mb-2 text-sm font-semibold text-slate-800">{tr("Preview")}</p>
          <LoginScreenPreview carousel={value} logo={logo} panelSide={panelSide} splitFrame={splitFrame} />
          <p className="mt-2 text-xs text-slate-500">{tr("The sign-in screen as it is with the slides above, before you save. The slides move at the speed you set.")}</p>
        </div>
      </div>
    </div>
  );
};
