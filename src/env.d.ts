/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Optional Google Analytics 4 measurement ID (public by design). */
  readonly PUBLIC_GA_FOUR?: string;
  /** Optional https tip link at the foot of About, e.g. a Ko-fi page (public). */
  readonly PUBLIC_SUPPORT_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
