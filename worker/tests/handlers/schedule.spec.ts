import {
  BRANDS_DOMAINS_URL,
  createQueueData,
  createQueueDefaults,
  FETCH_TIMEOUT,
  HACS_DOMAINS_MAX_AGE,
  HACS_INTEGRATIONS_URL,
  KV_KEY_ADDONS,
  KV_KEY_CORE_ANALYTICS,
  KV_KEY_CUSTOM_INTEGRATIONS,
  KV_KEY_HACS_DOMAINS,
  KV_KEY_QUEUE,
  KV_PREFIX_HISTORY,
  ScheduledTask,
  SCHEMA_VERSION_ANALYTICS,
  SCHEMA_VERSION_QUEUE,
  VERSION_URL,
} from "../../src/data";
import { handleSchedule } from "../../src/handlers/schedule";
import { MockedConsole, MockedScheduledEvent, MockedSentry } from "../mock";

const nothingCached = { value: null, metadata: null };

const cachedList = (cache: { refresh_after: number; domains: string[] }) => ({
  value: JSON.stringify(cache.domains),
  metadata: { refresh_after: cache.refresh_after },
});

const hacsCacheWrites = (event) =>
  (event.env.KV.put as jest.Mock).mock.calls.filter(
    ([key]) => key === KV_KEY_HACS_DOMAINS
  );

const storedHacsCache = (event) => {
  const writes = hacsCacheWrites(event);
  expect(writes).toHaveLength(1);
  const [, value, options] = writes[0];
  return {
    refresh_after: options?.metadata?.refresh_after,
    domains: JSON.parse(value),
  };
};

