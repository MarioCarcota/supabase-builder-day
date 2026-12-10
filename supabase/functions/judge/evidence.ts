import { lookup } from "node:dns/promises"
import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import ipaddr from "npm:ipaddr.js@2.2.0"

export const EVIDENCE_LIMIT = 8_000

function sourceUrl(input: string): URL {
  const url = new URL(input)
  if (!["https:", "http:"].includes(url.protocol) || url.username ||
      url.password || url.port) {
    throw new Error("Expected a public HTTP(S) URL")
  }
  if (url.hostname === "github.com") {
    const [, owner, repo, kind, ref, ...path] = url.pathname.split("/")
    if (kind === "blob" && owner && repo && ref && path.length) {
      url.hostname = "raw.githubusercontent.com"
      url.pathname = `/${owner}/${repo}/${ref}/${path.join("/")}`
      url.search = ""
      url.protocol = "https:"
    }
  }
  return url
}

function isPublicAddress(value: string): boolean {
  const address = ipaddr.parse(value)
  return address.range() === "unicast" &&
    (address instanceof ipaddr.IPv4 ||
      address.match(ipaddr.IPv6.parse("2000::"), 3))
}

async function requestSource(url: URL, signal: AbortSignal) {
  const hostname = url.hostname.replace(/^\[|\]$/g, "")
  const literal = ipaddr.isValid(hostname)
  const addresses = literal
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true })
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("Expected a public HTTP(S) URL")
  }
  const secure = url.protocol === "https:"
  return await new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
    const request = (secure ? httpsRequest : httpRequest)({
      // Connect to the address we checked, rather than resolving the name again.
      hostname: addresses[0].address,
      port: secure ? 443 : 80,
      servername: literal ? undefined : hostname,
      path: url.pathname + url.search,
      headers: { host: url.host },
      agent: false,
      signal,
    }, resolve)
    request.on("error", reject)
    request.end()
  })
}

export async function fetchEvidence(input: string): Promise<string> {
  let url = sourceUrl(input)
  const signal = AbortSignal.timeout(10_000)
  for (let redirects = 0; redirects <= 4; redirects++) {
    const response = await requestSource(url, signal)
    const status = response.statusCode ?? 0
    if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
      response.destroy()
      url = sourceUrl(new URL(response.headers.location, url).href)
      continue
    }
    if (status < 200 || status >= 300) {
      response.destroy()
      throw new Error("Evidence URL returned an error")
    }
    let evidence = ""
    response.setEncoding("utf8")
    for await (const chunk of response) {
      evidence += chunk as string
      if (evidence.length >= EVIDENCE_LIMIT) break
    }
    return evidence.slice(0, EVIDENCE_LIMIT)
  }
  throw new Error("Too many evidence URL redirects")
}
