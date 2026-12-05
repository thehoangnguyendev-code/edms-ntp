import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import type { BreadcrumbItem } from '@/components/ui/breadcrumb/Breadcrumb';

interface BreadcrumbContextValue {
  breadcrumbs: BreadcrumbItem[];
  setBreadcrumbs: (items: BreadcrumbItem[]) => void;
  clearBreadcrumbs: () => void;
}

const BreadcrumbContext = createContext<BreadcrumbContextValue | null>(null);

export const BreadcrumbProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [breadcrumbs, setBreadcrumbsState] = useState<BreadcrumbItem[]>([]);

  const setBreadcrumbs = useCallback((items: BreadcrumbItem[]) => {
    setBreadcrumbsState(items);
  }, []);

  const clearBreadcrumbs = useCallback(() => {
    setBreadcrumbsState([]);
  }, []);

  const value = useMemo(() => ({ breadcrumbs, setBreadcrumbs, clearBreadcrumbs }), [breadcrumbs, setBreadcrumbs, clearBreadcrumbs]);

  return (
    <BreadcrumbContext.Provider value={value}>
      {children}
    </BreadcrumbContext.Provider>
  );
};

const NO_BREADCRUMBS: BreadcrumbContextValue = {
  breadcrumbs: [],
  setBreadcrumbs: () => {},
  clearBreadcrumbs: () => {},
};

export const useBreadcrumb = (): BreadcrumbContextValue => useContext(BreadcrumbContext) ?? NO_BREADCRUMBS;
