export interface Tool {
  name: string;
  description: string;
  /** JSON Schema (object) untuk argumen */
  parameters: Record<string, unknown>;
  run(args: Record<string, unknown>): unknown | Promise<unknown>;
}

/** Daftar alat bersama. Modul teras & plugin mendaftar di sini; agentic-ask mendedahkannya kepada model. */
export class ToolRegistry {
  private m = new Map<string, Tool>();
  register(t: Tool) { this.m.set(t.name, t); }
  list() { return [...this.m.values()]; }
  async call(name: string, args: Record<string, unknown>) {
    const t = this.m.get(name);
    if (!t) throw new Error(`Alat tiada: ${name}`);
    return t.run(args);
  }
}
