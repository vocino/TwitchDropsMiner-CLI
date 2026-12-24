import test from "node:test";
import assert from "node:assert/strict";
import {
  assertNoGqlPersistedQueryFailure,
  GqlPersistedQueryMismatchError,
  hasIntegrityCheckFailure
} from "../../integrations/gqlClient.js";
import { GQL_OPERATIONS } from "../../integrations/gqlOperations.js";

test("assertNoGqlPersistedQueryFailure ignores empty errors", () => {
  assertNoGqlPersistedQueryFailure(GQL_OPERATIONS.Inventory, { data: {} });
});

test("assertNoGqlPersistedQueryFailure throws on persisted query mismatch", () => {
  assert.throws(
    () =>
      assertNoGqlPersistedQueryFailure(GQL_OPERATIONS.Inventory, {
        errors: [{ message: "PersistedQueryNotFound" }]
      }),
    (e: unknown) =>
      e instanceof GqlPersistedQueryMismatchError &&
      e.operationName === "Inventory" &&
      e.sha256Hash === GQL_OPERATIONS.Inventory.sha256Hash
  );
});

test("hasIntegrityCheckFailure detects the Twitch integrity error", () => {
  assert.equal(
    hasIntegrityCheckFailure({
      errors: [
        {
          message: "failed integrity check",
          path: ["currentUser", "dropCampaigns"],
          extensions: { code: "IntegrityCheckFailed" }
        }
      ],
      data: { currentUser: { dropCampaigns: null } }
    }),
    true
  );
  assert.equal(hasIntegrityCheckFailure({ data: { currentUser: {} } }), false);
  assert.equal(hasIntegrityCheckFailure({ errors: [{ message: "service timeout" }] }), false);
  assert.equal(hasIntegrityCheckFailure(null), false);
});
