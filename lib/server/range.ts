/** Which bytes a "Range" header asks for. null: send the whole file. "bad": the range lies outside it. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | "bad" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < start) return null;
  return start > end ? "bad" : { start, end };
}

/** Pass on only bytes start to end, without holding the file in memory. */
function slice(start: number, end: number) {
  let at = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      const from = Math.max(0, start - at), to = Math.min(chunk.length, end + 1 - at);
      if (to > from) out.enqueue(chunk.subarray(from, to));
      at += chunk.length;
      if (at > end) out.terminate();
    },
  });
}

/** The asset store does not say how long a file is. A test keeps this equal to public/pitch.mp4. */
export const FILM_BYTES = 24_707_167;

/** Static assets ignore Range, and Safari will not play a video from a server that does. */
export async function serveVideo(request: Request, assets: Fetcher): Promise<Response> {
  const file = await assets.fetch(new Request(request.url, { headers: { "accept-encoding": "identity" } }));
  const size = FILM_BYTES;
  if (!file.ok || !file.body) return file;
  const headers = new Headers({ "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "public, max-age=3600", etag: file.headers.get("etag") ?? `"${size}"` });
  const range = parseRange(request.headers.get("range"), size);
  if (range === "bad") {
    await file.body.cancel();
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  const status = range ? 206 : 200;
  if (range) headers.set("content-range", `bytes ${start}-${end}/${size}`);
  headers.set("content-length", String(end - start + 1));
  if (request.method === "HEAD") {
    await file.body.cancel();
    return new Response(null, { status, headers });
  }
  const body = (range ? file.body.pipeThrough(slice(start, end)) : file.body).pipeThrough(new FixedLengthStream(end - start + 1));
  return new Response(body, { status, headers });
}
