/**
 * Theme Context
 * Fixed to light theme (all dark mode/auto features removed)
 */

import React, { createContext, ReactNode } from 'react';

type Theme = 'light';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  resolvedTheme: 'light';
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children }) => {
  const setTheme = () => {
    // No-op
  };

  const value: ThemeContextType = {
    theme: 'light',
    setTheme,
    resolvedTheme: 'light',
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
