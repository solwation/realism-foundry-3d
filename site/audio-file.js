// Interleave a Web Audio buffer as little-endian 16-bit PCM.
export function waveFile(buffer) {
  const count = buffer.numberOfChannels, stride = count * 2
  const data = new DataView(new ArrayBuffer(44 + stride * buffer.length))
  const text = (where, value) => [...value].forEach((letter, i) => data.setUint8(where + i, letter.charCodeAt(0)))
  const short = (where, value) => data.setUint16(where, value, true)
  const long = (where, value) => data.setUint32(where, value, true)
  text(0, 'RIFF')
  long(4, data.byteLength - 8)
  text(8, 'WAVEfmt ')
  long(16, 16)
  short(20, 1)
  short(22, count)
  long(24, buffer.sampleRate)
  long(28, stride * buffer.sampleRate)
  short(32, stride)
  short(34, 16)
  text(36, 'data')
  long(40, data.byteLength - 44)
  for (let channel = 0; channel < count; channel++) {
    const samples = buffer.getChannelData(channel)
    for (let i = 0; i < samples.length; i++) {
      const sample = Math.max(-1, Math.min(1, samples[i]))
      data.setInt16(44 + stride * i + 2 * channel, Math.round(sample * (sample < 0 ? 32768 : 32767)), true)
    }
  }
  return new Blob([data], { type: 'audio/wav' })
}

export function saveAudioFile(blob, name) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
