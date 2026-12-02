import { describe, expect, it } from 'vitest'
import { interfaceMotion } from './interfaceMotion'
describe('independent interface response channels',()=>{
  it('has real bounded primary overshoot while history settles on a separate clock',()=>{
    const samples=Array.from({length:600},(_,i)=>interfaceMotion(i))
    expect(Math.max(...samples.map(s=>s.primary))).toBeGreaterThan(1.025)
    expect(Math.max(...samples.map(s=>s.primary))).toBeLessThan(1.04)
    expect(interfaceMotion(0).velocity).toBe(0)
    expect(interfaceMotion(160).primary).not.toBeCloseTo(interfaceMotion(160).history,2)
    expect(interfaceMotion(300).history).toBeLessThan(1)
    expect(interfaceMotion(600).history).toBe(1)
    expect(interfaceMotion(600).velocity).toBe(0)
  })
  it('reconstructs direct seeks and removes all transients for reduced motion',()=>{
    const a=interfaceMotion(95)
    interfaceMotion(440)
    expect(interfaceMotion(95)).toEqual(a)
    expect(interfaceMotion(95,1,true)).toEqual(interfaceMotion(440,1,true))
  })
})
