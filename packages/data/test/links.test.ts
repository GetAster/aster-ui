import { describe, expect, test } from "bun:test";
import { LinkBoundaryError, serviceLinks } from "../src/odata/links.ts";

const TOKEN = "0123456789abcdef0123456789abcdef";

describe("a source over a bare transport", () => {
  const resolve = serviceLinks();

  test("accepts service-relative links and leaves tokens opaque", () => {
    expect(resolve(`Orders?$filter=amount%20ge%2010&$skiptoken=tracking.${TOKEN}.1`)).toBe(`Orders?$filter=amount%20ge%2010&$skiptoken=tracking.${TOKEN}.1`);
    expect(resolve("Orders?$deltatoken=a%2Fb%3D%3D&x=%2e%2e")).toBe("Orders?$deltatoken=a%2Fb%3D%3D&x=%2e%2e");
  });

  test("refuses every absolute and root-relative form", () => {
    for (const link of ["http://example.com/odata/Orders", "https://example.com/Orders", "/odata/Orders", "//example.com/Orders", "file:///etc/passwd", "javascript:alert(1)"]) {
      expect(() => resolve(link), link).toThrow(LinkBoundaryError);
    }
  });
});

describe("a source with a service root", () => {
  const resolve = serviceLinks("https://example.com/odata/");

  test("resolves absolute, root-relative and relative links to the same service-relative form", () => {
    const query = `?$filter=id%20eq%201&$deltatoken=${TOKEN}`;
    for (const link of [`https://example.com/odata/Orders${query}`, `HTTPS://EXAMPLE.COM/odata/Orders${query}`, `/odata/Orders${query}`, `Orders${query}`]) {
      expect(resolve(link), link).toBe(`Orders${query}`);
    }
  });

  test("keeps key predicates and encoded query characters byte for byte", () => {
    expect(resolve("https://example.com/odata/Orders(Account=1,Number='a%2Fb')?$skiptoken=x%3Dy")).toBe("Orders(Account=1,Number='a%2Fb')?$skiptoken=x%3Dy");
  });

  test("refuses other origins, ports, schemes, user info and sibling paths", () => {
    for (const link of [
      "https://evil.example/odata/Orders",
      "https://example.com:8443/odata/Orders",
      "http://example.com/odata/Orders",
      "https://example.com@evil.example/odata/Orders",
      "https://example.com.evil.example/odata/Orders",
      "https://example.com/odata2/Orders",
      "https://example.com/other/Orders",
      "/odata2/Orders",
      "/Orders",
      "//example.com/odata/Orders",
    ]) {
      expect(() => resolve(link), link).toThrow(LinkBoundaryError);
    }
  });

  test("refuses traversal, backslashes, control characters, fragments and empty paths", () => {
    for (const link of [
      "../Orders",
      "./Orders",
      "https://example.com/odata/../admin",
      "https://example.com/odata/%2e%2e/admin",
      "/odata/Orders/%2E./x",
      "Orders\\x",
      "Orders\n?x=1",
      "Orders?x=1#frag",
      "https://example.com/odata/",
      "https://example.com/odata",
      "",
      "?$skiptoken=x",
    ]) {
      expect(() => resolve(link), JSON.stringify(link)).toThrow(LinkBoundaryError);
    }
  });
});

describe("an origin-relative root", () => {
  const resolve = serviceLinks("/odata");
  test("admits root-relative links under it and no absolute ones", () => {
    expect(resolve("/odata/Orders?$skiptoken=x")).toBe("Orders?$skiptoken=x");
    expect(() => resolve("https://example.com/odata/Orders")).toThrow(LinkBoundaryError);
    expect(() => resolve("/other/Orders")).toThrow(LinkBoundaryError);
  });
});

test("a service root that is neither absolute nor origin-relative is refused up front", () => {
  expect(() => serviceLinks("odata")).toThrow(LinkBoundaryError);
});
