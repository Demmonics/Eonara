import { describe, expect, it } from 'vitest'
import { generateWorld, mapWorlds, selectWorld, worldCamera, worldRoute, worldRoutePoint } from './mapWorlds'

describe('nine original deterministic map worlds', () => {
  it('builds unique connected topology and three traversable routes for every world and seed', () => {
    const signatures = new Set<string>()
    for (const manifest of mapWorlds) {
      for (const seed of [1, 37, 918]) {
        const p = generateWorld(manifest, seed)
        expect(generateWorld(manifest, seed)).toBe(p)
        expect(p.routes).toHaveLength(3)
        const edges = new Set(p.edges.flatMap(([a,b]) => [`${a}/${b}`,`${b}/${a}`]))
        for (const route of p.routes) {
          expect(route.length).toBeGreaterThan(1)
          expect(route.length).toBeLessThanOrEqual(64)
          for (let i=1;i<route.length;i++) expect(edges.has(`${route[i-1]}/${route[i]}`)).toBe(true)
        }
        const visited = new Set([0])
        for(let pass=0;pass<p.nodes.length;pass++) for(const [a,b] of p.edges) {
          if(visited.has(a))visited.add(b)
          if(visited.has(b))visited.add(a)
        }
        expect(visited.size).toBe(p.nodes.length)
        if(seed===37)signatures.add(JSON.stringify(p.nodes))
      }
    }
    expect(signatures.size).toBe(9)
  })
  it('keeps locked selection stable across songs and offers manual/semantic selection', () => {
    expect(selectWorld('ocean harbor').id).toBe('coastal')
    expect(selectWorld('anything','forest').id).toBe('forest')
    expect(selectWorld('one','automatic',13,true)).toBe(selectWorld('two','automatic',13,true))
    expect(new Set(Array.from({length:20},(_,i)=>selectWorld('neutral','automatic',i,false,false).id)).size).toBeGreaterThan(4)
  })
  it('samples source-progress routes/cameras without history-dependent integration', () => {
    for(const manifest of mapWorlds) {
      const p=generateWorld(manifest,13), route=worldRoute(p,0)
      expect(worldRoutePoint(route,0)).toEqual(route[0])
      expect(worldRoutePoint(route,1)).toEqual(route.at(-1))
      const camera=worldCamera(p,route,.43,false,false)
      worldCamera(p,route,.9,false,false)
      expect(worldCamera(p,route,.43,false,false)).toEqual(camera)
      expect(worldCamera(p,route,.1,true,false)).toEqual(worldCamera(p,route,.9,true,false))
    }
  })
})
