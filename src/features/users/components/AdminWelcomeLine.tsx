"use client";

import { useTranslations } from "next-intl";
import { useAdminViewerName } from "./DashboardViewerContext";

/** The admin home's greeting, as the page words it, for its route skeleton. */
export function AdminWelcomeLine() {
  const t = useTranslations("admin");
  const name = useAdminViewerName();
  return <>{t("welcome", { name: name || "Admin" })}</>;
}
