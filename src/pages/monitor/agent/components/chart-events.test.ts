import { describe, expect, it } from 'vitest';
import { parseEvent, parseEvents } from './parseEvent';

describe('monitor agent event parsing', () => {
  it('isolates malformed events from valid historical and streaming events', () => {
    expect(parseEvents(['{"event_type":"first"}', 'not-json', '{"event_type":"last"}'])).toEqual([
      { event_type: 'first' },
      { event_type: 'last' },
    ]);
    expect(parseEvent('not-json')).toBeNull();
    expect(parseEvent('{"event_type":"stream_ok"}')).toEqual({ event_type: 'stream_ok' });
  });
});
