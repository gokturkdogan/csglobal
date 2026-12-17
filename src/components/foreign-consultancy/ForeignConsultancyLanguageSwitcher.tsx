"use client";

import { useState } from "react";
import { FOREIGN_CONSULTANCY_BASE_PATH } from "@/lib/foreign-consultancy";
import { getForeignConsultancyMessages } from "@/lib/i18n/foreign-consultancy";
import {
  FOREIGN_CONSULTANCY_LOCALES,
  FOREIGN_CONSULTANCY_LOCALE_COOKIE,
  FOREIGN_CONSULTANCY_LOCALE_LABELS,
  type ForeignConsultancyLocale,
} from "@/lib/i18n/foreign-consultancy/locales";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * Dil tercihi tarayıcıda cookie olarak yazılır ve sayfa yeniden yüklenir.
 * next.config.ts rewrite kuralı cookie'ye göre ilgili dilin statik (CDN cache'li) sürümünü sunar.
 * Sunucuya istek atılmaz ve sayfa cache'i geçersiz kılınmaz.
 */
function applyLocale(locale: ForeignConsultancyLocale) {
  document.cookie = `${FOREIGN_CONSULTANCY_LOCALE_COOKIE}=${locale}; path=${FOREIGN_CONSULTANCY_BASE_PATH}; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
  window.location.reload();
}

type Props = {
  locale: ForeignConsultancyLocale;
};

export function ForeignConsultancyLanguageSwitcher({ locale }: Props) {
  const [isPending, setIsPending] = useState(false);
  const messages = getForeignConsultancyMessages(locale);

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="text-xs font-medium text-slate-500">{messages.languageSwitcher.label}</span>
      <div
        className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-sm"
        role="group"
        aria-label={messages.languageSwitcher.label}
      >
        {FOREIGN_CONSULTANCY_LOCALES.map((item) => {
          const isActive = item === locale;

          return (
            <button
              key={item}
              type="button"
              disabled={isPending || isActive}
              aria-current={isActive ? "true" : undefined}
              onClick={() => {
                if (item === locale) return;
                setIsPending(true);
                applyLocale(item);
              }}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                isActive
                  ? "bg-csg-blue text-white"
                  : "text-slate-600 hover:bg-slate-50 hover:text-csg-blue disabled:opacity-60"
              }`}
            >
              {FOREIGN_CONSULTANCY_LOCALE_LABELS[item]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