describe("schedule handler", function () {
  let MockSentry;
  let MockFetch;

  beforeEach(() => {
    MockSentry = MockedSentry();
    (global as any).console = MockedConsole();
    (global as any).fetch = MockFetch = jest.fn(async (url: string) => ({
      ok: true,
      json: jest.fn(async () =>
        url === HACS_INTEGRATIONS_URL
          ? {
              "1234": { domain: "hacs_valid" },
              "5678": { domain: null },
              "9012": { domain: "hacs_valid" },
            }
          : {
              core: ["core_valid"],
              custom: ["custom_valid"],
              hassos: { rpi: "" },
            }
      ),
    }));
    (global as any).NETLIFY_BUILD_HOOK = "";
    (global as any).WORKER_ENV = "production";
  });

  describe("Unexpected task", function () {
    const event = MockedScheduledEvent({
      controller: { cron: "test" },
    });
    it("Unexpected cron trigger", async () => {
      await handleSchedule(event, MockSentry);
      expect(MockSentry.captureException).toHaveBeenCalledWith(
        Error("Unexpected schedule task: test")
      );
    });
  });

  describe("RESET_QUEUE", function () {
    it("Not ready to reset", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.RESET_QUEUE },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(async () => ({
        process_complete: false,
        entries: [],
      }));

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_QUEUE, "json");
      expect(MockSentry.setTag).toHaveBeenCalledWith("scheduled-task", "RESET_QUEUE");
      expect(event.env.KV.put).toHaveBeenCalledTimes(0);
    });

    it("Queue handing is done, reset queue", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.RESET_QUEUE },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(async () => ({
        process_complete: true,
        entries: [],
      }));

      await handleSchedule(event, MockSentry);
      expect(event.env.KV.put).toHaveBeenCalledTimes(1);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_QUEUE,
        JSON.stringify(createQueueDefaults())
      );
    });
  });

  describe("UPDATE_HISTORY", function () {
    it("With migration", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.UPDATE_HISTORY },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(async () => ({
        "1234": { active_installations: 3 },
      }));
      (event.env.KV.list as jest.Mock).mockImplementation(async () => ({
        list_complete: true,
        keys: [
          { name: "uuid:1", metadata: { v: "2021.1.1", i: "o" } },
          { name: "uuid:2", metadata: { v: "2021.1.2", i: "c" } },
        ],
      }));

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_CORE_ANALYTICS, "json");
      expect(MockSentry.setTag).toHaveBeenCalledWith(
        "scheduled-task",
        "UPDATE_HISTORY"
      );
      expect(event.env.KV.put).toHaveBeenCalledTimes(1);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CORE_ANALYTICS,
        expect.stringContaining('"extended_data_from":3')
      );
    });

    it("Update history and partial current", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.UPDATE_HISTORY },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(async () => ({
        current: { extended_data_from: 3 },
        history: [],
        schema_version: SCHEMA_VERSION_ANALYTICS,
      }));

      (event.env.KV.list as jest.Mock).mockImplementation(async () => ({
        list_complete: true,
        keys: [
          { name: "uuid:1", metadata: { v: "2021.1.1", i: "o" } },
          { name: "uuid:2", metadata: { v: "2021.1.2", i: "c" } },
          { name: "uuid:3", metadata: { v: "2021.1.2", i: "c" } },
          { name: "uuid:4", metadata: { v: "2021.1.2", i: "c" } },
        ],
      }));

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_CORE_ANALYTICS, "json");
      expect(MockSentry.setTag).toHaveBeenCalledWith(
        "scheduled-task",
        "UPDATE_HISTORY"
      );

      expect(event.env.KV.put).toHaveBeenCalledTimes(1);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CORE_ANALYTICS,
        expect.stringContaining('"extended_data_from":3')
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CORE_ANALYTICS,
        expect.stringContaining('"active_installations":4')
      );
    });

    it("Entries with missing metadata", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.UPDATE_HISTORY },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(
        async (key: string) => {
          const KV_DATA = {
            [KV_KEY_CORE_ANALYTICS]: { "1234": { active_installations: 3 } },
            "uuid:1": { version: "123456" },
          };

          return KV_DATA[key];
        }
      );

      (event.env.KV.list as jest.Mock).mockImplementation(async () => ({
        list_complete: true,
        keys: [
          { name: "uuid:1", expiration: 1234567 },
          { name: "uuid:2", metadata: { v: "2021.1.2", i: "c" } },
        ],
      }));

      await handleSchedule(event, MockSentry);
      expect(MockFetch).not.toHaveBeenCalled();
      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_CORE_ANALYTICS, "json");
      expect(MockSentry.setTag).toHaveBeenCalledWith(
        "scheduled-task",
        "UPDATE_HISTORY"
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        "uuid:1",
        expect.any(String),
        expect.objectContaining({
          metadata: expect.objectContaining({ v: "123456" }),
        })
      );
    });

    it("Counts every page of the listing", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.UPDATE_HISTORY },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(async () => ({
        current: { extended_data_from: 3 },
        history: [],
        schema_version: SCHEMA_VERSION_ANALYTICS,
      }));
      (event.env.KV.list as jest.Mock).mockImplementation(
        async ({ cursor }: { prefix: string; cursor?: string }) =>
          cursor === undefined
            ? {
                list_complete: false,
                cursor: "page-2",
                keys: [
                  { name: "uuid:1", metadata: { v: "2021.1.1", i: "o" } },
                  { name: "uuid:2", metadata: { v: "2021.1.2", i: "c" } },
                ],
              }
            : {
                list_complete: true,
                keys: [{ name: "uuid:3", metadata: { v: "2021.1.2", i: "c" } }],
              }
      );

      await handleSchedule(event, MockSentry);

      expect((event.env.KV.list as jest.Mock).mock.calls).toEqual([
        [{ prefix: "uuid", cursor: undefined }],
        [{ prefix: "uuid", cursor: "page-2" }],
      ]);
      expect(event.env.KV.put).toHaveBeenCalledTimes(1);
      const stored = JSON.parse((event.env.KV.put as jest.Mock).mock.calls[0][1]);
      expect(stored.current.active_installations).toBe(3);
      expect(stored.current.installation_types).toEqual(
        expect.objectContaining({ os: 1, core: 2 })
      );
      expect(stored.history).toHaveLength(1);
    });

    it("Entries with missing metadata on a later page", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.UPDATE_HISTORY },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(
        async (key: string) =>
          ({
            [KV_KEY_CORE_ANALYTICS]: { "1234": { active_installations: 3 } },
            "uuid:3": { version: "2021.1.3" },
          })[key]
      );
      (event.env.KV.list as jest.Mock).mockImplementation(
        async ({ cursor }: { prefix: string; cursor?: string }) =>
          cursor === undefined
            ? {
                list_complete: false,
                cursor: "page-2",
                keys: [{ name: "uuid:1", metadata: { v: "2021.1.1", i: "o" } }],
              }
            : {
                list_complete: true,
                keys: [{ name: "uuid:3", expiration: 1234567 }],
              }
      );

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.put).toHaveBeenCalledTimes(1);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        "uuid:3",
        expect.any(String),
        expect.objectContaining({
          expiration: 1234567,
          metadata: expect.objectContaining({ v: "2021.1.3" }),
        })
      );
      expect(MockSentry.captureMessage).toHaveBeenCalledWith(
        "1 entries is missing metadata",
        "info"
      );
    });
  });

  describe("PROCESS_QUEUE", function () {
    it("No queue - list 2000 (with pagination)", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(async () =>
        createQueueDefaults()
      );

      (event.env.KV.list as jest.Mock).mockImplementation(
        async (data: { prefix: string; cursor?: string }) => ({
          keys: Array.from({ length: 1000 }, (_, i) => ({ name: `uuid:${i}` })),
          cursor: "abc",
          list_complete: data.cursor !== undefined,
        })
      );

      (event.env.KV.getWithMetadata as jest.Mock).mockResolvedValue(
        nothingCached
      );

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_QUEUE, "json");
      expect(event.env.KV.list).toHaveBeenCalledTimes(2);
      expect(MockSentry.setTag).toHaveBeenCalledWith(
        "scheduled-task",
        "PROCESS_QUEUE"
      );

      expect(event.env.KV.put).toHaveBeenCalledWith(KV_KEY_QUEUE, expect.any(String));
      expect(MockSentry.captureMessage).not.toHaveBeenCalled();
      // The queue, plus the refreshed HACS domain cache.
      expect(hacsCacheWrites(event)).toHaveLength(1);
      expect(event.env.KV.put).toHaveBeenCalledTimes(2);
    });

    it("Continue queue - 2000 entries left", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(
        async (key: string) => {
          if (key === KV_KEY_QUEUE) {
            return {
              schema_version: SCHEMA_VERSION_QUEUE,
              process_complete: false,
              entries: Array.from({ length: 2000 }, (_, i) => ({
                name: `uuid:${i}`,
              })),
              data: createQueueData(),
            };
          }

          return {};
        }
      );

      (event.env.KV.getWithMetadata as jest.Mock).mockResolvedValue(
        nothingCached
      );

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_QUEUE, "json");
      expect(event.env.KV.list).not.toHaveBeenCalled();
      expect(MockSentry.setTag).toHaveBeenCalledWith(
        "scheduled-task",
        "PROCESS_QUEUE"
      );

      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_QUEUE,
        expect.stringContaining('"process_complete":false')
      );
      expect(MockSentry.captureMessage).not.toHaveBeenCalled();
      // The queue, plus the refreshed HACS domain cache.
      expect(hacsCacheWrites(event)).toHaveLength(1);
      expect(event.env.KV.put).toHaveBeenCalledTimes(2);
    });

    it("Continue queue - 500 entries left", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      const historyKey = `${KV_PREFIX_HISTORY}:${new Date().getTime() - 30 * 24 * 60 * 60 * 1000}`;
      (event.env.KV.get as jest.Mock).mockImplementation(
        async (key: string) => {
          if (key === KV_KEY_QUEUE) {
            return {
              schema_version: SCHEMA_VERSION_QUEUE,
              process_complete: false,
              entries: Array.from({ length: 500 }, (_, i) => ({
                name: `uuid:${i}`,
              })),
              data: createQueueData(),
            };
          }

          if (key === historyKey) {
            return {
              integrations: { light: 1000, switch: 500 },
              reports_integrations: 400000,
            };
          }

          return {
            integrations: ["core_valid"],
            custom_integrations: [
              { domain: "custom_invalid", version: "1.2.3" },
              { domain: "custom_valid", version: "1.2.3" },
              { domain: "hacs_valid", version: "1.2.3" },
            ],
            operating_system: {
              board: "invalid_board",
              version: "1.2.3",
            },
          };
        }
      );

      (event.env.KV.list as jest.Mock).mockImplementation(
        async (data: { prefix: string; cursor?: string }) => ({
          keys:
            data.prefix === KV_PREFIX_HISTORY
              ? [{ name: historyKey }]
              : [],
          list_complete: true,
        })
      );

      (event.env.KV.getWithMetadata as jest.Mock).mockResolvedValue(
        nothingCached
      );

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_QUEUE, "json");
      expect(event.env.KV.list).toHaveBeenCalledWith(
        expect.objectContaining({ prefix: KV_PREFIX_HISTORY })
      );
      expect(MockSentry.setTag).toHaveBeenCalledWith(
        "scheduled-task",
        "PROCESS_QUEUE"
      );

      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_QUEUE,
        expect.stringContaining('"process_complete":true')
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CORE_ANALYTICS,
        expect.stringContaining("core_valid")
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CORE_ANALYTICS,
        expect.not.stringContaining("invalid_board")
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CORE_ANALYTICS,
        expect.stringContaining('"month_ago"')
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CORE_ANALYTICS,
        expect.stringContaining('"reports_integrations":400000')
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_ADDONS,
        expect.any(String)
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        '{"custom_valid":{"total":500,"versions":{"1.2.3":500}},' +
          '"hacs_valid":{"total":500,"versions":{"1.2.3":500}}}'
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        expect.stringContaining("history:"),
        expect.any(String)
      );
      const now = new Date().getTime();
      expect(storedHacsCache(event)).toEqual({
        refresh_after: expect.any(Number),
        domains: ["hacs_valid"],
      });
      expect(storedHacsCache(event).refresh_after).toBeGreaterThan(
        now + HACS_DOMAINS_MAX_AGE - 60_000
      );
      expect(storedHacsCache(event).refresh_after).toBeLessThanOrEqual(
        now + HACS_DOMAINS_MAX_AGE
      );
      expect(MockFetch).toHaveBeenCalledTimes(4);
      expect(event.env.KV.put).toHaveBeenCalledTimes(6);
    });

    const uuidFor = (i: number) => i.toString(16).padStart(32, "0");
    // A uuid that itself starts with the key prefix still round-trips.
    const prefixedUuid = `uuid:${"c".repeat(27)}`;
    const listedUuids = [
      ...Array.from({ length: 1999 }, (_, i) => uuidFor(i)),
      prefixedUuid,
    ];

    const payloadReads = (event) =>
      (event.env.KV.get as jest.Mock).mock.calls
        .map(([key]) => key)
        .filter((key) => key !== KV_KEY_QUEUE);

    const storedQueue = (event) => {
      const writes = (event.env.KV.put as jest.Mock).mock.calls.filter(
        ([key]) => key === KV_KEY_QUEUE
      );
      expect(writes).toHaveLength(1);
      return JSON.parse(writes[0][1]);
    };

    const listingEvent = (queue: Record<string, any>) => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(async (key: string) =>
        key === KV_KEY_QUEUE ? queue : {}
      );
      (event.env.KV.list as jest.Mock).mockImplementation(
        async (data: { prefix: string; cursor?: string }) => {
          const start = data.cursor === undefined ? 0 : 1000;
          return {
            keys: listedUuids.slice(start, start + 1000).map((uuid) => ({
              name: `uuid:${uuid}`,
              metadata: { e: ["i"] },
            })),
            cursor: "abc",
            list_complete: data.cursor !== undefined,
          };
        }
      );
      (event.env.KV.getWithMetadata as jest.Mock).mockResolvedValue(
        nothingCached
      );
      return event;
    };

    const expectNewQueue = (event) => {
      expect(event.env.KV.list).toHaveBeenCalledTimes(2);
      // 800 reads, minus one per 1000 listed keys, in the first invocation.
      expect(payloadReads(event)).toEqual(
        listedUuids.slice(0, 798).map((uuid) => `uuid:${uuid}`)
      );
      const queue = storedQueue(event);
      expect(queue.entries).toEqual(listedUuids.slice(798));
      expect(queue.schema_version).toBe(SCHEMA_VERSION_QUEUE);
      expect(MockSentry.captureException).not.toHaveBeenCalled();
    };

    it("No queue - stores entries without the uuid prefix", async () => {
      const event = listingEvent(createQueueDefaults());
      await handleSchedule(event, MockSentry);
      expectNewQueue(event);
    });

    it("No queue - lists page by page, passing on the cursor", async () => {
      const event = listingEvent(createQueueDefaults());
      await handleSchedule(event, MockSentry);
      expect((event.env.KV.list as jest.Mock).mock.calls).toEqual([
        [{ prefix: "uuid", cursor: undefined }],
        [{ prefix: "uuid", cursor: "abc" }],
      ]);
      expectNewQueue(event);
    });

    it("Queue of an unknown schema version - restarts the day", async () => {
      const event = listingEvent({
        schema_version: 14,
        process_complete: false,
        entries: [`uuid:${uuidFor(5000)}`],
        data: createQueueData(),
      });
      await handleSchedule(event, MockSentry);
      expectNewQueue(event);
    });

    it("Queue of schema 15 in progress - converted and continued", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      const uuids = [
        prefixedUuid,
        ...Array.from({ length: 900 }, (_, i) => uuidFor(i)),
      ];
      (event.env.KV.get as jest.Mock).mockImplementation(async (key: string) =>
        key === KV_KEY_QUEUE
          ? {
              schema_version: 15,
              process_complete: false,
              entries: uuids.map((uuid) => `uuid:${uuid}`),
              data: createQueueData(),
            }
          : {}
      );
      (event.env.KV.getWithMetadata as jest.Mock).mockResolvedValue(
        nothingCached
      );

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.list).not.toHaveBeenCalled();
      expect(payloadReads(event)).toEqual(
        uuids.slice(0, 800).map((uuid) => `uuid:${uuid}`)
      );
      const queue = storedQueue(event);
      expect(queue.schema_version).toBe(SCHEMA_VERSION_QUEUE);
      expect(queue.entries).toEqual(uuids.slice(800));
      expect(MockSentry.captureException).not.toHaveBeenCalled();
    });

    it("Queue of schema 15 complete - waits for the reset", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      (event.env.KV.get as jest.Mock).mockResolvedValue({
        schema_version: 15,
        process_complete: true,
        entries: [],
        data: createQueueData(),
      });

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.list).not.toHaveBeenCalled();
      expect(event.env.KV.put).not.toHaveBeenCalled();
    });

    it("Continue queue - reads entries with the uuid prefix added", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      const filler = Array.from({ length: 900 }, (_, i) => uuidFor(1000 + i));
      const entries = [uuidFor(2), prefixedUuid, ...filler];
      const counted = new Set([`uuid:${uuidFor(2)}`, `uuid:${prefixedUuid}`]);
      (event.env.KV.get as jest.Mock).mockImplementation(
        async (key: string) => {
          if (key === KV_KEY_QUEUE) {
            return {
              schema_version: SCHEMA_VERSION_QUEUE,
              process_complete: false,
              entries: [...entries],
              data: createQueueData(),
            };
          }
          return counted.has(key) ? { integrations: ["core_valid"] } : null;
        }
      );
      (event.env.KV.getWithMetadata as jest.Mock).mockResolvedValue(
        nothingCached
      );

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.list).not.toHaveBeenCalled();
      expect(payloadReads(event)).toEqual(
        entries.slice(0, 800).map((uuid) => `uuid:${uuid}`)
      );
      const queue = storedQueue(event);
      expect(queue.entries).toEqual(entries.slice(800));
      expect(queue.data.reports_integrations).toBe(2);
      expect(MockSentry.captureException).not.toHaveBeenCalled();
    });

    const hacsCacheEvent = (stored: {
      value: string | null;
      metadata: { refresh_after: number } | null;
    }) => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      (event.env.KV.get as jest.Mock).mockImplementation(
        async (key: string) => {
          if (key === KV_KEY_QUEUE) {
            return {
              schema_version: SCHEMA_VERSION_QUEUE,
              process_complete: false,
              entries: [{ name: "uuid:1" }],
              data: createQueueData(),
            };
          }
          return {
            custom_integrations: [
              { domain: "custom_valid", version: "1.2.3" },
              { domain: "hacs_valid", version: "1.2.3" },
            ],
          };
        }
      );
      (event.env.KV.getWithMetadata as jest.Mock).mockImplementation(
        async (key: string) => {
          if (key === KV_KEY_HACS_DOMAINS) {
            return stored;
          }
          throw Error(`unexpected read of ${key}`);
        }
      );
      // No history yet, so completing the pass finds no month-ago snapshot.
      (event.env.KV.list as jest.Mock).mockResolvedValue({
        keys: [],
        list_complete: true,
      });
      return event;
    };

    const fetchedUrls = () =>
      MockFetch.mock.calls.map(([url]: [string]) => url);

    const hacsDown = () => {
      (global as any).fetch = MockFetch = jest.fn(async (url: string) => ({
        ok: url !== HACS_INTEGRATIONS_URL,
        json: jest.fn(async () => ({
          core: ["core_valid"],
          custom: ["custom_valid"],
          hassos: { rpi: "" },
        })),
      }));
    };

    // Nothing is saved, so the cache stays stale and the next run tries HACS again.
    const expectRetryNextRun = (event) => {
      expect(hacsCacheWrites(event)).toHaveLength(0);
    };

    const expectRunFailedOnHacs = (
      event,
      error = "Could not get integration list from HACS"
    ) => {
      expect(MockSentry.captureException).toHaveBeenCalledWith(Error(error));
      expect(MockSentry.captureMessage).not.toHaveBeenCalledWith(
        expect.stringContaining("(using the cached list)"),
        "warning"
      );
      expect(hacsCacheWrites(event)).toHaveLength(0);
      expect(event.env.KV.put).not.toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        expect.any(String)
      );
      expect(event.env.KV.put).not.toHaveBeenCalledWith(
        KV_KEY_QUEUE,
        expect.any(String)
      );
    };

    const bothCounted =
      '{"custom_valid":{"total":1,"versions":{"1.2.3":1}},' +
      '"hacs_valid":{"total":1,"versions":{"1.2.3":1}}}';

    it("Cached HACS domains are still fresh - no refetch", async () => {
      const event = hacsCacheEvent(
        cachedList({
          refresh_after: new Date().getTime() + 60_000,
          domains: ["hacs_valid"],
        })
      );

      await handleSchedule(event, MockSentry);

      expect(fetchedUrls()).not.toContain(HACS_INTEGRATIONS_URL);
      expect(hacsCacheWrites(event)).toHaveLength(0);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        bothCounted
      );
    });

    it("Cached HACS domains are stale and HACS is down - use the cache", async () => {
      const event = hacsCacheEvent(
        cachedList({
          refresh_after: new Date().getTime() - 1,
          domains: ["hacs_valid"],
        })
      );
      hacsDown();

      await handleSchedule(event, MockSentry);

      expect(fetchedUrls()).toContain(HACS_INTEGRATIONS_URL);
      expect(MockSentry.captureException).not.toHaveBeenCalled();
      expect(MockSentry.captureMessage).toHaveBeenCalledWith(
        "Could not get integration list from HACS (using the cached list)",
        "warning"
      );
      expectRetryNextRun(event);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        bothCounted
      );
    });

    it("HACS is down with nothing cached - fail the run", async () => {
      const event = hacsCacheEvent(nothingCached);
      hacsDown();

      await handleSchedule(event, MockSentry);

      expectRunFailedOnHacs(event);
    });

    const hacsAnswersWith = (body: unknown) => {
      (global as any).fetch = MockFetch = jest.fn(async (url: string) => ({
        ok: true,
        json: jest.fn(async () =>
          url === HACS_INTEGRATIONS_URL
            ? body
            : {
                core: ["core_valid"],
                custom: ["custom_valid"],
                hassos: { rpi: "" },
              }
        ),
      }));
    };

    const answersWithNoDomains = [
      ["an empty object", {}],
      ["an empty list", []],
      ["an error object", { error: "temporarily unavailable" }],
    ];

    it.each(answersWithNoDomains)(
      "HACS answers with no domains (%s) and nothing is cached - fail the run",
      async (_, body) => {
        const event = hacsCacheEvent(nothingCached);
        hacsAnswersWith(body);

        await handleSchedule(event, MockSentry);

        expectRunFailedOnHacs(event, "HACS returned no integration domains");
      }
    );

    it.each(answersWithNoDomains)(
      "HACS answers with no domains (%s) and the cache is stale - use the cache",
      async (_, body) => {
        const event = hacsCacheEvent(
          cachedList({
            refresh_after: new Date().getTime() - 1,
            domains: ["hacs_valid"],
          })
        );
        hacsAnswersWith(body);

        await handleSchedule(event, MockSentry);

        expect(MockSentry.captureException).not.toHaveBeenCalled();
        expect(MockSentry.captureMessage).toHaveBeenCalledWith(
          "HACS returned no integration domains (using the cached list)",
          "warning"
        );
        expectRetryNextRun(event);
        expect(event.env.KV.put).toHaveBeenCalledWith(
          KV_KEY_CUSTOM_INTEGRATIONS,
          bothCounted
        );
      }
    );

    const malformedCaches = [
      ["not JSON", "{not json"],
      ["not a list", '{"refresh_after":1,"domains":["hacs_valid"]}'],
      ["not a list of domains", '["hacs_valid",1]'],
      ["an empty list", "[]"],
      ["an empty domain", '[""]'],
    ];

    it.each(malformedCaches)(
      "Cached HACS domains are malformed or empty (%s) - refresh from HACS straight away",
      async (_, value) => {
        const event = hacsCacheEvent({
          value,
          metadata: { refresh_after: new Date().getTime() + 60_000 },
        });

        await handleSchedule(event, MockSentry);

        expect(event.env.KV.getWithMetadata).toHaveBeenCalledWith(
          KV_KEY_HACS_DOMAINS,
          "text"
        );
        expect(MockSentry.captureException).not.toHaveBeenCalled();
        expect(MockSentry.captureMessage).toHaveBeenCalledWith(
          "The cached HACS domains are malformed or empty (refreshing from HACS)",
          "warning"
        );
        expect(fetchedUrls()).toContain(HACS_INTEGRATIONS_URL);
        expect(storedHacsCache(event).domains).toEqual(["hacs_valid"]);
        expect(event.env.KV.put).toHaveBeenCalledWith(
          KV_KEY_CUSTOM_INTEGRATIONS,
          bothCounted
        );
      }
    );

    it.each(malformedCaches)(
      "Cached HACS domains are malformed or empty (%s) and HACS is down - fail the run",
      async (_, value) => {
        const event = hacsCacheEvent({
          value,
          metadata: { refresh_after: new Date().getTime() - 1 },
        });
        hacsDown();

        await handleSchedule(event, MockSentry);

        expect(MockSentry.captureMessage).toHaveBeenCalledWith(
          "The cached HACS domains are malformed or empty (refreshing from HACS)",
          "warning"
        );
        expectRunFailedOnHacs(event);
      }
    );

    it("Cached HACS domains have no refresh time - refresh from HACS", async () => {
      const event = hacsCacheEvent({
        value: JSON.stringify(["hacs_valid"]),
        metadata: null,
      });

      await handleSchedule(event, MockSentry);

      expect(fetchedUrls()).toContain(HACS_INTEGRATIONS_URL);
      expect(MockSentry.captureMessage).not.toHaveBeenCalled();
      expect(storedHacsCache(event).domains).toEqual(["hacs_valid"]);
    });

    it("HACS lists domains that are empty or not text - skip them so the saved list can be read back", async () => {
      const event = hacsCacheEvent(nothingCached);
      hacsAnswersWith({
        "1": { domain: "hacs_valid" },
        "2": { domain: 42 },
        "3": { domain: { name: "hacs_object" } },
        "4": { domain: "hacs_other" },
        "5": { domain: "" },
      });

      await handleSchedule(event, MockSentry);

      expect(MockSentry.captureException).not.toHaveBeenCalled();
      expect(storedHacsCache(event).domains).toEqual([
        "hacs_valid",
        "hacs_other",
      ]);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        bothCounted
      );
    });

    const hacsCacheWriteFails = (event) => {
      (event.env.KV.put as jest.Mock).mockImplementation(async (key: string) => {
        if (key === KV_KEY_HACS_DOMAINS) {
          throw Error("KV write failed");
        }
      });
    };

    it("Saving refreshed HACS domains fails - count them anyway", async () => {
      const event = hacsCacheEvent(
        cachedList({
          refresh_after: new Date().getTime() - 1,
          domains: ["hacs_stale"],
        })
      );
      hacsCacheWriteFails(event);

      await handleSchedule(event, MockSentry);

      expect(MockSentry.captureException).not.toHaveBeenCalled();
      expect(MockSentry.captureMessage).toHaveBeenCalledTimes(1);
      expect(MockSentry.captureMessage).toHaveBeenCalledWith(
        "Could not cache the HACS domains: KV write failed",
        "warning"
      );
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        bothCounted
      );
    });

    const hacsCacheReadFails = (event) => {
      (event.env.KV.getWithMetadata as jest.Mock).mockRejectedValue(
        Error("KV read failed")
      );
    };

    it("Reading the cached HACS domains fails - refresh from HACS and keep processing", async () => {
      const event = hacsCacheEvent(nothingCached);
      hacsCacheReadFails(event);

      await handleSchedule(event, MockSentry);

      expect(MockSentry.captureException).not.toHaveBeenCalled();
      expect(MockSentry.captureMessage).toHaveBeenCalledTimes(1);
      expect(MockSentry.captureMessage).toHaveBeenCalledWith(
        "Could not read the cached HACS domains: KV read failed",
        "warning"
      );
      expect(storedHacsCache(event).domains).toEqual(["hacs_valid"]);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        bothCounted
      );
    });

    it("Reading the cached HACS domains fails and HACS is down - fail the run", async () => {
      const event = hacsCacheEvent(nothingCached);
      hacsCacheReadFails(event);
      hacsDown();

      await handleSchedule(event, MockSentry);

      expect(MockSentry.captureMessage).toHaveBeenCalledTimes(1);
      expect(MockSentry.captureMessage).toHaveBeenCalledWith(
        "Could not read the cached HACS domains: KV read failed",
        "warning"
      );
      expectRunFailedOnHacs(event);
    });

    // The time limit runs out straight away rather than after the real delay.
    const neverAnswers = (silentUrl: string) => {
      (global as any).fetch = MockFetch = jest.fn(
        (url: string, init?: RequestInit) =>
          url === silentUrl
            ? new Promise((_, reject) => {
                const signal = init?.signal;
                if (signal?.aborted) reject(signal.reason);
                signal?.addEventListener("abort", () => reject(signal.reason));
              })
            : Promise.resolve({
                ok: true,
                json: jest.fn(async () =>
                  url === HACS_INTEGRATIONS_URL
                    ? { "1234": { domain: "hacs_valid" } }
                    : {
                        core: ["core_valid"],
                        custom: ["custom_valid"],
                        hassos: { rpi: "" },
                      }
                ),
              })
      );
      return jest
        .spyOn(AbortSignal, "timeout")
        .mockImplementation(() => AbortSignal.abort());
    };

    it("HACS never answers - give up on it and use the cache", async () => {
      const event = hacsCacheEvent(
        cachedList({
          refresh_after: new Date().getTime() - 1,
          domains: ["hacs_valid"],
        })
      );
      const timeout = neverAnswers(HACS_INTEGRATIONS_URL);

      try {
        await handleSchedule(event, MockSentry);
        expect(timeout).toHaveBeenCalledWith(FETCH_TIMEOUT);
      } finally {
        timeout.mockRestore();
      }

      expect(MockSentry.captureException).not.toHaveBeenCalled();
      expect(MockSentry.captureMessage).toHaveBeenCalledWith(
        expect.stringContaining("(using the cached list)"),
        "warning"
      );
      expectRetryNextRun(event);
      expect(event.env.KV.put).toHaveBeenCalledWith(
        KV_KEY_CUSTOM_INTEGRATIONS,
        bothCounted
      );
    });

    it("Brands never answers - give up and fail the run", async () => {
      const event = hacsCacheEvent(
        cachedList({
          refresh_after: new Date().getTime() + 60_000,
          domains: ["hacs_valid"],
        })
      );
      const timeout = neverAnswers(BRANDS_DOMAINS_URL);

      try {
        await handleSchedule(event, MockSentry);
      } finally {
        timeout.mockRestore();
      }

      expect(MockSentry.captureException).toHaveBeenCalledTimes(1);
      expect(event.env.KV.put).not.toHaveBeenCalledWith(
        KV_KEY_QUEUE,
        expect.any(String)
      );
    });

    it("Version is down - fail the run", async () => {
      const event = hacsCacheEvent(
        cachedList({
          refresh_after: new Date().getTime() + 60_000,
          domains: ["hacs_valid"],
        })
      );
      (global as any).fetch = MockFetch = jest.fn(async (url: string) => ({
        ok: url !== VERSION_URL,
        json: jest.fn(async () => ({
          core: ["core_valid"],
          custom: ["custom_valid"],
          hassos: { rpi: "" },
        })),
      }));

      await handleSchedule(event, MockSentry);

      expect(MockSentry.captureException).toHaveBeenCalledWith(
        Error("Could not get board list from version")
      );
      expect(event.env.KV.put).not.toHaveBeenCalledWith(
        KV_KEY_QUEUE,
        expect.any(String)
      );
    });

    it("Wait for reset", async () => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });

      (event.env.KV.get as jest.Mock).mockImplementation(async () => ({
        entries: [],
        process_complete: true,
        schema_version: SCHEMA_VERSION_QUEUE,
      }));

      await handleSchedule(event, MockSentry);

      expect(event.env.KV.get).toHaveBeenCalledWith(KV_KEY_QUEUE, "json");
      expect(MockSentry.setTag).toHaveBeenCalledWith(
        "scheduled-task",
        "PROCESS_QUEUE"
      );

      expect(event.env.KV.put).not.toHaveBeenCalled();
      expect(event.env.KV.list).not.toHaveBeenCalled();

      expect(MockSentry.addBreadcrumb).toHaveBeenCalledWith({
        message: "Process complete, waiting for reset",
      });
    });
  });

  describe("PROCESS_QUEUE month_ago", function () {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const snapshot = {
      integrations: { light: 1000, switch: 500 },
      reports_integrations: 400000,
    };

    const runFinalBatch = async (
      historyAgesDays: number[],
      getHistory: (key: string) => Promise<unknown>,
      storedAnalytics: unknown = null
    ) => {
      const event = MockedScheduledEvent({
        controller: { cron: ScheduledTask.PROCESS_QUEUE },
      });
      const now = new Date().getTime();
      const historyKeys = historyAgesDays.map(
        (days) => `${KV_PREFIX_HISTORY}:${now - days * DAY_MS}`
      );
      (event.env.KV.get as jest.Mock).mockImplementation(
        async (key: string) => {
          if (key === KV_KEY_QUEUE) {
            return {
              schema_version: SCHEMA_VERSION_QUEUE,
              process_complete: false,
              entries: [],
              data: createQueueData(),
            };
          }
          if (key.startsWith(`${KV_PREFIX_HISTORY}:`)) {
            return getHistory(key);
          }
          if (key === KV_KEY_CORE_ANALYTICS) {
            return storedAnalytics;
          }
          return null;
        }
      );
      (event.env.KV.list as jest.Mock).mockImplementation(
        async (data: { prefix: string }) => ({
          keys:
            data.prefix === KV_PREFIX_HISTORY
              ? historyKeys.map((name) => ({ name }))
              : [],
          list_complete: true,
        })
      );

      await handleSchedule(event, MockSentry);

      const stored = (event.env.KV.put as jest.Mock).mock.calls.find(
        ([key]) => key === KV_KEY_CORE_ANALYTICS
      );
      return { historyKeys, stored: stored && JSON.parse(stored[1]) };
    };

    it("uses the history entry closest to 30 days ago", async () => {
      const getHistory = jest.fn(async () => snapshot);
      const { historyKeys, stored } = await runFinalBatch(
        [45, 31, 20],
        getHistory
      );

      expect(getHistory).toHaveBeenCalledWith(historyKeys[1]);
      expect(stored.month_ago).toEqual({
        timestamp: Number(historyKeys[1].split(":")[1]),
        ...snapshot,
      });
    });

    it("skips a snapshot younger than 25 days", async () => {
      const getHistory = jest.fn(async () => snapshot);
      const { stored } = await runFinalBatch([3], getHistory);

      expect(getHistory).not.toHaveBeenCalled();
      expect(stored.month_ago).toBeUndefined();
    });

    it("prefers an older snapshot over a closer one that is too young", async () => {
      const getHistory = jest.fn(async () => snapshot);
      const { historyKeys } = await runFinalBatch([40, 24], getHistory);

      expect(getHistory).toHaveBeenCalledWith(historyKeys[0]);
    });

    it("keeps the stored snapshot and the day when the lookup fails", async () => {
      const error = new SyntaxError("corrupt history");
      const previous = { timestamp: 1, ...snapshot };
      const { stored } = await runFinalBatch(
        [30],
        async () => {
          throw error;
        },
        { schema_version: SCHEMA_VERSION_ANALYTICS, month_ago: previous }
      );

      expect(MockSentry.captureException).toHaveBeenCalledWith(error);
      expect(stored.month_ago).toEqual(previous);
    });
  });
});
