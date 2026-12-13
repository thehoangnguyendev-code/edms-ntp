import React from 'react';
import { AppRoutes } from './AppRoutes';
import { ToastProvider } from '@/components/ui/toast';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { SystemLocalizationLoader } from '@/components/localization/SystemLocalizationLoader';
import { BrowserNotificationBridge } from '@/app/layout/BrowserNotificationBridge';
import { RateLimitNoticeListener } from '@/components/system/RateLimitNoticeListener';
import { RecordStripeStyles } from '@/components/branding/RecordStripeStyles';
import { PageBackgroundStyles } from '@/components/branding/PageBackgroundStyles';
import { MenuColorStyles } from '@/components/branding/MenuColorStyles';
import { ButtonBranding } from '@/components/branding/ButtonBranding';

const App: React.FC = () => {

  return (
    <React.StrictMode>
      <ErrorBoundary>
        <ButtonBranding>
        <ToastProvider>
          <SystemLocalizationLoader />
          <RecordStripeStyles />
          <PageBackgroundStyles />
          <MenuColorStyles />
          <RateLimitNoticeListener />
          <BrowserNotificationBridge />
          <AppRoutes />
        </ToastProvider>
        </ButtonBranding>
      </ErrorBoundary>
    </React.StrictMode>
  );
};

export default App;
