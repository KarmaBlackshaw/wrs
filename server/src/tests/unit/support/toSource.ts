export async function* toSource(...chunks: Uint8Array[]) {
  for (const chunk of chunks) {
    yield chunk;
  }
}
