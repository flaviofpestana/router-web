function isImagePart(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const { type } = value as { type?: string };
  return type === "input_image" || type === "image_url";
}

/** Drop media blocks without reading or dereferencing their contents. */
export function withoutImageBlocks(input: unknown): { input: unknown; omitted: number } {
  if (!Array.isArray(input)) return { input, omitted: 0 };
  let omitted = 0;
  const textInput = input.flatMap(item => {
    if (isImagePart(item)) {
      omitted++;
      return [];
    }
    if (!item || typeof item !== "object" || !Array.isArray(item.content)) return [item];
    const content: unknown[] = item.content.filter((part: unknown) => {
      if (!isImagePart(part)) return true;
      omitted++;
      return false;
    });
    // Keep the human turn boundary even when a historical image is removed.
    return [{ ...item, content }];
  });
  return { input: omitted ? textInput : input, omitted };
}
