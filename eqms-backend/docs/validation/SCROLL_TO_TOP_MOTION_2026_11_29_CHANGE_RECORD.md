# Scroll to Top motion refinement

Date: 2026-11-29

Owner requested smoother animated scrolling on button activation. Pure UI navigation animation: no API, authorization, data, lifecycle, audit/e-signature, file or job behavior changes. Existing button threshold, visibility, mobile-menu handling, scroller ref/window fallback and page-route scroll handling remain.

GitNexus before editing: ScrollToTop HIGH (1 direct MainLayout caller, 1 affected indexed process through AppRoutes, 3 modules); warning reported. Inner scrollToTop LOW (0 callers/processes), handleScroll LOW (1 caller, 0 processes). This cosmetic animation task does not alter regulated workflow behavior.

Uses already installed GSAP ScrollToPlugin via a dedicated initialization module and the existing GSAP instance. Duration follows distance (0.65–1.35s), power3.inOut easing, autoKill on manual movement, cancels previous tween on repeat and on unmount, and instant scrolling for OS reduced-motion. Temporarily uses scroll-behavior:auto!important during the tween to avoid CSS/native smooth fighting; restores the previous inline value/priority on completion, interruption and unmount. Scroll positions are driven by GSAP, not React state or a handwritten animation loop.

Focused tests passed: ScrollToTop + MainLayout existing scroll/render/route checks, including reduced motion, window/container selection, repeat/unmount cancellation, threshold/mobile state and CSS restoration. Browser with real GSAP: container and window scrolled through intermediate values from 1800 to 0 in roughly 0.86s; natural acceleration/deceleration observed. Container samples at 90ms intervals: [1797,1757,1603,1210,543,176,37,1,0,0,0,0]. Window: [1797,1763,1621,1251,590,194,42,3,0,0,0,0]. CSS smooth restored after both; manual movement to 1200 stopped the tween and stayed at 1200 after another 700ms; reduced motion ended at 0 immediately. Fixture-only data, no server writes.

Final combined regression: 11 files / 109 tests passed (includes color-picker consumers); TypeScript and Vite production build passed, diff whitespace check passed. No Docker rebuild, commit or push.
