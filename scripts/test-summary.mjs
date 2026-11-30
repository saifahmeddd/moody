import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const reportsDir = resolve(root, "reports")

async function readOptional(path) {
  try {
    return await readFile(path, "utf8")
  } catch (error) {
    if (error.code === "ENOENT") return null
    throw error
  }
}

async function readJsonOptional(path) {
  const contents = await readOptional(path)
  return contents === null ? null : JSON.parse(contents)
}

function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((match) => [
      match[1],
      match[2],
    ]),
  )
}

function parseJunit(xml) {
  const cases = [
    ...xml.matchAll(
      /<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g,
    ),
  ]

  if (cases.length) {
    const results = cases.map((match) => ({
      attrs: attributes(match[1]),
      body: match[2] || "",
    }))
    const tests = results.length
    const failed = results.filter(({ body }) =>
      /<(?:failure|error)\b/.test(body),
    ).length
    const skipped = results.filter(({ body }) => /<skipped\b/.test(body)).length
    const duration = results.reduce(
      (total, { attrs }) => total + (Number(attrs.time) || 0),
      0,
    )

    return {
      tests,
      passed: tests - failed - skipped,
      failed,
      skipped,
      duration,
    }
  }

  const suites = [...xml.matchAll(/<testsuite\b([^>]*)>/g)].map((match) =>
    attributes(match[1]),
  )
  if (!suites.length) return null

  const tests = suites.reduce((sum, suite) => sum + (Number(suite.tests) || 0), 0)
  const failed = suites.reduce(
    (sum, suite) =>
      sum + (Number(suite.failures) || 0) + (Number(suite.errors) || 0),
    0,
  )
  const skipped = suites.reduce(
    (sum, suite) => sum + (Number(suite.skipped) || 0),
    0,
  )

  return {
    tests,
    passed: tests - failed - skipped,
    failed,
    skipped,
    duration: suites.reduce(
      (sum, suite) => sum + (Number(suite.time) || 0),
      0,
    ),
  }
}

function metricPercent(metric) {
  if (!metric) return null
  if (typeof metric.pct === "number") return metric.pct
  if (typeof metric.total !== "number" || typeof metric.covered !== "number") {
    return null
  }
  return metric.total === 0 ? 100 : (metric.covered / metric.total) * 100
}

function formatPercent(value) {
  return value === null ? "N/A" : `${value.toFixed(1)}%`
}

function summarizeFrontendCoverage(coverage, prefix) {
  if (!coverage?.total) return null
  const files = Object.entries(coverage).filter(([path]) => {
    const normalized = path.replaceAll("\\", "/")
    const directory = prefix.startsWith("/") ? prefix : `/${prefix}`
    return (
      path !== "total" &&
      (normalized.startsWith(prefix) || normalized.includes(directory))
    )
  })
  if (!files.length) return null

  const result = {}
  for (const key of ["lines", "branches", "functions", "statements"]) {
    const total = files.reduce(
      (sum, [, file]) => sum + (Number(file[key]?.total) || 0),
      0,
    )
    const covered = files.reduce(
      (sum, [, file]) => sum + (Number(file[key]?.covered) || 0),
      0,
    )
    result[key] = total === 0 ? 100 : (covered / total) * 100
  }
  return result
}

function frontendCoverageRow(label, coverage) {
  const values = coverage
    ? ["lines", "branches", "functions", "statements"]
        .map((key) =>
          formatPercent(
            typeof coverage[key] === "number"
              ? coverage[key]
              : metricPercent(coverage[key]),
          ),
        )
        .join(" | ")
    : ["not run", "not run", "not run", "not run"].join(" | ")
  return `| ${label} | ${values} |`
}

function backendCoverageRow(coverage) {
  const totals = coverage?.totals
  if (!totals) {
    return "| Backend (app/) | not run | not run | not run | not run |"
  }

  const linePercent =
    totals.num_statements === 0
      ? 100
      : (totals.covered_lines / totals.num_statements) * 100
  const branchPercent =
    totals.num_branches > 0
      ? (totals.covered_branches / totals.num_branches) * 100
      : null

  return `| Backend (app/) | ${formatPercent(linePercent)} | ${formatPercent(branchPercent)} | N/A | ${formatPercent(linePercent)} |`
}

