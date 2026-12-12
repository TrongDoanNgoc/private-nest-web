declare module 'bun:test' {
  export function spyOn<T extends object, K extends keyof T>(
    target: T,
    method: K,
  ): {
    mockImplementation(implementation: T[K]): void
    mockRestore(): void
  }
}
