/** One registry for controls, fixture discovery and future gallery expansion. */
export const notificationVariants = [
  { id: 'glass-stack', name: 'Glass stack' },
  { id: 'banner', name: 'Floating banner' },
  { id: 'compact', name: 'Compact alert' },
  { id: 'expanded', name: 'Expanded message' },
  { id: 'capsule', name: 'Capsule' },
  { id: 'island', name: 'Island-inspired alert' },
  { id: 'desktop', name: 'Desktop notification' },
] as const
export const paymentVariants = [
  { id: 'ledger', name: 'Transaction ledger' },
  { id: 'receipt', name: 'Digital receipt' },
  { id: 'wallet', name: 'Wallet transfer' },
  { id: 'confirmation', name: 'Payment confirmation' },
  { id: 'timeline', name: 'Banking timeline' },
  { id: 'pos', name: 'Point-of-sale receipt' },
] as const
export const sceneVariantCases = [
  ...notificationVariants.map(v => ({ styleId: 'notifications', variant: v.id, name: v.name, setting: 'notificationVariant' })),
  ...paymentVariants.map(v => ({ styleId: 'payments', variant: v.id, name: v.name, setting: 'paymentVariant' })),
]
export function resolveVariant(family: 'notifications' | 'payments', id?: string) {
  const entries = family === 'notifications' ? notificationVariants : paymentVariants
  return entries.find(v => v.id === id)?.id ?? entries[0].id
}
