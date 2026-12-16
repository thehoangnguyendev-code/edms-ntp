import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ToastProvider, toastShadowCss, useToast } from '@/components/ui/toast/Toast';

const branding = vi.hoisted(() => ({ value: { toastColor: 'purple' } as Record<string, unknown> }));
vi.mock('@/components/branding/BrandLogo', () => ({ useBranding: () => branding.value }));

const Trigger = () => {
  const { showToast } = useToast();
  return (
    <>
      <button onClick={() => showToast({ type: 'error', title: 'E', message: 'm' })}>error</button>
      <button onClick={() => showToast({ type: 'success', title: 'S', message: 'm' })}>success</button>
      <button onClick={() => showToast({ type: 'warning', title: 'W', message: 'm' })}>warning</button>
    </>
  );
};

it('a success or information toast has the colour the administrator chose, on its border and its time bar', () => {
  branding.value = { toastColor: '#A855F7' };
  render(<ToastProvider><Trigger /></ToastProvider>);
  act(() => screen.getByText('success').click());
  const alert = screen.getByRole('alert') as HTMLElement;
  expect(alert.style.borderColor).toBe('rgb(168, 85, 247)');
  expect((screen.getByRole('progressbar') as HTMLElement).style.backgroundColor).toBe('rgb(168, 85, 247)');
});

it('an error toast is red and a warning toast is amber, whatever colour the administrator chose', () => {
  branding.value = { toastColor: '#A855F7' };
  render(<ToastProvider><Trigger /></ToastProvider>);
  act(() => screen.getByText('error').click());
  act(() => screen.getByText('warning').click());
  const [error, warning] = screen.getAllByRole('alert') as HTMLElement[];
  expect(error.style.borderColor).toBe('rgb(220, 38, 38)');
  expect(warning.style.borderColor).toBe('rgb(217, 119, 6)');
  const bars = screen.getAllByRole('progressbar') as HTMLElement[];
  expect(bars[0].style.backgroundColor).toBe('rgb(220, 38, 38)');
  expect(bars[1].style.backgroundColor).toBe('rgb(217, 119, 6)');
});

it('a toast that carries its own colour (a notification priority) keeps it, even for an error', () => {
  branding.value = { toastColor: '#A855F7' };
  const Own = () => { const { showToast } = useToast(); return <button onClick={() => showToast({ type: 'error', message: 'm', color: '#16A34A' })}>own</button>; };
  render(<ToastProvider><Own /></ToastProvider>);
  act(() => screen.getByText('own').click());
  expect((screen.getByRole('alert') as HTMLElement).style.borderColor).toBe('rgb(22, 163, 74)');
});

it('is blue when nothing, or something that is not a colour, was chosen', () => {
  branding.value = { toastColor: 'pink' };
  render(<ToastProvider><Trigger /></ToastProvider>);
  act(() => screen.getByText('success').click());
  expect((screen.getByRole('alert') as HTMLElement).style.borderColor).toBe('rgb(59, 130, 246)');
});

it('draws the shadow with the strength the administrator chose, and none at 0', () => {
  expect(toastShadowCss(0)).toBe('none');
  expect(toastShadowCss(100)).toContain('rgba(15, 23, 42, 0.350)');
  expect(toastShadowCss(40)).toBe(toastShadowCss(undefined));
  expect(toastShadowCss(-5)).toBe('none');
  expect(toastShadowCss(500)).toBe(toastShadowCss(100));
  branding.value = { toastColor: '#3B82F6', toastShadow: 0 };
  render(<ToastProvider><Trigger /></ToastProvider>);
  act(() => screen.getByText('success').click());
  expect((screen.getByRole('alert') as HTMLElement).style.boxShadow).toBe('none');
});
