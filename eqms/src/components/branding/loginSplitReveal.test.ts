import { afterEach, describe, expect, it } from 'vitest';
import { captureSplitScreen, startSplitReveal } from './loginSplitReveal';

const screen = (layout: string) => {
  document.body.innerHTML = `<div data-login-layout="${layout}"><form><input id="username" name="username" value="an"><input id="current-password" name="password" type="password"></form><div data-login-panel-side="RIGHT"></div></div>`;
  document.querySelector<HTMLInputElement>('#current-password')!.value = 'Secret-123';
};

afterEach(() => { document.body.innerHTML = ''; });

describe('leaving the Split sign-in screen', () => {
  it('copies the screen without the password and without anything a password manager would take', () => {
    screen('SPLIT');
    startSplitReveal(captureSplitScreen());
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
    startSplitReveal(null);
    expect(document.querySelector('[data-split-reveal]')).toBeNull();
  });
});
