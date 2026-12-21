#!/usr/bin/env node
/**
 * Discover jobs from public Greenhouse, Lever and Ashby employer boards.
 * Discovery only: this script never submits applications.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const USER_AGENT = "ApplyDeskJobDiscovery/1.0 (public employer job boards)";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_BOARDS_PER_PROVIDER = 30;

function parseArgs(argv) {
  const args = { config: "job-sources.json", out: "data/discovered-jobs.json", profile: "data-science", minScore: null, maxAgeDays: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--config" && argv[i + 1]) args.config = argv[++i];
    else if (argv[i] === "--out" && argv[i + 1]) args.out = argv[++i];
    else if (argv[i] === "--profile" && argv[i + 1]) args.profile = argv[++i];
    else if (argv[i] === "--min-score" && argv[i + 1]) args.minScore = Number(argv[++i]);
    else if (argv[i] === "--max-age-days" && argv[i + 1]) args.maxAgeDays = Number(argv[++i]);
    else if (argv[i] === "--help" || argv[i] === "-h") args.help = true;
    else throw new Error(`Unknown or incomplete argument: ${argv[i]}`);
  }
  if (args.minScore !== null && (!Number.isFinite(args.minScore) || args.minScore < 0 || args.minScore > 100)) {
    throw new Error("--min-score must be a number between 0 and 100");
  }
  if (args.maxAgeDays !== null && (!Number.isInteger(args.maxAgeDays) || args.maxAgeDays < 1 || args.maxAgeDays > 3650)) {
    throw new Error("--max-age-days must be a whole number between 1 and 3650");
  }
  return args;
}

function cleanText(value) {
  return String(value ?? "").replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ").trim();
}

function safeSlug(value, provider) {
  const slug = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(slug)) throw new Error(`Invalid ${provider} board identifier: ${slug}`);
  return slug;
}

async function getJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers: { accept: "application/json", "user-agent": USER_AGENT }, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    return await response.json();
  } finally { clearTimeout(timer); }
}

function normalizeJob(provider, board, raw) {
  const locationParts = Array.isArray(raw.location)
    ? raw.location.map((item) => item.name ?? item).filter(Boolean)
    : [raw.location?.name ?? raw.location].filter(Boolean);
  const title = cleanText(raw.title ?? raw.text ?? raw.name);
  const url = raw.absolute_url ?? raw.hostedUrl ?? raw.jobUrl ?? raw.url;
  if (!title || !url) return null;
  return {
    id: `${provider}:${board.slug}:${raw.id ?? encodeURIComponent(url)}`,
    provider, company: cleanText(raw.company?.name ?? raw.companyName ?? board.company ?? board.slug),
    title, location: locationParts.join(", ") || "Location not specified",
    workplaceType: raw.workplaceType ?? raw.workplace_type ?? null,
    employmentType: raw.employmentType ?? raw.employment_type ?? null,
    publishedAt: raw.updated_at ?? raw.publishedAt ?? raw.published_at ?? raw.createdAt ?? null,
    url, description: cleanText(raw.content ?? raw.descriptionPlain ?? raw.description ?? "").slice(0, 20_000),
    discoveredAt: new Date().toISOString(),
  };
}

async function fetchGreenhouse(board) {
  const slug = safeSlug(board.slug, "Greenhouse");
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`);
  return (data.jobs ?? []).map((job) => normalizeJob("greenhouse", board, job)).filter(Boolean);
}
async function fetchLever(board) {
  const slug = safeSlug(board.slug, "Lever");
  const data = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  return (Array.isArray(data) ? data : []).map((job) => normalizeJob("lever", board, {
    ...job, title: job.text, location: job.categories?.location,
    content: [job.descriptionPlain, ...(job.lists ?? []).map((list) => `${list.text ?? ""} ${cleanText(list.content)}`), job.additionalPlain].filter(Boolean).join(" "),
    employmentType: job.categories?.commitment,
  })).filter(Boolean);
}
async function fetchAshby(board) {
  const slug = safeSlug(board.slug, "Ashby");
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`);
  return (data.jobs ?? []).map((job) => normalizeJob("ashby", board, job)).filter(Boolean);
}
const PROVIDERS = { greenhouse: fetchGreenhouse, lever: fetchLever, ashby: fetchAshby };

const normalize = (values = []) => values.map((value) => String(value).toLowerCase()).filter(Boolean);
const includesAny = (text, terms) => terms.some((term) => text.includes(term));

export function scoreJob(job, profile = {}) {
  const title = String(job.title ?? "").toLowerCase();
  const text = `${job.title ?? ""} ${job.description ?? ""}`.toLowerCase();
  const roles = normalize(profile.roleTerms);
  const skills = normalize(profile.skills);
  const excluded = normalize(profile.excludeTerms);
  if (includesAny(title, excluded)) return 0;
  const roleScore = roles.some((term) => title.includes(term)) ? 60 : 0;
  const skillScore = skills.length ? 40 * skills.filter((term) => text.includes(term)).length / skills.length : 0;
  return Math.min(100, Math.round(roleScore + skillScore));
}

/** Preference boosts affect ranking only, never eligibility. */
export function rankJob(job, profile = {}) {
  const location = String(job.location ?? "").toLowerCase();
  const details = (String(job.employmentType ?? "") + " " + String(job.description ?? "")).toLowerCase();
  const description = String(job.description ?? "").toLowerCase();
  const preferred = normalize(profile.preferences?.preferredLocations ?? []);
  const fullTime = normalize(profile.preferences?.fullTimeTerms ?? ["full-time", "full time"]);
  const months = Number(profile.preferences?.internshipDurationMonths ?? 0);
  const locationMatch = preferred.some((term) => location.includes(term));
  const fullTimeMatch = includesAny(details, fullTime);
  const durationMatch = months > 0 && (
    new RegExp("\\b" + months + "\\s*(?:-|to)?\\s*months?\\b").test(description) ||
    (months === 6 && /\bsix[- ]month(?:s)?\b/.test(description))
  );
  const preferenceScore = (locationMatch ? 10 : 0) + (fullTimeMatch ? 3 : 0) + (durationMatch ? 2 : 0);
  const preferenceSignals = [];
  if (locationMatch) preferenceSignals.push("Preferred location match");
  if (fullTimeMatch) preferenceSignals.push("Full-time signal found");
  if (durationMatch) preferenceSignals.push(months + "-month duration signal found");
  return { preferenceScore, rankScore: scoreJob(job, profile) + preferenceScore, preferenceSignals };
}

