/** Preserve provider tool calls as protocol items; never turn them into assistant prose. */
export function nativeResponse(value: unknown, id: string, model: string): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || !Array.isArray((value as Record<string, unknown>).output)) return;
  const body = value as Record<string, unknown>;
  if (body.status && body.status !== "completed") throw new Error("Provider did not complete the response");
  return { ...body, id, model, object: "response", status: "completed", created_at: body.created_at ?? Math.floor(Date.now() / 1000) };
}

export function nativeResponseStream(response: Record<string, unknown>): Response {
  let sequence = 0;
  const frames: string[] = [];
  const emit = (type: string, data: Record<string, unknown>) =>
    frames.push(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: sequence++, ...data })}\n\n`);
  emit("response.created", { response: { ...response, status: "in_progress", output: [] } });
  for (const [index, raw] of (response.output as Record<string, unknown>[]).entries()) {
    const item: Record<string, unknown> = { ...raw, id: raw.id ?? `item_${response.id}_${index}` };
    const base = { item_id: item.id, output_index: index };
    emit("response.output_item.added", { output_index: index, item: {
      ...item, status: "in_progress", ...(item.type === "function_call" ? { arguments: "" } : {}),
      ...(item.type === "message" ? { content: [] } : {}),
    } });
    if (item.type === "function_call") {
      emit("response.function_call_arguments.delta", { ...base, delta: item.arguments });
      emit("response.function_call_arguments.done", { ...base, arguments: item.arguments });
    } else if (item.type === "message" && Array.isArray(item.content)) {
      for (const [contentIndex, part] of item.content.entries()) {
        const content = { ...base, content_index: contentIndex };
        emit("response.content_part.added", { ...content, part: { ...part, text: "" } });
        if (part.type === "output_text") {
          emit("response.output_text.delta", { ...content, delta: part.text });
          emit("response.output_text.done", { ...content, text: part.text });
        }
        emit("response.content_part.done", { ...content, part });
      }
    }
    emit("response.output_item.done", { output_index: index, item: { ...item, status: "completed" } });
  }
  emit("response.completed", { response });
  frames.push("data: [DONE]\n\n");
  return new Response(frames.join(""), { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
}
