export function sodium_memzero(value: { fill?: (fillValue: number) => unknown } | undefined) {
  value?.fill?.(0)
}
