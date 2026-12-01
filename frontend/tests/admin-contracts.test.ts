import { afterEach, describe, expect, it, vi } from "vitest";
import { AxiosError } from "axios";
import {
  adminClient,
  adminApi,
  errorMessage,
  setSession,
  submissionKey,
} from "../src/features/admin/client";
import {
  dateInput,
  prepareValues,
  resources,
  validateFareEntry,
  validateValues,
} from "../src/features/admin/resources";

const originalAdapter = adminClient.defaults.adapter;
afterEach(() => {
  setSession(null);
  adminClient.defaults.adapter = originalAdapter;
});
describe("admin domain validation", () => {
  it("validates station pairs and paid fare bounds while allowing eligible free child tickets", () => {
    expect(
      validateFareEntry({ originStationId: "a", amountMinor: 5000 }),
    ).toBeTruthy();
    expect(
      validateFareEntry({ amountMinor: 0, eligibilityGroup: "ORDINARY" }),
    ).toBeTruthy();
    expect(
      validateFareEntry({ amountMinor: 0, eligibilityGroup: "CHILD_UNDER_6" }),
    ).toBeNull();
    expect(
      validateFareEntry({
        originStationId: "a",
        destinationStationId: "b",
        amountMinor: 5000,
      }),
    ).toBeNull();
  });
  it("rejects unsupported passes and requires single-trip duration to be empty", () => {
    expect(
      validateValues(resources.products, {
        productType: "DAY",
        durationValue: 3,
        durationUnit: "DAY",
        expiryRule: "ELAPSED_DURATION",
      }),
    ).toBeTruthy();
    expect(
      validateValues(resources.products, {
        productType: "SINGLE_TRIP",
        durationValue: 1,
        expiryRule: "SINGLE_JOURNEY",
      }),
    ).toBeTruthy();
    expect(
      validateValues(resources.products, {
        productType: "WEEK",
        durationValue: 7,
        durationUnit: "DAY",
        expiryRule: "ELAPSED_DURATION",
      }),
    ).toBeNull();
  });
  it("rejects reversed and empty timestamp windows and missing cancellation reason", () => {
    expect(
      validateValues(resources.schedules, {
        effectiveFrom: "2026-12-02",
        effectiveTo: "2026-12-01",
      }),
    ).toBeTruthy();
    expect(
      validateValues(resources.notices, {
        validFrom: "2026-12-01",
        validTo: "2026-12-01",
      }),
    ).toBeTruthy();
    expect(
      validateValues(resources.trips, {
        status: "CANCELLED",
        cancellationReason: "",
      }),
    ).toBeTruthy();
    expect(
      validateValues(resources.policies, {
        discountType: "PERCENT",
        discountValue: 101,
      }),
    ).toBeTruthy();
  });
  it("round-trips Vietnam time independently of the browser timezone", () => {
    expect(dateInput("2026-12-01T01:30:00Z")).toBe("2026-12-01T08:30:00");
    expect(
      prepareValues([{ name: "at", label: "At", type: "datetime" }], {
        at: "2026-12-01T08:30:00",
      }),
    ).toEqual({ at: "2026-12-01T01:30:00.000Z" });
  });
  it("uses new idempotency keys only when a submission changes", () => {
    const key = submissionKey();
    const first = key({ name: "a" });
    expect(key({ name: "a" })).toBe(first);
    expect(key({ name: "b" })).not.toBe(first);
  });
});
describe("admin HTTP contract", () => {
  it("clears the session if the retried request is still unauthorized", async () => {
    const expired = vi.fn();
    let protectedCalls = 0;
    setSession(
      { accessToken: "old", refreshToken: "refresh", expiresAt: "2026-12-01" },
      expired,
    );
    adminClient.defaults.adapter = async (config) => {
      if (config.url === "/api/v1/auth/refresh")
        return {
          config,
          data: {
            accessToken: "new",
            refreshToken: "rotated",
            expiresAt: "2026-12-01",
          },
          status: 200,
          statusText: "OK",
          headers: {},
        };
      protectedCalls++;
      throw new AxiosError(
        "Unauthorized",
        "ERR_BAD_REQUEST",
        config,
        undefined,
        {
          config,
          status: 401,
          statusText: "Unauthorized",
          data: {},
          headers: {},
        },
      );
    };
    await expect(adminApi.list("accounts")).rejects.toThrow();
    expect(protectedCalls).toBe(2);
    expect(expired).toHaveBeenCalledOnce();
  });
  it("sends deletion reason as a query parameter and includes bearer and idempotency headers", async () => {
    setSession({
      accessToken: "test-access",
      refreshToken: "test-refresh",
      expiresAt: "2026-12-01",
    });
    const adapter = vi.fn(async (config) => ({
      config,
      data: null,
      status: 204,
      statusText: "No Content",
      headers: {},
    }));
    adminClient.defaults.adapter = adapter;
    await adminApi.write(
      "delete",
      "stations/station-id",
      { reason: "Chưa tham chiếu" },
      "operation-1",
    );
    expect(adapter.mock.calls[0][0]).toMatchObject({
      method: "delete",
      params: { reason: "Chưa tham chiếu" },
      headers: {
        Authorization: "Bearer test-access",
        "Idempotency-Key": "operation-1",
      },
    });
  });
  it("refreshes a 401 once and retries with the new bearer token", async () => {
    const expired = vi.fn();
    let resourceCalls = 0;
    let refreshCalls = 0;
    setSession(
      { accessToken: "old", refreshToken: "refresh", expiresAt: "2026-12-01" },
      expired,
    );
    adminClient.defaults.adapter = async (config) => {
      if (config.url === "/api/v1/auth/refresh") {
        refreshCalls++;
        return {
          config,
          data: {
            accessToken: "new",
            refreshToken: "rotated",
            expiresAt: "2026-12-01",
          },
          status: 200,
          statusText: "OK",
          headers: {},
        };
      }
      resourceCalls++;
      if (resourceCalls === 1)
        throw new AxiosError("Expired", "ERR_BAD_REQUEST", config, undefined, {
          config,
          status: 401,
          statusText: "Unauthorized",
          headers: {},
          data: {},
        });
      expect(config.headers.Authorization).toBe("Bearer new");
      return { config, data: [], status: 200, statusText: "OK", headers: {} };
    };
    await expect(adminApi.list("lines")).resolves.toEqual([]);
    expect(resourceCalls).toBe(2);
    expect(refreshCalls).toBe(1);
    expect(expired).not.toHaveBeenCalled();
  });
  it("expires a revoked session and does not retry mutations after refresh rejection", async () => {
    const expired = vi.fn();
    const calls: string[] = [];
    setSession(
      {
        accessToken: "revoked",
        refreshToken: "revoked",
        expiresAt: "2026-12-01",
      },
      expired,
    );
    adminClient.defaults.adapter = async (config) => {
      calls.push(config.url!);
      throw new AxiosError("Revoked", "ERR_BAD_REQUEST", config, undefined, {
        config,
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        data: {},
      });
    };
    await expect(
      adminApi.write("put", "lines/one", { name: "Test" }, "test"),
    ).rejects.toThrow();
    expect(calls).toEqual(["/api/v1/admin/lines/one", "/api/v1/auth/refresh"]);
    expect(expired).toHaveBeenCalledOnce();
  });
  it("does not automatically retry a forbidden request and reports its scope", async () => {
    let calls = 0;
    adminClient.defaults.adapter = async (config) => {
      calls++;
      throw new AxiosError("Forbidden", "ERR_BAD_REQUEST", config, undefined, {
        config,
        status: 403,
        statusText: "Forbidden",
        data: {},
        headers: {},
      });
    };
    const error = await adminApi.list("accounts").catch((e) => e);
    expect(errorMessage(error)).toContain("không có quyền");
    expect(calls).toBe(1);
  });
});
