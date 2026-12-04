import {expect,it} from 'vitest'
import {timedResult} from './timing'
import {parseLyrics,MAX_LYRIC_BYTES} from './parse'
it('validates cue ranges while preserving stable duet overlap and caller ownership',()=>{
 const raw=[{startMs:20,endMs:80,text:'duet B'},{startMs:0,endMs:50,text:'duet A'},
  {startMs:0,endMs:50,text:'translation'},{startMs:-1,text:'bad'},
  {startMs:NaN,text:'bad'},{startMs:1,endMs:Infinity,text:'bad'},
  {startMs:4,endMs:3,text:'bad'},{startMs:2,endMs:2,text:'bad'}]
 const copy=structuredClone(raw)
 const result=timedResult(raw)
 expect(raw).toEqual(copy)
 expect(result.lines.map(l=>l.text)).toEqual(['duet A','translation','duet B'])
 expect(result.lines.map(l=>l.endMs)).toEqual([50,50,80])
 expect(timedResult(raw)).toEqual(result)
})
it('limits UTF-8 bytes including multibyte scripts with a useful error',()=>{
 const result=parseLyrics('界'.repeat(Math.ceil(MAX_LYRIC_BYTES/3)+1),'plain')
 expect(result.lines).toEqual([])
 expect(result.message).toContain('256,000 UTF-8 bytes')
})
