export type OllamaChatMessage = { role: "system" | "user" | "assistant"; content: string };

export class OllamaClient {
  constructor(
    private readonly baseUrl: string,
    private readonly model: string,
  ) {}

  async generateReply(messages: OllamaChatMessage[]): Promise<string> {
    const response = await fetch(`${this.baseUrl.replace(/\/$/, "")}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({
        model: this.model,
        stream: false,
        messages,
        options: { temperature: 0.4 },
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama returned HTTP ${response.status}. Check that Ollama is running and the model is available.`);
    }

    const payload = (await response.json()) as { message?: { content?: string } };
    const content = payload.message?.content?.trim();
    if (!content) throw new Error("Ollama returned an empty reply.");
    return content.slice(0, 4_000);
  }
}
