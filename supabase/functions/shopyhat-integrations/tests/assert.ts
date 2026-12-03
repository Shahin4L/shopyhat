export function assert(c: unknown, msg = 'assertion failed') { if (!c) throw new Error(msg); }
export function assertFalse(c: unknown, msg = 'expected falsy') { if (c) throw new Error(msg); }
export function assertEquals(a: unknown, b: unknown, msg = '') { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${msg} expected ${y} got ${x}`); }
