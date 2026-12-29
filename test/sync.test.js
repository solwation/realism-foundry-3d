import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

test('selective install, check, forward update, reject rollback and preserve edits', t=>{
  const dir=mkdtempSync(join(tmpdir(),'foundry-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const host=join(dir,'host')
  for(const name of ['tools','src','host/src']) mkdirSync(join(dir,name),{recursive:true})
  const cli=join(dir,'tools/sync.js')
  copyFileSync(new URL('../tools/sync.js',import.meta.url),cli)
  writeFileSync(join(dir,'LICENSE'),'test licence')
  const git=(...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false',...args],{cwd:dir})
  git('init','-q','-b','main')
  const sync=(mode,...args)=>spawnSync(process.execPath,[cli,mode,host,...args]).status
  const release=v=>{
    writeFileSync(join(dir,'src/glass.ts'),v)
    git('add','src','LICENSE')
    git('commit','-qm',v)
    git('tag',v)
  }
  release('v1.0.0')
  assert.equal(sync('update','v1.0.0','glass'),0)
  assert.equal(sync('verify'),0)
  const file=join(host,'src/realism-foundry-3d/glass.ts')
  release('v1.1.0')
  assert.equal(sync('check','v1.1.0'),3)
  assert.equal(readFileSync(file,'utf8'),'v1.0.0')
  assert.equal(sync('update','v1.1.0'),0)
  assert.equal(sync('check','v1.1.0'),0)
  assert.equal(sync('update','v1.0.0'),1)
  writeFileSync(file,'local')
  assert.equal(sync('update','v1.1.0'),1)
  assert.equal(readFileSync(file,'utf8'),'local')
})
