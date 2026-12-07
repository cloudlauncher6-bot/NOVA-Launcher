const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const AdmZip = require('adm-zip')
const { Client, Authenticator } = require('minecraft-launcher-core')

let mainWindow
let running = false

// =====================================================
// PERSISTENT SETTINGS
// =====================================================

const DEFAULT_PERFORMANCE_SETTINGS = {
  performanceMode: 'balanced',
  ram: 'auto',
  java: 'auto',
  fps: 'unlimited',

  sodium: true,
  lithium: true,
  ferriteCore: true,

  autoStart: false
}

let performanceSettings = {
  ...DEFAULT_PERFORMANCE_SETTINGS
}

function settingsFile() {
  return path.join(
    app.getPath('userData'),
    'neoterra-settings.json'
  )
}

function loadPerformanceSettings() {
  try {
    const file = settingsFile()

    if (!fs.existsSync(file)) {
      performanceSettings = {
        ...DEFAULT_PERFORMANCE_SETTINGS
      }
      return
    }

    const saved = JSON.parse(
      fs.readFileSync(file, 'utf8')
    )

    performanceSettings = {
      ...DEFAULT_PERFORMANCE_SETTINGS,
      ...saved
    }

  } catch (err) {
    console.error(
      'Settings yuklanmadi:',
      err
    )

    performanceSettings = {
      ...DEFAULT_PERFORMANCE_SETTINGS
    }
  }
}

function savePerformanceSettings() {
  try {
    const dir = app.getPath('userData')

    fs.mkdirSync(dir, {
      recursive: true
    })

    fs.writeFileSync(
      settingsFile(),
      JSON.stringify(
        performanceSettings,
        null,
        2
      )
    )

  } catch (err) {
    console.error(
      'Settings saqlanmadi:',
      err
    )
  }
}

ipcMain.handle(
  'get-performance-settings',
  () => {
    return performanceSettings
  }
)

ipcMain.handle(
  'set-performance-settings',
  (event, settings) => {

    performanceSettings = {
      ...performanceSettings,
      ...settings
    }

    savePerformanceSettings()

    return performanceSettings
  }
)


const gameDir = () => path.join(app.getPath('userData'), 'minecraft')
const javaDir = () => path.join(app.getPath('userData'), 'java')
const instanceDir = (version) => path.join(gameDir(), 'instances', String(version))

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 700,
    minWidth: 900,
    minHeight: 600,
    resizable: true,
    useContentSize: true,
    center: true,
    title: 'Neoterra Launcher',
    webPreferences: { nodeIntegration: true, contextIsolation: false }
  })
  mainWindow.setMenuBarVisibility(false)
  mainWindow.loadFile('index.html')
}

app.whenReady().then(() => {
  loadPerformanceSettings()
  createWindow()
})
app.on('window-all-closed', () => app.quit())

// ---------- 1. Versiyalar ro'yxati (Mojang) ----------
ipcMain.handle('get-versions', async () => {
  try {
    const res = await fetch('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json')
    const data = await res.json()
    return data.versions
      .filter((v) => v.type === 'release' && Number(v.id.split('.')[1]) >= 8)
      .map((v) => v.id)
  } catch {
    return ['1.21.4', '1.20.1', '1.19.2']
  }
})

// ---------- 2. Java auto-install ----------
function requiredJava(version) {
  const [, minor, patch = 0] = version.split('.').map(Number)
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21
  if (minor >= 17) return 17
  return 8
}

