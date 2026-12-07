/**
 * cosmetic3d.js — Neoterra Launcher
 * MCModHub .bbmodel fayllarini Three.js bilan 3D render qiladi
 * Character yo'q — faqat kosmetikaning o'zi aylanadi
 */

const THREE = require('three')
const fs = require('fs')
const path = require('path')
const { ipcRenderer } = require('electron')

// =====================================================
// CACHE
// =====================================================
const _modelCache = new Map()   // item.id -> THREE.Group
const _sceneMap   = new Map()   // canvasId -> { renderer, scene, camera, group, raf }

// =====================================================
// BBMODEL PARSER
// =====================================================

/**
 * Blockbench .bbmodel faylini Three.js Group ga aylantiradi
 * @param {object} bbmodel - JSON parsed bbmodel
 * @returns {THREE.Group}
 */
function parseBBModel(bbmodel) {
  const group = new THREE.Group()

  // 1. Texturalar
  const textures = []
  if (Array.isArray(bbmodel.textures)) {
    for (const t of bbmodel.textures) {
      let src = t.source || t.data || ''
      if (!src.startsWith('data:')) src = `data:image/png;base64,${src}`
      const loader = new THREE.TextureLoader()
      const tex = loader.load(src)
      tex.magFilter = THREE.NearestFilter
      tex.minFilter = THREE.NearestFilter
      tex.colorSpace = THREE.SRGBColorSpace
      textures.push(tex)
    }
  }

  const defaultMat = textures.length > 0
    ? new THREE.MeshLambertMaterial({ map: textures[0], transparent: true, alphaTest: 0.1, side: THREE.FrontSide })
    : new THREE.MeshLambertMaterial({ color: 0x888888 })

  // 2. Elements (cubes)
  const elements = bbmodel.elements || bbmodel.outliner_items || []
  const allEls = flattenElements(bbmodel)

  for (const el of allEls) {
    if (!el.from || !el.to) continue

    const [fx, fy, fz] = el.from
    const [tx, ty, tz] = el.to

    // Blockbench koordinatalari: Y yuqori, o'lchov birlik = 1/16 block
    const w = Math.abs(tx - fx)
    const h = Math.abs(ty - fy)
    const d = Math.abs(tz - fz)
    if (w < 0.001 && h < 0.001 && d < 0.001) continue

    const geo = new THREE.BoxGeometry(w, h, d)

    // UV mapping — har bir yuz uchun
    const texW = bbmodel.resolution?.width || 64
    const texH = bbmodel.resolution?.height || 64
    const mat = buildFaceMaterials(el.faces, textures, texW, texH, defaultMat)

    const mesh = new THREE.Mesh(geo, mat)

    // Markaz pozitsiya
    mesh.position.set(
      (fx + tx) / 2 - 8,
      (fy + ty) / 2 - 8,
      (fz + tz) / 2 - 8
    )

    // Rotation (Blockbench pivot + angle)
    if (el.rotation) {
      const { angle, axis, origin } = el.rotation
      if (angle && axis && origin) {
        const rad = (angle * Math.PI) / 180
        const ox = (origin[0] || 0) - 8
        const oy = (origin[1] || 0) - 8
        const oz = (origin[2] || 0) - 8

        // pivot atrofida aylantirish
        const pivot = new THREE.Object3D()
        pivot.position.set(ox, oy, oz)
        mesh.position.sub(pivot.position)
        if (axis === 'x') mesh.rotation.x = rad
        if (axis === 'y') mesh.rotation.y = rad
        if (axis === 'z') mesh.rotation.z = rad
        mesh.position.add(pivot.position)
      }
    }

    group.add(mesh)
  }

  // Modelni markazga joylashtirish
  const box = new THREE.Box3().setFromObject(group)
  const center = new THREE.Vector3()
  box.getCenter(center)
  group.position.sub(center)

  return group
}

// Barcha elementlarni (nested) yoyib olish
function flattenElements(bbmodel) {
  const out = []
  const elMap = new Map()

  for (const el of (bbmodel.elements || [])) {
    elMap.set(el.uuid || el.id || Math.random(), el)
  }

  function walk(node) {
    if (typeof node === 'string') {
      const el = elMap.get(node) || [...elMap.values()].find(e => e.uuid === node)
      if (el) out.push(el)
    } else if (Array.isArray(node)) {
      for (const n of node) walk(n)
    } else if (node && typeof node === 'object') {
      if (node.from && node.to) {
        out.push(node)
      } else if (node.children) {
        for (const c of node.children) walk(c)
      }
    }
  }

  // Outliner dan o'tish
  if (Array.isArray(bbmodel.outliner)) {
    for (const n of bbmodel.outliner) walk(n)
  } else {
    // Fallback: to'g'ridan elements
    for (const el of (bbmodel.elements || [])) out.push(el)
  }

  // Duplicate bo'lmasa yana bir marta add
  if (out.length === 0) {
    for (const el of (bbmodel.elements || [])) out.push(el)
  }

  return out
}

