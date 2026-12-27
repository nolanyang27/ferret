/**
 * Talks to any model that speaks the OpenAI chat format, which Gemini does too.
 * Errors come out as plain sentences and never carry the key or the provider's own text.
 */
import type { Message, Model, ToolCall, ToolSpec } from '../src/agents/model.ts';

export interface ModelSettings { key: string; name: string; url: string; timeoutMs?: number }

interface RawCall { id?: string; function?: { name?: string; arguments?: string } }

export function chatModel({ key, name, url, timeoutMs = 25_000 }: ModelSettings): Model {
  return {
    name,
    async ask(messages, tools, signal) {
      const limit = AbortSignal.timeout(timeoutMs);
      let res: Response;
      let body: { choices?: { message?: { content?: string | null; tool_calls?: RawCall[] } }[] };
      try {
        res = await fetch(`${url.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          signal: signal ? AbortSignal.any([signal, limit]) : limit,
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({ model: name, messages: messages.map(toWire), ...(tools.length ? { tools: tools.map(toolToWire), tool_choice: 'auto' } : {}) }),
        });
        if (!res.ok) throw new ModelProblem(sentence(res.status));
        body = await res.json();
      } catch (e) {
        if (e instanceof ModelProblem) throw e;
        throw new ModelProblem(limit.aborted ? 'The model took too long.' : e instanceof SyntaxError ? UNREADABLE : 'The model could not be reached.');
      }
      const message = body?.choices?.[0]?.message;
      if (!message) throw new ModelProblem(UNREADABLE);
      return { text: message.content ?? '', calls: (message.tool_calls ?? []).map(fromWire) };
    },
  };
}

class ModelProblem extends Error {}
const UNREADABLE = 'The model sent an answer Ferret could not read.';
const sentence = (status: number) =>
  status === 429 ? 'The model is busy.' : status === 401 || status === 403 ? 'The model key was refused.' : `The model had a problem (${status}).`;

const toolToWire = (t: ToolSpec) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } });

function toWire(m: Message) {
  if (m.role === 'tool') return { role: 'tool', tool_call_id: m.id, content: m.content };
  // Gemini signs its tool calls and refuses the next turn unless each one comes back exactly as it was sent.
  if (m.role === 'assistant') return { role: 'assistant', content: m.content, tool_calls: m.calls.map((c) => c.raw ?? { id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } }) };
  return m;
}

function fromWire(raw: RawCall, i: number): ToolCall {
  let args: unknown = null;
  try { args = JSON.parse(raw.function?.arguments || '{}'); } catch { /* The agent answers "give at least one step" and the model tries again. */ }
  const id = raw.id || `call_${i}`;
  return { id, name: raw.function?.name ?? '', args, raw: { type: 'function', ...raw, id } };
}
