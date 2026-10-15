export type PaymentMethod = 'telebirr' | 'cbe' | 'cash';

export const PAYMENT_METHODS: { value: PaymentMethod; label: string; hint: string }[] = [
  { value: 'telebirr', label: 'Telebirr', hint: 'Mobile money' },
  { value: 'cbe', label: 'CBE', hint: 'Bank transfer / CBE Birr' },
  { value: 'cash', label: 'Cash', hint: 'Paid in hand' },
];

export function methodLabel(m: string | null | undefined): string | null {
  return PAYMENT_METHODS.find((p) => p.value === m)?.label ?? null;
}