// Yuz materiallari (BoxGeometry yuzi tartibi: +x,-x,+y,-y,+z,-z)
function buildFaceMaterials(faces, textures, texW, texH, defaultMat) {
  if (!faces) return defaultMat

  const faceOrder = ['east', 'west', 'up', 'down', 'south', 'north']

  return faceOrder.map(side => {
    const face = faces[side]
    if (!face || face.uv == null) return defaultMat.clone()

    const [u1, v1, u2, v2] = face.uv
    const texIdx = face.texture ?? 0
    const tex = textures[texIdx]

    if (!tex) return defaultMat.clone()

    const cloned = tex.clone()
    cloned.needsUpdate = true

    // UV offset + repeat hisoblash
    const pu1 = Math.min(u1, u2) / texW
    const pv1 = 1 - Math.max(v1, v2) / texH
    const pu2 = Math.max(u1, u2) / texW
    const pv2 = 1 - Math.min(v1, v2) / texH

    cloned.offset.set(pu1, pv1)
    cloned.repeat.set(pu2 - pu1, pv2 - pv1)
    cloned.wrapS = THREE.ClampToEdgeWrapping
    cloned.wrapT = THREE.ClampToEdgeWrapping

    return new THREE.MeshLambertMaterial({
      map: cloned,
      transparent: true,
      alphaTest: 0.05,
      side: THREE.FrontSide
    })
  })
}

// =====================================================
// REMOTE FETCH
// =====================================================
async function fetchBBModel(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

// =====================================================
// SCENE SETUP
// =====================================================
function createScene(canvas, bgColor = 0x0d0d1a) {
  const w = canvas.clientWidth || canvas.width || 280
  const h = canvas.clientHeight || canvas.height || 340

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(w, h)
  renderer.setClearColor(bgColor, 0)  // transparent bg
  // Shader precision — X4713 warning ni kamaytirish
  renderer.capabilities.precision = 'mediump'

  const scene = new THREE.Scene()

  // Kamera
  const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000)
  camera.position.set(0, 0, 30)

  // Yorug'lik
  const ambient = new THREE.AmbientLight(0xffffff, 0.8)
  scene.add(ambient)
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.2)
  dirLight.position.set(5, 10, 8)
  scene.add(dirLight)
  const fillLight = new THREE.DirectionalLight(0x8888ff, 0.4)
  fillLight.position.set(-5, -5, -8)
  scene.add(fillLight)

  return { renderer, scene, camera }
}

// =====================================================
// ASOSIY FUNKSIYA: render
// =====================================================

/**
 * Kosmetikani 3D canvas da render qiladi
 * @param {object} item - cosmetics_catalog.json item
 * @param {HTMLCanvasElement} canvas - maqsadli canvas
 * @param {object} opts
 * @param {number} opts.rotateSpeed - aylanish tezligi
 * @param {boolean} opts.autoFit - kameraga moslash
 */
