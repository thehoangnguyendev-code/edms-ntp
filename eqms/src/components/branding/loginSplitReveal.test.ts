import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureSplitScreen, startSplitReveal, type SplitSnapshot } from './loginSplitReveal';

const screen = (layout: string) => {
  document.body.innerHTML = `<div data-login-layout="${layout}"><form><input id="username" name="username" value="an"><input id="current-password" name="password" type="password"></form><div data-login-panel-side="RIGHT"></div></div>`;
  document.querySelector<HTMLInputElement>('#current-password')!.value = 'Secret-123';
};

afterEach(() => { document.body.innerHTML = ''; });

describe('leaving the Split sign-in screen', () => {
  it('copies the screen without the password and without anything a password manager would take', () => {
    screen('SPLIT');
    startSplitReveal(captureSplitScreen(), 'Sign-in successful');
    const overlay = document.querySelector('[data-split-reveal]')!;
    expect(overlay).toHaveAttribute('inert');
    expect(overlay.querySelector('input[type="password"]')).toBeNull();
    expect(overlay.innerHTML).not.toContain('Secret-123');
    expect([...overlay.querySelectorAll('input')].map((input) => input.value)).not.toContain('Secret-123');
    expect(overlay.querySelector('[id], [name]')).toBeNull();
    // the real field is untouched
    expect(document.querySelector<HTMLInputElement>('#current-password')!.value).toBe('Secret-123');
  });

  it('does nothing on the Classic screen, which keeps its logo transition', () => {
    screen('CLASSIC');
    expect(captureSplitScreen()).toBeNull();
    startSplitReveal(null, 'Sign-in successful');
    expect(document.querySelector('[data-split-reveal]')).toBeNull();
  });
});

/** The copy of the sign-in screen as it was taken, while the server was still checking. */
const checkingScreen = (): SplitSnapshot => {
  const page = document.createElement("div");
  page.innerHTML = '<button data-sign-in="">Checking...</button><div data-slow-note=""><p>The system is still working, please wait.</p></div>';
  return { page, seam: null, panelLeft: true, background: "#fff" };
};
const overlay = () => document.querySelector<HTMLElement>("[data-split-reveal]");

describe('what the leaving screen says', () => {
  afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); });

  it("the screen that leaves says the sign-in succeeded, not that it is still checking", () => {
    vi.useFakeTimers();
    startSplitReveal(checkingScreen(), "Sign-in successful");

    expect(overlay()?.querySelector("[data-sign-in]")?.textContent).toBe("Sign-in successful");
    expect(overlay()?.textContent).not.toContain("Checking...");
    expect(overlay()?.textContent).not.toContain("still working");
  });

  it("it stays long enough to be read before it opens, even when the app is ready at once", () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div data-app-shell=""></div>';
    startSplitReveal(checkingScreen(), "Sign-in successful");

    vi.advanceTimersByTime(500);
    expect(overlay()).not.toBeNull();
    vi.advanceTimersByTime(300);
    expect(overlay()).toBeNull(); // no Web Animations here: opening removes it
  });
});
