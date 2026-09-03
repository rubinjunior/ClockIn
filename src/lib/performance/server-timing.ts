export async function measureServerTask<T>(label: string, task: Promise<T>): Promise<T> {
  const startedAt = performance.now();
  try {
    return await task;
  } finally {
    const duration = Math.round(performance.now() - startedAt);
    if (process.env.NODE_ENV !== "test") {
      console.info("[performance]", {
        task: label,
        durationMs: duration,
        slow: duration > 800,
      });
    }
  }
}
