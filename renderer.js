const { createClient } = require('@supabase/supabase-js')

// Supabase URL va Anon Key laringizni qo'ying (Supabase Dashboard -> Project Settings -> API)
const SUPABASE_URL = 'https://sxwmqeggyqutqcfxhmpn.supabase.co'
const SUPABASE_KEY = 'sb_publishable_5GygMLXl4i1WoOwGCsY1fg_XElRzK7y'
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

const { ipcRenderer } = require('electron')

const $ = (s) => document.querySelector(s)
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const playBtn = $('#play')
const playTitle = playBtn.querySelector('span')
const playVer = $('#playVer')
const nickEl = $('#nick')
const bar = $('#bar')
const verSel = $('#versionSel')
const lobby = $('.lobby')

let loader = 'vanilla'

function toast(msg, ms = 3500) {
  const t = $('#toast')
  t.textContent = msg
  t.style.display = 'block'
  clearTimeout(toast.id)
  toast.id = setTimeout(() => (t.style.display = 'none'), ms)
}

// ---------- O'yin ----------
function label() {
  return (loader === 'fabric' ? 'Fabric ' : 'Vanilla ') + (verSel.value || '')
}

function reset() {
  playBtn.disabled = false
  playTitle.textContent = 'O‘YNASH'
  playVer.textContent = label()
  bar.style.width = '0%'
}

function startGame(server, version) {
  const v = version || verSel.value
  if (!v || playBtn.disabled) return
  playBtn.disabled = true
  playTitle.textContent = 'TAYYORLANMOQDA'
  toast(loader === 'fabric'
    ? 'O‘yin tayyorlanmoqda… 3D kosmetikalar faollashtirilmoqda!'
    : 'O‘yin tayyorlanmoqda… (3D kosmetikalar chiqishi uchun Fabric 1.20.1 tavsiya etiladi)', 5000)
  const capeItem = MARKET_CAPES.find(c => c.id === localStorage.getItem('userCapeId'))
  const wingItem = MARKET_WINGS.find(w => w.id === localStorage.getItem('userWingId'))
  const cosmeticsSlots = typeof getCosmeticsSlots === 'function' ? getCosmeticsSlots() : JSON.parse(localStorage.getItem('cosmetics_slots') || '{}')
  ipcRenderer.send('launch-game', {
    username: nickEl.textContent.trim(),
    version: v,
    loader,
    server,
    skin: window.currentSkinSrc || null,
    cape: capeItem ? capeItem.tex : null,
    elytra: wingItem ? wingItem.tex : null,
    cosmeticsSlots
  })
}

ipcRenderer.invoke('get-versions').then((list) => {
  verSel.innerHTML = list.map((v) => `<option>${v}</option>`).join('')
  if (list.includes('1.20.1')) verSel.value = '1.20.1'
  reset()
})
verSel.addEventListener('change', reset)

document.querySelectorAll('.ld').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('.ld.sel').classList.remove('sel')
    btn.classList.add('sel')
    loader = btn.dataset.l
    reset()
  })
})

playBtn.addEventListener('click', () => startGame())

ipcRenderer.on('game-status', (e, msg) => { playVer.textContent = msg; toast(msg) })
ipcRenderer.on('progress', (e, p) => {
  if (!p.total) return
  const pct = Math.round((p.task / p.total) * 100)
  bar.style.width = pct + '%'
  playTitle.textContent = pct >= 100 ? 'OCHILMOQDA' : 'YUKLANMOQDA'
})
ipcRenderer.on('game-closed', reset)
ipcRenderer.on('game-error', (e, msg) => {
  console.error(msg)
  playTitle.textContent = 'XATO'
  playVer.textContent = msg
  toast('Xato: ' + msg, 6000)
  setTimeout(reset, 5000)
})

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t =>
      t.classList.remove('active')
    );
    tab.classList.add('active');

    const page = tab.dataset.page;
    lobby.dataset.page = page;

    if (page === 'mods') {
      $('#modFor').textContent = `(Fabric ${verSel.value})`;
      loadInstalled();
      if (!$('#modResults').children.length) searchMods();
    }

    if (page === 'servers') loadServers();
    if (page === 'skins') skShow();
  });
});


// ---------- Modlar (Modrinth) ----------
async function searchMods() {
  const box = $('#modResults')
  $('#modFor').textContent = `(Fabric ${verSel.value})`
  box.innerHTML = '<p class="muted">Qidirilmoqda…</p>'
  try {
    const list = await ipcRenderer.invoke('mods-search', { query: $('#modQuery').value, version: verSel.value })
    box.innerHTML = list.length
      ? list.map((m) => `
        <div class="mod">
          ${m.icon ? `<img src="${esc(m.icon)}" alt="" />` : '<div class="ph"></div>'}
          <div><b>${esc(m.title)}</b><small>${esc(m.author)} • ${Number(m.downloads).toLocaleString()} marta yuklangan</small><p>${esc(m.desc)}</p></div>
          <button class="get" data-id="${esc(m.id)}">O‘rnatish</button>
        </div>`).join('')
      : '<p class="muted">Hech narsa topilmadi</p>'
  } catch {
    box.innerHTML = '<p class="muted">Qidirib bo‘lmadi. Internetni tekshiring.</p>'
  }
}

async function loadInstalled() {
  const files = await ipcRenderer.invoke('mods-list')
  $('#modInstalled').innerHTML = files.length
    ? files.map((f) => `<div class="mod"><div class="ph"></div><div><b>${esc(f)}</b></div><button class="get del" data-file="${esc(f)}">O‘chirish</button></div>`).join('')
    : '<p class="muted">Hali mod o‘rnatilmagan</p>'
}

$('#modSearch').addEventListener('click', searchMods)
$('#modQuery').addEventListener('keydown', (e) => { if (e.key === 'Enter') searchMods() })

$('#modResults').addEventListener('click', async (e) => {
  const b = e.target.closest('.get')
  if (!b) return
  b.disabled = true
  b.textContent = 'Yuklanmoqda…'
  try {
    await ipcRenderer.invoke('mods-install', { id: b.dataset.id, version: verSel.value })
    b.textContent = 'O‘rnatildi ✓'
    loadInstalled()
    if (loader !== 'fabric') toast('Modlar ishlashi uchun bosh sahifada Fabric ni tanlang')
  } catch {
    b.textContent = 'Mos emas'
    toast('Bu mod tanlangan versiya uchun topilmadi')
  }
})

$('#modInstalled').addEventListener('click', async (e) => {
  const b = e.target.closest('.del')
  if (!b) return
  await ipcRenderer.invoke('mods-remove', b.dataset.file)
  loadInstalled()
})

// ---------- Serverlar ----------
async function loadServers() {
  const box = $('#serverList')
  box.innerHTML = '<p class="muted">Tekshirilmoqda…</p>'
  const list = await ipcRenderer.invoke('get-servers')
  box.innerHTML = list.length
    ? list.map((s, i) => `
      <div class="srv">
        <span class="st ${s.online ? 'on' : ''}"></span>
        <div><b>${esc(s.name)}</b><small>${esc(s.ip)} • ${esc(s.version || '')}</small><p>${esc(s.desc || '')}</p></div>
        <span class="cnt">${s.online ? `${s.players} / ${s.max}` : 'Oflayn'}</span>
        <button class="get" data-i="${i}" ${s.online ? '' : 'disabled'}>Ulanish</button>
      </div>`).join('')
    : '<p class="muted">servers.json bo‘sh</p>'
  box.onclick = (e) => {
    const b = e.target.closest('.get')
    if (!b) return
    const s = list[b.dataset.i]
    startGame({ host: s.ip, port: s.port || 25565 }, s.version)
  }
}


// ---------- Profil: nik va 3D skin ----------
const fs = require('fs')
const pathMod = require('path')
let skinview3d = null
let viewer = null

try {
  const file = pathMod.join(__dirname, 'node_modules', 'skinview3d', 'bundles', 'skinview3d.bundle.js')
  const mod = { exports: {} }
  new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports)
  skinview3d = mod.exports
} catch (err) {
  console.error('skinview3d yuklanmadi:', err)
}

// ---------- Cosmetic 3D Renderer (Three.js bbmodel) ----------
let cosmetic3d = null
try {
  cosmetic3d = require('./cosmetic3d')
} catch (err) {
  console.error('cosmetic3d yuklanmadi:', err)
}

function sizeViewer() {
  if (!viewer) return
  const h = Math.round(Math.min(window.innerHeight * 0.58, 440))
  const w = Math.round(h * 0.7 * (viewer._wingMode ? WING_WIDTH : 1))
  viewer.setSize(w, h)
}

function initViewer() {
  if (!skinview3d) {
    $('#skinCanvas').style.display = 'none'
    toast('3D skin ishlamadi. Terminalda npm install qiling', 6000)
    return
  }
  viewer = new skinview3d.SkinViewer({ canvas: $('#skinCanvas'), width: 300, height: 420 })
  viewer.animation = new skinview3d.IdleAnimation()
  viewer.autoRotate = true
  viewer.autoRotateSpeed = 0.6
  viewer.controls.enableZoom = false
  viewer.controls.enablePan = false
  sizeViewer()
}

// Steve default skin (64x64 vanilla) — internet yo'q bo'lsa ham ishlaydi
const STEVE_SKIN_URL = 'https://textures.minecraft.net/texture/1a4af718455d4aab528e7a61f86fa25e6a369d1768dcb13f7df319a713eb810'

