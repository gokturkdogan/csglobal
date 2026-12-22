"use client";

/**
 * Footer'daki telif yılı. Sayfalar süresiz cache'lendiği için (ISR, revalidate = false)
 * sunucuda yazılan yıl yeni yılda eski kalabilir; tarayıcıda güncel yıl gösterilir.
 */
export function CurrentYear() {
  return <span suppressHydrationWarning>{new Date().getFullYear()}</span>;
}
