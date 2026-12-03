// Shrink photos in the browser before upload: a WebP (JPEG if the browser can't make WebP)
// about 1600 px on the long side, plus a ~400 px thumbnail. iPhone HEIC files are converted too.

const MAIN = 1600
const THUMB = 400

const isHeic = f => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name || '')

let heicLib = null
function loadHeic() {
  // Only downloaded the first time someone uploads a HEIC file on a browser that can't open it
  if (!heicLib) {
    heicLib = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js'
      s.onload = () => resolve(window.heic2any)
      s.onerror = () => { heicLib = null; reject(new Error('Could not load the HEIC converter')) }
      document.head.appendChild(s)
    })
  }
  return heicLib
}

async function decode(blob) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }) } catch { /* fall back */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This picture could not be opened')) }
    img.src = url
  })
}

function encode(img, max) {
  const w0 = img.width, h0 = img.height
  const k = Math.min(1, max / Math.max(w0, h0))
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k))
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, w, h)
  const make = (type, q) => new Promise(res => c.toBlob(res, type, q))
  return make('image/webp', 0.8).then(b => (b && b.type === 'image/webp' ? b : make('image/jpeg', 0.82)))
}

export async function shrinkPhoto(file) {
  let src = file
  let img
  try {
    img = await decode(src)
  } catch (e) {
    if (!isHeic(file)) throw e
    const heic2any = await loadHeic()
    src = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 })
    if (Array.isArray(src)) src = src[0]
    img = await decode(src)
  }
  const [main, thumb] = await Promise.all([encode(img, MAIN), encode(img, THUMB)])
  if (img.close) img.close()
  return { main, thumb, ext: main.type === 'image/webp' ? 'webp' : 'jpg' }
}
