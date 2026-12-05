import {
  eventLabel,
  extractCollisionIndex,
  extractDate,
  extractTime,
  parseTypedTime,
  sanitizeFirebaseKey,
} from './StringUtils';
import { waypointFromGate } from './Util';

describe('sanitizeFirebaseKey', () => {
  it('replaces Firebase forbidden punctuation and path separators', () => {
    expect(sanitizeFirebaseKey('a.b#c$d[e]f/g')).toBe('a-b-c-d-e-f-g');
  });

  it('preserves colons and backslashes', () => {
    expect(sanitizeFirebaseKey('g:h\\i')).toBe('g:h\\i');
  });

  it('replaces all forbidden ASCII control characters', () => {
    const controls = Array.from({ length: 32 }, (_, i) =>
      String.fromCharCode(i),
    ).join('');
    expect(sanitizeFirebaseKey(`${controls}\u007f`)).toBe('-'.repeat(33));
  });

  it('preserves valid names, Unicode, and empty input', () => {
    expect(sanitizeFirebaseKey('ctvideo-boat_1 café 🚣')).toBe(
      'ctvideo-boat_1 café 🚣',
    );
    expect(sanitizeFirebaseKey('')).toBe('');
  });
});

describe('eventLabel', () => {
  it('prefixes the event number when the name lacks it', () => {
    expect(eventLabel('12', "Men's 8+")).toBe("E12 Men's 8+");
  });
  it('omits the event number when the name starts with it', () => {
    expect(eventLabel('12', "12 Men's 8+")).toBe("12 Men's 8+");
    expect(eventLabel('12', "12-Men's 8+")).toBe("12-Men's 8+");
    expect(eventLabel('12', '12')).toBe('12');
  });
  it('does not treat a longer number or word as the event number', () => {
    expect(eventLabel('1', "10 Men's 8+")).toBe("E1 10 Men's 8+");
    expect(eventLabel('1A', '1AB Final')).toBe('E1A 1AB Final');
  });
  it('handles a missing name', () => {
    expect(eventLabel('12')).toBe('E12');
  });
});

describe('waypointFromGate', () => {
  it('names start, finish and intermediate gates', () => {
    expect(waypointFromGate('S')).toBe('Start');
    expect(waypointFromGate('F')).toBe('Finish');
    expect(waypointFromGate('G_500m')).toBe('500m');
    expect(waypointFromGate('Pen')).toBe('Pen');
    expect(waypointFromGate(undefined)).toBe('');
  });
});

describe('parseTypedTime', () => {
  it('accepts colon separated times', () => {
    expect(parseTypedTime('14:23:22.123')).toBe('14:23:22.123');
    expect(parseTypedTime(' 9:05:07.5 ')).toBe('09:05:07.500');
    expect(parseTypedTime('14:23')).toBe('14:23:00.000');
  });

  it('accepts digits without separators', () => {
    expect(parseTypedTime('142322.123')).toBe('14:23:22.123');
    expect(parseTypedTime('142322')).toBe('14:23:22.000');
    expect(parseTypedTime('92322.1234')).toBe('09:23:22.123');
  });

  it('rejects invalid times', () => {
    expect(parseTypedTime('')).toBeUndefined();
    expect(parseTypedTime('24:00:00')).toBeUndefined();
    expect(parseTypedTime('14:60:00')).toBeUndefined();
    expect(parseTypedTime('1423')).toBeUndefined();
    expect(parseTypedTime('14:23:22.')).toBeUndefined();
    expect(parseTypedTime('abc')).toBeUndefined();
  });
});

describe('extractTime', () => {
  it('reads the time at the end of a recorder file name', () => {
    expect(extractTime('/v/CT_20261105_162436.mp4')).toBe('16:24:36');
    expect(extractTime('C:\\v\\CT_20261105_162436.mp4')).toBe('16:24:36');
    expect(extractTime('clip-16-24-36.mov')).toBe('16:24:36');
    expect(extractTime('clip_16:24:36.mp4')).toBe('16:24:36');
  });

  it('ignores a collision suffix', () => {
    expect(extractTime('/v/SDFC_20261105_162436_2.mp4')).toBe('16:24:36');
    expect(extractTime('SDFC_20261105_162421_12.mp4')).toBe('16:24:21');
    expect(extractTime('clip-16-24-36_2.mov')).toBe('16:24:36');
  });

  it('reads a time with underscores between its fields', () => {
    expect(extractTime('CT_20261105_16_24_36.mp4')).toBe('16:24:36');
  });

  it('returns midnight without a time', () => {
    expect(extractTime('')).toBe('00:00:00');
    expect(extractTime('race.mp4')).toBe('00:00:00');
  });
});

describe('extractDate', () => {
  it('reads the date before the time in a recorder file name', () => {
    expect(extractDate('/v/VH_20261127_042904.mp4')).toBe('20261127');
    expect(extractDate('C:\\v\\CT_20261105_162436_2.mp4')).toBe('20261105');
    expect(extractDate('CT_20261105_16_24_36.mp4')).toBe('20261105');
    expect(extractDate('CT_20261105-16-24-36.mp4')).toBe('20261105');
  });

  it('returns empty without a date', () => {
    expect(extractDate('')).toBe('');
    expect(extractDate('clip-16-24-36.mov')).toBe('');
    expect(extractDate('race.mp4')).toBe('');
  });

  it('orders files across midnight by date before time', () => {
    const key = (f: string) => `${extractDate(f)} ${extractTime(f)}`;
    const files = [
      'VH_20261127_042904.mp4',
      'VH_20261126_042938.mp4',
      'VH_20261125_235938.mp4',
    ];
    expect([...files].sort((a, b) => key(a).localeCompare(key(b)))).toEqual([
      'VH_20261125_235938.mp4',
      'VH_20261126_042938.mp4',
      'VH_20261127_042904.mp4',
    ]);
  });
});

describe('extractCollisionIndex', () => {
  it('reads the recorder suffix, or 1 without one', () => {
    expect(extractCollisionIndex('/v/CT_20261105_162436.mp4')).toBe(1);
    expect(extractCollisionIndex('/v/CT_20261105_162436_2.mp4')).toBe(2);
    expect(extractCollisionIndex('CT_20261105_162436_12.mp4')).toBe(12);
    expect(extractCollisionIndex('CT_20261105_16_24_36.mp4')).toBe(1);
    expect(extractCollisionIndex('CT_20261105_162436_1000.mp4')).toBe(1);
  });
});
