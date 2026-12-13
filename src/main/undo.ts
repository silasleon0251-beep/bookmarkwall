export interface UndoEntry {
  label: string
  undo: () => void
}

export class UndoStack {
  private entries: UndoEntry[] = []
  private limit: number

  constructor(limit = 20) {
    this.limit = limit
  }

  push(entry: UndoEntry): void {
    this.entries.push(entry)
    if (this.entries.length > this.limit) this.entries.splice(0, this.entries.length - this.limit)
  }

  pop(): UndoEntry | null {
    return this.entries.pop() ?? null
  }

  clear(): void {
    this.entries = []
  }

  state(): { available: boolean; label: string | null; count: number } {
    const last = this.entries[this.entries.length - 1]
    return { available: Boolean(last), label: last?.label ?? null, count: this.entries.length }
  }
}
