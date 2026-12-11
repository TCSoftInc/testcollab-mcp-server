# MCP test datasets (TCV-7234)

An assistant that builds test cases from a written test plan can now add the test
data too. `create_test_dataset` creates a test dataset with its columns and rows and
can link it to a test case in the same call. `link_test_dataset` links an existing
dataset to another test case. The `tc` CLI has the same two operations
(`tc createTestDataset`, `tc linkTestDataset`).

## API flow

Both tools call existing tc-api endpoints with the caller's API token. No API,
database, permission or UI change was needed.

| Step | Request | Why |
|------|---------|-----|
| Check the case (when a case is given) | `GET /testcases/:id?project=&parse_rs=1` | The case must be in the project and its steps must use a `{{placeholder}}` |
| Check the case's dataset | `GET /testdatasets/getLatest?project=&testcase=` | A case that has another dataset is refused |
| Check the name (create) | `GET /testdatasets?project=&name=&_limit=1` | A name that exists is refused with the ID of its dataset |
| Read the dataset (link) | `GET /testdatasets/:id?project=` | The dataset must be in the project; one of its columns must match a placeholder, and the other placeholders give the warnings |
| Create | `POST /testdatasets` | `testdatasetAdd` permission, `testDataSets` plan feature, `test_datasets` flag |
| Link | `POST /testdatasets/link` | `testdatasetEdit` permission, `testDataSets` plan feature |

The create body uses the web app's format: `parameters` is
`[{key: 1..n, field, deleted: false}]` and each row of `datarows` maps the column
keys to text, for example `{"1": "alice", "2": "secret-1"}`. Numbers, booleans and
null are stored as text (null as an empty string), as the web app stores them.

## Decisions

- **Columns and rows, not objects.** `columns` holds the names and each row holds
  one value per column, in column order: the shape of a table in a test plan
  document, and the shape `tc sync` uses for Examples tables. A row with the wrong
  number of values, a repeated column name (case is ignored) and a column name
  with braces are refused before any request.
- **The case is checked before the dataset is created.** A refused case leaves no
  dataset behind. When the link fails after the create, the error gives the new
  dataset ID, so the caller can retry with `link_test_dataset` and not make a
  duplicate.
- **A case without a placeholder is refused.** The web app shows the dataset panel
  only for a case whose steps use a parameter, and tc-api removes every dataset
  link from a case that is saved without `{{` in its steps
  (`autoUnlinkStaleDatasets` in `api/testcase/services/Testcase.js`). The check
  reads `steps_parsed`, so placeholders inside reusable steps count.
  `{{secrets.NAME}}` is a project secret, not a column, so it does not count.
- **A case that has another dataset is refused.** `POST /testdatasets/link` stores
  one link and cannot replace a link: on Strapi beta.11 its delete of the old link
  fails with "Undefined binding(s) detected", and the old link stays. The tool
  names the linked dataset instead. Linking the same dataset again succeeds.
- **A case whose placeholders match no column is refused (TCV-7246).** The web app
  offers a dataset to a case only when they share a column name
  (`TestDatasetSelector.js` in tc-ui-v2), and a run of such a case would show every
  placeholder as written. The error lists the placeholders and the columns. With
  `test_case_id`, `create_test_dataset` checks its `columns` before the create, so a
  refused call creates no dataset.
- **Other placeholders without a column are warnings.** The Run screen matches
  `{{name}}` to a column without regard to case and shows an unmatched placeholder
  as written. When at least one placeholder matches, the tools return the others in
  `warnings` and still link.
- **The name check runs first.** tc-api refuses a duplicate name per project (it
  renames a duplicate that starts with "Untitled"). The tool looks the name up
  first and returns the ID of the dataset that has it, so an agent can link that
  dataset. Names are limited to 250 characters, because tc-api shortens longer
  names.
- **Server without test datasets.** When the `test_datasets` flag is off, tc-api
  answers `false` to the create. The tool reports that the server did not create
  the dataset.

## Files

| File | Role |
|------|------|
| `src/tools/test-datasets/create.ts` | `create_test_dataset`: input checks, name check, create, optional link |
| `src/tools/test-datasets/link.ts` | `link_test_dataset`, the case check and the placeholder warnings |
| `src/tools/index.ts` | registers both tools |
| `tests/unit/test-datasets.test.ts` | handler tests against recorded API shapes |
| `tests/integration/test-plan-transports.test.ts` | discovery and both calls through a real stdio client |

## QA

Use a project on a plan with test datasets (Elite or Enterprise).

1. Create a case whose steps use `{{username}}` and `{{password}}`. Call
   `create_test_dataset` with columns `username`, `password`, three rows and the
   case ID. Open the case in the app: the dataset is linked and shows the three
   rows. Open **Test Datasets**: the dataset is listed.
2. Add the case to a test plan and open a run: each row is one iteration, and the
   steps show the row values.
3. Create a second case that uses `{{username}}` and `{{email}}`. Call
   `link_test_dataset` with the dataset ID. Expect one warning for `{{email}}`.
4. Expect refusals with no change for: a dataset name that the project already
   has (the error gives the dataset ID), a case whose steps have no placeholder, a case
   whose placeholders match none of the dataset columns (a case that uses only
   `{{email}}` with this dataset), a case that already has another dataset, a dataset
   or case of another project, a row with too few values, and two columns that differ
   only in case.
