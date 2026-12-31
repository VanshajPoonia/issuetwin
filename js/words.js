// Every sentence that depends on a result.
export const REASON = {
  noBrowser: 'no browser build',
  gone: 'taken off npm',
  slow: 'not finished in 2 seconds',
  slowLoad: 'not loaded in 20 seconds',
  missing: 'jsDelivr does not have it',
  notBoolean: got => `gave ${got} and not true or false`,
  threw: msg => `threw an error: ${msg}`
}
export const STOPPED = 'Stopped: '
export const NOTHING = 'Nothing printed'