let skinLoadToken = 0
async function loadSkin() {
  if (!viewer) return
  const token = ++skinLoadToken
  try {
    const nick = nickEl.textContent.trim()
    const custom = localStorage.getItem('skinPath')
    const saved = localStorage.getItem('skinData')

    let src = saved || (custom && fs.existsSync(custom)
      ? 'data:image/png;base64,' + fs.readFileSync(custom).toString('base64')
      : null)

    if (!src) {
      // Supabase'da skin bo'lsa o'shani olamiz
      try {
        const { data } = supabase.storage.from('skins').getPublicUrl(`${nick}.png`)
        const url = `${data.publicUrl}?t=${Date.now()}`
        const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(4000) })
        if (r.ok) src = url
      } catch { }
    }

    // Mojang/Minotar'dan
    if (!src) {
      try {
        src = await ipcRenderer.invoke('get-skin', nick)
      } catch { }
    }

    // Fallback: Steve default skin
    if (!src) {
      try {
        const r = await fetch(STEVE_SKIN_URL, { signal: AbortSignal.timeout(5000) })
        if (r.ok) {
          const buf = await r.arrayBuffer()
          const b64 = Buffer.from(buf).toString('base64')
          src = `data:image/png;base64,${b64}`
        }
      } catch { }
    }

    window.baseSkinSrc = src || null
    if (src && window.NovaOutfits) src = await window.NovaOutfits.applyEquipped(src)
    if (token !== skinLoadToken) return
    window.currentSkinSrc = src || null
    if (src) {
      await viewer.loadSkin(src)
    }
    // Lobby da tanlangan kosmetikani ko'rsatamiz
    applyLobbyCape()
  } catch (err) {
    console.error('Skin yuklanmadi:', err)
  }
}
nickEl.textContent = localStorage.getItem('nick') || 'Player'
nickEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nickEl.blur() } })
nickEl.addEventListener('blur', () => {
  const n = nickEl.textContent.replace(/[^A-Za-z0-9_]/g, '').slice(0, 16) || 'Player'
  nickEl.textContent = n
  localStorage.setItem('nick', n)
  loadSkin()
})

$('#skinFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  if (!/\.png$/i.test(f.name)) return toast('Skin PNG fayl bo‘lishi kerak')

  // 1. Foydalanuvchi nikini olamiz
  const nick = nickEl.textContent.trim()
  localStorage.setItem('skinPath', f.path)

  // 2. Faylni kompyuterdan o'qib, Supabase Storage (bulut) ga yuklaymiz
  try {
    toast('Skin serverga yuklanmoqda…')

    // Node.js 'fs' orqali tanlangan faylni o'qiymiz
    const fileBuffer = fs.readFileSync(f.path)

    // Supabase'dagi 'skins' papkasiga "NICK.png" nomi bilan yuklaymiz
    const { error } = await supabase.storage
      .from('skins')
      .upload(`${nick}.png`, fileBuffer, {
        contentType: 'image/png',
        upsert: true // Agar avval skin bo'lsa, ustidan yangilab yozadi
      })

    if (error) throw error

    toast('Skin serverga yuklandi ✓')
    loadSkin() // Ekranni yangilash
  } catch (err) {
    console.error('Supabase xatosi:', err)
    toast('Serverga yuklashda xatolik: ' + err.message)
  }
})
$('#skinReset').addEventListener('click', () => { localStorage.removeItem('skinPath'); loadSkin() })

window.addEventListener('resize', sizeViewer)
new MutationObserver(() => { if (viewer) viewer.renderPaused = lobby.dataset.page !== 'home' })
  .observe(lobby, { attributes: true, attributeFilter: ['data-page'] })




// ---------- Skinlar bo'limi ----------
const SK_CATS = ["Anime", "O'g'il bola", "Kulgili", "Qorong'i", "Qiz", "Jangchi", "Qora", "Yoqimli", "Yutuber", "Klassik", "Toj", "Kiber", "Robot", "Hayvon", "Mening"]
let skAll = []
let skSort = 'all'
let skCat = ''
let skCur = null
let skDet = null
let skWalk = false
const skImg = new Map()

const skUses = () => JSON.parse(localStorage.getItem('skinUses') || '{}')

function skLoadList() {
  let base = []
  try { base = JSON.parse(fs.readFileSync(pathMod.join(__dirname, 'skins.json'), 'utf8')) } catch { }
  const mine = JSON.parse(localStorage.getItem('mySkins') || '[]')
  skAll = [...base.map((s) => ({ ...s, id: s.id || s.nick || s.file || s.name })), ...mine]
}

async function skData(s) {
  if (skImg.has(s.id)) return skImg.get(s.id)
  let url = null
  try {
    if (s.data) url = s.data
    else if (s.file) url = 'data:image/png;base64,' + fs.readFileSync(pathMod.join(__dirname, s.file)).toString('base64')
    else if (s.nick) url = await ipcRenderer.invoke('get-skin', s.nick)
  } catch { }
  skImg.set(s.id, url)
  return url
}

// skinning old tomon rasmini chizish (eski 64x32 va yangi 64x64 formatlar)
function skDraw(canvas, url) {
  const img = new Image()
  img.onload = () => {
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, 16, 32)
    const old = img.height === 32
    const p = (sx, sy, w, h, dx, dy, flip) => {
      if (flip) {
        ctx.save(); ctx.translate(dx + w, dy); ctx.scale(-1, 1)
        ctx.drawImage(img, sx, sy, w, h, 0, 0, w, h); ctx.restore()
      } else ctx.drawImage(img, sx, sy, w, h, dx, dy, w, h)
    }
    p(8, 8, 8, 8, 4, 0)
    p(20, 20, 8, 12, 4, 8)
    p(44, 20, 4, 12, 0, 8)
    old ? p(44, 20, 4, 12, 12, 8, true) : p(36, 52, 4, 12, 12, 8)
    p(4, 20, 4, 12, 4, 20)
    old ? p(4, 20, 4, 12, 8, 20, true) : p(20, 52, 4, 12, 8, 20)
    p(40, 8, 8, 8, 4, 0)
    if (!old) { p(20, 36, 8, 12, 4, 8); p(44, 36, 4, 12, 0, 8); p(52, 52, 4, 12, 12, 8); p(4, 36, 4, 12, 4, 20); p(4, 52, 4, 12, 8, 20) }
  }
  img.src = url
}

