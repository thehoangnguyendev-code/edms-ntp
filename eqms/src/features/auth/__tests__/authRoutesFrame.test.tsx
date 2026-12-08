import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, NavigationType, Route, Routes, useNavigate } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const layout = vi.hoisted(() => ({ value: 'SPLIT' }));
vi.mock('@/components/branding/BrandLogo', () => ({
  BrandLogo: () => <span>logo</span>,
  useBranding: () => ({ loginLayout: layout.value }),
}));

import { AuthRoutesFrame } from '@/features/auth/components/AuthRoutesFrame';
import { LoginSplitLayout, noteAppShown } from '@/components/auth/LoginSplitLayout';

const Screen = ({ name, to }: { name: string; to: string }) => {
  const navigate = useNavigate();
  return (
    <LoginSplitLayout footerLeft="f">
      <button type="button" onClick={() => navigate(to)}>{name}</button>
    </LoginSplitLayout>
  );
};

const renderScreens = () => render(
  <MemoryRouter initialEntries={['/login']}>
    <Routes>
      <Route element={<AuthRoutesFrame navigationType={NavigationType.Push} />}>
        <Route path="/login" element={<Screen name="sign in" to="/forgot" />} />
        <Route path="/forgot" element={<Screen name="forgot" to="/login" />} />
      </Route>
    </Routes>
  </MemoryRouter>,
);

describe('the frame of the sign-in screens', () => {
  it('keeps the same picture panel while the form changes', async () => {
    layout.value = 'SPLIT';
    const { container } = renderScreens();
    const panel = container.querySelector('[data-login-panel-side]')!.firstElementChild!.firstElementChild!;

    fireEvent.click(screen.getByRole('button', { name: 'sign in' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'forgot' })).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'sign in' })).toBeNull());

    expect(container.querySelector('[data-login-panel-side]')!.firstElementChild!.firstElementChild).toBe(panel);
    expect(container.querySelectorAll('[data-login-layout]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-auth-form]')).toHaveLength(1);
  });

  it('closes in from both sides only when it follows the app', () => {
    layout.value = 'SPLIT';
    const opened = renderScreens();
    expect(opened.container.querySelector('[data-entering]')).toBeNull();
    opened.unmount();

    noteAppShown();
    const signedOut = renderScreens();
    expect(signedOut.container.querySelector('[data-entering="from-outside"]')).not.toBeNull();
    signedOut.unmount();

    expect(renderScreens().container.querySelector('[data-entering]')).toBeNull();
  });
});