async function ensureJava(major, send) {
  if (process.platform !== 'win32') return 'java'

  const target = path.join(javaDir(), String(major))
  const find = () => {
    if (!fs.existsSync(target)) return null
    const sub = fs.readdirSync(target).find((d) => fs.existsSync(path.join(target, d, 'bin', 'java.exe')))
    return sub ? path.join(target, sub, 'bin', 'java.exe') : null
  }

  let exe = find()
  if (exe) return exe

  send(`Java ${major} yuklanmoqda…`)
  const url = `https://api.adoptium.net/v3/binary/latest/${major}/ga/windows/x64/jre/hotspot/normal/eclipse`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Java yuklab bo‘lmadi (${res.status})`)

  fs.mkdirSync(target, { recursive: true })
  const zipPath = path.join(target, 'jre.zip')
  fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()))

  send(`Java ${major} o‘rnatilmoqda…`)
  new AdmZip(zipPath).extractAllTo(target, true)
  fs.unlinkSync(zipPath)

  exe = find()
  if (!exe) throw new Error('Java o‘rnatildi, lekin topilmadi')
  return exe
}

// ---------- 3. Fabric ----------
async function installFabric(mcVersion, root) {
  const res = await fetch(`https://meta.fabricmc.net/v2/versions/loader/${mcVersion}`)
  const loaders = await res.json()
  if (!Array.isArray(loaders) || loaders.length === 0) return null // bu versiya uchun Fabric yo'q
  const loaderVersion = (loaders.find((l) => l.loader.stable) || loaders[0]).loader.version

  const pRes = await fetch(
    `https://meta.fabricmc.net/v2/versions/loader/${mcVersion}/${loaderVersion}/profile/json`
  )
  const profile = await pRes.json()

  const dir = path.join(root, 'versions', profile.id)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, `${profile.id}.json`), JSON.stringify(profile))
  return profile.id
}

// ---------- 4. Launch Game ----------
function openLog() {
  const dir = app.getPath('userData')
  fs.mkdirSync(dir, { recursive: true })
  const stream = fs.createWriteStream(path.join(dir, 'game.log'), { flags: 'w' })
  stream.on('error', () => { })
  return stream
}

ipcMain.on('launch-game', async (event, { username, version, loader, server, skin, cape, elytra, cosmeticsSlots }) => {
  if (running) return
  running = true
  const send = (msg) => event.sender.send('game-status', msg)

  try {
    const root = gameDir()

    const autoJava = requiredJava(version)

    let selectedJava =
      performanceSettings.java || 'auto'

    let javaMajor =
      selectedJava === 'auto'
        ? autoJava
        : Number(selectedJava)

    // Zamonaviy Minecraft'ga eski Java berilib qolmasin
    if (
      !Number.isFinite(javaMajor) ||
      javaMajor < autoJava
    ) {
      javaMajor = autoJava
    }

    const javaPath =
      await ensureJava(javaMajor, send)



    const ver = { number: version, type: 'release' }
    if (loader === 'fabric') {
      send('Fabric o‘rnatilmoqda…')
      const fabricId = await installFabric(version, root)
      if (fabricId) {
        ver.custom = fabricId
        lastModsVersion = version
        await ensurePerfMods(version, send) // FPS modlari avtomatik
      } else {
        send(`Fabric ${version} uchun yo‘q, Vanilla ishga tushadi`)
      }
    }

    // =====================================================
    // RAM SETTINGS
    // =====================================================

    const totalGb = Math.floor(
      os.totalmem() / 1024 ** 3
    )

    let maxGb

    const selectedRam =
      performanceSettings.ram || 'auto'


    if (selectedRam === 'auto') {

      // Kompyuter RAMiga qarab avtomatik
      if (totalGb <= 4) {

        maxGb = 2

      } else if (totalGb <= 8) {

        maxGb = 4

      } else if (totalGb <= 12) {

        maxGb = 5

      } else if (totalGb <= 16) {

        maxGb = 6

      } else {

        maxGb = 8

      }

    } else {

      maxGb = Number(selectedRam)

    }


    // Juda katta RAM berib Windowsni qiynamaslik
    const safeMax =
      Math.max(2, totalGb - 2)

    maxGb =
      Math.min(maxGb, safeMax)


    // Noto‘g‘ri qiymatdan himoya
    if (!Number.isFinite(maxGb) || maxGb < 2) {
      maxGb = 2
    }

    const gameDirectory = instanceDir(version)

    fs.mkdirSync(
      gameDirectory,
      { recursive: true }
    )

    // FPS + Performance Mode
    writeMinecraftOptions(
      gameDirectory,
      performanceSettings
    )

    await writeCosmetics(gameDirectory, username, skin, cape, elytra)
    await write3DCosmetics(gameDirectory, username, cosmeticsSlots, version, loader, send)

    send('O‘yin fayllari yuklanmoqda…')
    const log = openLog()
    log.write(`Java: ${javaPath}\nRAM: ${maxGb}G (jami ${totalGb}G)\nPapka: ${gameDirectory}\n\n`)

    const launcher = new Client()
    // Loglar terminalga emas, faylga yoziladi (terminalga yozish o'yinni sekinlashtiradi)
    launcher.on('debug', (e) => log.write(`[debug] ${e}\n`))
    launcher.on('data', (e) => log.write(e))
    launcher.on('progress', (e) => event.sender.send('progress', e))
    launcher.on('close', (code) => {
      running = false
      log.end()
      if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.restore(); mainWindow.focus() }
      event.sender.send('game-closed', code)
    })

    const proc = await launcher.launch({
      authorization: Authenticator.getAuth(username || 'Neoterra_Player'),
      root,
      javaPath,
      version: ver,
      memory: { max: `${maxGb}G`, min: '1G' },
      overrides: { gameDirectory },
      customArgs: [
        '-XX:+UseG1GC',
        '-XX:+UnlockExperimentalVMOptions',
        '-XX:G1NewSizePercent=20',
        '-XX:G1ReservePercent=20',
        '-XX:MaxGCPauseMillis=50',
        '-XX:G1HeapRegionSize=32M'
      ],
      ...(server ? { server: { host: server.host, port: String(server.port || 25565) } } : {})
    })
    if (!proc) throw new Error('O‘yin ishga tushmadi')

    // O'yin ochilgach launcher oynasini yig'amiz: kompyuter resursi o'yinga qoladi
    setTimeout(() => {
      if (running && mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize()
    }, 6000)
  } catch (err) {
    running = false
    event.sender.send('game-error', err.message || String(err))
  }
})

