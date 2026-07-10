// RFC 4122 v4-format UUID. Math.random is fine here — these are record
// identifiers, not security tokens, and Hermes lacks crypto.randomUUID.
export function uuidv4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
