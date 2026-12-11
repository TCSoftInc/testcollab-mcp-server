// TCV-7234: create a test dataset with rows and link datasets to test cases, against
// API shapes recorded from a local tc-api. TCV-7247: rename a dataset and replace its table.
// TCV-7248: get a dataset by ID or through its test case, and list a project's datasets.
// TCV-7234: unlink a dataset from a test case.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithContext } from "../../src/context.js";
import { handleCreateTestDataset, createTestDatasetSchema } from "../../src/tools/test-datasets/create.js";
import { handleLinkTestDataset, stepParameters } from "../../src/tools/test-datasets/link.js";
import { handleUpdateTestDataset, updateTestDatasetSchema } from "../../src/tools/test-datasets/update.js";
import { handleUnlinkTestDataset, unlinkTestDatasetSchema } from "../../src/tools/test-datasets/unlink.js";
import { getTestDatasetSchema, handleGetTestDataset, handleListTestDatasets, listTestDatasetsSchema } from "../../src/tools/test-datasets/get.js";
import { relationId, type ApiRecord, type ToolResult } from "../../src/tools/test-plans/shared.js";

const context = { apiToken: "dataset-tool-token", apiUrl: "http://localhost:1337", defaultProjectId: 8 };
const project = { id: 8, name: "Ent St P2", company: 5004 };
const signIn = {
  id: 1724, project, trash_entry: null,
  steps: [{ step: "<p>Enter {{username}} and {{password}}</p>", expected_result: "The dashboard greets {{Username}}" }],
  steps_parsed: [
    { step: "<p>Enter {{username}} and {{password}}</p>", expected_result: "The dashboard greets {{Username}}" },
    { step: "Paste {{secrets.API_KEY}}", expected_result: null },
  ],
};
// A reusable step brings its placeholders through steps_parsed; steps only refers to it.
const reset = {
  id: 1725, project,
  steps: [{ step: "", expected_result: null, reusable_step_id: 4 }],
  steps_parsed: JSON.stringify([{ step: "Request a reset link for {{username}}", expected_result: "A mail goes to {{email}}" }]),
};
const plain = { id: 1726, project, steps: [{ step: "Open the home page", expected_result: "It loads" }], steps_parsed: [{ step: "Open the home page", expected_result: "It loads" }] };
const otherProjectCase = { id: 1800, project: { id: 9 }, steps_parsed: [{ step: "{{username}}" }] };
// TCV-7246: the steps use a placeholder, but the datasets of these tests have no column of that name.
const contact = { id: 1729, project, steps_parsed: [{ step: "Type {{email}}", expected_result: "A mail goes to {{Email}}" }] };
const users = { id: 3, name: "Users", project, parameters: [{ key: 1, field: "username", deleted: false }, { key: 2, field: "old", deleted: true }], datarows: [{ 1: "alice" }] };
// TCV-7247: a dataset the web app's dataset page edited; it keeps a removed column as deleted.
const logins = () => ({
  id: 6, name: "Logins", project, is_bdd_managed: false,
  parameters: [{ key: 1, field: "username", deleted: false }, { key: 2, field: "password", deleted: false }, { key: 3, field: "pin", deleted: true }],
  datarows: [{ 1: "alice", 2: "secret-1", 3: "" }],
});

let datasets: Map<number, ApiRecord>;
let links: Map<number, number[]>;
let calls: Array<{ method: string; url: URL; body: any }>;
let createReply: unknown;
let linkReply: unknown;
let unlinkReply: unknown;

const unpack = (result: ToolResult) => JSON.parse(result.content[0]!.text);
const create = (args: unknown) => runWithContext(context, () => handleCreateTestDataset(args));
const link = (args: unknown) => runWithContext(context, () => handleLinkTestDataset(args));
const unlink = (args: unknown) => runWithContext(context, () => handleUnlinkTestDataset(args));
const update = (args: unknown) => runWithContext(context, () => handleUpdateTestDataset(args));
const get = (args: unknown) => runWithContext(context, () => handleGetTestDataset(args));
const list = (args: unknown) => runWithContext(context, () => handleListTestDatasets(args));
const writes = () => calls.filter(call => call.method !== "GET").map(call => `${call.method} ${call.url.pathname}`);

