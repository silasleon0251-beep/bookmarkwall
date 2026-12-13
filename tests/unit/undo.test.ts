import { describe, expect, it } from 'vitest'
import { UndoStack } from '@main/undo'

describe('undo stack', () => {
  it('stores last 20 entries and pops in reverse order', () => {
    const stack = new UndoStack(2)
    const calls: string[] = []
    stack.push({ label: 'a', undo: () => calls.push('a') })
    stack.push({ label: 'b', undo: () => calls.push('b') })
    stack.push({ label: 'c', undo: () => calls.push('c') })
    expect(stack.state()).toEqual({ available: true, label: 'c', count: 2 })
    const last = stack.pop()
    last?.undo()
    expect(last?.label).toBe('c')
    expect(calls).toEqual(['c'])
    expect(stack.pop()?.label).toBe('b')
    expect(stack.pop()).toBeNull()
    expect(stack.state().available).toBe(false)
  })
})
