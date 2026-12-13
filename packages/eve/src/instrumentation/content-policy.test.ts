import { instrumentationScope } from "#instrumentation/scope.js";
import { describe, expect, it } from "vitest";

import { instrumentationEventForTraceDecision } from "#instrumentation/content-policy.js";
import type { InstrumentationEvent } from "#instrumentation/lifecycle.js";

const event: InstrumentationEvent = {
  idempotencyKey: "model:session-1:turn-1:0:0:0",
  input: { instructions: "private prompt", messages: [] },
  model: { modelId: "test", provider: "test" },
  scope: instrumentationScope(
    {
      runId: "session-1:turn-1:0:0",
      attempt: 0,
      sessionId: "session-1",
      turnId: "turn-1",
    },
    0,
  ),
  type: "model.call.started",
};

const contentContext = (
  audience: "public" | "private" | "unknown",
  environment: "development" | "preview" | "production" = "production",
) => ({ audience, environment });

describe("instrumentationEventForTraceDecision", () => {
  it("applies directional OTel content decisions", () => {
    expect(
      instrumentationEventForTraceDecision(
        event,
        { action: "record", recordInputs: false, recordOutputs: true },
        contentContext("public"),
      ),
    ).toMatchObject({ input: undefined });
  });

  it("classifies approval requests as outputs and responses as inputs", () => {
    const decision = { action: "record", recordInputs: false, recordOutputs: true } as const;
    expect(
      instrumentationEventForTraceDecision(
        {
          call: { callId: "call-1", name: "weather" },
          idempotencyKey: "input-1",
          kind: "approval",
          request: { prompt: "Approve weather?" },
          interactionId: "request-1",
          scope: event.scope,
          type: "interaction.opened",
        },
        decision,
        contentContext("public"),
      ),
    ).toMatchObject({ request: { prompt: "Approve weather?" } });
    expect(
      instrumentationEventForTraceDecision(
        {
          idempotencyKey: "input-1",
          kind: "approval",
          outcome: "accepted",
          interactionId: "request-1",
          answer: { optionId: "approve" },
          scope: event.scope,
          type: "interaction.settled",
        },
        decision,
        contentContext("public"),
      ),
    ).toMatchObject({ answer: undefined });
  });

  it("applies the OTel audience ceiling", () => {
    expect(
      instrumentationEventForTraceDecision(
        event,
        { action: "record", recordInputs: true, recordOutputs: true },
        contentContext("private"),
      ),
    ).toMatchObject({ input: undefined });
  });

  it("uses an already-intersected forwarded decision without reapplying origin audience", () => {
    expect(
      instrumentationEventForTraceDecision(
        event,
        { action: "record", recordInputs: true, recordOutputs: false },
        contentContext("private"),
        { applyAudienceCeiling: false },
      ),
    ).toMatchObject({ input: { instructions: "private prompt" } });
  });

  it("removes content from dropped OTel traces", () => {
    expect(
      instrumentationEventForTraceDecision(event, { action: "drop" }, contentContext("public")),
    ).toMatchObject({ input: undefined });
  });

  it("preserves sanitized error class names while redacting messages when recordOutputs is false", () => {
    const apiErr = new Error("secret model response body");
    apiErr.name = "APICallError";
    const decision = { action: "record", recordInputs: false, recordOutputs: false } as const;

    const callSettled = instrumentationEventForTraceDecision(
      {
        error: apiErr,
        idempotencyKey: "model:1",
        model: { modelId: "test", provider: "test" },
        outcome: "failed",
        scope: event.scope,
        type: "model.call.settled",
      },
      decision,
      contentContext("public"),
    );
    expect(callSettled.type).toBe("model.call.settled");
    if (callSettled.type === "model.call.settled" && callSettled.outcome === "failed") {
      expect(callSettled.error).toBeInstanceOf(Error);
      expect((callSettled.error as Error).name).toBe("APICallError");
      expect((callSettled.error as Error).message).toBe("");
      expect((callSettled.error as Error).stack).toBeUndefined();
    }

    const retried = instrumentationEventForTraceDecision(
      {
        error: apiErr,
        errorCode: "MODEL_CALL_FAILED",
        idempotencyKey: "attempt:1",
        scope: event.scope,
        type: "model.retried",
      },
      decision,
      contentContext("public"),
    );
    if (retried.type === "model.retried") {
      expect((retried.error as Error).name).toBe("APICallError");
      expect((retried.error as Error).message).toBe("");
    }

    const unsafeErr = new Error("secret");
    unsafeErr.name = "invalid name with spaces / secret";
    const settledUnsafe = instrumentationEventForTraceDecision(
      {
        error: unsafeErr,
        errorCode: "MODEL_CALL_FAILED",
        idempotencyKey: "attempt:2",
        outcome: "failed",
        scope: event.scope,
        type: "model.settled",
      },
      decision,
      contentContext("public"),
    );
    if (settledUnsafe.type === "model.settled") {
      expect(settledUnsafe.error).toBeUndefined();
    }
  });
});
