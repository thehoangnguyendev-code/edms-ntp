import React, { Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createMemoryRouter, Route, RouterProvider, Routes, useLocation } from 'react-router-dom';
import { ControlledCopiesView } from '../controlled-copies/ControlledCopiesView';
import { ROUTES } from '@/config/routes';
import { forProgressDisplay, loadPage, NavigationProgressBar, routeLazy, shouldLoadPage, useProgressRoutes } from '@/app/routes/navigationProgress';

const api = vi.hoisted(() => ({
  getControlledCopyFilters: async () => ({ statuses: [] }),
  getControlledCopyDistributionBatches: vi.fn(),
  getControlledCopyDetailSnapshotById: vi.fn(),
}));
vi.mock('@/api/documents', async original => ({ ...await original<object>(), documentApi: api }));
vi.mock('@/components/ui/toast/Toast', () => {
  const toast = { showToast: vi.fn() };
  return { useToast: () => toast };
});
vi.mock('@/components/branding/BrandLogo', async original => ({ ...await original<object>(), useBranding: () => ({}) }));
vi.mock('@/hooks/usePermissions', () => ({ usePermissions: () => ({ hasPermissionAlias: () => false, hasPermission: () => false }) }));
vi.mock('@/hooks/useEntityChanged', () => ({ useEntityChanged: () => undefined }));
vi.mock('@/components/ui/page/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/components/ui/table/DataTable', async original => ({
  ...await original<object>(),
  useCustomColumnLayout: (_key: string, columns: unknown[]) => ({ layout: { columns }, control: null }),
  DataTable: ({ rows, action }: { rows: unknown[]; action: { cell: (row: unknown) => React.ReactNode } }) =>
    <div data-testid="copies">{rows.length > 0 && action.cell(rows[0])}</div>,
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it.each(['success', 'failure'])('keeps the list and one progress animation across snapshot %s and detail import', async result => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const paths = ROUTES.DOCUMENTS.CONTROLLED_COPIES;
  api.getControlledCopyDistributionBatches.mockResolvedValue({
    data: [{ id: 'batch', primaryControlledCopyId: 'c1', copyIds: ['c1'], quantity: 1, batchNumber: 'B1', documentNumber: 'SOP.01' }],
    pagination: { page: 1, total: 1, totalPages: 1, limit: 20 },
  });
  let finishSnapshot!: () => void;
  api.getControlledCopyDetailSnapshotById.mockReturnValue(new Promise((resolve, reject) => {
    finishSnapshot = () => result === 'success' ? resolve({ id: 'c1' }) : reject(new Error('Snapshot unavailable'));
  }));
  let finishImport!: () => void;
  const pendingImport = new Promise<void>(resolve => { finishImport = resolve; });
  const Detail = routeLazy(async () => {
    await pendingImport;
    return { default: () => <p>Copy details</p> };
  });
  function Shell() {
    const pages = <Routes location={useLocation()}>
      <Route path={paths.ALL} element={<ControlledCopiesView />} />
      <Route path={paths.DETAIL(':id')} element={<Suspense fallback="Loading"><Detail /></Suspense>} />
    </Routes>;
    useProgressRoutes(pages.props.children);
    return <><header><NavigationProgressBar /></header>{pages}</>;
  }
  const router = createMemoryRouter([{ path: '*', element: <Shell />, loader: loadPage,
    shouldRevalidate: shouldLoadPage, hydrateFallbackElement: <p>Starting</p> }], { initialEntries: [paths.ALL] });
  render(<RouterProvider router={forProgressDisplay(router)} useTransitions={false} />);
  fireEvent.click(await screen.findByRole('button', { name: 'More actions' }));
  const link = await screen.findByText('View Details');
  const table = screen.getByTestId('copies');
  const bar = document.querySelector<HTMLElement>('header > div')!;
  let finishAnimation!: () => void;
  const finished = new Promise<void>(resolve => { finishAnimation = resolve; });
  const animate = vi.fn(() => ({ cancel: vi.fn(), finished }));
  Object.defineProperty(bar, 'animate', { value: animate });
  fireEvent.click(link);
  expect(api.getControlledCopyDetailSnapshotById).toHaveBeenCalledWith('c1');
  expect(table).toBeInTheDocument();
  expect(animate).toHaveBeenCalledTimes(1);
  await act(async () => finishSnapshot());
  expect(screen.getByTestId('copies')).toBe(table);
  expect(animate).toHaveBeenCalledTimes(1);
  await act(async () => finishImport());
  expect(animate).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('copies')).toBe(table);
  await act(async () => finishAnimation());
  expect(screen.getByText('Copy details')).toBeInTheDocument();
  expect(router.state.location.state).toEqual(result === 'success'
    ? { from: paths.ALL, preloadedControlledCopySnapshot: true, preloadedControlledCopy: { id: 'c1' } }
    : { from: paths.ALL });
  expect(api.getControlledCopyDistributionBatches).toHaveBeenCalledTimes(1);
  expect(bar.style.transform).toBe('scaleX(0)');
});
