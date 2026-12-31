// node tools/thumbnails.js [--force] [--check]
// Deterministically renders lightweight WebP thumbnails for catalog.json saved GLBs
// using the studio lighting and framing pipeline, skipping unchanged models by content hash.
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { thumbnailPathFor } from '../site/library.js'
import { settings as resolveSettings } from './share.js'

export { thumbnailPathFor }

export const THUMBNAIL_SETTINGS = Object.freeze({
  version: 1,
  renderSize: 360,
  size: 180,
  crop: 0.78,
  format: 'webp',
  quality: 0.86
})

const ROOT = resolve(import.meta.dirname, '..')

export function sharedRendererSalt(rootDir = ROOT) {
  const hash = createHash('sha256')
  hash.update(JSON.stringify(THUMBNAIL_SETTINGS))
  for (const rel of ['site/studio-light.js', 'site/framing.js']) {
    hash.update(rel)
    hash.update(readFileSync(join(rootDir, rel)))
  }
  return hash.digest('hex')
}

export function computeThumbnailHash(glbBytes, entry, salt) {
  const hash = createHash('sha256')
  hash.update(salt)
  hash.update('\0')
  hash.update(entry.kind ?? '')
  hash.update('\0')
  hash.update(JSON.stringify(entry.options ?? {}))
  hash.update('\0')
  hash.update(glbBytes)
  return hash.digest('hex').slice(0, 32)
}

export function planThumbnails(saved, { rootDir = ROOT, manifest = null, salt = sharedRendererSalt(rootDir), force = false } = {}) {
  const existing = manifest?.entries ?? {}
  const upToDate = []
  const toGenerate = []
  const nextEntries = {}

  for (const entry of saved) {
    const thumbnail = thumbnailPathFor(entry)
    const glbAbs = join(rootDir, entry.path)
    const thumbAbs = join(rootDir, thumbnail)
    const glbBytes = readFileSync(glbAbs)
    const hash = computeThumbnailHash(glbBytes, entry, salt)
    nextEntries[entry.path] = { thumbnail, hash }
    const cached = existing[entry.path]
    if (!force && cached?.hash === hash && cached?.thumbnail === thumbnail && existsSync(thumbAbs)) {
      upToDate.push({ entry, thumbnail, hash })
    } else {
      toGenerate.push({ entry, thumbnail, hash })
    }
  }

  return { upToDate, toGenerate, nextEntries }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.webp': 'image/webp',
  '.png': 'image/png'
}

function startStaticServer(rootDir) {
  return new Promise((resolveServer, rejectServer) => {
    const server = createServer((req, res) => {
      const [pathname] = req.url.split('?')
      if (pathname === '/__harness__') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        res.end(`<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{"imports":{"three":"/three/three.module.js","three/addons/":"/addons/"}}</script>
</head><body></body></html>`)
        return
      }
      if (!/^\/[a-zA-Z0-9_./-]+$/.test(pathname) || pathname.includes('..')) {
        res.writeHead(400).end()
        return
      }
      let filePath
      if (pathname.startsWith('/three/')) {
        filePath = join(rootDir, 'node_modules/three/build', pathname.slice('/three/'.length))
      } else if (pathname.startsWith('/addons/')) {
        filePath = join(rootDir, 'node_modules/three/examples/jsm', pathname.slice('/addons/'.length))
      } else {
        filePath = join(rootDir, pathname.slice(1))
      }
      try {
        const data = readFileSync(filePath)
        res.setHeader('Content-Type', MIME[extname(filePath)] ?? 'application/octet-stream')
        res.end(data)
      } catch {
        res.writeHead(404).end()
      }
    })
    server.on('error', rejectServer)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolveServer({ server, base: `http://127.0.0.1:${port}` })
    })
  })
}

async function loadPlaywright(rootDir) {
  const local = join(rootDir, 'ci/node_modules/playwright/index.mjs')
  if (existsSync(local)) return await import(pathToFileURL(local).href)
  try {
    return await import('playwright')
  } catch {
    throw Error('Playwright is required to render thumbnails. Install with: npm --prefix ci ci --ignore-scripts')
  }
}