// ---------- 5. Servers ----------
const UA = { 'User-Agent': 'NeoterraLauncher/0.1' }

ipcMain.handle('get-servers', async () => {
  let list = []
  try {
    list = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'servers.json'), 'utf8'))
  } catch { }
  return Promise.all(
    list.map(async (s) => {
      try {
        const r = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(s.ip)}`, {
          headers: UA,
          signal: AbortSignal.timeout(8000)
        })
        const d = await r.json()
        return { ...s, online: !!d.online, players: d.players ? d.players.online : 0, max: d.players ? d.players.max : 0 }
      } catch {
        return { ...s, online: false, players: 0, max: 0 }
      }
    })
  )
})

// ---------- 6. Mods (Modrinth) ----------
const MR = 'https://api.modrinth.com/v2'
const modsDir = (version) => path.join(instanceDir(version), 'mods')
let lastModsVersion = null

// Har bir versiyaga avtomatik o'rnatiladigan FPS modlari
async function ensurePerfMods(version, send) {

  const dir = modsDir(version)

  fs.mkdirSync(
    dir,
    { recursive: true }
  )

  // Fabric API har doim kerak
  const enabledMods = [
    'fabric-api'
  ]

  if (!fs.readdirSync(dir).some((f) => /customskinloader/i.test(f))) {
    enabledMods.push('customskinloader')
  }

  if (performanceSettings.sodium) {
    enabledMods.push('sodium')
  }

  if (performanceSettings.lithium) {
    enabledMods.push('lithium')
  }

  if (performanceSettings.ferriteCore) {
    enabledMods.push('ferrite-core')
  }

  // =================================================
  // O'CHIRILGAN MODLARNI O'CHIRISH
  // =================================================

  const files =
    fs.readdirSync(dir)

  for (const file of files) {

    const lower =
      file.toLowerCase()

    if (
      !performanceSettings.sodium &&
      lower.includes('sodium')
    ) {
      try {
        fs.unlinkSync(
          path.join(dir, file)
        )
      } catch { }
    }

    if (
      !performanceSettings.lithium &&
      lower.includes('lithium')
    ) {
      try {
        fs.unlinkSync(
          path.join(dir, file)
        )
      } catch { }
    }

    if (
      !performanceSettings.ferriteCore &&
      (
        lower.includes('ferritecore') ||
        lower.includes('ferrite-core')
      )
    ) {
      try {
        fs.unlinkSync(
          path.join(dir, file)
        )
      } catch { }
    }
  }

  // =================================================
  // KERAKLI MODLARNI O'RNATISH
  // =================================================

  const seen =
    new Set()

  for (const slug of enabledMods) {

    send(
      `FPS mod tekshirilmoqda: ${slug}…`
    )

    try {

      await downloadMod(
        slug,
        version,
        seen
      )

    } catch (err) {

      console.warn(
        `${slug} o‘rnatilmadi:`,
        err.message
      )
    }
  }
}

ipcMain.handle('mods-search', async (e, { query, version }) => {
  lastModsVersion = version
  const facets = JSON.stringify([['project_type:mod'], [`versions:${version}`], ['categories:fabric']])
  const url = `${MR}/search?query=${encodeURIComponent(query || '')}&facets=${encodeURIComponent(facets)}&limit=20`
  const d = await (await fetch(url, { headers: UA })).json()
  return (d.hits || []).map((h) => ({
    id: h.project_id, title: h.title, desc: h.description, icon: h.icon_url, downloads: h.downloads, author: h.author
  }))
})

async function downloadMod(projectId, version, done) {
  if (done.has(projectId)) return
  done.add(projectId)
  const q = `game_versions=${encodeURIComponent(JSON.stringify([version]))}&loaders=${encodeURIComponent(JSON.stringify(['fabric']))}`
  const versions = await (await fetch(`${MR}/project/${projectId}/version?${q}`, { headers: UA })).json()
  if (!Array.isArray(versions) || versions.length === 0) throw new Error('Bu versiya uchun mos fayl topilmadi')

  const v = versions[0]
  const file = v.files.find((f) => f.primary) || v.files[0]
  const res = await fetch(file.url, { headers: UA })
  if (!res.ok) throw new Error('Yuklab bo‘lmadi')
  fs.mkdirSync(modsDir(version), { recursive: true })
  fs.writeFileSync(path.join(modsDir(version), path.basename(file.filename)), Buffer.from(await res.arrayBuffer()))

  for (const dep of v.dependencies || []) {
    if (dep.dependency_type === 'required' && dep.project_id) {
      try { await downloadMod(dep.project_id, version, done) } catch { }
    }
  }
}

// =====================================================
// PERFORMANCE PROFILES
// =====================================================

const PERFORMANCE_PROFILES = {

  potato: {
    fps: 'unlimited',
    renderDistance: 6,
    simulationDistance: 5,
    graphics: 'fast',
    particles: 'minimal',
    clouds: 'false',
    entityShadows: 'false',
    entityDistanceScaling: '0.5',
    mipmapLevels: 0
  },

  low: {
    fps: '60',
    renderDistance: 8,
    simulationDistance: 6,
    graphics: 'fast',
    particles: 'decreased',
    clouds: 'false',
    entityShadows: 'false',
    entityDistanceScaling: '0.75',
    mipmapLevels: 1
  },

  balanced: {
    fps: '120',
    renderDistance: 10,
    simulationDistance: 8,
    graphics: 'fancy',
    particles: 'decreased',
    clouds: 'false',
    entityShadows: 'true',
    entityDistanceScaling: '1.0',
    mipmapLevels: 2
  },

  high: {
    fps: 'unlimited',
    renderDistance: 14,
    simulationDistance: 10,
    graphics: 'fancy',
    particles: 'all',
    clouds: 'true',
    entityShadows: 'true',
    entityDistanceScaling: '1.5',
    mipmapLevels: 4
  }

}


// =====================================================
// MINECRAFT OPTIONS
// =====================================================

function writeMinecraftOptions(
  gameDirectory,
  settings
) {

  const file =
    path.join(
      gameDirectory,
      'options.txt'
    )

  let lines = []

  try {
    if (fs.existsSync(file)) {
      lines = fs
        .readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
    }
  } catch { }

  const options = new Map()

  for (const line of lines) {

    const index =
      line.indexOf(':')

    if (index === -1) continue

    const key =
      line.slice(0, index)

    const value =
      line.slice(index + 1)

    options.set(key, value)
  }

  const mode =
    settings.performanceMode || 'balanced'

  const profile =
    PERFORMANCE_PROFILES[mode] ||
    PERFORMANCE_PROFILES.balanced

  const fps =
    settings.fps || profile.fps

  const fpsValue =
    fps === 'unlimited'
      ? '260'
      : String(fps)

  options.set(
    'maxFps',
    fpsValue
  )

  options.set(
    'renderDistance',
    String(profile.renderDistance)
  )

  options.set(
    'simulationDistance',
    String(profile.simulationDistance)
  )

  options.set(
    'graphics',
    profile.graphics
  )

  options.set(
    'particles',
    profile.particles
  )

  options.set(
    'clouds',
    profile.clouds
  )

  options.set(
    'entityShadows',
    profile.entityShadows
  )

  options.set(
    'entityDistanceScaling',
    profile.entityDistanceScaling
  )

  options.set(
    'mipmapLevels',
    String(profile.mipmapLevels)
  )

  fs.mkdirSync(
    gameDirectory,
    { recursive: true }
  )

  fs.writeFileSync(
    file,
    [...options.entries()]
      .map(([key, value]) =>
        `${key}:${value}`
      )
      .join('\n')
  )
}

// FPS modlarini bir marta o'rnatadi (mavjud bo'lmaganini belgilab qo'yadi, qayta urinmaydi)

ipcMain.handle('mods-install', async (e, { id, version }) => { lastModsVersion = version; await downloadMod(id, version, new Set()); return true })
ipcMain.handle('mods-list', (e, version) => {
  const v = version || lastModsVersion
  if (!v || !fs.existsSync(modsDir(v))) return []
  return fs.readdirSync(modsDir(v)).filter((f) => f.endsWith('.jar'))
})
ipcMain.handle('mods-remove', (e, arg) => {
  const file = typeof arg === 'string' ? arg : arg.file
  const v = (typeof arg === 'object' && arg.version) || lastModsVersion
  fs.unlinkSync(path.join(modsDir(v), path.basename(file)))
  return true
})

function prioritizeLocalSkin(gameDirectory) {
  const file = path.join(gameDirectory, 'CustomSkinLoader', 'CustomSkinLoader.json')
  if (!fs.existsSync(file)) return
  try {
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!Array.isArray(cfg.loadlist)) return
    const i = cfg.loadlist.findIndex((e) => e && (e.name === 'LocalSkin' || (e.type === 'Legacy' && /LocalSkin/i.test(String(e.skin || '')))))
    if (i > 0) {
      const [entry] = cfg.loadlist.splice(i, 1)
      cfg.loadlist.unshift(entry)
      fs.writeFileSync(file, JSON.stringify(cfg, null, 2))
    }
  } catch (err) {
    console.warn('CustomSkinLoader sozlamasi o‘zgartirilmadi:', err.message)
  }
}

async function writeCosmetics(gameDirectory, username, skinSrc, capeSrc, elytraSrc) {
  try {
    const name = String(username || '').replace(/[^A-Za-z0-9_]/g, '')
    if (!name) return
    const base = path.join(gameDirectory, 'CustomSkinLoader', 'LocalSkin')
    const toBuf = async (src) => {
      if (!src) return null
      if (src.startsWith('data:')) return Buffer.from(src.split(',')[1], 'base64')
      const r = await fetch(src, { headers: UA, signal: AbortSignal.timeout(8000) })
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null
    }
    for (const [dir, src] of [['skins', skinSrc], ['capes', capeSrc], ['elytras', elytraSrc]]) {
      fs.mkdirSync(path.join(base, dir), { recursive: true })
      const file = path.join(base, dir, `${name}.png`)
      const buf = await toBuf(src)
      if (buf) fs.writeFileSync(file, buf)
      else if (fs.existsSync(file)) fs.unlinkSync(file)
    }
    prioritizeLocalSkin(gameDirectory)
  } catch (err) {
    console.warn('Skin/plash/qanot yozilmadi:', err.message)
  }
}

async function write3DCosmetics(gameDirectory, username, slots, version, loader, send) {
  try {
    const nick = String(username || 'Player').trim()
    const cleanSlots = slots || {}

    // 1. mcmodhub_cosmetics.json ni instance papkasiga yozamiz
    const cosmeticsConfig = {
      self: {
        nick,
        userId: "00000000-0000-0000-0000-000000000001",
        slots: cleanSlots,
        writtenAt: Date.now()
      }
    }
    fs.writeFileSync(
      path.join(gameDirectory, 'mcmodhub_cosmetics.json'),
      JSON.stringify(cosmeticsConfig, null, 2),
      'utf8'
    )

    // 2. mcmodhub_catalog.json ni instance papkasiga ko'chiramiz
    const localCatalog = path.join(app.getAppPath(), 'cosmetics_catalog.json')
    const targetCatalog = path.join(gameDirectory, 'mcmodhub_catalog.json')
    if (fs.existsSync(localCatalog)) {
      fs.copyFileSync(localCatalog, targetCatalog)
    }

    // 3. Agar versiya 1.20.1 va Fabric bo'lsa, maxsus kosmetika modini mods papkasiga o'rnatamiz
    if (loader === 'fabric' && (version === '1.20.1' || String(version).startsWith('1.20'))) {
      const srcMod = path.join(app.getAppPath(), 'assets', 'mods', 'mcmodhub-cosmetics-fabric-1.0.0.jar')
      const targetModsDir = path.join(gameDirectory, 'mods')
      fs.mkdirSync(targetModsDir, { recursive: true })
      if (fs.existsSync(srcMod)) {
        const destMod = path.join(targetModsDir, 'mcmodhub-cosmetics-fabric-1.0.0.jar')
        fs.copyFileSync(srcMod, destMod)
        if (send) send('3D Lunar kosmetikalar tizimi faollashtirildi…')
      }
    }
  } catch (err) {
    console.warn('3D kosmetika yozishda xato:', err.message)
  }
}

// ---------- 7. Skin ----------
// 3D model va skinlar galereyasi uchun: skinning TEXTURASI (64x64 PNG)
ipcMain.handle('get-skin', async (e, nick) => {
  const name = encodeURIComponent(String(nick || '').replace(/[^A-Za-z0-9_]/g, '') || 'Steve')
  for (const url of [`https://mc-heads.net/skin/${name}`, `https://minotar.net/skin/${name}`]) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000) })
      if (!r.ok) continue
      return 'data:image/png;base64,' + Buffer.from(await r.arrayBuffer()).toString('base64')
    } catch { }
  }
  return null
})

