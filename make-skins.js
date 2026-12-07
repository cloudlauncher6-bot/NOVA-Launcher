// Ishlatish:  node make-skins.js
// Kattalar uslubidagi (ninja, ritsar, kiber, kostyum, anime...) ~100 ta ORIGINAL skin yasaydi.
// skins-inbox/<Kategoriya>/ papkasiga joylaydi, keyin `node import-folder.js` bilan galereyaga qo'shiladi.
const fs = require('fs')
const zlib = require('zlib')
const path = require('path')

// ---------- PNG ----------
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]) }
function pngEncode(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

// ---------- rang yordamchilari ----------
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
const H = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))
const sh = (c, t) => c.map((v) => clamp(v + t))
const mix = (a, b, t) => a.map((v, i) => clamp(v + (b[i] - v) * t))
const n = (u, v, s = 0) => ((((u + 1) * 73856093) ^ ((v + 1) * 19349663) ^ ((s + 1) * 83492791)) >>> 0) % 7 - 3 // -3..3
const cloth = (c, k = 3) => (f, u, v) => sh(c, n(u, v) * k * 0.5 - v * 0.8)

// ---------- quti (box) bo'yash: standart 64x64 skin yoyilmasi ----------
function makeCanvas() { return Buffer.alloc(64 * 64 * 4) }
function setPx(px, x, y, c) { const i = (y * 64 + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255 }
function box(px, ox, oy, w, h, d, painter) {
  if (!painter) return
  const faces = { top: [ox + d, oy, w, d], bottom: [ox + d + w, oy, w, d], right: [ox, oy + d, d, h], front: [ox + d, oy + d, w, h], left: [ox + d + w, oy + d, d, h], back: [ox + 2 * d + w, oy + d, w, h] }
  for (const [f, [fx, fy, fw, fh]] of Object.entries(faces)) for (let v = 0; v < fh; v++) for (let u = 0; u < fw; u++) { const c = painter(f, u, v, fw, fh); if (c) setPx(px, fx + u, fy + v, c) }
}
function render(parts) {
  const px = makeCanvas()
  box(px, 0, 0, 8, 8, 8, parts.head.base); box(px, 32, 0, 8, 8, 8, parts.head.over)
  box(px, 16, 16, 8, 12, 4, parts.body.base); box(px, 16, 32, 8, 12, 4, parts.body.over)
  box(px, 40, 16, 4, 12, 4, parts.rArm.base); box(px, 40, 32, 4, 12, 4, parts.rArm.over)
  box(px, 32, 48, 4, 12, 4, parts.lArm.base); box(px, 48, 48, 4, 12, 4, parts.lArm.over)
  box(px, 0, 16, 4, 12, 4, parts.rLeg.base); box(px, 0, 32, 4, 12, 4, parts.rLeg.over)
  box(px, 16, 48, 4, 12, 4, parts.lLeg.base); box(px, 0, 48, 4, 12, 4, parts.lLeg.over)
  return pngEncode(64, 64, px)
}

// ---------- bosh ----------
function makeHead(o) {
  const { skin, hairC, style = 'short', eye, glow = false, mask = null, hood = null, visor = null, band = null, crown = null, scar = false } = o
  const lip = mix(skin, [150, 60, 60], 0.4), brow = sh(hairC, -20), eyeW = glow ? eye : [235, 235, 240]
  const hairAt = (f, u, v) => {
    if (style === 'none') return false
    if (f === 'bottom') return false
    if (f === 'top') return true
    if (style === 'long') { if (f === 'front') return v <= 1 || (v === 2 && u <= 2); if (f === 'back') return true; return v <= 3 || (v <= 7 && u >= 1 && u <= 6) }
    if (style === 'slick') { if (f === 'front') return v === 0; if (f === 'back') return v <= 3; return v <= 2 }
    if (f === 'front') return v <= 1 || (v === 2 && (u === 0 || u === 7))
    if (f === 'back') return v <= 4
    return v <= 3 || (v === 4 && ((f === 'right' && u <= 2) || (f === 'left' && u >= 5)))
  }
  const hoodAt = (f, u, v) => { if (!hood) return false; if (f === 'bottom') return false; if (f === 'front') return v <= 1 || u === 0 || u === 7 || (mask && v >= 5); return true }
  const base = (f, u, v) => {
    if (hoodAt(f, u, v)) return cloth(hood, 2)(f, u, v)
    if (hairAt(f, u, v)) return sh(hairC, n(u, v, 3) * 3)
    if (band && v >= 2 && v <= 3 && f !== 'top' && f !== 'bottom') return v === 2 ? band : sh(band, -30)
    if (f === 'front') {
      if (v === 3 && ((u >= 1 && u <= 2) || (u >= 5 && u <= 6)) && style !== 'none') return brow
      if (v === 4) { if (u === 1 || u === 6) return eyeW; if (u === 2 || u === 5) return eye }
      if (v === 5 && (u === 3 || u === 4)) return sh(skin, -14)
      if (v === 6 && (u === 3 || u === 4)) return lip
      if (scar && v >= 3 && v <= 5 && u === 5) return [150, 70, 70]
    }
    if (mask && f === 'front' && v >= 5) return cloth(mask, 2)(f, u, v)
    return sh(skin, n(u, v, 5))
  }
  const over = (f, u, v) => {
    if (crown && v === 0 && f !== 'bottom') return f === 'top' || (u % 2 === 0) || f !== 'front' ? crown : null
    if (visor && f === 'front' && v === 4 && u >= 0 && u <= 7) return visor
    if (visor && (f === 'left' || f === 'right') && v === 4) return visor
    if (hood && (f === 'top' || f === 'back' || f === 'left' || f === 'right') && v <= 4) return sh(hood, 6 + n(u, v, 9) * 2)
    if (mask && f === 'front' && v >= 5) return null
    if (style === 'spiky' && f === 'top' && (u + v) % 2 === 0) return sh(hairC, 14)
    if (style === 'spiky' && f === 'front' && v === 0 && u % 2 === 0) return sh(hairC, 14)
    if (hairAt(f, u, v) && (f === 'top' || f === 'back' || v <= 1) && !hood) return sh(hairC, 12 + n(u, v, 4) * 2)
    return null
  }
  return { base, over }
}

// ---------- tana, qo'l, oyoq ----------
const part = (base, over = null) => ({ base, over })
const hand = (skin, cuffRow = 10) => (c, k = 3) => (f, u, v) => (v >= cuffRow ? sh(skin, n(u, v, 6)) : cloth(c, k)(f, u, v))
const legs = (pants, shoes, shoeRow = 10, k = 3) => (f, u, v) => (v >= shoeRow ? sh(shoes, n(u, v, 7) * 2 - (v - shoeRow) * 2) : cloth(pants, k)(f, u, v))

// ---------- arxetiplar ----------
const A = {
  hoodie: (p) => ({
    head: makeHead({ ...p, hood: null }),
    body: part((f, u, v) => (f === 'front' && v >= 7 && v <= 9 && u >= 2 && u <= 5 ? sh(p.c1, -22) : f === 'front' && v <= 3 && (u === 3 || u === 4) ? [235, 235, 235] : cloth(p.c1)(f, u, v)), (f, u, v) => (v <= 1 && f !== 'front' && f !== 'top' && f !== 'bottom' ? sh(p.c1, 8) : null)),
    rArm: part(hand(p.skin)(p.c1)), lArm: part(hand(p.skin)(p.c1)),
    rLeg: part(legs(p.c2, [245, 245, 245])), lLeg: part(legs(p.c2, [245, 245, 245]))
  }),
  ninja: (p) => ({
    head: makeHead({ ...p, hood: p.c1, mask: p.c1, band: null }),
    body: part((f, u, v) => (f === 'front' && v === 7 ? p.c2 : f === 'front' && ((u === 3 && v >= 1) || (u === 4 && v >= 1 && v <= 6)) ? sh(p.c1, 12) : cloth(p.c1)(f, u, v))),
    rArm: part((f, u, v) => (v >= 9 ? p.c2 : cloth(p.c1)(f, u, v))), lArm: part((f, u, v) => (v >= 9 ? p.c2 : cloth(p.c1)(f, u, v))),
    rLeg: part((f, u, v) => (v === 9 ? p.c2 : v >= 10 ? sh(p.c1, -14) : cloth(p.c1)(f, u, v))), lLeg: part((f, u, v) => (v === 9 ? p.c2 : v >= 10 ? sh(p.c1, -14) : cloth(p.c1)(f, u, v)))
  }),
  knight: (p) => {
    const steel = (f, u, v) => sh(p.c1, n(u, v) * 3 - v * 1.2 + ((u + v) % 4 === 0 ? 10 : 0))
    return {
      head: makeHead({ ...p, hood: p.c1, visor: null }),
      body: part((f, u, v) => (f === 'front' && (u === 3 || u === 4) ? p.c2 : f === 'front' && v >= 9 ? sh(p.c1, -25) : steel(f, u, v)), (f, u, v) => (v <= 2 && f !== 'bottom' ? sh(p.c1, 18) : null)),
      rArm: part((f, u, v) => (v <= 3 ? sh(p.c1, 15) : v >= 9 ? sh(p.c1, -20) : steel(f, u, v))), lArm: part((f, u, v) => (v <= 3 ? sh(p.c1, 15) : v >= 9 ? sh(p.c1, -20) : steel(f, u, v))),
      rLeg: part((f, u, v) => (v >= 10 ? sh(p.c1, -30) : steel(f, u, v))), lLeg: part((f, u, v) => (v >= 10 ? sh(p.c1, -30) : steel(f, u, v)))
    }
  },
  cyber: (p) => ({
    head: makeHead({ ...p, visor: p.c2 }),
    body: part((f, u, v) => (f === 'front' && (u === 1 || u === 6) ? p.c2 : f === 'front' && v === 11 ? p.c2 : cloth(p.c1)(f, u, v)), (f, u, v) => (v <= 2 && f !== 'top' && f !== 'bottom' && f !== 'front' ? sh(p.c1, 10) : null)),
    rArm: part((f, u, v) => (v === 4 ? p.c2 : v >= 10 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v))), lArm: part((f, u, v) => (v === 4 ? p.c2 : v >= 10 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v))),
    rLeg: part((f, u, v) => (u === 3 && f !== 'top' ? p.c2 : v >= 10 ? sh(p.c1, -20) : cloth(sh(p.c1, 6))(f, u, v))), lLeg: part((f, u, v) => (u === 0 && f !== 'top' ? p.c2 : v >= 10 ? sh(p.c1, -20) : cloth(sh(p.c1, 6))(f, u, v)))
  }),
  suit: (p) => ({
    head: makeHead({ ...p, style: 'slick' }),
    body: part((f, u, v) => {
      if (f === 'front') { if (u >= 3 && u <= 4 && v <= 1) return [240, 240, 245]; if (u >= 3 && u <= 4 && v >= 2) return p.c2; if ((u === 2 || u === 5) && v <= 5) return [235, 235, 240] }
      return cloth(p.c1)(f, u, v)
    }, (f, u, v) => (f === 'front' && (u === 1 || u === 6) && v <= 6 ? sh(p.c1, 10) : null)),
    rArm: part(hand(p.skin, 11)(p.c1)), lArm: part(hand(p.skin, 11)(p.c1)),
    rLeg: part(legs(sh(p.c1, -4), [20, 20, 24], 11)), lLeg: part(legs(sh(p.c1, -4), [20, 20, 24], 11))
  }),
  mage: (p) => ({
    head: makeHead({ ...p, hood: p.c1, glow: true }),
    body: part((f, u, v) => (f === 'front' && (v === 6 || (u === 3 || u === 4) && v <= 5) ? p.c2 : cloth(p.c1)(f, u, v)), (f, u, v) => (v >= 8 && f !== 'top' && f !== 'bottom' ? sh(p.c1, -6) : null)),
    rArm: part((f, u, v) => (v >= 10 ? p.c2 : cloth(p.c1)(f, u, v))), lArm: part((f, u, v) => (v >= 10 ? p.c2 : cloth(p.c1)(f, u, v))),
    rLeg: part(cloth(sh(p.c1, -8))), lLeg: part(cloth(sh(p.c1, -8))),
  }),
  soldier: (p) => {
    const camo = (f, u, v) => { const r = n(u * 2, v * 3, 11); return r > 1 ? p.c2 : r < -1 ? sh(p.c1, -22) : p.c1 }
    return {
      head: makeHead({ ...p, hood: p.c1 }),
      body: part((f, u, v) => (f === 'front' && v >= 4 && v <= 8 && (u === 1 || u === 6) ? sh(p.c1, -35) : camo(f, u, v)), (f, u, v) => (f === 'front' && v >= 3 && v <= 9 ? sh(p.c1, -30 + n(u, v) * 2) : null)),
      rArm: part((f, u, v) => (v >= 10 ? [30, 30, 30] : camo(f, u, v))), lArm: part((f, u, v) => (v >= 10 ? [30, 30, 30] : camo(f, u, v))),
      rLeg: part((f, u, v) => (v >= 10 ? [35, 30, 25] : camo(f, u, v))), lLeg: part((f, u, v) => (v >= 10 ? [35, 30, 25] : camo(f, u, v)))
    }
  },
  vampire: (p) => ({
    head: makeHead({ ...p, glow: true }),
    body: part((f, u, v) => (f === 'front' && u >= 2 && u <= 5 && v <= 8 ? (u === 3 || u === 4 ? [230, 230, 235] : p.c2) : cloth(p.c1)(f, u, v)), (f, u, v) => (f !== 'top' && f !== 'bottom' && (v >= 9 || (v <= 1 && f === 'back')) ? sh(p.c1, -4) : null)),
    rArm: part((f, u, v) => (v >= 10 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v))), lArm: part((f, u, v) => (v >= 10 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v))),
    rLeg: part(legs(sh(p.c1, -6), [10, 10, 12])), lLeg: part(legs(sh(p.c1, -6), [10, 10, 12]))
  }),
  dress: (p) => ({
    head: makeHead({ ...p, style: 'long' }),
    body: part((f, u, v) => (f === 'front' && v === 6 ? p.c2 : f === 'front' && v <= 1 && (u <= 2 || u >= 5) ? sh(p.skin, n(u, v, 5)) : cloth(p.c1)(f, u, v)), (f, u, v) => (v >= 7 && f !== 'top' && f !== 'bottom' ? sh(p.c1, -8 + n(u, v)) : null)),
    rArm: part((f, u, v) => (v >= 5 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v))), lArm: part((f, u, v) => (v >= 5 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v))),
    rLeg: part((f, u, v) => (v >= 8 ? [30, 30, 38] : v >= 4 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v)), (f, u, v) => (v <= 4 && f !== 'top' && f !== 'bottom' ? sh(p.c1, -8 + n(u, v)) : null)),
    lLeg: part((f, u, v) => (v >= 8 ? [30, 30, 38] : v >= 4 ? sh(p.skin, n(u, v, 6)) : cloth(p.c1)(f, u, v)), (f, u, v) => (v <= 4 && f !== 'top' && f !== 'bottom' ? sh(p.c1, -8 + n(u, v)) : null))
  }),
  king: (p) => ({
    head: makeHead({ ...p, crown: [255, 205, 60] }),
    body: part((f, u, v) => (f === 'front' && (u === 3 || u === 4) ? [240, 240, 235] : (f === 'front' || f === 'back') && (u === 0 || u === 7) ? [255, 205, 60] : cloth(p.c1)(f, u, v)), (f, u, v) => (v <= 1 && f !== 'top' && f !== 'bottom' ? [245, 245, 240] : v >= 10 ? [255, 205, 60] : null)),
    rArm: part((f, u, v) => (v >= 10 ? sh(p.skin, n(u, v, 6)) : v === 9 ? [255, 205, 60] : cloth(p.c1)(f, u, v))), lArm: part((f, u, v) => (v >= 10 ? sh(p.skin, n(u, v, 6)) : v === 9 ? [255, 205, 60] : cloth(p.c1)(f, u, v))),
    rLeg: part(legs(sh(p.c1, -14), [60, 40, 30])), lLeg: part(legs(sh(p.c1, -14), [60, 40, 30]))
  }),
  robot: (p) => {
    const metal = (f, u, v) => sh(p.c1, n(u, v) * 2 - v * 0.8 + ((u + v) % 5 === 0 ? 8 : 0))
    return {
      head: makeHead({ skin: p.c1, hairC: p.c1, style: 'none', eye: p.c2, glow: true, visor: p.c2 }),
      body: part((f, u, v) => (f === 'front' && v >= 2 && v <= 8 && u >= 2 && u <= 5 ? ((u + v) % 2 ? sh(p.c1, -35) : p.c2) : metal(f, u, v))),
      rArm: part((f, u, v) => (v === 3 || v === 8 ? sh(p.c1, -40) : metal(f, u, v))), lArm: part((f, u, v) => (v === 3 || v === 8 ? sh(p.c1, -40) : metal(f, u, v))),
      rLeg: part((f, u, v) => (v === 5 ? sh(p.c1, -40) : v >= 10 ? sh(p.c1, -45) : metal(f, u, v))), lLeg: part((f, u, v) => (v === 5 ? sh(p.c1, -40) : v >= 10 ? sh(p.c1, -45) : metal(f, u, v)))
    }
  }
}

