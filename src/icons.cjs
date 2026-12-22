const svg=(d,cls='')=>`<svg class="${cls}" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`
module.exports = {
  sun:svg('M8 12a4 4 0 1 0 8 0 4 4 0 0 0-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5','sun'),
  moon:svg('M21 13A9 9 0 1 1 11 3a7.8 7.8 0 0 0 10 10Z','moon'),
  arrow:svg('M3 12h17m-7-7 7 7-7 7'),
  code:svg('M7 6l-5 6 5 6m10-12 5 6-5 6M14 3l-4 18'),
  chip:svg('M5 5h14v14H5zM9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9Z'),
  terminal:svg('M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2Zm2 5 3 3-3 3m6 0h5'),
  external:svg('M6 18 18 6M7 6h11v11'),
  gamepad:svg('M7 5h10q3.5 0 4.2 5l1 7q.1 2-2 2h-1l-4-4H8.8l-4 4h-1q-2.2 0-2-2l1-7Q3.5 5 7 5ZM5.5 10.5h5m-2.5-2.5v5m7-2h.4m2.4-2h.4'),
  download:svg('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5'),
  copy:svg('M8 8h12v13H8ZM16 8V3H3v13h5'),
  chevron:svg('m6 9 6 6 6-6'),
  reset:svg('M3.5 4v6h6M4 10a8 8 0 1 1 1 7'),
  expand:svg('M5 10V5h5M14 5h5v5M19 14v5h-5M10 19H5v-5'),
  close:svg('M6 6l12 12M6 18 18 6'),
  play:svg('M6 4l13 8-13 8Z','fill'),
  menu:svg('M3 8h18M3 16h18')
}