/**
 * "eligible" requires clear evidence for both India eligibility and early-career fit.
 * Ambiguous postings are kept in reviewJobs, never silently treated as eligible.
 */
export function classifyJob(job, profile = {}) {
  const title = String(job.title ?? "").toLowerCase();
  const location = String(job.location ?? "").toLowerCase();
  const workplace = String(job.workplaceType ?? "").toLowerCase();
  const description = String(job.description ?? "").toLowerCase();
  const all = `${title} ${location} ${workplace} ${description}`;
  const reasons = [];

  const exp = profile.experiencePolicy ?? {};
  const positiveExperience = normalize(exp.allowedTerms ?? [
    "intern", "internship", "entry-level", "entry level", "junior", "graduate", "new grad", "fresher"
  ]);
  const excludedSeniority = normalize(exp.excludedTerms ?? [
    "senior", "staff", "principal", "lead", "manager", "management", "director", "head of", "vice president", " vp "
  ]);
  const explicitIntern = /\b(intern|internship)\b/.test(title);
  const managementTitle = /\b(manager|management|director|head|vice president|vp)\b/.test(title);
  const seniorTitle = /\b(senior|staff|principal|lead)\b/.test(title);
  const hasEarlyCareerSignal = includesAny(title, positiveExperience);
  if (managementTitle || (seniorTitle && !explicitIntern) || includesAny(title, excludedSeniority.filter((term) => !["lead"].includes(term)))) {
    return { status: "excluded", reasons: ["Role appears senior or management-level."] };
  }
  if (!hasEarlyCareerSignal) reasons.push("Early-career level is not explicit in the job title.");

  const indiaTerms = normalize(profile.locationPolicy?.indiaTerms ?? [
    "india", "pune", "mumbai", "thane", "navi mumbai", "bengaluru", "bangalore", "hyderabad",
    "delhi", "new delhi", "gurugram", "gurgaon", "noida", "chennai", "kolkata", "ahmedabad",
    "jaipur", "kochi", "coimbatore", "indore", "bhopal", "chandigarh", "lucknow", "nagpur",
    "surat", "vadodara", "visakhapatnam", "vizag", "mysuru", "mysore", "mohali",
    "maharashtra", "karnataka", "telangana", "tamil nadu", "uttar pradesh", "haryana",
    "west bengal", "gujarat", "rajasthan", "kerala", "madhya pradesh", "andhra pradesh"
  ]);
  const remoteTerms = normalize(profile.locationPolicy?.remoteTerms ?? ["remote", "work from home", "wfh"]);
  const hasIndia = includesAny(location, indiaTerms);
  const isRemote = includesAny(`${location} ${workplace}`, remoteTerms);
  // Generic "remote", "global", or "anywhere" is never evidence of India eligibility.
  const saysRemoteIndiaAllowed = /\b(?:remote\s*(?:[-–(]\s*)?india|india\s*[-–:]\s*remote|remote from india|work remotely from india|work from india)\b|\b(?:must be|should be|candidates? (?:must be )?) located in india\b|\bopen to (?:applicants|candidates) (?:based|located) in india\b|\bindia[- ]based remote\b/i.test(description);
  const explicitOtherCountry = /\b(?:united states|usa|us|canada|uk|united kingdom|europe|singapore|australia)\s*(?:only|based|located)\b|\bmust be located in (?:the )?(?:united states|usa|canada|uk|united kingdom|europe|singapore|australia)\b/i.test(location);

  if (hasIndia || saysRemoteIndiaAllowed) {
    // Explicit India location or India-remote eligibility is sufficient evidence.
  } else if (explicitOtherCountry) {
    return { status: "excluded", reasons: ["Posting is explicitly restricted to another country/region."] };
  } else if (isRemote) {
    reasons.push("Remote is stated, but the posting does not confirm that India is an eligible location.");
  } else {
    reasons.push("India location or India eligibility is not confirmed.");
  }

  const locationConfirmed = hasIndia || saysRemoteIndiaAllowed;
  const experienceConfirmed = hasEarlyCareerSignal;
  if (locationConfirmed && experienceConfirmed) return { status: "eligible", reasons: ["India location and early-career role are explicit."] };
  return { status: "review", reasons };
}


/** Returns whole days since publication; unknown or future timestamps remain unclassified. */
export function postingAgeDays(job, now = Date.now()) {
  const value = job?.publishedAt;
  if (value === null || value === undefined || value === "") return null;
  const timestamp = typeof value === "number"
    ? (value < 1_000_000_000_000 ? value * 1000 : value)
    : Date.parse(value);
  if (!Number.isFinite(timestamp) || timestamp > now) return null;
  return Math.floor((now - timestamp) / 86_400_000);
}

/** Unknown dates are retained rather than silently discarded. */
export function partitionJobsByAge(jobs, maxAgeDays, now = Date.now()) {
  if (maxAgeDays === null || maxAgeDays === undefined) {
    return { recent: [...jobs], stale: [], unknown: [] };
  }
  return jobs.reduce((groups, job) => {
    const ageDays = postingAgeDays(job, now);
    if (ageDays === null) groups.unknown.push(job);
    else if (ageDays <= maxAgeDays) groups.recent.push({ ...job, ageDays });
    else groups.stale.push({ ...job, ageDays });
    return groups;
  }, { recent: [], stale: [], unknown: [] });
}

export function dedupeJobs(jobs) {
  const seen = new Set();
  return jobs.filter((job) => {
    const key = job.url?.toLowerCase() || [job.company, job.title, job.location].join("|").toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: node scripts/job-sources.mjs [--config job-sources.json] [--profile data-science|software-development] [--out data/discovered-jobs.json] [--min-score 0] [--max-age-days 90]");
    return;
  }
  const config = JSON.parse(await readFile(resolve(args.config), "utf8"));
  const profile = config.profiles?.[args.profile];
  if (!profile) throw new Error(`Profile not found: ${args.profile}`);
  const minScore = args.minScore ?? profile.minScore ?? 25;
  const jobs = [], errors = [];
  for (const [providerName, boards] of Object.entries(config.boards ?? {})) {
    const provider = PROVIDERS[providerName.toLowerCase()];
    if (!provider) { errors.push({ provider: providerName, error: "Unsupported provider." }); continue; }
    if (!Array.isArray(boards) || boards.length > MAX_BOARDS_PER_PROVIDER) {
      errors.push({ provider: providerName, error: `Boards must be an array of at most ${MAX_BOARDS_PER_PROVIDER} entries.` });
      continue;
    }
    for (const board of boards) {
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

  const scored = dedupeJobs(jobs).map((job) => ({
    ...job, ageDays: postingAgeDays(job), matchScore: scoreJob(job, profile),
    ...rankJob(job, profile), ...classifyJob(job, profile)
  })).filter((job) => job.matchScore >= minScore);
  const ageGroups = partitionJobsByAge(scored, args.maxAgeDays);
  const currentJobs = [...ageGroups.recent, ...ageGroups.unknown];
  const eligibleJobs = currentJobs.filter((job) => job.status === "eligible")
    .sort((a, b) => b.rankScore - a.rankScore || (a.ageDays ?? Infinity) - (b.ageDays ?? Infinity));
  const reviewJobs = currentJobs.filter((job) => job.status === "review")
    .sort((a, b) => b.matchScore - a.matchScore || (a.ageDays ?? Infinity) - (b.ageDays ?? Infinity));
  const output = {
    generatedAt: new Date().toISOString(), profile: args.profile, minScore, maxAgeDays: args.maxAgeDays,
    totalDiscovered: jobs.length, totalUnique: dedupeJobs(jobs).length,
    totalEligible: eligibleJobs.length, totalNeedsReview: reviewJobs.length,
    totalStale: ageGroups.stale.length,
    totalExcluded: scored.filter((job) => job.status === "excluded").length,
    errors, jobs: eligibleJobs, reviewJobs, staleJobs: ageGroups.stale,
  };
  const outputPath = resolve(args.out);
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, JSON.stringify(output, null, 2) + "\n");
  console.log(`Saved ${eligibleJobs.length} eligible jobs and ${reviewJobs.length} review items to ${outputPath}`);
  if (errors.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