export async function generateThumbnails({ rootDir = ROOT, force = false, check = false } = {}) {
  const catalog = JSON.parse(readFileSync(join(rootDir, 'catalog.json'), 'utf8'))
  const manifestPath = join(rootDir, 'thumbnails/manifest.json')
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null
  const salt = sharedRendererSalt(rootDir)
  const plan = planThumbnails(catalog.saved, { rootDir, manifest, salt, force })

  if (check) {
    return { ...plan, generated: 0, skipped: plan.upToDate.length }
  }

  mkdirSync(join(rootDir, 'thumbnails'), { recursive: true })

  if (plan.toGenerate.length > 0) {
    const { chromium } = await loadPlaywright(rootDir)
    const { server, base } = await startStaticServer(rootDir)
    let browser
    try {
      browser = await chromium.launch({
        args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
      })
      const page = await browser.newPage({ viewport: { width: 400, height: 400 } })
      const pageErrors = []
      page.on('pageerror', e => pageErrors.push(String(e)))
      await page.goto(base + '/__harness__')

      await page.evaluate(async ({ settings }) => {
        const T = await import('three')
        const { GLTFLoader } = await import('/addons/loaders/GLTFLoader.js')
        const { studioLight } = await import('/site/studio-light.js')
        const { computeCameraFrame, disposeObject } = await import('/site/framing.js')

        const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
        renderer.setPixelRatio(1)
        renderer.setSize(settings.renderSize, settings.renderSize, false)
        renderer.toneMapping = T.ACESFilmicToneMapping
        const scene = new T.Scene()
        const camera = new T.PerspectiveCamera(36, 1, 0.001, 80)
        const lightPreview = studioLight(renderer, scene)
        const loader = new GLTFLoader()

        const out = document.createElement('canvas')
        out.width = out.height = settings.size
        const ctx = out.getContext('2d')

        window.__renderThumb = async (entry, params) => {
          const glb = await loader.loadAsync('/' + entry.path)
          const root = glb.scene
          scene.add(root)
          const bounds = new T.Box3().setFromObject(root, true)
          lightPreview.mount(root, bounds, entry.kind, params)
          const { target, position, distance } = computeCameraFrame(bounds, entry.kind, params, 1)
          camera.near = entry.kind === 'clock' ? distance * 0.2 : 0.001
          camera.position.copy(position)
          camera.lookAt(target)
          camera.updateProjectionMatrix()
          renderer.render(scene, camera)

          const side = settings.renderSize * settings.crop
          const offset = (settings.renderSize - side) / 2
          ctx.clearRect(0, 0, settings.size, settings.size)
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(renderer.domElement, offset, offset, side, side, 0, 0, settings.size, settings.size)
          const dataUrl = out.toDataURL('image/' + settings.format, settings.quality)

          scene.remove(root)
          disposeObject(root, { keepTextures: new Set([scene.environment]) })
          renderer.renderLists.dispose()
          return dataUrl
        }
      }, { settings: THUMBNAIL_SETTINGS })

      for (const item of plan.toGenerate) {
        const params = resolveSettings(catalog, item.entry.kind, item.entry.options)
        const dataUrl = await page.evaluate(([entry, p]) => window.__renderThumb(entry, p), [item.entry, params])
        const base64 = dataUrl.split(',')[1]
        if (!base64) throw Error('Failed to encode thumbnail for ' + item.entry.path)
        writeFileSync(join(rootDir, item.thumbnail), Buffer.from(base64, 'base64'))
      }

      if (pageErrors.length) throw Error('Thumbnail renderer errors: ' + pageErrors.join('; '))
    } finally {
      await browser?.close()
      server.close()
    }
  }

  const sortedEntries = Object.fromEntries(
    Object.keys(plan.nextEntries).sort().map(k => [k, plan.nextEntries[k]])
  )
  const nextManifest = {
    schemaVersion: 1,
    settings: THUMBNAIL_SETTINGS,
    entries: sortedEntries
  }
  writeFileSync(manifestPath, JSON.stringify(nextManifest, null, 2) + '\n')

  return {
    ...plan,
    generated: plan.toGenerate.length,
    skipped: plan.upToDate.length
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2))
  const force = args.has('--force')
  const check = args.has('--check')
  const result = await generateThumbnails({ force, check })
  if (check) {
    if (result.toGenerate.length > 0) {
      console.error(`Thumbnails out of date: ${result.toGenerate.length} need regeneration (${result.skipped} up to date). Run: node tools/thumbnails.js`)
      process.exitCode = 1
    } else {
      console.log(`Thumbnails up to date (${result.skipped} verified)`)
    }
  } else {
    console.log(`Thumbnails ready: ${result.generated} generated, ${result.skipped} skipped`)
  }
}
