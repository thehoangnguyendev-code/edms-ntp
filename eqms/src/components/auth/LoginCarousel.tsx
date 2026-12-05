import { trFormat as __ariaTrFormat } from "@/i18n";
import React from "react";
import { AnimatePresence, motion, useReducedMotion, type PanInfo, type Variants } from "framer-motion";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { LOGIN_CAROUSEL_LIMITS, publicSlideVideo, slideTexts, type LoginCarouselConfig, type LoginCarouselTransition, type SlideVideoSource } from "@/api/branding";
import { tr, useLanguage } from "@/i18n";

const FADE_SECONDS = 1.1;
const SWIPE_DISTANCE = 60;
const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The videos of the slides, read once per page and kept in memory as object URLs, so that a video slide plays the moment it appears (and again when the
 * carousel comes back to it, or when the screen is drawn again) instead of waiting for the network.
 */
const videoUrls = new Map<string, Promise<string>>();
function loadSlideVideo(id: string, source: SlideVideoSource): Promise<string> {
  let url = videoUrls.get(id);
  if (!url) {
    url = source(id).then((blob) => URL.createObjectURL(blob));
    url.catch(() => videoUrls.delete(id));
    videoUrls.set(id, url);
  }
  return url;
}
/** Keeps a video just uploaded in Configuration, so the preview plays it without reading it again. */
export function rememberSlideVideo(id: string, video: Blob) {
  if (!videoUrls.has(id)) videoUrls.set(id, Promise.resolve(URL.createObjectURL(video)));
}

/**
 * The video of a slide over its first frame. The frame (part of the branding, so already there) shows at once; the video fades in over it only once it is
 * really playing, so the slide never shows an empty or black frame. It starts from the beginning each time the slide comes, plays muted and in a loop, and
 * stops while the slideshow is paused.
 */
