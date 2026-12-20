import { describe, it, expect } from 'vitest'
import { checkCompanionCompatibility } from '@/lib/companion-validation'

describe('checkCompanionCompatibility', () => {
  it('should return good for known companions (carrots and onions)', () => {
    const result = checkCompanionCompatibility('carrot', 'onion')
    expect(result).toBe('good')
  })

  it('should return bad for plants that should be avoided (carrots and dill)', () => {
    const result = checkCompanionCompatibility('carrot', 'parsnip')
    // Carrots avoid Dill and Parsnips
    expect(result).toBe('bad')
  })

  it('should return neutral for plants with no relationship', () => {
    const result = checkCompanionCompatibility('lettuce', 'kale')
    expect(result).toBe('neutral')
  })

  it('should return neutral for unknown vegetable IDs', () => {
    const result = checkCompanionCompatibility('unknown1', 'unknown2')
    expect(result).toBe('neutral')
  })

  it('should be bidirectional - checking either direction gives same result', () => {
    const result1 = checkCompanionCompatibility('carrot', 'onion')
    const result2 = checkCompanionCompatibility('onion', 'carrot')
    expect(result1).toBe(result2)
  })
})
