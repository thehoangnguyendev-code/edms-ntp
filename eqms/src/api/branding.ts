import { api } from '@/lib/api-client';
import type { PageBackground } from '@/config/page-background';
import { config } from "@/config";

/** Shown in the Dashboard top bar when the administrator has not set a header title. */
/** The left footer when the administrator never set one. {year} is replaced by the current year. */
export const DEFAULT_FOOTER_LEFT = '© {year} Ngoc Thien Pharma. All rights reserved.';


/** One slide of the right-hand panel of the Split sign-in screen. The image is a data URL (PNG, JPEG or WebP). */
export interface LoginCarouselSlide {
  /** English texts; the *Vi fields are the Vietnamese ones. An empty text of one language shows the other. */
  title: string;
  subtitle: string;
  /** The small label at the top of the slide (for example the name of the module). */
  label?: string;
  titleVi?: string;
  subtitleVi?: string;
  labelVi?: string;
  /** For a video slide, the first frame of the video: drawn at once while the video loads. */
  image: string;
  /** The id of the video the slide plays (optimized by the server on upload); missing: the slide is the picture. */
  video?: string;
}

/** Reads the video of a slide: the sign-in screen reads the published video, the preview of Configuration the one just uploaded. */
export type SlideVideoSource = (id: string) => Promise<Blob>;

