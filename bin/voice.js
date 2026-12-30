import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { speechEngine } from '../src/voice-neural.js'
import { renderVoice } from '../src/voice-audio.js'
import { BuddyError } from '../src/syntax.js'
export async function voiceFile(source) {
  const root = pathToFileURL(resolve(process.env.BUDDY_VOICE_ASSETS || 'site-dist/voice') + '/')
  const speak = speechEngine(root, async (url) => {
    const bytes = await readFile(new URL(url))
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  })
  try {
    return await renderVoice(source, { speak })
  } catch (error) {
    if (error instanceof BuddyError) throw error
    throw new BuddyError(
      'E_SPEECH',
      error.code === 'ENOENT' || error.code === 'ERR_MODULE_NOT_FOUND'
        ? 'Run python3 node_modules/buddy-lang/python/voice_assets.py (python3 python/voice_assets.py in a checkout) or set BUDDY_VOICE_ASSETS.'
        : error.message,
    )
  }
}
