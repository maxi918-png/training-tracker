#!/usr/bin/env node
/**
 * Erzeugt App-Icons, apple-touch-icon und iOS-Startbildschirme aus der Bildmarke.
 * Aufruf: npm run icons
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const BG = '#0b0c0e'
const FG = '#c6f432'

/** Langhantel, zentriert im 512er-Raster */
const mark = (scale = 1) => {
  const t = (n) => 256 + (n - 256) * scale
  const w = (n) => n * scale
  return `
  <g fill="${FG}">
    <rect x="${t(60)}" y="${t(244)}" width="${w(392)}" height="${w(24)}" rx="${w(12)}"/>
    <rect x="${t(142)}" y="${t(150)}" width="${w(50)}" height="${w(212)}" rx="${w(25)}"/>
    <rect x="${t(320)}" y="${t(150)}" width="${w(50)}" height="${w(212)}" rx="${w(25)}"/>
    <rect x="${t(98)}" y="${t(196)}" width="${w(36)}" height="${w(120)}" rx="${w(18)}"/>
    <rect x="${t(378)}" y="${t(196)}" width="${w(36)}" height="${w(120)}" rx="${w(18)}"/>
  </g>`
}

// Leichter Lichtschein oben rechts für etwas Tiefe
const glow = `
  <defs>
    <radialGradient id="g" cx="0.78" cy="0.12" r="0.75">
      <stop offset="0" stop-color="${FG}" stop-opacity="0.22"/>
      <stop offset="1" stop-color="${FG}" stop-opacity="0"/>
    </radialGradient>
  </defs>`

const square = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${glow}<rect width="512" height="512" fill="${BG}"/><rect width="512" height="512" fill="url(#g)"/>${mark(scale)}</svg>`

const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="116" fill="${BG}"/>${mark(1)}</svg>`

mkdirSync('public/icons', { recursive: true })
mkdirSync('public/splash', { recursive: true })

writeFileSync('public/favicon.svg', rounded)

const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toFile(file)

await png(square(0.92), 180, 'public/apple-touch-icon.png')
await png(square(0.92), 192, 'public/icons/icon-192.png')
await png(square(0.92), 512, 'public/icons/icon-512.png')
// Maskable: Inhalt in der inneren Sicherheitszone (≈ 80 %)
await png(square(0.7), 512, 'public/icons/icon-maskable-512.png')

// iOS-Startbildschirme (Hochformat): [CSS-Breite, CSS-Höhe, Pixeldichte]
export const SPLASH = [
  [440, 956, 3], // iPhone 16/17 Pro Max
  [430, 932, 3], // iPhone 14 Pro Max, 15/16 Plus, 15 Pro Max
  [420, 912, 3], // iPhone Air
  [402, 874, 3], // iPhone 16/17 Pro, 17
  [393, 852, 3], // iPhone 14 Pro, 15, 15 Pro, 16
  [390, 844, 3], // iPhone 12, 13, 14
  [375, 812, 3], // iPhone 12/13 mini, X, XS
  [414, 896, 2], // iPhone XR, 11
  [375, 667, 2], // iPhone SE
]

for (const [w, h, dpr] of SPLASH) {
  const W = w * dpr
  const H = h * dpr
  const logo = Math.round(W * 0.26)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <rect width="${W}" height="${H}" fill="${BG}"/>
    <svg x="${(W - logo) / 2}" y="${(H - logo) / 2 - H * 0.03}" width="${logo}" height="${logo}" viewBox="0 0 512 512">
      <rect width="512" height="512" rx="116" fill="#15171a"/>${mark(1)}
    </svg>
  </svg>`
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toFile(`public/splash/splash-${W}x${H}.png`)
}

console.log('Icons und Startbildschirme erzeugt.')
