// Train only in the original studio. Two frames at 2 fps give the
// observations at 0 and 0.5 s. Reserve a separate final test after development.
import first from './gravity.json' with { type: 'json' }

const tests = {
  studio: [],
  wide: [{ node: 0, field: 'frame', value: 7.4 }],
  sunset: [{ node: 0, field: 'sun', value: 'sunset' }],
  blue: [{ node: 1, field: 'color', value: '#1948ef' }],
  matte: [{ node: 1, field: 'finish', value: 'standard' }],
  tilt: [{ node: 0, field: 'pitch', value: 38 }],
}
tests.combined = [...tests.wide, ...tests.sunset, ...tests.blue]

export const plan = {
  width: first.width,
  samples: first.samples,
  frames: 2,
  fps: 2,
  items: [
    ...first.items.filter((item) => item.split !== 'test'),
    ...Object.entries(tests).flatMap(([group, changes]) =>
      first.items
        .filter((item) => item.split === 'test')
        .map((item) => ({
          id: group + '-' + item.id,
          split: 'validation',
          changes: [...(item.changes ?? []), ...changes],
        })),
    ),
    ...[4.75, 7.25, 11.25, 14.25].map((value, i) => ({
      id: 'fresh-' + i,
      split: 'test',
      changes: [
        { node: 0, field: 'gravity', value },
        { node: 0, field: 'frame', value: 6.6 },
        { node: 0, field: 'sun', value: 'cool' },
        { node: 0, field: 'pitch', value: 17 },
        { node: 1, field: 'color', value: '#19df70' },
      ],
    })),
  ],
}