function skRenderCats() {
  $('#skCats').innerHTML = SK_CATS
    .map((c) => `<button class="sk-cat ${c === skCat ? 'sel' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')
}

function skRender() {
  const q = $('#skQuery').value.trim().toLowerCase()
  const uses = skUses()
  let list = skAll.filter((s) => (!skCat || s.category === skCat) && (!q || `${s.name} ${s.author || ''}`.toLowerCase().includes(q)))
  if (skSort === 'uses') list = [...list].sort((a, b) => (uses[b.id] || 0) - (uses[a.id] || 0))
  if (skSort === 'new') list = [...list].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))

  $('#skGrid').innerHTML = list.length
    ? list.map((s) => `<button class="sk-card" data-id="${esc(s.id)}"><canvas width="16" height="32"></canvas><span class="sk-n">${uses[s.id] || 0}</span><small>${esc(s.name)}</small></button>`).join('')
    : '<p class="muted">Skin topilmadi</p>'

  const cards = [...$('#skGrid').querySelectorAll('.sk-card')]
  let i = 0
  const worker = async () => {
    while (i < cards.length) {
      const c = cards[i++]
      const url = await skData(list.find((x) => x.id === c.dataset.id))
      if (url) skDraw(c.querySelector('canvas'), url)
    }
  }
  Promise.all([worker(), worker(), worker(), worker()])
}

function skPause() {
  if (skDet) skDet.renderPaused = lobby.dataset.page !== 'skins' || $('#skinDetail').hidden
}

function skShow() {
  if (!skAll.length) skLoadList()
  skRenderCats()
  skRender()
  $('#skinList').hidden = false
  $('#skinDetail').hidden = true
  skPause()
}

function skSizeDet() {
  if (!skDet) return
  const h = Math.max(380, Math.min(window.innerHeight - 230, 640))
  skDet.setSize(Math.round(h * 0.72), h)
}

async function skSimilar(s) {
  const same = skAll.filter((x) => x.id !== s.id && s.category && x.category === s.category)
  const pool = same.length >= 4 ? same : skAll.filter((x) => x.id !== s.id)
  const list = [...pool].sort(() => Math.random() - 0.5).slice(0, 8)
  const box = $('#skSimilar')
  box.innerHTML = list.map((x) => `<button class="sk-card sm" data-id="${esc(x.id)}"><canvas width="16" height="32"></canvas><small>${esc(x.name)}</small></button>`).join('')
  const cards = [...box.querySelectorAll('.sk-card')]
  for (const c of cards) {
    const url = await skData(list.find((x) => x.id === c.dataset.id))
    if (url) skDraw(c.querySelector('canvas'), url)
  }
}

async function skOpen(id) {
  const s = skAll.find((x) => x.id === id)
  if (!s) return
  const url = await skData(s)
  if (!url) return toast('Skin yuklanmadi')
  skCur = { ...s, url }
  $('#detName').textContent = s.name
  $('#detMeta').textContent = `Muallif: ${s.author || 'noma‘lum'} · ${skUses()[s.id] || 0} marta ishlatilgan`
  $('#detCat').textContent = s.category || 'Kategoriyasiz'
  $('#skinList').hidden = true
  $('#skinDetail').hidden = false
  $('#page-skins').scrollTop = 0
  skSimilar(s)
  if (!skinview3d) return toast('3D ko‘rinish ishlamadi. npm install qiling')
  if (!skDet) {
    skDet = new skinview3d.SkinViewer({ canvas: $('#detCanvas'), width: 300, height: 420 })
    skDet.animation = new skinview3d.IdleAnimation()
    skDet.autoRotate = true
    skDet.autoRotateSpeed = 0.6
    skDet.controls.enableZoom = false
    skDet.controls.enablePan = false
  }
  skSizeDet()
  await skDet.loadSkin(url)
  skPause()
}

// ---- hodisalar ----
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
  if (t.dataset.page !== 'skins') return
  lobby.dataset.page = 'skins'
  skShow()
}))

$('#skQuery').addEventListener('input', skRender)
document.querySelectorAll('.sk-seg:not(.market-tabs) .sk-tab').forEach((b) => b.addEventListener('click', () => {
  $('.sk-seg:not(.market-tabs) .sk-tab.sel').classList.remove('sel')
  b.classList.add('sel')
  skSort = b.dataset.sort
  skRender()
}))
$('#skCats').addEventListener('click', (e) => {
  const b = e.target.closest('.sk-cat')
  if (!b) return
  skCat = skCat === b.dataset.c ? '' : b.dataset.c
  skRenderCats()
  skRender()
})
$('#skGrid').addEventListener('click', (e) => {
  const c = e.target.closest('.sk-card')
  if (c) skOpen(c.dataset.id)
})
$('#skSimilar').addEventListener('click', (e) => {
  const c = e.target.closest('.sk-card')
  if (c) skOpen(c.dataset.id)
})
$('#skBack').addEventListener('click', () => {
  $('#skinList').hidden = false
  $('#skinDetail').hidden = true
  skPause()
  skRender()
})

$('#detSpin').addEventListener('click', () => { if (skDet) skDet.autoRotate = !skDet.autoRotate })
$('#detWalk').addEventListener('click', () => {
  if (!skDet) return
  skWalk = !skWalk
  skDet.animation = skWalk ? new skinview3d.WalkingAnimation() : new skinview3d.IdleAnimation()
})

$('#detUse').addEventListener('click', () => {
  if (!skCur) return
  localStorage.setItem('skinData', skCur.url)
  localStorage.removeItem('skinPath')
  const u = skUses()
  u[skCur.id] = (u[skCur.id] || 0) + 1
  localStorage.setItem('skinUses', JSON.stringify(u))
  $('#detMeta').textContent = `Muallif: ${skCur.author || 'noma‘lum'} · ${u[skCur.id]} marta ishlatilgan`
  loadSkin()
  toast('Skin tanlandi ✓')
})

$('#detDl').addEventListener('click', () => {
  if (!skCur) return
  const a = document.createElement('a')
  a.href = skCur.url
  a.download = `${skCur.name}.png`
  a.click()
})

$('#skReset').addEventListener('click', () => {
  localStorage.removeItem('skinData')
  localStorage.removeItem('skinPath')
  loadSkin()
  toast('Nik skiniga qaytildi')
})

$('#skUpload').addEventListener('click', () => $('#skUploadFile').click())
$('#skUploadFile').addEventListener('change', (e) => {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  if (!/\.png$/i.test(f.name)) return toast('Skin PNG fayl bo‘lishi kerak')
  const data = 'data:image/png;base64,' + fs.readFileSync(f.path).toString('base64')
  const mine = JSON.parse(localStorage.getItem('mySkins') || '[]')
  mine.push({ id: 'my-' + Date.now(), name: f.name.replace(/\.png$/i, ''), author: 'Men', category: 'Mening', data, date: new Date().toISOString() })
  localStorage.setItem('mySkins', JSON.stringify(mine))
  skLoadList()
  skCat = 'Mening'
  skRenderCats()
  skRender()
  toast('Skin qo‘shildi')
})

window.addEventListener('resize', skSizeDet)
new MutationObserver(skPause).observe(lobby, { attributes: true, attributeFilter: ['data-page'] })
initViewer()
loadSkin()
// ---------- Fon tanlash (video / rasm) ----------
const bgVideo = $('#bgVideo')
const BG_EXT = /\.(mp4|webm|png|jpe?g|webp|gif)$/i
const isVideo = (p) => /\.(mp4|webm)$/i.test(p)
const fileUrl = (p) => 'file:///' + encodeURI(p.replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F')
const USER_DIR = ipcRenderer.sendSync('get-user-dir')
const userBgDir = pathMod.join(USER_DIR, 'backgrounds')
let bgKind = 'all'

bgVideo.muted = true
bgVideo.loop = true

// Fonlar ro'yxati: launcher yonidagi "backgrounds" papka + o'zingiz qo'shganlar
function bgList() {
  let meta = []
  try { meta = JSON.parse(fs.readFileSync(pathMod.join(__dirname, 'backgrounds.json'), 'utf8')) } catch { }
  const items = []
  const scan = (dir, mine) => {
    if (!fs.existsSync(dir)) return
    for (const f of fs.readdirSync(dir).sort()) {
      if (!BG_EXT.test(f)) continue
      const m = meta.find((x) => pathMod.basename(x.file || '') === f) || {}
      items.push({
        path: pathMod.join(dir, f),
        kind: isVideo(f) ? 'video' : 'rasm',
        mine,
        name: m.name || f.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
        pro: !!m.pro
      })
    }
  }
  scan(pathMod.join(__dirname, 'backgrounds'), false)
  scan(pathMod.join(__dirname, 'assets', 'videos'), false)
  scan(userBgDir, true)
  return items
}

function applyBg(p) {
  const bg = $('.bg')
  bgVideo.pause()
  bgVideo.hidden = true
  bgVideo.removeAttribute('src')
  bgVideo.load()
  bg.style.background = ''
  if (!p || !fs.existsSync(p)) return
  if (isVideo(p)) {
    bgVideo.src = fileUrl(p)
    bgVideo.hidden = false
    bgVideo.play().catch(() => { })
  } else {
    bg.style.background = `url("${fileUrl(p)}") center/cover`
  }
}

function renderBg() {
  const cur = localStorage.getItem('bgPath') || ''
  const list = bgList().filter((it) => bgKind === 'all' || it.kind === bgKind)
  $('#bgGrid').innerHTML = list.length
    ? list.map((it) => {
      const src = esc(fileUrl(it.path))
      const media = it.kind === 'video'
        ? `<video class="bg-thumb" src="${src}" muted loop preload="metadata" data-prev="1"></video>`
        : `<img class="bg-thumb" src="${src}" alt="" />`
      const on = it.path === cur
      return `<div class="bg-card ${on ? 'sel' : ''}" data-path="${esc(it.path)}">
          <div class="bg-media">${media}
            <span class="bg-badge">${it.kind === 'video' ? '▶ JONLI FON' : 'FON'}</span>
            ${it.pro ? '<span class="bg-badge pro">PRO</span>' : ''}
            ${it.mine ? '<button class="bg-del" data-del="1" title="O‘chirish">✕</button>' : ''}
          </div>
          <div class="bg-meta"><span>${esc(it.name)}</span></div>
          <button class="bg-pick">${on ? '✓ Tanlangan' : 'Tanlash'}</button>
        </div>`
    }).join('')
    : '<p class="muted">Fon yo‘q. “＋ Fayl qo‘shish” bilan video yoki rasm qo‘shing.</p>'

  // video kartalarda birinchi kadr ko'rinsin
  $('#bgGrid').querySelectorAll('video[data-prev]').forEach((v) => {
    v.addEventListener('loadedmetadata', () => { try { v.currentTime = 0.5 } catch { } }, { once: true })
  })
}

// ---- hodisalar ----
$('#bgBtn').addEventListener('click', () => { lobby.dataset.page = 'bg'; renderBg() })
$('#bgBack').addEventListener('click', () => {
  lobby.dataset.page = 'home'
  const a = $('.tab.active')
  if (a) a.classList.remove('active')
  $('.tab[data-page="home"]').classList.add('active')
})

document.querySelectorAll('.bg-tab').forEach((b) => b.addEventListener('click', () => {
  $('.bg-tab.sel').classList.remove('sel')
  b.classList.add('sel')
  bgKind = b.dataset.k
  renderBg()
}))

// kartaga sichqoncha olib borilsa, video jonli ko'rinadi
$('#bgGrid').addEventListener('mouseover', (e) => {
  const c = e.target.closest('.bg-card')
  const v = c && c.querySelector('video')
  if (v) v.play().catch(() => { })
})
$('#bgGrid').addEventListener('mouseout', (e) => {
  const c = e.target.closest('.bg-card')
  const v = c && c.querySelector('video')
  if (v && !c.contains(e.relatedTarget)) { v.pause(); try { v.currentTime = 0.5 } catch { } }
})

$('#bgGrid').addEventListener('click', (e) => {
  const card = e.target.closest('.bg-card')
  if (!card) return
  const p = card.dataset.path

  if (e.target.closest('[data-del]')) {
    if (p.startsWith(userBgDir)) { try { fs.unlinkSync(p) } catch { } }
    if (localStorage.getItem('bgPath') === p) { localStorage.removeItem('bgPath'); applyBg(null) }
    return renderBg()
  }

  localStorage.setItem('bgPath', p)
  applyBg(p)
  renderBg()
  toast('Fon o‘rnatildi ✓')
})

$('#bgFile').multiple = true
$('#bgAdd').addEventListener('click', () => $('#bgFile').click())
$('#bgFile').addEventListener('change', async (e) => {
  const files = [...e.target.files]
  e.target.value = ''
  if (!files.length) return
  fs.mkdirSync(userBgDir, { recursive: true })
  let last = null
  for (const f of files) {
    if (!BG_EXT.test(f.name)) { toast('Faqat video (mp4, webm) yoki rasm tanlang'); continue }
    let dest = pathMod.join(userBgDir, f.name)
    for (let i = 2; fs.existsSync(dest); i++) dest = pathMod.join(userBgDir, f.name.replace(/(\.[^.]+)$/, `_${i}$1`))
    await fs.promises.copyFile(f.path, dest) // asl fayl ko'chirilsa ham fon yo'qolmaydi
    last = dest
    if (f.size > 50 * 1024 * 1024) toast('Fayl katta (' + Math.round(f.size / 1048576) + ' MB). 20 MB gacha bo‘lgani qulayroq', 6000)
  }
  if (last) {
    localStorage.setItem('bgPath', last)
    applyBg(last)
    renderBg()
    toast('Fon qo‘shildi ✓')
  }
})

$('#bgDefault').addEventListener('click', () => {
  localStorage.removeItem('bgPath')
  applyBg(null)
  renderBg()
})

// kompyuter resursini tejash: launcher yashirin yoki o'yin ochiq bo'lsa, video to'xtaydi
window.addEventListener('blur', () => bgVideo.pause())
window.addEventListener('focus', () => { if (!bgVideo.hidden) bgVideo.play().catch(() => { }) })
document.addEventListener('visibilitychange', () => {
  if (document.hidden) bgVideo.pause()
  else if (!bgVideo.hidden) bgVideo.play().catch(() => { })
})

// birinchi ishga tushirish (eski sozlamalarni ham o'qiydi)
let bgSaved = localStorage.getItem('bgPath')
if (!bgSaved) {
  try {
    const old = JSON.parse(localStorage.getItem('bgChoice') || 'null')
    if (old && old.t === 'file') bgSaved = old.path
  } catch { }
}
applyBg(bgSaved)


// =====================================================
// PROFIL / MINECRAFT USERNAME
// =====================================================

const profileModal = document.getElementById('profileModal')
const profileClose = document.getElementById('profileClose')
const profileName = document.getElementById('profileName')
const profileSave = document.getElementById('profileSave')
const profileStatus = document.getElementById('profileStatus')
const profileAvatar = document.getElementById('profileAvatar')
const profileButton = document.getElementById('profileBtn')

let currentNickname = localStorage.getItem('nick') || 'Player'

function setProfileAvatar(name) {
  if (!profileAvatar) return
  profileAvatar.textContent = (name || 'P').charAt(0).toUpperCase()
}

function openProfile() {
  if (!profileModal) return

  currentNickname = localStorage.getItem('nick') || 'Player'

  profileName.value = currentNickname
  setProfileAvatar(currentNickname)

  profileStatus.textContent = ''
  profileStatus.className = 'profile-status'

  profileSave.disabled = true

  profileModal.hidden = false

  // Ochilganda hozirgi ismni tekshirish
  checkProfileName(currentNickname)
}

function closeProfile() {
  if (profileModal) {
    profileModal.hidden = true
  }
}

// Profil tugmasi
if (profileButton) {
  profileButton.addEventListener('click', openProfile)
}

// X tugmasi
if (profileClose) {
  profileClose.addEventListener('click', closeProfile)
}

// Oynaning tashqarisiga bosilsa yopiladi
if (profileModal) {
  profileModal.addEventListener('click', (e) => {
    if (e.target === profileModal) {
      closeProfile()
    }
  })
}

// ESC bilan yopish
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && profileModal && !profileModal.hidden) {
    closeProfile()
  }
})

// Minecraft username tekshirish
function validMinecraftName(name) {
  return /^[A-Za-z0-9_]{3,16}$/.test(name)
}

let profileTimer = null

async function checkProfileName(value) {
  const name = String(value || '').trim()

  if (!profileStatus || !profileSave) return

  profileSave.disabled = true

  if (!validMinecraftName(name)) {
    profileStatus.textContent =
      '✕ Ism 3-16 belgi bo‘lsin: A-Z, 0-9 yoki _'
    profileStatus.className = 'profile-status busy'
    return false
  }

  profileStatus.textContent = 'Tekshirilmoqda...'
  profileStatus.className = 'profile-status checking'

  try {
    const normalized = name.toLowerCase()

    const { data, error } = await supabase
      .from('launcher_profiles')
      .select('nickname')
      .eq('nickname_normalized', normalized)
      .maybeSingle()

    if (error) {
      console.error('Username tekshirish xatosi:', error)

      profileStatus.textContent = '✕ Server bilan aloqa xatosi'
      profileStatus.className = 'profile-status busy'

      return false
    }

    const oldNormalized =
      String(currentNickname || '').trim().toLowerCase()

    // O'zining hozirgi ismi bo'lsa ruxsat
    const isOwnName = normalized === oldNormalized

    // Boshqa odam ishlatayotgan bo'lsa band
    if (data && !isOwnName) {
      profileStatus.textContent =
        '✕ Ism band — boshqasini tanlang'
      profileStatus.className = 'profile-status busy'
      profileSave.disabled = true

      return false
    }

    profileStatus.textContent = '✓ Ism bo‘sh'
    profileStatus.className = 'profile-status free'
    profileSave.disabled = false

    return true

  } catch (err) {
    console.error('Username tekshirish xatosi:', err)

    profileStatus.textContent = '✕ Server xatosi'
    profileStatus.className = 'profile-status busy'
    profileSave.disabled = true

    return false
  }
}

// Username yozilganda tekshirish
if (profileName) {
  profileName.addEventListener('input', () => {
    clearTimeout(profileTimer)

    const name = profileName.value.trim()

    profileSave.disabled = true
    profileStatus.textContent = ''
    profileStatus.className = 'profile-status'

    if (!name) return

    profileTimer = setTimeout(() => {
      checkProfileName(name)
    }, 400)
  })
}

// Saqlash
if (profileSave) {
  profileSave.addEventListener('click', async () => {
    const name = profileName.value.trim()

    if (!validMinecraftName(name)) {
      profileStatus.textContent =
        '✕ Ism 3-16 belgi bo‘lsin: A-Z, 0-9 yoki _'
      profileStatus.className = 'profile-status busy'
      return
    }

    profileSave.disabled = true

    try {
      const normalized = name.toLowerCase()

      // Saqlashdan oldin YANA tekshiramiz
      const { data: exists, error: checkError } = await supabase
        .from('launcher_profiles')
        .select('nickname')
        .eq('nickname_normalized', normalized)
        .maybeSingle()

      if (checkError) {
        console.error('Tekshirish xatosi:', checkError)

        profileStatus.textContent = '✕ Server xatosi'
        profileStatus.className = 'profile-status busy'
        profileSave.disabled = false

        return
      }

      const oldNormalized =
        String(currentNickname || '').trim().toLowerCase()

      const isOwnName = normalized === oldNormalized

      if (exists && !isOwnName) {
        profileStatus.textContent =
          '✕ Ism band — boshqasini tanlang'
        profileStatus.className = 'profile-status busy'
        profileSave.disabled = true

        return
      }

      // Eski username boshqa bo'lsa, eski yozuvni o'chiramiz
      if (
        oldNormalized &&
        oldNormalized !== normalized &&
        oldNormalized !== 'player'
      ) {
        const { error: deleteError } = await supabase
          .from('launcher_profiles')
          .delete()
          .eq('nickname_normalized', oldNormalized)

        if (deleteError) {
          console.warn(
            'Eski username o‘chirilmadi:',
            deleteError
          )
        }
      }

      // Yangi username
      const { error: saveError } = await supabase
        .from('launcher_profiles')
        .upsert(
          {
            nickname: name,
            nickname_normalized: normalized
          },
          {
            onConflict: 'nickname_normalized'
          }
        )

      if (saveError) {
        console.error('Username saqlash xatosi:', saveError)

        profileStatus.textContent =
          '✕ Saqlashda xatolik'
        profileStatus.className = 'profile-status busy'
        profileSave.disabled = false

        return
      }

      // Launcherga saqlash
      localStorage.setItem('nick', name)

      currentNickname = name

      // Tepada ko'rinadigan username
      if (nickEl) {
        nickEl.textContent = name
      }

      // Avatar
      setProfileAvatar(name)

      // Skin ham yangi nick bo'yicha yangilanadi
      loadSkin()

      profileStatus.textContent = '✓ Ism saqlandi'
      profileStatus.className = 'profile-status free'

      setTimeout(() => {
        closeProfile()
      }, 700)

    } catch (err) {
      console.error('Profil saqlash xatosi:', err)

      profileStatus.textContent =
        '✕ Saqlashda xatolik'
      profileStatus.className = 'profile-status busy'

      profileSave.disabled = false
    }
  })
}

// Boshlang'ich avatar
setProfileAvatar(currentNickname)





// =====================================================
// SETTINGS
// =====================================================



const settingsBtn =
  document.getElementById('settingsBtn')

const settingsPanel =
  document.getElementById('settingsPanel')

const performanceModeEl =
  document.getElementById('performanceMode')

const ramSettingEl =
  document.getElementById('ramSetting')

const javaSettingEl =
  document.getElementById('javaSetting')

const fpsSettingEl =
  document.getElementById('fpsSetting')

const sodiumSettingEl =
  document.getElementById('sodiumSetting')

const lithiumSettingEl =
  document.getElementById('lithiumSetting')

const ferriteSettingEl =
  document.getElementById('ferriteSetting')

const autoStartSettingEl =
  document.getElementById('autoStartSetting')

const savePerformanceBtn =
  document.getElementById('savePerformance')


const DEFAULT_SETTINGS = {

  performanceMode: 'balanced',

  ram: 'auto',

  java: 'auto',

  fps: 'unlimited',

  sodium: true,

  lithium: true,

  ferriteCore: true,

  autoStart: false

}

const closeSettingsBtn =
  document.getElementById('closeSettingsBtn')

if (closeSettingsBtn && settingsPanel) {
  closeSettingsBtn.addEventListener('click', () => {
    settingsPanel.classList.remove('open')
  })
}


// =====================================================
// SETTINGS OPEN / CLOSE
// =====================================================

if (settingsBtn && settingsPanel) {

  settingsBtn.addEventListener(
    'click',
    () => {

      settingsPanel.classList.toggle(
        'open'
      )

    }
  )

}


// ESC
document.addEventListener(
  'keydown',
  (e) => {

    if (
      e.key === 'Escape' &&
      settingsPanel
    ) {

      settingsPanel.classList.remove(
        'open'
      )

    }

  }
)


// =====================================================
// TABS
// =====================================================

document
  .querySelectorAll('.settings-tab')
  .forEach((tab) => {

    tab.addEventListener(
      'click',
      () => {

        document
          .querySelectorAll(
            '.settings-tab'
          )
          .forEach((x) =>
            x.classList.remove(
              'active'
            )
          )

        document
          .querySelectorAll(
            '.settings-page'
          )
          .forEach((x) =>
            x.classList.remove(
              'active'
            )
          )

        tab.classList.add(
          'active'
        )

        const page =
          document.getElementById(
            tab.dataset.tab
          )

        if (page) {
          page.classList.add(
            'active'
          )
        }

      }
    )

  })


// =====================================================
// LOAD SETTINGS
// =====================================================

async function loadPerformanceSettings() {

  let settings = {
    ...DEFAULT_SETTINGS
  }

  try {

    const mainSettings =
      await ipcRenderer.invoke(
        'get-performance-settings'
      )

    if (mainSettings) {

      settings = {
        ...settings,
        ...mainSettings
      }

    }

  } catch (err) {

    console.error(
      'Settings olinmadi:',
      err
    )

  }


  if (performanceModeEl) {

    performanceModeEl.value =
      settings.performanceMode ||
      'balanced'

  }


  if (ramSettingEl) {

    ramSettingEl.value =
      settings.ram ||
      'auto'

  }


  if (javaSettingEl) {

    javaSettingEl.value =
      settings.java ||
      'auto'

  }


  if (fpsSettingEl) {

    fpsSettingEl.value =
      settings.fps ||
      'unlimited'

  }


  if (sodiumSettingEl) {

    sodiumSettingEl.checked =
      settings.sodium !== false

  }


  if (lithiumSettingEl) {

    lithiumSettingEl.checked =
      settings.lithium !== false

  }


  if (ferriteSettingEl) {

    ferriteSettingEl.checked =
      settings.ferriteCore !== false

  }


  if (autoStartSettingEl) {

    autoStartSettingEl.checked =
      settings.autoStart === true

  }

}


// =====================================================
// PERFORMANCE MODE PREVIEW
// =====================================================

if (performanceModeEl) {

  performanceModeEl.addEventListener(
    'change',
    () => {

      const mode =
        performanceModeEl.value

      const names = {

        potato:
          'Maksimal FPS — engil grafik',

        low:
          'Kuchsiz PC uchun',

        balanced:
          'FPS va sifat balansi',

        high:
          'Kuchli PC uchun',

        custom:
          'Qo‘lda sozlangan'

      }

      toast(
        names[mode] ||
        'Performance Mode o‘zgardi'
      )

    }
  )

}


// =====================================================
// SAVE PERFORMANCE
// =====================================================

if (savePerformanceBtn) {

  savePerformanceBtn.addEventListener(
    'click',
    async () => {

      const settings = {

        performanceMode:
          performanceModeEl
            ? performanceModeEl.value
            : 'balanced',

        ram:
          ramSettingEl
            ? ramSettingEl.value
            : 'auto',

        java:
          javaSettingEl
            ? javaSettingEl.value
            : 'auto',

        fps:
          fpsSettingEl
            ? fpsSettingEl.value
            : 'unlimited',

        sodium:
          sodiumSettingEl
            ? sodiumSettingEl.checked
            : true,

        lithium:
          lithiumSettingEl
            ? lithiumSettingEl.checked
            : true,

        ferriteCore:
          ferriteSettingEl
            ? ferriteSettingEl.checked
            : true,

        autoStart:
          autoStartSettingEl
            ? autoStartSettingEl.checked
            : false

      }


      try {

        const saved =
          await ipcRenderer.invoke(
            'set-performance-settings',
            settings
          )


        // Auto Start
        if (
          autoStartSettingEl
        ) {

          await ipcRenderer.invoke(
            'set-auto-start',
            autoStartSettingEl.checked
          )

        }


        // Local backup
        localStorage.setItem(
          'neoterra-performance',
          JSON.stringify(saved)
        )


        toast(
          'Sozlamalar saqlandi ✓'
        )

      } catch (err) {

        console.error(
          'Settings saqlash xatosi:',
          err
        )

        toast(
          'Sozlamalarni saqlab bo‘lmadi'
        )

      }

    }
  )

}


// =====================================================
// START
// =====================================================

loadPerformanceSettings()




// =====================================================
// KIBER MARKET — PLASHLAR
// =====================================================

const localCapeTexture = (file) => {
  const fullPath = pathMod.join(__dirname, 'assets', 'capes', file)

  if (!fs.existsSync(fullPath)) {
    console.error('Plash fayli topilmadi:', fullPath)
    return null
  }

  return 'data:image/png;base64,' +
    fs.readFileSync(fullPath).toString('base64')
}

const MARKET_CAPES = [
  { id: 'cape-anniversary', title: '15th Anniversary Cape', file: '15th-anniversary.png', desc: 'Minecraft 15 yillik plashi' },
  { id: 'cape-follower', title: 'Follower Cape', file: 'follower.png', desc: 'Follower plashi' },
  { id: 'cape-mcc-15', title: 'MCC 15th Year Cape', file: 'mcc-15th-year.png', desc: 'MCC plashi' },
  { id: 'cape-migrator', title: 'Migrator Cape', file: 'migrator.png', desc: 'Migrator plashi' },
  { id: 'cape-minecon-2011', title: 'MINECON 2011 Cape', file: 'minecon-2011.png', desc: 'MINECON 2011 plashi' },
  { id: 'cape-minecon-2016', title: 'MINECON 2016 Cape', file: 'minecon-2016.png', desc: 'MINECON 2016 plashi' },
  { id: 'cape-mojang-office', title: 'Mojang Office Cape', file: 'mojang-office.png', desc: 'Mojang Office plashi' },
  { id: 'cape-pan', title: 'The Pan Cape', file: 'pan.png', desc: 'Pan plashi' },
  { id: 'cape-anniversary-custom', title: 'Anniversary Cape', file: 'anniversary.png', desc: 'Anniversary plashi' },
  { id: 'cape-vanilla', title: 'Vanilla Cape', file: 'vanilla.png', desc: 'Vanilla plashi' },
  { id: 'cape-creeper', title: 'Creeper Cape', file: 'creeper.png', desc: 'Creeper plashi' },
  { id: 'cape-nether', title: 'Nether Cape', file: 'nether.png', desc: 'Nether plashi' }
].map(item => ({
  ...item,
  type: 'PLASHT',
  price: 'TEKIN',
  tex: localCapeTexture(item.file),
  thumb: localCapeTexture(item.file)
}))



// ---------- QANOTLAR (elytra) ----------
const WING_FLIP = false // 3D da qanotlar teskari ko'rinsa, buni true qiling

const WING_DEFS = [
  { id: 'wing-angel', title: 'Angel', rarity: 'Oddiy', desc: 'Oq patli farishta qanotlari', style: 'feather', c: ['#ffffff', '#dfe6f2', '#9fabc4'] },
  { id: 'wing-gold', title: 'Golden Angel', rarity: 'Noyob', desc: 'Oltin patli qanotlar', style: 'feather', c: ['#fff1a8', '#f2c230', '#a8740a'] },
  { id: 'wing-phoenix', title: 'Phoenix', rarity: 'Noyob', desc: 'Olovli Phoenix qanotlari', style: 'fire', c: ['#ffe066', '#ff7a00', '#a3000f'] },
  { id: 'wing-dragon', title: 'Dragon', rarity: 'Noyob', desc: 'Qora ajdarho qanotlari', style: 'membrane', c: ['#17121f', '#3a1f5c', '#c9b8a0'] },
  { id: 'wing-bat', title: 'Bat', rarity: 'Oddiy', desc: 'Ko‘rshapalak qanotlari', style: 'membrane', c: ['#2a1b3d', '#523a78', '#9d8ab8'] },
  { id: 'wing-demon', title: 'Demon', rarity: 'Noyob', desc: 'Do‘zax qanotlari', style: 'membrane', c: ['#3b060d', '#8f1424', '#1a0508'] },
  { id: 'wing-frost', title: 'Frost', rarity: 'Noyob', desc: 'Muzdek kristall qanotlar', style: 'crystal', c: ['#bfe8ff', '#6cb8f0', '#ffffff'] },
  { id: 'wing-insect', title: 'Insect', rarity: 'Oddiy', desc: 'Shaffof hasharot qanotlari', style: 'glass', c: ['#d8e4ec', '#5d6b78', '#ffffff'] },
  { id: 'wing-butterfly', title: 'Butterfly', rarity: 'Oddiy', desc: 'Kapalak qanotlari', style: 'butterfly', c: ['#ff9a1f', '#1b1208', '#ffffff'] },
  { id: 'wing-galaxy', title: 'Galaxy', rarity: 'Noyob', desc: 'Yulduzli kosmik qanotlar', style: 'stars', c: ['#0b0620', '#3b1f7a', '#ffffff'] },
  { id: 'wing-forest', title: 'Forest', rarity: 'Oddiy', desc: 'Barg qanotlari', style: 'leaf', c: ['#3f9e44', '#1f6b27', '#a5d66a'] },
  { id: 'wing-cyber', title: 'Cyber', rarity: 'Noyob', desc: 'Neon texno qanotlar', style: 'tech', c: ['#14161c', '#2a2f3a', '#18f0ff'] }
]

const wHex = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16))
const wMix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
// qanot shakli: x=0 elka tomoni, x=9 tashqi chet; y=0 yuqori
const wingBottom = (x) => 19 - Math.floor((x * x) / 9) - (x % 2 ? 0 : 1)
const inWing = (x, y) => x >= 0 && x < 10 && y >= 0 && y <= wingBottom(x)

function wingPixel(def, x, y) {
  if (!inWing(x, y)) return null
  const [c0, c1, c2] = def.c.map(wHex)
  const rnd = ((x * 73856093) ^ (y * 19349663)) % 7
  const edge = !inWing(x + 1, y) || !inWing(x, y + 1)
  const m8 = (v) => ((v % 8) + 8) % 8
  let col = c0
  let a = 255
  switch (def.style) {
    case 'feather': {
      const band = Math.floor((y + x * 0.6) / 4)
      col = band % 2 ? wMix(c0, c1, 0.5) : c0
      if ((y + Math.floor(x * 0.6)) % 4 === 3) col = c2
      if (edge) col = c1
      break
    }
    case 'fire': {
      const t = y / 19
      col = t < 0.5 ? wMix(c0, c1, t * 2) : wMix(c1, c2, (t - 0.5) * 2)
      if ((x + y) % 5 === 0) col = wMix(col, c2, 0.4)
      if (edge) col = wMix(col, c2, 0.5)
      break
    }
    case 'membrane': {
      col = rnd === 0 ? wMix(c1, c0, 0.35) : c1
      if (m8(y - x * 2) < 2 || x === 0) col = c2
      if (edge) col = c0
      break
    }
    case 'crystal': {
      col = (x + y) % 6 < 2 ? c1 : c0
      if ((x - y + 40) % 7 === 0) col = c2
      if (edge) col = c1
      break
    }
    case 'glass': {
      const vein = x % 3 === 0 || y % 5 === 0
      col = vein ? c1 : c0
      a = vein ? 235 : 120
      break
    }
    case 'butterfly': {
      col = c0
      if (x === 0 || edge) col = c1
      if ([[3, 5], [6, 9], [2, 12], [5, 14], [4, 2]].some(([sx, sy]) => sx === x && sy === y)) col = c2
      break
    }
    case 'stars': {
      col = wMix(c0, c1, ((Math.sin(x * 0.8 + y * 0.5) + 1) / 2) * 0.85)
      if (rnd === 3 && (x * 7 + y * 3) % 5 === 0) col = c2
      if (edge) col = c1
      break
    }
    case 'leaf': {
      col = c0
      if (Math.abs(x - y * 0.35) < 0.7) col = c1
      else if (m8((y - x) * 2) === 0) col = c2
      if (edge) col = c1
      break
    }
    case 'tech': {
      col = c0
      if (y % 5 === 0 || x === 3) col = c1
      if ((x === 1 && y % 2 === 0) || (y % 10 === 5 && x > 2)) col = c2
      if (edge) col = c2
      break
    }
  }
  return [...col, a]
}

const MARKET_WINGS = WING_DEFS.map(d => ({ ...d, kind: 'wing', type: 'QANOT' }))

// 10x20 qanot rasmi (canvas)
function wingArtCanvas(item) {
  if (item.art) return item.art
  const c = document.createElement('canvas')
  c.width = 10
  c.height = 20
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(10, 20)
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 10; x++) {
      const p = wingPixel(item, x, y)
      if (!p) continue
      const i = (y * 10 + x) * 4
      img.data[i] = p[0]; img.data[i + 1] = p[1]; img.data[i + 2] = p[2]; img.data[i + 3] = p[3]
    }
  }
  ctx.putImageData(img, 0, 0)
  item.art = c
  return c
}

// Elytra teksturasi (64x32): qanot (22,0) dan boshlanadi
function composeElytra(item) {
  if (item.tex) return item.tex
  const art = wingArtCanvas(item)
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 32
  const ctx = c.getContext('2d')
  ctx.imageSmoothingEnabled = false

  const drawArt = (dx, dy, mirror) => {
    ctx.save()
    if (mirror) { ctx.translate(dx + 10, dy); ctx.scale(-1, 1); ctx.drawImage(art, 0, 0) }
    else ctx.drawImage(art, dx, dy)
    ctx.restore()
  }
  drawArt(24, 2, WING_FLIP)   // bir tomoni
  drawArt(36, 2, !WING_FLIP)  // ikkinchi tomoni (ko'zgu)
  ctx.drawImage(art, 0, 0, 1, 20, 22, 2, 2, 20)   // yon
  ctx.drawImage(art, 9, 0, 1, 20, 34, 2, 2, 20)   // yon
  ctx.drawImage(art, 0, 0, 10, 1, 24, 0, 10, 2)   // tepa
  ctx.drawImage(art, 0, 19, 10, 1, 34, 0, 10, 2)  // past

  item.tex = c.toDataURL('image/png')
  return item.tex
}

// kartochkadagi qanot rasmi: ikkala qanot yonma-yon
function wingThumb(item) {
  if (item.thumb) return item.thumb
  const art = wingArtCanvas(item)
  const c = document.createElement('canvas')
  c.width = 22
  c.height = 20
  const ctx = c.getContext('2d')
  ctx.save(); ctx.translate(10, 0); ctx.scale(-1, 1); ctx.drawImage(art, 0, 0); ctx.restore()
  ctx.drawImage(art, 12, 0)
  item.thumb = c.toDataURL('image/png')
  return item.thumb
}

// plashning old yuzini kesib olish
const capeThumbCache = new Map()

function makeCapeThumb(item) {
  if (capeThumbCache.has(item.id)) return capeThumbCache.get(item.id)
  const p = new Promise((resolve) => {
    if (!item.tex) return resolve(null)
    const img = new Image()
    img.onload = () => {
      // 64x32 (va HD) yoki eski 22x17 format
      const k = img.width === img.height * 2 ? img.width / 64 : img.width / 22
      const c = document.createElement('canvas')
      c.width = 80
      c.height = 128
      const ctx = c.getContext('2d')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, k, k, 10 * k, 16 * k, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => resolve(null)
    img.src = item.tex
  })
  capeThumbCache.set(item.id, p)
  return p
}

// qanotlarni oldindan tayyorlab qo'yamiz (o'yinga yuborish uchun kerak)
MARKET_WINGS.forEach(composeElytra)

/// ---- Qanot animatsiyasi: ochiq qanotlar + ohista pir-pir ----
const WING_OPEN = 1.13   // qanotlar qanchalik keng ochiq (0.26 = yopiq, 1.57 = to'liq yoyilgan)
const WING_FLAP = 0.1  // pir-pir amplitudasi
const WING_SPEED = 0.8    // pir-pir tezligi (kichikroq = sekinroq)
const WING_SIDE = 1     // qanotlar ichkariga qarab yopilsa, buni -1 qiling
const WING_ZOOM = 0.8  // personaj kattaligi: 1 = oddiy, 1.2 = kattaroq, 0.9 = kichikroq
const WING_WIDTH = 1.8  // qanot rejimida oyna kengligi (qanotlar sig'ishi uchun)

function wingFlapAnimation(player, progress) {
  const flap = Math.sin(progress * WING_SPEED)
  const el = player.elytra
  if (el && el.leftWing && el.rightWing) {
    el.leftWing.rotation.x = 0.35 + 0.04 * flap
    el.leftWing.rotation.y = 0
    el.leftWing.rotation.z = (WING_OPEN + WING_FLAP * flap) * WING_SIDE
    if (typeof el.updateRightWing === 'function') {
      el.updateRightWing()
    } else {
      el.rightWing.rotation.x = el.leftWing.rotation.x
      el.rightWing.rotation.y = -el.leftWing.rotation.y
      el.rightWing.rotation.z = -el.leftWing.rotation.z
    }
  }
  player.position.y = flap * 0.2 // havoda biroz tebranadi
}

function setViewerAnimation(v, wingMode) {
  if (!v || !skinview3d) return
  if (v._wingMode === !!wingMode) return
  v._wingMode = !!wingMode

  if (wingMode && skinview3d.FunctionAnimation) {
    v._baseW = v.width
    v._baseH = v.height
    v._baseZoom = v.zoom
    v.animation = new skinview3d.FunctionAnimation(wingFlapAnimation)

    // kenglik: xohlangan o'lcham, lekin panelga sig'adigan chegarada
    const parentW = v.canvas && v.canvas.parentElement ? v.canvas.parentElement.clientWidth : 0
    const wantW = Math.round(v._baseW * WING_WIDTH)
    v.setSize(parentW ? Math.max(v._baseW, Math.min(wantW, parentW)) : wantW, v._baseH)
    v.zoom = v._baseZoom * WING_ZOOM
  } else {
    v.playerObject.position.y = 0
    v.animation = new skinview3d.IdleAnimation()
    if (v._baseW) {
      v.setSize(v._baseW, v._baseH)
      v.zoom = v._baseZoom
    }
  }
}

function setViewerCape(v, item) {
  if (!v || !item) return
  const wing = item.kind === 'wing'
  const tex = wing ? composeElytra(item) : item.tex
  if (!tex) return

  try {
    const result = v.loadCape(tex, { backEquipment: wing ? 'elytra' : 'cape' })
    setViewerAnimation(v, wing)          // <-- shu qator
    if (result && typeof result.catch === 'function') {
      result.catch(err => console.error('Plash/qanot yuklanmadi:', err))
    }
  } catch (err) {
    console.error('Plash/qanot yuklash xatosi:', err)
  }
}

// Lobbidagi personaj: qanot tanlangan bo'lsa qanot, bo'lmasa plash
function applyLobbyCape() {
  if (!viewer) return

  // Yangi tizim: cosmeticsSlots dan tekshirish
  const slots = (() => { try { return JSON.parse(localStorage.getItem('cosmetics_slots') || '{}') } catch { return {} } })()

  // Wings slot
  const wingsId = slots.wings || localStorage.getItem('userWingId')
  const capeId = slots.cape || localStorage.getItem('userCapeId')

  // Eski MARKET_WINGS dan topish
  const oldWing = wingsId ? MARKET_WINGS.find(w => w.id === wingsId) : null
  const oldCape = capeId ? MARKET_CAPES.find(c => c.id === capeId) : null

  // Yangi fullCosmeticsCatalog dan topish
  const catalogWing = wingsId ? fullCosmeticsCatalog.find(i => i.id === wingsId) : null
  const catalogCape = capeId ? fullCosmeticsCatalog.find(i => i.id === capeId) : null

  const item = oldWing || oldCape

  if (item) {
    setViewerCape(viewer, item)
  } else {
    // Yangi catalog'dagi qanotlar uchun — lobby da elytra sifatida ko'rsatamiz
    if (catalogWing && catalogWing.icon_url) {
      try {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => {
          const c = document.createElement('canvas')
          c.width = img.width; c.height = img.height
          c.getContext('2d').drawImage(img, 0, 0)
          try {
            viewer.loadCape(c.toDataURL(), { backEquipment: 'elytra' }).catch(() => {})
            setViewerAnimation(viewer, true)
          } catch {}
        }
        img.src = catalogWing.icon_url
      } catch (err) {
        console.error('Wing lobby xatosi:', err)
      }
    } else if (catalogCape && catalogCape.icon_url) {
      try {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.onload = () => {
          const c = document.createElement('canvas')
          c.width = img.width; c.height = img.height
          c.getContext('2d').drawImage(img, 0, 0)
          try {
            viewer.loadCape(c.toDataURL(), { backEquipment: 'cape' }).catch(() => {})
            setViewerAnimation(viewer, false)
          } catch {}
        }
        img.src = catalogCape.icon_url
      } catch (err) {
        console.error('Cape lobby xatosi:', err)
      }
    } else {
      try {
        if (typeof viewer.resetCape === 'function') viewer.resetCape()
        setViewerAnimation(viewer, false)
      } catch (err) {
        console.error(err)
      }
    }
  }
}

// =====================================================
// LUNAR CLIENT STYLE 3D KOSMETIKALAR TIZIMI
// =====================================================

const COSMETIC_KNOWN_PRICES = {
  'wings:beru-a58a': 99,
  'wings:simplewing-dbd6': 125,
  'wings:kestral-c8d1': 119,
  'wings:fluffywings-eb8e': 109,
  'wings:vin-830b': 199,
  'wings:cool-a96d': 65,
  'wings:bat-f797': 139,
  'accessories:wirch-9b7c': 59,
  'accessories:deer-99f8': 49,
  'accessories:bnandnysc-dd13': 79,
  'accessories:iblis-shohi-d40d': 79,
  'accessories:qizilshox-1f2a': 79,
  'accessories:armor-0275': 49,
  'accessories:cloak-b6c3': 49,
  'accessories:skin-b61c': 25,
  'avatars:steve-a04f': 199,
  'avatars:goku-ssj3-9d13': 139,
  'avatars:aquatic-8d39': 99,
  'avatars:eva-c8ac': 69,
  'avatars:tetoo-a1d5': 89,
  'avatars:lemur-f994': 89,
  'avatars:johndoe-d79b': 99,
  'avatars:aria-8118': 69,
  'pets:new-godzilla-66f8': 149,
  'pets:king-kong-7d58': 149,
  'pets:lycan-normal-437e': 119,
  'pets:dragons-5af9': 149,
  'pets:fanged-591f': 149,
  'pets:goblin-boss-136d': 119,
  'pets:anime-girl-244f': 149,
  'pets:warden-geo-90f4': 319,
  'pets:hunter-be26': 149,
  'pets:dragon-b528': 149,
  'pets:bard-ff34': 149,
  'pets:archmage-182a': 149
}

function getCosmeticPrice(item) {
  if (item.price && typeof item.price === 'number') return item.price
  if (COSMETIC_KNOWN_PRICES[item.id]) return COSMETIC_KNOWN_PRICES[item.id]
  const defaults = { common: 65, rare: 99, epic: 149, legendary: 199 }
  return defaults[item.rarity] || 99
}

const RARITY_LABELS = {
  common: 'ODDIY',
  rare: 'NOYOB',
  epic: 'EPIK',
  legendary: 'AFSONAVIY'
}

const CATEGORY_LABELS = {
  wings: 'QANOTLAR',
  accessories: 'AKSESUAR',
  avatars: '3D SKIN',
  pets: 'PETLAR',
  capes: 'PLASHTLAR'
}

const CATEGORY_ICONS = {
  wings: 'fa-feather',
  accessories: 'fa-crown',
  avatars: 'fa-user-ninja',
  pets: 'fa-paw',
  capes: 'fa-flag'
}

let fullCosmeticsCatalog = []
function loadCosmeticsCatalog() {
  try {
    const catalogFile = pathMod.join(__dirname, 'cosmetics_catalog.json')
    if (fs.existsSync(catalogFile)) {
      const data = JSON.parse(fs.readFileSync(catalogFile, 'utf8'))
      if (Array.isArray(data.items)) {
        fullCosmeticsCatalog = data.items
      }
    }
  } catch (err) {
    console.error('Katalog o‘qish xatosi:', err)
  }
}
loadCosmeticsCatalog()

// Fon orqali katalog yangilanishini tekshirish
fetch('https://cdn.mcmodhub.org/cosmetics/index.json', { signal: AbortSignal.timeout(6000) })
  .then(r => r.json())
  .then(data => {
    if (Array.isArray(data.items) && data.items.length > 0) {
      fullCosmeticsCatalog = data.items
      try {
        fs.writeFileSync(pathMod.join(__dirname, 'cosmetics_catalog.json'), JSON.stringify(data, null, 2))
      } catch { }
      if (lobby.dataset.page === 'market') renderMarketGrid()
    }
  })
  .catch(() => { })

function getCosmeticsSlots() {
  try {
    return JSON.parse(localStorage.getItem('cosmetics_slots') || '{}')
  } catch {
    return {}
  }
}

function saveCosmeticsSlots(slots) {
  localStorage.setItem('cosmetics_slots', JSON.stringify(slots))
}

function getSlotType(item) {
  const t = item.type || item.kind
  if (t === 'accessories' || t === 'accessory') return 'accessory'
  if (t === 'wings' || t === 'wing') return 'wings'
  if (t === 'avatars' || t === 'avatar') return 'avatar'
  if (t === 'pets' || t === 'pet') return 'pet'
  if (t === 'capes' || t === 'cape') return 'cape'
  return t
}

function isCosmeticEquipped(item) {
  if (!item) return false
  const slots = getCosmeticsSlots()
  const slotType = getSlotType(item)
  return slots[slotType] === item.id
}

let marketCat = 'wings'
let marketViewer = null
let selectedMarketItem = null

function getMarketItems() {
  let list = []
  if (marketCat === 'wings') {
    list = fullCosmeticsCatalog.filter(i => i.type === 'wings')
    if (!list.length) list = MARKET_WINGS
  } else if (marketCat === 'accessories') {
    list = fullCosmeticsCatalog.filter(i => i.type === 'accessories' || i.type === 'accessory')
  } else if (marketCat === 'avatars') {
    list = fullCosmeticsCatalog.filter(i => i.type === 'avatars' || i.type === 'avatar')
  } else if (marketCat === 'pets') {
    list = fullCosmeticsCatalog.filter(i => i.type === 'pets' || i.type === 'pet')
  } else if (marketCat === 'capes') {
    const catalogCapes = fullCosmeticsCatalog.filter(i => i.type === 'capes' || i.type === 'cape')
    list = [...MARKET_CAPES, ...catalogCapes]
  }
  return list
}

const marketBuyButton = document.getElementById('mBuyBtn')

function initMarket3D() {
  // Sodda rasm preview — skinview3d yoki Three.js yo'q, faqat <img>
  marketViewer = null
  // Agar eski capeOnlyViewer bo'lsa — tozalaymiz
  if (typeof _capeOnlyViewer !== 'undefined' && _capeOnlyViewer) {
    try { _capeOnlyViewer.dispose?.() } catch {}
    _capeOnlyViewer = null
  }
}

function renderMarketGrid() {
  const grid = document.getElementById('marketGrid')
  if (!grid) return

  const rawList = getMarketItems()
  const searchInput = document.getElementById('marketSearch')
  const query = searchInput ? searchInput.value.trim().toLowerCase() : ''

  const list = query
    ? rawList.filter(item => (item.name || item.title || '').toLowerCase().includes(query))
    : rawList

  if (!list.length) {
    grid.innerHTML = '<p class="muted" style="grid-column: 1 / -1; text-align: center; padding: 40px 0;">Hech qanday kosmetika topilmadi</p>'
    return
  }

  const catBadge = CATEGORY_LABELS[marketCat] || 'KOSMETIKA'
  const catIcon = CATEGORY_ICONS[marketCat] || 'fa-sparkles'

  grid.innerHTML = list.map(item => {
    const isSelected = selectedMarketItem && selectedMarketItem.id === item.id
    const isEq = isCosmeticEquipped(item)
    const rarity = item.rarity || 'common'
    const rarityLabel = RARITY_LABELS[rarity] || 'ODDIY'
    const price = getCosmeticPrice(item)
    const name = item.name || item.title
    const thumbUrl = item.icon_url || item.thumb || ''

    return `
      <div class="market-card rarity-${rarity} ${isSelected ? 'active' : ''} ${isEq ? 'equipped' : ''}" data-id="${esc(item.id)}">
        <span class="cosmetic-tag"><i class="fa-solid ${catIcon}"></i> ${catBadge}</span>
        ${isEq ? '<span class="cosmetic-equipped-tag"><i class="fa-solid fa-check"></i> TAQILGAN</span>' : ''}
        <div class="cosmetic-thumb">
          ${thumbUrl
            ? `<img src="${esc(thumbUrl)}" alt="${esc(name)}" loading="lazy" />`
            : '<div style="color:var(--muted);"><i class="fa-solid fa-cube fa-3x"></i></div>'}
        </div>
        <div class="cosmetic-details">
          <div class="cosmetic-name" title="${esc(name)}">${esc(name)}</div>
          <div class="cosmetic-meta-row">
            <span class="cosmetic-rarity rarity-${rarity}">${rarityLabel}</span>
            <span class="cosmetic-price"><i class="fa-solid fa-coins"></i> ${price}</span>
          </div>
        </div>
      </div>
    `
  }).join('')

  grid.querySelectorAll('.market-card').forEach(card => {
    card.addEventListener('click', () => {
      const item = rawList.find(c => c.id === card.dataset.id)
      if (item) selectMarketItem(item)
    })
  })

  if (!selectedMarketItem || !rawList.some(i => i.id === selectedMarketItem.id)) {
    const defaultItem = rawList.find(isCosmeticEquipped) || rawList[0]
    if (defaultItem) selectMarketItem(defaultItem)
  }
}

// Plash previewini ko'rsatish — faqat plash texture rasmi, character yo'q
let _capeOnlyViewer = null
function _destroyCapeViewer() {
  if (_capeOnlyViewer) {
    try { _capeOnlyViewer.dispose?.() } catch {}
    _capeOnlyViewer = null
  }
}

// Kosmetika preview — sodda: faqat <img> yoki plash texture
function selectMarketItem(item) {
  selectedMarketItem = item

  const title = document.getElementById('mItemTitle')
  const desc = document.getElementById('mItemDesc')
  const priceEl = document.getElementById('mItemPrice')
  const badge = document.getElementById('mItemBadge')
  const rarityEl = document.getElementById('mItemRarity')
  const imgPrev = document.getElementById('marketImgPreview')
  const canvasPrev = document.getElementById('marketCanvas')

  const catType = item.type || marketCat
  const catBadge = CATEGORY_LABELS[catType] || CATEGORY_LABELS[marketCat] || 'KOSMETIKA'
  const rarity = item.rarity || 'common'
  const rarityLabel = RARITY_LABELS[rarity] || 'ODDIY'
  const price = getCosmeticPrice(item)
  const name = item.name || item.title

  if (title) title.textContent = name
  if (badge) badge.textContent = catBadge
  if (desc) desc.textContent = item.description || `Lunar Client uslubidagi 3D ${catBadge.toLowerCase()} (o'yinda faqat sizga ko'rinadi)`
  if (priceEl) priceEl.innerHTML = `<i class="fa-solid fa-coins"></i> ${price}`
  if (rarityEl) {
    rarityEl.textContent = rarityLabel
    rarityEl.className = `rarity-badge-preview rarity-${rarity}`
  }

  // -----------------------------------------------
  // PREVIEW — faqat kosmetikaning o'z rasmi (icon_url)
  // Character YO'Q, 3D yo'q, freeze yo'q
  // -----------------------------------------------

  // Eski cape viewer ni doim o'chiramiz (boshqa bo'limga o'tganda qolmasin)
  _destroyCapeViewer()

  const isCapeItem = (item.type === 'capes' || item.type === 'cape' || item.kind === 'cape')

  if (isCapeItem && item.tex && skinview3d) {
    // Plashtlar: canvas bilan — faqat plash rasmi ko'rsatamiz (character transparent)
    if (canvasPrev) {
      canvasPrev.style.display = 'block'
      if (imgPrev) imgPrev.hidden = true
      _showCapeTexture(canvasPrev, item)
    }
  } else {
    // Boshqa barcha kosmetikalar: sodda <img> orqali icon_url
    if (canvasPrev) canvasPrev.style.display = 'none'
    if (imgPrev) {
      const previewUrl = item.icon_url || item.thumb || ''
      if (previewUrl) {
        imgPrev.src = previewUrl
        imgPrev.hidden = false
      } else {
        imgPrev.hidden = true
      }
    }
  }

  // Tanlash / Yechish tugmasi
  if (marketBuyButton) {
    const isEq = isCosmeticEquipped(item)
    marketBuyButton.innerHTML = isEq
      ? '<i class="fa-solid fa-xmark"></i> <span>Yechish</span>'
      : '<i class="fa-solid fa-check"></i> <span>Tanlash</span>'
    if (isEq) {
      marketBuyButton.style.background = 'linear-gradient(135deg, #ef4444, #991b1b)'
      marketBuyButton.style.boxShadow = '0 6px 16px rgba(239, 68, 68, 0.4)'
    } else {
      marketBuyButton.style.background = 'linear-gradient(135deg, #a35cff, #7a22ee)'
      marketBuyButton.style.boxShadow = '0 6px 16px rgba(163, 92, 255, 0.4)'
    }
  }

  document.querySelectorAll('.market-card').forEach(card => {
    card.classList.toggle('active', card.dataset.id === item.id)
  })
}

// Plash texture ni canvasga chizish — character yo'q, faqat plash to'rtburchagi
function _showCapeTexture(canvas, item) {
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const img = new Image()
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      // Plash texturadan asosiy qism (64x32 dan 10x16 piksel — plash old tomoni)
      // Standart plash: 64x32, plash qismi: x=1, y=1, w=10, h=16
      const cw = canvas.width
      const ch = canvas.height
      const scale = Math.min(cw / 10, ch / 16) * 0.55
      const dw = Math.round(10 * scale)
      const dh = Math.round(16 * scale)
      const dx = Math.round((cw - dw) / 2)
      const dy = Math.round((ch - dh) / 2)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, 1, 1, 10, 16, dx, dy, dw, dh)
    }
    img.onerror = () => {
      // Xato bo'lsa — icon_url bilan
      if (item.icon_url) {
        const img2 = new Image()
        img2.onload = () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          const s = Math.min(canvas.width / img2.width, canvas.height / img2.height) * 0.8
          ctx.drawImage(img2, (canvas.width - img2.width*s)/2, (canvas.height - img2.height*s)/2, img2.width*s, img2.height*s)
        }
        img2.src = item.icon_url
      }
    }
    img.src = item.tex
  } catch (err) {
    console.error('_showCapeTexture xatosi:', err)
  }
}

// Qidiruv
const marketSearchInput = document.getElementById('marketSearch')
if (marketSearchInput) {
  marketSearchInput.addEventListener('input', () => {
    renderMarketGrid()
  })
}

// Bo'limlar / Tabs
document.querySelectorAll('.market-tabs .sk-tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.market-tabs .sk-tab').forEach(b => b.classList.remove('sel'))
    btn.classList.add('sel')
    marketCat = btn.dataset.cat || 'wings'

    const list = getMarketItems()
    if (list.length) {
      selectedMarketItem = list.find(isCosmeticEquipped) || list[0]
      selectMarketItem(selectedMarketItem)
    }
    renderMarketGrid()
  })
})

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    if (tab.dataset.page === 'market') {
      requestAnimationFrame(() => {
        initMarket3D()
        renderMarketGrid()
      })
    }
  })
})

if (marketBuyButton) {
  marketBuyButton.addEventListener('click', () => {
    const item = selectedMarketItem
    if (!item) return

    const slots = getCosmeticsSlots()
    const slotType = getSlotType(item)
    const isEq = isCosmeticEquipped(item)

    if (isEq) {
      delete slots[slotType]
      saveCosmeticsSlots(slots)
      toast(`${item.name || item.title} yechildi`)
    } else {
      slots[slotType] = item.id
      saveCosmeticsSlots(slots)
      toast(`${item.name || item.title} tanlandi ✓ (O‘yinda faqat sizga ko‘rinadi)`)
    }

    if (slotType === 'wings' || slotType === 'cape') {
      applyLobbyCape()
    }

    selectMarketItem(item)
    renderMarketGrid()
  })
}

applyLobbyCape()
