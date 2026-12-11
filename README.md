# TestCollab MCP Server

[![npm version](https://img.shields.io/npm/v/@testcollab/mcp-server.svg)](https://www.npmjs.com/package/@testcollab/mcp-server)
[![npm provenance](https://img.shields.io/badge/provenance-SLSA%20v1-brightgreen.svg)](https://www.npmjs.com/package/@testcollab/mcp-server#provenance)

Connect your AI coding assistant to [TestCollab](https://testcollab.com) — manage test cases, test plans, and suites directly from Claude, Cursor, Windsurf, Codex, or any MCP-compatible client.

## Quick Start

### 1. Get your API token

Log in to TestCollab → **My Profile Settings** → **API Token** tab → **Generate new API token**.

### 2. Add the server to your MCP client

**Claude Code** — add to `.mcp.json` in your project root:

```json
{
  "mcpServers": {
    "testcollab": {
      "command": "npx",
      "args": ["-y", "@testcollab/mcp-server"],
      "env": {
        "TC_API_TOKEN": "your-api-token",
        "TC_API_URL": "https://api.testcollab.io",
        "TC_DEFAULT_PROJECT": "16"
      }
    }
  }
}
```

**Claude Desktop** — add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "testcollab": {
      "command": "npx",
      "args": ["-y", "@testcollab/mcp-server"],
      "env": {
        "TC_API_TOKEN": "your-api-token",
        "TC_API_URL": "https://api.testcollab.io",
        "TC_DEFAULT_PROJECT": "16"
      }
    }
  }
}
```

**Codex** - register TestCollab from the command line:

```bash
codex mcp add testcollab \
  --env TC_API_TOKEN=your-api-token \
  --env TC_API_URL=https://api.testcollab.io \
  --env TC_DEFAULT_PROJECT=16 \
  -- npx -y @testcollab/mcp-server
```

Or add the server to `~/.codex/config.toml` for all projects, or `.codex/config.toml` in a trusted project:

```toml
[mcp_servers.testcollab]
command = "npx"
args = ["-y", "@testcollab/mcp-server"]

[mcp_servers.testcollab.env]
TC_API_TOKEN = "your-api-token"
TC_API_URL = "https://api.testcollab.io"
TC_DEFAULT_PROJECT = "16"
```

Run `codex mcp list` to confirm the server is configured. See the [official Codex MCP documentation](https://developers.openai.com/codex/mcp/) for configuration scopes and additional options.

**Cursor** — add to `.cursor/mcp.json` in your project root:

```json
{
  "mcpServers": {
    "testcollab": {
      "command": "npx",
      "args": ["-y", "@testcollab/mcp-server"],
      "env": {
        "TC_API_TOKEN": "your-api-token",
        "TC_API_URL": "https://api.testcollab.io",
        "TC_DEFAULT_PROJECT": "16"
      }
    }
  }
}
```

### Manual Testing

```bash
TC_API_TOKEN=your-token npm start
```

## Available Tools

### list_test_cases

List test cases from a project with optional filtering.

**Parameters:**
| Name | Type | Required | Description |
|------|------|----------|-------------|
| `project_id` | number | No* | Project ID (*required if `TC_DEFAULT_PROJECT` not set) |
| `suite` | number\|string | No | Filter by suite ID or title |
| `filter` | object | No | Filter conditions |
| `sort` | array | No | Sort specification |
| `limit` | number | No | Max results (1-100, default: 50) |
| `offset` | number | No | Skip N results (default: 0) |

### 3. Verify

Restart your client, then ask: *"What tools do you have for TestCollab?"*

You should see the TestCollab tools listed. Try: *"Show me all test cases"*.

## Configuration

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `TC_API_TOKEN` | Yes | — | API token from your TestCollab profile |
| `TC_API_URL` | No | `https://api.testcollab.io` | TestCollab API base URL |
| `TC_DEFAULT_PROJECT` | No | — | Default project ID (makes `project_id` optional in every tool call) |

> **EU region:** If your TestCollab account is hosted in the EU, use `https://api-eu.testcollab.io` as your `TC_API_URL`.

## What You Can Do

| Tool | Description |
|------|-------------|
| **get_project_context** | Get suites, tags, custom fields, requirements, test plan folders, releases, users — call this first |
| **list_test_cases** | Query test cases with filtering, sorting, and pagination |
| **get_test_case** | Fetch a test case with full step details |
| **get_test_case_reviews** | Read review status, author, reviewer, comments and case links for one case or a project |
| **create_test_case** | Create a test case with steps, tags, custom fields |
| **update_test_case** | Update any test case field |
| **create_test_dataset** | Create a test dataset (columns and rows) and optionally link it to a test case |
| **link_test_dataset** | Link an existing test dataset to a test case |
| **unlink_test_dataset** | Unlink a test dataset from a test case; the dataset stays in the project |
| **update_test_dataset** | Rename a test dataset or replace its columns and rows |
| **get_test_dataset** | Get a test dataset's columns and rows, by ID or through its test case |
| **list_test_datasets** | List a project's test datasets with their columns and number of rows |
| **list_test_plans** | List test plans with filtering/sorting (including release ID/title filters) |
| **get_test_plan** | Fetch one test plan with included test cases count, configurations, runs, current progress status, and release info |
| **create_test_plan** | Create a test plan with cases selected by IDs, selectors, or tag ID/name; preserve default assignees unless overridden |
| **get_test_plan_cases** | Get case steps, expected results, configuration statuses and assigned execution IDs for a run |
| **report_test_case_result** | Record one execution with status, comments, milliseconds, step results and evidence files |
| **report_results** | Report a structured batch, set plan custom fields and optionally skip omitted assignments |
| **update_test_plan** | Update test plan metadata, status, assignment, and release association |
| **delete_test_plan** | Delete a test plan |
| **list_suites** | List all test suites in a project (supports `title`, `parent`, and `description` filters) |
| **get_suite** | Get suite details |
| **create_suite** | Create a new suite |
| **update_suite** | Update a suite |
| **delete_suite** | Delete a suite |
| **move_suite** | Move a suite to a different parent |
| **reorder_suites** | Reorder suites within a parent |

## Example Prompts

```
"Show me all high-priority test cases in the Login suite"

"Create a test case for verifying password reset with 5 steps"

"List all test plans created this week"

"Create a regression test plan with all test cases tagged 'smoke'"

"Move the Payment suite under the Checkout suite"
```

See [Use Cases](docs/use_cases.md) for detailed workflows.

## Skill for coding agents

The [`testcollab-qa` skill](https://github.com/TCSoftInc/testcollab-agent-skills) teaches Claude Code, Codex and Hermes Agent to do test work with these tools. The agent runs a test plan that exists, or it tests a new feature or a change in up to three rounds: first the test cases of the feature, then the test cases of other features that the change can affect, then the full set. It reports each result with evidence on its steps.

Install the skill with one line from that repository. The procedure that the skill follows is in the guide for agents: https://testcollab.com/agents.md

## Execute a plan through MCP

Create a tagged plan using the existing creation flow:

```json
{
  "title":"Smoke tests",
  "test_cases":{"tag_name":"Smoke","assignee":"me"},
  "override_assignees":false
}
```

`test_cases.tag_id` selects a numeric project tag instead. Use one tag reference;
tag selection can include additional `selector` filters, and is separate from
explicit `test_case_ids`. Existing case, configuration, assignment, release,
folder and custom-field options remain available. With `override_assignees`
omitted or false, default case assignees are kept and the supplied assignee fills
only unassigned cases. Set it to true to replace defaults.

Call `get_test_plan_cases` with `test_plan_id`. Also supply `run_id` to get the
token owner's assigned execution IDs and the run's revision steps. The response
includes `testCases`, `configurations`, `statuses` with active `systemName` values,
and `executions`. Use these internal IDs; `TC-` display numbers are different IDs.

For data-driven cases, each case includes `datasets` with `id`, `name`,
`parameters` and `rows` (`index` plus `values`). Each execution includes its saved
`datasets` and `datasetResults`. Use the execution's snapshots for a run; later
library edits can change the case's current datasets.

Report one assigned execution with `report_test_case_result`:

```json
{
  "run_id":365,
  "executed_test_case_id":53404,
  "status":"passed",
  "comment":"Login succeeded",
  "time_taken":1200,
  "step_results":[{
    "step":"Sign in","expected_result":"Home page appears","status":"passed",
    "attachments":[{"file_name":"step.log","content_base64":"T2sK"}]
  }],
  "attachments":[{"file_name":"run.log","content_base64":"T2sK"}]
}
```

`step_results` are matched to the run's steps by position: each saved step keeps its
text and expected result, and takes the status and comment you send. A step you do not
send takes the case status. Send at most one result per step. Status uses an active system name, including custom statuses. `time_taken` adds
**milliseconds** (the CLI's `tc reportCase --time-taken` takes seconds). The token determines the executor;
results record `execution_source: agent` ("Agent" in the Run Mode column) and
`execution_context.tool: tc-mcp-server`. TestCollab counts an `agent` result as machine-executed.

Each `step_results` item accepts an optional `attachments` list in the same format
as the top-level list. Step files appear under that step, and previously saved
step files are kept. Top-level files belong to the whole result.

Attachments allow up to **10 files per call, across the result, steps and dataset rows**. In stdio mode, use
`{"file_path":"/path/to/screenshot.png"}` for a local regular file up to 10 MB.
You can also use `file_name` plus standard padded `content_base64` for
up to 1 MB decoded per file. Omit data-URL prefixes. Optional `mime_type` overrides
file-extension detection.

For a data-driven execution, send `dataset_results` instead of `step_results`:

```json
{
  "run_id":365,
  "executed_test_case_id":53404,
  "status":"failed",
  "dataset_results":[
    {"dataset_id":7,"dataset_row_index":0,"step_index":0,"status":"passed"},
    {"dataset_id":7,"dataset_row_index":1,"step_index":0,"status":"failed",
     "comment":"This account could not sign in",
     "attachments":[{"file_name":"failure.log","content_base64":"T2sK"}]}
  ]
}
```

Copy `dataset_id`, `dataset_row_index` and `step_index` from the execution's
`datasetResults`; indexes start at zero. Each supplied entry changes that row
and step only. Unreported entries keep their status, comment and files. New files
are added to existing files on the selected entry. The 10-file limit covers
top-level, step and row files together. The case `status` must rank at least as high
as all saved row statuses in the project's status vocabulary. Duplicate or
unknown coordinates and inactive statuses are refused before uploads or writes.
Row files are uploaded and linked to the execution before saving their IDs in
the row results. If the result write then fails, those files remain linked to
the execution and no time has been added.

Invalid evidence is checked before result writes. Errors after a saved result
identify a failed time/evidence update; repeating the time update can add it twice.
Step files are uploaded and linked to the execution before their IDs are saved on
the steps. If that upload or link fails, the result and time are not updated.

For `report_results`, pass `test_plan_id` and a nonempty `results` array:

```json
{
  "test_plan_id":131,
  "results":[{"test_case_id":1724,"configuration_id":9,"status":"passed","time_taken":1200}],
  "skip_missing":true,
  "custom_fields":[{"id":5,"name":"environment_text","value":"staging","valueLabel":"staging"}]
}
```

Optional `run_id` selects a run; otherwise the latest run is used. The caller's
assigned executions are matched by internal case and configuration IDs.
`configuration_id` is required when more than one assigned execution matches.
Invalid and duplicate targets are refused before writes. Custom fields use API
IDs, system names and typed values; unspecified existing values are kept.
`skip_missing` marks omitted caller assignments skipped after supplied results
succeed. The response lists confirmed results, skipped IDs and per-execution
errors. Check it before retrying a partial failure. Batch evidence can be attached
through `report_test_case_result`. File parsing, auto-create and builds are outside
this execution flow.

See [execution architecture and verification](docs/features/mcp-test-plan-execution.md).

## Read review feedback

`get_test_case_reviews` reads the review workflow of test cases: the status
(`review_pending`, `approved`, `update_requested`, `rejected`), the author, the reviewer
or reviewer group, the review comments as plain text, and a link to each case.

Read one case with `test_case_id` (the internal ID, not the `TC-` number):

```json
{"test_case_id":1724,"include_history":true}
```

The response holds the case's latest review. `isCurrentRevision` is false when the case
changed after that review. For example, a rejected edit restores the earlier version of the
case, and the rejection stays on the revision of the edit. `include_history` adds the earlier
review rounds, newest first.

Omit `test_case_id` to list the project's cases with a review, most recently updated
first. This includes rejected edits even after an earlier version has been restored:

```json
{"only_with_comments":true,"limit":20}
```

`totalCases` counts all visible cases in the project, including cases without a review.
Pass `nextOffset` back as `offset` until it is null. Each call checks up to 100 cases,
so a page can be empty or hold fewer than `limit` results while `nextOffset` is set.
`only_with_comments` keeps cases whose latest review has at least one comment, including
comments on a rejected edit. `include_history` adds review rounds older than that review.

Links use the app host of `TC_API_URL`: `https://api.testcollab.io` and
`https://api-eu.testcollab.io` link to `https://testcollab.io`, and `http://localhost:1337`
links to `http://localhost:8080`. For any other API host, `url` is null.

See [review feedback design and QA](docs/features/mcp-test-case-review-feedback.md).

## Add test data to a test case

A test dataset is a table of test data. A test case with a dataset runs once per row,
and each `{{column}}` placeholder in its steps and expected results shows the value of
that row. First write the placeholders into the steps with `create_test_case` or
`update_test_case`:

```json
{"title":"Sign in","steps":[{"step":"Sign in as {{username}} with {{password}}","expected_result":"The dashboard greets {{username}}"}]}
```

Then create the dataset and link it to the case in one call with `create_test_dataset`.
`columns` holds the column names (without braces). Each row holds one value per column,
in column order:

```json
{"name":"Sign-in users","columns":["username","password"],"rows":[["alice","secret-1"],["bob","secret-2"]],"test_case_id":1724}
```

The response holds the dataset ID. To give another test case the same data, link that ID
with `link_test_dataset`:

```json
{"test_case_id":1725,"test_dataset_id":12}
```

To remove the dataset from a test case, call `unlink_test_dataset` with the same two IDs.
The dataset stays in the project, and other test cases keep it. A test case has one
dataset, so to replace it, unlink the old one first and then link the new one. The
response warns about the `{{placeholders}}` that the steps still use: without a dataset,
a run shows them as written.

To read a dataset, call `get_test_dataset` with `test_dataset_id`, or with `test_case_id`
for the dataset linked to that test case. `columns` and `rows` come back in the shape that
`create_test_dataset` and `update_test_dataset` take:

```json
{"testDataset":{"id":12,"name":"Sign-in users","isBddManaged":false,"columns":["username","password"],"rowCount":2,"rows":[["alice","secret-1"],["bob","secret-2"]]}}
```

`list_test_datasets` lists the datasets of the project with their columns and number of
rows, without the rows. `name_contains` keeps the names that contain a text, without
regard to case.

To change the data later, send the whole new table to `update_test_dataset`. The rows
replace every stored row, and a column that you leave out is removed. Give only `name`
to rename the dataset. The linked test cases keep the dataset:

```json
{"test_dataset_id":12,"columns":["username","password"],"rows":[["alice","secret-1"],["carol","secret-3"]]}
```

Rules:

- A dataset name is unique in a project. A name that exists is refused, and the error
  gives the ID of the dataset that has it.
- A test case has one dataset. A case that already has another dataset is refused.
- The steps of the case must use at least one `{{placeholder}}`. TestCollab removes the
  dataset from a case whose steps have no placeholder when the case is saved.
- At least one placeholder must match a dataset column. A case whose placeholders match
  none of the columns is refused, and the error lists the placeholders and the columns.
- `warnings` lists placeholders of the case that match no column. Column names match the
  placeholders without regard to case.
- `update_test_dataset` returns the removed columns in `warnings`. Steps that still use a
  removed column show its placeholder as written.
- `tc sync` owns the datasets it makes from the Examples tables of a feature file
  (`isBddManaged` is true). Change those in the feature file; `update_test_dataset` is
  refused for them.
- Values are stored as text. Test datasets must be included in your TestCollab plan.

See [test dataset design and QA](docs/features/mcp-test-datasets.md).

## Local Development Setup

If you're contributing or want to run from source instead of npx:

```bash
git clone <repo-url>
cd tc-mcp-server
npm install
npm run build
```

Then point your MCP client to the built file:

```json
{
  "mcpServers": {
    "testcollab": {
      "command": "node",
      "args": ["/path/to/tc-mcp-server/dist/index.js"],
      "env": {
        "TC_API_TOKEN": "your-api-token",
        "TC_API_URL": "http://localhost:1337",
        "TC_DEFAULT_PROJECT": "16"
      }
    }
  }
}
```

### Dev Commands

```bash
npm run dev          # Watch mode with hot reload
npm run build        # Compile TypeScript
npm test             # Run tests
npm run typecheck    # Type check
npm run lint         # Lint
```

## Troubleshooting

**Server not appearing in your client**
- Restart the client after adding the config
- Verify Node.js 20+ is installed: `node --version`
- Test manually: `TC_API_TOKEN=your-token npx @testcollab/mcp-server`

**Authentication errors**
- Verify your API token is valid and not expired
- Check that `TC_API_URL` points to the correct server

**"project_id is required" error**
- Set `TC_DEFAULT_PROJECT` in your env config, or
- Specify the project in your prompt: *"Show me test cases in project 16"*

## License

MIT
