import { describe, expect, it } from "vitest";

import { parseEvent } from "./conversations";

describe("parseEvent (job progress stream)", () => {
  it("parses named events with JSON data", () => {
    const event = parseEvent('event: progress\ndata: {"id":"j1","status":"running","stages":[]}');
    expect(event?.event).toBe("progress");
    expect(event?.data.status).toBe("running");
  });

  it("ignores keep-alive comments and malformed data", () => {
    expect(parseEvent(": keep-alive")).toBeNull();
    expect(parseEvent("event: done\ndata: {not json")).toBeNull();
    expect(parseEvent("data: {}")).toBeNull();
  });
});
