import type { Snapshot } from '../facts/schema.ts';
import { techCategories, type Tech } from '../schemas/tech.ts';
import { buildContributions, type Contributions } from './contributions.ts';
import type { Portfolio, WorkEntry } from './validate.ts';
import { workFactsView, type WorkFactsView } from './views.ts';

/** A Tech with the one rule for linking it: a skill to its row on /skills/, anything else to its own site. */
interface ResolvedTech extends Tech {
  href: string;
}

/** A Work joined to its displayed Facts and to the Techs of its Stack, in Stack order. */
export interface ResolvedWork extends WorkEntry {
  facts: WorkFactsView;
  techs: readonly ResolvedTech[];
}

export interface LoadedPortfolio extends Omit<Portfolio, 'techs' | 'works' | 'contributions'> {
  techs: readonly ResolvedTech[];
  works: readonly ResolvedWork[];
  contributions: Contributions;
  facts: Snapshot;
  /** The Work or Tech behind an id. Validation checked every id in the data, so an unknown one is a bug and throws. */
  work: (id: string) => ResolvedWork;
  tech: (id: string) => ResolvedTech;
}

function lookup<T extends { id: string }>(what: string, entries: readonly T[]): (id: string) => T {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  return (id) => {
    const entry = byId.get(id);
    if (!entry) throw new Error(`unknown ${what} "${id}"`);
    return entry;
  };
}

/** Joins a validated portfolio to its Snapshot, so no page, CV or JSON-LD looks an id up or applies a link rule itself. */
export function resolvePortfolio(portfolio: Portfolio, facts: Snapshot): LoadedPortfolio {
  const techs = portfolio.techs.map((tech) => ({
    ...tech,
    href: techCategories[tech.category].skills ? `/skills/#${tech.id}` : tech.url,
  }));
  const tech = lookup('Tech', techs);
  const works = portfolio.works.map((work) => ({
    ...work,
    facts: workFactsView(work.id, facts, work.data),
    techs: work.data.stack.map(tech),
  }));
  const contributions = buildContributions(
    facts.contributions,
    portfolio.contributions,
    portfolio.profile.handle,
    facts.refreshedAt,
  );
  return { ...portfolio, techs, works, contributions, facts, tech, work: lookup('Work', works) };
}
