import {
  createQueueData,
  SCHEMA_VERSION_ANALYTICS,
  SCHEMA_VERSION_QUEUE,
} from "../../src/data";
import { migrateAnalyticsData, migrateQueue } from "../../src/utils/migrate";
import { MockedSentry } from "../mock";

describe("migrateAnalyticsData", function () {
  let MockSentry;

  beforeEach(() => {
    MockSentry = MockedSentry();
  });

  it("migrate from no version", function () {
    const data = {
      "2": { active_installations: 2 },
      "4": { active_installations: 4 },
      "1": { active_installations: 1 },
      "3": { active_installations: 3 },
      "5": { reports_integrations: 1337, active_installations: 5 },
    };
    const migrated = migrateAnalyticsData(data);

    expect(migrated.history[0].active_installations).toBe(1);
    expect(migrated.history.length).toBe(4);
    expect(migrated.current.reports_integrations).toBe(1337);
    expect(migrated.current.extended_data_from).toBe(5);
  });

  it("migrate from no data", function () {
    expect(migrateAnalyticsData(null).schema_version).toBe(
      SCHEMA_VERSION_ANALYTICS
    );

    expect(migrateAnalyticsData(undefined).schema_version).toBe(
      SCHEMA_VERSION_ANALYTICS
    );

    expect(migrateAnalyticsData({}).schema_version).toBe(
      SCHEMA_VERSION_ANALYTICS
    );
  });
  it("migrate from lower than 2", function () {
    expect(
      migrateAnalyticsData({}).current.operating_system.versions
    ).toBeDefined();
    expect(
      migrateAnalyticsData({}).current.operating_system.boards
    ).toBeDefined();
    expect(
      migrateAnalyticsData({ current: { active_installations: 1337 } }).current
        .active_installations
    ).toBe(1337);
  });

  it("migrate from lower than 3", function () {
    expect(migrateAnalyticsData({}).current.reports_addons).toBeDefined();
    expect(
      migrateAnalyticsData({ current: { active_installations: 1337 } }).current
        .active_installations
    ).toBe(1337);
  });
});

describe("migrateQueue", function () {
  const uuid = "0123456789abcdef0123456789abcdef";
  const queue = (schema_version: number, entries: string[]) => ({
    schema_version,
    process_complete: false,
    entries,
    data: createQueueData(),
  });

  it("migrate from 15: entries become bare uuids", function () {
    const entries = [`uuid:${uuid}`, `uuid:uuid:${uuid.slice(5)}`];
    expect(migrateQueue(queue(15, entries))).toEqual(
      queue(SCHEMA_VERSION_QUEUE, [uuid, `uuid:${uuid.slice(5)}`])
    );
  });

  it("migrate from 15: complete queue stays complete", function () {
    const migrated = migrateQueue({ ...queue(15, []), process_complete: true });
    expect(migrated.schema_version).toBe(SCHEMA_VERSION_QUEUE);
    expect(migrated.process_complete).toBe(true);
  });

  it("current version is unchanged", function () {
    expect(migrateQueue(queue(SCHEMA_VERSION_QUEUE, [uuid]))).toEqual(
      queue(SCHEMA_VERSION_QUEUE, [uuid])
    );
  });

  it("unknown version is unchanged", function () {
    expect(migrateQueue(queue(14, [`uuid:${uuid}`]))).toEqual(
      queue(14, [`uuid:${uuid}`])
    );
  });
});