// ---------- ranglar ----------
const SK = { och: H('#f1c9a5'), ten: H('#d9a273'), orta: H('#b9835a'), qora: H('#7a5236') }
const HAIR = { qora: H('#16130f'), jigar: H('#4a2f1c'), sariq: H('#d9b45a'), kul: H('#c9ccd4'), qizil: H('#a8321f'), kok: H('#2f6fe0'), binafsha: H('#7a3fd6'), pushti: H('#e86aa8'), yashil: H('#2fae5b'), oq: H('#f2f2f5') }
const EYE = { jigar: H('#4a2a14'), kok: H('#2a63c9'), yashil: H('#2c8a4a'), qizil: H('#e02424'), binafsha: H('#9a4dff'), tsian: H('#22d3ee'), amber: H('#e0a020') }
const pickKeys = (obj, i) => Object.keys(obj)[i % Object.keys(obj).length]

// ---------- to'plam: [arxetip, kategoriya, nomlar prefiksi, variantlar] ----------
const SETS = [
  ['ninja', 'Jangchi', 'Ninja', [['Qizil', '#14141a', '#d02a2a'], ['Binafsha', '#14141a', '#8a3dff'], ['Ko‘k', '#101826', '#2a8aff'], ['Oq', '#e8e8ee', '#aaaaaa'], ['Yashil', '#10201a', '#2ec46a'], ['Oltin', '#14141a', '#e0b030'], ['Kul', '#2a2d36', '#9aa0b0'], ['Pushti', '#1a1018', '#ff5aa5']]],
  ['knight', 'Jangchi', 'Ritsar', [['Po‘lat', '#9aa3b2', '#c83030'], ['Oltin', '#d8b04a', '#7a1a1a'], ['Qora', '#2a2c34', '#c83030'], ['Ko‘k', '#5a78b8', '#e8e8f0'], ['Qizil', '#a83a3a', '#e0c060'], ['Bronza', '#9a6a3a', '#2a4a8a'], ['Oq', '#d8dce6', '#3a6ad0'], ['Yashil', '#4a7a5a', '#e0c060']]],
  ['soldier', 'Jangchi', 'Askar', [['O‘rmon', '#4a5a30', '#6a7a40'], ['Cho‘l', '#a89060', '#c8b080'], ['Qor', '#d8dce4', '#aab4c4'], ['Tun', '#262a30', '#3a424c'], ['Shahar', '#5a5e66', '#767a84'], ['Dengiz', '#2a3a58', '#3a5078']]],
  ['cyber', 'Kiber', 'Kiber', [['Neon ko‘k', '#14161f', '#22d3ee'], ['Neon pushti', '#14101f', '#ff3fa4'], ['Neon yashil', '#101a14', '#3dff7a'], ['Neon binafsha', '#17102a', '#a35cff'], ['Neon sariq', '#181810', '#ffe01a'], ['Neon qizil', '#1a1014', '#ff3b3b'], ['Oq neon', '#20222a', '#f0f4ff'], ['Apelsin', '#1a1410', '#ff8a1a']]],
  ['robot', 'Kiber', 'Robot', [['Kumush', '#aeb4c0', '#22d3ee'], ['Qora', '#2a2d34', '#ff3b3b'], ['Oltin', '#d4a93a', '#3dff7a'], ['Ko‘k', '#4a64a0', '#ffe01a'], ['Mis', '#a8683a', '#22d3ee'], ['Oq', '#e4e8f0', '#a35cff']]],
  ['suit', 'Klassik', 'Janob', [['Qora', '#17171c', '#b02020'], ['Kulrang', '#4a4d58', '#2a63c9'], ['Ko‘k', '#1c2a4a', '#e0c060'], ['Jigarrang', '#4a3424', '#2c8a4a'], ['Oq', '#d8dae0', '#17171c'], ['Bordo', '#4a1a24', '#e0c060']]],
  ['hoodie', "O'g'il bola", 'Street', [['Qora', '#1c1c22', '#2a3a5a'], ['Kulrang', '#6a6e78', '#1c2a4a'], ['Qizil', '#a82828', '#1c1c22'], ['Ko‘k', '#2a4ea0', '#2a2d36'], ['Yashil', '#2a7a4a', '#2a2d36'], ['Binafsha', '#6a34b8', '#1c1c22'], ['Sariq', '#d8b030', '#2a2d36'], ['Oq', '#e4e4ea', '#2a3a5a']]],
  ['hoodie', 'Anime', 'Anime', [['Moviy soch', '#2a2d46', '#1c1c28'], ['Pushti soch', '#4a3040', '#1c1c28'], ['Qizil soch', '#3a2a2a', '#1c1c28'], ['Binafsha soch', '#34284a', '#1c1c28'], ['Oq soch', '#26303c', '#1c1c28'], ['Yashil soch', '#243a30', '#1c1c28']]],
  ['vampire', 'Qorong\'i', 'Vampir', [['Qizil', '#14101a', '#a01830'], ['Binafsha', '#14101f', '#6a2ab0'], ['Oq', '#1a1a20', '#d8d8e0'], ['Ko‘k', '#0f1424', '#2a50a0'], ['Yashil', '#101a14', '#2a8050'], ['Oltin', '#18141a', '#c8a030']]],
  ['mage', 'Qorong\'i', 'Sehrgar', [['Binafsha', '#2a1a4a', '#c08aff'], ['Qora', '#14141a', '#ff4040'], ['Ko‘k', '#1a2a5a', '#6ac8ff'], ['Yashil', '#143a28', '#7aff9a'], ['Qizil', '#4a1418', '#ffb04a'], ['Oq', '#d8dce8', '#8a9cff']]],
  ['dress', 'Qiz', 'Malika', [['Pushti', '#e86aa8', '#ffd0e4'], ['Qizil', '#c02a3a', '#f0c060'], ['Ko‘k', '#3a64c8', '#d8e8ff'], ['Binafsha', '#7a3fd6', '#e8d0ff'], ['Qora', '#1c1c24', '#d03a5a'], ['Oq', '#eceef4', '#c8a0ff'], ['Yashil', '#2a9a64', '#d8ffe8'], ['Oltin', '#d8a838', '#fff0c0']]],
  ['king', 'Toj', 'Shoh', [['Qizil', '#b02a3a', '#f0c060'], ['Binafsha', '#5a2ab0', '#f0c060'], ['Ko‘k', '#2a4ea8', '#f0c060'], ['Qora', '#1c1c22', '#f0c060'], ['Yashil', '#2a7a4a', '#f0c060'], ['Oq', '#e8e8f0', '#d8a838']]]
]

