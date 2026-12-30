import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { BuddyError } from '../src/syntax.js'
import { chatPlan } from '../src/chat.js'
export async function trainTorch(source) {
  const { nodes, ...plan } = chatPlan(source)
  const script = fileURLToPath(new URL('../python/train_chat.py', import.meta.url))
  const child = spawn(process.env.BUDDY_PYTHON || 'python3', [script], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const done = once(child, 'close')
  child.stdin.on('error', () => {})
  child.stdin.end(JSON.stringify(plan))
  child.stdout.pipe(process.stdout, { end: false })
  const [code] = await done
  if (code !== 0)
    throw new BuddyError(
      'E_TRAIN',
      'Chat training failed. Set BUDDY_PYTHON to a Python interpreter with PyTorch installed.',
    )
}
