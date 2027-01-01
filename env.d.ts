// Bun provides import.meta.dir when scripts run under `bun`; declare it for tsc.
interface ImportMeta {
  dir: string;
  main?: boolean;
}
