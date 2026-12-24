const MAX_BYTES = 5_000_000;

export type Page = { html: string; url: string } | { error: string; blocked?: boolean };

export async function fetchPage(address: string, ownHost: string): Promise<Page> {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
  } catch {
    return { error: "That doesn’t look like a web address." };
  }
  if (url.hostname === ownHost || !url.hostname.includes(".")) return { error: "That address can’t be imported." };
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; RecipeImporter/1.0)", Accept: "text/html" },
      signal: AbortSignal.timeout(15_000),
    });
    if ([401, 403, 429, 503].includes(res.status)) {
      return { blocked: true, error: `${url.hostname} doesn’t let other sites read its pages. Use the Save Recipe bookmark below on that page instead.` };
    }
    if (!res.ok || !res.body) return { error: `${url.hostname} answered with an error (${res.status}). Check the address.` };

    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_BYTES) return { error: "That page is too large to import." };
      chunks.push(chunk);
    }
    return { html: await new Blob(chunks).text(), url: res.url || url.href };
  } catch {
    return { error: `Couldn’t reach ${url.hostname}. Check the address and try again.` };
  }
}
