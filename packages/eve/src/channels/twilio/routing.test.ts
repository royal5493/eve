import { afterEach, describe, expect, it } from "vitest";

import { buildTwilioActionUrl } from "#channels/twilio/routing.js";
import { resolveRelayTargetUrl } from "#channels/discord/gateway/relay.js";
import { EVE_PUBLIC_ROUTE_PREFIX_ENV } from "#shared/public-route-prefix.js";

const ROUTE = "/eve/v1/twilio/voice/transcription";

describe("buildTwilioActionUrl", () => {
  const originalPrefix = process.env[EVE_PUBLIC_ROUTE_PREFIX_ENV];

  afterEach(() => {
    if (originalPrefix === undefined) {
      delete process.env[EVE_PUBLIC_ROUTE_PREFIX_ENV];
    } else {
      process.env[EVE_PUBLIC_ROUTE_PREFIX_ENV] = originalPrefix;
    }
  });

  it("preserves a named workspace agent mount path when publicBaseUrl is set", async () => {
    const request = new Request("https://host.example.com/eve/v1/twilio/voice", { method: "POST" });

    await expect(
      buildTwilioActionUrl(request, { publicBaseUrl: "https://host.example.com/eve/support" }, ROUTE),
    ).resolves.toBe("https://host.example.com/eve/support/v1/twilio/voice/transcription");

    await expect(
      buildTwilioActionUrl(
        request,
        { publicBaseUrl: () => "https://host.example.com/eve/support/" },
        ROUTE,
      ),
    ).resolves.toBe("https://host.example.com/eve/support/v1/twilio/voice/transcription");
  });

  it("preserves root-agent and custom-prefix publicBaseUrl behavior", async () => {
    const request = new Request("https://host.example.com/eve/v1/twilio/voice", { method: "POST" });

    await expect(
      buildTwilioActionUrl(request, { publicBaseUrl: "https://host.example.com" }, ROUTE),
    ).resolves.toBe("https://host.example.com/eve/v1/twilio/voice/transcription");

    await expect(
      buildTwilioActionUrl(request, { publicBaseUrl: "https://host.example.com/proxy" }, ROUTE),
    ).resolves.toBe("https://host.example.com/proxy/eve/v1/twilio/voice/transcription");
  });

  it("applies EVE_PUBLIC_ROUTE_PREFIX when publicBaseUrl is omitted", async () => {
    process.env[EVE_PUBLIC_ROUTE_PREFIX_ENV] = "/eve/support";
    const request = new Request("https://host.example.com/eve/v1/twilio/voice?foo=bar", {
      method: "POST",
    });

    await expect(buildTwilioActionUrl(request, {}, ROUTE)).resolves.toBe(
      "https://host.example.com/eve/support/v1/twilio/voice/transcription",
    );
  });

  it("keeps the root route when neither publicBaseUrl nor EVE_PUBLIC_ROUTE_PREFIX is set", async () => {
    delete process.env[EVE_PUBLIC_ROUTE_PREFIX_ENV];
    const request = new Request("https://host.example.com/eve/v1/twilio/voice?foo=bar", {
      method: "POST",
    });

    await expect(buildTwilioActionUrl(request, {}, ROUTE)).resolves.toBe(
      "https://host.example.com/eve/v1/twilio/voice/transcription",
    );
  });
});

describe("resolveRelayTargetUrl", () => {
  it("preserves a named workspace agent mount path on the Discord gateway relay", () => {
    expect(
      resolveRelayTargetUrl("https://host.example.com/eve/support", "/eve/v1/discord/gateway").href,
    ).toBe("https://host.example.com/eve/support/v1/discord/gateway");

    expect(resolveRelayTargetUrl("https://host.example.com", "/eve/v1/discord/gateway").href).toBe(
      "https://host.example.com/eve/v1/discord/gateway",
    );
  });
});
