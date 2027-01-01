export const toGeminiPayload = (text: string) => JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] });
