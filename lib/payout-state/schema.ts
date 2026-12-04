import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import schema from "./payout-state-response.schema.json";
import type { PayoutStateResponse } from "./types";

/**
 * ajv Draft 2020-12 validator compiled from the response contract schema.
 * A schema-invalid response must never be returned, so callers validate first.
 */

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const validateFn = ajv.compile(schema);

/** Throws on failure with the ajv errors; returns the response on success. */
export function validate(response: unknown): PayoutStateResponse {
  const ok = validateFn(response);
  if (!ok) {
    const errors = validateFn.errors ?? [];
    const details = errors
      .map((e) => `${e.instancePath || "(root)"} ${e.message}`)
      .join("; ");
    throw new Error(`PayoutStateResponse failed schema validation: ${details}`);
  }
  return response as unknown as PayoutStateResponse;
}