/** The published video of a slide, readable before sign-in only while a saved slide uses it (kept a year by the browser: a video never changes). */
export const publicSlideVideo: SlideVideoSource = async (id) => {
  const response = await fetch(`${config.api.baseURL}/branding/auth-background-video/${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error(`video ${response.status}`);
  return response.blob();
};

/** The video of a slide as Configuration reads it, saved or only uploaded. */
export const adminSlideVideo: SlideVideoSource = async (id) =>
  (await api.get<Blob>(`/settings/system/auth-background-video/${encodeURIComponent(id)}`, { responseType: 'blob' })).data;

/** Uploads a video for a slide; the server optimizes it (H.264, no sound, at most 1920 px, 30 seconds) and returns its id. */
export const uploadSlideVideo = async (file: File): Promise<string> => {
  const body = new FormData();
  body.append('video', file);
  return (await api.post<{ id: string }>('/settings/system/login-slide-video', body, { timeout: 300000 })).data.id;
};

/** Where the picture panel of the Split sign-in screen stands; the form takes the other side. */
export type LoginPanelSide = 'RIGHT' | 'LEFT';

/** How the Split sign-in screen fills the window: FULL (the whole window) or CARD (a rounded card on the page, the first design). */
export type LoginSplitFrame = 'FULL' | 'CARD';

/** How one slide gives way to the next. Machine values, stored and checked by the server. */
export type LoginCarouselTransition = 'KEN_BURNS' | 'FADE' | 'SLIDE' | 'ZOOM';
export const LOGIN_CAROUSEL_TRANSITIONS: readonly LoginCarouselTransition[] = ['KEN_BURNS', 'FADE', 'SLIDE', 'ZOOM'];

export interface LoginCarouselConfig {
  /** Seconds each slide stays (3 to 30). */
  intervalSeconds?: number;
  transition?: LoginCarouselTransition;
  slides: LoginCarouselSlide[];
}

export const LOGIN_CAROUSEL_LIMITS = { maxSlides: 6, minSeconds: 3, maxSeconds: 30, defaultSeconds: 6, maxTitle: 80, maxSubtitle: 200, maxLabel: 40 } as const;

/** The texts of a slide in the language of the screen, falling back to the other language when one is empty. */
export function slideTexts(slide: LoginCarouselSlide, language: string): { label: string; title: string; subtitle: string } {
  const vi = language === 'vi';
  const pick = (en?: string, other?: string) => ((vi ? other : en) || (vi ? en : other) || '').trim();
  return { label: pick(slide.label, slide.labelVi), title: pick(slide.title, slide.titleVi), subtitle: pick(slide.subtitle, slide.subtitleVi) };
}

export interface PublicBranding {
  buttonAppearance?: import('@/config/button-appearance').ButtonAppearance;
  loadingStyle?: import('@/config/loading').LoadingStyle;
  loadingColor?: string;
  compactDesktopFilters?: boolean;
  headerNavigationProgress?: boolean;
  alternatingRecordColors?: boolean;
  alternatingRecordColor?: string;
  /** "#RRGGBB" colours of the text and icons of dropdown menu items; null or missing: built-in colours. */
  menuTextColor?: string | null;
  menuIconColor?: string | null;
  tableColumnDividers?: boolean;
  mainBackground?: PageBackground | null;
  authBackground?: PageBackground | null;
  /** Background of the Knowledge Base explorer: a colour or a gradient. */
  knowledgeBackground?: PageBackground | null;
  /** Machine value: center | top-center | bottom-center | top-right | top-left | bottom-right | bottom-left. */
  toastPosition?: 'center' | 'top-center' | 'bottom-center' | 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
  /** How long a system message stays on screen, in seconds (2 to 60). */
  toastDurationSeconds?: number;
  /** The colour of the border and the time bar of every system message, a six-digit hex colour (blue when nothing was set). */
  toastColor?: string;
  /** How strong the shadow of every system message is, 0 (none) to 100 (40 when nothing was set). */
  toastShadow?: number;
  /** The sign-in screen: CLASSIC (default) or SPLIT (card with a blue product panel). Chosen by the administrator, the same for every user. */
  loginLayout?: 'CLASSIC' | 'SPLIT';
  /** The pictures and texts of the right-hand panel of the Split sign-in screen; null or missing: the product preview is drawn. */
  loginCarousel?: LoginCarouselConfig | null;
  /** Where the picture panel of the Split screen stands: RIGHT (default) or LEFT. */
  loginPanelSide?: LoginPanelSide;
  /** How the Split screen fills the window: FULL (default) or CARD. */
  loginSplitFrame?: LoginSplitFrame;
  /** How the materials of a training are drawn: TABLE (default) or TILES. Chosen by the administrator. */
  trainingMaterialsLayout?: 'TABLE' | 'TILES';
  /** The cards of the sessions of a training: CALENDAR (default) or RAIL. Chosen by the administrator. */
  sessionCardLayout?: 'CALENDAR' | 'RAIL';
  /** How the Audit Trail tab of a record is drawn (the Audit Trail module itself is always a table), and the look of the timeline. */
  auditTabView?: 'TABLE' | 'TIMELINE';
  /** How the Notifications page is drawn: TABS (priority tabs) or TIMELINE; TABS when the administrator set nothing. */
  notificationInboxLayout?: 'TABS' | 'TIMELINE';
  /** How the stat cards of every screen are drawn. */
  statCardStyle?: 'STRIP' | 'TINT';
  /** How the filter drawer of a list is drawn on a phone or tablet: ACCORDION (default) or RAIL. Chosen by the administrator. */
  mobileFilterLayout?: 'ACCORDION' | 'RAIL';
  /** How the assistant shows that it is reading the screen: TRACE (default), RIPPLE, COMET or FLOW. Chosen by the administrator. */
  assistantScanStyle?: 'TRACE' | 'RIPPLE' | 'COMET' | 'FLOW';
  auditTabTimelineStyle?: 'RAIL' | 'CENTER' | 'COMPACT' | 'SCROLL_LIT';
  /** How the folders of the Knowledge Base are named: FULL (the name, default) or ABBREVIATION. Chosen by the administrator. */
  knowledgeFolderNames?: 'FULL' | 'ABBREVIATION';
  /** How the folders are named in the sidebar of the Knowledge Base (follows knowledgeFolderNames until the administrator chooses). */
  knowledgeSidebarFolderNames?: 'FULL' | 'ABBREVIATION';
  /** The Knowledge Base menu opens the Explorer in a new browser tab (true, also when nothing was set) or in the current tab. */
  knowledgeOpenInNewTab?: boolean;
  systemDisplayName: string;
  systemLogo: string;
  systemSidebarCollapsedLogo?: string;
  showSidebarUserProfile?: boolean;
  /** The expanded sidebar: SINGLE (one tree, default) or DOUBLE (module icons with their entries beside). */
  sidebarLayout?: 'SINGLE' | 'DOUBLE';
  /** Administrator switch: the Knowledge Base menu opens the explorer experience in a new tab. */
  systemFavicon: string;
  systemFooterLeft?: string | null;
  systemFooterRight?: string | null;
  footerShowOnDesktop?: boolean;
  footerShowOnMobile?: boolean;
  /** English text of the Dashboard top bar; empty or missing means no title there. */
  systemHeaderTitle?: string;
  /** The same in Vietnamese. */
  systemHeaderTitleVi?: string;
  /** Changes whenever the home-screen shortcut icon, colour or name changes; empty when the built-in icon is used. */
  appIconVersion?: string;
  appShortName?: string;
}

export const brandingApi = {
  get: async (): Promise<PublicBranding> => (await api.get<PublicBranding>('/branding')).data,
};
