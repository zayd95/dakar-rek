export class ScopedStorage implements Storage {
  constructor(private readonly real: Storage, private readonly prefix: string) {}
  private keys() { const out: string[] = []; for (let i = 0; i < this.real.length; i++) { const k = this.real.key(i); if (k?.startsWith(this.prefix)) out.push(k.slice(this.prefix.length)); } return out; }
  get length() { return this.keys().length; }
  key(i: number) { return this.keys()[i] ?? null; }
  getItem(k: string) { return this.real.getItem(this.prefix + k); }
  setItem(k: string, v: string) { this.real.setItem(this.prefix + k, v); }
  removeItem(k: string) { this.real.removeItem(this.prefix + k); }
  clear() { for (const k of this.keys()) this.real.removeItem(this.prefix + k); }
}

