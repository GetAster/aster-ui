/** Turns a link the service sent into a service-relative request URL, or throws. */
export type ContinuationResolver = (link: string) => string;

/** A continuation link outside the boundary the source trusts. */
export class LinkBoundaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LinkBoundaryError";
  }
}

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const UNSAFE = /[\u0000-\u001f\u007f\\]/;

/**
 * The resolver for a service root. With none, only service-relative links
 * pass (`Orders?$skiptoken=x`); with one, absolute links on the root's
 * origin and path and root-relative paths under it pass too.
 *
 * Whatever passes is returned service-relative, without a leading slash.
 * The query string is never decoded or reordered: tokens stay opaque.
 */
export function serviceLinks(serviceRoot?: string): ContinuationResolver {
  const root = serviceRoot === undefined ? undefined : parseRoot(serviceRoot);
  return (link) => {
    if (typeof link !== "string" || link === "" || UNSAFE.test(link) || link.includes("#")) throw new LinkBoundaryError("continuation link is malformed");
    if (link.startsWith("//")) throw new LinkBoundaryError("continuation link names another host");
    let rest: string;
    if (SCHEME.test(link)) {
      if (!root?.origin) throw new LinkBoundaryError("absolute continuation link, but the source has no trusted service origin");
      const after = link.slice(root.origin.length);
      if (link.slice(0, root.origin.length).toLowerCase() !== root.origin || !/^([/?]|$)/.test(after)) throw new LinkBoundaryError("continuation link is outside the service root");
      rest = under(after, root.path);
    } else if (link.startsWith("/")) {
      if (!root) throw new LinkBoundaryError("root-relative continuation link, but the source has no trusted service root");
      rest = under(link, root.path);
    } else {
      rest = link;
    }
    const at = rest.indexOf("?");
    const path = at < 0 ? rest : rest.slice(0, at);
    if (path === "" || path.startsWith("/") || path.split("/").some(unsafeSegment)) throw new LinkBoundaryError("continuation link is not a service-relative path");
    return rest;
  };
}

/** `target` (a path and query) below `rootPath`, without a leading slash. */
function under(target: string, rootPath: string): string {
  const at = target.indexOf("?");
  const path = at < 0 ? target : target.slice(0, at);
  const query = at < 0 ? "" : target.slice(at);
  if (rootPath !== "" && path !== rootPath && !path.startsWith(`${rootPath}/`)) throw new LinkBoundaryError("continuation link is outside the service root");
  return path.slice(rootPath.length).replace(/^\/+/, "") + query;
}

function unsafeSegment(segment: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    return true;
  }
  return decoded === "." || decoded === "..";
}

/** A root is absolute (`https://h/odata`) or an origin-relative path (`/odata`), which admits only root-relative links. */
function parseRoot(serviceRoot: string): { origin: string | undefined; path: string } {
  if (serviceRoot.startsWith("/") && !serviceRoot.startsWith("//")) return { origin: undefined, path: serviceRoot.replace(/\/+$/, "") };
  let url: URL;
  try {
    url = new URL(serviceRoot);
  } catch {
    throw new LinkBoundaryError(`service root is not an absolute URL: ${serviceRoot}`);
  }
  return { origin: url.origin.toLowerCase(), path: url.pathname.replace(/\/+$/, "") };
}