function testRow(name, result) {
  if (!result) {
    return `| ${name} | not run | not run | not run | not run | not run |`
  }
  return `| ${name} | ${result.tests} | ${result.passed} | ${result.failed} | ${result.skipped} | ${result.duration.toFixed(2)}s |`
}

function totalRow(frontend, backend) {
  if (!frontend || !backend) {
    return "| **Total** | not run | not run | not run | not run | not run |"
  }
  const total = ["tests", "passed", "failed", "skipped"].map(
    (key) => frontend[key] + backend[key],
  )
  return `| **Total** | ${total[0]} | ${total[1]} | ${total[2]} | ${total[3]} | ${(frontend.duration + backend.duration).toFixed(2)}s |`
}

const frontendXml = await readOptional(
  resolve(reportsDir, "junit-frontend.xml"),
)
const backendXml = await readOptional(resolve(reportsDir, "junit-backend.xml"))
const frontendCoverage = await readJsonOptional(
  resolve(reportsDir, "coverage/coverage-summary.json"),
)
const backendCoverage = await readJsonOptional(
  resolve(reportsDir, "coverage-backend.json"),
)

const frontendTests = frontendXml ? parseJunit(frontendXml) : null
const backendTests = backendXml ? parseJunit(backendXml) : null

const frontendThresholds = {
  lines: 60,
  branches: 50,
  functions: 60,
  statements: 60,
}
const frontendCoverageTotal = frontendCoverage?.total
const failedThresholds = frontendCoverageTotal
  ? Object.entries(frontendThresholds).filter(([key, threshold]) => {
      const actual = metricPercent(frontendCoverageTotal[key])
      return actual !== null && actual < threshold
    })
  : []
const thresholdStatus = frontendCoverageTotal
  ? failedThresholds.length
    ? "FAIL"
    : "PASS"
  : "not run"

const report = [
  "# Automated test summary",
  "",
  "| Suite | Tests | Passed | Failed | Skipped | Duration |",
  "|---|---:|---:|---:|---:|---:|",
  testRow("Frontend (Vitest)", frontendTests),
  testRow("Backend (pytest)", backendTests),
  totalRow(frontendTests, backendTests),
  "",
  "## Coverage",
  "",
  "| Scope | Lines | Branches | Functions | Statements |",
  "|---|---:|---:|---:|---:|",
  frontendCoverageRow("Frontend (all)", frontendCoverageTotal),
  frontendCoverageRow(
    "Frontend (`lib/`)",
    summarizeFrontendCoverage(frontendCoverage, "lib/"),
  ),
  frontendCoverageRow(
    "Frontend (`components/`)",
    summarizeFrontendCoverage(frontendCoverage, "components/"),
  ),
  frontendCoverageRow(
    "Frontend (`app/`)",
    summarizeFrontendCoverage(frontendCoverage, "app/"),
  ),
  backendCoverageRow(backendCoverage),
  "",
  `Frontend coverage thresholds: lines ≥60%, branches ≥50%, functions ≥60%, statements ≥60%. Result: ${thresholdStatus}.`,
  failedThresholds.length
    ? `Below threshold: ${failedThresholds.map(([key, threshold]) => `${key} ${formatPercent(metricPercent(frontendCoverageTotal[key]))} (required ${threshold}%)`).join(", ")}.`
    : "",
].filter((line) => line !== "")

const markdown = `${report.join("\n")}\n`
await mkdir(reportsDir, { recursive: true })
await writeFile(resolve(reportsDir, "SUMMARY.md"), markdown, "utf8")
process.stdout.write(markdown)

if (
  (frontendTests?.failed || 0) > 0 ||
  (backendTests?.failed || 0) > 0 ||
  failedThresholds.length > 0
) {
  process.exitCode = 1
}
