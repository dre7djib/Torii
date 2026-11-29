// Splits an SSE stream into {event, data} pairs, as the proxy emits them.
export async function* readSse(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<{ name: string; data: any }> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buf += dec.decode(value, { stream: true });
    const blocks = buf.split('\n\n');
    buf = blocks.pop() ?? '';
    for (const blk of blocks) {
      const name = /^event: (.*)$/m.exec(blk)?.[1];
      const data = /^data: (.*)$/m.exec(blk)?.[1];
      if (name && data) yield { name, data: JSON.parse(data) };
    }
  }
}
