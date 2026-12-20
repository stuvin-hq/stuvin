import { describe, it, expect } from 'vitest'
import {
  calculateHeadcountTierBonus,
  calculateRevenueCommission,
} from '../src/payroll.calculator'

describe('Payroll Phase 2 calculators', () => {
  it('calculates headcount tier bonus accurately across sessions', () => {
    const result = calculateHeadcountTierBonus(
      [5, 8, 12],
      [
        { minStudents: 8, bonusPerStudent: 25_000 },
        { minStudents: 11, bonusPerStudent: 40_000 },
      ],
      '12/2026',
    )

    // Session 1 (5): 0
    // Session 2 (8): matches tier 8 -> (8 - 8 + 1) * 25,000 = 25,000
    // Session 3 (12): matches tier 11 -> (12 - 11 + 1) * 40,000 = 80,000
    expect(result).not.toBeNull()
    expect(result?.type).toBe('ALLOWANCE')
    expect(result?.amount).toBe(105_000)
    expect(result?.sessionCount).toBe(2)
  })

  it('returns null when no sessions meet headcount tier thresholds', () => {
    expect(
      calculateHeadcountTierBonus([3, 4], [{ minStudents: 10, bonusPerStudent: 20_000 }], '12/2026'),
    ).toBeNull()
  })

  it('calculates revenue commission accurately and rejects invalid percentages', () => {
    const valid = calculateRevenueCommission(15_000_000, 12.5, '12/2026')
    expect(valid).not.toBeNull()
    expect(valid?.type).toBe('COMMISSION')
    expect(valid?.amount).toBe(1_875_000)

    expect(calculateRevenueCommission(0, 10, '12/2026')).toBeNull()
    expect(calculateRevenueCommission(1_000_000, 0, '12/2026')).toBeNull()
    expect(calculateRevenueCommission(1_000_000, 150, '12/2026')).toBeNull()
  })
})
