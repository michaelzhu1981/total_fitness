import { icon } from './icons.js'

export const avatar = (version) => version
  ? `<img class="avatar" src="/api/avatar?v=${version}" alt="">`
  : '<span class="avatar"></span>'

export function avatarEditor(version) {
  return `<div class="avatar-editor">
    <div class="avatar-row">
      <div class="avatar-preview"><div class="avatar-original">${avatar(version)}</div>
        <canvas hidden width="256" height="256" tabindex="0" aria-label="头像预览，拖动或使用方向键调整位置"></canvas>
      </div>
      <div>
        <div class="avatar-actions">
          <button type="button" class="outline" id="choose-avatar">${icon('camera', 17)}<span>${version ? '更换头像' : '上传头像'}</span></button>
          <button type="button" id="reset-avatar" ${version ? '' : 'hidden'}>恢复默认</button>
        </div>
        <input type="file" id="avatar-file" hidden accept="image/jpeg,image/png,image/webp">
        <small>JPG、PNG、WebP · 最大 10 MB</small>
      </div>
    </div>
    <div class="avatar-zoom" hidden>
      <small>拖动头像调整位置</small>
      ${icon('minus', 15)}<input type="range" aria-label="缩放头像" value="1" min="1" max="3" step="0.05">${icon('plus', 15)}
    </div>
    <small role="alert"></small>
  </div>`
}

export function coverEditor(version) {
  return `<div class="cover-editor">
    <div class="cover-actions">
      <button type="button" class="outline" id="choose-cover">${icon('camera', 17)}<span>${version ? '更换封面' : '上传封面'}</span></button>
      <button type="button" id="reset-cover" ${version ? '' : 'hidden'}>移除照片</button>
    </div>
    <input type="file" id="cover-file" hidden accept="image/jpeg,image/png,image/webp">
    <small>JPG、PNG、WebP · 最大 10 MB</small>
    <div class="cover-original"></div>
    <canvas hidden width="1500" height="500" tabindex="0" aria-label="封面预览，拖动或使用方向键调整位置"></canvas>
    <div class="avatar-zoom" hidden>
      <small>拖动调整位置</small>
      ${icon('minus', 15)}<input type="range" aria-label="缩放封面" value="1" min="1" max="3" step="0.05">${icon('plus', 15)}
    </div>
    <small role="alert"></small>
  </div>`
}

// Original files stay local. Upload only the canvas snapshots on save.
export function setupPhotos(form, onPreview) {
  const editors = ['avatar', 'cover'].map(kind => setupCrop(form, kind, onPreview))
  form.photoChanges = () => Object.fromEntries(editors
    .filter(editor => editor.changed()).map(editor => [editor.kind, editor.snapshot()]))
  form.disposePhotos = () => editors.forEach(editor => editor.dispose())
}

function setupCrop(form, kind, onPreview) {
  const editor = form.querySelector('.' + kind + '-editor')
  const find = (s) => editor.querySelector(s)
  const fileInput = find('input[type=file]')
  const choose = find('#choose-' + kind)
  const reset = find('#reset-' + kind)
  const preview = find('.' + kind + '-original')
  const label = kind === 'avatar' ? '头像' : '封面'
  const canvas = find('canvas')
  const ctx = canvas.getContext('2d')
  const slider = find('input[type=range]')
  const error = find('[role=alert]')
  const { width, height } = canvas
  let photo, drag, x, y

  function draw(dx = 0, dy = 0) {
    const scale = Number(slider.value) * Math.max(width / photo.width, height / photo.height)
    const w = photo.width * scale, h = photo.height * scale
    x = Math.max((width - w) / 2, Math.min((w - width) / 2, x + dx))
    y = Math.max((height - h) / 2, Math.min((h - height) / 2, y + dy))
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(photo, (width - w) / 2 + x, (height - h) / 2 + y, w, h)
  }

  function update() {
    x = y = 0
    slider.value = 1
    canvas.hidden = find('.avatar-zoom').hidden = !photo
    preview.hidden = Boolean(photo)
    reset.hidden = !photo
    choose.querySelector('span').textContent = (photo ? '更换' : '上传') + label
    error.textContent = ''
    if (photo) draw()
    else if (kind === 'avatar') preview.innerHTML = avatar(null)
    if (kind === 'cover') {
      form.querySelector('.builtin-cover').hidden = Boolean(photo)
      onPreview()
    }
  }

  choose.onclick = () => fileInput.click()
  reset.onclick = () => {
    photo?.close()
    photo = null
    update()
  }
  fileInput.onchange = async () => {
    const file = fileInput.files[0]
    fileInput.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      error.textContent = '请选择 JPG、PNG 或 WebP 图片'
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      error.textContent = '图片不能超过 10 MB'
      return
    }
    const save = form.querySelector('button[type=submit]')
    save.disabled = choose.disabled = reset.disabled = true
    try {
      const image = await createImageBitmap(file)
      if (!form.isConnected) return image.close()
      photo?.close()
      photo = image
      update()
    } catch {
      error.textContent = '无法读取图片，请换一张重试'
    } finally {
      choose.disabled = reset.disabled = false
      save.disabled = Boolean(form.querySelector('#choose-cover:disabled, #choose-avatar:disabled'))
    }
  }
  slider.oninput = () => draw()
  canvas.onpointerdown = (event) => {
    canvas.setPointerCapture(event.pointerId)
    drag = event
  }
  canvas.onpointermove = (event) => {
    if (drag?.pointerId !== event.pointerId) return
    const factor = width / canvas.clientWidth
    draw((event.clientX - drag.clientX) * factor, (event.clientY - drag.clientY) * factor)
    drag = event
  }
  canvas.onlostpointercapture = () => { drag = null }
  canvas.onkeydown = (event) => {
    const move = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[event.key]
    if (!move) return
    event.preventDefault()
    draw(...move)
  }
  return {
    kind,
    changed: () => photo !== undefined,
    snapshot: () => photo ? canvas.toDataURL('image/png').split(',')[1] : null,
    dispose: () => photo?.close(),
  }
}
