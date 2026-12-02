import { expect } from 'vitest'

const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/

export function expectNoHex(source: string): void {
  expect(source).not.toMatch(HEX_COLOR)
}