// Plash teksturasi (URL yoki capes/ papkasidagi lokal fayl)
const capeCache = new Map()
ipcMain.handle('get-cape', async (e, src) => {
  src = String(src || '')
  if (capeCache.has(src)) return capeCache.get(src)
  try {
    let buf
    if (/^https:\/\//.test(src)) {
      const r = await fetch(src, { headers: UA, signal: AbortSignal.timeout(8000) })
      if (!r.ok) return null
      buf = Buffer.from(await r.arrayBuffer())
    } else {
      buf = fs.readFileSync(path.join(__dirname, 'capes', path.basename(src)))
    }
    const data = 'data:image/png;base64,' + buf.toString('base64')
    capeCache.set(src, data)
    return data
  } catch { return null }
})

// Tayyor 2D rasm (to'liq bo'yli render). 3D model uchun YARAMAYDI,
// faqat oddiy <img> da ko'rsatoijhgfhjkvmcckish uchun ishlatiladi.
ipcMain.handle('get-skin-render', async (e, nick) => {
  const name = encodeURIComponent(String(nick || '').replace(/[^A-Za-z0-9_]/g, '') || 'Steve')
  const urls = [
    `https://visage.surgeplay.com/full/512/${name}`,
    `https://crafatar.com/renders/body/${name}?overlay=true`,
    `https://minotar.net/armor/body/${name}/300.png`
  ]
  for (const url of urls) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(6000) })
      if (!r.ok) continue
      return 'data:image/png;base64,' + Buffer.from(await r.arrayBuffer()).toString('base64')
    } catch { }
  }
  return null
})

ipcMain.on('get-user-dir', (e) => { e.returnValue = app.getPath('userData') })


// =====================================================
// WINDOWS AUTO START
// =====================================================

ipcMain.handle(
  'set-auto-start',
  (event, enabled) => {

    if (process.platform !== 'win32') {
      return false
    }

    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled)
    })

    performanceSettings.autoStart =
      Boolean(enabled)

    savePerformanceSettings()

    return true
  }
)



