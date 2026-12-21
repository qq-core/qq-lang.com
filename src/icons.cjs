const svg=(d,cls='')=>`<svg class="${cls}" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`
module.exports = {
  external:svg('M6 18 18 6M7 6h11v11'),
  copy:svg('M8 8h12v13H8ZM16 8V3H3v13h5'),
  chevron:svg('m6 9 6 6 6-6'),
  reset:svg('M3.5 4v6h6M4 10a8 8 0 1 1 1 7'),
  expand:svg('M5 10V5h5M14 5h5v5M19 14v5h-5M10 19H5v-5'),
  close:svg('M6 6l12 12M6 18 18 6'),
  play:svg('M6 4l13 8-13 8Z','fill'),
  menu:svg('M3 8h18M3 16h18')
}