async function renderCosmetic(item, canvas, opts = {}) {
  const { rotateSpeed = 0.6, autoFit = true } = opts

  // Avval bu canvas uchun eski render ni to'xtatamiz
  stopRender(canvas.id || canvas)

  const { renderer, scene, camera } = createScene(canvas)

  // Loading indikator
  const ctx2d = null  // WebGL ishlatamiz, 2D yo'q

  let group

  try {
    // Model keshda bormi?
    if (_modelCache.has(item.id)) {
      group = _modelCache.get(item.id).clone(true)
    } else {
      // 1. BBModel ni yuklaymiz
      const bbmodel = await fetchBBModel(item.file_url)

      // 2. Parse qilamiz
      group = parseBBModel(bbmodel)
      _modelCache.set(item.id, group.clone(true))
    }
  } catch (err) {
    console.warn('BBModel yuklanmadi, icon bilan almashtirish:', err.message)
    // Fallback: icon_url dan flat sprite
    group = await makeFallbackSprite(item)
  }

  scene.add(group)

  // Kamerani model ga moslashtirish
  if (autoFit) {
    fitCamera(camera, group)
  }

  // Animatsiya
  let angle = 0
  let rafId

  function animate() {
    rafId = requestAnimationFrame(animate)
    angle += rotateSpeed * 0.01
    group.rotation.y = angle

    // Yon-yon tebranish
    group.rotation.x = Math.sin(angle * 0.5) * 0.08
    group.position.y = Math.sin(angle * 0.7) * 0.3

    renderer.render(scene, camera)
  }

  animate()

  // Canvas qayta o'lchamini kuzatish
  const resizeObserver = new ResizeObserver(() => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (w > 0 && h > 0) {
      renderer.setSize(w, h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
  })
  resizeObserver.observe(canvas)

  // Saqlash (to'xtatish uchun)
  const id = canvas.id || ('canvas_' + Math.random())
  _sceneMap.set(canvas, { renderer, scene, camera, group, rafId, resizeObserver })
}

/**
 * Render ni to'xtatadi va xotirani tozalaydi
 */
function stopRender(canvas) {
  const state = _sceneMap.get(canvas)
  if (!state) return
  cancelAnimationFrame(state.rafId)
  state.resizeObserver?.disconnect()
  state.renderer.dispose()
  _sceneMap.delete(canvas)
}

/**
 * Kamerani modellga moslashtirish
 */
function fitCamera(camera, obj) {
  const box = new THREE.Box3().setFromObject(obj)
  const size = new THREE.Vector3()
  box.getSize(size)
  const maxDim = Math.max(size.x, size.y, size.z)
  const fov = camera.fov * (Math.PI / 180)
  let camDist = Math.abs(maxDim / Math.sin(fov / 2)) * 0.7

  // Minimum va maximum chegaralar
  camDist = Math.max(8, Math.min(camDist, 80))
  camera.position.set(0, size.y * 0.05, camDist)
  camera.lookAt(0, 0, 0)
}

/**
 * Fallback: icon_url dan flat sprite
 */
function makeFallbackSprite(item) {
  return new Promise((resolve) => {
    if (!item.icon_url) {
      const g = new THREE.Group()
      const geo = new THREE.BoxGeometry(4, 4, 4)
      const mat = new THREE.MeshLambertMaterial({ color: 0x7a22ee })
      g.add(new THREE.Mesh(geo, mat))
      resolve(g)
      return
    }

    const loader = new THREE.TextureLoader()
    loader.load(
      item.icon_url,
      (tex) => {
        tex.magFilter = THREE.NearestFilter
        tex.minFilter = THREE.NearestFilter
        tex.colorSpace = THREE.SRGBColorSpace

        const aspect = tex.image ? tex.image.width / tex.image.height : 1
        const h = 12
        const w = h * aspect

        const geo = new THREE.PlaneGeometry(w, h)
        const mat = new THREE.MeshLambertMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.05,
          side: THREE.DoubleSide
        })
        const g = new THREE.Group()
        g.add(new THREE.Mesh(geo, mat))
        resolve(g)
      },
      undefined,
      () => {
        const g = new THREE.Group()
        const geo = new THREE.BoxGeometry(4, 4, 4)
        const mat = new THREE.MeshLambertMaterial({ color: 0x7a22ee })
        g.add(new THREE.Mesh(geo, mat))
        resolve(g)
      }
    )
  })
}

// =====================================================
// CAPE 3D RENDERER (skinview3d bilan)
// =====================================================

/**
 * Plashni 3D render qilish — skinview3d viewer bilan lekin skin ko'rinmaydi
 */
function renderCape3D(item, canvas, skinview3dLib) {
  if (!skinview3dLib) return

  stopRender(canvas)

  const w = canvas.clientWidth || 280
  const h = canvas.clientHeight || 340

  let capeViewer
  try {
    capeViewer = new skinview3dLib.SkinViewer({
      canvas,
      width: w,
      height: h
    })

    // Faqat plash ko'rinsin — skin transparent
    // Steve default skin ni yuklaymiz lekin opacity 0 qilamiz
    const transparentSkin = createTransparentSkin()
    capeViewer.loadSkin(transparentSkin).catch(() => {})

    if (item.tex) {
      capeViewer.loadCape(item.tex, {
        backEquipment: item.kind === 'wing' ? 'elytra' : 'cape'
      }).catch(() => {})
    }

    capeViewer.autoRotate = true
    capeViewer.autoRotateSpeed = 0.8
    capeViewer.animation = new skinview3dLib.IdleAnimation()
    capeViewer.controls.enableZoom = false
    capeViewer.controls.enablePan = false
    capeViewer.zoom = 0.9

    // Saqlab qo'yamiz (tozalash uchun)
    _sceneMap.set(canvas, { isSkinViewer: true, viewer: capeViewer })
  } catch (err) {
    console.error('Cape viewer xatosi:', err)
  }
}

/**
 * Shaffof (invisible) skin texturas yaratish
 * Player body ko'rinmaydi, faqat plash ko'rinadi
 */
function createTransparentSkin() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  // Bo'sh — to'liq shaffof canvas
  return c.toDataURL('image/png')
}

// =====================================================
// EKSPORT
// =====================================================
module.exports = {
  renderCosmetic,
  renderCape3D,
  stopRender,
  parseBBModel,
  createTransparentSkin
}
