// Real bugs for somebody who has none at hand. tests/browser/live.mjs runs each of them.
export const EXAMPLES = {
  dot: { pkg: 'lodash', major: '4', code: `import { pick } from 'lodash'

const row = { 'a.b': 1, a: { b: 2 } }
pick(row, 'a.b')['a.b'] === 1` },
  month: { pkg: 'dayjs', major: '1', code: `import dayjs from 'dayjs'

dayjs('2020-01-31').add(1, 'month').format('YYYY-MM-DD')` },
  id: {
    pkg: 'zod', major: '1', code: `const z = require('zod');

const schemaUUID = z.object({ uuid: z.string().uuid() });
schemaUUID.parse({ uuid: '1a657d0c-b676-4bbf-9d18-d9ecb8547d8d' });
schemaUUID.parse({ uuid: '1a657d0c-b676-4bbf-9d18-d9ecb8547d8d' });`
  }
}
