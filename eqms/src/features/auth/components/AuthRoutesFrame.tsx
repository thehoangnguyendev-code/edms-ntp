import React from "react";
import { AnimatePresence } from "framer-motion";
import { useLocation, useOutlet, type NavigationType } from "react-router-dom";
import { BrandLogo, useBranding } from "@/components/branding/BrandLogo";
import { PersistentSplitFrame, SPLIT_HEADLINE, SPLIT_TAGLINE } from "@/components/auth/LoginSplitLayout";
import { DEFAULT_FOOTER_LEFT } from "@/api/branding";
import { useLanguage } from "@/i18n";

/**
 * The route all sign-in screens sit under. With the Split layout the frame (logo, footer, picture panel) stays mounted while the screens change, so the
 * slides do not start again; only the form leaves and the next one comes in. `navigationType` is given by the router above, which alone knows it.
 */
export const AuthRoutesFrame: React.FC<{ navigationType: NavigationType }> = ({ navigationType }) => {
  const outlet = useOutlet();
  const { pathname } = useLocation();
  const { loginLayout, systemFooterLeft, systemFooterRight } = useBranding();
  const { t } = useLanguage();

  const screens = (
    <AnimatePresence mode="wait" initial={false} propagate custom={{ type: navigationType, toAuth: true }}>
      <React.Fragment key={pathname}>{outlet}</React.Fragment>
    </AnimatePresence>
  );
  if (loginLayout !== "SPLIT") return screens;

  return (
    <PersistentSplitFrame
      navigationType={navigationType}
      logo={<div data-login-logo><BrandLogo className="h-8 w-auto object-contain sm:h-9" /></div>}
      footerLeft={(systemFooterLeft ?? DEFAULT_FOOTER_LEFT).replace("{year}", String(new Date().getFullYear()))}
      footerRight={systemFooterRight ?? ""}
      headline={t("auth.splitHeadline", SPLIT_HEADLINE)}
      tagline={t("auth.splitTagline", SPLIT_TAGLINE)}
    >
      {screens}
    </PersistentSplitFrame>
  );
};
