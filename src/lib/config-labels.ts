// Small client-safe labels derived from configuration. Do not import server
// secrets here — this file is bundled into client components.
const threshold = Number(process.env.NEXT_PUBLIC_CO_SUPPORTER_THRESHOLD || 0.2);
export const CO_SUPPORTER_LABEL = `≥ ${Math.round(threshold * 100)}% bagian`;
