// Only decode a local MP4. The same FFmpeg pass supplies the pixels and
// presentation times. No assumption that the container fps is the capture rate.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { count } from './trajectory.mjs'

export function recording(file, start = 0) {
  if (!Number.isInteger(start) || start < 0 || start > 900)
    throw new Error('Use a start frame from 0 to 900')
  const run = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostdin',
      '-protocol_whitelist',
      'file,pipe',
      '-f',
      'mov',
      '-threads',
      '2',
      '-i',
      resolve(file),
      '-map',
      '0:v:0',
      '-an',
      '-vf',
      'trim=start_frame=' + start + ':end_frame=' + (start + count) + ',showinfo',
      '-frames:v',
      String(count),
      '-fps_mode',
      'passthrough',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: 120 * 1024 * 1024, timeout: 45000 },
  )
  if (run.error || run.status !== 0)
    throw new Error(
      'FFmpeg could not read the MP4. Use a local file up to 1080p. ' +
        (run.error?.message ?? run.stderr?.toString().slice(-300)),
    )
  const frames = [
    ...run.stderr
      .toString()
      .matchAll(/\bn:\s*(\d+)\s+pts:\s*-?\d+\s+pts_time:([-.+e\d]+).*?\bs:(\d+)x(\d+)/g),
  ]
  if (frames.length !== count) throw new Error('Expected 17 frames with presentation times')
  const width = Number(frames[0][3]),
    height = Number(frames[0][4]),
    stride = width * height * 3
  if (
    run.stdout.length !== count * stride ||
    frames.some((f, i) => Number(f[1]) !== i || Number(f[3]) !== width || Number(f[4]) !== height)
  )
    throw new Error('Video changed size or is incomplete')
  const times = frames.map((f) => Number(f[2]) - Number(frames[0][2]))
  const images = frames.map((_, i) => ({
    width,
    height,
    data: run.stdout.subarray(i * stride, (i + 1) * stride),
  }))
  return { images, times }
}
