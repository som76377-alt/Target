/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BUILD_SHA?: string;
  readonly VITE_BUILD_NUMBER?: string;
  readonly VITE_BUILD_CREATED_AT?: string;
  readonly VITE_UPDATER_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
