import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, cpSync, existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

// A throwaway Foundry clone with an empty host beside it.
function sandbox(t){
  const dir=mkdtempSync(join(tmpdir(),'foundry-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  mkdirSync(join(dir,'tools'))
  const cli=join(dir,'tools/sync.js')
  copyFileSync(new URL('../tools/sync.js',import.meta.url),cli)
  const git=(...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false',...args],{cwd:dir})
  git('init','-q','-b','main')
  const release=tag=>{git('add','src','LICENSE');git('commit','-qm',tag);git('tag',tag)}
  const sync=(mode,host,...args)=>{
    mkdirSync(join(dir,host,'src'),{recursive:true})
    return spawnSync(process.execPath,[cli,mode,join(dir,host),...args],{encoding:'utf8'})
  }
  return {dir,cli,release,sync}
}

test('every module installs the files that its own files import',t=>{
  const {dir,release,sync}=sandbox(t)
  cpSync(new URL('../src',import.meta.url),join(dir,'src'),{recursive:true})
  copyFileSync(new URL('../LICENSE',import.meta.url),join(dir,'LICENSE'))
  release('v1.0.0')
  const modules=sync('update','none','v1.0.0').stderr.match(/Error: Choose modules: (.+)/)[1].split(', ')
  assert.ok(modules.includes('objects'))
  for(const name of modules){
    assert.equal(sync('update',name,'v1.0.0',name).status,0)
    assert.equal(sync('verify',name).status,0)
    const folder=join(dir,name,'src/realism-foundry-3d')
    for(const file of readdirSync(folder).filter(f=>/\.[jt]s$/.test(f))){
      for(const [,path] of readFileSync(join(folder,file),'utf8').matchAll(/from\s*['"](\.[^'"]+)['"]/g)){
        assert.ok(existsSync(join(folder,path)),name+': '+file+' needs '+path)
      }
    }
  }
})

test('a module that gains a file still verifies and updates older hosts',t=>{
  const {dir,cli,release,sync}=sandbox(t)
  mkdirSync(join(dir,'src'))
  writeFileSync(join(dir,'LICENSE'),'test licence')
  writeFileSync(join(dir,'src/glass.ts'),'one')
  release('v1.0.0')
  assert.equal(sync('update','host','v1.0.0','glass').status,0)
  const tool=readFileSync(cli,'utf8'), grown=tool.replace("glass: ['glass.ts']","glass: ['glass.ts', 'extra.ts']")
  assert.notEqual(tool,grown)
  writeFileSync(cli,grown)
  writeFileSync(join(dir,'src/extra.ts'),'two')
  release('v1.1.0')
  assert.equal(sync('verify','host').status,0)
  assert.equal(sync('check','host','v1.1.0').status,3)
  assert.equal(sync('update','host','v1.1.0').status,0)
  const extra=join(dir,'host/src/realism-foundry-3d/extra.ts')
  assert.equal(readFileSync(extra,'utf8'),'two')
  rmSync(extra)
  assert.notEqual(sync('verify','host').status,0)
  writeFileSync(extra,'two')
  assert.equal(sync('verify','host').status,0)
  writeFileSync(join(dir,'host/src/realism-foundry-3d/stray.ts'),'')
  assert.notEqual(sync('verify','host').status,0)
})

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
