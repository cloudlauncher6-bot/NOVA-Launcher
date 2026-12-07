const fs = require('fs')
const path = require('path')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const UA = { 'User-Agent': 'NeoterraLauncher/0.1' }

async function getJson(url) {
  for (let t = 0; t < 4; t++) {
    const r = await fetch(url, { headers: UA })
    if (r.status === 204 || r.status === 404) return null
    if (r.status === 429) { await sleep(5000 * (t + 1)); continue }
    if (!r.ok) throw new Error('HTTP ' + r.status)
    return r.json()
  }
  return null
}

async function fetchSkin(nick) {
  const p = await getJson(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(nick)}`)
  if (!p) return null
  const prof = await getJson(`https://sessionserver.mojang.com/session/minecraft/profile/${p.id}`)
  const tex = prof && prof.properties && prof.properties.find((x) => x.name === 'textures')
  if (!tex) return null
  const skin = JSON.parse(Buffer.from(tex.value, 'base64').toString()).textures.SKIN
  if (!skin) return null
  const img = await fetch(skin.url)
  if (!img.ok) return null
  return { name: p.name, buf: Buffer.from(await img.arrayBuffer()) }
}

async function main() {
  const lines = fs.readFileSync('nicks.txt', 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  fs.mkdirSync('skins', { recursive: true })

  let list = []
  try { list = JSON.parse(fs.readFileSync('skins.json', 'utf8')) } catch {}
  list = list.filter((s) => !(s.nick && /^MHF_/.test(s.nick) && !/^MHF_(Steve|Alex)$/.test(s.nick)))
  const have = new Set(list.map((s) => String(s.name).toLowerCase()))

  let ok = 0, bad = 0
  for (const line of lines) {
    const [nick, category = ''] = line.split(',').map((x) => x.trim())
    if (have.has(nick.toLowerCase())) continue
    try {
      const s = await fetchSkin(nick)
      if (!s) { console.log('✗ topilmadi:', nick); bad++; continue }
      fs.writeFileSync(path.join('skins', s.name + '.png'), s.buf)
      list.push({ name: s.name, author: s.name, category, file: 'skins/' + s.name + '.png', date: new Date(Date.now() - ok * 1000).toISOString() })
      have.add(s.name.toLowerCase())
      ok++
      console.log('✓', s.name)
    } catch (e) {
      console.log('✗ xato:', nick, e.message)
      bad++
    }
    await sleep(400)
  }

  fs.writeFileSync('skins.json', JSON.stringify(list, null, 2))
  console.log(`\nTayyor: ${ok} ta yangi skin qo'shildi, ${bad} ta o'tkazib yuborildi. Jami: ${list.length}`)
}

main()