beforeEach(() => {
  datasets = new Map([[1, { id: 1, name: "fff", project, parameters: [{ key: 1, field: "user", deleted: false }], datarows: [{ 1: "aaas" }] }], [3, users], [6, logins()]]);
  links = new Map([[2, [1]]]);
  calls = [];
  createReply = undefined;
  linkReply = undefined;
  unlinkReply = undefined;
  const cases = new Map<number, ApiRecord>([[2, { ...signIn, id: 2 }], [1724, signIn], [1725, reset], [1726, plain], [1729, contact], [1800, otherProjectCase]]);
  vi.stubGlobal("fetch", vi.fn(async (address: string, options: RequestInit) => {
    const url = new URL(address);
    const method = options.method || "GET";
    const body = options.body ? JSON.parse(String(options.body)) : undefined;
    calls.push({ method, url, body });
    expect(url.searchParams.get("token")).toBe(context.apiToken);
    const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    const id = Number(url.pathname.split("/")[2]);
    // The name lookup of create sends name; list_test_datasets (TCV-7248) pages with _start.
    if (method === "GET" && url.pathname === "/testdatasets") {
      expect(url.searchParams.get("project")).toBe("8");
      const name = url.searchParams.get("name")?.toLowerCase();
      const part = url.searchParams.get("name_contains")?.toLowerCase();
      const start = Number(url.searchParams.get("_start") || 0);
      const rows = [...datasets.values()].filter(row => relationId(row.project) === 8
        && (name === undefined || row.name.toLowerCase() === name) && (part === undefined || row.name.toLowerCase().includes(part)));
      return reply(rows.slice(start, start + Number(url.searchParams.get("_limit"))));
    }
    if (method === "GET" && url.pathname === "/testdatasets/getLatest") {
      // tc-api's own reply for an unknown case (api/testdataset/services/Testdataset.js getLatest).
      if (!cases.has(Number(url.searchParams.get("testcase")))) return reply({ status: false, message: "Test case not found" });
      return reply((links.get(Number(url.searchParams.get("testcase"))) || []).map(datasetId => ({ ...datasets.get(datasetId), project: 8 })));
    }
    if (method === "GET" && url.pathname.startsWith("/testdatasets/")) return datasets.has(id) ? reply(datasets.get(id)) : reply({ statusCode: 404, message: "Not Found" }, 404);
    if (method === "GET" && url.pathname.startsWith("/testcases/")) {
      expect(url.searchParams.get("parse_rs")).toBe("1");
      return cases.has(id) ? reply(cases.get(id)) : reply({ statusCode: 404, error: "Not Found", message: "Resource not found" }, 404);
    }
    if (method === "POST" && url.pathname === "/testdatasets") {
      if (createReply !== undefined) return reply(createReply);
      const created = { id: 12, ...body, project, created_by: { id: 5011 }, is_bdd_managed: false };
      datasets.set(12, created);
      return reply(created);
    }
    if (method === "POST" && url.pathname === "/testdatasets/link") {
      if (linkReply !== undefined) return reply(linkReply);
      links.set(body.testcase, body.testdataset);
      return reply({ status: true, message: "Datasets linked" });
    }
    // TCV-7234: tc-api removes only the links whose dataset ID is in the list (includes(), so
    // strict types), and answers success when it removes nothing.
    if (method === "POST" && url.pathname === "/testdatasets/unlink") {
      if (unlinkReply !== undefined) return reply(unlinkReply);
      links.set(body.testcase, (links.get(body.testcase) || []).filter(datasetId => !body.testdataset.includes(datasetId)));
      return reply({ status: true, message: "Datasets unlinked" });
    }
    // TCV-7247: tc-api's two refusals of an update (api/testdataset/services/Testdataset.js).
    if (method === "PUT" && url.pathname.startsWith("/testdatasets/")) {
      const refuse = (message: string) => reply({ statusCode: 422, error: "Unprocessable Entity", message }, 422);
      if (datasets.get(id)!.is_bdd_managed) return refuse("This test dataset comes from a feature file in Git. Only tc sync can change or delete it.");
      if ([...datasets.values()].some(row => row.id !== id && row.name.toLowerCase() === body.name.toLowerCase())) return refuse("Dataset with same name already exists");
      const updated = { ...datasets.get(id), ...body, project };
      datasets.set(id, updated);
      return reply(updated);
    }
    throw new Error(`Unexpected request ${method} ${url.pathname}`);
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("create_test_dataset", () => {
  it("creates the dataset in the web app's format and links it to a case whose steps use its columns", async () => {
    const result = await create({ name: " Users 2 ", columns: ["username", "password"], rows: [["alice", "secret-1"], ["bob", 12345], ["carol", null], ["dave", true]], test_case_id: 1724 });
    expect(result.isError).toBeUndefined();
    expect(unpack(result)).toEqual({
      testDataset: { id: 12, name: "Users 2", columns: ["username", "password"], rowCount: 4 },
      linkedTestCaseId: 1724,
      warnings: [],
    });
    expect(calls.map(call => `${call.method} ${call.url.pathname}`)).toEqual([
      "GET /testcases/1724", "GET /testdatasets/getLatest", "GET /testdatasets", "POST /testdatasets", "POST /testdatasets/link",
    ]);
    expect(calls[3]!.body).toEqual({
      project: 8, name: "Users 2",
      parameters: [{ key: 1, field: "username", deleted: false }, { key: 2, field: "password", deleted: false }],
      datarows: [{ 1: "alice", 2: "secret-1" }, { 1: "bob", 2: "12345" }, { 1: "carol", 2: "" }, { 1: "dave", 2: "true" }],
    });
    expect(calls[4]!.body).toEqual({ project: 8, testcase: 1724, testdataset: [12] });
  });

  it("creates a dataset with no test case and reads nothing else", async () => {
    const result = await create({ project_id: 8, name: "Cards", columns: ["number"], rows: [["4111"]] });
    expect(unpack(result)).toMatchObject({ testDataset: { id: 12, rowCount: 1 }, linkedTestCaseId: null, warnings: [] });
    expect(writes()).toEqual(["POST /testdatasets"]);
  });

  it("warns about placeholders of the linked case that match no column", async () => {
    const result = await create({ name: "Only names", columns: ["USERNAME"], rows: [["alice"]], test_case_id: 1724 });
    expect(unpack(result).warnings).toEqual(["The steps use {{password}}, but the dataset has no column with that name. A run shows it as written."]);
  });

  it("refuses a name the project already has and returns that dataset's ID", async () => {
    const result = await create({ name: "USERS", columns: ["username"], rows: [["alice"]] });
    expect(result.isError).toBe(true);
    expect(unpack(result).error.message).toBe('Project 8 already has a test dataset named "Users" (ID 3). Link it with link_test_dataset, or use another name.');
    expect(writes()).toEqual([]);
  });

  it.each([
    [{ columns: ["user", "User"], rows: [["a", "b"]] }, 'Column "User" appears more than once; column names ignore case'],
    [{ columns: ["user", "password"], rows: [["a", "b"], ["c"]] }, "Each row needs one value per column (2); row 2 has 1"],
  ])("refuses an inconsistent table before any request: %j", async (table, message) => {
    const result = await create({ name: "Broken", ...table });
    expect(unpack(result).error.message).toBe(message);
    expect(calls).toEqual([]);
  });

  it.each([
    [{ name: "x", columns: ["{{username}}"], rows: [["a"]] }],
    [{ name: "x", columns: [" "], rows: [["a"]] }],
    [{ name: "x", columns: [], rows: [["a"]] }],
    [{ name: "x", columns: ["a"], rows: [] }],
    [{ name: "x", columns: ["a"], rows: [[{ value: 1 }]] }],
    [{ name: "x".repeat(251), columns: ["a"], rows: [["a"]] }],
    [{ name: "x", columns: ["a"], rows: [["a"]], parameters: [] }],
  ])("validates the input shape: %j", async (input) => {
    expect(createTestDatasetSchema.safeParse(input).success).toBe(false);
    expect(unpack(await create(input)).error.code).toBe("VALIDATION_ERROR");
    expect(calls).toEqual([]);
  });

  it("checks the case before it creates anything", async () => {
    const plainCase = unpack(await create({ name: "Plain", columns: ["x"], rows: [["1"]], test_case_id: 1726 }));
    expect(plainCase.error.message).toContain("Test case 1726 has no {{parameter}} in its steps");
    const linkedCase = unpack(await create({ name: "Second", columns: ["user"], rows: [["1"]], test_case_id: 2 }));
    expect(linkedCase.error.message).toBe('Test case 2 already has test dataset "fff" (ID 1). A test case has one dataset; unlink that one with unlink_test_dataset first.');
    const foreignCase = unpack(await create({ name: "Foreign", columns: ["username"], rows: [["1"]], test_case_id: 1800 }));
    expect(foreignCase.error.message).toBe("Test case 1800 was not found in project 8");
    const missingCase = unpack(await create({ name: "Missing", columns: ["username"], rows: [["1"]], test_case_id: 404 }));
    expect(missingCase.error.message).toBe("Test case 404 was not found in project 8");
    // TCV-7246
    const unmatchedCase = unpack(await create({ name: "Unmatched", columns: ["username", "password"], rows: [["1", "2"]], test_case_id: 1729 }));
    expect(unmatchedCase.error.message).toBe("Test case 1729 has no {{parameter}} that matches a dataset column. Its steps use {{email}}, and the dataset has these columns: username, password. Write a dataset column into its steps as a placeholder with update_test_case, or use a dataset whose columns match its placeholders.");
    expect(writes()).toEqual([]);
  });

  it("explains a server that does not create datasets", async () => {
    createReply = false;
    const result = await create({ name: "Off", columns: ["a"], rows: [["1"]] });
    expect(unpack(result).error.message).toBe("TestCollab did not create the test dataset; test datasets may be turned off on this server");
  });

  it("names the created dataset when the link fails afterwards", async () => {
    linkReply = { status: false, message: "Your company plan does not have this feature" };
    const result = await create({ name: "Users 3", columns: ["username", "password"], rows: [["a", "b"]], test_case_id: 1724 });
    expect(unpack(result).error.message).toBe("Test dataset 12 was created, but linking it to test case 1724 failed: Your company plan does not have this feature. Retry with link_test_dataset.");
  });
});

describe("link_test_dataset", () => {
  it("links an existing dataset to another case and uses the steps of its reusable steps", async () => {
    const result = await link({ test_case_id: 1725, test_dataset_id: 3 });
    expect(result.isError).toBeUndefined();
    expect(unpack(result)).toEqual({
      testCaseId: 1725,
      testDataset: { id: 3, name: "Users", columns: ["username"] },
      warnings: ["The steps use {{email}}, but the dataset has no column with that name. A run shows it as written."],
    });
    expect(calls.find(call => call.method === "POST")!.body).toEqual({ project: 8, testcase: 1725, testdataset: [3] });
  });

  it("links the same dataset again without an error", async () => {
    links.set(1725, [3]);
    expect((await link({ test_case_id: 1725, test_dataset_id: 3 })).isError).toBeUndefined();
  });

  it("refuses a case without placeholders, a case with another dataset, and a dataset of another project", async () => {
    expect(unpack(await link({ test_case_id: 1726, test_dataset_id: 3 })).error.message).toContain("Test case 1726 has no {{parameter}} in its steps");
    expect(unpack(await link({ test_case_id: 2, test_dataset_id: 3 })).error.message).toContain('already has test dataset "fff" (ID 1)');
    datasets.set(5, { id: 5, name: "Elsewhere", project: { id: 9 }, parameters: [] });
    expect(unpack(await link({ test_case_id: 1725, test_dataset_id: 5 })).error.message).toBe("Test dataset 5 was not found in project 8");
    expect(unpack(await link({ test_case_id: 1725, test_dataset_id: 404 })).error.message).toBe("Test dataset 404 was not found in project 8");
    expect(writes()).toEqual([]);
  });

  // TCV-7246: the web app offers a dataset to a case only when they share a column name.
  it("refuses a dataset whose columns match none of the placeholders of the case", async () => {
    const result = await link({ test_case_id: 1729, test_dataset_id: 3 });
    expect(result.isError).toBe(true);
    expect(unpack(result).error.message).toBe("Test case 1729 has no {{parameter}} that matches a dataset column. Its steps use {{email}}, and the dataset has these columns: username. Write a dataset column into its steps as a placeholder with update_test_case, or use a dataset whose columns match its placeholders.");
    expect(writes()).toEqual([]);
  });

  it("reports an API refusal sent as a failure envelope", async () => {
    linkReply = { status: false, message: "Your company plan does not have this feature" };
    const result = await link({ test_case_id: 1725, test_dataset_id: 3 });
    expect(result.isError).toBe(true);
    expect(unpack(result).error.message).toBe("Your company plan does not have this feature");
  });
});

describe("unlink_test_dataset", () => {
  it("unlinks the dataset of a case with numeric IDs and warns about the placeholders that remain", async () => {
    const result = await unlink({ test_case_id: 2, test_dataset_id: 1 });
    expect(result.isError).toBeUndefined();
    expect(unpack(result)).toEqual({
      testCaseId: 2,
      unlinkedTestDataset: { id: 1, name: "fff" },
      warnings: ["The steps still use {{username}}, {{password}}. Without a dataset, a run shows them as written. Remove them with update_test_case, or link another dataset with link_test_dataset."],
    });
    expect(calls.find(call => call.method === "POST")!.body).toEqual({ project: 8, testcase: 2, testdataset: [1] });
    expect(links.get(2)).toEqual([]);
  });

  it("keeps the other links of a case that has several datasets", async () => {
    links.set(1725, [3, 6]);
    expect((await unlink({ test_case_id: 1725, test_dataset_id: 6 })).isError).toBeUndefined();
    expect(links.get(1725)).toEqual([3]);
  });

  it("lets a case take another dataset after the unlink", async () => {
    expect(unpack(await link({ test_case_id: 2, test_dataset_id: 3 })).error.message).toContain("unlink that one with unlink_test_dataset first");
    await unlink({ test_case_id: 2, test_dataset_id: 1 });
    expect((await link({ test_case_id: 2, test_dataset_id: 3 })).isError).toBeUndefined();
    expect(links.get(2)).toEqual([3]);
  });

  it("refuses a dataset that is not linked, a dataset of tc sync, and a case or dataset of another project before any write", async () => {
    expect(unpack(await unlink({ test_case_id: 1724, test_dataset_id: 3 })).error.message).toBe(
      "Test dataset 3 is not linked to test case 1724. get_test_dataset with test_case_id gives the dataset of the case.",
    );
    datasets.set(7, { id: 7, name: "Outline", project, parameters: [], is_bdd_managed: 1 });
    links.set(1724, [7]);
    expect(unpack(await unlink({ test_case_id: 1724, test_dataset_id: 7 })).error.message).toContain("comes from a feature file in Git");
    expect(unpack(await unlink({ test_case_id: 1800, test_dataset_id: 1 })).error.message).toBe("Test case 1800 was not found in project 8");
    expect(unpack(await unlink({ test_case_id: 404, test_dataset_id: 1 })).error.message).toBe("Test case 404 was not found in project 8");
    datasets.set(5, { id: 5, name: "Elsewhere", project: { id: 9 }, parameters: [] });
    expect(unpack(await unlink({ test_case_id: 2, test_dataset_id: 5 })).error.message).toBe("Test dataset 5 was not found in project 8");
    expect(writes()).toEqual([]);
  });

  it("returns no warning for a case without placeholders", async () => {
    links.set(1726, [3]);
    expect(unpack(await unlink({ test_case_id: 1726, test_dataset_id: 3 })).warnings).toEqual([]);
  });

  it("reports an API refusal sent as a failure envelope", async () => {
    unlinkReply = { status: false, message: "Testcase not found" };
    const result = await unlink({ test_case_id: 2, test_dataset_id: 1 });
    expect(result.isError).toBe(true);
    expect(unpack(result).error.message).toBe("Testcase not found");
  });

  it.each([
    [{ test_case_id: 2 }],
    [{ test_case_id: 2, test_dataset_id: "1" }],
    [{ test_case_id: 2, test_dataset_id: 1, test_dataset_ids: [1] }],
  ])("validates the input shape: %j", async (input) => {
    expect(unlinkTestDatasetSchema.safeParse(input).success).toBe(false);
    expect(unpack(await unlink(input)).error.code).toBe("VALIDATION_ERROR");
    expect(calls).toEqual([]);
  });
});

describe("update_test_dataset", () => {
  it("replaces the table in the web app's format: a column keeps its key, a new one takes the next key, a removed one stays deleted", async () => {
    const result = await update({ test_dataset_id: 6, columns: ["Email", "USERNAME", "pin"], rows: [["a@example.com", "alice", 1234], ["b@example.com", "bob", null]] });
    expect(result.isError).toBeUndefined();
    expect(unpack(result)).toEqual({
      testDataset: { id: 6, name: "Logins", columns: ["Email", "USERNAME", "pin"], rowCount: 2 },
      warnings: ['Column "password" was removed. Steps that still use {{password}} show it as written in a run.'],
    });
    expect(calls.map(call => `${call.method} ${call.url.pathname}?${call.url.searchParams.get("project")}`)).toEqual(["GET /testdatasets/6?8", "PUT /testdatasets/6?null"]);
    expect(calls[1]!.body).toEqual({
      project: 8, name: "Logins",
      parameters: [
        { key: 4, field: "Email", deleted: false }, { key: 1, field: "USERNAME", deleted: false },
        { key: 3, field: "pin", deleted: false }, { key: 2, field: "password", deleted: true },
      ],
      datarows: [{ 4: "a@example.com", 1: "alice", 3: "1234" }, { 4: "b@example.com", 1: "bob", 3: "" }],
    });
  });

  it("renames a dataset and sends its stored columns and rows back unchanged", async () => {
    const result = await update({ project_id: 8, test_dataset_id: 6, name: " Sign-in logins " });
    expect(unpack(result)).toEqual({
      testDataset: { id: 6, name: "Sign-in logins", columns: ["username", "password"], rowCount: 1 },
      warnings: [],
    });
    const { parameters, datarows } = logins();
    expect(calls[1]!.body).toEqual({ project: 8, name: "Sign-in logins", parameters, datarows });
  });

  it("renames and replaces the table in one call", async () => {
    const result = await update({ test_dataset_id: 6, name: "Logins 2", columns: ["username", "password"], rows: [["carol", "secret-3"]] });
    expect(unpack(result).testDataset).toEqual({ id: 6, name: "Logins 2", columns: ["username", "password"], rowCount: 1 });
    expect(calls[1]!.body.datarows).toEqual([{ 1: "carol", 2: "secret-3" }]);
  });

  it("refuses a dataset of another project and an unknown ID before any write", async () => {
    datasets.set(5, { id: 5, name: "Elsewhere", project: { id: 9 }, parameters: [], datarows: [] });
    expect(unpack(await update({ test_dataset_id: 5, name: "Mine now" })).error.message).toBe("Test dataset 5 was not found in project 8");
    expect(unpack(await update({ test_dataset_id: 404, name: "Missing" })).error.message).toBe("Test dataset 404 was not found in project 8");
    expect(writes()).toEqual([]);
  });

  it.each([
    [{ columns: ["username"] }, "Give columns and rows together: they replace the whole table"],
    [{ name: "Logins", rows: [["alice"]] }, "Give columns and rows together: they replace the whole table"],
    [{}, "Give a new name, new columns and rows, or both"],
    [{ columns: ["user", "User"], rows: [["a", "b"]] }, 'Column "User" appears more than once; column names ignore case'],
    [{ columns: ["user", "password"], rows: [["a"]] }, "Each row needs one value per column (2); row 1 has 1"],
  ])("refuses an incomplete or inconsistent update before any request: %j", async (input, message) => {
    expect(unpack(await update({ test_dataset_id: 6, ...input })).error.message).toBe(message);
    expect(calls).toEqual([]);
  });

  it.each([
    [{ name: "x" }],
    [{ test_dataset_id: 0, name: "x" }],
    [{ test_dataset_id: 6, name: " " }],
    [{ test_dataset_id: 6, name: "x".repeat(251) }],
    [{ test_dataset_id: 6, columns: ["{{username}}"], rows: [["a"]] }],
    [{ test_dataset_id: 6, columns: [], rows: [] }],
    [{ test_dataset_id: 6, name: "x", parameters: [] }],
  ])("validates the input shape: %j", async (input) => {
    expect(updateTestDatasetSchema.safeParse(input).success).toBe(false);
    expect(unpack(await update(input)).error.code).toBe("VALIDATION_ERROR");
    expect(calls).toEqual([]);
  });

  it("passes on tc-api's refusal of a dataset synced from a feature file and of a taken name", async () => {
    datasets.set(7, { ...logins(), id: 7, name: "Checkout outline", is_bdd_managed: true });
    const synced = await update({ test_dataset_id: 7, columns: ["card"], rows: [["4111"]] });
    expect(synced.isError).toBe(true);
    expect(unpack(synced).error.message).toContain("This test dataset comes from a feature file in Git. Only tc sync can change or delete it.");
    expect(unpack(await update({ test_dataset_id: 6, name: "users" })).error.message).toContain("Dataset with same name already exists");
    expect(datasets.get(6)).toEqual(logins());
  });
});

// TCV-7248: reads only; the table comes back in the shape create and update take.
describe("get_test_dataset", () => {
  it("returns a dataset's columns and rows by ID, without its removed column", async () => {
    const result = await get({ test_dataset_id: 6 });
    expect(result.isError).toBeUndefined();
    expect(unpack(result)).toEqual({
      testDataset: { id: 6, name: "Logins", isBddManaged: false, columns: ["username", "password"], rowCount: 1, rows: [["alice", "secret-1"]] },
    });
    expect(calls.map(call => `${call.method} ${call.url.pathname}?${call.url.searchParams.get("project")}`)).toEqual(["GET /testdatasets/6?8"]);
  });

  it("gives every value as text, an empty cell as an empty string, and leaves out row keys that are not columns", async () => {
    // A dataset tc sync made: JSON text, the Examples index under its own keys, a number from the API.
    datasets.set(8, {
      id: 8, name: "Checkout outline", project, is_bdd_managed: 1,
      parameters: JSON.stringify([{ key: 1, field: "card" }, { key: 2, field: "cvv", deleted: true }, { key: 3, field: "amount" }]),
      datarows: JSON.stringify([{ 1: "4111", 2: "123", 3: 25, bdd_example_index: "1.1", bdd_example_name: "Cards" }, { 1: null }]),
    });
    expect(unpack(await get({ project_id: 8, test_dataset_id: 8 })).testDataset).toEqual({
      id: 8, name: "Checkout outline", isBddManaged: true, columns: ["card", "amount"], rowCount: 2, rows: [["4111", "25"], ["", ""]],
    });
  });

  it("returns the dataset linked to a test case", async () => {
    const result = await get({ test_case_id: 2 });
    expect(unpack(result)).toEqual({ testDataset: { id: 1, name: "fff", isBddManaged: false, columns: ["user"], rowCount: 1, rows: [["aaas"]] } });
    expect(calls.map(call => `${call.method} ${call.url.pathname}?${call.url.searchParams}`)).toEqual([
      `GET /testdatasets/getLatest?project=8&testcase=2&token=${context.apiToken}`,
    ]);
  });

  it("refuses a dataset of another project, an unknown dataset or case, and a case with no dataset or several", async () => {
    datasets.set(5, { id: 5, name: "Elsewhere", project: { id: 9 }, parameters: [], datarows: [] });
    expect(unpack(await get({ test_dataset_id: 5 })).error.message).toBe("Test dataset 5 was not found in project 8");
    expect(unpack(await get({ test_dataset_id: 404 })).error.message).toBe("Test dataset 404 was not found in project 8");
    expect(unpack(await get({ test_case_id: 404 })).error.message).toBe("Test case not found");
    expect(unpack(await get({ test_case_id: 1724 })).error.message).toBe(
      "Test case 1724 has no test dataset. Create one with create_test_dataset and test_case_id, or link one with link_test_dataset.",
    );
    links.set(1725, [3, 6]);
    expect(unpack(await get({ test_case_id: 1725 })).error.message).toBe('Test case 1725 has 2 test datasets: "Users" (ID 3), "Logins" (ID 6). Get one with test_dataset_id.');
    expect(writes()).toEqual([]);
  });

  it.each([
    [{}, "Give either test_dataset_id or test_case_id"],
    [{ test_dataset_id: 6, test_case_id: 2 }, "Give either test_dataset_id or test_case_id"],
  ])("needs exactly one ID: %j", async (input, message) => {
    expect(unpack(await get(input)).error.message).toBe(message);
    expect(calls).toEqual([]);
  });

  it.each([
    [{ test_dataset_id: 0 }],
    [{ test_case_id: "2" }],
    [{ test_dataset_id: 6, name: "Logins" }],
  ])("validates the input shape: %j", async (input) => {
    expect(getTestDatasetSchema.safeParse(input).success).toBe(false);
    expect(unpack(await get(input)).error.code).toBe("VALIDATION_ERROR");
    expect(calls).toEqual([]);
  });
});

describe("list_test_datasets", () => {
  it("lists the datasets of the project with their columns and number of rows, without the rows", async () => {
    const result = await list({});
    expect(result.isError).toBeUndefined();
    expect(unpack(result)).toEqual({
      testDatasets: [
        { id: 1, name: "fff", isBddManaged: false, columns: ["user"], rowCount: 1 },
        { id: 3, name: "Users", isBddManaged: false, columns: ["username"], rowCount: 1 },
        { id: 6, name: "Logins", isBddManaged: false, columns: ["username", "password"], rowCount: 1 },
      ],
    });
    expect(calls.map(call => `${call.method} ${call.url.pathname}?${call.url.searchParams}`)).toEqual([
      `GET /testdatasets?project=8&_limit=100&_start=0&_sort=id%3AASC&token=${context.apiToken}`,
    ]);
  });

  it("passes the name filter to the API and reads every page", async () => {
    expect(unpack(await list({ name_contains: " LOG " })).testDatasets.map((row: ApiRecord) => row.name)).toEqual(["Logins"]);
    expect(calls[0]!.url.searchParams.get("name_contains")).toBe("LOG");

    calls = [];
    for (let id = 100; id < 250; id++) datasets.set(id, { id, name: `Batch ${id}`, project, parameters: [{ key: 1, field: "n" }], datarows: [{ 1: String(id) }] });
    const all = unpack(await list({ project_id: 8, name_contains: "batch" })).testDatasets;
    expect(all).toHaveLength(150);
    expect(all[149]).toEqual({ id: 249, name: "Batch 249", isBddManaged: false, columns: ["n"], rowCount: 1 });
    expect(calls.map(call => call.url.searchParams.get("_start"))).toEqual(["0", "100"]);
    expect(writes()).toEqual([]);
  });

  it.each([
    [{ name_contains: " " }],
    [{ name: "Logins" }],
    [{ project_id: -1 }],
  ])("validates the input shape: %j", async (input) => {
    expect(listTestDatasetsSchema.safeParse(input).success).toBe(false);
    expect(unpack(await list(input)).error.code).toBe("VALIDATION_ERROR");
    expect(calls).toEqual([]);
  });
});

describe("step parameters", () => {
  it("reads steps and expected results once per name, ignoring case and secrets", () => {
    expect(stepParameters(signIn)).toEqual(["username", "password"]);
    expect(stepParameters({ steps_parsed: "not json", steps: [{ step: "{{ a }} {{b}}", expectedResult: "{{c}}" }] })).toEqual(["a", "b", "c"]);
    expect(stepParameters({ steps_parsed: null, steps: null })).toEqual([]);
  });
});
