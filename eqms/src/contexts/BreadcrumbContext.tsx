import React, { createContext, useContext, useState, useCallback } from 'react';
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

  return (
    <BreadcrumbContext.Provider value={{ breadcrumbs, setBreadcrumbs, clearBreadcrumbs }}>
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
