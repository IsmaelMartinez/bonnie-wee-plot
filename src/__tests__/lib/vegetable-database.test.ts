import { describe, it, expect } from 'vitest'
import {
  vegetables,
  getVegetableById,
  searchVegetables
} from '@/lib/vegetable-database'

describe('vegetables database', () => {
  it('should contain vegetables', () => {
    expect(vegetables.length).toBeGreaterThan(0)
  })

  it('should have valid structure for all vegetables', () => {
    for (const veg of vegetables) {
      expect(veg.id).toBeDefined()
      expect(veg.name).toBeDefined()
      expect(veg.category).toBeDefined()
      expect(veg.planting).toBeDefined()
      expect(veg.care).toBeDefined()
      expect(Array.isArray(veg.enhancedCompanions)).toBe(true)
      expect(Array.isArray(veg.enhancedAvoid)).toBe(true)
    }
  })
})

describe('getVegetableById', () => {
  it('should find vegetable by ID', () => {
    const veg = getVegetableById('carrot')
    
    expect(veg).toBeDefined()
    expect(veg?.name).toBe('Carrot')
  })

  it('should return undefined for non-existent ID', () => {
    const veg = getVegetableById('non-existent')
    
    expect(veg).toBeUndefined()
  })

  it('should find common vegetables', () => {
    const commonVegs = ['carrot', 'potato', 'onion', 'lettuce', 'peas', 'cherry-tomato']
    
    for (const id of commonVegs) {
      expect(getVegetableById(id)).toBeDefined()
    }
  })
})

describe('searchVegetables', () => {
  it('should find vegetables by name', () => {
    const results = searchVegetables('carrot')
    
    expect(results.length).toBeGreaterThan(0)
    expect(results.some(v => v.id === 'carrot')).toBe(true)
  })

  it('should be case-insensitive', () => {
    const lower = searchVegetables('carrot')
    const upper = searchVegetables('CARROT')
    const mixed = searchVegetables('CaRrOt')
    
    expect(lower.length).toBe(upper.length)
    expect(lower.length).toBe(mixed.length)
  })

  it('should search in description too', () => {
    // "Scottish" appears in many descriptions
    const results = searchVegetables('Scottish')
    
    expect(results.length).toBeGreaterThan(0)
  })

  it('should return empty array for no matches', () => {
    const results = searchVegetables('xyznonexistent123')
    
    expect(results).toEqual([])
  })
})

describe('vegetable planting data', () => {
  it('should have valid month arrays (1-12)', () => {
    for (const veg of vegetables) {
      const allMonths = [
        ...veg.planting.sowIndoorsMonths,
        ...veg.planting.sowOutdoorsMonths,
        ...veg.planting.transplantMonths,
        ...veg.planting.harvestMonths
      ]
      
      for (const month of allMonths) {
        expect(month).toBeGreaterThanOrEqual(1)
        expect(month).toBeLessThanOrEqual(12)
      }
    }
  })

  it('should have valid days to harvest range', () => {
    for (const veg of vegetables) {
      expect(veg.planting.daysToHarvest.min).toBeLessThanOrEqual(veg.planting.daysToHarvest.max)
      expect(veg.planting.daysToHarvest.min).toBeGreaterThan(0)
    }
  })
})

describe('vegetable care data', () => {
  it('should have valid sun requirements', () => {
    const validSun = ['full-sun', 'partial-shade', 'shade']
    
    for (const veg of vegetables) {
      expect(validSun).toContain(veg.care.sun)
    }
  })

  it('should have valid water requirements', () => {
    const validWater = ['low', 'moderate', 'high']
    
    for (const veg of vegetables) {
      expect(validWater).toContain(veg.care.water)
    }
  })

  it('should have valid difficulty levels', () => {
    const validDifficulty = ['beginner', 'intermediate', 'advanced']
    
    for (const veg of vegetables) {
      expect(validDifficulty).toContain(veg.care.difficulty)
    }
  })

  it('should have positive spacing values', () => {
    // Mushrooms and green manures don't have traditional spacing (substrate/broadcast sown)
    const spacedPlants = vegetables.filter(
      v => v.category !== 'mushrooms' && v.category !== 'green-manures'
    )
    for (const veg of spacedPlants) {
      expect(veg.care.spacing.between).toBeGreaterThan(0)
      expect(veg.care.spacing.rows).toBeGreaterThan(0)
    }
  })
})

describe('vegetable hardiness coverage', () => {
  const validRatings = new Set(['H1a', 'H1b', 'H1c', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7'])

  it('every vegetable has a hardiness rating', () => {
    const missing = vegetables.filter(v => v.hardiness === undefined).map(v => v.id)
    expect(missing).toEqual([])
  })

  it('every hardiness rating is one of the RHS values', () => {
    for (const veg of vegetables) {
      if (veg.hardiness !== undefined) {
        expect(validRatings.has(veg.hardiness)).toBe(true)
      }
    }
  })
})