const SlideVideo: React.FC<{ url?: string; paused: boolean }> = ({ url, paused }) => {
  const video = React.useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = React.useState(false);
  React.useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (paused) element.pause();
    // an old browser returns nothing from play(); a refused autoplay leaves the first frame on screen
    else void element.play()?.catch(() => undefined);
  }, [paused, url]);
  if (!url) return null;
  return (
    <video
      ref={video}
      src={url}
      muted
      playsInline
      loop
      autoPlay={!paused}
      preload="auto"
      aria-hidden="true"
      disablePictureInPicture
      onPlaying={() => setPlaying(true)}
      className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${playing ? "opacity-100" : "opacity-0"}`}
    />
  );
};

const clampSeconds = (value?: number) => Math.min(LOGIN_CAROUSEL_LIMITS.maxSeconds, Math.max(LOGIN_CAROUSEL_LIMITS.minSeconds, value ?? LOGIN_CAROUSEL_LIMITS.defaultSeconds));

/**
 * How the pictures change, by the style the administrator chose: KEN_BURNS cross-fades while the picture slowly settles (the first behaviour), FADE only
 * cross-fades, SLIDE pushes the picture sideways in the direction of travel, ZOOM brings the next picture in from close up. "Reduce motion" always cross-fades.
 */
export function pictureMotion(transition: LoginCarouselTransition, seconds: number, reduced: boolean): Variants {
  const fade = reduced ? 0.3 : FADE_SECONDS;
  switch (transition) {
    case "FADE":
      return { enter: { opacity: 0 }, show: { opacity: 1, transition: { duration: fade, ease: "easeOut" } }, leave: { opacity: 0, transition: { duration: fade, ease: "easeInOut" } } };
    case "SLIDE":
      return {
        enter: (dir: number) => ({ x: `${100 * dir}%`, opacity: 1 }),
        show: { x: "0%", opacity: 1, transition: { duration: 0.85, ease: EASE } },
        leave: (dir: number) => ({ x: `${-100 * dir}%`, opacity: 1, transition: { duration: 0.85, ease: EASE } }),
      };
    case "ZOOM":
      return {
        enter: { opacity: 0, scale: 1.25 },
        show: { opacity: 1, scale: 1, transition: { duration: 0.9, ease: EASE } },
        leave: { opacity: 0, scale: 0.94, transition: { duration: 0.6, ease: "easeIn" } },
      };
    default:
      return {
        enter: { opacity: 0, scale: 1.12 },
        show: { opacity: 1, scale: 1, transition: { opacity: { duration: fade, ease: "easeOut" }, scale: { duration: seconds + FADE_SECONDS + 1, ease: "linear" } } },
        leave: { opacity: 0, transition: { duration: fade, ease: "easeInOut" } },
      };
  }
}

const glassButton =
  "flex size-10 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition-colors hover:bg-white/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent";

/**
 * The right-hand panel of the Split sign-in screen when the administrator has configured slides: the pictures cross-fade while slowly settling, the
 * title and subtitle rise in after them, and a bar under the slide fills for as long as the slide stays. It rests while the pointer or the keyboard is
 * on it and while the tab is hidden, it can be paused, swiped, or driven with the arrow keys, and with "reduce motion" it only cross-fades.
 */
/** The slide on screen when a sign-in screen closes, so the next one (forgot password, verification code ...) goes on from it instead of starting again. */
let rememberedIndex = 0;

export const LoginCarousel: React.FC<{ carousel: LoginCarouselConfig; videoSource?: SlideVideoSource; rememberSlide?: boolean }> = ({ carousel, videoSource = publicSlideVideo, rememberSlide = false }) => {
  const reduced = useReducedMotion();
  const slides = carousel.slides;
  const count = slides.length;
  const seconds = clampSeconds(carousel.intervalSeconds);
  const transition: LoginCarouselTransition = carousel.transition ?? "KEN_BURNS";
  const { language } = useLanguage();

  const [index, setIndex] = React.useState(() => (rememberSlide && rememberedIndex < count ? rememberedIndex : 0));
  const [direction, setDirection] = React.useState<1 | -1>(1);
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [hidden, setHidden] = React.useState(() => typeof document !== "undefined" && document.hidden);
  const [userPaused, setUserPaused] = React.useState(false);

  // the list can get shorter while the screen is open (the branding is refreshed), so the position never points past the end
  const current = Math.min(index, count - 1);
  React.useEffect(() => { if (rememberSlide) rememberedIndex = current; }, [rememberSlide, current]);

  React.useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // the next picture is fetched before it is needed, so the cross-fade never shows an empty frame
  React.useEffect(() => {
    if (count < 2) return;
    const next = new Image();
    next.src = slides[(current + 1) % count].image;
  }, [current, count, slides]);

  // the videos are read one after the other, the slide on screen first and then the ones that follow it, so each is in memory before its turn;
  // with "reduce motion" no video plays, the slides show their first frame
  const [ready, setReady] = React.useState<Record<string, string>>({});
  const videoKey = slides.map((s) => s.video ?? "").join(",");
  React.useEffect(() => {
    if (reduced) return undefined;
    let cancelled = false;
    const order = slides.map((_, i) => slides[(current + i) % count].video).filter((id): id is string => Boolean(id));
    void (async () => {
      for (const id of order) {
        try {
          const url = await loadSlideVideo(id, videoSource);
          if (cancelled) return;
          setReady((now) => (now[id] === url ? now : { ...now, [id]: url }));
        } catch { /* the slide keeps its first frame */ }
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read again only when the videos change, not on every slide
  }, [videoKey, reduced, videoSource]);

  const go = React.useCallback((target: number, dir?: 1 | -1) => {
    setDirection(dir ?? (target >= current ? 1 : -1));
    setIndex(((target % count) + count) % count);
  }, [count, current]);
  const next = React.useCallback(() => go(current + 1, 1), [go, current]);
  const previous = React.useCallback(() => go(current - 1, -1), [go, current]);

  const resting = hovered || focused || hidden || userPaused;
  const slide = slides[current];
  const text = slideTexts(slide, language);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowRight") { event.preventDefault(); next(); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); previous(); }
  };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x <= -SWIPE_DISTANCE) next();
    else if (info.offset.x >= SWIPE_DISTANCE) previous();
  };

  return (
    <div
      // the panel is the container of its texts: the title and the subtitle widen with a wide panel (Full frame) instead of keeping the width of a narrow one
      className="absolute inset-0 overflow-hidden bg-slate-900 [container-type:inline-size]"
      role="region"
      aria-roledescription="carousel"
      aria-label={tr("Product highlights")}
      tabIndex={0}
      data-login-carousel
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={(event) => { try { if ((event.target as HTMLElement).matches(":focus-visible")) setFocused(true); } catch { setFocused(true); } }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}
      onKeyDown={onKeyDown}
    >
      <style>{"@keyframes eqms-login-carousel-fill{from{transform:scaleX(0)}to{transform:scaleX(1)}}"}</style>

      <AnimatePresence initial={false} custom={direction}>
        <motion.div
          key={current}
          className="absolute inset-0"
          custom={direction}
          variants={pictureMotion(reduced ? "FADE" : transition, seconds, Boolean(reduced))}
          initial="enter"
          animate="show"
          exit="leave"
        >
          <img src={slide.image} alt="" draggable={false} className="absolute inset-0 size-full select-none object-cover" />
          {slide.video && !reduced ? <SlideVideo url={ready[slide.video]} paused={userPaused || hidden} /> : null}
        </motion.div>
      </AnimatePresence>

      {/* the veil keeps white text readable on any picture */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/10" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/25 to-transparent" />

      {/* the small label of the slide (for example the module), in the language of the screen */}
      <AnimatePresence mode="wait" initial={false}>
        {text.label ? (
          <motion.div
            key={`label-${current}`}
            className="pointer-events-none absolute left-[32px] top-[32px] flex items-center gap-2 rounded-full border border-white/20 bg-white/10 py-1.5 pl-2.5 pr-3.5 text-[13px] font-semibold text-white backdrop-blur-md xl:left-[44px] xl:top-[40px] min-[1440px]:left-[56px]"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE, delay: reduced ? 0 : 0.2 } }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            <span aria-hidden="true" className="size-2 rounded-full bg-emerald-300 shadow-[0_0_0_3px_rgba(255,255,255,0.14)]" />
            {text.label}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* a transparent layer takes the swipe, so the picture itself is never dragged */}
      {count > 1 ? (
        <motion.div
          aria-hidden="true"
          className="absolute inset-0 cursor-grab active:cursor-grabbing"
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.12}
          dragSnapToOrigin
          onDragEnd={onDragEnd}
        />
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 px-[32px] pb-[32px] xl:px-[44px] xl:pb-[40px] min-[1440px]:px-[56px]">
        <div className="min-h-[132px] xl:min-h-[148px]" aria-live={resting && count > 1 ? "polite" : "off"} aria-atomic="true">
          <AnimatePresence mode="wait" initial>
            <motion.div
              key={current}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 28 * direction, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: reduced ? 0.2 : 0.7, ease: EASE, delay: reduced ? 0 : 0.15 } }}
              exit={reduced ? { opacity: 0, transition: { duration: 0.15 } } : { opacity: 0, y: -16 * direction, filter: "blur(4px)", transition: { duration: 0.3, ease: "easeIn" } }}
            >
              {text.title ? <h2 className="max-w-[max(500px,62cqw)] text-[26px] font-semibold leading-[1.2] tracking-tight text-white xl:text-[32px] min-[1440px]:text-[36px]">{text.title}</h2> : null}
              {text.subtitle ? <p className="mt-3 max-w-[max(480px,56cqw)] text-[14px] leading-6 text-white/80 xl:text-[15px]">{text.subtitle}</p> : null}
            </motion.div>
          </AnimatePresence>
        </div>

        {count > 1 ? (
          <motion.div
            className="pointer-events-auto mt-6 flex items-center gap-3"
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE, delay: 0.3 }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2" role="group" aria-label={tr("Choose a slide")}>
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => go(i)}
                  aria-label={__ariaTrFormat("Slide {v1} of {v2}", { v1: i + 1, v2: count })}
                  aria-current={i === current ? "true" : undefined}
                  className="group flex h-6 max-w-[64px] flex-1 items-center focus:outline-none"
                >
                  <span className="relative block h-[3px] w-full overflow-hidden rounded-full bg-white/30 transition-[height] group-hover:h-[5px] group-focus-visible:h-[5px] group-focus-visible:ring-2 group-focus-visible:ring-white/80 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-transparent">
                    <span
                      key={`${i}-${i === current ? "a" : "s"}`}
                      className="absolute inset-0 origin-left rounded-full bg-white"
                      style={
                        i === current
                          ? { animation: `eqms-login-carousel-fill ${seconds}s linear forwards`, animationPlayState: resting ? "paused" : "running" }
                          : { transform: i < current ? "scaleX(1)" : "scaleX(0)" }
                      }
                      onAnimationEnd={i === current ? next : undefined}
                    />
                  </span>
                </button>
              ))}
            </div>
            <button type="button" className={glassButton} onClick={() => setUserPaused((v) => !v)} aria-label={userPaused ? tr("Play slideshow") : tr("Pause slideshow")}>
              {userPaused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
            </button>
            <button type="button" className={glassButton} onClick={previous} aria-label={tr("Previous slide")}><ChevronLeft className="size-5" aria-hidden="true" /></button>
            <button type="button" className={glassButton} onClick={next} aria-label={tr("Next slide")}><ChevronRight className="size-5" aria-hidden="true" /></button>
          </motion.div>
        ) : null}
      </div>
    </div>
  );
};
