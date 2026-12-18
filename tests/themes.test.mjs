import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { appearance, themePicker, customColors } from '../static/themes.js'

test('custom colors preserve the fill and choose readable button text', () => {
  assert.equal(customColors('#ffffff').foreground, '#000000')
  assert.equal(customColors('#000000').foreground, '#ffffff')
  assert.equal(customColors('#feed01').color, '#feed01')
  assert.equal(customColors('invalid').color, '#147a70')
})

test('custom covers are independent of other presets', () => {
  const settings = { theme: 'custom', customCover: 'dance', menCover: 'boxing', cover: 'twist' }
  assert.equal(appearance(settings).src, '/cover-dance.jpg')
  assert.equal(appearance({ ...settings, theme: 'women' }).src, '/cover-twist.jpg')
  assert.equal(appearance({ ...settings, theme: 'classic' }).src, '/cover-boxing.jpg')
})

test('existing accounts retain their original homepage', () => {
  assert.equal(appearance({}).src, '/cover.jpg')
  assert.equal(appearance({ theme: 'classic', cover: 'warrior' }).src, '/cover.jpg')
  const previous = appearance({ theme: 'women', cover: 'twist' })
  assert.equal(previous.palette, 'maillard')
  assert.equal(previous.src, '/cover-twist.jpg')
})

test('each palette recalls its own cover', () => {
  const saved = { theme: 'women', palette: 'dopamine', cover: 'stretch', dopamineCover: 'ball', menCover: 'sprint' }
  assert.equal(appearance(saved).src, '/cover-ball.jpg')
  assert.equal(appearance({ ...saved, palette: 'maillard' }).src, '/cover-stretch.jpg')
  assert.equal(appearance({ ...saved, theme: 'classic' }).src, '/cover-sprint.jpg')
  assert.equal(appearance({ ...saved, dopamineCover: 'sprint' }).src, '/cover-dance.jpg')
})

test('all cover choices reference local images', () => {
  const paths = [...themePicker({}).matchAll(/src="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(paths).size, 12)
  for (const path of paths) assert.ok(existsSync(new URL('../static' + path, import.meta.url)), path)
})
