import { q, one } from "./db";
import { CREDIT_PREFIX, CO_SUPPORTER_THRESHOLD, LICENCE_CODE, LICENCE_NAME, LICENCE_URL } from "./config";

export interface CreditModel {
  model: string | null;
  provider: string | null;
  route: string;
  chunks: number;
  claim_id: number;
}

export interface CreditSnapshot {
  finisher: { user_id: number; display_name: string; chunks: number; claim_id: number };
  co_supporters: Array<{ user_id: number; display_name: string; chunks: number; pct: number; claim_id: number }>;
  credit_line: string;
  co_supporter_lines: string[];
  licence: string;
  licence_name: string;
  licence_url: string;
  threshold: number;
  models: CreditModel[];
  model_line: string;
  qa_model: string | null;
  prompt_versions: string[];
  contributors: Array<{ user_id: number; display_name: string; chunks: number; pct: number }>;
  generated_at: string;
}

export function describeModel(m: { model?: string | null; provider?: string | null; route?: string }): string {
  const model = (m.model || "").trim() || "model tidak dilaporkan";
  const routeLabel = m.route === "github" ? "via GitHub" : "via MCP";
  return `${model} ${routeLabel}`;
}

export function buildModelLine(models: Array<{ model: string | null; provider: string | null; route: string }>, qaModel: string | null): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  // group by model+provider+route
  const grouped = new Map<string, { model: string | null; provider: string | null; route: string }>();
  for (const m of models) {
    const key = `${m.model ?? ""}|${m.provider ?? ""}|${m.route}`;
    if (seen.has(key)) continue;
    seen.add(key);
    grouped.set(key, m);
  }
  for (const m of grouped.values()) {
    const provider = m.provider ? ` (${m.provider})` : "";
    parts.push(`${describeModel(m)}${provider}`);
  }
  const tr = parts.length ? `Diterjemahkan dengan ${parts.join(", ")}` : "Diterjemahkan tanpa metadata model";
  return `${tr}; QA: ${qaModel ?? "belum ada"}`;
}

/**
 * Compute who gets credit for a finished work. The finisher (claim whose
 * book reached completion) gets "Terjemahan disupport oleh [nama]". Earlier
 * contributors whose accepted chunks reach the co-supporter threshold
 * (default 20% of chunks) are listed as co-supporters.
 */
export async function computeCreditSnapshot(workId: number): Promise<CreditSnapshot> {
  const totalRow = await one<{ n: number }>(`select count(*)::int as n from chunks where work_id = $1`, [workId]);
  const total = totalRow?.n ?? 0;

  const rows = await q<{
    claim_id: number;
    user_id: number;
    display_name: string;
    route: string;
    model: string | null;
    provider: string | null;
    chunks: number;
  }>(
    `select cs.claim_id, cs.user_id, u.display_name, c.client_route as route, cs.model, cs.provider, count(*)::int as chunks
       from chunk_submissions cs
       join users u on u.id = cs.user_id
       join claims c on c.id = cs.claim_id
      where cs.work_id = $1 and cs.status = 'accepted'
      group by cs.claim_id, cs.user_id, u.display_name, c.client_route, cs.model, cs.provider
      order by cs.claim_id`,
    [workId],
  );

  // Finisher: the completed claim book's claim.
  const finisherRow = await one<{ claim_id: number; user_id: number; display_name: string }>(
    `select cb.claim_id, c.user_id, u.display_name
       from claim_books cb join claims c on c.id = cb.claim_id join users u on u.id = c.user_id
      where cb.work_id = $1 and cb.status = 'completed'
      order by cb.completed_at desc nulls last limit 1`,
    [workId],
  );

  const byUser = new Map<number, { user_id: number; display_name: string; chunks: number; claim_id: number }>();
  for (const r of rows) {
    const cur = byUser.get(r.user_id);
    if (cur) cur.chunks += r.chunks;
    else byUser.set(r.user_id, { user_id: r.user_id, display_name: r.display_name, chunks: r.chunks, claim_id: r.claim_id });
  }
  const contributors = [...byUser.values()].map((c) => ({ ...c, pct: total > 0 ? c.chunks / total : 0 }));

  let finisher: CreditSnapshot["finisher"];
  if (finisherRow) {
    const fin = byUser.get(finisherRow.user_id);
    finisher = {
      user_id: finisherRow.user_id,
      display_name: finisherRow.display_name,
      chunks: fin?.chunks ?? 0,
      claim_id: finisherRow.claim_id,
    };
  } else if (contributors.length) {
    // Fallback (should not happen for properly finished books): largest contributor.
    const sorted = [...contributors].sort((a, b) => b.chunks - a.chunks);
    finisher = { user_id: sorted[0].user_id, display_name: sorted[0].display_name, chunks: sorted[0].chunks, claim_id: sorted[0].claim_id };
  } else {
    finisher = { user_id: 0, display_name: "Anonim", chunks: 0, claim_id: 0 };
  }

  const co_supporters = contributors
    .filter((c) => c.user_id !== finisher.user_id && c.chunks > 0 && c.pct >= CO_SUPPORTER_THRESHOLD)
    .sort((a, b) => b.chunks - a.chunks)
    .map((c) => ({ ...c, pct: Number(c.pct.toFixed(3)) }));

  const models: CreditModel[] = rows.map((r) => ({
    model: r.model,
    provider: r.provider,
    route: r.route,
    chunks: r.chunks,
    claim_id: r.claim_id,
  }));

  const qa = await one<{ model: string }>(`select model from qa_runs where work_id = $1 order by id desc limit 1`, [workId]);
  const promptRows = await q<{ prompt_version: string }>(
    `select distinct prompt_version from chunk_submissions where work_id = $1 and status = 'accepted' order by prompt_version`,
    [workId],
  );

  return {
    finisher,
    co_supporters,
    credit_line: `${CREDIT_PREFIX} ${finisher.display_name}`,
    co_supporter_lines: co_supporters.map((c) => `${CREDIT_PREFIX} ${c.display_name}`),
    licence: LICENCE_CODE,
    licence_name: LICENCE_NAME,
    licence_url: LICENCE_URL,
    threshold: CO_SUPPORTER_THRESHOLD,
    models,
    model_line: buildModelLine(models, qa?.model ?? null),
    qa_model: qa?.model ?? null,
    prompt_versions: promptRows.map((r) => r.prompt_version),
    contributors: contributors.map((c) => ({
      user_id: c.user_id,
      display_name: c.display_name,
      chunks: c.chunks,
      pct: Number(c.pct.toFixed(3)),
    })),
    generated_at: new Date().toISOString(),
  };
}
