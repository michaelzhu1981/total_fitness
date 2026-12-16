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

// The original photo stays local. Only a square canvas snapshot is sent on save.
export function setupAvatar(form) {
  const find = (s) => form.querySelector(s)
  const fileInput = find('#avatar-file')
  const choose = find('#choose-avatar')
  const reset = find('#reset-avatar')
  const preview = find('.avatar-original')
  const canvas = find('canvas')
  const ctx = canvas.getContext('2d')
  const slider = find('input[type=range]')
  const error = find('[role=alert]')
  const size = canvas.width
  let photo, drag, x, y

  function draw(dx = 0, dy = 0) {
    const scale = size * Number(slider.value) / Math.min(photo.width, photo.height)
    const w = photo.width * scale, h = photo.height * scale
    x = Math.max((size - w) / 2, Math.min((w - size) / 2, x + dx))
    y = Math.max((size - h) / 2, Math.min((h - size) / 2, y + dy))
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, size, size)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(photo, (size - w) / 2 + x, (size - h) / 2 + y, w, h)
  }

  function update() {
    x = y = 0
    slider.value = 1
    canvas.hidden = find('.avatar-zoom').hidden = !photo
    preview.hidden = Boolean(photo)
    reset.hidden = !photo
    choose.querySelector('span').textContent = photo ? '更换头像' : '上传头像'
    error.textContent = ''
    if (photo) draw()
    else preview.innerHTML = avatar(null)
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
    const save = find('button[type=submit]')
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
      save.disabled = choose.disabled = reset.disabled = false
    }
  }
  slider.oninput = () => draw()
  canvas.onpointerdown = (event) => {
    canvas.setPointerCapture(event.pointerId)
    drag = event
  }
  canvas.onpointermove = (event) => {
    if (drag?.pointerId !== event.pointerId) return
    const factor = size / canvas.clientWidth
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
  form.avatarChange = () => photo ? canvas.toDataURL('image/png').split(',')[1] : photo
  form.disposeAvatar = () => photo?.close()
}
