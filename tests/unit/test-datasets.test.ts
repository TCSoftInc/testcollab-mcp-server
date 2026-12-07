// TCV-7234: create a test dataset with rows and link datasets to test cases, against
// API shapes recorded from a local tc-api.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithContext } from "../../src/context.js";
import { handleCreateTestDataset, createTestDatasetSchema } from "../../src/tools/test-datasets/create.js";
import { handleLinkTestDataset, stepParameters } from "../../src/tools/test-datasets/link.js";
import type { ApiRecord, ToolResult } from "../../src/tools/test-plans/shared.js";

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
const users = { id: 3, name: "Users", project, parameters: [{ key: 1, field: "username", deleted: false }, { key: 2, field: "old", deleted: true }], datarows: [{ 1: "alice" }] };

let datasets: Map<number, ApiRecord>;
let links: Map<number, number[]>;
let calls: Array<{ method: string; url: URL; body: any }>;
let createReply: unknown;
let linkReply: unknown;

const unpack = (result: ToolResult) => JSON.parse(result.content[0]!.text);
const create = (args: unknown) => runWithContext(context, () => handleCreateTestDataset(args));
const link = (args: unknown) => runWithContext(context, () => handleLinkTestDataset(args));
const writes = () => calls.filter(call => call.method !== "GET").map(call => `${call.method} ${call.url.pathname}`);

beforeEach(() => {
  datasets = new Map([[1, { id: 1, name: "fff", project, parameters: [{ key: 1, field: "user", deleted: false }], datarows: [{ 1: "aaas" }] }], [3, users]]);
  links = new Map([[2, [1]]]);
  calls = [];
  createReply = undefined;
  linkReply = undefined;
  const cases = new Map<number, ApiRecord>([[2, { ...signIn, id: 2 }], [1724, signIn], [1725, reset], [1726, plain], [1800, otherProjectCase]]);
  vi.stubGlobal("fetch", vi.fn(async (address: string, options: RequestInit) => {
    const url = new URL(address);
    const method = options.method || "GET";
    const body = options.body ? JSON.parse(String(options.body)) : undefined;
    calls.push({ method, url, body });
    expect(url.searchParams.get("token")).toBe(context.apiToken);
    const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    const id = Number(url.pathname.split("/")[2]);
    if (method === "GET" && url.pathname === "/testdatasets") {
      expect(url.searchParams.get("project")).toBe("8");
      const name = url.searchParams.get("name")!.toLowerCase();
      return reply([...datasets.values()].filter(row => row.name.toLowerCase() === name).slice(0, Number(url.searchParams.get("_limit"))));
    }
    if (method === "GET" && url.pathname === "/testdatasets/getLatest") {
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
    expect(linkedCase.error.message).toBe('Test case 2 already has test dataset "fff" (ID 1). A test case has one dataset; remove that one in TestCollab first.');
    const foreignCase = unpack(await create({ name: "Foreign", columns: ["username"], rows: [["1"]], test_case_id: 1800 }));
    expect(foreignCase.error.message).toBe("Test case 1800 was not found in project 8");
    const missingCase = unpack(await create({ name: "Missing", columns: ["username"], rows: [["1"]], test_case_id: 404 }));
    expect(missingCase.error.message).toBe("Test case 404 was not found in project 8");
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

  it("reports an API refusal sent as a failure envelope", async () => {
    linkReply = { status: false, message: "Your company plan does not have this feature" };
    const result = await link({ test_case_id: 1725, test_dataset_id: 3 });
    expect(result.isError).toBe(true);
    expect(unpack(result).error.message).toBe("Your company plan does not have this feature");
  });
});

describe("step parameters", () => {
  it("reads steps and expected results once per name, ignoring case and secrets", () => {
    expect(stepParameters(signIn)).toEqual(["username", "password"]);
    expect(stepParameters({ steps_parsed: "not json", steps: [{ step: "{{ a }} {{b}}", expectedResult: "{{c}}" }] })).toEqual(["a", "b", "c"]);
    expect(stepParameters({ steps_parsed: null, steps: null })).toEqual([]);
  });
});
