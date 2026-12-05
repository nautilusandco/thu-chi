/** R2 giả lập trong bộ nhớ, đủ cho put/get trong test. */
export function createFakeR2() {
  const store = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  const bucket = {
    async put(key: string, value: ReadableStream | ArrayBuffer | string, opts?: { httpMetadata?: { contentType?: string } }) {
      const bytes =
        typeof value === "string"
          ? new TextEncoder().encode(value)
          : value instanceof ArrayBuffer
            ? new Uint8Array(value)
            : new Uint8Array(await new Response(value).arrayBuffer());
      store.set(key, { bytes, contentType: opts?.httpMetadata?.contentType });
      return { key };
    },
    async get(key: string) {
      const v = store.get(key);
      if (!v) return null;
      return { body: new Response(v.bytes).body };
    },
  };
  return { bucket: bucket as unknown as R2Bucket, store };
}
