import { beforeAll, describe, expect, test } from "bun:test";

import { getStaticFile, initStaticFiles, staticFileMiddleware } from "../static";

function fakeReq(path: string, ifNoneMatch?: string) {
  return {
    path,
    header: (name: string) => (name === "If-None-Match" ? ifNoneMatch : undefined),
  };
}

describe("static file ETag caching", () => {
  beforeAll(async () => {
    await initStaticFiles();
  });

  test("cached files carry a content ETag", () => {
    const file = getStaticFile("/js/app.js");
    expect(file).not.toBeNull();
    expect(file?.etag).toMatch(/^"[0-9a-f]+-\d+"$/);
  });

  test("first request returns 200 with ETag and no-cache", async () => {
    const middleware = staticFileMiddleware();
    let nextCalled = false;
    const response = (await middleware({ req: fakeReq("/js/app.js") }, async () => {
      nextCalled = true;
    })) as Response;
    expect(nextCalled).toBe(false);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    const etag = response.headers.get("ETag");
    expect(etag).toMatch(/^"[0-9a-f]+-\d+"$/);
    expect((await response.text()).length).toBeGreaterThan(0);
  });

  test("matching If-None-Match returns 304 with no body", async () => {
    const middleware = staticFileMiddleware();
    const first = (await middleware({ req: fakeReq("/js/app.js") }, async () => {})) as Response;
    const etag = first.headers.get("ETag") ?? "";
    await first.text();
    const second = (await middleware(
      { req: fakeReq("/js/app.js", etag) },
      async () => {}
    )) as Response;
    expect(second.status).toBe(304);
    expect(await second.text()).toBe("");
    expect(second.headers.get("ETag")).toBe(etag);
  });

  test("non-matching If-None-Match returns 200", async () => {
    const middleware = staticFileMiddleware();
    const response = (await middleware(
      { req: fakeReq("/js/app.js", '"deadbeef-1"') },
      async () => {}
    )) as Response;
    expect(response.status).toBe(200);
  });

  test("unknown path falls through to next()", async () => {
    const middleware = staticFileMiddleware();
    let nextCalled = false;
    await middleware({ req: fakeReq("/no-such-file.txt") }, async () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
  });
});
