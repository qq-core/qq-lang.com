function decodeBytes(s) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s)
  const raw = atob(s), bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
