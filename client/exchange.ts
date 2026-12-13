import Decimal from 'decimal.js-light';
import type { Wallet } from '../vendor/zui/types';

export type Currency = 'CNY' | 'USD';
export const CURRENCY_PREF = 'dsh-chord:balance-currency';
const RATE_KEY = 'dsh-chord:usd-cny';
const DAY = 86_400_000;
const Money = Decimal.clone({ precision: 40 });
type Rate = { rate: number; fetchedAt: number };
let lastRate: Rate | undefined;
let pending: Promise<Rate | undefined> | undefined;
let retryAt = 0;

export function displayCurrency(lang: string, preference: string | null): Currency {
  if (preference === 'USD' || preference === 'CNY') return preference;
  return lang.toLowerCase().startsWith('zh') ? 'CNY' : 'USD';
}

export function readCurrencyPref() {
  try {
    return window.localStorage.getItem(CURRENCY_PREF);
  } catch {
    return null;
  }
}

export function subscribeCurrency(sync: () => void) {
  window.addEventListener(CURRENCY_PREF, sync);
  window.addEventListener('storage', sync);
  return () => {
    window.removeEventListener(CURRENCY_PREF, sync);
    window.removeEventListener('storage', sync);
  };
}

function validRate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

async function refreshRate(): Promise<Rate | undefined> {
  try {
    const response = await fetch('https://api.frankfurter.dev/v2/rate/USD/CNY', {
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('Exchange rate unavailable');
    const data = await response.json();
    if (data?.base !== 'USD' || data.quote !== 'CNY' || !validRate(data.rate)) throw new Error('Invalid exchange rate');
    lastRate = { rate: data.rate, fetchedAt: Date.now() };
    try {
      window.localStorage.setItem(RATE_KEY, JSON.stringify(lastRate));
    } catch {}
  } catch {
    retryAt = Date.now() + 300_000;
  }
  return lastRate;
}

function exchangeRate() {
  const now = Date.now();
  if (!lastRate) {
    try {
      const saved = JSON.parse(window.localStorage.getItem(RATE_KEY) ?? 'null');
      if (validRate(saved?.rate) && Number.isFinite(saved.fetchedAt) && saved.fetchedAt <= now) lastRate = saved;
    } catch {}
  }
  if (now < retryAt || (lastRate && now - lastRate.fetchedAt < DAY)) return lastRate;
  return pending ??= refreshRate().finally(() => { pending = undefined; });
}

export async function summarizeWallets(paid: Wallet[], bonus: Wallet[], currency: Currency) {
  const needsRate = [...paid, ...bonus].some(wallet => wallet.currency !== currency && !new Money(wallet.balance).isZero());
  const quote = needsRate ? await exchangeRate() : undefined;
  if (needsRate && !quote) return null;
  const total = (wallets: Wallet[]): Wallet | undefined => {
    if (!wallets.length) return undefined;
    let local = new Money(0);
    let foreign = new Money(0);
    for (const wallet of wallets) {
      if (wallet.currency === currency) local = local.plus(wallet.balance);
      else foreign = foreign.plus(wallet.balance);
    }
    if (quote) local = local.plus(currency === 'CNY' ? foreign.times(quote.rate) : foreign.div(quote.rate));
    return { currency, balance: local.toString() };
  };
  return { paid: total(paid), bonus: total(bonus), cached: !!quote && Date.now() - quote.fetchedAt >= DAY };
}