const outDir = process.argv[2] || 'skins-inbox'
let count = 0
SETS.forEach(([arch, cat, prefix, variants], si) => {
  variants.forEach(([vname, col1, col2], vi) => {
    const i = si * 7 + vi * 3
    const female = arch === 'dress'
    const anime = prefix === 'Anime'
    const hairKeys = anime ? ['kok', 'pushti', 'qizil', 'binafsha', 'oq', 'yashil'] : female ? ['jigar', 'sariq', 'qora', 'qizil', 'pushti', 'kul', 'kok', 'binafsha'] : ['qora', 'jigar', 'sariq', 'kul', 'qizil', 'qora', 'jigar', 'sariq']
    const hairC = HAIR[hairKeys[vi % hairKeys.length]]
    const skin = SK[pickKeys(SK, i)]
    const eyeKey = arch === 'vampire' ? 'qizil' : arch === 'mage' ? 'tsian' : arch === 'robot' ? 'tsian' : pickKeys(EYE, i + 1)
    const style = anime ? 'spiky' : female ? 'long' : ['short', 'slick', 'short', 'spiky'][vi % 4]
    const p = { skin, hairC, style, eye: EYE[eyeKey], c1: H(col1), c2: H(col2), scar: vi % 5 === 4 && !female }
    const buf = render(A[arch](p))
    const dir = path.join(outDir, cat)
    fs.mkdirSync(dir, { recursive: true })
    const name = `${prefix} ${vname} (Neoterra).png`
    fs.writeFileSync(path.join(dir, name), buf)
    count++
  })
})
console.log(`Tayyor: ${count} ta skin "${outDir}" papkasiga yozildi.\nKeyingi qadam: node import-folder.js`)