export const BALANCE_PREF = 'dsh-chord:balance-thresholds';
export const DEFAULT_THRESHOLDS = { yellow: 100, red: 20 };

const floorToCent = new Intl.NumberFormat('en-US', { useGrouping: false, roundingMode: 'floor', maximumFractionDigits: 2 });

export function balanceAmount(raw?: string) {
  if (!raw?.trim()) return undefined;
  const amount = Number(floorToCent.format(raw as Intl.StringNumericLiteral));
  return Number.isFinite(amount) ? amount : undefined;
}

export function validThresholds({ yellow, red }: typeof DEFAULT_THRESHOLDS) {
  return Number.isFinite(yellow) && Number.isFinite(red) && red >= 0 && red < yellow;
}

export function readThresholds() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(BALANCE_PREF) ?? 'null');
    if (saved && validThresholds(saved)) return { yellow: Number(saved.yellow), red: Number(saved.red) };
  } catch {}
  return DEFAULT_THRESHOLDS;
}
