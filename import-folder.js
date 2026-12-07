// Ishlatish: node import-folder.js
// skins-inbox/<Kategoriya>/<Nom>.png  yoki  <Nom> (Muallif).png  ko'rinishida skin tashlang.
// Skript ularni skins/ ga ko'chiradi va skins.json ga qo'shadi.
const fs = require('fs')
const path = require('path')

const INBOX = 'skins-inbox'
const CATS = ["Anime", "O'g'il bola", "Kulgili", "Qorong'i", "Qiz", "Jangchi", "Qora", "Yoqimli", "Yutuber", "Klassik", "Toj", "Kiber", "Robot", "Hayvon"]

if (!fs.existsSync(INBOX)) {
  console.log(`"${INBOX}" papkasi yo'q. Uni oching va ichiga kategoriya papkalarini (masalan Anime) qo'ying.`)
  process.exit(0)
}
fs.mkdirSync('skins', { recursive: true })

let list = []
try { list = JSON.parse(fs.readFileSync('skins.json', 'utf8')) } catch {}
const used = new Set(list.map((s) => String(s.file || '').toLowerCase()))
let ok = 0
let bad = 0

function validPng(buf) {
  // PNG belgisi va o'lcham: skin 64x64 yoki 64x32 bo'lishi kerak
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return false
  return buf.readUInt32BE(16) === 64 && (buf.readUInt32BE(20) === 64 || buf.readUInt32BE(20) === 32)
}

function walk(dir, cat) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '_done') continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { walk(p, cat || e.name); continue }
    if (!/\.png$/i.test(e.name)) continue

    const buf = fs.readFileSync(p)
    if (!validPng(buf)) { console.log('✗ skin emas (64x64 yoki 64x32 PNG kerak):', e.name); bad++; continue }

    const base = e.name.replace(/\.png$/i, '')
    const m = base.match(/^(.*?)\s*\((.+)\)$/)
    const name = (m ? m[1] : base).trim() || 'Skin'
    const author = m ? m[2].trim() : ''
    if (cat && !CATS.includes(cat)) console.log(`! "${cat}" galereya kategoriyalarida yo'q, faqat "Hammasi" da ko'rinadi`)

    let safe = name.replace(/[^A-Za-z0-9._-]/g, '_')
    let file = `skins/${safe}.png`
    for (let i = 2; used.has(file.toLowerCase()) || fs.existsSync(file); i++) file = `skins/${safe}_${i}.png`
    used.add(file.toLowerCase())

    fs.writeFileSync(file, buf)
    list.push({ name, author, category: cat || '', file, date: new Date(Date.now() - ok * 1000).toISOString() })

    fs.mkdirSync(path.join(INBOX, '_done'), { recursive: true })
    fs.renameSync(p, path.join(INBOX, '_done', Date.now() + '_' + e.name))
    ok++
    console.log('✓', name, cat ? `[${cat}]` : '')
  }
}

walk(INBOX, '')
fs.writeFileSync('skins.json', JSON.stringify(list, null, 2))
console.log(`\nTayyor: ${ok} ta skin qo'shildi, ${bad} ta o'tkazib yuborildi. Jami: ${list.length}`)