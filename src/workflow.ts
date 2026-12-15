export type Stage = {
  role: string;
  brief: string;
  provider: string;
  model: string;
  effort: string;
};

export type Workflow = { automatic: boolean; stages: Stage[] };

export function stage(role = '', brief = ''): Stage {
  return { role, brief, provider: '', model: '', effort: '' };
}

export const defaultWorkflow: Workflow = {
  automatic: false,
  stages: [
    stage('Plan', 'Inspect the task and dependencies without edits. Identify assumptions, acceptance criteria and the smallest verifiable change.'),
    stage('Build', 'Implement only the agreed scope. Preserve unrelated work. Run focused checks and report changed paths and evidence.'),
    stage('Review', 'Independently inspect the diff without edits. Check correctness, permissions, edge cases and regressions. Cite paths and lines.'),
    stage('Verify', 'Reproduce acceptance checks and report observed results, failures and unverified risks. Do not modify source files.'),
  ],
};

export const defaultWorkflowText = JSON.stringify(defaultWorkflow);

export function parseWorkflow(text: string): Workflow {
  if (text.length > 64000) throw new Error('Workflow is too large');
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || !('automatic' in value) || typeof value.automatic !== 'boolean' ||
    !('stages' in value) || !Array.isArray(value.stages) || !value.stages.length || value.stages.length > 12) {
    throw new Error('Expected a workflow with 1–12 stages');
  }
  const roles = new Set<string>();
  const stages = value.stages.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object') throw new Error('Invalid stage');
    const result = stage();
    for (const key of Object.keys(result) as (keyof Stage)[]) {
      const field: unknown = Reflect.get(raw, key);
      if (typeof field !== 'string' || field.length > (key === 'brief' ? 3000 : key === 'role' ? 60 : 256) ||
          (key !== 'brief' && /[\r\n]/.test(field))) throw new Error('Invalid stage field: ' + key);
      result[key] = field.trim();
    }
    const id = result.role.toLowerCase();
    if (!id || roles.has(id) || !result.brief) throw new Error('Each stage needs a unique role and instructions');
    if (!!result.provider !== !!result.model || (!result.model && result.effort)) throw new Error('Incomplete route for ' + result.role);
    roles.add(id);
    return result;
  });
  return { automatic: value.automatic, stages };
}
