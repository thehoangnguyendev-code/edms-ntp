import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
const animation = vi.hoisted(() => ({ to: vi.fn(), kill: vi.fn() }));
vi.mock('@/lib/gsapScrollTo', () => ({ gsap: { to: animation.to } }));
import { ScrollToTop } from '@/components/ui/scroll-to-top/ScrollToTop';

beforeEach(() => {
  animation.to.mockReset().mockReturnValue({ kill: animation.kill });
  animation.kill.mockClear();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('animates the provided scroller and cancels the previous tween on repeat or unmount', () => {
  const container = document.createElement('div'); container.scrollTop = 1800; container.scrollTo = vi.fn();
  const view = render(<ScrollToTop scrollContainerRef={{ current: container }} />);
  const button = screen.getByRole('button', { name: 'Scroll to top' });
  fireEvent.click(button);
  expect(animation.to).toHaveBeenCalledWith(container, expect.objectContaining({ scrollTo: { y: 0, autoKill: true }, ease: 'power3.inOut', overwrite: 'auto' }));
  expect(animation.to.mock.calls[0][1].duration).toBeGreaterThanOrEqual(0.65);
  expect(container.scrollTo).not.toHaveBeenCalled();
  fireEvent.click(button); expect(animation.kill).toHaveBeenCalledOnce();
  view.unmount(); expect(animation.kill).toHaveBeenCalledTimes(2);
});
it('uses instant navigation when reduced motion is requested', () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  const container = document.createElement('div'); container.scrollTop = 800; container.scrollTo = vi.fn();
  render(<ScrollToTop scrollContainerRef={{ current: container }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Scroll to top' }));
  expect(container.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  expect(animation.to).not.toHaveBeenCalled();
});
it('supports window scrolling without a container ref', () => {
  render(<ScrollToTop />);
  fireEvent.click(screen.getByRole('button', { name: 'Scroll to top' }));
  expect(animation.to).toHaveBeenCalledWith(window, expect.objectContaining({ scrollTo: { y: 0, autoKill: true } }));
});
it('retains the scroll threshold and mobile-menu visibility behavior', () => {
  const container = document.createElement('div'); container.scrollTop = 0;
  const ref = { current: container };
  const view = render(<ScrollToTop scrollContainerRef={ref} />);
  expect(screen.getByRole('button')).toHaveClass('opacity-0');
  container.scrollTop = 500; fireEvent.scroll(container);
  expect(screen.getByRole('button')).toHaveClass('opacity-100');
  view.rerender(<ScrollToTop scrollContainerRef={ref} isMobileMenuOpen />);
  expect(screen.getByRole('button')).toHaveClass('opacity-0');
});

it('restores the existing scroll behavior after completion and interruption', () => {
  const container = document.createElement('div'); container.scrollTop = 1500;
  container.style.setProperty('scroll-behavior', 'smooth', 'important');
  render(<ScrollToTop scrollContainerRef={{ current: container }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Scroll to top' }));
  expect(container.style.scrollBehavior).toBe('auto');
  animation.to.mock.calls[0][1].onComplete();
  expect(container.style.scrollBehavior).toBe('smooth');
  expect(container.style.getPropertyPriority('scroll-behavior')).toBe('important');
  fireEvent.click(screen.getByRole('button', { name: 'Scroll to top' }));
  animation.to.mock.calls[1][1].onInterrupt();
  expect(container.style.scrollBehavior).toBe('smooth');
});
