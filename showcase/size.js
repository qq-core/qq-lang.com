// A browser zoom can change the backing size without changing the CSS size.
function observeCanvasSize(canvas, resize) {
  let size, ratio
  function update() {
    if (!size) return
    ratio = devicePixelRatio
    resize(size.width, size.height, ratio)
  }
  new ResizeObserver(([entry]) => {
    size = entry.contentRect
    update()
  }).observe(canvas)
  function watchResolution() {
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
      watchResolution()
      requestAnimationFrame(() => {
        if (ratio !== devicePixelRatio) update()
      })
    }, {once:true})
  }
  watchResolution()
}
