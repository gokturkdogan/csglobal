"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";

type IntentLinkProps = ComponentProps<typeof NextLink>;

/**
 * `next/link` yerine kullanılan Link: prefetch yalnızca kullanıcı niyet gösterdiğinde
 * (hover / dokunma / klavye odağı) başlar.
 *
 * Varsayılan davranışta her link ekrana girdiği anda hedef sayfanın tamamı önden indirilir.
 * Ülke/program/blog listeleri gibi onlarca link içeren sayfalarda bu, tek bir ziyarette
 * onlarca ek istek demek (Vercel Edge Requests + Fast Data Transfer). Navigasyon yine hızlı kalır:
 * hover ile tıklama arasındaki süre prefetch için genellikle yeterlidir.
 *
 * Bir link için açıkça `prefetch` verilirse o değer aynen kullanılır.
 * Bkz. node_modules/next/dist/docs/01-app/02-guides/prefetching.md ("Hover-triggered prefetch").
 */
export default function IntentLink({
  prefetch,
  onMouseEnter,
  onTouchStart,
  onFocus,
  ...props
}: IntentLinkProps) {
  const [hasIntent, setHasIntent] = useState(false);

  return (
    <NextLink
      {...props}
      prefetch={prefetch !== undefined ? prefetch : hasIntent ? null : false}
      onMouseEnter={(event) => {
        setHasIntent(true);
        onMouseEnter?.(event);
      }}
      onTouchStart={(event) => {
        setHasIntent(true);
        onTouchStart?.(event);
      }}
      onFocus={(event) => {
        setHasIntent(true);
        onFocus?.(event);
      }}
    />
  );
}
