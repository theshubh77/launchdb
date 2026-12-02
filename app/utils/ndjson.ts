/**
 * Reads an application/x-ndjson Response stream line-by-line and invokes `onEvent` for each parsed JSON frame.
 */
export async function readNdjsonStream<T>(
  response: Response,
  onEvent: (event: T) => void
): Promise<boolean> {
  if (!response.body) {
    return false;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line) return;
    try {
      onEvent(JSON.parse(line) as T);
    } catch {
      // Skip malformed chunks cleanly
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      processLine(rawLine);
    }
  }

  const remainder = (buffer + decoder.decode()).trim();
  if (remainder) {
    processLine(remainder);
  }

  return true;
}
