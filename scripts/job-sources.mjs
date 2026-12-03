#!/usr/bin/env node
/**
 * Discover jobs from employer-hosted Greenhouse, Lever and Ashby public boards.
 *
 * This script only reads public job-posting APIs. It does not scrape LinkedIn,
 * Indeed, log into candidate accounts, or submit applications.
 *
 * Usage:
 *   node scripts/job-sources.mjs --config job-sources.json
 *   node scripts/job-sources.mjs --config job-sources.json --out data/jobs.json
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const USER_AGENT = "ApplyDeskJobDiscovery/1.0 (public employer job boards)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_BOARDS_PER_PROVIDER = 30;

function parseArgs(argv) {
  const args = { config: "job-sources.json", out: "data/discovered-jobs.json", minScore: 0, profile: "data-science" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--config" && argv[i + 1]) args.config = argv[++i];
    else if (argv[i] === "--out" && argv[i + 1]) args.out = argv[++i];
    else if (argv[i] === "--min-score" && argv[i + 1]) args.minScore = Number(argv[++i]);
    else if (argv[i] === "--profile" && argv[i + 1]) args.profile = argv[++i];
    else if (argv[i] === "--help" || argv[i] === "-h") args.help = true;
    else throw new Error(`Unknown or incomplete argument: ${argv[i]}`);
  }
  if (!Number.isFinite(args.minScore) || args.minScore < 0 || args.minScore > 100) {
    throw new Error("--min-score must be a number between 0 and 100");
  }
  return args;
}

function cleanText(value) {
  return String(value ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function safeSlug(value, provider) {
  const slug = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(slug)) {
    throw new Error(`Invalid ${provider} board identifier: ${slug}`);
  }
  return slug;
}

async function getJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": USER_AGENT },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeJob(provider, board, raw) {
  const locationParts = Array.isArray(raw.location)
    ? raw.location.map((item) => item.name ?? item).filter(Boolean)
    : [raw.location?.name ?? raw.location].filter(Boolean);
  const locations = locationParts.join(", ") || "Location not specified";
  const title = cleanText(raw.title ?? raw.text ?? raw.name);
  const company = cleanText(raw.company?.name ?? raw.companyName ?? board.company ?? board.slug);
  const description = cleanText(raw.content ?? raw.descriptionPlain ?? raw.description ?? "");
  const url = raw.absolute_url ?? raw.hostedUrl ?? raw.jobUrl ?? raw.url;
  if (!title || !url) return null;

  return {
    id: `${provider}:${board.slug}:${raw.id ?? encodeURIComponent(url)}`,
    provider,
    company,
    title,
    location: locations,
    workplaceType: raw.workplaceType ?? raw.workplace_type ?? null,
    employmentType: raw.employmentType ?? raw.employment_type ?? null,
    publishedAt: raw.updated_at ?? raw.publishedAt ?? raw.published_at ?? null,
    url,
    description: description.slice(0, 20_000),
    discoveredAt: new Date().toISOString(),
  };
}

async function fetchGreenhouse(board) {
  const slug = safeSlug(board.slug, "Greenhouse");
  const payload = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`);
  return (payload.jobs ?? []).map((job) => normalizeJob("greenhouse", board, job)).filter(Boolean);
}

async function fetchLever(board) {
  const slug = safeSlug(board.slug, "Lever");
  const payload = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  return (Array.isArray(payload) ? payload : []).map((job) => normalizeJob("lever", board, {
    ...job,
    title: job.text,
    location: job.categories?.location,
    content: [
      job.descriptionPlain,
      ...(job.lists ?? []).map((list) => `${list.text ?? ""} ${cleanText(list.content)}`),
      job.additionalPlain,
    ].filter(Boolean).join(" "),
    employmentType: job.categories?.commitment,
  })).filter(Boolean);
}

async function fetchAshby(board) {
  const slug = safeSlug(board.slug, "Ashby");
  const payload = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`);
  return (payload.jobs ?? []).map((job) => normalizeJob("ashby", board, job)).filter(Boolean);
}

const PROVIDERS = { greenhouse: fetchGreenhouse, lever: fetchLever, ashby: fetchAshby };

export function scoreJob(job, profile = {}) {
  const title = job.title.toLowerCase();
  const text = `${job.title} ${job.description}`.toLowerCase();
  const roleTerms = (profile.roleTerms ?? []).map((term) => String(term).toLowerCase()).filter(Boolean);
  const skills = (profile.skills ?? []).map((term) => String(term).toLowerCase()).filter(Boolean);
  const excludeTerms = (profile.excludeTerms ?? []).map((term) => String(term).toLowerCase()).filter(Boolean);
  const preferredLocations = (profile.preferredLocations ?? []).map((term) => String(term).toLowerCase()).filter(Boolean);
  const workModes = (profile.workModes ?? []).map((term) => String(term).toLowerCase()).filter(Boolean);
  if (excludeTerms.some((term) => text.includes(term))) return 0;

  let score = 0;
  const matchedRoles = roleTerms.filter((term) => title.includes(term));
  const matchedSkills = skills.filter((term) => text.includes(term));
  if (roleTerms.length) score += Math.round(50 * matchedRoles.length / roleTerms.length);
  if (skills.length) score += Math.round(40 * matchedSkills.length / skills.length);
  if (/remote|anywhere/i.test(job.location)) score += 10;
  const locationText = String(job.location ?? "").toLowerCase();
  const modeText = `${job.workplaceType ?? ""} ${job.location ?? ""}`.toLowerCase();
  if (preferredLocations.some((term) => locationText.includes(term))) score += 5;
  if (workModes.some((term) => modeText.includes(term))) score += 5;
  return Math.min(100, score);
}

export function dedupeJobs(jobs) {
  const seen = new Set();
  return jobs.filter((job) => {
    const key = job.url?.toLowerCase() || [
      job.company, job.title, job.location,
    ].join("|").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/job-sources.mjs [--config job-sources.json] [--profile data-science|software-development] [--out data/discovered-jobs.json] [--min-score 0]");
    return;
  }

  const config = JSON.parse(await readFile(resolve(args.config), "utf8"));
  const boards = config.boards ?? {};
  const jobs = [];
  const errors = [];

  for (const [providerName, providerBoards] of Object.entries(boards)) {
    const provider = PROVIDERS[providerName.toLowerCase()];
    if (!provider) {
      errors.push({ provider: providerName, error: "Unsupported provider. Use greenhouse, lever, or ashby." });
      continue;
    }
    if (!Array.isArray(providerBoards)) {
      errors.push({ provider: providerName, error: "Provider boards must be an array." });
      continue;
    }
    if (providerBoards.length > MAX_BOARDS_PER_PROVIDER) {
      errors.push({ provider: providerName, error: `Limit is ${MAX_BOARDS_PER_PROVIDER} boards per provider per run.` });
      continue;
    }

    for (const board of providerBoards) {
      try {
        const found = await provider(board);
        jobs.push(...found);
        console.log(`✓ ${providerName}/${board.slug}: ${found.length} jobs`);
      } catch (error) {
        errors.push({ provider: providerName, board: board?.slug, error: error.message });
        console.error(`✗ ${providerName}/${board?.slug}: ${error.message}`);
      }
    }
  }

  const profile = config.profiles?.[args.profile] ?? config.profile ?? {};
  if (!profile) throw new Error(`Profile not found: ${args.profile}`);
  const uniqueJobs = dedupeJobs(jobs)
    .map((job) => ({ ...job, matchScore: scoreJob(job, profile) }))
    .filter((job) => job.matchScore >= args.minScore)
    .sort((a, b) => b.matchScore - a.matchScore);

  const output = {
    generatedAt: new Date().toISOString(),
    totalDiscovered: jobs.length,
    totalUnique: uniqueJobs.length,
    errors,
    jobs: uniqueJobs,
  };
  const outputPath = resolve(args.out);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(output, null, 2) + "\n");
  console.log(`Saved ${uniqueJobs.length} unique jobs to ${outputPath}`);
  if (errors.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
