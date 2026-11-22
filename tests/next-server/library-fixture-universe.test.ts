import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { universe as produceUniverse } from "../../app/(studio)/projects/_port/fixture.ts";
import { SEED_PROJECTS } from "../../app/(studio)/projects/_port/fixtureData.ts";
import { fixtureProjects } from "../../app/(studio)/library/_port/fixture.ts";
import { buildCorpus } from "../../app/(studio)/library/_port/fixtureCorpus.ts";
import { CUT_JOBS, PROJECT_STYLE, PROJECTS, STYLES } from "../../app/(studio)/library/_port/fixtureData.ts";

// ONE FIXTURE UNIVERSE ACROSS LIBRARY AND PROJECTS (demo-data-plane). GRAVITONE_PRODUCE_SIDE=fixture
// moves the whole studio into one fixture world, so every project the Library fixture names - in
// its "Use in project" list, on an item, in a cut's lineage - must be a project the Projects
// fixture holds, or the door lands on a page that does not exist. Projects own the roster; the
// Library owns its styles (the two fixtures keep separate style id spaces, an open follow-up), and
// PROJECT_STYLE is the one explicit map between them.

const owner = new Map(SEED_PROJECTS.map((p) => [p.id, p]));
const styles = new Set(STYLES.map((s) => s.id));
const corpus = buildCorpus();

describe("the Library's project roster is the Projects fixture's", () => {
  it("is every Projects-fixture project, by id and title, and the live universe holds each", () => {
    expect(PROJECTS.map((p) => [p.id, p.title])).toEqual(SEED_PROJECTS.map((p) => [p.id, p.title]));
    const live = produceUniverse().projects;
    for (const p of PROJECTS) expect(live.get(p.id)?.title, `${p.id} is not a project in the Projects fixture`).toBe(p.title);
  });
  it("is what the Use-in-project list offers", () => {
    expect(fixtureProjects()).toEqual(PROJECTS.map((p) => ({ value: p.id, label: p.title })));
  });
});

describe("every id the Library fixture names resolves in its owner", () => {
  it("PROJECT_STYLE: every key is a Projects project, every project has a key, every value is a Library STYLES id", () => {
    for (const [project, style] of Object.entries(PROJECT_STYLE)) {
      expect(owner.has(project), `PROJECT_STYLE names ${project}, which the Projects fixture does not hold`).toBe(true);
      expect(styles.has(style), `PROJECT_STYLE maps ${project} to ${style}, which is not a Library style`).toBe(true);
    }
    for (const id of owner.keys()) expect(PROJECT_STYLE[id], `${id} has no Library style`).toBeDefined();
    for (const p of PROJECTS) expect(styles.has(p.style)).toBe(true);
  });
  it("CUT_JOBS: every key is a Projects project", () => {
    for (const project of Object.keys(CUT_JOBS)) expect(owner.has(project), `CUT_JOBS names ${project}`).toBe(true);
  });
  it("the corpus's project facet and project pointers are Projects projects; its style facet and pointers are Library styles", () => {
    const named = { project: new Set<string>(), style: new Set<string>() };
    for (const x of corpus) {
      for (const id of x.f["project"] ?? []) named.project.add(id);
      for (const id of x.f["style"] ?? []) named.style.add(id);
      for (const l of x.raw.lineage ?? []) if (l.kind === "project" || l.kind === "style") named[l.kind].add(l.id);
    }
    expect(named.project.size).toBeGreaterThan(0);
    for (const id of named.project) expect(owner.has(id), `an item names project ${id}`).toBe(true);
    for (const id of named.style) expect(styles.has(id), `an item names style ${id}`).toBe(true);
  });
  it("a cut's job is a Runs job for the trailer, and a job no Runs holds for the project that has no parts", () => {
    const jobs = produceUniverse().jobs;
    expect(jobs.has(CUT_JOBS["glass-harbor-trailer"] ?? "")).toBe(true);
    expect(jobs.has(CUT_JOBS["untitled-port-strike"] ?? "")).toBe(false);
  });
});
