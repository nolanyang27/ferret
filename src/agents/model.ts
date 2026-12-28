/** The one thing the agents need from a language model: take a conversation, answer with text or tool calls. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** `raw` is the call exactly as the model sent it, for providers that want it back untouched. */
export interface ToolCall { id: string; name: string; args: unknown; raw?: unknown }

export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; calls: ToolCall[] }
  | { role: 'tool'; id: string; name: string; content: string };

/** The provider's limit for this minute or day is used up. Asking again at once can't help. */
export class ModelBusy extends Error {}

export interface Model {
  name: string;
  ask(messages: Message[], tools: ToolSpec[], signal?: AbortSignal): Promise<{ text: string; calls: ToolCall[] }>;
}

/** Counts calls and gives up on a model that keeps failing, so a run never hangs on it. */
export class Guarded {
  calls = 0;
  problems = 0;
  private down = false;
  readonly model: Model;
  private readonly onProblem: (text: string) => void;
  private readonly maxCalls: number;
  private readonly rest: number;

  constructor(model: Model, onProblem: (text: string) => void, maxCalls = 40, rest = 1200) {
    this.model = model;
    this.onProblem = onProblem;
    this.maxCalls = maxCalls;
    this.rest = rest;
  }

  get left() { return this.down ? 0 : this.maxCalls - this.calls; }
  get usable() { return this.left > 0; }

  async ask(messages: Message[], tools: ToolSpec[], signal?: AbortSignal): Promise<{ text: string; calls: ToolCall[] } | null> {
    if (!this.usable) return null;
    this.calls++;
    try {
      const answer = await this.model.ask(messages, tools, signal);
      this.problems = 0;
      return answer;
    } catch (e) {
      if (signal?.aborted) return null;
      this.problems++;
      this.down = this.problems >= 2 || e instanceof ModelBusy;
      const why = e instanceof Error ? e.message : 'unknown problem';
      this.onProblem(`${why} ${this.down ? 'The rest of this run uses plain search and the built-in fixer.' : 'Trying once more.'}`);
      if (this.down) return null;
      // An overloaded model is often fine a moment later.
      await new Promise((r) => setTimeout(r, this.rest));
      return signal?.aborted ? null : this.ask(messages, tools, signal);
    }
  }
}

/** Let a model work with tools for a few turns. Handlers return what the model reads next. */
export async function converse(
  guarded: Guarded, system: string, user: string, tools: ToolSpec[],
  handle: (call: ToolCall) => Promise<{ reply: unknown; done?: boolean }>, maxTurns: number, signal?: AbortSignal,
): Promise<void> {
  const messages: Message[] = [{ role: 'system', content: system }, { role: 'user', content: user }];
  for (let turn = 0; turn < maxTurns && !signal?.aborted; turn++) {
    const answer = await guarded.ask(messages, tools, signal);
    if (!answer || answer.calls.length === 0) return;
    messages.push({ role: 'assistant', content: answer.text, calls: answer.calls });
    let done = false;
    for (const call of answer.calls.slice(0, 6)) {
      const r = await handle(call);
      messages.push({ role: 'tool', id: call.id, name: call.name, content: JSON.stringify(r.reply) });
      done ||= !!r.done;
    }
    // Every call needs an answer, or the next request is malformed.
    for (const call of answer.calls.slice(6)) messages.push({ role: 'tool', id: call.id, name: call.name, content: '"Too many calls at once. Skipped."' });
    if (done) return;
  }
}
