export const CURRENCY_SYMBOLS = {
  USD: '$',
  CNY: '¥',
  EUR: '€',
  GBP: '£',
  KRW: '₩',
  INR: '₹',
  RUB: '₽',
  VND: '₫',
  TRY: '₺',
  UAH: '₴',
  ILS: '₪',
} as const

export type CurrencySymbol = (typeof CURRENCY_SYMBOLS)[keyof typeof CURRENCY_SYMBOLS]

const SYMBOL_SET = new Set<CurrencySymbol>(Object.values(CURRENCY_SYMBOLS))

export function normalizeCurrencySymbol(value: unknown, fallback: CurrencySymbol = '$'): CurrencySymbol {
  const raw = String(value ?? '').trim()
  if (SYMBOL_SET.has(raw as CurrencySymbol)) return raw as CurrencySymbol
  const code = raw.toUpperCase() as keyof typeof CURRENCY_SYMBOLS
  return CURRENCY_SYMBOLS[code] ?? fallback
}

export function getConfiguredCurrencySymbol(): CurrencySymbol {
  try {
    const root = document.documentElement.dataset.otCurrency
    const configured = (window as Window & { __otCurrency?: string }).__otCurrency
      ?? localStorage.getItem('ot_currency')
      ?? root
    return normalizeCurrencySymbol(configured)
  } catch {
    return '$'
  }
}

export function formatMoney(value: number, symbol: CurrencySymbol = '$', digits = value < 100 ? 2 : 0): string {
  return `${symbol}${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}
